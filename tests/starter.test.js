import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, cp, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createStore } from '../board/server/store.js';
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

test('one command starts a game with a project, sounds, settings and its own repo', async () => {
  const made = studio('new', 'Slow "River"');
  assert.equal(made.code, 0, made.out);
  const at = (...p) => join(games, 'slow-river', ...p);
  assert.match(await readFile(at('project/project.godot'), 'utf8'), /config\/name="Slow River"/);
  assert.deepEqual(await readdir(at('board/sounds')), await readdir(at('project/sounds')));
  assert.deepEqual(Object.keys(await createStore(games).tuning('slow-river')).sort(), ['light_lasts', 'player_speed']);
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

test('the sounds in the starter fit their descriptions, so a new game has nothing to make', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'studio-starter-'));
  await cp(join(ROOT, 'template'), folder, { recursive: true });
  await cp(join(folder, 'project/sounds'), join(folder, 'board/sounds'), { recursive: true });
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
