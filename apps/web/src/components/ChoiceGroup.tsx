import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import styles from './ChoiceGroup.module.css';

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  /** A line under the label (what the choice means: "Marks 3 segments", a Dying outcome). */
  caption?: ReactNode;
  disabled?: boolean;
}

/** A row of mutually exclusive choices (0.88.0, GitHub #237). One component for every "pick one of
 *  these" row, so the chosen option is always announced and always looks the same. Before this
 *  there were about twenty hand-built `…Button`/`…Active` pairs, and some told a screen reader
 *  nothing about which option was chosen.
 *
 *  A `role="radiogroup"` of `role="radio"` buttons with `aria-checked`, a roving tabindex (Tab
 *  enters on the chosen option, or the first), and arrow keys that move and choose, as a native
 *  radio group does. Each option is a 44px target. Name the group with `label` (visible) or
 *  `ariaLabel` / `ariaLabelledBy` when a heading elsewhere already says it.
 *
 *  For a row that may have nothing chosen and toggles off (a filter, a declared tag), use plain
 *  buttons with `aria-pressed` instead: a radio group cannot return to "none". */
export function ChoiceGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  stretch = false,
  className,
}: {
  options: readonly ChoiceOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  label?: ReactNode;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  /** Options share the row's width equally (tier rows), instead of each fitting its label. */
  stretch?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.map((o, i) => (!disabled && !o.disabled ? i : -1)).filter((i) => i >= 0);
  const chosenIndex = options.findIndex((o) => o.value === value);
  const tabStop = chosenIndex >= 0 && enabled.includes(chosenIndex) ? chosenIndex : enabled[0] ?? -1;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const pos = enabled.indexOf(index);
    if (pos < 0) return;
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = enabled[(pos + 1) % enabled.length];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === 'Home') next = enabled[0];
    else if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    onChange(options[next].value);
  }

  const labelId = useId();
  return (
    <div className={className}>
      {label && (
        <div id={labelId} className={styles.label}>
          {label}
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={label ? undefined : ariaLabel}
        aria-labelledby={label ? labelId : ariaLabelledBy}
        aria-disabled={disabled || undefined}
        className={`tap-row ${styles.row} ${stretch ? styles.stretch : ''}`}
      >
        {options.map((o, i) => {
          const checked = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={i === tabStop ? 0 : -1}
              disabled={disabled || o.disabled}
              className={`tap-inline ${styles.option} ${checked ? styles.checked : ''}`}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              <span className={styles.optionLabel}>{o.label}</span>
              {o.caption && <span className={styles.caption}>{o.caption}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
