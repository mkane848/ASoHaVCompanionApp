import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { revalidateLogic, useForm, useStore } from '@tanstack/react-form';
import type { GmContentKind, GmContentScope } from '@asohav/shared';
import { getCollection, gmContentCollectionKey } from '@asohav/shared';
import { ConfirmModal } from '../../components/ConfirmModal.js';
import { useModalA11y } from '../../lib/useModalA11y.js';
import { useGmContentActions } from '../../lib/useGmContent.js';
import { FieldEditor } from '../admin/FieldEditor.js';
import modal from '../../styles/modal.module.css';
import styles from './GmContentFormModal.module.css';
import {
  SCOPE_OPTIONS,
  UNPUBLISH_WARNING,
  blankDraft,
  changedData,
  createData,
  draftFromEntry,
  isFormDirty,
  kindNoun,
  missingRequired,
  type Draft,
  type GmEntry,
} from './gmContentUi.js';
import { backdropClose } from '../../lib/backdropClose.js';

const NO_OPTIONS: { value: string; label: string }[] = [];

/** Create or edit one GM-authored Villain or NPC. The fields are not hand-written: they are
 *  `schema.ts`'s own `villains`/`npcs` field list rendered by Content Admin's `FieldEditor`, the
 *  same declaration the server validates against, so the two authoring surfaces cannot disagree
 *  about what a Villain is. Reachable only for an entry the viewer may edit — the caller offers no
 *  Edit button on someone else's site-wide entry, and the server refuses it regardless. */
export function GmContentFormModal({
  kind,
  entry,
  onSaved,
  onDeleted,
  onClose,
}: {
  kind: GmContentKind;
  /** Present to edit; absent to create. */
  entry?: GmEntry;
  onSaved: (entry: GmEntry, created: boolean) => void;
  onDeleted?: (id: string) => void;
  onClose: () => void;
}) {
  const actions = useGmContentActions();
  const noun = kindNoun(kind);
  const fields = getCollection(gmContentCollectionKey(kind))?.fields ?? [];

  const [original] = useState<Draft>(() => (entry ? draftFromEntry(kind, entry) : blankDraft(kind)));
  const [originalScope] = useState<GmContentScope>(() => entry?.Custom?.Scope ?? 'Mine');
  const [serverError, setServerError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const scopeRef = useRef<HTMLDivElement>(null);

  const defaultValues: { draft: Draft; scope: GmContentScope } = { draft: original, scope: originalScope };
  const form = useForm({
    defaultValues,
    // Nothing is marked until the first save, then the marks follow each edit, as before 0.92.1.
    validationLogic: revalidateLogic(),
    validators: {
      onDynamic: ({ value }) => {
        const missing = missingRequired(kind, value.draft);
        if (missing.length === 0) return undefined;
        return {
          form: `Not saved — fill in ${missing.length === 1 ? 'the field' : `the ${missing.length} fields`} marked below.`,
          fields: Object.fromEntries(missing.map((name) => [`draft.${name}`, 'Required.'])),
        };
      },
    },
    onSubmit: async ({ value: { draft, scope } }) => {
      try {
        if (!entry) {
          const saved = await actions.create({ kind, scope, data: createData(kind, draft) });
          onSaved(saved, true);
          return;
        }
        const data = changedData(kind, original, draft);
        const scopeChanged = scope !== originalScope;
        if (Object.keys(data).length === 0 && !scopeChanged) {
          onClose();
          return;
        }
        const saved = await actions.update(kind, entry.Id, {
          ...(Object.keys(data).length > 0 ? { data } : {}),
          ...(scopeChanged ? { scope } : {}),
        });
        onSaved(saved, false);
      } catch (err) {
        setServerError(err instanceof Error && err.message ? err.message : `Couldn't save this ${noun}. Try again.`);
      }
    },
  });

  const draft = useStore(form.store, (s) => s.values.draft);
  const scope = useStore(form.store, (s) => s.values.scope);
  const formError = useStore(form.store, (s) => s.errors.find((e) => typeof e === 'string'));
  const busy = useStore(form.store, (s) => s.isSubmitting) || deleting;
  const dirty = isFormDirty({ original, draft, originalScope, scope });
  const setScope = (next: GmContentScope) => form.setFieldValue('scope', next);

  // Escape, a backdrop tap and Cancel all route through here, so none of them can silently throw
  // away what was typed. A pristine form closes straight away.
  const requestClose = () => {
    if (busy) return;
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  };
  const dialogRef = useModalA11y<HTMLDivElement>(requestClose);

  function save() {
    setServerError(null);
    void form.handleSubmit();
  }

  async function remove() {
    if (!entry) return;
    setConfirmingDelete(false);
    setDeleting(true);
    setServerError(null);
    try {
      await actions.remove(kind, entry.Id);
      onDeleted?.(entry.Id);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error && err.message ? err.message : `Couldn't delete this ${noun}. Try again.`);
      setDeleting(false);
    }
  }

  // A radio group built from buttons (this app uses no native checkboxes/radios — see
  // CheckboxRow): arrow keys move the selection and focus together, and only the chosen option is
  // in the tab order, which is what a native radio group does.
  function onScopeKey(e: KeyboardEvent<HTMLDivElement>) {
    const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
    const back = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
    if (!forward && !back) return;
    e.preventDefault();
    const at = SCOPE_OPTIONS.findIndex((o) => o.value === scope);
    const next = SCOPE_OPTIONS[(at + (forward ? 1 : -1) + SCOPE_OPTIONS.length) % SCOPE_OPTIONS.length]!;
    setScope(next.value);
    scopeRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[SCOPE_OPTIONS.indexOf(next)]?.focus();
  }

  const unpublishing = originalScope === 'SiteWide' && scope === 'Mine';

  return (
    <>
      <div className={modal.backdrop} {...backdropClose(requestClose)}>
        <div
          ref={dialogRef}
          className={`${modal.dialog} ${styles.dialog}`}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="gm-content-title"
          tabIndex={-1}
        >
          <div className={modal.head}>
            <h2 id="gm-content-title" className={modal.title}>{entry ? `Edit ${noun}` : `New ${noun}`}</h2>
            <p className={modal.subtitle}>
              Add it to Adventures and Combats in any campaign you run.
            </p>
          </div>
          <div className={`${modal.body} ${styles.form}`}>
            {formError && <div role="alert" className={styles.formError}>{formError}</div>}
            {serverError && <div role="alert" className={styles.formError}>{serverError}</div>}

            {fields.map((f) => (
              <form.Field key={f.name} name={`draft.${f.name}`}>
                {(field) => (
                  <FieldEditor
                    field={f}
                    value={field.state.value}
                    options={NO_OPTIONS}
                    onChange={field.handleChange}
                    error={field.state.meta.errors.find((e) => typeof e === 'string')}
                  />
                )}
              </form.Field>
            ))}

            <div className={styles.scope}>
              <span id="gm-content-scope-label" className={styles.scopeLabel}>Who can use it</span>
              <div
                ref={scopeRef}
                role="radiogroup"
                aria-labelledby="gm-content-scope-label"
                className={styles.scopeOptions}
                onKeyDown={onScopeKey}
              >
                {SCOPE_OPTIONS.map((o) => {
                  const on = scope === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      className={`${styles.scopeOption} ${on ? styles.scopeOptionOn : ''}`}
                      onClick={() => setScope(o.value)}
                    >
                      <span className={styles.scopeTitle}>{o.title}</span>
                      <span className={styles.scopeDescription}>{o.description}</span>
                    </button>
                  );
                })}
              </div>
              {unpublishing && <p className={styles.scopeWarning}>{UNPUBLISH_WARNING}</p>}
            </div>

            <div className={`action-grid ${styles.actions}`}>
              <button type="button" className={`tap-inline ${styles.save}`} disabled={busy} onClick={save}>
                {busy ? 'Saving…' : entry ? 'Save changes' : `Create ${noun}`}
              </button>
              <button type="button" className={`tap-inline ${styles.secondary}`} disabled={busy} onClick={requestClose}>
                Cancel
              </button>
              {entry && (
                <button type="button" className={`tap-inline ${styles.delete}`} disabled={busy} onClick={() => setConfirmingDelete(true)}>
                  Delete
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {confirmingDelete && entry && (
        <ConfirmModal
          title={`Delete "${entry.Name || `this ${noun}`}"?`}
          body={
            entry.Custom?.Scope === 'SiteWide'
              ? `This removes the ${noun} for every GM. Adventures that use it will show it as unavailable, and it can't be undone.`
              : `This removes the ${noun} from every campaign you run. Adventures that use it will show it as unavailable, and it can't be undone.`
          }
          confirmLabel="Delete"
          onConfirm={remove}
          onCancel={() => setConfirmingDelete(false)}
        />
      )}
      {confirmingDiscard && (
        <ConfirmModal
          title="Discard your changes?"
          body={entry ? `What you changed in this ${noun} won't be saved.` : `This new ${noun} hasn't been saved yet.`}
          confirmLabel="Discard"
          cancelLabel="Keep editing"
          onConfirm={onClose}
          onCancel={() => setConfirmingDiscard(false)}
        />
      )}
    </>
  );
}
