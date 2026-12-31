// The water's life round the arrival at night (Montréal → New York, stage 4 of
// docs/archive/2026-11-26-montreal-newyork-build-plan.md, Remy's "Give the water life"): the shore lights' soft
// reflections on the black water and a boat or two crossing it slowly. A leaf module: pure functions, no DOM.
// src/city-lights.js puts the reflections in its tiles (so each streak hangs from its own lamp, moved with it);
// src/windscreen.js draws the boats.
//
// THE REFLECTIONS. On calm water a lamp on the shore makes a still streak that runs from the lamp towards the
// viewer: on the glass a short vertical line under the lamp. Only a share of the shore's lamps get one (never a
// regular row: chosen by a hash, each its own length), and only where the water really lies between the lamp and
// us: the streak's whole length is water from every direction we look at it from on the arrival (a cone round
// the final's reverse course, `toward`), worked out once against the arrival map's water (OpenStreetMap's). The
// streak is drawn along the true direction to the eye (redrawn only when that turns by a fraction of a pixel),
// fading out where the eye leaves the cone, and far off (they are a pixel long there). No shimmer, no twinkle.
//
// THE BOATS. Each boat runs to and fro along its path (on the map's water, kept a couple of hundred metres off
// any shore) at a few knots, turning round at each end over TURN_S seconds; where it is comes from the flight's
// own clock alone (deterministic: the same moment, the same place). Its lights as a small power boat at night
// shows them: a white masthead light and one side light, green to starboard, red to port, whichever side faces
// us (each fading across the bow and the stern, so none blinks as the boat turns).

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const rad = (d) => (d * Math.PI) / 180;

// --- The reflections --------------------------------------------------------------------------------------------
// The defaults a city's `reflections` may change: toward (degrees true: where the streaks look towards, the
// final's reverse course), cone (degrees either side of it the water is checked over), share (of the lamps that
// can have one), length [shortest, longest] (km of water), reach (km: none beyond).
export const REFLECT = Object.freeze({ cone: 20, share: 0.8, length: [0.1, 0.8], reach: 9 });
// The streak's start is looked for this far out from the lamp (km): the shore lamps stand a few tens of metres in.
export const SHORE_GAP = 0.14;
export const REFLECT_STEP = 0.01; // km between the water's checks along a streak
export const REFLECT_SIDE = 0.06; // km of water kept either side of a streak
export const REFLECT_APART = 0.15; // km: no two streaks nearer than this
export const REFLECT_MIN = 0.05; // km: a streak shorter than this is none
// Only the lamps ranked under this (all of them: each streak shows and fades with its own lamp).
export const REFLECT_RANK = 1;
// A lamp with a reflection is ranked this times its own rank (src/city-lights.js: among the few kept far off).
export const REFLECT_KEEP = 0.03;
// Their colour and how faint (stroke opacity at full night), their width on the glass (px).
export const REFLECT_COLOUR = '#E0A458';
export const REFLECT_OPACITY = 0.4;
export const REFLECT_PX = 1.1;
// A streak fades along its length, brightest at the shore: drawn in REFLECT_FADE pieces, [from, to] of its length
// and how bright (times REFLECT_OPACITY), each a path of its own (a bucket's streaks share them).
export const REFLECT_FADE = Object.freeze([[0, 0.3, 1], [0.3, 0.62, 0.5], [0.62, 1, 0.2]]);
// A tile's streaks are drawn again when the eye's direction has turned enough to move a streak's far end by
// more than this (px).
export const REFLECT_MOVE_PX = 0.35;

// A small repeatable hash in [0, 1) of two integers (src/city-lights.js's own).
function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const reflectSettings = (city) => ({ ...REFLECT, ...(city?.reflections ?? {}) });
const unit = (deg) => [Math.sin(rad(deg)), Math.cos(rad(deg))];

// The streaks for a list of shore lamps ({ x, y, rank, white }, km in the city's frame): [{ x, y, rank, white, s0,
// len, lamp }] (s0: km from the lamp to the water, len: km of water after it, lamp: the lamp itself), for the lamps
// that get one. wet(x, y):
// the map's water. Pure and repeatable.
export function shoreReflections(lamps, wet, settings) {
  const s = { ...REFLECT, ...settings };
  if (!Number.isFinite(s.toward)) return [];
  const out = [];
  // (The cone every 2.5°; and each direction's line with its two sides REFLECT_SIDE off, so the streak keeps that
  // clear of any shore: the map's water is drawn from its outlines, the check is on its raster.)
  const n = Math.max(2, Math.ceil((2 * s.cone) / 2.5));
  const dirs = Array.from({ length: n + 1 }, (_, k) => unit(s.toward - s.cone + (2 * s.cone * k) / n));
  const wide = (x, y, [ux, uy]) => wet(x, y) && wet(x - uy * REFLECT_SIDE, y + ux * REFLECT_SIDE) && wet(x + uy * REFLECT_SIDE, y - ux * REFLECT_SIDE);
  // (No two streaks closer than REFLECT_APART: never a row of posts. A grid of the kept ones, to look round.)
  const kept = new Map();
  const cell = (x, y) => `${Math.floor(x / REFLECT_APART)}:${Math.floor(y / REFLECT_APART)}`;
  const crowded = (x, y) => {
    const [i, j] = [Math.floor(x / REFLECT_APART), Math.floor(y / REFLECT_APART)];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of kept.get(`${i + a}:${j + b}`) ?? []) if (Math.hypot(o.x - x, o.y - y) < REFLECT_APART) return true;
    return false;
  };
  for (const l of lamps) {
    if (!(l.rank < REFLECT_RANK)) continue;
    const kx = Math.round(l.x * 1000), ky = Math.round(l.y * 1000);
    if (hash(kx * 7 + 11, ky * 5 + 3) >= s.share) continue;
    if (wet(l.x, l.y) || crowded(l.x, l.y)) continue;
    // (Where the water starts, clear of the shore: the farthest of where it starts in each direction of the cone,
    // so the streak starts on the water from wherever it is seen.)
    let s0 = 0;
    for (const u of dirs) {
      let at = 0;
      for (let d = 0.01; d <= SHORE_GAP + 1e-9; d += 0.01) if (wide(l.x + u[0] * d, l.y + u[1] * d, u)) { at = d; break; }
      if (!at) { s0 = 0; break; }
      s0 = Math.max(s0, at);
    }
    if (!s0) continue;
    // (A little further out still: the raster's cells are 75 m, the shore as drawn may lie across one.)
    s0 = Math.round((s0 + REFLECT_SIDE) * 1000) / 1000;
    // (Each its own length, the longer ones rarer.)
    const want = s.length[0] + (s.length[1] - s.length[0]) * hash(kx * 3 + 1, ky * 13 + 7) ** 1.6;
    // (The water's run from there, in every direction of the cone: the shortest is the streak's.)
    let len = want;
    for (const u of dirs) {
      let run = 0;
      for (let d = s0; d <= s0 + want + 1e-9; d += REFLECT_STEP) {
        if (!wide(l.x + u[0] * d, l.y + u[1] * d, u)) break;
        run = d - s0;
      }
      // (And short of where the raster says the water ends, by the same margin.)
      len = Math.min(len, run - REFLECT_SIDE);
      if (len < REFLECT_MIN) break;
    }
    if (len < REFLECT_MIN) continue;
    const r = { x: l.x, y: l.y, rank: l.rank, white: l.white, s0, len: Math.round(len * 1000) / 1000, lamp: l };
    out.push(r);
    const c = cell(l.x, l.y);
    if (!kept.has(c)) kept.set(c, []);
    kept.get(c).push(r);
  }
  return out;
}
// How much a tile's streaks show (0 to 1) when the eye lies at `bearing` degrees true from it, `dist` km off: all
// within the cone less 8°, none at its edge (the water was only checked that far), and fading out towards reach.
export function reflectShown(settings, bearing, dist) {
  const s = { ...REFLECT, ...settings };
  const off = Math.abs((((bearing - s.toward) % 360) + 540) % 360 - 180);
  return Math.round(smooth((s.cone - off) / 8) * smooth((s.reach - dist) / 2.5) * 50) / 50;
}

// --- The boats --------------------------------------------------------------------------------------------------
export const TURN_S = 120; // s to turn round at each end of its path
export const BOAT_KNOTS = [2, 8]; // the speeds a boat may have
export const BOAT_REACH_KM = 24; // none beyond this (a speck), fading in over the last BOAT_FADE_KM
export const BOAT_FADE_KM = 6;
export const BOAT_COLOURS = Object.freeze({ mast: '#FFF4E2', green: '#5FE08A', red: '#FF5A4A' });
const KM_LAT = 111.13;
const KM_LON = 111.32;
// A boat's path in km (east, north) from its first point, and its legs' lengths: worked out once per boat.
const paths = new WeakMap();
function boatPath(boat) {
  if (!paths.has(boat)) paths.set(boat, makePath(boat));
  return paths.get(boat);
}
function makePath(boat) {
  const [lat0, lon0] = boat.path[0];
  const kx = KM_LON * Math.cos(rad(lat0));
  const pts = boat.path.map(([la, lo]) => [(lo - lon0) * kx, (la - lat0) * KM_LAT]);
  const legs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  return { lat0, lon0, kx, pts, legs, length: legs.reduce((a, b) => a + b, 0) };
}
// The point s km along the path and the direction there (degrees true, going forward).
function along(path, s) {
  let i = 0;
  while (i < path.legs.length - 1 && s > path.legs[i]) { s -= path.legs[i]; i++; }
  const [a, b] = [path.pts[i], path.pts[i + 1]];
  const k = path.legs[i] > 0 ? clamp01(s / path.legs[i]) : 0;
  return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, heading: (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI };
}
// Where a boat is at the flight's time t (s): { lat, lon, heading (degrees true, where its bow points), x, y (km
// from its first point) }. To and fro along its path at its knots, starting `start` of the way round its cycle;
// turning round at each end over TURN_S s, to starboard, in place.
export function boatAt(boat, t) {
  const path = boatPath(boat);
  const v = (boat.knots * 1.852) / 3600; // km a second
  const leg = path.length / v;
  const cycle = 2 * (leg + TURN_S);
  let u = (((t + (boat.start ?? 0) * cycle) % cycle) + cycle) % cycle;
  let p;
  if (u < leg) p = along(path, u * v);
  else if ((u -= leg) < TURN_S) { p = along(path, path.length); p.heading += 180 * smooth(u / TURN_S); }
  else if ((u -= TURN_S) < leg) { p = along(path, path.length - u * v); p.heading += 180; }
  else { u -= leg; p = along(path, 0); p.heading += 180 + 180 * smooth(u / TURN_S); }
  p.heading = ((p.heading % 360) + 360) % 360;
  return { ...p, lat: path.lat0 + p.y / KM_LAT, lon: path.lon0 + p.x / path.kx };
}
// The boat's lights as seen from `bearing` degrees true (from the boat to the eye): how much of each side light
// shows (0 to 1). A side light shines from dead ahead to 22.5° abaft the beam on its own side (112.5°), so seen
// from ahead both show, from astern neither; each fades over a few degrees at its edges.
export function sideLights(heading, bearing) {
  const rel = ((((bearing - heading) % 360) + 540) % 360) - 180; // + starboard, - port
  // (Each a little across the bow, so from dead ahead both are whole; fading out round 112.5°.)
  const edge = (a) => smooth((a + 5) / 4) * smooth((114.5 - a) / 4);
  return { green: Math.round(edge(rel) * 50) / 50, red: Math.round(edge(-rel) * 50) / 50 };
}
// A boat as drawn from here: { x, y (px of its waterline), lift (px: its masthead light above it), opacity, green,
// red } or null when it is not in view. view: { lat, lon, heading, cx, horizon, pan, down } (src/city-lights.js's).
export function boatDrawn(boat, t, view, ahead) {
  const b = boatAt(boat, t);
  const [X, d] = ahead(view, view.heading, b.lat, b.lon);
  const dist = Math.hypot(X, d);
  if (!(d > 0.4) || Math.abs(X) / d > 1.45 || dist > BOAT_REACH_KM) return null;
  const opacity = Math.round(smooth((BOAT_REACH_KM - dist) / BOAT_FADE_KM) * smooth((d - 0.4) / 0.4) * 50) / 50;
  if (!(opacity > 0)) return null;
  // (The bearing from the boat to the eye: back along the line of sight.)
  const toEye = (Math.atan2(-(X * Math.cos(rad(view.heading)) + d * Math.sin(rad(view.heading))), -(-X * Math.sin(rad(view.heading)) + d * Math.cos(rad(view.heading)))) * 180) / Math.PI;
  return {
    x: Math.round((view.cx + (view.pan * X) / d) * 10) / 10,
    y: Math.round((view.horizon + view.down / d) * 10) / 10,
    // (The masthead a few metres up: a pixel or two above the side light, more near.)
    lift: Math.round((1.4 + 2.2 * smooth((6 - dist) / 5)) * 10) / 10,
    // (Which way its starboard side lies on the glass: + right, - left; head-on its green light is on our left.)
    across: Math.round(Math.cos(rad(b.heading - view.heading)) * 100) / 100,
    dist, opacity, heading: b.heading, ...sideLights(b.heading, toEye),
  };
}

// The checker's rules for a city's reflections and boats (src/city-lights.js cityProblems).
const isLatLon = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
export function waterLifeProblems(city, at) {
  const out = [];
  const r = city.reflections;
  if (r !== undefined) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) out.push(`${at}.reflections should be { "toward": degrees, ... }`);
    else {
      if (!(Number.isFinite(r.toward) && r.toward >= 0 && r.toward < 360)) out.push(`${at}.reflections.toward should be degrees true (0 to 360)`);
      if (r.cone !== undefined && !(r.cone > 0 && r.cone <= 60)) out.push(`${at}.reflections.cone should be degrees (to 60)`);
      if (r.share !== undefined && !(r.share > 0 && r.share <= 1)) out.push(`${at}.reflections.share should be 0 to 1`);
      if (r.reach !== undefined && !(r.reach > 0 && r.reach <= 30)) out.push(`${at}.reflections.reach should be km (to 30)`);
      if (r.length !== undefined && !(Array.isArray(r.length) && r.length.length === 2 && r.length[0] > 0 && r.length[1] > r.length[0] && r.length[1] <= 1)) out.push(`${at}.reflections.length should be [shortest, longest] km (to 1)`);
      for (const k of Object.keys(r)) if (!['about', 'toward', 'cone', 'share', 'length', 'reach'].includes(k)) out.push(`${at}.reflections.${k} is not a reflections setting`);
    }
  }
  const boats = city.boats;
  if (boats !== undefined) {
    if (!Array.isArray(boats)) out.push(`${at}.boats should be a list of boats`);
    else boats.forEach((b, i) => {
      if (!b || typeof b !== 'object') { out.push(`${at}.boats[${i}] should be { "path": [[lat, lon], ...], "knots": n }`); return; }
      if (!(Array.isArray(b.path) && b.path.length >= 2 && b.path.every(isLatLon))) out.push(`${at}.boats[${i}].path should be 2 or more [lat, lon] points`);
      if (!(Number.isFinite(b.knots) && b.knots >= BOAT_KNOTS[0] && b.knots <= BOAT_KNOTS[1])) out.push(`${at}.boats[${i}].knots should be a few knots (${BOAT_KNOTS[0]} to ${BOAT_KNOTS[1]})`);
      if (b.start !== undefined && !(b.start >= 0 && b.start < 1)) out.push(`${at}.boats[${i}].start should be 0 to 1 (of its cycle)`);
    });
  }
  return out;
}
