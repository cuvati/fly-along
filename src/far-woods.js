// France's woods and towns far below, seen from the cruise: Nice → Orly over France under a clear sky, where
// its weather opens the old deck's gaps (Remy's picks of 1 Dec 2026 from the ice sketches' sheet,
// docs/2026-11-21-ice-sketches/: "H · Woods and towns" with "G · River and woods"). Dark masses of forest in
// two tones, towns and villages as faint specks (a village a speck, a town a small patch), and the Saône
// winding north at its real place (the flight's scenery's `waters`, drawn as Montréal → New York's Hudson
// is: src/far-patches.js waterPaths), pale with the sky it reflects.
//
// Where the route's `below` names the kind `woods` (src/far-ground.js GROUND_KINDS; its ground coloured as
// the land's, so the far ground under it keeps its colour), the woods and towns lie on it in the forests'
// own streaming rows (src/far-patches.js patchRows, patchRowsDrawn, slidePatches): PATCH_ROWS rows of ground,
// each built once (seeded: the same ground every flight) in km across and ahead, streaming towards us at
// the true ground speed from the distance to go (a jump lands on the same ground, ×4 goes four times as
// fast), faded in far off, gone under the glass, slid across with our turns (their own places, windscreen.js
// woodsPlaces). The distance they stream by is the scene model's (windscreen.js woodsToGo): the distance to
// go, except that a new plan (a direct-to cutting miles off the route while we fly on smoothly) doesn't move
// them. Nothing is rebuilt as we fly: a transform and an opacity a row, in steps.
// Each row is three paths: the woods' two tones and the towns.
//
// True to scale at the row's distance: a wood 8 to 36 km across, a village half a km, a town a few km. A
// far village is far under a pixel tall seen from FL360 (a km deep at 150 km is a tenth of a px), so the
// towns carry a thin outline that keeps its width whatever the row's scale (non-scaling stroke): a speck
// about a pixel at least, its true size near.
//
// The towns' colour follows the light: while the street lights are still on (before the sun is well up) a
// warm speck (the family's windows colour, softened); by a full day grey-beige (stone and roofs); in between
// by the daylight. Never the bare windows colour: a town is a faint speck, mixed into the ground round it,
// fainter near (where it is big on the glass), never an orange tile.
//
// A leaf module: far-ground.js hands it the frame's geometry and helpers.
import { PATCH_ROWS, PATCH_DEPTH, PATCH_HALF, patchRowsDrawn, patchAltitude, hazeAt, rnd } from './far-patches.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

export const WOODS_KIND = 'woods';
// A row's woods and towns (each row PATCH_DEPTH km deep): how many, and how far out across (km) they lie
// evenly before thinning out as 1/x² to PATCH_HALF (as the forests' patches: one far to the side is seen
// only when its row is far off, so fewer and bigger ones there keep the screen as busy at the side).
export const WOODS_A_ROW = 6;
export const TOWNS_A_ROW = 12;
export const WOODS_CORE = 45;
// A wood's size across (km): from, to (most of them small); its depth a share of that, at most WOODS_REACH
// rows' depth in all (drawn at its row's own scale, a wood reaching far nearer than its row would be drawn
// off true perspective and slide against the nearer rows); how wobbly its edge.
export const WOODS_SIZE = Object.freeze([8, 36]);
export const WOODS_DEEP = Object.freeze([0.25, 0.55]);
export const WOODS_REACH = 1.6;
export const WOODS_WOB = 0.16;
// How many places a wood is tried at before it is left out of its row (woodsRowShapes).
export const WOODS_TRIES = 8;
// A town's share of the towns, a village's size and a town's (km across: a small town, never a city).
export const TOWN_SHARE = 0.15;
export const VILLAGE_SIZE = Object.freeze([0.4, 1]);
export const TOWN_SIZE = Object.freeze([1.4, 2]);
// The share of the ground round a town in its colour (low contrast: a speck, never a tile).
export const TOWN_GROUND = 0.4;
// The near towns fainter: a row's towns at full strength down to TOWN_NEAR[0] px under the horizon (its far
// edge), at TOWN_NEAR_LEAST of it from TOWN_NEAR[1] px (about 63 and 27 km off at FL360): a near town is big
// on the glass, so it keeps no more contrast than a far one's speck.
export const TOWN_NEAR = Object.freeze([60, 140]);
export const TOWN_NEAR_LEAST = 0.44;
export const townStrength = (y) => Math.round((1 - (1 - TOWN_NEAR_LEAST) * smooth((y - TOWN_NEAR[0]) / (TOWN_NEAR[1] - TOWN_NEAR[0]))) * 50) / 50;
// The towns' outline (px on the glass whatever the row's scale): the least a far village is drawn.
export const TOWN_STROKE = 0.6;
// The outline is drawn only on the rows where the smallest village (VILLAGE_DEPTH_HM hm deep: its least size, its
// least depth share) is under TOWN_OUTLINE_PX tall on the glass: far off, where it keeps the specks; never over a
// town big enough to show it as a rim.
export const TOWN_OUTLINE_PX = 1.2;
export const VILLAGE_DEPTH_HM = VILLAGE_SIZE[0] * 10 * 0.6;
export const townOutline = (sy) => sy * VILLAGE_DEPTH_HM < TOWN_OUTLINE_PX;
// The river's least width on the glass (px, an outline in its own colour): where it lies across our
// track far off, its 0.6 km would be a tenth of a px.
export const RIVER_STROKE = 0.7;
// The paths a row has, in drawing order.
export const WOODS_PATHS = Object.freeze(['woods', 'woods 2', 'towns']);

// Across (km, from the nose) for a draw u: the core evenly, outside it thinning as 1/x².
const acrossOf = (u) => (u < 0.5 ? (u / 0.5) * WOODS_CORE : Math.min(PATCH_HALF, WOODS_CORE / (1 - ((u - 0.5) / 0.5) * (1 - WOODS_CORE / PATCH_HALF))));
const r1 = (v) => Math.round(v * 10) / 10;
// A wood's outline: an ellipse a by b (hm) at x, y turned ang, its edge wobbled, drawn as a smooth curve
// through its points' midpoints (no straight cut edges, however near and stretched).
function smoothBlob(x, y, a, b, ang, wob, seed, points) {
  const [c, s] = [Math.cos(ang), Math.sin(ang)];
  const pts = [];
  for (let k = 0; k < points; k++) {
    const t = (k / points) * 2 * Math.PI;
    const w = 1 + wob * Math.sin(3 * t + seed) + wob * 0.6 * Math.sin(5 * t + 2 * seed);
    const [u, v] = [a * w * Math.cos(t), b * w * Math.sin(t)];
    pts.push([x + u * c - v * s, y + u * s + v * c]);
  }
  const mid = (i) => { const [p, q] = [pts[i % points], pts[(i + 1) % points]]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  let d = `M${r1(mid(points - 1)[0])} ${r1(mid(points - 1)[1])}`;
  for (let k = 0; k < points; k++) { const m = mid(k); d += `Q${r1(pts[k][0])} ${r1(pts[k][1])} ${r1(m[0])} ${r1(m[1])}`; }
  // (Its box: its points, which bound the curve through their midpoints.)
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  return { d: `${d}Z`, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
}
const boxesMeet = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
// A town's patch: an ellipse a by b (hm) at x, y turned ang (degrees), as two arcs (round, however near).
const ellipse = (x, y, a, b, ang) => {
  const [dx, dy] = [a * Math.cos((ang * Math.PI) / 180), a * Math.sin((ang * Math.PI) / 180)];
  return `M${r1(x - dx)} ${r1(y - dy)}a${r1(a)} ${r1(b)} ${Math.round(ang)} 1 0 ${r1(2 * dx)} ${r1(2 * dy)}a${r1(a)} ${r1(b)} ${Math.round(ang)} 1 0 ${r1(-2 * dx)} ${r1(-2 * dy)}Z`;
};

// One row's shapes, in hectometres across from the nose and ahead from its far edge (down the screen), as
// the forests' rows are: { woods: [{ x, y, a, b, ang, tone, d }], towns: [{ x, y, a, b, ang, d }] } (each
// town one ellipse, a town two: its old centre and a quarter grown on beside it).
export function woodsRowShapes(seed) {
  const r = rnd(seed * 4241 + 911);
  const woods = [];
  // (A row's opacity is on each path's fill, so two woods of different tones overlapping would be blended twice
  // there: a darker lens. A wood that meets woods of one tone takes that tone (one path, one coverage); one that
  // meets both is placed again, up to WOODS_TRIES times, else left out. Its box, through its points, is the test.)
  for (let i = 0; i < WOODS_A_ROW; i++) {
    for (let attempt = 0; attempt < WOODS_TRIES; attempt++) {
      const side = r() < 0.5 ? -1 : 1;
      const across = acrossOf(r());
      // (Bigger out to the side: seen only far off.)
      const grow = Math.sqrt(Math.max(1, across / WOODS_CORE));
      const size = (WOODS_SIZE[0] + r() ** 1.3 * (WOODS_SIZE[1] - WOODS_SIZE[0])) * grow;
      const deep = WOODS_DEEP[0] + r() * (WOODS_DEEP[1] - WOODS_DEEP[0]);
      const a = (size * 10) / 2;
      // (Lying mostly across, as a wood seen far off does; never over the row's far edge, never reaching more
      // than WOODS_REACH rows' depth.)
      const ang = (r() - 0.5) * 0.5 * Math.min(1, 100 / a);
      const reach = WOODS_REACH * PATCH_DEPTH * 10;
      const b = Math.min((size * 10 * deep) / 2, (reach / 2 / (1 + 1.6 * WOODS_WOB) - a * Math.abs(Math.sin(ang))) / Math.abs(Math.cos(ang)));
      const half = (a * Math.abs(Math.sin(ang)) + b * Math.abs(Math.cos(ang))) * (1 + 1.6 * WOODS_WOB);
      const y = Math.min(Math.max(half, r() * PATCH_DEPTH * 10), Math.max(half, reach - half));
      const want = r() < 0.6 ? 0 : 1;
      const { d, box } = smoothBlob(side * across * 10, y, a, b, ang, WOODS_WOB, i + seed, size > 16 ? 12 : 9);
      const met = new Set(woods.filter((w) => boxesMeet(w.box, box)).map((w) => w.tone));
      if (met.size > 1) continue;
      woods.push({ x: side * across * 10, y, a, b, ang, half, tone: met.size ? [...met][0] : want, box, d });
      break;
    }
  }
  const towns = [];
  for (let i = 0; i < TOWNS_A_ROW; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const across = acrossOf(r());
    const town = r() < TOWN_SHARE;
    const [lo, hi] = town ? TOWN_SIZE : VILLAGE_SIZE;
    const size = lo + r() * (hi - lo);
    const [a, b] = [(size * 10) / 2, ((size * 10) / 2) * (0.6 + 0.4 * r())];
    const ang = (r() - 0.5) * 120;
    const y = Math.max(a * 1.2, r() * PATCH_DEPTH * 10);
    const x = side * across * 10;
    let d = ellipse(x, y, a, b, ang);
    if (town) d += ellipse(x + a * 0.7, y + b * 0.3, a * 0.55, b * 0.6, ang + 40);
    towns.push({ x, y, a, b, ang, town, d });
  }
  return { woods, towns };
}
// One row's paths ([woods, woods 2, towns], a d each).
export function woodsRowPaths(seed) {
  const { woods, towns } = woodsRowShapes(seed);
  return [woods.filter((w) => w.tone === 0).map((w) => w.d).join(''), woods.filter((w) => w.tone === 1).map((w) => w.d).join(''), towns.map((t) => t.d).join('')];
}

// The woods' two tones and the towns' colour, from the light's own colours (c, the family's fixed ones
// with them), the daylight and the ground's near colour round them. The towns: warm while the street lights
// are still on (the family's windows colour softened), grey-beige stone once the day is full, in between by
// the daylight (townWarmth: warm up to TOWN_WARM[0], stone from TOWN_WARM[1]; on Nice → Orly the light goes
// from 0.92 to 0.97 over the cruise, so the towns lose most of their warmth as we fly north, as the sun gets
// up); TOWN_GROUND of the ground round them in either.
export const TOWN_WARM = Object.freeze([0.92, 1]);
export const townWarmth = (daylight) => 1 - smooth(((Number.isFinite(daylight) ? daylight : 1) - TOWN_WARM[0]) / (TOWN_WARM[1] - TOWN_WARM[0]));
export function woodsColours(c, mix, near, daylight = 1) {
  const woods = c.woods ?? mix(c.land, c.hills, 0.5);
  const tone1 = mix(woods, c.land, 0.15);
  const tone2 = mix(mix(woods, c.sage1 ?? woods, 0.2), c.land, 0.2);
  const lit = mix(c.windows ?? c.sun ?? c.snow, c.snow, 0.2);
  const stone = mix(mix(c.ground ?? c.land, c.shore ?? c.snow, 0.4), c.snow, 0.15);
  const town = mix(mix(stone, lit, townWarmth(daylight)), near, TOWN_GROUND);
  return [tone1, tone2, town];
}
// The river's bands of distance (km: its pieces moved together between two builds, src/far-patches.js
// waterPaths), more of them far off than the forests' waters have, out to RIVER_REACH; and each band's share
// of the far ground's colour: the waters' haze at its middle (three quarters of the rows', as the forests'
// waters have it), and past RIVER_FADE[0] km fading out band by band, gone by RIVER_FADE[1] (about 16 px
// under the horizon at FL360). So a far piece of the river comes in out of the haze a tenth at a time.
export const RIVER_MOTION = Object.freeze([12, 18, 26, 36, 50, 70, 85, 100, 115, 130, 145, 160, 175, 190, 205, 220, 240]);
export const RIVER_FADE = Object.freeze([100, 230]);
export const RIVER_REACH = 240;
export const riverHaze = ({ mid }) => 1 - (1 - 0.75 * hazeAt(mid)) * (1 - smooth((mid - RIVER_FADE[0]) / (RIVER_FADE[1] - RIVER_FADE[0])));
// The river's water: the sky it reflects, the upper sky's blue-lilac paled (seen at a grazing angle), never
// the low sky's peach.
export const riverColour = (c, mix) => mix(mix(c.sky1, c.sky0, 0.25), c.snow, 0.4);

// The frame's settings (far-ground.js farGroundParams): how much of the woods shows (the share of the
// ground below that is woods, by the height, in fiftieths), their rows as drawn (only while they show), and
// where we are for the river. (toGo: the distance the rows stream by.)
export function woodsParams(share, { alt, toGo, lat, lon, heading, pxPerDeg, panPerRad }) {
  const amount = Math.round(clamp01(share) * patchAltitude(alt) * 50) / 50;
  return {
    woodsVisible: amount,
    // (The rows whenever the woods can show at this height, so the scene model can ease the amount out after
    // a step of the distance to go: windscreen.js woodsShown.)
    woodsRows: patchAltitude(alt) > 0 ? patchRowsDrawn(toGo, alt, { pxPerDeg, panPerRad }) : [],
    woodsHere: { lat, lon, heading, alt, toGo, pxPerDeg, panPerRad },
  };
}

// The art: a group in the far ground (under its horizon line), a group a row with its three paths.
// (Made after the ground's bands and before its horizon line: it lies between them.)
export function woodsArt(make, n, parent, geo) {
  n.woods = make('g', { display: 'none' }, parent);
  n.woodsGeo = { cx: geo.cx ?? 800, horizon: geo.horizon };
  n.woodsRows = [];
  for (let i = 0; i < PATCH_ROWS; i++) {
    const row = make('g', { display: 'none' }, n.woods);
    const paths = woodsRowPaths(i + 1).map((d, k) => make('path', k === 2 ? { d, 'vector-effect': 'non-scaling-stroke', 'stroke-width': TOWN_STROKE, 'stroke-linejoin': 'round' } : { d }, row));
    n.woodsRows.push({ row, paths });
  }
}

// Drawn while they show: each row moved to its place at its opacity (their row places), its
// colours when the light or the ground has changed.
const KEYS = ['sky0', 'sky1', 'snow', 'land', 'hills', 'woods', 'sage1', 'windows', 'sun', 'ground', 'shore'];
export function drawWoods(n, p, c, g, h) {
  const { set, show, mix, R } = h;
  if (!show(n.woods, p.woodsVisible ?? 0)) return false;
  const day = Math.round((Number.isFinite(p.daylight) ? p.daylight : 1) * 200) / 200;
  const key = `${KEYS.map((k) => c[k]).join()}|${g.near}|${day}`;
  if (key !== n.woodsKey) [n.woodsKey, n.woodsColours] = [key, woodsColours(c, mix, g.near, day)];
  const rows = p.woodsRows ?? [];
  const on = new Set(rows.map((r) => r.row));
  n.woodsRows.forEach(({ row }, i) => { if (!on.has(i)) set(row, 'display', 'none'); });
  const { cx, horizon } = n.woodsGeo;
  for (const r of rows) {
    const art = n.woodsRows[r.row];
    // (Recoloured only while it shows, when the colours have changed since it was last coloured.)
    if (art.key !== n.woodsKey) {
      art.key = n.woodsKey;
      art.paths.forEach((path, i) => set(path, 'fill', n.woodsColours[i]));
      set(art.paths[2], 'stroke', n.woodsColours[2]);
    }
    const x = p.woodsPlaces?.[r.row]?.x ?? 0;
    set(art.row, 'display', 'inline');
    set(art.row, 'transform', `translate(${R(cx + x)} ${(horizon + r.y).toFixed(1)}) scale(${r.sx.toPrecision(4)} ${r.sy.toPrecision(4)})`);
    // (Its opacity on each path's own fill, not the row's group: a group at part opacity is drawn on its own
    // first and then blended, twenty rows of it every frame the far ground is repainted; the towns fainter
    // near, townStrength, in fiftieths.)
    set(art.paths[0], 'fill-opacity', r.opacity);
    set(art.paths[1], 'fill-opacity', r.opacity);
    const towns = Math.round(r.opacity * townStrength(r.y) * 50) / 50;
    set(art.paths[2], 'fill-opacity', towns);
    // (The outline only where the smallest village would be under TOWN_OUTLINE_PX tall: over a bigger fill its
    // inner half, blended over the fill again, would show as a rim.)
    const outline = townOutline(r.sy);
    set(art.paths[2], 'stroke-opacity', outline ? towns : 0);
    set(art.paths[2], 'stroke-width', outline ? TOWN_STROKE : 0);
  }
  return true;
}
