import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FORMATS, finisher, readWav } from '../pipeline/audio/finish.js';
import { makeSounds, plan, soundList } from '../pipeline/audio/make.js';

// SOUND_FORMAT=clean runs the same tests in the other format.
const { RATE, wav, resample, envelope, trim, closeLoop, loudness, echo, under, level, grit, finish, inspect } = finisher(FORMATS[process.env.SOUND_FORMAT ?? 'ps1']);

const tone = (seconds, hz = 440, volume = 0.5, rate = RATE) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => volume * Math.sin((2 * Math.PI * hz * i) / rate));
const join2 = (...parts) => { const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all; };
const quiet = seconds => new Float32Array(Math.round(seconds * RATE));
const hit = (seconds, hz = 300) => tone(seconds, hz).map((s, i) => s * Math.exp((-8 * i) / (seconds * RATE)));
const noise = (seconds, volume) => { let x = 1; return Float32Array.from({ length: Math.round(seconds * RATE) }, () => volume * (((x = (x * 48271) % 2147483647) / 2147483647) * 2 - 1)); };
const crossings = s => s.reduce((n, x, i) => n + (i && x >= 0 !== s[i - 1] >= 0 ? 1 : 0), 0);

test('a WAV file comes back as it was written, with its loop', () => {
  const back = readWav(wav(tone(0.5), { loop: true }));
  assert.equal(back.rate, RATE);
  assert.equal(back.loop, true);
  assert.equal(back.samples.length, RATE / 2);
  assert.ok(Math.abs(back.samples[100] - tone(0.5)[100]) < 0.001);
  assert.equal(readWav(wav(tone(0.1))).loop, false);
  assert.throws(() => readWav(Buffer.from('not a sound at all')), /not a WAV/);
});

test('resampling keeps the pitch, and removes what the format cannot hold', () => {
  const out = resample(tone(1, 1000, 0.5, 48000), 48000);
  assert.ok(Math.abs(out.length - RATE) <= 1);
  assert.ok(Math.abs(crossings(out) - 2000) < 6);
  const high = resample(tone(1, RATE * 0.68, 0.5, 96000), 96000).slice(500, -500);
  assert.ok(Math.max(...high.map(Math.abs)) < 0.01);
  assert.ok(Math.abs(crossings(resample(tone(1, 1000, 0.5, 48000), 48000, 0.5)) / 2 - 1000) < 6, 'half speed is half the pitch, for twice as long');
});

test('trimming cuts the silence off, and keeps one event out of three', () => {
  const take = join2(quiet(0.5), hit(0.4), quiet(0.4), tone(0.4, 300, 0.9).map((s, i) => s * Math.exp(-i / RATE / 0.054)), quiet(0.3), hit(0.4), quiet(0.6));
  assert.ok(Math.abs(trim(take).length / RATE - 1.75) < 0.05, 'from the first hit (0.5 s) until 0.25 s into the last one (2.0 s), where it has faded');
  const one = trim(take, { one: true });
  assert.ok(one.length / RATE < 0.5, `${one.length / RATE} s`);
  assert.ok(Math.max(...one) > 0.8, 'it is the loudest one');
  const slow = join2(quiet(0.2), tone(0.6, 300, 0.8).map((s, i) => { const t = i / RATE; return s * (t < 0.5 ? t / 0.5 : (0.6 - t) / 0.1); }), quiet(0.3));
  const l = envelope(trim(slow, { one: true, lead: 0.12 }));
  assert.ok(Math.abs(l.indexOf(Math.max(...l)) / 100 - 0.12) < 0.03, 'a slow swell starts late enough to be on time');
});

test('a closed loop runs on without a jump', () => {
  const s = join2(tone(2, 97.3), tone(2, 131.7));
  assert.ok(inspect(s.slice(0, s.length - 40), { loop: true }).problems.includes('the loop point clicks'));
  const closed = closeLoop(s.slice(0, s.length - 40), 0.5);
  assert.deepEqual(inspect(closed, { loop: true }).problems, []);
  assert.ok(Math.abs(closed.length / RATE - 3.5) < 0.01);
});

test('a loop does not die out before it starts again, and has no hole in it', () => {
  const ending = tone(4, 110).map((s, i) => s * Math.max(0.002, 1 - i / RATE / 2.5));
  const music = finish({ samples: join2(tone(10, 110), ending), rate: RATE }, { loop: true, overlap: 1 });
  assert.ok(Math.abs(music.length / RATE - 11.2) < 0.5, `${music.length / RATE} s`);
  const l = envelope(music);
  assert.ok(l.at(-5) > l[500] - 14 && l[5] > l[500] - 14);
  assert.match(inspect(join2(tone(3), quiet(2), tone(3)), { loop: true }).problems.join(), /2\.0 s of nothing/);
});

test('loudness follows the standard, and sounds are brought to what was asked', () => {
  // BS.1770: a 997 Hz sine at full scale measures -3.0 (one channel).
  assert.ok(Math.abs(loudness(tone(3, 997, 1), { loop: true }) + 3) < 0.2);
  assert.ok(Math.abs(loudness(level(tone(1, 500, 0.01), -20)) + 20) < 0.5);
  const spike = quiet(1); spike[RATE >> 2] = 1;
  assert.ok(Math.max(...level(spike, -10)) < 0.9, 'never up to the point where it clips');
});

test('the grit is there, stays small, and leaves silence silent', () => {
  const s = tone(0.5, 440, 0.5), out = grit(s);
  const noise = Math.sqrt(out.reduce((sum, x, i) => sum + (x - s[i]) ** 2, 0) / s.length);
  assert.ok(noise > 0 && noise < 0.02, `${noise}`);
  assert.ok(grit(quiet(0.1)).every(x => x === 0));
});

test('the checks see silence, clipping, a click at the end and the wrong loudness', () => {
  assert.match(inspect(quiet(1)).problems.join(), /almost silent/);
  assert.match(inspect(tone(1, 100, 1.2).map(s => Math.max(-1, Math.min(1, s)))).problems.join(), /clipped/);
  assert.match(inspect(tone(0.503, 100)).problems.join(), /ends with a click/);
  assert.match(inspect(finish({ samples: tone(1), rate: RATE }, { volume: -20 }), { volume: -30 }).problems.join(), /too loud/);
  assert.deepEqual(inspect(finish({ samples: tone(1), rate: RATE }, { volume: -20 }), { volume: -20 }).problems, []);
});

test('an echo comes back later, quieter and darker, and always the same', () => {
  const bang = noise(0.1, 0.8), out = echo(bang, 4), rms = (from, to) => Math.sqrt(out.slice(from * RATE, to * RATE).reduce((sum, x) => sum + x * x, 0) / ((to - from) * RATE));
  const change = (from, to) => { const s = out.slice(from * RATE, to * RATE); let d = 0, e = 0; for (let i = 1; i < s.length; i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] ** 2; } return d / e; };
  assert.equal(out.length, bang.length + 4 * RATE);
  assert.equal(rms(0.12, 0.22), 0, 'silence until the first tower answers');
  assert.ok(rms(0.25, 0.5) > 0.02 && rms(0.25, 0.5) < rms(0, 0.1) / 2, 'the answer is there, and quieter');
  assert.ok(rms(2, 2.4) > 0.001 && rms(2, 2.4) < rms(0.25, 0.5), 'still there after two seconds, quieter again');
  assert.ok(change(2, 2.4) < change(0.25, 0.5) / 2, 'far answers are darker');
  assert.ok(Math.abs(out.at(-1)) < 1e-3);
  assert.deepEqual(echo(bang, 4), out);
});

test('a hum under a tick rises after it, settles lower and ends in silence', () => {
  const tick = join2(quiet(0.2), hit(0.1), quiet(2.2)), out = under(tick, tone(5, 200)), rms = (from, to) => Math.sqrt(out.slice(from * RATE, to * RATE).reduce((sum, x) => sum + x * x, 0) / ((to - from) * RATE));
  assert.equal(out.length, tick.length, 'no longer than the sound itself');
  assert.equal(rms(0, 0.19), 0, 'nothing before the tick');
  assert.ok(rms(0.35, 0.45) < rms(0.6, 0.7) && rms(0.6, 0.7) < rms(0.95, 1.05), 'it rises');
  assert.ok(rms(1.7, 1.8) < rms(0.95, 1.05) * 0.8 && rms(1.7, 1.8) > rms(0.95, 1.05) * 0.5, 'it settles, and stays');
  assert.ok(Math.abs(out.at(-1)) < 1e-3);
});

test('music in minor must not sound major, and an empty drone may pass', () => {
  const chord = (...pitches) => { const all = pitches.map(n => tone(3, 440 * 2 ** ((n - 69) / 12), 0.1)); return all[0].map((_, i) => all.reduce((sum, t) => sum + t[i], 0)); };
  const problems = (samples, key) => inspect(samples, { loop: true, key }).problems.filter(p => /major/.test(p));
  assert.equal(problems(chord(48, 55, 64), 'C minor').length, 1, 'C E G is C major');
  assert.deepEqual(problems(chord(48, 55, 63), 'C minor'), []);
  assert.deepEqual(problems(chord(48, 55, 60), 'C minor'), [], 'no third at all is hollow, not happy');
  assert.equal(problems(chord(54, 58, 61), 'F# minor').length, 1);
  assert.equal(problems(chord(48, 55, 64), 'A minor').length, 1, 'C E G has the notes of A minor, but is not it');
  assert.deepEqual(problems(chord(45, 60, 64), 'A minor'), [], 'low A, C, E');
  assert.deepEqual(problems(chord(57, 60, 64), 'A minor'), []);
  assert.deepEqual(problems(chord(48, 55, 64), 'C major'), []);
  assert.deepEqual(problems(chord(48, 55, 64)), []);
});

test('too long a take is cut and fades out', () => {
  const s = finish({ samples: tone(3), rate: RATE }, { longest: 1 });
  assert.equal(s.length, RATE);
  const l = envelope(s);
  assert.ok(l.at(-2) < l[50] - 15);
});

test('a plan gives every variant a file and a seed, and refuses mistakes', () => {
  const a = { kind: 'effect', text: 'x', seconds: 1 };
  assert.deepEqual(plan({ step: { ...a, variants: 2, seed: 5 }, door: a }).map(s => [s.file, s.seed]), [['step1', 5], ['step2', 6], ['door', 1]]);
  assert.deepEqual(plan({ step: { ...a, variants: 2, seed: [9, 3] } }).map(s => s.seed), [9, 3]);
  assert.throws(() => plan({ step: { ...a, variants: 2, seed: [9] } }), /2 variant/);
  assert.throws(() => plan({ step: { ...a, volum: 2 } }), /volum/);
  assert.throws(() => plan({ step: a }, ['stop']), /no "stop"/);
});

// A game with a stand-in for the models: it writes a tone and remembers what it was asked for.
async function game(sounds) {
  const folder = await mkdtemp(join(tmpdir(), 'studio-audio-')), asked = [], lines = [];
  await mkdir(join(folder, 'sound'));
  const write = s => writeFile(join(folder, 'sound', 'sounds.json'), JSON.stringify({ format: process.env.SOUND_FORMAT, ...s }));
  await write(sounds);
  const generate = async (kind, jobs, done) => { for (const j of jobs) { asked.push(`${kind} ${j.text} ${j.seed}`); await writeFile(j.out, j.text === 'nothing' ? wav(quiet(1)) : wav(tone(1, 200 + j.seed * 50))); await done({ out: j.out, took: 0 }); } };
  return { folder, asked, lines, write, run: o => makeSounds(folder, { log: l => lines.push(l), generate, draw: async () => {}, ...o }), at: (where, name) => join(folder, where, 'sounds', `${name}.wav`) };
}
const step = { kind: 'effect', text: 'snow', seconds: 1, variants: 2, volume: -20 };

test('only what changed is made again, and untouched files keep their date', async () => {
  const g = await game({ step, hum: { kind: 'music', text: 'low', seconds: 10, loop: true, overlap: 0.2, volume: -25 } });
  await g.run();
  assert.deepEqual(g.asked, ['effect snow 1', 'effect snow 2', 'music low 1']);
  for (const where of ['project', 'board']) assert.deepEqual(await readdir(join(g.folder, where, 'sounds')), ['hum.wav', 'step1.wav', 'step2.wav']);
  assert.equal(readWav(await readFile(g.at('project', 'hum'))).loop, true);
  const before = (await stat(g.at('project', 'step1'))).mtimeMs;
  await g.run();
  assert.equal(g.asked.length, 3);
  assert.equal(g.lines.at(-1), 'nothing changed');
  assert.equal((await stat(g.at('project', 'step1'))).mtimeMs, before);
  await g.write({ step: { ...step, seed: [1, 7] } });
  await g.run();
  assert.deepEqual(g.asked.slice(3), ['effect snow 7']);
  assert.equal((await stat(g.at('project', 'step1'))).mtimeMs, before);
  assert.deepEqual(await readdir(join(g.folder, 'board', 'sounds')), ['step1.wav', 'step2.wav'], 'the sound that left the list is gone');
});

test('a sound under another one is made once, and changing it changes both', async () => {
  const hum = { kind: 'effect', text: 'hum', seconds: 3, loop: true, overlap: 0.2, volume: -25 }, lamp = { kind: 'effect', text: 'tick', seconds: 1, under: 'hum', volume: -20 };
  const g = await game({ lamp, hum });
  await g.run({ names: ['lamp'] });
  assert.deepEqual(g.asked, ['effect tick 1', 'effect hum 1']);
  await g.run();
  assert.equal(g.asked.length, 2, 'the hum is there already');
  const before = await readFile(g.at('project', 'lamp'));
  await g.write({ lamp, hum: { ...hum, seed: 2 } });
  await g.run();
  assert.deepEqual(g.asked.slice(2), ['effect hum 2']);
  assert.ok(!before.equals(await readFile(g.at('project', 'lamp'))));
  assert.throws(() => plan({ lamp }), /under must name/);
});

test('a fresh copy of the repo, without raw takes, keeps the finished sounds', async () => {
  const g = await game({ step });
  await g.run();
  const { rm } = await import('node:fs/promises');
  await rm(join(g.folder, '.studio'), { recursive: true });
  await g.run();
  assert.equal(g.asked.length, 2);
  await g.write({ step: { ...step, text: 'ice' } });
  await g.run();
  assert.deepEqual(g.asked.slice(2), ['effect ice 1', 'effect ice 2']);
});

test('trying takes leaves the game alone, and choosing one costs nothing', async () => {
  const g = await game({ step });
  await g.run({ names: ['step'], takes: 4 });
  assert.equal(g.asked.length, 4);
  await assert.rejects(stat(g.at('project', 'step1')));
  await g.write({ step: { ...step, seed: [4, 2] } });
  await g.run();
  assert.equal(g.asked.length, 4);
  await assert.rejects(g.run({ takes: 2 }), /name of a sound/);
});

test('a sound that fails its checks fails the command and stays out of the game', async () => {
  const g = await game({ step });
  await g.run();
  const good = await readFile(g.at('project', 'step1'));
  await g.write({ step: { ...step, text: 'nothing' } });
  await assert.rejects(g.run(), /2 sound\(s\) have a problem/);
  assert.ok(good.equals(await readFile(g.at('project', 'step1'))), 'the last good one is still there');
  await assert.rejects(g.run(), /2 sound/, 'and it fails again until it is fixed');
});

test('a game picks its format, and an old list without one stays as it was', async () => {
  const g = await game({ step }), rate = async () => readWav(await readFile(g.at('project', 'step1'))).rate;
  await g.write({ format: 'clean', step });
  await g.run();
  assert.equal(await rate(), 44100);
  await g.write({ format: 'ps1', step });
  await g.run();
  assert.equal(await rate(), 22050);
  assert.equal(g.asked.length, 2, 'the takes are used again');
  await g.write({ format: undefined, step });
  await g.run();
  assert.equal(g.lines.at(-1), 'nothing changed');
  await g.write({ format: 'loud', step });
  await assert.rejects(g.run(), /format must be clean or ps1/);
});

test('the sounds of every game are all there, in both places, and pass', async () => {
  const games = new URL('../games/', import.meta.url).pathname;
  for (const slug of await readdir(games)) {
    const list = await soundList(join(games, slug)).catch(() => null);
    if (!list) continue;
    const { inspect } = finisher(FORMATS[list.format]);
    for (const { file, entry } of plan(list.sounds)) {
      const [a, b] = await Promise.all(['project', 'board'].map(d => readFile(join(games, slug, d, 'sounds', `${file}.wav`))));
      assert.ok(a.equals(b), `${file} is the same in both places`);
      const { samples, loop } = readWav(a);
      assert.equal(loop, Boolean(entry.loop), file);
      assert.deepEqual(inspect(samples, entry).problems, [], file);
    }
  }
});
