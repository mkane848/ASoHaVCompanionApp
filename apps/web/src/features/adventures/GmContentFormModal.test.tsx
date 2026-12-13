// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { seedLibrary } from '@asohav/shared';

const create = vi.fn();
vi.mock('../../lib/useGmContent.js', () => ({
  useGmContentActions: () => ({ create: (...args: unknown[]) => create(...args), update: vi.fn(), remove: vi.fn() }),
}));

// The NPC's stat-block editor reads the library for its Virtue list.
vi.mock('../../lib/useLibrary.js', () => ({ useLibrary: () => ({ data: seedLibrary() }) }));

const { GmContentFormModal } = await import('./GmContentFormModal.js');

beforeEach(() => create.mockReset().mockResolvedValue({ Id: 'npc-1' }));
afterEach(cleanup);

function renderNew() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  render(<GmContentFormModal kind="npc" onSaved={onSaved} onClose={onClose} />);
  return { onSaved, onClose };
}

describe('GmContentFormModal', () => {
  it('marks required fields only after a save, clears them on edit, then creates', async () => {
    const { onSaved } = renderNew();
    expect(screen.queryByText('Required.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(await screen.findByText('Required.')).toBeTruthy();
    expect(screen.getByText('Not saved — fill in the field marked below.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Old Mags' } });
    await waitFor(() => expect(screen.queryByText('Required.')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ kind: 'npc', scope: 'Mine', data: { Name: 'Old Mags' } });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ Id: 'npc-1' }, true));
  });

  it('closes a pristine form straight away and asks before discarding an edited one', () => {
    const first = renderNew();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(first.onClose).toHaveBeenCalledTimes(1);
    cleanup();

    const second = renderNew();
    fireEvent.click(screen.getByRole('radio', { name: /site-wide|everyone|all gms/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(second.onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Discard your changes?')).toBeTruthy();
  });

  it('shows the server error and lets the GM try again', async () => {
    create.mockRejectedValueOnce(new Error('Name already taken.'));
    renderNew();
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Old Mags' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create NPC' }));
    expect(await screen.findByText('Name already taken.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Create NPC' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
