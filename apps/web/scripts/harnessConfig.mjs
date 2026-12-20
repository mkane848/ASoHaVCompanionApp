/**
 * Shared harness config for the responsive smoke test and the screenshot
 * script (added 0.24.0) — one list of viewports and routes, one Vite dev
 * server bootstrap, so the two scripts can't quietly drift apart.
 */
import { createServer } from 'vite';
import { chromium, webkit } from 'playwright';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Which engine the test scripts drive. `TEST_BROWSER=webkit` runs the same checks in Playwright's
 *  WebKit build, the engine Safari and every iOS/iPadOS browser use. (Not `BROWSER`: Vite reads
 *  that variable to decide which browser to open.) It is WebKit on Linux, not iOS Safari: it
 *  catches engine differences in layout, CSS and touch events, not iOS-only behaviour such as
 *  zoom-on-focus, the dynamic toolbar or the on-screen keyboard. */
export const TEST_BROWSER = (process.env.TEST_BROWSER || 'chromium').toLowerCase();
if (!['chromium', 'webkit'].includes(TEST_BROWSER)) {
  throw new Error(`TEST_BROWSER must be chromium or webkit, got "${process.env.TEST_BROWSER}".`);
}

/* CI installs the browser with `npx playwright install` and lets Playwright find it. CHROMIUM_PATH
   is for environments that already ship a Chromium whose build doesn't match the pinned
   Playwright; it has no WebKit equivalent. */
export function launchBrowser() {
  if (TEST_BROWSER === 'webkit') return webkit.launch();
  return chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
}

const VIEWPORT_LIST = [
  { name: '360 phone', width: 360, height: 780, touch: true },
  { name: '390 phone', width: 390, height: 844, touch: true },
  { name: '768 tablet portrait', width: 768, height: 1024, touch: true },
  { name: '1024 tablet landscape', width: 1024, height: 768, touch: true },
  /* iPad (0.79.1). The 768/1024 pair above is the iPad mini / 9th-gen; these cover the sizes people
     actually hold: 678 is an iPad Split View / Stage Manager window, which lands in the 600–768
     gap between the app bar's two breakpoints; 820x1180 is iPad (10th gen) / Air portrait and
     1180x820 the same in landscape (iPad Air 11" and Pro 11" at 834x1194 / 1194x834 are within
     14px of these, so no breakpoint sits between them). All touch: an iPad is touch-primary even
     with a Magic Keyboard, and iPadOS Safari reports a desktop user agent, so nothing here may
     depend on UA sniffing. */
  { name: '678 iPad split view', width: 678, height: 1024, touch: true },
  { name: '820 iPad portrait', width: 820, height: 1180, touch: true },
  { name: '1180 iPad landscape', width: 1180, height: 820, touch: true },
  { name: '1440 desktop', width: 1440, height: 900, touch: false },
  // Added 0.24.0: 1440 was the widest viewport tested, but a "1440p monitor" is
  // 2560x1440 — literally untested. These two exercise the sheet/Campaign
  // >=1800px --content-max-wide step (see tokens.css/layout.css's `.page-shell`).
  { name: '1920 desktop', width: 1920, height: 1080, touch: false },
  { name: '2560 desktop (1440p)', width: 2560, height: 1440, touch: false },
  /* Added by the 2026-11-12 audit (docs/Audit-2026-11-12.md), which found these device shapes
     had never been measured. 844x390 is a phone in landscape, where the sticky header takes the
     largest share of the screen. The real iPad mini is 744x1133, not the 768 above; the sheet's
     two-column step moved to 740 for it. 1210 is iPad Pro 11" (M4) in landscape and 1366 the 13"
     models: touch screens wider than the tablet type scale's old 1199 ceiling. 1366x768 is the
     commonest laptop size and the shortest non-touch viewport here.

     Measured in the audit and NOT in this list: 320x568 (iPhone SE 1st gen, Display Zoom) fails
     eleven routes today (horizontal overflow of 2-33px on Home, Combat, World and the print
     sheet; two overlapping hit areas on the sheet), so adding it would turn CI red. Add it when
     those are fixed. 1133x744 and 1536x864 passed and sit between two viewports that already
     share a layout. */
  { name: '320 small phone', width: 320, height: 568, touch: true },
  { name: '844 phone landscape', width: 844, height: 390, touch: true },
  { name: '744 iPad mini portrait', width: 744, height: 1133, touch: true },
  { name: '1210 iPad Pro 11 landscape', width: 1210, height: 834, touch: true },
  { name: '1366 iPad Pro 13 landscape', width: 1366, height: 1024, touch: true },
  { name: '1366 laptop', width: 1366, height: 768, touch: false },
];

/* Every viewport belongs to exactly one group, derived here rather than typed per entry so a new
   viewport cannot be added without one. CI runs the responsive smoke test as one job per group and
   appearance (`SMOKE_GROUP`, see .github/workflows/ci.yml): the single job had grown to 30-47
   minutes once the 2026-11 audit added viewports. A phone is anything named one; any other touch
   viewport is a tablet; the rest are desktops. */
export const VIEWPORT_GROUPS = ['phones', 'tablets', 'desktops'];
export const VIEWPORTS = VIEWPORT_LIST.map((v) => ({
  ...v,
  group: /phone/i.test(v.name) ? 'phones' : v.touch ? 'tablets' : 'desktops',
}));


// Mirrors apps/web/src/lib/appearances.ts's AppearanceId/APPEARANCES by hand — this file is a
// plain Node ESM script (no TS loader), so it can't import a .ts module from apps/web/src.
// harness.html reads `?appearance=` (see its own inline script) to force whichever of these two
// IDs a given navigation should render, independent of whatever's in localStorage.
export const APPEARANCES = [
  { id: 'parchment', label: 'Parchment' },
  { id: 'noticeboard', label: 'Notice Board' },
];

export const ROUTES = [
  { name: 'home', qs: 'route=/&as=ryan' },
  { name: 'home (pending invite)', qs: 'route=/&as=mike' },
  { name: 'campaign (player)', qs: 'route=/c/cm-1&as=ryan' },
  { name: 'campaign (GM)', qs: 'route=/c/cm-1&as=mike' },
  { name: 'campaign (player, active encounter)', qs: 'route=/c/cm-1&as=ryan&encounter=1' },
  { name: 'campaign (GM, active encounter)', qs: 'route=/c/cm-1&as=mike&encounter=1' },
  { name: 'campaign (player, open clocks)', qs: 'route=/c/cm-1&as=ryan&clocks=1' },
  { name: 'campaign (GM, open clocks)', qs: 'route=/c/cm-1&as=mike&clocks=1' },
  { name: 'campaign (archived)', qs: 'route=/c/cm-1&as=ryan&archived=1' },
  { name: 'campaign (GM, signup)', qs: 'route=/c/cm-1&as=mike&phase=signup' },
  { name: 'campaign (player, party creation)', qs: 'route=/c/cm-1&as=ryan&phase=partycreation' },
  /* 0.65.0 phase gating: before play the GM's Start playing waits on ready heroes and Drama and
     Rapport are hidden; the sheet's play actions are disabled with the shared hint; the Party page
     is read-only during Signup. Each state renders different controls, so each is measured. */
  { name: 'campaign (GM, party creation)', qs: 'route=/c/cm-1&as=mike&phase=partycreation' },
  /* Replacement Hero: the GM's open/cancel control on a Dead Hero's card, the player's prompt, and the
     creation screen reached with a Hero already on the membership, outside Party Creation. */
  { name: 'campaign (GM, replacement offer)', qs: 'route=/c/cm-1&as=mike&phase=playing&replacement=offer' },
  { name: 'campaign (GM, replacement open)', qs: 'route=/c/cm-1&as=mike&phase=playing&replacement=open' },
  { name: 'campaign (player, replacement open)', qs: 'route=/c/cm-1&as=ryan&phase=playing&replacement=open' },
  { name: 'create character (replacement)', qs: 'route=/c/cm-1/create-character&as=ryan&phase=playing&replacement=open' },
  { name: 'character sheet', qs: 'route=/c/cm-1/sheet&as=ryan' },
  { name: 'character sheet (archived)', qs: 'route=/c/cm-1/sheet&as=ryan&archived=1' },
  { name: 'character sheet (party creation)', qs: 'route=/c/cm-1/sheet&as=ryan&phase=partycreation' },
  /* The printable sheet: filled (every section populated, see harness.tsx's ?printdemo) and blank.
     `route` carries its own query string, so the `?blank=1` is percent-encoded. */
  { name: 'print sheet', qs: 'route=/c/cm-1/sheet/print&as=ryan&printdemo=1' },
  { name: 'print sheet (blank)', qs: 'route=%2Fc%2Fcm-1%2Fsheet%2Fprint%3Fblank%3D1&as=ryan' },
  /* The printable GM Reference: the GM sees it, a player gets the "GM only" message. */
  { name: 'print GM reference (GM)', qs: 'route=/c/cm-1/gm-reference/print&as=mike' },
  { name: 'print GM reference (player)', qs: 'route=/c/cm-1/gm-reference/print&as=ryan' },
  { name: 'combat (no active encounter)', qs: 'route=/c/cm-1/combat&as=ryan' },
  { name: 'combat (active encounter, player)', qs: 'route=/c/cm-1/combat&as=ryan&encounter=1' },
  { name: 'combat (active encounter, GM)', qs: 'route=/c/cm-1/combat&as=mike&encounter=1' },
  { name: 'combat (incoming Strain, player)', qs: 'route=/c/cm-1/combat&as=ryan&encounter=1&offer=1' },
  { name: 'adventure prep (empty, GM)', qs: 'route=/c/cm-1/adventure&as=mike' },
  { name: 'adventure prep (populated, GM)', qs: 'route=/c/cm-1/adventure&as=mike&adventures=1' },
  /* The three rows actually in production when the owner reported a blank Adventure Prep page on
     every load — see harness.tsx's ?adventures=live. Both campaigns holding them sat in
     PartyCreation, hence the phase. */
  { name: 'adventure prep (live data, GM)', qs: 'route=/c/cm-1/adventure&as=mike&adventures=live&phase=partycreation' },
  { name: 'creating the world (empty)', qs: 'route=/c/cm-1/world&as=ryan' },
  { name: 'creating the world (populated)', qs: 'route=/c/cm-1/world&as=ryan&world=1' },
  { name: 'safety tools', qs: 'route=/c/cm-1/safety&as=ryan' },
  { name: 'party (player)', qs: 'route=/c/cm-1/party&as=ryan' },
  { name: 'party (GM)', qs: 'route=/c/cm-1/party&as=mike' },
  { name: 'party (player, signup)', qs: 'route=/c/cm-1/party&as=ryan&phase=signup' },
  { name: 'create character', qs: 'route=/c/cm-3/create-character&as=dax' },
  { name: 'content admin', qs: 'route=/admin&as=mike' },
  /* 0.51.0 made every admin view a real address (`/admin/:view/:id?`), which is also what lets
     these panes be measured at all seven viewports: before it, only the opening nav was
     reachable without clicking, so the list pane, the detail form and the tool views had no
     coverage in either pass. The click-gated states (the two destructive confirms, Duplicate, the
     discard-changes guard) live in interaction-smoke.mjs instead. */
  { name: 'content admin (collection list)', qs: 'route=/admin/moves&as=mike' },
  { name: 'content admin (record open)', qs: 'route=/admin/moves/m-defiant&as=mike' },
  /* The enemy stat-block editor (slice 7 of the V0.6 revision) is the widest form in the panel. */
  { name: 'content admin (enemy stat block)', qs: 'route=/admin/enemies/en-goblin&as=mike' },
  { name: 'content admin (settings)', qs: 'route=/admin/settings&as=mike' },
  { name: 'content admin (history)', qs: 'route=/admin/history&as=mike' },
  { name: 'content admin (validation)', qs: 'route=/admin/validation&as=mike' },
  /* Debug mode's toggle and the Dice math table (revised V0.6 slice 9) — the table is the widest
     thing in the panel, inside its own horizontal scroller. */
  { name: 'content admin (debug)', qs: 'route=/admin/debug&as=mike' },
  { name: 'login (signed out)', qs: 'route=/&anon=1' },
];

/**
 * Starts the same no-server, seed-fixture Vite harness both scripts render
 * through, and returns the resolved base URL plus a close() to tear it down.
 */
/** `port` 0 lets the OS pick; the visual check (scripts/visual/) passes a fixed one. */
export async function startHarnessServer({ port = 0 } = {}) {
  const server = await createServer({
    // fileURLToPath, not `new URL(...).pathname`: the latter keeps the leading slash of the
    // drive letter on Windows (`/M:/...`), which Vite then re-prefixes into `M:\M:\...`.
    root: fileURLToPath(new URL('..', import.meta.url)),
    // Port 0 lets the OS pick, so this never collides with a dev server. The
    // resolved URL is read back below rather than assumed — apps/web/vite.config.ts
    // pins 5173, and its value wins the config merge.
    server: { port, strictPort: port !== 0 },
    logLevel: 'error',
    // The harness never reaches Supabase, but supabaseClient.ts throws at import
    // time if these are unset, which would blank the page before anything renders.
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:59999/stub'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(process.env.VITE_SUPABASE_ANON_KEY || 'stub-anon-key'),
    },
  });
  await server.listen();
  const origin = server.resolvedUrls?.local?.[0];
  if (!origin) {
    await server.close();
    throw new Error('Vite did not report a local URL — the dev server failed to start.');
  }
  const base = `${origin.replace(/\/$/, '')}/harness.html`;
  return { base, close: () => server.close() };
}
