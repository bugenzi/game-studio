import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkWorld } from '../pipeline/world.js';

const place = (id, more = {}) => ({ id, ...more }), way = (from, to, seconds, more = {}) => ({ from, to, seconds, ...more });
const folded = () => ({
  start: 'shrine', goal: 'bell',
  places: [place('shrine', { mark: 'the red shrine', safe: true, sees: ['bell', 'market'] }), place('street', { mark: 'the tram', sees: ['cistern'] }), place('market', { mark: 'the fish' }), place('roof', { mark: 'the antennas', has: ['hook'], sees: ['bell'] }),
    place('cistern', { mark: 'the drip', has: ['lamp'] }), place('crypt', { mark: 'the bones', test: true }), place('bell'), place('garden', { has: ['a letter'] })],
  ways: [way('shrine', 'street', 15), way('street', 'market', 20), way('market', 'roof', 25), way('roof', 'shrine', 6, { opens: 'roof' }), way('roof', 'cistern', 8, { oneway: true }),
    way('cistern', 'street', 12, { needs: ['hook'] }), way('market', 'crypt', 30, { needs: ['hook'] }), way('cistern', 'crypt', 20, { needs: ['lamp'] }), way('crypt', 'bell', 15, { needs: ['lamp'] }),
    way('crypt', 'shrine', 10, { opens: 'crypt' }), way('street', 'garden', 9), way('garden', 'market', 9)],
});

test('a world that hangs together passes, and says what its shortcuts are worth', () => {
  const { wrong, look, facts } = checkWorld(folded());
  assert.deepEqual([wrong, look], [[], []]);
  assert.match(facts.join('\n'), /8 places, 12 ways, 5 loops/);
  assert.match(facts.join('\n'), /shortcut roof - shrine: 58 s becomes 6 s/);
  assert.match(facts.join('\n'), /crypt: 10 s from a safe place/);
  assert.match(facts.join('\n'), /can be left out on the way to the goal: garden$/m);
  assert.match(facts.join('\n'), /seen from afar before you get there: bell, market$/m);
});

test('a drop without a way out is found, also when it only happens in one order', () => {
  const world = folded();
  world.places.find(p => p.id === 'roof').has = [];
  world.places.find(p => p.id === 'market').has = ['hook'];
  assert.deepEqual(checkWorld(world).wrong, [], 'the hook lies on the way to the drop');
  world.places.push(place('loft', { has: ['hook'] })); world.ways.push(way('market', 'loft', 5));
  world.places.find(p => p.id === 'market').has = [];
  world.ways.find(w => w.from === 'cistern' && w.to === 'crypt').needs = ['hook'];
  assert.deepEqual(checkWorld(world).wrong, ['you can get stuck at cistern without hook']);
});

test('a key behind its own door, a thing that is nowhere and a wrong name are all found', () => {
  assert.deepEqual(checkWorld({ start: 'a', goal: 'c', places: [place('a'), place('b', { has: ['key'] }), place('c')], ways: [way('a', 'b', 5, { needs: ['key'] }), way('b', 'c', 5)] }).wrong,
    ['nobody can ever get to: b, c', 'it can\'t be finished']);
  assert.deepEqual(checkWorld({ start: 'a', goal: 'b', places: [place('a'), place('b')], ways: [way('a', 'b', 5, { needs: ['wings'] })] }).wrong, ['"wings" is needed and nowhere to be found']);
  assert.match(checkWorld({ start: 'a', goal: 'x', places: [place('a')], ways: [way('a', 'b', 0)] }).wrong.join('\n'), /goal names "x"[\s\S]*names "b"[\s\S]*no seconds/);
});

test('a shut shortcut can only be opened from its own side', () => {
  const world = { start: 'a', goal: 'b', places: [place('a'), place('b')], ways: [way('a', 'b', 5, { opens: 'b' })] };
  assert.match(checkWorld(world).wrong[0], /nobody can ever get to: b/);
  world.ways.push(way('a', 'b', 40));
  assert.deepEqual(checkWorld(world).wrong, []);
});

test('a corridor works, and is called a corridor', () => {
  const { wrong, look } = checkWorld({ start: 'a', goal: 'd', places: [place('a', { safe: true }), place('b'), place('c', { test: true }), place('d'), place('cupboard')], ways: [way('a', 'b', 30), way('b', 'c', 30), way('c', 'd', 10), way('b', 'cupboard', 3)] });
  assert.deepEqual(wrong, []);
  for (const say of [/corridor/, /no shortcut/, /goal can't be seen/, /60 s back to c/, /dead ends with nothing in them: cupboard/]) assert.match(look.join('\n'), say);
});

test('a crossing without a name, two with the same one, and a world without a choice are pointed out', () => {
  const world = folded();
  delete world.places.find(p => p.id === 'market').mark;
  world.places.find(p => p.id === 'roof').mark = 'the tram';
  assert.deepEqual(checkWorld(world).look, ['ways meet here and there is nothing to call it by: market', 'two places with the same mark: the tram']);
  const line = { start: 'a', goal: 'e', places: ['a', 'b', 'c', 'd', 'e'].map(id => place(id)), ways: [way('a', 'b', 5), way('b', 'c', 5), way('c', 'd', 5), way('d', 'e', 5)] };
  assert.match(checkWorld(line).look.join('\n'), /every place has to be visited/);
});

test('a key that opens one thing, or that you find before its door, is pointed out', () => {
  const { wrong, look } = checkWorld({ start: 'a', goal: 'd', places: [place('a', { has: ['coin'] }), place('b'), place('d')], ways: [way('a', 'b', 5), way('b', 'd', 5, { needs: ['coin'] })] });
  assert.deepEqual(wrong, []);
  assert.match(look.join('\n'), /"coin" opens one way only/);
  assert.doesNotMatch(look.join('\n'), /before you have seen/, 'coin and door are in the same part');
});
