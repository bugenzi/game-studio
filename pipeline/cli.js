// The command line that Claude uses. The designer uses the board. Both go through board/server/store.js.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../board/server/store.js';
import { FORMATS, finisher, readWav } from './audio/finish.js';
import { listenBack } from './audio/heard.js';
import { makeSounds, soundList } from './audio/make.js';
import { checkWorld } from './world.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const GAMES = process.env.GAMES_DIR ?? join(ROOT, 'games');
const app = (name, env) => process.env[env] ?? [join(homedir(), 'Applications'), '/Applications'].map(d => join(d, `${name}.app/Contents/MacOS/${name}`)).find(existsSync) ?? `${name}.app not found`;
const BLENDER = app('Blender', 'BLENDER');
const GODOT = app('Godot', 'GODOT');
const store = createStore(GAMES);

function run(command, args, { timeout = 120_000, cwd = ROOT } = {}) {
  return new Promise((ok, no) => {
    const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); out += `\nstopped after ${timeout / 1000} seconds`; }, timeout);
    child.on('error', no);
    child.on('close', code => { clearTimeout(timer); ok({ code, out }); });
  });
}
async function atMost(limit, items, work) {
  const queue = [...items], results = [];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => { while (queue.length) results.push(await work(queue.shift())); }));
  return results;
}
function options(args) {
  const flags = {}, rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) flags[args[i].slice(2)] = args[i + 1] !== undefined && !args[i + 1].startsWith('--') ? args[++i] : true;
    else rest.push(args[i]);
  }
  return { flags, rest };
}
const text = async value => (value === '-' ? (await readStdin()) : value.startsWith('@') ? await readFile(value.slice(1), 'utf8') : value).trim();
async function readStdin() { let t = ''; for await (const c of process.stdin) t += c; return t; }
const at = (slug, ...rest) => join(GAMES, slug, ...rest);
const files = async (path, pattern) => (await readdir(path).catch(() => [])).filter(n => pattern.test(n)).sort();
// Godot reports script errors in its output and still exits with 0.
const godotErrors = out => [...new Set(out.split('\n').filter(l => /^\s*(SCRIPT ERROR|ERROR|Parse Error|USER ERROR)/.test(l)).map(l => l.trim()))];

async function godot(slug, args, opts) { return run(GODOT, ['--path', at(slug, 'project'), ...args], opts); }
async function prepare(slug) {
  await writeFile(at(slug, 'project', 'tuning.json'), `${JSON.stringify(await store.tuning(slug), null, 2)}\n`);
  const { out } = await godot(slug, ['--headless', '--import']);
  const errors = godotErrors(out);
  if (errors.length) throw new Error(`Godot could not import the project:\n${errors.slice(0, 12).join('\n')}`);
}
// "win" plays the game. "walking/moves" plays in the test room of a part.
async function bot(slug, bot, extra = [], headless = true, timeout = 90_000) {
  const [name, part] = bot.split('/').reverse();
  const { out } = await godot(slug, [...(part ? [`res://${part}/try.tscn`] : []), ...(headless ? ['--headless', '--fixed-fps', '60'] : []), '--', `--bot=${name}`, ...extra], { timeout });
  const line = out.split('\n').find(l => l.startsWith('STUDIO {'));
  const heard = out.split('\n').find(l => l.startsWith('STUDIO heard ['));
  return { name, result: line ? JSON.parse(line.slice(7)) : null, heard: heard && JSON.parse(heard.slice(13)), errors: godotErrors(out), tail: out.trim().split('\n').slice(-6).join('\n') };
}

const pretty = value => `${JSON.stringify(value, null, 2)}\n`;
const joined = (a, b) => pretty({ ...JSON.parse(a), ...JSON.parse(b) });
const JOIN = {
  'sounds.json': joined, 'made.json': joined,
  'bots.json': (a, b) => pretty([...JSON.parse(a), ...JSON.parse(b)]),
  // Godot's settings: a line that is there gets the new value, any other goes under its [section].
  'project.godot': (text, more) => {
    let section = '';
    for (const line of more.split('\n').filter(Boolean)) {
      if (line.startsWith('[')) { section = line; if (!text.includes(`${section}\n`)) text = `${text.trimEnd()}\n\n${section}\n\n`; continue; }
      const old = text.split('\n').find(l => l.startsWith(line.slice(0, line.indexOf('=') + 1)));
      text = old ? text.replace(old, () => line) : text.replace(`${section}\n\n`, m => `${m}${line}\n`);
    }
    return text;
  },
};

const commands = {
  async doctor() {
    const checks = [['Blender', BLENDER, ['--version']], ['Godot', GODOT, ['--version']], ['Docker', 'docker', ['compose', 'version']], ['Git', 'git', ['--version']]];
    let bad = 0;
    for (const [name, bin, args] of checks) {
      const r = await run(bin, args).catch(e => ({ code: 1, out: e.message }));
      if (r.code) bad++;
      console.log(`${r.code ? '✗' : '✓'} ${name}: ${r.out.trim().split('\n')[0]}`);
    }
    const { out } = await run(GODOT, ['--version']).catch(() => ({ out: '' }));
    const version = /^\d+\.\d+(\.\d+)?\.[a-z]+\d*/.exec(out.trim())?.[0] ?? '?';
    const templates = existsSync(join(homedir(), 'Library/Application Support/Godot/export_templates', version, 'web_nothreads_release.zip'));
    if (!templates) bad++;
    console.log(`${templates ? '✓' : '✗'} Godot's browser export template (${version})`);
    const up = await fetch('http://127.0.0.1:4330/healthz').then(r => r.ok, () => false);
    console.log(`${up ? '✓' : '✗'} Board: ${up ? 'http://localhost:4330' : 'not running, start it with: bin/studio up'}`);
    const sound = ['effects/bin/python', 'ace/.venv/bin/python', 'models/moss-sound-effect', 'models/moss-codec', 'ace/checkpoints'].filter(p => !existsSync(join(ROOT, 'tools/audio', p)));
    console.log(sound.length ? `○ Sound models: not installed, so new sounds can't be made. Everything else works. See docs/setup.md` : '✓ Sound models');
    if (bad) throw new Error(`${bad} thing(s) missing. See docs/setup.md`);
  },
  async up() { const r = await run('docker', ['compose', 'up', '-d', '--build']); if (r.code) throw new Error(r.out); console.log('http://localhost:4330'); },
  async down() { const r = await run('docker', ['compose', 'down']); if (r.code) throw new Error(r.out); console.log('board stopped'); },
  // A new game: the board, an empty project that already runs, and its own repo.
  async new([title]) { const slug = await store.create(title ?? '', 'claude'); await commands.scaffold([slug]); },
  // The same for a game that the designer started on the board.
  async scaffold([slug]) {
    const { title } = await store.game(slug);
    if (existsSync(at(slug, 'project'))) throw new Error('this game already has a project');
    await cp(join(ROOT, 'template'), at(slug), { recursive: true, force: false, filter: from => basename(from) !== 'gitignore' });
    await cp(join(ROOT, 'template', 'gitignore'), at(slug, '.gitignore'));
    const file = at(slug, 'project', 'project.godot');
    await writeFile(file, (await readFile(file, 'utf8')).replace('__TITLE__', title.replace(/["\\]/g, '')));
    await prepare(slug); // Godot writes its own files next to ours, and they belong in the first save
    await commands.save([slug, `Start ${title}`]);
    console.log(`${slug}: ${at(slug)}`);
  },
  // Puts a part into a game. A part has the same folders as a game. Lists and settings that both have are joined.
  async add([slug, part]) {
    await store.game(slug);
    const parts = (await readdir(join(ROOT, 'parts'), { withFileTypes: true })).filter(d => d.isDirectory()).map(d => d.name);
    if (!parts.includes(part)) throw new Error(`choose a part: ${parts.join(', ')}`);
    if (!existsSync(at(slug, 'project'))) throw new Error('this game has no project yet');
    const from = join(ROOT, 'parts', part);
    const all = (await readdir(from, { recursive: true, withFileTypes: true })).filter(f => f.isFile() && f.name !== 'README.md').map(f => relative(from, join(f.parentPath, f.name)));
    const both = all.filter(f => existsSync(at(slug, f))), clash = both.find(f => !JOIN[basename(f)]);
    if (clash) throw new Error(`${slug} already has ${clash}`);
    for (const f of all) {
      await mkdir(dirname(at(slug, f)), { recursive: true });
      if (both.includes(f)) await writeFile(at(slug, f), JOIN[basename(f)](await readFile(at(slug, f), 'utf8'), await readFile(join(from, f), 'utf8')));
      else await cp(join(from, f), at(slug, f));
    }
    if (existsSync(at(slug, 'project', 'sounds'))) await cp(at(slug, 'project', 'sounds'), at(slug, 'board', 'sounds'), { recursive: true, filter: f => !f.endsWith('.import') });
    if ((await files(at(slug, 'art'), /\.py$/)).length) await commands.art([slug]);
    await prepare(slug);
    await commands.save([slug, `Add ${part}`]);
    console.log(`how to use it: parts/${part}/README.md`);
  },
  // Keeps the game as it is now, in the game's own repo. It never leaves this Mac.
  async save([slug, what = 'Save']) {
    await store.game(slug);
    const git = async (...args) => { const r = await run('git', ['-C', at(slug), ...args]); if (r.code) throw new Error(r.out.trim()); return r.out.trim(); };
    // Without its own repo, git would answer for the studio's.
    if (!existsSync(at(slug, '.git'))) await git('init', '-q', '-b', 'main');
    await git('add', '-A');
    if (!(await git('status', '--porcelain'))) { console.log('nothing new to save'); return; }
    await git('commit', '-q', '-m', what);
    console.log(`saved as ${await git('rev-parse', '--short', 'HEAD')}: ${what}`);
  },
  async show([slug]) {
    const g = await store.game(slug);
    for (const c of g.cards) {
      console.log(`\n## ${c.id} [${c.status}] ${c.title}\n${c.body || '(empty)'}`);
      for (const n of c.notes) console.log(`> ${n.by}: ${n.text}`);
      if (c.fields.length) console.log(c.fields.map(f => `- ${f.key} = ${f.value}`).join('\n'));
      const no = Object.entries(c.verdicts ?? {}).filter(([, v]) => !v.ok).map(([k]) => k);
      if (no.length) console.log(`rejected: ${no.join(', ')}`);
    }
    if (g.stickies.length) console.log(`\n## sticky notes\n${g.stickies.map(n => `- ${n.by}: ${n.text}`).join('\n')}`);
    if (g.photos.length) console.log(`\n## photos\n${g.photos.map(p => at(slug, 'board', 'photos', p.name)).join('\n')}`);
  },
  async card([slug, id, ...args]) {
    const { flags } = options(args);
    const change = { rev: (await store.card(slug, id)).rev };
    if (flags.body) change.body = await text(flags.body);
    if (flags.note) change.note = await text(flags.note);
    if (flags.status) change.status = flags.status;
    if (flags.settings) change.fields = JSON.parse(await text(flags.settings));
    const c = await store.update(slug, id, change, 'claude');
    console.log(`${id}: ${c.status}, revision ${c.rev}`);
  },
  async sticky([slug, message, ...args]) {
    const { flags } = options(args);
    console.log((await store.sticky(slug, { text: message, x: Number(flags.x), y: Number(flags.y), color: flags.color }, 'claude')).id);
  },
  async now([slug, message = '', progress = '0/0']) {
    const [done, total] = progress.split('/').map(Number);
    await store.now(slug, { text: message, done, total });
  },
  // What the designer did since Claude last looked.
  async inbox([slug, ...args]) {
    const { flags } = options(args);
    const mark = at(slug, '.studio', 'seen');
    const all = await store.events(slug);
    const seen = Number(await readFile(mark, 'utf8').catch(() => 0));
    const fresh = all.slice(seen).filter(e => e.by === 'designer');
    for (const e of fresh) console.log(`${e.card}: ${e.what}${e.text ? `: ${e.text}` : ''}`);
    if (!fresh.length) console.log('nothing new');
    if (!flags.peek) { await mkdir(at(slug, '.studio'), { recursive: true }); await writeFile(mark, String(all.length)); }
  },
  // Prints one line for each thing the designer does, until stopped.
  async watch([slug]) {
    let seen = (await store.events(slug)).length;
    for (;;) {
      const all = await store.events(slug);
      for (const e of all.slice(seen).filter(x => x.by === 'designer')) console.log(`${e.card}: ${e.what}${e.text ? `: ${e.text}` : ''}`);
      seen = all.length;
      await new Promise(r => setTimeout(r, 1000));
    }
  },
  async art([slug, only]) {
    const names = (await files(at(slug, 'art'), /\.py$/)).filter(n => !only || n === `${only}.py`);
    if (!names.length) throw new Error('no art files');
    const results = await atMost(4, names, async name => {
      const r = await run(BLENDER, ['--background', '--factory-startup', '--python', join(ROOT, 'pipeline/blender/run.py'), '--', at(slug), at(slug, 'art', name)]);
      const models = r.out.split('\n').filter(l => l.startsWith('STUDIO model')).map(l => l.slice(13));
      const ok = r.code === 0 && models.length > 0;
      console.log(ok ? models.map(m => `✓ ${m}`).join('\n') : `✗ ${name}\n${r.out.trim().split('\n').slice(-14).join('\n')}`);
      return ok;
    });
    if (results.includes(false)) throw new Error('some models failed');
  },
  // Makes the sounds in sound/sounds.json that changed. --takes 6 tries six seeds of the named sounds and leaves the game alone.
  async sound([slug, ...args]) {
    const { flags, rest: names } = options(args);
    await makeSounds(at(slug), { names, takes: Number(flags.takes ?? 0) });
  },
  // Plays the game without a person: every bot in bots.json must end the way it says.
  async check([slug]) {
    await prepare(slug);
    const bots = JSON.parse(await readFile(at(slug, 'project', 'bots.json'), 'utf8'));
    const checks = [{ name: 'The project loads', ok: true, detail: '' }];
    const runs = await atMost(4, bots, b => bot(slug, b.bot).then(r => ({ ...r, ...b })));
    for (const b of bots) {
      const r = runs.find(x => x.bot === b.bot);
      const got = r.result?.outcome ?? 'no result';
      const ok = b.expect.includes(got) && !r.errors.length;
      checks.push({ name: b.name, ok, detail: r.errors[0] ?? `${got}${r.result ? ` after ${Math.round(r.result.seconds)} s` : ''}` });
      if (!ok) console.log(`--- ${b.bot}\n${r.errors.slice(0, 5).join('\n') || r.tail}`);
    }
    const problems = [];
    for (const n of await files(at(slug, 'project', 'sounds'), /\.wav$/)) if ((await stat(at(slug, 'project', 'sounds', n))).size < 200) problems.push(n);
    checks.push({ name: 'Sounds have content', ok: !problems.length, detail: problems.join(', ') });
    const old = JSON.parse(await readFile(at(slug, 'board', 'report.json'), 'utf8').catch(() => '{"checks":[]}'));
    const speed = old.checks.find(c => c.name === 'Runs smoothly');
    await saveReport(slug, speed ? [...checks, speed] : checks);
    for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
    if (checks.some(c => !c.ok)) throw new Error('the game is not ready');
  },
  // The same test players again and again, each time with other luck. One run says that something can be won. Many say how
  // hard it is, how long it takes, and whether taking a thing away changes anything.
  async runs([slug, ...args]) {
    const { flags, rest } = options(args);
    if (!rest.length) throw new Error('name at least one test player');
    const times = Number(flags.times ?? 20), seconds = Number(flags.seconds ?? 240);
    if (!(times >= 1 && times <= 500)) throw new Error('--times is a number from 1 to 500');
    await prepare(slug);
    const dir = at(slug, '.studio', 'runs');
    await mkdir(dir, { recursive: true });
    const jobs = rest.flatMap(name => Array.from({ length: times }, (_, i) => ({ name, seed: i + 1 })));
    const all = await atMost(4, jobs, async job => ({ ...job, ...await bot(slug, job.name, [`--seed=${job.seed}`, `--max-seconds=${seconds}`]), name: job.name }));
    const broken = all.filter(r => !r.result || r.errors.length);
    for (const name of rest) {
      const good = all.filter(r => r.name === name && r.result).sort((a, b) => a.seed - b.seed).map(r => ({ seed: r.seed, ...r.result }));
      await writeFile(join(dir, `${name.replace('/', '-')}.json`), `${JSON.stringify(good, null, 1)}\n`);
      for (const line of summary(name, good)) console.log(line);
    }
    if (rest.length > 1) console.log(`\nWith ${times} runs each, a difference under ${Math.round(196 * Math.sqrt(0.5 / times))} points can be luck.`);
    console.log(`Every run: ${dir}`);
    if (broken.length) throw new Error(`${broken.length} of ${all.length} runs broke:\n${broken[0].name}, seed ${broken[0].seed}: ${broken[0].errors[0] ?? broken[0].tail}`);
  },
  // What a player hears in one run, as one long sound and as measurements.
  async heard([slug, name, ...args]) {
    const { flags } = options(args);
    if (!name) throw new Error('name a test player');
    await prepare(slug);
    const r = await bot(slug, name, ['--heard', `--seed=${Number(flags.seed ?? 7)}`, `--max-seconds=${Number(flags.seconds ?? 240)}`]);
    if (!r.result || r.errors.length) throw new Error(r.errors.slice(0, 6).join('\n') || r.tail);
    if (!r.heard) throw new Error('this game does not write down what it plays. Take the new project/studio folder from template/');
    if (!r.heard.length) throw new Error('not one sound was played in this run');
    const { format, sounds } = await soundList(at(slug)), folder = at(slug, 'project', 'sounds');
    const loaded = new Map(await Promise.all((await files(folder, /\.wav$/)).map(async f => [f.slice(0, -4), readWav(await readFile(join(folder, f)))])));
    const { wrong, look, facts, mix } = listenBack({ seconds: r.result.seconds, heard: r.heard, files: loaded, entries: sounds });
    const out = at(slug, '.studio', 'heard', `${name.replace('/', '-')}.wav`);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, finisher(FORMATS[format]).wav(mix));
    report({ wrong, look, facts });
    console.log(`the whole run as one sound: ${out}`);
    if (wrong.length) throw new Error(`${wrong.length} sound(s) nobody can hear`);
  },
  // Can the world be finished, can you get stuck, and does it hang together? Reads design/world.json, or the file you name.
  async world([slug, name = 'world']) {
    await store.game(slug);
    const { wrong, look, facts } = checkWorld(JSON.parse(await readFile(at(slug, 'design', `${name}.json`), 'utf8')));
    report({ wrong, look, facts });
    if (wrong.length) throw new Error('this world does not work');
    console.log(`✓ it can be finished, and nobody can get stuck${look.length ? `. ${look.length} thing(s) to look at` : ''}`);
  },
  // Opens a real window for a few seconds, because pictures need the graphics chip.
  async shots([slug, name = 'tour', times = '1,4,8', card = 'rough']) {
    await prepare(slug);
    const dir = at(slug, '.studio', 'shots');
    await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
    const r = await bot(slug, name, [`--shots=${join(dir, basename(name))}`, `--shot-times=${times}`], false);
    // The renderer counts its textures after the game has closed, and sometimes finds two small ones. That is no fault of the game.
    r.errors = r.errors.filter(e => !/Texture with GL ID of \d+: leaked/.test(e));
    if (!r.result || r.errors.length) throw new Error(r.errors.slice(0, 6).join('\n') || r.tail);
    // Only the pictures you asked for by the second go on the board. What a picture bot takes stays in .studio/shots.
    for (const f of await files(dir, /-[\d.]+s\.png$/)) await rename(join(dir, f), at(slug, 'board', 'shots', `${card}-${f}`));
    const { fps, slowest_ms: slow, slowest_at: when } = r.result;
    const old = JSON.parse(await readFile(at(slug, 'board', 'report.json'), 'utf8').catch(() => '{"checks":[]}'));
    await saveReport(slug, [...old.checks.filter(c => c.name !== 'Runs smoothly'), { name: 'Runs smoothly', ok: fps >= 55, detail: `${fps} frames per second, slowest frame ${slow} ms` }]);
    console.log(`${r.result.outcome}, ${fps} frames per second, slowest frame ${slow} ms after ${when} s`);
  },
  async build([slug, kind = 'rough']) {
    await prepare(slug);
    const next = at(slug, 'builds', 'next');
    await rm(next, { recursive: true, force: true }); await mkdir(next, { recursive: true });
    const { out } = await godot(slug, ['--headless', '--export-release', 'Web', join(next, 'index.html')], { timeout: 180_000 });
    const errors = godotErrors(out);
    if (errors.length || !existsSync(join(next, 'index.wasm'))) throw new Error(`the browser build failed:\n${errors.join('\n') || out.slice(-1500)}`);
    await rm(at(slug, 'builds', 'web'), { recursive: true, force: true });
    await rename(next, at(slug, 'builds', 'web'));
    const { cards } = await store.game(slug);
    await writeFile(at(slug, 'builds', 'build.json'), JSON.stringify({ at: new Date().toISOString(), kind, cards: Object.fromEntries(cards.map(c => [c.id, c.contentRev])) }));
    console.log(`http://localhost:4330/play/${slug}/`);
  },
};
// ✗ is broken, ○ is for a person or a critic to look at.
function report({ wrong, look, facts }) {
  for (const f of facts) console.log(`  ${f}`);
  for (const l of look) console.log(`○ ${l}`);
  for (const w of wrong) console.log(`✗ ${w}`);
}
// What many runs of one test player have in common: how they ended, how long they took, and everything the game counted.
function summary(name, runs) {
  if (!runs.length) return [`\n${name}: no run ended`];
  const middle = list => { const s = [...list].sort((a, b) => a - b); return `${s[Math.floor((s.length - 1) / 2)]} (${s[0]} to ${s.at(-1)})`; };
  const shares = list => Object.entries(Object.groupBy(list, x => x)).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => `${k} ${Math.round(100 * v.length / list.length)} %`).join(', ');
  const counted = kind => [...new Set(runs.flatMap(r => Object.entries(r.stats ?? {}).filter(([, v]) => typeof v === kind).map(([k]) => k)))].map(k => [k, runs.map(r => r.stats?.[k]).filter(v => typeof v === kind)]);
  return [`\n${name}: ${shares(runs.map(r => r.outcome))} in ${runs.length} runs`, `  seconds ${middle(runs.map(r => r.seconds))}`,
    ...counted('number').map(([k, list]) => `  ${k} ${middle(list)}`), ...counted('string').map(([k, list]) => `  ${k}: ${shares(list)}`)];
}
async function saveReport(slug, checks) { await writeFile(at(slug, 'board', 'report.json'), JSON.stringify({ at: new Date().toISOString(), checks }, null, 2)); }

export async function main([name, ...args]) {
  if (!Object.hasOwn(commands, name ?? '')) {
    console.log(`studio <command>\n\n  doctor | up | down\n  new "<title>" | scaffold <game> | add <game> <part> | save <game> "<what>" | show <game>\n  card <game> <card> [--body <text|@file|->] [--note <text>] [--status draft|review] [--settings @file]\n  sticky <game> "<text>" --x 0 --y 0 | now <game> "<what>" 2/7\n  inbox <game> [--peek] | watch <game>\n  art <game> [file] | sound <game> [file] | check <game> | runs <game> <bot>.. [--times 20] [--seconds 240] | world <game> [file] | heard <game> <bot> [--seed 7]\n  shots <game> [bot] [seconds,..] [card] | build <game> [rough|final]`);
    if (name && name !== 'help') process.exitCode = 1;
    return;
  }
  await commands[name](args);
}
