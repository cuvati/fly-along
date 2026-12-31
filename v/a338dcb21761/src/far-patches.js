// The forests far below, seen from the cruise: Ilulissat → Montréal's kept grounds (Remy's picks of 25 Nov
// 2026 from the sketch sheet, docs/archive/2026-11-24-montreal-sketches/): A, the taiga and its lakes; B, the
// Manicouagan ring lake; D, the gold first, further north; C, the maples in flame, nearer Montréal. Built
// in stage 2 of docs/archive/2026-11-24-ilulissat-montreal-build-plan.md.
//
// The ground far below (src/far-ground.js) is flat bands. Where the route's `below` names a forest kind
// (FOREST_KINDS: taiga, gold, flame), patches lie on it: lakes, lichen woodland and old burns, and tree
// crowns, each in one of FOREST_SLOTS colour slots. The family's shapes.forest says, for each kind, its
// base (the far ground's own colour under the patches) and the colour each slot takes (keys of the
// family's colour sets, FOREST_COLOUR_KEYS, so the light tints them: a sunset warms the crowns as it warms
// the sky). The patches never change shape: a change of kind along the route (D's gold into C's flame) is
// each slot's colour mixed from the one kind's to the next, over the far ground's own blend, so the forest
// turns colour slowly under us; from or to a kind with no forest (the sea, the land), each slot takes
// that kind's own colour, so the patches come out of the ground's colour and go back into it.
//
// The patches lie in PATCH_ROWS rows of ground, each PATCH_DEPTH km deep, built once (windscreen-art.js,
// seeded, in km: their own across and ahead), that stream towards us at the true ground speed: where each
// row is comes from the distance to go alone (patchRows), so the same place always has the same ground, a
// jump lands on it, and ×4 goes four times as fast. Each row is drawn by one transform, in perspective
// from our height: its far edge at Ey / z below the ground's horizon (Ey: the height seen at PITCH_PX a
// degree), its near edge at Ey / (z - depth), across at Sx / z (the panorama's px a radian). Far off
// they fade into the ground's haze (by the distance, rowOpacity), they come in faded from PATCH_FAR, and
// below what the glass shows they go (by their place on the screen). Turning, each row slides across with
// the rest of the world (the scene model keeps their places, slidePatches); a row put back far off starts
// straight again, unseen. Nothing is rebuilt as we fly: a transform and an opacity a row, in fiftieths.
//
// The ring lake (B) is one shape at its real place (MANICOUAGAN, about 65 NM left of the route), projected
// from where we are each time we have moved enough to shift it a fraction of a pixel (ringPath).
//
// Under a closed deck none of it shows (the far ground's own rules); high only: they come in from
// PATCH_ALT[0] ft to PATCH_ALT[1] ft, so the climb and the descent's low ground stay the plain bands.
// A leaf module: far-ground.js hands it the frame's geometry and helpers.

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const frac = (x) => x - Math.floor(x);

// (Montréal → New York's, stage 2 of docs/archive/2026-11-26-montreal-newyork-build-plan.md, Remy's picks on its
// sketch sheet, docs/archive/2026-11-26-newyork-sketches/: farms, the Champlain valley's (B: stubble, ploughed soil,
// pasture, the last gold); bronze, the Adirondacks in late October past their best (A: bare grey hardwoods,
// russet oak, bronze beech, dark spruce, the last gold, lakes); valley, the Hudson valley at its peak (D:
// russet and gold woods, farms).)
export const FOREST_KINDS = Object.freeze(['taiga', 'gold', 'flame', 'farms', 'bronze', 'valley']);
export const FOREST_SLOTS = 8;
// The forests' own colours, in every colour set of a family with shapes.forest (src/scenery.js
// SHAPE_COLOUR_KEYS.forest): the spruce (two greens), the lichen woodland's pale grey-green, an old burn's
// brown, the larches' gold, the lakes, the birch and aspen's gold, amber, the maples' red, their orange
// flame, a wine red, the pasture's olive, and the floors under the gold forest (olive) and the flame (rust).
// New York's: the bare hardwoods' grey, the oaks' russet, the beeches' bronze, the stubble and the ploughed soil.
export const FOREST_COLOUR_KEYS = Object.freeze(['spruce', 'spruce2', 'lichen', 'burn', 'larch', 'lake', 'gold', 'amber', 'maple', 'flame', 'wine', 'pasture', 'olive', 'rust', 'bare', 'russet', 'beech', 'stubble', 'soil']);
// The slots, in drawing order: small lakes, big lakes, two kinds of big patch, four kinds of crown.
export const SLOT_NAMES = Object.freeze(['lakes', 'big lakes', 'patches', 'other patches', 'crowns 1', 'crowns 2', 'crowns 3', 'crowns 4']);

// The rows (km): PATCH_ROWS of them from PATCH_FAR to PATCH_NEAR ahead, each PATCH_DEPTH deep; their
// patches laid out PATCH_HALF km either side of the nose.
export const PATCH_ROWS = 20;
export const PATCH_FAR = 200;
export const PATCH_NEAR = 8;
export const PATCH_DEPTH = (PATCH_FAR - PATCH_NEAR) / PATCH_ROWS;
export const PATCH_HALF = 430;
// How many patches a row has in its middle (a km²), and how far out (km) that holds before thinning
// as 1/x²: a patch far to the side is seen only when its row is far off, small and squeezed, so fewer and
// bigger ones there keep the screen as busy at the side as ahead.
export const PATCH_DENSITY = 0.085;
// Each row's clumps, and the share of its patches and crowns gathered round them.
export const CLUMPS = 14;
export const CLUMPED = 0.55;
export const PATCH_CORE = 45;
// The heights they show at (ft): none under the first, all from the second.
export const PATCH_ALT = Object.freeze([22000, 27000]);
// Below this many px under the ground's horizon (a row's far edge) a row fades out, gone PATCH_LOW_FADE
// px further: under anything the glass shows level (about 180 px at FL360), so a bank's low side shows
// the ground's plain colour rather than a row stretched far beyond its size.
export const PATCH_LOW = 210;
export const PATCH_LOW_FADE = 60;
// A row comes in faded over this share of its way in.
export const PATCH_FADE_IN = 0.2;
// The haze: the share of a patch's colour lost at z km (as the sketches had it: 0.9 (1 - e^(-z/110))).
export const hazeAt = (z) => 0.9 * (1 - Math.exp(-z / 110));

const NM_KM = 1.852;
// The rows at toGo NM to go: [{ row, approach (0 far, 1 near), z (km to its far edge) }], far first.
export function patchRows(toGo) {
  const phase = Number.isFinite(toGo) ? (-toGo * NM_KM) / (PATCH_FAR - PATCH_NEAR) : 0;
  const rows = [];
  for (let i = 0; i < PATCH_ROWS; i++) {
    const approach = frac(phase + i / PATCH_ROWS);
    rows.push({ row: i, approach, z: PATCH_FAR - (PATCH_FAR - PATCH_NEAR) * approach });
  }
  return rows.sort((a, b) => a.approach - b.approach);
}
// Ey and Sx for a height (ft), px: the height seen at pxPerDeg a degree, and the panorama's px a radian.
export const eyeOf = (alt, pxPerDeg = 6) => (pxPerDeg * 180 / Math.PI) * Math.max(0, Number(alt) || 0) * 0.0003048;
// A row's opacity: its haze, its fade in far off, its fade out under the glass (by its far edge's px).
export function rowOpacity(z, approach, y) {
  return (1 - hazeAt(z)) * smooth(approach / PATCH_FADE_IN) * (1 - smooth((y - PATCH_LOW) / PATCH_LOW_FADE));
}
// Placed in steps (a row's transform is written only when one of them changes): its far edge to a fifth of a
// px, its scale to SCALE_STEP of itself. Near the bottom of the glass a row comes down about a px a second at
// FL360, so a handful of writes a second; far off one every second or two.
export const Y_STEP = 0.2;
export const SCALE_STEP = 0.0025;
const step = (v, by) => Math.round(v / by) * by;
const rel = (v) => (v > 0 ? Math.exp(step(Math.log(v), SCALE_STEP)) : v);
// The rows as drawn: { row, y (px under the ground's horizon), sx, sy (px a hectometre: the art is in
// hectometres), opacity (in fiftieths) }, only those showing.
export function patchRowsDrawn(toGo, alt, { pxPerDeg = 6, panPerRad = 460 } = {}) {
  const ey = eyeOf(alt, pxPerDeg);
  const out = [];
  for (const r of patchRows(toGo)) {
    const y = ey / r.z;
    const opacity = Math.round(rowOpacity(r.z, r.approach, y) * 50) / 50;
    if (opacity <= 0) continue;
    // (Its near edge's distance, at most half its far edge's: so the nearest rows, under the glass, are
    // never stretched down the screen more than twice as fast as they come.)
    const near = Math.max(r.z / 2, r.z - PATCH_DEPTH);
    out.push({ row: r.row, approach: r.approach, y: step(y, Y_STEP), sx: rel(panPerRad / r.z / 10), sy: rel(ey / (r.z * near) / 10), opacity });
  }
  return out;
}
// How much of the forest shows at a height (ft).
export const patchAltitude = (alt) => smooth((alt - PATCH_ALT[0]) / (PATCH_ALT[1] - PATCH_ALT[0]));

// Each row's place across (px, from straight ahead), after `by` px more of turn: every row by the same
// px; a row put back far off (its approach gone down) starts straight again. Without earlier places, 0.
export function slidePatches(places, rows, by) {
  const next = [];
  for (const r of rows) {
    const was = places?.[r.row];
    // (Put back far off: its approach wrapped from near the end to near the start. Any other step back
    // keeps its slide.)
    const recycled = was && was.approach - r.approach > 0.5;
    next[r.row] = was && !recycled ? { approach: r.approach, x: was.x + by } : { approach: r.approach, x: 0 };
  }
  return next;
}

// --- The art: built once ------------------------------------------------------------------------------
// A seeded random (the same ground every flight: the place is the place). (Also France's woods and towns:
// src/far-woods.js.)
export function rnd(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const r1 = (v) => Math.round(v * 10) / 10;
// A blob: an ellipse a by b (hm) at x, y, turned ang (radians), its edge wobbled.
export function blob(x, y, a, b, ang, wob, seed, points) {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  let d = '';
  for (let k = 0; k < points; k++) {
    const t = (k / points) * 2 * Math.PI;
    const w = 1 + wob * Math.sin(3 * t + seed) + wob * 0.6 * Math.sin(5 * t + 2 * seed);
    const u = a * w * Math.cos(t);
    const v = b * w * Math.sin(t);
    d += `${k ? 'L' : 'M'}${r1(x + u * c - v * s)} ${r1(y + u * s + v * c)}`;
  }
  return `${d}Z`;
}
// Each slot's patches: its share of the patches, its size (km: from, spread), how long (along the
// depth: lakes lie along the old ice's flow, about along our track), how wobbly.
// Lakes: smooth, a little long, mostly lying across, many small and few big (their size drawn as a power, pow);
// patches and crowns: wobbly, gathered in clumps (clump: the share of them round a clump's middle).
const SLOT_SHAPES = Object.freeze([
  { share: 0.24, size: [0.3, 2.6], long: 1.7, wob: 0.08, pow: 2.2, lake: true },
  { share: 0.04, size: [2.2, 5.5], long: 1.9, wob: 0.1, pow: 1.5, lake: true },
  { share: 0.08, size: [2.6, 5.0], long: 1.3, wob: 0.24 },
  { share: 0.04, size: [2.2, 4.4], long: 1.3, wob: 0.24 },
  { share: 0.15, size: [1.3, 3.0], long: 1.15, wob: 0.2 },
  { share: 0.15, size: [1.3, 3.0], long: 1.15, wob: 0.2 },
  { share: 0.15, size: [1.3, 3.0], long: 1.15, wob: 0.2 },
  { share: 0.15, size: [1.3, 3.0], long: 1.15, wob: 0.2 },
]);
// One row's paths, a d a slot (hm across from the nose and ahead from its far edge, down the screen).
export function patchRowPaths(seed) {
  const r = rnd(seed * 7919 + 17);
  const paths = Array(FOREST_SLOTS).fill('');
  // (The number of patches: the core's density over its width, and as much again thinning outside it.)
  const count = Math.round(PATCH_DENSITY * PATCH_DEPTH * 4 * PATCH_CORE);
  // The row's clumps (km): a stand of larches, a burn, a hillside of maples, each a few km across, spread
  // as the patches are (thinning out to the side, bigger there).
  const clumps = [];
  for (let k = 0; k < CLUMPS; k++) {
    const side = r() < 0.5 ? -1 : 1;
    const u = r();
    const across = u < 0.6 ? (u / 0.6) * PATCH_CORE : PATCH_CORE / (1 - ((u - 0.6) / 0.4) * (1 - PATCH_CORE / PATCH_HALF));
    const grow = Math.sqrt(Math.max(1, across / PATCH_CORE));
    clumps.push({ x: side * across, y: r() * PATCH_DEPTH * 1.15, r: (2 + r() * 4) * grow, w: 1 + r() });
  }
  for (let i = 0; i < count; i++) {
    // Across: the core evenly, outside it thinning as 1/x² (an inverse draw), out to PATCH_HALF.
    const side = r() < 0.5 ? -1 : 1;
    const u = r();
    const across = u < 0.5 ? (u / 0.5) * PATCH_CORE : Math.min(PATCH_HALF, PATCH_CORE / (1 - (u - 0.5) / 0.5 * (1 - PATCH_CORE / PATCH_HALF)));
    let x = side * across;
    let y = r() * PATCH_DEPTH * 1.15;
    // Bigger out to the side (seen only far off).
    const grow = Math.sqrt(Math.max(1, across / PATCH_CORE));
    let pick = r();
    let slot = 0;
    while (slot < FOREST_SLOTS - 1 && pick >= SLOT_SHAPES[slot].share) { pick -= SLOT_SHAPES[slot].share; slot++; }
    const sh = SLOT_SHAPES[slot];
    const size = (sh.size[0] + r() ** (sh.pow ?? 1) * (sh.size[1] - sh.size[0])) * grow;
    const long = 1 + (sh.long - 1) * r();
    // (Lakes lie any way round, mostly across: seen from high up they flatten, never stand up.)
    const ang = sh.lake ? (r() < 0.7 ? (r() - 0.5) * 1.2 : r() * Math.PI) : Math.PI / 2 + (r() - 0.5) * 0.9;
    const points = sh.lake ? (size > 2 ? 12 : 9) : size > 2.5 ? 11 : 8;
    // (Patches and crowns gather: most round one of the row's clumps, the rest anywhere.)
    if (!sh.lake && r() < CLUMPED && clumps.length) {
      const c = clumps[Math.floor(r() * clumps.length)];
      const a = r() * 2 * Math.PI;
      const rr = c.r * Math.sqrt(r());
      x = c.x + rr * Math.cos(a) * c.w;
      y = Math.min(PATCH_DEPTH * 1.15, Math.max(0, c.y + rr * Math.sin(a) * 0.5));
    }
    const [a, b] = [(size * 10 * long) / 2, ((size * 10) / 2 / long) * 1.3];
    // (Never over the row's far edge: drawn near, a row is stretched down the screen many times, and a
    // patch reaching over its top would stand up past the horizon.)
    const top = Math.max(a, b) * (1 + 1.6 * sh.wob);
    paths[slot] += blob(x * 10, Math.max(y * 10, top), a, b, ang, sh.wob, i + seed, points);
  }
  return paths;
}

// The Manicouagan reservoir (B): the ring lake in an old impact crater, its centre, its outer and inner
// radius (km), René-Levasseur island inside it. Real place; the ring drawn as the sketches had it
// (docs/archive/2026-11-24-montreal-sketches/, manic-1-ring).
export const MANICOUAGAN = Object.freeze({ lat: 51.38, lon: -68.7, outer: 36, inner: 28 });
// The ring comes in from PATCH_FAR × 1.1 km away, whole this many km nearer.
export const RING_FADE = 50;
export const RING_SIDE = Object.freeze([1.6, 2.5]);
// [km right of the nose, km ahead] of a point from where we are, heading (degrees true).
export function aheadOf(here, heading, { lat, lon }) {
  const h = (heading * Math.PI) / 180;
  const k = Math.cos((here.lat * Math.PI) / 180);
  const e = (lon - here.lon) * 111.32 * k;
  const n = (lat - here.lat) * 111.13;
  return [e * Math.cos(h) - n * Math.sin(h), e * Math.sin(h) + n * Math.cos(h)];
}
// Keep a polygon's points at least dmin km ahead (cut along that line).
function clipNear(pts, dmin) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const ain = a[1] >= dmin;
    const bin = b[1] >= dmin;
    if (ain) out.push(a);
    if (ain !== bin) { const t = (dmin - a[1]) / (b[1] - a[1]); out.push([a[0] + t * (b[0] - a[0]), dmin]); }
  }
  return out;
}
// The ring's path (px, from the nose's x and the ground's horizon), seen from here at heading and alt
// (ft), and how far it is (km, its centre): null when it is behind us or past the panorama's side.
export function ringPath(here, heading, alt, { pxPerDeg = 6, panPerRad = 460, cx = 800, horizon = 300 } = {}) {
  if (!here || !Number.isFinite(here.lat) || !Number.isFinite(here.lon)) return null;
  const ey = eyeOf(alt, pxPerDeg);
  const [cxKm, cdKm] = aheadOf(here, heading, MANICOUAGAN);
  const dist = Math.hypot(cxKm, cdKm);
  // (Out of the panorama's side: gone once it is past RING_SIDE[1] across for each km ahead, faded out from
  // RING_SIDE[0]; it leaves the windscreen long before.)
  const side = Math.abs(cxKm) / Math.max(1e-6, cdKm);
  if (cdKm < 20 || side > RING_SIDE[1] || dist > PATCH_FAR * 1.1) return null;
  const ring = (rr, dir) => {
    const pts = [];
    for (let k = 0; k < 64; k++) {
      const t = (dir * k * 2 * Math.PI) / 64;
      const w = 1 + 0.03 * Math.sin(5 * t) + 0.02 * Math.sin(9 * t + 1);
      pts.push([cxKm + rr * w * Math.cos(t), cdKm + rr * w * Math.sin(t)]);
    }
    return pts;
  };
  const screen = (pts) => {
    const cut = clipNear(pts, 12);
    if (cut.length < 3) return '';
    return `M${cut.map(([x, d]) => `${r1(cx + (panPerRad * x) / d)} ${r1(horizon + ey / d)}`).join('L')}Z`;
  };
  // (It comes in out of the haze far off, over RING_FADE km, never in one frame.)
  const fade = Math.round(smooth((PATCH_FAR * 1.1 - dist) / RING_FADE) * (1 - smooth((side - RING_SIDE[0]) / (RING_SIDE[1] - RING_SIDE[0]))) * 50) / 50;
  return { d: screen(ring(MANICOUAGAN.outer, 1)) + screen(ring(MANICOUAGAN.inner, -1)), dist, fade };
}

// --- The far waters at their real places --------------------------------------------------------------
// Montréal → New York's lakes and river seen from the cruise (stage 2: Lake Champlain and Lake George in
// B and A, the Hudson in D): a flight's scenery file may carry `waters`: { "about", "lakes": [line...],
// "rivers": [line...] }, each line its centre [[lat, lon, km wide], ...]. Built once (waterPieces): each
// line laid every WATER_STEP degrees, its banks wandering a little as real shores do (a lake's more than a
// river's: its width and its line vary along it, so it never reads as a canal), cut into pieces of
// WATER_PIECE points. Seen from where we are (waterPaths), built again only every quarter of a NM or so
// (waterRebuild) and carried smoothly in between by one transform a band of distance (waterMove), each band
// in the haze of its distance (far pieces paler), never nearer than WATER_NEAR km (under the glass).
export const WATER_STEP = 0.02;
export const WATER_PIECE = 6;
export const WATER_BANDS = Object.freeze([60, 120]);
export const WATER_NEAR = 12;
// The haze each band's pieces take (the share of the far colour): the patches' haze at the band's middle,
// three quarters of it (a lake still reads far off, as the ring lake does).
export const WATER_HAZE = Object.freeze([0.75 * hazeAt(35), 0.75 * hazeAt(90), 0.75 * hazeAt(160)]);
const densify = (line, step) => {
  const out = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push(a.map((v, j) => v + ((b[j] - v) * k) / n));
  }
  out.push(line.at(-1));
  return out;
};
const builtWaters = new WeakMap();
// The pieces: [{ pts: [[lat, lon]...] (one bank down, the other back), lat, lon (its middle) }].
export function waterPieces(waters) {
  if (!waters) return [];
  let out = builtWaters.get(waters);
  if (out) return out;
  out = [];
  const lines = [...(waters.lakes ?? []).map((l) => [l, true]), ...(waters.rivers ?? []).map((l) => [l, false])];
  for (const [line, lake] of lines) {
    // (A lake's shore wanders a km or so and its width by a third; a river meanders by about 150 m.)
    const c = densify(line, WATER_STEP).map(([la, lo, w], i) => (lake
      ? [la, lo + 0.012 * Math.sin(i * 1.7) + 0.006 * Math.sin(i * 4.1), w * (1 + 0.3 * Math.sin(i * 2.3) + 0.15 * Math.sin(i * 5.3))]
      : [la, lo + 0.0018 * Math.sin(i * 0.9) + 0.001 * Math.sin(i * 2.3), w]));
    const left = [];
    const right = [];
    for (let i = 0; i < c.length; i++) {
      const [la, lo, w] = c[i];
      const [a, b] = [c[Math.max(0, i - 1)], c[Math.min(c.length - 1, i + 1)]];
      const k = Math.cos((la * Math.PI) / 180);
      const dn = (b[0] - a[0]) * 111.13;
      const de = (b[1] - a[1]) * 111.32 * k;
      const L = Math.hypot(dn, de) || 1;
      const [on, oe] = [((-de / L) * (w / 2)) / 111.13, ((dn / L) * (w / 2)) / (111.32 * k)];
      left.push([la + on, lo + oe]);
      right.push([la - on, lo - oe]);
    }
    // (Each piece shares its ends with the next, so they meet without a seam.)
    for (let i = 0; i < c.length - 1; i += WATER_PIECE) {
      const j = Math.min(c.length - 1, i + WATER_PIECE);
      const mid = c[Math.floor((i + j) / 2)];
      out.push({ pts: [...left.slice(i, j + 1), ...right.slice(i, j + 1).reverse()], lat: mid[0], lon: mid[1] });
    }
  }
  builtWaters.set(waters, out);
  return out;
}
// The waters as drawn, in bands of distance (WATER_MOTION km: each band's pieces moved together between two
// builds, by its middle distance) with the haze of the band they lie in (WATER_BANDS): [{ d (px, from the
// nose's x and the ground's horizon), mid (km), haze (0, 1 or 2) }], seen from here at heading and alt (ft).
export const WATER_MOTION = Object.freeze([12, 18, 26, 36, 50, 70, 95, 130, 240]);
// (motion: the bands' edges, WATER_MOTION's by default; reach: how far off (km) a piece is still drawn. France's
// river has its own, src/far-woods.js: more bands far off, so it fades out into the haze band by band.)
export function waterPaths(here, heading, alt, waters, { pxPerDeg = 6, panPerRad = 460, cx = 800, horizon = 300, motion = WATER_MOTION, reach = PATCH_FAR * 1.1 + 30 } = {}) {
  const out = motion.slice(0, -1).map((from, i) => {
    const mid = (from + motion[i + 1]) / 2;
    // (Each band's own haze, at its middle distance, as the ring lake's: no seam of colour where WATER_BANDS'
    // three would meet across a river.)
    return { d: '', mid, haze: mid < WATER_BANDS[0] ? 0 : mid < WATER_BANDS[1] ? 1 : 2, hazeK: 0.75 * hazeAt(mid) };
  });
  if (!here || !Number.isFinite(here.lat) || !Number.isFinite(here.lon)) return out;
  const ey = eyeOf(alt, pxPerDeg);
  const clampX = (x) => Math.max(-8000, Math.min(9600, x));
  for (const piece of waterPieces(waters)) {
    const [mx, md] = aheadOf(here, heading, piece);
    const dist = Math.hypot(mx, md);
    if (md < WATER_NEAR - 30 || dist > reach) continue;
    const cut = clipNear(piece.pts.map((q) => aheadOf(here, heading, { lat: q[0], lon: q[1] })), WATER_NEAR);
    if (cut.length < 3) continue;
    // (Past the last band's far edge, still the last band: never the near one.)
    const at = motion.findIndex((m) => md < m);
    const band = at < 0 ? motion.length - 2 : Math.max(0, at - 1);
    out[band].d += `M${cut.map(([x, d]) => `${r1(clampX(cx + (panPerRad * x) / d))} ${r1(horizon + ey / d)}`).join('L')}Z`;
  }
  return out;
}
// How far the waters may move between two builds (the drawn band's transform carries them so far): the
// distance (km), the turn (degrees) and the height (a share of it). Built again past any of these: every
// quarter of a NM, about 3.5 s at the cruise.
export const WATER_REBUILD = Object.freeze({ km: 0.463, deg: 1.5, alt: 0.03 });
// Where we have gone since a build (was: { lat, lon, heading, alt }): [km across, km along] its heading, by
// the real places (not the distance to go: a direct-to, a hold or a crab angle moves us without it).
export function waterMoved(was, here) {
  const [across, along] = aheadOf(was, was.heading, here);
  return [across, along];
}
export const waterRebuild = (was, here) => !was || Math.hypot(...waterMoved(was, here)) > WATER_REBUILD.km
  || Math.abs(((here.heading - was.heading + 540) % 360) - 180) > WATER_REBUILD.deg || Math.abs(here.alt / Math.max(1, was.alt) - 1) > WATER_REBUILD.alt;
// A band's transform since its build: moved towards us by the distance flown along the build's heading, the
// band's points scaling out from the horizon's middle as a point at its middle distance does (d / (d -
// along)), down by the height's change too, slid across by the sideways move (at that distance) and the turn.
// In steps, written only when one changes: a tenth of a px across, the scale to a ten-thousandth.
export function waterMove(was, here, mid, { panPerRad = 460, cx = 800, horizon = 300 } = {}) {
  const [across, along] = waterMoved(was, here);
  const d = Math.max(1, mid - along);
  const s = mid / d;
  const sy = s * (here.alt / Math.max(1, was.alt));
  const turn = ((((here.heading - was.heading + 540) % 360) - 180) * Math.PI) / 180;
  const dx = -turn * panPerRad - (panPerRad * across) / d;
  return `translate(${(cx + dx).toFixed(1)} ${horizon}) scale(${s.toFixed(4)} ${sy.toFixed(4)}) translate(${-cx} ${-horizon})`;
}
// The checker's rules for a scenery file's waters (src/scenery.js sceneryProblems).
export function watersProblems(w, at) {
  if (w === undefined) return [];
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(w)) return [`${at} should be { "lakes": [lines], "rivers": [lines] }`];
  const out = [];
  for (const k of ['lakes', 'rivers']) {
    if (w[k] === undefined) continue;
    if (!Array.isArray(w[k])) { out.push(`${at}.${k} should be a list of lines`); continue; }
    w[k].forEach((line, i) => {
      if (!Array.isArray(line) || line.length < 2 || !line.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && p[2] > 0 && p[2] <= 40)) out.push(`${at}.${k}[${i}] should be 2 or more [lat, lon, km wide (to 40)] points`);
    });
  }
  if (!w.lakes?.length && !w.rivers?.length) out.push(`${at} has no lakes and no rivers`);
  for (const k of Object.keys(w)) if (!['lakes', 'rivers', 'about'].includes(k)) out.push(`${at}.${k} is not a waters setting (lakes, rivers)`);
  return out;
}

// --- The checker (src/scenery.js): a family's shapes.forest ------------------------------------------
// { "kinds": { "<kind>": { "base": <colour key>, "slots": [FOREST_SLOTS colour keys], "haze": share (optional) } }, every
// kind of FOREST_KINDS, every key one of FOREST_COLOUR_KEYS.
export function forestProblems(f, at) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(f) || !isObj(f.kinds)) return [`${at} should be { "kinds": { "taiga": { "base": ..., "slots": [...] }, ... } }`];
  const out = [];
  for (const k of FOREST_KINDS) if (!isObj(f.kinds[k])) out.push(`${at}.kinds.${k} is missing (every forest kind: ${FOREST_KINDS.join(', ')})`);
  for (const [k, v] of Object.entries(f.kinds)) {
    if (!FOREST_KINDS.includes(k)) { out.push(`${at}.kinds.${k} is not a forest kind (${FOREST_KINDS.join(', ')})`); continue; }
    if (!isObj(v)) continue;
    if (!FOREST_COLOUR_KEYS.includes(v.base)) out.push(`${at}.kinds.${k}.base should be one of the forest's colours (${FOREST_COLOUR_KEYS.join(', ')})`);
    if (v.haze !== undefined && !(Number.isFinite(v.haze) && v.haze >= 0 && v.haze <= 1)) out.push(`${at}.kinds.${k}.haze should be a share from 0 to 1 (how much of the climb's haze lies over it)`);
    if (!Array.isArray(v.slots) || v.slots.length !== FOREST_SLOTS || !v.slots.every((s) => FOREST_COLOUR_KEYS.includes(s))) out.push(`${at}.kinds.${k}.slots should be ${FOREST_SLOTS} of the forest's colours (${SLOT_NAMES.join(', ')})`);
  }
  for (const k of Object.keys(f)) if (k !== 'kinds' && k !== 'about') out.push(`${at}.${k} is not a forest setting (kinds)`);
  return out;
}
