import { useEffect, useState, type ReactNode } from 'react';
import { IsRestoringProvider, type QueryClient } from '@tanstack/react-query';

// The small, always-loaded half of the saved query cache. The persister itself (queryPersist.ts)
// is a lazy chunk, because hydration code would push first-load JavaScript past its 220 kB budget.

export const QUERY_CACHE_KEY = 'asohav:queryCache';

function hasSavedCache(): boolean {
  try {
    return window.localStorage.getItem(QUERY_CACHE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Holds queries back (useIsRestoring() is true) only while a saved cache is being read back, so a
 *  first visit with nothing saved starts fetching at once. */
export function QueryCacheGate({ client, children }: { client: QueryClient; children: ReactNode }) {
  const [restoring, setRestoring] = useState(hasSavedCache);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    import('./queryPersist.js')
      .then(({ startPersisting }) => {
        if (cancelled) return;
        const [unsub, restored] = startPersisting(client);
        unsubscribe = unsub;
        return restored;
      })
      .catch(() => { /* no saved cache this time; the app fetches as it always has */ })
      .finally(() => { if (!cancelled) setRestoring(false); });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [client]);

  return <IsRestoringProvider value={restoring}>{children}</IsRestoringProvider>;
}

/** Drops everything tied to the signed-in user, in memory and on disk, keeping only the
 *  user-independent library. Call on sign-out and before a new sign-in so a shared device never
 *  shows one player's campaign to the next. Leaves ['me'] for the caller to reset or refetch. */
export function clearUserQueries(qc: QueryClient): void {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'library' && q.queryKey[0] !== 'me' });
  try {
    window.localStorage.removeItem(QUERY_CACHE_KEY);
  } catch {
    /* storage unavailable: nothing was saved */
  }
}
