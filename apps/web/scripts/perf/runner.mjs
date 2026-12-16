/**
 * Performance runner: loads each scenario in Chromium under a slow-phone profile, records load
 * metrics and how long each scripted interaction takes, repeats, and reports medians.
 *
 * Given two targets (a base build and a head build) it interleaves their runs on the same machine
 * and reports the difference with a Mann-Whitney U p-value, so a change is called out only when it
 * is larger than the run-to-run noise. A CI runner's absolute numbers drift from day to day; the
 * difference between two builds measured side by side does not.
 *
 * Metrics, all from the browser's own performance APIs:
 * - FCP, LCP: first and largest contentful paint (ms after navigation start).
 * - TBT: total blocking time, the sum of each long task's time over 50 ms after FCP, until the
 *   page has had no long task for a second.
 * - CLS: layout shift during load.
 * - JS kB: script bytes transferred (gzip), what the network throttle charges for.
 * - "<step>: interaction": the longest Event Timing entry the step produced, the same measure INP
 *   uses. 0 means every event finished under 16 ms, the API's floor.
 * - "<step>: ready": time from starting the step until its `ready` selector is in the page, for
 *   steps whose result arrives after the event (a lazy chunk, a fetch).
 */
import { chromium } from 'playwright';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

/* Lighthouse's default mobile profile (Moto G Power screen, 4x CPU slowdown, "slow 4G"), with the
   adjustment Lighthouse itself applies when throttling through DevTools rather than simulating:
   RTT x3.75 and throughput x0.9. */
export const PROFILE = {
  context: { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true },
  cpuSlowdown: 4,
  network: { offline: false, latency: 562.5, downloadThroughput: (1474.56 * 1024) / 8, uploadThroughput: (607.5 * 1024) / 8 },
};

/* Runs in the page before any of its own scripts. */
function collector() {
  const p = (window.__perf = { lcp: 0, cls: 0, longTasks: [], events: [] });
  const watch = (type, fn, opts) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({ type, buffered: true, ...opts });
    } catch {
      /* entry type not supported */
    }
  };
  watch('largest-contentful-paint', (e) => { p.lcp = e.startTime; });
  watch('layout-shift', (e) => { if (!e.hadRecentInput) p.cls += e.value; });
  watch('longtask', (e) => { p.longTasks.push([e.startTime, e.duration]); });
  watch('event', (e) => { if (e.interactionId) p.events.push([e.interactionId, e.duration]); }, { durationThreshold: 16 });
}

/** Waits until the page has gone a second without a long task (at most 15 s). */
async function settle(page) {
  await page
    .waitForFunction(() => {
      const last = window.__perf.longTasks.at(-1);
      return performance.now() - (last ? last[0] + last[1] : 0) > 1000;
    }, null, { polling: 250, timeout: 15000 })
    .catch(() => {});
}

async function runOnce(browser, target, scenario, tracePath) {
  const context = await browser.newContext(PROFILE.context);
  try {
    await context.addInitScript(collector);
    if (scenario.init) await context.addInitScript(scenario.init.fn, scenario.init.arg);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', PROFILE.network);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: PROFILE.cpuSlowdown });
    if (tracePath) await browser.startTracing(page, { path: tracePath, screenshots: true });

    await page.goto(target.url + scenario.path, { waitUntil: 'load', timeout: 120000 });
    await page.locator(scenario.ready).first().waitFor({ state: 'visible', timeout: 60000 });
    // A page that keeps retrying a blocked host never goes network-idle; that's no reason to fail.
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    await settle(page);
    const m = await page.evaluate(() => {
      const p = window.__perf;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const tbt = p.longTasks.filter(([s]) => s >= fcp).reduce((t, [, d]) => t + Math.max(0, d - 50), 0);
      const js = performance
        .getEntriesByType('resource')
        .filter((r) => /\.m?js(\?|$)/.test(r.name))
        .reduce((t, r) => t + r.transferSize, 0);
      return { fcp, lcp: p.lcp, tbt, cls: p.cls, jsKB: js / 1024 };
    });

    for (const step of scenario.steps ?? []) {
      const seen = await page.evaluate(() => window.__perf.events.length);
      const t0 = await page.evaluate(() => performance.now());
      await step.act(page);
      if (step.ready) {
        const at = await page.waitForFunction((sel) => document.querySelector(sel) && performance.now(), step.ready, {
          polling: 'raf',
          timeout: 30000,
        });
        m[`${step.name}: ready`] = (await at.jsonValue()) - t0;
      }
      await settle(page); // Event Timing entries arrive after the next paint
      m[`${step.name}: interaction`] = await page.evaluate((n) => {
        const worst = new Map();
        for (const [id, d] of window.__perf.events.slice(n)) worst.set(id, Math.max(worst.get(id) ?? 0, d));
        return Math.max(0, ...worst.values());
      }, seen);
    }
    return m;
  } finally {
    // Also on failure: a trace left recording makes every later run's startTracing throw.
    if (tracePath) await browser.stopTracing().catch(() => {});
    await context.close();
  }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};

/* Standard normal CDF for z >= 0 (Abramowitz & Stegun 26.2.17). */
function normCdf(z) {
  const t = 1 / (1 + 0.2316419 * z);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return 1 - 0.3989422804 * Math.exp((-z * z) / 2) * poly;
}

/** Two-sided Mann-Whitney U test, normal approximation with continuity correction. */
export function mannWhitneyP(a, b) {
  const all = [...a.map((v) => [v, 0]), ...b.map((v) => [v, 1])].sort((x, y) => x[0] - y[0]);
  let rankSumA = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j + 1 < all.length && all[j + 1][0] === all[i][0]) j++;
    for (let k = i; k <= j; k++) if (all[k][1] === 0) rankSumA += (i + j) / 2 + 1;
    i = j + 1;
  }
  const u = rankSumA - (a.length * (a.length + 1)) / 2;
  const sigma = Math.sqrt((a.length * b.length * (a.length + b.length + 1)) / 12);
  if (!sigma) return 1;
  const z = Math.max(0, Math.abs(u - (a.length * b.length) / 2) - 0.5) / sigma;
  return Math.min(1, 2 * (1 - normCdf(z)));
}

const fmt = (key, v) => (key === 'cls' ? v.toFixed(3) : key === 'jsKB' ? v.toFixed(1) : String(Math.round(v)));
const LABEL = { fcp: 'FCP (ms)', lcp: 'LCP (ms)', tbt: 'TBT (ms)', cls: 'CLS', jsKB: 'JS transferred (kB)' };
const label = (key) => LABEL[key] ?? `${key} (ms)`;
/* Differences this small are rounding, whatever the p-value says. */
const floor = (key) => (key === 'cls' ? 0.005 : key === 'jsKB' ? 0.5 : 2);

function report(results, targets, runs) {
  const ab = targets.length === 2;
  const lines = [
    `Each scenario ran ${runs} times per build in Chromium with a 4x CPU slowdown and Lighthouse's slow-4G throttle, ` +
      (ab ? `alternating ${targets[0].name} and ${targets[1].name}. A change is marked when p < 0.05.` : 'and the table shows the median.'),
    '',
  ];
  for (const [scenario, byTarget] of Object.entries(results)) {
    lines.push(`### ${scenario}`, '');
    const keys = Object.keys(byTarget[targets.at(-1).name] ?? byTarget[targets[0].name] ?? {});
    if (ab) {
      lines.push(`| Metric | ${targets[0].name} | ${targets[1].name} | Change | p |`, '|---|---:|---:|---:|---:|');
    } else {
      lines.push('| Metric | Median | Min | Max |', '|---|---:|---:|---:|');
    }
    for (const key of keys) {
      const a = byTarget[targets[0].name]?.[key] ?? [];
      if (!ab) {
        lines.push(`| ${label(key)} | ${fmt(key, median(a))} | ${fmt(key, Math.min(...a))} | ${fmt(key, Math.max(...a))} |`);
        continue;
      }
      const b = byTarget[targets[1].name]?.[key] ?? [];
      if (!a.length || !b.length) continue;
      const [ma, mb] = [median(a), median(b)];
      const p = mannWhitneyP(a, b);
      const pct = ma ? ` (${mb >= ma ? '+' : ''}${(((mb - ma) / ma) * 100).toFixed(1)}%)` : '';
      const marked = p < 0.05 && Math.abs(mb - ma) >= floor(key);
      const change = `${mb >= ma ? '+' : ''}${fmt(key, mb - ma)}${pct}${marked ? (mb > ma ? ' **worse**' : ' **better**') : ''}`;
      lines.push(`| ${label(key)} | ${fmt(key, ma)} | ${fmt(key, mb)} | ${change} | ${p.toFixed(2)} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * targets: [{ name, url }] (one, or two to compare). scenarios: [{ name, path, ready, steps?, init? }].
 * Writes results.json and report.md to outDir, and the report to the GitHub job summary when set.
 */
export async function runSuite({ title, targets, scenarios, runs, outDir }) {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    // Nothing outside this machine: no third-party request can add noise, or traffic.
    args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const results = {};
  const failures = [];
  // PERF_BUDGET_MIN stops starting new rounds once that many minutes have passed, so a slow
  // runner still produces a report (with fewer runs) instead of hitting the job's timeout.
  const deadline = Date.now() + (Number(process.env.PERF_BUDGET_MIN) || Infinity) * 60000;
  let rounds = 0;
  for (let i = 0; i < runs && Date.now() < deadline; i++, rounds++) {
    for (const scenario of scenarios) {
      for (const target of i % 2 ? [...targets].reverse() : targets) {
        const trace =
          i === 0 && process.env.PERF_TRACE && target === targets.at(-1)
            ? path.join(outDir, `${scenario.name.replace(/\W+/g, '-')}.trace.json`)
            : null;
        const started = Date.now();
        const tag = `run ${i + 1}/${runs} ${target.name} / ${scenario.name}`;
        try {
          const m = await runOnce(browser, target, scenario, trace);
          const slot = ((results[scenario.name] ??= {})[target.name] ??= {});
          for (const [k, v] of Object.entries(m)) (slot[k] ??= []).push(v);
          console.log(`${tag}: ok in ${((Date.now() - started) / 1000).toFixed(1)} s`);
        } catch (err) {
          const message = String(err.message).split('\n')[0];
          failures.push(`${target.name} / ${scenario.name}: ${message}`);
          console.log(`${tag}: FAILED in ${((Date.now() - started) / 1000).toFixed(1)} s: ${message}`);
        }
      }
    }
  }
  await browser.close();

  const body = [`## ${title}`, '', report(results, targets, rounds)];
  if (failures.length) body.push('Failed runs:', '', ...failures.map((f) => `- ${f}`), '');
  const md = body.join('\n');
  writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ targets, runs: rounds, profile: PROFILE, results, failures }, null, 2));
  writeFileSync(path.join(outDir, 'report.md'), md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  console.log(md);
  // A scenario with no successful run at all is a broken test, not a slow page.
  const empty = scenarios.filter((s) => !results[s.name]).map((s) => s.name);
  return { results, failures, empty };
}
