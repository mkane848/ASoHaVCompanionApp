# Decisions and judgment calls

Why an ambiguous, contradictory or silent source document was resolved the way it was. This is the
record that stops a later session "fixing" a deliberate choice, and it is the reason this project
can answer *why* as well as *what*.

Numbering is unchanged from when these lived in `README.md`, so every existing citation — in source
comments, in `CHANGELOG.md`, in `HANDOFF.md`, in `apps/web/scripts/bundle-budget.mjs` — still
resolves. **Do not renumber.** Append.

Some items describe behaviour that has since been retired or renamed; those carry a marker saying
so rather than being rewritten, because the decision is the historical record and editing it would
destroy the thing being recorded.

_Linked from `AGENTS.md`. Current behaviour lives in [`architecture/`](architecture/README.md)._

---

## Architecture notes / judgment calls

A few places where I filled a gap or resolved a conflict the handoff flagged as open. Flagging
these rather than burying them:

1. **The two prototype files disagree on how Kin/Forge changes are written.** `Campaign.dc.html`
   correctly routes every Bond change through `proposeBondChange`; `CharacterSheet.dc.html`'s
   Kin pips and Forge button mutate `KinTrack`/`BondLevel` directly, bypassing the handshake
   entirely. The README's own prose ("Any Bond change — mark Kin, spend Kin, Forge — is
   submitted as a proposal, not a write") is unambiguous, and the server enforces this for
   all three change types. So the sheet's Kin & Bonds panel now shows read-only Kin pips and
   "Propose…" buttons, matching the Campaign Shell — I treated the sheet prototype's direct
   writes as the bug. **Partially revisited in `0.5.0` — see item 7**: Spend Kin specifically no
   longer goes through this handshake, though Mark Kin and Forge Bond still do.
2. **No character-creation flow** — revisited in `0.7.0`, see below. Originally (through
   `0.5.1`): the design's four premade characters map 1:1 to the four non-GM seed accounts;
   inviting a new player and standing up a fresh character (Virtue spread, starting Theme,
   ability picks) wasn't a screen the handoff designed, so invite send/revoke worked as
   specified but turning an accepted invite into a new character was out of scope.
   **`0.7.0`** added the accept/decline/redeem-by-code side of the invite flow, plus the one
   character-creation screen in the app (`apps/web/src/pages/CreateCharacterPage.tsx`),
   reached when a Player membership has no `CharacterId` yet. Scoped deliberately narrow rather
   than a full chargen system: a player names their character, assigns a standard Virtue array
   across the five Virtues, and picks a starting Theme from the library. Skills, Abilities,
   Items, and Armor start empty, same as everywhere else in the app that still has no picker for
   those. The Virtue/Theme lock described in CLAUDE.md ("Virtue scores and Theme are read-only
   on the sheet") still holds from that point on — this is a one-time creation step, not a
   loophole back into free editing. **Revisited in `0.20.0`**: the single array this originally
   shipped with (`2, 1, 0, 0, -1`, inferred from the multiset every premade character in
   `seedPlay.ts` happened to share, since the handoff docs never actually specified one) turned
   out to be incomplete — the repo owner confirmed the real rule is five valid starting arrays
   (`STANDARD_VIRTUE_ARRAYS` in `packages/shared/src/logic.ts`), not one. The screen now has the
   player choose which array to assign from before the same per-Virtue assignment grid; the old
   array isn't among the five and is no longer accepted at creation (existing `seedPlay.ts`
   characters are unaffected, since this validation only ever runs at creation time).
3. **Sheet-level "Reset to seed" and campaign-level "Reset campaign data" were dropped.** They
   were prototype-only affordances for demoing against localStorage. Against a real shared
   database they'd let one player nuke everyone's data, so I kept the admin panel's
   library-only reset (safe — content, not play state) and cut the other two.
4. **Real-time transport is Supabase Realtime**, not a hand-rolled WebSocket layer — the client
   (`useLiveCampaign`) subscribes directly to Postgres change events on `party`/`bonds`/
   `character_sheets` (filtered by `campaign_id`) and `library` (global). There's no server-side
   broadcast code at all: Realtime evaluates each table's existing RLS SELECT policy per
   subscribing client, so a player only receives sheet-change events for their own sheet (or
   any sheet, if they're the GM) and campaign-scoped events for campaigns they belong to — the
   same authorization the REST routes already enforce, for free. `character_sheets` picked up a
   `campaign_id` column (`supabase/migrations/20260802175446_sheet_campaign_id.sql`) specifically so
   Realtime's equality-only filters could scope it by campaign; it wasn't there before since
   sheets were only ever looked up by `character_id`.
5. **Auth is Supabase Auth**: email + password, handled by Supabase directly from the browser
   (no server-side password storage). The Express server verifies the resulting JWT and enforces
   authorization itself — see `apps/server/src/auth.ts` and the RLS note in
   `supabase/migrations/20260802163411_init.sql`. No email delivery customization, password reset flow, or
   OAuth wired up yet.
6. **The Bond handshake's propose/accept/reject now takes a real row lock.** `withBondLock`
   (`apps/server/src/repo.ts`) opens a direct Postgres connection via `pg`/`DATABASE_URL`
   (`apps/server/src/pgPool.ts`) and runs `SELECT ... FOR UPDATE` inside a transaction, so two
   concurrent requests against the same Bond serialize instead of racing on a plain
   check-then-write. Everything else in the app still goes through `supabase-js` (PostgREST),
   which doesn't support holding a lock across a read and a write. **Not runtime-verified**: the
   development sandbox this was written in has no raw TCP egress (HTTPS-proxied only), so this
   couldn't be smoke-tested against the live database before merging — worth confirming end to
   end once it's running somewhere with normal network access.
7. **Spending Kin is unilateral; Mark Kin and Forge Bond are not.** Item 1 above unified all three
   Bond change types under one handshake, reasoning purely from data integrity ("two people can
   write one record"). The game's own rules text draws a real distinction the software design
   didn't carry forward: "either PC on the Bond Track can spend Kin," versus Forging, which
   explicitly needs both players to agree. `0.5.0` split this out — `SpendKin` now applies
   immediately (`applySpendKin()` — renamed `applySpendBond()` in `0.28.0` with the rest of the
   Kin→Bond vocabulary — in `packages/shared/src/logic.ts`, invoked directly from the
   `/propose` route rather than being staged as a `PendingChange`) and is recorded to `Bond.History`
   with a `'spent'` action, while `MarkKin` and `ForgeBond` still go through
   propose/accept/reject exactly as before. `withBondLock`'s row lock (item 6) still serializes
   concurrent writes to the same Bond regardless of type, so this doesn't reopen a race condition
   — it only removes the *approval* step for this one action.
8. **Kin is a real Advancement track, not a gap.** `0.5.0`'s Admin nav reorg (item above, and
   `CHANGELOG.md` 0.5.0's "Judgment calls") split Advancements into Potential/Rapport only,
   reasoning "there's no Kin library content to administer." `Planning Docs/archive/Advancements.md`
   says otherwise: it frames Potential/Kin/Rapport as three parallel Advancement categories —
   Personal, Social, Party — and describes Forging a Bond as picking "a Bond Move from the list of
   Bond Moves available to your Bond Level," the same shape as Potential/Rapport's "choose one
   option from your Playbook's advancement list," just scoped to a *pair* of characters instead of
   one character or the whole party (`AdvancementTrack` and `ADVANCEMENT_TRACK_SCOPE` in
   `packages/shared/src/types.ts` now say this explicitly). Confirmed with the repo owner that
   Forge-a-Bond should stay the freeform "write it together" move rather than becoming a pick from
   authored library content — that part of the earlier judgment call was right — so
   `packages/shared/src/schema.ts`'s `advancements` collection still only offers `Potential`/
   `Rapport` in its `Track` enum, and nothing changed about how Forging works. What changed is
   classification: Content Admin's Advancements group now has a third **Kin** entry
   (`KinAdvancementView.tsx`) alongside Potential/Rapport, explaining Kin is handled live through
   the Bond handshake rather than authored content, and giving Kin a permanent place in the nav for
   whatever Kin-specific content or rules land later instead of it being absent.

   **V0.5 confirms this reasoning was right, and keeps the shape unchanged.** Bond (the renamed Kin
   track — item 20/29 below) still has no authored library content the way Potential/Rapport do:
   Forging stays a freeform move, not a picker, per the same repo-owner call preserved above.

   **Correction, slice 4 (`0.31.0`): the "tiered Bond Improvements keyed to Bond Level" this item
   used to predict here never actually existed in the source document.** That was this item's own
   inference from V0.5's "Bond Track + Improvements" *header* — nobody had opened the section
   underneath it to check. Slice 4 did, while building the real Hero Improvement Tree model, and
   found it reads "Here that is!" with nothing else at all: no tiers, no tree names, no Bond-Level
   keying, no content of any kind — a bigger gap than Hero's 25 named-but-empty trees, which at
   least have names and themes to seed placeholders against. `BondAdvancementView.tsx`'s
   explanatory, no-CRUD framing was therefore left exactly as it was rather than rebuilt into
   Improvement-tree CRUD — there is nothing to build a picker or an admin screen for. See
   `HANDOFF.md` open issue 12 and item 30 below for the full slice-4 writeup.

   **The Kin → Bond rename shipped in `0.28.0`**; the track is `Bond` throughout code, and this
   item's reasoning about why it carries no authored library content still holds.

   > **V0.5:** Bond Improvements are named in the rules the same way Hero and Party Improvements
   > are, but — unlike Hero's 25 trees — no tree names or node content exist anywhere in the source
   > document to build against. **Not built, and not scoped to any slice** until the repo owner
   > authors real content for it. See `HANDOFF.md` open issue 12.
9. **The glossary is its own collection, not a `Description` field reused across existing
   entities.** Requested by the repo owner: inline tap-to-reveal definitions for rules terms and
   phrases appearing in authored sheet text (`packages/shared/src/glossary.ts`,
   `apps/web/src/components/GlossaryText.tsx`). The obvious shortcut — add a `Definition` field to
   `conditions`/etc. and link straight to it — doesn't cover most of what actually needed linking:
   general mechanics like "Kin," "Rapport," "Hold," and even "Condition" itself (the mechanic, as
   opposed to any of the five specific per-Virtue Conditions) have no single matching entity
   anywhere in the library. `glossary` is a freestanding `{ Id, Name, Aliases, Definition }`
   collection instead, matched into text by name/alias rather than by reference, so authoring a
   term doesn't require going back and tagging every field that happens to mention it. Matching is
   deliberately case-sensitive (only capitalized, Title-Case occurrences link) rather than matching
   every casing — this game's rules text always capitalizes its proper nouns, so requiring that
   casing is what keeps common English words that happen to share a term's spelling from getting
   linked by accident. A linked term renders as a `<span role="button">`, not a real `<button>`:
   the app's touch-target rule (`apps/web/scripts/responsive-smoke.mjs`, see CLAUDE.md) requires
   44×44 hit areas on touch, and multiple glossary terms often sit close together in one sentence
   (e.g. Offer Solace's "mark Potential, clear a Condition, or shift a Status") — real 44px hit
   boxes on adjacent inline words would overlap each other, the same failure mode `.tap-inline`
   (`apps/web/src/styles/layout.css`) was built to avoid for chip rows, just inside a sentence
   instead of a row. Inline text targets are WCAG's own documented exception to minimum target
   size (2.5.8) for exactly this reason.
10. **Campaign phase (`0.12.0`) is a separate field from `Status`, not an expanded `Status` enum.**
    The obvious shortcut — fold `'Signup' | 'PartyCreation' | 'Playing'` into `Status` alongside
    `'Active'`/`'Archived'` — was rejected: `Status` is purely the GM's archive/freeze toggle, and
    every existing `assertCampaignActive()` call site already means "not archived." Overloading it
    with setup-workflow states would force re-auditing every one of those call sites for a meaning
    that was never in question. `Campaign.Phase` is additive and orthogonal instead — a campaign
    can be `Archived` at any `Phase`. It's optional on the type (`campaignPhase()` in
    `packages/shared/src/logic.ts` defaults a missing value to `'PartyCreation'`) so pre-existing
    fixtures and already-running campaigns aren't retroactively locked out of character creation;
    see the migration `20260808202244_campaign_phase.sql` comment for why that default isn't `'Signup'` or
    `'Playing'`.
11. **The GM confirms "Start playing" manually rather than the campaign auto-advancing once
    everyone's ready.** `partyReadiness()` computes the "N / M ready" count purely as a readout;
    nothing flips `Phase` to `'Playing'` on its own. Mirrors the Archive button's existing
    pattern (a GM-only action with a `ConfirmModal` on the consequential direction) rather than
    introducing a new "the server decides when to start" mechanism, and lets a GM start early
    (with a confirmation) if a straggler is holding things up.
12. **Reconciling the working design doc for the `0.13.0` game-engine slice.** `Planning Docs/`
    gained a large, messy running design doc mid-project — 14,000+ lines spanning a real rulebook
    draft, GM-facing brainstorming, other-game inspiration notes, and at least one wholesale
    abandoned earlier exploration (a section literally titled "FINAL SYSTEM IDENTITY" that uses
    Stat/Tag/Stress vocabulary matching nothing else in the doc or the app — treated as
    superseded, confirmed with the repo owner). Where the doc contradicted itself, resolved with
    the repo owner directly rather than guessed: the doc's "Crumble" mechanic (leave the
    scene/unconscious, +Vulnerable 4 in Combat) is a renamed exploration of the same trigger as
    the already-shipped **Dishonored** — kept the Dishonored name, folded Crumble's effects into
    it. The doc also describes three successive Combat drafts (V1 → V2.1 → V2.2); V2.2 is the
    one to build against whenever Combat gets its own slice — it's the most recent (enemy stat
    blocks + Toughness only appear there) and resolves an open question V1 leaves unresolved (the
    "Defiant Goal" mechanic). Several mechanics the doc leaves as open questions in its own text —
    whether "do harm"/"do magic" need their own Basic Move, whether Armor should be modeled as a
    Status, "Find Your Need," "Finish a Minion," whether re-marking an already-marked Condition
    should award Potential — are deliberately **not** implemented; noted here and in `HANDOFF.md`
    as deferred rather than guessed at.

    **Never actually in this repository.** Verified for the V0.5 adoption (`2026-09-01`) against
    `git ls-files`, deleted-file history, and disk: no file anywhere near 14,000 lines exists, or
    ever existed, in this repo's tracked history — the largest rules file actually present was
    `Planning Docs/archive/TheMoves.md` at 334 lines, and only this file's own prose contains the
    string "FINAL SYSTEM IDENTITY." For thirteen versions (`0.13.0` through `0.27.0`) the shipped
    Combat implementation described above was unverifiable against its own stated source — recorded
    here as history and a closed gap, not an accusation: the decisions made at the time were
    reasonable calls against a document a later reader simply cannot open.
    `Planning Docs/archive/Ruleset-V0.5.md` was adopted as that missing document's successor and closed the
    gap; see item 29 below for the adoption itself.

    **V0.5 reverses the Crumble/Dishonored merge decided above.** It keeps the name Crumble (not
    Dishonored) for this trigger, and adds an effect neither the missing doc nor the shipped app
    ever had: clearing one Condition when Crumble triggers, on top of the already-shipped
    Vulnerable 4 in Combat (item 19 below).

    **This shipped in `0.28.0`.** Crumble replaced Dishonored, and — more consequentially than a
    rename — stopped being derived state. Having all five Conditions marked is now a legal state;
    Crumble fires on the *next attempted mark*, clears one Condition, and grants Vulnerable 4 when
    it happens in Combat. See CLAUDE.md's rules-engine section for why that forced
    `markCondition()` to become the single funnel for marking a Condition. Worth noting the
    seeded `g-dishonored` glossary text had been V0.5-correct all along — it said "a **sixth**
    Condition with all five already marked" while `isDishonored()` (retired `0.28.0`, replaced by
    `allConditionsMarked()`) fired at the fifth. The prose
    was right and the code was wrong.
13. **This app will never roll dice for the player, by explicit product decision** — confirmed
    directly with the repo owner rather than assumed. `packages/shared/src/engine.ts` computes and
    displays a roll's full modifier breakdown (Virtue, Condition penalty, highest Status,
    applicable Ability bonuses, each labeled with its source) and, once told which tier a
    physically-rolled roll landed in (or a reported d6 for formulas like "1d6 + Mettle"), applies
    the resulting mechanical change. The randomness itself always happens at the table.
14. **Background-connection confirm/deny (the outline's "similar confirm/deny menus" alongside the
    Bond handshake) is a placeholder, not built, in `0.12.0`.** The Bond propose/accept/reject
    shape (`packages/shared/src/logic.ts`, `apps/server/src/repo.ts`'s `withBondLock`) is a close
    template — a locked shared record, one `PendingChange` slot, asymmetric accept/reject — but a
    new record type and its own row-lock helper is real scope, deferred rather than rushed; see
    `HANDOFF.md`. The character-creation screen ships a static "Rapport & Kin" info card instead.
15. **Combat (`0.14.0`) is track-and-display, not enforced, confirmed with the repo owner before
    building.** The app shows whose turn it is, AP, Range, and Statuses live to everyone, but
    never blocks an action — no "it's not your turn" lockouts. Built against Combat Basics V2.2
    (item 12's canonical draft). Three real decisions made scoping this, all confirmed with the
    repo owner rather than assumed:
    - **Range is theater-of-the-mind bands** (Melee/Close/Far/Very Far/Out of Range), not a
      rendered grid — a real map/mini-VTT is out of scope for this app. The doc's Maneuver
      (up to 6 squares) vs. Shift (up to 2 squares) distinction doesn't translate cleanly to
      bands; `shiftRange()` in `packages/shared/src/combat.ts` picks one generic 1-band reposition
      rather than guessing at an exact square-to-band conversion — flagged as an interpretation in
      that file's own comment, not silently invented.
    - **A PC's Statuses stay on their own `CharacterSheet`** (single source of truth, same as
      everywhere else) rather than being duplicated onto the Combat record — which collides with
      sheet.ts's owner-only write rule (not even the GM can write another player's sheet) when an
      Enemy attacks a PC. Solved with `Encounter.PendingStatusOffers`: anyone can offer a Status to
      a PC participant, but only that PC's own player can apply it (optionally Resisting first)
      from their own card. See `CLAUDE.md`'s Combat architecture note before changing this.
    - **Enemy authoring is ad-hoc-first with an optional save to a reusable library**, not
      library-only — a GM can spawn a one-off Enemy with nothing persisting, or check a box to
      save it to `library.enemies` (real Content Admin CRUD) on the way in. Enemies are defeated
      per-Status (any one `StatusLimit` reached, not a shared HP-style pool).
    
    **Deliberately not built in this `0.14.0` slice** (see `HANDOFF.md` for the fuller list): Hero
    Moves (blocked on Playbooks not existing), Opportunity Attack, Interpose, and a rendered grid.
    Opportunity Attack and Interpose shipped in `0.16.0` — see item 17. The grid stays deferred;
    **Hero Moves are now cut outright, not deferred** — see the "Hero Moves" entry under
    "Deliberate, permanent omissions" below for the repo-owner confirmation that resolved this.

    **Not merely predated by V0.5 — actively re-affirmed against it.**
    `Planning Docs/Ruleset-V0.6.md` specifies a real map with squares or hexes (Melee = Range 1,
    Engage-at-Range = Range 10, Maneuver 6 spaces, Shift 2, enemies move 6, Repel pushes a stated
    number of spaces) — a genuinely different geometry from the theater-of-the-mind bands above.
    Asked directly whether to build the grid V0.5 now specifies, the repo owner chose to keep the
    bands instead: the grid stays a tabletop concept, and any V0.5 Combat work maps its space
    counts onto the existing 5-band ladder rather than rendering squares or hexes. This changes
    what the first sub-decision above *is* — written in `0.14.0` against an ambiguous handoff, it
    was an open interpretation; against V0.5's explicit, unambiguous grid, it is now a documented,
    deliberate deviation from the written rules, not an unresolved question. See item 29's
    locked-decisions table below.

    > **V0.5:** a real map with squares or hexes, and the Maneuver/Shift/Repel distances it defines
    > — **declined, not deferred.** The app keeps Range bands; V0.5's space counts are mapped onto
    > them as of slice 5 (`0.32.0`) — see `shiftRange()`'s doc comment in
    > `packages/shared/src/combat.ts` for the actual space-to-band ratio and item 31 below for the
    > turn-order/Repel/Resist work built alongside it.
16. **Gambits (`0.15.0`) are automated where they cleanly reduce to a Status/Range change, and
    logged narratively everywhere else — a deliberate split, not partial coverage by accident.**
    Bolster/Press/Halt/Impede/Calculate/Brace all become a `giveStatus`/`shiftRange` call the
    (`giveStatus()` retired `0.42.0` with the ranked-Status model; see item 44)
    existing engine already knows how to do (Calculate/Brace even reuse Statuses themselves —
    "Focused"/"Braced" — as the buff mechanism, rather than inventing a separate temporary-effect
    tracker). Repel ("push back a Range band per their highest Negative Status Rank") and Seize
    ("take something from your target") don't reduce as cleanly — a Rank number isn't the same
    unit as a Range band, and "something" is deliberately open-ended in the doc — so those, plus
    the explicitly freeform "Other," are logged to `Encounter.History` for the table to resolve
    rather than forcing an invented formula. See `CLAUDE.md`'s Gambits note before changing this
    split.

    > **Superseded for Repel as of slice 5 (`0.32.0`)** — see item 31 below. Once a real
    > space-to-band conversion existed (needed anyway to document `shiftRange()` against V0.5's
    > actual numbers), the reason to leave Repel unautomated no longer held; `repelPushBands()`
    > (split in `0.42.0` into `repelPushBandsForStatuses()`/`repelPushBandsForEnemy()`) +
    > `shiftRange()` now apply it directly, with a Resist option. Seize and Other are still
    > genuinely open-ended in the doc and stay freeform.
17. **Opportunity Attack and Interpose (`0.16.0`) both reuse existing mechanics off-turn, rather
    than inventing new ones.** Opportunity Attack is `CombatMoveModal`'s ordinary Engage-in-Melee
    flow triggered from a standalone Reactions button with a `free` flag that skips the usual AP
    cost — deliberately **manually triggered, not auto-detected**: this app already collapsed
    Maneuver/Shift into one generic Reposition (item 15's Range-band note), so there's no signal
    left to tell "the enemy Maneuvered away" from "the enemy Shifted away," and the doc's trigger
    depends on that distinction. Whether it fired is a table call, same as the rest of Combat.
    Interpose redirects an existing `PendingStatusOffer` to the interposer (`Resistable: false`,
    per the doc's "can't be Resisted") and swaps their Range with the original target's, rather
    than creating a second offer — one offer, one resolution path, regardless of who ends up
    taking it. Both are PC-only, matching Gambits' precedent that Reactions are a Hero-side
    mechanic.

18. **A repo-owner-requested full audit (`0.17.0`) found the live `Library` singleton had drifted
    multiple versions stale** — missing `0.9.0`'s `glossary`, `0.14.0`'s `enemies`, and several
    `0.13.0`/`0.14.0` `GameSettings` fields, silently breaking real gameplay math (0 Recoveries on
    new characters, an unenforced Skill cap, Advancement Tiers frozen at 1) rather than crashing,
    which is why nobody had noticed. `normalizeLibrary()` closes the gap CLAUDE.md already
    documented as the general rule for JSONB-blob types but had only ever been applied to
    `CharacterSheet`. The same audit also found and fixed an unenforced rule (Bond Kin-lock at
    Level 5 — see `Advancements.md`) and a stale unfulfilled promise in seeded content (Dishonored's
    Combat effect, "once it's built" — now built). See `CHANGELOG.md` 0.17.0 for the full list and
    `HANDOFF.md` for the larger set of rules/content gaps the same audit surfaced but didn't act on
    (missing Moves, Wealth/Treasure, Character/Party Level, Advantage/Disadvantage rolls — all real
    scope, deferred pending the repo owner's choice of what to build next).
19. **Dishonored's Combat effect (Vulnerable 4, `0.17.0`) only fires from a Condition mark made
    inside a live Combat Encounter** — currently only reachable by paying a Gambit's Condition
    cost (`EncounterView.tsx`'s `applyGambits`), since that's the only place Combat marks a
    Condition today. A PC who enters an Encounter already Dishonored, or who becomes Dishonored
    through some other means while an Encounter is merely open in the background, does not get
    this applied retroactively — narrower than "whenever Dishonored in Combat" would imply.
    Confirmed with the repo owner as an acceptable scope for now, but flagged here and in
    `CLAUDE.md` as a judgment call worth revisiting if that gap turns out to matter at the table
    (e.g. once a wider set of in-Combat Condition-marking triggers exist).
20. **Track B (`0.18.0`) — the real content/mechanic gaps the `0.17.0` audit found — five decisions
    confirmed with the repo owner before building, all in `packages/shared/src/types.ts`/
    `apps/web/src/features/sheet/`:**
    - **Wealth and Treasure are per-character resources**, not a shared party pool — every doc
      mention of either is a "you"/per-player spend (Follow a Lead, Enjoy Downtime, Gear Charges),
      unlike Rapport. Neither has an earn mechanic in the doc; for now both are a freely
      player/GM-adjusted counter on the sheet, no automated grant — revisit if/when the GM should
      be able to award them as part of a move's result.

      **V0.5 slice 3 (`0.30.0`) built one real spend: Follow a Lead's 1-Wealth-for-Advantage.**
      Once `Move.AdvantageTrigger` existed as a real, typed per-Move mechanic (see below) rather
      than a one-off, wiring this one Move's named spend was no longer new scope. Every other
      named Wealth/Treasure sink (Enjoy Downtime's Rest/Acquire/Train/Carouse) still has no
      dedicated button — those wait on slice 7's Enjoy Downtime guided flow.

      **Built in `0.34.0` (slice 7).** `EnjoyDowntimeModal.tsx` gives all four (plus Recover,
      Pivot, Advance) real buttons — see CLAUDE.md's Party Playbook & Camp section.
    - **"Kith" (Make Camp's gate condition, `Planning Docs/archive/TheMoves.md`) is the same thing
      as "Kin"** everywhere else in the doc and all shipped code — consolidated under Kin, no new
      concept, no code changes needed (the app never used "Kith").

      **V0.5 confirms this** — it names the same track "Bond," "Kin," and "Kith" in three different
      places, treated as doc typos rather than three concepts (item 29 below). The track's code
      name changes for V0.5 too: `Kin` becomes **`Bond`** throughout (`AdvancementTrack`, both Bond
      UIs, the routes, the glossary, the seed) — planned for `WorkPlan-V0.5.md` slice 1.

      **Renamed in `0.28.0`** — `AdvancementTrack`, `Bond.BondTrack`, `BondChangeType`,
      `applySpendBond()`, `GameSettings.BondTrackLength`, both Bond UIs, the glossary and the seed
      data all say Bond now.
    - **Advantage/Disadvantage are purely informational** (`AdvantageToggle.tsx`) — consistent
      with item 13's "this app never rolls dice" decision, flagging Advantage doesn't change the
      roll-breakdown total; it just notes "roll 3d6, keep the best/worst two" for the table.

      **`0.20.0` went further.** Repo-owner feedback was that even a toggle was over-built for a
      per-roll table judgment the app has no way to track, so `AdvantageToggle.tsx` was removed
      entirely in favor of a static `InfoTooltip` explaining the same thing at both render sites
      (`MoveRollHelper.tsx`, `CombatMoveModal.tsx` — see CLAUDE.md's
      Wealth/Treasure/Advantage/End-the-Session section). That reasoning was correct for the
      ruleset as it stood — there was genuinely nothing mechanical to attach a control to.
      **V0.5 reverses it**: it attaches Advantage/Disadvantage to three concrete, checkable
      triggers — Consult the Past with a written record, Follow a Lead for 1 Wealth, and Venture
      Forth without having Scouted Ahead — so the "nothing to track" premise the `0.20.0` decision
      rested on no longer holds; those three cases are rules-determined, not GM discretion. Planned
      for `WorkPlan-V0.5.md` slice 3.

      **Built in `0.30.0` (slice 3) for two of the three named triggers.** A new
      `Move.AdvantageTrigger` (`'wealthSpend' | 'selfReport'`) drives real, roll-scoped state in
      `MoveRollHelper.tsx`: Follow a Lead's Wealth spend, and Consult the Past's self-reported
      "I have a written record" checkbox. **Venture Forth without Scouting Ahead has no roll UI to
      attach to yet** — Undertake a Journey ships as reference text only this slice (item 20's
      Wealth/Treasure note above has the same shape of deferral), so this third trigger waits on
      slice 7's guided flow for that Move. Every other Move, and `CombatMoveModal.tsx`'s own
      Engage-roll render site (no V0.5-named trigger of its own), keeps the informational-only
      tooltip from `0.20.0` unchanged.

      **`UndertakeJourneyModal.tsx` (slice 7, `0.34.0`) still doesn't wire this third trigger.**
      Building it would mean detecting "the party skipped Scout Ahead" and applying Disadvantage to
      the following Venture Forth roll — a real state-passing concern between the two phases this
      slice's modal doesn't carry; the modal always runs both phases in order rather than modeling
      a skip. Left as informational only at that render site, same as every other untriggered Move.
    - **The doc's Level Up/Progress the Party Tier-unlock formula is deferred, not guessed at.**
      "Tier 2 unlocks at 4 Tier-1 advancements *and* Level 5" can't be made internally consistent —
      the two clauses can't both be literally true at the same moment if Level is (as every other
      reading suggests) just the count of Potential/Rapport-funded Advancement picks taken, since
      your 4th pick puts you at Level 4, not 5, and a 5th pick (still Tier 1, since Tier 2 isn't
      unlocked yet) makes it 5 Tier-1 picks, not 4. Compounds the already-flagged item 12
      Potential-tier contradiction (2-tier vs. 4-tier). No `Level`/`PartyLevel` field was added;
      `unlockedTier()` (retired `0.31.0` with the Tier-gated Advancement list; gating is DAG-only now,
      via `improvementState()`) still gated purely on count. Level Up/Progress the
      Party/Forge a Bond got library Move entries anyway (their core "spend 5 Potential/Rapport/Kin
      → advance" mechanic already exists and isn't in question) — their text just omits the
      contested compound formula.

      **V0.5 doesn't resolve this in its own text**, but slice 4 (`0.31.0`) resolved it for this
      app's implementation. `Planning Docs/archive/Ruleset-V0.5.md` reproduced the same "4 Tier-1
      advancements and Level 5" compound gate unchanged and still self-inconsistent — but it also
      states the same gating rule a second, unambiguous way elsewhere in its own text (no Tier, no
      Level, just a prerequisite DAG), and the repo owner confirmed treating the compound-gate
      version as leftover draft text rather than the rule to build. `HANDOFF.md` open issue 12 is
      resolved on that basis; see item 30 below for the full writeup.
    - **Undertake a Journey and Enjoy Downtime are deferred entirely** — both are full multi-step
      Move flows (Scout Ahead → Venture Forth with GM-chosen complication lists; five distinct
      Downtime activities) where it wasn't yet decided whether they need dedicated guided UI or can
      just be generic library-text Move references like everything else. Not seeded this pass.

      **RESOLVED, slice 7 (`0.34.0`): both got real guided flows** —
      `UndertakeJourneyModal.tsx`/`EnjoyDowntimeModal.tsx`. See item 37 below and CLAUDE.md's Party
      Playbook & Camp section.
21. **`campaigns.gm_user_id`/`characters.user_id`/`memberships.user_id` deliberately have no
    `ON DELETE` behavior**, confirmed with the repo owner during a full-codebase audit pass — a
    full-codebase audit flagged the missing clause (defaults to `RESTRICT`) as worth a conscious
    call rather than an oversight, since a cascade would let deleting one GM's account silently
    wipe every other player's characters/sheets in their campaigns. The app has no in-app "delete
    my account" feature, so this only matters if an admin removes a Supabase Auth user directly —
    kept as the status quo (a hard failure that forces manual campaign/character cleanup first,
    rather than a silent cascade or an orphaned-record `SET NULL` state the rest of the app would
    then need to handle everywhere a GM/owner is read). Revisit if an in-app account-deletion flow
    is ever built — that would need its own explicit pre-delete cleanup step regardless of what the
    FK does.

22. **`zod` and `react-hook-form` (`0.23.0`) are scoped to where they replace real duplicated
    logic, not adopted uniformly across every form in the app.** Character creation is the case
    that justified pulling both in: `apps/server/src/routes/characters.ts` hand-validated ~70
    lines of name/Theme/Virtue-array/Looks/Quest/Skill/Ability rules that had drifted slightly out
    of sync with what `CreateCharacterPage.tsx`'s own client-side checks enforced (two independent,
    hand-maintained copies of the same rules). `packages/shared/src/characterCreationSchema.ts`'s
    `characterCreationSchema(library)` factory is now the single source of truth, consumed by both
    sides — `safeParse()` on the server, `zodResolver()` via `useForm` on the client. Its
    cross-field rule (a Quest can only be picked if it belongs to the chosen Theme) is a
    `.superRefine()`; the dedup-before-validate behavior the original server code had for
    `questIds`/`skillIds`/`abilityIds` is a `.transform()`, kept for parity rather than dropped.
    **`AddParticipantModal.tsx`/`CombatMoveModal.tsx` got a deliberately lighter touch**: only
    their simple, independent fields (`name`/`toughness`/`saveToLibrary`/`templateId` on the
    former; `targetId`/`statusName` on the latter) are `register()`-ed, with no zod schema at all
    — there was no duplicated validation logic to unify, just repeated `<label>`/`<input
    className={styles.input}>` markup better served by the new shared `Field`/`TextInput`/
    `Select`/`NumberInput` primitives (`apps/web/src/components/form/`). Each modal's genuinely
    dynamic array (`limits` in the former, `gambits` in the latter — both grow/shrink rows with
    their own multi-field shape) deliberately stayed plain `useState`, not `useFieldArray`:
    rebuilding already-working, intricate Combat UI state management wasn't this pass's goal, and
    this sandboxed dev environment has no way to click-test a regression in either flow before
    shipping it. `HealStatusModal`/`GiveStatusModal`/`MakeCampModal` share the same byte-identical
    `.label`/`.input`/`.select` CSS this unified `Field`/`TextInput`/`Select` primitive now covers
    (confirmed by exact-string diff before writing `field.module.css`) but were left untouched —
    this PR had no other reason to open them, and forcing every visually-identical form onto the
    new primitives in one pass was a bigger, less reviewable diff than the plan called for.
    Likewise `CreateCharacterPage.tsx`'s own `.fieldLabel`/`.input`/`.select` CSS is a real,
    different design (label stacked above the control, different spacing) from the modal
    convention — left as its own local CSS rather than forced onto the shared primitives, per this
    repo's existing "only byte-identical CSS gets unified" rule (`CHANGELOG.md` 0.4.2); only
    `CheckboxRow` (which had no competing implementation to diverge from) was promoted out of it
    into `apps/web/src/components/form/CheckboxRow.tsx`. **One real cost worth flagging**: `zod` +
    `react-hook-form` + `@hookform/resolvers` land in the app's main JS bundle, not a lazy chunk —
    `CreateCharacterPage` isn't behind `React.lazy` the way `/admin` and `/combat` are (see
    "Frontend conventions" in `CLAUDE.md`), so the ~104 kB raw / ~32 kB gzip these three
    dependencies add (measured directly: 622.71 kB → 726.69 kB raw, 179.89 kB → 211.64 kB gzip,
    comparing a build of this branch immediately before and after this change) ships to every
    player on every visit, not just the one-time character-creation session that actually needs
    it. Splitting `CreateCharacterPage` the same way `/admin`/`/combat` already are would fix this
    but wasn't part of this pass's scope — flagged here as a good candidate next time bundle size
    is revisited, following `CLAUDE.md`'s own "if another route grows large and is similarly rare
    in a typical session, split it the same way" guidance.
23. **Explicit glossary tags (`0.24.0`) use CommonMark reference-link syntax
    (`[Term]`/`[display][id-or-name]`), not a new invented syntax or a Markdown parser.** A
    research question ("is there a Markdown standard for tagging a glossary lookup, rather than
    relying on regex like we do now?") turned up four families of answer — generic directives
    (`:term[Condition]{#g-condition}`, needs a remark/micromark pipeline), MyST (a real standard,
    but belongs to the Sphinx/Jupyter docs toolchain), wikilinks (`[[Condition]]`, widespread but
    not a standard CommonMark will parse), and plain CommonMark reference-link syntax. The last one
    won: it's real, unextended CommonMark (the glossary plays the role of the link-reference
    table), needs no new runtime dependency, and if this app ever adopts a real Markdown renderer
    the authored text already parses as valid CommonMark rather than needing a second migration.
    **The rule that makes migration free**: a field containing at least one explicit `[...]` tag
    disables the regex auto-linker for that *entire* field, not just the tagged occurrence — see
    `scanExplicitTags()`'s doc comment in `packages/shared/src/glossary.ts`. That answers "don't
    link this occurrence" (problem 1 the auto-linker couldn't express) without inventing a second
    "don't link this" marker: an author who wants one occurrence unlinked writes `\[Word]`
    (a literal bracket, standard CommonMark escaping), which alone is enough to flip the whole
    field to explicit mode. `GameSettings.GlossaryAutoLink` (default `true`) is a separate,
    library-wide kill switch for retiring the regex matcher entirely once content has migrated —
    explicit tags keep resolving either way, since they never depended on the regex pass. Full
    Markdown rendering (headings, lists, images, tables) was explicitly **not** adopted: the 65
    existing `GlossaryText` call sites all take plain strings and render span-level, and Content
    Admin's validation panel now surfaces an unresolved tag (`findUnresolvedGlossaryTags()`) rather
    than needing a preview of block-level markup — real scope with real design consequences,
    not what was asked.
24. **CSS container queries (`0.24.0`), not another round of hand-derived viewport breakpoints, for
    panel-internal layout.** CLAUDE.md had already named this exact footgun before any code
    changed: "a panel inside `.sheet-col` cannot assume viewport width is its own width once 768px
    is crossed" — `StatusesPanel.module.css`'s existing 1024px breakpoint math is a long comment
    deriving that number by hand from `.sheet-grid`'s column ratio, re-derived (and gotten wrong
    once, per `CHANGELOG.md` `0.22.0`) every time the sheet layout moved. Two pieces of this pass's
    own feedback collided head-on without a real fix: Abilities & Skills becomes a half-width
    column at 768px (~350px of content) *and* was asked to run two items per row at "medium screens
    and higher" — two ~170px columns is not a layout. `Panel.module.css`'s `.panel` class is now a
    named container-query container (`container-type: inline-size; container-name: sheet-panel`)
    for every panel's own measured content-box width, chosen over containing at `.sheet-col`
    (offered as the alternative in the plan) so a full-width band (Advancement) and a paired
    half-width panel (Abilities & Skills, Load) share one mechanism rather than needing two.
    `AbilitiesSkillsPanel`'s two-up list, `LoadPanel`'s tiers/items split, and
    `AdvancementPanel`'s Potential|Rapport pairing all query `@container sheet-panel (min-width:
    …)` — each threshold worked out from the actual content that needs to fit (a `Pips` row's
    coarse-pointer width, a readable two-column prose measure), not guessed and then patched.
    **Deliberately not converted in this pass**: `StatusesPanel.module.css`'s own existing 1024px
    media-query math — it works, it's already heavily commented, and converting a working,
    hairy layout inside the same pass that ships new feature work is exactly how the `0.22.0`
    overlap regression happened. Flagged as a follow-up (see `WorkPlan-0.24.0.md`'s "Open items").
    Media queries stay for genuinely page-level decisions (how many columns `.sheet-grid` has, the
    app bar, Content Admin's panes) — the split going forward is page structure = media query,
    panel internals = container query.

25. **`.action-grid` (`0.25.0`) uses CSS Grid `auto-fit`, not a container query, to distribute a
    row of peer buttons.** `WorkPlan-0.25.0.md`'s mobile-cleanup pass found 63 `flex-wrap: wrap`
    declarations across 31 stylesheets and exactly one `repeat(auto-fit, minmax(...))` grid in the
    whole app — `flex-wrap` on content-sized buttons isn't a layout, it's an overflow fallback:
    each button wraps wherever its own label runs out of room, `justify-content`'s `flex-start`
    default leaves every wrapped row ragged-right, and leftover space collects at the end of the
    last line. `0.24.0` had just made every `Panel` a container-query container, which made a
    container query the obvious first reach for this too — rejected once the arithmetic was
    worked through: a container query still needs someone to derive the right px threshold from
    the widest label plus gaps plus padding (`StatusesPanel.module.css`'s 1024px comment is 40
    lines of exactly that derivation, redone three times across three versions as the sheet layout
    moved around it). `auto-fit` computes the column count from the real content every time, with
    no threshold to pick or get wrong. The two tools aren't interchangeable in general —
    container queries stay the right choice for *rearranging* a layout (Abilities & Skills going
    two-column, Load splitting tiers from items), where the question is "how should this
    reflow," not "how many equal-width columns fit." `.action-grid` only answers the second
    question. One real gap found implementing it, not anticipated by the plan: `--action-min`'s
    150px default (matching the plan's own stated value) never actually reached two-up for any
    row nested inside a `Panel`'s own padding — checked against a real screenshot rather than
    trusted from the arithmetic, the same lesson `StatusesPanel.module.css`'s comment already
    documents about this codebase's history of unverified breakpoint math. 130px does, without
    truncating the longest label found at any call site (`AdvancementPanel`'s "Propose +1 Kin").
26. **The glossary tooltip's nesting depth is capped at zero, not one, and "See also" chips replace
    the second level (`0.25.0`).** The original design let a definition's own text re-link into
    another bubble one level deep (`MAX_DEPTH = 1`) — intended as "one nested level, then stop."
    It never actually worked: `GlossaryText.tsx`'s `DefinitionText` passed a hardcoded `1` into
    every nested `linkifyText` call instead of `depth + 1`, so the depth counter never advanced
    past 1 no matter how many bubbles deep a chain of definitions went — Kin → Bond → Kin → …,
    exactly the runaway nesting a repo-owner screenshot reported. Rather than just fixing the
    counter and keeping one real nested level, the repo owner's read on the screenshot was that
    even a *correctly capped* single nested level was already one too many for a small tap-to-
    reveal bubble — so `MAX_DEPTH` dropped to `0` (no bubble ever opens a second bubble) and
    definitions gained a "See also" row instead: the other terms a definition mentions, as chips
    that open the new Glossary drawer (`GlossaryDrawer.tsx`, section D of the same plan) at that
    term rather than nesting further. The chip list is computed by a second `linkifyText` call
    fixed at depth 0, independent of the (now depth-capped) call used to render the definition's
    own text — calling the same already-existing function twice with different depths, not new
    matching logic, and the second call can't reopen the nesting problem since a chip opens the
    drawer rather than another bubble. The depth-cap fix incidentally closed a second, unrelated
    bug: the old past-depth early return (`return [{ text }]`) skipped `scanExplicitTags`
    entirely, so a definition authored with `0.24.0`'s `[display][id]` tag syntax would leak raw
    bracket syntax into a bubble the moment it stopped being linkified. The fixed early return
    still runs tag resolution and flattens the result to plain text (stripping any `term`
    reference, since no tap-target belongs this deep), so the fix and the depth-cap change are one
    commit rather than two coincidentally-related ones.
27. **A second UI look is "Appearance," not "Theme," and Notice Board is a deliberate, scoped
    reversal of two of Parchment's own stated design rules (`0.26.0`).** `WorkPlan-0.26.0.md`
    (repo-owner brief, merged docs-only as PR #94 before this implementation) named the new
    switchable-look system "Appearance" specifically to avoid colliding with this app's existing,
    unrelated use of "Theme" as a game term (`CharacterSheet.Theme`, `ThemePanel.tsx`,
    `library.themes`) — `AppearanceId`/`AppearanceDef`/`useAppearanceStore` in
    `apps/web/src/lib/appearances.ts`/`apps/web/src/store/appearanceStore.ts` never share a name
    with anything in `packages/shared/src/types.ts`'s game model, and the `<select>` picker
    (`AppShell.tsx`) is captioned "Appearance," not "Theme," for the same reason. Separately,
    `AppThemeGuidelines.md`'s original design philosophy states outright "No wood grain... no drop
    shadows pretending to be a physical object on a desk" — both of which Notice Board's corkboard/
    pinned-paper metaphor needs to look right (`--ground-texture`'s worn-plank gradient,
    `.posting`'s `--posting-shadow`). Rather than quietly contradicting the doc or diluting the
    rule for both appearances, `AppThemeGuidelines.md` was rewritten (not edited) to keep the
    original philosophy verbatim as Parchment's own still-binding rule, add a dated "Notice Board's
    reversal" section naming exactly which two rules are reversed and why, and state explicitly
    that both reversals are scoped to Notice Board's own tokens (`appearances.css`) — Parchment's
    `tokens.css` values, and the philosophy governing them, are untouched. The judgment call here
    isn't the reversal itself (that was the repo owner's own brief, not an interpretation), it's
    treating a "no exceptions" design rule as amendable-per-appearance rather than either breaking
    it silently or refusing to build what was actually asked for — see `AppThemeGuidelines.md` for
    the full reasoning and CLAUDE.md's "Architecture: appearances" section for the token-tier
    mechanism that keeps the reversal from leaking into Parchment.
28. **React Server Components and TanStack Start were evaluated and declined
    (`TechStackAudit.md`, 2026-08-16).** A direct repo-owner question prompted a full audit rather
    than a quick answer. The verdict rests on three independent grounds, any one of which would be
    enough alone: (1) this app is 100% authenticated with no SEO surface, so RSC's headline benefit
    doesn't apply; (2) the session token lives only in `localStorage`
    (`apps/web/src/lib/supabaseClient.ts`, no cookie anywhere in the repo) — making RSC possible at
    all would require migrating to cookie-based Supabase Auth, which introduces a CSRF attack
    surface this app is currently immune to by construction (no page can attach a bearer token it
    has to read out of this origin's own `localStorage`); (3) RSC's model — stream rendered output
    from the server on every data change — inverts against this app's actual hot path (optimistic
    local mutation via TanStack Query, reconciled by a Supabase Realtime push over an already-open
    WebSocket), so adopting it would make Combat and live sheet editing *slower*, not faster.
    TanStack Start was evaluated separately: it reached 1.0 in March 2026 without RSC support (so
    "adopt Start to get RSC" is incoherent as of this writing), and its own core value — a typed
    client/server boundary — duplicates what `packages/shared`'s zod schemas already provide (item
    22 above), while colliding with the authorization-in-Express-layer design (CLAUDE.md's opening
    section). TanStack Router alone got a genuine look too and also lost, on measurement rather than
    principle — the router surface is ~20 call sites with one route param in the whole app, and its
    headline benefit (loader prefetching) can't reach the app's actual waterfall, which is
    `App.tsx` blocking the whole tree on `useMe()` *above* the router. **Reopen conditions, not a
    permanent refusal**: the app grows a genuinely public surface (a shared read-only sheet, a
    public campaign log); Supabase ships cookie-based SSR auth with CSRF protection built in rather
    than left to the integrator; TanStack Start ships RSC with a story for running alongside an
    existing Express API; or `@vitejs/plugin-rsc` reaches 1.0 with this repo carrying web test
    coverage worth trusting a migration to. The audit's other half — sixteen ranked, smaller
    recommendations found while tracing what RSC would have needed (a server-side N+1, every user
    row shipping to every client on every campaign load, a two-round-trip cold load, adopting React
    Compiler, etc.) — was scoped and approved separately; see `CHANGELOG.md`'s `0.27.0` entry for
    what actually shipped from that list, and `HANDOFF.md` for the one item (local JWT verification)
    left deliberately unimplemented.
29. **`A Story of Heroes and Villains V0.5`** (now `Planning Docs/archive/Ruleset-V0.5.md`, adopted
    `2026-09-01`) is the first complete ruleset ever actually committed to this repository, and it
    supersedes almost everything this app was built against. It replaces the six rules files this
    project used until now — `TheBasics.md`, `TheGear.md`, `Advancements.md`, `TheMoves.md`,
    `TheSkills.md`, `TheArc.md` — all moved to `Planning Docs/archive/` with a SUPERSEDED banner
    rather than deleted (see `Planning Docs/archive/README.md` for what each covered, and item 8
    above for why `Advancements.md` in particular was this project's most load-bearing single
    source). It also supersedes the "large, messy running design doc" item 12 cited for Combat
    Basics V2.2, Gambits, Toughness, and enemy stat blocks — which item 12's own update above
    records was never actually committed to this repository at all. V0.5 is adopted as canon
    outright, not reconciled decision-by-decision against the old sources, because there is no
    older, more authoritative document left standing to reconcile it against.

    This branch is documentation-only: no source file changes, no version bump, no `CHANGELOG.md`
    entry — the version stays `0.27.0`, following the precedent of `WorkPlan-0.26.0.md` and
    `TechStackAudit.md` (item 28 above), both written at a stable version ahead of their own
    implementation work. The actual code migration is staged into nine slices in `WorkPlan-V0.5.md`
    — **none of it is built yet**; every V0.5 behavior cited anywhere in this document carries its
    own not-yet-built marker and a slice number for exactly that reason.

    A handful of decisions were locked with the repo owner before any of the V0.5 planning or
    migration work began, precisely so they would not need re-litigating slice by slice:
    - **Combat stays theater-of-the-mind Range bands, not V0.5's own real map** — see item 15's
      update above; the repo owner re-affirmed bands having actually read V0.5's grid, rather than
      the band model merely predating it.
    - **`Kin` renames to `Bond`** (the track, and `Bond Level`) throughout code, matching V0.5's
      own preferred name over its two other names for the same track ("Kin," "Kith") — see items 8
      and 20 above.
    - **Existing play data is a clean break.** No JSONB translation/migration logic converts an
      old-shape `CharacterSheet`/`Bond`/`Party` into the new one. Every sheet in the live database
      is pre-release test data; slice 1 wipes it rather than writing throwaway migration code for
      records nobody needs kept. **Done 2026-09-02** — as a single campaign-level delete (every
      play-state table cascades from `campaigns`), run after slice 1 was merged and deployed rather
      than before it, so the new shapes were live before anything wrote data in them again.
    - **GM tooling is fully in scope for this migration**, not the kind of scope this project has
      historically deferred pending a later decision (item 20's Wealth/Treasure earn mechanic is
      one example) — Clocks, Villains/NPCs/Locations, and full Adventure prep are real, numbered
      slices (6, 8, and 9 respectively), not aspirational line items.
    - **The first code slice is rules primitives, not a visible feature.** Slice 1 settles the wire
      contract — the Status box model, the Bond rename, Rapport-as-Aid, Recoveries-0 → Exhausted —
      before any screen gets rebuilt on top of it, on the reasoning that a type/shape change every
      later slice touches should happen once, first, rather than being threaded through screens
      that then need touching a second time.

    See `WorkPlan-V0.5.md` for the full nine-slice table and `HANDOFF.md` for the rules questions
    V0.5's own text leaves unresolved (Bond/Kin/Kith naming inside the book itself,
    Crumble/Fall/Dishonored naming, the Level-vs-Tier gate from item 20 above, and others) that
    block or complicate individual slices.

30. **Slice 4 (Improvements, `0.31.0`) needed two repo-owner decisions before any code, not one —
    the Level-vs-Tier gate everyone already knew about, and a deeper content gap nobody had
    actually gone looking for until this slice started.**

    First, the content gap: `Ruleset-V0.5.md`'s "Hero Improvements" section names all 25 trees (11
    Combat + 14 Narrative) with a one-line theme each, but authors zero actual nodes on any of
    them — no Starting Improvement, no prerequisite line, nothing. "Party Motif + Improvements" and
    "Bond Track + Improvements" are each a single line ("Here that is!") with nothing under them at
    all, not even tree names. The repo owner chose **"build the real mechanism now against
    clearly-labeled placeholder nodes"** over waiting for real content to be authored first —
    `seedLibrary.ts` gives all 25 Hero trees two placeholder nodes each (a Starting Improvement plus
    one chained node), enough to exercise the DAG gate and its Content Admin validation end to end,
    with `Effect` text that says "Placeholder" rather than inventing mechanics that don't exist in
    the source document. Party and Bond Improvements got no such placeholder treatment — there are
    no tree *names* to hang one off, and inventing them would mean inventing slice 7's Party Motif
    data model too, so both stayed out of scope: a full Rapport track clears via a plain
    `ConfirmModal` (raising `PartyLevel`) rather than opening a picker with no real options in it.

    Second, the Level-vs-Tier gate itself (item 20 above, `HANDOFF.md` open issue 12): once slice 4
    went looking for where V0.5 actually states the Hero Improvement gating rule, it found the rule
    stated twice, contradicting each other. The current, unambiguous version ("Motif Advancement —
    Potential," the section this app was already built against since slice 2) gates purely on the
    prerequisite DAG — no Tier, no Level, at all. A separate, older-reading "Level Up" section
    (under Make Camp) states the Tier-1..4-and-Level formula that reproduces the pre-V0.5
    `Advancements.md` contradiction verbatim. Rather than guess which section the repo owner meant
    to keep, both readings were put to them directly (`AskUserQuestion`, not inferred): **drop the
    Tier/Level gate as leftover, unreconciled draft text and gate purely on the DAG** — the same
    "doc contradicts itself, pick the reading that's actually usable and document why" call already
    made for Bond/Kin/Kith (item 8). `CharacterSheet.Level`/`Party.PartyLevel` still exist as plain
    counters (both doc sections agree a Level/PartyLevel value should go up), they just gate
    nothing — a deliberate half-adoption of a self-contradictory rule, not an oversight.

    The lesson worth carrying into slices 5-9: **a slice's own WorkPlan entry describing what it
    will build is not the same as confirming the source document actually contains what's needed to
    build it.** `WorkPlan-V0.5.md`'s slice 4 row said "25 trees seeded with a validated prerequisite
    graph" as if the trees' content already existed to seed from Section D's gate question — it
    didn't, and that gap was invisible until someone actually opened the "Hero Improvements" section
    looking for node text to type in.

31. **Slice 5 (Combat update, `0.32.0`) put four findings to the repo owner before writing any
    code, following item 30's own lesson** — an Explore agent catalogued the shipped Combat
    implementation precisely first, rather than trusting `WorkPlan-V0.5.md`'s paraphrase of what
    needed to change.

    **Boss Enemies get minimal wiring, not a full mechanism.** `Ruleset-V0.5.md`'s Boss content
    (Grizza's "Fall to my Power!", "Fearsome Yell," and similar) is bespoke per-boss flavor text,
    not a generalizable system — there's no shared formula to extract the way Engage's tier table or
    Toughness's Rank math already were. Building a real "Boss ability" engine would mean inventing
    mechanics the doc never specifies. The repo owner chose the same shape slice 4 used for its
    placeholder Improvement nodes: build the plumbing (`IsBoss`, a numbered `GambitCharges` pool, a
    derived Last-Stand badge reusing the existing per-Status-Limit defeat check without auto-setting
    `Defeated`) and leave the actual abilities as freeform GM narration cued by that plumbing, rather
    than inventing mechanical content the source document doesn't provide.

    **Per-unit turn order was chosen over keeping the single `ActingSide` toggle**, once V0.5's
    actual text ("Heroes should choose the order each round that best fits their current strategy,"
    sides alternating with the larger side's leftovers acting consecutively, two Heroes able to act
    as one pick) turned out to need more than a binary flag to represent at all — `ActingSide` alone
    can say whose *side* goes, not who specifically, and can't express a pair moving together.
    `Encounter.ActingParticipantId`/`PairedParticipantId` plus `nextActor()`'s suggestion-only side
    computation were confirmed with the repo owner as the right shape before implementation, on the
    same "track-and-display, GM can always override" footing as every other Combat control.

    **Repel's `0.15.0` freeform-only decision (item 16) is reversed, not superseded by accident.**
    That decision's own stated reasoning was "a Rank number isn't the same unit as a Range band" —
    true at the time, since no space-to-band conversion existed yet. Slice 5 needed to formalize
    exactly that conversion anyway (to document `shiftRange()`'s ratio against V0.5's real space
    counts, item 15's still-standing call), and once it existed, the reason to leave Repel
    unautomated no longer held. Put to the repo owner rather than assumed: automate it.

    **Resist is a standalone Reaction, not a per-card control gated on a persisted pending push.**
    The plan's first draft imagined mirroring `PendingStatusOffers`' shape — a new
    `Encounter.PendingForcedMoves` array the target's own client resolves asynchronously, matching
    how a Status offer must be async since only the target's own session may write their sheet.
    Range doesn't have that constraint: `CombatParticipant.Range` lives on the Encounter, which any
    campaign member may already write via a trusted whole-document PUT (see `reposition()`, callable
    by the GM on anyone including a PC target). Building a second async offer type for a field with
    no ownership restriction would be a real scope increase for no correctness gain. Resist instead
    reuses the same manually-triggered, self-reported pattern Opportunity Attack already established
    ("whether the fictional trigger happened is a table judgment call") — a standalone button in the
    Reactions section, visible whenever the viewer has a participant in the fight, asking how many
    bands they were pushed and reducing that by their own Mettle via `resistForcedMovementBands()`.
    (Retired in `0.58.0`: the revision renames this reaction Brace, with a minimum of 1 —
    `braceForcedMovement()`, decision 57.)

32. **Cover is a "pick any of the target's own Positive Statuses" control, not a hardcoded
    name-match against "Cover"/"Hidden"/"Invisible."** V0.5's own Cover examples are illustrative —
    the doc doesn't claim they're the only Statuses that can blunt an incoming hit, and this app's
    whole Status model treats every Status as author-defined free text (`giveStatus()`'s `Name` field
    — retired `0.42.0`, the same freedom now on `takeStatus()` and on Boons/Banes —
    has never been a closed enum). Pattern-matching specific names would silently fail for a table's
    own homebrew Status ("Behind the Barricade," "Smoke Cover") that means the same thing
    mechanically. `CombatMoveModal.tsx` instead lists whatever Positive Statuses the target actually
    holds and lets whoever's resolving the roll pick the relevant one (or None) — same transparency
    principle as `StatusSources` already showing every Status affecting a roll rather than curating
    a subset.

33. **The Combat-start Rapport modifier (`HANDOFF.md` open issue 13) was answered by `0.28.0`'s own
    Bond/Kin/Kith precedent, not re-litigated**: V0.5's Combat Loop step 1 states two clearly
    mutually-exclusive branches ("If the Heroes initiate... add 1... If the Heroes did not initiate
    and are ill-prepared... remove 1 *instead*") rather than three independent bonuses, so
    `combatStartRapportDelta()` was written as a two-branch function from the doc text directly, with
    no ambiguity requiring a repo-owner call this time — unlike the Bond/Kin/Kith or Level/Tier
    questions, this part of V0.5's text was internally consistent on a first close reading.

34. **`CLAUDE.md`'s "not built" claims for Armor-costs-AP-in-Combat and the Help Reaction Move were
    themselves wrong, found only because slice 5's pre-code Explore pass re-verified every claim
    against the actual shipped code rather than trusting the doc's own prior text.** Both had shipped
    correctly in `0.16.0`/`0.18.0` respectively; the doc simply never got updated to say so. Recorded
    here as the same class of gap item 12/17/25/30 keep finding — a correctly-built feature whose own
    documentation silently drifted false — rather than as a new decision, since no repo-owner input
    was needed to fix a description that disagreed with code already in the repository.

35. **Clocks (slice 6, `0.33.0`) collapse to three `Kind`s, not the doc's six named variants —
    confirmed with the repo owner before any code, not assumed from `WorkPlan-V0.5.md`'s own
    paraphrase.** `Ruleset-V0.5.md`'s "Clocks" chapter is explicitly marked "WIP" in the source
    text itself and gives only the base "Basic Clock" a complete mechanic (Success/Failure tracks,
    a Hero risking 1-3 Headway before rolling, a 10+/7-9/6- result table). The other five —
    Threat/Quest, Long-Term Project, Progress, Linked, Mission, Tug-of-War — are each described
    only as "a single track a GM ticks 1-3 on their own judgment" or "a single track that can also
    go down," with no mechanical difference stated between most of them; the doc even asks itself
    "\[Threat/Quest\] are these the same thing?" without answering, the same shape of
    self-contradiction as Bond/Kin/Kith (item 8) and Crumble/Fall/Dishonored (item 2).
    `WorkPlan-V0.5.md`'s own "done looks like" bar for this slice already sanctioned collapsing
    variants behind a flag rather than inventing six shapes — put to the repo owner as a concrete
    proposal (three `Kind`s: `Basic`, `Countdown` covering the five thin variants as one GM-ticked
    track, `TugOfWar` as that same track allowed to move down) rather than assumed, and confirmed
    as the recommended option. **Linked Clocks, `Clock.UnlocksClockId` and `isClockLocked()` were all
    deleted outright in `0.47.0`** when V0.6 restructured the Clocks chapter — what follows describes
    the V0.5 model as shipped. Linked Clocks are not a fourth Kind: `Clock.UnlocksClockId` is a
    plain forward-pointing reference (a prerequisite Clock names the Id of the Clock its own Success
    resolution unlocks), checked by `isClockLocked()` — deliberately still *displays* a locked
    Clock rather than hiding it, since the doc's own example ("a linked clock called 'Trapped'
    after 'Alert' fills") reads as the GM pre-announcing what's coming, not concealing it.

36. **The Clock-failure spend menu (up to 4 Headway, 1-for-1, on four listed effects) stays
    freeform and logged rather than mechanically enforced — a real scope boundary put to the repo
    owner, not a default assumed for expedience.** Two of the four effects grant "Advantage/
    Disadvantage Forward," V0.5's term (also seen in Discern the Truth's "+1 Forward") for a bonus
    that applies specifically to the very next roll — a concept this app has never tracked across
    rolls; Advantage/Disadvantage itself stays purely informational except for two narrow,
    already-built triggers (item 20). Building real Forward tracking would mean a new persisted
    per-character pending-roll-modifier concept, consumed and cleared by whichever roll comes
    next — a genuinely new cross-cutting mechanic, not a Clocks feature specifically, and a real
    scope increase the repo owner confirmed wasn't worth taking on this slice. Choosing a spend
    option just logs the choice to the Clock's own History; the table enacts it same as any other
    freeform Combat log entry (Seize/Other Gambits, item 16).

37. **Slice 7 (Party Identity & Camp, `0.34.0`) put three decisions to the repo owner before any
    code — Camp Assets, the Project Clock hookup, and Party identity fields — plus caught a near
    duplicate before it shipped.** Camp Assets needed a genuinely new UI shape rather than either
    of this app's two existing authored-content patterns: a pure library pick can't let a table
    write their own on the spot, and Combat's ad-hoc-or-library `AddParticipantModal.tsx` pattern
    carries an admin-only "save to library" option a player-run Camp flow shouldn't inherit. The
    repo owner's own suggestion — an autocomplete field, freeSolo — became a plain text input
    backed by a native `<datalist>` of `library.campAssets` names, with no new dependency: typing a
    catalog name autofills and links `RefId`; anything else stays a fully custom entry.
    "Progress a Personal Project Clock" was confirmed to wire into the real Clocks subsystem
    (`tickClock()`) rather than stay a freeform logged note, since Clocks aren't ownership-gated.
    Party Motif/Quest/SkillTags/WeaknessTags/Path/Goal were confirmed as freeform text — V0.5 named
    no catalog to pick from for any of these, the same "don't invent unwritten content" principle
    already applied to Quests and Bond Moves before any catalog existed for those. Separately, this
    slice's own first pass at Make Camp started rebuilding personal-resource clearing (Status Rank
    reduction, Armor refresh, Recoveries refill) before discovering `StatusesPanel.tsx` already had
    a working "Make Camp" button doing exactly that — a live reminder that "not mentioned in
    CLAUDE.md's shipped-feature prose" isn't the same claim as "not built," and worth a grep before
    assuming either.

    **Follow-up, same session: this slice's own name needed correcting.** The repo owner confirmed
    directly, after `0.34.0` shipped, that Playbooks aren't part of the game's systems at all —
    not merely unwritten yet, as `Ruleset-V0.5.md`'s own "Coming Soon" text for "Hero Moves and
    Playbooks" implied. Two consequences: **Hero Moves are cut, not deferred** (they were the one
    thing in the doc naming Playbooks as their own foundation — see the "Hero Moves" bullet below,
    moved out of "planned, not built" accordingly), and this slice's own name stops using "Party
    Playbook" in every living doc going forward, since nothing it built ever implemented an actual
    Playbook mechanic — it's freeform party identity data that happened to be introduced under that
    name. Already-shipped history (`CHANGELOG.md`'s `0.34.0` entry, `HANDOFF.md`'s forty-sixth-
    session note, this item's own header above) keeps the original wording; only the living
    description of the *feature* changed, not the record of what shipped when.

38. **Slice 8 (GM stat blocks, `0.35.0`) needed no repo-owner decision — the scope named in
    `WorkPlan-V0.5.md` ("extending the existing `library.enemies` pattern") was specific enough to
    build directly, unlike every slice since 4.** Three new interfaces (`Villain`, `NPC`,
    `Location`, `packages/shared/src/types.ts`) plus three matching `schema.ts` collection defs were
    enough to get full CRUD/validation/nav for free from Content Admin's existing generic
    machinery — the same "zero new plumbing beyond a `schema.ts` entry" precedent `CampAssetTemplate`
    set in slice 7. The one real design choice this slice made on its own: `EnemyTemplate.
    StatusLimits` — already flagged by `WorkPlan-V0.5.md` Section B hazard 1 as unvalidated raw
    `json`, and called out there as the field slice 8 was "most likely" to actually need to fix —
    got retrofitted onto the same new `statusLimits` `FieldType` built for `Villain`/`NPC`, since a
    real structured `{StatusName, Limit}[]` editor (`StatusLimitsEditor` in `FieldEditor.tsx`) and
    its shape validation (`adminLogic.ts`'s `validateLibrary()`) already existed once the two new
    collections needed them — extending it to the pre-existing field cost nothing extra and left no
    raw-JSON Status Limits field anywhere in the schema. Deliberately **not** done, and flagged as
    real future scope rather than an oversight: a Villain still cannot be spawned into a live Combat
    Encounter as a Boss `CombatParticipant` — `Villain` reuses `ToughnessTier`/`EnemyStatusLimit` so
    the *data shape* would line up if a later slice wants to bridge the two, but building that bridge
    is genuinely new scope (a `RefId`/spawn path, `AddParticipantModal.tsx` UI, a decision about
    whether a Villain's narrative-only fields like `Goal`/`Scar` even belong on a `CombatParticipant`)
    that `WorkPlan-V0.5.md`'s own "authored Content Admin collections" framing for this slice doesn't
    ask for. Seed content (one Villain, two NPCs, three Locations) is drawn from `Ruleset-V0.5.md`'s
    own worked Grizza-the-Tall example and the Concept/Hook text introducing her, not invented from
    scratch — see CLAUDE.md's "Architecture: GM stat blocks" section for exactly which seeded fields
    come from the doc verbatim versus are reasonable fill-ins attributed as such.
39. **Slice 9 (Adventures, `0.36.0`) tried a real linked `Clock` for the Countdown first, and
    reversed that design mid-slice once its consequences became clear — the one design this
    migration has walked back on its own, without a repo-owner round, rather than shipped it.**
    `WorkPlan-V0.5.md`'s own scope note reads "a Countdown is a clock variant," and the obvious
    first cut was exactly that: `Adventure.CountdownClockId` pointing at a real `Clock` row (`Kind:
    'Countdown'`), created alongside the Adventure so "includes a working Countdown" would be true
    the instant one existed — mirroring `combat.ts`'s own "create two things in one request"
    pattern for Encounter+Rapport. That fell apart on a fact every other Clock in this app gets to
    ignore: every existing Clock is fully player-visible by design (`ClocksPanel.tsx` renders for
    both GM and Player, and `useLiveCampaign.ts` Realtime-syncs the table to whoever's
    subscribed), but an Adventure's own Countdown is explicitly the GM's *off-screen* reference
    ("what is happening with the Villain when they are off-screen" — the doc's own phrase,
    distinguishing it from a *Threat*, also Countdown-kind but explicitly "player facing"). A
    linked Clock would have leaked through two channels at once: the shared `clocks` list a Player
    already sees in full, and — worse — `useLiveCampaign.ts`'s Realtime subscription, which
    delivers a `postgres_changes` payload's *entire row* to every subscribed client regardless of
    whether the handler reads it, meaning even a client that never renders the Clock's data would
    still receive it over the wire the instant the GM ticked it. Rather than invent this app's
    first field-level access-control mechanism (a `Hidden`/`GMOnly` flag on `Clock`, threaded
    through `listClocksForCampaign`, `ClocksPanel`, and the Realtime hook) to patch a leak in a
    subsystem slice 6 built with a different trust model in mind, slice 9 backed the design out
    entirely: `Adventure.CountdownMarks`/`CountdownSteps` embed the count and the five named steps
    directly on the Adventure document, and `tickAdventureCountdown()` (`adventures.ts`) reuses
    `Clock`'s own clamped-delta tick math as a small standalone function rather than a shared call
    into `clocks.ts` (the two operate on different, incompatible shapes). This keeps the entire
    Countdown inside the same GM-only boundary the rest of the Adventure already needs — see the
    next paragraph — with zero new access-control surface. A genuine Threat a GM *wants* players to
    see stays exactly what it always was: a real `Clock`, created directly through `ClocksPanel`,
    untouched by any of this.

    **The same leak risk is why Adventures are GM-only end to end — the first content in this app
    with no player-facing view at all, not a scoped-down one.** Every prior slice's "track and
    display" philosophy assumed the whole table should see the same state; an Adventure's Concept,
    Villain, and especially its floating Secrets (`Revealed: boolean` is GM bookkeeping — "has this
    come up in play yet" — not an access gate on its own) are spoiler content by the doc's own
    design ("never plan the explicit way the Heroes will uncover" a Secret). Rather than build a
    partial player view that carefully omits unrevealed Secret text (itself another field-level
    redaction mechanism, and one that still wouldn't be safe over Realtime for the same reason as
    above), the whole surface stays GM-only: `campaign.ts`'s bootstrap route only fetches
    `adventures` for a GM membership (the same conditional-fetch shape `invites` already uses for
    Players), all three Express routes (`adventures.ts`) require `Role === 'GM'` — unlike Clocks,
    where any campaign member may act — and `AdventuresPage.tsx` redirects a Player who navigates
    to `/c/:campaignId/adventure` directly. `useLiveCampaign.ts` deliberately does **not** subscribe
    to the `adventures` table at all, on the same Realtime-leaks-full-rows reasoning above; since
    only the GM ever edits an Adventure, a GM's own page just refetches normally and loses nothing
    by skipping live-push. A migration (`20260903212444_adventures.sql`) still gives the table the same
    joinless membership-scoped RLS SELECT policy every other play-state table gets, for the same
    repo-wide reason stated in `20260802163411_init.sql`'s design note (every table gets RLS regardless of
    whether this app's own client ever queries it directly) — not because anything here relies on
    it for the GM-only boundary, which is enforced entirely in the Express layer per this app's
    standing authorization pattern.

40. **`WorkPlan-0.37.0.md` put three decisions to the repo owner before any code — the invite
    email send path, what stays out of the copyable-link/resend UI, and how far "write-in
    answers" should reach — and a codebase audit closed a fourth question (the Adventure panel's
    six requested cleanup items) before any of it was written.** The invite-email decision: a
    **dual send path**, Supabase Auth's `inviteUserByEmail` for an address with no account yet,
    Resend for one that already has one — neither provider alone covers both cases, and this
    wasn't a free technical choice so much as a confirmation that no simpler single-provider
    design was actually available. The scope decision: the GM invite UI gains a copyable link and
    a resend button, but **persisted per-invite delivery status was offered and not selected** —
    so the feature needed no migration, and a send/resend's `delivery` result is transient,
    carried in the response only. The write-in decision: "write-in answers" means **free text on
    fixed-choice fields only** — `NPC.Type`/`Location.LocationType` gained an opt-in `allowCustom`
    flag, while custom user-defined fields per entry, glossary auto-linking on the three GM
    stat-block collections, and player-facing NPC/Location views were all offered and not
    selected. Treat all three "not selected" items as decisions, not an unfinished TODO — don't
    build them without a fresh repo-owner ask.

    **The Adventure-panel item needed no repo-owner decision, because a pre-code audit found half
    the request was already satisfied.** Three of six requested cleanup items — touch targets,
    appearance-token cleanliness, and page/nav chrome consistency — were verified against the
    actual code (`grep` for hardcoded colors, the responsive smoke test's own touch-target
    assertion, a direct comparison against `CombatPage.tsx`'s chrome) and found already correct;
    doing that work again would have been pure churn. The three real gaps — no responsive layout
    at all on the panel (a `640px`-capped stacked column at every width from 360px to 2560px),
    flat heading structure, and a genuinely unlabelled `<select>` — got the same treatment `0.24.0`
    already established for `AbilitiesSkillsPanel`/`LoadPanel`: a named CSS container on the card,
    `@container` pairing its NPCs/Locations ref-lists once measured wide enough, rather than a
    hand-derived viewport breakpoint. See `CLAUDE.md`'s "Architecture: campaign invites" section
    and `WorkPlan-0.37.0.md` for the full writeup of all four.

41. **`0.40.0`'s sheet density pass put five decisions to the repo owner before any code, and the
    binding constraint on three of them was arithmetic rather than taste.** The feedback was four
    iPhone screenshots: wasted space in Party Identity, oversized Status cards with overflowing
    text, the same squished feeling in Background/Motifs, and Looks chips that each took a row
    while rendering *larger* than the labels above them. The first decision was scope — a
    **systemic pass** (a real type and spacing scale, plus shared primitives, re-applied across
    four panels) rather than four targeted fixes, on the grounds that the complaints were four
    symptoms of one cause: the app had colour and font tokens but nothing dimensional, so size was
    the one axis its own `theme-tokens` skill could not enforce, and 19 distinct font sizes had
    accumulated in the sheet feature alone.

    **The Status row could not be built as literally requested, and measuring is what established
    that.** The ask was "the name and the pips on the same line, with the rank number shown in the
    filled pip instead of separately". The rank-in-the-box half is exactly what shipped. The
    same-line half runs into `responsive-smoke.mjs`, which requires every
    `button, a, input, select, textarea` to hold its own 44×44 non-overlapping hit area on a touch
    viewport: six tappable boxes therefore claim ~244px, against a *measured* 226px of row content
    at a 360px viewport under Notice Board. A name and six individually tappable boxes cannot share
    that line, at any font size. Two consequences were confirmed with the repo owner rather than
    guessed: the boxes **collapse behind a single rank chip that expands them** on a narrow row,
    and short authored text stops being rendered as a permanently-live `<input>` app-wide. The
    second is what actually buys the width — not by escaping the 44px floor (a read-only pill is
    still a `<button>` and still needs it) but by halving the *number* of controls per value.

    **Two of the numbers in the approved plan were wrong, and the browser corrected them.** The
    plan asserted 214px of row content (it is 226px) and that Statuses fell 6px short of three
    columns at 2560px (it has 15px of slack). Both came from arithmetic over token values; both
    were replaced by a scripted probe against the real harness. That probe also surfaced a latent
    bug no one had reported: `.statusGroups`' `minmax(290px, 1fr)` floor exceeded the 274px panel
    at 360px, so the board overran the panel's own padding — invisible to the smoke test, which
    only checks *document*-level overflow. `min(430px, 100%)` fixes the class of bug, not just the
    instance.

    **The column floor and the row layout had to be derived together, which the plan did not
    anticipate.** Raising the floor to 430px looks like a wide-screen tweak in isolation; it is
    actually what makes the one-line row reachable on a 1440p monitor at all. At the old 290px a
    2560px screen produced three columns of 261px — each too narrow for the row inside it, so the
    widest supported screen got the *collapsed* layout everywhere. Columns you cannot use are not
    density.

    **The expanded Status state reproduced a documented trap, and only a purpose-built probe caught
    it.** The first cut gave `boxes` a `1fr` column beside `remove`, leaving ~218px for a 244px
    row, so `.pip-row`'s own `flex-wrap` safety valve engaged and the wrapped boxes' 44px overlays
    overlapped vertically — the identical failure `0.39.0`'s `.rowHead` comment already records
    from an earlier cut that split `pips | rank` the same way. The responsive smoke test cannot see
    it, because it never opens the expanded state. Worth internalising: **a state reachable only by
    interaction is outside the smoke test's coverage entirely**, and a layout that only exists
    after a tap needs its own check.

42. **`0.41.0` finished `0.40.0`'s two follow-ups and, in doing so, found that three of `0.40.0`'s
    own claims were false — which is the more useful thing to record.** The work itself was as
    scoped: every literal px font-size in `apps/web/src` is gone (405 declarations across 67 files),
    and interaction-gated layout has a standing check for the first time. Two repo-owner decisions
    shaped it — map the large display sizes onto the existing six steps rather than extending the
    scale (accepted with the consequence stated: the biggest numerals on the sheet get visibly
    smaller), and cover every interaction-gated state in the app rather than only the two `0.40.0`
    added, fixing small pre-existing failures and reporting the rest.

    **The false claims are worth naming individually, because they failed in three different ways.**
    The first was a *fabricated discovery*: `0.40.0` reported finding and fixing an iOS zoom bug,
    when `layout.css` had already raised text controls to 16px on a coarse pointer since PR #68 —
    what actually shipped was a duplicate of that rule, narrated as a fix in the CHANGELOG, the PR
    body, `CLAUDE.md`, and directly to the repo owner twice. The failure was reasoning from
    documented browser behaviour plus the component CSS without ever grepping for an existing global
    rule. The second was an *understated leftover*: "~140 literals in ~19 untouched files" against a
    real 405 across 67, with the four panels called "converted" only partly converted. The third was
    a *fix that didn't work being described as one*: a commit widened a horizontal `gap` to resolve a
    vertical overlap and its message says it fixed it; the check still failed all 10 cells
    afterwards.

    **The common thread is that none of the three was caught by a test — all three were caught by
    inventory.** The type sweep needed a file-by-file survey, which is what surfaced the duplicated
    rule; the interaction check needed its failures read carefully, which is what surfaced the
    wrong-axis fix. A green suite said nothing about any of them. Worth remembering next time a
    release's own summary is the only evidence that something was fixed.

    **One bug found and deliberately left**: `InfoTooltip`'s trigger uses a `.tap` overlay inside
    tightly stacked vertical lists — precisely what `CheckboxRow`'s own doc comment says that
    overlay is the wrong tool for. `0.41.0` fixed the single failing instance; fixing the class
    changes every call site and needs its own verification pass.

43. **Ruleset V0.6 is adopted (fifty-third session, docs-only at `0.41.0`), and two of its calls are
    ours rather than the document's.** `Planning Docs/Ruleset-V0.6.md` supersedes `Ruleset-V0.5.md`,
    which moves to `Planning Docs/archive/` carrying a SUPERSEDED banner — archived rather than
    deleted, deliberately: the 2026-09-03 design meeting framed V0.6's harm model as *an experiment
    to compare against the existing system*, and Ryan's own stated process was to preserve V0.5 in
    the legacy material. If playtesting favours ranked Statuses, V0.5 is what the app falls back to.
    The migration is staged as eight slices in `WorkPlan-V0.6.md` (`0.42.0`-`0.49.0`), none built yet.

    **V0.6's central change: Statuses stop being ranked tracks.** Harm splits into **Strain** (a
    5-box short-term track that clears at end of scene) and **Statuses** (Minor ×3 / Major ×2 /
    Severe ×1 slots, each a written injury carrying a fixed penalty — Minor −1, Major Disadvantage,
    Severe roll 1d6 instead of 2d6, and only the highest ever applies). **Boons & Banes** — unranked
    situational tags compared for Advantage/Disadvantage — replace positive and situational ranked
    modifiers, and a **Healing Track** replaces Recovery spending. Skill and Flaw Tags become
    mechanical (+1 / −1, with a Flaw also marking Potential whether you hit or miss).

    **Decision 1: extend Strain into Combat ourselves.** `Ruleset-V0.6.md`'s Combat Basics chapter
    is **byte-identical to V0.5's** — verified by diffing the two ranges directly, not inferred. It
    was never rewritten: it still says "Apply *Status 5*", still spends Recoveries, still defines
    Unstable at Rank 4, still treats Cover as a ranked Positive Status, and still has Defend negate
    "a Status", none of which is compatible with the Strain chapter twelve pages earlier. Ryan
    flagged the same work himself, with a literal `Set Status Limits. !! UPDATE` marker on the
    Villain template. Three options were put to the repo owner — build Strain for Freeplay only and
    freeze Combat; extend Strain into Combat ourselves; or run both behind a ruleset switch — and
    **extending Strain into Combat was chosen**, so the app carries one coherent harm system rather
    than two. Because that means writing rules the document doesn't, the mapping is fixed **once**,
    in `WorkPlan-V0.6.md` Section B1, rather than improvised per-slice: Engage deals 5/4/3 (Melee)
    and 4/3/2 (Ranged) **Strain**; Toughness and the Resist formula keep their existing arithmetic
    with a new unit; Armor negating Strain outright is V0.6's own Armor rule verbatim and so isn't
    an invention at all; Cover becomes a **Boon** on the target rather than a ranked subtraction;
    Bolster is +1 Strain, Halt/Impede give a **Bane**, Brace is −1 Strain, Repel pushes bands equal
    to the target's highest Status **severity**; Recuperate in Combat becomes the Healing Track; and
    `PendingStatusOffer` becomes `PendingStrainOffer`, keeping the same ownership constraint that a
    PC's own player is the only one who may write their sheet. **The single largest invention is
    enemy Status Limits becoming Strain Limits** on a counting track — enemies have no severity
    slots and V0.6 never gives them any — and that is precisely where Ryan's `!! UPDATE` marker
    sits, so slice 3 should surface it as a documented assumption rather than bury it in a constant.

    **Decision 2: retire the Subdued flow, keep the data.** V0.6 deletes the entire "Limits, Scars,
    & Death" section — Scars, Risk Death, Blaze of Glory, Total Party Subdual and Resurrection all
    vanish with no replacement — and redefines Subdued purely as "no higher Strain box is free and
    no Status slot can absorb the rest". The 2026-09-03 meeting lists Last Stand, surrender and
    capture as explicitly unresolved, so this is a gap the document knows it has. The repo owner
    chose the middle option of three: `SubduedModal`'s three-way choice, `resolveRiskDeath()` and
    `makeScar()` **retire from the trigger path** (all three are gone from the codebase entirely as
    of `0.42.0`), but `CharacterSheet.Scars[]` and its display
    **stay**, so no existing entry is lost and a future Last Stand rule has somewhere to land.
    Deleting them outright was offered and declined for that reason.

    **Four meeting decisions never reached V0.6's text and are treated as real scope anyway**, per
    the repo owner: Rapport overflow (Rapport may exceed its cap of 5, overflow is preserved until
    Camp, and spending *any* Rapport before Camp forfeits the overflow — 10/5 spending 1 becomes
    4/5, not 9/5), Load wildcard slots (unused boxes filled by declaring an ordinary item mid-play;
    ordinary items evaporate at Camp, named ones persist and permanently consume Load), Threats
    promoted onto a player-facing quest board, and pronouns on the Hero sheet. `WorkPlan-V0.6.md`
    Section A4 records that the document doesn't say any of this, because a future reader diffing
    the app against the ruleset would otherwise find four behaviours with no textual basis. This is
    the same discipline item 7 applies to the pre-V0.5 "14,000+ line working design doc": a decision
    that can't be checked against a citable source is recorded as a decision, not left to look like
    a reading.

    **Four V0.5 gaps closed on their own**, and are recorded as closed in `HANDOFF.md` rather than
    silently dropped — the Level-vs-Tier gate (V0.6 deletes the contradictory section, so item 29's
    DAG-only judgment call became the plain text), "Shot in the Dark" (deleted), the Recoveries
    "6 (or 8?)" question (moot), and whether the Status Rank cap of 6 should scale (moot for Heroes).
    Note the knock-on: `CharacterSheet.Level` was kept in `0.31.0` *only* because the now-deleted
    section named it, so it is left with no doc support at all.

44. **V0.6 slice 1 (harm primitives) shipped as `0.42.0`, and several judgment calls were made
    during the build itself, beyond the mapping item 43 already pre-planned.** `WorkPlan-V0.6.md`
    Section B1 answered *what* Combat's harm-dealing should map to; these are the *how*, settled
    while writing the code rather than in the planning pass.

    **An Enemy's "which Strain track" has to stay a real, GM-picked field.** Item 43's mapping table
    doesn't say how the attacker picks which of an Enemy's several named tracks (Hurt, Scared, …) an
    Engage roll marks — B1 only says Strain replaces ranked Status Ranks as the *unit*. Dropping the
    old Status-name text field entirely (since a PC target's Strain genuinely has no name any more)
    would have silently broken multi-track Enemy stat blocks, since `isEnemyDefeated()` keys off
    matching a named `EnemyStatusLimit.StatusName`. `CombatMoveModal.tsx` keeps a "which track"
    picker, sourced from the target's own `StatusLimits` when it has any — scoped to Enemy targets
    only, since a PC's Strain is genuinely unnamed. *(Retired in `0.60.0`: revised slice 7 gave an
    enemy one Strain row, so the picker and the named tracks were removed — item 59.)*

    **Cover became a static reminder, not an interactive picker.** The old picker read a target's
    own Positive Statuses and subtracted the highest Rank from the incoming hit — a real numeric
    effect this app could compute. B1's replacement ("a Boon on the target, giving the attacker
    Disadvantage") is a dice-mechanic change with nothing left to compute: this app doesn't roll
    dice, and Boon/Bane-driven Advantage/Disadvantage isn't wired into any roll yet (that's Slice
    2). Building a Boon-sourced picker now would have meant inventing where a target's Boons even
    come from mid-Combat, ahead of the model Slice 2 actually settles. Chose the same "state it,
    don't fake computing it" treatment this app already gives informational Advantage/Disadvantage
    everywhere else, over inventing partial mechanics that would need redoing next slice.

    **Halt/Impede's Enemy-target path keeps marking a Strain track; its (unreachable in practice)
    PC-ally-target path is log-only.** Gambits only ever attach to a PC's own Engage roll, and a
    PC's Engage always targets the opposing (Enemy) side, so the PC-target branch is dead code in
    the current UI — kept as a real branch rather than deleted, since Combat's trust model lets a GM
    drive an Encounter into states the UI doesn't normally reach. Giving an Enemy a "Bane" has no
    mechanical meaning (Enemies don't roll), so that branch stays exactly what it already did:
    mark 2 on a named Strain track. The PC-target branch, if ever reached, logs rather than silently
    doing nothing — this app has no generalized cross-character Bane-offer mechanism (the same
    documented gap as the pre-existing "no generalized cross-character Status targeting" limit).

    **Calculate/Brace push the actor's own Boons array instead of granting a Rank-1 Positive
    Status.** Both used to call `giveStatus()` (retired in this same slice) on the acting PC's own sheet; since Positive Statuses
    no longer exist, and both are genuinely temporary situational tags in V0.6's own framing
    ("Boons and Banes function like temporary Statuses"), pushing onto `Boons` is a direct reading
    of item 43's mapping rather than a new call — Slice 2 is expected to give these real roll
    weight once Boon/Bane comparison is wired into `computeRollBreakdown()`.

    **Make Camp's mechanic (clear one Condition, Recuperate, refresh Armor) was pulled forward from
    Slice 4's own "Moves and Camp content" scope, not left broken.** `StatusesPanel.tsx`'s Make Camp
    button directly manipulated the now-retired `Recoveries` field and ranked `Statuses` array, so
    it had to be rewritten regardless of which slice "owned" Make Camp's text — the alternative was
    shipping a Make Camp button that no longer compiled. The rest of Make Camp's Move text (the
    GM's Countdown-advance prompt, Camp Actions' tag-rewrite option) is untouched.

    **Legacy ranked-Status data is dropped on read, not migrated — confirming, not reopening,
    `WorkPlan-V0.6.md` Section B2's "clean break" call.** A `Statuses` entry with `Marks`/`Polarity`
    and no `Severity` is filtered out by `normalizeSheet()` the next time that sheet is read; there
    is no honest Rank-to-severity mapping, so guessing one would produce "plausible-looking
    garbage" (B2's own words). Same treatment the V0.5 migration's own slice 1 gave the equivalent
    shape change — this project is pre-1.0 with no real users yet, so a wipe-on-read for a shape
    that predates the current ruleset is a self-heal, not data loss requiring separate sign-off.

    **Healing Track uses `Pips`, not the repurposed `StatusBoxes`.** `StatusBoxes`' whole reason for
    existing is sparse marking (gaining 2 then 4 marks boxes 2 and 4, leaving 1 and 3 empty) — which
    is exactly Strain's own rule, so Strain reuses it directly. The Healing Track fills strictly
    left-to-right as segments accumulate (a real cumulative clock, same as Potential/Rapport/Bond),
    so it uses `Pips` instead — using `StatusBoxes` for a clock-shaped value would have been the
    same category error CLAUDE.md's own `Pips`-vs-`StatusBoxes` doc comment already warns against.

45. **V0.6 slice 2 (rolls) shipped as `0.43.0`, and several judgment calls were made settling how
    V0.6's Skill/Flaw Tag and Boon/Bane text becomes code.** `WorkPlan-V0.6.md` Section A2 names
    *what* changed (Tags become mechanical, Push Yourself, Boon/Bane-driven Advantage); these are
    the *how*, same split as item 44 above.

    **A Minor Status penalty folds into `Sources`/`Total`; Major/Severe stay a separate,
    non-numeric `StatusPenalty` display — and this slice deliberately invents no rule for how the
    two kinds of Disadvantage (a Major Status's, and a Boon/Bane comparison's) combine.** V0.6
    doesn't say, and `WorkPlan-V0.6.md` Section D is explicit this app doesn't guess at open
    questions. Both show, clearly labeled, and the table resolves the interaction — the same
    "state it, don't fake computing it" treatment item 44 above already gave Cover.

    **`Move.AdvantageTrigger` retires with no per-Move replacement, because V0.6's own text for
    both Moves that used it already reads as the general Boon/Bane mechanic.** Consult the Past
    says "add a relevant Boon"; Follow a Lead says "roll with Advantage" for a Wealth spend that
    is, itself, just acquiring a Boon under the new model. Neither needed a dedicated code path
    once any Boon can tip the comparison, so `MoveRollHelper.tsx` gained one universal Boons/Banes
    picker instead of two hardcoded branches. Move `Description` text for both was deliberately
    left unrewritten — close enough to make sense under the new mechanic as-is, and re-authoring
    seeded Move text against V0.6 is Slice 4's job, not this one's.

    **Push Yourself's Condition choice is a free pick among all five Virtues, not pinned to the
    rolled Virtue.** V0.6's text just says "mark one Condition," with no stated tie to the roll in
    progress, and this app already treats "which Virtue's Condition" as the player's own choice
    everywhere else (`VirtuesPanel.tsx`). Reuses `markCondition()`/`CrumbleModal` rather than a
    second Crumble-handling path.

    **Skill Tags cap at two per roll (one declared, one more via Push Yourself); Flaw Tags don't
    cap at all.** V0.6 phrases Skill Tag use as a binary choice — declare *your* tag, then Push
    Yourself once if a second applies — never "mark a Condition per additional tag." Flaw Tags get
    the opposite reading on purpose: "**each and any** Flaw Tag that is relevant... will give −1"
    reads as automatic, uncapped stacking, so the roll builder lets every applicable Flaw Tag be
    checked, each its own irreversible −1-and-mark-Potential action.

    **A Flaw Tag mark that fills a Motif's Potential track does not auto-open
    `MotifAdvanceModal`.** `addMotifPotential()` already reports readiness for this; wiring the
    roll builder to reach into the dedicated advance-picker modal mid-roll was judged more scope
    than this slice's own roll-mechanics focus asks for. The track fills and stays filled; the
    player advances it from the Motifs panel afterward. (V0.6 also changes *when* a full track
    advances — at the next Make Camp, not immediately — but that's Section A2's own separate item,
    untouched by this slice; `MotifAdvanceModal`/`PartyAdvanceModal` still fire on the spot.)

46. **V0.6 slice 3 (Combat on Strain) shipped as `0.44.0`, closing out `WorkPlan-V0.6.md` Section
    B1's mapping table and the remaining Combat Loop additions.** Slice 1 had already applied B1 at
    the primitive level (forced by `CharacterStatus`'s retype breaking compilation); this slice
    finished the parts that didn't need to happen just to compile.

    **Brace's mismapping was a real bug this slice's own research found, not new scope to invent.**
    B1 gives Calculate and Brace genuinely different shapes — Calculate is "+1 forward" (a temporary
    edge, exactly what a Boon already models), Brace is "−1 Strain from everything until your next
    turn" (a numeric reduction with a duration this app has never tracked). Slice 1's code mapped
    both onto the same "push a Boon" primitive, which made Brace look wired up while silently doing
    something the doc never described. Fixed by moving Brace to the same logged-only treatment
    Seize/Other already get, rather than inventing timed-buff tracking to make the Boon mapping
    technically work.

    **Surprise needed no new stored field** — `firstToActFromSurprise()` mirrors
    `firstToActFromInitiative()`'s shape (GM reports the outcome, the function derives `ActingSide`)
    with no roll at all, since Combat Loop step 4 is mutually exclusive with step 5's dice. The
    doc's own further "at the GM's discretion" clause (a head-start round, fewer actions, or
    Disadvantage for the surprised side) is deliberately left as GM narrative discretion rather than
    a formula — the same treatment this app already gives Seize/Other Gambits and Boss abilities.
    (Both functions were retired in `0.58.0`: the revision drops the initiative roll and makes
    surprise per unit — decision 57.)

    **Combat-Goal Potential had to be self-serve, not a GM-driven bulk action** — the sheet
    owner-only write rule (`sheet.ts`'s PUT) that already shapes `PendingStrainOffer` applies here
    too: the GM can mark the Encounter's `CombatGoalAchieved`, but only each player can mark their
    own Motif's Potential. A local `potentialClaimed` flag (not persisted on the Encounter) guards
    against a double-click, the same self-report trust model as Aid and Defiant Goal declarations.

    **"No Potential on a 6- in Combat" is recorded as a documented no-op, not built.** The doc's own
    full sentence frames this as a carve-out from a general "rolls can award Potential on a miss"
    rule — and this app has no such general rule. The only Potential-on-a-roll mechanic anywhere in
    the app is Slice 2's Flaw Tags, which mark Potential unconditionally and aren't tier-gated at
    all, so there is nothing for this carve-out to actually suppress. Building a suppression
    mechanism would mean inventing the general rule Section D item 10 itself flags as still
    unresolved ("Any rolls made with a Virtue marked with a Condition award 1 Potential
    (optional??)") — exactly the kind of guess this project's discipline forbids.

    **Boss Last Stand / 1d6-Wounded numbers get a documented-assumption `InfoTooltip`, not new
    mechanics** — B1's own "left open" note asks for exactly this ("surface it in the UI... rather
    than bury it in a constant"), since Ryan's own `!! UPDATE` marker on the Villain template means
    the Rank-read-as-Strain assumption may not be final. `Villain.Attacks`' freeform prose itself
    stays untouched — already established (item 38) as bespoke GM flavor text, not a formula.

    **A real, pre-existing accessibility bug — three raw `<input type="checkbox">` elements at
    13×13px — was found by this slice's own new test coverage, not introduced by it.**
    `CombatMoveModal.tsx` had never had an interaction-smoke state that actually opened it before
    this slice added one (`modal: Engage`), so its checkboxes (Cover, Rolled-12+, and this slice's
    own two new Boons/Banes pickers) had never been measured against the 44×44 touch-target floor.
    Fixed by switching all four to the shared `CheckboxRow` component, already `MoveRollHelper.tsx`'s
    own convention for the identical picker. A second, smaller near-miss came from the same new
    coverage once the Boons/Banes grid used real 44px rows: the `.advantageRow` InfoTooltip trigger
    directly below it collided by 5px at the old 8px `margin-top` — bumped to 24px, the same
    clearance value `VirtuesPanel.module.css`'s own identical class of bug already settled on, and
    re-verified against the smoke test rather than assumed to transfer.

47. **V0.6 slice 4 (Moves and Camp content) shipped as `0.45.0`, the largest single slice of the
    migration by lines touched.** All 22 seeded Moves re-authored against `Ruleset-V0.6.md`'s
    literal text, two Move renames (Level Up → Advance a Motif, Undertake a Journey → Set Out), the
    new five-way Consequence vocabulary, the Make Camp/Keep Watch/Set Out/Enjoy Downtime/End the
    Session flows rebuilt, the advance-at-next-Camp timing change, and a glossary sweep — see
    CLAUDE.md's new "Architecture: Moves and Camp content (V0.6 slice 4)" section for the full
    account. A handful of real judgment calls and findings, recorded here rather than left implicit:

    **The advance-at-next-Camp timing change needed no new stored field, only a different
    trigger.** V0.6's own text — a full Potential/Rapport track "advances the next time you Make
    Camp" — ruled out the shipped behaviour of auto-opening the advance picker the instant a track
    hit cap, which read as advancing immediately rather than at an actual Camp. Rather than invent
    a new "is the party at Camp right now" session concept to gate this properly, the fix is purely
    UI: stop auto-opening the picker, and show a persistent "Ready to advance" button instead that
    opens the same picker whenever the player actually taps it. This is the same track-and-display
    philosophy the rest of this app already applies to Combat and Clocks, extended here to
    Advancement for the first time.

    **Two shared helpers were extracted because two call sites genuinely needed the identical
    mutation, not preemptively.** `rewriteMotifTag()` (`logic.ts`) is the exact same "rewrite a
    Skill or Flaw Tag" operation both the new Camp Action and `EndSessionModal.tsx`'s new growth
    option need — real, load-bearing duplication removed, not a speculative abstraction.
    `applyRecuperateEffect()` (`engine.ts`) is `StatusesPanel.tsx`'s own Recuperate mutation pulled
    into a pure function taking a `takeStrain` flag, so Enjoy Downtime's Rest ("Recuperate without
    taking Strain") calls the identical logic with one flag flipped instead of drifting from it.

    **Two real bugs found by this slice's own research and new coverage, not introduced by it —
    both in `interaction-smoke.mjs`, not in application code.** The "modal: Give a Status"/"modal:
    Heal a Status" states had targeted button labels (`Give a Status…`/`Heal a Status…`) that slice
    1 renamed to `Take Strain…`/`Recuperate…` three releases ago, in `0.42.0`. The script's own
    "trigger not present, skipped"
    fallback — added so a viewport-conditional control doesn't fail the whole suite — silently
    swallowed the miss instead of failing, so this carried zero CI signal for three whole slices.
    Verified factually before assuming a bug: running the two stale states directly confirmed
    "trigger not present" at every viewport, not inferred from reading the diff. Renamed to match
    the real button text; both pass clean now, alongside the `modal: Set Out` rename this slice's
    own Move rename required.

48. **V0.6 slice 5 (Load and identity) shipped as `0.46.0`, building `WorkPlan-V0.6.md` Section
    A4's items 2 and 4 — decisions the repo owner confirmed in meetings but that never made it into
    `Ruleset-V0.6.md`'s own text.** Wildcard Load declarations, Light/Heavy Loadouts granting a
    matching Boon/Bane, and a freeform Pronouns field on `Character` — see CLAUDE.md's new
    "Architecture: Load and identity (V0.6 slice 5)" section for the full account. Three real
    judgment calls, recorded here rather than left implicit:

    **A wildcard declaration is its own list, `CharacterSheet.WildcardDeclarations`, not folded
    into the existing catalog `Items[]` list.** A wildcard has no `ItemId`/`Charges` (there's
    nothing in `library.items` to reference — it was invented at the table) and a catalog
    `CharacterItem` has no `Persistent` flag; giving one list both shapes would mean every catalog
    item carrying a meaningless `Persistent` field or every wildcard carrying a fake `ItemId`. Kept
    as two lists, summed together in `carriedLoad()` instead.

    **The doc's "+1 Movement"/"-1 Speed in Combat" clauses, in the same paragraph as the Boon/Bane
    grant, are deliberately not modeled — a scoping decision, not an oversight.**
    `WorkPlan-V0.6.md`'s own Slice 5 bullet only names the Boon/Bane grant, and this app has never
    had a numeric Combat movement/speed stat to attach a "+1"/"-1" to — Range has been
    theater-of-the-mind bands since Combat was first built, a standing design constraint (see
    CLAUDE.md's "Architecture: Combat"), not something this slice reopens. Only the Boon/Bane half
    of that paragraph shipped.

    **`Character` needed an actual Postgres migration for `Pronouns`, unlike every other field this
    migration has added so far.** Every prior V0.6 slice's new fields lived on a JSONB blob
    (`CharacterSheet`/`Party`/`Library`) and needed only a TypeScript type change plus a
    normalize-on-read backfill. `characters` is a real row-shaped table, so `Pronouns` needed
    migration `20260910133958_character_pronouns.sql` (`pronouns text not null default ''`, backfilling every
    existing row in the same statement) — the first migration this eight-slice plan has actually
    required. No post-creation edit route was added for it, matching the fact that `Name` itself
    has never had one either — see "Working conventions"' existing Virtue-scores/Theme precedent
    (an edit affordance needs an explicit repo-owner ask, not an assumption).

49. **V0.6 slice 6 (Clocks) shipped as `0.47.0`, building `WorkPlan-V0.6.md`'s Clocks rewrite and
    Section A4 item 3 (the Quest Board).** `ClockKind` renamed/split (`'Basic'` → `'Opposition'`,
    `'Countdown'` → `'Threat'`/`'Project'`), Threat Clocks gained Goal/Skill Tags/Developments, and
    a GM can promote a Threat onto a player-facing Quest Board — see CLAUDE.md's new "Architecture:
    Clocks (V0.6 slice 6)" section for the full account. Three real judgment calls, recorded here
    rather than left implicit:

    **The Basic→Opposition rename translates forward on read; the Countdown→Threat/Project split
    defaults to Threat — the two needed different treatments because only one of them is an honest
    rename.** `normalizeClock()` (`logic.ts`) maps a legacy `'Basic'` Clock to `'Opposition'`
    losslessly (same mechanic, new name only). `'Countdown'` splitting into two real Kinds has no
    such honest mapping — there's no way to know from stored data alone whether a given legacy
    Countdown Clock was a GM's Threat or a Hero's Project — so every legacy Countdown defaults to
    `'Threat'`, the closer semantic match, rather than guessing per-clock or discarding the Clock
    outright. A documented default, not a silent one.

    **Developments are plain player-visible text, not GM-only spoiler content — a real scoping
    call, not an assumption either way.** The doc's own framing of a Threat Clock as explicitly
    "player facing" settled this in favor of visibility; building a hidden-until-triggered
    mechanism would have meant reopening the same Realtime-payload-leak problem that forced
    Adventures onto their own GM-only surface (item 39 above) — a real, separate architecture
    decision this slice's own scope didn't ask for.

    **The Quest Board renders promoted Threats as decorative summary cards, not a second copy of
    the full interactive `ClockCard`.** The same Clock still renders fully, with all its real
    controls, in the ordinary Open list right below — rendering the identical `ClockCard` twice
    would duplicate that card's own element ids (the risk-row `aria-labelledby` target, in
    particular), a real accessibility bug rather than just visual redundancy. The Quest Board card
    carries no buttons or inputs of its own for exactly this reason.

50. **V0.6 slice 7 (Party and Bond) shipped as `0.48.0`, building `WorkPlan-V0.6.md` Section A4
    item 1 (Rapport overflow) and Section C's Bond spend menu.** Rapport can now exceed its
    5-per-track cap and banks the overflow until the next Make Camp — spending Rapport before then
    forfeits the banked amount and resolves from the cap instead (the meeting's own worked example:
    10/5, spend 1, lands at 4/5, not 9/5) — and both Bond UIs (`AdvancementPanel.tsx`,
    `CampaignBonds.tsx`) gained V0.6's real five-option spend picker in place of one hardcoded
    button. See CLAUDE.md's new "Architecture: Party and Bond (V0.6 slice 7)" section for the full
    account. Three real judgment calls, recorded here rather than left implicit:

    **Party Skill/Weakness Tags get storage and a declare-and-log roll affordance, but deliberately
    no numeric effect on a roll — `WorkPlan-V0.6.md` Section D item 8's own economy question is
    still explicitly open, not something this slice guessed at.** The doc's own unanswered
    questions ("Maybe they are stronger than Hero? +2? Advantage?") rule out inventing a bonus;
    `MoveRollHelper.tsx`'s new "Party Tags relevant to this roll" section only logs a declaration to
    `Party.History`, the same "this app can't see a roll, so it can't enforce or add a bonus — that
    stays with the table" treatment the neighboring Aid tooltip already gives Rapport spending,
    applied here to a mechanic whose very shape is still unresolved rather than one whose timing
    just can't be detected.

    **The Bond spend menu's fifth option — "mark a Condition on them, or give them a Rank 2
    Status" — uses stale pre-Strain wording, mapped to "a Minor Status" rather than copied
    verbatim.** The Bond chapter, like Combat's, was never rewritten for V0.6's severity-slot harm
    model (item 43's B1 mapping only ever covered Combat), so "Rank 2" names a mechanic this app no
    longer has. Minor is the closest severity-slot equivalent — the same kind of documented,
    B1-style reading this app already gives every other stale "Rank N" reference it encounters in a
    chapter V0.6 left otherwise unrewritten, rather than silently picking a number or reproducing
    text that no longer parses against the current rules.

    **The Bond spend picker needed building in two files, not one — the same "lives in two places"
    risk the Kin→Bond rename already flagged for this exact pair, addressed proactively rather than
    fixing one and letting the other drift.** `AdvancementPanel.tsx` (the sheet's own Bond section)
    and `CampaignBonds.tsx` (the Campaign Shell's independent Bond view) each hardcoded their own
    single "Spend a Bond" button with an identical generic note; both needed the identical
    five-option picker, built against a single shared `BOND_SPEND_OPTIONS` constant so the two
    UIs' wording can't independently diverge the way `AdvancementPanel.tsx`/`CampaignBonds.tsx`'s
    separate `TYPE_LABELS` maps already once did for the Kin→Bond rename.

51. **V0.6 slice 8 (Creating the World) shipped as `0.49.0`, closing out `WorkPlan-V0.6.md`'s
    eight-slice migration in full.** CATS plus a collaborative map build ship as a new, fully
    collaborative `World` document — one per campaign, the same single-row JSONB-blob shape `Party`
    already established — reachable at `/c/:campaignId/world` for the campaign's whole life, not
    just during Signup. See CLAUDE.md's new "Architecture: Creating the World (V0.6 slice 8)"
    section for the full account. Two real judgment calls, recorded here rather than left implicit:

    **The chapter's own headers name six sections, not five — `WorkPlan-V0.6.md`'s own "five-step"
    paraphrase and the source document's actual section count disagree, and this app ships all six
    rather than picking whichever number to believe.** "Step 2" is used twice in the source text
    ("The Surrounding Regions" and, a numbering slip rather than a merged step, "Places of
    Interest"), so the document reads as five step *numbers* wrapping six named *sections*. Rather
    than merge two sections to make "five-step" literally true, or drop one to make the header
    numbers add up, this app builds `StartingPlace`, `Regions`, `PlacesOfInterest`,
    `PersonalPlaces`, `Connectors`, and `Rumors` as six real, independent pieces of `World` — the
    same "carry the doc's own contradiction forward rather than guess at a fix" discipline already
    applied to the Adventure Countdown's own "five steps, prose promises six" inconsistency (item
    39 above).

    **World-building happens before character creation in this app, reversing the chapter's own
    narrated order — a consequence of the Slice 8 scope bullet's own "Signup-phase surface"
    framing, not an independent guess made here.** The chapter's prose walks through Character
    Creation first, then "Making Your World" second ("Now it is time to place them in a setting");
    this app's `Campaign.Phase` model already reserves character creation for `PartyCreation`, the
    phase *after* Signup, so building World-content at Signup necessarily precedes it. Rather than
    reopen that phase ordering — a change with consequences well beyond this one slice — `World`
    stays reachable (not phase-gated) for the campaign's whole life, and `PersonalPlace` (the one
    section whose doc text presupposes characters already exist — "starting with the eldest
    character... a place that holds some significance to them") drops any `CharacterId` reference
    entirely, staying plain freeform text like every other section here, since no character exists
    yet when this content is most likely being written.

52. **Adventure Prep's prose fields link glossary terms via a read/edit toggle (`0.54.0`), which is
    open issue 21's first option, chosen by the repo owner rather than inferred.** CLAUDE.md's
    frontend convention is that *any* authored prose rendered anywhere goes through `GlossaryText`.
    Adventure Prep was the one surface that could not comply: Concept, Hook, every Secret and every
    Countdown step are live `onBlur`-committing `<textarea>`s, and `GlossaryText` wraps text nodes,
    so it has nothing to attach to inside an editable control. The issue listed three options — a
    per-field read-only/edit toggle, a glossary-linked shadow copy beside each editor, or accepting
    that GM prep prose is the one place terms do not link — and recorded that **nobody had chosen**;
    the app did the third by omission.

    The toggle was picked. `ProseField` (`apps/web/src/components/form/ProseField.tsx`) renders
    linked prose that becomes a `<textarea>` on activation. Four things about it are decisions
    rather than implementation detail:

    - **The read view is a `div[role="button"]`, not a `<button>`, and that is forced.**
      `GlossaryText` renders each term as its own `<span role="button">`; a real `<button>` wrapper
      would nest interactive elements — invalid HTML, and it would swallow the very term taps this
      change exists to enable. It also keeps the block out of the responsive smoke test's
      `button, a, input, select, textarea` query, the same call `GlossaryText` already documents
      for its terms.
    - **No new plumbing was needed for "tap a term without entering the editor".** `GlossaryText`'s
      term span already calls `e.stopPropagation()`, added so a definition inside a clickable Bond
      history row wouldn't also fire the row. That carries this case unchanged.
    - **Escape now abandons an edit.** These fields commit on blur and Escape did nothing at all
      before, so there was no way to back out of a change. Adding it is a real gain, and it is also
      what lets `interaction-smoke.mjs` exercise the open editor without a write reaching a backend
      the harness does not run.
    - **The editor's height is floored to the read box measured at activation, not computed from
      its own content.** This was measured rather than assumed and the obvious version was wrong:
      a `<textarea>` sizes from `rows`/`min-height` while the read view sizes from content, so on
      the seeded fixture at 390px, activating Concept collapsed 78.4px to 56.0px and Hook 98.6px to
      56.0px — the Secrets list leaping up under the GM's finger. Content-sizing the textarea
      narrowed it but left 14-19px, because the two wrap into different line counts at the same
      width. Pinning the floor to what the reader just saw closes it by construction. A further
      7px page jog remained even once both boxes measured identically, because a `<textarea>` is
      `inline-block` and a div is `block`, so margins collapsed differently with the wrapper —
      hence the shared `.box { display: block }` on both halves. Final: 0.00px box delta and 0.00px
      page shift across 20 width/appearance combinations.

    **Neither smoke pass caught any of that, and neither is broken for missing it.** Both measure a
    single state for overflow, hit area and overlap; each state here was individually clean. The
    bug lived only in the *difference* between two states, which is what
    `responsive-device-qa`'s step 2 exists for and why the numbers above were taken by hand.

    One consequence worth naming: a locked Adventure (archived or `Concluded`) previously showed
    *disabled* textareas and now shows linked prose, which is strictly better — reading a concluded
    Adventure back is exactly when the terms are worth having.

53. **The 2026-09-15 revision of V0.6 is adopted (sixty-fourth session, docs-only at `0.54.1`), and
    its migration is planned for orchestrated, parallel implementation.** What happened: Ryan's full
    consistency pass keeps the "V0.6" name and replaces `Planning Docs/Ruleset-V0.6.md` verbatim (a
    header comment added, body byte-identical to the file Mike committed). The 2026-09-09 text is
    archived as `Planning Docs/archive/Ruleset-V0.6-2026-09-09.md` behind a SUPERSEDED banner —
    kept for the same reason item 43 kept V0.5: the shipped `0.42.0`-`0.54.x` code was built against
    it. The seven design-meeting summaries (2026-07-24 through 2026-09-15) are filed in
    `Planning Docs/Meeting Notes/` as source material. The migration is staged in
    `Planning Docs/WorkPlan-V0.6-Revision.md`; none of it is built.

    The revision's central changes, in one paragraph: the universal Hero Roll (+1 for one Skill Tag,
    −1 per Flaw Tag, Push Yourself once, final modifier capped at ±3, then Advantage/Disadvantage);
    Conditions give a Bane instead of −2; Resist is a Hero Roll with a fixed 2/1/0 reduction; the
    GM's Misfortune currency (+1 on every 6-, spent on Hard Moves, reset to 1 when an Adventure
    concludes); the Party becomes a character (13 Party Motifs, two Skill and two Flaw Tags that
    refresh at Make Camp, a Party Quest with Act Breaks and Forsakes, Party Improvements);
    Connections with Connection Tags and a defined Forge a Bond; and a fully rewritten Combat and
    Enemies chapter (per-unit surprise, Prepare, new Engage values, Repeated Attacks down to Double
    Disadvantage, enemy profiles, Guard, Enemy Virtues, Legendary phases). `WorkPlan-V0.6.md`
    Section B1's Combat mapping — item 43's Decision 1 — is superseded by the revision's own rules.

    Decision 1, Misfortune is shared and self-reported: everyone sees the count; a player reporting a
    6- in the app adds 1 automatically; only the GM spends or resets it; marking an Adventure
    `Concluded` resets it to 1. It is stored on `Party` and protected server-side — the whole-document
    party `PUT` preserves the stored value, and dedicated routes do the changes.

    Decision 2, a clean break for enemy, Villain and NPC combat stats: `Toughness` and named Status
    Limits are dropped on read rather than translated, and the seeded enemies are rebuilt from the
    rulebook's own Goblin and Grizza — the same treatment slice 1 of the first V0.6 migration gave
    ranked Statuses (item 44), because there is no honest conversion and live data is seed-only.

    Decision 3, four meeting-note extras are in scope even though the rulebook does not describe them:
    Forward/Ongoing reminders (2026-09-03: help players remember forward and ongoing benefits), a
    dice-odds readout (2026-08-27: simulate roll probabilities and modifier stacking), a GM reference
    panel for the new GM chapter, and spawning Villains and NPCs into Combat. The odds readout is
    admin-only, behind a "Debug mode" toggle in the admin panel; regular accounts never see it.
    Computing exact odds by enumerating outcomes is deterministic arithmetic, not a dice roll, so it
    does not conflict with item 13's decision that the app never rolls dice for the player.

    Decision 4, how it gets built: an orchestrator lands each slice's contract first (types,
    signatures, read-time defaults, truth-table tests), then dispatches parallel implementer work
    packages with disjoint file ownership, and reviews every one against a fixed gate before accepting
    it — `WorkPlan-V0.6-Revision.md` Section C.

    Our readings of the text, each recorded rather than left implicit: the seeded Conditions are
    renamed to Guilty, Angry and Insecure — the seed's Hopeless, Irrational and Distracted are
    pre-V0.5 names neither V0.5 nor either V0.6 text uses, which `WorkPlan-V0.6.md` Section A1
    wrongly listed as matching; the rolled Virtue's own marked Condition is pre-checked as a relevant
    Bane (a UI default, not a rule); Villains and NPCs take the Enemies chapter's stat block despite
    their templates' stale "Status Limits" wording, because the revision's own Grizza is written in
    the new format; Armor follows each chapter's own timing (instead of Resisting outside Combat,
    after it inside Combat); a GM-invoked Party Flaw Tag is −1 and each Skill Tag contributed to Work
    Together is +1, both inside the ±3 cap; the Bond-5 lock and the spend-below-0 Level drop retire
    with their text; "Weakness Tag" in the Progress the Party move is read as Flaw Tag.

    Two live defects the planning sweep found, independent of the rules: no route ever creates a Bond
    row (`HANDOFF.md` open issue 23), and the party route clamps Rapport to the cap, undoing
    `0.48.0`'s overflow on every save (open issue 24).

54. **Revised V0.6 slice 3 (Hero creation and Quests) made five calls the ruleset leaves open, and
    found one defect claim in its own work plan to be wrong.** Source: `WorkPlan-V0.6-Revision.md`
    A2.7; the architecture is in `docs/architecture/character-sheet.md`.

    - **Completing a Quest without writing a new one leaves its three Act Breaks marked.** Revising
      the Quest is one of four optional choices, and the rule says nothing about the marks
      themselves. Clearing them anyway would invent a rule; leaving them means the "Quest
      complete" banner stays until the player writes a new Quest or steps the count back.
    - **Abandonment's added Potential clamps at the cap.** "Add Potential equal to the total
      number of Forsakes and Act Breaks … taking a Motif Advance if you mark 5 Potential" — up to
      6 against a track of 5. The ruleset states an overflow rule for Rapport and none for
      Potential, and this app has never banked Potential, so the excess is dropped.
    - **Act Breaks and Forsakes stay steppers that can go back down**, and the procedures open
      when a count reaches 3 rather than on a one-way "mark". Every other track on the sheet trusts
      the player the same way, and a mis-tap on the third mark is otherwise unrecoverable.
    - **The instant advance reuses the ordinary Advance picker**, including its "Not yet — keep the
      track full" dismissal. Declining leaves a full track that advances at the next Make Camp like
      any other, which is the conservative reading of an option the player chose.
    - **At creation, removing the Starting half of a connected pair removes its dependent too.** A
      lone Improvement must be a Starting one, so keeping the dependent would leave the form in a
      state the server rejects.
    - **Not a defect after all: `takeMotifAdvance()` zeroing Potential.** The work plan's section
      B1 listed it as "zeroes the track instead of subtracting". Potential is clamped at the cap on
      every write, so at the moment of an advance zeroing and subtracting the cap are the same
      operation. Nothing was changed.

55. **Revised V0.6 slice 1 (the Hero Roll) made four calls the ruleset leaves to the table or
    doesn't state.** Source: `WorkPlan-V0.6-Revision.md` A2.1–A2.3; the architecture is in
    `docs/architecture/rules-engine.md`, "Architecture: the Hero Roll".

    - **The rolled Virtue's own marked Condition starts ticked as a Bane; the others don't.** The
      rule is "an associated Bane that applies to any relevant rolls", and relevance is the
      table's judgment, so the builder only sets a default the player can untick. The rolled
      Virtue's own Condition is the one reading nobody would dispute.
    - **The ±3 cap applies to the numeric total only.** A Major Status's Disadvantage and a Severe
      Status's reduced dice change the roll's shape, not a number, and stay outside the cap as they
      always have; how they combine with Boon/Bane Disadvantage is still open (HANDOFF's gap list).
    - **A Resist lets the player pick any Virtue.** The ruleset has the GM offer one or two and the
      player pitch another, with a possible Bane for a stretch. That negotiation happens at the
      table, and a Bane it produces is ticked in the builder like any other.
    - **Reporting a tier is one-way per roll, with an explicit "New roll" to start the next.** Both
      things a report applies — a Hold grant and a 6-'s Potential mark — are committed writes, and
      letting the tier buttons be re-tapped would apply them twice. The old Hold row had exactly
      that bug.

56. **Revised V0.6 slice 2 (Misfortune) made six calls the ruleset leaves open.** Source:
    `WorkPlan-V0.6-Revision.md` A2.4 and decision 53's Misfortune decision; the architecture is in
    `docs/architecture/party-and-bond.md`, "Architecture: Misfortune".

    - **One Misfortune per campaign, on the Party.** The ruleset speaks of "the GM's" Misfortune;
      a campaign has one GM, and the Party is the campaign-wide document everyone already reads
      live, so it holds the count rather than a new table or column.
    - **The +1 is self-reported, not verified.** The app never rolls (CLAUDE.md), so it can't know
      a 6- happened except by the player saying so. Any member may therefore `Gain`, with a
      required note naming the roll, and every change is logged on Party History — the same trust
      model as Rapport marks. Only spending and resetting are the GM's.
    - **"At the beginning of a Session" is a GM button.** The app has no session-start event (gap
      40 in HANDOFF's "Known gaps in V0.6"), and hooking End the Session instead would fire at the
      wrong end and only for tables that use it. "Begin session" raises 0 to 1 and does nothing —
      records nothing — when the GM already has some, which is the rule's "if the GM has no
      Misfortune".
    - **Concluding an Adventure resets it automatically, on the `Active` → `Concluded` transition
      only.** That is the one "conclusion of an Adventure" the app can see. A campaign run without
      Adventure Prep has the GM's "Reset to 1" instead.
    - **Spending at 0 is refused (409), not floored.** "Spent, 1 for 1" means there has to be one to
      spend; silently leaving it at 0 would log a Hard Move that wasn't paid for.
    - **"Whenever a Hero rolls 6-" covers every Hero Roll the app records, except a Clock's.** The
      Moves drawer, a Resist, Recuperate, Keep Watch's volunteer, Scout Ahead, Venture Forth, Rest
      and a Project roll each gain 1 on a reported 6-. A GM's own roll (Keep Watch's first roll,
      "+Nothing") gains nothing. A Clock's 6- doesn't either: the rule makes it the "in addition"
      effect of a Move ("When a roll is made, resolve the effects of that roll. In addition: …"),
      and that Move's own 6- already gains Misfortune through the Moves drawer — counting it at the
      Clock too would charge one roll twice.

57. **Revised V0.6 slice 6 (the Combat loop) made nine calls the ruleset leaves open or the app
    had to make to run it.** Source: `WorkPlan-V0.6-Revision.md` A2.8; the architecture is in
    `docs/architecture/combat.md`, "Architecture: the revised Combat loop".

    - **The side that acts first is a GM pick, recorded.** "Whichever side is best positioned to
      act first in the fiction" is a judgment, so the GM picks it in round 1; the app records it
      (`Encounter.FirstSide`) only because "the same side that began Combat acts first in every
      round" needs it again at every Next Round. Which side goes next within a round is still a
      suggestion (`nextActor()`), now skipping a surprised unit in round 1.
    - **Repeated Attacks count from the end of the Hero's last turn.** The rule counts "since their
      AP last refreshed (at the beginning of their last turn)", while the AP rule refreshes AP at the
      *end* of a turn (gap 32 in HANDOFF's "Known gaps in V0.6"). The app follows the AP rule, the
      one with a mechanism behind it: `endTurn()` zeroes the count when it refills AP, so a
      Reaction spent between turns counts toward the next one.
    - **What counts as a Repeated Attack: a Hero's Engage and Opportunity Attack.** They are the
      AP-spending, Strain-dealing Moves the app runs. A Gambit rides on its Move and doesn't count
      separately, and enemies aren't counted — the rule speaks of "a Hero".
    - **An Opportunity Attack now costs 1 AP.** It used to be free here. The revision makes every
      Reaction draw on the same AP pool, and says outright that "a Reaction counts if it costs AP and
      can inflict Strain".
    - **Until slice 7, an enemy's attack is a typed Strain amount and Pierce skips Toughness.**
      Enemies don't make Hero Rolls in the revision, so the GM enters the attack's Strain (the
      ruleset's 1–6 pressure table as the hint) and the Hero Resists it. Guard doesn't exist yet;
      Toughness, its pre-revision counterpart, is what Pierce ignores meanwhile.
    - **Fortify's "each instance" is each incoming offer.** −1 comes off before the Resist, and it
      ends when the Fortified unit is next picked as the actor or Team-Up partner — the app's
      "beginning of your next turn".
    - **Halt and Impede mark the enemy instead of dealing Strain.** Halt sets a flag that clears at
      the end of that unit's next turn; Impede adds the named Bane, which the GM removes when "its
      fictional cause" is gone. Both used to add a Strain *track*, which counted toward defeat.
    - **Immobilized is set by hand for now.** Nothing in the app inflicts it until slice 7's enemy
      attacks carry "Instead of Strain: Immobilize the Hero", so the GM (or the Hero on their own
      card) toggles it; Break clears it. It is shown, never enforced: movement buttons stay live.
    - **Ending Combat clears Strain server-side; a Defiant Goal can end it for everyone.** The GM's
      End Combat is the rule's trigger ("When Combat ends: … Clear all Strain"), so the route clears
      every Hero participant's Strain rather than relying on each player. A Hero leaving on their
      own Defiant Goal clears their own. When the table agrees a Defiant Goal "has superseded the
      main Goal", the GM marks it so, which marks the Combat Goal achieved.

58. **Revised V0.6 slice 4 (the Party) made eight calls the ruleset leaves open.** Source:
    `WorkPlan-V0.6-Revision.md` A2.5; the architecture is in `docs/architecture/party-and-bond.md`,
    "Architecture: the Party".

    - **Which Party Improvements repeat.** The ruleset lists four "Example Party Advancements" and
      says nothing about taking one twice; the 2026-09-15 meeting wanted entries a party can take
      again. Team Move, Team Ally and Asset Selections are `Repeatable` — a party plausibly gains
      several of each — and Team Antagonist is not, since it names one event. A non-repeatable one
      is matched by name, so a renamed copy written on the spot is a different Improvement.
    - **A used tag is its wording.** `Party.UsedTags` holds kind plus text (`partyTagKey()`), so
      rewriting a used tag at Progress the Party makes the new wording usable again. A rewrite is a
      new tag in the fiction; tracking the old one's use through it would need tag ids the Party has
      never had.
    - **The roller records the GM's Flaw Tag.** "The GM Invokes the Party Flaw Tag" at the table; the
      app has no GM-side control inside a player's roll, so the player taps it in their own builder,
      the same self-report every other roll input uses.
    - **Any Hero's Make Camp refreshes the Party's tags.** The Party makes camp together and the app
      has no party-level Make Camp action, so the first Hero to run it refreshes them for everyone.
    - **Camp Actions can be zero.** "Each Hero can take Camp Actions equal to the amount of Party
      Improvements" — a party created before this slice has none until it takes one, and the Camp
      dialog says so rather than inventing a minimum.
    - **Completing the Party Quest fills the Rapport track; Progress the Party takes the advance.**
      "Mark Rapport on that Party Motif until you have 5, then instantly Advance that Motif" — the
      completion raises Rapport to the track length (keeping any overflow), and the full track opens
      Progress the Party straight away, so the choice of advance stays with the table.
    - **Abandoning the Party Quest makes the Motif the table's own.** It re-titles the Party Motif
      "to reflect your journey", so `Party.MotifId` clears: the Party no longer is the library Motif
      it started from, even if a name happens to match.
    - **Ill-prepared beats initiated-and-agreed when Combat starts.** The Heroes initiated and all
      share the Goal (+1), but began off-balance (−1 "instead"): the app reads "instead" as
      overriding, so the Party loses 1 Rapport. Heroes who initiated without all sharing the Goal
      and weren't caught off-balance get neither, 0.

    What this slice did **not** decide: whether Aid and Party Skill Tags overlap (the ruleset's own
    NOTE, still open — gap 26 in HANDOFF's "Known gaps in V0.6"). A Party Skill Tag stacks with a
    Hero's own ("in addition to your Hero Tags without needing to Push Yourself") and the ±3 cap
    applies to the total, as the rule says.

59. **Revised V0.6 slice 7 (enemies in Combat) made seven calls the ruleset leaves open, on top of
    the repo owner's clean break.** Source: `WorkPlan-V0.6-Revision.md` A2.9 and slice 7; the
    architecture is in `docs/architecture/combat.md`, "Enemies in Combat".

    - **The clean break is the repo owner's decision, not a judgment call.** Pre-revision enemy
      stats (Toughness, Status Limits, `IsBoss`, named Strain tracks) are not converted. A library
      saved before `0.60.0` loses those fields on read, so an enemy nobody has written a stat block
      for can't join a fight until someone does. An enemy already in a fight when this deploys gets
      its profile's defaults — Legendary if it was a Boss, otherwise Standard — and an empty Strain
      row, losing what it had marked; converting "Hurt 4, Scared 3" into one row would be exactly
      the conversion the owner declined.
    - **Villains and NPCs fight with the enemy stat block.** The Villain template still says "Status
      Limits !! UPDATE", but the revision's own Grizza is written in the enemy format, so one shape
      serves all three (`WorkPlan-V0.6-Revision.md` A5). Grizza's rank-era "Unstable" and "1D6+1
      Deafened" stay prose in her Abilities rather than being turned into rules.
    - **A hit on an enemy with a free Status slot waits for the GM.** "Before marking Strain, the GM
      may fill one available Enemy Status slot to negate the entire attack's Strain" is a choice
      made per hit, so the hit is held (`Encounter.PendingEnemyHits`) until the GM marks it or
      describes the wound that negates it. With no free slot there is nothing to decide and it
      lands at once.
    - **Guard comes off after Bolster.** Bolster's +1 is part of "the Strain inflicted by the Move"
      (step 1), and Guard is subtracted from that (step 2), to a minimum of 1.
    - **Nothing is pre-ticked in the enemy's Virtues.** Whether a Hero "directly opposes" a Strong
      Virtue or "exploits" a Weak one depends on the fiction of the roll, so the player ticks what
      applies. The rolled Virtue's own Condition is pre-ticked as a Bane (item 55); an enemy's
      Virtues have no such anchor.
    - **An attack's Condition is marked whether or not Strain lands; its Additional Effect is
      tested, not applied.** Step 4 has the Hero mark the Condition "unless an effect says
      otherwise", independent of the Strain. An Additional Effect is prose, so the app evaluates its
      trigger (at least 1 Strain by default, or the attack's own label) and tells the table it
      happens; the table applies it.
    - **A Misfortune cost is a precondition.** An attack that costs more Misfortune than the GM has
      can't be chosen, and a surprised Legendary's first-turn Misfortune is only offered while the GM
      has one; the app never takes Misfortune below 0.
    - **Minion groups are one participant with a count.** "Minions normally move and attack as a
      group. A group counts as one unit for initiative", and any Strain Subdues one of them, so a
      group is one row whose `MinionCount` drops per hit rather than N rows; its combined attack is
      capped at 5 Strain, as the rule says.

60. **Revised V0.6 slice 5 (Connections) made six calls the ruleset leaves open.** Source:
    `WorkPlan-V0.6-Revision.md` A2.6 and slice 5; the architecture is in
    `docs/architecture/party-and-bond.md`, "Connections".

    - **Bond rows are created by the server, not by the table.** "Ensure each unique pair of Heroes
      has exactly one Connection Tag" makes a Connection something every pair has, so the server
      inserts a Bond for each new pair when a character is created, and repairs any missing pair
      when a campaign's bootstrap is read. An Archived campaign is left alone: repairing it would
      be a write to a frozen campaign.
    - **The Connection Tag is agreed by handshake.** Both Heroes own a Connection, so choosing or
      rewriting its tag is a proposal the partner accepts, like Marking and Forging (item 1), not a
      write either player makes alone. The first tag carries no Bond; the Camp Action's rewrite
      marks one on accept, as the Camp Action says.
    - **Forging isn't tied to Make Camp.** "The next time you Make Camp, Forge a Bond": the app
      keeps no record of when the party is camping, so Forge is offered whenever the track is full
      and the table times it — the same answer as Misfortune's "at the beginning of a Session"
      (item 56).
    - **Marking Bond "once per Connection per scene" isn't enforced.** The app has no scenes. The
      handshake means the partner sees every mark and can decline one.
    - **Bond marks still clamp at the track length, and Forging subtracts it.** The ruleset states
      an overflow rule for Rapport and none for Bond, the same reading as Potential (item 54).
      Subtracting rather than emptying is the rule's own wording and costs nothing if the track
      never overflows.
    - **`BondLevel` stays as the count of Connection Improvements.** The revision has no Bond Level,
      but the wire contract only gains fields, so the field is kept, uncapped, and shown as an
      Improvement count. Connection Improvements stay freeform text the pair writes, because the
      ruleset's "Bond Improvements" heading is still empty (HANDOFF gap 13).

61. **Revised V0.6 slice 9 (table aids) made seven calls the meeting asks leave open.** Source:
    `WorkPlan-V0.6-Revision.md` A4.1 and A4.2; the architecture is in
    `docs/architecture/rules-engine.md`, "Architecture: table aids".

    - **A Forward is used up when the tier is reported.** Ticking it into a roll the player then
      abandons keeps it. The builder removes ticked Forwards when a tier is reported, wherever that
      happens — a Move's report inside the builder, a Resist or an Engage outside it.
    - **Nothing is pre-ticked.** Whether a reminder applies to this roll is fictional judgment, which
      the meeting said not to automate.
    - **Quick-add only offers what a Move's text gives the roller.** Sway the Spirit's "Then they get
      +1 forward" is the other Hero's, and only a sheet's owner can write to it, so it isn't offered;
      its "take −1 forward due to the friction" is the roller's and is. Consult the Past offers both
      its Ongoing and its Forward, one per tier, and the player picks the one they rolled.
    - **Calculate's "give +1 Forward to an ally" is the ally's to add.** The Gambit adds the +1
      Forward to the actor; the Combat log says they may give it to an ally instead, who adds it.
    - **A reminder's value is ±1 to ±3.** Anything larger is unreachable under the ±3 cap.
    - **Debug mode is per browser and enforced in the client.** It only changes what an admin's own
      screen shows — the odds are computed from data the viewer already has — so a server-side flag
      would protect nothing. `useDebugMode()` requires `IsAdmin` as well as the stored flag.
    - **The odds show the Boon/Bane shape, and a Severe Status's 1d6.** A Major Status's
      Disadvantage isn't combined with it — how the two combine is open (gap 34 in HANDOFF's "Known
      gaps in V0.6") — so the readout says it left it out rather than guessing.

62. **Revised V0.6 slice 8 (Moves, Camp and the GM reference) made seven calls the ruleset leaves
    open.** Source: `WorkPlan-V0.6-Revision.md` A2.10, A2.11 and slice 8; the architecture is in
    `docs/architecture/moves-and-camp.md`, "Moves, Camp and the GM reference".

    - **Camp Actions are counted per Hero, on the sheet.** "Each Hero can take Camp Actions equal
      to the amount of Party Improvements" gives each Hero their own allowance, so the count is
      `CharacterSheet.CampActionsUsed`, not the `Party.CampActionsUsed` the work plan's contract
      named. The sheet's Make Camp button resets it; nothing checks that the party is at Camp,
      as nothing does for the advancement Moves either.
    - **Rewriting a Connection Tag exists once, as the Camp Action.** The Connections panel's
      standalone "Rewrite our tag" (slice 5) was the same rule, uncounted. It is now only in Camp
      Actions, where it costs one. Agreeing a pair's first tag on the Party page is not a rewrite
      and stays free.
    - **Work Together is a section of a Move roll, not a Move roll of its own.** "A single Hero
      Roll to determine the outcome of a Move" is still that Move's roll, so the section sits in
      the roll helper. Each other Hero's contributed Skill Tag is +1 (the work plan's A5 reading);
      each other Hero's Flaw Tag that applies is −1, by the same analogy, and both sit inside the
      ±3 cap. The roller's own tags stay in their own sections. Those Heroes mark their own
      Potential for a Flaw Tag: the app writes only the roller's sheet.
    - **Unstable is retired, not re-derived.** The revision has no Hero Unstable, and the Status
      rules it keeps give no threshold to rebuild it on, so the helper, the peek-card badge and the
      glossary entry are removed rather than redefined.
    - **The GM reference is not secret.** It is the published rulebook's GM chapter, so it rides in
      the library payload everyone already fetches; only the button that opens it is GM-only, to
      keep a player's screen uncluttered. `GmReferenceSection` has `Name`, not the contract's
      `Title`, because Content Admin's generic list labels a record by `Name` (the field is shown
      as "Title").
    - **The Moves' designer notes are left out, their rules kept.** "NOTE: Does Aid provide the same
      resource…", Depleted's "(need to define what those could be)", Follow a Lead's "(DEFINE more
      clearly)" and Recuperate's "12+??" are questions to the designers, not rules; the Depleted
      consequence and the Countdown option they annotate stay.
    - **End the Session's questions are shown together.** The work plan's table said one at a
      time; five yes/no toggles on one screen make the count, which is all the rule uses, visible
      as it is built.

63. **`0.65.0` (the workflows and permissions audit) made five calls about what each phase allows.**
    Source: the repo owner's 2026-09-27 report that "Start playing" was pressable with nobody ready
    and the GM's Misfortune controls worked before play; the architecture is in
    `docs/architecture/campaign-lifecycle.md`.

    - **Start playing needs "ready heroes", not "everyone ready".** The GM can move Party Creation
      to Playing once at least one Player has a character and every Player *with* a character has
      marked themselves Ready (`canStartPlaying`, `logic.ts`). A Player who never made a character
      does not block. The owner chose this over a strict rule because the app has no way to remove
      a member, so one invitee who never shows up would strand the campaign for good. The
      "Start playing anyway?" override is gone, and `PATCH /:id/phase` enforces the same rule
      with a `409`, so the button and the server cannot disagree.
    - **Misfortune is gated to Playing on the server; the other play resources are gated in the
      UI only.** `POST /party/misfortune` is a discrete action, so it calls `assertPlayingPhase`.
      Rapport, Strain, Hold, Conditions, Quest tracks and advancement are all written through
      whole-document `PUT`s of the sheet or the Party, which the server cannot tell apart from a
      character-building edit without diffing the document. Those are disabled in the UI before
      Playing, and the server does not check them.
    - **A campaign that predates the phase model counts as Party Creation here too.** Migration
      `20260808202244_campaign_phase.sql` backfilled every existing row to `'PartyCreation'`, and
      `campaignPhase()` reads a missing Phase the same way; that is why character creation stays
      open on old campaigns. It also means such a campaign loses Misfortune and the sheet's play
      actions until its GM presses Start playing, which now needs its heroes Ready first. All
      three live campaigns were in Party Creation when this shipped, so no backfill to
      `'Playing'` was written. Concluding an Adventure still resets Misfortune in any phase:
      resetting to the default of 1 is GM prep, not play.
    - **Before play, "play" means an event in the fiction.** Disabled, with one shared hint per
      panel ("Available once the GM starts play."): rolling a Move and the roll's reminders, Take
      Strain, Recuperate, spending Hold, Make Camp, marking a Condition and Crumbling, the Strain
      boxes and Healing Track, adding a Status, Boons and Banes, Wealth and Treasure, marking Armor,
      item Charges and wildcard declarations, Potential and Motif advances, a Quest's Act Breaks,
      Forsakes, completion and abandonment, marking, spending and Forging a Bond, Rapport, Aid and
      Party advances, and the sheet footer's Camp Actions, Keep Watch, Set Out, Enjoy Downtime and
      End the Session. Building the character or the Party stays open: Looks, Motif names and tags,
      Quest text, Load tier and Kit, Reminders, the Party Motif, its tags, its first Party
      Improvement, and agreeing a first Connection Tag (answering one included). The Moves drawer
      stays readable as reference, and the controls stay visible, disabled, so a player can see
      what play will open up.
    - **The Party page is read-only during Signup.** No character exists yet, and the setup
      checklist already hid its link until signup closed; the page itself had no such guard.

64. **`0.66.0` (grant/revoke admin) made two calls about who may change an admin flag.**
    Source: the repo owner's 2026-09-29 request for a control in the admin Users menu.

    - **An admin cannot change their own flag.** The button is hidden on your own row and
      `PATCH /admin/users/:id/admin` returns `409`. This makes "the last admin demoted themselves"
      unreachable without a count query or a race between two admins revoking each other, at the
      cost that stepping down means asking another admin. Promoting a second account first is the
      route for anyone who wants out.
    - **No audit entry.** The `changelog` table is the library's audit log and `HistoryView`
      renders and restores its rows as library records; a user-flag row would not fit that shape.
      Admin changes are therefore not recorded anywhere but the request log. If an audit trail
      for account changes is wanted, it needs its own store rather than a new `Collection` value.

65. **`0.67.0` (GM-authored Villains and NPCs) made seven calls about where the content lives and
    who may touch it.** Source: the repo owner's 2026-10-06 request that a GM be able to write a
    Villain or NPC from Adventure Prep and choose whether it is theirs alone or site-wide.

    - **Storage is its own `gm_content` table, owned by a user.** Not embedded in the `Adventure`
      and not written into the shared `library`. An earlier proposal in this session recommended
      embedding in the Adventure; the owner's site-wide requirement superseded it, because an entry
      has to be reusable across a GM's campaigns and visible to other GMs. The library is a single
      admin-only, optimistic-locked document, and Adventures are GM-only campaign state that is
      deliberately not Realtime-subscribed, so neither can hold content that belongs to a user.
    - **Adventures reference an entry by id, as they reference library entries.** `VillainId` and
      `NpcIds` point at it, and Combat copies the stat block into the participant when it is
      added, so a fight in progress survives its author deleting or un-publishing the entry. The
      cost is that deleting or un-publishing a site-wide entry another GM's Adventure points at
      leaves that reference dangling: Adventure Prep shows it as unavailable and lets the GM clear
      it. That was accepted over snapshotting a copy per user, which would have made every use of
      a shared entry a fork the author could never correct.
    - **Visibility.** Only a Content Admin or a GM of some campaign may list or write. A site-wide
      entry is visible to every such GM, and that person may also be a Player in someone else's
      campaign, so the form's copy says plainly that site-wide is visible to every GM. A `Mine`
      entry is never visible to another user, Content Admin included.
    - **Not subject to the archive freeze.** `assertCampaignActive()` is not called, because a
      `gm_content` row belongs to a user and not to a campaign, so there is no archived campaign
      for it to freeze. The omission is deliberate, in the sense CLAUDE.md asks for.
    - **A Content Admin may edit or delete any site-wide entry** (`canEditGmContent()` is true for an
      admin), as moderation. A `Mine` entry stays invisible to them, so there is nothing to moderate. A non-owner GM who can see a site-wide entry has it read-only. No audit entry
      is written, consistent with item 64: the `changelog` table is the library's audit log and its
      rows render and restore as library records, which a `gm_content` row is not.
    - **"Subordinates" is not a concept this app or the ruleset has.** The owner's wording maps to
      an NPC: `Type` `Minion` and/or `IsCombatant` with a Minion-profile stat block. "Lieutenant"
      stays undefined in the ruleset (`TheMoves.md`'s "Villain or Lieutenant (define those…)",
      noted in HANDOFF's account of that document's undefined terms), and no field was invented
      for it.
    - **200 entries per author (`GM_CONTENT_OWNER_LIMIT`) is an operational ceiling, not a rules
      number.** It stops one account growing a table that every GM's list request reads. Past it
      the server answers `409`.

66. **2026-10-17 — the owner's rulings on Ruleset V0.7 and the 2026-10-06 meeting.** Recorded before
    any migration work. Source: the repo owner, in conversation; Ryan has not yet been asked about
    the items marked *pending*. See `Planning Docs/WorkPlan-2026-10-06-Meeting.md` Parts 4–5.
    - **V0.7 is canonical** (`Planning Docs/Ruleset-V0.7.md`). Its research dumps, forum quotes, "Possible
      idea" blocks and placeholders are WIP drafts, not rules.
    - **Magic** is not built: V0.7 has no concrete rule for it, so it stays in progress and any
      ambiguity is reviewed with the owner first. **The Dying / Scars / Risk Death / Blaze of Glory /
      Surrender / Resurrection system is in scope**, because V0.7 states concrete rules for it
      (L609-656). *Correction, same day:* an earlier draft of this item wrongly listed the death
      system as out of scope; the owner's rule is "concrete rules in V0.7 means in scope".
    - **Drama replaces Misfortune.** V0.7 uses "Misfortune" zero times, so adopting V0.7 adopts the
      rename. Whether the stored field names change is a separate call (`WorkPlan-V0.7.md` D1).
    - **Armor**: the V0.7 wording is the intended rule (Armor stops all Strain from one source; Heavy
      stops Strain on the body; Special is defined per ability). It supersedes the 2026-10-06
      meeting's "any source" description.
    - **Hero Roll order** follows the 2026-10-06 discussion: work out Virtue, tags, Boons and Banes
      first so Advantage or Disadvantage is known before the dice; roll; then Push Yourself last, as
      an optional post-roll choice. **The ±3 cap is enforced on the final modifier including the Push
      bonus**, provisionally — revisit if tables hit the cap often. **Aid is decided at the same
      point as Push Yourself.** This differs from V0.7 L357-360 and the V0.6 Push Yourself chapter
      ("before rolling you can declare…"), and the app should present the new order only once
      Ryan's text is updated to match.
    - **Failing a Combat Goal**: the table decides by default, and the GM may spend Drama to decide
      alone (V0.7 L5981-5983). This closes the catalogued open question of what failing a Combat
      Goal costs.
    - **Aid**: the V0.7 Party Skill Tag form (usable after the roll, +3 total cap) stands; the
      Rapport-spend wording at V0.7 L2053 is a leftover and is to be removed.
    - **Bond "−1" bullet (V0.7 L2098)**, ruled 2026-10-17 (owner; Ryan not yet separately confirmed):
      V0.7's wording penalised the spender's own roll, which was a copy-paste slip from the +1 line.
      The intended text mirrors it onto the partner: "−1 to a Hero Roll *they* are making against
      you or an action against *your* direct wishes", still choosable after the roll. The widened
      +1 bullet ("or an action against their direct wishes") is intended. The new "selfish or
      detrimental" framing stands, so spending Bond is the answer to the 2026-09-15 question of
      whether selfish behaviour affects Bond, and that question is closed. Spending Bond costs
      nothing else (no Rapport loss). `BOND_SPEND_OPTIONS` in `packages/shared/src/logic.ts` still
      holds the V0.6 wording and changes with the V0.7 migration, not before.
    - **Team-Up Turns may be started by either side**, so the GM can start one (V0.7 L5820 covers
      only Heroes). Whether Heroes may answer a GM-started Team-Up with one of their own, and the
      Legendary-enemy turn count (L5821 vs L6030), remain open.
    - **Combat begins by table agreement**, following the existing combat flow, so "the Heroes
      initiated Combat" (the Rapport adjustment at V0.7 L5811-5812) is a table call and needs no
      mechanical definition of ambush. V0.7 L6312 ("need to make a branch for initializing Combat") is
      therefore not a blocker.
    - **Rulings on `WorkPlan-V0.7.md` D1-D5, 2026-10-17 (owner).** (D1) **Adopt V0.7 for Rapport and Bond**:
      capped at 5, advancing clears the track, overflow banking is removed, reversing items 49-50.
      (D2) **Drama: rename everything**, including stored `Party.Misfortune`→`Drama`, enemy
      `MisfortuneCost`→`DramaCost` and the `/party/misfortune` route, with read-time fallbacks and a
      route alias. (D3) **A failed Combat Goal leaves Strain in place**, following V0.7 L5975; V0.7 L525
      ("after any Scene or Combat") is in tension with it and is for Ryan to reconcile. (D4)
      **Advancement is gated on Make Camp.** (D5) **Armor models the three types distinctly**, which
      needs a design for tagging Strain by source (D6).
    - **Still open and not yet asked**: Brace push-back; Action Point restoration (L5828 vs L5860);
      Wealth (L851 vs L883); Advance-a-Motif Virtue/Strain-box grants; the Subdued duration.

67. **`0.68.0` (V0.7 slice 2) renamed Misfortune to Drama in stored data, not just in wording.** Owner's call
    (`WorkPlan-V0.7.md` D2), against the recommendation to keep the stored names.
    - **Healing is read-time, no migration.** No Postgres column, policy or index names the field, and the
      Realtime client invalidates queries rather than reading a payload's `data`, so a row nobody has
      re-saved is safe: `normalizeParty` reads `Misfortune` as the fallback for `Drama` and drops it, and
      `normalizeStatBlockDrama` does the same for each attack's `MisfortuneCost`. An attack with neither key
      reads as 0, matching what the editor already did.
    - **`/party/misfortune` stays as an alias**, answering in both shapes, for tabs opened before the deploy.
      It is dead weight once those are gone; remove it with a later release.
    - **History is not rewritten.** Party History entries written before this keep `Name: 'Misfortune'`.
    - **Quoted rule text** in code comments written against V0.6 now reads "Drama". Where a comment
      quotes `Ruleset-V0.6.md` it is quoting the V0.6 word, which was "Misfortune"; V0.7's wording is the
      current source.
    - **The live library needs "Reset to seed"** for the glossary term and move text; `SEED_VERSION` is bumped
      so Content Admin shows the banner. Enemy attack costs heal on read without it.

68. **`0.69.0` (V0.7 slice 5) made Aid a Party Skill Tag, and made one call V0.7 leaves open.**
    - **Aid is the V0.7 form** (owner's ruling, item 66): invoke an unused Party Skill Tag, +1, after the roll,
      tag spent until Make Camp. This closes HANDOFF item 26. The Rapport-spend form and its overflow-forfeit
      rule are removed, not kept alongside.
    - **Rapport per Aid.** V0.7 L1351 has "the Hero making the roll" mark Rapport once per roll, however many
      teammates Aid. The app cannot see a roll, so it cannot tell two Aids are for the same roll; each Aid marks
      one Rapport, the reading `invokePartyTag` already makes for a Hero's own invocation. It over-marks when
      several teammates Aid one roll (up to three, given the +3 cap). Reversible in one line of
      `aidWithPartyTag`. **For Ryan:** is it one Rapport per roll or per Aid?
    - **Not enforced:** one tag per teammate per action, the +3 total, and "describe how you help first". All
      need the roll the app doesn't see; they stay table rules, as they were.
    - **Party Flaw Tags are untouched.** V0.7 says the GM invokes them; the roll builder still lets any Hero
      record one. That predates this slice and is not changed.

69. **Ending Combat (V0.7 slice 9, decided part).** V0.7 L5963-5984 clears Strain on a Combat Goal success and
    has the Heroes concede on a failure, with the table deciding or the GM spending Drama to decide alone
    (owner's ruling, item 66).
    - **Strain stays on a failed Goal**, per the owner's ruling D3. V0.7 L525 says Strain clears "after any
      Scene or Combat", which contradicts L5975. **For Ryan:** which is intended?
    - **The Drama spend is not enforced.** "The table decides" is not something the app can see, so the
      confirmation only describes the choice; the GM spends the Drama from their counter as before.
    - **Defiant Goal exit is unchanged**: that Hero's own sheet still clears their Strain on claiming.
    - **Team-Up is untouched** and still PC-to-PC. Still open for the owner: does a GM-started Team-Up cost
      Drama, may Heroes answer it, and how many turns a Legendary takes (L5821 vs L6030).

70. **Core text alignment (V0.7 slice 3).** Applied the two A2 rows that are unambiguous: Invoke Expertise's
    trigger and "use a more specific move" line (A2 #3), and Recuperate's 6− marking 1 segment with no Drama
    (A2 #2, V0.7 L600).
    - **Rest and Project 6− still give Drama.** Enjoy Downtime's Rest is "Recuperate without taking Strain" and
      its Project roll is a separate roll. V0.7 L600 only speaks to Recuperate, so changing them would be a guess.
      **For Ryan:** does Rest's 6− also stop giving Drama?
    - **"Remaining 6− clauses" was not done.** The plan row listed them without naming any, and I could not find
      another 6− clause in V0.7 that differs from the seed. Nothing was changed on a guess.
    - **Fortune Roll move (optional in the plan) was not built.**

71. **Owner rulings, 2026-10-22 (walk-through of the open V0.7 items).** These unblock slices 4, 7, 8, 9 (Team-Up part)
    and 11. Where an item says "ask Ryan" it stays fenced.
    - **D7 — Party and Bond advances are steps inside the Make Camp modal**, shown when the track is full. Motif advance
      stays per Hero. No new Party-level Make Camp.
    - **D8 — Rapport marking stops at 5.** The extra is lost; the Make Camp step is where the advance is offered.
    - **D6 — The GM tags the Strain offer** with a kind/effect when sending it; Armor, Heavy and Special read that tag.
    - **8a — Build Dying directly** (Strain exhausted, nothing left to absorb; speed 0; no Recuperate; Heroes' Subdued
      replaced by Dying, enemies keep Subdued). Judgment calls to be listed in decisions.md when built.
    - **Team-Up:** a GM-started Team-Up **costs 1 Drama**, and **Heroes may answer** one. Legendary turns after a Team-Up
      (L5821 vs L6030): **ask Ryan**, stays fenced.
    - **Action Point restore: L5860** (end of next turn) over L5828. Changes `combat.ts` AP restore, which today restores at
      the end of the Hero's own turn.
    - **Prepare duration: L5906** ("next turn returns to normal") over the glossary wording.
    - **Potential on Combat end (L5854 vs L5974) and Wealth (L851 vs L883): ask Ryan.** Code stays success-only for Potential.
    - **Advance a Motif builds both** the +1 Virtue (max 3) and the permanent Strain box. This is an explicit owner OK to the
      CLAUDE.md rule that Virtues change only in the advancement flow; the grant lives there and nowhere else.
    - **Brace:** "up to" Mettle becomes a chosen amount; the push-back Improvement stays unbuilt, **ask Ryan**.
    - **Subdued (enemies) lasts until the end of Combat.**
    - **Slice 11:** build per-Move Hold effects; produce a **read-only diff of the GM Reference** against V0.7 before any
      edit; add a **Safety Tools** page on the campaign shell plus its credit text in the About modal (TTRPG Safety Toolkit
      licence: credit text required, no use by fascists per its terms, so show the credit verbatim).

72. **Advancement (V0.7 slice 4, `0.71.0`).** Built per the owner's D1/D4/D7/D8 rulings (items 66 and 71). Calls made:
    - **Where the steps live.** There is no Party-level Make Camp, so the Party advance and each full Bond are offered to whichever Hero is camping. A Hero's Make Camp spends the Party's full track once; the table decides who. Ending the Session still marks Rapport as before.
    - **Quest completion no longer advances at once.** V0.6 said completing a Quest "instantly Advances" the Motif. D4 gates advances on Make Camp, so completion and abandonment now only fill the track to 5. **For Ryan:** confirm "instantly Advance" (V0.7 ~L2022 and ~L2073) should also wait for Camp.
    - **The "Then" list is read as both grants on every advance.** V0.7 L2105-2114 reads "Each can be taken once by default, if a checkbox exists, you can take it that many times", with ○○ on Virtue. The owner OK'd building the Virtue and Strain grants without settling that. The app grants +1 Virtue (stops at 3) and a Strain box on every Motif advance, with no cap on Strain boxes. That list sits in a WIP block next to research notes, while the main Motif text (L2001-2006) still says "choose one option". **For Ryan:** is the Strain box once per Hero, and is the Virtue +1 once per advance or capped by the ○○?
    - **Permanent Strain box storage.** `CharacterSheet.StrainBoxBonus` (read-time default 0); `strainTrackLength()` is wired into the Strain call sites.
    - **No server enforcement.** Nothing server-side checks that a track is full before an advance or that a Virtue stays at or below 3; the sheet PUT is a trusted whole-document replace. A Forge is still validated as full by `routes/bond.ts`.
    - **Seed text.** m-levelup now states the Then grants even though V0.7's main text does not.
    - **Left alone (slice 5 leftovers):** the seed's Set Out text still says "Rapport can be spent to Aid", and `AdvancementPanel` still labels legacy "spent Rapport" history entries.

73. **Strain, Armor and Resist (V0.7 slice 7, `0.72.0`).** Owner rulings D5 and D6 (items 66 and 71) applied. Calls V0.7 leaves open:
    - **Temporary Strain box size.** V0.7 L561-563 says Temporary boxes are "always marked first" and "disappear" once checked; L519 says only one box is checked per action. Read together, one Temporary box absorbs the whole hit. The alternative is 1 Strain per box; a one-line change in `takeStrainHit`. **For Ryan:** does a Temporary box take the whole hit, or only 1?
    - **Recuperate.** Its "take 2 Strain" still marks the regular track directly and does not spend a Temporary box. **For Ryan:** does Recuperate's Strain spend Temporary Strain?
    - **Resist and Status stay alternatives** (L529-536 says "either"). Several Statuses may be taken together; the app does not cap how many beyond the open slots.
    - **Armor tag (D6).** `PendingStrainOffer.Tag?: { OnBody: boolean; Effect: string }` is optional and additive. Armor applies to any hit (a Strain offer is one source). Heavy applies when `OnBody` is true, is blocked otherwise, and is "unsure" (selectable, with a table's-call note) when the hit is untagged. Special applies when the hit's `Effect` matches one of the Armor's listed `Effects` (case-insensitive, either string containing the other); blocked when tagged and nothing matches; "unsure" when untagged or the Armor lists no effects. **For Ryan:** what counts as "one source" for multi-hit or area effects, and how Special Armor effects should be worded.
    - **`CharacterArmor.Effects?: string[]`** is optional, defaults to none, and is edited on the Armor panel. No seed Special Armor lists effects yet, so the demo ward-stone shows "table decides".
    - **Armor Load.** `itemLoadCost()` makes an item that grants Armor or Heavy cost 1 Load whatever its stored `LoadCost`, overriding admin-set costs for those items.
    - **Kite shield.** V0.7 L553 names "a shield" as Heavy Armor, but the seed grants Physical Armor for the Kite shield; left unchanged. **For Ryan:** is a shield Armor or Heavy?
    - **Status description.** The Take Strain modal's per-Status "lasting effect" field is gone; the description is edited afterwards in the Statuses panel. Combat offers still use the offer note.
    - **Temporary Strain is not cleared when Combat ends**; it clears at Make Camp only.
    - **Track length.** Slice 4's permanent Strain box (`strainTrackLength()`) feeds these helpers' `boxes` argument.

74. **Combat: Team-Up, Prepare, AP, Subdued (V0.7, `0.73.0`).** Owner rulings of 2026-10-22 (item 71). Calls made:
    - **Team-Up (judgment call).** Either side may start one; partners must share the actor's side. A GM-started Team-Up costs 1 Drama, charged only on none-to-partner, so swapping or clearing is free. "Heroes may answer" is a table note only, with no enforcement or extra state. A Hero Team-Up is free. **For Ryan:** does an answering Hero Team-Up cost anything, and can the Heroes answer only immediately after the enemy pair?
    - **Legendary turns after a Team-Up** (L5821 "two in a row" vs L6030 "one after each Hero") stays FENCED for Ryan; existing behavior unchanged.
    - **AP restore (differs from item 71's wording).** The owner asked for L5860 over L5828, but the two lines describe the same thing: refill at the end of the Hero's own turn, with AP spent between turns coming back at the end of their next turn. The code already does exactly that, so nothing changed. A deferred "refill at the end of the next turn" reading would leave a Hero at 0 AP on their next turn. The "L5828 vs L5860" contradiction recorded in `WorkPlan-V0.7.md` section B was a misreading. **For Ryan:** only if a deferred refill was actually meant.
    - **Prepare** follows L5906 over the old "during your next turn". The refill to 4 happens at the end of the Prepare turn; `beginTurn` drops the maximum to 3 on the next turn, and the already-restored 4 AP remain spendable that turn. A display and cap change only. Glossary updated.
    - **Enemy Subdued lasts until the end of Combat.** Already true in code; the glossary sentence was added. Hero Subdued is untouched (the death slice replaces it with Dying).
    - **Still fenced:** Potential on Combat end (L5854 vs L5974); code stays success-only.
    - **Known gap.** The Drama spend is fire-and-forget, the same pattern as `spendDramaToAct`: if the spend request fails the user sees a toast but the Team-Up is still set. It is gated by the UI check `party.Drama >= 1`, not by the server.

75. **Hold effects, Safety Tools, GM Reference diff (V0.7 slice 11, `0.74.0`).** Owner rulings of 2026-10-22 (item 71). Calls made:
    - **Effects are the 10+ result's Options.** For Discern the Truth (L1237-1252) V0.7 states the effect: spend Hold 1-for-1 to ask a question. For Assess the Situation (L1204-1222) V0.7 never says what Hold is spent on; the six example questions are listed but not tied to Hold. Read as the same question-asking effect (the V0.6 reading). **For Ryan:** is Assess's Hold spent on the example questions?
    - **Bond marking is gone from Hold.** No V0.7 Hold Move lists it, so the propose/accept handshake no longer applies. Offer Solace marks Bonds but grants no Hold.
    - **Attribution is by Move id; old Hold is "loose".** The whole of `Hold` on an existing sheet is unattributed and can be spent on either Move's effects, to avoid stranding old Hold. It lets old Hold cross Moves exactly once.
    - **Spending does not enforce the answer.** The app only decrements Hold and shows the question.
    - **Safety content** is shown as V0.7 gives it, de-formatted. One unbalanced quotation mark (V0.7 L224) is closed. The ruleset's X-card, Luxton and Open Door source links are Google-search wrappers; the real addresses are linked. The licence note includes the "Olivia Hill rule" clause as V0.7 gives it, unchanged. **For Ryan:** confirm that clause is meant to show in-app.
    - **GM Reference** was diffed only, per the owner's ruling; see `Planning Docs/GM-Reference-V0.7-Diff.md`. **For Ryan:** are the seven extra GM Principles at V0.7 L6386-6392 rules or draft? Should the Gameplay Loop (L6278-6310, which contains the stale phrases "Status Rank" and "Hero Move") be added?

76. **Dying (V0.7 slice 8a, `0.75.0`).** Built directly on the owner's 2026-10-22 ruling (item 71). Source: V0.7 L523, L609-613. Calls made:
    - **How Dying is cleared.** V0.7 names only Risk Death's 10+ ("You are no longer Dying", L638, slice 8b, not built) and is silent on whether Dying ends with a Scene or Combat (L525 clears Strain only). Not guessed: Dying is cleared by hand, by the Hero's player (sheet or Combat card) or by the GM (`POST /sheets/:characterId/clear-dying`). **For Ryan:** does Dying ever end other than Risk Death 10+, for example when the Scene or Combat ends?
    - **Status removal is disabled while Dying** (L613: "can not recover any Statuses"). The sheet's remove-Status button is disabled too, though it is also a way to fix a mistaken entry; clearing Dying by hand is the escape. Say if a typo fix should stay possible.
    - **Dying is set at the moment of the hit, as an event** (`takeStrainHit().Exhausted`), not derived from the track being full, so a Hero with lower boxes free can still be Dying from a large hit, as under V0.6 Subdued. A Status or Armor taken first reduces the hit before the test. The track length is `strainTrackLength()`, so permanent bonus boxes count.
    - **Open:** Recuperate's own "take 2 Strain" cost marks the track directly and cannot make a Hero Dying. "Allies can still help you reduce Strain" (L613) has no mechanic. Movement is shown (Speed 0), never enforced, as with Immobilized. The Aspect ability that lets an ally start Dying instead (L3643) is not modelled.
    - **Heroes' Subdued is replaced by Dying; Enemy Subdued is unchanged.** The retired-Scars note (`types.ts` ~L845-851) stands until 8b.
    - **For slice 8b/8c scoping (V0.7 L615-656):** on becoming Dying the Hero chooses Take a Scar, Risk Death (+Nothing at the table; 10+ lives, removes 1 Strain and clears Dying; 7-9 lives still Dying with a GM-chosen Scar; 6- dies), or Blaze of Glory; then a second Strain mark per box; Surrender (the Party may yield; the GM may spend Drama on a Hard Move) and Resurrection (a GM clock). Open questions: do the three choices block play until made? Should `Scars` become structured data? Is the second-mark box count 5 or `strainTrackLength`?
    - **Known gap.** The GM clear route is a read-modify-write on the whole sheet; a concurrent player save can overwrite it, and the GM would clear again.

77. **Death system rulings, 2026-10-22 (slices 8b and 8c).** Owner rulings from the walk-through of the open questions in item 76. Items marked ASK RYAN stay fenced; nothing is built on a guess.
    - **Dying still ends by hand** (the player or the GM), except Risk Death 10+, which clears it. **Take a Scar does not clear Dying** (V0.7 L648 literal): the Hero records the Scar, stays Dying, and unlocks the second Strain marks.
    - **The Dying choice is a non-blocking prompt.** The Hero can still act; the second Strain marks unlock only once a choice is recorded.
    - **Second marks cover every box including bonus boxes** (`strainTrackLength()`), not a fixed 5.
    - **Risk Death 10+ "Remove 1 Strain"** removes the highest marked box, second-row marks first, and clears Dying.
    - **Who records death:** the player for their own Hero, the GM for any Hero; archived campaigns refuse.
    - **Retirement only.** A fourth Scar records it and marks the Hero Retired. Mid-campaign replacement-Hero creation (character creation is gated to `PartyCreation`) is a separate later decision.
    - **Scars:** a manual "Remove Scar" for the player or GM; Scars stay free text.
    - **Surrender (8c):** GM-only "Record Surrender" that logs it and offers an optional Spend 1 Drama; nothing forced.
    - **Resurrection (8c):** reuses the Clocks feature; when the clock fills, the dead Hero's player chooses Return or Stay dead.
    - **ASK RYAN:** what state a resurrected Hero returns in (Strain, Statuses, Dying, Scars); whether and how "allies can still help you reduce Strain" (L613) should work (the app shows it as a reminder only); and the earlier open items in items 72-76.

78. **Death choice (V0.7 slice 8b, `0.76.0`).** Source: V0.7 L615-656, L700-715; owner rulings of 2026-10-22 (items 71 and 77). Calls made:
    - **Scars are revived as free text** `{Id, Text, At}`, written only by the dying-choice route and removable by hand. This retires the "retired Scars" note (`WorkPlan-V0.7.md` section E).
    - **Owner rulings applied:** Dying ends only by hand except Risk Death 10+; Take a Scar does not clear it; the choice is a non-blocking prompt and the second row opens only once `DyingChoice` is recorded while the Hero is Dying and alive; the second row has `strainTrackLength()` boxes, and a hit with no higher box in either row and no mitigating Status kills (`Ending.Kind` StrainDeath); Risk Death 10+ removes the highest marked box, second row first; a fourth Scar retires the Hero (Retired, not Dead; no replacement-Hero creation); Dead and Retired sheets are read-only and Combat drops them; the Hero's player or the GM may record.
    - **The choice may be made once per bout of Dying.** Clearing Dying by hand (or Risk Death 10+) resets `DyingChoice` and empties the second row, so a later bout asks again. **For Ryan:** is that right, or is the choice once per Hero?
    - **The second row is filled only after the first row has no box at or above the incoming value, and a hit never splits across rows.** **For Ryan:** is "a second mark in each box" a second pass, as built, or a simple two-per-box cap?
    - **A Dying Hero with no choice recorded who takes another unabsorbable hit stays Dying and does not die**, because the second row is closed (the choice is non-blocking). **For Ryan:** should death wait for the choice, as built?
    - **A refused 7-9 Scar is a death** (`Ending.Kind` ScarRefused, last words optional). **For Ryan:** is the 7-9 Scar the GM's to word, with the player only accepting or refusing, as built?
    - **A fourth Scar does not clear Dying.** A Retired Hero keeps the Dying flag and `LifeState` wins. Reversing a Scar never un-retires.
    - **Server enforcement.** The server refuses `PUT` over a stored Dead or Retired sheet (409) and refuses `clear-dying` and Remove Scar on one. Resurrection needs its own route to change `LifeState`.
    - **Combat drop** works by marking the participant Defeated. A Dead or Retired Hero shows Defeated immediately in any client from sheet state; it is persisted by the GM's or the Hero's own client when Combat is open. If nobody has Combat open, nothing persists until someone does.
    - **The Dying prompt lives on the sheet and in the GM peek, not on the Combat card.** Combat only shows badges. Recuperate's own "take 2 Strain" still marks the first row directly, as in 8a.
    - **Known gaps:** a Strain death is applied by the client's own sheet save, like Dying, so it is as trusted as the existing sheet `PUT`; the new routes are tested with a mocked `repo` only; the web bundle is within about 0.6 kB of its 220 kB cap, so later slices must lazy-load.
    - **Still fenced:** the state a resurrected Hero returns in; any mechanic for "allies can still help you reduce Strain" (reminder text only); Resurrection and Surrender (8c).

79. **Surrender and Resurrection (V0.7 slice 8c, `0.77.0`).** Built on items 77 and 78. Source: V0.7 L650-656, L710-712. Calls made:
    - **The Resurrection link lives on the Hero's sheet** (`ResurrectionClockId`), not on the Clock. The Clock PUT is member-writable whole-document, and a Dead sheet refuses PUT, so a player cannot alter the link. A player can still tick the Clock itself (the Clocks trust model); the player's Return / Stay dead choice remains the gate.
    - **"Complete".** A Clock counts as complete when the GM Resolved it as Success, or when its track is full and nothing was Resolved. Resolved-as-Failure, and an Opposition Clock that filled both tracks (the doc gives no precedence), do not count; the GM Resolves that one.
    - **Return and Stay dead also clear `ResurrectionClockId`.** This is housekeeping on our own field so a later death does not start with a finished Clock. Return changes no game state other than `LifeState` and `Ending`. Stay dead leaves the Hero Dead and the GM may link again.
    - **The GM may record the choice for the table**, following `authorizeDeathRoute` (as with the Dying choice); the player has the final say in the UI.
    - **A new Resurrection Clock is a Project Clock** (the Kind nearest a ritual), titled by the GM.
    - **Surrender is only a log line** (Combat log if an Encounter is Active, otherwise Party history). Spend 1 Drama is a separate optional call to the existing Drama route, so it is still Playing-gated while the log line is not.
    - **Known gaps.** A dead Hero's Combat participant stays Defeated until removed and re-added. Deleting a linked Clock leaves a dangling link (reported on the sheet; the GM re-links). The Surrender button shows only while the campaign is Playing (it lives in the Drama counter). The web bundle is 219.77 kB of the 220 kB cap, so later slices must lazy-load.
    - **ASK RYAN (fenced, not built):** what state a resurrected Hero returns in (Strain, Statuses, Dying, Scars; today a Hero who died while Dying comes back still Dying until someone clears it by hand); what counts as a "complete" resurrection clock if not a full track or a GM Resolve; whether Stay dead should be revisitable.

80. **Frontend double-input fixes (`0.77.1`), from the UX review of 2026-10-23.** Calls made:
    - **Clock saves are optimistic and serialized per Clock**, not guarded with a pending flag: the tick buttons stay usable and each tap builds on the previous one. A pending guard would have made fast ticking feel broken; the cost is a local cache write that is rolled back if the newest save fails.
    - **Next Round uses a one-second lockout**, not a confirm and not a pending flag: the encounter write is optimistic and synchronous, so there is no pending window to key a flag on, and a confirm on every round would slow every table down.
    - **Confirm dialogs focus Cancel first** via a `data-autofocus` attribute that `useModalA11y` honours. Other dialogs are unchanged (first focusable element).
    - **Known gaps, deliberately left:** the server does not check an expected round on Next Round, and Start Combat has no unique index on active Encounters, so two concurrent clients can still double-act. (Backdrop-click data loss was fixed in `0.77.2`.) Low text-contrast stops (`--ink-35/38/45`), hover-only reasons on disabled buttons, and double Realtime refetches are also unfixed. All are listed in the review report and not fixed here.

81. **Behaviour and component tests (`0.77.3`).** Calls made:
    - **A step in `responsive-matrix`, not a new job**, for the reason item 7 gives: a new job is a new check-run name that branch protection would have to learn. It costs about a minute per appearance leg.
    - **Mock the network with `page.route`, not a real server.** The harness already renders the real pages against seeded fixtures; intercepting `/api` adds latency, refusal and request counting without a server or a database. The price is that server-side races (two concurrent Start Combats) stay uncovered.
    - **Every check must fail on the pre-fix source.** Each was run against the `0.77.0` code before it was trusted; one that passed on both (a double-tap on Create, which the old form's immediate unmount hid) was kept but labelled as guarding only the new pending state, and a refusal check was added beside it that does fail on the old code.
    - **jsdom per file, Testing Library cleanup per file.** `// @vitest-environment jsdom` at the top of a component test leaves the existing node-environment tests alone; Vitest globals stay off, so each file registers `afterEach(cleanup)` itself.
    - **Not covered, deliberately:** iOS Safari (zoom on focus, the dynamic toolbar), and anything that needs a real network. A WebKit project would need a Playwright WebKit install in CI and was not added.

82. **Live-update coalescing and the small UX fixes (`0.77.4`).** Calls made:
    - **Defer, never drop, live updates during a local save.** Skipping the echo of our own write would also have skipped another player's change that landed in the same window, so Realtime-driven refetches are held until the last in-flight save settles, then run once. The cost is that a hung save holds live updates until it times out (20s, 41s with the one PUT retry); that is accepted.
    - **Coalescing window 250 ms**, and a deferred flush runs at once when the last save settles. The counter is global rather than per campaign: the app shows one campaign at a time.
    - **Only writes through `mutations.ts` are counted.** Adventure saves are not (that table is not subscribed to Realtime).
    - **Reconnect resync** relies on supabase-js emitting `SUBSCRIBED` again after a rejoin; the first join is skipped. Unverified against a real dropped connection.
    - **Grow closer waits for the server; Rewrite Tag and Grow Potential do not.** The sheet commits behind them are optimistic, toast and roll back by themselves, so making the dialog wait would have meant changing the shared commit hook for a case that already recovers.
    - **A new Clock's segments clamp to at least 2** (the field already said `min=2`; the old code had no minimum).

83. **Darker text tones (`0.77.5`, owner decision: "darken the text tones").** Calls made:
    - **Two new tokens rather than editing the old ones**, because `--ink-35/38/45/50/55` are alpha blends also used for borders and decoration, which should stay light. Text moves to `--ink-text-faint` (alpha .70, hierarchy below muted) and `--ink-text-muted` (.76).
    - **Scope grew by one step.** The decision named the three lightest tones; 50 and 55 also measured under 4.5:1 (3.17–3.59), so they moved too. 79 of the 180 changed declarations are those.
    - **Disabled-control text was moved as well**, although WCAG exempts it, so the pass leaves no `color:` on the old tones and a stray light tone is a defect to grep for.
    - **Held in CI by `scripts/check-contrast.mjs`** (a step in `lint`), against the surfaces text actually sits on. The figures are computed, not measured on a rendered page.

84. **Visible reasons for disabled buttons (`0.77.6`, owner decision: visible hint text).** Calls made:
    - **Reuse the sheet's play-locked pattern** (a short line beside the control, `aria-describedby`) over a tap-to-reveal or hiding the button, as chosen. Wording is derived from each control's real disabled condition; nothing was invented.
    - **Nothing changes about when a control is disabled.**
    - **Not every disabled control got one.** A hint on every Status's remove button would be noise, and a button disabled for lack of Action Points had no stated reason in the code to surface.
    - **The hint colour is the shared `.hint` style** (`--ink-text-muted` since `0.77.5`), so it meets 4.5:1.

85. **One Active Encounter per campaign (`0.78.0`, owner decision: "yes, check first").** Calls made:
    - **Check production first, read-only.** A unique index fails to build if the data already breaks it. `SELECT`s on 2026-10-23 found no campaign with two Active Encounters (and no Encounters at all); the check is repeated at merge time.
    - **Database backstop plus the existing pre-check**, not the index alone: the pre-check gives the friendly message in the common case, the index closes the race.
    - **The Round guard is deliberately narrow.** It refuses a Round below the stored one or more than +1 above it. A server cannot distinguish a double-tap from two real rounds, so it does not try; a double-tap that lands as two sequential +1 saves is still accepted, and the button lockout is the real defense.
    - **409 for both**, matching the other state-conflict errors.
    - **Known gap:** the index has not been exercised against a real Postgres from a sandbox; the supabase-js `error.code === '23505'` mapping is tested against a mock.

86. **Replacement Hero (`0.79.0`, owner decision: "GM opens it per player").** The ruleset gives no general replacement procedure. The only text is V0.7 L623 (Take a Scar): after a fourth Scar the Hero retires, the table finds a fitting way for that to happen, and the player should "create a new Hero to join the Party with whatever Hero and Connection Improvements feel appropriate". It says nothing about a Hero who dies outright. This is OUR interpretation. Calls made:
    - **GM opens it per player.** Only the GM can open (and cancel) creation of one replacement Hero, for one Player whose current Hero is Dead or Retired; a Player cannot open their own and nothing opens automatically. One slot is open at a time (`Party.ReplacementHeroFor`, a UserId on the JSONB Party, read-time default null; no migration).
    - **The existing creation flow, unchanged.** The player uses the ordinary creation screen and server validation, now allowed outside Party Creation when the slot is open for them. A new Hero starts exactly as a first-time Hero does. We invented no starting level or Improvements; "whatever Hero and Connection Improvements feel appropriate" (L623) is left to the table and the normal routes.
    - **History kept.** The old Character and sheet are untouched; only the membership's `CharacterId` moves. The old Hero stays in the campaign (GM peek) and keeps its Bonds.
    - **"My character" follows the membership, not the user**, in `CampaignPage` and `CombatPanel`, since a player can now own two Characters.
    - **Not built:** automatic Bond handling for the old Hero, adding the new Hero to a running Combat, or granting Improvements. **For Ryan** (Questions-for-Ryan-V0.7, question 23): should a replacement start with Improvements or a Level beyond a new Hero's, as L623 hints? Should Bonds with a dead or retired Hero be hidden or carried over?

87. **WebKit and iPad test coverage (`0.79.1`, owner decision: engine run plus cheap iOS checks, iPad a first-class target).** Calls made:
    - **WebKit on one leg, report-only first.** The browser download is blocked in the authoring sandbox, so the WebKit scripts could not be run before merging. Running them for blocking on every PR would have made the first unknown result a merge blocker; they run once on the parchment leg with `continue-on-error`, to be made enforcing when a run is clean (the bundle budget shipped the same way).
    - **WebKit scope: 390 and the iPad sizes, not the whole matrix.** The engine difference is what is under test; the three passes would otherwise double CI time for the same signal. The Chromium matrix itself grew by three viewports (about +40%), because iPad layouts are the stated target.
    - **Three iPad viewports, not eight.** 678, 820×1180 and 1180×820 bracket the real iPad widths (mini 744/768, 10th gen and Air 810/820, Pro 11" 834/1194, Pro 13" 1024/1366) and the Split View / Stage Manager range without a viewport per model; no breakpoint sits between the Pro 11" and the 820/1180 pair. The 1024×1366 and 1366×1024 Pro 13" sizes are covered by the existing 1024 and desktop widths rather than separate entries.
    - **`TEST_BROWSER`, not `BROWSER`**, because Vite reads `BROWSER` to open a browser.
    - **The 16px check skips loudly instead of passing** if an engine does not report `(pointer: coarse)` under touch emulation, since the rule it tests would not be active.
    - **Honest limit:** this is WebKit on Linux, not iOS Safari; zoom-on-focus, the dynamic toolbar and the on-screen keyboard are covered only by `docs/real-device-checklist.md`.
88. **iPad as a first-class target (`0.80.0`, owner decisions).** Calls made:
    - **Compact tablet chrome, single row** (owner choice). The worker did not build expand-on-tap for the sheet header: it has no key stats to show and the section strip scrolls to every link, so the slimmer header needed no state. Pronouns stay (they exist only there). The signed-in name and "Appearance" label are hidden below 1024px.
    - **Rebalance the sheet and split Combat and Content Admin** (owner choice), CSS-first with `display: contents` grid wrappers so DOM and reading order are unchanged. The Admin nav stays a drill-down on 768–1023px (a third pane would leave the form about 190px).
    - **Installable and self-hosted fonts** (owner choice); **no service worker** because the app is live data and a cached shell risks serving a stale build. Icons are generated placeholders.
    - **Tablet type step** applies to coarse or any-coarse pointers at 768–1199px only.
    - **16px inputs are unconditional**; touch sizing keys on `any-pointer: coarse`. Cost on desktop is nil; the risk it removes is Safari zooming when an iPad reports a fine pointer.
    - **Tooltip bubbles are absolute with a viewport nudge** rather than fixed or portalled: a fixed element inside the transformed rows or container-typed panels is mispositioned, and this adds no module to a bundle with 0.07 kB of headroom.
    - **Not done:** body scroll lock under modals (iOS `overflow: hidden` is unreliable), keyboard and `visualViewport` handling (needs a real iPad), AdvancementPanel's 850px threshold (two pip rows need about 800px), 3-up roster at 1024px (cards would be under the Peek card's minimum width).
    - **`hitChecks.mjs`** now measures overlap on the part of a control visible inside a scrolling ancestor, which slightly loosens a check shared with the interaction smoke; the 44×44 size check is unchanged.
89. **Printable sheet generated from live data (`0.81.0`, owner choice: generate rather than maintain by hand).** Calls made:
    - **No hand-made printables.** The two September 2026 PDFs predate both ruleset revisions and have no text layer, so they could not be diffed; the print view replaces them as the source of truth for a paper sheet.
    - **Enforcement is a typecheck guard plus tests, not a convention.** `Record<keyof T, Coverage>` fails the build when a field is added without a print decision; the `CLAUDE.md` rule covers the part types cannot (changing what a rule makes the sheet show).
    - **Hero Improvements print although the live sheet never lists `sheet.Improvements`:** a paper sheet needs them. This may be a gap in the live UI and is flagged in HANDOFF.md, not decided here.
    - **No rules question was decided:** Second Strain, Temporary Strain and Scars follow the live sheet's show/hide; the blank sheet omits Second Strain and the Dying state. The quest track length 3 mirrors `MotifPanel`.
    - **Default Moves reference is the Basic Moves only** (3 pages total); the full reference is about 6 more pages and is opt-in.
    - **`AboutModal` became lazy** purely to pay for the eager Print link and route; it is rarely opened.
    - **Omitted on purpose** (each with a reason in `printCoverage.ts`): advancement history, per-Move Hold, camp-action tallies, resurrection ids, ending kind, ids and timestamps; Party Drama/History/Path/Goal and Bond levels; the glossary, GM catalogues and Virtue helper text.
90. **Printable GM Reference (`0.82.0`, owner request: same treatment as the character sheet).** Calls made:
    - **Same pattern, same guard:** generated from `library.gmReference` through the drawer's own parser, with `Record<keyof …>` coverage maps for the section, block and list-item shapes. Seed text was not touched (the V0.7 comparison in `Planning Docs/GM-Reference-V0.7-Diff.md` stays read-only).
    - **GM gate mirrors the drawer** (`membership.Role === 'GM'`). It is not a security boundary: the library is readable client-side by any signed-in user, and this was not changed.
    - **Plain text, no glossary links** on paper; paragraphs may split across columns and pages (widows and orphans 3), list items and Principles do not.
    - **Page numbers use a named `@page` margin box,** which older browsers ignore; the pages are still correct without them.
    - **Entry point is the lazy drawer head,** not the app shell, to protect the bundle budget.

91. **Audit fixes (`0.83.0`, `docs/Audit-2026-11-12.md`).** Calls made:
    - **Heal by serialized content, not by field list.** `normalizeSheet` and `normalizeParty` spread the stored row first, so an already-normal row serializes identically; a per-field reference list is what failed, twice (the Library's list missed keys, the sheet's always fired).
    - **New ids are longer; old ids are left alone.** Nothing parses an id's shape, and rewriting stored ids would touch every JSONB reference for no gain.
    - **Random ids are not rules-engine randomness.** `CLAUDE.md`'s rule is about dice; an id decides nothing about play. `Math.random` is now absent from `apps/` and `packages/`.
    - **Pending invites are capped at 20 per campaign** and the address is only shape-checked. The number is a guess at "more than any table needs"; a real rate limit is still open.
    - **Demo seeding is keyed on `NODE_ENV`,** with `SEED_DEMO_DATA=true` as the explicit override, rather than removed: local development and the README depend on it.
    - **The sheet's two-column step is 740px, a breakpoint of its own** (`--bp-sheet-cols`), not a change to `--bp-md`: Content Admin and the app bar still switch at 768 and were not re-measured at 744 for a different layout. This adds to the breakpoint drift the audit itself reports (U10).
    - **The touch type scale stops at 1399px** rather than applying to every coarse pointer, so a touchscreen desktop monitor keeps the desktop scale.
    - **320px is measured but not gated:** eleven routes fail there, so it is recorded in `harnessConfig.mjs` and left out of the CI list until fixed.
    - **Not changed without a device:** `viewport-fit=cover` and safe-area insets.
92. **First batch of the audit's open findings (`0.83.1`).** Calls made:
    - **Normalize on write, do not validate against a schema.** The existing `normalize*()` functions already define what a well-formed document is, so the PUT routes run them on the incoming document. That repairs known fields; it does not reject or strip unknown keys, which would need a schema per document type and is left open.
    - **A separate `/api/health/db`, not a database read in `/api/health`.** `/api/health` is Render's health check, and a deploy whose health check fails is abandoned with the old build left serving, the exact failure `index.ts` was restructured to avoid. So liveness and "the database answers" are two routes.
    - **The database check is a daily scheduled workflow that keeps one issue open,** not one per failed day. It needs no secret because the route is public and returns no data. It is also activity on the Supabase project, which stops a free-tier pause; that side effect is accepted rather than sought.
    - **No Content-Security-Policy.** The page has an inline appearance script and inline styles and talks to Supabase over HTTPS and WebSocket; a wrong policy blanks the app and cannot be tested against the live site from here.
    - **The Armor row's gap is `--sp-6` on touch screens only.** The overlap appears when the armor's name wraps and its "i" starts a line beside the box; widening the gap for every touch width is simpler than detecting the wrap, at a cost of 16px of row width.
    - **CI is split by viewport group with the group derived from the viewport,** so a new viewport cannot be added without landing in a leg. The click-driven passes stay once per appearance.
93. **Stale-save precondition and rate limits (`0.84.0`).** Calls made:
    - **Compare the document's own `UpdatedAt`, not the row's `updated_at` column.** The value clients hold is the one inside the document, and Party and World used to stamp the two separately. Every `save*` now stamps the document itself.
    - **Optional on the wire.** A save without `expectedUpdatedAt` is unconditional, so a tab opened before the deploy is not refused on every edit.
    - **Reapply once, then give up visibly.** The audit's recommendation, accepted by the owner. Merging field by field on the server would avoid the occasional lost edit but needs per-document merge rules.
    - **One save in flight per document on the client.** Without it, two quick taps would be refused as stale against the player's own first save.
    - **A conflict on a save that had landed is detected by comparing content, ignoring the stamps.** `request()` retries a PUT after a dropped connection; reapplying blindly would double a relative change such as `Rapport += 1`. The remaining gap (answer lost *and* a simultaneous writer) is documented rather than closed.
    - **Clocks are shown, not reapplied, on a conflict:** their save API takes a whole Clock, not an edit.
    - **Adventures are left unconditional:** GM-only, one writer.
    - **Rate limits are per account, in memory, with numbers chosen as "far above normal play":** 600 requests per 5 minutes, 10 campaigns and 20 invites per hour. They are guesses, not measurements; `rateLimits.ts` has them in one place.
94. **Desktop type and safe areas (`0.85.0`).** Calls made:
    - **The desktop step starts at 1200px and matches the tablet step exactly.** One more scale would be a third set of numbers to keep in step; 1200 is above the widest tablet portrait width and below the commonest laptop (1366). Before and after screenshots are in the PR for the owner to judge.
    - **Safe-area padding is on `body`, not on the app bar and sheet header as first planned.** With `viewport-fit=cover` every part of the page, not only the header, runs under the notch in landscape, so padding the header alone would have left panels under it. The page background still reaches the edge.
    - **No top inset.** The installed app's status bar style is `black`, which is not translucent, so content never sits under it.
95. **Remaining audit items without an owner decision (`0.86.0`).** Calls made:
    - **Compensate, do not transact.** Campaign creation, character creation and invite redemption clean up after a failed later write and use conditional updates against double submits, rather than moving into a Postgres function (a migration and a second code path) or the direct `pg` pool (never runtime-verified against the live database). A crash between a write and its cleanup can still leave a record behind; that needs a transaction.
    - **CSP ships Report-Only.** A wrong enforcing policy blanks the app and cannot be tested against the live site from here. The inline script's hash is computed from the built `index.html` at start-up so a change to that script cannot silently break the policy.
    - **`profiles` narrowed to the user's own row,** not to campaign co-members: nothing reads it through the public key, so the narrowest policy costs nothing. Names reach the client through Express.
    - **Not narrowed: whole-table reads in `/auth/me`, the admin campaigns view and three PUT routes.** Each fix adds a sequential round trip for tables of a few rows (the `perf-budget` skill's trade-off). Recorded in `HANDOFF.md` open issue 26.
    - **Breakpoint consolidation (U10) left for the owner,** because it changes layouts at some widths.
96. **State-machine model check fixes (`0.86.1`).** Calls made:
    - **A shared retry helper for the Party and Encounter, not a database function.** `changeParty` and `changeEncounter` follow `changeSheet` (`0.84.0`): save over the copy read, re-read and reapply once, give up with the 409. A Postgres function would be atomic but means a migration and a second code path for every writer.
    - **Ending Combat saves Ended first, then clears Strain.** The save is the one-way step, so of two simultaneous Ends only one clears Strain. The cost: if a sheet save fails after the end is saved, the end cannot be re-run and that Hero's Strain is cleared by hand. The old order (clear, then end) could be retried, but its losing request erased Strain marked in between.
    - **An Ended Encounter refuses every save,** rather than accepting edits that nothing shows: bootstrap returns only the Active Encounter, so the Ended one is on screen only until the next refetch.
    - **Re-concluding a reopened Adventure resets Drama again.** Reopening is a deliberate button, and the rule ties the reset to an Adventure's conclusion, so this was left as it is.
    - **Not changed here:** the Strain offer (needs a new route), the state a resurrected Hero returns in (the owner's and Ryan's call), and the member-writable Clock outcome (the trust model the Clock PUT documents). `HANDOFF.md` open issue 27.
97. **Resolving a Strain offer on the server (`0.86.2`).** Calls made:
    - **The offer is removed first, the sheet written second.** Removing it is the checked save only one request can make, so it decides which request resolves the offer. If the sheet save then fails, the offer is put back (best effort, like `0.86.0`'s compensations); a crash between the two leaves the Strain unmarked and the offer gone, so the player marks it by hand.
    - **The player's report is trusted, not recomputed.** The browser still works out the Resist, the Statuses, Defend and the Strain left, and the server applies it, checking only its shape and that the sheet can still take it (free slots, unmarked Armor, Strain no more than the offer). Recomputing it on the server would duplicate the resolve flow's rules for no gain in a trust model where members already write the Encounter directly.
    - **Not optimistic.** Apply waits for the answer, like Bond actions and Combat's start and end, because a resolve is a one-way step; an optimistic version would need the same rollback the two-save version lacked.
98. **Agent instructions moved to `AGENTS.md`, following Factory's AGENTS.md guidance (`0.86.3`).** Calls made:
    - **`AGENTS.md` is the source and `CLAUDE.md` is a one-line `@AGENTS.md` import.** Factory recommends `AGENTS.md` and warns against duplicating rules across the filenames it also reads (it reads `CLAUDE.md` too). Claude Code reads `CLAUDE.md`, not `AGENTS.md`, so a stub is the one way to serve both tools without two copies. A symlink was rejected because a tool that loads both names would load the content twice. `check-docs.mjs` check 6 keeps every stub a bare import with an `AGENTS.md` beside it.
    - **Root file plus nested files.** Following the guidance to use nested files only for real differences, the root holds commands, verification, safety and the cross-cutting rules. `apps/server`, `apps/web`, `packages/shared` and `supabase` each hold their own commands and the invariants that apply only there, moved rather than copied. Because Claude Code loads a nested `CLAUDE.md` when it works in that directory, each nested `AGENTS.md` gets its own stub.
    - **The "this broke N times" narrative was cut to one clause of why.** Each full account already lives in the `docs/architecture/` or `docs/operations.md` section the file links to; this was checked file by file before cutting.
    - **The version claim was dropped, not moved.** "The app is at X" was not an instruction and was the one line every release had to touch. HANDOFF's `Version:` line is still checked.
    - **Two stale rules were corrected, not carried over.** `AdvancementPicker.tsx` (renamed to `ForgeBondPicker.tsx` in `0.31.0`) and the Theme field (gone in V0.7) no longer exist. Virtue scores now change after creation only in `applyMotifAdvanceBonus()`, which `MotifAdvanceFlow.tsx` calls. `VirtuesPanel` staying read-only is unchanged.
    - **Historical citations of old `CLAUDE.md` section names stay as they are.** These are in `CHANGELOG.md`, `docs/history/`, `docs/archive/`, `Planning Docs/` and source comments. Those names already stopped existing in `0.52.0`; the citations are history, not pointers.
99. **Readability in both appearances (`0.87.0`, GitHub #232/#233).** Calls made:
    - **A `.surface` for page sections, not a second set of on-ground text tokens.** Every shared component (`Field`, `TagList`, `CheckboxRow`, inputs) is styled for a light panel. Putting the sections that hold them on a panel-coloured surface fixes them all at once; recolouring each for the dark page would have meant a parallel variant of every component.
    - **Darken Notice Board's `--gold-dark` and lighten its board backing** rather than switch gold labels to ink. Gold is the appearance's accent, and both changes are small (#86682c → #6b5323; 18% → 8% black).
    - **New tokens for the three real roles:** `--ink-on-ground-muted` (secondary text on the page), `--gold-on-ground` (gold text on the page) and `--gold-fill` (a gold fill ink reads on). Text faded with `opacity` is replaced by a colour, since `opacity` cannot be checked against a token.
    - **The rendered check runs on the tablets legs,** the shortest, once per appearance, as a step rather than a job, so no new required check name is needed.
100. **One choice control and one tier spelling (`0.88.0`, GitHub #237/#235).** Calls made:
    - **A radio group, not toggle buttons with `aria-pressed`,** for a row where exactly one option is chosen: it is what the control is, it gives arrow-key movement, and the chosen option is read out as "checked". A row that can return to nothing chosen (a filter, a declared Skill Tag) keeps toggle buttons with `aria-pressed`.
    - **A tier row that acts at once is not a radio group.** In a radio group the arrow keys choose, so a row where choosing applies a result (Camp Actions' Project Clock, Downtime's Pursue, a Clock roll, a Move's result) would fire on every arrow key. `TierChoiceRow` without a `chosen` value renders plain buttons in the same look.
    - **`6−` with a true minus** (owner decision 2026-12-11), though the ruleset mostly writes `6-`; it sits beside the en dash of `7–9`. Rules prose keeps "On a miss".
    - **The Dying choice's three cards stay as they are:** stacked, left-aligned cards with a blurb, already announced with `aria-pressed`. Folding them into `ChoiceGroup` would need a second layout.
101. **One counter, one ×, one loading message (`0.89.0`, GitHub #236/#238/#239).** Calls made:
    - **Removing player-written text always asks** (owner decision 2026-12-11), including the Clock Development, Secret, Reminder, wildcard item, World entry and Camp Asset rows that removed on one tap. An entry that is still empty goes at once: there is nothing to lose, and a dialog for a blank row only slows a correction. Camp Assets always ask, since the Party loses the Asset's tier and effect even when its name is short.
    - **`confirm` is a required prop,** so a new × cannot forget to decide; `null` is the explicit "nothing to lose" answer.
    - **The × is 44×44 with a mouse too,** unlike the 32px Stepper buttons: an × is a small glyph and its hit area is what makes it findable. Stepper buttons are 32px with a mouse and 44px on a touch screen (`tap-inline`), as the combat card's controls were.
    - **Reminders and Scars lose their "Remove" text button for the ×,** so every removal looks the same.
    - **TrackStepper keeps its dots** (Potential, Act Breaks, Forsakes): the dots show a track's length, which a number cannot. It composes Stepper's button style.
    - **Loading has no spinner.** Every wait is short; a spinner adds motion for no information.
102. **Every typed field is a form component (`0.90.0`, GitHub #243).** Calls made:
    - **Creating the World reads as text, like the sheet.** Names and the Starting Place answers are `InlineEdit`; CATS and every card description are `ProseField`, so glossary terms link there too. Each card field gained a visible label. A write is skipped when the value did not change, where the old `onBlur` wrote the whole World document on every blur.
    - **A new `TextArea`,** since `components/form/` had no multi-line field and the issue's "adopt, nothing new" could not cover the 20-odd raw textareas otherwise.
    - **The conversion keeps each field's own class.** The shared box (border, padding, 44px floor, 16px on touch) sits underneath and a local class still wins where it sets the same property, so no screen was redesigned in passing. Fields on desktop grew to the shared 44px height.
    - **The lint rule is an error, not a warning,** so a new raw field fails CI. Lint's warning ceiling (54) is unchanged.
    - **The Moves drawer's search stays raw,** like the Glossary drawer's: a search box styled as part of its drawer, not a form field.
    - **The contrast check now reads a control's own value** (a select's chosen option, typed text), which no text node carries. It found a World card's Place type select in light page ink on the light card in Notice Board; the card now sets panel ink for everything inside it.
103. **One look for empty notes, status pills, callouts and times (`0.91.0`, GitHub #234/#240/#241).** Calls made:
    - **Shared CSS roles, not new components,** for empty notes and pills. Every call site already rendered its own element; composing a role makes them match with no markup change, and no empty note carries an action link today, so an `EmptyState` component would wrap a `<p>` and nothing more.
    - **Two empty-note looks, by surface:** `--fs-meta` in `--ink-text-muted` inside a panel, modal or drawer (where it sits among small controls), `--fs-body` in `--ink-on-ground-muted` on the page (where it is the whole content of a section). Both italic. The role sets no margin, so each list keeps its spacing. InlineEdit's and ProseField's `.empty` are a blank field's placeholder, not an empty note, and stay.
    - **Four pill tones.** `badgeSolid` (gold fill) is a state reached: a campaign phase, a Resolved Clock, a Concluded Adventure, which were white on bright gold before. `badgeDanger` uses `--ink-on-dark` on red; the Defeated and Crumbled pills used `--panel`, which is the same colour in Parchment and a different one in Notice Board. The Crumbled pill loses its bold display face, so it matches the others.
    - **Left out on purpose:** PendingBondBadge (a round count, not a label), the Bane marker (a glyph), the Peek modal's section tag, and the callout-like notes whose properties differ from the three identical "ready" notes.
    - **Times never show seconds,** and history lists read relative ("5 minutes ago", "yesterday at 9:05 PM") with the full moment in the tooltip. Combat's log reads the clock time, since everything in it is from one sitting. AboutModal's release date keeps its long form.
    - **One failure wording:** "Couldn't X. Try again." A message with a different next step (copy the link by hand, check the connection) keeps that step in place of "Try again". The server's own messages, shown when it sends one, are not changed.
104. **TanStack Form replaces react-hook-form (`0.92.0`).** Calls made:
    - **The owner asked for it** for the two react-hook-form screens, after a TanStack review in December 2026. Item 22's scoping still holds: a form library only where a form has a draft, a submit and rules to check.
    - **The shared zod schema is the form-level validator, under `revalidateLogic()`.** That validates on submit and then on every change, the timing react-hook-form's default mode gave. TanStack Form takes zod 4 as a Standard Schema, so no resolver package sits between them.
    - **Submit sends `schema.parse(value)`.** TanStack Form hands `onSubmit` the raw values, not the schema's output; react-hook-form's resolver handed over the output. Parsing keeps the trimmed strings and the dropped blank Looks the server has always received.
    - **`improvementIds` also checks its own length on change,** using the schema's own `shape.improvementIds`, so "Choose two Hero Improvements." still shows as soon as the first is taken, as `setValue(..., { shouldValidate: true })` did. The pair's legality is left to the picker and the submit-time check, since the picker offers only legal picks.
    - **Looks and Motifs became `form.Field` arrays.** The Motifs used to be local state copied into the form by an effect. The Virtue array and its assignments stay local state: they produce the `virtues` field rather than being one, so they write it from their click handlers instead of an effect.
    - **CombatMoveModal's one select uses TanStack Form only because it was asked for.** With one field and no rules, plain state would do the same job. Its Gambits stay local state for item 22's reason.
    - **Cost:** first-load JavaScript is unchanged, since both screens are lazy chunks. The shared form chunk is about 15.1 kB gzip against react-hook-form's 10.3 kB, and each screen's own chunk grew by about 1.5 kB gzip. `vite.config.ts` must never name `@tanstack/react-form` in a chunk group, for the same reason it never named react-hook-form.
    - **The Villain and NPC editor followed in `0.92.1`,** in its own pull request (the owner keeps pull requests to about 400 lines). Its required-field check stays `missingRequired()` from `gmContentUi.ts`, now as the form's `onDynamic` validator returning the banner as the form error and "Required." per field. Unsaved-changes detection stays `isFormDirty()`, not TanStack's `isDirty`, which stays true after an edit is undone.
    - **The ad-hoc enemy form in Add to Combat followed in `0.92.2`,** also in its own pull request. Its form sits in the modal rather than the Ad-hoc tab so values survive a tab switch, as they did with plain state. The library tabs (one select and a Minion count each) stay plain state: there is nothing to validate and no draft to keep.
    - **The Content Admin record editor followed in `0.93.2`.** Its draft had lived in the Zustand store so that it survives the detail pane unmounting below 1024px, so the form is one `FormApi` created beside the store in `adminUiStore.ts`, not a `useForm` in a component. The store's actions are still the only things that open a record, and each one resets the form in the same call, so no effect syncs the two. Required fields use the same form-level `onDynamic` pattern as the Villain and NPC editor, with `missingRequired()` moved to `adminHelpers.ts`; the page's save runs through `handleSubmit({ save })` (`onSubmitMeta`). Unsaved-changes detection stays the serialised `isDraftDirty()` against the store's `pristine` copy, for the same reason as `isFormDirty()`. The library also got its own lazy `form` chunk group in `vite.config.ts`: with Content Admin using only `Field` and `useStore`, Rolldown split it into two chunks by caller and the New NPC form's open time rose 420 ms on the perf run. Only lazy chunks import it, so first-load bytes stay the same; Content Admin pays about 2.5 kB more than with the split.
    - **Not moved:** fields that commit through the save queue (`InlineEdit`, `ProseField`, `TagList`) write each edit straight through `useOptimisticCommit`, which is what keeps two players' edits from overwriting each other, and have no draft or submit for a form library to manage. Anything on the character sheet's first-load path would also push first-load JavaScript past the 220 kB budget.


105. **React 19.3 with a temporary bundle budget of 228 kB.** Calls made:
    - **The owner chose to move to React 19.3 now** and revisit optimization and performance afterwards, rather than hold React at 19.2 to stay inside the 220 kB first-load budget.
    - **The budget rises just enough to fit.** react-dom 19.3 adds about 8 kB gzip to the react chunk, which is on the first-load path. CI measured 227.00 kB gzip on PR #275, and the limit is 228 kB, about 1 kB over that, instead of the usual measurement plus ~5%.
    - **Temporary.** A later optimization pass should bring first-load JavaScript back down and lower the budget toward 220 kB again. Until then, new first-load weight has about 1 kB of room, so new screens and modals should keep lazy-loading.
106. **The Query cache is saved to localStorage (`0.93.0`).** Calls made:
    - **The owner asked for it** after the December 2026 TanStack review of ASoHaV's multi-user state. It speeds up reloads and keeps sheets readable on bad table wifi; it is not offline editing.
    - **Only `me`, `library` and `bootstrap` are saved.** They are what every screen waits on. The rest is per-screen and cheap to refetch.
    - **Restored data is never trusted.** Every saved query is written with `isInvalidated: true`, so its first observer refetches it whatever its `staleTime`. An edit made on a stale copy still goes through `DocumentSaveQueue`, whose `UpdatedAt` check turns it into a 409 and a reapply on the fresh document, so no write path changed.
    - **GM-only fields are stripped from the saved copy, not from memory.** Adventures carry Secrets and Invites carry codes and email addresses, and localStorage outlives a session on a shared device. Sign-out and sign-in also clear the saved copy and every user-scoped query.
    - **A stripped copy says so (`0.93.5`, GitHub #276).** The saved `bootstrap` is marked `restoredWithoutGmFields`, and Adventure Prep and the Invites section show "Loading…" until the refetch replaces it, rather than an empty list. Saving Adventures without their Secrets was the other option; it was not taken, because titles alone still leave a GM's plans on a shared device.
    - **Only a 401 signs someone out.** Before this, any error from `/api/auth/me` did. With a saved `me`, a dropped connection would otherwise bounce a player to the sign-in screen mid-session.
    - **A hand-written persister and a lazy chunk,** not `PersistQueryClientProvider` with `@tanstack/query-sync-storage-persister`. Those put first-load JavaScript at 220.3 kB, over the 220 kB budget. `QueryCacheGate` stays in the main bundle (it reads one localStorage key and sets `IsRestoringProvider`), and the hydration code loads beside the app. Queries wait for it only when a saved cache exists.
    - **24 hours and the app version** bound the saved copy (`maxAge`, `buster: __APP_VERSION__`), so a deploy that changes a response shape never restores the old shape. `gcTime` is 24 hours to match; a query dropped from memory would also drop from the saved copy.
