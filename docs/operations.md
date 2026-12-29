# Operations

Commands, the CI job and check-run names, deployment and its three documented traps, and the sandbox network constraints. If you are about to release, the `release-reliability-checklist` skill walks this; if you are driving a pull request, the `steward` skill carries the same facts in the shape a PR needs them, including the three ways branch protection has silently blocked a green PR on this repo.

_The invariants a session must not violate stay in `AGENTS.md` (root and nested); this file is the detail._

---

## Commands

```bash
npm install
npm run dev:server        # http://localhost:8787 — seeds Supabase Auth + Postgres on first run
npm run dev:web           # http://localhost:5173 — proxies /api, talks to Supabase directly
npm run typecheck         # builds @asohav/shared, then typechecks server + web
npm run build             # builds shared -> server -> web, in that order (server/web import shared's dist)
npm run start              # runs the built server (production entrypoint)
npm run test               # vitest: @asohav/shared then @asohav/server, see below
npm run test:responsive -w @asohav/web   # Playwright smoke test, see below
npm run test:interaction -w @asohav/web   # the same checks over interaction-gated states, see below
npm run test:behavior -w @asohav/web      # what taps DO under latency / refusal / double-tap, see below
npm run test:contrast -w @asohav/web      # rendered text/placeholder contrast on every route, both appearances (CI: tablets legs)
npm run test:visual -w @asohav/web        # screenshots of 16 pages compared with committed ones, see below (CI: tablets legs)
node scripts/check-contrast.mjs           # muted text tones keep 4.5:1 in both appearances (a step in CI's `lint`)
```

Unit tests (`vitest`, added `0.7.0`) live next to the code they cover (`*.test.ts`) in
`packages/shared` and `apps/server` — pure logic and route-level authorization only; there's no
live-database integration testing (see "Sandbox network constraints" below for why). `apps/web`
gained its own vitest suite in `0.27.0` — five files covering `lib/api`, `lib/appearances`,
`lib/useGlossaryMatcher`, and the `panelCollapseStore`/`appearanceStore` zustand stores — so the
Playwright responsive smoke test is no longer its only automated coverage, and the `0.26.0` note
below about `appearanceStore.ts` having no dedicated unit test is superseded: it has one now.
`npm run test` builds `@asohav/shared` first since `apps/server`'s tests import it from
`dist`. `apps/server`'s `vitest.config.ts` stubs `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` —
`src/supabase.ts` throws at import time without them, and `../auth.js` (unmocked in route tests,
for `requireAuth`) pulls it in regardless of whether a given test mocks `../repo.js`.

CI (`.github/workflows/ci.yml`) has **five jobs: `build`, `test`, `lint`, `responsive-matrix`, and
`responsive`** — and because `responsive-matrix` runs a matrix, GitHub records **ten check-run
names**: `build`, `test`, `lint`, `responsive`, and six legs named `responsive-matrix
(<appearance>, <group>)` for the two appearances (`parchment`, `noticeboard`) and the three
viewport groups (`phones`, `tablets`, `desktops`). The group axis was added in `0.83.1`: one leg
had reached 47 minutes once the 2026-11 audit added viewports. Each viewport's group is derived in
`apps/web/scripts/harnessConfig.mjs`, and `SMOKE_GROUP=tablets` runs one group locally. The
interaction, behaviour and WebKit passes each run once per appearance, spread across the groups since `0.85.0`: interaction on `phones`, behaviour on `tablets`, WebKit (Parchment only) on `desktops`. Together they take about 30 minutes, and on a single leg they made it 35-37. Until
`0.83.1` there were six names, with legs `responsive-matrix (parchment)` and `responsive-matrix
(noticeboard)`.

**`responsive` is a gate job, not a test job**: it runs nothing itself, `needs` the matrix, and
passes only when every matrix leg passed. It exists because **branch protection matches required
status checks by exact check-run name**, and a matrix job never reports under its bare name — it
reports one check run per entry. `responsive` is therefore the one to require: it keeps reporting
under that exact name however the matrix below is later reshaped. Its `if: always()` is
load-bearing — without it the job would be *skipped* when the matrix fails, and a skipped check
doesn't satisfy a required check, so the PR would block with no visible failure explaining why.

**There is no `typecheck` job and never has been** (verified with `git log -S` over the file's whole
history); `npm run typecheck` is a *step* inside `build`. This file asserted the four job names were
`typecheck`/`build`/`test`/`responsive` until `0.41.0`; two of those four were wrong, and the
correction is recorded rather than quietly applied because that list is exactly what someone
configuring branch protection would copy — and in this repo, someone did. See `HANDOFF.md` item 7
for the incident: a rule requiring the then-real name `responsive` kept working until `0.26.0` gave
that job a matrix, then blocked a PR fifteen versions later with green CI and no failure anywhere.

`@asohav/shared` must be built (`npm run build -w @asohav/shared`) before anything that imports it
from `dist` (the `build`, `test` and `lint` jobs handle this automatically; the `responsive-matrix`
job builds shared explicitly as a separate step since `npm ci` alone doesn't produce `dist`).

**`ci.yml` runs with a read-only token** (`permissions: contents: read`): none of its jobs writes to the
repo, and without the block the jobs get whatever the repository's default token allows. The
workflows that do write (`tag-release.yml`, and the issue steps in `apply-migrations.yml`,
`check-database.yml` and `verify-deploy.yml`) declare their own.

**Dependabot** (`.github/dependabot.yml`) opens a weekly PR for the Actions these workflows use and
one for minor and patch npm updates; a major npm update gets a PR of its own. Those PRs run the same
required checks as any other.

**Responsive smoke test** (`apps/web/scripts/responsive-smoke.mjs`): renders every real route
through `apps/web/harness.html` against seed fixtures (no server, no Supabase) at ten viewports
(360/390 phone; 678 iPad Split View, 768/1024 tablet, 820/1180 iPad portrait/landscape — the iPad trio
added `0.79.1`; 1440/1920/2560 desktop — the 1920/2560 pair added `0.24.0` since 1440 was the widest
tested and a real "1440p monitor" is 2560×1440) and asserts no horizontal
overflow, no touch target under 44×44, no overlapping hit areas, and no uncaught page errors. Run
it after any layout/CSS change. Needs a Chromium binary — normally `npx playwright install
--with-deps chromium` once per environment, but that download is blocked in some sandboxes
(confirmed in a Claude Code remote environment this project has been worked in: outbound HTTPS
only reaches an allowlist, and `cdn.playwright.dev` isn't on it — don't re-run `playwright install`
if it 403s, that's the sandbox's proxy, not a broken setup). If a Chromium binary is already on
disk (that same environment pre-installs one at `/opt/pw-browsers/chromium`), point the script at
it instead: it already reads `CHROMIUM_PATH` for exactly this —
`CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:responsive -w @asohav/web`. CI does the
equivalent via `npx playwright install chromium` in a normal (non-sandboxed) runner. The matrix is
ten viewports × thirty-eight routes (the `ROUTES` array in `apps/web/scripts/harnessConfig.mjs`; the
count in this doc lagged the code by ten routes before it was re-derived from that array) and runs
upwards of ~12–14 minutes in this sandbox — `SMOKE_ROUTE=`/
`SMOKE_VIEWPORT=` env vars (substring match, case-insensitive) narrow it to one route/viewport
while iterating on a single risky change, e.g. `SMOKE_ROUTE="character sheet" SMOKE_VIEWPORT=768
CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:responsive -w @asohav/web`. Both scripts share
their route/viewport list and Vite-harness bootstrap via `apps/web/scripts/harnessConfig.mjs`
rather than keeping two copies that could drift.

**Interaction-state test** (`apps/web/scripts/interaction-smoke.mjs`, added `0.41.0`): the smoke
test above never clicks, so any layout that only exists after a tap — an expander, a revealed
editor, a modal, a drawer — was entirely uncovered by it. This drives 36 such states (the `STATES` array in that script) and reruns
the same assertions; both scripts import them from `apps/web/scripts/hitChecks.mjs` rather than
keeping two copies. Runs as a step in CI's existing `responsive` job (inheriting that job's
checkout, `npm ci`, shared build, Chromium install and appearance-matrix split) and takes the same
`CHROMIUM_PATH`, with its own `INTERACTION_STATE=`/`INTERACTION_VIEWPORT=`/`INTERACTION_APPEARANCE=`
filters. In CI it is a step inside `responsive-matrix`. See the `responsive-device-qa` skill for what it covers and the two things it does that a
naive version gets wrong (scoping to the reachable subtree; measuring from scroll 0).

**Behaviour test** (`apps/web/scripts/behavior-smoke.mjs`, added `0.77.3`): the two passes above
measure layout and never assert what a tap does. This drives the same no-server harness with the
`/api` calls intercepted (`page.route`), so a test can delay a response, refuse one and count the
requests sent. Eight checks, each a regression guard for a defect that actually shipped: two quick
Clock `+1` taps both count, a double-tap on Next Round advances one round, a refused Start Combat or
Create Clock keeps the draft and toasts, a failed page load offers Retry, a confirm dialog opens with
Cancel focused, dragging out of a dialog does not close it, and a double-tap on Create sends one
request. Runs on a phone (390) and a desktop (1440) viewport in both appearances, as a step in
`responsive-matrix`, with `BEHAVIOR_TEST=`/`BEHAVIOR_VIEWPORT=`/`BEHAVIOR_APPEARANCE=` filters.
**Chromium only**: it cannot reproduce iOS Safari behaviour (zoom on focus, the dynamic toolbar),
and it runs against mock data, so server-side races (two concurrent Start Combats) are out of its
reach. Add a check here when a fix is about what an input *does*; before trusting a new one, run it
against the pre-fix source (`git checkout <old tag> -- apps/web/src`) and confirm it fails.

**Visual check** (`apps/web/scripts/visual/`, Playwright Test): the passes above assert layout
and what taps do, so a page can pass every one of them and still look wrong (a colour on the wrong
surface, a lost border, a section drawn twice). This takes a full-page screenshot of 16 harness
routes, one or two per page area (`PAGES` in `pages.visual.mjs`), on a phone (390) and a desktop
(1440) in both appearances, and compares each with the screenshot committed in
`scripts/visual/__screenshots__/`; more than 0.1% of the pixels different, or an uncaught page error,
fails it. The clock is held at a fixed time so relative dates don't drift. In CI it is a step on each
appearance's `tablets` leg of `responsive-matrix` (so the `responsive` gate requires it), and a
failure uploads the `visual-report` artifact: Playwright's HTML report with the committed, new and
difference images side by side. **To accept a change in how a page looks**, add the
`update-screenshots` label to the PR: `update-screenshots.yml` remakes the screenshots that changed on
the same runner image, commits them to the PR's branch, starts CI on that commit and removes the
label, so the new pictures are reviewed in the PR's diff. Screenshots are only made in CI (fonts and
anti-aliasing differ between machines); locally the check needs Chromium and will report any
rendering difference from the runner's.

**Performance test** (`apps/web/scripts/perf-test.mjs`, workflow `perf.yml`): loads every page
(Home, the character sheet, the GM's Campaign page, Combat, Adventure Prep, Content Admin, sign-in,
Create character, Creating the World, Party, Safety Tools and both print pages) and clicks through a
few steps on the busiest ones, in Chromium with Lighthouse's mobile throttling (4x CPU slowdown, slow
4G), seven times each, and reports medians of FCP, LCP, TBT, CLS, JS bytes transferred and each
step's interaction time (the Event Timing measure INP uses). It times a **production build of the
harness** (`npm run build:perf -w @asohav/web` → `apps/web/dist-perf/`), not the dev server, so React
runs in production mode; the harness entry also carries the seed fixtures, so its first-load bytes
sit above the real app's. On a PR the workflow builds the PR and its base on one runner and alternates
their runs, and posts a table with each metric's change and Mann-Whitney p-value as a PR comment (and
the job summary). A change is marked only at p < 0.05, so read the marks rather than raw
differences: runner noise moves single numbers by several percent. Report-only; it fails only when a
scenario cannot run, and its two check runs (`perf`, `comment`) are not ones to require in branch
protection: it skips PRs that touch nothing under `apps/web`, `packages/shared` or the lockfile. `PERF_BUDGET_MIN` (40 in CI; a full run takes about 28 minutes) stops starting new rounds after that many minutes. `PERF_TRACE=1` saves a Chrome trace per scenario (in CI, the `perf-results`
artifact): open it in DevTools' Performance panel to see which task is slow. Locally:
`npm run build -w @asohav/shared && npm run build:perf -w @asohav/web && npm run perf -w @asohav/web`,
with `PERF_RUNS=`/`PERF_SCENARIO=` and `-- --base <dir>` to compare two builds.

**WebKit and iPad (`0.79.1`).** Every script reads `TEST_BROWSER` (`chromium`, the default, or `webkit`;
not `BROWSER`, which Vite uses to open a browser). `TEST_BROWSER=webkit` drives Playwright's WebKit build,
the engine Safari and every iPhone/iPad browser use, so it catches CSS, layout and touch-event
differences that Chromium forgives. It is **WebKit on Linux with phone- and iPad-shaped windows and touch
emulation, not iOS Safari**: zoom-on-focus, the dynamic toolbar and the on-screen keyboard still need a
real device, which is what `docs/real-device-checklist.md` is for. The viewport filters
(`SMOKE_VIEWPORT=`, `INTERACTION_VIEWPORT=`) take comma-separated alternatives (`390,ipad`). In CI the
WebKit run is four steps at the end of the **parchment** `responsive-matrix` leg only (install, the
responsive smoke and the interaction states at 390 and the iPad sizes, then the behaviour checks), and is
**report-only** (`continue-on-error`) until a run is clean — it was written without being able to run
WebKit in the authoring sandbox (the browser download is blocked there), so its first results are
findings to read. Flip it to enforcing by deleting `continue-on-error` from those steps. Two checks in the
behaviour suite exist for iOS in particular: every text field is at least 16px under touch emulation
(it reports SKIP, loudly, if the engine does not report a coarse pointer), and a dialog fits a short
landscape screen. The iPad viewports are 678 (Split View / Stage Manager), 820×1180 and 1180×820; the
Pro 11" (834×1194) sits within 14px of the latter two.

**Component tests** (`*.test.tsx` under `apps/web/src`, added `0.77.3`): Vitest plus Testing Library
under jsdom, for logic that is quicker to pin down without a browser (the Clock save queue, the
Confirm dialog's focus, the Toast timer). jsdom is opted into **per file** with
`// @vitest-environment jsdom`, so the existing node-environment tests are untouched, and each file
calls `afterEach(cleanup)` because Testing Library only cleans up on its own when Vitest globals are
enabled. They run with `npm test`, in CI's `test` job.

**Screenshot script** (`apps/web/scripts/screenshot.mjs`, added `0.24.0`): the smoke test asserts
overflow/touch-target/overlap/errors, none of which catch "this panel is wasting a lot of
horizontal space" — a narrow content column on a huge monitor passes every check. Reuses the same
harness/viewport machinery to write a PNG per route per viewport to `apps/web/.screenshots/`
(gitignored, regenerated every run — not a fixture) — `npm run screenshot -w @asohav/web`, with the
same `SCREENSHOT_ROUTE=`/`SCREENSHOT_VIEWPORT=` filters. Needs no network of its own (local Vite
server, local Chromium, seed fixtures), so it works from a locked-down sandbox. The one thing it
used to reach out for Google Fonts; since `0.80.0` the fonts are self-hosted (`apps/web/public/fonts/`), so
it needs no network at all and screenshots render in the real typefaces from any sandbox.

**Note:** `main` now has branch protection requiring status checks (see `HANDOFF.md` item 7, which
records how its own earlier advice named a check that stopped existing at `0.26.0` and blocked a PR
for it). Require `build`, `test`, `lint` and **`responsive`** — the gate job, never a bare
`responsive-matrix` and never one of its suffixed legs. Because required checks match by **exact
check-run name**, that indirection is the whole point: it's what lets a future matrix dimension be
added without silently breaking protection in a way nothing warns you about. The symptom of getting
it wrong is a check that never appears, not one that goes red.

## Deployment

Single Render Web Service (`render.yaml`, a Render Blueprint) — `apps/server/src/index.ts` serves
the built `apps/web/dist` client itself in production and falls back to `index.html` for
client-side routes, so there's no separate static site and no CORS to configure (client only
calls relative `/api/...`). Two non-obvious build gotchas already hit (full context in
`render.yaml` and `CHANGELOG.md` 0.3.0):

- `NODE_ENV=production` also makes `npm ci` skip devDependencies by default, which broke the
  server's `tsc` build (`@types/node` missing) — fixed with `NPM_CONFIG_PRODUCTION=false`.
- First boot seeds eight dev accounts into Supabase Auth + Postgres if the database is empty
  (`apps/server/src/seed.ts`) — expected on a fresh project, not a bug if seen in deploy logs.

**What the server writes to Render's log (`0.65.0`).** Render keeps no request log on this plan, so
before `0.65.0` a refused request left no trace: a route answering `res.status(409).json(...)`
inline never reached the one place that logged. Now three prefixes are worth searching for:

- `[api] <METHOD> <path> -> <status> user=<id> <ms>ms "<message>"`: one line per `/api` response
  at 400 or above (`apps/server/src/requestLog.ts`), 4xx at warn and 5xx at error. It never logs a
  body, a header or a token, and the path has its query string cut off. A thrown 4xx no longer
  prints a stack as well; a 5xx still does, from `errorMiddleware.ts`.
- `[process]`: an unhandled promise rejection (logged, process kept running) or an uncaught
  exception (logged, then `exit(1)` so Render restarts it), from `index.ts`.
- `[pg] idle client error`: the Bond row lock's pool losing an idle connection. Before, that
  `'error'` event had no listener and would have crashed the server.

A player's red "The server was restarting" toast with no matching `[api]` line means the request
never reached the app: it landed in a deploy or restart window at Render's proxy.

**A merged PR with green CI is not a shipped change — verify the deploy reached `live`.** Render
auto-deploys each commit to `main` once every GitHub check on it has passed (`render.yaml`'s
`autoDeployTrigger: checksPass` since `0.93.6`; before that, at once on every commit), which starts a
deploy but doesn't make it succeed, and **a
failed deploy leaves the previous build serving**. So the site answers `200`, the PR is merged, CI
is green, and the new code isn't running anywhere — nothing reports a problem. This is not
hypothetical: the `0.28.0` slice-1 merge built fine, crashed on boot (a transient Supabase 521
thrown out of the unguarded `await runSeedIfEmpty()` at `apps/server/src/index.ts:23` — see
`HANDOFF.md` open issue 18 for that bug), and served a two-week-old build for about four hours
before anyone looked.

As of the release that ships this line, `.github/workflows/verify-deploy.yml` polls Render once a
deploy has started and fails (plus files a `deploy-failed`-labeled GitHub issue) if the commit's
deploy doesn't reach `status: live` within 15 minutes — needs a `RENDER_API_KEY` repository secret
(Render dashboard → Account Settings → API Keys) to run at all. Since `0.93.6` it runs on Render's
GitHub deployment status, not on push: Render now waits for every check on the commit, and a
push-triggered poll would be one of those checks waiting for the deploy it holds back.

**What `checksPass` changes (`0.93.6`).** A merge goes live about 25 minutes after it lands, once
the `responsive` matrix finishes, instead of about 2. Any failed check on the merge commit (CI,
CodeQL, `tag-release`, Supabase Preview) means Render doesn't deploy it at all, and its migration
isn't applied either, since the build applies it (below); fix forward, or use the dashboard's
"Deploy latest commit". A commit that changes
only `render.yaml`'s `buildFilter.ignoredPaths` (docs, `Planning Docs/`, `.github/`, agent files)
is not deployed and gets no verify run; `CHANGELOG.md` is not on that list, since the About modal
bundles it. Enabling Render's own dashboard
notification (workspace Settings → Notifications, email/Slack on failed deploy) is a second,
independent net and has to be done by hand in the dashboard — nothing in this repo can toggle it.
Neither replaces knowing how to check by hand: `list_deploys` on service `srv-d9nqoqlaeets73ch25q0`
and confirm the top entry matches the merge commit with `status: live`; `/api/health` alone can't
tell you, since the old build answers it just as happily. This is step 5 of the
`release-reliability-checklist` skill.

**A release that changes `packages/shared/src/seedLibrary.ts` also needs the live `library` row
reset** (Content Admin → Data → "Reset to seed"). `runSeedIfEmpty()` skips a library that already
exists, so seed content changes never reach production on their own — and per the `0.17.0` audit a
stale library degrades *silently* into wrong gameplay math rather than erroring. `HANDOFF.md` open
issue 19.

As of the release that ships this line, this is no longer purely a "remember to do it" step:
`seedLibrary()` stamps every seed with a `SEED_VERSION` constant, the live row carries it as
`Library.SeedVersion`, and Content Admin → Data compares the two and shows a loud banner the moment
they disagree — the staleness that went unnoticed for 4 versions once, and recurred after `0.56.0`
and `0.57.0`, is now visible to anyone who opens that panel rather than something a session has to
remember to diff by hand. `normalizeLibrary()` backfills a pre-existing row with no `SeedVersion` to
`'unknown'`, which deliberately never equals a real version, so an old row reads as stale too rather
than silently passing.

**A merged PR that adds a `supabase/migrations/*.sql` file has shipped that migration only once
the deploy that applies it has built.** Until `0.93.6`, Render's `buildCommand`/`startCommand` only
built and started the Node server and never ran `supabase db push`, and applying a migration was a
separate step. That gap caused three real incidents — `20260809124554_combat_encounters.sql` (`0.14.0`, then named
`0010_combat_encounters.sql` — see the renaming note below), caught and fixed by a dedicated
live-ops session; `20260903212433_clocks.sql` (`0.33.0`, then `0011_clocks.sql`), which shipped
unapplied and stayed that way for **8+ hours in production**, with Render's own logs showing the
concrete cost (repeating `"Could not find the table 'public.clocks' in the schema cache"` errors on
every read of a campaign's Clocks); and `20260903212444_adventures.sql` (`0.36.0`, then
`0012_adventures.sql`), which shipped unapplied in the very same merge that fixed the `0011` gap, because that session's own release verification never included
this check either. All three are the same failure shape: CI is green (it never touches the live
database), the deploy reaches `live`, and the feature still breaks — silently for a JSONB-blob
staleness case like the library, loudly (but unnoticed until someone reads the logs) for a missing
table.

This step is automated rather than manual. Since `0.93.6` Render applies migrations itself:
`render.yaml`'s `buildCommand` ends with `scripts/migrate-on-deploy.sh`, which runs
`supabase db push` against the live project once the app has built. It only applies migrations
not yet recorded there, so it's a no-op on a release that adds none. Because Render builds a commit
only after all its checks pass (`checksPass`), the database and the code move together:

- **CI fails:** nothing deploys and nothing migrates. Old code, old schema.
- **The migration fails:** the build fails, Render keeps serving the previous build on the
  unchanged schema, and `verify-deploy.yml` files a `deploy-failed` issue.
- **The migration succeeds:** Render starts the new build and switches traffic once it's healthy,
  usually within a minute or two. In that gap, or if the new build never becomes healthy, the old
  code runs against the new schema.

So keep migrations backward compatible: add tables, columns and policies first, and drop or rename
only in a later release, once no live code reads the old shape. Every migration since August 4 has
only added things or replaced an RLS policy or check constraint, so this matches how the project
already works; a replaced policy that narrows access is the case to watch.
Render's rollback reuses an old build without running the build command, so it never undoes a
migration.

Until `0.93.6`, `.github/workflows/apply-migrations.yml` ran the push on every push to `main`. With
`checksPass` that would have left the old code on a migrated database for about 25 minutes, or for
good when CI failed, so it's now a manual fallback (`workflow_dispatch`) that files a
`migration-failed` issue if it fails. The Supabase CLI version is pinned in both places (`3.2.0` as
of 2026-11-17) and raised by hand: `latest` once failed a run on GitHub's API rate limit before it
reached the database. Both need `SUPABASE_DB_URL`, the project's pooler connection string in
**session** mode (Project Settings → Database → Connection pooling → "Session", port 5432): as a
repository secret for the workflow, and as an env var on the Render service for the build. DDL
needs session mode, and transaction-mode pooling (what Render's own `DATABASE_URL` uses) doesn't
reliably support it. Without the Render env var the build fails on purpose rather than deploy code
whose migration never ran. If both paths fail, apply it via the Supabase MCP `apply_migration` tool
and confirm with `list_migrations` that it now appears. `HANDOFF.md` open issue 20.

**`supabase/migrations/*.sql` filenames were renamed from a sequential `NNNN_` scheme to timestamp
versions in `0.64.1`, purely to make `apply-migrations.yml` work.** All 15 migrations up to that
point had only ever been applied by hand via the Supabase MCP `apply_migration` tool, which records
each one in Supabase's own tracking table under an auto-generated timestamp version — not the local
file's `0001`-style prefix. The Supabase CLI matches local files to that tracking table by version
prefix, so `supabase db push` refused to run at all ("Remote migration versions not found in local
migrations directory") until the local filenames were renamed to match the versions
`list_migrations` already had on record. This was a pure filename change — no SQL content changed,
and no write ever touched the live database; confirmed safe by re-running `list_migrations` before
and after and diffing the tracking table's own version list against the renamed files. Every
migration file from here on should be created with `supabase migration new <name>` (which generates
a correctly-formed timestamp version automatically) rather than by hand, so this never recurs.

**`git tag`/`git push origin vX.Y.Z` fails from a Claude Code cloud session's own git credential —
`.github/workflows/tag-release.yml` (added `0.64.2`) tags releases from GitHub Actions instead.**
Confirmed repeatedly (most recently at `0.64.1`): pushing a tag over the session's own git remote
returns `RPC failed; HTTP 403` mid-transfer, while the exact same credential pushes branches and
opens PRs without issue — something in that session's git relay treats `refs/tags/*` differently
from `refs/heads/*`. This is why `v0.28.0`-`v0.37.0` are the only tags that exist: they were pushed
by hand from the repo owner's own machine, not from a session here (`HANDOFF.md` item 3). The
workflow sidesteps this entirely by tagging from inside a GitHub Actions job, which authenticates
with its own `GITHUB_TOKEN` — a different credential path the restriction doesn't touch. It runs on
every push to `main`, reads the current `package.json` version, and creates `vX.Y.Z` only if that
tag doesn't already exist on the remote — a safe no-op on a push that didn't bump the version or
whose version is already tagged. It does not backfill `0.38.0` onward; mapping an old version to its
correct merge commit gets genuinely ambiguous past `~0.5.0`, and HANDOFF.md item 3's own warning
stands: a tag on the wrong commit is worse than no tag at all.

## Content-Security-Policy (`0.86.0`, Report-Only)

The served page carries `Content-Security-Policy-Report-Only` (built in
`apps/server/src/csp.ts`): its own scripts plus the one inline appearance script by hash (computed
from the built `index.html` at start-up), inline styles, its own fonts and images, and Supabase
over HTTPS and WSS. Report-Only blocks nothing. Browsers send what it *would* have blocked to
`POST /api/csp-report`, which writes one `[csp] would block …` line per report to the server log
(no query strings, no request bodies).

**To enforce it:** once Render's log has shown no `[csp]` lines through normal play (sign in, a
campaign, the sheet, Combat, Content Admin), rename the header to `Content-Security-Policy` in
`index.ts`. Checked before release only against the signed-out page of a local production build.

## Request limits (`0.84.0`)

`apps/server/src/rateLimits.ts` limits requests per account (per IP before sign-in): 600 per 5
minutes across `/api`, 10 campaigns created and 20 invites sent or resent per hour. A refusal is a
429 with the usual `{ error }` body. The health routes are exempt. `index.ts` sets `trust proxy` to
1, the single proxy Render puts in front of the app, so `req.ip` is the visitor's.

**The counters live in this process's memory.** That is correct while the service runs as one
instance and resets on every deploy. If the service is ever scaled to several instances, each
would count separately and the limits would multiply; move them to a shared store first.

## Sandbox network constraints (relevant if you're in a similarly locked-down environment)

Some development sandboxes used on this project have outbound HTTPS restricted to an allowlist
and no raw TCP at all. **Don't assume a specific host is blocked — the allowlist varies by
environment and has changed at least once. Probe it.** A one-liner (`curl -sS -m 12 -o /dev/null
-w '%{http_code}' https://host/`) settles in seconds what an out-of-date note here would only
guess at; a `403`/`000` is the sandbox's own egress proxy denying `CONNECT`, and
`curl -sS "$HTTPS_PROXY/__agentproxy/status"` names the host and reason under
`recentRelayFailures`.

Measured in the forty-second session (2026-09-02), which is the current picture but explicitly a
snapshot, not a guarantee — **and, as of this session, `curl` reachability and headless-Chromium
reachability through this proxy are two different questions that can disagree**, so probe both
rather than assuming one implies the other:

| Host | Reachable via `curl` | Reachable via headless Chromium (Playwright) | What it gates |
|---|---|---|---|
| `asohav.onrender.com` | **yes** (`/api/health` → `200`) | **no** (`ERR_CONNECTION_RESET`, forty-second session) | Live app QA, the REST API |
| `fonts.googleapis.com` / `fonts.gstatic.com` | **yes** | untested via Chromium | Real typography in `npm run screenshot` |
| `api.github.com` | yes | untested via Chromium | GitHub MCP |
| `ihrtdbknhpgysgwaqnfj.supabase.co` | **yes** as of the forty-second session (was `403` through the thirty-ninth) | **no** (`ERR_CONNECTION_RESET`, forty-second session) | Browser sign-in, any API call needing a bearer token |
| `cdn.playwright.dev` | no | n/a | `playwright install` (use `CHROMIUM_PATH` instead) |

The `asohav.onrender.com`/Google Fonts rows first flipped reachable in the fortieth session
(reversing what this section claimed through the thirty-ninth), and `ihrtdbknhpgysgwaqnfj.supabase.co`
joined them via `curl` in the forty-second — each time confirmed with a real response (a genuine
Supabase `401`/`200` JSON body and Cloudflare headers, not a proxy stub), not just an absence of
`403`. **But the forty-second session also found the opposite kind of surprise**: a
Playwright-driven headless Chromium navigation fails identically
(`net::ERR_CONNECTION_RESET`, logged by the proxy as `ws_closed_mid_exchange`) on *every* external
host tried — `asohav.onrender.com` included, not just the once-blocked Supabase host — while `curl`
against the exact same URLs succeeds every time. Reproduced against a warm, already-responding
origin (ruling out a Render free-tier cold start) and against a trivial JSON endpoint on each host
(ruling out anything specific to the full SPA's asset loading). This looks like a proxy/tooling
limitation specific to how headless Chromium negotiates a connection through this relay, not a
destination-host policy gap — so **live browser QA of the deployed app is not currently possible
from this sandbox at all**, a strictly worse position than the fortieth session's "reach it but
can't sign in," even though the Supabase-specific block that session flagged is itself resolved.
Don't assume either direction carries forward — re-probe with both `curl` and an actual
`page.goto()` next time, since the shape of the blocker has already changed twice.

Raw TCP remains blocked everywhere regardless of the allowlist, so direct `pg`/Postgres
connections to Supabase fail outright (not proxied HTTP) — that's why `withBondLock`'s row locking
is tested against the Postgres on CI's runner instead (`HANDOFF.md` open issue 2). The Supabase MCP tool works
regardless of any of this, since it runs outside the sandbox's network entirely.

If you do hit a block, say explicitly that the check wasn't possible from the current environment
rather than reporting a false negative — and don't route around it: an egress denial is the
organization's policy, not a broken setup. Widening it is a change to the environment's network
policy, made by the repo owner where the environment was created, not something to work around
from inside.
