import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenBack } from '../pipeline/audio/heard.js';

const RATE = 22050;
const tone = (seconds, hz, volume = 0.5) => ({ rate: RATE, samples: Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => volume * Math.sin((2 * Math.PI * hz * i) / RATE)) });
const files = new Map([['music', tone(4, 500)], ['growl', tone(0.5, 500)], ['bell', tone(0.5, 2000)], ['step1', tone(0.1, 900)], ['step2', tone(0.1, 900)]]);
const entries = { music: { loop: true }, growl: { tells: 'it is behind you' }, bell: { tells: 'the door is open' }, step: { variants: 2 } };
const hear = (heard, seconds = 30) => listenBack({ seconds, heard: heard.sort((a, b) => a[0] - b[0]), files, entries });

test('a warning in the same pitch as the music is lost, one in another pitch is not', () => {
  const { wrong, look, facts } = hear([[0, 'music', -6, true], [5, 'growl', -12, false], [9, 'bell', -12, false]]);
  assert.deepEqual(wrong, []);
  assert.match(look.join('\n'), /growl \("it is behind you"\) is hard to hear 1 of 1 times, worst at 5 s: 6 dB under music/);
  assert.match(facts.join('\n'), /bell .* stands out all 1 times, by more than 40 dB/);
});

test('music that steps back lets the warning through', () => {
  const { look } = hear([[0, 'music', -6, true], [4, 'music', -40, true], [5, 'growl', -12, false], [9, 'bell', -12, false]]);
  assert.doesNotMatch(look.join('\n'), /hard to hear/);
});

test('what was played and does not exist, what was never played and what comes back too often are named', () => {
  const { wrong, look } = hear([[1, 'step7', -10, false], [2, 'step7', -10, false], [3, 'thunder', -60, false], ...Array.from({ length: 40 }, (_, i) => [5 + i / 2, 'step1', -12, false])]);
  assert.deepEqual(wrong, ['"step7" was played 2 times and there is no such sound, so nobody hears it']);
  assert.match(look.join('\n'), /growl \("it is behind you"\) was never heard/);
  assert.match(look.join('\n'), /step: the very same file up to 40 times in one minute/);
});

test('a long stretch where nothing changes is named, and steps do not count as news', () => {
  const steps = Array.from({ length: 180 }, (_, i) => [i / 2, `step${1 + (i % 2)}`, -12, false]);
  assert.match(hear([[0, 'music', -20, true], ...steps], 90).look.join('\n'), /nothing new to hear from 0 s to 90 s/);
  assert.doesNotMatch(hear([[0, 'music', -20, true], [30, 'bell', -9, false], [60, 'music', -10, true], ...steps], 90).look.join('\n'), /nothing new/);
});

test('the run comes back as one sound, a loop runs on, and too much at once is named and never clipped', () => {
  const { mix, look } = hear([[0, 'music', 0, true], [2, 'growl', 6, false], [2, 'bell', 0, false]], 10);
  assert.equal(mix.length, 10 * RATE);
  assert.ok(mix.every(s => Math.abs(s) <= 1));
  assert.ok(Math.max(...mix.slice(9 * RATE)) > 0.2, 'the 4 s of music are still there after 9 s');
  assert.match(look.join('\n'), /too much at once at 2 s/);
});
