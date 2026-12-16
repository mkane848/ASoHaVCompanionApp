/**
 * Production build of the screenshot harness (harness.html) into apps/web/dist-perf/.
 *
 * The harness renders the real pages against seed fixtures with no server, which is what makes
 * them measurable in CI. The smoke tests serve it from the Vite dev server; timing a dev server
 * would measure unbundled, unminified React in development mode, so this builds it the way
 * `npm run build` builds the app: same vite.config.ts, same chunking, React in production mode.
 * The one difference from the shipped app is that the harness entry also carries the seed fixtures,
 * so its first-load JS is larger than the real entry's. Compare builds with each other, not with
 * production's absolute numbers.
 *
 * Run: npm run build:perf -w @asohav/web   (after npm run build -w @asohav/shared)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const webRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

await build({
  root: webRoot,
  configFile: path.join(webRoot, 'vite.config.ts'),
  logLevel: 'warn',
  build: {
    outDir: path.join(webRoot, 'dist-perf'),
    emptyOutDir: true,
    rolldownOptions: { input: path.join(webRoot, 'harness.html') },
  },
});
