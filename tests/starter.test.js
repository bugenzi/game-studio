import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeSounds } from '../pipeline/audio/make.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let games, tool;
before(async () => {
  games = await mkdtemp(join(tmpdir(), 'studio-games-'));
  tool = join(games, 'tool.sh'); // stands in for Blender and Godot
  await writeFile(tool, '#!/bin/sh\necho "STUDIO model stand-in: 1 triangles"\n');
  await chmod(tool, 0o755);
});
const who = { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' };
const studio = (...args) => { const r = spawnSync(join(ROOT, 'bin/studio'), args, { encoding: 'utf8', env: { ...process.env, ...who, GAMES_DIR: games, BLENDER: tool, GODOT: tool } }); return { code: r.status, out: r.stdout + r.stderr }; };
const git = (slug, ...args) => spawnSync('git', ['-C', join(games, slug), ...args], { encoding: 'utf8' }).stdout.trim();

test('one command starts a game with a project and its own repo', async () => {
  const made = studio('new', 'Slow "River"');
  assert.equal(made.code, 0, made.out);
  const at = (...p) => join(games, 'slow-river', ...p);
  assert.match(await readFile(at('project/project.godot'), 'utf8'), /config\/name="Slow River"/);
  assert.equal(git('slow-river', 'rev-parse', '--show-toplevel').endsWith('/slow-river'), true);
  assert.equal(git('slow-river', 'status', '--porcelain'), '');
  assert.equal(git('slow-river', 'log', '--format=%s'), 'Start Slow "River"');
  assert.match(studio('scaffold', 'slow-river').out, /already has a project/);
});

test('save keeps each step in the game\'s own repo and leaves out what can be made again', async () => {
  studio('new', 'Saved Game');
  assert.match(studio('save', 'saved-game', 'Nothing').out, /nothing new/);
  await writeFile(join(games, 'saved-game/project/extra.gd'), 'extends Node\n');
  await cp(join(games, 'saved-game/project/main.gd'), join(games, 'saved-game/builds/web/index.html'), { recursive: true });
  assert.match(studio('save', 'saved-game', 'Add a river').out, /saved as \w+: Add a river/);
  assert.equal(git('saved-game', 'show', '--name-only', '--format=%s'), 'Add a river\n\nproject/extra.gd');
  assert.notEqual(studio('save', 'no-such-game', 'x').code, 0);
});

test('a new game has no look and no gameplay of its own', async () => {
  assert.deepEqual((await readdir(join(ROOT, 'template/project'))).filter(f => !f.startsWith('.')).sort(), ['bot.gd', 'bots.json', 'export_presets.cfg', 'main.gd', 'main.tscn', 'project.godot', 'studio', 'tuning.json']);
  assert.doesNotMatch(await readFile(join(ROOT, 'template/project/project.godot'), 'utf8'), /Psx|texture_filter|"viewport"/);
});

test('parts go in together, in any order, and leave the game a whole project', async () => {
  for (const [title, parts] of [['Both Ways', ['ps1', 'walking']], ['Other Way', ['walking', 'ps1']]]) {
    const slug = title.toLowerCase().replace(' ', '-'), at = (...p) => join(games, slug, ...p);
    studio('new', title);
    for (const part of parts) { const r = studio('add', slug, part); assert.equal(r.code, 0, r.out); }
    const settings = await readFile(at('project/project.godot'), 'utf8');
    for (const line of ['Psx="*res://psx/psx.gd"', 'Studio="*res://studio/studio.gd"', 'window/size/viewport_width=640', 'window/stretch/mode="viewport"']) assert.equal(settings.split('\n').filter(l => l === line).length, 1, line);
    assert.doesNotMatch(settings, /viewport_width=1280|canvas_items/);
    assert.ok(settings.indexOf('Psx=') > settings.indexOf('[autoload]') && settings.indexOf('Psx=') < settings.indexOf('[display]'), 'under its own heading');
    assert.deepEqual(JSON.parse(await readFile(at('project/bots.json'), 'utf8')).map(b => b.bot), ['start', 'walking/moves', 'walking/gait']);
    const sounds = JSON.parse(await readFile(at('sound/sounds.json'), 'utf8'));
    assert.ok(sounds.format === 'ps1' && sounds.step);
    assert.deepEqual(await readdir(at('board/sounds')), await readdir(at('project/sounds')));
    assert.equal(git(slug, 'status', '--porcelain'), '');
  }
  assert.match(studio('add', 'both-ways', 'ps1').out, /already has/);
  assert.match(studio('add', 'both-ways', 'flying').out, /choose a part: ps1, walking/);
});

test('how someone walks is a file that a game can change or add, and not a number in the code', async () => {
  const folder = join(ROOT, 'parts/walking/project/walking/gaits'), read = async f => JSON.parse(await readFile(join(folder, f), 'utf8'));
  const person = await read('person.json'), files = await readdir(folder);
  assert.ok(files.length > 2);
  for (const f of files) for (const [key, value] of Object.entries(await read(f))) {
    if (key === 'like') assert.ok(files.includes(`${value}.json`), `${f} is like ${value}`);
    else if (key !== 'try') assert.ok(Object.hasOwn(person, key), `${f}: person.json has no ${key}`);
  }
  const code = await readFile(join(folder, '../person.gd'), 'utf8');
  for (const key of Object.keys(person).filter(k => k !== 'about')) assert.ok(code.includes(`"${key}"`), `person.gd does not use ${key}`);
});

test('the sounds of the walking part fit their descriptions, so a new game has nothing to make', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-part-')), part = join(ROOT, 'parts/walking');
  await cp(part, folder, { recursive: true });
  await cp(join(folder, 'project/sounds'), join(folder, 'board/sounds'), { recursive: true });
  const { format } = JSON.parse(await readFile(join(ROOT, 'template/sound/sounds.json'), 'utf8'));
  await writeFile(join(folder, 'sound/sounds.json'), JSON.stringify({ format, ...JSON.parse(await readFile(join(part, 'sound/sounds.json'), 'utf8')) }));
  const lines = [];
  await makeSounds(folder, { log: l => lines.push(l), generate: () => assert.fail('a sound is out of date'), draw: () => assert.fail('nothing should change') });
  assert.equal(lines.at(-1), 'nothing changed');
});

// Stands in for Godot: plays a run that depends only on the test player and the seed, and writes down two sounds.
const PLAYER = `#!/bin/sh
for a in "$@"; do case "$a" in --bot=*) bot=\${a#--bot=};; --seed=*) seed=\${a#--seed=};; --heard) heard=1;; esac; done
[ -z "$bot" ] && exit 0
[ "$bot" = broken ] && [ "$seed" = 2 ] && echo "SCRIPT ERROR: no such door" && exit 0
[ -n "$heard" ] && [ "$bot" != old ] && echo 'STUDIO heard [[1,"step1",0,false],[2,"gone",0,false]]'
outcome=lost by=wolf
[ "$bot" = careful ] && [ "$seed" != 4 ] && outcome=won by=nothing
echo "STUDIO {\\"bot\\":\\"$bot\\",\\"outcome\\":\\"$outcome\\",\\"seconds\\":$((seed * 10)),\\"stats\\":{\\"hits\\":$seed,\\"by\\":\\"$by\\"}}"
`;
const playing = async () => { const path = join(games, 'player.sh'); await writeFile(path, PLAYER); await chmod(path, 0o755); return (...args) => { const r = spawnSync(join(ROOT, 'bin/studio'), args, { encoding: 'utf8', env: { ...process.env, ...who, GAMES_DIR: games, BLENDER: tool, GODOT: path } }); return { code: r.status, out: r.stdout + r.stderr }; }; };

test('many runs say how often a test player wins, what it counted, and what may be luck', async () => {
  studio('new', 'Many Runs');
  const play = await playing(), { code, out } = play('runs', 'many-runs', 'careful', 'lazy', '--times', '4');
  assert.equal(code, 0, out);
  assert.match(out, /careful: won 75 %, lost 25 % in 4 runs/);
  assert.match(out, /lazy: lost 100 % in 4 runs/);
  assert.match(out, /seconds 20 \(10 to 40\)/);
  assert.match(out, /hits 2 \(1 to 4\)/);
  assert.match(out, /by: nothing 75 %, wolf 25 %/);
  assert.match(out, /a difference under 69 points can be luck/);
  const kept = JSON.parse(await readFile(join(games, 'many-runs/.studio/runs/careful.json'), 'utf8'));
  assert.deepEqual(kept.map(r => [r.seed, r.outcome]), [[1, 'won'], [2, 'won'], [3, 'won'], [4, 'lost']]);
  const bad = play('runs', 'many-runs', 'broken', '--times', '3');
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /1 of 3 runs broke:\s+broken, seed 2: SCRIPT ERROR: no such door/);
  assert.match(play('runs', 'many-runs').out, /name at least one test player/);
  assert.match(play('runs', 'many-runs', 'lazy', '--times', 'many').out, /from 1 to 500/);
});

test('one run can be listened to, and a sound that nobody made is found', async () => {
  studio('new', 'Loud Game'); studio('add', 'loud-game', 'walking');
  const play = await playing(), { code, out } = play('heard', 'loud-game', 'careful', '--seconds', '10');
  assert.notEqual(code, 0);
  assert.match(out, /✗ .*gone/);
  assert.ok((await stat(join(games, 'loud-game/.studio/heard/careful.wav'))).size > 1000);
  assert.match(play('heard', 'loud-game', 'old').out, /does not write down what it plays/);
  assert.match(play('heard', 'loud-game').out, /name a test player/);
});

test('a world is checked from its file', async () => {
  studio('new', 'Small World');
  const world = { start: 'hut', goal: 'hill', places: [{ id: 'hut', mark: 'the hut', sees: ['hill'] }, { id: 'pond', mark: 'the pond', has: ['boat'] }, { id: 'hill', mark: 'the hill' }], ways: [{ from: 'hut', to: 'pond', seconds: 10 }, { from: 'hut', to: 'hill', seconds: 20, needs: ['boat'] }] };
  await mkdir(join(games, 'small-world/design'), { recursive: true });
  await writeFile(join(games, 'small-world/design/world.json'), JSON.stringify(world));
  const good = studio('world', 'small-world');
  assert.equal(good.code, 0, good.out);
  assert.match(good.out, /✓ it can be finished/);
  world.ways[0].oneway = true; // down to the pond and never up again
  await writeFile(join(games, 'small-world/design/trap.json'), JSON.stringify(world));
  const trap = studio('world', 'small-world', 'trap');
  assert.notEqual(trap.code, 0);
  assert.match(trap.out, /✗/);
});

test('nothing of one game is left in what every game shares', async () => {
  const shared = spawnSync('git', ['-C', ROOT, 'ls-files', '-co', '--exclude-standard', '--', ':!games'], { encoding: 'utf8' }).stdout.trim().split('\n');
  assert.ok(shared.length > 20);
  const names = (await readdir(join(ROOT, 'games'), { withFileTypes: true })).filter(d => d.isDirectory() && d.name.includes('-')).map(d => d.name);
  for (const path of shared) {
    if (!/\.(js|gd|py|md|json|html|css|yml|gdshader)$/.test(path) || !(await stat(join(ROOT, path)).catch(() => null))) continue;
    const text = (await readFile(join(ROOT, path), 'utf8')).toLowerCase();
    for (const name of names) assert.ok(!text.includes(name) && !text.includes(name.replaceAll('-', ' ')), `${path} names ${name}`);
  }
});
