// Visual check: screenshots of the harness pages (harness.html, seed fixtures, no server),
// compared with the ones committed in scripts/visual/__screenshots__. The responsive, interaction,
// behaviour and contrast passes check layout and what taps do; this catches a page that still
// passes all of those but looks different. See docs/operations.md "Visual check".
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const PORT = 4174;
const CI = Boolean(process.env.CI);
const webRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  testDir: '.',
  // Not *.spec.mjs: Vitest would collect that name as one of its own tests.
  testMatch: '*.visual.mjs',
  // Committed screenshots are all made on CI's Linux runner, so no OS suffix in their names.
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  outputDir: `${webRoot}/.visual/results`,
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 60_000,
  reporter: CI
    ? [['list'], ['github'], ['html', { open: 'never', outputFolder: `${webRoot}/.visual/report` }]]
    : [['list']],
  // On CI a missing screenshot is a failure, not a new baseline; the update-screenshots label
  // makes them (.github/workflows/update-screenshots.yml).
  updateSnapshots: CI ? 'none' : 'missing',
  expect: {
    // Anti-aliasing varies by a few pixels between runs; a real change moves far more.
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.001,
      animations: 'disabled',
      caret: 'hide',
      stylePath: `${webRoot}/scripts/visual/screenshot.css`,
    },
  },
  use: {
    baseURL: `http://localhost:${PORT}`,
    browserName: 'chromium',
    locale: 'en-US',
    timezoneId: 'America/New_York',
    trace: 'retain-on-failure',
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      // Nothing outside this machine; the harness needs nothing from it.
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
  },
  // One phone and one desktop from harnessConfig.mjs's list.
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `node scripts/visual/serve.mjs ${PORT}`,
    cwd: webRoot,
    url: `http://localhost:${PORT}/harness.html`,
    reuseExistingServer: !CI,
  },
});
