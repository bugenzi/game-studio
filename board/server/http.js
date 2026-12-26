import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer as createHttpServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { BoardError, isFileName, isSlug } from './store.js';

// A page on another site can reach a local port. The Host check stops DNS rebinding, and the
// custom header on writes stops cross-site forms: a browser won't send it without asking us first.
const HOST = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;
const WRITE_HEADER = 'x-game-studio';
const MAX_JSON = 256 * 1024;
const MAX_UPLOAD = 13 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.ico': 'image/x-icon',
};
// Changes with every start, so an open page can tell that it is out of date.
const STARTED = Date.now().toString(36);
const BASE = { 'x-board': STARTED, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'cache-control': 'no-store' };
const BOARD_CSP = "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'";
// Godot's web export needs inline script, WebAssembly and blob workers. It still can't reach another site.
const GAME_CSP = "default-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval' blob: data:; connect-src 'self' blob: data:; frame-ancestors 'self'";

const send = (res, status, headers, body) => { res.writeHead(status, { ...BASE, 'content-security-policy': BOARD_CSP, ...headers }); res.end(body); };
const json = (res, value, status = 200, headers = {}) => send(res, status, { 'content-type': TYPES['.json'], ...headers }, JSON.stringify(value));

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new BoardError(413, 'that is too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function readJsonBody(req) {
  const text = (await readBody(req, MAX_JSON)).toString('utf8');
  try { return JSON.parse(text); } catch { throw new BoardError(400, 'that is not valid JSON'); }
}

async function serveFile(req, res, root, path, csp = BOARD_CSP, more = {}) {
  if (path.includes('\0') || path.includes('\\') || path.split('/').includes('..')) throw new BoardError(403, 'path not allowed');
  const file = join(root, path);
  if (!file.startsWith(root + sep)) throw new BoardError(403, 'path not allowed');
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new BoardError(404, 'not found');
  const headers = { ...BASE, 'content-security-policy': csp, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', ...more };
  // Safari only plays audio from a server that answers range requests.
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  if (range) {
    const start = Number(range[1]);
    const end = Math.min(range[2] ? Number(range[2]) : info.size - 1, info.size - 1);
    if (start > end) { res.writeHead(416, { ...headers, 'content-range': `bytes */${info.size}` }); return res.end(); }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${info.size}`, 'content-length': end - start + 1 });
    return createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  }
  res.writeHead(200, { ...headers, 'content-length': info.size });
  return createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

export function createServer({ store, gamesDir, webDir }) {
  async function api(req, res, parts) {
    const [slug, kind, id] = parts;
    const write = req.method !== 'GET';
    if (write && req.headers[WRITE_HEADER] !== '1') throw new BoardError(403, 'writes must come from the board');
    if (!slug) {
      if (!write) return json(res, await store.list());
      if (req.method === 'POST') return json(res, { slug: await store.create((await readJsonBody(req)).title, 'designer') }, 201);
    } else if (!kind && !write) {
      const body = JSON.stringify(await store.game(slug));
      const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
      if (req.headers['if-none-match'] === etag) return send(res, 304, { etag });
      return send(res, 200, { 'content-type': TYPES['.json'], etag }, body);
    } else if (kind === 'tuning' && !write) {
      return json(res, await store.tuning(slug));
    } else if (kind === 'cards' && id && req.method === 'PUT') {
      return json(res, await store.update(slug, id, await readJsonBody(req), 'designer'));
    } else if (kind === 'layout' && req.method === 'PUT') {
      const { key, ...spot } = await readJsonBody(req);
      return json(res, await store.place(slug, key, spot));
    } else if (kind === 'stickies' && req.method === 'POST') {
      return json(res, await store.sticky(slug, await readJsonBody(req), 'designer'));
    } else if (kind === 'photos' && !id && req.method === 'POST') {
      const name = decodeURIComponent(String(req.headers['x-file-name'] ?? 'photo'));
      return json(res, { name: await store.addPhoto(slug, name, await readBody(req, MAX_UPLOAD), 'designer') }, 201);
    } else if (kind === 'photos' && id && req.method === 'DELETE') {
      await store.removePhoto(slug, id, 'designer');
      return json(res, { ok: true });
    }
    throw new BoardError(404, 'not found');
  }

  async function handle(req, res) {
    if (!HOST.test(req.headers.host ?? '')) throw new BoardError(403, 'open the board on localhost');
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { throw new BoardError(400, 'bad address'); }
    if (path === '/healthz') return send(res, 200, { 'content-type': 'text/plain' }, 'ok');
    const parts = path.split('/').filter(Boolean);
    if (parts[0] === 'api' && parts[1] === 'games') return api(req, res, parts.slice(2));
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new BoardError(405, 'not allowed');
    if (parts[0] === 'media') {
      const [, slug, kind, name] = parts;
      if (!isSlug(slug) || !['photos', 'shots', 'sounds'].includes(kind) || !isFileName(name)) throw new BoardError(404, 'not found');
      // The address carries the file's time, so a new version has a new address and this one can be kept.
      return serveFile(req, res, join(gamesDir, slug, 'board', kind), name, BOARD_CSP, req.url.includes('?v=') ? { 'cache-control': 'private, max-age=31536000, immutable' } : {});
    }
    if (parts[0] === 'play') {
      const [, slug, ...rest] = parts;
      if (!isSlug(slug)) throw new BoardError(404, 'not found');
      if (!rest.length && !path.endsWith('/')) return send(res, 302, { location: `/play/${slug}/` });
      return serveFile(req, res, join(gamesDir, slug, 'builds', 'web'), rest.join('/') || 'index.html', GAME_CSP);
    }
    return serveFile(req, res, webDir, path === '/' || !extname(path) ? 'index.html' : path.slice(1));
  }

  return createHttpServer((req, res) => {
    handle(req, res).catch(e => {
      if (!(e instanceof BoardError)) console.error(e);
      if (res.headersSent) return res.destroy();
      json(res, { error: e instanceof BoardError ? e.message : 'something broke on the board', ...(e.extra ?? {}) }, e.status ?? 500);
    });
  });
}
