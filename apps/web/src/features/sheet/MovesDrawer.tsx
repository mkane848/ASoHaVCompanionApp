import { lazy, Suspense, useState } from 'react';
import type { CharacterSheet, Library, Move, MoveResults, Party } from '@asohav/shared';
import { newId, TIER_LONG } from '@asohav/shared';
import { useSheetUiStore } from '../../store/sheetUiStore.js';
import { usePanelCollapseStore } from '../../store/panelCollapseStore.js';
import { GlossaryText } from '../../components/GlossaryText.js';
import { useGlossaryMatcher } from '../../lib/useGlossaryMatcher.js';
import { useModalA11y } from '../../lib/useModalA11y.js';
import { PLAY_LOCKED_HINT } from '../../lib/phaseLabels.js';
import { presetsForMove, type ReminderPreset } from '../roll/reminderPresets.js';
import styles from './MovesDrawer.module.css';

// Lazy (revised V0.6, slice 4): the roll helper carries the whole Hero Roll builder, and the sheet's
// first load had under half a kilobyte of budget left once slice 6 shipped. The drawer only needs it
// once it is open.
const MoveRollHelper = lazy(() => import('./MoveRollHelper.js').then((m) => ({ default: m.MoveRollHelper })));

const TIER_ORDER: (keyof MoveResults)[] = ['Tier3', 'Tier2', 'Tier1'];

const groupCollapseKey = (key: string) => `moves-group-${key}`;

function groupKeyFor(m: Move): string {
  return m.VirtueId ?? (m.Kind === 'Adventure' ? 'adventure' : 'any');
}

function groupLabelFor(key: string, library: Library): string {
  if (key === 'adventure') return 'Adventure';
  if (key === 'any') return 'Any';
  return library.virtues.find((v) => v.Id === key)?.Name ?? key;
}

export function MovesDrawer({
  library,
  sheet,
  open,
  onClose,
  commit,
  party,
  commitParty,
  myName,
  otherHeroNames,
  playLocked = false,
}: {
  library: Library;
  sheet: CharacterSheet;
  open: boolean;
  onClose: () => void;
  commit: (mutator: (draft: CharacterSheet) => void) => void;
  party: Party;
  commitParty: (mutator: (draft: Party) => void) => void;
  myName: string;
  /** The other Heroes in the Party, by name, for the roll helper's Work Together section. */
  otherHeroNames: string[];
  /** Before the campaign is Playing the drawer is reference only: the roll helper (whose tier
   *  report gains the GM Drama on a 6- and whose Party Tags mark Rapport) is not mounted —
   *  so not loaded either — and the one-tap reminders, a roll's consequences, are disabled. */
  playLocked?: boolean;
}) {
  const { moveQuery: query, setMoveQuery: setQuery, moveVirtueFilter, setMoveVirtueFilter } = useSheetUiStore();
  const matcher = useGlossaryMatcher();
  const collapsedMap = usePanelCollapseStore((s) => s.collapsed);
  const toggleCollapsed = usePanelCollapseStore((s) => s.toggle);
  // Which quick-add reminders this drawer has already added (by Move and preset), so a double tap
  // can't add one twice.
  const [addedReminders, setAddedReminders] = useState<Set<string>>(new Set());
  // Called unconditionally, before the `open` early return below — this component is always
  // mounted by CharacterSheetPage (only its returned JSX toggles), which is exactly why
  // useModalA11y is a callback ref rather than a mount effect.
  const dialogRef = useModalA11y<HTMLDivElement>(onClose);
  if (!open) return null;

  // Stable regardless of the search text, so the filter row doesn't jump around while typing.
  const allGroupKeys = [...library.virtues.map((v) => v.Id), 'adventure', 'any'].filter((key) =>
    library.moves.some((m) => groupKeyFor(m) === key),
  );

  const q = query.toLowerCase();
  const searched = library.moves.filter((m) => !q || m.Name.toLowerCase().includes(q) || m.Description.toLowerCase().includes(q));

  const groups = allGroupKeys
    .filter((key) => !moveVirtueFilter || key === moveVirtueFilter)
    .map((key) => ({ key, label: groupLabelFor(key, library), moves: searched.filter((m) => groupKeyFor(m) === key) }))
    .filter((g) => g.moves.length > 0);

  function addReminder(moveId: string, moveName: string, preset: ReminderPreset) {
    const presetKey = `${moveId}|${preset.Kind}|${preset.Text}`;
    commit((d) => {
      d.Reminders = [
        ...d.Reminders,
        {
          Id: newId('rem'),
          Text: preset.Text,
          Value: preset.Value,
          Kind: preset.Kind,
          Source: moveName,
        },
      ];
    });
    setAddedReminders((prev) => new Set([...prev, presetKey]));
  }

  return (
    <>
      <div className={styles.scrim} onClick={onClose} />
      <div
        ref={dialogRef}
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="moves-drawer-title"
        tabIndex={-1}
      >
        <div className={styles.head}>
          <h2 id="moves-drawer-title" className={styles.title}>The Moves</h2>
          <button className={`tap ${styles.close}`} onClick={onClose} aria-label="Close the Moves">
            &times;
          </button>
        </div>
        <div className={styles.body}>
          {/* eslint-disable-next-line no-restricted-syntax -- a drawer's search box, styled like the Glossary's, not a form field (#243) */}
          <input className={styles.search} aria-label="Search moves" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search moves…" />

          <div className={`tap-row ${styles.filterRow}`}>
            <button
              type="button"
              aria-pressed={!moveVirtueFilter}
              className={`tap-inline ${styles.filterChip} ${!moveVirtueFilter ? styles.filterChipActive : ''}`}
              onClick={() => setMoveVirtueFilter(null)}
            >
              All
            </button>
            {allGroupKeys.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={moveVirtueFilter === key}
                className={`tap-inline ${styles.filterChip} ${moveVirtueFilter === key ? styles.filterChipActive : ''}`}
                onClick={() => setMoveVirtueFilter(moveVirtueFilter === key ? null : key)}
              >
                {groupLabelFor(key, library)}
              </button>
            ))}
          </div>

          {groups.length === 0 && <p className={styles.empty}>No moves match.</p>}

          {groups.map((g) => {
            const key = groupCollapseKey(g.key);
            const collapsed = !!collapsedMap[key];
            return (
              <div key={g.key} className={styles.group}>
                <button
                  type="button"
                  className={`tap-inline ${styles.groupHead}`}
                  onClick={() => toggleCollapsed(key)}
                  aria-expanded={!collapsed}
                >
                  <span aria-hidden className={`${styles.chevron} ${collapsed ? styles.chevronCollapsed : ''}`}>▾</span>
                  <span className={styles.groupTitle}>{g.label}</span>
                  <span className={styles.groupCount}>{g.moves.length}</span>
                </button>
                {!collapsed &&
                  g.moves.map((m) => {
                    const presets = presetsForMove(m.Id);
                    const lockedHintId = `moves-play-locked-${m.Id}`;
                    return (
                      <div key={m.Id} className={styles.move}>
                        <div className={styles.moveHead}>
                          <span className={styles.moveName}>{m.Name}</span>
                        </div>
                        <p className={styles.moveText}><GlossaryText text={m.Description} matcher={matcher} /></p>
                        {presets.length > 0 && (
                          <div className={`tap-row ${styles.reminderRow}`}>
                            {presets.map((preset) => {
                              const presetKey = `${m.Id}|${preset.Kind}|${preset.Text}`;
                              const isAdded = addedReminders.has(presetKey);
                              const signed = preset.Value > 0 ? `+${preset.Value}` : `−${Math.abs(preset.Value)}`;
                              return (
                                <div key={presetKey}>
                                  {isAdded ? (
                                    <span className={styles.reminderAdded}>Added to your reminders</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className={`tap-inline ${styles.reminderButton}`}
                                      onClick={() => addReminder(m.Id, m.Name, preset)}
                                      disabled={playLocked}
                                      aria-describedby={playLocked ? lockedHintId : undefined}
                                    >
                                      Remember {signed} {preset.Kind}
                                      <span className={styles.reminderNote}>{preset.Text}</span>
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {/* One line per Move, where the roll helper would sit, covering it and
                            the reminders above alike. */}
                        {playLocked && (m.Kind === 'Basic' || presets.length > 0) && (
                          <p id={lockedHintId} className={styles.playLocked}>{PLAY_LOCKED_HINT}</p>
                        )}
                        {m.Kind === 'Basic' && !playLocked && (
                          <Suspense fallback={null}>
                            <MoveRollHelper
                              move={m}
                              sheet={sheet}
                              library={library}
                              commit={commit}
                              party={party}
                              commitParty={commitParty}
                              myName={myName}
                              otherHeroNames={otherHeroNames}
                            />
                          </Suspense>
                        )}
                        {TIER_ORDER.map((k) => {
                          const r = m.Results[k];
                          return (
                            <div key={k} className={styles.tier}>
                              <div className={styles.tierLabel}>{TIER_LONG[k]}</div>
                              <div className={styles.tierText}><GlossaryText text={r.Description} matcher={matcher} /></div>
                              {r.Options.map((o, i) => (
                                <div key={i} className={styles.option}>
                                  <GlossaryText text={o} matcher={matcher} />
                                </div>
                              ))}
                            </div>
                          );
                        })}
                        {m.PlayerVariantResults && (
                          <div className={styles.variant}>
                            <div className={styles.variantLabel}>On a Player</div>
                            {TIER_ORDER.map((k) => {
                              const r = m.PlayerVariantResults![k];
                              return (
                                <div key={k} className={styles.tierTight}>
                                  <div className={styles.tierLabel}>{TIER_LONG[k]}</div>
                                  <div className={styles.tierText}><GlossaryText text={r.Description} matcher={matcher} /></div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
