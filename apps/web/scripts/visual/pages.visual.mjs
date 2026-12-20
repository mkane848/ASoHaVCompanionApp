// One screenshot per page area, in each appearance, on a phone and a desktop (the two projects in
// playwright.config.mjs). The routes and seed data are the responsive smoke test's own
// (harnessConfig.mjs), so a new fixture shows up here the same way it does there.
import { expect, test } from '@playwright/test';
import { APPEARANCES, ROUTES } from '../harnessConfig.mjs';

// A page area each, the states that differ most in what they draw. Every name must be in ROUTES.
const PAGES = [
  'home',
  'campaign (player)',
  'campaign (GM, active encounter)',
  'campaign (GM, open clocks)',
  'character sheet',
  'print sheet',
  'print GM reference (GM)',
  'combat (active encounter, GM)',
  'combat (incoming Strain, player)',
  'adventure prep (populated, GM)',
  'creating the world (populated)',
  'safety tools',
  'party (GM)',
  'create character',
  'content admin (record open)',
  'content admin (enemy stat block)',
];

// Pages that show a time ("2 days ago") would change from day to day; the clock is held here.
const NOW = new Date('2026-12-01T17:00:00Z');
// CI splits the work by appearance, one per responsive-matrix leg (ci.yml).
const only = (process.env.VISUAL_APPEARANCE || '').toLowerCase();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

for (const appearance of APPEARANCES.filter((a) => !only || a.id === only)) {
  test.describe(appearance.label, () => {
    for (const name of PAGES) {
      test(name, async ({ page }) => {
        const route = ROUTES.find((r) => r.name === name);
        expect(route, `harnessConfig.mjs has no route named "${name}"`).toBeTruthy();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.clock.setFixedTime(NOW);
        await page.goto(`/harness.html?${route.qs}&appearance=${appearance.id}`);
        // A page that keeps retrying the stub Supabase address never goes network-idle.
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot([appearance.id, `${slug(name)}.png`], { fullPage: true });
        expect(errors, 'uncaught errors in the page').toEqual([]);
      });
    }
  });
}
