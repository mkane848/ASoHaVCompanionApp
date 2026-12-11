import { useState } from 'react';
import type { CampaignBootstrap, Library, MeResponse } from '@asohav/shared';
import { combatStartRapportDelta } from '@asohav/shared';
import { useCommitSheet, useCommitParty, useCommitEncounter } from '../../lib/mutations.js';
import { useCombatLifecycle } from '../../lib/combatLifecycle.js';
import { useLibraryWithGmContent } from '../../lib/useGmContent.js';
import { EncounterView } from './EncounterView.js';
import { myCurrentCharacter } from '../../lib/replacementHero.js';
import { CheckboxRow } from '../../components/form/CheckboxRow.js';
import styles from './CombatPanel.module.css';
import { TextInput } from '../../components/form/TextInput.js';

/** The "start form vs. live Encounter" switch, extracted from CombatPage (0.23.0) so it can also
 *  render inline on CampaignPage — Combat moved off its own navbar link and into both the GM and
 *  player views (players are the ones who apply incoming Status offers, Interpose, Recuperate,
 *  Defend, and Help, so a GM-only section would strand them). This component owns no page chrome
 *  (heading, back link, archived banner) — CombatPage and CampaignPage each supply their own,
 *  appropriate to where it's embedded. Combat is track-and-display, not enforced — see CLAUDE.md's
 *  Combat architecture note. */
export function CombatPanel({ me, campaignId, boot, library: sharedLibrary }: { me: MeResponse; campaignId: string; boot: CampaignBootstrap; library: Library }) {
  const commitSheet = useCommitSheet(campaignId, boot.membership.CharacterId ?? undefined);
  const commitParty = useCommitParty(campaignId);
  const commitEncounter = useCommitEncounter(campaignId);
  const lifecycle = useCombatLifecycle(campaignId);
  const [starting, setStarting] = useState(false);
  const [combatGoalDraft, setCombatGoalDraft] = useState('');
  const [initiatedByHeroes, setInitiatedByHeroes] = useState(false);
  const [sharedGoal, setSharedGoal] = useState(false);
  const [illPreparedOrOffBalance, setIllPreparedOrOffBalance] = useState(false);

  const isGM = boot.membership.Role === 'GM';
  // A GM adds their villain and its minions to an encounter from the Add participant modal, whose
  // Villains/NPCs tabs read `library.villains`/`npcs` — so the GM's own (and site-wide) authored
  // entries are merged in here. A Player never fetches them (the server would answer 403): they see
  // the shared library only, and the modal that needs the merge is GM-only anyway.
  const library = useLibraryWithGmContent(sharedLibrary, isGM);
  const myCharacter = myCurrentCharacter(boot);
  const archived = boot.campaign.Status === 'Archived';
  const rapportDelta = combatStartRapportDelta({ initiatedByHeroes, sharedGoal, illPreparedOrOffBalance });
  const rapportPreview = rapportDelta > 0 ? '+1 Rapport' : rapportDelta < 0 ? '−1 Rapport' : 'No Rapport change';

  if (!boot.encounter) {
    return (
      <div className={styles.empty}>
        <p className={styles.emptyText}>No Combat right now.</p>
        {isGM && !archived && (
          <div className={styles.startForm}>
            <label className={styles.label} htmlFor="combat-goal">Combat Goal</label>
            <TextInput
              id="combat-goal"
              className={styles.input}
              value={combatGoalDraft}
              onChange={(e) => setCombatGoalDraft(e.target.value)}
              placeholder="What does the party need to do to end this fight?"
            />
            <span className={styles.label}>Entering Combat (affects the party's Rapport)</span>
            <CheckboxRow checked={initiatedByHeroes} onToggle={() => setInitiatedByHeroes((v) => !v)}>
              The Heroes initiated this Combat
            </CheckboxRow>
            <CheckboxRow checked={sharedGoal} onToggle={() => setSharedGoal((v) => !v)}>
              All the Heroes share the Combat Goal
            </CheckboxRow>
            <CheckboxRow checked={illPreparedOrOffBalance} onToggle={() => setIllPreparedOrOffBalance((v) => !v)}>
              The Heroes begin ill-prepared or off-balance
            </CheckboxRow>
            <div className={styles.rapportPreview}>
              Result: <strong>{rapportPreview}</strong>
            </div>
            <button
              className={`tap-inline ${styles.startButton}`}
              disabled={starting}
              onClick={async () => {
                setStarting(true);
                const started = await lifecycle.start({ combatGoal: combatGoalDraft.trim(), initiatedByHeroes, sharedGoal, illPreparedOrOffBalance });
                setStarting(false);
                // Keep the GM's draft when the server refuses (the refusal is already toasted).
                if (!started) return;
                setCombatGoalDraft('');
                setInitiatedByHeroes(false);
                setSharedGoal(false);
                setIllPreparedOrOffBalance(false);
              }}
            >
              Start Combat
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <EncounterView
      encounter={boot.encounter}
      library={library}
      characters={boot.characters}
      mySheet={boot.mySheet}
      myCharacterId={myCharacter?.Id ?? null}
      peekSummaries={boot.peekSummaries}
      party={boot.party}
      isGM={isGM}
      archived={archived}
      commitSheet={commitSheet}
      commitEncounter={commitEncounter}
      commitParty={commitParty}
      onEnd={() => lifecycle.end(boot.encounter!.Id)}
    />
  );
}
