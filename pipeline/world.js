// Checks how the places of a world hang together: design/world.json. The level designer writes it before there is a map.
// It walks through every order in which a player can find things, so it knows what nobody sees on a drawing: that the
// world can be finished, that nobody can get stuck, and where it is a corridor that only looks like a world.
//
//   { "start": "gate", "goal": "bell",
//     "places": [{ "id": "gate", "mark": "the leaning gate", "safe": true, "has": ["rope"], "sees": ["bell"] }],
//     "ways":   [{ "from": "gate", "to": "yard", "seconds": 20, "needs": ["rope"], "oneway": false, "opens": "yard" }] }
//
// needs   what you must have or be able to do. Things are never used up.
// oneway  a drop: you can't go back this way.
// opens   a shortcut: shut until you have stood on this side of it, then open for good.
// mark    what a player would call this place. People remember a world as names that hang together, not as a floor plan.
// test    a place that will beat you several times. How far is it from the last safe place?

const MOST_STATES = 200_000;

export function checkWorld(world) {
  const wrong = [], look = [], facts = [];
  const places = new Map((world.places ?? []).map(p => [p.id, p])), ways = (world.ways ?? []).map((w, i) => ({ ...w, id: w.id ?? `${w.from} - ${w.to}`, n: i }));
  if (places.size !== (world.places ?? []).length) wrong.push('two places have the same id');
  const known = (id, where) => { if (!places.has(id)) wrong.push(`${where} names "${id}", which is not a place`); };
  known(world.start, 'start'); known(world.goal, 'goal');
  for (const w of ways) { known(w.from, w.id); known(w.to, w.id); if (w.opens && w.opens !== w.from && w.opens !== w.to) wrong.push(`${w.id} opens from "${w.opens}", which is not one of its ends`); if (!(w.seconds > 0)) wrong.push(`${w.id} has no seconds`); }
  for (const p of places.values()) for (const s of p.sees ?? []) known(s, `what you see from ${p.id}`);
  const things = [...new Set([...places.values()].flatMap(p => p.has ?? []))], needed = [...new Set(ways.flatMap(w => w.needs ?? []))];
  for (const n of needed) if (!things.includes(n)) wrong.push(`"${n}" is needed and nowhere to be found`);
  if (wrong.length) return { wrong, look, facts };

  // Everything that can change in the world gets a number: each thing found, each shortcut opened.
  const bits = [...needed, ...ways.filter(w => w.opens).map(w => `open ${w.n}`)];
  if (bits.length > 30) return { wrong: ['more than 30 things and shortcuts: split it into two worlds'], look, facts };
  const bit = name => 1 << bits.indexOf(name);
  const gain = new Map([...places.keys()].map(id => [id, [...(places.get(id).has ?? []).filter(h => needed.includes(h)).map(bit), ...ways.filter(w => w.opens === id).map(w => bit(`open ${w.n}`))].reduce((a, b) => a | b, 0)]));
  const open = (w, have) => (w.needs ?? []).every(n => have & bit(n)) && (!w.opens || have & bit(`open ${w.n}`));
  const steps = (id, have) => ways.flatMap(w => !open(w, have) ? [] : w.from === id ? [[w.to, w]] : w.to === id && !w.oneway ? [[w.from, w]] : []);

  // Every situation a player can be in: where they are, and what they have.
  const explore = closed => {
    const key = (id, have) => `${id}|${have}`, start = { id: world.start, have: gain.get(world.start), back: [] }, seen = new Map([[key(start.id, start.have), start]]), queue = [start];
    for (const s of queue) {
      for (const [to] of steps(s.id, s.have)) {
        if (to === closed) continue;
        const have = s.have | gain.get(to), k = key(to, have);
        if (!seen.has(k)) { seen.set(k, { id: to, have, back: [] }); queue.push(seen.get(k)); }
        seen.get(k).back.push(s);
      }
      if (seen.size > MOST_STATES) return null;
    }
    return queue;
  };
  const queue = explore();
  if (!queue) return { wrong: ['too many ways to play it to check them all: split it into two worlds'], look, facts };
  const reached = new Set(queue.map(s => s.id));
  const never = [...places.keys()].filter(id => !reached.has(id));
  if (never.length) wrong.push(`nobody can ever get to: ${never.join(', ')}`);
  const fine = new Set(queue.filter(s => s.id === world.goal)), back = [...fine];
  if (!back.length) wrong.push('it can\'t be finished');
  for (const s of back) for (const b of s.back) if (!fine.has(b)) { fine.add(b); back.push(b); }
  if (fine.size) {
    const stuck = new Map();
    for (const s of queue) if (!fine.has(s) && !stuck.has(s.id)) stuck.set(s.id, bits.filter((b, i) => !(s.have & (1 << i)) && needed.includes(b)));
    for (const [id, without] of stuck) wrong.push(`you can get stuck at ${id}${without.length ? ` without ${without.join(', ')}` : ''}`);
  }
  if (wrong.length) return { wrong, look, facts };

  // The order in which the world opens: first what you reach with empty hands, then with what lies there, and so on.
  const order = new Map(), rounds = [];
  let have = 0;
  for (let round = 0, grew = true; grew; round++) {
    grew = false;
    const area = [world.start], inside = new Set(area);
    for (const id of area) for (const [to] of steps(id, have)) if (!inside.has(to)) { inside.add(to); area.push(to); }
    const doors = ways.filter(w => !w.opens && !open(w, have) && (inside.has(w.from) || inside.has(w.to)));
    for (const id of area) if (!order.has(id)) order.set(id, round);
    const more = area.reduce((h, id) => h | gain.get(id), have);
    rounds.push({ places: area.filter(id => order.get(id) === round), doors });
    if (more !== have) { have = more; grew = true; }
  }

  // How far apart things are, once every shortcut in `with` is open.
  const far = (from, usable) => {
    const cost = new Map([[from, 0]]), todo = [from];
    while (todo.length) {
      const id = todo.sort((a, b) => cost.get(a) - cost.get(b)).shift();
      for (const w of ways.filter(usable)) for (const [a, b] of w.oneway ? [[w.from, w.to]] : [[w.from, w.to], [w.to, w.from]]) {
        if (a === id && cost.get(id) + w.seconds < (cost.get(b) ?? Infinity)) { cost.set(b, cost.get(id) + w.seconds); if (!todo.includes(b)) todo.push(b); }
      }
    }
    return cost;
  };
  const degree = id => ways.filter(w => w.from === id || w.to === id).length;
  const around = w => { const area = [w.from], inside = new Set(area); for (const id of area) for (const v of ways) if (v !== w && (v.from === id || v.to === id)) { const to = v.from === id ? v.to : v.from; if (!inside.has(to)) { inside.add(to); area.push(to); } } return inside.has(w.to); };

  facts.push(`${places.size} places, ${ways.length} ways, ${ways.length - places.size + 1} loops, opens in ${rounds.length} step${rounds.length === 1 ? '' : 's'}`);
  const single = ways.filter(w => !around(w));
  if (single.length > ways.length / 3) look.push(`${single.length} of ${ways.length} ways have no way around them, so it is a corridor there: ${single.map(w => w.id).join('; ')}`);
  const empty = [...places.values()].filter(p => degree(p.id) === 1 && p.id !== world.start && p.id !== world.goal && !(p.has ?? []).length);
  if (empty.length) look.push(`dead ends with nothing in them: ${empty.map(p => p.id).join(', ')}`);

  if (queue.length < 5000) {
    const free = [...places.keys()].filter(id => id !== world.start && id !== world.goal && explore(id).some(s => s.id === world.goal));
    if (free.length) facts.push(`can be left out on the way to the goal: ${free.join(', ')}`);
    else if (places.size > 4) look.push('every place has to be visited, so nothing is found by choice');
  }
  const cross = [...places.values()].filter(p => degree(p.id) > 2), marks = [...places.values()].map(p => p.mark).filter(Boolean);
  const nameless = cross.filter(p => !p.mark), twice = marks.filter((m, i) => marks.indexOf(m) !== i);
  if (nameless.length) look.push(`ways meet here and there is nothing to call it by: ${nameless.map(p => p.id).join(', ')}`);
  if (twice.length) look.push(`two places with the same mark: ${twice.join(', ')}`);

  for (const n of needed) {
    const locks = ways.filter(w => (w.needs ?? []).includes(n)), at = Math.min(...[...places.values()].filter(p => (p.has ?? []).includes(n)).map(p => order.get(p.id)));
    if (locks.length === 1) look.push(`"${n}" opens one way only, so it is a key and not a new way to move`);
    if (!locks.some(w => Math.min(order.get(w.from), order.get(w.to)) <= at)) look.push(`you find "${n}" before you have seen anything it opens`);
  }
  for (const w of ways.filter(x => x.opens)) {
    const other = w.opens === w.from ? w.to : w.from, before = far(other, v => v !== w).get(w.opens), saved = before - w.seconds;
    facts.push(`shortcut ${w.id}: ${Math.round(before)} s becomes ${w.seconds} s`);
    if (saved < before / 2) look.push(`the shortcut ${w.id} saves only ${Math.round(saved)} s`);
    if (order.get(other) > order.get(w.opens)) look.push(`the shortcut ${w.id} leads on and not back to a place you know`);
  }
  if (!ways.some(w => w.opens)) look.push('no shortcut leads back to a place you know');

  // Seeing the next room is nothing. Seeing a place that is still a way off makes a promise.
  const beside = (a, b) => ways.some(w => (w.from === a && w.to === b) || (w.from === b && w.to === a));
  const spotted = new Set([...places.values()].flatMap(p => (p.sees ?? []).filter(s => order.get(s) >= order.get(p.id) && !beside(p.id, s))));
  if (!spotted.has(world.goal)) look.push('the goal can\'t be seen from anywhere before you get there');
  facts.push(`seen from afar before you get there: ${[...spotted].join(', ') || 'nothing'}`);
  const narrow = rounds.slice(0, -1).filter(r => r.doors.length < 2).length;
  if (narrow > 1) look.push(`in ${narrow} of ${rounds.length - 1} steps only one shut door is known, so there is nothing to wonder about`);

  // After every death you walk this again.
  const safe = [...places.values()].filter(p => p.safe).map(p => p.id);
  if (!safe.length) look.push('no place is marked as safe');
  for (const p of [...places.values()].filter(x => x.test)) {
    const walk = Math.min(...(safe.length ? safe : [world.start]).map(s => far(s, () => true).get(p.id) ?? Infinity));
    facts.push(`${p.id}: ${Math.round(walk)} s from a safe place, after every death`);
    if (walk > (world.most_walk ?? 30)) look.push(`${Math.round(walk)} s back to ${p.id} after every death`);
  }
  return { wrong, look, facts };
}
