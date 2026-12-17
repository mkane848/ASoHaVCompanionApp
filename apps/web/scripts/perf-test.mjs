/**
 * Performance test: every page of the app, loaded and clicked through under a slow-phone
 * profile, with medians over several runs (scripts/perf/runner.mjs says what is measured).
 *
 * Run: npm run build -w @asohav/shared && npm run build:perf -w @asohav/web && npm run perf -w @asohav/web
 * Compare two builds: npm run perf -w @asohav/web -- --base <other dist-perf> [--head <dist-perf>]
 *   CI does this on every PR (.github/workflows/perf.yml): main's build against the PR's.
 * Env: PERF_RUNS (default 7), PERF_SCENARIO (substring filter), PERF_OUT (default .perf/),
 *      PERF_TRACE=1 saves a Chrome trace of the first head run of each scenario (open it in
 *      DevTools' Performance panel to see where the time goes).
 */
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runSuite } from './perf/runner.mjs';
import { serveDir } from './perf/serve.mjs';

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIALOG = '[role="dialog"]';
const at = (qs) => `/harness.html?${qs}`;
// Accessible names are stable where class hashes are not (same as interaction-smoke.mjs).
const press = (name) => (p) => p.getByRole('button', { name }).first().click();
const escape = (p) => p.keyboard.press('Escape');

/* Selectors come from interaction-smoke.mjs, whose states CI already proves open. */
const SCENARIOS = [
  { name: 'Home', path: at('route=/&as=ryan'), ready: 'h1' },
  {
    name: 'Character sheet (player)',
    path: at('route=/c/cm-1/sheet&as=ryan'),
    ready: 'h1',
    steps: [
      { name: 'Open Moves drawer', act: press('Moves'), ready: DIALOG },
      { name: 'Close drawer', act: escape },
      { name: 'Fold all panels', act: press('Fold all') },
      { name: 'Expand all panels', act: press('Expand all') },
    ],
  },
  {
    name: 'Campaign (GM, open clocks)',
    path: at('route=/c/cm-1&as=mike&clocks=1'),
    ready: 'h1',
    steps: [
      { name: 'Open a player sheet peek', act: (p) => p.getByRole('button', { name: /^View sheet/ }).first().click(), ready: DIALOG },
      { name: 'Close peek', act: escape },
    ],
  },
  {
    name: 'Combat (GM, active encounter)',
    path: at('route=/c/cm-1/combat&as=mike&encounter=1'),
    ready: 'h1',
    steps: [
      { name: 'Open Add participant', act: press('Add participant'), ready: DIALOG },
      { name: 'Close dialog', act: escape },
    ],
  },
  {
    name: 'Adventure Prep (GM, populated)',
    path: at('route=/c/cm-1/adventure&as=mike&adventures=1'),
    ready: 'h1',
    steps: [
      { name: 'Open New NPC (lazy form)', act: press('New NPC…'), ready: DIALOG },
      { name: 'Close form', act: escape },
    ],
  },
  {
    name: 'Content Admin (record open)',
    path: at('route=/admin/moves/m-defiant&as=mike'),
    ready: '#field-Name',
    // Each keystroke is its own interaction; the step reports the slowest, as INP would.
    steps: [{ name: 'Type in Name', act: (p) => p.locator('#field-Name').pressSequentially(' edited', { delay: 80 }) }],
  },
  /* The remaining page areas, load only unless noted, so every route in App.tsx has a number. */
  { name: 'Sign in (signed out)', path: at('route=/&anon=1'), ready: 'h1' },
  {
    name: 'Create character',
    path: at('route=/c/cm-3/create-character&as=dax'),
    ready: 'h1',
    steps: [
      {
        name: 'Pick a Virtue array',
        act: (p) => p.getByRole('radiogroup', { name: 'Virtue array' }).getByRole('radio').nth(1).click(),
      },
    ],
  },
  { name: 'Creating the World (populated)', path: at('route=/c/cm-1/world&as=ryan&world=1'), ready: 'h1' },
  { name: 'Party (player)', path: at('route=/c/cm-1/party&as=ryan'), ready: 'h1' },
  { name: 'Safety Tools', path: at('route=/c/cm-1/safety&as=ryan'), ready: 'h1' },
  { name: 'Print sheet', path: at('route=/c/cm-1/sheet/print&as=ryan&printdemo=1'), ready: 'h1' },
  { name: 'Print GM reference', path: at('route=/c/cm-1/gm-reference/print&as=mike'), ready: 'h1' },
];

const { values } = parseArgs({ options: { base: { type: 'string' }, head: { type: 'string' } } });
const filter = (process.env.PERF_SCENARIO ?? '').toLowerCase();
const scenarios = SCENARIOS.filter((s) => s.name.toLowerCase().includes(filter));
const dirs = [...(values.base ? [['base', values.base]] : []), ['head', values.head ?? path.join(webRoot, 'dist-perf')]];
const servers = await Promise.all(dirs.map(([, dir]) => serveDir(dir)));

try {
  const { failures, empty } = await runSuite({
    title: 'ASoHaV performance',
    targets: dirs.map(([name], i) => ({ name, url: servers[i].url })),
    scenarios,
    runs: Number(process.env.PERF_RUNS ?? 7),
    outDir: path.resolve(process.env.PERF_OUT ?? path.join(webRoot, '.perf')),
  });
  if (empty.length) {
    console.error(`No successful run for: ${empty.join(', ')}`);
    process.exitCode = 1;
  } else if (failures.length) {
    console.warn(`${failures.length} run(s) failed; the medians use the rest.`);
  }
} finally {
  await Promise.all(servers.map((s) => s.close()));
}
