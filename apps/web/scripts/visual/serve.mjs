// The visual check's web server: the harness's Vite dev server (harnessConfig.mjs) on a fixed
// port, so playwright.config.mjs can wait for it and point baseURL at it.
import { startHarnessServer } from '../harnessConfig.mjs';

const { base } = await startHarnessServer({ port: Number(process.argv[2] || 4174) });
console.log(`Harness at ${base}`);
