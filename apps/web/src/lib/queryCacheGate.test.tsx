// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useIsRestoring, useQuery } from '@tanstack/react-query';
import { QUERY_CACHE_KEY, QueryCacheGate } from './queryCacheGate.js';

// A reload with a saved cache: queries wait while it is read back, show the saved copy, then
// refetch it because restored data is marked invalidated (queryPersist.ts).

vi.stubGlobal('__APP_VERSION__', 'test');

function Me({ fetchMe }: { fetchMe: () => Promise<{ name: string }> }) {
  const restoring = useIsRestoring();
  const { data } = useQuery({ queryKey: ['me'], queryFn: fetchMe, staleTime: 60_000 });
  return <p>{restoring ? 'restoring' : (data?.name ?? 'none')}</p>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('QueryCacheGate', () => {
  it('shows the saved copy, then refetches it', async () => {
    localStorage.setItem(QUERY_CACHE_KEY, JSON.stringify({
      timestamp: Date.now(),
      buster: 'test',
      clientState: {
        mutations: [],
        queries: [{
          queryKey: ['me'],
          queryHash: '["me"]',
          state: { data: { name: 'saved' }, dataUpdatedAt: Date.now(), status: 'success', fetchStatus: 'idle', isInvalidated: true, error: null, errorUpdatedAt: 0, errorUpdateCount: 0, fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null, dataUpdateCount: 1 },
          dehydratedAt: Date.now(),
        }],
      },
    }));
    let resolve!: (v: { name: string }) => void;
    const fetchMe = vi.fn(() => new Promise<{ name: string }>((r) => { resolve = r; }));
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><QueryCacheGate client={client}><Me fetchMe={fetchMe} /></QueryCacheGate></QueryClientProvider>);

    expect(screen.getByText('restoring')).toBeTruthy();
    expect(await screen.findByText('saved')).toBeTruthy();
    await waitFor(() => expect(fetchMe).toHaveBeenCalledTimes(1));
    resolve({ name: 'fresh' });
    expect(await screen.findByText('fresh')).toBeTruthy();
  });

  it('does not hold queries back when nothing is saved', async () => {
    const fetchMe = vi.fn(async () => ({ name: 'fresh' }));
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><QueryCacheGate client={client}><Me fetchMe={fetchMe} /></QueryCacheGate></QueryClientProvider>);
    expect(screen.queryByText('restoring')).toBeNull();
    expect(await screen.findByText('fresh')).toBeTruthy();
  });
});
