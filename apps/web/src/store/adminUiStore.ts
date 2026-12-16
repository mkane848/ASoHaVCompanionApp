import { create } from 'zustand';
import { FormApi, revalidateLogic } from '@tanstack/react-form';
import { getCollection } from '@asohav/shared';
import type { AdminView } from '../features/admin/AdminNav.js';
import { missingRequired } from '../features/admin/adminHelpers.js';

/** One library record, whatever its collection — Content Admin is generic over all of them. */
export type AdminDraft = Record<string, any>;

/** The open record's edits: `draft` is the record being edited, `jsonTexts` the raw text of any
 *  JSON field typed since it was opened (parsed into the record only at save time). */
export interface AdminRecordValues {
  draft: AdminDraft | null;
  jsonTexts: Record<string, string>;
}

/** What Save hands the form, so the page's API call runs only once the required fields pass. */
export interface AdminSaveMeta {
  save: (values: AdminRecordValues) => void;
}

/** The Content Admin record editor, as one TanStack Form (`docs/decisions.md` item 104).
 *
 *  It lives here, beside the store, rather than in a component: below 1024px the detail pane
 *  unmounts when the admin steps back to the list, and the half-typed draft has to survive that,
 *  as it did when it lived in Zustand. The store's actions below are the only things that load a
 *  record into it, so opening, creating, duplicating or saving a record resets it in the same call
 *  that changes the selection, with no effect in between.
 *
 *  Required fields are the same `schema.ts` flag the server enforces. Nothing is marked until the
 *  first Save, then the marks follow each edit (`revalidateLogic()`), and opening another record
 *  starts unmarked again. */
export const adminRecordForm = new FormApi({
  defaultValues: { draft: null, jsonTexts: {} } as AdminRecordValues,
  onSubmitMeta: { save: () => {} } as AdminSaveMeta,
  validationLogic: revalidateLogic(),
  validators: {
    onDynamic: ({ value }: { value: AdminRecordValues }) => {
      const col = getCollection(useAdminUiStore.getState().view);
      if (!col || !value.draft) return undefined;
      const missing = missingRequired(col, value.draft);
      if (missing.length === 0) return undefined;
      return {
        form: `Not saved — fill in ${missing.length === 1 ? 'the field' : `the ${missing.length} fields`} marked below.`,
        fields: Object.fromEntries(missing.map((name) => [`draft.${name}`, 'Required.'])),
      };
    },
  },
  onSubmit: ({ value, meta }) => meta.save(value),
});

function loadIntoForm(draft: AdminDraft | null) {
  adminRecordForm.reset({ draft, jsonTexts: {} });
}

interface AdminUiState {
  view: AdminView;
  selectedId: string | null;
  /** The record exactly as it was loaded, for the dirty check below. Never edited — typing changes
   *  `adminRecordForm` alone — so the two diverge the moment the admin types. */
  pristine: AdminDraft | null;
  note: string;
  setView: (v: AdminView) => void;
  selectObject: (id: string, obj: AdminDraft | null) => void;
  createNew: (initial: AdminDraft) => void;
  duplicateDraft: () => void;
  setDraft: (draft: AdminDraft | null) => void;
  setNote: (note: string) => void;
}

/** Admin-panel local/UI state — which collection/tool is showing and which record is open. The
 *  edits to that record live in `adminRecordForm` above; the library itself is server state and
 *  lives in TanStack Query. */
export const useAdminUiStore = create<AdminUiState>((set, get) => ({
  view: 'virtues',
  selectedId: null,
  pristine: null,
  note: '',
  setView: (view) => {
    set({ view, selectedId: null, pristine: null });
    loadIntoForm(null);
  },
  selectObject: (selectedId, obj) => {
    set({ selectedId, pristine: obj ? structuredClone(obj) : null });
    loadIntoForm(obj ? structuredClone(obj) : null);
  },
  // A brand-new record's pristine is its seeded shape, so typing the first character makes it
  // dirty — abandoning a half-filled new record warns exactly like abandoning an edit.
  createNew: (initial) => {
    set({ selectedId: null, pristine: structuredClone(initial) });
    loadIntoForm(initial);
  },
  /* Duplicate copies the record *as saved*, not as currently edited — so the caller can put it
     behind the same unsaved-changes guard as any other navigation, and "discard and leave" means
     the same thing here as everywhere else. `pristine` is deliberately left null rather than
     cloned: a pre-filled copy has real content to lose, unlike an empty New record, so it has to
     read as dirty from the moment it appears. */
  duplicateDraft: () => {
    const source = get().pristine ?? adminRecordForm.state.values.draft;
    if (!source) return;
    const copy = structuredClone(source);
    delete copy.Id;
    copy.Name = source.Name ? `${source.Name} (copy)` : '';
    set({ selectedId: null, pristine: null });
    loadIntoForm(copy);
  },
  // Called with the server's own returned object after a save, so this is also what marks the
  // draft clean again.
  setDraft: (draft) => {
    set({ pristine: draft ? structuredClone(draft) : null });
    loadIntoForm(draft);
  },
  setNote: (note) => set({ note }),
}));

/** Whether the open draft has unsaved changes.
 *
 *  `selectObject`/`setView` overwrote `draft` unconditionally until 0.51.0, so clicking another
 *  record — or another collection, or the browser's back button — silently threw away whatever
 *  you had typed, with no warning and no way to get it back.
 *
 *  A pending `jsonTexts` entry counts as dirty on its own: raw JSON text is held separately from
 *  `draft` and only parsed into it at save time, so a half-typed JSON field would otherwise look
 *  clean. Compared by serialisation rather than with TanStack Form's `isDirty`, which stays true
 *  after an edit is typed back to its original value. */
export function isDraftDirty(state: { draft: AdminDraft | null; pristine: AdminDraft | null; jsonTexts: Record<string, string> }): boolean {
  if (Object.keys(state.jsonTexts).length > 0) return true;
  if (!state.draft && !state.pristine) return false;
  return JSON.stringify(state.draft) !== JSON.stringify(state.pristine);
}
