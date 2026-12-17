import { describe, expect, it, beforeEach, vi } from 'vitest';
import { useAdminUiStore, isDraftDirty, adminRecordForm } from './adminUiStore.js';

/** The draft as the page sees it: the form's values beside the store's pristine snapshot. */
function current() {
  return { ...adminRecordForm.state.values, ...useAdminUiStore.getState() };
}

function typeField(name: string, value: unknown) {
  adminRecordForm.setFieldValue(`draft.${name}`, value);
}

/* Dirty tracking landed in 0.51.0. Before it, selectObject/setView overwrote `draft`
   unconditionally, so switching record or collection silently discarded unsaved edits. */
describe('isDraftDirty', () => {
  const record = { Id: 'v-might', Name: 'Might', Tagline: 'Physicality & Force' };

  it('is clean with nothing open', () => {
    expect(isDraftDirty({ draft: null, pristine: null, jsonTexts: {} })).toBe(false);
  });

  it('is clean immediately after loading a record', () => {
    expect(isDraftDirty({ draft: { ...record }, pristine: { ...record }, jsonTexts: {} })).toBe(false);
  });

  it('is dirty once a field differs', () => {
    expect(isDraftDirty({ draft: { ...record, Name: 'Mightier' }, pristine: { ...record }, jsonTexts: {} })).toBe(true);
  });

  it('is clean again when a field is typed back to its original value', () => {
    // Compared by serialisation, not reference — every keystroke rebuilds the draft object, so a
    // reference check would call every draft dirty forever.
    expect(isDraftDirty({ draft: { ...record }, pristine: { ...record }, jsonTexts: {} })).toBe(false);
  });

  it('is dirty on a pending JSON text edit, which never reaches draft until save', () => {
    expect(isDraftDirty({ draft: { ...record }, pristine: { ...record }, jsonTexts: { HoldGrant: '{ "10+": ' } })).toBe(true);
  });
});

describe('adminUiStore draft lifecycle', () => {
  beforeEach(() => {
    useAdminUiStore.getState().setView('virtues');
    useAdminUiStore.setState({ note: '' });
  });

  it('selectObject snapshots pristine separately from draft', () => {
    const obj = { Id: 'v-might', Name: 'Might' };
    useAdminUiStore.getState().selectObject('v-might', obj);
    typeField('Name', 'Changed');

    const s = current();
    expect(s.draft?.Name).toBe('Changed');
    expect(s.pristine?.Name).toBe('Might');
    expect(isDraftDirty(s)).toBe(true);
  });

  it('a new record is clean until typed into', () => {
    useAdminUiStore.getState().createNew({ Name: '' });
    expect(isDraftDirty(current())).toBe(false);

    typeField('Name', 'R');
    expect(isDraftDirty(current())).toBe(true);
  });

  it('duplicateDraft drops the Id, names the copy, and reads as dirty straight away', () => {
    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might', Tagline: 'Physicality & Force' });
    useAdminUiStore.getState().duplicateDraft();

    const s = current();
    expect(s.draft?.Id).toBeUndefined();
    expect(s.draft?.Name).toBe('Might (copy)');
    expect(s.draft?.Tagline).toBe('Physicality & Force');
    expect(s.selectedId).toBeNull();
    // Unlike an empty New record, a pre-filled copy has real content to lose, so abandoning it
    // has to warn — which means pristine stays null rather than cloning the copy.
    expect(isDraftDirty(s)).toBe(true);
  });

  it('duplicateDraft copies the record as saved, not as edited', () => {
    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might' });
    typeField('Name', 'Half-typed edit');
    useAdminUiStore.getState().duplicateDraft();

    // The caller puts this behind the same discard-changes confirm as any other navigation, so
    // the copy taking the edits would contradict what that confirm just said.
    expect(current().draft?.Name).toBe('Might (copy)');
  });

  it('duplicateDraft leaves an empty store alone', () => {
    useAdminUiStore.getState().duplicateDraft();
    expect(current().draft).toBeNull();
  });

  it('setDraft marks clean again — it carries the server response after a save', () => {
    useAdminUiStore.getState().createNew({ Name: '' });
    typeField('Name', 'Resolve');
    expect(isDraftDirty(current())).toBe(true);

    useAdminUiStore.getState().setDraft({ Id: 'v-new', Name: 'Resolve' });
    expect(isDraftDirty(current())).toBe(false);
  });
  it('reads as clean once an edit is typed back, unlike the form\'s own isDirty', () => {
    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might' });
    typeField('Name', 'Mighty');
    typeField('Name', 'Might');
    expect(isDraftDirty(current())).toBe(false);
  });

  it('counts a half-typed JSON field as dirty, and opening another record clears it', () => {
    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might' });
    adminRecordForm.setFieldValue('jsonTexts.HoldGrant', '{ "10+": ');
    expect(isDraftDirty(current())).toBe(true);

    useAdminUiStore.getState().selectObject('v-heart', { Id: 'v-heart', Name: 'Heart' });
    expect(current().jsonTexts).toEqual({});
    expect(isDraftDirty(current())).toBe(false);
  });

  it('opening another record drops the required-field marks of a refused save', async () => {
    useAdminUiStore.getState().createNew({ Name: '' });
    const save = vi.fn();
    await adminRecordForm.handleSubmit({ save });
    expect(save).not.toHaveBeenCalled();
    expect(adminRecordForm.state.errors).toContain('Not saved — fill in the field marked below.');

    useAdminUiStore.getState().selectObject('v-might', { Id: 'v-might', Name: 'Might' });
    expect(adminRecordForm.state.errors).toEqual([]);
  });
});
