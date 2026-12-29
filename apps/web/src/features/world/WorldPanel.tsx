import type { CampaignBootstrap, GlossaryMatcher, Connector, PersonalPlace, PlaceOfInterest, PlaceOfInterestType, World, WorldRegion } from '@asohav/shared';
import { newId } from '@asohav/shared';
import { useCommitWorld } from '../../lib/mutations.js';
import { TagList } from '../../components/TagList.js';
import { Field } from '../../components/form/Field.js';
import { ProseField } from '../../components/form/ProseField.js';
import { InlineEdit } from '../../components/InlineEdit.js';
import { useGlossaryMatcher } from '../../lib/useGlossaryMatcher.js';
import { Select } from '../../components/form/Select.js';
import { SectionHead } from '../../components/SectionHead.js';
import { RemoveButton, type RemoveConfirm } from '../../components/RemoveButton.js';
import styles from './WorldPanel.module.css';

const PLACE_TYPES: { key: PlaceOfInterestType; label: string }[] = [
  { key: 'Area', label: 'Area' },
  { key: 'Settlement', label: 'Settlement' },
  { key: 'Landmark', label: 'Landmark' },
];

/** A short answer: reads as text and becomes an input when tapped (InlineEdit, 0.90.0, #243),
 *  instead of the permanently live `<input>` that saved on blur. Archived shows the text alone. */
function ShortField({ label, value, placeholder, readOnly, onCommit, className = '' }: {
  label: string;
  value: string;
  placeholder: string;
  readOnly: boolean;
  onCommit: (next: string) => void;
  className?: string;
}) {
  if (readOnly) return <p className={`${styles.short} ${styles.readOnly} ${value ? '' : styles.unset} ${className}`}>{value || 'Not set.'}</p>;
  return (
    <InlineEdit
      value={value}
      placeholder={placeholder}
      ariaLabel={label}
      className={`${styles.short} ${className}`}
      inputClassName={styles.shortInput}
      onCommit={(next) => { if (next !== value) onCommit(next); }}
    />
  );
}

/** Longer prose: glossary-linked text that becomes a textarea when tapped (ProseField). */
function LongField({ label, value, placeholder, readOnly, matcher, onCommit, className }: {
  label: string;
  value: string;
  placeholder: string;
  readOnly: boolean;
  matcher: GlossaryMatcher | null;
  onCommit: (next: string) => void;
  className: string;
}) {
  return (
    <ProseField
      label={label}
      className={className}
      value={value}
      placeholder={placeholder}
      disabled={readOnly}
      matcher={matcher}
      onCommit={(next) => { if (next !== value) onCommit(next); }}
    />
  );
}

/** A card field's visible label. */
function CardLabel({ children }: { children: string }) {
  return <p className={styles.cardLabel}>{children}</p>;
}

/** Removing a World entry anyone has written in asks first (owner rule, #238); an untouched
 *  blank one goes at once. */
function worldRemoveConfirm(kind: string, name: string, fields: (string | undefined)[]): RemoveConfirm | null {
  if (!fields.some((f) => f?.trim())) return null;
  return {
    title: `Remove this ${kind}?`,
    body: `${name.trim() ? `"${name.trim()}"` : `This ${kind}`} and everything written about it will be removed from the World for everyone.`,
  };
}

function RegionCard({ region, readOnly, matcher, onSave, onRemove }: { region: WorldRegion; readOnly: boolean; matcher: GlossaryMatcher | null; onSave: (r: WorldRegion) => void; onRemove: () => void }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <ShortField label="Region name" value={region.Name} placeholder="Name this region…" readOnly={readOnly} className={styles.cardName} onCommit={(next) => onSave({ ...region, Name: next })} />
        {!readOnly && (
          <RemoveButton
            label={`Remove ${region.Name || 'this region'}`}
            onRemove={onRemove}
            confirm={worldRemoveConfirm('region', region.Name, [region.Name, region.Description, region.Note])}
          />
        )}
      </div>
      <CardLabel>Description</CardLabel>
      <LongField label="Region description" className={styles.cardTextarea} value={region.Description} placeholder="Terrain type or political occupant…" readOnly={readOnly} matcher={matcher} onCommit={(next) => onSave({ ...region, Description: next })} />
      <CardLabel>A truth or rumor</CardLabel>
      <LongField label="Region note" className={styles.cardTextarea} value={region.Note} placeholder="One interesting truth or rumor about it (optional)…" readOnly={readOnly} matcher={matcher} onCommit={(next) => onSave({ ...region, Note: next })} />
    </div>
  );
}

function PlaceCard({ place, readOnly, matcher, onSave, onRemove }: { place: PlaceOfInterest; readOnly: boolean; matcher: GlossaryMatcher | null; onSave: (p: PlaceOfInterest) => void; onRemove: () => void }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <ShortField label="Place name" value={place.Name} placeholder="Name this place…" readOnly={readOnly} className={styles.cardName} onCommit={(next) => onSave({ ...place, Name: next })} />
        {!readOnly && (
          <RemoveButton
            label={`Remove ${place.Name || 'this place'}`}
            onRemove={onRemove}
            confirm={worldRemoveConfirm('place', place.Name, [place.Name, place.Description])}
          />
        )}
      </div>
      <CardLabel>Type</CardLabel>
      <Select aria-label="Place type" value={place.Type} disabled={readOnly} onChange={(e) => onSave({ ...place, Type: e.target.value as PlaceOfInterestType })}>
        {PLACE_TYPES.map((t) => (
          <option key={t.key} value={t.key}>{t.label}</option>
        ))}
      </Select>
      <CardLabel>Description</CardLabel>
      <LongField label="Place description" className={styles.cardTextarea} value={place.Description} placeholder="What's interesting about it…" readOnly={readOnly} matcher={matcher} onCommit={(next) => onSave({ ...place, Description: next })} />
    </div>
  );
}

function PersonalPlaceCard({ place, readOnly, matcher, onSave, onRemove }: { place: PersonalPlace; readOnly: boolean; matcher: GlossaryMatcher | null; onSave: (p: PersonalPlace) => void; onRemove: () => void }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <ShortField label="Personal place name" value={place.Name} placeholder="Name this place…" readOnly={readOnly} className={styles.cardName} onCommit={(next) => onSave({ ...place, Name: next })} />
        {!readOnly && (
          <RemoveButton
            label={`Remove ${place.Name || 'this place'}`}
            onRemove={onRemove}
            confirm={worldRemoveConfirm('personal place', place.Name, [place.Name, place.Event])}
          />
        )}
      </div>
      <CardLabel>Significant event</CardLabel>
      <LongField label="Significant event" className={styles.cardTextarea} value={place.Event} placeholder="An event that happened here — a celebration, a tragedy, a catalyst…" readOnly={readOnly} matcher={matcher} onCommit={(next) => onSave({ ...place, Event: next })} />
    </div>
  );
}

function ConnectorCard({ connector, readOnly, matcher, onSave, onRemove }: { connector: Connector; readOnly: boolean; matcher: GlossaryMatcher | null; onSave: (c: Connector) => void; onRemove: () => void }) {
  return (
    <div className={styles.card}>
      <div className={styles.cardHead}>
        <ShortField label="Connector name" value={connector.Name} placeholder="Name this connector…" readOnly={readOnly} className={styles.cardName} onCommit={(next) => onSave({ ...connector, Name: next })} />
        {!readOnly && (
          <RemoveButton
            label={`Remove ${connector.Name || 'this connector'}`}
            onRemove={onRemove}
            confirm={worldRemoveConfirm('connector', connector.Name, [connector.Name, connector.Description])}
          />
        )}
      </div>
      <CardLabel>Description</CardLabel>
      <LongField label="Connector description" className={styles.cardTextarea} value={connector.Description} placeholder="A road, a river, a secret path, a ley line — where does it go…" readOnly={readOnly} matcher={matcher} onCommit={(next) => onSave({ ...connector, Description: next })} />
    </div>
  );
}

/** Ruleset-V0.6.md's "Creating the World" chapter (V0.6 slice 8) — CATS plus a five-step (really
 *  six-section, see `World`'s own doc comment) collaborative map build. Any campaign member may
 *  edit anything here; there's no per-player turn enforcement (the doc's own "starting with
 *  whoever wants to speak" turn suggestions are a table convention, not something this
 *  track-and-display app enforces, the same treatment Combat's turn order already gets). */
export function WorldPanel({ campaignId, boot }: { campaignId: string; boot: CampaignBootstrap }) {
  const world = boot.world;
  const commit = useCommitWorld(campaignId);
  const archived = boot.campaign.Status === 'Archived';
  const matcher = useGlossaryMatcher();

  function set<K extends keyof World>(key: K, value: World[K]) {
    commit((d) => { d[key] = value; });
  }

  function setStartingPlace<K extends keyof World['StartingPlace']>(key: K, value: World['StartingPlace'][K]) {
    commit((d) => { d.StartingPlace[key] = value; });
  }

  return (
    <div className={styles.panel}>
      {archived && <p className={styles.archivedNote}>This campaign is archived — the World is frozen until it's unarchived.</p>}

      <SectionHead title="CATS" />
      <p className={`prose ${styles.hint}`}>
        Concept, Aim, Tone, Subject Matter — a short conversation to set expectations before you start building. Work through them in order.
      </p>
      <div className={styles.step}>
        <div className={styles.catsGrid}>
          {/* Each question is one grid item, or its label lands in the column beside its box (#301). */}
          <div>
            <Field label="Concept" htmlFor="world-concept">
              <ProseField id="world-concept" label="Concept" className={styles.textarea} value={world.Concept} disabled={archived} matcher={matcher} placeholder="What's this game, at a high level?" onCommit={(next) => { if (next !== world.Concept) set('Concept', next); }} />
            </Field>
          </div>
          <div>
            <Field label="Aim" htmlFor="world-aim">
              <ProseField id="world-aim" label="Aim" className={styles.textarea} value={world.Aim} disabled={archived} matcher={matcher} placeholder="What kind of story are you trying to tell?" onCommit={(next) => { if (next !== world.Aim) set('Aim', next); }} />
            </Field>
          </div>
          <div>
            <Field label="Tone" htmlFor="world-tone">
              <ProseField id="world-tone" label="Tone" className={styles.textarea} value={world.Tone} disabled={archived} matcher={matcher} placeholder="Serious vs. silly, action vs. drama…" onCommit={(next) => { if (next !== world.Tone) set('Tone', next); }} />
            </Field>
          </div>
          <div>
            <Field label="Subject Matter" htmlFor="world-subject-matter">
              <ProseField id="world-subject-matter" label="Subject Matter" className={styles.textarea} value={world.SubjectMatter} disabled={archived} matcher={matcher} placeholder="What ideas might come up? Any boundaries?" onCommit={(next) => { if (next !== world.SubjectMatter) set('SubjectMatter', next); }} />
            </Field>
          </div>
        </div>
      </div>

      <SectionHead title="Step 1 — Where the Adventure Begins" spaced />
      <div className={styles.step}>
        <Field label="Place name">
          <ShortField label="Place name" value={world.StartingPlace.Name} placeholder="Kaimora, Hillshire, the Forgotten Mausoleum…" readOnly={archived} onCommit={(next) => setStartingPlace('Name', next)} />
        </Field>
        <p className={styles.groupLabel}>Local details — one per player</p>
        <TagList
          items={world.StartingPlace.Details}
          onChange={(next) => setStartingPlace('Details', next)}
          addLabel="+ Detail"
          placeholder="A mysterious lighthouse, a thick forest…"
          ariaPrefix="Local detail"
          emptyText="No details yet."
        />
        {/* Three of the ruleset's questions come in twos, the second answering back to the first
            (#144): each two share a gold rule and a row. */}
        <div className={styles.prompts}>
          <div className={styles.pair} role="group" aria-label="Reputation">
            <div>
              <Field label="This place is famous for">
                <ShortField label="This place is famous for" value={world.StartingPlace.FamousFor} placeholder="Not answered yet." readOnly={archived} onCommit={(next) => setStartingPlace('FamousFor', next)} />
              </Field>
            </div>
            <div>
              <Field label="It is infamous for">
                <ShortField label="It is infamous for" value={world.StartingPlace.InfamousFor} placeholder="Not answered yet." readOnly={archived} onCommit={(next) => setStartingPlace('InfamousFor', next)} />
              </Field>
            </div>
          </div>
          <div className={styles.pair} role="group" aria-label="Resources">
            <div>
              <Field label="Its resources (natural or economic) are…">
                <ShortField label="Its resources (natural or economic) are…" value={world.StartingPlace.ResourceSituation} placeholder="Prospering, floundering, etc." readOnly={archived} onCommit={(next) => setStartingPlace('ResourceSituation', next)} />
              </Field>
            </div>
            <div>
              <Field label="Because of that, one thing happening here is">
                <ShortField label="Because of that, one thing happening here is" value={world.StartingPlace.ResourceConsequence} placeholder="Not answered yet." readOnly={archived} onCommit={(next) => setStartingPlace('ResourceConsequence', next)} />
              </Field>
            </div>
          </div>
          <div className={styles.unpaired}>
            <Field label="A notable organization or group that calls it home">
              <ShortField label="A notable organization or group that calls it home" value={world.StartingPlace.NotableOrganization} placeholder="Not answered yet." readOnly={archived} onCommit={(next) => setStartingPlace('NotableOrganization', next)} />
            </Field>
          </div>
          <div className={styles.pair} role="group" aria-label="Nearest town">
            <div>
              <Field label="The nearest neighboring town">
                <ShortField label="The nearest neighboring town" value={world.StartingPlace.NearestNeighbor} placeholder="Not answered yet." readOnly={archived} onCommit={(next) => setStartingPlace('NearestNeighbor', next)} />
              </Field>
            </div>
            <div>
              <Field label="That town's relationship with this place">
                <ShortField label="That town's relationship with this place" value={world.StartingPlace.NeighborRelationship} placeholder="Amicable, competitive, envious, charitable, etc." readOnly={archived} onCommit={(next) => setStartingPlace('NeighborRelationship', next)} />
              </Field>
            </div>
          </div>
        </div>
        <p className={styles.groupLabel}>Rumors about this place — one per player</p>
        <TagList
          items={world.StartingPlace.Rumors}
          onChange={(next) => setStartingPlace('Rumors', next)}
          addLabel="+ Rumor"
          placeholder="A bit of everyday drama, or something supernatural…"
          ariaPrefix="Starting-place rumor"
          emptyText="No rumors yet."
        />
      </div>

      <SectionHead title="Step 2 — The Surrounding Regions" spaced />
      <p className={`prose ${styles.hint}`}>A big section of land or water — by terrain, by who occupies it, or both. The first should overlap your starting place.</p>
      {world.Regions.map((r) => (
        <RegionCard key={r.Id} region={r} readOnly={archived} matcher={matcher} onSave={(next) => commit((d) => { d.Regions = d.Regions.map((x) => (x.Id === next.Id ? next : x)); })} onRemove={() => commit((d) => { d.Regions = d.Regions.filter((x) => x.Id !== r.Id); })} />
      ))}
      {!archived && (
        <button type="button" className={`tap-inline ${styles.addButton}`} onClick={() => commit((d) => { d.Regions.push({ Id: newId('rg'), Name: '', Description: '', Note: '' }); })}>
          + Region
        </button>
      )}

      <SectionHead title="Step 3 — Places of Interest" spaced />
      <p className={`prose ${styles.hint}`}>Areas, Settlements, or Landmarks — specific places the party may visit, near or far.</p>
      {world.PlacesOfInterest.map((p) => (
        <PlaceCard key={p.Id} place={p} readOnly={archived} matcher={matcher} onSave={(next) => commit((d) => { d.PlacesOfInterest = d.PlacesOfInterest.map((x) => (x.Id === next.Id ? next : x)); })} onRemove={() => commit((d) => { d.PlacesOfInterest = d.PlacesOfInterest.filter((x) => x.Id !== p.Id); })} />
      ))}
      {!archived && (
        <button type="button" className={`tap-inline ${styles.addButton}`} onClick={() => commit((d) => { d.PlacesOfInterest.push({ Id: newId('poi'), Type: 'Settlement', Name: '', Description: '' }); })}>
          + Place of Interest
        </button>
      )}

      <SectionHead title="Step 4 — Personal Places" spaced />
      <p className={`prose ${styles.hint}`}>A place each player's character calls home, or one that holds real significance to them — plus the event that made it matter.</p>
      {world.PersonalPlaces.map((p) => (
        <PersonalPlaceCard key={p.Id} place={p} readOnly={archived} matcher={matcher} onSave={(next) => commit((d) => { d.PersonalPlaces = d.PersonalPlaces.map((x) => (x.Id === next.Id ? next : x)); })} onRemove={() => commit((d) => { d.PersonalPlaces = d.PersonalPlaces.filter((x) => x.Id !== p.Id); })} />
      ))}
      {!archived && (
        <button type="button" className={`tap-inline ${styles.addButton}`} onClick={() => commit((d) => { d.PersonalPlaces.push({ Id: newId('pp'), Name: '', Event: '' }); })}>
          + Personal Place
        </button>
      )}

      <SectionHead title="Step 5 — Create Connectors" spaced />
      <p className={`prose ${styles.hint}`}>Anything that gets people or things from A to B — a road, a river, a secret path, a ley line. Aim for five or so.</p>
      {world.Connectors.map((c) => (
        <ConnectorCard key={c.Id} connector={c} readOnly={archived} matcher={matcher} onSave={(next) => commit((d) => { d.Connectors = d.Connectors.map((x) => (x.Id === next.Id ? next : x)); })} onRemove={() => commit((d) => { d.Connectors = d.Connectors.filter((x) => x.Id !== c.Id); })} />
      ))}
      {!archived && (
        <button type="button" className={`tap-inline ${styles.addButton}`} onClick={() => commit((d) => { d.Connectors.push({ Id: newId('con'), Name: '', Description: '' }); })}>
          + Connector
        </button>
      )}

      <SectionHead title="Step 6 — Start Rumors" spaced />
      <p className={`prose ${styles.hint}`}>A rumor your character has heard about any place on the map — true, false, or somewhere in between.</p>
      <div className={styles.step}>
        <TagList
          items={world.Rumors}
          onChange={(next) => set('Rumors', next)}
          addLabel="+ Rumor"
          placeholder="Something worth chasing down…"
          ariaPrefix="World rumor"
          emptyText="No rumors yet."
        />
      </div>
    </div>
  );
}
