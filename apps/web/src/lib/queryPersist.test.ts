import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import type { PersistedClient } from '@tanstack/react-query-persist-client';
import { clearUserQueries, gmFieldsPending, QUERY_CACHE_KEY } from './queryCacheGate.js';
import { redactPersistedClient, shouldPersistQuery, storagePersister } from './queryPersist.js';

// What the saved query cache keeps, what it strips, and what sign-out leaves behind (queryPersist.ts).

function persisted(queries: Array<{ key: unknown[]; data: unknown }>): PersistedClient {
  return {
    timestamp: 1,
    buster: 'test',
    clientState: {
      mutations: [{ mutationKey: ['save'], state: {} } as never],
      queries: queries.map(({ key, data }) => ({
        queryKey: key,
        queryHash: JSON.stringify(key),
        state: { data, status: 'success', isInvalidated: false } as never,
        dehydratedAt: 1,
      })),
    },
  };
}

describe('shouldPersistQuery', () => {
  it('keeps successful me, library and bootstrap queries only', () => {
    const ok = (key: unknown[], status = 'success') => shouldPersistQuery({ queryKey: key, state: { status } });
    expect(ok(['me'])).toBe(true);
    expect(ok(['library'])).toBe(true);
    expect(ok(['bootstrap', 'c1'])).toBe(true);
    expect(ok(['bootstrap', 'c1'], 'error')).toBe(false);
    expect(ok(['bootstrap', 'c1'], 'pending')).toBe(false);
    expect(ok(['invites'])).toBe(false);
    expect(ok(['admin', 'users'])).toBe(false);
  });
});

describe('redactPersistedClient', () => {
  it('strips GM-only adventures and invites from bootstrap and keeps the rest', () => {
    const boot = { campaign: { Id: 'c1' }, adventures: [{ Id: 'a1', Secrets: 'twist' }], invites: [{ Code: 'X' }], clocks: [1] };
    const out = redactPersistedClient(persisted([{ key: ['bootstrap', 'c1'], data: boot }]));
    expect(out.clientState.queries[0]!.state.data).toEqual({ campaign: { Id: 'c1' }, adventures: [], invites: [], clocks: [1], restoredWithoutGmFields: true });
    expect(JSON.stringify(out)).not.toContain('twist');
    // The live cache object is untouched; only the saved copy is redacted.
    expect(boot.adventures).toHaveLength(1);
  });

  it('marks the stripped bootstrap so the UI waits for the refetch (#276)', () => {
    const boot = { campaign: { Id: 'c1' }, adventures: [{ Id: 'a1' }], invites: [] };
    const out = redactPersistedClient(persisted([{ key: ['bootstrap', 'c1'], data: boot }]));
    const restored = JSON.parse(JSON.stringify(out.clientState.queries[0]!.state.data));
    expect(gmFieldsPending(restored)).toBe(true);
    expect(gmFieldsPending(boot as never)).toBe(false);
    expect(gmFieldsPending(undefined)).toBe(false);
    // An optimistic write spreads the old copy, so the mark stays until the refetch replaces it.
    expect(gmFieldsPending({ ...restored, adventures: [{ Id: 'a2' }] })).toBe(true);
  });

  it('marks every saved query invalidated and drops mutations', () => {
    const out = redactPersistedClient(persisted([
      { key: ['me'], data: { user: { Id: 'u1' } } },
      { key: ['library'], data: { Powers: [] } },
    ]));
    expect(out.clientState.mutations).toEqual([]);
    expect(out.clientState.queries.map((q) => q.state.isInvalidated)).toEqual([true, true]);
    expect(out.clientState.queries[0]!.state.data).toEqual({ user: { Id: 'u1' } });
  });
});

describe('storagePersister', () => {
  it('writes the latest cache at most once per throttle window, redacted', () => {
    vi.useFakeTimers();
    const writes: string[] = [];
    const storage = { setItem: (_k: string, v: string) => writes.push(v), getItem: () => null, removeItem: () => {} } as unknown as Storage;
    const p = storagePersister(storage, 1000);
    p.persistClient(persisted([{ key: ['me'], data: { n: 1 } }]));
    p.persistClient(persisted([{ key: ['me'], data: { n: 2 } }]));
    expect(writes).toHaveLength(0);
    vi.advanceTimersByTime(1000);
    expect(writes).toHaveLength(1);
    const saved = JSON.parse(writes[0]!) as PersistedClient;
    expect(saved.clientState.queries[0]!.state.data).toEqual({ n: 2 });
    expect(saved.clientState.queries[0]!.state.isInvalidated).toBe(true);
    vi.useRealTimers();
  });

  it('restores nothing from unreadable storage', () => {
    const storage = { getItem: () => '{not json' } as unknown as Storage;
    expect(storagePersister(storage).restoreClient()).toBeUndefined();
    expect(storagePersister(undefined).restoreClient()).toBeUndefined();
  });
});

describe('clearUserQueries', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('drops user data in memory and on disk but keeps the library and me', () => {
    const store = new Map<string, string>([[QUERY_CACHE_KEY, '{}']]);
    vi.stubGlobal('window', { localStorage: { removeItem: (k: string) => store.delete(k) } });
    const qc = new QueryClient();
    qc.setQueryData(['library'], { Powers: [] });
    qc.setQueryData(['me'], { user: { Id: 'u1' } });
    qc.setQueryData(['bootstrap', 'c1'], { campaign: {} });
    qc.setQueryData(['invites'], []);

    clearUserQueries(qc);

    expect(qc.getQueryData(['library'])).toBeDefined();
    expect(qc.getQueryData(['me'])).toBeDefined();
    expect(qc.getQueryData(['bootstrap', 'c1'])).toBeUndefined();
    expect(qc.getQueryData(['invites'])).toBeUndefined();
    expect(store.has(QUERY_CACHE_KEY)).toBe(false);
  });

  it('does not throw when storage is unavailable', () => {
    vi.stubGlobal('window', { get localStorage(): Storage { throw new Error('denied'); } });
    expect(() => clearUserQueries(new QueryClient())).not.toThrow();
  });
});
