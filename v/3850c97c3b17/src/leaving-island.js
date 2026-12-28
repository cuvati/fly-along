// Leaving an island (docs/2026-12-25-leaving-islands/): the take-offs of Bermuda → St Maarten and St Maarten →
// Panama City, over the very islands the flights before them land on. A flight's scenery names them:
//   departureIsland  { "from": "flights/newyork-bermuda/scenery.json" }: that flight's arrival map (its land, reef,
//                    lagoon, beaches, houses and trees: src/arrival-map.js) and its hills (src/valley-towns.js),
//                    read with this flight's own files (src/airports.js loadFlight) and never copied, so an island
//                    changed for its arrival is changed for its departure.
// Drawn over the family's open ocean (src/islands.js), which on such a flight lies all round from the gate on, so there
// is sea to the horizon wherever the map has no land, and in the departure's own view of the ground (src/windscreen.js:
// the taxi view, lined up the take-off view, then the ground as it is from where we are), the one its runway is drawn in,
// so the island neither slides on the runway nor jumps as the wheels leave it.
// This file works out what is where on the glass and writes it; no DOM is made here but its own group (leavingArt).
//
// THE VIEW (`view` below): the departure kit's ground (a: metres ahead of the take-off runway's threshold, l: metres to
// its left) seen from the eye. The ground views are all linear in a and l, so six numbers hold them: a point is
// r = r0 + ra a + rl l metres to the right and d = d0 + da a + dl l metres ahead; then h (the eye's height as that view
// has it, m), cx, horizon, focal (px), drop (px: the sea's dipped horizon), near (m). And, for the hills, the eye where it really is: { a, l, turn } (turn: degrees right of the
// runway's heading).
import { mapFrame, mapForget, offSide, tenths, ranksFor, THIN, REACH_PX, MAP_DRAWN, MAP_BEACH, MAP_DOTS, GROUND_BANDS, GROUND_STILL_PX, HOUSE_TALL } from './arrival-map.js';
import { hillPaths } from './valley-towns.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const rad = (deg) => (deg * Math.PI) / 180;
const EYE_M = 5; // the eye on the ground (src/windscreen.js EYE_M)

// How much of the island shows, by how far we are from the field (km): whole to the first, gone by the second. (By then
// it is far behind us, and in haze; nothing of it is in view on either flight, whatever the turn.)
export const LEAVING_KM = Object.freeze([60, 85]);
export const leavingShown = (km) => (Number.isFinite(km) ? 1 - smooth((km - LEAVING_KM[0]) / (LEAVING_KM[1] - LEAVING_KM[0])) : 1);

// A few metres up, the sea beyond an island's far shore is under a pixel, and its land would run to the horizon like a
// continent's. So from the ground a line of it this deep (px) lies all along the horizon, going as we climb (by the eye's
// height, m) and the real sea opens out.
export const SEA_LINE_PX = 2;
const SEA_LINE_M = [8, 60];
const seaLine = (h) => SEA_LINE_PX * (1 - smooth((h - SEA_LINE_M[0]) / (SEA_LINE_M[1] - SEA_LINE_M[0])));
// Where a point of the ground is drawn, px under the horizon, from where the plain perspective puts it (y).
export function groundY(y, { drop = 0, h = EYE_M }) {
  const edge = drop + seaLine(h);
  return edge > 0 ? Math.hypot(y, edge) : y;
}

// --- The island in the departure's own frame ---------------------------------------------------------------------
// island: the scenery's { map, hills }; dep: departureFacts (its arp is where the line-up stops, lineUp.after m along the
// runway); field: the arrival kit's airfield ground (its outline, in metres from the landing threshold, the map's own
// origin) or null; road: the taxi out's corridors, outlines in the departure's frame ([[a, l], ...] each).
// { layers: { <layer>: [{ pts: Float64Array a, l, ..., a, l, reach }] }, banks: [the same, open lines: the deep water's
// edges on land], field: [the same], dots: Float64Array (DOT numbers each: a, l, size, kind 0 tree 1 house, its hill or
// -1, how far up it 0 to 1, its rank 0 to 1), tiles: [{ a, l, reach, from, to }] of those, hills: [{ a, l, top, wide,
// seed }], rise }.
const made = new WeakMap();
const DOT = 7;
const TILE_M = 700;
const RUN = 16;
export const HOUSE_CLEAR_M = 45; // no house stands nearer than this to the runway's edge, no tree than the next
export const TREE_CLEAR_M = 150;
// An island gone for good: what was worked out of it. (Its map as read stays, as every scenery's does.)
export function forgetIsland(island) { made.delete(island); if (island?.map) mapForget(island.map); }
export function islandKit(island, dep, field = null, road = []) {
  const f = mapFrame(island?.map);
  if (!f || !dep?.arp) return null;
  let kit = made.get(island);
  if (kit && kit.dep === dep && kit.road === road) return kit;
  const after = dep.lineUp?.after ?? 0;
  const [e0, n0] = f.en(dep.arp);
  const [sinH, cosH] = [Math.sin(rad(dep.heading)), Math.cos(rad(dep.heading))];
  const place = (e, n) => [after + (e - e0) * sinH + (n - n0) * cosH, (n - n0) * sinH - (e - e0) * cosH];
  const ring = (list) => {
    const pts = new Float64Array(list.length * 2);
    let [ca, cl] = [0, 0];
    list.forEach(([a, l], i) => { pts[2 * i] = a; pts[2 * i + 1] = l; ca += a; cl += l; });
    ca /= list.length; cl /= list.length;
    let reach = 0;
    for (const [a, l] of list) reach = Math.max(reach, Math.hypot(a - ca, l - cl));
    // (A long outline in runs of RUN sides, each with its own middle and reach: ringOff.)
    const runs = [];
    for (let i = 0; list.length > RUN && i < list.length; i += RUN) {
      const of = Array.from({ length: Math.min(RUN, list.length - i) + 1 }, (_, k) => list[(i + k) % list.length]);
      const [a0, l0] = [of.reduce((sum, q) => sum + q[0], 0) / of.length, of.reduce((sum, q) => sum + q[1], 0) / of.length];
      runs.push({ a: a0, l: l0, reach: Math.max(...of.map(([a, l]) => Math.hypot(a - a0, l - l0))) });
    }
    return { pts, a: ca, l: cl, reach, runs };
  };
  const outline = (k) => f[k].map((r) => r.pts.map(([e, n]) => place(e, n)));
  const layers = Object.fromEntries(f.layers.map((k) => [k, k === 'deep' ? [] : outline(k).map(ring)]));
  // (Banks lying off on their own, no land on them, are left out: far out in the open sea they were pale streaks on it.)
  const touches = (r, q) => Math.hypot(r.a - q.a, r.l - q.l) < r.reach + q.reach && (inRing([q.pts[0], q.pts[1]], r.pts) || inRing([r.pts[0], r.pts[1]], q.pts));
  if (layers.platform) layers.platform = layers.platform.filter((r) => layers.land?.some((q) => touches(r, q)));
  if (layers.flats && layers.platform) layers.flats = layers.flats.filter((r) => layers.platform.some((q) => touches(r, q)));
  const banks = [];
  const shoals = [];
  for (const pts of f.deep ? outline('deep') : []) {
    const shore = deepShore(pts, layers.land ?? []);
    layers.deep.push(ring(shore.pts));
    for (const belly of shore.shoal) shoals.push(ring(belly));
    for (const line of shore.banks) banks.push({ ...ring(line), open: true });
  }
  // (The field's outline is the landing runway's, from its threshold along the same runway: the map's origin.)
  const [ta, tl] = place(0, 0);
  const outlines = [...(field?.length ? [field.map(([a, l]) => [ta + a, tl + l])] : []), ...road];
  const wound = (list) => (list.reduce((s, [x0, y0], i) => { const [x1, y1] = list[(i + 1) % list.length]; return s + x0 * y1 - x1 * y0; }, 0) > 0 ? list : [...list].reverse());
  const hills = (island.hills?.places ?? []).map(([lat, lon, top, foot, km], i) => {
    const [a, l] = place(...f.en([lat, lon]));
    return { a, l, top: top - foot, wide: (km * 1000) / 2, seed: i + 1 };
  });
  const cells = new Map();
  const ranks = ranksFor(((f.trees?.length ?? 0) + (f.houses?.length ?? 0)) / 3);
  let nth = 0;
  for (const [kind, list] of [[0, f.trees], [1, f.houses]]) {
    for (let i = 0; list && i < list.length; i += 3) {
      const [a, l] = place(list[i], list[i + 1]);
      const rank = ranks[nth++];
      const clear = kind ? HOUSE_CLEAR_M : TREE_CLEAR_M;
      if (Math.abs(l) < clear + 23 && a > -100 - clear && a < dep.length + 60 + clear) continue;
      if (road.some((r) => within([a, l], r))) continue;
      let [hill, up, most] = [-1, 0, 0];
      hills.forEach((h, j) => {
        const u = Math.hypot(a - h.a, l - h.l) / h.wide;
        if (u < 1 && h.top * slope(u) > most) [hill, up, most] = [j, slope(u), h.top * slope(u)];
      });
      const cell = `${Math.floor(a / TILE_M)} ${Math.floor(l / TILE_M)}`;
      if (!cells.has(cell)) cells.set(cell, []);
      cells.get(cell).push(a, l, list[i + 2], kind, hill, up, rank);
    }
  }
  const dots = [];
  const tiles = [];
  for (const [cell, of] of cells) {
    const [ca, cl] = cell.split(' ').map((v) => (Number(v) + 0.5) * TILE_M);
    tiles.push({ a: ca, l: cl, reach: TILE_M * Math.SQRT1_2, from: dots.length, to: dots.length + of.length });
    for (const v of of) dots.push(v);
  }
  kit = { dep, road, layers: { ...layers, shoal: shoals }, banks, field: outlines.map((o) => ring(wound(o))), dots: Float64Array.from(dots), tiles, hills, rise: island.hills?.rise ?? 1 };
  made.set(island, kit);
  return kit;
}
// (A hill's outline, src/valley-towns.js hillPaths' mound without its wobble: how high it is u of the way out.)
const slope = (u) => Math.cos((Math.min(1, u) * Math.PI) / 2) ** 1.6;
// Hill i's outline as it is drawn (hillPaths), 0 to 1 up at u (-1 to 1 across it): what stands behind it goes under that.
const outlines = new Map();
export function hillEdge(i, u) {
  if (!outlines.has(i)) outlines.set(i, [...hillPaths(i + 1).body.matchAll(/L(-?[\d.]+) (-?[\d.]+)/g)].slice(0, 25).map((m) => -Number(m[2])));
  const top = outlines.get(i);
  const at = Math.max(0, Math.min(24, (u + 1) * 12));
  const k = Math.min(23, Math.floor(at));
  return top[k] + (top[k + 1] - top[k]) * (at - k);
}
// A deep water's outline ([a, l], ...) over the map's shallows and its land: { pts, shoal, banks }. Where the map closes it across
// open water it is one straight line, as if cut with a ruler: there it bellies out and wavers a little instead (MOUTH_M and
// longer), and the water gets deeper there in two steps, not one: shoal, a second, wider belly under each mouth. banks: its runs along the land, for a beach's line there, as every other shore has.
const MOUTH_M = 80;
const BANK_M = 12;
function deepShore(pts, land) {
  const ashore = (q) => land.some((r) => Math.hypot(q[0] - r.a, q[1] - r.l) <= r.reach && inRing(q, r.pts));
  // Its sides, each with the way out of it, and whether the land is there.
  const sides = pts.map(([a, l], i) => {
    const [a1, l1] = pts[(i + 1) % pts.length];
    const long = Math.hypot(a1 - a, l1 - l) || 1e-6;
    let [na, nl] = [-(l1 - l) / long, (a1 - a) / long];
    const at = (u, m) => [a + (a1 - a) * u + na * m, l + (l1 - l) * u + nl * m];
    if (within(at(0.5, 1), pts)) [na, nl] = [-na, -nl];
    return { long, at, bank: [0.25, 0.5, 0.75].filter((u) => ashore(at(u, BANK_M))).length >= 2 };
  });
  const first = Math.max(0, sides.findIndex((q, i) => q.bank !== sides.at(i - 1).bank));
  const [out, shoal, banks] = [[], [], []];
  for (let i = 0; i < sides.length;) {
    const run = [];
    const { bank } = sides[(first + i) % sides.length];
    for (; i < sides.length && sides[(first + i) % sides.length].bank === bank; i++) run.push(sides[(first + i) % sides.length]);
    const long = run.reduce((sum, q) => sum + q.long, 0);
    if (bank) banks.push([...run.map((q) => q.at(0, 0)), run.at(-1).at(1, 0)]);
    const most = bank || long < MOUTH_M ? 0 : Math.min(140, long * 0.14);
    let gone = 0;
    const belly = [];
    for (const q of run) {
      const n = most ? Math.max(1, Math.min(24, Math.ceil(q.long / 50))) : 1;
      for (let k = 0; k < n; k++) {
        const u = (gone + (q.long * k) / n) / long;
        const by = most * Math.sin(Math.PI * u);
        out.push(q.at(k / n, by * (1 + 0.35 * Math.sin(3 * Math.PI * u + first))));
        belly.push(q.at(k / n, by * (2.6 + 0.5 * Math.sin(4 * Math.PI * u + first))));
      }
      gone += q.long;
    }
    // (Closed along the mouth itself, under the deep water.)
    if (most) shoal.push([...belly, run.at(-1).at(1, 0), ...run.slice(1).reverse().map((q) => q.at(0, 0))]);
  }
  return { pts: out, shoal, banks };
}
function inRing([x, y], q) {
  let s = false;
  for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) {
    if ((q[i + 1] > y) !== (q[j + 1] > y) && x < ((q[j] - q[i]) * (y - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) s = !s;
  }
  return s;
}
function within([x, y], pts) {
  let s = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [pts[i], pts[j]];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) s = !s;
  }
  return s;
}

// --- On the glass --------------------------------------------------------------------------------------------------
// The nearest ground worked out, m ahead: that at view.deep px under the horizon, the deepest any window shows
// (src/windscreen.js groundDepthShown) and a margin. The rest, under the glareshield, was most of what was written.
const DEEP_MARGIN_PX = 30;
const deepest = (view) => Math.min(1500, (view.deep ?? 1500) + DEEP_MARGIN_PX);
const nearest = (view) => Math.max(view.near, (view.focal * view.h) / deepest(view));
// Whether nothing of a round piece of ground (its middle a, l and its reach, m) can be on the glass: all of it behind or
// under the nose, or off one side of what the windows show (across).
export function offGlass(view, across, { a, l, reach }) {
  const { r0, ra, rl, d0, da, dl, cx, focal } = view;
  const d = d0 + da * a + dl * l;
  const r = r0 + ra * a + rl * l;
  const m = reach * Math.hypot(ra, rl, da, dl);
  if (d + m < nearest(view)) return true;
  if (!across) return false;
  const [k0, k1] = [(across[0] - cx) / focal, (across[1] - cx) / focal];
  return (r - k1 * d) / Math.hypot(1, k1) > m || (k0 * d - r) / Math.hypot(1, k0) > m;
}
// The same for an outline: a long one winds a long way round us, so run by run of its sides, and then whether all the glass
// is inside it (what is straight ahead of us then is).
function ringOff(view, across, ring) {
  if (offGlass(view, across, ring)) return true;
  if (!ring.runs.length || ring.runs.some((run) => !offGlass(view, across, run))) return false;
  if (ring.open) return true;
  const { r0, ra, rl, d0, da, dl } = view;
  const d = nearest(view) * 1.5 - d0;
  const det = ra * dl - rl * da;
  return !inRing([(-r0 * dl - rl * d) / det, (ra * d + r0 * da) / det], ring.pts);
}
// Whether any of the island is on the glass: a few hundred sums at most, and nothing else is done while there is none (once
// the turn is made it is behind us, all the rest of the climb).
export function leavingInView(kit, view, across) {
  if (!kit) return false;
  for (const rings of [kit.field, ...Object.values(kit.layers)]) for (const r of rings) if (!ringOff(view, across, r) && !flat(r, view)) return true;
  return hillsSeen(kit, view).some((q) => !across || (q.x + q.w > across[0] && q.x - q.w < across[1]));
}
// (All of a ring nearer the horizon than FLAT_PX: under a tenth of a pixel deep.)
const FLAT_PX = 0.12;
function flat(ring, view) {
  const near = view.d0 + view.da * ring.a + view.dl * ring.l - ring.reach * Math.hypot(view.da, view.dl);
  return near > 0 && (view.focal * view.h) / near < FLAT_PX;
}

// Worked out again only when it would show: a layer's outlines (or the trees and houses) are kept as written until one of
// their nearest points on the glass, or the horizon itself, has moved GROUND_STILL_PX, as the arrival's on the ground are
// (src/arrival-map.js mapOnGround). What is off the glass has no such points: hence the most we may move, whatever they say.
const PROBES = 10;
const probe = (list, d, x, y, ...at) => {
  if (list.length >= PROBES && d >= list[list.length - 1].d) return;
  let i = list.length;
  while (i > 0 && list[i - 1].d > d) i--;
  list.splice(i, 0, { d, x, y, at });
  if (list.length > PROBES) list.pop();
};
const FAR_M = 40000;
function keptAs(view, across, probes) {
  const { r0, ra, rl, d0, da, dl, eye, h, drop, cx } = view;
  const det = ra * dl - rl * da;
  const far = [-1, 0, 1].map((k) => {
    const [r, d] = [k * FAR_M - r0, FAR_M - d0];
    const at = [(r * dl - rl * d) / det, (ra * d - r * da) / det];
    return { x: cx + view.focal * k, at };
  });
  return { x0: across?.[0], x1: across?.[1], deep: view.deep, a: eye.a, l: eye.l, h, drop, cx, probes, far };
}
function still(was, view, across) {
  if (!was || was.x0 !== across?.[0] || was.x1 !== across?.[1]) return false;
  if (view.deep > was.deep + DEEP_MARGIN_PX - 4 || view.deep < was.deep - 80) return false;
  const { r0, ra, rl, d0, da, dl, h, cx, horizon, focal, eye } = view;
  if (Math.hypot(eye.a - was.a, eye.l - was.l) > Math.max(8, h * 0.03) || Math.abs(h - was.h) > Math.max(1, h * 0.02)) return false;
  if (Math.abs(view.drop - was.drop) > 0.3 || Math.abs(cx - was.cx) > GROUND_STILL_PX) return false;
  const near = nearest(view);
  const on = (r, d, x, y) => Math.abs(cx + (focal * r) / d - x) <= GROUND_STILL_PX && Math.abs(horizon + groundY((focal * h) / d, view) - y) <= GROUND_STILL_PX;
  for (const { x, at: [a, l] } of was.far) if (!(Math.abs(cx + (focal * (r0 + ra * a + rl * l)) / (d0 + da * a + dl * l) - x) <= GROUND_STILL_PX)) return false;
  for (const { x, y, at: [a, l, a1, l1] } of was.probes) {
    let [r, d] = [r0 + ra * a + rl * l, d0 + da * a + dl * l];
    if (a1 !== undefined) {
      const [q, e] = [r0 + ra * a1 + rl * l1, d0 + da * a1 + dl * l1];
      if ((d >= near) === (e >= near)) return false;
      r += ((q - r) * (near - d)) / (e - d);
      d = near;
    }
    if (d < near * 0.999 || !on(r, d, x, y)) return false;
  }
  return true;
}

// The outlines of some rings, as path data. across: [x0, x1], what the windows can show (src/windscreen.js shownAcross).
const STRAIGHT_PX = 0.25;
// probes: filled with the points that show soonest that they have moved (still).
export function ringPaths(rings, view, across = null, probes = null) {
  const { r0, ra, rl, d0, da, dl, h, cx, horizon, focal } = view;
  const down = focal * h;
  const near = nearest(view);
  const [x0, x1] = across ?? [-Infinity, Infinity];
  let out = '';
  for (const ring of rings) {
    if (ringOff(view, across, ring) || flat(ring, view)) continue;
    const line = offSide(across);
    // (Seen from low a shore's points lie all but in one line: those less than STRAIGHT_PX off the straight one between the
    // two written before and after them are left out. held: the points since the last written.)
    const held = [];
    let [px, py] = [NaN, NaN];
    let k = 0;
    const write = (x, y) => { line.add(x, y); [px, py] = [x, y]; k++; };
    const put = (r, d, ...at) => {
      const x = Math.max(cx - REACH_PX, Math.min(cx + REACH_PX, cx + (focal * r) / d));
      const y = horizon + groundY(down / d, view);
      if (probes && x > x0 && x < x1) probe(probes, d, x, y, ...at);
      if (k === 0) { write(x, y); return; }
      const last = held.at(-1) ?? [px, py];
      if (Math.abs(x - last[0]) < THIN && Math.abs(y - last[1]) < THIN) return;
      const long = Math.hypot(x - px, y - py) || 1;
      const on = (q) => Math.abs((q[0] - px) * (y - py) - (q[1] - py) * (x - px)) / long < STRAIGHT_PX && ((q[0] - px) * (x - px) + (q[1] - py) * (y - py)) >= 0 && ((q[0] - x) * (px - x) + (q[1] - y) * (py - y)) >= 0;
      if (held.length && (held.length > 40 || !held.every(on))) { write(...held.at(-1)); held.length = 0; }
      held.push([x, y]);
    };
    const { pts, open } = ring;
    const n = pts.length;
    let [pa, pl] = open ? [pts[0], pts[1]] : [pts[n - 2], pts[n - 1]];
    let [pd, pr] = [d0 + da * pa + dl * pl, r0 + ra * pa + rl * pl];
    for (let i = 0; i < n; i += 2) {
      const [a, l] = [pts[i], pts[i + 1]];
      const d = d0 + da * a + dl * l;
      const r = r0 + ra * a + rl * l;
      if ((d >= near) !== (pd >= near)) put(pr + ((r - pr) * (near - pd)) / (d - pd), near, pa, pl, a, l);
      if (d >= near) put(r, d, a, l);
      [pa, pl, pd, pr] = [a, l, d, r];
    }
    if (held.length) write(...held.at(-1));
    out += line.path(!open && k >= 3);
  }
  return out;
}

// The hills, each { hill (its place in the kit's list), d (m ahead), x, y (its foot's middle, px), w, up (its half width
// and its height, px), skirt (px: how far its foot comes towards us, seen from above) }, the farthest first. Where they
// truly are from where we truly are, and as wide; as tall as on the arrival (its rise) from HILL_TRUE_M[1] off and
// beyond, their real height from HILL_TRUE_M[0] in, where we climb past them.
export const HILL_TRUE_M = Object.freeze([2000, 4500]);
export const hillRise = (rise, m) => 1 + (rise - 1) * smooth((m - HILL_TRUE_M[0]) / (HILL_TRUE_M[1] - HILL_TRUE_M[0]));
const HILL_GONE_M = 60; // nearer ahead than this, it is under the glass
export function hillsSeen(kit, view) {
  const { eye, h, cx, horizon, focal } = view;
  const [s, c] = [Math.sin(rad(eye.turn)), Math.cos(rad(eye.turn))];
  const out = [];
  kit.hills.forEach((hill, i) => {
    const [da, dr] = [hill.a - eye.a, eye.l - hill.l];
    const d = da * c + dr * s;
    const r = dr * c - da * s;
    if (d < HILL_GONE_M || Math.abs(r) - hill.wide > 3.2 * d) return;
    const w = (focal * hill.wide) / d;
    const rise = hillRise(kit.rise, Math.hypot(d, r));
    const y = groundY((focal * h) / d, view);
    const front = groundY((focal * h) / Math.max(d - hill.wide * 0.8, d * 0.3), view);
    out.push({ hill: i, d, x: cx + (focal * r) / d, y: horizon + y, w, up: ((focal * hill.top) / d) * rise, rise, skirt: Math.min(1500, front - y) });
  });
  return out.sort((a, b) => b.d - a.d);
}

// The trees and houses, standing on the ground (on the hills' slopes too): GROUND_BANDS bands of { trees, walls, roofs }, the
// first drawn first. Each is drawn at its own size where it is, and only while that is worth a mark: none under DOT_PX[0]
// px wide or on ground less than DOT_LOW_PX[0] px under the horizon, whole from the second of each, growing up between. Fewer
// from KEEP_M on, by each one's own fixed rank, so which are there depends on how far they are and on nothing else: none
// comes or goes because another did. Those behind a hill are not drawn.
export const DOT_PX = Object.freeze([1.5, 3]);
const DOT_LOW_PX = [1, 1.8];
const KEEP_M = 900;
const TREE_WIDE_M = 9; // (smaller than any house, 12 m: broad crowns stood on the grass like boulders)
const TREE_HIGH_M = 4.5;
const DOT_WIDEST_M = 35;
const BEHIND_M = 150;
const AIR_M = 200;
export const airOf = (h) => smooth(Math.log(Math.max(1, h / EYE_M)) / Math.log(AIR_M / EYE_M));
// part: { d0, da, dl, far }: only those beyond DOTS_FAR_M ahead in that view (far true), or only the others: drawn apart, the
// far ones first, as they need working out again far less often.
const DOTS_FAR_M = 600;
const FAR_BANDS = 2;
export function dotPaths(kit, view, hills = [], across = null, probes = null, part = null) {
  const { r0, ra, rl, d0, da, dl, h, cx, horizon, focal } = view;
  const [x0, x1] = across ?? [-Infinity, Infinity];
  const down = focal * h;
  // (On a hill a tree can be in view with its ground far under the glass: left out by where it stands, `deep`.)
  const [near, deep] = [nearest(view), deepest(view)];
  const far = Math.min((focal * DOT_WIDEST_M) / DOT_PX[0], down / DOT_LOW_PX[0]);
  const air = airOf(h);
  const roof = 0.15 + 0.4 * air;
  const list = kit.dots;
  const wide = Math.hypot(ra, rl, da, dl);
  const seen = [];
  for (const tile of kit.tiles) {
    const mid = d0 + da * tile.a + dl * tile.l;
    if (mid + tile.reach * wide < near || mid - tile.reach * wide > far || offGlass(view, across, tile)) continue;
    for (let i = tile.from; i < tile.to; i += DOT) {
      const d = d0 + da * list[i] + dl * list[i + 1];
      if (d < near || d > far) continue;
      if (part && part.d0 + part.da * list[i] + part.dl * list[i + 1] > DOTS_FAR_M !== part.far) continue;
      const keep = KEEP_M / d / Math.max(1e-6, list[i + 6]);
      if (keep <= 1) continue;
      const [kind, size] = [list[i + 3], list[i + 2]];
      const across1 = kind ? size : Math.min(size, TREE_WIDE_M);
      const x = cx + (focal * (r0 + ra * list[i] + rl * list[i + 1])) / d;
      const w1 = (focal * across1) / d;
      if (x + w1 < x0 || x - w1 > x1) continue;
      const low = down / d;
      let grown = Math.min(1, 2 * (keep - 1)) * smooth((w1 - DOT_PX[0]) / (DOT_PX[1] - DOT_PX[0])) * smooth((low - DOT_LOW_PX[0]) / (DOT_LOW_PX[1] - DOT_LOW_PX[0]));
      if (grown < 0.2) continue;
      const hill = list[i + 4] >= 0 ? kit.hills[list[i + 4]] : null;
      const lifted = hill ? (hill.top * list[i + 5] * hillRise(kit.rise, Math.hypot(d, ((x - cx) * d) / focal)) * focal) / d : 0;
      const plain = horizon + groundY(low, view);
      // (On a hill, never over the edge of the hill as drawn, a rough shape: no tree in the sky beside it. Less so as we
      // pass it by, when that shape has gone under the glass.)
      const on = lifted > 0 ? hills.find((q) => q.hill === list[i + 4]) : null;
      const over = on ? plain - lifted - (on.y - 0.9 * on.up * hillEdge(on.hill, (x - on.x) / on.w)) : 0;
      const y = Math.min(plain, plain - lifted + (over < 0 ? -over * smooth((on.d - HILL_GONE_M) / 600) : 0));
      if (y - horizon > deep) continue;
      const w = Math.max(DOT_PX[0], grown * w1); // (never a speck: it grows up out of the ground instead)
      // (Its height on the glass: its side, or, seen from above, the ground it stands on.)
      const tall = Math.max((focal * grown * (kind ? HOUSE_TALL : TREE_HIGH_M)) / d, Math.min(w, (grown * down * across1) / (d * d)));
      // (Behind a hill, only what stands over its edge, as it would be: never on the slope in front of it.)
      let under = 0;
      for (const q of hills) {
        const side = (x - q.x) / q.w;
        if (q.d >= d || side <= -1 || side >= 1) continue;
        under = Math.max(under, (y - (q.y - q.up * hillEdge(q.hill, side))) * smooth((d - q.d) / BEHIND_M));
      }
      const up = tall - under;
      if (up < 0.5) continue;
      seen.push({ d, x, y: y - under, w, up, kind, on: 0 });
      if (probes) probe(probes, d, x, plain, list[i], list[i + 1]);
    }
  }
  // Drawn the farthest first, as a painter would. A band is its walls, its roofs, then its trees, so one goes in the first
  // band where all it stands in front of are drawn before it.
  const count = part?.far ? FAR_BANDS : GROUND_BANDS;
  const bands = Array.from({ length: count }, () => ({ trees: '', walls: '', roofs: '' }));
  const cells = new Map();
  seen.sort((a, b) => b.d - a.d);
  for (const q of seen) {
    const [c0, c1] = [Math.floor((q.x - q.w / 2) / CELL_PX), Math.floor((q.x + q.w / 2) / CELL_PX)];
    for (let c = c0; c <= c1; c++) {
      for (const e of cells.get(c) ?? []) {
        if (Math.abs(e.x - q.x) * 2 < e.w + q.w && e.y > q.y - q.up && e.y - e.up < q.y) q.on = Math.max(q.on, e.on + (q.kind ? 1 : 0));
      }
    }
    q.on = Math.min(q.on, count - 1);
    for (let c = c0; c <= c1; c++) { if (!cells.has(c)) cells.set(c, []); cells.get(c).push(q); }
    const band = bands[q.on];
    const [left, foot, w] = [tenths(q.x - q.w / 2), tenths(q.y), tenths(q.w)];
    if (!q.kind) {
      const t = tenths((-q.up * 4) / 3);
      band.trees += `M${left} ${foot}c0 ${t} ${w} ${t} ${w} 0`;
    } else {
      // (A thin pale roof over its wall from the ground, more of the roof from above: its share by the height.)
      const wall = q.up * (1 - roof);
      band.walls += `M${left} ${foot}h${w}v${tenths(-wall)}h-${w}`;
      band.roofs += `M${left} ${tenths(q.y - wall)}h${w}v${tenths(-Math.max(0.4, q.up * roof))}h-${w}`;
    }
  }
  return bands;
}
const CELL_PX = 32;

// --- The art and its drawing ----------------------------------------------------------------------------------------
// One group in the world, over the ocean, its glitter and the clouds, under the departure's runway: the map's layers
// (MAP_DRAWN), the airfield's grass, the hills, the trees and houses.
// A hill is its lit side, in the land's own green, and its shaded side. The lit foot melts into the land; the shaded one runs
// out on it in a few spurs (FOOT: x of its half width, y of how far its foot comes towards us), as a mountain's does. (It
// was a half round, which curved back under the hill and made a shell of it.)
const FOOT = 'M0.05 -0.1L0.5 -0.06L1 0L0.74 0.05L0.82 0.14L0.54 0.17L0.6 0.35L0.4 0.33L0.38 0.62L0.24 0.4L0.13 0.33L0.15 0.17L0.05 0Z';
// The hills' trees: the arrival's hills (src/valley-towns.js hillPaths) are seen from miles off, with nine great crowns
// each; these from close by, with many small ones, all within the hill's edge.
const CROWNS = 34;
function crownPaths(seed) {
  let d = '';
  for (let i = 0; i < CROWNS; i++) {
    const at = (k) => { const v = Math.sin((seed * 41 + i) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    const x = -0.8 + 1.6 * ((i + at(1)) / CROWNS);
    const y = -slope(Math.abs(x)) * (0.12 + 0.62 * at(2));
    const s = 0.014 + 0.016 * at(3);
    d += `M${(x - s).toFixed(3)} ${y.toFixed(3)}a${s.toFixed(3)} ${(s * 1.7).toFixed(3)} 0 1 1 ${(2 * s).toFixed(3)} 0Z`;
  }
  return d;
}
// Its group stays in the world for good; what is in it is made when the island is first drawn (build) and let go of when we
// have left it behind for good (free).
export function leavingArt(make, parent, island) {
  const g = make('g', { display: 'none' }, parent);
  const art = { node: g, built: false, layers: {}, bands: [], hills: [], last: new Map() };
  const path = (more = {}, to = g) => make('path', { d: '', ...more }, to);
  art.build = () => {
    if (art.built) return;
    art.built = true;
    art.layers = {};
    for (const k of MAP_DRAWN) {
      if (!island.map[k]?.length) continue;
      // (The islands far off without the beach's line: a pixel of land in two of beach was a row of specks.)
      if (k === 'land') art.landFar = path({ 'fill-rule': 'nonzero' });
      if (k === 'deep') {
        art.layers.shoal = path({ 'fill-rule': 'nonzero' });
        art.banks = path({ fill: 'none', 'stroke-linejoin': 'round' });
      }
      art.layers[k] = path({ 'fill-rule': 'nonzero', ...(k === 'land' ? { 'paint-order': 'stroke', 'stroke-linejoin': 'round' } : {}) });
    }
    art.field = path({ 'fill-rule': 'nonzero' });
    art.hillGroup = make('g', {}, g);
    art.hills = (island.hills?.places ?? []).map((_, i) => {
      const node = make('g', { display: 'none' }, art.hillGroup);
      const { body, shade } = hillPaths(i + 1);
      const foot = path({ d: FOOT }, node);
      const up = make('g', {}, node);
      return { node, foot, up, body: path({ d: body }, up), shade: path({ d: shade }, up), crowns: path({ d: crownPaths(i + 1) }, up) };
    });
    art.bands = Array.from({ length: FAR_BANDS + GROUND_BANDS }, () => Object.fromEntries(['walls', 'roofs', 'trees'].map((k) => [k, path()])));
    art.order = '';
    art.light = null;
    art.last = new Map();
  };
  art.free = () => {
    if (!art.built) return;
    g.replaceChildren();
    Object.assign(art, { built: false, layers: {}, landFar: null, banks: null, field: null, hillGroup: null, hills: [], bands: [], last: new Map() });
    forgetIsland(island);
  };
  return art;
}

const BEACH_M = [8, 50]; // the beach's line round the land comes in over these heights of the eye (m)
const LINE_KM = 8; // an island all further than this has no beach's line
const SAND_KM = 6; // nor its beaches their sand, the people on them
const CROWNS_PX = [220, 420]; // a hill's crowns are gone between these half widths of it (px)
const kmTo = (ring, eye) => (Math.hypot(ring.a - eye.a, ring.l - eye.l) - ring.reach) / 1000;
// light: a key of the light it is drawn in; colours(): its colours in it, asked for only when that changes: { <layer>, beach,
// beachPx, trees, walls, roofs (src/windscreen.js islandFills), field, hill, hillShade, crowns }.
export function drawLeaving(art, kit, view, { set, across = null, light, colours }) {
  art.build();
  if (light !== art.light) { art.light = light; colourLeaving(art, colours(), set); }
  // (A shape with nothing in it is hidden: not painted at all.)
  const draw = (node, d) => { set(node, 'display', d ? 'inline' : 'none'); set(node, 'd', d || 'M0 0'); };
  const again = (key, work) => {
    if (art.last.get(key)?.kit === kit && still(art.last.get(key), view, across)) return;
    const probes = [];
    work(probes);
    art.last.set(key, { kit, ...keptAs(view, across, probes) });
  };
  const { eye } = view;
  for (const [k, node] of Object.entries(art.layers)) {
    // (Banks the colour of the water round them, as under a low sun, are not drawn at all.)
    if (k === 'flats' && art.sameFlats) { set(node, 'display', 'none'); art.last.delete(k); continue; }
    again(k, (probes) => {
      const rings = kit.layers[k];
      if (k === 'land') {
        draw(node, ringPaths(rings.filter((r) => kmTo(r, eye) < LINE_KM), view, across, probes));
        draw(art.landFar, ringPaths(rings.filter((r) => !(kmTo(r, eye) < LINE_KM)), view, across, probes));
      } else draw(node, ringPaths(MAP_BEACH.includes(k) ? rings.filter((r) => kmTo(r, eye) < SAND_KM) : rings, view, across, probes));
    });
  }
  again('field', (probes) => draw(art.field, ringPaths(kit.field, view, across, probes)));
  const line = Math.round(art.beachPx * smooth((view.h - BEACH_M[0]) / (BEACH_M[1] - BEACH_M[0])) * 20) / 20;
  if (art.layers.land) set(art.layers.land, 'stroke-width', line);
  if (art.banks) {
    set(art.banks, 'stroke-width', line);
    if (line > 0) again('banks', (probes) => draw(art.banks, ringPaths(kit.banks, view, across, probes)));
    else set(art.banks, 'display', 'none');
  }
  const hills = hillsSeen(kit, view);
  if (art.hills.length) {
    const on = new Set(hills.map((q) => q.hill));
    art.hills.forEach((node, i) => set(node.node, 'display', on.has(i) ? 'inline' : 'none'));
    const order = hills.map((q) => q.hill).join();
    if (order !== art.order) { art.order = order; for (const q of hills) art.hillGroup.append(art.hills[q.hill].node); }
    for (const q of hills) {
      const a = art.hills[q.hill];
      const was = a.was;
      if (was && ['x', 'y', 'w', 'up', 'skirt'].every((k) => Math.abs(q[k] - was[k]) <= GROUND_STILL_PX)) continue;
      a.was = q;
      const at = `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)}) scale(${q.w.toFixed(1)}`;
      set(a.up, 'transform', `${at} ${q.up.toFixed(1)})`);
      // (Its crowns are for a hill seen whole: close by they would be as broad as fields.)
      const crowns = Math.round(20 * (1 - smooth((q.w - CROWNS_PX[0]) / (CROWNS_PX[1] - CROWNS_PX[0])))) / 20;
      set(a.crowns, 'display', crowns > 0 ? 'inline' : 'none');
      set(a.crowns, 'opacity', crowns);
      // (Its foot nearer to us, seen from above: from the ground, nothing.)
      const foot = q.skirt >= 0.5;
      set(a.foot, 'display', foot ? 'inline' : 'none');
      if (foot) set(a.foot, 'transform', `${at} ${q.skirt.toFixed(1)})`);
    }
  }
  const dots = (key, from, far) => again(key, (probes) => {
    if (far) { art.farFrom = { d0: view.d0, da: view.da, dl: view.dl }; art.last.delete('dots'); }
    dotPaths(kit, view, hills, across, probes, { ...art.farFrom, far }).forEach((band, b) => { for (const k of MAP_DOTS) draw(art.bands[from + b][k], band[k]); });
  });
  dots('farDots', 0, true);
  dots('dots', FAR_BANDS, false);
}
function colourLeaving(art, c, set) {
  art.beachPx = c.beachPx ?? 1.6;
  art.sameFlats = c.flats === c.platform;
  for (const [k, node] of Object.entries(art.layers)) set(node, 'fill', c[k]);
  if (art.landFar) set(art.landFar, 'fill', c.land);
  for (const node of [art.layers.land, art.banks]) if (node) set(node, 'stroke', c.beach);
  set(art.field, 'fill', c.field);
  for (const h of art.hills) {
    set(h.body, 'fill', c.hill);
    for (const node of [h.shade, h.foot]) set(node, 'fill', c.hillShade);
    set(h.crowns, 'fill', c.crowns);
  }
  for (const band of art.bands) for (const k of MAP_DOTS) set(band[k], 'fill', c[k]);
}

// The checker's rules for a scenery file's departureIsland (src/scenery.js sceneryProblems), as loadFlight gives it: { from, map, hills }.
export function departureIslandProblems(v, at) {
  if (v === undefined) return [];
  if (!v || typeof v !== 'object' || Array.isArray(v) || typeof v.from !== 'string' || !/^flights\/[a-z0-9-]+\/scenery\.json$/.test(v.from)) return [`${at} should be { "from": "flights/<the flight that lands there>/scenery.json" }`];
  // (The file as written, not loaded yet: nothing more to say.)
  if (!('map' in v)) return [];
  if (!v.map?.land?.length) return [`${at}: ${v.from} has no island to leave (an arrivalMap with land)`];
  return [];
}
