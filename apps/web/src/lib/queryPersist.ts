import type { QueryClient } from '@tanstack/react-query';
import { persistQueryClient, type PersistedClient, type Persister } from '@tanstack/react-query-persist-client';
import { QUERY_CACHE_KEY, STRIPPED_MARK } from './queryCacheGate.js';
import type { CampaignBootstrap } from '@asohav/shared';

/* Saves part of the TanStack Query cache to localStorage so a reload, or a phone coming back to
 * the tab, paints the last known sheet and campaign straight away instead of a spinner, and still
 * shows something on bad table wifi (docs/decisions.md). Restored data is never trusted: every
 * query comes back marked invalidated, so the first observer refetches it from Express at once,
 * and a save still goes through DocumentSaveQueue's UpdatedAt check, which turns an edit made on
 * stale data into a 409 and a reapply on the fresh document.
 *
 * Loaded on demand by queryCacheGate.tsx, so none of this counts against first-load JavaScript. */

export const QUERY_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

/** Only these key roots are saved. Everything else (invites, admin, changelog, validation,
 *  referencedBy) is cheap to refetch or only matters on one screen. */
const PERSISTED_ROOTS = new Set(['me', 'library', 'bootstrap']);

export function shouldPersistQuery(query: { queryKey: readonly unknown[]; state: { status: string } }): boolean {
  return query.state.status === 'success' && PERSISTED_ROOTS.has(String(query.queryKey[0]));
}

/** Strips what a GM shouldn't leave lying in localStorage (adventure Secrets, invite codes and
 *  emails), marks a stripped bootstrap so the UI waits for the refetch instead of showing empty
 *  lists (gmFieldsPending), and marks every query invalidated so it refetches on first use. */
export function redactPersistedClient(client: PersistedClient): PersistedClient {
  return {
    ...client,
    clientState: {
      mutations: [],
      queries: client.clientState.queries.map((q) => {
        let data = q.state.data;
        if (q.queryKey[0] === 'bootstrap' && data && typeof data === 'object') {
          data = { ...(data as CampaignBootstrap), adventures: [], invites: [], [STRIPPED_MARK]: true };
        }
        return { ...q, state: { ...q.state, data, isInvalidated: true } };
      }),
    },
  };
}

function safeStorage(): Storage | undefined {
  try {
    const s = window.localStorage;
    const probe = `${QUERY_CACHE_KEY}:probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return undefined; // Safari private mode, storage disabled, or full
  }
}

/** A localStorage persister that writes at most once a second, with the latest cache. Written
 *  here instead of taking @tanstack/query-sync-storage-persister, whose retry and size handling
 *  would cost first-load bytes the 220 kB budget doesn't have. A failed write (storage full) is
 *  skipped: the next reload just starts without a saved cache. */
export function storagePersister(storage: Storage | undefined, throttleMs = 1000): Persister {
  let latest: PersistedClient | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    persistClient(client) {
      latest = client;
      if (!storage || timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        try {
          storage.setItem(QUERY_CACHE_KEY, JSON.stringify(redactPersistedClient(latest!)));
        } catch {
          try { storage.removeItem(QUERY_CACHE_KEY); } catch { /* nothing more to do */ }
        }
      }, throttleMs);
    },
    restoreClient() {
      try {
        const saved = storage?.getItem(QUERY_CACHE_KEY);
        return saved ? (JSON.parse(saved) as PersistedClient) : undefined;
      } catch {
        return undefined;
      }
    },
    removeClient() {
      storage?.removeItem(QUERY_CACHE_KEY);
    },
  };
}

/** Restores the saved cache into `queryClient`, then keeps saving it. Returns an unsubscribe and a
 *  promise that settles once the restore is done (or found nothing). */
export function startPersisting(queryClient: QueryClient): [() => void, Promise<void>] {
  return persistQueryClient({
    queryClient,
    persister: storagePersister(safeStorage()),
    maxAge: QUERY_CACHE_MAX_AGE,
    // A new deploy can change response shapes, so a cache from another version is thrown away.
    buster: __APP_VERSION__,
    dehydrateOptions: {
      shouldDehydrateQuery: shouldPersistQuery,
      shouldDehydrateMutation: () => false,
    },
  });
}
