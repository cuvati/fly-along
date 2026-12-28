// The arrival's map: the real water and the city round the landing runway, seen from where the aircraft
// really is (Ilulissat → Montréal, stage 3: docs/archive/2026-11-24-ilulissat-montreal-build-plan.md). A leaf
// module: pure functions, no DOM. The windscreen (src/windscreen.js) asks it for two outlines a frame —
// the water and the city — and draws them as flat fills over the arrival's field rows and under the
// approach's runway and airfield (src/windscreen-art.js puts the layer there).
//
// WHAT IT IS. The flight's scenery file may carry an `arrivalMap` (only Ilulissat → Montréal does):
//   origin  [lat, lon]: where the map's metres are counted from (the landing runway's threshold);
//   water   rings of [lat, lon]: the rivers and lakes (OpenStreetMap's water, simplified by us);
//   islands rings of [lat, lon]: the islands in them, cut out of the water so the ground shows (the
//           water's rings are wound one way and the islands' the other, and the path is filled by the
//           non-zero rule: where two pieces of river overlap at a seam it stays water; an island lying
//           in such an overlap would be drawn as water, and none of the map's does);
//   city    rings of [lat, lon]: where the ground is town, drawn as flat ground (no buildings, nothing
//           named: the landmark licence check of docs/archive/2026-11-24-montreal-sketches/README.md comes first);
//   credit  the data's licence line (ODbL: "© OpenStreetMap contributors"), shown on the Credits page.
// An island's map (New York → Bermuda, stage 3: tools/make-island-map.mjs writes it) has its own layers instead, each
// optional, drawn in this order, from the bottom (MAP_LAYERS; a map without them draws exactly as before):
//   platform  the reef platform's seaward edge: the lagoon's turquoise inside it, the deep ocean beyond;
//   flats     the lagoon's paler sand flats, blotches inside it (part B: the lagoon not a flat sheet);
//   patches   the lagoon's darker floor (grass beds, patch reefs), blotches inside it;
//   reef      the rim reef, a broken band along the platform's edge;
//   land      the islands, green, with a thin pale line of beach round them;
//   deep      the water bodies over the land: the sounds and harbours mapped as water, the ponds.
// Between the land and the water bodies, an island's beaches (MAP_BEACH, Bermuda → St Maarten's): sand, and the
// people's colours on the beach before the runway (beachRed, beachGold, beachBlue).
// And its dots (part B, Remy's "Where people live"), over all of them: `trees` and `houses`, flat lists of
// [x, y, size] (metres east and north of the origin, and across), drawn as small flat shapes sized by their
// distance (mapDots): the trees dark, each house a white roof over its wall in shade (we fly into the sun).
//
// HOW IT IS SEEN. Across, at its true bearing (TAXI_FOCAL px for a unit of sideways angle, as every
// bearing in the picture). Down, in the approach's own depth: a point d m ahead is drawn where the
// approach puts the ground d / M_APP runway units ahead (FIELD_EYE x eyeRatio / units below the horizon,
// src/windscreen.js approachGeometry), so the river lies on the same ground as the field rows and the
// runway and comes towards us exactly as they do. (The approach squeezes its distances to keep the
// runway readable from miles out; a river drawn at its true depth would slide over the fields.) The
// sideways angle is left true so that Mount Royal (the flight's peak, placed by its bearing) stands on
// its own part of the island.
//
// House style: flat fills, no gradient, no blur, no filter.

const R1 = (v) => Math.round(v * 10) / 10;
// A number to a tenth as text, exactly as `${R1(v)}` writes it, but put together from whole numbers: turning a fraction
// into text is slow (about ten times slower), and an outline a frame is thousands of them.
const TENTHS = ['', '.1', '.2', '.3', '.4', '.5', '.6', '.7', '.8', '.9'];
export function tenths(v) {
  const n = Math.round(v * 10);
  const m = n < 0 ? -n : n;
  if (!(m < 2e9)) return `${n / 10}`;
  const whole = (m / 10) | 0;
  return `${n < 0 ? '-' : ''}${whole}${TENTHS[m - whole * 10]}`;
}
const rad = (deg) => (deg * Math.PI) / 180;
const M_PER_DEG = 111195; // metres per degree of latitude (a sphere of 6,371 km)
export const THIN = 1.2;
export const REACH_PX = 20000;
export const MAP_LAYERS = Object.freeze(['platform', 'flats', 'patches', 'reef', 'land', 'deep']);
// An island's beaches (Bermuda → St Maarten, 19 Dec 2026: docs/2026-12-19-st-maarten/README.md), each optional, drawn over
// its land and under its water bodies: the sand (OpenStreetMap's beaches) and, on the beach before the runway, the
// people's colours (MAP_BEACH's last three: towels and parasols, small flat specks in three colours, nobody drawn;
// tools/make-island-map.mjs places them). MAP_DRAWN: every layer of an island's map in the order it is drawn.
export const MAP_BEACH = Object.freeze(['sand', 'beachRed', 'beachGold', 'beachBlue']);
export const MAP_DRAWN = Object.freeze([...MAP_LAYERS.slice(0, MAP_LAYERS.indexOf('deep')), ...MAP_BEACH, 'deep']);
export const MAP_DOTS = Object.freeze(['trees', 'walls', 'roofs']);
// The beach round the land: its outline stroked this wide (px), under its fill, so half of it shows outside.
export const MAP_BEACH_PX = 1.6;
// The island's layers far off go towards the haze over the sea (mapHaze: none within HAZE_FROM km of the map's
// origin, HAZE_MOST by HAZE_FULL km), in fortieths, so the colours are written a few times a minute, not a frame.
export const HAZE_FROM = 6, HAZE_FULL = 90, HAZE_MOST = 0.55;
export function mapHaze(map, lat, lon) {
  const f = mapFrame(map);
  if (!f || !Number.isFinite(lat) || !Number.isFinite(lon)) return 0;
  const [e, n] = f.en([lat, lon]);
  const u = Math.min(1, Math.max(0, (Math.hypot(e, n) / 1000 - HAZE_FROM) / (HAZE_FULL - HAZE_FROM)));
  return Math.round(HAZE_MOST * Math.sqrt(u) * 40) / 40;
}

// How far an island's shallow water has gone towards the open sea's colour, 0 to 1, by the map's distance: a map's own
// `glance` ([from, to], km from its origin), else by the square of its haze's way to its most. St Maarten's: its
// shallows are a narrow band along the shore, so from 20 NM off at 3,000 ft their ends are thinner than a pixel, and
// bright turquoise there stepped along the screen's rows like a stair. In fiftieths, as the haze is in fortieths.
export function mapGlance(map, lat, lon) {
  const own = map?.glance;
  if (!own) return (mapHaze(map, lat, lon) / HAZE_MOST) ** 2;
  const f = mapFrame(map);
  if (!f || !Number.isFinite(lat) || !Number.isFinite(lon)) return 0;
  const [e, n] = f.en([lat, lon]);
  const u = Math.min(1, Math.max(0, (Math.hypot(e, n) / 1000 - own[0]) / (own[1] - own[0])));
  return Math.round(u * u * (3 - 2 * u) * 50) / 50;
}

// The map's rings in metres (east, north) from its origin: worked out once per map.
const made = new WeakMap();
// (Let go of what mapFrame worked out of a map no longer drawn.)
export const mapForget = (map) => { made.delete(map); };
export function mapFrame(map) {
  if (!map) return null;
  let f = made.get(map);
  if (!f) {
    const [lat0, lon0] = map.origin;
    const k = Math.cos(rad(lat0));
    const en = ([lat, lon]) => [(lon - lon0) * M_PER_DEG * k, (lat - lat0) * M_PER_DEG];
    const rings = (list) => (list ?? []).map((ring) => {
      const pts = ring.map(en);
      // (Each ring's centre and reach, to leave out a ring wholly behind us cheaply.)
      let [cx, cy] = [0, 0];
      for (const [x, y] of pts) { cx += x; cy += y; }
      cx /= pts.length; cy /= pts.length;
      const reach = Math.max(...pts.map(([x, y]) => Math.hypot(x - cx, y - cy)));
      return { pts, cx, cy, reach };
    });
    // (Wound one way, the islands the other: the water path is filled non-zero.)
    const area = (pts) => pts.reduce((a, [x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; return a + x0 * y1 - x1 * y0; }, 0);
    const wind = (list, ccw) => (list ?? []).map((ring) => { const pts = ring.map(en); return (area(pts) > 0) === ccw ? ring : ring.slice().reverse(); });
    f = { en, water: rings([...wind(map.water, true), ...wind(map.islands, false)]), city: rings(wind(map.city, true)) };
    // (An island's layers, only those the map has: each its own path, filled non-zero.)
    f.layers = MAP_DRAWN.filter((k) => map[k]?.length);
    for (const k of f.layers) f[k] = rings(wind(map[k], true));
    // (The land wound the other way, for the outline of an island's water: the platform less the land, a hole in it.)
    if (map.land?.length) f.landHoles = rings(wind(map.land, false));
    // (The dots as typed arrays, x, y, size; each with its rank, a fixed number in [0, 1) from its place in the
    // list, which says how far off it is still drawn: mapDots.)
    const dots = (list) => (Array.isArray(list) && list.length >= 3 ? Float64Array.from(list) : null);
    f.houses = dots(map.houses);
    f.trees = dots(map.trees);
    made.set(map, f);
  }
  return f;
}

// One ring seen from the eye: [right, ahead] (m) of each point, clipped to `near` m ahead
// (Sutherland-Hodgman against one plane), or null if nothing of it is ahead.
function seen(ring, e, n, sinH, cosH, near) {
  // (Wholly behind: its centre further behind than its reach.)
  const ahead0 = (ring.cx - e) * sinH + (ring.cy - n) * cosH;
  if (ahead0 + ring.reach < near) return null;
  const out = [];
  const pts = ring.pts;
  let prev = pts[pts.length - 1];
  let pd = (prev[0] - e) * sinH + (prev[1] - n) * cosH;
  let pr = (prev[0] - e) * cosH - (prev[1] - n) * sinH;
  for (const p of pts) {
    const d = (p[0] - e) * sinH + (p[1] - n) * cosH;
    const r = (p[0] - e) * cosH - (p[1] - n) * sinH;
    if ((d >= near) !== (pd >= near)) {
      const t = (near - pd) / (d - pd);
      out.push(pr + (r - pr) * t, near);
    }
    if (d >= near) out.push(r, d);
    pd = d; pr = r;
  }
  return out.length >= 6 ? out : null;
}

// How far below the horizon a point is drawn (px) that the approach's depth puts y px below it: y itself, or (an
// island's map over the ocean, view.drop: the sea's dipped horizon, px) never above the sea's edge, the far points
// eased down onto it and the near ones (y well over the drop) where they were: the root of y² and drop².
const belowFor = (view) => (view.drop > 0 ? (y) => Math.hypot(y, view.drop) : (y) => y);

// An outline's path data, point by point, less what can't be seen: across [x0, x1], or null for all of it. Of a run of
// points all left of x0, or all right of x1, the middle ones are left out (the line between its first and its last
// stays on that side, as the run did); an outline wholly on one side is left out whole.
export function offSide(across) {
  const [x0, x1] = across ?? [-Infinity, Infinity];
  let d = '';
  let run = 0; // the side the last points are on: -1, 1, or 0 in view
  let held = false; // the run's last point so far ([hx, hy]), not written yet
  let [hx, hy] = [0, 0];
  let seen = false; // whether they have not all been on one side
  return {
    add(x, y) {
      const side = x < x0 ? -1 : x > x1 ? 1 : 0;
      if (side && side === run) { held = true; hx = x; hy = y; return; }
      if (!side || d) seen = true;
      if (held) { d += `L${tenths(hx)} ${tenths(hy)}`; held = false; }
      d += `${d ? 'L' : 'M'}${tenths(x)} ${tenths(y)}`;
      run = side;
    },
    path: (closed) => (seen ? `${d}${held ? `L${tenths(hx)} ${tenths(hy)}` : ''}${closed ? 'Z' : ''}` : ''),
  };
}

// The two outlines on the glass, as path data ('' for none). view: where the eye is and how the picture
// is drawn:
//   lat, lon, heading (degrees true), eye (the approach's eyeRatio, src/windscreen.js);
//   cx, horizon (px), focal (TAXI_FOCAL: px for a unit of sideways angle), fieldEye (FIELD_EYE) and
//   mApp (M_APP: metres a runway unit on the approach).
// only (an island's map in two parts, mapSplit): { flags: { <layer>: a ring's 1 near, 0 far }, want: 1 or 0 }, only
// those rings drawn.
// A point of the map ([east, north] m from its origin: [0, 0] its origin, an island's landing threshold) on the glass as
// mapPaths draws it, [x, y] (px), or null behind the eye (or nearer than 1 m ahead).
export function mapOnGlass(map, view, [pe, pn] = [0, 0]) {
  const f = mapFrame(map);
  if (!f || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return null;
  const [e, n] = f.en([view.lat, view.lon]);
  const [sinH, cosH] = [Math.sin(rad(view.heading)), Math.cos(rad(view.heading))];
  const d = (pe - e) * sinH + (pn - n) * cosH;
  if (!(d > 1)) return null;
  const r = (pe - e) * cosH - (pn - n) * sinH;
  const down = view.fieldEye * Math.max(1, view.eye) * view.mApp;
  return [view.cx + (view.focal * r) / d, view.horizon + belowFor(view)(down / d)];
}

// (view.across: [x0, x1], the px across the windows can show, with a margin (src/windscreen.js shownAcross). A shore runs
// far off them on either side, and what goes on out there, wholly left of x0 or wholly right of x1, can't be seen: of
// a run of points on one side only its first and last are written (offSide), so every line that comes into view, and
// what it fills there, is exactly the same. view.glintAcross: [x0, x1], the px across the sun's glitter on the water
// reaches, with a margin: given, out.glint is the water it shows on (the platform, the land's holes in it, the deep) as
// one outline, cut to there in the same way: nothing of it further off can show.)
export function mapPaths(map, view, only = null) {
  const f = mapFrame(map);
  if (!f || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return { water: '', city: '', ...Object.fromEntries((f?.layers ?? []).map((k) => [k, ''])) };
  const [e, n] = f.en([view.lat, view.lon]);
  const [sinH, cosH] = [Math.sin(rad(view.heading)), Math.cos(rad(view.heading))];
  const eye = Math.max(1, view.eye);
  // Down: d m ahead is d / mApp runway units, drawn fieldEye x eye / units below the horizon.
  const down = view.fieldEye * eye * view.mApp;
  // Nearer than this the ground is below the bottom of any window, even in a bank (1,500 px down).
  const near = Math.max(1, down / 1500);
  // (Far out to the side a point near that floor would be millions of px off: held within REACH_PX of
  // the middle, off the glass either way, so the fill is never asked to rasterise a giant shape.)
  const clampX = (x) => Math.max(view.cx - REACH_PX, Math.min(view.cx + REACH_PX, x));
  const below = belowFor(view);
  // (Where on the glass it is drawn, when asked (view.box): px from the middle and the horizon, for mapDriftError.)
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const glint = { platform: '', land: '', deep: '' };
  const draw = (rings, flags = null, water = null) => {
    let d = '';
    for (let i = 0; i < rings.length; i++) {
      if (flags && flags[i] !== only.want) continue;
      const ring = rings[i];
      const q = seen(ring, e, n, sinH, cosH, near);
      if (!q) continue;
      // (A point within THIN px of the last one drawn is left out: far off, a shore's many points
      // fall on a pixel or two at the horizon.)
      let [lx, ly] = [Infinity, Infinity];
      let k = 0;
      // (The land's holes in the glitter's water, given glintAcross, are for that alone.)
      const line = view.glintAcross && water === 'land' ? null : offSide(view.across);
      const lit = water && view.glintAcross ? offSide(view.glintAcross) : null;
      for (let i = 0; i < q.length; i += 2) {
        const x = R1(clampX(view.cx + (view.focal * q[i]) / q[i + 1]));
        const y = R1(view.horizon + below(down / q[i + 1]));
        if (Math.abs(x - lx) < THIN && Math.abs(y - ly) < THIN && i < q.length - 2) continue;
        k++;
        if (line) line.add(x, y);
        if (lit) lit.add(x, y);
        if (view.box) {
          if (x < box[0]) box[0] = x;
          if (x > box[2]) box[2] = x;
          if (y < box[1]) box[1] = y;
          if (y > box[3]) box[3] = y;
        }
        [lx, ly] = [x, y];
      }
      if (line) d += line.path(k >= 3);
      if (lit) glint[water] += lit.path(k >= 3);
    }
    return d;
  };
  const out = only ? { water: '', city: '' } : { water: draw(f.water), city: draw(f.city) };
  for (const k of f.layers) out[k] = draw(f[k], only?.flags[k], k === 'platform' || k === 'deep' ? k : null);
  if (view.glint && f.landHoles) out.landHoles = draw(f.landHoles, only?.flags.land, 'land');
  if (view.glintAcross) out.glint = glint.platform + glint.land + glint.deep;
  // (Cut to the glass (DRIFT_GLASS): a near part's shores run far off it, to REACH_PX across and 1,500 px down, and its
  // carrying on (mapDrift) is fitted to the box's width and made exact at its middle depth; fitted to all of it, it
  // was exact off the glass and the part was worked out again every frame on the final (the trim, 5 Dec).)
  if (view.box) {
    const g = DRIFT_GLASS;
    const [x0, y0, x1, y1] = [Math.max(g[0], box[0] - view.cx), Math.max(g[1], box[1] - view.horizon), Math.min(g[2], box[2] - view.cx), Math.min(g[3], box[3] - view.horizon)];
    out.box = box[0] <= box[2] && x0 <= x1 && y0 <= y1 ? [x0, y0, x1, y1] : null;
  }
  return out;
}

// How the map drawn from one view (`from`, as mapPaths' view) has moved by another (`to`), as one transform of the
// glass, so a map worked out a few times a second can be carried on in between (src/windscreen.js, an island's map):
// a point on the ground d m ahead is drawn at focal x right / d across and down / d below the horizon, so coming
// the ground DRIFT_DEPTH_PX below the horizon (low on the glass, where it moves most) nearer by `ahead` m scales it about the vanishing point by d / (d - ahead), exactly at that
// depth and very nearly elsewhere over a few frames' travel; a step `right` slides it across by focal x right / d; a
// turn slides it by about focal x the turn (radians: below); the height's own change (eye) stretches it down. An SVG
// transform.
export const DRIFT_DEPTH_PX = 150;
// (The transform's coefficients, relative to the glass's middle and the horizon: x' = A x + E, y' = B x + D y + F. A
// turn is not one slide in this picture (a point x across is moved by focal x the turn x (1 + (x / focal)²), and its
// depth changes with x): it is made exact at the middle of the part of the glass the map is drawn in (box, as
// mapPaths' with view.box; or the middle, depthPx down) and near it, a slide, a stretch across and a lean of its
// depth; so in a turn the map is carried on for some frames, not worked out again every one (the reviewer, fix
// round 2: in a 3°/s turn it was worked out every frame).)
const r6 = (v) => Math.round(v * 1e6) / 1e6;
function driftAt(map, from, to, depthPx, box) {
  const f = mapFrame(map);
  if (!f || !from || !Number.isFinite(to.lat) || !Number.isFinite(to.lon)) return null;
  const [e0, n0] = f.en([from.lat, from.lon]);
  const [e1, n1] = f.en([to.lat, to.lon]);
  const [sinH, cosH] = [Math.sin(rad(from.heading)), Math.cos(rad(from.heading))];
  const ahead = (e1 - e0) * sinH + (n1 - n0) * cosH;
  const right = (e1 - e0) * cosH - (n1 - n0) * sinH;
  const down = from.fieldEye * Math.max(1, from.eye) * from.mApp;
  const d = down / depthPx;
  const s = d / Math.max(d * 0.2, d - ahead);
  const k = Math.max(1, to.eye) / Math.max(1, from.eye);
  const slide = -(from.focal * right) / Math.max(d * 0.2, d - ahead);
  // (The turn about the box's middle, where the flight's own move has put it: there x / focal is um.)
  const turn = rad(((to.heading - from.heading + 540) % 360) - 180);
  const [T, cosT] = [Math.tan(turn), Math.cos(turn)];
  const [u0, u1] = (box ? [box[0], box[2]] : [0, 0]).map((x) => (s * x + slide) / from.focal);
  const ym = s * k * (box ? (box[1] + box[3]) / 2 : depthPx);
  const um = (u0 + u1) / 2;
  const xm = um * from.focal;
  const q = 1 + um * T;
  if (q < 0.2 || 1 + u0 * T < 0.2 || 1 + u1 * T < 0.2) return null;
  // (Across, the line nearest the turn's curve over the box (u0 to u1): its chord, moved half way towards the curve where
  // the curve runs parallel to it; at its middle without a box.)
  const g = (u) => (u - T) / (1 + u * T);
  let a = (1 + T * T) / (q * q);
  let e = from.focal * (g(um) - a * um);
  if (u1 - u0 > 1e-6 && Math.abs(T) > 1e-9) {
    a = (g(u1) - g(u0)) / (u1 - u0);
    const us = (Math.sqrt((1 + T * T) / a) - 1) / T;
    const chord = (u) => g(u0) + a * (u - u0);
    e = from.focal * (g(u0) - a * u0 + (g(us) - chord(us)) / 2);
  }
  const h = 1 / (cosT * q);
  const b = (ym * -T) / (cosT * q * q * from.focal);
  return [a * s, b * s, h * s * k, a * slide + e, b * slide - b * xm].map(r6);
}
export function mapDrift(map, from, to, depthPx = DRIFT_DEPTH_PX, box = null) {
  const m = driftAt(map, from, to, depthPx, box);
  if (!m) return '';
  const [A, B, D, E, F] = m;
  return `translate(${from.cx} ${from.horizon}) matrix(${A} ${B} 0 ${D} ${E} ${F}) translate(${-from.cx} ${-from.horizon})`;
}

// How far (px) mapDrift(map, from, to) has put the ground from where `to` sees it: the most, over a grid of points of
// the glass where the map is drawn (box: mapPaths' with view.box, px from the middle and down from the horizon; by
// default all of it), cut to the glass (DRIFT_GLASS: the windscreen's and the side window's, from the horizon to the
// glass's bottom in a bank), of the gap between a point of the ground seen from `from` and carried by the transform,
// and the same point seen from `to`. src/windscreen.js works the map out again once it would be more than
// DRIFT_MOST_PX: so the map carried on never strays from where it is by more than that, whatever the speed, the
// height, the turn, the frame rate or the time's speed-up.
export const DRIFT_GLASS = Object.freeze([-800, 0, 1350, 460]);
export const DRIFT_MOST_PX = 0.4;
// (In a turn, more: up to DRIFT_TURN_PX more at a standard rate turn (3°/s, DRIFT_TURN_RATE degrees a frame at 60 frames a
// second) or faster, in proportion below it. Turning, the whole picture slides across, 0.4 px a frame at the middle and
// several at the glass's sides, and a turn is not one transform in this picture (driftAt): held to DRIFT_MOST_PX, both
// parts were worked out again every frame of a turn (the reviewer, fix round 2), most of the island's cost. driftMost:
// the most for a part carried `frames` frames from `from` to `to`.)
export const DRIFT_TURN_PX = 1.6;
export const DRIFT_TURN_RATE = 0.05;
export function driftMost(from, to, frames) {
  const turn = Math.abs(((to.heading - from.heading + 540) % 360) - 180) / Math.max(1, frames);
  return DRIFT_MOST_PX + DRIFT_TURN_PX * Math.min(1, turn / DRIFT_TURN_RATE);
}
const GRID = [0, 0.25, 0.5, 0.75, 1];
export function mapDriftError(map, from, to, box = DRIFT_GLASS, depthPx = DRIFT_DEPTH_PX) {
  const f = mapFrame(map);
  if (!f || !from || !Number.isFinite(to.lat) || !Number.isFinite(to.lon)) return Infinity;
  const m = driftAt(map, from, to, depthPx, box && box !== DRIFT_GLASS ? box : null);
  if (!m) return Infinity;
  const [A, B, D, E, F] = m;
  const [e0, n0] = f.en([from.lat, from.lon]);
  const [e1, n1] = f.en([to.lat, to.lon]);
  const [s0, c0] = [Math.sin(rad(from.heading)), Math.cos(rad(from.heading))];
  const [s1, c1] = [Math.sin(rad(to.heading)), Math.cos(rad(to.heading))];
  const down0 = from.fieldEye * Math.max(1, from.eye) * from.mApp;
  const down1 = to.fieldEye * Math.max(1, to.eye) * to.mApp;
  const [drop0, drop1] = [from.drop > 0 ? from.drop : 0, to.drop > 0 ? to.drop : 0];
  if (!box) return 0;
  const [x0, y0, x1, y1] = [Math.max(box[0], DRIFT_GLASS[0]), Math.max(box[1], drop0 + 0.5), Math.min(box[2], DRIFT_GLASS[2]), Math.min(box[3], DRIFT_GLASS[3])];
  if (x0 > x1 || y0 > y1) return 0;
  let most = 0;
  for (const gx of GRID) for (const gy of GRID) {
    const [px, py] = [x0 + (x1 - x0) * gx, y0 + (y1 - y0) * gy];
    // (The probe's own point of the ground, as `from` drew it: its depth under the sea's dip undone.)
    if (py <= drop0 + 0.5) continue;
    const plain = Math.sqrt(py * py - drop0 * drop0);
    const d = down0 / plain;
    const r = (px * d) / from.focal;
    const e = e0 + d * s0 + r * c0;
    const n = n0 + d * c0 - r * s0;
    // (Seen from `to`.)
    const d1 = (e - e1) * s1 + (n - n1) * c1;
    if (d1 <= 1) return Infinity;
    const r1 = (e - e1) * c1 - (n - n1) * s1;
    const seenX = (to.focal * r1) / d1;
    const seenY = Math.hypot(down1 / d1, drop1);
    // (Carried by the transform: about the middle and the horizon.)
    const x2 = A * px + E;
    const y2 = B * px + D * py + F;
    most = Math.max(most, Math.hypot(x2 - seenX, y2 - seenY));
  }
  return most;
}

// The dots on the glass (the map's trees and houses), as path data: { trees, walls, roofs } ('' for none). view: as
// mapPaths'. Each dot is seen where it is, across at its true bearing and down in the approach's own depth (as the
// map's outlines), and drawn its own size there: size x focal / d px across, and its depth (size x down / d² px)
// down the glass, so near dots are big and far ones small (the dawn sheet's critic: "house dots the same size near
// and far"). A roof is that rectangle; its wall the same width under it, half as tall (the wall towards us, in
// shade). Far off they are thinned (DOT_KEEP_KM: beyond it a dot is drawn only if its rank is under DOT_KEEP_KM / d
// km, and those drawn a little bigger, so a village far off is a few specks, not a speckle), and none is drawn
// smaller than DOT_MIN_PX or beyond DOT_FAR_KM. At most DOTS_MOST of each kind are drawn a frame (the thinning raised
// to fit, near and far alike), so the picture stays light whatever the view.
export const DOT_KEEP_KM = 3;
export const STAND = 0.6;
export const DOT_FAR_KM = 60;
export const DOT_MIN_PX = 0.9;
export const DOTS_MOST = 800;
// (The glass's reach, px from the middle across, and down from the horizon: a dot beyond it is not drawn.)
export const DOT_REACH = Object.freeze([1600, 520]);
const rank = (i) => {
  let h = Math.imul((i + 1) | 0, 2654435761) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
// Of a list of dots (`step` numbers or things each, the first its rank over its keep, 0 to 1), the rank they must be under
// for at most `most` to be drawn: 1 for all, else the one `most` others are under. (Counted into bins first, so only the
// bin it falls in is sorted, not thousands of them.)
const RANK_BINS = 256;
const binOf = (r) => Math.min(RANK_BINS, Math.floor(r * RANK_BINS));
export function rankLimit(list, step, most) {
  if (list.length / step <= most) return 1;
  const bins = new Uint32Array(RANK_BINS + 1);
  for (let j = 0; j < list.length; j += step) bins[binOf(list[j])]++;
  let [bin, under] = [0, 0];
  while (under + bins[bin] <= most) under += bins[bin++];
  const those = [];
  for (let j = 0; j < list.length; j += step) if (binOf(list[j]) === bin) those.push(list[j]);
  return those.sort((a, b) => a - b)[most - under];
}
const RANKS = new Map();
export const ranksFor = (n) => {
  let r = RANKS.get(n);
  if (!r) { r = Float64Array.from({ length: n }, (_, i) => rank(i)); RANKS.set(n, r); }
  return r;
};
// only (an island's map in two parts, mapSplit): { flags: { trees, houses: a dot's 1 near, 0 far }, want: 1 or 0, limit:
// { trees, houses }: the thinning worked out over them all, mapDotLimits; seen: mapDotsSeen's of this very view, so the
// dots are not looked for again }: only those dots, thinned alike.
export function mapDots(map, view, only = null) {
  const f = mapFrame(map);
  const out = { trees: '', walls: '', roofs: '' };
  if (!f || (!f.houses && !f.trees) || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return out;
  const down = view.fieldEye * Math.max(1, view.eye) * view.mApp;
  const [x0, x1] = view.across ?? [-Infinity, Infinity];
  const draw = (kind, shape) => {
    const list = f[kind];
    if (!list) return;
    const flags = only?.flags[kind] ?? null;
    const found = only?.seen?.view === view ? only.seen[kind] : dotsSeen(f, kind, view, flags, only?.want);
    const limit = only ? only.limit[kind] : dotLimit(found.seenAt);
    const { seenAt, which } = found;
    for (let j = 0; j < seenAt.length; j += 5) {
      if (flags && flags[which[j / 5]] !== only.want) continue;
      if (limit < 1 && seenAt[j] >= limit) continue;
      const d = seenAt[j + 3];
      const size = seenAt[j + 4] / (limit < 1 ? Math.sqrt(limit) : 1);
      const w = Math.max(DOT_MIN_PX, (view.focal * size) / d);
      // (Its height on the glass: what the ground it stands on takes (foreshortened), or, seen low, at least STAND of
      // its width: a tree or a house stands up from the ground, and seen from a few miles off it is its side that shows.)
      const h = Math.max(DOT_MIN_PX * 0.7, Math.min(w, Math.max(w * STAND, (down * size) / (d * d))));
      const x = view.cx + seenAt[j + 1] - w / 2;
      if (x + w < x0 || x > x1) continue; // (off the windows: mapPaths' view.across)
      shape(R1(x), R1(view.horizon + seenAt[j + 2]), R1(w), h);
    }
  };
  const trees = [];
  // (A tree a mound, its crown's round top: one curve over its foot.)
  draw('trees', (x, y, w, h) => { const wide = tenths(w); trees.push(`M${tenths(x)} ${tenths(y)}q${tenths(w / 2)} ${tenths(-2 * h)} ${wide} 0Z`); });
  const walls = [];
  const roofs = [];
  draw('houses', (x, y, w, h) => {
    const hh = R1(Math.max(0.4, h * 0.45));
    const [left, wide] = [tenths(x), tenths(w)];
    walls.push(`M${left} ${tenths(y)}h${wide}v${tenths(-hh)}h-${wide}Z`);
    roofs.push(`M${left} ${tenths(y - hh)}h${wide}v${tenths(-Math.max(0.5, h * 0.55))}h-${wide}Z`);
  });
  out.trees = trees.join('');
  out.walls = walls.join('');
  out.roofs = roofs.join('');
  return out;
}
// (The dots of one kind in view: for each, its rank over its keep (those kept far off spread over 0 to 1 as the near
// ones', so one cut thins both alike), x, y on the glass from the middle and the horizon, its distance, its size; only
// those flagged `want`, given flags. { seenAt: those five each, which: each one's place in the map's list }.)
function dotsSeen(f, kind, view, flags = null, want = 1) {
  const list = f[kind];
  const seenAt = [];
  const which = [];
  if (!list) return { seenAt, which };
  const [e, n] = f.en([view.lat, view.lon]);
  const [sinH, cosH] = [Math.sin(rad(view.heading)), Math.cos(rad(view.heading))];
  const down = view.fieldEye * Math.max(1, view.eye) * view.mApp;
  const near = Math.max(1, down / 1500);
  const below = belowFor(view);
  const keepM = DOT_KEEP_KM * 1000;
  const farM = DOT_FAR_KM * 1000;
  const ranks = ranksFor(list.length / 3);
  for (let i = 0, k = 0; i < list.length; i += 3, k++) {
    if (flags && flags[k] !== want) continue;
    const dx = list[i] - e;
    const dy = list[i + 1] - n;
    const d = dx * sinH + dy * cosH;
    if (d < near || d > farM) continue;
    const keep = d > keepM ? keepM / d : 1;
    if (ranks[k] >= keep) continue;
    const r = dx * cosH - dy * sinH;
    const x = view.focal * r / d;
    if (x < -DOT_REACH[0] || x > DOT_REACH[0]) continue;
    const y = below(down / d);
    if (y > DOT_REACH[1]) continue;
    seenAt.push(ranks[k] / keep, x, y, d, list[i + 2] / Math.sqrt(keep));
    which.push(k);
  }
  return { seenAt, which };
}
// (Too many in view: only the DOTS_MOST lowest of those ranks drawn, the rest left out (and each drawn a little bigger):
// the rank they must be under, 1 for all.)
const dotLimit = (seenAt) => rankLimit(seenAt, 5, DOTS_MOST);
// The thinning of an island's dots over all of them in view (mapDots' limit), for drawing them in two parts.
// seen: the dots in view, when they are known already (mapDotsSeen).
export function mapDotLimits(map, view, seen = mapDotsSeen(map, view)) {
  return seen ? { trees: dotLimit(seen.trees.seenAt), houses: dotLimit(seen.houses.seenAt) } : { trees: 1, houses: 1 };
}
// All of an island's dots in view, looked for once for its thinning and its two parts: { view, trees, houses } (dotsSeen's).
export function mapDotsSeen(map, view) {
  const f = mapFrame(map);
  if (!f || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return null;
  return { view, trees: dotsSeen(f, 'trees', view), houses: dotsSeen(f, 'houses', view) };
}

// An island's map in two parts (src/windscreen.js): what lies nearer than `depthM` m ahead (a ring with any point
// nearer, a dot nearer) is worked out every frame, exactly; the rest, far off, where the map moves least on the
// glass, a few times a second and carried on in between (mapDrift). Each ring's and each dot's part, 1 near or 0 far:
// { flags: { <layer>: Uint8Array of its rings, trees, houses: of the dots }, near: how many rings and dots are near }.
export function mapSplit(map, view, depthM) {
  const f = mapFrame(map);
  const flags = {};
  let near = 0;
  if (!f) return { flags, near };
  const [e, n] = f.en([view.lat, view.lon]);
  const [sinH, cosH] = [Math.sin(rad(view.heading)), Math.cos(rad(view.heading))];
  for (const k of f.layers) {
    flags[k] = Uint8Array.from(f[k], (ring) => {
      // (Wholly further than depthM (its centre's distance less its reach, then its points), or wholly behind: far.)
      const c = (ring.cx - e) * sinH + (ring.cy - n) * cosH;
      if (c - ring.reach >= depthM || c + ring.reach <= 0) return 0;
      let [nearer, ahead] = [false, false];
      for (const [x, y] of ring.pts) {
        const d = (x - e) * sinH + (y - n) * cosH;
        if (d < depthM) nearer = true;
        if (d > 0) ahead = true;
        if (nearer && ahead) { near++; return 1; }
      }
      return 0;
    });
  }
  for (const kind of ['trees', 'houses']) {
    const list = f[kind];
    if (!list) continue;
    const out = new Uint8Array(list.length / 3);
    for (let i = 0, k = 0; i < list.length; i += 3, k++) {
      const d = (list[i] - e) * sinH + (list[i + 1] - n) * cosH;
      if (d > 0 && d < depthM) { out[k] = 1; near++; }
    }
    flags[kind] = out;
  }
  return { flags, near };
}

// An island's map on the ground (src/windscreen.js taxiPaths: the arrival's taxi view, from the touchdown to the stand),
// at the eye's own height: its layers as the ground's own (the lagoon, the harbours and the sea round the land, the
// land, the sounds) and its trees and houses standing on them, against the sky at the horizon. In the arrival kit's
// frame ([metres past the landing threshold, metres left of it]: the map's origin is that threshold, `heading` the
// runway's true heading), worked out once: only what lies within GROUND_REACH_KM of the field (beyond, a ring is under
// a pixel at the horizon from a few metres up). { layers: { <layer>: [ring: Float64Array a, l, ...] }, trees, houses:
// Float64Array a, l, size }.
export const GROUND_REACH_KM = 12;
// (Only the layers that show from a few metres up: the lagoon's floor, its patches and its sand, are a line at the
// horizon there, the platform's own colour.)
export const GROUND_LAYERS = Object.freeze(['platform', 'reef', 'land', 'deep']);
const onKit = new WeakMap();
export function mapKitFrame(map, heading) {
  const f = mapFrame(map);
  if (!f) return null;
  let k = onKit.get(map);
  if (!k || k.heading !== heading) {
    const [sinH, cosH] = [Math.sin(rad(heading)), Math.cos(rad(heading))];
    const reach = GROUND_REACH_KM * 1000;
    const ring = (r) => {
      if (Math.hypot(r.cx, r.cy) - r.reach > reach) return null;
      const out = new Float64Array(r.pts.length * 2);
      r.pts.forEach(([e, n], i) => { out[2 * i] = e * sinH + n * cosH; out[2 * i + 1] = n * sinH - e * cosH; });
      return out;
    };
    const dots = (list) => {
      if (!list) return null;
      const out = [];
      for (let i = 0; i < list.length; i += 3) {
        const [e, n] = [list[i], list[i + 1]];
        if (Math.hypot(e, n) > reach) continue;
        out.push(e * sinH + n * cosH, n * sinH - e * cosH, list[i + 2]);
      }
      return Float64Array.from(out);
    };
    k = { heading, layers: Object.fromEntries(f.layers.filter((key) => GROUND_LAYERS.includes(key)).map((key) => [key, f[key].map(ring).filter(Boolean)])), trees: dots(f.trees), houses: dots(f.houses) };
    onKit.set(map, k);
  }
  return k;
}
// The ground's heights (m): a house's two storeys; a tree's TREE_TALL times its dot's size (a clump's width from the air),
// kept within TREE_TALL_M, one to two storeys above the houses (Bermuda's cedars, palms and casuarinas; the picture
// critic, stage 3's fix round 2: trees five to eight times the houses' height read as round hills), its crown no wider
// than TREE_WIDE times its height.
export const TREE_TALL = 0.45;
export const TREE_TALL_M = Object.freeze([7, 12]);
export const TREE_WIDE = 1.4;
export const HOUSE_TALL = 6.5;
// (Trees and houses are drawn far to near in bands (each a path of trees, of walls and of roofs, the houses under the
// trees), split at these distances (m): nothing far is painted over something near in another band, and within one a
// tree covers a house, never the other way round.)
export const GROUND_BANDS_M = Object.freeze([150, 300, 600, 1200, 2400]);
export const GROUND_BANDS = GROUND_BANDS_M.length + 1;
// On the ground the dots are seen to GROUND_DOTS_KM, the far ones thinned (as mapDots: beyond GROUND_KEEP_M a dot only
// if its rank is under GROUND_KEEP_M / d), at most GROUND_DOTS_MOST of each.
export const GROUND_DOTS_KM = 6;
export const GROUND_KEEP_M = 800;
export const GROUND_DOTS_MOST = 500;
// (The last one worked out, given again as long as nothing of it would be more than GROUND_STILL_PX from where it is
// now: the stand, holding short, and much of the slow taxi. Checked on GROUND_PROBES of its nearest points on the glass
// (they move the most) and three far ones (the turns).)
export const GROUND_STILL_PX = 0.4;
const GROUND_PROBES = 16;
let groundLast = null;
// (Keeps the n nearest [d, a, l, h] in list, nearest first.)
const keepNear = (list, n, d, a, l, h) => {
  if (list.length >= n && d >= list[list.length - 1][0]) return;
  let i = list.length;
  while (i > 0 && list[i - 1][0] > d) i--;
  list.splice(i, 0, [d, a, l, h]);
  if (list.length > n) list.pop();
};
// The buildings' sides as they are on the glass, [x, depth, x, depth] from left to right (one behind `near`: left out).
const sidesSeen = (buildings, pt, proj, near) => buildings.flatMap((outline) => {
  const at = outline.map(([a, l]) => { const q = pt(a, l, 0); return q[1] > near ? [proj(q)[0], q[1]] : null; });
  return at.map((q, i) => { const e = at[(i + 1) % at.length]; return !q || !e || q[0] === e[0] ? null : q[0] < e[0] ? [...q, ...e] : [...e, ...q]; }).filter(Boolean);
});
// kit: mapKitFrame's. pt(a, l, h): a point of the kit's frame seen from the eye, [right, ahead, h] (m); proj: that point
// on the glass, [x, y] (px); near: nearer than this (m) is under the nose. Path data: { <layer>, dots }, dots the
// GROUND_BANDS bands' { trees, walls, roofs }, the farthest first.
// buildings: the airfield's (outlines [a, l]), drawn over the island: a tree or house nearer to us than one it stands in
// front of goes in `fore` instead of its band ({ trees, walls, roofs }, drawn over them), so none shows half behind a
// wall with its foot below it (Bermuda's hangar: the blind critics, 24 Dec 2026).
// fresh: work it out again whatever (the tests). across: [x0, x1], what the windows can show across (mapPaths' view.across).
export function mapOnGround(kit, pt, proj, near, fresh = false, across = null, buildings = null) {
  const [x0, x1] = across ?? [-Infinity, Infinity];
  const out = { dots: Array.from({ length: GROUND_BANDS }, () => ({ trees: '', walls: '', roofs: '' })), fore: { trees: '', walls: '', roofs: '' } };
  if (!kit) return out;
  if (!fresh && groundLast && groundLast.kit === kit && groundLast.near === near && groundLast.x0 === x0 && groundLast.x1 === x1) {
    let most = 0;
    for (const [a, l, h, x, y] of groundLast.probes) {
      const q = pt(a, l, h);
      if (!(q[1] > near)) { most = Infinity; break; }
      const [xn, yn] = proj(q);
      most = Math.max(most, Math.abs(xn - x), Math.abs(yn - y));
      if (most > GROUND_STILL_PX) break;
    }
    if (most <= GROUND_STILL_PX) return groundLast.out;
  }
  const nearest = [];
  // (The glass's middle and horizon as proj has them (a point far ahead), and its reach either way: DOT_REACH.)
  const [gx, gy] = proj([0, 1e7, 0]);
  const onGlass = ([x, y]) => Math.abs(x - gx) < DOT_REACH[0] && y - gy < DOT_REACH[1];
  for (const [key, rings] of Object.entries(kit.layers)) {
    let d = '';
    for (const r of rings) {
      // (Its points seen from the eye, clipped to `near` ahead (one plane), then on the glass, a point within THIN px of
      // the last left out.)
      const seenPts = [];
      let ahead = false;
      for (let i = 0; i < r.length; i += 2) {
        const q = pt(r[i], r[i + 1], 0);
        if (q[1] >= near) {
          ahead = true;
          if (q[1] < (nearest[GROUND_PROBES - 1]?.[0] ?? Infinity) && onGlass(proj(q))) keepNear(nearest, GROUND_PROBES, q[1], r[i], r[i + 1], 0);
        }
        seenPts.push(q);
      }
      if (!ahead) continue;
      const clipped = [];
      for (let i = 0; i < seenPts.length; i++) {
        const [a, b] = [seenPts[i], seenPts[(i + 1) % seenPts.length]];
        const [fa, fb] = [a[1] - near, b[1] - near];
        if (fa >= 0) clipped.push(a);
        if ((fa >= 0) !== (fb >= 0)) { const u = fa / (fa - fb); clipped.push([a[0] + (b[0] - a[0]) * u, near, 0]); }
      }
      if (clipped.length < 3) continue;
      let [lx, ly] = [Infinity, Infinity];
      let k = 0;
      const line = offSide(across);
      for (let i = 0; i < clipped.length; i++) {
        const at = proj(clipped[i]);
        const x = R1(Math.max(-REACH_PX, Math.min(REACH_PX, at[0])));
        const y = R1(at[1]);
        if (Math.abs(x - lx) < THIN && Math.abs(y - ly) < THIN && i < clipped.length - 1) continue;
        k++;
        line.add(x, y);
        lx = x;
        ly = y;
      }
      d += line.path(k >= 3);
    }
    out[key] = d;
  }
  // (The trees and houses standing on the ground, their own size where they are: a tree a round crown, a house its wall under
  // a thin pale roof (seen from a few metres up, the roof's edge); each in its band, by its distance.)
  const farM = GROUND_DOTS_KM * 1000;
  const bandOf = (d) => { let b = 0; while (b < GROUND_BANDS_M.length && d > GROUND_BANDS_M[b]) b++; return GROUND_BANDS - 1 - b; };
  const stand = (list, tall, wide, shape) => {
    if (!list) return;
    const ranks = ranksFor(list.length / 3);
    const seenAt = [];
    for (let i = 0, k = 0; i < list.length; i += 3, k++) {
      const q = pt(list[i], list[i + 1], 0);
      const d = q[1];
      if (d < near * 3 || d > farM) continue;
      const keep = d > GROUND_KEEP_M ? GROUND_KEEP_M / d : 1;
      if (ranks[k] >= keep) continue;
      seenAt.push(ranks[k] / keep, q, list[i + 2], i);
    }
    const limit = rankLimit(seenAt, 4, GROUND_DOTS_MOST);
    for (let j = 0; j < seenAt.length; j += 4) {
      if (limit < 1 && seenAt[j] >= limit) continue;
      const q = seenAt[j + 1];
      const size = seenAt[j + 2];
      const h = tall(size);
      const at = proj(q);
      const [x, y] = [at[0], at[1]];
      const xr = proj([q[0] + wide(size, h), q[1], 0])[0];
      const w = Math.max(DOT_MIN_PX, xr - x);
      if (x + w < gx - DOT_REACH[0] || x > gx + DOT_REACH[0]) continue;
      const probe = q[1] < (nearest[GROUND_PROBES - 1]?.[0] ?? Infinity);
      const off = x + w / 2 < x0 || x - w / 2 > x1; // (off the windows)
      if (off && !probe) continue;
      const top = proj([q[0], q[1], h])[1];
      if (probe && onGlass([x, top])) keepNear(nearest, GROUND_PROBES, q[1], list[seenAt[j + 3]], list[seenAt[j + 3] + 1], h);
      if (off) continue;
      standing.push({ shape, d: q[1], x0: x - w / 2, x1: x + w / 2, y, top, fore: inFront(q[1], x - w / 2, x + w / 2, top) });
    }
  };
  const bands = Array.from({ length: GROUND_BANDS + 1 }, () => ({ trees: [], walls: [], roofs: [] })); // (the last: fore)
  const sides = buildings ? sidesSeen(buildings, pt, proj, near) : [];
  // (In front: nearer than the nearest side it stands across, and reaching up over that side's foot.)
  const inFront = (d, x0, x1, top) => {
    let nearest = Infinity;
    for (const [xa, da, xb, db] of sides) {
      if (x1 <= xa || x0 >= xb) continue;
      const u = Math.min(1, Math.max(0, ((x0 + x1) / 2 - xa) / (xb - xa)));
      nearest = Math.min(nearest, 1 / (1 / da + (1 / db - 1 / da) * u)); // (its depth there: 1 / d goes straight across the glass)
    }
    return d < nearest && nearest < Infinity && top < proj([0, nearest, 0])[1];
  };
  const standing = []; // the trees and houses to draw, in the kit's order
  stand(kit.trees, (size) => Math.min(TREE_TALL_M[1], Math.max(TREE_TALL_M[0], size * TREE_TALL)), (size, h) => Math.min(size, h * TREE_WIDE), (b, x, y, w, h) => { const [k, wide] = [tenths(-h * 4 / 3), tenths(w)]; b.trees.push(`M${tenths(x)} ${tenths(y)}c0 ${k} ${wide} ${k} ${wide} 0Z`); });
  stand(kit.houses, () => HOUSE_TALL, (size) => size, (b, x, y, w, h) => {
    const hh = R1(h * 0.85);
    const [left, wide] = [tenths(x), tenths(w)];
    b.walls.push(`M${left} ${tenths(y)}h${wide}v${tenths(-hh)}h-${wide}Z`);
    b.roofs.push(`M${left} ${tenths(y - hh)}h${wide}v${tenths(-Math.max(0.4, h * 0.15))}h-${wide}Z`);
  });
  // (One nearer than another in front of a building, and across it, goes in front with it.)
  for (let last = standing.filter((s) => s.fore); last.length;) {
    const next = standing.filter((s) => !s.fore && last.some((o) => s.d < o.d && s.x0 < o.x1 && s.x1 > o.x0 && s.top < o.y));
    for (const s of next) s.fore = true;
    last = next;
  }
  for (const { shape, d, x0, x1, y, top, fore } of standing) shape(bands[fore ? GROUND_BANDS : bandOf(d)], R1(x0), R1(y), R1(x1 - x0), Math.max(DOT_MIN_PX * 0.7, y - top));
  const drawn = bands.map((b) => ({ trees: b.trees.join(''), walls: b.walls.join(''), roofs: b.roofs.join('') }));
  out.fore = drawn.pop();
  out.dots = drawn;
  // (The probes: the nearest points drawn, and three far ones for the turns, where they are now.)
  const probes = [...nearest.map(([, a, l, h]) => [a, l, h]), ...[[0, 0], [5000, 0], [0, 5000]].map(([a, l]) => [a, l, 0])]
    .map(([a, l, h]) => { const q = pt(a, l, h); return q[1] > near ? [a, l, h, ...proj(q)] : null; }).filter(Boolean);
  groundLast = { kit, near, x0, x1, probes, out };
  return out;
}

// What the map says lies at a point ([lat, lon]): its topmost layer there ('deep', 'land', 'reef', 'patches',
// 'platform'; 'water' or 'city' on a map of those), or 'sea' for none. For the tests (what is under the aircraft
// and either side of the runway) and the tools; not drawn.
const inside = ([x, y], pts) => {
  let s = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) s = !s;
  }
  return s;
};
export function mapGroundAt(map, at) {
  const f = mapFrame(map);
  if (!f) return 'sea';
  const p = f.en(at);
  for (const k of [...f.layers].reverse()) if (f[k].some((ring) => inside(p, ring.pts))) return k;
  // (The water's rings less its islands: in an odd number of them.)
  if (f.city.some((ring) => inside(p, ring.pts)) && !f.water.some((ring) => inside(p, ring.pts))) return 'city';
  if (f.water.filter((ring) => inside(p, ring.pts)).length % 2) return 'water';
  return 'sea';
}

// The colours, from the light's colours of the moment (c: the scenery's colour keys mixed by the light):
// the water the lakes' colour lifted a little by the sky it mirrors, the city a muted ground. mix: the
// windscreen's colour mixer.
// trees: the city's own patches (src/windscreen-art.js CITY_TREES: GROUND_FIELDS slots), the streets'
// and the parks' trees in autumn, muted towards the ground's colour (a town's canopy, not a forest's),
// and a few pale roofs.
export function mapColours(c, mix) {
  const g = c.ground;
  // (The town's ground an olive brown, the streets and gardens under autumn trees seen from a few thousand
  // feet, warmed by the low sun as the fields round it are; not a grey: a grey town read as a mudflat.)
  const olive = c.olive ?? c.grass;
  return {
    water: mix(c.lake ?? c.sea, c.sky2, 0.22),
    city: mix(mix(olive, g, 0.55), c.amber ?? g, 0.1),
    // (An island's layers, from the islands family's own colours (scene1/scenery/islands.json, every set has them):
    // the lagoon, its darker floor, the rim reef's bright shallows with their surf, the land's green and its beach,
    // the sounds a deeper blue-green between the lagoon's and the open sea's. Without them, the town's and the
    // water's colours stand in.)
    platform: c.lagoon ?? c.sea,
    // (The sand flats: the lagoon's own colour gone a little towards the reef's pale shallows.)
    flats: mix(c.lagoon ?? c.sea, c.reef ?? c.snow ?? '#FFFFFF', 0.22),
    patches: mix(c.lagoonDeep ?? c.sea, c.lagoon ?? c.sea, 0.25),
    reef: mix(c.lagoon ?? c.sea, c.reef ?? c.snow ?? '#FFFFFF', 0.55),
    land: c.island ?? c.grass,
    // (The beach a faint pink, Remy's answer of 4 Dec, "A faint pink": its pale colour a little towards the low sky's
    // warm band, never a pink line.)
    beach: mix(c.beach ?? c.ground, c.sky3 ?? c.beach ?? c.ground, 0.18),
    // (The dots: the trees a darker green than the land; the houses' white roofs, their walls towards us in shade.)
    treeDots: mix(c.islandShade ?? c.grass, c.palm ?? c.grass, 0.35),
    roofs: mix(c.snow ?? '#FFFFFF', c.reef ?? '#FFFFFF', 0.5),
    walls: mix(c.beach ?? c.ground, c.islandShade ?? c.grass, 0.45),
    deep: mix(c.lagoonDeep ?? c.sea, c.seaNear ?? c.sea, 0.45),
    // (The beaches' sand a little paler and warmer than the beach's line; the people's colours on it, bright as towels
    // and parasols are, each a little towards the sand so they sit in the same light.)
    sand: mix(mix(c.beach ?? c.ground, c.snow ?? '#FFFFFF', 0.25), c.sky3 ?? c.beach ?? c.ground, 0.12),
    beachRed: mix('#E0533C', c.beach ?? c.ground, 0.25),
    beachGold: mix('#F3B630', c.beach ?? c.ground, 0.25),
    beachBlue: mix('#2C7FD2', c.beach ?? c.ground, 0.25),
    trees: [
      mix(c.spruce2 ?? c.grass, g, 0.3),
      mix(c.amber ?? c.grass, olive, 0.45),
      mix(c.maple ?? c.grass, olive, 0.5),
      mix(c.gold ?? c.grass, olive, 0.45),
      mix(c.flame ?? c.grass, olive, 0.5),
      mix(c.spruce ?? c.grass, g, 0.25),
    ],
  };
}

// The checker's rules for a scenery file's arrivalMap (src/scenery.js sceneryProblems).
const isLatLon = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
export function arrivalMapProblems(map, at) {
  if (map === undefined) return [];
  if (!map || typeof map !== 'object' || Array.isArray(map)) return [`${at} should be { "origin": [lat, lon], "water": [rings], "city": [rings], "credit": "..." }`];
  const out = [];
  if (!isLatLon(map.origin)) out.push(`${at}.origin should be [lat, lon]`);
  if (!(typeof map.credit === 'string' && map.credit.trim())) out.push(`${at}.credit should say whose data it is and its licence`);
  if (map.glance !== undefined && !(Array.isArray(map.glance) && map.glance.length === 2 && map.glance.every((v) => Number.isFinite(v) && v >= 0 && v <= 200) && map.glance[1] > map.glance[0])) out.push(`${at}.glance should be [from, to], km from the origin, 0 to 200, the nearer first`);
  for (const k of ['water', 'islands', 'city', ...MAP_DRAWN]) {
    if (map[k] === undefined) continue;
    if (!Array.isArray(map[k])) { out.push(`${at}.${k} should be a list of rings`); continue; }
    map[k].forEach((ring, i) => {
      if (!Array.isArray(ring) || ring.length < 3 || !ring.every(isLatLon)) out.push(`${at}.${k}[${i}] should be 3 or more [lat, lon] points`);
      else if (isLatLon(map.origin) && ring.some(([la, lo]) => Math.abs(la - map.origin[0]) > 1.5 || Math.abs(lo - map.origin[1]) > 2)) out.push(`${at}.${k}[${i}] lies more than about 150 km from the origin`);
    });
  }
  // (The dots: flat lists of [x, y, size] in metres east and north of the origin, size 1 to 100 m.)
  for (const k of ['houses', 'trees']) {
    const list = map[k];
    if (list === undefined) continue;
    if (!Array.isArray(list) || list.length % 3 || !list.every(Number.isFinite)) { out.push(`${at}.${k} should be a flat list of numbers, x, y (m east and north of the origin) and size (m), three a dot`); continue; }
    for (let i = 0; i < list.length; i += 3) {
      if (Math.abs(list[i]) > 150000 || Math.abs(list[i + 1]) > 150000 || !(list[i + 2] >= 1 && list[i + 2] <= 100)) { out.push(`${at}.${k}: its dot ${i / 3} should lie within 150 km of the origin and be 1 to 100 m`); break; }
    }
  }
  if (!map.water?.length && !map.city?.length && !map.land?.length) out.push(`${at} has no water and no city (and no land: an island's map)`);
  return out;
}
