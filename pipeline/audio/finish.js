// Turns a raw take from a sound model into a game sound: mono, trimmed, at a chosen loudness.
// A game picks its format in sound/sounds.json. grit is the noise of an old game console.
export const FORMATS = { clean: { rate: 44100, grit: false }, ps1: { rate: 22050, grit: true } };
const db = x => 20 * Math.log10(Math.max(x, 1e-9));
const gain = d => 10 ** (d / 20);

// --- WAV files

export function readWav(file) {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let format, loop = false;
  let samples;
  for (let at = 12; at + 8 <= file.length;) {
    const id = file.toString('latin1', at, at + 4), size = file.readUInt32LE(at + 4), body = at + 8;
    if (id === 'fmt ') format = { channels: file.readUInt16LE(body + 2), rate: file.readUInt32LE(body + 4), bits: file.readUInt16LE(body + 14) };
    if (id === 'smpl') loop = file.readUInt32LE(body + 28) > 0;
    if (id === 'data') {
      if (format?.bits !== 16) throw new Error(`cannot read ${format?.bits}-bit WAV files`);
      const { channels } = format;
      samples = new Float32Array(Math.floor(Math.min(size, file.length - body) / 2 / channels));
      for (let i = 0; i < samples.length; i++) for (let c = 0; c < channels; c++) samples[i] += file.readInt16LE(body + (i * channels + c) * 2) / 32768 / channels;
    }
    at = body + size + (size % 2);
  }
  if (!samples) throw new Error('this WAV file has no sound in it');
  return { samples, rate: format.rate, loop };
}

export function finisher({ rate: RATE, grit: gritty }) {
  function wav(samples, { loop = false } = {}) {
    const data = Buffer.alloc(samples.length * 2);
    samples.forEach((s, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 32767))), i * 2));
    const fmt = Buffer.alloc(16);
    fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(1, 2); fmt.writeUInt32LE(RATE, 4); fmt.writeUInt32LE(RATE * 2, 8); fmt.writeUInt16LE(2, 12); fmt.writeUInt16LE(16, 14);
    const chunk = (id, body) => { const head = Buffer.alloc(8); head.write(id, 0, 'latin1'); head.writeUInt32LE(body.length, 4); return Buffer.concat([head, body]); };
    const chunks = [chunk('fmt ', fmt), chunk('data', data)];
    if (loop) { // Godot reads the loop points from this chunk.
      const smpl = Buffer.alloc(60);
      smpl.writeUInt32LE(Math.round(1e9 / RATE), 8); smpl.writeUInt32LE(60, 12); smpl.writeUInt32LE(1, 28);
      smpl.writeUInt32LE(0, 44); smpl.writeUInt32LE(samples.length - 1, 48);
      chunks.push(chunk('smpl', smpl));
    }
    return chunk('RIFF', Buffer.concat([Buffer.from('WAVE', 'latin1'), ...chunks]));
  }

  // --- Steps

  // A windowed-sinc resampler. speed above 1 plays the take faster and higher, below 1 slower and lower.
  // The output lands on the same few places between two input samples again and again, so each filter is made once.
  function resample(samples, from, speed = 1) {
    let up = RATE * 1000, down = Math.round(from * speed * 1000);
    for (let a = up, b = down; ; [a, b] = [b, a % b]) if (!b) { up /= a; down /= a; break; }
    const cut = Math.min(1, up / down), half = Math.ceil(16 / cut), filters = new Map();
    const out = new Float32Array(Math.floor((samples.length * up) / down));
    for (let i = 0; i < out.length; i++) {
      const place = (i * down) % up, whole = (i * down - place) / up;
      let filter = filters.get(place);
      if (!filter) {
        filter = Float64Array.from({ length: 2 * half + 1 }, (_, k) => {
          const x = k - half - place / up, p = Math.PI * x * cut;
          return Math.abs(x) > half ? 0 : (x === 0 ? cut : (Math.sin(p) / p) * cut) * (0.5 + 0.5 * Math.cos((Math.PI * x) / half));
        });
        filters.set(place, filter);
      }
      let sum = 0;
      for (let k = Math.max(0, half - whole), end = Math.min(filter.length, samples.length - whole + half); k < end; k++) sum += samples[whole - half + k] * filter[k];
      out[i] = sum;
    }
    return out;
  }

  function biquad(samples, b, a) {
    const out = new Float32Array(samples.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i], y = (b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2) / a[0];
      x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y;
    }
    return out;
  }
  function highpass(samples, hz, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * hz) / RATE, c = Math.cos(w), k = Math.sin(w) / (2 * q);
    return biquad(samples, [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + k, -2 * c, 1 - k]);
  }

  // The level of each hundredth of a second, in dB.
  const FRAME = RATE / 100 | 0;
  function envelope(samples) {
    return Array.from({ length: Math.ceil(samples.length / FRAME) }, (_, f) => {
      const part = samples.subarray(f * FRAME, (f + 1) * FRAME);
      return db(Math.sqrt(part.reduce((sum, s) => sum + s * s, 0) / part.length));
    });
  }

  // Cuts the silence off both ends. A take often holds the same event two or three times: with one, only the event that
  // stands out most stays, from its own start until it fades away or the next one starts. Its loudest moment comes at most
  // lead seconds in, or the player would see the foot come down before hearing it.
  // A loop loses its slow beginning and ending too, or it would die out and start again each time around.
  function trim(samples, { one = false, lead = 0.15, loop = false } = {}) {
    const level = envelope(samples), top = Math.max(...level);
    const loud = level.map(l => l > top - 45);
    let from = loud.indexOf(true), to = loud.lastIndexOf(true) + 1, late = 0;
    if (one) {
      // Back from the loudest moment to where it rose out of the quiet, on until it is 55 dB down or something new begins.
      const smooth = level.map((_, i) => { const near = level.slice(Math.max(0, i - 2), i + 3); return near.reduce((sum, l) => sum + l, 0) / near.length; });
      const peak = level.indexOf(top);
      let start = peak, end = peak + 1, low = top;
      while (start > 0 && smooth[start - 1] > top - 35) start--;
      while (end < level.length && smooth[end] > top - 55 && !(smooth[end] > low + 10 && smooth[end] > top - 30)) { low = Math.min(low, smooth[end]); end++; }
      late = Math.max(start, peak - Math.round(lead * 100)) - start;
      [from, to] = [start + late, end];
    }
    if (loop) {
      const second = level.map((_, i) => { const near = level.slice(Math.max(0, i - 50), i + 50); return near.reduce((sum, l) => sum + 10 ** (l / 10), 0) / near.length; });
      const usual = second.slice(from, to).sort((a, b) => a - b)[(to - from) >> 1], going = second.map(p => p > usual / 16); // 12 dB
      from = Math.max(from, going.indexOf(true)); to = Math.min(to, going.lastIndexOf(true) + 1);
    }
    const out = samples.slice(Math.max(0, from - 1) * FRAME, Math.min(samples.length, (to + 2) * FRAME));
    return late ? fade(out, lead / 2, 0) : out;
  }

  function fade(samples, head, tail) {
    const out = samples.slice(), a = Math.min(out.length / 4, head * RATE) | 0, b = Math.min(out.length / 2, tail * RATE) | 0;
    for (let i = 0; i < a; i++) out[i] *= i / a;
    for (let i = 0; i < b; i++) out[out.length - 1 - i] *= Math.sin((Math.PI / 2) * (i / b)) ** 2;
    return out;
  }

  // Lays the end over the beginning, so that the last sample runs straight on into the first.
  function closeLoop(samples, seconds) {
    const over = Math.min(samples.length / 3, seconds * RATE) | 0, out = samples.slice(0, samples.length - over);
    for (let i = 0; i < over; i++) {
      const k = (Math.PI / 2) * (i / over);
      out[i] = samples[i] * Math.sin(k) + samples[out.length + i] * Math.cos(k);
    }
    return out;
  }

  // How loud it sounds, in dB (the K-weighting of ITU-R BS.1770). A loop counts as a whole, anything else by its loudest 0.4 s.
  function loudness(samples, { loop = false } = {}) {
    const w = (2 * Math.PI * 1500) / RATE, A = 10 ** (4 / 40), c = Math.cos(w), k = 2 * Math.sqrt(A) * (Math.sin(w) / (2 * Math.SQRT1_2));
    const shelf = biquad(samples, [A * (A + 1 + (A - 1) * c + k), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - k)], [A + 1 - (A - 1) * c + k, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - k]);
    const heard = highpass(shelf, 38, 0.5), size = loop ? heard.length : Math.round(0.4 * RATE);
    let sum = 0, most = 0;
    for (let i = 0; i < heard.length; i++) {
      sum += heard[i] ** 2;
      if (i >= size) sum -= heard[i - size] ** 2;
      most = Math.max(most, sum);
    }
    return db(Math.sqrt(most / size)) - 0.7;
  }

  // The sound comes back from tall buildings far apart: first after 0.23 s, then from further away, each time darker and quieter.
  // Always the same towers, so the same take gives the same file. The models cannot make a long echo themselves.
  const TOWERS = [0.23, 0.39, 0.62, 0.95, 1.4, 2.0, 2.8, 3.8];
  function echo(samples, seconds) {
    const wet = new Float32Array(samples.length + Math.round(seconds * RATE));
    let far = samples, seed = 7;
    const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const at of TOWERS.filter(t => t < seconds * 0.9)) {
      const soft = 1 - Math.exp((-2 * Math.PI * (900 + 2600 / (1 + 3 * at))) / RATE);
      for (let pass = 0; pass < 2; pass++) { let y = 0; far = far.map(x => (y += soft * (x - y))); }
      // One wall is many small walls: 60 reflections, spread wider the further it is.
      for (let i = 0; i < 60; i++) {
        const late = chance() ** 2, start = Math.round((at + late * (0.1 + at * 0.45)) * RATE);
        const g = 10 ** ((-12 * at) / seconds / 20) * (1 - late * 0.8) * (chance() < 0.5 ? -1 : 1);
        for (let j = 0, end = Math.min(far.length, wet.length - start); j < end; j++) wet[start + j] += far[j] * g;
      }
    }
    const part = 220 * (RATE / 22050); // a hundredth of a second
    const loud = s => { let most = 1e-9; for (let i = 0; i + part * 5 <= s.length; i += part) { let sum = 0; for (let j = i; j < i + part * 5; j++) sum += s[j] ** 2; most = Math.max(most, sum); } return Math.sqrt(most); };
    const g = (0.4 * loud(samples)) / loud(wet); // the first answer is 8 dB under the sound itself
    return fade(wet.map((w, i) => w * g + (samples[i] ?? 0)), 0, seconds * 0.4);
  }

  // Lays a steady sound under a short one: it comes in at the loudest moment, swells, settles a little lower and fades out.
  function under(samples, bed) {
    const heard = envelope(samples), start = heard.indexOf(Math.max(...heard)) * FRAME;
    const same = gain(loudness(samples) - loudness(bed, { loop: true })), ease = t => Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, t))) ** 2;
    return fade(samples.map((s, i) => {
      const t = (i - start) / RATE;
      return t <= 0 ? s : s + (bed[i - start] ?? 0) * same * ease(t / 0.8) * (1 - 0.35 * ease((t - 0.8) / 0.7));
    }), 0, 0.5);
  }

  const CEILING = 0.89;
  // Brings a sound to its loudness. Peaks above the ceiling are rounded off, at most 6 dB of them: more would sound broken.
  function level(samples, wanted, options) {
    const peak = samples.reduce((m, s) => Math.max(m, Math.abs(s)), 1e-9);
    const g = Math.min(gain(wanted - loudness(samples, options)), (CEILING * 2) / peak);
    const knee = CEILING / 2;
    return samples.map(s => { const x = Math.abs(s * g); return Math.sign(s) * (x <= knee ? x : knee + (CEILING - knee) * Math.tanh((x - knee) / (CEILING - knee))); });
  }

  // The PlayStation's own sound format: 28 samples at a time, 4 bits each, one of five predictors. Back and forth once,
  // and its grit is in the sound. Quiet parts stay clean, because the noise follows the level.
  const PREDICT = [[0, 0], [60 / 64, 0], [115 / 64, -52 / 64], [98 / 64, -55 / 64], [122 / 64, -60 / 64]];
  function grit(samples) {
    const out = new Float32Array(samples.length);
    let y1 = 0, y2 = 0;
    for (let at = 0; at < samples.length; at += 28) {
      let best;
      for (const [p1, p2] of PREDICT) {
        for (let shift = 0; shift <= 12; shift++) {
          const unit = 2 ** (12 - shift) / 32768, got = [];
          let a = y1, b = y2, error = 0;
          for (let i = at; i < Math.min(at + 28, samples.length); i++) {
            const guess = a * p1 + b * p2, y = guess + Math.max(-8, Math.min(7, Math.round((samples[i] - guess) / unit))) * unit;
            error += (y - samples[i]) ** 2; b = a; a = y; got.push(y);
            if (best && error >= best.error) break;
          }
          if (!best || error < best.error) best = { error, got, a, b };
        }
      }
      out.set(best.got, at); y1 = best.a; y2 = best.b;
    }
    return out;
  }

  // --- All of it

  function finish({ samples, rate }, { loop = false, one = false, lead, longest = Infinity, speed = 1, volume = -20, overlap = 3, echo: tail = 0 } = {}, bed) {
    let s = trim(highpass(resample(samples, rate, speed), 35), { one, lead, loop });
    const cut = s.length > longest * RATE;
    if (cut) s = s.slice(0, longest * RATE);
    s = loop ? closeLoop(s, overlap) : fade(s, 0.002, cut ? Math.min(0.25, longest / 3) : 0.03);
    if (bed) s = under(s, trim(highpass(resample(bed.samples, bed.rate), 35), { loop: true }));
    if (tail) s = echo(s, tail);
    const done = level(s, volume, { loop });
    return gritty ? grit(done) : done;
  }

  // How much of the music is each of the twelve notes, from C to B. Listens from C3 to B5.
  function notes(samples) {
    const size = 8192 * (RATE / 22050), share = new Float64Array(12), window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
    for (let at = 0; at + size <= samples.length; at += size) {
      for (let n = 48; n < 84; n++) {
        const k = 2 * Math.cos((2 * Math.PI * 440 * 2 ** ((n - 69) / 12)) / RATE);
        let a = 0, b = 0;
        for (let i = 0; i < size; i++) { const c = samples[at + i] * window[i] + k * a - b; b = a; a = c; }
        share[n % 12] += Math.sqrt(Math.max(0, a * a + b * b - k * a * b));
      }
    }
    const all = share.reduce((sum, x) => sum + x, 0) || 1;
    return Array.from(share, x => x / all);
  }

  // What can be measured without ears.
  function inspect(samples, { loop = false, volume, key, speed = 1 } = {}) {
    let peak = 0, clipped = 0;
    const steps = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      peak = Math.max(peak, Math.abs(samples[i])); if (Math.abs(samples[i]) >= 0.999) clipped++;
      if (i) steps[i] = Math.abs(samples[i] - samples[i - 1]);
    }
    const loud = loudness(samples, { loop }), last = samples.length - 1, problems = [];
    if (peak < 0.02 || loud < -50) problems.push('almost silent');
    if (clipped) problems.push(`${clipped} clipped samples`);
    if (!loop && Math.abs(samples[last]) > 0.01) problems.push('ends with a click');
    if (loop) {
      // The jump from the last sample to the first must be no bigger than the jumps just before and after it.
      const near = [...steps.subarray(1, 400), ...steps.subarray(last - 400)].reduce((m, s) => Math.max(m, s), 0.003);
      if (Math.abs(samples[0] - samples[last]) > near * 1.5) problems.push('the loop point clicks');
      // Long quiet gaps are fine, nothing at all is not.
      let hole = 0, longest = 0;
      for (const l of envelope(samples)) { hole = l < Math.max(loud - 40, -75) ? hole + 1 : 0; longest = Math.max(longest, hole); }
      if (longest > 100) problems.push(`${(longest / 100).toFixed(1)} s of nothing in the middle`);
    }
    if (volume !== undefined && Math.abs(loud - volume) > 3) problems.push(`${Math.abs(loud - volume).toFixed(0)} dB too ${loud < volume ? 'quiet' : 'loud'}`);
    // The music model often plays major when it was asked for minor, and major sounds hopeful. Two notes tell: the third,
    // and whether the key's own note outweighs the one below it. A minor and C major differ only in that: A C E, or C E G.
    const [, note, sign] = /^([A-G])(#|b)? minor$/.exec(key ?? '') ?? [];
    if (note && speed === 1) { // another speed is another key
      const root = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[note] + (sign === '#') - (sign === 'b') + 12, share = notes(samples);
      const [own, sad, glad, below] = [0, 3, 4, 10].map(n => share[(root + n) % 12]);
      if (glad > sad + 0.03 || below > own) problems.push(`sounds major, not ${key}`);
    }
    return { seconds: samples.length / RATE, peak, loudness: loud, problems };
  }

  return { RATE, wav, resample, envelope, trim, fade, closeLoop, loudness, echo, under, level, grit, finish, notes, inspect };
}
