/**
 * Static file server for the performance runner. Gzips text the way the production host does, so
 * the network throttle charges for the bytes a real visitor downloads, and answers /api/* with 503
 * so the pages see "server unreachable" exactly as they do in the dev harness. An unknown path gets
 * the nearest index.html above it (a single-page app's fallback).
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};
const COMPRESSIBLE = /^(text\/|application\/(json|manifest)|image\/svg)/;

const isFile = (f) => stat(f).then((s) => s.isFile(), () => false);

async function resolveFile(root, pathname) {
  const direct = path.join(root, pathname);
  if (await isFile(direct)) return direct;
  if (await isFile(path.join(direct, 'index.html'))) return path.join(direct, 'index.html');
  for (let dir = path.dirname(direct); dir.startsWith(root); dir = path.dirname(dir)) {
    if (await isFile(path.join(dir, 'index.html'))) return path.join(dir, 'index.html');
    if (dir === root) break;
  }
  return null;
}

/** Serves `dir` on a free local port. Returns { url, close }. */
export async function serveDir(dir) {
  const root = path.resolve(dir);
  const gzipped = new Map();
  const server = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname.startsWith('/api/')) return res.writeHead(503).end();
    const file = await resolveFile(root, decodeURIComponent(pathname));
    if (!file || !file.startsWith(root)) return res.writeHead(404).end();
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    const headers = { 'content-type': type, 'cache-control': 'no-store' };
    let body = await readFile(file);
    if (COMPRESSIBLE.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      if (!gzipped.has(file)) gzipped.set(file, gzipSync(body));
      body = gzipped.get(file);
      headers['content-encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
