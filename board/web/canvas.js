// The canvas: panning, zooming and dragging. It knows positions, not what the items mean.
const MIN = 0.12, MAX = 2;

export function createCanvas({ view, world, onView, onDrop, onEmptyDouble }) {
  let v = { x: 0, y: 0, z: 1 };
  const show = () => {
    world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
    // The dots move with the canvas, and spread out when zoomed far out so they don't turn to grey.
    const gap = 24 * v.z * (v.z < 0.45 ? 4 : 1);
    view.style.backgroundSize = `${gap}px ${gap}px`;
    view.style.backgroundPosition = `${v.x}px ${v.y}px`;
    onView(v);
  };
  const set = next => { v = { x: next.x, y: next.y, z: Math.min(MAX, Math.max(MIN, next.z)) }; show(); };
  const zoomAt = (px, py, z) => { z = Math.min(MAX, Math.max(MIN, z)); set({ x: px - ((px - v.x) * z) / v.z, y: py - ((py - v.y) * z) / v.z, z }); };
  const toWorld = (cx, cy) => { const r = view.getBoundingClientRect(); return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }; };
  const center = () => { const r = view.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); };
  const show_box = (b, limit = 1) => {
    const r = view.getBoundingClientRect(), pad = 50;
    const z = Math.min(limit, (r.width - pad * 2) / b.w, (r.height - pad * 2 - 40) / b.h);
    set({ z, x: (r.width - b.w * z) / 2 - b.x * z, y: Math.max(pad, (r.height - b.h * z) / 2) - b.y * z });
  };

  view.addEventListener('wheel', e => {
    // A list or a text box that can scroll keeps its own wheel.
    if (!e.ctrlKey && !e.metaKey && e.target.closest('[data-scroll]')) return;
    e.preventDefault();
    const r = view.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - r.left, e.clientY - r.top, v.z * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)));
    else set({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
  }, { passive: false });

  view.addEventListener('pointerdown', e => {
    if (e.button > 1) return;
    const control = e.target.closest('button, textarea, input, audio, select, a');
    const handle = e.button === 0 && !control ? e.target.closest('[data-grip]') : null;
    const item = handle?.closest('.item');
    if (!item && (control || e.target.closest('.item')) && e.button === 0) return;
    if (!item && document.activeElement !== document.body) document.activeElement?.blur?.();
    const from = { x: e.clientX, y: e.clientY }, was = item ? { x: item.offsetLeft, y: item.offsetTop } : { ...v };
    let moved = false;
    const move = m => {
      const dx = m.clientX - from.x, dy = m.clientY - from.y;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      if (item) { item.classList.add('dragging'); item.style.left = `${was.x + dx / v.z}px`; item.style.top = `${was.y + dy / v.z}px`; }
      else { view.classList.add('pan'); set({ ...was, x: was.x + dx, y: was.y + dy }); }
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      view.classList.remove('pan'); item?.classList.remove('dragging');
      if (item && moved) onDrop(item.dataset.key, { x: item.offsetLeft, y: item.offsetTop });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  view.addEventListener('dblclick', e => { if (!e.target.closest('.item')) onEmptyDouble(toWorld(e.clientX, e.clientY)); });
  // Tabbing to something off screen makes the browser scroll the view. Move the canvas there instead.
  view.addEventListener('scroll', () => { const { scrollLeft: x, scrollTop: y } = view; if (x || y) { view.scrollTo(0, 0); set({ ...v, x: v.x - x, y: v.y - y }); } });

  return { set, get: () => v, toWorld, center, showBox: show_box, zoom: factor => { const r = view.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, factor === 1 ? 1 : v.z * factor); } };
}
