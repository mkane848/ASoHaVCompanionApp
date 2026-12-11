import { useState } from 'react';
import { ConfirmModal } from './ConfirmModal.js';
import styles from './RemoveButton.module.css';

export type RemoveConfirm = { title: string; body: string; confirmLabel?: string };

/** The one × (0.89.0, #238). Every list that removes a row on the sheet, the campaign page,
 *  Adventure Prep and Creating the World uses it, so a removal looks and sizes the same
 *  everywhere (44×44, faint ink, the gold focus ring).
 *
 *  `confirm` is required on purpose. The owner's rule: **removing anything a player wrote asks
 *  first** (a World entry, a Secret, a Development, a Reminder, a Camp Asset, a wildcard item, a
 *  Status, a Scar, a Clock, an Adventure). Pass `null` only for something nobody typed, or for a
 *  row that is still empty, where there is nothing to lose. */
export function RemoveButton({
  label,
  onRemove,
  confirm,
  disabled = false,
  describedBy,
  className,
}: {
  /** The accessible name, e.g. "Remove reminder: Watch the door". */
  label: string;
  onRemove: () => void;
  confirm: RemoveConfirm | null;
  disabled?: boolean;
  /** Id of a hint that explains why it is disabled. */
  describedBy?: string;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`tap-inline ${styles.remove}${className ? ` ${className}` : ''}`}
        disabled={disabled}
        aria-label={label}
        aria-describedby={describedBy}
        onClick={() => (confirm ? setAsking(true) : onRemove())}
      >
        &times;
      </button>
      {asking && confirm && (
        <ConfirmModal
          title={confirm.title}
          body={confirm.body}
          confirmLabel={confirm.confirmLabel ?? 'Remove'}
          onConfirm={() => {
            setAsking(false);
            onRemove();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
