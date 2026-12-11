/**
 * Rendered contrast smoke test (0.87.0, issues #232 and #233).
 *
 * `scripts/check-contrast.mjs` (repo root) checks that the muted text *tokens* reach 4.5:1 over the
 * surfaces they are meant for. It cannot see a token used on the wrong surface (panel ink on
 * Notice Board's dark page background, #232), text coloured with a non-text token (`--ink-32`),
 * or an `opacity` that fades text below the line (#233). This pass renders every harness route
 * in each appearance and measures what is actually on screen: every element that directly holds
 * text, and every empty input's placeholder, against the background it is composited over.
 *
 * Fails below 4.5:1, or 3:1 for large text (24px, or 18.66px bold), per WCAG 2.1 AA. Disabled
 * controls are exempt (WCAG 1.4.3). A background image (the ground texture, a gradient) is
 * measured as its element's background colour, falling back to the page's `--ground`.
 *
 * Run: npm run test:contrast -w @asohav/web
 * Filters (substring, case-insensitive): CONTRAST_APPEARANCE=notice CONTRAST_ROUTE=party
 */
import process from 'node:process';
import { ROUTES as ALL_ROUTES, APPEARANCES as ALL_APPEARANCES, startHarnessServer, launchBrowser } from './harnessConfig.mjs';

const match = (value, filter) => !filter || value.toLowerCase().includes(filter.toLowerCase());
const APPEARANCES = ALL_APPEARANCES.filter((a) => match(a.id, process.env.CONTRAST_APPEARANCE) || match(a.label, process.env.CONTRAST_APPEARANCE));
const ROUTES = ALL_ROUTES.filter((r) => match(r.name, process.env.CONTRAST_ROUTE));
// One phone and one desktop width: colour does not change with layout, but what is rendered can
// (a collapsed section, a drawer, a desktop-only column).
const WIDTHS = [
  { name: '390 phone', width: 390, height: 844, touch: true },
  { name: '1280 desktop', width: 1280, height: 900, touch: false },
];

/** Runs in the page. Returns one entry per failing element. */
function measure() {
  const parse = (s) => {
    const m = s && s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p[3] ?? 1];
  };
  const fromHex = (h) => {
    const m = h.trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16), 1] : parse(h);
  };
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const blend = (top, bottom) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
  };
  const ground = fromHex(getComputedStyle(document.documentElement).getPropertyValue('--ground')) || [255, 255, 255, 1];
  const backgroundOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 1) break;
      }
    }
    let bg = ground;
    for (let i = layers.length - 1; i >= 0; i--) bg = blend(layers[i], bg);
    return bg;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  };
  const describe = (el) => {
    const cls = [...el.classList].map((c) => c.replace(/^_?([A-Za-z]+)-module__([A-Za-z0-9]+)__.*$/, '$1.$2')).join(' ');
    return `${el.tagName.toLowerCase()}${cls ? ` (${cls})` : ''}`;
  };
  const failures = [];
  const check = (el, colour, text, kind) => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    if (el.closest('[disabled], [aria-disabled="true"], [aria-hidden="true"]')) return;
    const c = parse(colour);
    if (!c) return;
    const bg = backgroundOf(el);
    const fg = blend([c[0], c[1], c[2], c[3] * opacityOf(el)], bg);
    const r = ratio(fg, bg);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (Number(cs.fontWeight) >= 700 && size >= 18.66);
    const need = large ? 3 : 4.5;
    if (r < need) failures.push({ kind, el: describe(el), text: text.slice(0, 60), ratio: Math.round(r * 100) / 100, need });
  };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent.trim();
    const el = n.parentElement;
    if (!text || !el || seen.has(el) || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    seen.add(el);
    check(el, getComputedStyle(el).color, text, 'text');
  }
  for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (el.value) continue;
    check(el, getComputedStyle(el, '::placeholder').color, el.getAttribute('placeholder'), 'placeholder');
  }
  // A control's own value is not a text node the walker sees: a select shows its chosen option's
  // label, an input or textarea its typed value. 0.90.0 found a World card's Place type select
  // drawing light page ink on the light card in Notice Board, which none of the checks above saw.
  for (const el of document.querySelectorAll('select')) {
    const label = el.selectedOptions[0]?.textContent?.trim();
    if (label) check(el, getComputedStyle(el).color, label, 'value');
  }
  for (const el of document.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], input[type="email"], input[type="search"], textarea')) {
    if (el.value) check(el, getComputedStyle(el).color, el.value, 'value');
  }
  return failures;
}

const { base, close } = await startHarnessServer();
const browser = await launchBrowser();
const failures = [];
let checked = 0;
try {
  for (const appearance of APPEARANCES) {
    for (const vp of WIDTHS) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.touch, isMobile: vp.touch });
      const page = await context.newPage();
      for (const route of ROUTES) {
        await page.goto(`${base}?${route.qs}&appearance=${appearance.id}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);
        checked += 1;
        for (const f of await page.evaluate(measure)) failures.push({ appearance: appearance.label, viewport: vp.name, route: route.name, ...f });
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  await close();
}

// One line per distinct element, colour problem and appearance, listing how many screens it is on.
const grouped = new Map();
for (const f of failures) {
  const key = `${f.appearance} | ${f.kind} | ${f.el} | ${f.ratio}`;
  const g = grouped.get(key) ?? { ...f, screens: new Set() };
  g.screens.add(`${f.route} @ ${f.viewport}`);
  grouped.set(key, g);
}
const rows = [...grouped.values()].sort((a, b) => a.ratio - b.ratio);
for (const g of rows) {
  console.error(`✗ ${g.appearance}: ${g.el}${g.kind === 'placeholder' ? ' placeholder' : ''} ${g.ratio}:1 (needs ${g.need}) "${g.text}" on ${g.screens.size} screen(s), e.g. ${[...g.screens][0]}`);
}
console.log(`contrast-smoke: ${checked} screens checked, ${rows.length} failing element(s).`);
process.exit(rows.length ? 1 : 0);
