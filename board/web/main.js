import { createCanvas } from './canvas.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k in node && k !== 'style') node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...kids.filter(k => k !== null && k !== undefined && k !== false));
  return node;
};
const STATUS = { empty: 'Empty', draft: 'Draft', review: 'Needs you', changes: 'Claude is changing it', approved: 'Approved' };
const COLORS = { yellow: '#ffe98a', pink: '#ffc7d6', green: '#c4ecc0', blue: '#c5dcff' };
const WIDTH = 360, GAP = 24, PAD = 28, BETWEEN = 130;
// Which stages share a column on the canvas, and how many cards wide each one is.
const COLUMNS = [[['Idea', 1], ['Decisions', 1]], [['Design', 2]], [['Game and level design', 3]], [['Rough version', 2], ['Settings', 2]], [['Look and sound', 3]], [['Final build', 2]]];
const STEPS = [['Idea', ['idea']], ['Design', ['story', 'loop', 'controls', 'style']], ['Fun and map', ['fun', 'level'], 'Game and level design'], ['Rough version', ['rough']], ['Look and sound', ['world', 'characters', 'sound', 'look']], ['Final build', ['final']]];

let started = null;
let slug = null, game = null, etag = null, boxes = {};
const drafts = new Map(), noteDrafts = new Map(), conflicts = new Set(), timers = new Map();
const nodes = new Map(); // key -> { node, sig }

function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }
async function call(path, options = {}) {
  const res = await fetch(`/api/games${path}`, { ...options, headers: { 'x-game-studio': '1', ...options.headers } });
  const board = res.headers.get('x-board');
  started ??= board;
  // The board was updated. Load the new page once nothing typed would be lost.
  if (board && board !== started && !drafts.size && !noteDrafts.size && $('player').hidden && !/^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)) location.reload();
  if (res.status === 304) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'The board did not answer.'), { status: res.status });
  if (!options.method && slug && path === `/${slug}`) etag = res.headers.get('etag') ?? etag;
  return data;
}
const send = (path, body, method = 'POST') => call(`/${slug}${path}`, { method, body: JSON.stringify(body) });
const attempt = work => work().then(() => refresh(true), e => notice(e.message));

async function refresh(force = false) {
  if (!slug) return;
  const asked = slug;
  try {
    const next = await call(`/${asked}`, { headers: !force && etag ? { 'if-none-match': etag } : {} });
    if (next && asked === slug) { game = next; render(); }
    if ($('notice').dataset.offline) { delete $('notice').dataset.offline; notice(''); }
  } catch (e) {
    $('notice').dataset.offline = '1';
    notice(e.status ? e.message : 'The board is not running. Start it with: bin/studio up');
  }
}

const cardOf = id => game.cards.find(c => c.id === id);
// Notes, verdicts and approvals don't touch the text, so a stale revision is simply tried again.
async function change(id, patch, retry = true) {
  try {
    await send(`/cards/${id}`, { rev: cardOf(id).rev, ...patch }, 'PUT');
    await refresh(true);
    return true;
  } catch (e) {
    if (e.status !== 409) { notice(e.message); return false; }
    await refresh(true);
    if (retry && patch.body === undefined) return change(id, patch, false);
    if (patch.body !== undefined) { conflicts.add(id); render(); }
    return false;
  }
}
function later(key, wait, work) { clearTimeout(timers.get(key)); timers.set(key, setTimeout(work, wait)); }
async function saveBody(id) {
  clearTimeout(timers.get(`body:${id}`));
  if (!drafts.has(id) || conflicts.has(id)) return;
  const text = drafts.get(id);
  if (text === cardOf(id).body || await change(id, { body: text })) { if (drafts.get(id) === text) drafts.delete(id); }
}

const nice = name => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
const media = (kind, f) => `/media/${slug}/${kind}/${f.name}?v=${f.v}`;
const grow = area => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; };

function judge(card, kind, file) {
  const given = card.verdicts?.[`${kind}/${file.name}`];
  const current = given && given.v === file.v ? given.ok : null;
  const button = (ok, label, cls) => el('button', { type: 'button', class: cls, 'aria-pressed': String(current === ok), 'aria-label': `${label}: ${nice(file.name)}`, onclick: () => change(card.id, { verdict: { kind, name: file.name, ok } }) }, label);
  return el('span', { class: 'judge' }, button(true, 'Good', 'yes'), button(false, 'No', 'no'));
}
function settings(card) {
  return card.fields.map(f => {
    const out = el('output', {}, `${f.value}${f.unit ? ` ${f.unit}` : ''}`);
    const range = el('input', { type: 'range', min: f.min, max: f.max, step: f.step, 'aria-label': f.label, oninput: () => {
      f.value = Number(range.value);
      out.textContent = `${f.value}${f.unit ? ` ${f.unit}` : ''}`;
      later('settings', 200, () => change('settings', { fields: card.fields }));
    } });
    range.value = f.value;
    return el('div', { class: 'setting' }, el('div', { class: 'row spread' }, el('span', {}, f.label), out), range);
  });
}
function buildInfo() {
  if (!game.build) return [el('p', { class: 'hint' }, 'No build yet.')];
  const names = game.build.outdated.map(id => cardOf(id).title.toLowerCase());
  return [el('p', { class: 'hint' }, `Built ${new Date(game.build.at).toLocaleString()}.`), names.length ? el('p', { class: 'note' }, `Outdated: ${names.join(', ')} changed since.`) : ''];
}

function cardNode(card) {
  const special = ['idea', 'settings', 'decisions'].includes(card.id);
  const playable = card.id === 'rough' ? !!game.build : card.id === 'final' && game.build?.kind === 'final';
  const noteBox = el('textarea', { rows: 2, id: `note-${card.id}`, 'aria-label': `Note on ${card.title}`, placeholder: 'Tell Claude what to change', value: noteDrafts.get(card.id) ?? '', oninput: e => { noteDrafts.set(card.id, e.target.value); grow(noteBox); } });
  const sendNote = async status => {
    const note = noteBox.value.trim();
    if (!note) return noteBox.focus();
    if (await change(card.id, status ? { note, status } : { note })) { noteDrafts.delete(card.id); noteBox.value = ''; }
  };
  const approve = async () => { await saveBody(card.id); if (!conflicts.has(card.id)) change(card.id, { status: 'approved' }); };
  const canApprove = !special && !['approved', 'empty'].includes(card.status);
  return el('article', { class: `card${card.status === 'review' ? ' wait' : ''}` },
    el('div', { class: 'grip', 'data-grip': '' }, el('h3', {}, card.title), special || card.status === 'empty' ? null : el('span', { class: `pill ${card.status}` }, STATUS[card.status])),
    el('p', { class: 'hint' }, card.hint),
    card.id === 'settings' ? (card.fields.length ? el('div', { class: 'settings' }, ...settings(card)) : el('p', { class: 'hint' }, 'Sliders appear here with the first playable version.'))
      : el('textarea', { class: 'body', rows: 1, id: `body-${card.id}`, 'aria-label': card.title, placeholder: card.id === 'idea' ? 'I want a game where…' : 'Nothing here yet. Write it yourself or let Claude start.', value: drafts.get(card.id) ?? card.body,
        oninput: e => { drafts.set(card.id, e.target.value); grow(e.target); arrange(); later(`body:${card.id}`, 900, () => saveBody(card.id)); }, onblur: () => saveBody(card.id) }),
    conflicts.has(card.id) && el('div', { class: 'conflict' }, el('span', {}, 'Claude changed this card while you were typing. Claude’s version:'), el('div', { class: 'note' }, card.body || '(empty)'),
      el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => { conflicts.delete(card.id); saveBody(card.id).then(render); } }, 'Keep mine'), el('button', { type: 'button', onclick: () => { conflicts.delete(card.id); drafts.delete(card.id); render(); } }, 'Use Claude’s'))),
    ['rough', 'final'].includes(card.id) && playable && el('div', { style: 'display:grid;gap:8px;justify-items:start' }, ...buildInfo(), el('button', { type: 'button', class: 'primary', onclick: play }, 'Play'),
      game.report && el('ul', { class: 'checks' }, ...game.report.checks.map(c => el('li', {}, el('span', { class: c.ok ? 'ok' : 'bad' }, c.ok ? 'Pass' : 'Fail'), el('span', {}, `${c.name}${c.detail ? `: ${c.detail}` : ''}`))))),
    card.id === 'sound' && game.sounds.length > 0 && el('div', { class: 'sounds' }, ...game.sounds.map(s => el('div', { class: 'sound' }, el('span', {}, nice(s.name)), judge(card, 'sounds', s), el('audio', { controls: true, preload: 'none', src: media('sounds', s), 'aria-label': nice(s.name) })))),
    card.notes.length > 0 && el('div', { class: 'notes' }, ...card.notes.map(n => el('div', { class: `note ${n.by}` }, el('b', {}, n.by === 'claude' ? 'Claude' : 'You'), n.text))),
    card.id !== 'idea' && noteBox,
    card.id !== 'idea' && el('div', { class: 'row' }, canApprove && el('button', { type: 'button', class: 'primary', onclick: approve }, 'Approve'), canApprove && el('button', { type: 'button', onclick: () => sendNote('changes') }, 'Ask for changes'), el('button', { type: 'button', onclick: () => sendNote() }, 'Add note')));
}
// A map needs room: it is as wide as its whole stage and never cropped.
const isMap = key => key.startsWith('shot:level-map');
const shotNode = (card, s) => el('figure', { class: `picture shot${isMap(`shot:${s.name}`) ? ' map' : ''}`, 'data-grip': '' }, el('img', { src: media('shots', s), alt: nice(s.name), draggable: false, onload: () => arrange() }), el('figcaption', {}, nice(s.name.slice(card.id.length + 1)), judge(card, 'shots', s)));
const photoNode = p => el('figure', { class: 'picture', 'data-grip': '' }, el('img', { src: media('photos', p), alt: nice(p.name), draggable: false, onload: () => arrange() }), el('figcaption', {}, 'Your photo', el('button', { type: 'button', class: 'small', onclick: () => attempt(() => call(`/${slug}/photos/${p.name}`, { method: 'DELETE' })) }, 'Remove')));
function stickyNode(n) {
  const save = () => { clearTimeout(timers.get(n.id)); if (area.value !== n.text) { n.text = area.value; send('/stickies', { id: n.id, text: area.value }).catch(e => notice(e.message)); } };
  const area = el('textarea', { id: `sticky-${n.id}`, 'aria-label': 'Sticky note', placeholder: 'Write anything', value: n.text, oninput: () => { grow(area); later(n.id, 700, save); }, onblur: save });
  return el('div', { 'data-grip': '' }, area, el('div', { class: 'row spread' }, el('span', {}, n.by === 'claude' ? 'Claude' : 'You'),
    el('span', { class: 'row', style: 'gap:4px' }, ...Object.entries(COLORS).map(([c, hex]) => el('button', { type: 'button', class: 'dot', style: `background:${hex}`, 'aria-label': `Make it ${c}`, onclick: () => attempt(() => send('/stickies', { id: n.id, color: c })) })), el('button', { type: 'button', class: 'small', onclick: () => attempt(() => send('/stickies', { id: n.id, remove: true })) }, 'Delete'))));
}

// An item someone is typing in, dragging, or listening to is left alone until they are done.
const inUse = node => node.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) || node.classList.contains('dragging') || [...node.querySelectorAll('audio')].some(a => !a.paused);
function keep(key, data, make, cls = '') {
  const sig = JSON.stringify(data);
  const old = nodes.get(key);
  if (old && (old.sig === sig || (inUse(old.node) && !conflicts.has(key.slice(5))))) return old.node;
  const node = old?.node ?? el('div', { 'data-key': key });
  const focus = node.contains(document.activeElement) ? document.activeElement.id : null;
  node.className = `item ${cls}`;
  node.replaceChildren(make());
  if (!old) $('items').append(node);
  nodes.set(key, { node, sig });
  for (const area of node.querySelectorAll('textarea')) grow(area);
  if (focus) $(focus)?.focus({ preventScroll: true });
  return node;
}

function render() {
  const seen = new Set();
  const put = (key, ...rest) => { seen.add(key); return keep(key, ...rest); };
  for (const card of game.cards) {
    const extra = ['rough', 'final'].includes(card.id) ? [game.build, game.report] : card.id === 'sound' ? game.sounds : 0;
    put(`card:${card.id}`, [card, extra, conflicts.has(card.id)], () => cardNode(card));
  }
  for (const p of game.photos) put(`photo:${p.name}`, p, () => photoNode(p));
  for (const s of game.shots) { const card = cardOf(s.name.split('-')[0]); if (card) put(`shot:${s.name}`, [s, card.verdicts[`shots/${s.name}`]], () => shotNode(card, s)); }
  for (const n of game.stickies) put(`sticky:${n.id}`, [n.text, n.color, n.by], () => stickyNode(n), `sticky ${n.color}`);
  for (const [key, { node }] of nodes) if (!seen.has(key)) { node.remove(); nodes.delete(key); }
  arrange();
  header();
}

// Items nobody moved flow into their stage. A moved one stays where it was put.
function arrange() {
  if (!game) return;
  const at = (key, x, y) => { const n = nodes.get(key).node; if (!n.classList.contains('dragging')) { n.style.left = `${x}px`; n.style.top = `${y}px`; } return n.offsetHeight; };
  const frames = [];
  let x = 0;
  boxes = {};
  for (const column of COLUMNS) {
    let y = 0, widest = 0;
    for (const [stage, cols] of column) {
      const keys = game.cards.filter(c => c.stage === stage).flatMap(c => [`card:${c.id}`, ...(c.id === 'idea' ? game.photos.map(p => `photo:${p.name}`) : []), ...game.shots.filter(s => s.name.startsWith(`${c.id}-`)).map(s => `shot:${s.name}`)]).sort((a, b) => isMap(a) - isMap(b));
      const heights = Array(cols).fill(y + PAD);
      for (const key of keys) {
        const moved = game.layout[key];
        const wide = cols * WIDTH + (cols - 1) * GAP;
        if (isMap(key)) nodes.get(key).node.style.width = `${wide}px`;
        nodes.get(key).node.classList.toggle('moved', Boolean(moved));
        if (moved) { at(key, moved.x, moved.y); continue; }
        if (isMap(key)) {
          let top = Math.max(...heights);
          const tall = nodes.get(key).node.offsetHeight;
          for (const other of keys.filter(k => isMap(k) && game.layout[k])) { // go below a map that was put here by hand
            const spot = game.layout[other], end = spot.y + nodes.get(other).node.offsetHeight;
            if (Math.abs(spot.x - x - PAD) < wide && spot.y < top + tall && end > top) top = end + GAP;
          }
          heights.fill(top + at(key, x + PAD, top) + GAP);
          continue;
        }
        const c = heights.indexOf(Math.min(...heights));
        heights[c] += at(key, x + PAD + c * (WIDTH + GAP), heights[c]) + GAP;
      }
      const box = { x, y, w: cols * WIDTH + (cols - 1) * GAP + PAD * 2, h: Math.max(200, Math.max(...heights) - GAP + PAD - y) };
      boxes[stage] = box;
      frames.push([stage, box]);
      widest = Math.max(widest, box.w);
      y += box.h + 90;
    }
    x += widest + BETWEEN;
  }
  for (const n of game.stickies) at(`sticky:${n.id}`, n.x, n.y);
  $('frames').replaceChildren(...frames.map(([stage, b]) => el('div', { class: 'frame', style: `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px` }, el('b', {}, stage))));
  const line = (a, b) => `<path marker-end="url(#tip)" d="M${a.x + a.w + 8} 120 L${b.x - 16} 120"/>`;
  $('arrows').innerHTML = `<defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z"/></marker></defs>${COLUMNS.slice(1).map((c, i) => line(boxes[COLUMNS[i][0][0]], boxes[c[0][0]])).join('')}`;
}

function header() {
  const waiting = game.cards.filter(c => c.status === 'review');
  $('waiting').hidden = !waiting.length;
  $('waiting').textContent = `${waiting.length} need${waiting.length === 1 ? 's' : ''} you`;
  $('waiting').onclick = () => zoomTo(`card:${waiting[0].id}`);
  $('play').hidden = !game.build;
  document.title = `${waiting.length ? `(${waiting.length}) ` : ''}${game.title}`;
  $('steps').replaceChildren(...STEPS.map(([name, ids, stage = name]) => {
    const cards = ids.map(cardOf);
    const state = cards.some(c => c.status === 'review') ? 'wait' : cards.some(c => c.status !== 'empty') && cards.every(c => c.status === 'approved' || (c.id === 'idea' && c.body) || (c.status === 'empty' && !c.gate)) ? 'done' : cards.some(c => c.status !== 'empty') ? 'work' : '';
    const said = { wait: 'needs you', done: 'done', work: 'in progress', '': 'not started' }[state];
    return el('li', { class: state }, el('button', { type: 'button', title: `${name}: ${said}`, 'aria-label': `${name}: ${said}`, onclick: () => canvas.showBox(boxes[stage]) }, name));
  }));
  const now = game.now;
  $('now').hidden = !now?.text;
  if (now?.text) { $('nowtext').textContent = `Claude: ${now.text}`; $('nowbar').hidden = !now.total; $('nowbar').max = now.total || 1; $('nowbar').value = now.done; }
  $('events').replaceChildren(...game.events.map(e => el('li', {}, el('time', {}, new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })),
    e.card === 'progress' ? `Claude: ${e.what}` : `${e.by === 'claude' ? 'Claude' : 'You'} ${e.what}${e.card === 'canvas' ? '' : ` (${cardOf(e.card)?.title.toLowerCase() ?? e.card})`}${e.text ? `: ${e.text.slice(0, 140)}` : ''}`)));
}
function zoomTo(key) { const n = nodes.get(key).node; canvas.showBox({ x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }); }
function showAll() {
  const all = [...Object.values(boxes), ...[...nodes.values()].map(({ node: n }) => ({ x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }))];
  const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y)) - 40;
  canvas.showBox({ x, y, w: Math.max(...all.map(b => b.x + b.w)) - x, h: Math.max(...all.map(b => b.y + b.h)) - y });
}

const canvas = createCanvas({
  view: $('view'), world: $('world'),
  onView: v => { $('level').textContent = `${Math.round(v.z * 100)}%`; if (slug) later('view', 300, () => { try { localStorage.setItem(`view:${slug}`, JSON.stringify(v)); } catch { /* private window */ } }); },
  onDrop: (key, spot) => attempt(async () => {
    if (key.startsWith('sticky:')) { Object.assign(game.stickies.find(n => n.id === key.slice(7)), spot); return send('/stickies', { id: key.slice(7), ...spot }); }
    game.layout[key] = spot;
    return send('/layout', { key, ...spot }, 'PUT');
  }),
  onEmptyDouble: addSticky,
});
async function addSticky(spot) {
  if (!slug) return;
  try { const n = await send('/stickies', { text: '', x: spot.x - 20, y: spot.y - 20 }); await refresh(true); $(`sticky-${n.id}`)?.focus({ preventScroll: true }); } catch (e) { notice(e.message); }
}
async function upload(files, spot) {
  notice('');
  let i = 0;
  for (const file of files) {
    try {
      const { name } = await call(`/${slug}/photos`, { method: 'POST', body: file, headers: { 'x-file-name': encodeURIComponent(file.name || 'pasted') } });
      if (spot) await send('/layout', { key: `photo:${name}`, x: spot.x + 30 * i, y: spot.y + 30 * i++ }, 'PUT');
    } catch (e) { notice(`${file.name}: ${e.message}`); }
  }
  refresh(true);
}
const hasFiles = e => [...(e.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); $('view').classList.add('over'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('view').classList.remove('over'); });
addEventListener('drop', e => { if (hasFiles(e)) { e.preventDefault(); $('view').classList.remove('over'); if (slug) upload(e.dataTransfer.files, canvas.toWorld(e.clientX, e.clientY)); } });
addEventListener('paste', e => { const images = [...(e.clipboardData?.files ?? [])].filter(f => f.type.startsWith('image/')); if (slug && images.length) { e.preventDefault(); upload(images, canvas.center()); } });

$('sticky').onclick = () => addSticky(canvas.center());
$('addphoto').onclick = () => slug && $('file').click();
$('file').onchange = () => { upload($('file').files); };
$('in').onclick = () => canvas.zoom(1.25); $('out').onclick = () => canvas.zoom(0.8); $('level').onclick = () => canvas.zoom(1); $('fit').onclick = () => game && showAll();

function play() {
  $('player').hidden = false;
  $('frame').src = `/play/${slug}/?v=${encodeURIComponent(game.build.at)}`;
  $('playinfo').replaceChildren(...buildInfo());
  $('playsettings').replaceChildren(...settings(cardOf('settings')));
  $('frame').onload = () => $('frame').contentWindow?.focus();
}
$('play').onclick = play;
$('stop').onclick = () => { $('player').hidden = true; $('frame').src = 'about:blank'; nodes.get('card:settings').sig = ''; render(); };
$('playnote').onsubmit = async e => {
  e.preventDefault();
  const note = $('playtext').value.trim();
  if (note && await change(game.build?.kind === 'final' ? 'final' : 'rough', { note })) $('playtext').value = '';
};

async function open(next) {
  if (slug) for (const id of [...drafts.keys()]) await saveBody(id);
  slug = next; game = null; etag = null;
  for (const m of [drafts, noteDrafts, conflicts]) m.clear();
  for (const { node } of nodes.values()) node.remove();
  nodes.clear();
  document.querySelector('.start')?.remove();
  history.replaceState(null, '', `#${slug}`);
  $('games').value = slug;
  await refresh(true);
  if (!game) return;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(`view:${slug}`)); } catch { /* private window */ }
  if (saved) canvas.set(saved); else showAll();
}
async function loadGames(pick) {
  const games = await call('');
  $('games').replaceChildren(...games.map(g => el('option', { value: g.slug }, g.title)));
  $('games').hidden = !games.length;
  const wanted = pick ?? location.hash.slice(1);
  if (games.length) return open(games.some(g => g.slug === wanted) ? wanted : games[0].slug);
  $('view').append(el('div', { class: 'start' }, el('h2', {}, 'Start with an idea'), el('p', {}, 'Give it a working title. Then write one rough sentence and drop in a few photos.'), el('button', { class: 'primary', type: 'button', onclick: () => $('newgame').showModal() }, 'New game')));
}
$('games').onchange = e => open(e.target.value);
$('new').onclick = () => $('newgame').showModal();
$('newgame').onclose = async () => {
  const title = $('newtitle').value.trim();
  if ($('newgame').returnValue !== 'ok' || !title) return;
  $('newtitle').value = '';
  try { notice(''); await loadGames((await call('', { method: 'POST', body: JSON.stringify({ title }) })).slug); } catch (e) { notice(e.message); }
};
loadGames().catch(e => notice(e.message));
setInterval(() => { if (!document.hidden) refresh(); }, 1500);
