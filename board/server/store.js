// Every game is a folder. A card is one JSON file in `<game>/board/cards`, so the designer (through
// the browser) and Claude (through `bin/studio`) edit the same thing. A card has a revision number:
// a write that names an old one is refused, so neither can silently overwrite the other.
import { randomBytes } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, rename, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CARDS, STATUSES } from './cards.js';

export class BoardError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/;
const FILE = /^[a-z0-9][a-z0-9._-]{0,80}$/i;
const ACTORS = ['designer', 'claude'];
const MAX_TEXT = 20_000;
const MAX_IMAGE = 12 * 1024 * 1024;
const STALE_LOCK_MS = 10_000;
// A build is outdated when one of these cards changed after it was made. Sliders reach a running game directly.
export const BUILT_FROM = ['story', 'loop', 'controls', 'style', 'world', 'characters'];

const need = (ok, status, message, extra) => { if (!ok) throw new BoardError(status, message, extra); };
export const isSlug = slug => typeof slug === 'string' && SLUG.test(slug);
export const isFileName = name => typeof name === 'string' && FILE.test(name) && !name.includes('..');

function imageType(buf) {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 6 && /^GIF8[79]a/.test(buf.toString('latin1', 0, 6))) return 'gif';
  return null;
}

export function createStore(root) {
  const dir = (slug, ...rest) => { need(isSlug(slug), 400, 'bad game name'); return join(root, slug, ...rest); };
  const cardFile = (slug, id) => {
    need(CARDS.some(c => c.id === id), 404, `no card "${id}"`);
    return dir(slug, 'board', 'cards', `${id}.json`);
  };

  async function readJson(file) {
    let text;
    try { text = await readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
    try { return JSON.parse(text); } catch { throw new BoardError(500, `${file} is not valid JSON`); }
  }
  async function writeJson(file, value) {
    const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`);
    await rename(tmp, file);
  }

  // The board runs in a container and `studio` on the Mac, so the lock is a folder both can see.
  async function locked(slug, work) {
    const lock = dir(slug, 'board', '.lock');
    for (let tries = 0; ; tries++) {
      try { await mkdir(lock); break; } catch (e) {
        need(e.code === 'EEXIST', 404, `no game "${slug}"`);
        const age = Date.now() - ((await stat(lock).catch(() => null))?.mtimeMs ?? Date.now());
        if (age > STALE_LOCK_MS) await rmdir(lock).catch(() => {});
        need(tries < 100, 503, 'the board is busy, try again');
        await new Promise(r => setTimeout(r, 30));
      }
    }
    try { return await work(); } finally { await rmdir(lock).catch(() => {}); }
  }

  const log = (slug, by, card, what, text = '') => appendFile(dir(slug, 'board', 'events.jsonl'),
    `${JSON.stringify({ at: new Date().toISOString(), by, card, what, ...(text ? { text } : {}) })}\n`);

  async function events(slug) {
    const text = await readFile(dir(slug, 'board', 'events.jsonl'), 'utf8').catch(() => '');
    return text.split('\n').filter(Boolean).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
  }

  const blank = (c, by, now) => ({ id: c.id, title: c.title, status: 'empty', body: '', fields: [], notes: [], verdicts: {}, rev: 1, contentRev: 1, updatedBy: by, updatedAt: now });

  // A game that is older than a card starts with that card empty.
  async function stored(slug, id) {
    const saved = await readJson(cardFile(slug, id));
    if (saved) return saved;
    const meta = await readJson(dir(slug, 'game.json'));
    need(meta, 404, `no game "${slug}"`);
    return blank(CARDS.find(c => c.id === id), 'claude', meta.createdAt);
  }

  async function card(slug, id) {
    const saved = await stored(slug, id);
    const def = CARDS.find(c => c.id === id);
    return { ...saved, ...def, title: saved.title || def.title };
  }

  async function listFiles(path, pattern) {
    const names = await readdir(path).catch(() => []);
    const found = await Promise.all(names.filter(n => pattern.test(n) && isFileName(n)).sort()
      .map(async name => ({ name, v: Math.round((await stat(join(path, name))).mtimeMs) })));
    return found;
  }

  async function game(slug) {
    const meta = await readJson(dir(slug, 'game.json'));
    need(meta, 404, `no game "${slug}"`);
    const [cards, photos, shots, sounds, builds, report, all, layout, stickies, now] = await Promise.all([
      Promise.all(CARDS.map(c => card(slug, c.id))),
      listFiles(dir(slug, 'board', 'photos'), /\.(png|jpg|webp|gif)$/),
      listFiles(dir(slug, 'board', 'shots'), /\.(png|jpg|webp)$/),
      listFiles(dir(slug, 'board', 'sounds'), /\.(wav|ogg|mp3)$/),
      readJson(dir(slug, 'builds', 'build.json')).catch(() => null),
      readJson(dir(slug, 'board', 'report.json')).catch(() => null),
      events(slug),
      readJson(dir(slug, 'board', 'layout.json')),
      readJson(dir(slug, 'board', 'stickies.json')),
      readJson(dir(slug, 'board', 'now.json')),
    ]);
    const outdated = builds ? cards.filter(c => BUILT_FROM.includes(c.id) && (builds.cards?.[c.id] ?? 0) !== c.contentRev).map(c => c.id) : [];
    return { slug, ...meta, cards, photos, shots, sounds, build: builds && { ...builds, outdated }, report, layout: layout ?? {}, stickies: stickies ?? [], now, events: all.slice(-40).reverse() };
  }

  return {
    async list() {
      const names = (await readdir(root, { withFileTypes: true })).filter(e => e.isDirectory() && isSlug(e.name));
      const metas = await Promise.all(names.map(async e => ({ slug: e.name, meta: await readJson(join(root, e.name, 'game.json')).catch(() => null) })));
      return metas.filter(m => m.meta).map(m => ({ slug: m.slug, ...m.meta })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async create(title, by) {
      need(typeof title === 'string' && title.trim() && title.length <= 60, 400, 'a game needs a name of up to 60 characters');
      need(ACTORS.includes(by), 400, 'unknown actor');
      const slug = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      need(isSlug(slug), 400, 'use at least one letter or number in the name');
      try { await mkdir(dir(slug)); } catch (e) { need(e.code !== 'EEXIST', 409, `there is already a game "${slug}"`); throw e; }
      for (const sub of ['cards', 'photos', 'shots', 'sounds']) await mkdir(dir(slug, 'board', sub), { recursive: true });
      const now = new Date().toISOString();
      for (const c of CARDS) {
        await writeJson(cardFile(slug, c.id), blank(c, by, now));
      }
      await log(slug, by, 'idea', 'created the game');
      await writeJson(dir(slug, 'game.json'), { title: title.trim(), createdAt: now });
      return slug;
    },

    game, card, events,

    // change: { rev, body?, title?, fields?, status?, note? }
    async update(slug, id, change, by) {
      need(ACTORS.includes(by), 400, 'unknown actor');
      need(change && typeof change === 'object' && !Array.isArray(change), 400, 'bad change');
      return locked(slug, async () => {
        const file = cardFile(slug, id);
        const old = await stored(slug, id);
        need(change.rev === old.rev, 409, 'this card changed while you were editing it', { rev: old.rev });
        const next = { ...old, notes: [...old.notes], verdicts: { ...old.verdicts }, rev: old.rev + 1, updatedBy: by, updatedAt: new Date().toISOString() };
        const said = [];
        if (change.body !== undefined) {
          need(typeof change.body === 'string' && change.body.length <= MAX_TEXT, 400, 'text is too long');
          if (change.body !== old.body) { next.body = change.body; said.push(['edited', '']); }
        }
        if (change.title !== undefined) {
          need(typeof change.title === 'string' && change.title.trim() && change.title.length <= 80, 400, 'bad title');
          next.title = change.title.trim();
        }
        if (change.fields !== undefined) {
          // A value the designer picked on the slider stays, whatever Claude writes later.
          const was = key => old.fields.find(o => o.key === key);
          next.fields = parseFields(change.fields).map(f => {
            const picked = was(f.key)?.picked;
            if (by === 'designer') return picked || (was(f.key) && was(f.key).value !== f.value) ? { ...f, picked: true } : f;
            return picked ? { ...f, value: Math.min(f.max, Math.max(f.min, was(f.key).value)), picked } : f;
          });
          const moved = next.fields.filter(f => old.fields.find(o => o.key === f.key)?.value !== f.value);
          if (moved.length) said.push(['set', moved.map(f => `${f.label} = ${f.value}`).join(', ')]);
        }
        const contentChanged = said.length > 0;
        if (contentChanged) next.contentRev = old.contentRev + 1;
        if (change.verdict !== undefined) {
          const { kind, name, ok } = change.verdict ?? {};
          need(by === 'designer', 403, 'only the designer can judge a picture or a sound');
          need(['shots', 'sounds'].includes(kind) && isFileName(name) && typeof ok === 'boolean', 400, 'bad verdict');
          const info = await stat(dir(slug, 'board', kind, name)).catch(() => null);
          need(info, 404, `no file "${name}"`);
          // The file's time is kept, so a new version of the file needs a new verdict.
          next.verdicts[`${kind}/${name}`] = { ok, v: Math.round(info.mtimeMs) };
          said.push([ok ? 'liked' : 'rejected', name]);
        }
        if (change.note !== undefined) {
          need(typeof change.note === 'string' && change.note.trim() && change.note.length <= 4000, 400, 'a note needs some text');
          next.notes.push({ by, text: change.note.trim(), at: next.updatedAt });
          said.push(['noted', change.note.trim()]);
        }
        if (change.status !== undefined) {
          need(STATUSES.includes(change.status), 400, 'unknown status');
          // The whole point of the board: Claude proposes, the designer decides.
          need(change.status !== 'approved' || by === 'designer', 403, 'only the designer can approve a card');
          next.status = change.status;
          if (change.status !== old.status) said.push([change.status === 'review' ? 'asked for a decision' : change.status === 'changes' ? 'asked for changes' : change.status, '']);
        } else if (contentChanged) {
          // New content means an earlier approval no longer covers what is on the card.
          if (old.status === 'approved' && id !== 'settings') next.status = by === 'claude' ? 'review' : 'draft';
          if (old.status === 'empty') next.status = 'draft';
        }
        await writeJson(file, next);
        for (const [what, text] of said) await log(slug, by, id, what, text);
        return card(slug, id);
      });
    },

    async addPhoto(slug, name, bytes, by) {
      need(await readJson(dir(slug, 'game.json')), 404, `no game "${slug}"`);
      need(bytes.length <= MAX_IMAGE, 413, 'photos can be up to 12 MB');
      const type = imageType(bytes);
      need(type, 415, 'use a PNG, JPG, WebP or GIF photo');
      const base = String(name).toLowerCase().replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'photo';
      const file = `${base}-${randomBytes(3).toString('hex')}.${type}`;
      await writeFile(dir(slug, 'board', 'photos', file), bytes);
      await log(slug, by, 'idea', 'added a photo', file);
      return file;
    },

    async removePhoto(slug, name, by) {
      need(isFileName(name), 400, 'bad file name');
      await unlink(dir(slug, 'board', 'photos', name)).catch(e => { need(e.code !== 'ENOENT', 404, 'no such photo'); throw e; });
      await log(slug, by, 'idea', 'removed a photo', name);
    },

    // Where things lie on the canvas: { "card:loop": { x, y }, "photo:a.png": { x, y } }.
    async place(slug, key, spot) {
      need(typeof key === 'string' && /^(card|photo|shot):[a-z0-9][a-z0-9._-]{0,80}$/i.test(key), 400, 'bad item');
      const { x, y } = coordinates(spot);
      return locked(slug, async () => {
        const layout = (await readJson(dir(slug, 'board', 'layout.json'))) ?? {};
        layout[key] = { x, y };
        await writeJson(dir(slug, 'board', 'layout.json'), layout);
        return layout[key];
      });
    },

    // A sticky note. No id makes a new one, `remove` takes it away.
    async sticky(slug, change, by) {
      need(ACTORS.includes(by), 400, 'unknown actor');
      need(change && typeof change === 'object', 400, 'bad note');
      return locked(slug, async () => {
        const file = dir(slug, 'board', 'stickies.json');
        const all = (await readJson(file)) ?? [];
        const old = change.id ? all.find(n => n.id === change.id) : null;
        need(old || !change.id, 404, 'that note is gone');
        if (change.remove) {
          await writeJson(file, all.filter(n => n !== old));
          await log(slug, by, 'canvas', 'removed a sticky note', old.text.slice(0, 200));
          return { ok: true };
        }
        need(change.text === undefined || (typeof change.text === 'string' && change.text.length <= 2000), 400, 'that note is too long');
        need(change.color === undefined || STICKY_COLORS.includes(change.color), 400, 'unknown colour');
        need(old || all.length < 300, 400, 'too many notes');
        const note = old ?? { id: randomBytes(5).toString('hex'), by, text: '', color: by === 'claude' ? 'blue' : 'yellow', at: new Date().toISOString() };
        const said = change.text !== undefined && change.text !== note.text ? change.text : '';
        if (change.text !== undefined) note.text = change.text;
        if (change.color) note.color = change.color;
        if (change.x !== undefined || !old) Object.assign(note, coordinates(change));
        await writeJson(file, old ? all : [...all, note]);
        if (said) await log(slug, by, 'canvas', 'wrote a sticky note', said);
        return note;
      });
    },

    // What Claude is doing right now, for the progress bar.
    async now(slug, { text, done = 0, total = 0 }) {
      need(await readJson(dir(slug, 'game.json')), 404, `no game "${slug}"`);
      need(typeof text === 'string' && text.length <= 200 && Number.isInteger(done) && Number.isInteger(total) && done >= 0 && done <= total, 400, 'bad progress');
      await writeJson(dir(slug, 'board', 'now.json'), { text, done, total, at: new Date().toISOString() });
      if (text) await log(slug, 'claude', 'progress', text);
    },

    // What the game reads while it runs: { key: value }.
    async tuning(slug) {
      const { fields } = await card(slug, 'settings');
      return Object.fromEntries(fields.map(f => [f.key, f.value]));
    },
  };
}

const STICKY_COLORS = ['yellow', 'pink', 'green', 'blue'];
function coordinates(spot) {
  const [x, y] = [spot?.x, spot?.y];
  need([x, y].every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 100_000), 400, 'bad position');
  return { x: Math.round(x), y: Math.round(y) };
}

export function parseFields(fields) {
  need(Array.isArray(fields) && fields.length <= 40, 400, 'bad settings');
  const seen = new Set();
  return fields.map(f => {
    need(f && /^[a-z][a-z0-9_]{0,40}$/.test(f.key) && !seen.has(f.key), 400, 'each setting needs its own key, like player_speed');
    seen.add(f.key);
    const [min, max, step, value] = [f.min, f.max, f.step, f.value];
    need([min, max, step, value].every(n => typeof n === 'number' && Number.isFinite(n)), 400, `${f.key}: min, max, step and value must be numbers`);
    need(min < max && step > 0 && value >= min && value <= max, 400, `${f.key}: value must be between ${min} and ${max}`);
    const label = typeof f.label === 'string' && f.label.trim() ? f.label.trim().slice(0, 60) : f.key;
    return { key: f.key, label, min, max, step, value, unit: typeof f.unit === 'string' ? f.unit.slice(0, 12) : '' };
  });
}
