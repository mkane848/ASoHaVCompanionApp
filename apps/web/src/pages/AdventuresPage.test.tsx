// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CampaignBootstrap } from '@asohav/shared';
import { QUERY_CACHE_KEY, QueryCacheGate } from '../lib/queryCacheGate.js';
import { redactPersistedClient } from '../lib/queryPersist.js';

// GitHub #276: a GM reloading Adventure Prep with a saved query cache saw "No Adventures right
// now." until the refetch landed, because Adventures are stripped from the saved copy.

vi.stubGlobal('__APP_VERSION__', 'test');

const bootstrap = vi.fn<(id: string) => Promise<CampaignBootstrap>>();
vi.mock('../lib/api.js', () => ({
  api: {
    campaign: { bootstrap: (id: string) => bootstrap(id) },
    library: { get: () => Promise.resolve({ library: { Powers: [] } }) },
  },
}));
vi.mock('../lib/useLiveCampaign.js', () => ({ useLiveCampaign: () => {} }));
// The panel itself is covered elsewhere; this stands in for its list and its empty note.
vi.mock('../features/adventures/AdventuresPanel.js', () => ({
  AdventuresPanel: ({ boot }: { boot: CampaignBootstrap }) => (
    <p>{boot.adventures.length === 0 ? 'No Adventures right now.' : boot.adventures.map((a) => a.Concept).join(', ')}</p>
  ),
}));

import AdventuresPage from './AdventuresPage.js';

const boot = {
  campaign: { Id: 'c1', Name: 'Hollow Bend', Status: 'Active' },
  membership: { Role: 'GM' },
  adventures: [{ Id: 'a1', Concept: 'Goblins took the smith’s daughter', Status: 'Active', Secrets: [{ Text: 'twist' }] }],
  invites: [],
} as unknown as CampaignBootstrap;

function saveCache() {
  const now = Date.now();
  const query = (queryKey: unknown[], data: unknown) => ({
    queryKey,
    queryHash: JSON.stringify(queryKey),
    state: { data, dataUpdatedAt: now, status: 'success', fetchStatus: 'idle', isInvalidated: false, error: null, errorUpdatedAt: 0, errorUpdateCount: 0, fetchFailureCount: 0, fetchFailureReason: null, fetchMeta: null, dataUpdateCount: 1 },
    dehydratedAt: now,
  });
  const saved = redactPersistedClient({
    timestamp: now,
    buster: 'test',
    clientState: { mutations: [], queries: [query(['bootstrap', 'c1'], boot), query(['library'], { Powers: [] })] as never },
  });
  localStorage.setItem(QUERY_CACHE_KEY, JSON.stringify(saved));
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <QueryCacheGate client={client}>
        <MemoryRouter initialEntries={['/c/c1/adventure']}>
          <Routes>
            <Route path="/c/:campaignId/adventure" element={<AdventuresPage />} />
          </Routes>
        </MemoryRouter>
      </QueryCacheGate>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  bootstrap.mockReset();
});

describe('AdventuresPage after a reload with a saved cache', () => {
  it('waits for the refetch instead of showing an empty list', async () => {
    saveCache();
    let resolve!: (b: CampaignBootstrap) => void;
    bootstrap.mockImplementation(() => new Promise((r) => { resolve = r; }));
    renderPage();

    // The saved copy paints the page at once, while its refetch is still out.
    expect(await screen.findByText('Hollow Bend', { exact: false })).toBeTruthy();
    await waitFor(() => expect(bootstrap).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('No Adventures right now.')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading…');

    resolve(boot);
    expect(await screen.findByText('Goblins took the smith’s daughter')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('offers a retry when that refetch fails', async () => {
    saveCache();
    bootstrap.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(boot);
    renderPage();

    const retry = await screen.findByRole('button', { name: 'Retry' });
    expect(screen.getByText(/Couldn.t load your Adventures/)).toBeTruthy();
    expect(screen.queryByText('No Adventures right now.')).toBeNull();
    retry.click();
    expect(await screen.findByText('Goblins took the smith’s daughter')).toBeTruthy();
  });

  it('shows a fetched campaign with no Adventures as empty', async () => {
    bootstrap.mockResolvedValue({ ...boot, adventures: [] });
    renderPage();
    expect(await screen.findByText('No Adventures right now.')).toBeTruthy();
  });
});
