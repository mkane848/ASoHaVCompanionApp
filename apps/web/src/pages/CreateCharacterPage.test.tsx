// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { seedLibrary, validateStartingImprovements, type CampaignBootstrap, type Improvement, type MeResponse } from '@asohav/shared';

const library = seedLibrary();
const boot = {
  membership: { Role: 'Player', CharacterId: null },
  campaign: { Name: 'Test Campaign', Status: 'Active', Phase: 'PartyCreation' },
} as unknown as CampaignBootstrap;
const me = { user: { Name: 'Mike' } } as unknown as MeResponse;

// The first legal starting pair in the seed library, taken one at a time through the stubbed picker.
const starting = library.improvements.filter((i) => i.IsStarting);
const pair = starting.flatMap((a) => starting.map((b) => [a, b] as const)).find(([a, b]) => !validateStartingImprovements([a.Id, b.Id], library.improvements))!;

const create = vi.fn();
vi.mock('../lib/useBootstrap.js', () => ({ useBootstrap: () => ({ data: boot, isLoading: false }) }));
vi.mock('../lib/useLibrary.js', () => ({ useLibrary: () => ({ data: library, isLoading: false }) }));
vi.mock('../lib/useGlossaryMatcher.js', () => ({ useGlossaryMatcher: () => null }));
vi.mock('../lib/api.js', () => ({ api: { character: { create: (...args: unknown[]) => create(...args) } } }));
vi.mock('../features/sheet/ImprovementTreePicker.js', () => ({
  ImprovementTreePicker: ({ heldIds, onTake }: { heldIds: Set<string>; onTake: (i: Improvement) => void }) => (
    <button type="button" onClick={() => onTake(heldIds.size === 0 ? pair[0] : pair[1])}>
      Take stub
    </button>
  ),
}));

const { default: CreateCharacterPage } = await import('./CreateCharacterPage.js');

beforeEach(() => create.mockReset().mockResolvedValue({}));
afterEach(cleanup);

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/c/camp-1/create']}>
        <Routes>
          <Route path="/c/:campaignId/create" element={<CreateCharacterPage me={me} />} />
          <Route path="/c/:campaignId/sheet" element={<p>Sheet page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

/** Everything the submit button waits for, leaving name and pronouns blank. */
function fillAllButIdentity() {
  fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Virtue array' })).getAllByRole('radio')[0]);
  for (const v of library.virtues) {
    const options = within(screen.getByRole('radiogroup', { name: `${v.Name} score` })).getAllByRole('radio');
    fireEvent.click(options.find((o) => !(o as HTMLButtonElement).disabled)!);
  }
  type(screen.getAllByPlaceholderText('A look…')[0], '  Tall, in a long coat  ');
  fireEvent.click(screen.getByRole('button', { name: '+ Add a look' }));
  for (const n of [1, 2, 3]) {
    for (const part of ['name', 'Skill Tag', 'Flaw Tag', 'Quest']) type(screen.getByLabelText(`Motif ${n} ${part}`), ` ${part} ${n} `);
  }
}

function takeImprovement() {
  fireEvent.click(screen.getByRole('button', { name: 'Choose an Improvement…' }));
  fireEvent.click(screen.getByRole('button', { name: 'Take stub' }));
}

describe('CreateCharacterPage form', () => {
  it('asks for a second Improvement as soon as the first is taken', () => {
    renderPage();
    expect(screen.queryByText('Choose two Hero Improvements.')).toBeNull();
    takeImprovement();
    expect(screen.getByText('Choose two Hero Improvements.')).toBeTruthy();
    takeImprovement();
    expect(screen.queryByText('Choose two Hero Improvements.')).toBeNull();
  });

  it('shows identity errors only after a submit, clears them on change, then sends the parsed payload', async () => {
    renderPage();
    fillAllButIdentity();
    takeImprovement();
    takeImprovement();
    expect(screen.queryByText('Character name is required.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create character' }));
    expect(await screen.findByText('Character name is required.')).toBeTruthy();
    expect(screen.getByText('Pronouns are required.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    type(screen.getByPlaceholderText('Their name…'), '  Vex  ');
    await waitFor(() => expect(screen.queryByText('Character name is required.')).toBeNull());
    type(screen.getByPlaceholderText('e.g. she/her, they/them…'), 'they/them');

    fireEvent.click(screen.getByRole('button', { name: 'Create character' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const [campaignId, body] = create.mock.calls[0];
    expect(campaignId).toBe('camp-1');
    expect(body).toMatchObject({
      name: 'Vex',
      pronouns: 'they/them',
      playerName: 'Mike',
      looks: ['Tall, in a long coat'],
      improvementIds: [pair[0].Id, pair[1].Id],
      loadTier: 'Normal',
    });
    expect(body.virtues).toHaveLength(5);
    expect(body.motifs[0]).toMatchObject({ motifId: null, name: 'name 1', skillTag: 'Skill Tag 1', flawTag: 'Flaw Tag 1', quest: 'Quest 1' });
    expect(await screen.findByText('Sheet page')).toBeTruthy();
  });
});
