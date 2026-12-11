import { useRef, useState } from 'react';
import type { Bond, Character, CharacterSheet, Library, Party } from '@asohav/shared';
import { addMotifPotential, markRapport, rewriteMotifTag } from '@asohav/shared';
import { MarkBondModal } from '../../components/MarkBondModal.js';
import { useModalA11y } from '../../lib/useModalA11y.js';
import modal from '../../styles/modal.module.css';
import styles from './EndSessionModal.module.css';
import { backdropClose } from '../../lib/backdropClose.js';
import { TextInput } from '../../components/form/TextInput.js';

type GrowthMode = 'bond' | 'tag' | 'potential';

/** "As a Party, answer the following questions" (revised V0.6, End the Session), verbatim. */
const SESSION_QUESTIONS = [
  'Did we uncover something new about the world?',
  'Did we save someone or something from certain doom?',
  'Did we learn something new about each other, or were we particularly cooperative?',
  'Did we defeat a Villain or important Enemy?',
  'Did we take strides to accomplish our Party Quest?',
] as const;

/** End the Session (V0.6 slice 4 rewrite, `WorkPlan-V0.6.md` Section A2): mark 1 or 2 party
 *  Rapport depending on how many of the table's questions hit, then each player separately
 *  chooses ONE of three ways to grow — mark a Bond, rewrite a Skill or Flaw Tag, or mark
 *  Potential on a Motif whose Quest they progressed. This replaces the old per-player Hold
 *  economy entirely ("the per-player Hold economy is gone"); `CharacterSheet.Hold` itself
 *  survives untouched for the Moves that still grant it directly (Assess the Situation, Discern
 *  the Truth — see `MoveRollHelper.tsx`), this modal just no longer grants or spends it. A full
 *  Rapport track does not open `PartyAdvanceModal` here either: V0.7 offers the Party advance only
 *  inside Make Camp (`CampAdvanceSteps`). This app has no
 *  Playbook system at all — Playbooks aren't part of the game's systems, confirmed by the repo
 *  owner (see HANDOFF) — so until the revised V0.6 it didn’t list or count the questions itself;
 *  the table answered them out loud and reported how many hit. Since slice 8 it lists the
 *  revision's five questions verbatim as yes/no toggles and works out the Rapport ("If 1-2
 *  answers are yes, mark 1 Rapport, if 3+ are yes, mark 2 Rapport"); the answers themselves
 *  aren't stored. `Party.Path` (slice 7) held the old doc's "PARTY PATH" question; the revision
 *  asks about the Party Quest instead, and `Path` stays on the type unread. */
export function EndSessionModal({
  sheet,
  library,
  bonds,
  characters,
  myCharacterId,
  commitSheet,
  commitParty,
  onPropose,
  onClose,
}: {
  sheet: CharacterSheet;
  library: Library;
  bonds: Bond[];
  characters: Character[];
  myCharacterId: string;
  commitSheet: (m: (d: CharacterSheet) => void) => void;
  commitParty: (m: (d: Party) => void) => void;
  onPropose: (bondId: string, type: 'MarkBond' | 'SpendBond', note?: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const [questionYeses, setQuestionYeses] = useState<boolean[]>([false, false, false, false, false]);
  const [partyDelta, setPartyDelta] = useState<number | null>(null);
  const [markingBond, setMarkingBond] = useState<{ bondId: string; partnerName: string } | null>(null);
  const [growthMode, setGrowthMode] = useState<GrowthMode | null>(null);
  const [growthApplied, setGrowthApplied] = useState(false);
  const [tagMotifIndex, setTagMotifIndex] = useState(0);
  const [tagCategory, setTagCategory] = useState<'Skill' | 'Flaw'>('Skill');
  const [tagExistingIndex, setTagExistingIndex] = useState<number | null>(null);
  const [tagText, setTagText] = useState('');
  const [potentialMotifIndex, setPotentialMotifIndex] = useState(0);

  // "If 1-2 answers are yes, mark 1 Rapport, if 3+ are yes, mark 2 Rapport."
  const yesCount = questionYeses.filter(Boolean).length;
  const rapportEarned: 0 | 1 | 2 = yesCount >= 3 ? 2 : yesCount >= 1 ? 1 : 0;

  function toggleQuestion(index: number) {
    setQuestionYeses((prev) => {
      const next = [...prev];
      next[index] = !next[index];
      return next;
    });
  }

  const myBonds = bonds.filter((b) => b.CharacterAId === myCharacterId || b.CharacterBId === myCharacterId);
  const partnerName = (b: Bond) => characters.find((c) => c.Id === (b.CharacterAId === myCharacterId ? b.CharacterBId : b.CharacterAId))?.Name ?? 'them';
  const existingTags = tagCategory === 'Skill' ? sheet.Motifs[tagMotifIndex]?.SkillTags ?? [] : sheet.Motifs[tagMotifIndex]?.FlawTags ?? [];

  function markParty(n: 0 | 1 | 2) {
    setPartyDelta(n);
    if (n === 0) return;
    commitParty((d) => {
      // V0.7 L2034: Rapport holds at most the track length; a mark past it is lost (owner ruling D8).
      markRapport(d, n, library.settings.RapportTrackLength);
    });
  }

  // Growth is only "chosen" once the server accepted the proposal. useBondActions.propose toasts
  // and rethrows on failure, so on a refusal the note dialog stays open for a retry; the ref stops a
  // second tap sending a duplicate while the first is in flight.
  const proposing = useRef(false);
  async function applyGrowBond(bondId: string, note: string) {
    if (proposing.current) return;
    proposing.current = true;
    try {
      await onPropose(bondId, 'MarkBond', note);
    } catch {
      return;
    } finally {
      proposing.current = false;
    }
    setMarkingBond(null);
    setGrowthApplied(true);
  }

  function applyRewriteTag() {
    commitSheet((d) => { rewriteMotifTag(d.Motifs[tagMotifIndex], tagCategory, tagExistingIndex, tagText); });
    setGrowthApplied(true);
  }

  function applyGrowPotential() {
    commitSheet((d) => { addMotifPotential(d.Motifs[potentialMotifIndex], 1, library.settings.PotentialTrackLength); });
    setGrowthApplied(true);
  }

  const dialogRef = useModalA11y<HTMLDivElement>(onClose);

  return (
    <div className={modal.backdrop} {...backdropClose(onClose)}>
      <div
        ref={dialogRef}
        className={`${modal.dialog} ${styles.dialog}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="end-session-title"
        tabIndex={-1}
      >
        <div className={modal.head}>
          <h2 id="end-session-title" className={modal.title}>End the Session</h2>
          <p className={modal.subtitle}>Mark Rapport for the party, then each player chooses one way to grow.</p>
        </div>
        <div className={modal.body}>
          <div className={styles.section}>
            <div className={styles.sectionLabel}>As a table: did you answer yes to these?</div>
            <div className={styles.questionsGrid}>
              {SESSION_QUESTIONS.map((question, i) => (
                <button
                  key={i}
                  type="button"
                  className={`tap-inline ${styles.questionButton} ${questionYeses[i] ? styles.questionYes : ''}`}
                  onClick={() => toggleQuestion(i)}
                  aria-pressed={questionYeses[i]}
                >
                  {question}
                </button>
              ))}
            </div>
            <div className={styles.rapportCalculation}>
              <div>Rapport earned: {rapportEarned === 0 ? 'None' : `${rapportEarned} Rapport`}</div>
              <button
                className={`tap-inline ${styles.choice}`}
                disabled={partyDelta !== null}
                onClick={() => markParty(rapportEarned)}
              >
                Mark Rapport
              </button>
            </div>
            {partyDelta !== null && <p className={styles.confirmed}>{partyDelta === 0 ? 'No Rapport marked this session.' : `Marked +${partyDelta} Rapport for the party.`}</p>}
          </div>

          <div className={styles.section}>
            <div className={styles.sectionLabel}>You: choose one way to grow</div>
            {growthApplied ? (
              <p className={styles.confirmed}>Growth chosen for this session.</p>
            ) : (
              <>
                <div className={`action-grid ${styles.buttonRow}`}>
                  <button className={`tap-inline ${styles.choice} ${growthMode === 'bond' ? styles.choiceOn : ''}`} onClick={() => setGrowthMode('bond')}>Grow closer with a Hero</button>
                  <button className={`tap-inline ${styles.choice} ${growthMode === 'tag' ? styles.choiceOn : ''}`} onClick={() => setGrowthMode('tag')}>Grow into your changes</button>
                  <button className={`tap-inline ${styles.choice} ${growthMode === 'potential' ? styles.choiceOn : ''}`} onClick={() => setGrowthMode('potential')}>Grow toward your goal</button>
                </div>

                {growthMode === 'bond' && (
                  <div className={styles.spendGroup}>
                    <div className={styles.spendLabel}>Mark a Bond with a party member</div>
                    {myBonds.length === 0 ? (
                      <p className={styles.empty}>No Bonds yet.</p>
                    ) : (
                      <div className={`action-grid ${styles.buttonRow}`}>
                        {myBonds.map((b) => (
                          <button key={b.Id} className={`tap-inline ${styles.spendChoice}`} onClick={() => setMarkingBond({ bondId: b.Id, partnerName: partnerName(b) })}>{partnerName(b)}</button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {growthMode === 'tag' && (
                  <div className={styles.spendGroup}>
                    <div className={styles.spendLabel}>Rewrite or update a Skill or Flaw Tag</div>
                    <div className={`tap-row ${styles.holdInputRow}`}>
                      <select className={`tap-inline ${styles.select}`} value={tagMotifIndex} onChange={(e) => { setTagMotifIndex(Number(e.target.value)); setTagExistingIndex(null); }}>
                        {sheet.Motifs.map((m, i) => <option key={i} value={i}>{m.Name || `Motif ${i + 1}`}</option>)}
                      </select>
                      <select className={`tap-inline ${styles.select}`} value={tagCategory} onChange={(e) => { setTagCategory(e.target.value as 'Skill' | 'Flaw'); setTagExistingIndex(null); }}>
                        <option value="Skill">Skill Tag</option>
                        <option value="Flaw">Flaw Tag</option>
                      </select>
                    </div>
                    {existingTags.length === 0 ? (
                      <p className={styles.empty}>No {tagCategory} Tags yet.</p>
                    ) : (
                      <div className={`tap-row ${styles.holdInputRow}`}>
                        <select className={`tap-inline ${styles.select}`} value={tagExistingIndex ?? ''} onChange={(e) => setTagExistingIndex(e.target.value === '' ? null : Number(e.target.value))}>
                          <option value="">Choose a tag to rewrite…</option>
                          {existingTags.map((t, i) => <option key={i} value={i}>Replace “{t}”</option>)}
                        </select>
                      </div>
                    )}
                    {tagExistingIndex !== null && (
                      <div className={`tap-row ${styles.holdInputRow}`}>
                        <TextInput className={`tap-inline ${styles.textInput}`} placeholder="New tag text…" value={tagText} onChange={(e) => setTagText(e.target.value)} />
                        <button className={`tap-inline ${modal.primaryAction}`} disabled={!tagText.trim()} onClick={applyRewriteTag}>Apply</button>
                      </div>
                    )}
                  </div>
                )}

                {growthMode === 'potential' && (
                  <div className={styles.spendGroup}>
                    <div className={styles.spendLabel}>Mark Potential on a Motif whose Quest you progressed</div>
                    <div className={`tap-row ${styles.holdInputRow}`}>
                      <select className={`tap-inline ${styles.select}`} value={potentialMotifIndex} onChange={(e) => setPotentialMotifIndex(Number(e.target.value))}>
                        {sheet.Motifs.map((m, i) => <option key={i} value={i}>{m.Name || `Motif ${i + 1}`}</option>)}
                      </select>
                      <button className={`tap-inline ${modal.primaryAction}`} onClick={applyGrowPotential}>Mark Potential</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <button className={`tap-inline ${modal.secondaryAction} ${styles.close}`} onClick={onClose}>
            Close
          </button>
        </div>
      </div>

      {markingBond && (
        <MarkBondModal
          partnerName={markingBond.partnerName}
          onClose={() => setMarkingBond(null)}
          onSubmit={(note: string) => applyGrowBond(markingBond.bondId, note)}
        />
      )}
    </div>
  );
}
