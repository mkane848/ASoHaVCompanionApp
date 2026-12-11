import { useState } from 'react';
import type { Bond, Character, CharacterSheet, Clock, Library, Party, RollTier, StatusSeverity } from '@asohav/shared';
import { addMotifPotential, applyRecuperateEffect, canRecoverStatuses, newId, nowIso, pivotMotifQuest, tickClock } from '@asohav/shared';
import { useModalA11y } from '../../lib/useModalA11y.js';
import { useDrama } from '../../lib/useDrama.js';
import { MarkBondModal } from '../../components/MarkBondModal.js';
import { TierChoiceRow } from './TierChoiceRow.js';
import modal from '../../styles/modal.module.css';
import styles from './CampActionsModal.module.css';
import { backdropClose } from '../../lib/backdropClose.js';
import { useDraftInt } from '../../lib/useDraftInt.js';
import { NumberInput } from '../../components/form/NumberInput.js';
import { TextInput } from '../../components/form/TextInput.js';

const PURSUE_SEGMENTS: Record<RollTier, number> = { Tier3: 3, Tier2: 2, Tier1: 1 };

/** Enjoy Downtime (V0.6 slice 4 rewrite, `WorkPlan-V0.6.md` Section A2, on top of the seven-
 *  activity menu shipped against `Ruleset-V0.5.md`) — most activities are still a straight
 *  resource spend plus one mechanical effect. Everything available at Make Camp is also available
 *  here, per the doc's own wording, but this modal only covers the seven Downtime-specific
 *  activities; use the Make Camp flow for the rest (personal resource clearing, Camp Actions).
 *  Rest changed from "spend 1 Wealth to remove all Status Ranks" to "spend 1 Wealth to Recuperate
 *  without taking Strain" — the same `applyRecuperateEffect()` `StatusesPanel.tsx`'s own
 *  Recuperate action uses, with `takeStrain: false` for the one waived cost. Carouse changed from
 *  spending 1 Treasure to spending 1 Wealth, and since the revised V0.6 (slice 5) is free: "Choose
 *  another involved Hero and describe a moment the two of you share…; mark Bond." Pivot's
 *  personal branch now reaches the doc's own "as if you had marked your third Forsake" via
 *  `pivotMotifQuest()` rather than just overwriting the Quest text directly. Pivot's party branch
 *  now edits the Party Motif (pick from library.partyMotifs by Name or write own) — records the
 *  action in the Party's History. Advance is renamed to Pursue, per the revised V0.6 rule text
 *  ("starting or pursuing a long term goal or project"). */
export function EnjoyDowntimeModal({
  sheet,
  library,
  party,
  bonds,
  characters,
  myCharacterId,
  clocks,
  commitSheet,
  commitParty,
  onPropose,
  onSaveClock,
  onClose,
}: {
  sheet: CharacterSheet;
  library: Library;
  party: Party;
  bonds: Bond[];
  characters: Character[];
  myCharacterId: string;
  clocks: Clock[];
  commitSheet: (m: (d: CharacterSheet) => void) => void;
  commitParty: (m: (d: Party) => void) => void;
  onPropose: (bondId: string, note?: string) => void;
  onSaveClock: (clock: Clock) => void;
  onClose: () => void;
}) {
  const [acquireNote, setAcquireNote] = useState('');
  const acquireDraft = useDraftInt(1, 1);
  const acquireCost = acquireDraft.value;
  const [trainMotifIndex, setTrainMotifIndex] = useState(0);
  const [pivotMode, setPivotMode] = useState<'personal' | 'party'>('personal');
  const [pivotMotifIndex, setPivotMotifIndex] = useState(0);
  const [pivotDraft, setPivotDraft] = useState('');
  const [partyMotifId, setPartyMotifId] = useState(party.MotifId ?? '');
  const [partyMotifDraft, setPartyMotifDraft] = useState(party.Motif);
  const [pursueClockId, setPursueClockId] = useState('');
  const [markingBond, setMarkingBond] = useState<{ bondId: string; partnerName: string } | null>(null);
  const [restStatusId, setRestStatusId] = useState('');
  const [restTier, setRestTier] = useState<RollTier | null>(null);

  const drama = useDrama();
  const myBonds = bonds.filter((b) => b.CharacterAId === myCharacterId || b.CharacterBId === myCharacterId);
  const partnerName = (b: Bond) => characters.find((c) => c.Id === (b.CharacterAId === myCharacterId ? b.CharacterBId : b.CharacterAId))?.Name ?? 'them';
  const minorStatuses = sheet.Statuses.filter((s) => s.Severity === 'Minor');
  const slotCaps: Record<StatusSeverity, number> = {
    Minor: library.settings.MinorStatusSlots,
    Major: library.settings.MajorStatusSlots,
    Severe: library.settings.SevereStatusSlots,
  };

  function rest(tier: RollTier) {
    if ((sheet.Wealth ?? 0) < 1) return;
    if (tier === 'Tier1') {
      drama.gain('A 6− on Rest');
    }
    commitSheet((d) => {
      d.Wealth = Math.max(0, (d.Wealth ?? 0) - 1);
      const result = applyRecuperateEffect(d, restStatusId || null, tier, slotCaps, library.settings, false);
      d.Strain = result.Strain;
      d.Statuses = result.Statuses;
      d.HealingTrack = result.HealingTrack;
    });
    setRestTier(tier);
  }

  function recover() {
    commitSheet((d) => { d.Virtues.forEach((v) => { v.ConditionMarked = false; }); });
  }

  function carouse(bondId: string, note: string) {
    onPropose(bondId, note);
    setMarkingBond(null);
  }

  function acquire() {
    if ((sheet.Wealth ?? 0) < acquireCost) return;
    commitSheet((d) => {
      d.Wealth = Math.max(0, (d.Wealth ?? 0) - acquireCost);
      d.Advancement.History.unshift({ Id: newId('h'), At: nowIso(), Action: 'spent', Name: 'Acquire', Effect: acquireNote.trim() || `Spent ${acquireCost} Wealth.` });
    });
    setAcquireNote('');
  }

  function train() {
    if ((sheet.Wealth ?? 0) < 1) return;
    commitSheet((d) => {
      d.Wealth = Math.max(0, (d.Wealth ?? 0) - 1);
      addMotifPotential(d.Motifs[trainMotifIndex], 1, library.settings.PotentialTrackLength);
    });
  }

  function pivot() {
    if (pivotMode === 'personal') {
      commitSheet((d) => { pivotMotifQuest(d.Motifs[pivotMotifIndex], pivotDraft); });
      setPivotDraft('');
    } else {
      commitParty((d) => {
        d.MotifId = partyMotifId || null;
        d.Motif = partyMotifDraft.trim();
        d.History.unshift({
          Id: newId('h'),
          At: nowIso(),
          Action: 'changed',
          Name: 'Party Motif',
          Effect: `Pivoted to "${partyMotifDraft.trim()}"`,
        });
      });
      setPartyMotifDraft(partyMotifDraft.trim());
    }
  }

  const projectClocks = clocks.filter((c) => c.Kind === 'Project');

  function pursue(tier: RollTier) {
    const clock = projectClocks.find((c) => c.Id === pursueClockId);
    if (!clock) return;
    if (tier === 'Tier1') {
      drama.gain('A 6− on a Project');
    }
    const segments = PURSUE_SEGMENTS[tier];
    onSaveClock({ ...clock, SuccessMarks: tickClock(clock, segments), History: [{ Id: newId('h'), At: nowIso(), Text: `Pursued ${segments} during Enjoy Downtime (${tier}).` }, ...clock.History] });
  }

  const dialogRef = useModalA11y<HTMLDivElement>(onClose);

  return (
    <div className={modal.backdrop} {...backdropClose(onClose)}>
      <div ref={dialogRef} className={`${modal.dialog} ${styles.dialog}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="downtime-title" tabIndex={-1}>
        <div className={modal.head}>
          <h2 id="downtime-title" className={modal.title}>Enjoy Downtime</h2>
          <p className={modal.subtitle}>Do as many of these as you like or can afford.</p>
        </div>
        <div className={modal.body}>
          <div className={styles.section}>
            <div className={styles.sectionLabel}>Rest — spend 1 Wealth to Recuperate without taking Strain</div>
            {restTier ? (
              <p className={styles.hint}>Applied.</p>
            ) : !canRecoverStatuses(sheet) ? (
              <p className={styles.empty}>A Dying Hero can&rsquo;t Recuperate or recover Statuses.</p>
            ) : (sheet.Wealth ?? 0) < 1 ? (
              <p className={styles.empty}>Not enough Wealth.</p>
            ) : (
              <>
                {minorStatuses.length > 0 && (
                  <select className={`tap-inline ${styles.select}`} value={restStatusId} onChange={(e) => setRestStatusId(e.target.value)}>
                    <option value="">Don&rsquo;t remove a Minor Status</option>
                    {minorStatuses.map((s) => <option key={s.Id} value={s.Id}>Remove &ldquo;{s.Name}&rdquo;</option>)}
                  </select>
                )}
                <p className={styles.hint}>Roll +Mettle — which tier? A 6- gives the GM 1 Drama.</p>
                <TierChoiceRow chosen={restTier} onChoose={rest} />
              </>
            )}
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Recover — clear all Conditions</div>
            <button type="button" className={`tap-inline ${styles.choice}`} onClick={recover}>Recover</button>
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Carouse — mark Bond with someone involved</div>
            {myBonds.length === 0 ? <p className={styles.empty}>No Bonds yet.</p> : (
              <div className={`action-grid ${styles.row}`}>
                {myBonds.map((b) => (
                  <button key={b.Id} type="button" className={`tap-inline ${styles.choice}`} onClick={() => setMarkingBond({ bondId: b.Id, partnerName: partnerName(b) })}>
                    {partnerName(b)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Acquire — spend Wealth to procure, repair, or restock</div>
            <div className={styles.actionRow}>
              <NumberInput min={1} className={`tap-inline ${styles.numberInput}`} {...acquireDraft.inputProps} aria-label="Wealth to spend" />
              <TextInput className={`tap-inline ${styles.textInput}`} placeholder="What did you acquire?" value={acquireNote} onChange={(e) => setAcquireNote(e.target.value)} />
              <button type="button" className={`tap-inline ${styles.choice}`} disabled={(sheet.Wealth ?? 0) < acquireCost} onClick={acquire}>Acquire</button>
            </div>
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Train — spend 1 Wealth to mark Potential</div>
            <div className={styles.actionRow}>
              <select className={`tap-inline ${styles.select}`} value={trainMotifIndex} onChange={(e) => setTrainMotifIndex(Number(e.target.value))}>
                {sheet.Motifs.map((m, i) => <option key={i} value={i}>{m.Name || `Motif ${i + 1}`}</option>)}
              </select>
              <button type="button" className={`tap-inline ${styles.choice}`} disabled={(sheet.Wealth ?? 0) < 1} onClick={train}>Train</button>
            </div>
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Pivot — change a Motif as if you had marked your third Forsake, or change the Party Motif</div>
            <div className={`tap-row ${styles.row}`}>
              <button type="button" className={`tap-inline ${styles.choice} ${pivotMode === 'personal' ? styles.choiceSelected : ''}`} onClick={() => setPivotMode('personal')}>Personal</button>
              <button type="button" className={`tap-inline ${styles.choice} ${pivotMode === 'party' ? styles.choiceSelected : ''}`} onClick={() => setPivotMode('party')}>Party Motif</button>
            </div>
            {pivotMode === 'personal' ? (
              <div className={styles.actionRow}>
                <select className={`tap-inline ${styles.select}`} value={pivotMotifIndex} onChange={(e) => setPivotMotifIndex(Number(e.target.value))}>
                  {sheet.Motifs.map((m, i) => <option key={i} value={i}>{m.Name || `Motif ${i + 1}`}</option>)}
                </select>
                <TextInput className={`tap-inline ${styles.textInput}`} placeholder="New Quest…" value={pivotDraft} onChange={(e) => setPivotDraft(e.target.value)} />
                <button type="button" className={`tap-inline ${styles.choice}`} disabled={!pivotDraft.trim()} onClick={pivot}>Pivot</button>
              </div>
            ) : (
              <div className={styles.actionRow}>
                <select
                  className={`tap-inline ${styles.select}`}
                  aria-label="New Party Motif"
                  value={partyMotifId}
                  onChange={(e) => {
                    // Picking a listed Motif fills in its name, which the party may still rename.
                    setPartyMotifId(e.target.value);
                    const picked = library.partyMotifs.find((m) => m.Id === e.target.value);
                    if (picked) setPartyMotifDraft(picked.Name);
                  }}
                >
                  <option value="">Write our own</option>
                  {library.partyMotifs.map((m) => <option key={m.Id} value={m.Id}>{m.Name}</option>)}
                </select>
                <TextInput className={`tap-inline ${styles.textInput}`} placeholder={partyMotifId ? 'Name…' : 'Our Motif…'} value={partyMotifDraft} onChange={(e) => setPartyMotifDraft(e.target.value)} />
                <button type="button" className={`tap-inline ${styles.choice}`} disabled={!partyMotifDraft.trim()} onClick={pivot}>Pivot</button>
              </div>
            )}
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>Pursue — describe pursuing a long-term project, then roll + an appropriate Virtue</div>
            {projectClocks.length === 0 ? <p className={styles.empty}>No Project Clocks yet — the GM defines a new project&rsquo;s Clock.</p> : (
              <>
                <select className={`tap-inline ${styles.select}`} value={pursueClockId} onChange={(e) => setPursueClockId(e.target.value)}>
                  <option value="">Choose a project Clock…</option>
                  {projectClocks.map((c) => <option key={c.Id} value={c.Id}>{c.Title}</option>)}
                </select>
                <TierChoiceRow disabled={!pursueClockId} onChoose={pursue} />
                <p className={styles.hint}>A 6- gives the GM 1 Drama.</p>
              </>
            )}
          </div>

          <button type="button" className={`tap-inline ${modal.secondaryAction} ${styles.close}`} onClick={onClose}>Close</button>
        </div>
      </div>

      {markingBond && (
        <MarkBondModal
          partnerName={markingBond.partnerName}
          onClose={() => setMarkingBond(null)}
          onSubmit={(note) => carouse(markingBond.bondId, note)}
        />
      )}
    </div>
  );
}
