// What a player hears in one whole run. The game wrote down what it played: the second, the sound, how loud, and whether
// it runs on. From that and the sound files comes the run as one long sound, and what can be measured in it: does a warning
// stand out from everything that plays with it, is something played that does not exist, does one file come back too often.
// Whether it sounds good is for a person to say.

const gain = db => 10 ** (db / 20), db = power => 10 * Math.log10(Math.max(power, 1e-14));
const BANDS = [125, 250, 500, 1000, 2000, 4000, 8000]; // below that, small speakers play almost nothing
const STANDS_OUT = 6; // dB in the best band of its own. A guess: with less, people start to ask "was that something?"
const OFF = -45; // Sounds.play() stays silent below this

// Real and imaginary part in place, length a power of two. The sines are made once for each length.
const TURNS = new Map();
function fft(re, im) {
  const n = re.length;
  if (!TURNS.has(n)) TURNS.set(n, Array.from({ length: n / 2 }, (_, k) => [Math.cos((-2 * Math.PI * k) / n), Math.sin((-2 * Math.PI * k) / n)]).reduce((all, [c, s], k) => { all.c[k] = c; all.s[k] = s; return all; }, { c: new Float64Array(n / 2), s: new Float64Array(n / 2) }));
  const turns = TURNS.get(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let at = 0; at < n; at += size) for (let k = 0; k < size / 2; k++) {
      const c = turns.c[(k * n) / size], s = turns.s[(k * n) / size], a = at + k, b = a + size / 2;
      const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
function bands(samples, rate) {
  const n = samples.length, re = Float64Array.from(samples, (s, i) => s * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))), im = new Float64Array(n);
  fft(re, im);
  return BANDS.map(hz => { let sum = 0; for (let k = Math.ceil((hz / Math.SQRT2) * n / rate), end = Math.min(n / 2, (hz * Math.SQRT2 * n) / rate); k < end; k++) sum += re[k] ** 2 + im[k] ** 2; return sum / n / n; });
}

// Where in a sound its loudest part of this length begins.
function loudest(samples, size) {
  let best = 0, most = -1;
  for (let at = 0; at === 0 || at + size <= samples.length; at += size >> 2) { let sum = 0; for (let i = at; i < Math.min(at + size, samples.length); i++) sum += samples[i] ** 2; if (sum > most) { most = sum; best = at; } }
  return best;
}

// heard: [[second, name, dB, runs on]]. files: name -> { samples, rate }. entries: sounds.json without its format.
export function listenBack({ seconds, heard, files, entries }) {
  const wrong = [], look = [], facts = [];
  const rate = files.values().next().value?.rate ?? 22050, total = Math.ceil(seconds * rate);
  const entryOf = name => (Object.hasOwn(entries, name) ? name : Object.keys(entries).find(e => (entries[e].variants ?? 1) > 1 && new RegExp(`^${e}\\d+$`).test(name)) ?? name);
  const loops = new Map(), shots = [], missing = new Map();
  for (const [t, name, level, runsOn] of heard) {
    const file = files.get(name);
    if (!file) { if (level > OFF) missing.set(name, (missing.get(name) ?? 0) + 1); continue; }
    if (runsOn) { if (!loops.has(name)) loops.set(name, { name, samples: file.samples, at: Math.round(t * rate), levels: [] }); loops.get(name).levels.push([Math.round(t * rate), level > -60 ? gain(level) : 0]); }
    else if (level > OFF) shots.push({ name, samples: file.samples, at: Math.round(t * rate), g: gain(level), t });
  }
  for (const [name, times] of missing) wrong.push(`"${name}" was played ${times} times and there is no such sound, so nobody hears it`);

  // One sound as it was between two moments of the run.
  const cut = (item, from, size) => {
    const out = new Float32Array(size);
    if (!item.levels) { for (let i = Math.max(0, item.at - from); i < size && from + i - item.at < item.samples.length; i++) out[i] = item.samples[from + i - item.at] * item.g; return out; }
    let k = -1;
    for (let i = Math.max(0, item.at - from); i < size; i++) {
      while (k + 1 < item.levels.length && item.levels[k + 1][0] <= from + i) k++;
      out[i] = item.samples[(from + i - item.at) % item.samples.length] * item.levels[k][1];
    }
    return out;
  };
  const mix = new Float32Array(total);
  for (const item of [...loops.values(), ...shots]) {
    const size = item.levels ? total - item.at : Math.min(item.samples.length, total - item.at);
    if (size > 0) cut(item, item.at, size).forEach((s, i) => { mix[item.at + i] += s; });
  }
  let peak = 0, peakAt = 0;
  mix.forEach((s, i) => { if (Math.abs(s) > peak) { peak = Math.abs(s); peakAt = i; } });
  if (peak > 1.2) look.push(`too much at once at ${(peakAt / rate).toFixed(0)} s: ${(20 * Math.log10(peak)).toFixed(0)} dB over what a speaker can play`);

  // A sound with "tells" says something the player acts on. It has to stand out from everything else at that moment.
  const size = 2 ** Math.round(Math.log2(0.4 * rate));
  const names = new Set(shots.map(s => entryOf(s.name)));
  for (const [name, entry] of Object.entries(entries).filter(([, e]) => e.tells)) {
    const plays = shots.filter(s => entryOf(s.name) === name);
    if (!plays.length) { if (!loops.has(name)) look.push(`${name} ("${entry.tells}") was never heard in this run`); continue; }
    let worst = { margin: Infinity }, lost = 0;
    for (const play of plays) {
      const from = play.at + loudest(play.samples, size), others = [...loops.values(), ...shots].filter(o => o !== play && o.at < from + size && (o.levels || o.at + o.samples.length > from));
      const own = bands(cut(play, from, size), rate), each = others.map(o => ({ name: o.name, bands: bands(cut(o, from, size), rate) }));
      const strongest = Math.max(...own);
      const best = BANDS.map((_, b) => ({ b, margin: db(own[b]) - db(each.reduce((sum, o) => sum + o.bands[b], 0)) })).filter(({ b }) => own[b] > strongest / 10).sort((x, y) => y.margin - x.margin)[0];
      if (best.margin < STANDS_OUT) lost++;
      if (best.margin < worst.margin) worst = { margin: best.margin, t: play.t, over: each.sort((x, y) => y.bands[best.b] - x.bands[best.b])[0]?.name };
    }
    if (lost) look.push(`${name} ("${entry.tells}") is hard to hear ${lost} of ${plays.length} times, worst at ${worst.t.toFixed(0)} s: ${worst.margin < 0 ? `${Math.round(-worst.margin)} dB under` : `only ${Math.round(worst.margin)} dB over`} ${worst.over}`);
    else facts.push(`${name} ("${entry.tells}") stands out all ${plays.length} times, by ${worst.margin > 40 ? 'more than 40' : Math.round(worst.margin)} dB or more`);
  }
  if (!Object.values(entries).some(e => e.tells)) look.push('no sound has "tells", so nothing says which ones the player needs');

  const often = new Map();
  for (const s of shots) { const n = shots.filter(o => o.name === s.name && o.t >= s.t && o.t < s.t + 60).length, what = entryOf(s.name); if (n > (often.get(what) ?? 0)) often.set(what, n); }
  for (const [name, n] of [...often].filter(([, n]) => n > 30)) look.push(`${name}: the very same file up to ${n} times in one minute`);
  const silent = Object.keys(entries).filter(e => !names.has(e) && ![...loops.keys()].some(l => entryOf(l) === e) && !entries[e].tells);
  if (silent.length) facts.push(`not heard in this run: ${silent.join(', ')}`);

  // Something new: a sound that was not there for 20 seconds, or music that clearly changes.
  const news = [0], last = new Map(), level = new Map();
  for (const [t, name, volume, runsOn] of heard) {
    const what = entryOf(name);
    if (runsOn ? Math.abs(volume - (level.get(what) ?? -80)) >= 3 : volume > OFF && t - (last.get(what) ?? -99) > 20) news.push(t);
    if (runsOn) { if (Math.abs(volume - (level.get(what) ?? -80)) >= 3) level.set(what, volume); } else last.set(what, t);
  }
  news.push(seconds);
  const gaps = news.slice(1).map((t, i) => [t - news[i], news[i]]).sort((a, b) => b[0] - a[0]);
  if (gaps[0][0] > 40) look.push(`nothing new to hear from ${Math.round(gaps[0][1])} s to ${Math.round(gaps[0][1] + gaps[0][0])} s`);

  for (const loop of loops.values()) {
    const on = loop.levels.map(([from, g], i) => (g > gain(-50) ? Math.min(total, loop.levels[i + 1]?.[0] ?? total) - from : 0)).reduce((a, b) => a + b, 0), length = loop.samples.length / rate;
    facts.push(`${loop.name}: on for ${Math.round((100 * on) / total)} % of the run, once around takes ${Math.round(length)} s`);
  }
  facts.unshift(`${Math.round(seconds)} s, ${names.size + loops.size} different sounds`);
  return { wrong, look, facts, mix: peak > 1 ? mix.map(s => s / peak) : mix, rate };
}
