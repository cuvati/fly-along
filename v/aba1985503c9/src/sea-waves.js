// Small waves on the open sea, low down only (the desk's pick of 24 Dec 2026, made at Remy's request, from the sketch
// of docs/2026-12-23-sea-texture/, its option A): on the climb out and on the approach, a few thin pale crests lying
// on the water, coming towards us at the water's own pace. From WAVES_FT[0] they fade and by WAVES_FT[1] they are gone:
// from high up no single wave shows, and the sea is plain. On the flights over the islands family's ocean only
// (shapes.ocean: New York → Bermuda, Bermuda → St Maarten, St Maarten → Panama).
//
// WHERE. Each wave has a fixed place on the earth: a cell of a grid over the map (Mercator, so a cell is square
// everywhere), whether it has one, where in it, its shape and size all from the cell's number by a hash. Nothing is
// random per flight, so a pause, ×4 and a chapter's jump show the same sea at the same place. Their crests lie across
// the wind, which the runway in use looks into: `along`, the caller's.
//
// HOW IT MOVES. From where we are, how high and which way we look, as the ground there is drawn (the caller's `eye`:
// the departure's shore, New York's land and the arrival's island each have their own scale of height), eased onto the
// sea's dipped edge. A crest is drawn once and moved by one matrix: the water's own perspective at its place, but its
// thickness, held to a pixel or two (THICK), so it is never a hair far off nor a slab under the side window.
//
// ITS SIZE. The grid comes in sizes, each twice the last, and a size shows where one of its cells is CELL_PX across on
// the glass: coming in over an octave's OVERLAP while the size before it goes, by its place alone, so everywhere on
// the water has about as many as anywhere else and none appears or goes at once.
import { hash } from './cumulus-sea.js';
import { createFramePace } from './frame-pace.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const RAD = Math.PI / 180;

export const WAVES_FT = Object.freeze([7000, 13000]);
// Coming in over the first of the climb (ft over the field; from the ground's own view to the climb's true one,
// windscreen.js GROUND_MORPH_FT, they would slide on it), and going over the last of the approach.
export const WAVES_UP = Object.freeze([1000, 1900]);
export const WAVES_DOWN = Object.freeze([150, 500]);
export const STRENGTH = 0.6;
// The share of the cells with a wave.
export const SHARE = 0.72;
// How wide a size's cell is on the glass where it starts to show (px), and how much of an octave it takes to come.
export const CELL_PX = 165;
export const OVERLAP = 0.6;
// Nothing within the first px of the sea's edge, whole after the second; and nothing lower than SEEN_DOWN (the side
// window in a bank), across SEEN.
export const EDGE = Object.freeze([9, 24]);
export const SEEN = Object.freeze([-520, 2680]);
export const SEEN_DOWN = 640;
// A crest's half length (of its cell) and its thickness (px: at the sea's edge, and THICK_AT px down and beyond).
const HALF = Object.freeze([0.034, 0.056]);
const THICK = Object.freeze([0.9, 2.4]);
const THICK_AT = 200;
// A crest seen nearly end on stands on the glass instead of lying on the water, a scratch: it fades out between these
// slopes (down over across), by where we are and look alone, so it goes and comes back with the turn.
export const STEEP = Object.freeze([0.2, 0.5]);
export const MOVES_PER_S = 20;
const STILL_PX = 0.12; // a wave none of whose edges has moved by this is not written again
const FAINTEST = 0.03; // and one fainter than this is not drawn
const SMALLEST = -8; // the grid's sizes: 2^n NM

// --- The shapes, drawn once: 1000 units half a crest long, 1000 thick (along the crest, and away from us) -----------
// A crest: pointed at both ends, bowed, its thickest a little off its middle; most have a smaller one behind.
const SHAPES = 8;
function crest(x, y, half, thick, bow, lean) {
  const at = (u, v) => `${Math.round(x + u)} ${Math.round(y + v)}`;
  return `M${at(-half, 0)}Q${at(lean * half, bow + thick)} ${at(half, 0)}Q${at(lean * half, bow - thick)} ${at(-half, 0)}Z`;
}
export function waveShape(i) {
  const r = (k) => hash(i, k, 83);
  const bow = 900 + 700 * r(0);
  const one = crest(0, 0, 1000, 1000, bow, (r(1) - 0.5) * 0.7);
  if (i % 4 === 3) return one;
  const side = r(2) < 0.5 ? -1 : 1;
  return one + crest(side * (900 + 500 * r(3)), 3600 + 2200 * r(4), 480 + 220 * r(5), 800, bow * 0.7, (r(6) - 0.5) * 0.7);
}

// --- Where they are -------------------------------------------------------------------------------------------------
// view: { lat, lon, heading (degrees true), eye (px x NM: water z NM ahead is eye / z px below the horizon), drop (px:
// how far the ground there is eased onto the sea's dipped edge), edge (px: that edge as drawn, drop without one),
// cx, focal (px a unit of sideways angle), along (the crests' bearing) }.
const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
const latOf = (y) => (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD;
function prepared(view) {
  const h = view.heading * RAD;
  return { ...view, k: Math.cos(view.lat * RAD), east: view.lon * 60, north: mercator(view.lat) * 60, sin: Math.sin(h), cos: Math.cos(h), drop: Math.max(0, view.drop ?? 0), edge: Math.max(0, view.edge ?? view.drop ?? 0) };
}
// A place on the grid on the glass: { x, y (px below the true horizon), z (NM ahead), across, down (px a NM ahead) }.
function onGlass(v, east, north) {
  const [de, dn] = [(east - v.east) * v.k, (north - v.north) * v.k];
  const z = dn * v.cos + de * v.sin;
  if (!(z > 1e-3)) return null;
  const across = de * v.cos - dn * v.sin;
  const flat = v.eye / z;
  const y = Math.hypot(flat, v.drop);
  return { x: v.cx + (v.focal * across) / z, y, z, across, down: (flat / z) * (flat / y) };
}
// How much of a size shows where its cell is `wide` px across: the sizes' shares add up to 1 everywhere.
export function sizeShown(wide) {
  const o = Math.log2(wide / CELL_PX);
  return smooth(o / OVERLAP) * (1 - smooth((o - 1) / OVERLAP));
}
// The waves that show: [{ key, shape, x, y, m (the shape's matrix, its own units), o (0 to 1), lat, lon, reach (NM) }].
// view.windows: the windows on the glass ([{ x0, y0, x1, y1 }], px of the glass), with roll (degrees) and rise (px), how
// the world is banked and pitched in them, and horizon: a wave no window shows is left out. None given: all of SEEN.
export function seaWaves(view) {
  const v = prepared(view);
  const out = [];
  const [a, b] = [CELL_PX, CELL_PX * 2 ** (1 + OVERLAP)]; // (a cell's px where it shows at all)
  // (Only the water the windows show, by the box round each.)
  const boxes = v.windows?.map((w) => seenBox(w, v, v.roll, v.rise)) ?? null;
  const across = boxes ? [Math.max(SEEN[0], Math.min(...boxes.map((q) => q[0]))), Math.min(SEEN[1], Math.max(...boxes.map((q) => q[2])))] : SEEN;
  const deepest = boxes ? Math.min(SEEN_DOWN, Math.max(...boxes.map((q) => q[3]))) : SEEN_DOWN;
  if (!(across[0] < across[1] && deepest > v.edge)) return out;
  const [cosR, sinR] = [Math.cos((v.roll ?? 0) * RAD), Math.sin((v.roll ?? 0) * RAD)];
  const seen = (x, y, reach) => {
    const [gx, gy] = [v.cx + (x - v.cx) * cosR + y * sinR, v.horizon + v.rise - (x - v.cx) * sinR + y * cosR];
    return v.windows.some((w) => gx > w.x0 - reach && gx < w.x1 + reach && gy > w.y0 - reach && gy < w.y1 + reach);
  };
  // (Eased onto the dipped edge the water lies lower than eye / z: a little further than needed, never short.)
  const nearest = (0.9 * v.eye) / deepest;
  const furthest = v.eye / Math.sqrt((v.edge + EDGE[0]) ** 2 - v.drop ** 2);
  const sizeAt = (z) => Math.log2((z * CELL_PX) / (v.focal * v.k));
  const [n0, n1] = [Math.max(SMALLEST, Math.floor(sizeAt(nearest))), Math.ceil(sizeAt(furthest) + 1 + OVERLAP)];
  for (let n = n0; n <= n1; n++) {
    const L = 2 ** n;
    const near = Math.max(nearest, (v.focal * L * v.k) / b);
    const far = Math.min(furthest, (v.focal * L * v.k) / a);
    if (!(near < far)) continue;
    // The cells of the stretch of water where this size shows, from the windows' left to their right.
    const corners = [near, far].flatMap((z) => across.map((x) => {
      const right = ((x - v.cx) * z) / v.focal;
      return [v.east + (right * v.cos + z * v.sin) / v.k, v.north + (z * v.cos - right * v.sin) / v.k];
    }));
    const span = (i) => [Math.floor(Math.min(...corners.map((c) => c[i])) / L) - 1, Math.ceil(Math.max(...corners.map((c) => c[i])) / L) + 1];
    const [[i0, i1], [j0, j1]] = [span(0), span(1)];
    const salt = 700 + 10 * (n - SMALLEST);
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) {
      if (hash(i, j, salt) >= SHARE) continue;
      const [east, north] = [(i + 0.5 + (hash(i, j, salt + 1) - 0.5) * 0.6) * L, (j + 0.5 + (hash(i, j, salt + 2) - 0.5) * 0.6) * L];
      const g = onGlass(v, east, north);
      if (!g || g.y > SEEN_DOWN || g.x < SEEN[0] || g.x > SEEN[1]) continue;
      const wide = (v.focal * L * v.k) / g.z;
      const there = sizeShown(wide) * smooth((g.y - v.edge - EDGE[0]) / (EDGE[1] - EDGE[0])) * smooth((SEEN_DOWN - g.y) / 180);
      if (there < 0.01) continue;
      // Along the crest, as the water lies there; across it straight up the glass, THICK px.
      const turn = (v.along + (hash(i, j, salt + 3) - 0.5) * 24 - v.heading) * RAD;
      const half = (HALF[0] + (HALF[1] - HALF[0]) * hash(i, j, salt + 4)) * L * v.k;
      const flip = Math.sin(turn) < 0 ? -1 : 1; // (left to right on the glass, whichever way it runs)
      const [right, ahead] = [flip * Math.sin(turn) * half, flip * Math.cos(turn) * half];
      const ux = (v.focal * right) / g.z - (v.focal * g.across * ahead) / (g.z * g.z);
      const uy = -g.down * ahead;
      const o = there * (1 - smooth((Math.abs(uy / ux) - STEEP[0]) / (STEEP[1] - STEEP[0])));
      if (!(o >= 0.01)) continue;
      const thick = THICK[0] + (THICK[1] - THICK[0]) * clamp01((g.y - v.edge) / THICK_AT);
      if (v.windows && !seen(g.x, g.y, 4 + Math.hypot(ux, uy) * 2.5 + thick * 8)) continue;
      out.push({ key: `${n}|${i}|${j}`, shape: Math.floor(hash(i, j, salt + 5) * SHAPES), x: g.x, y: g.y, m: [ux / 1000, uy / 1000, 0, -thick / 1000], o, lat: latOf(north / 60), lon: east / 60, reach: 2.5 * half });
    }
  }
  return out;
}

// What a window (a box on the glass) sees of the picture's own px, the world banked (roll, degrees) and pitched (rise,
// px) in it: the box round its corners turned back (windscreen.js n.world's transform).
export function seenBox({ x0, y0, x1, y1 }, { cx, horizon }, roll, rise) {
  const [c, s] = [Math.cos(roll * RAD), Math.sin(roll * RAD)];
  const at = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => {
    const [dx, dy] = [x - cx, y - rise - horizon];
    return [cx + dx * c - dy * s, dx * s + dy * c];
  });
  const [xs, ys] = [at.map((q) => q[0]), at.map((q) => q[1])];
  return [Math.min(...xs) - 8, Math.min(...ys) - 8, Math.max(...xs) + 8, Math.max(...ys) + 8];
}

// How much of them shows, by the height alone. alt: over the sea; over: over the field (ft).
export function wavesShown({ up, down, alt, over }) {
  if (!up && !down) return 0;
  const [from, to] = up ? WAVES_UP : WAVES_DOWN;
  return smooth((over - from) / (to - from)) * (1 - smooth((alt - WAVES_FT[0]) / (WAVES_FT[1] - WAVES_FT[0])));
}

// --- The art and the drawing ----------------------------------------------------------------------------------------
export function seaWavesArt(make, parent) {
  return { node: make('g', { display: 'none' }, parent), make, shapes: Array.from({ length: SHAPES }, (_, i) => waveShape(i)), used: new Map(), free: [], land: new Map(), last: null, pace: createFramePace({ fps: MOVES_PER_S }) };
}
// q: the view (above) with { shown (wavesShown), horizon (px down the picture), colour, clock (the drawing's own
// seconds), jumps, isLand(lat, lon) (or null: whatever stands on the sea is drawn over it), glitters: [{ x, reach,
// amount }] }.
export function drawSeaWaves(art, q, { set, show }) {
  const on = Number.isFinite(q.lat) && Number.isFinite(q.lon) ? q.shown ?? 0 : 0;
  if (!show(art.node, on * STRENGTH >= FAINTEST ? 1 : 0)) { art.last = null; return; }
  // (Placed MOVES_PER_S times a second, as the city's lamps, and at once after a jump; between their times
  // the whole layer is panned by the heading turned since, one write, as the city's lamps are.)
  const due = !Number.isFinite(q.clock) || art.pace.due(q.clock * 1000, false);
  const turned = art.last ? ((q.heading - art.last.heading + 540) % 360) - 180 : 0;
  if (!due && art.last && q.jumps === art.last.jumps && Math.abs(turned) < 1) {
    set(art.node, 'transform', `translate(${(-turned * RAD * q.focal).toFixed(2)} 0)`);
    return;
  }
  art.last = { heading: q.heading, jumps: q.jumps };
  set(art.node, 'transform', 'translate(0.00 0)');
  set(art.node, 'fill', q.colour);
  const waves = [];
  for (const w of seaWaves(q)) {
    // (Off the sun's glitter and the moon's streak: gone in them, whole a little beside them.)
    let clear = 1;
    for (const g of q.glitters ?? []) if (g.amount > 0 && g.reach > 0) clear *= 1 - clamp01(g.amount * 1.5) * (1 - smooth((Math.abs(w.x - g.x) - g.reach) / g.reach));
    const o = Math.round(w.o * clear * on * STRENGTH * 100) / 100;
    if (o >= FAINTEST && !(q.isLand && onLand(art, q.isLand, w))) waves.push([w, o]);
  }
  const keep = new Set(waves.map(([w]) => w.key));
  for (const [key, it] of art.used) if (!keep.has(key)) { set(it.node, 'display', 'none'); art.free.push(it); art.used.delete(key); }
  for (const [w, o] of waves) {
    let it = art.used.get(w.key);
    if (!it) {
      it = art.free.pop() ?? { node: art.make('path', {}, art.node) };
      it.at = null;
      set(it.node, 'd', art.shapes[w.shape]);
      set(it.node, 'display', 'inline');
      art.used.set(w.key, it);
    }
    const to = [w.x, w.y, w.m[0] * 1000, w.m[1] * 1000, w.m[3] * 1000];
    if (!it.at || to.some((x, i) => Math.abs(x - it.at[i]) > STILL_PX)) {
      it.at = to;
      set(it.node, 'transform', `matrix(${w.m.map((x) => +x.toFixed(5)).join(' ')} ${w.x.toFixed(2)} ${(q.horizon + w.y).toFixed(2)})`);
    }
    // (On its fill, never `opacity`: the sketch's stills now and then lost half the sea with it.)
    set(it.node, 'fill-opacity', o);
  }
}
// Whether a wave would touch land: its middle or a point round it, worked out once a wave (both stay where they are).
function onLand(art, isLand, w) {
  let is = art.land.get(w.key);
  if (is === undefined) {
    const [dy, dx] = [w.reach / 60, w.reach / 60 / Math.cos(w.lat * RAD)];
    is = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]].some(([a, b]) => isLand(w.lat + a * dy, w.lon + b * dx));
    if (art.land.size > 4000) art.land.clear();
    art.land.set(w.key, is);
  }
  return is;
}
