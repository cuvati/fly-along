// The city of lights at night, round the arrival (Montréal → New York, stage 3 of
// docs/archive/2026-11-26-montreal-newyork-build-plan.md: Remy's pick "I, dense", the night sheet's K, F, I, J, G,
// docs/archive/2026-11-26-newyork-night/): the suburbs a sparse warm carpet with dark woods, the dense city's streets
// as lines of sodium lamps with a few whiter avenues, dark blocks and parks, lit shores along black water, and
// the city's glow in the sky. Generic: nothing named, nothing after a real street plan; the water is the
// arrival map's (src/arrival-map.js, OpenStreetMap's), so no lamp stands in it.
//
// WHAT IT IS. A flight's scenery file may carry `city`:
//   centre  [lat, lon]: the city's middle (the dense core round it);
//   dense   km: the dense core's reach (I); grid: the city proper's (H); edge: the suburbs' (K), edgeNorth
//           the suburbs' reach north of the centre (they run further up the valley), all ragged by noise;
//   clear   [[lat, lon, km]]: places with no city lamp (the airport, whose own lights are its kit's);
//   skyline the generic towers on the horizon (windscreen-art.js nightSkylineArt; placed by skylineDrawn).
//
// THE ART, BUILT ONCE A TILE, NEVER AGAIN (the plan's "built once per district, moved by transform"). The
// ground is cut into a fixed quadtree of square tiles in the city's own frame (km east and north of its
// centre): LEVELS 2.4 km, 1.2, 0.6 and 0.3 across (and 4.8 for the farthest). A tile's lamps are worked out
// from its district (2.4 km: its own street grid, its angle, how built it is) when the tile is first needed,
// written once as path data (a lamp a zero-length stroke, square cap, its width fixed on the glass), and from
// then on only moved: one matrix a tile (the projection's slope at its centre, as src/valley-towns.js places
// a town). A tile's matrix is exact at its centre and off by about down x (T/2)^2 / d^3 px at its corners
// (T its size, d km ahead, down the approach's depth in px·km), so each tile is drawn only where that is
// under ERROR px: nearer, its four children instead (the quadtree split by each tile's own centre: every
// stretch of ground drawn by exactly one tile, never twice). The finest tiles go no nearer than NEAR_MIN.
//
// THINNING, NEVER POPPING. Far off fewer lamps (keepAt: all within KEEP_D0 km, then the square of KEEP_D0 / d,
// so they stay about as dense on the glass as the ground squeezes away). Each lamp has a fixed rank; a tile
// deals its lamps into RANK_BUCKETS by rank (quartering: the first holds the top three quarters of the ranks,
// the next the three sixteenths below...), and each bucket fades on its own over the distance where the share kept crosses it, so
// the lamps thin out a few at a time and come back the same ones. The share depends on the distance alone
// (never on the height or the time): no lamp blinks as we descend. No twinkle. A coarser tile holds only the
// lamps whose rank any distance it is drawn at can keep (LEVEL_SHARE): the same lamps, at the same places.
//
// A leaf module: pure functions and the art's bookkeeping; windscreen-art.js makes the group, windscreen.js
// calls drawCity a frame with its set and show.
import { aheadOf } from './valley-towns.js';
import { shoreReflections, reflectSettings, reflectShown, waterLifeProblems, REFLECT_COLOUR, REFLECT_OPACITY, REFLECT_PX, REFLECT_MOVE_PX, REFLECT_KEEP, REFLECT_FADE } from './water-life.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const step = (a, b, v) => smooth((v - a) / (b - a));
const rad = (d) => (d * Math.PI) / 180;
const KM_LAT = 111.13;
const KM_LON = 111.32;
const r1 = (v) => Math.round(v);

// The lamps' colours: sodium, and the whiter ones (the avenues' LED, the promenades).
export const CITY_LIGHT = Object.freeze({ sodium: '#FFB04A', white: '#FFEBD0', street: '#E8963E' });
// The share kept: all within KEEP_D0 km, then (KEEP_D0 / d)^KEEP_POWER (1.8 km, cubed: about as dense on the glass near as far, the near city full; review round 1, 27 Nov).
export const KEEP_D0 = 1.8;
export const KEEP_POWER = 3;
export const keepAt = (km) => (km <= KEEP_D0 ? 1 : Math.pow(KEEP_D0 / km, KEEP_POWER));
// The buckets: bucket i holds the ranks from 4^-(i+1) to 4^-i (the last all below), so a tile's lamps are
// dealt as the share kept quarters (fewer paths to paint than halving, each fading over twice the distance). Three
// buckets, not six: each is a shape to paint on every tile, and the shapes are what short final pays for. The
// whiter lamps (a few, along the avenues and the shores) are dealt by their rank too, in the first two buckets.
export const RANK_BUCKETS = 3;
const log4 = (x) => Math.log2(Math.max(x, 1e-9)) / 2;
export const bucketOf = (rank) => Math.min(RANK_BUCKETS - 1, Math.floor(-log4(rank)));
// Bucket i's opacity for a share kept: whole when the share keeps all of it, gone when none, between by the
// share's log (in fiftieths).
export const bucketOpacity = (keep, i) => (i === RANK_BUCKETS - 1 ? (keep > 0 ? 1 : 0) : Math.round(clamp01(log4(keep) + i + 1) * 50) / 50);

// The tiles' sizes (km), coarsest first; a tile at level L is 4 of level L+1. FAR_LEVEL (2.4 km) is a district.
export const LEVELS = Object.freeze([9.6, 4.8, 2.4, 1.2, 0.6, 0.3, 0.15, 0.075]);
export const DISTRICT_KM = 2.4;
// The streets' lit asphalt: the avenues on the tiles from STREET_LEVEL (1.2 km) down, the ground within a few km
// (none on the coarser tiles: far off they crowd into a wash, and their lines cost more to paint than they show;
// the far city is its lamps alone, measured on short final, 27 Nov), the other streets on the tiles that are ever seen nearer than MINOR_KM (where they
// fade out).
export const STREET_LEVEL = 3;
export const MINOR_KM = 8;
// The lit asphalt's width (px) and its opacity by the distance (km): faint; the minor streets gone by MINOR_KM,
// the avenues fainter far off where they crowd.
export const STREET_PX = 0.9;
export const avenueOpacity = (km) => Math.round((0.16 + 0.32 * smooth((14 - km) / 11)) * 50) / 50;
export const minorOpacity = (km) => Math.round(0.42 * smooth((MINOR_KM - km) / 4) * 50) / 50;
// How big a tile is drawn against its distance: a tile seen nearer than TILE_SPAN times its size is drawn as its
// four children instead (its matrix, exact at its centre, puts the lamps near its corners further off their places
// the bigger it is against its distance). Over the last SPLIT_FADE of that distance the tile and its children are
// both drawn, the one fading out as the others fade in, so no lamp jumps from one matrix to another. (1.6 and 6 px,
// not 2 and 4: about a third fewer tiles in view on short final, each a group moved a frame.)
export const TILE_SPAN = 1.6;
export const SPLIT_FADE = 0.15;
export const Y_ERROR = 6;
// The tiles drawn nearer than this (km) may have every bucket whole (the share kept is all within KEEP_D0): they
// keep their lamps' data for one path a colour.
export const WHOLE_KM = 4;
// How near the finest tiles are drawn (km ahead): nearer, the ground is under the glass at any height they show at.
export const NEAR_MIN = 0.45;
// The city comes in out of the haze from SEEN_KM (whole SEEN_FADE km nearer).
export const SEEN_KM = 64;
export const SEEN_FADE = 14;
// Out to the side (|X| / d), faded over its last 45 % (no line where the city stops): about 55° either side of the nose, the side window's
// nearer half. Further out, the near ground the side window looks down on wants many small tiles, the most
// expensive part of the city to paint on short final (2.2, as far as the towns go, cost about 9 points of one core
// more there: measured 27 Nov, review round 1).
export const SIDE = 1.45;
// How near a level is drawn at least (km), and so the share of its lamps a tile of that level holds.
export const levelNear = (L) => (L === LEVELS.length - 1 ? 0 : LEVELS[L] * TILE_SPAN);
export const LEVEL_SHARE = Object.freeze(LEVELS.map((_, L) => keepAt(levelNear(L))));
// The width of a lamp on the glass (px) by its tile's distance (km): a little bigger near, in tenths.
export const lampPx = (km) => Math.round((1.3 + 0.9 * smooth((4 - km) / 3.2)) * 10) / 10;

// --- The city's frame and its ground ------------------------------------------------------------------------
// A small repeatable hash in [0, 1) of two integers.
export function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Smooth value noise on a grid of `cell` km.
function vnoise(x, y, cell, seed) {
  const gx = x / cell, gy = y / cell, i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
  const s = (t) => t * t * (3 - 2 * t);
  const h = (a, b) => hash(a * 7 + seed, b * 13 + seed * 3);
  const a0 = h(i, j) + (h(i + 1, j) - h(i, j)) * s(fx);
  const a1 = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * s(fx);
  return a0 + (a1 - a0) * s(fy);
}
// A lamp's rank (0 to 1) from its index k along its street: the more trailing zeros k has, the lower its rank
// (every 2^t-th lamp ranks under 2^-t), so a share p is reached by visiting every 2^floor(log2 1/p)-th lamp only.
const RM = 12;
const tz = (i) => { i = ((i % (1 << RM)) + (1 << RM)) % (1 << RM); if (i === 0) return RM; let t = 0; while (!(i & 1)) { i >>= 1; t++; } return t; };
export const rankOf = (k, seed) => { const t = tz(k); const lo = t >= RM ? 0 : 2 ** -(t + 1); return lo + (2 ** -t - lo) * hash(k * 31 + seed, seed * 17 + 3); };
const strideFor = (p) => (p >= 1 ? 1 : 2 ** Math.min(RM, Math.floor(Math.log2(1 / Math.max(p, 1e-9)))));

// The city's frame: km east and north of its centre, and back.
export function cityFrame(city) {
  const [lat0, lon0] = city.centre;
  const kx = KM_LON * Math.cos(rad(lat0));
  return {
    lat0, lon0, kx,
    toLocal: (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * KM_LAT],
    fromLocal: (x, y) => [lat0 + y / KM_LAT, lon0 + x / kx],
  };
}

// Where the water is, as a raster built once (MASK_KM cells over the arrival map's box): from the map's water
// rings and its islands (the islands wound the other way, the rings filled non-zero, as arrival-map.js draws
// them). wet(x, y) in the city's frame; outside the box, dry.
export const MASK_KM = 0.075;
export function waterMask(map, frame) {
  if (!map) return { wet: () => false };
  // (Each ring counts +1 inside where it is water, -1 where it is an island, whichever way it was written: its
  // edges' crossings carry their direction times the ring's own sense.)
  const rings = [];
  const add = (list, want) => (list ?? []).forEach((r) => {
    const pts = r.map(([la, lo]) => frame.toLocal(la, lo));
    const orient = Math.sign(pts.reduce((a, [x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; return a + x0 * y1 - x1 * y0; }, 0)) || 1;
    rings.push({ pts, s: -orient * want });
  });
  add(map.water, 1);
  add(map.islands, -1);
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { pts } of rings) for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cols = Math.ceil((x1 - x0) / MASK_KM), rows = Math.ceil((y1 - y0) / MASK_KM);
  const m = new Uint8Array(cols * rows);
  // (Scanlines: each row's crossings with every edge, each carrying its ring's sense, summed left to right.)
  const edges = [];
  for (const { pts, s } of rings) {
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if (ay !== by) edges.push([ax, ay, bx, by, (by > ay ? 1 : -1) * s]);
    }
  }
  // (Rows by the edges' spans, so each row looks only at the edges crossing it.)
  const byRow = Array.from({ length: rows }, () => []);
  for (const e of edges) {
    const r0 = Math.max(0, Math.ceil((Math.min(e[1], e[3]) - y0) / MASK_KM - 0.5));
    const r1 = Math.min(rows - 1, Math.floor((Math.max(e[1], e[3]) - y0) / MASK_KM - 0.5));
    for (let r = r0; r <= r1; r++) byRow[r].push(e);
  }
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * MASK_KM;
    const xs = [];
    for (const [ax, ay, bx, by, s] of byRow[r]) {
      if ((ay > y) === (by > y)) continue;
      xs.push([ax + ((y - ay) * (bx - ax)) / (by - ay), s]);
    }
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      wind += xs[i][1];
      if (wind <= 0) continue;
      const c0 = Math.max(0, Math.ceil((xs[i][0] - x0) / MASK_KM - 0.5));
      const c1 = Math.min(cols - 1, Math.floor((xs[i + 1][0] - x0) / MASK_KM - 0.5));
      for (let c = c0; c <= c1; c++) m[r * cols + c] = 1;
    }
  }
  return {
    cols, rows,
    wet: (x, y) => {
      const c = Math.floor((x - x0) / MASK_KM), r = Math.floor((y - y0) / MASK_KM);
      return c >= 0 && c < cols && r >= 0 && r < rows && m[r * cols + c] === 1;
    },
  };
}

// How built a place is (x, y km in the city's frame): its ground's level (2 the dense core, 1 the city's grid,
// 0.5 the suburbs, 0 none) and its shares, from the distance to the centre made ragged by noise.
export function cityGround(city) {
  const dense = city.dense ?? 9;
  const grid = city.grid ?? 22;
  const edge = city.edge ?? 50;
  const edgeN = city.edgeNorth ?? edge;
  const frame = cityFrame(city);
  const clear = (city.clear ?? []).map(([la, lo, km]) => [...frame.toLocal(la, lo), km]);
  const ragged = (x, y) => Math.hypot(x, y) + 14 * (vnoise(x, y, 6, 3) - 0.5) + 6 * (vnoise(x, y, 2.2, 9) - 0.5);
  // (North of the centre the suburbs reach further: up the valley and along the Sound.)
  const edgeAt = (y) => edge + (edgeN - edge) * step(0, 20, y);
  return {
    // The district's level, by its centre.
    level(x, y) {
      const dk = Math.hypot(x, y) + (hash(Math.floor(x / DISTRICT_KM) + 500, Math.floor(y / DISTRICT_KM) + 500) - 0.5) * 7;
      // (The suburbs' districts reach on past the edge, to where share's ragged edge has faded every lamp: a
      // district cut off whole would end the carpet in a straight line.)
      return dk < dense ? 2 : dk < grid ? 1 : dk < edgeAt(y) + 16 ? 0.5 : 0;
    },
    // The share of a place's lamps that stand (0 to 1): the built area's ragged edge, the parks and woods, the
    // clearings.
    share(x, y, suburb) {
      for (const [cx, cy, km] of clear) if (Math.hypot(x - cx, y - cy) < km) return 0;
      const e = edgeAt(y);
      const built = step(e, e - 16, ragged(x, y));
      if (built <= 0) return 0;
      // (How much it is the city proper: the dense grid fades into the suburbs, no seam.)
      const city2 = step(grid + 6, grid - 10, Math.hypot(x, y) + 9 * (vnoise(x, y, 3.5, 31) - 0.5));
      // (Dark parks and cemeteries, irregular, a few hundred metres to a km or two: none a long rectangle.)
      const park = vnoise(x, y, 1.1, 41) * 0.65 + vnoise(x, y, 0.37, 43) * 0.35;
      if (park > 0.73) return 0;
      // (The suburbs' woods, golf courses and reservoirs: dark patches where few lamps are.)
      const woods = 0.08 + 0.92 * step(0.4, 0.56, vnoise(x, y, 2.2, 21) * 0.7 + vnoise(x, y, 0.7, 23) * 0.3);
      return built * (suburb ? (0.45 + 0.45 * city2) * (1 - (1 - woods) * (1 - city2) ** 2) : 0.55 + 0.45 * city2);
    },
    // How much a place is the dense core (0 to 1).
    core: (x, y) => step(dense + 6, dense - 4, Math.hypot(x, y) + 5 * (vnoise(x, y, 4, 5) - 0.5)),
  };
}

// A district (DISTRICT_KM square, i, j its index in the city's frame): its level, its street grid's angle and
// pitches (km) and its lamps' spacing.
export function district(ground, i, j) {
  const cx = (i + 0.5) * DISTRICT_KM, cy = (j + 0.5) * DISTRICT_KM;
  const level = ground.level(cx, cy);
  // (Each district its own: its grid's angle anywhere within 40° of the city's, its blocks 0.7 to 1.4 times the
  // level's size each way, its lamps a little closer or further apart: no two neighbours the same lattice.)
  const ang = rad(-40 + 80 * hash(i * 3 + 11, j * 5 + 7));
  const k = (n) => 0.7 + 0.7 * hash(i * 13 + n, j * 17 + n * 3);
  const [pa, pb] = level >= 2 ? [0.095, 0.26] : level >= 1 ? [0.13, 0.22] : [0.2, 0.28];
  return {
    i, j, cx, cy, level, ca: Math.cos(ang), sa: Math.sin(ang),
    // (across a street's blocks, along: the dense core's long thin blocks, the suburbs' wider ones)
    pitch: [pa * k(1), pb * k(2)],
    spacing: (level >= 2 ? 0.034 : level >= 1 ? 0.04 : 0.052) * (0.85 + 0.3 * hash(i * 7 + 3, j * 11 + 5)),
  };
}

// The lamps of a district inside a box (km, the city's frame: [x0, y0, x1, y1]) whose rank is under share:
// [{ x, y (km), rank, white }]. Each street's lamps every spacing along it, a little off the line; a street now
// and then an avenue (closer lamps, whiter); in the suburbs commercial roads in sodium.
export function districtLamps(ground, wet, d, box, share) {
  const out = [];
  if (d.level <= 0 || share <= 0) return out;
  const [x0, y0, x1, y1] = box;
  const suburb = d.level < 1;
  // (The box's corners in the district's own frame: u across its first streets, v along them.)
  const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [(x - d.cx) * d.ca + (y - d.cy) * d.sa, -(x - d.cx) * d.sa + (y - d.cy) * d.ca]);
  const [u0, u1] = [Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[0]))];
  const [v0, v1] = [Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[1]))];
  for (const dir of [0, 1]) {
    const pitch = d.pitch[dir];
    const [a0, a1] = dir === 0 ? [u0, u1] : [v0, v1];
    const [b0, b1] = dir === 0 ? [v0, v1] : [u0, u1];
    for (let i = Math.floor(a0 / pitch - 0.5); i <= Math.ceil(a1 / pitch - 0.5); i++) {
      const across = (i + 0.5) * pitch;
      const hs = hash(i * 3 + dir * 101 + d.i * 1013, d.j * 917 + 7);
      const avenue = hs < (suburb ? 0.05 : d.level >= 2 ? 0.14 : 0.1);
      const white = avenue ? (suburb ? hs < 0.012 : hs < 0.11) : hs > 0.965;
      const sp = avenue ? d.spacing * 0.8 : d.spacing;
      // (A street's own share: in the city most are lit end to end, in the suburbs fewer lamps.)
      // (A street now and then hardly lit at all: gaps in the lattice.)
      const dim = hash(i * 5 + dir * 7, d.i * 31 + d.j * 3) < (suburb ? 0.2 : 0.12) ? 0.25 : 1;
      const own = (avenue ? 1 : suburb ? 0.5 + 0.5 * hash(i, d.i * 7 + dir) : 0.75 + 0.25 * hash(d.j * 5 + i, d.i * 3 + dir)) * (avenue ? 1 : dim);
      const seed = (d.i * 7919 + d.j * 104729 + i * 31 + dir * 13) | 0;
      const stride = strideFor(share * own * (avenue ? 1.3 : 1));
      // (Each street's lamps numbered from its own offset, so the kept ones far off don't line up across streets.)
      const off = Math.floor(hash(i + 77, seed) * 4096);
      const k0 = Math.ceil((b0 / sp + off) / stride) * stride;
      for (let k = k0; (k - off) * sp <= b1; k += stride) {
        const s = (k - off + 0.6 * (hash(k, seed) - 0.5)) * sp;
        const [u, v] = dir === 0 ? [across, s] : [s, across];
        const x = d.cx + u * d.ca - v * d.sa;
        const y = d.cy + u * d.sa + v * d.ca;
        if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
        const kept = rankOf(k, seed);
        const here = ground.share(x, y, suburb) * own * (avenue ? 1.3 : 1);
        if (kept >= here) continue;
        const rank = kept / here;
        if (rank >= share || wet(x, y)) continue;
        out.push({ x, y, rank, white });
      }
    }
  }
  return out;
}

// The streets' lit asphalt (the night sheet's "streets as lines of sodium lamps": seen from a few km the lamps along
// a street run together into a faint line): each street of a district inside a box as straight runs where it is
// on built land (not the water, not a park), [[x0, y0, x1, y1], ...] km. avenues: only the avenues (the coarser
// tiles, whose streets would run together into a wash).
export const STREET_STEP = 0.06;
export function districtStreets(ground, wet, d, box, avenues = false) {
  const out = [];
  if (d.level <= 0) return out;
  const [x0, y0, x1, y1] = box;
  const suburb = d.level < 1;
  const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [(x - d.cx) * d.ca + (y - d.cy) * d.sa, -(x - d.cx) * d.sa + (y - d.cy) * d.ca]);
  const [u0, u1] = [Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[0]))];
  const [v0, v1] = [Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[1]))];
  // (Within the district's own square too, so neighbouring districts' grids meet at their edge.)
  const D = DISTRICT_KM / 2;
  for (const dir of [0, 1]) {
    const pitch = d.pitch[dir];
    const [a0, a1] = dir === 0 ? [u0, u1] : [v0, v1];
    const [b0, b1] = dir === 0 ? [v0, v1] : [u0, u1];
    for (let i = Math.floor(a0 / pitch - 0.5); i <= Math.ceil(a1 / pitch - 0.5); i++) {
      const hs = hash(i * 3 + dir * 101 + d.i * 1013, d.j * 917 + 7);
      const avenue = hs < (suburb ? 0.05 : d.level >= 2 ? 0.14 : 0.1);
      if (avenues && !avenue) continue;
      // (The suburbs' quieter streets are hardly lit: their main roads only.)
      if (suburb && !avenue && hs > 0.6) continue;
      // (Nor the streets districtLamps hardly lights.)
      if (!avenue && hash(i * 5 + dir * 7, d.i * 31 + d.j * 3) < (suburb ? 0.2 : 0.12)) continue;
      const across = (i + 0.5) * pitch;
      let run = null;
      const close = () => { if (run && run[2] - run[0] > STREET_STEP * 1.5) out.push([...run.slice(3), run[1]]); run = null; };
      for (let s = Math.max(b0, -D * 1.42); s <= Math.min(b1, D * 1.42); s += STREET_STEP) {
        const [u, v] = dir === 0 ? [across, s] : [s, across];
        const x = d.cx + u * d.ca - v * d.sa;
        const y = d.cy + u * d.sa + v * d.ca;
        const inside = x >= x0 && x < x1 && y >= y0 && y < y1 && Math.abs(x - d.cx) <= D && Math.abs(y - d.cy) <= D;
        const lit = inside && !wet(x, y) && ground.share(x, y, suburb) > 0.12;
        if (!lit) { close(); continue; }
        if (!run) run = [s, avenue, s, x, y, x, y];
        else { run[2] = s; run[5] = x; run[6] = y; }
      }
      close();
    }
  }
  return out;
}

// The lit shores: a promenade lamp every SHORE_KM along the water's edge where the city is built (the arrival
// map's islands' rings, its land), each with its own rank. [{ x, y, rank, white }], worked out once.
export const SHORE_KM = 0.05;
export function shoreLamps(city, map, frame, ground) {
  const out = [];
  if (!map) return out;
  (map.islands ?? []).forEach((ring, ri) => {
    const pts = ring.map(([la, lo]) => frame.toLocal(la, lo));
    let k = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      const len = Math.hypot(bx - ax, by - ay);
      if (Math.hypot(ax, ay) > (city.edge ?? 50) + 10) { k += Math.ceil(len / SHORE_KM); continue; }
      // (A few metres in from the water: the land is on the ring's left.)
      const [nx, ny] = len > 0 ? [-(by - ay) / len, (bx - ax) / len] : [0, 0];
      for (let s = 0; s < len; s += SHORE_KM, k++) {
        // (A little in from the water, by a varying few tens of metres, and a little along: no drawn outline.)
        const inland = 0.015 + 0.05 * hash(k * 3 + 1, ri * 41 + 9);
        const along = s + SHORE_KM * 0.8 * (hash(k * 7 + 2, ri * 43 + 1) - 0.5);
        const x = ax + ((bx - ax) * along) / len + nx * inland;
        const y = ay + ((by - ay) * along) / len + ny * inland;
        const built = ground.share(x, y, ground.level(x, y) < 1);
        if (built <= 0.05) continue;
        const rank = hash(k, ri * 977 + 5) / Math.min(1, built * 1.4);
        if (rank >= 1) continue;
        // (A share of them the promenades' whiter lamps, the rest sodium: never a ring of white dots.)
        out.push({ x, y, rank, white: hash(k * 5 + 3, ri * 47 + 2) < 0.3 });
      }
    }
  });
  return out;
}

// --- The tiles ------------------------------------------------------------------------------------------------
// A tile's key: its level and index (x = i T, y = j T its south-west corner).
const keyOf = (L, i, j) => `${L}:${i}:${j}`;
// A tile's lamps, as path data a bucket and colour: [bucket][0 sodium, 1 white], in metres east and south of its
// centre (a zero-length segment a lamp).
export function tilePaths(world, L, i, j, share = LEVEL_SHARE[L]) {
  const T = LEVELS[L];
  const box = [i * T, j * T, (i + 1) * T, (j + 1) * T];
  const [mx, my] = [(i + 0.5) * T, (j + 0.5) * T];
  const paths = Array.from({ length: RANK_BUCKETS }, () => ['', '']);
  const lampsBy = Array(RANK_BUCKETS).fill(0);
  let count = 0;
  const put = (l) => {
    // (The whiter lamps in the first two buckets only: the deeper ranks' few white lamps fade with the second.)
    const b = l.white ? Math.min(1, bucketOf(l.rank)) : bucketOf(l.rank);
    paths[b][l.white ? 1 : 0] += `M${r1((l.x - mx) * 1000)} ${r1(-(l.y - my) * 1000)}h0`;
    lampsBy[b]++;
    count++;
  };
  // (The districts the tile lies in: one for a tile of a district's size or smaller, four for the coarsest.)
  const D = DISTRICT_KM;
  for (let di = Math.floor(box[0] / D + 1e-9); di < Math.ceil(box[2] / D - 1e-9); di++) {
    for (let dj = Math.floor(box[1] / D + 1e-9); dj < Math.ceil(box[3] / D - 1e-9); dj++) {
      const d = world.district(di, dj);
      // (Only the part of the tile in this district: a district's lamps stand on its own square, so a coarse
      // tile's lamps are exactly the higher-ranked of its children's, never another grid run on past its edge.)
      const cut = [Math.max(box[0], di * D), Math.max(box[1], dj * D), Math.min(box[2], (di + 1) * D), Math.min(box[3], (dj + 1) * D)];
      for (const l of districtLamps(world.ground, world.wet, d, cut, share)) put(l);
    }
  }
  for (const l of world.shoresIn(box)) if (l.rank < share) put(l);
  // (The shore lamps' reflections on the water, src/water-life.js: each with its own lamp, in its lamp's bucket.)
  const refl = world.reflectionsIn(box).filter((l) => l.rank < share).map((l) => ({
    x: l.x - mx, y: l.y - my, s0: l.s0, len: l.len, b: l.white ? Math.min(1, bucketOf(l.rank)) : bucketOf(l.rank),
  }));
  // The streets' lit asphalt: every street on the finer tiles, the avenues on the coarser, none on the coarsest.
  const lines = ['', ''];
  if (L >= STREET_LEVEL) {
    for (let di = Math.floor(box[0] / D + 1e-9); di < Math.ceil(box[2] / D - 1e-9); di++) {
      for (let dj = Math.floor(box[1] / D + 1e-9); dj < Math.ceil(box[3] / D - 1e-9); dj++) {
        for (const [ax, ay, bx, by, avenue] of districtStreets(world.ground, world.wet, world.district(di, dj), box, levelNear(L) > MINOR_KM)) {
          lines[avenue ? 0 : 1] += `M${r1((ax - mx) * 1000)} ${r1(-(ay - my) * 1000)}L${r1((bx - mx) * 1000)} ${r1(-(by - my) * 1000)}`;
        }
      }
    }
  }
  return { paths, count: count + (lines[0] || lines[1] ? 1 : 0), lampsBy, lines, refl };
}

// The city's world: its frame, ground, water and shores, built once (the water's raster and the shores' lamps
// when first asked).
// An island's map (src/arrival-map.js: land rings, the water bodies over them as deep; St Maarten → Panama's mainland
// coast, made by tools/make-island-map.mjs) as a city's map is read (water rings, the land cut out of them as
// islands): the sea a box round all the land, the land its islands, each wound so the land is on its left (the shore
// lamps stand on that side), the water bodies water again. A city's own map (water and islands) as it is.
export const ISLAND_SEA_PAD = 0.02;
export function cityMapOf(map, pad = ISLAND_SEA_PAD) {
  if (!map?.land?.length) return map;
  let [s, w, n, e] = [90, 180, -90, -180];
  for (const ring of map.land) for (const [la, lo] of ring) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
  [s, w, n, e] = [s - pad, w - pad, n + pad, e + pad];
  const leftHanded = (ring) => (ring.reduce((a, [y0, x0], i) => { const [y1, x1] = ring[(i + 1) % ring.length]; return a + x0 * y1 - x1 * y0; }, 0) > 0 ? ring : ring.slice().reverse());
  return { water: [[[s, w], [s, e], [n, e], [n, w]], ...(map.deep ?? [])], islands: map.land.map(leftHanded) };
}

export function cityWorld(city, map) {
  // (The sea round an island's land reaches past the city's own reach, so no lamp of it stands past the sea's box,
  // where all is dry: the review, 20 Dec.)
  map = cityMapOf(map, Math.max(ISLAND_SEA_PAD, (Math.max(city.edge ?? 50, city.edgeNorth ?? 0) + 10) / KM_LAT));
  const frame = cityFrame(city);
  const ground = cityGround(city);
  let mask = null;
  const wet = (x, y) => (mask ??= waterMask(map, frame)).wet(x, y);
  const districts = new Map();
  let shores = null;
  let reflections = null;
  // (The lamps of a list by 2.4 km square, so a tile finds its own quickly.)
  const bySquare = (list) => {
    const m = new Map();
    for (const l of list) {
      const k = `${Math.floor(l.x / DISTRICT_KM)}:${Math.floor(l.y / DISTRICT_KM)}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(l);
    }
    return m;
  };
  const inBox = (m, box) => {
    const out = [];
    for (let di = Math.floor(box[0] / DISTRICT_KM); di <= Math.floor((box[2] - 1e-9) / DISTRICT_KM); di++) {
      for (let dj = Math.floor(box[1] / DISTRICT_KM); dj <= Math.floor((box[3] - 1e-9) / DISTRICT_KM); dj++) {
        for (const l of m.get(`${di}:${dj}`) ?? []) if (l.x >= box[0] && l.x < box[2] && l.y >= box[1] && l.y < box[3]) out.push(l);
      }
    }
    return out;
  };
  // (The reflections: none without the city's reflections setting; worked out with the shores' lamps, once.)
  const reflect = city.reflections ? reflectSettings(city) : null;
  const shoresIn = (box) => {
    if (!shores) {
      const list = shoreLamps(city, map, frame, ground).filter((l) => !wet(l.x, l.y));
      // (A lamp that has a reflection is one of the promenades' brighter ones: ranked among the few kept far off
      // (REFLECT_KEEP times its rank), so it and its streak show from a few miles out, as the water's own.)
      const refl = reflect ? shoreReflections(list, wet, reflect) : [];
      for (const r of refl) r.lamp.rank = r.rank = r.rank * REFLECT_KEEP;
      shores = bySquare(list);
      reflections = bySquare(refl.map(({ lamp, ...r }) => r));
    }
    return inBox(shores, box);
  };
  const reflectionsIn = (box) => {
    if (!reflect) return [];
    shoresIn([0, 0, 0, 0]);
    return inBox(reflections, box);
  };
  return {
    city, frame, ground, wet, shoresIn, reflectionsIn, reflect,
    district: (i, j) => {
      const k = `${i}:${j}`;
      if (!districts.has(k)) districts.set(k, district(ground, i, j));
      return districts.get(k);
    },
    // The coarsest tiles with any city in them (worked out once): where to start looking a frame.
    roots: (() => {
      const T = LEVELS[0];
      const reach = Math.max(city.edge ?? 50, city.edgeNorth ?? 0) + 10;
      const out = [];
      for (let i = Math.floor(-reach / T); i <= Math.ceil(reach / T); i++) {
        for (let j = Math.floor(-reach / T); j <= Math.ceil(reach / T); j++) {
          // (Any of its districts built?)
          const n = Math.round(T / DISTRICT_KM);
          let built = false;
          for (let a = 0; a < n && !built; a++) for (let b = 0; b < n && !built; b++) built = ground.level((n * i + a + 0.5) * DISTRICT_KM, (n * j + b + 0.5) * DISTRICT_KM) > 0;
          if (built) out.push([i, j]);
        }
      }
      return out;
    })(),
  };
}

// The tiles to draw from where we are: [{ key, L, i, j, matrix, dist, opacity, buckets: [opacity], px }].
// view: { lat, lon, heading, cx, horizon, pan (px a radian across), down (px·km: d km ahead is down / d below
// the horizon), and the windows' deepest and wide (px, groundDepthShown and groundWidthShown: tiles wholly
// outside them are not drawn) }; on: how much of the lights shows.
export function cityDrawn(world, view, on) {
  const out = [];
  if (!(on > 0) || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return out;
  const h = rad(view.heading);
  const cosH = Math.cos(h), sinH = Math.sin(h);
  const pan = view.pan, down = view.down;
  // (Where we are in the city's own flat frame, the frame the arrival map's water is drawn in too.)
  const [ex, ey] = world.frame.toLocal(view.lat, view.lon);
  // (How deep below the horizon and how far either side the windows show, px: groundDepthShown's, with a margin.)
  const deepest = Number.isFinite(view.deepest) ? view.deepest + 30 : Infinity;
  const wide = Number.isFinite(view.wide) ? view.wide + 60 : Infinity;
  // (And each side on its own when the windows say: the side window looks out to the right only, so the ground
  // far out to the left is under no glass.)
  const right = Number.isFinite(view.right) ? view.right + 60 : wide;
  const left = Number.isFinite(view.left) ? view.left - 60 : -wide;
  const last = LEVELS.length - 1;
  // (How far out to the side, |X| / d: SIDE, or the view's own: the departure's, seen from the climb, out to the
  // side window's far edge, src/departure-city.js.)
  const side = Number.isFinite(view.side) ? view.side : SIDE;
  // (And how far it is seen, km: SEEN_KM, or the view's own, faded over SEEN_FADE; and how coarse its tiles may be:
  // view.span for TILE_SPAN, view.yError for Y_ERROR, the departure's coarser, seen passing below at 250 kt.)
  const seenKm = Number.isFinite(view.seen) ? view.seen : SEEN_KM;
  const visit = (L, i, j, f) => {
    const T = LEVELS[L];
    const dx = (i + 0.5) * T - ex, dy = (j + 0.5) * T - ey;
    const X = dx * cosH - dy * sinH, d = dx * sinH + dy * cosH;
    const half = T * 0.71;
    const ax = Math.abs(X);
    // (Wholly behind, out of the side or beyond the haze: nothing of it.)
    if (d + half < NEAR_MIN || ax - half > side * (d + half)) return;
    const dist = Math.sqrt(X * X + d * d);
    if (dist - half > seenKm) return;
    // (Wholly under the windows' deepest point, or out past their sides: nothing of it, nor of its children.)
    if (d > half && (down / (d + half) > deepest || ax - half > (wide * (d + half)) / pan || X - half > (right * (d + half)) / pan || X + half < (left * (d + half)) / pan)) return;
    // (Nearer than TILE_SPAN times its size: its children; over SPLIT_FADE of that, both, crossfading.)
    // (And nearer than where its matrix would put its corners more than Y_ERROR px off up and down: the ground
    // under the full view's lower half, low over the city.)
    const split = Math.max(T * (view.span ?? TILE_SPAN), Math.cbrt((down * T * T) / (2 * (view.yError ?? Y_ERROR))));
    const own = L === last ? 1 : smooth((d - split) / (split * SPLIT_FADE));
    if (own < 1) {
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) visit(L + 1, 2 * i + a, 2 * j + b, f * (1 - own));
      if (own <= 0) return;
    }
    if (d < NEAR_MIN || ax / d > side) return;
    const opacity = Math.round(f * own * on * smooth((seenKm - dist) / SEEN_FADE) * smooth((d - NEAR_MIN) / 0.3) * (1 - smooth((ax / d - side * 0.55) / (side * 0.45))) * 50) / 50;
    if (opacity > 0) out.push({ L, i, j, X, d, dist, opacity });
  };
  for (const [i, j] of world.roots) visit(0, i, j, 1);
  return out;
}
// A tile as drawn: its matrix (the projection's slope at its centre, x = cx + pan X / d, y = horizon + down / d,
// from metres east and south of the centre), its lamps' width and its buckets' opacities.
// How far below the horizon (px) the ground d km ahead is drawn: view.down / d, or over an island's map (view.drop,
// the sea's dipped horizon) hypot(view.down / d, view.drop), as src/arrival-map.js and src/valley-towns.js draw it.
export const belowAt = (view, d) => (view.drop > 0 ? Math.hypot(view.down / d, view.drop) : view.down / d);
export function tileView(t, view) {
  const h = rad(view.heading);
  const cosH = Math.cos(h), sinH = Math.sin(h);
  const { X, d } = t;
  // (Over an island's map, view.drop: the ground eased onto the sea's dipped horizon as the map's own points are,
  // src/arrival-map.js belowFor: below = hypot(down / d, drop), its slope with d at the tile's centre.)
  const below = belowAt(view, d);
  const dxdX = view.pan / d, dxdd = (-view.pan * X) / (d * d), dydd = view.drop > 0 ? -(view.down * view.down) / (d * d * d * below) : -view.down / (d * d);
  const keep = keepAt(t.dist);
  return {
    matrix: [(dxdX * cosH + dxdd * sinH) / 1000, (dydd * sinH) / 1000, -(-dxdX * sinH + dxdd * cosH) / 1000, -(dydd * cosH) / 1000, view.cx + (view.pan * X) / d, view.horizon + below],
    px: lampPx(t.dist),
    bucket: (k) => bucketOpacity(keep, k),
  };
}
export const tileKey = (t) => keyOf(t.L, t.i, t.j);

// A matrix as written: its slope to 4 figures, its place to a tenth of a px.
export const matrixText = (m) => `matrix(${m.slice(0, 4).map((v) => Number(v.toPrecision(4))).join(' ')} ${m[4].toFixed(1)} ${m[5].toFixed(1)})`;
// The most any point within reach (m) of a tile's centre moves on the glass between two matrices (px).
export const matrixMove = (a, b, reach) => Math.abs(a[4] - b[4]) + Math.abs(a[5] - b[5]) + reach * (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]));
// A tile's matrix is written again when its lamps would move by more than this (px).
export const MOVE_PX = 0.3;
// The tiles not drawn are taken out of the page, all but the SPARE_TILES drawn last (kept in it, hidden: a tile at
// the view's edge comes and goes): every tile drawn otherwise stays in the page, hidden, and climbing out over the
// city some 30 new ones a second (25,000 elements by 5,400 ft) were restyled, and copied again by the side window's
// <use> of the world, whenever a lamp moved (the shakiness report, docs/2026-12-06-shakiness-build/). A tile taken
// out is kept, nodes and all, and put back as it was when it is drawn again: still built once, never again. When
// more than SPARE_TILES wait hidden in the page, the longest unseen go until half of them are left.
export const SPARE_TILES = 200;
// And of the hidden tiles in the page only the FULL_SPARES seen last keep their lamps in it (when there are more, the
// longest unseen are emptied until half of them are left): a hidden lamp was still measured again each time the picture
// banked (docs/2026-12-23-newyork-final-cost/). An emptied tile's own group stays where it was among the others, so
// when it is drawn again its lamps are painted in the same order as ever.
export const FULL_SPARES = 20;
// A tile out of the page and not drawn for this many draws (about a minute) is forgotten, its nodes let go: it is far
// behind us. Kept for the whole flight, New York's arrival held 34,000 tiles and some 400 MB by the gate. Needed
// again after all (a go-around, a circuit), it is built again, the same.
export const FORGET_DRAWS = 3600;

// The art's bookkeeping: the group the tiles go in, and each tile's nodes once built. make: the windscreen's
// element maker (kept, for the tiles made as they are first needed).
export function cityArt(make, parent, city, map) {
  const node = make('g', { display: 'none', 'stroke-linecap': 'square', fill: 'none' }, parent);
  return { node, make, world: cityWorld(city, map), tiles: new Map(), shown: new Set(), built: 0, key: '', inPage: 0, draws: 0, pruned: 0, out: new Map(), idle: 0 };
}
// A tile's nodes, built the first time it is drawn and never again while it is remembered (FORGET_DRAWS): a group, and in it a path a bucket and
// colour that has any lamp (a tile with none is only remembered as empty).
function tileNodes(art, key, t) {
  let tile = art.tiles.get(key);
  if (tile) return tile;
  const { paths, count, lampsBy, lines, refl } = tilePaths(art.world, t.L, t.i, t.j);
  if (!count) {
    tile = { node: null, streets: [null, null], buckets: [], count: 0, lampsBy, builds: 1 };
  } else {
    const g = art.make('g', { display: 'none' }, art.node);
    // (The lit asphalt first, under the lamps: a hairline, its own width, butt ends.)
    const streets = lines.map((d) => (d ? art.make('path', { d, stroke: CITY_LIGHT.street, 'stroke-width': STREET_PX, 'stroke-linecap': 'butt', 'vector-effect': 'non-scaling-stroke' }, g) : null));
    // (The shore lamps' reflections on the water under them: for each bucket that has any, a path a piece of their
    // fade along their length (REFLECT_FADE, nodes[b x pieces + f]), their data written as the eye's direction
    // asks, drawReflections.)
    const reflNodes = Array.from({ length: RANK_BUCKETS * REFLECT_FADE.length }, (_, k) => (refl.some((l) => l.b === Math.floor(k / REFLECT_FADE.length))
      ? art.make('path', { d: '', stroke: REFLECT_COLOUR, 'stroke-width': REFLECT_PX, 'stroke-linecap': 'butt', 'vector-effect': 'non-scaling-stroke', display: 'none' }, g) : null));
    const buckets = paths.map(([sodium, white]) => [
      ...(sodium ? [art.make('path', { d: sodium, stroke: CITY_LIGHT.sodium, 'vector-effect': 'non-scaling-stroke' }, g)] : []),
      ...(white ? [art.make('path', { d: white, stroke: CITY_LIGHT.white, 'vector-effect': 'non-scaling-stroke' }, g)] : []),
    ]);
    // (A tile near enough to be drawn with every bucket whole keeps its lamps' data, for its whole paths: made
    // the first time it is, then only shown or hidden.)
    art.inPage++;
    tile = { node: g, inPage: true, seen: art.draws, streets, buckets, count, lampsBy, builds: 1, data: LEVELS[t.L] * TILE_SPAN <= WHOLE_KM ? paths : null, whole: null,
      refl: refl.length ? { lamps: refl, nodes: reflNodes, u: null, reach: Math.max(...refl.map((l) => l.s0 + l.len)), writes: 0 } : null };
  }
  art.tiles.set(key, tile);
  art.built++;
  return tile;
}
// Draw the city from where we are: worked out again only when the view has changed (a metre or so, a hundredth
// of a degree, the dark in fiftieths). h: the windscreen's set and show. Returns how many lamps show (for the
// tests and the measure).
export function drawCity(art, view, on, amount, h) {
  if (!art) return 0;
  const key = on > 0 && amount > 0 ? `${view.lat.toFixed(5)}|${view.lon.toFixed(5)}|${view.heading.toFixed(2)}|${view.down.toFixed(1)}|${(view.drop ?? 0).toFixed(1)}|${Math.round(view.deepest ?? 0)}|${Math.round(view.wide ?? 0)}|${Math.round(view.left ?? 0)}|${Math.round(view.right ?? 0)}|${on}|${amount}` : 'off';
  if (key === art.key) return art.lamps ?? 0;
  art.key = key;
  const { set, show } = h;
  const drawn = key === 'off' ? [] : cityDrawn(art.world, view, on * amount);
  const eye = drawn.length && art.world.reflect ? art.world.frame.toLocal(view.lat, view.lon) : null;
  const now = new Set();
  let lamps = 0;
  let gone = false; // a tile is hidden that wasn't: just out of view, or built and not showing yet
  if (show(art.node, drawn.length ? 1 : 0)) {
    for (const t of drawn) {
      const k = tileKey(t);
      const had = art.tiles.has(k);
      const tile = tileNodes(art, k, t);
      if (!tile.count) continue;
      const v = tileView(t, view);
      let any = false;
      // (Every bucket whole: the tile's lamps as one path a colour, not one a bucket and colour; the shapes to
      // paint are what short final pays for.)
      const whole = tile.data && tile.buckets.every((paths, b) => !paths.length || v.bucket(b) >= 1);
      if (whole && !tile.whole) {
        refill(tile);
        tile.whole = [0, 1].map((c) => {
          const d = tile.data.map((pair) => pair[c]).join('');
          return d ? art.make('path', { d, stroke: c ? CITY_LIGHT.white : CITY_LIGHT.sodium, 'vector-effect': 'non-scaling-stroke' }, tile.node) : null;
        });
      }
      if (tile.whole) {
        const o = whole ? Math.round(t.opacity * 50) / 50 : 0;
        for (const path of tile.whole) {
          if (!path) continue;
          set(path, 'display', o > 0 ? 'inline' : 'none');
          if (o > 0) set(path, 'stroke-opacity', o);
        }
        if (o > 0) { any = true; lamps += tile.lampsBy.reduce((a, n) => a + n, 0); }
      }
      tile.buckets.forEach((paths, b) => {
        if (!paths.length) return;
        const o = whole ? 0 : Math.round(t.opacity * v.bucket(b) * 50) / 50;
        if (o > 0) { any = true; lamps += tile.lampsBy[b]; }
        for (const path of paths) {
          set(path, 'display', o > 0 ? 'inline' : 'none');
          if (o > 0) set(path, 'stroke-opacity', o);
        }
      });
      if (tile.refl && drawReflections(art.world, tile, t, v, eye, whole, set)) any = true;
      tile.streets.forEach((path, a) => {
        if (!path) return;
        // (The minor streets' lit asphalt only where the view wants it: the departure's, seen passing at 250 kt, has
        // its lamps' chains and its avenues alone, the avenues brighter, view.avenues times, so its streets read.)
        const o = a && view.minor === false ? 0 : Math.round(Math.min(1, t.opacity * (a ? minorOpacity(t.dist) : avenueOpacity(t.dist) * (view.avenues ?? 1))) * 50) / 50;
        set(path, 'display', o > 0 ? 'inline' : 'none');
        if (o > 0) { any = true; set(path, 'stroke-opacity', o); }
      });
      if (!any) { if (!had) gone = true; continue; } // (built, and nothing of it shows yet: hidden with its lamps too)
      now.add(k);
      refill(tile);
      if (!tile.inPage) { art.node.append(tile.node); tile.inPage = true; art.inPage++; art.out.delete(k); }
      tile.seen = art.draws;
      set(tile.node, 'display', 'inline');
      // (Written again only when a lamp of it would move by more than MOVE_PX: far tiles a few times a second.)
      if (!tile.m || matrixMove(tile.m, v.matrix, LEVELS[t.L] * 707) > MOVE_PX) {
        tile.m = v.matrix;
        set(tile.node, 'transform', matrixText(v.matrix));
      }
      set(tile.node, 'stroke-width', v.px);
    }
  }
  for (const k of art.shown) if (!now.has(k)) { gone = true; set(art.tiles.get(k).node, 'display', 'none'); }
  if (art.inPage - now.size > SPARE_TILES) prune(art, now);
  if (gone) emptySpares(art, now);
  art.shown = now;
  art.lamps = lamps;
  art.draws++;
  art.idle = 0;
  // (In the order they went out, so the first one still remembered ends the look.)
  for (const [k, tile] of art.out) {
    if (art.draws - tile.seen <= FORGET_DRAWS) break;
    art.out.delete(k);
    art.tiles.delete(k);
  }
  return lamps;
}
// Every tile taken out of the page (their nodes kept): for a city no longer drawn at all (the departure's, gone behind
// us), so its spares don't stay in the page for the rest of the flight. The next drawCity puts back what it draws.
// Called every frame it is not drawn: after FORGET_DRAWS of them its tiles are forgotten.
export function cityOut(art) {
  if (art && !art.inPage && art.tiles.size && ++art.idle > FORGET_DRAWS) { art.tiles.clear(); art.out.clear(); }
  if (!art?.inPage) return;
  for (const [k, tile] of art.tiles) {
    if (!tile.inPage) continue;
    tile.node.remove();
    tile.inPage = false;
    art.out.set(k, tile);
    art.pruned++;
  }
  art.inPage = 0;
  art.shown = new Set();
  art.key = '';
}
// Nothing more will be drawn (the game at rest at the gate): the last picture stays, every tile not in it is let go.
export function cityRest(art) {
  if (!art) return;
  for (const [k, tile] of art.tiles) {
    if (art.shown.has(k)) continue;
    tile.node?.remove();
    art.tiles.delete(k);
  }
  art.out.clear();
  art.inPage = art.shown.size;
}
// The hidden tiles in the page, the longest unseen first.
function hiddenTiles(art, now) {
  const hidden = [];
  for (const [k, tile] of art.tiles) if (tile.inPage && !now.has(k)) { tile.key = k; hidden.push(tile); }
  return hidden.sort((a, b) => a.seen - b.seen);
}
// The hidden tiles in the page beyond SPARE_TILES / 2, the longest unseen first, taken out of it (drawCity).
function prune(art, now) {
  const hidden = hiddenTiles(art, now);
  for (const tile of hidden.slice(0, hidden.length - SPARE_TILES / 2)) {
    tile.node.remove();
    tile.inPage = false;
    art.out.set(tile.key, tile);
    art.inPage--;
    art.pruned++;
  }
}

// The lamps of the hidden tiles beyond FULL_SPARES taken out of the page (their nodes kept), and put back (refill).
function emptySpares(art, now) {
  const full = hiddenTiles(art, now).filter((tile) => !tile.kept);
  if (full.length <= FULL_SPARES) return;
  for (const tile of full.slice(0, full.length - FULL_SPARES / 2)) {
    tile.kept = [...tile.node.children];
    tile.node.replaceChildren();
  }
}
function refill(tile) {
  if (!tile.kept) return;
  tile.node.replaceChildren(...tile.kept);
  tile.kept = null;
}

// A tile's reflections this frame (src/water-life.js): shown by the eye's bearing from the tile and its distance,
// each bucket's as its lamps are; the streaks written again along the eye's direction from the tile's centre (on
// the glass, straight down from each lamp) when it has turned enough to move a streak's end by REFLECT_MOVE_PX.
// Returns whether any shows.
export function drawReflections(world, tile, t, v, eye, whole, set) {
  const r = tile.refl;
  const T = LEVELS[t.L];
  const [mx, my] = [(t.i + 0.5) * T, (t.j + 0.5) * T];
  const [dx, dy] = eye ? [eye[0] - mx, eye[1] - my] : [0, 0];
  const len = Math.hypot(dx, dy);
  const shown = len > 0 ? reflectShown(world.reflect, (Math.atan2(dx, dy) * 180) / Math.PI, t.dist) : 0;
  let any = false;
  if (shown > 0) {
    const [ux, uy] = [dx / len, dy / len];
    // (How far a streak's far end would move on the glass: the turn since it was written, times its reach, px.)
    const turned = r.u ? Math.abs(Math.atan2(r.u[0] * uy - r.u[1] * ux, r.u[0] * ux + r.u[1] * uy)) : Infinity;
    if (turned * r.reach * (Math.abs(v.matrix[0]) + Math.abs(v.matrix[2])) * 1000 > REFLECT_MOVE_PX) {
      r.u = [ux, uy];
      const d = r.nodes.map(() => '');
      const F = REFLECT_FADE.length;
      for (const l of r.lamps) {
        REFLECT_FADE.forEach(([f0, f1], f) => {
          const [a, b] = [l.s0 + l.len * f0, l.s0 + l.len * f1];
          d[l.b * F + f] += `M${r1((l.x + ux * a) * 1000)} ${r1(-(l.y + uy * a) * 1000)}L${r1((l.x + ux * b) * 1000)} ${r1(-(l.y + uy * b) * 1000)}`;
        });
      }
      r.nodes.forEach((node, k) => { if (node) set(node, 'd', d[k] || 'M0 0'); });
      r.writes++;
    }
  }
  r.nodes.forEach((node, k) => {
    if (!node) return;
    const [b, f] = [Math.floor(k / REFLECT_FADE.length), k % REFLECT_FADE.length];
    const o = Math.round(t.opacity * (whole ? 1 : v.bucket(b)) * shown * REFLECT_OPACITY * REFLECT_FADE[f][2] * 50) / 50;
    set(node, 'display', o > 0 ? 'inline' : 'none');
    if (o > 0) { any = true; set(node, 'stroke-opacity', o); }
  });
  return any;
}

// --- The city's glow and the skyline --------------------------------------------------------------------------
// The glow over the city (the sky's light pollution): GLOW half-ellipses (ten, each faint, so no step shows), flat and translucent, low over
// the horizon where the city lies, [half width, height] in units of the city's own reach (glowDrawn scales them)
// and each one's opacity: rounded and nested, so they add up to a soft haze dome brightest over the middle (not a
// fan of straight-sided wedges). Built once (windscreen-art.js), placed and scaled a frame by one transform.
export const GLOW = Object.freeze([[1.350, 0.500, 0.075], [1.228, 0.452, 0.075], [1.106, 0.404, 0.075], [0.983, 0.357, 0.075], [0.861, 0.309, 0.075], [0.739, 0.261, 0.075], [0.617, 0.213, 0.075], [0.494, 0.166, 0.075], [0.372, 0.118, 0.075], [0.250, 0.070, 0.075]]);
// Its colour: the sodium's haze in the night sky.
export const GLOW_COLOUR = '#C8784A';
// Where the glow stands: { transform, opacity } for the city's centre seen from here (view as cityDrawn's), or
// null. Its width the city's reach (grid km) seen at its distance, at least GLOW_MIN_PX; its height grows as we
// come nearer (from GLOW_PX at the edge of the haze to three times that over the city). It shows from GLOW_KM
// (whole 60 km nearer): from the deep blue at 45 NM a low warm band on the horizon ahead.
export const GLOW_PX = 60;
export const GLOW_MIN_PX = 420;
export const GLOW_KM = 160;
export function glowDrawn(city, view, on) {
  if (!(on > 0) || !Number.isFinite(view.lat)) return null;
  const [X, d] = aheadOf(view, view.heading, ...city.centre);
  const dist = Math.hypot(X, d);
  if (d < 1) return null;
  const reach = city.grid ?? 22;
  const w = Math.max(GLOW_MIN_PX, Math.min(1800, (view.pan * reach) / Math.max(d, reach * 0.6)));
  const hpx = GLOW_PX * (1 + 2 * smooth((60 - dist) / 50));
  const x = view.cx + view.pan * Math.max(-SIDE, Math.min(SIDE, X / d));
  return { transform: `translate(${x.toFixed(1)} ${view.drop > 0 ? (view.horizon + view.drop).toFixed(1) : view.horizon}) scale(${w.toFixed(1)} ${hpx.toFixed(1)})`, opacity: Math.round(on * smooth((GLOW_KM - dist) / 60) * 50) / 50 };
}
// The half-ellipses' path data (unit: half width 1 = w px, height 1 = hpx px; a hair below the horizon, under the
// ground's edge).
export const glowPaths = () => GLOW.map(([w, hgt]) => `M${-w} 0.02A${w} ${hgt} 0 0 1 ${w} 0.02Z`);

// The skyline (Remy, 26 Nov: "Big, like the prototype"): the skylines family's generic New York towers, drawn
// by the game's tower art, softened for the licence (no needle on a stepped tower, the tallest a plain tower
// with a short mast, no flat slab with two antennas: one mast; no crown lighting, no signs), tapered at its
// ends with low blocks. towers: the landmark's [x, w, h, kind] list; returns the blocks to draw and the masts
// to add ([x, w, h, at, up]).
export function softenTowers(towers) {
  const blocks = [];
  const masts = [];
  for (const [x, w, h, kind] of towers) {
    if (kind === 'spire') { blocks.push([x, w, h, 'flat']); masts.push([x, w, h, 0.5, 0.07]); }
    else if (kind === 'twin') { blocks.push([x, w, h, 'flat']); masts.push([x, w, h, 0.3, 0.05]); }
    else blocks.push([x, w, h, kind === 'stepped' ? 'stepped' : 'flat']);
  }
  return { blocks, masts };
}
// Low blocks either side of a band [from, to], falling away: [x, w, h, 'flat'] (seeded).
export function taperBlocks({ seed, from, to, low }, reach = 0.16) {
  const out = [];
  let s = (seed * 7919 + 17) >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const span = (to - from) * reach;
  for (let x = from - span; x < from - 4;) {
    const w = 7 + 10 * r();
    const k = (x + w - (from - span)) / span;
    out.push([Math.round(x), Math.round(w), Math.max(3, Math.round(low * (0.25 + 0.55 * k) * (0.6 + 0.4 * r()))), 'flat']);
    x += w + 1 + 3 * r();
  }
  for (let x = to + 2; x < to + span;) {
    const w = 7 + 10 * r();
    const k = 1 - (x - to) / span;
    out.push([Math.round(x), Math.round(w), Math.max(3, Math.round(low * (0.25 + 0.55 * k) * (0.6 + 0.4 * r()))), 'flat']);
    x += w + 1 + 3 * r();
  }
  return out;
}
// Where the skyline stands from here: { transform, dist, beaconR } or null. Its foot at its true distance in the
// approach's own depth, across by its true bearing; size times larger than true (wide and tall alike), tall:
// its height against its width, as the sketch drew it. sky: { at: [lat, lon], km: the band's width, size, tall,
// from, to (the band's x in the art) }.
export function skylineDrawn(sky, view) {
  if (!Number.isFinite(view.lat)) return null;
  const [X, d] = aheadOf(view, view.heading, ...sky.at);
  if (d < 1.5 || Math.abs(X) / d > SIDE) return null;
  const dist = Math.hypot(X, d);
  const sx = (sky.size * view.pan * sky.km) / d / (sky.to - sky.from);
  const sy = sx * sky.tall;
  const x = view.cx + (view.pan * X) / d;
  const y = view.horizon + belowAt(view, d);
  // (The obstacle lights a steady size on the glass: smaller far off, 1.6 px at 45 km to 2.4 near.)
  const px = 1.6 + 0.8 * smooth((45 - dist) / 30);
  return { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-(sky.from + sky.to) / 2} 0)`, dist, beaconR: Number((px / 2 / sx).toFixed(2)), sx };
}

// The checker's rules for a scenery file's city (src/scenery.js sceneryProblems).
const isLatLon = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
export function cityProblems(city, at) {
  if (city === undefined) return [];
  if (!city || typeof city !== 'object' || Array.isArray(city)) return [`${at} should be { "centre": [lat, lon], "dense": km, "grid": km, "edge": km, ... }`];
  const out = [];
  if (!isLatLon(city.centre)) out.push(`${at}.centre should be [lat, lon]`);
  for (const k of ['dense', 'grid', 'edge', 'edgeNorth']) if (city[k] !== undefined && !(Number.isFinite(city[k]) && city[k] > 0 && city[k] <= 120)) out.push(`${at}.${k} should be km (to 120)`);
  if (Number.isFinite(city.dense) && Number.isFinite(city.grid) && city.dense >= city.grid) out.push(`${at}.dense should be under its grid`);
  if (Number.isFinite(city.grid) && Number.isFinite(city.edge) && city.grid >= city.edge) out.push(`${at}.grid should be under its edge`);
  if (city.path !== undefined && !(Array.isArray(city.path) && city.path.length >= 2 && city.path.every(isLatLon))) out.push(`${at}.path should be 2 or more [lat, lon] points`);
  if (city.clear !== undefined && !(Array.isArray(city.clear) && city.clear.every((c) => Array.isArray(c) && c.length === 3 && isLatLon(c.slice(0, 2)) && c[2] > 0 && c[2] <= 10))) out.push(`${at}.clear should be [[lat, lon, km (to 10)], ...]`);
  const s = city.skyline;
  if (s !== undefined) {
    if (!s || typeof s !== 'object') out.push(`${at}.skyline should be an object`);
    else {
      if (!isLatLon(s.at)) out.push(`${at}.skyline.at should be [lat, lon]`);
      for (const k of ['km', 'size', 'tall']) if (!(Number.isFinite(s[k]) && s[k] > 0 && s[k] <= 10)) out.push(`${at}.skyline.${k} should be a number (to 10)`);
      for (const k of ['far', 'near']) if (!(s[k] && Number.isFinite(s[k].seed) && Number.isFinite(s[k].from) && s[k].to > s[k].from)) out.push(`${at}.skyline.${k} should be a band { seed, from, to, low, high }`);
      if (!Array.isArray(s.towers)) out.push(`${at}.skyline.towers should be [[x, w, h, kind], ...]`);
      else if (s.towers.some((t) => !Array.isArray(t) || t.length !== 4 || !['flat', 'stepped', 'spire', 'twin'].includes(t[3]))) out.push(`${at}.skyline.towers: each [x, w, h, flat | stepped | spire | twin]`);
      if (!(s.colours && typeof s.colours === 'object')) out.push(`${at}.skyline.colours should be { towerFar, towerNear, windowsWarm, windowsCool, beacon }`);
    }
  }
  out.push(...waterLifeProblems(city, at));
  for (const k of Object.keys(city)) if (!['about', 'centre', 'dense', 'grid', 'edge', 'edgeNorth', 'clear', 'path', 'skyline', 'reflections', 'boats'].includes(k)) out.push(`${at}.${k} is not a city setting`);
  return out;
}
