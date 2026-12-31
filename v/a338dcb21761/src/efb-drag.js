// The tablet (EFB) floats above the cockpit in the wide layout and can be moved: drag it by its bezel
// or its title strip (mouse or touch), double-click there to put it back. Where it is, as an offset
// from where style.css places it, in the stage's own units (the stage is drawn at 1440 x 900 and
// scaled to the window), is remembered per viewer. Only transforms move it. The stacked layout ignores
// all of this (style.css only applies the offset in the wide layout).

export const EFB_POS_KEY = 'cockpit.efb-position';
// How far a press must move before it counts as a drag (screen pixels): a click stays a click.
const DRAG_START = 4;

// A pointer's movement on the screen, in the stage's units (the stage is scaled by `scale`).
export function toStage(dx, dy, scale) {
  const s = scale > 0 && Number.isFinite(scale) ? scale : 1;
  return { x: dx / s, y: dy / s };
}

// The offset that keeps the tablet whole inside the stage. offset: wanted {x, y}; base: the tablet's
// box where style.css puts it (no offset), {left, top, width, height}, in stage units; bounds: the
// stage {width, height}. A tablet bigger than the stage keeps its top left corner in.
export function clampOffset(offset, base, bounds) {
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
  const x = Number.isFinite(offset?.x) ? offset.x : 0;
  const y = Number.isFinite(offset?.y) ? offset.y : 0;
  return {
    x: Math.round(clamp(x, -base.left, bounds.width - base.left - base.width) * 10) / 10 + 0, // (never -0)
    y: Math.round(clamp(y, -base.top, bounds.height - base.top - base.height) * 10) / 10 + 0,
  };
}

// A remembered position: {x, y} (finite numbers, within one stage of the default), or null.
export function parseSavedPosition(text) {
  if (typeof text !== 'string') return null;
  let v;
  try { v = JSON.parse(text); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const ok = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 2000;
  return ok(v.x) && ok(v.y) ? { x: v.x, y: v.y } : null;
}

// efb: the tablet; handle(target): true where a press may move it (its bezel, its title strip);
// stage: the scaled stage; wide(): true in the wide layout; storage: localStorage (or null).
export function createEfbDrag(efb, { stage, handle, wide, storage = null }) {
  let offset = { x: 0, y: 0 };
  const apply = () => {
    efb.style.setProperty('--efb-x', `${offset.x}px`);
    efb.style.setProperty('--efb-y', `${offset.y}px`);
  };
  // The stage's scale and the tablet's box without its offset, both measured on the page.
  const measure = () => {
    const s = stage.getBoundingClientRect();
    const scale = stage.offsetWidth > 0 ? s.width / stage.offsetWidth : 1;
    const e = efb.getBoundingClientRect();
    const base = { left: (e.left - s.left) / scale - offset.x, top: (e.top - s.top) / scale - offset.y, width: e.width / scale, height: e.height / scale };
    return { scale, base, bounds: { width: stage.offsetWidth, height: stage.offsetHeight } };
  };
  const save = () => {
    try {
      if (offset.x || offset.y) storage?.setItem(EFB_POS_KEY, JSON.stringify(offset));
      else storage?.removeItem(EFB_POS_KEY);
    } catch { /* private window: not remembered */ }
  };
  // Where the viewer left it; kept inside the stage whenever the page is laid out wide (and again
  // each time the stage or the tablet changes size: the cockpit shown, the window resized).
  let want = null;
  try { want = parseSavedPosition(storage?.getItem(EFB_POS_KEY)); } catch { /* not remembered */ }
  want ??= { x: 0, y: 0 };
  const settle = () => {
    if (!wide() || press?.moving) return;
    const { base, bounds } = measure();
    if (!(base.width > 0)) return; // not shown yet
    offset = clampOffset(want, base, bounds);
    apply();
  };
  apply();

  let press = null;
  efb.addEventListener('pointerdown', (e) => {
    if (!wide() || e.button !== 0 || !handle(e.target)) return;
    const m = measure();
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { ...offset }, m, moving: false };
    efb.setPointerCapture?.(e.pointerId);
    e.preventDefault(); // no text selection, no page scroll
  });
  efb.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x;
    const dy = e.clientY - press.y;
    if (!press.moving && Math.hypot(dx, dy) < DRAG_START) return;
    if (!press.moving) { press.moving = true; efb.classList.add('dragging'); }
    const d = toStage(dx, dy, press.m.scale);
    offset = clampOffset({ x: press.from.x + d.x, y: press.from.y + d.y }, press.m.base, press.m.bounds);
    apply();
  });
  const end = (e) => {
    if (!press || e.pointerId !== press.id) return;
    if (press.moving) { want = { ...offset }; save(); }
    press = null;
    efb.classList.remove('dragging');
  };
  efb.addEventListener('pointerup', end);
  efb.addEventListener('pointercancel', end);
  efb.addEventListener('dblclick', (e) => {
    if (!wide() || !handle(e.target)) return;
    want = offset = { x: 0, y: 0 };
    apply();
    save();
  });
  if (typeof ResizeObserver === 'function') {
    const watch = new ResizeObserver(settle);
    watch.observe(stage);
    watch.observe(efb);
  }
  settle();
  return { settle, offset: () => ({ ...offset }) };
}
