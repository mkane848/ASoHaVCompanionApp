import type { ReactNode } from 'react';
import { TIER_LABELS, TIER_ORDER, type RollTier } from '@asohav/shared';
import { ChoiceGroup } from '../../components/ChoiceGroup.js';
import choiceStyles from '../../components/ChoiceGroup.module.css';

/** "Which tier did you roll?" (0.88.0, GitHub #235/#237). The one tier picker: Make Camp, Keep
 *  Watch, Set Out, Enjoy Downtime, a Combat Move, Take Strain, Recuperate, an incoming Strain offer
 *  and the Dying choice all use it, with the shared `TIER_LABELS` (10+ / 7–9 / 6−). It used to be
 *  rebuilt in six places with three spellings of the lowest tier, and this copy announced no
 *  choice. A `ChoiceGroup`, so the chosen tier is `aria-checked`. This app never rolls dice
 *  itself; the caller decides what a tier means. `captions` puts a line under each tier.
 *
 *  Without `chosen` the row is an **action**: each tier button applies at once (Camp Actions'
 *  Project Clock, Downtime's Pursue), so it renders plain buttons in the same look. A radio group
 *  would choose (and so act) on every arrow key. */
export function TierChoiceRow({
  onChoose,
  chosen,
  disabled,
  label,
  ariaLabel = 'Which tier did you roll?',
  ariaLabelledBy,
  captions,
  className,
}: {
  onChoose: (tier: RollTier) => void;
  chosen?: RollTier | null;
  disabled?: boolean;
  label?: ReactNode;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  captions?: Partial<Record<RollTier, ReactNode>>;
  className?: string;
}) {
  if (chosen === undefined) {
    return (
      <div className={`tap-row ${choiceStyles.row} ${choiceStyles.stretch} ${className ?? ''}`} role="group" aria-label={ariaLabelledBy ? undefined : ariaLabel} aria-labelledby={ariaLabelledBy}>
        {TIER_ORDER.map((t) => (
          <button key={t} type="button" className={`tap-inline ${choiceStyles.option}`} disabled={disabled} onClick={() => onChoose(t)}>
            <span className={choiceStyles.optionLabel}>{TIER_LABELS[t]}</span>
            {captions?.[t] && <span className={choiceStyles.caption}>{captions[t]}</span>}
          </button>
        ))}
      </div>
    );
  }

  return (
    <ChoiceGroup
      options={TIER_ORDER.map((t) => ({ value: t, label: TIER_LABELS[t], caption: captions?.[t] }))}
      value={chosen ?? null}
      onChange={onChoose}
      disabled={disabled}
      label={label}
      ariaLabel={label || ariaLabelledBy ? undefined : ariaLabel}
      ariaLabelledBy={ariaLabelledBy}
      stretch
      className={className}
    />
  );
}
