import type { ReactNode } from 'react';
import styles from './Stepper.module.css';

/** The one − value + counter (0.89.0, #236): Wealth, Treasure, Temporary Strain, a combatant's AP,
 *  a Minion group's count, Gambit charges and Work Together's other Flaw Tags. Before, each of those
 *  was hand-built with its own button size (32px or 44px), border, glyph and labels, and only two
 *  announced the new value.
 *
 *  The buttons are `tap-inline` (44×44 on a touch screen), named "Decrease {label}" and
 *  "Increase {label}", and disabled at `min` and `max`. The value is a polite live region, so a
 *  screen reader hears the result of each press. `display` replaces the shown value when it needs
 *  more than the number (AP's "3/4"); `compact` sets the value at body size for a dense row.
 *  `readOnly` shows the value alone, for the GM's peek.
 *
 *  TrackStepper (Potential, Act Breaks, Forsakes) keeps its dots, but uses these button styles. */
export function Stepper({
  label,
  value,
  min = 0,
  max,
  onChange,
  disabled = false,
  readOnly = false,
  display,
  compact = false,
  className,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  readOnly?: boolean;
  display?: ReactNode;
  /** Body-size value, for a dense row such as a Combat card. */
  compact?: boolean;
  className?: string;
}) {
  const shown = display ?? value;
  const extra = `${compact ? ` ${styles.compact}` : ''}${className ? ` ${className}` : ''}`;
  if (readOnly) {
    return <span className={`${styles.value}${extra}`}>{shown}</span>;
  }
  const atMin = value <= min;
  const atMax = max !== undefined && value >= max;
  return (
    <div className={`${styles.stepper}${extra}`} role="group" aria-label={label}>
      <button
        type="button"
        className={`tap-inline ${styles.button}`}
        disabled={disabled || atMin}
        aria-label={`Decrease ${label}`}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        &minus;
      </button>
      <span className={styles.value} aria-live="polite">{shown}</span>
      <button
        type="button"
        className={`tap-inline ${styles.button}`}
        disabled={disabled || atMax}
        aria-label={`Increase ${label}`}
        onClick={() => onChange(max === undefined ? value + 1 : Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}
