// Makes a game's sounds from the descriptions in sound/sounds.json, with two models that run on this Mac.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, renameSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATS, finisher, readWav } from './finish.js';

const TOOLS = fileURLToPath(new URL('../../tools/audio', import.meta.url));
const PYTHON = { effect: 'effects/bin/python', music: 'ace/.venv/bin/python' };
const SCRIPT = { effect: 'effects.py', music: 'music.py' };
const TAKE = ['kind', 'text', 'seconds', 'bpm', 'key'];
const FINISH = ['loop', 'overlap', 'one', 'lead', 'longest', 'speed', 'echo', 'under', 'volume'];
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
const pick = (from, keys) => Object.fromEntries(keys.filter(k => from[k] !== undefined).map(k => [k, from[k]]));

function python(kind, script, args, onLine = () => {}) {
  const bin = join(TOOLS, PYTHON[kind]);
  if (!existsSync(bin)) throw new Error(`the ${kind} model is not on this Mac (${bin})`);
  // The models are on disk already. They may not look for updates or report anything.
  const env = { ...process.env, HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_TELEMETRY: '1', TOKENIZERS_PARALLELISM: 'false', ACESTEP_LM_BACKEND: 'mlx' };
  return new Promise((ok, no) => {
    const child = spawn(bin, ['-I', fileURLToPath(new URL(script, import.meta.url)), ...args], { cwd: join(TOOLS, kind === 'music' ? 'ace' : '.'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    let tail = '', rest = '';
    child.stderr.on('data', d => { tail = (tail + d).slice(-3000); });
    child.stdout.on('data', d => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      for (const l of lines) if (l.startsWith('STUDIO {')) onLine(JSON.parse(l.slice(7))); else tail = `${tail}${l}\n`.slice(-3000);
    });
    child.on('error', no);
    child.on('close', code => (code ? no(new Error(`${script} failed:\n${tail}`)) : ok()));
  });
}
const models = {
  async generate(kind, jobs, onDone) {
    const folder = await mkdtemp(join(tmpdir(), 'studio-sound-'));
    try {
      await writeFile(join(folder, 'jobs.json'), JSON.stringify(jobs));
      await python(kind, SCRIPT[kind], [TOOLS, join(folder, 'jobs.json')], onDone);
    } finally { await rm(folder, { recursive: true, force: true }); }
  },
  draw: (out, files) => python('music', 'look.py', [out, ...files]),
};

// One entry with variants: 3 becomes three files, each with its own seed. A list of seeds picks the takes one by one.
export function plan(sounds, names = []) {
  const list = [], unknownName = names.find(n => !Object.hasOwn(sounds, n));
  if (unknownName) throw new Error(`there is no "${unknownName}" in sounds.json`);
  for (const [name, entry] of Object.entries(sounds)) {
    if (!/^[a-z][a-z-]*$/.test(name)) throw new Error(`"${name}": use small letters and dashes only, numbers come from variants`);
    const unknown = Object.keys(entry).filter(k => ![...TAKE, ...FINISH, 'seed', 'variants', 'tells'].includes(k));
    if (unknown.length) throw new Error(`${name}: unknown setting ${unknown.join(', ')}`);
    if (!PYTHON[entry.kind]) throw new Error(`${name}: kind must be effect or music`);
    if (!entry.text || !(entry.seconds > 0)) throw new Error(`${name}: needs a text and seconds`);
    const count = entry.variants ?? 1, { seed = 1 } = entry;
    if (Array.isArray(seed) && seed.length !== count) throw new Error(`${name}: ${count} variant(s) but ${seed.length} seeds`);
    const bed = entry.under && (Object.hasOwn(sounds, entry.under) ? sounds[entry.under] : {});
    if (entry.under && (!bed.text || bed.variants || bed.under)) throw new Error(`${name}: under must name another sound that has one file and no under itself`);
    if (names.length && !names.includes(name)) continue;
    for (let i = 0; i < count; i++) list.push({ name, file: count > 1 ? `${name}${i + 1}` : name, entry, seed: Array.isArray(seed) ? seed[i] : seed + i });
  }
  return list;
}

export async function soundList(folder) {
  // A list without a format is from before there was a choice.
  const { format = 'ps1', ...sounds } = JSON.parse(await readFile(join(folder, 'sound', 'sounds.json'), 'utf8'));
  if (!Object.hasOwn(FORMATS, format)) throw new Error(`format must be ${Object.keys(FORMATS).join(' or ')}`);
  return { format, sounds };
}

// takes: try this many seeds of the named sounds and draw them, without changing the game.
export async function makeSounds(folder, { names = [], takes = 0, log = console.log, generate = models.generate, draw = models.draw } = {}) {
  const { format, sounds } = await soundList(folder);
  const { finish, inspect, wav } = finisher(FORMATS[format]);
  if (takes && !names.length) throw new Error('--takes needs the name of a sound');
  let list = plan(sounds, names);
  if (takes) list = names.flatMap(name => Array.from({ length: takes }, (_, i) => ({ name, entry: sounds[name], file: `${name}-seed${i + 1}`, seed: i + 1 })));

  const work = join(folder, '.studio', 'sound'), madeFile = join(folder, 'sound', 'made.json');
  const targets = takes ? [join(work, 'takes')] : ['project', 'board'].map(d => join(folder, d, 'sounds'));
  for (const d of [join(work, 'raw'), join(work, 'look'), ...targets]) await mkdir(d, { recursive: true });
  const made = JSON.parse(await readFile(madeFile, 'utf8').catch(() => '{}'));
  for (const s of list) {
    const raw = (name, entry, seed) => { const take = { ...pick(entry, TAKE), seed }; return { file: s.file, take, out: join(work, 'raw', `${name}-${hash(take)}.wav`) }; };
    const own = raw(s.name, s.entry, s.seed), bed = s.entry.under && raw(s.entry.under, sounds[s.entry.under], sounds[s.entry.under].seed ?? 1);
    s.raw = own.out;
    s.bed = bed?.out;
    s.id = hash([own.take, pick(s.entry, FINISH), ...(bed ? [bed.take] : []), ...(format === 'ps1' ? [] : [format])]);
    s.jobs = bed ? [own, { ...bed, file: s.entry.under }] : [own];
    // Raw takes are not in git. Without them, a finished sound that still fits its description is kept as it is.
    s.keep = !takes && s.jobs.some(j => !existsSync(j.out)) && made[s.file] === s.id && targets.every(d => existsSync(join(d, `${s.file}.wav`)));
  }

  // One model at a time: each needs several GB, and gives them back when its process ends.
  for (const kind of Object.keys(PYTHON)) {
    const jobs = list.filter(s => !s.keep).flatMap(s => s.jobs).filter(j => j.take.kind === kind && !existsSync(j.out));
    const missing = [...new Map(jobs.map(j => [j.out, j])).values()];
    if (!missing.length) continue;
    log(`making ${missing.length} ${kind === 'music' ? 'piece(s) of music' : 'effect(s)'}`);
    // Every take counts as soon as it is finished, so nothing is lost when a run is stopped halfway.
    await generate(kind, missing.map(j => ({ ...j.take, out: `${j.out}.part` })), done => {
      const job = missing.find(j => `${j.out}.part` === done.out);
      renameSync(done.out, job.out);
      log(`  ${job.file}: ${done.took} s`);
    });
  }

  let bad = 0;
  const changed = new Set();
  for (const s of list) {
    const settings = pick(s.entry, FINISH), path = join(targets[0], `${s.file}.wav`);
    const samples = s.keep ? readWav(await readFile(path)).samples : finish(readWav(await readFile(s.raw)), settings, s.bed && readWav(await readFile(s.bed)));
    const { seconds, peak, loudness, problems } = inspect(samples, { ...settings, key: s.entry.key });
    if (problems.length) bad++;
    log(`${problems.length ? '✗' : '✓'} ${s.file}: ${seconds.toFixed(1)} s, loudness ${loudness.toFixed(0)} dB, peak ${peak.toFixed(2)}${problems.length ? `, ${problems.join(', ')}` : ''}`);
    if (!s.keep && (takes || !problems.length)) { // A sound with a problem never replaces the one in the game.
      const data = wav(samples, settings);
      // An unchanged file stays untouched, so Godot does not import it again and the designer's verdict on it stays.
      for (const d of targets) {
        const old = await readFile(join(d, `${s.file}.wav`)).catch(() => null);
        if (!old?.equals(data)) { await writeFile(join(d, `${s.file}.wav`), data); changed.add(s.name); }
      }
      if (!takes) made[s.file] = s.id;
    }
  }

  if (!takes) {
    // Files this command made for an entry that is gone, or for a variant too many.
    const wanted = new Set(plan(sounds).map(s => s.file));
    for (const file of Object.keys(made).filter(f => !wanted.has(f))) {
      for (const d of targets) for (const end of ['.wav', '.wav.import']) await rm(join(d, file + end), { force: true });
      delete made[file];
      log(`removed ${file}`);
    }
    await writeFile(madeFile, `${JSON.stringify(Object.fromEntries(Object.entries(made).sort()), null, 2)}\n`);
  }
  const queue = [...changed];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const picture = join(work, 'look', `${takes ? `${name}-takes` : name}.png`);
      await draw(picture, list.filter(s => s.name === name).map(s => join(targets[0], `${s.file}.wav`)));
      log(`picture: ${picture}`);
    }
  }));
  if (!changed.size) log('nothing changed');
  if (bad) throw new Error(`${bad} sound(s) have a problem`);
}
