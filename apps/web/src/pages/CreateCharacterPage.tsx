import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { revalidateLogic, useForm, useStore } from '@tanstack/react-form';
import {
  STANDARD_VIRTUE_ARRAYS,
  campaignPhase,
  characterCreationSchema,
  loadCapacityFor,
  type CampaignBootstrap,
  type CharacterCreationInput,
  type Improvement,
  type Library,
  type MeResponse,
} from '@asohav/shared';
import { useBootstrap } from '../lib/useBootstrap.js';
import { useLibrary } from '../lib/useLibrary.js';
import { useGlossaryMatcher } from '../lib/useGlossaryMatcher.js';
import { GlossaryText } from '../components/GlossaryText.js';
import { ImprovementTreePicker } from '../features/sheet/ImprovementTreePicker.js';
import { api } from '../lib/api.js';
import { replacementOpenForMe } from '../lib/replacementHero.js';
import styles from './CreateCharacterPage.module.css';
import { Loading } from '../components/Loading.js';
import { TextInput } from '../components/form/TextInput.js';

function formatArray(arr: readonly number[]): string {
  return [...arr]
    .sort((a, b) => b - a)
    .map((v) => (v > 0 ? `+${v}` : String(v)))
    .join(', ');
}

type MotifDraft = { motifId: string | null; name: string; skillTag: string; flawTag: string; quest: string };

const blankMotif = (): MotifDraft => ({ motifId: null, name: '', skillTag: '', flawTag: '', quest: '' });

/** The one character-creation screen in the app — see `docs/decisions.md` item 2 on this never
 * having existed before. Reached from a just-accepted invite (or "No character on this campaign yet"
 * in the Campaign Shell) when a Player membership has no CharacterId, once the GM has closed
 * signup and moved the campaign into the Party Creation phase. Virtue/Motifs are locked
 * everywhere else in the app once a sheet exists, so this is also the only place they're chosen. */
export default function CreateCharacterPage({ me }: { me: MeResponse }) {
  const { campaignId } = useParams<{ campaignId: string }>();
  const { data: boot, isLoading: bootLoading } = useBootstrap(campaignId);
  const { data: library, isLoading: libLoading } = useLibrary();

  if (bootLoading || libLoading || !library) {
    return <Loading variant="page" />;
  }
  if (!boot) {
    return <div className={styles.centered}>Couldn't load that campaign.</div>;
  }
  if (boot.membership.Role !== 'Player') {
    return <Navigate to={`/c/${campaignId}`} replace />;
  }
  // Replacement Hero (our interpretation, docs/decisions.md): the GM opened it for this player, so the
  // screen is reachable with a Hero already on the membership and outside Party Creation. The server
  // enforces the same conditions; this only decides which screen to show.
  const replacing = replacementOpenForMe(boot) && boot.campaign.Status === 'Active';
  if (boot.membership.CharacterId && !replacing) {
    return <Navigate to={`/c/${campaignId}/sheet`} replace />;
  }
  if (!replacing && campaignPhase(boot.campaign) !== 'PartyCreation') {
    return <Navigate to={`/c/${campaignId}`} replace />;
  }

  return <CreateCharacterForm me={me} campaignId={campaignId!} boot={boot} library={library} replacing={replacing} />;
}

/** The three free-text identity fields, rendered the same way. */
const IDENTITY_FIELDS = [
  { name: 'name', label: 'Character name', placeholder: 'Their name…' },
  { name: 'pronouns', label: 'Pronouns', placeholder: 'e.g. she/her, they/them…' },
  { name: 'playerName', label: 'Player name', placeholder: 'Your name…' },
] as const;

/** A Motif's four free-text parts, in the order they appear on its card. */
const MOTIF_TEXT_FIELDS = [
  { key: 'name', label: 'name', placeholder: 'Name this Motif…' },
  { key: 'skillTag', label: 'Skill Tag', placeholder: 'One Skill Tag…' },
  { key: 'flawTag', label: 'Flaw Tag', placeholder: 'One Flaw Tag…' },
  { key: 'quest', label: 'Quest', placeholder: 'A short-sentence Quest…' },
] as const;

function CreateCharacterForm({
  me,
  campaignId,
  boot,
  library,
  replacing,
}: {
  me: MeResponse;
  campaignId: string;
  boot: CampaignBootstrap;
  library: Library;
  replacing: boolean;
}) {
  const matcher = useGlossaryMatcher();
  const qc = useQueryClient();
  const navigate = useNavigate();

  // The Virtue array and its per-Virtue assignments are intermediate UI state that *produce* the
  // `virtues` field (see `assignVirtues`) — they don't map 1:1 onto a submitted field the way every
  // other control here does, so they stay local state.
  const [arrayIndex, setArrayIndex] = useState<number | null>(null);
  const [assignments, setAssignments] = useState<(number | null)[]>([null, null, null, null, null]);
  const [showImprovementPicker, setShowImprovementPicker] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const virtues = library.virtues;
  // The same shared schema the server's character route validates with (`docs/decisions.md` item
  // 22). TanStack Form takes it directly as a Standard Schema, so no resolver package is needed.
  const schema = characterCreationSchema(library);

  const defaultValues: CharacterCreationInput = {
    name: '',
    pronouns: '',
    playerName: me.user.Name,
    virtues: [],
    looks: [''],
    motifs: [blankMotif(), blankMotif(), blankMotif()],
    improvementIds: [],
    loadTier: 'Normal',
  };

  const form = useForm({
    defaultValues,
    // Validate the whole form on submit, then again on every change once a submit has been tried:
    // the same timing react-hook-form's default mode gave this screen before 0.92.0.
    validationLogic: revalidateLogic(),
    validators: { onDynamic: schema },
    onSubmit: async ({ value }) => {
      setSubmitError(null);
      try {
        // Send the schema's parsed output (trimmed strings, blank Looks dropped), which holds
        // exactly the fields the server re-validates — send it whole rather than re-listing them,
        // which is how `improvementIds` and `loadTier` were once dropped.
        await api.character.create(campaignId, schema.parse(value));
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['bootstrap', campaignId] }),
          qc.invalidateQueries({ queryKey: ['me'] }),
        ]);
        navigate(`/c/${campaignId}/sheet`);
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : "Couldn't create your character. Try again.");
      }
    },
  });

  const motifs = useStore(form.store, (s) => s.values.motifs);
  const improvementIds = useStore(form.store, (s) => s.values.improvementIds);
  const isSubmitting = useStore(form.store, (s) => s.isSubmitting);

  function assignVirtues(next: (number | null)[]) {
    setAssignments(next);
    form.setFieldValue(
      'virtues',
      next.every((a) => a !== null) ? virtues.map((v, i) => ({ virtueId: v.Id, score: next[i]! })) : [],
    );
  }

  function selectArray(idx: number) {
    setArrayIndex(idx);
    assignVirtues([null, null, null, null, null]);
  }

  function updateMotif(index: number, patch: Partial<MotifDraft>) {
    form.setFieldValue(`motifs[${index}]`, (prev) => ({ ...prev, ...patch }));
  }

  function selectMotif(index: number, motifId: string) {
    if (!motifId) {
      updateMotif(index, { motifId: null });
      return;
    }
    const picked = library.motifs.find((m) => m.Id === motifId);
    updateMotif(index, { motifId, name: picked ? picked.Name : '' });
  }

  function applyExample(index: number, kind: 'skillTag' | 'flawTag', value: string) {
    updateMotif(index, { [kind]: value });
  }

  function handleTakeImprovement(improvement: Improvement) {
    form.setFieldValue('improvementIds', (prev) => [...prev, improvement.Id]);
    setShowImprovementPicker(false);
  }

  // A lone Improvement has to be a Starting one, so removing the Starting half of a connected pair
  // takes its dependent with it.
  function removeImprovement(index: number) {
    form.setFieldValue('improvementIds', (prev) =>
      prev.filter((_, i) => i !== index).filter((id) => library.improvements.find((imp) => imp.Id === id)?.IsStarting),
    );
  }

  const selectedArray = arrayIndex !== null ? STANDARD_VIRTUE_ARRAYS[arrayIndex] : null;
  const rowValues = selectedArray ? [...new Set(selectedArray)].sort((a, b) => b - a) : [];

  function availableValuesFor(rowIndex: number): number[] {
    if (!selectedArray) return [];
    const counts = new Map<number, number>();
    for (const v of selectedArray) counts.set(v, (counts.get(v) ?? 0) + 1);
    assignments.forEach((a, i) => {
      if (i !== rowIndex && a !== null) counts.set(a, (counts.get(a) ?? 0) - 1);
    });
    return [...counts.entries()].filter(([, c]) => c > 0).map(([v]) => v);
  }

  const allAssigned = assignments.every((a) => a !== null);
  const mightScore = assignments[virtues.findIndex((v) => v.Id === 'v-might')] ?? 0;
  const motifsComplete = motifs.every((m) => m.name.trim() && m.skillTag.trim() && m.flawTag.trim() && m.quest.trim());

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{replacing ? 'Create your replacement Hero' : 'Create your character'}</h1>
      <p className={styles.subtitle}>{replacing ? `Joining the Party in ${boot.campaign.Name}. Your previous Hero stays in the campaign history.` : `Joining ${boot.campaign.Name}.`}</p>

      <div className={styles.card}>
        {IDENTITY_FIELDS.map((f) => (
          <form.Field key={f.name} name={f.name}>
            {(field) => (
              <>
                <label className={styles.fieldLabel}>
                  {f.label}
                  <TextInput
                    className={styles.input}
                    name={field.name}
                    value={field.state.value}
                    onChange={(e) => field.handleChange(e.target.value)}
                    onBlur={field.handleBlur}
                    placeholder={f.placeholder}
                  />
                </label>
                <FieldError errors={field.state.meta.errors} />
              </>
            )}
          </form.Field>
        ))}
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Looks</div>
        <p className={styles.cardHint}>A few phrases describing how your character appears.</p>
        <form.Field name="looks" mode="array">
          {(field) => (
            <>
              {field.state.value.map((_, i) => (
                <div key={i} className={styles.looksRow}>
                  <form.Field name={`looks[${i}]`}>
                    {(look) => (
                      <TextInput
                        className={styles.input}
                        value={look.state.value}
                        onChange={(e) => look.handleChange(e.target.value)}
                        onBlur={look.handleBlur}
                        placeholder="A look…"
                      />
                    )}
                  </form.Field>
                  {field.state.value.length > 1 && (
                    <button
                      type="button"
                      className={`tap ${styles.removeLook}`}
                      onClick={() => field.removeValue(i)}
                      aria-label="Remove this look"
                    >
                      &times;
                    </button>
                  )}
                </div>
              ))}
              <button type="button" className={`tap-inline ${styles.addLook}`} onClick={() => field.pushValue('')}>
                + Add a look
              </button>
              <FieldError errors={field.state.meta.errors} />
            </>
          )}
        </form.Field>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Choose your Virtue array</div>
        <p className={styles.cardHint}>Every character starts from one of these five arrays.</p>
        <div className={styles.arrayOptions} role="radiogroup" aria-label="Virtue array">
          {STANDARD_VIRTUE_ARRAYS.map((arr, idx) => {
            const checked = arrayIndex === idx;
            return (
              <button
                key={idx}
                type="button"
                role="radio"
                aria-checked={checked}
                className={`${styles.arrayOption} ${checked ? styles.arrayOptionSelected : ''}`}
                onClick={() => selectArray(idx)}
              >
                {formatArray(arr)}
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Assign your Virtues</div>
        <p className={styles.cardHint}>
          {selectedArray ? 'Assign each value from your chosen array to a different Virtue.' : 'Choose a Virtue array above first.'}
        </p>
        {virtues.map((v, i) => {
          const available = availableValuesFor(i);
          return (
            <div key={v.Id} className={styles.virtueRow}>
              <div className={styles.virtueInfo}>
                <span className={styles.virtueName}>{v.Name}</span>
                <span className={styles.virtueTagline}>{v.Tagline}</span>
              </div>
              <div className={styles.virtueRadios} role="radiogroup" aria-label={`${v.Name} score`}>
                {rowValues.map((val) => {
                  const checked = assignments[i] === val;
                  const disabled = !checked && !available.includes(val);
                  return (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      disabled={disabled}
                      className={`${styles.radioOption} ${checked ? styles.radioOptionSelected : ''} ${disabled ? styles.radioOptionDisabled : ''}`}
                      onClick={() => assignVirtues(assignments.map((a, idx) => (idx === i ? val : a)))}
                    >
                      {val > 0 ? `+${val}` : val}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        <form.Field name="virtues">{(field) => <FieldError errors={field.state.meta.errors} />}</form.Field>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Your three Motifs</div>
        <p className={styles.cardHint}>Each Motif is one aspect of your Hero — pick from the list or write your own, then give it a Skill Tag, a Flaw Tag, and a Quest.</p>
        <form.Field name="motifs" mode="array">
          {(field) => (
            <>
              {field.state.value.map((m, i) => {
                const canonical = m.motifId ? library.motifs.find((x) => x.Id === m.motifId) : undefined;
                return (
                  <div key={i} className={styles.motifCard}>
                    <div className={styles.motifHead}>
                      <div className={styles.cardLabel}>Motif {i + 1}</div>
                      <select className={styles.select} value={m.motifId ?? ''} onChange={(e) => selectMotif(i, e.target.value)} aria-label={`Motif ${i + 1} from the list`}>
                        <option value="">Write my own…</option>
                        {library.motifs.map((mo) => (
                          <option key={mo.Id} value={mo.Id}>{mo.Name}</option>
                        ))}
                      </select>
                    </div>
                    {MOTIF_TEXT_FIELDS.map((f) => (
                      <form.Field key={f.key} name={`motifs[${i}].${f.key}`}>
                        {(part) => (
                          <TextInput
                            className={styles.input}
                            value={part.state.value}
                            onChange={(e) => part.handleChange(e.target.value)}
                            onBlur={part.handleBlur}
                            placeholder={f.placeholder}
                            aria-label={`Motif ${i + 1} ${f.label}`}
                          />
                        )}
                      </form.Field>
                    ))}
                    {canonical && (
                      <div className={styles.motifExamples}>
                        {canonical.Description && <p className={styles.motifDescription}><GlossaryText text={canonical.Description} matcher={matcher} /></p>}
                        <ExampleChips label="Skill ideas" values={canonical.SkillTagExamples} onPick={(v) => applyExample(i, 'skillTag', v)} />
                        <ExampleChips label="Flaw ideas" values={canonical.FlawTagExamples} onPick={(v) => applyExample(i, 'flawTag', v)} />
                      </div>
                    )}
                  </div>
                );
              })}
              <FieldError errors={field.state.meta.errors} />
            </>
          )}
        </form.Field>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Hero Improvements</div>
        <p className={styles.cardHint}>
          Choose two Hero Improvements. You can only get a Starting Improvement on any Improvement Tree first. Then, for your
          second Improvement, you may choose a second Starting Improvement or an Improvement connected by a line to another
          Improvement you already have on that same tree.
        </p>
        {/* Checked on every change, not only after a submit, so "Choose two" shows as soon as the
            first is taken — as react-hook-form's `shouldValidate` did here. The pair's legality is
            the schema's `superRefine`, which the picker already enforces and submit re-checks. */}
        <form.Field name="improvementIds" mode="array" validators={{ onChange: schema.shape.improvementIds }}>
          {(field) => (
            <>
              {field.state.value.length > 0 && (
                <div className={styles.improvementList}>
                  {field.state.value.map((impId, idx) => {
                    const improvement = library.improvements.find((i) => i.Id === impId);
                    const tree = improvement ? library.improvementTrees.find((t) => t.Id === improvement.TreeId) : undefined;
                    return (
                      <div key={impId} className={styles.improvementItem}>
                        <div className={styles.improvementInfo}>
                          <span className={styles.improvementName}>{improvement?.Name}</span>
                          <span className={styles.improvementTree}>{tree?.Name}</span>
                        </div>
                        <button
                          type="button"
                          className={`tap ${styles.removeImprovement}`}
                          onClick={() => removeImprovement(idx)}
                          aria-label={`Remove ${improvement?.Name}`}
                        >
                          &times;
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                className={`tap-inline ${styles.chooseImprovement}`}
                disabled={field.state.value.length >= 2}
                onClick={() => setShowImprovementPicker(true)}
              >
                Choose an Improvement…
              </button>
              <p className={styles.cardHint}>Removing a Starting Improvement also removes one connected to it.</p>
              <FieldError errors={field.state.meta.errors} />
            </>
          )}
        </form.Field>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Starting Load</div>
        <p className={styles.cardHint}>
          3 Load is Light — +1 Speed in Combat and the Inconspicuous Boon. 5 Load is Normal. 6 Load is Heavy — −1 Speed in
          Combat and the Conspicuous Bane. Each is increased by your Might.
        </p>
        <form.Field name="loadTier">
          {(field) => (
            <>
              <div className={styles.loadTiers} role="radiogroup" aria-label="Starting Load tier">
                {library.loadTiers.map((t) => {
                  const selected = field.state.value === t.Key;
                  const capacity = loadCapacityFor(t.Key, library.loadTiers, mightScore);
                  return (
                    <button
                      key={t.Key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`${styles.loadTier} ${selected ? styles.loadTierSelected : ''}`}
                      onClick={() => field.handleChange(t.Key as CharacterCreationInput['loadTier'])}
                    >
                      <span className={styles.loadTierName}>{t.Key}</span>
                      <span className={styles.loadTierCapacity}>{capacity}</span>
                    </button>
                  );
                })}
              </div>
              <FieldError errors={field.state.meta.errors} />
            </>
          )}
        </form.Field>
      </div>

      <div className={styles.card}>
        <div className={styles.cardLabel}>Rapport &amp; Connections</div>
        <p className={styles.cardHint}>
          Rapport starts at 0 for the whole party. You'll have a Connection with every other Hero, and all Connections
          start at 0 Bond — agree each one's Connection Tag together on the Party page.
        </p>
      </div>

      {submitError && <p className={styles.error}>{submitError}</p>}

      {showImprovementPicker && (
        <ImprovementTreePicker
          library={library}
          heldIds={new Set(improvementIds)}
          onTake={handleTakeImprovement}
          onClose={() => setShowImprovementPicker(false)}
          title="Choose a starting Hero Improvement"
        />
      )}

      <button
        className={`tap-inline ${styles.submit}`}
        onClick={() => void form.handleSubmit()}
        disabled={!allAssigned || !motifsComplete || improvementIds.length !== 2 || isSubmitting}
      >
        {isSubmitting ? 'Creating…' : 'Create character'}
      </button>
    </div>
  );
}

/** A field's first error, if it has one: a Standard Schema issue from the shared zod schema, or a
 *  string from a field-level validator. Only the field's own message shows, so a Motif's per-part
 *  errors stay on that part (where the submit button's own gating already covers them), the same
 *  as react-hook-form's `errors.motifs.message` did. */
function FieldError({ errors }: { errors: readonly unknown[] }) {
  const first = errors.find((e) => e != null);
  const message = typeof first === 'string' ? first : (first as { message?: unknown } | undefined)?.message;
  return typeof message === 'string' && message ? <p className={styles.error}>{message}</p> : null;
}

function ExampleChips({ label, values, onPick }: { label: string; values: string[]; onPick: (v: string) => void }) {
  if (!values.length) return null;
  return (
    <div className={styles.exampleBlock}>
      <div className={styles.exampleLabel}>{label}</div>
      <div className={styles.exampleChips}>
        {values.map((v) => (
          <button key={v} type="button" className={styles.exampleChip} onClick={() => onPick(v)}>{v}</button>
        ))}
      </div>
    </div>
  );
}
