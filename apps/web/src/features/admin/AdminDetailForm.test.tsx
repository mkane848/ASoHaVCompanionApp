// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { getCollection, seedLibrary } from '@asohav/shared';
import { adminRecordForm, isDraftDirty, useAdminUiStore } from '../../store/adminUiStore.js';
import { AdminDetailForm } from './AdminDetailForm.js';

// Some field editors (the NPC stat block) read the library themselves.
vi.mock('../../lib/useLibrary.js', () => ({ useLibrary: () => ({ data: seedLibrary() }) }));

const library = seedLibrary();

function renderForm(view: string, onSave = vi.fn()) {
  render(
    <AdminDetailForm
      col={getCollection(view)!}
      library={library}
      referencedBy={[]}
      onSave={onSave}
      onDuplicate={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
  return onSave;
}

beforeEach(() => useAdminUiStore.getState().setView('virtues'));
afterEach(cleanup);

describe('AdminDetailForm', () => {
  it('marks required fields only after a save, clears them on edit, then saves', async () => {
    useAdminUiStore.getState().createNew({ Name: '' });
    const onSave = renderForm('virtues');
    expect(screen.queryByText('Required.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Required.')).toBeTruthy();
    expect(screen.getByText('Not saved — fill in the field marked below.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Resolve' } });
    await waitFor(() => expect(screen.queryByText('Required.')).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0]).toEqual({ draft: { Name: 'Resolve' }, jsonTexts: {} });
  });

  it('keeps raw JSON text apart from the record until save', async () => {
    useAdminUiStore.getState().setView('moves');
    const result = { Description: '', Options: [], ChooseCount: 0 };
    const move = { Id: 'm-x', Name: 'Assess', Results: { Tier3: result, Tier2: result, Tier1: result }, HoldGrant: null };
    useAdminUiStore.getState().selectObject('m-x', move);
    const onSave = renderForm('moves');

    fireEvent.change(screen.getByLabelText('HoldGrant'), { target: { value: '{ "Tier3": 3 }' } });
    const { draft, jsonTexts } = adminRecordForm.state.values;
    expect(draft?.HoldGrant).toBeNull();
    expect(isDraftDirty({ draft, jsonTexts, pristine: useAdminUiStore.getState().pristine })).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].jsonTexts).toEqual({ HoldGrant: '{ "Tier3": 3 }' });
  });

  it('keeps a half-typed draft when the pane unmounts, as it does below 1024px', () => {
    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might' });
    renderForm('virtues');
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Mightier' } });
    cleanup();

    renderForm('virtues');
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe('Mightier');
  });
});
