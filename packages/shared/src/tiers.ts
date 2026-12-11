import type { RollTier } from './engine.js';

/** The three roll tiers in the order every picker and readout shows them: best first. */
export const TIER_ORDER: readonly RollTier[] = ['Tier3', 'Tier2', 'Tier1'];

/** Short tier labels for buttons and log lines (0.88.0, GitHub #235). One spelling everywhere: the
 *  lowest is `6−` with a true minus sign (owner decision 2026-12-11), matching the en dash in
 *  `7–9`. Before this the same outcome was written `6-`, `6−` and `Miss` in different places. */
export const TIER_LABELS: Readonly<Record<RollTier, string>> = { Tier3: '10+', Tier2: '7–9', Tier1: '6−' };

/** Long tier labels for rules prose (a Move's results, the printed sheet). */
export const TIER_LONG: Readonly<Record<RollTier, string>> = { Tier3: 'On a 10+', Tier2: 'On a 7–9', Tier1: 'On a miss' };
