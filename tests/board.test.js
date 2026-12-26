import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile, mkdir, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from '../board/server/http.js';
import { createStore } from '../board/server/store.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const W = { 'x-game-studio': '1' };
let dir, store, server, base;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'studio-'));
  store = createStore(dir);
  server = createServer({ store, gamesDir: dir, webDir: fileURLToPath(new URL('../board/web', import.meta.url)) });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); server.closeAllConnections(); });

const raw = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
  const r = request({ host: '127.0.0.1', port: server.address().port, path, method, headers }, res => { let t = ''; res.on('data', d => { t += d; }); res.on('end', () => ok({ status: res.statusCode, text: t, headers: res.headers })); });
  r.on('error', no); r.end(body);
});

test('Claude can propose a card but never approve it', async () => {
  const slug = await store.create('Approval Game', 'designer');
  const c = await store.update(slug, 'loop', { rev: 1, body: 'run, jump', status: 'review' }, 'claude');
  assert.equal(c.status, 'review');
  await assert.rejects(store.update(slug, 'loop', { rev: c.rev, status: 'approved' }, 'claude'), { status: 403 });
  assert.equal((await store.update(slug, 'loop', { rev: c.rev, status: 'approved' }, 'designer')).status, 'approved');
});

test('changing an approved card takes the approval back', async () => {
  const slug = await store.create('Reopen', 'designer');
  const a = await store.update(slug, 'loop', { rev: 1, body: 'one', status: 'approved' }, 'designer');
  const noted = await store.update(slug, 'loop', { rev: a.rev, note: 'nice' }, 'claude');
  assert.equal(noted.status, 'approved');
  assert.equal((await store.update(slug, 'loop', { rev: noted.rev, body: 'two' }, 'claude')).status, 'review');
});

test('an old revision is refused, and parallel writes cannot both win', async () => {
  const slug = await store.create('Race', 'designer');
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => store.update(slug, 'story', { rev: 1, body: `v${i}` }, i % 2 ? 'claude' : 'designer')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  for (const r of results.filter(x => x.status === 'rejected')) assert.equal(r.reason.status, 409);
});

test('a build is outdated once a card it was made from changes', async () => {
  const slug = await store.create('Outdated', 'designer');
  const cards = Object.fromEntries((await store.game(slug)).cards.map(c => [c.id, c.contentRev]));
  await mkdir(join(dir, slug, 'builds'), { recursive: true });
  await writeFile(join(dir, slug, 'builds', 'build.json'), JSON.stringify({ at: 'x', cards }));
  assert.deepEqual((await store.game(slug)).build.outdated, []);
  const noted = await store.update(slug, 'world', { rev: 1, note: 'hm' }, 'designer');
  assert.deepEqual((await store.game(slug)).build.outdated, []);
  await store.update(slug, 'world', { rev: noted.rev, body: 'now a desert' }, 'designer');
  assert.deepEqual((await store.game(slug)).build.outdated, ['world']);
});

test('a verdict belongs to one version of a file', async () => {
  const slug = await store.create('Verdict', 'designer');
  const file = join(dir, slug, 'board', 'sounds', 'jump.wav');
  await writeFile(file, 'x');
  const c = await store.update(slug, 'sound', { rev: 1, verdict: { kind: 'sounds', name: 'jump.wav', ok: true } }, 'designer');
  assert.equal(c.verdicts['sounds/jump.wav'].v, (await store.game(slug)).sounds[0].v);
  await utimes(file, 1, 1);
  assert.notEqual(c.verdicts['sounds/jump.wav'].v, (await store.game(slug)).sounds[0].v);
  await assert.rejects(store.update(slug, 'sound', { rev: c.rev, verdict: { kind: 'sounds', name: 'jump.wav', ok: true } }, 'claude'), { status: 403 });
});

test('settings are checked and served to the running game', async () => {
  const slug = await store.create('Settings', 'designer');
  const f = { key: 'speed', label: 'Speed', min: 1, max: 9, step: 0.5, value: 4 };
  await store.update(slug, 'settings', { rev: 1, fields: [f] }, 'claude');
  assert.deepEqual(await (await fetch(`${base}/api/games/${slug}/tuning`)).json(), { speed: 4 });
  await assert.rejects(store.update(slug, 'settings', { rev: 2, fields: [{ ...f, value: 99 }] }, 'designer'), { status: 400 });
  await assert.rejects(store.update(slug, 'settings', { rev: 2, fields: [{ ...f, value: '4' }] }, 'designer'), { status: 400 });
  // Claude can change the range or other sliders, but not a value the designer picked.
  const other = { ...f, key: 'other_speed' };
  await store.update(slug, 'settings', { rev: 2, fields: [{ ...f, value: f.min }, other] }, 'designer');
  const kept = await store.update(slug, 'settings', { rev: 3, fields: [{ ...f, value: f.max }, { ...other, value: other.max }] }, 'claude');
  assert.deepEqual(kept.fields.map(x => x.value), [f.min, f.max]);
});

test('photos: real images only, by content and not by name', async () => {
  const slug = await store.create('Photos', 'designer');
  const post = (body, name) => fetch(`${base}/api/games/${slug}/photos`, { method: 'POST', body, headers: { ...W, 'x-file-name': name } });
  const good = await post(PNG, encodeURIComponent('../../Mój Zámek.png'));
  assert.equal(good.status, 201);
  const { name } = await good.json();
  assert.match(name, /^[a-z0-9-]+\.png$/);
  const back = await fetch(`${base}/media/${slug}/photos/${name}`);
  assert.equal(back.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await back.arrayBuffer()), PNG);
  assert.equal((await post('<script>alert(1)</script>', 'x.png')).status, 415);
});

test('other sites and other hosts cannot use the board', async () => {
  assert.equal((await raw('/api/games', { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await raw('/api/games', { method: 'POST', body: '{"title":"x"}' })).status, 403);
  assert.equal((await raw('/', {})).status, 200);
});

test('paths cannot leave the game folder', async () => {
  const slug = await store.create('Paths', 'designer');
  await mkdir(join(dir, slug, 'builds', 'web'), { recursive: true });
  await writeFile(join(dir, slug, 'builds', 'web', 'index.html'), 'hi');
  assert.equal((await raw(`/play/${slug}/`)).text, 'hi');
  for (const p of [`/play/${slug}/%2e%2e/%2e%2e/game.json`, `/play/${slug}/..%2f..%2fgame.json`, `/media/${slug}/photos/..%2f..%2f..%2fgame.json`, `/media/${slug}/cards/loop.json`, '/api/games/..%2f..', '/..%2fserver/store.js']) {
    const res = await raw(p);
    assert.ok(res.status >= 400, `${p} gave ${res.status}`);
  }
});

test('the page asks again without a reload, and an unchanged game costs nothing', async () => {
  const slug = await store.create('Etag', 'designer');
  const first = await fetch(`${base}/api/games/${slug}`);
  const etag = first.headers.get('etag');
  assert.equal((await fetch(`${base}/api/games/${slug}`, { headers: { 'if-none-match': etag } })).status, 304);
  await store.update(slug, 'idea', { rev: 1, body: 'a cat' }, 'designer');
  assert.equal((await fetch(`${base}/api/games/${slug}`, { headers: { 'if-none-match': etag } })).status, 200);
});

test('audio can be played in part, which Safari needs', async () => {
  const slug = await store.create('Range', 'designer');
  await writeFile(join(dir, slug, 'board', 'sounds', 'a.wav'), '0123456789');
  const res = await fetch(`${base}/media/${slug}/sounds/a.wav`, { headers: { range: 'bytes=2-4' } });
  assert.equal(res.status, 206);
  assert.equal(await res.text(), '234');
});

test('sticky notes and positions are kept, and bad ones refused', async () => {
  const slug = await store.create('Canvas', 'designer');
  const post = (path, body, method = 'POST') => fetch(`${base}/api/games/${slug}/${path}`, { method, headers: W, body: JSON.stringify(body) });
  const note = await (await post('stickies', { text: 'add a tram', x: 10.4, y: -20 })).json();
  assert.equal(note.by, 'designer');
  assert.equal((await post('stickies', { id: note.id, x: 99, y: 5 })).status, 200);
  assert.equal((await post('layout', { key: 'card:loop', x: 5, y: 6 }, 'PUT')).status, 200);
  const g = await store.game(slug);
  assert.deepEqual([g.stickies[0].text, g.stickies[0].x, g.layout['card:loop']], ['add a tram', 99, { x: 5, y: 6 }]);
  assert.equal((await post('layout', { key: '__proto__', x: 1, y: 1 }, 'PUT')).status, 400);
  assert.equal((await post('stickies', { text: 'x', x: 'left', y: 0 })).status, 400);
  assert.equal((await post('stickies', { id: note.id, remove: true })).status, 200);
  assert.equal((await store.game(slug)).stickies.length, 0);
});

test('a game made before a card existed shows it empty, and it can be filled', async () => {
  const slug = await store.create('Older Game', 'designer');
  await rm(join(dir, slug, 'board', 'cards', 'level.json'));
  assert.equal((await store.game(slug)).cards.find(c => c.id === 'level').status, 'empty');
  assert.equal((await store.update(slug, 'level', { rev: 1, body: 'a bridge', status: 'review' }, 'claude')).status, 'review');
  await assert.rejects(store.update(slug, 'level', { rev: 2, status: 'approved' }, 'claude'), { status: 403 });
  await assert.rejects(store.update('no-such-game', 'level', { rev: 1, body: 'x' }, 'claude'), { status: 404 });
});
