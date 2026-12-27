import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, cp, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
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
