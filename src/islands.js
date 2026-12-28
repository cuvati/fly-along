// Tropical islands (docs/2026-11-09-scenery-families-design.md section 2, Remy's "Keep"): the family's
// own shapes, as engine data in scene1/scenery/islands.json, drawn once and moved by transform and
// opacity only, as the aurora and the towers are.
// - The ground (shapes.ground.kind 'islands'): the open sea, and now and then an island in its lagoon
//   ring (white surf on the reef, the turquoise lagoon, deeper inside, a beach, the green island, a
//   volcanic peak, palms on the shore), in the fields' rows, so they pass below as the fields do.
// - The ocean (shapes.ocean): the open sea from the air, near and far, its haze at the horizon and a
//   few islands standing on it far off (their peaks, palms on an atoll), all the way round; under a
//   clear sky (the scenery's clouds.clear: no sea of clouds) it is what the cruise looks down on.
// - The moon (shapes.moon, a shared mood layer): the full moon low over the sea, with a long broken
//   streak of light on the water below it whose glints breathe slowly in GLINT_GROUPS groups, out of
//   step, never a flash: no group may change by more than GLINT_MAX_STEP a second (glintMaxStep: the
//   formula's steepest; the data checker refuses settings over it, and the drawing follows no faster).
//   Each group also sways sideways a pixel or two over eight to twelve seconds (glintSway, streak.sway:
//   px, 0 stops it), so the water moves without anything travelling across it.
// - The sun on the sea (the shared sky detail sunSea, src/sky-details.js): the daytime twin of that
//   streak. The sun's glitter path under the sun: three nested flat bands, the same breathing,
//   swaying flecks inside them, and a small pool of pale water at its far end. Its strength follows
//   the sun's height (sunPathAmount), so at a high midday sun it isn't drawn at all.
// A leaf module: it imports only the phases; windscreen-art.js hands it the frame's geometry.
import { ARRIVAL, EN_ROUTE, LEAVING } from './phases.js';

// The family's own colours that change with the light (every set has them, mixed like the rest):
// the sea near and far, its haze at the horizon, the lagoon and its deep, the reef's surf, the beach,
// the island and its shaded side, the palms; and with a moon, the moon and its streak.
export const ISLAND_COLOUR_KEYS = Object.freeze(['seaNear', 'seaFar', 'seaHaze', 'lagoon', 'lagoonDeep', 'reef', 'beach', 'island', 'islandShade', 'palm']);
export const MOON_COLOUR_KEYS = Object.freeze(['moon', 'moonStreak']);

// --- The glints: never a flash ---------------------------------------------------------------------
export const GLINT_MAX_STEP = 0.4;
// Remy, 17 Nov, on the moon's streak: "the shimmering ... could be improved a bit". Six groups rather
// than three, their periods spread wider, so neighbouring flecks twinkle on their own instead of a
// third of the streak pulsing together.
export const GLINT_GROUPS = 6;
// The most a group's opacity can change in a second: low + (1 - low) (1 - cos) / 2 at its period.
export const glintMaxStep = (streak) => Math.max(...streak.periods.map((s) => ((1 - streak.low) * Math.PI) / s));
const R1 = (v) => Math.round(v * 10) / 10;
const R2 = (v) => Math.round(v * 100) / 100;
const frac = (x) => x - Math.floor(x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
// Each group's opacity at the systems' time t (s): between streak.low and full, breathing over its
// own period, the groups a share of a turn apart. Repeatable (by t alone). No settings: null.
export function glintLevels(streak, t) {
  if (!streak) return null;
  const time = Number(t) || 0;
  const { low, periods } = streak;
  return periods.map((s, i) => low + (1 - low) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (frac(time / s) + i / GLINT_GROUPS))));
}
export const moonGlints = (moon, t) => glintLevels(moon ? moon.streak : null, t);
// Remy, 17 Nov: "slowly make the reflections move?". Each group slides sideways by up to streak.sway
// px, back and forth over its own period (SWAY_SECONDS, spread across the groups), the groups out of
// step: the water moves, but nothing travels across it and the path itself stays where it is.
// sway 0 (or missing): nothing sways and nothing is written. Repeatable (by t alone).
export const SWAY_SECONDS = Object.freeze([8, 12]);
export const swayPeriod = (i) => SWAY_SECONDS[0] + ((SWAY_SECONDS[1] - SWAY_SECONDS[0]) * i) / Math.max(1, GLINT_GROUPS - 1);
// Written in steps of this (px): at a pixel or two over ten seconds a step can't be seen, and a group
// costs a handful of DOM writes a second rather than one every frame.
export const SWAY_STEP = 0.25;
// A group's opacity is written in steps of this, for the same reason: over a streak drawn at well
// under half opacity a fiftieth is invisible, and it turns a write every frame into a few a second.
// DON'T TAKE EITHER STEP OUT. Measured at the moonlit cruise (tests/draw-weight, writes a second):
// 133 with the old three groups and the drifting patches, 199 with six groups written every frame,
// 86 with six groups written in these steps. The steps are what pays for twice as many groups and
// still leaves a third of the writes behind; without them this change makes the night dearer.
export const GLINT_STEP = 0.02;
export const glintAt = (list, i) => Math.round(((list?.[i] ?? 1) / GLINT_STEP)) * GLINT_STEP;
export function glintSway(streak, t) {
  const sway = Number(streak?.sway) || 0;
  if (!sway) return null;
  const time = Number(t) || 0;
  return Array.from({ length: GLINT_GROUPS }, (_, i) => R2(sway * Math.sin(2 * Math.PI * (time / swayPeriod(i) + i / GLINT_GROUPS))));
}
export const swayAt = (list, i) => (list ? Math.round((list[i] ?? 0) / SWAY_STEP) * SWAY_STEP : 0);
// The glints as drawn: they follow moonGlints no faster than GLINT_MAX_STEP a second of dt, so a frame
// long after the last (a tab back from hidden) never makes them jump.
export function followGlints(shown, target, dt) {
  if (!target) return null;
  if (!shown || shown.length !== target.length) return target;
  const most = GLINT_MAX_STEP * Math.max(0, dt);
  return target.map((o, i) => shown[i] + Math.max(-most, Math.min(most, o - shown[i])));
}

// --- The sun on the sea: how much of the glitter path is drawn -------------------------------------
// The far end of a glitter path is the sun's own reflection, and it lies as far below the horizon as
// the sun is above it. In the cockpit the glareshield leaves about a hundred pixels of sea under the
// water's edge, so at a high midday sun the whole path is behind it and there is nothing to see
// (docs/2026-11-17-sun-on-sea/README.md). So the layer fades in as the sun comes down: nothing at or
// above sunSea.from (px above the horizon), full at or below sunSea.full, and not drawn at all while
// it is nothing. No settings, or no sun in the sky: 0.
export function sunPathAmount(cfg, elevation, sun) {
  if (!cfg) return 0;
  const from = Number(cfg.from) || 0;
  const full = Number(cfg.full) || 0;
  return clamp01(sun) * smooth((from - (Number(elevation) || 0)) / Math.max(1, from - full));
}

// The path starts at a point: when only its first few flecks reach over the glareshield (a sun about 20° up, in the
// cockpit's view) they read as specks on the glass, not as light on water. So it shows by how much of its length the
// windows have in sight: nothing under SUN_SIGHT[0] px of it, whole from SUN_SIGHT[1]. The full view, with more sea
// under the horizon, has it whole at the same moment. (In fiftieths: a turn writes it a few times a second.)
// (A low sun's path starts at the water's edge, its brightest part: `below`, its far end under that edge, within
// SUN_EDGE[0] px of it shows whole however little is in sight, a nose held high included; from SUN_EDGE[1] by the sight.)
// view: { below; drop: the path's far end under the horizon (px), x: across, roll (degrees), down: the picture moved down
// (px), cx, horizon }; windows: [{ x0, x1, sill }], the picture's px, the first the windscreen (its sill counted
// whatever x: the path is wide), the others only with the path's middle in them.
export const SUN_SIGHT = Object.freeze([35, 75]);
export const SUN_EDGE = Object.freeze([30, 70]);
export function sunPathInSight(windows, { below = Infinity, drop, x, roll, down, cx, horizon }) {
  const a = ((Number(roll) || 0) * Math.PI) / 180;
  const [sin, cos] = [Math.sin(a), Math.cos(a)];
  const at = [cx + (x - cx) * cos + drop * sin, horizon + down - (x - cx) * sin + drop * cos];
  let most = 1 - smooth((below - SUN_EDGE[0]) / (SUN_EDGE[1] - SUN_EDGE[0]));
  windows.forEach((w, i) => {
    // (Along the path a px of it goes down the glass by cos: how far to the sill, along it.)
    const length = cos > 0.05 ? Math.max(0, (w.sill - at[1]) / cos) : 0;
    const across = i === 0 ? 1 : smooth((at[0] - w.x0 + 60) / 60) * smooth((w.x1 + 60 - at[0]) / 60);
    most = Math.max(most, across * smooth((length - SUN_SIGHT[0]) / (SUN_SIGHT[1] - SUN_SIGHT[0])));
  });
  return Math.round(most * 50) / 50;
}

// --- Where it shows --------------------------------------------------------------------------------
// The sea's horizon dips below the true one as we climb (about 1.06' x the square root of the height in
// feet: 3.3° at FL360), px at PITCH_PX a degree.
export const seaDip = (alt, pxPerDeg = 6) => (pxPerDeg * 1.06 * Math.sqrt(Math.max(0, Number(alt) || 0))) / 60;
// The ocean from the air (shapes.ocean): coming in under us from 6,000 ft in the climb, all the cruise,
// and on the way down until the arrival's ground (its rows) has taken over, gone by 1,000 ft under the
// arrival's cloud base; never on the ground. By the altitude alone, so it never pops.
// (A flight with a city round its departure, New York → Bermuda's: the ocean from just after the lift-off, its
// land laid on it: src/departure-city.js. from: the height it comes in from, ft.)
export function oceanVisible(phase, airborne, alt, arrivalBase, from = 6000) {
  if (!airborne) return 0;
  if (phase === 'climb' || phase === 'takeoff') return smooth((alt - from) / (from >= 6000 ? 1500 : 500));
  if (EN_ROUTE.includes(phase)) return 1;
  if (ARRIVAL.includes(phase)) return smooth((alt - (arrivalBase - 1000)) / 800);
  return 0;
}
// The sea's own colour along the route (a flight's scenery `sea`, New York → Bermuda's): shelf: { colour, from,
// to } (NM to go): over the shelf near the coast the ocean is mixed `amount` of the way towards a greener grey,
// whole until `from`, gone by `to`, never a line (it changes with the distance alone, over tens of miles). The
// tint for the frame: { colour, amount }, or null.
export function oceanTint(sea, toGo) {
  const shelf = sea?.shelf;
  if (!shelf || !Number.isFinite(toGo)) return null;
  const k = shelf.amount * (1 - smooth((shelf.from - toGo) / (shelf.from - shelf.to)));
  return k > 0.004 ? { colour: shelf.colour, amount: Math.round(k * 100) / 100 } : null;
}
export function seaProblems(sea, at) {
  if (sea === undefined) return [];
  const s = sea?.shelf;
  if (!isObj(sea) || !isObj(s) || !/^#[0-9A-Fa-f]{6}$/.test(s.colour ?? '') || !inRange(s.amount, 0, 1) || !inRange(s.from, 0, 5000) || !inRange(s.to, 0, 5000) || !(s.from > s.to)) {
    return [`${at} should be { shelf: { colour, amount 0 to 1, from, to (NM to go, from the further) } }`];
  }
  return [];
}
// The family's settings for the frame (sceneParams): how much of the ocean shows and where its horizon
// is, where the moon stands (moonShift, px: at one bearing all the flight) and its glints' opacities;
// whether the arrival's ground is the sea's (the streak shows on it too).
export function islandsParams(sc, { phase, airborne, alt, moonShift, t, pxPerDeg }) {
  // (With an island's map (its land: New York → Bermuda's since stage 3's part B) the ocean stays all the arrival, on the
  // ground too, the island drawn over it: the fields' flat sea never takes over.)
  // (Leaving an island, the scenery's departureIsland, the same from the gate to the top of the climb: src/leaving-island.js.)
  const islandMap = (Boolean(sc.arrivalMap?.land?.length) && ARRIVAL.includes(phase)) || (Boolean(sc.departureIsland) && LEAVING.includes(phase));
  const ocean = sc.ocean ? (islandMap ? 1 : oceanVisible(phase, airborne, alt, sc.clouds.arrival.base, sc.departureCity ? 150 : 6000)) : 0;
  // (The sun's glitter path: the shared sky detail, over the family's ocean. Null without one.)
  const sunSea = sc.ocean ? sc.details?.sunSea ?? null : null;
  return {
    oceanVisible: ocean,
    oceanDrop: seaDip(alt, pxPerDeg),
    islandsGround: sc.ground.kind === 'islands',
    moonShiftX: moonShift,
    moonX: sc.moon ? sc.moon.x : 0,
    moonGlints: moonGlints(sc.moon, t),
    moonSway: glintSway(sc.moon ? sc.moon.streak : null, t),
    sunSea,
    sunSeaGlints: glintLevels(sunSea, t),
    sunSeaSway: glintSway(sunSea, t),
  };
}
// How much of the family's layers is drawn (layerAmounts): the ocean, the moon (by the light: its
// set's moon) and its streak (the moon, over the ocean or the islands' own sea); and by day the sun's
// glitter path, over the ocean only, by the sun's height (sunPathAmount).
export function islandsAmounts(p) {
  const moon = p.moonVisible ?? 0;
  const ocean = p.oceanVisible ?? 0;
  return {
    ocean,
    moon,
    streak: moon * Math.max(ocean, p.islandsGround ? p.fieldsVisible ?? 0 : 0),
    sunSea: ocean * sunPathAmount(p.sunSea, p.sunElevation ?? 0, p.sunVisible ?? 0) * (p.sunSeaIn ?? 1),
  };
}

// --- The art, built once ---------------------------------------------------------------------------
const pt = (x, y) => `${R1(x)} ${R1(y)}`;
// A seeded random sequence in [0, 1) (mulberry32).
function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
// A closed smooth outline through points (quadratic curves through the midpoints), to the pixel (the
// rows are drawn at under twice their size: well under a pixel off).
const ipt = (x, y) => `${Math.round(x)} ${Math.round(y)}`;
function smoothPath(list) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${ipt(...mid(list.at(-1), list[0]))}`;
  for (let i = 0; i < list.length; i++) d += `Q${ipt(...list[i])} ${ipt(...mid(list[i], list[(i + 1) % list.length]))}`;
  return `${d}Z`;
}
const poly = (list) => `M${list.map((q) => pt(...q)).join('L')}Z`;
// A palm's silhouette standing at (x, y): a curved trunk and five fronds, s its size (about 14 s tall).
export const FRONDS = Object.freeze([[-2.7, 7], [-2.1, 6], [-1.57, 4], [-1.0, 6], [-0.4, 7]]);
// (Small ones, far below: three fronds are enough.)
const FEW_FRONDS = Object.freeze([[-2.5, 7], [-1.57, 5], [-0.6, 7]]);
export function palmPath(x, y, s, lean = 0, fronds = FRONDS) {
  const tx = x + lean * 8 * s;
  const ty = y - 14 * s;
  let d = `M${pt(x - 0.6 * s, y)}Q${pt(x + lean * 2 * s, y - 7 * s)} ${pt(tx - 0.4 * s, ty)}L${pt(tx + 0.4 * s, ty)}Q${pt(x + lean * 2 * s + s, y - 7 * s)} ${pt(x + 0.6 * s, y)}Z`;
  for (const [a, len] of fronds) {
    const ex = tx + Math.cos(a) * len * s;
    const ey = ty + Math.sin(a) * len * s + 3 * s * Math.abs(Math.cos(a));
    const mx = tx + Math.cos(a) * len * s * 0.5;
    const my = ty + Math.sin(a) * len * s * 0.5 - 1.5 * s;
    d += `M${pt(tx, ty)}Q${pt(mx, my - s)} ${pt(ex, ey)}Q${pt(mx, my + 0.8 * s)} ${pt(tx, ty + 0.6 * s)}Z`;
  }
  return d;
}

// The arrival's ground of the islands: one row of the fields' frame (geo.fieldX(a, y): lateral line a
// at depth y, unit scale; geo.depth: a row's depth), each island a set of rings round one centre (the
// same wobble, scaled): the reef, the lagoon, its deep, the beach, the island, its shaded side, a peak
// in two faces, palms on the shore. Paths by colour key ('' when the row has none).
export const ISLAND_LAYERS = Object.freeze(['reef', 'lagoon', 'lagoonDeep', 'beach', 'island', 'islandShade', 'palm']);
const ISLAND_POINTS = 9;
export function islandRow(seed, settings, geo) {
  const out = Object.fromEntries(ISLAND_LAYERS.map((k) => [k, '']));
  const r = seeded(seed * 97 + 13);
  const { share, reach, size: [small, big], palms, peaks } = settings;
  const count = r() < share ? 1 + (r() < 0.3 ? 1 : 0) : 0;
  for (let i = 0; i < count; i++) {
    const ac = (r() - 0.5) * 2 * reach;
    const yc = 10 + 22 * r();
    const wa = small + (big - small) * r();
    const hy = Math.min(geo.depth * 0.7, 9 * wa);
    const wob = Array.from({ length: 4 }, () => [r() * 0.16, r() * 6.28]);
    const ring = (k, dx = 0) => {
      const list = [];
      for (let j = 0; j < ISLAND_POINTS; j++) {
        const th = (j / ISLAND_POINTS) * 2 * Math.PI;
        const m = 1 + wob.reduce((s, [amp, ph], w) => s + amp * Math.sin((w + 2) * th + ph), 0);
        const y = yc + hy * k * m * Math.sin(th);
        list.push([geo.fieldX(ac + dx + wa * k * m * Math.cos(th), y), y]);
      }
      return list;
    };
    // (Some have a wide lagoon round a small island, some a small one: an atoll or a high island.)
    const lagoon = 1.6 + 1.2 * r();
    const s = 1 / lagoon;
    out.reef += smoothPath(ring(1.06));
    out.lagoon += smoothPath(ring(1));
    out.lagoonDeep += smoothPath(ring(0.68, 0.08 * wa));
    out.beach += smoothPath(ring(1.12 * s));
    const body = ring(s);
    out.island += smoothPath(body);
    // The shaded side: the island's far right part (the light from the left).
    out.islandShade += smoothPath(ring(0.55 * s, 0.3 * wa * s));
    const [cx, cy] = [geo.fieldX(ac, yc), yc];
    const w = (geo.fieldX(ac + wa * s, yc) - cx) * 0.8;
    if (r() < peaks) {
      const h = Math.min(30, 0.25 * w + 4);
      const top = [cx - w * 0.1, cy - h];
      out.island += poly([[cx - w, cy + 1], [cx - w * 0.5, cy - h * 0.55], top, [cx + w * 0.05, cy - h * 0.2], [cx + w * 0.1, cy + 2]]);
      out.islandShade += poly([[cx + w * 0.1, cy + 2], [cx + w * 0.05, cy - h * 0.2], top, [cx + w * 0.3, cy - h * 0.7], [cx + w, cy + 1]]);
    }
    const n = Math.round(palms * (0.5 + r()));
    for (let k = 0; k < n; k++) {
      const u = r() * 2 * Math.PI;
      const near = Math.sin(u) > 0 ? 1 : 0.6;
      out.palm += palmPath(cx + Math.cos(u) * w * 1.05, cy + Math.sin(u) * hy * s * near, 0.35 + 0.2 * r(), r() - 0.5, FEW_FRONDS);
    }
  }
  return out;
}

// Islands standing on the ocean far off (shapes.ocean.horizon: [x, width, height, palms] each, px at
// the horizon, geo.horizon): a high island's two faces (a peak, height > 0), or a low atoll with its
// palms (height 0). Drawn three times a turn apart (geo.turn).
export function horizonIslands(list, geo) {
  let body = '';
  let shade = '';
  let palms = '';
  const base = geo.horizon + 1.5;
  for (const dx of [-geo.turn, 0, geo.turn]) {
    for (const [x0, w, h, n] of list) {
      const x = x0 + dx;
      if (h > 0) {
        const pts = [[0, 0], [0.14, 0.32], [0.28, 0.56], [0.38, 0.88], [0.46, 0.8], [0.52, 1], [0.6, 0.86], [0.7, 0.64], [0.84, 0.34], [1, 0]];
        body += poly(pts.map(([u, v]) => [x + u * w, base - v * h]));
        shade += poly([[x + 0.52 * w, base - h], [x + 0.6 * w, base - 0.86 * h], [x + 0.7 * w, base - 0.64 * h], [x + 0.84 * w, base - 0.34 * h], [x + w, base], [x + 0.56 * w, base], [x + 0.5 * w, base - 0.5 * h]]);
      } else {
        body += `M${pt(x, base)}Q${pt(x + 0.3 * w, base - 4)} ${pt(x + 0.6 * w, base - 3.5)}Q${pt(x + 0.85 * w, base - 2.5)} ${pt(x + w, base)}Z`;
      }
      const r = seeded(Math.round(x0) + 7);
      for (let k = 0; k < n; k++) palms += palmPath(x + w * (0.15 + 0.7 * ((k + r() * 0.6) / Math.max(1, n))), base - (h > 0 ? 1 : 3), 1.3 + 0.6 * r(), r() - 0.5, FEW_FRONDS);
    }
  }
  return { body, shade, palms };
}

// The moon's streak: broken bars on the water from the horizon towards us, wider and longer nearer,
// most near the middle, each in one of the GLINT_GROUPS groups; x about 0 (moved under the moon), y from
// the horizon (geo.horizon) down past the bottom of the view.
export function streakPaths(streak, geo) {
  const r = seeded(streak.seed);
  const groups = Array.from({ length: GLINT_GROUPS }, () => '');
  const from = geo.horizon + 1;
  let k = 0;
  for (let y = from; y < geo.horizon + 210; y += 2.4 + (y - geo.horizon) * 0.08) {
    const below = y - geo.horizon;
    const half = 3 + below * streak.spread;
    const n = 1 + Math.floor(half / 11);
    for (let i = 0; i < n; i++) {
      const u = r() + r() - 1;
      const w = 2 + r() * (3 + below * 0.2);
      groups[k % GLINT_GROUPS] += `M${pt(u * half - w / 2, y)}h${R1(w)}v${R1(0.8 + below * 0.02)}h${R1(-w)}Z`;
      k += 1 + Math.floor(r() * 2);
    }
  }
  return groups;
}

// --- The sun's glitter path on the water (sunSea) --------------------------------------------------
// The sketch round's "cinematic path" (docs/2026-11-17-sun-on-sea/, Remy on 17 Nov: "I like the
// cinematic path"), built flat: three nested bands of brighter water, the same small hard-edged bars
// as the moon's streak inside them, and a small pool of pale water at the far end. No gradient, no
// blur, no filter anywhere in it: the same vocabulary as the night, because it is the same sea.
// Everything is built once about (0, 0) — the far end of the path, under the sun — and the drawing
// slides the whole thing as the sun moves and as the sun's height puts the reflection further down
// the glass.
// px: the waves tilt a few degrees either way, which pulls the path's far end back up towards the
// water's edge (about 2.7 degrees at 6 px a degree); once the sun is lower than this the path simply
// runs from the water's edge, as it does at sunset.
export const SUN_PATH_LIFT = 16;
const SUN_PATH_RUN = 230; // px: how far down the glass the path runs from its far end
const SUN_PATH_BASE = 8; // px: half its width at that far end
// Its width along its length: a point at the sun's foot, opening out, then easing off again instead
// of running off the glass as an ever-widening cone (which reads as a road).
const sunProfile = (u) => Math.min(1, u / 0.09) * (1 - 0.42 * Math.max(0, (u - 0.5) / 0.5) ** 1.5);
const sunHalf = (cfg, y) => (SUN_PATH_BASE + y * cfg.spread) * sunProfile(y / SUN_PATH_RUN);
// How far either side of its middle the path reaches (px), every fleck of it, its sway and its bands' wander in it: what
// lies further off never shows the glitter (src/windscreen.js, an island's map's water).
export const sunPathReach = (cfg) => {
  let widest = SUN_POOL[0][0];
  for (let y = 0; y <= SUN_PATH_RUN; y += 5) widest = Math.max(widest, sunHalf(cfg, y) * 1.22);
  return Math.ceil(widest + 20 + (cfg.sway ?? 0));
};
// The three bands: the whole path, then two narrower ones inside it, each a little brighter.
export const SUN_BANDS = Object.freeze([[1, 1, 3], [0.62, 1.25, 9], [0.3, 1.5, 15]]);
// The pool of pale water where the reflection falls, at the far end: two flat lenses, one inside the
// other (rx, ry, how much of the pool's own opacity). Each sits wholly BELOW the path's far end
// (cy = ry), because the far end is the water's edge when the sun is low and a shape drawn on the
// water must never reach over it into the sky. About twice the sun's own disc across, so it reads as
// the reflection widening at the sun's foot rather than as a lens laid on the sea.
export const SUN_POOL = Object.freeze([[84, 14, 0.8], [50, 9, 1]]);
// One band's outline: its two edges wander by about a fifth of the width either way, so that nothing
// in it is a straight line. (Wider than the sketch's wander and over more steps: at the sketch's
// tenth either way, with the width growing straight down the glass, the two edges read as the
// shoulders of a road.)
function sunBand(cfg, scale, seed) {
  const r = seeded(cfg.seed + seed);
  const steps = 14;
  const right = [];
  const left = [];
  for (let i = 0; i <= steps; i++) {
    const y = (SUN_PATH_RUN * i) / steps;
    const h = sunHalf(cfg, y) * scale;
    right.push([h * (0.78 + 0.44 * r()), y]);
    left.push([-h * (0.78 + 0.44 * r()), y]);
  }
  return smoothPath([...right, ...left.reverse()]);
}
// The flecks: the same small bars as the moon's streak, scattered in depth rather than in rows,
// crowded towards the middle of the path and densest near its far end, where a real glitter path is
// brightest. GLINT_GROUPS paths, whatever the count, so they breathe and sway as the moon's do.
export function sunFleckPaths(cfg) {
  const r = seeded(cfg.seed + 1);
  const groups = Array.from({ length: GLINT_GROUPS }, () => '');
  let k = 0;
  for (let y = 1; y < SUN_PATH_RUN; y += 2 + y * 0.05) {
    const half = sunHalf(cfg, y);
    const n = Math.max(1, Math.round(((1.35 * half) / 24) * (1 - 0.5 * (y / SUN_PATH_RUN))));
    for (let i = 0; i < n; i++) {
      const u = (r() + r() + r() - 1.5) / 1.4;
      if (Math.abs(u) > 1) continue;
      const w = 1.6 + r() * (2.2 + y * 0.05);
      // (The jitter never lifts a bar above the far end, whatever the seed: at a low sun that end is
      // the water's edge, and a bar over it would be a fleck of light in the sky.)
      groups[k % GLINT_GROUPS] += `M${pt(u * half - w / 2, Math.max(0, y + (r() - 0.5) * 5))}h${R1(w)}v${R1(0.7 + y * 0.014)}h${R1(-w)}Z`;
      k += 1;
    }
  }
  return groups;
}
// The path, one copy, in a group fixed under the sun at the horizon; inside it one that the drawing
// slides (the sun's own sideways shift, the sea's dip, and how far the reflection falls below the
// water's edge). The bands and the pool never change once built; only the flecks breathe and sway.
export function sunSeaArt(make, n, parent, cfg, geo) {
  n.sunSeaReach = sunPathReach(cfg);
  n.sunSea = make('g', { transform: `translate(${R1(geo.sunX)} ${R1(geo.horizon)})`, display: 'none' }, parent);
  n.sunSeaSlide = make('g', {}, n.sunSea);
  for (const [scale, share, seed] of SUN_BANDS) {
    make('path', { d: sunBand(cfg, scale, seed), fill: cfg.colour, opacity: R2(cfg.bands * share) }, n.sunSeaSlide);
  }
  for (const [rx, ry, share] of SUN_POOL) {
    make('ellipse', { cx: 0, cy: R1(ry), rx, ry, fill: cfg.colour, opacity: R2(cfg.pool * share) }, n.sunSeaSlide);
  }
  const flecks = make('g', { 'fill-opacity': cfg.flecks }, n.sunSeaSlide);
  n.sunSeaFlecks = sunFleckPaths(cfg).map((d) => make('path', { d: d || 'M0 0', fill: cfg.colour }, flecks));
}

// The moon, three times a turn apart (it wraps behind us), low over the sea: its disc, two faint halos
// and two faint marks on its face. Built after the stars; windscreen.js slides n.moonFull with them.
export function moonArt(make, n, parent, moon, geo) {
  n.moonFull = make('g', {}, parent);
  n.moonDiscs = [];
  const y = geo.horizon - moon.height;
  const r = moon.radius;
  for (const dx of [-geo.turn, 0, geo.turn]) {
    const x = moon.x + dx;
    n.moonDiscs.push(
      make('circle', { cx: R1(x), cy: R1(y), r: R1(r * 3), 'fill-opacity': 0.06 }, n.moonFull),
      make('circle', { cx: R1(x), cy: R1(y), r: R1(r * 1.8), 'fill-opacity': 0.1 }, n.moonFull),
      make('circle', { cx: R1(x), cy: R1(y), r: R1(r) }, n.moonFull),
    );
    make('circle', { cx: R1(x - r * 0.3), cy: R1(y - r * 0.15), r: R1(r * 0.28), fill: '#000000', 'fill-opacity': 0.05 }, n.moonFull);
    make('circle', { cx: R1(x + r * 0.25), cy: R1(y + r * 0.3), r: R1(r * 0.2), fill: '#000000', 'fill-opacity': 0.05 }, n.moonFull);
  }
}
// The ocean seen from the air: its near colour, bands paler towards the horizon, the far islands, and
// the haze along the horizon; windscreen.js drops it by the sea's dip and slides the islands round.
export const OCEAN_BANDS = Object.freeze([[70, 0.35], [28, 0.65], [10, 0.9]]);
// (A flight with its own sea, the scenery's `sea` (New York → Bermuda's open sea, two hours of it with nothing
// else on it): more, finer bands, so the sea's colour goes from near to far with no step the eye catches.)
// Each band [its height from the water's edge, how far towards the far colour], 28 of them closer and closer
// towards the edge, drawn as strips that don't overlap (no layer painted over the next twenty-seven), so every step
// is a hundredth or two of the way: too small to see as a line.
export const OCEAN_BANDS_FINE = Object.freeze(Array.from({ length: 28 }, (_, i) => {
  const t = (i + 1) / 29;
  return Object.freeze([Math.round(300 * (1 - t) ** 2.4 * 10) / 10 + 1, Math.round((0.02 + 0.94 * t) * 1000) / 1000]);
}));
// (An ocean with `smooth` (St Maarten → Panama's dusk, docs/2026-12-23-panama-dusk/): the three bands' own colours in
// the same places, as one even fade: 28 strips along a curve through the three (flat 108 px under the water's edge;
// the lowest strip ends about 95 px under it, the near water the light's own from there down). Every step the same: a
// thirtieth of the way.)
export const OCEAN_BANDS_SMOOTH = Object.freeze(Array.from({ length: 28 }, (_, i) => {
  const share = (x) => (0.94 * x) / 28;
  return Object.freeze([Math.round(108 * (1 - Math.sqrt(share(i + 0.5))) * 10) / 10, Math.round(share(i + 1) * 1000) / 1000]);
}));
// The ocean's colour as it is drawn px below the water's edge: bands, the art's (n.oceanBandList); c, the light's
// colours; tint, the flight's own sea (oceanTint), or null. What stands over the sea is told from it by it
// (src/cumulus-sea.js).
export function oceanAt(bands, c, tint, px, mix) {
  const near = tint ? mix(c.seaNear, tint.colour, tint.amount) : c.seaNear;
  const far = tint ? mix(c.seaFar, tint.colour, tint.amount * 0.6) : c.seaFar;
  const band = bands.findLast(([h]) => h >= px);
  return band ? mix(near, far, band[1]) : near;
}
export function oceanArt(make, n, parent, ocean, geo) {
  n.ocean = make('g', {}, parent);
  n.oceanNear = make('rect', { x: -1500, y: geo.horizon, width: 4600, height: 1300 }, n.ocean);
  n.oceanBandList = geo.fineBands ? OCEAN_BANDS_FINE : ocean.smooth ? OCEAN_BANDS_SMOOTH : OCEAN_BANDS;
  const strips = n.oceanBandList !== OCEAN_BANDS;
  // (The fine bands as strips from the next band's height to their own, each over the water's near colour only.)
  n.oceanBands = n.oceanBandList.map(([h], i, list) => {
    const next = strips ? list[i + 1]?.[0] ?? 0 : 0;
    // (Each a pixel deeper than its strip, over the one before: no hairline of the near colour at a seam.)
    return make('rect', { x: -1500, y: geo.horizon + next, width: 4600, height: h - next + (strips ? 1 : 0) }, n.ocean);
  });
  n.oceanHaze = [make('rect', { x: -1500, y: geo.horizon - 0.5, width: 4600, height: 3, 'fill-opacity': 0.7 }, n.ocean),
    make('rect', { x: -1500, y: geo.horizon + 2.5, width: 4600, height: 3, 'fill-opacity': 0.35 }, n.ocean)];
  n.oceanIslands = make('g', {}, n.ocean);
  const { body, shade, palms } = horizonIslands(ocean.horizon ?? [], geo);
  n.oceanIsle = make('path', { d: body || 'M0 0' }, n.oceanIslands);
  n.oceanIsleShade = make('path', { d: shade || 'M0 0' }, n.oceanIslands);
  n.oceanPalms = make('path', { d: palms || 'M0 0' }, n.oceanIslands);
}
// The streak, one copy (only one moon is ever in view): its glints in GLINT_GROUPS paths and nothing
// else on the water. (Until 17 Nov three soft gradient patches also drifted down it; Remy: "i just
// dont like the kind of light halo moving", so they are gone and the shimmer itself was made finer.)
export function streakArt(make, n, parent, moon, geo) {
  n.streak = make('g', { 'fill-opacity': moon.streak.opacity }, parent);
  n.streakGlints = streakPaths(moon.streak, geo).map((d) => make('path', { d: d || 'M0 0' }, n.streak));
}
// The islands' rows (the arrival's ground), into the fields' group: one group a row, a path per colour.
export function islandRowsArt(make, n, settings, rows, geo) {
  n.islandRows = [];
  for (let i = 0; i < rows; i++) {
    const paths = islandRow(1 + i * 7, settings, geo);
    const row = make('g', {}, n.fieldRowsGroup);
    n.islandRows.push(Object.fromEntries(ISLAND_LAYERS.map((k) => [k, make('path', { d: paths[k] || 'M0 0' }, row)])));
    n.fieldRows.push(row);
  }
}
// One of the ground's near rows (windscreen.js groundNearRows: the same ground nearer, under a bank),
// for the islands' ground: the sea (the base under it) and now and then an island in its lagoon ring,
// built once into the row's group `row`, coloured with the far rows (drawIslands).
export function islandNearRowArt(make, n, row, seed, settings, geo) {
  const paths = islandRow(seed, settings, geo);
  (n.islandNearRows ??= []).push(Object.fromEntries(ISLAND_LAYERS.map((k) => [k, make('path', { d: paths[k] || 'M0 0' }, row)])));
}

// --- Drawing, each frame (by transform, opacity and colour only) -----------------------------------
// h: windscreen.js's helpers { set, show, mix, R, wrapTurn } (wrapTurn: a shift wrapped to the turn
// nearest the view).
export function drawIslands(n, p, c, amount, h) {
  const { set, show, mix, R, wrapTurn } = h;
  const at = wrapTurn(p.moonShiftX ?? p.starShift ?? 0);
  if (n.moonFull && show(n.moonFull, amount.moon)) {
    set(n.moonFull, 'transform', `translate(${R(at)} 0)`);
    for (const node of n.moonDiscs) set(node, 'fill', c.moon);
  }
  if (n.ocean && show(n.ocean, amount.ocean)) {
    set(n.ocean, 'transform', `translate(0 ${R(p.oceanDrop ?? 0)})`);
    // (Over the shelf near the coast, a flight's sea tint: oceanTint.)
    const t = p.oceanTint;
    const near = t ? mix(c.seaNear, t.colour, t.amount) : c.seaNear;
    const far = t ? mix(c.seaFar, t.colour, t.amount * 0.6) : c.seaFar;
    set(n.oceanNear, 'fill', near);
    (n.oceanBandList ?? OCEAN_BANDS).forEach(([, k], i) => set(n.oceanBands[i], 'fill', mix(near, far, k)));
    for (const node of n.oceanHaze) set(node, 'fill', c.seaHaze);
    set(n.oceanIslands, 'transform', `translate(${R(wrapTurn(p.starShift ?? 0))} 0)`);
    set(n.oceanIsle, 'fill', mix(c.island, c.seaHaze, 0.35));
    set(n.oceanIsleShade, 'fill', mix(c.islandShade, c.seaHaze, 0.3));
    set(n.oceanPalms, 'fill', mix(c.palm, c.seaHaze, 0.25));
  }
  if (n.islandRows && layerOn(amount.fields)) {
    // (The sea under the rows: its near colour, from the light, lightAt's fieldBase.)
    set(n.fieldBase, 'fill', c.fieldBase ?? c.seaNear);
    for (const row of n.islandRows) for (const k of ISLAND_LAYERS) set(row[k], 'fill', c[k]);
  }
  // (The near rows' islands, while the near rows are drawn: windscreen.js shows them.)
  if (n.islandNearRows && p.groundNear?.length) for (const row of n.islandNearRows) for (const k of ISLAND_LAYERS) set(row[k], 'fill', c[k]);
  // The sun's glitter path on the water, by day (sunSea): under the sun, sliding with it, its far end
  // as far below the water's edge as the sun is above the horizon (less the waves' own tilt, which
  // pulls it back up towards the edge). Only the slide, the flecks' breathing and their sway are
  // written; the bands and the pool were coloured once.
  if (n.sunSea && show(n.sunSea, amount.sunSea)) {
    // (The sea's whole dip, not a share of it: this layer is only ever over the ocean, and the ocean
    // is drawn at its full dip however little of it shows. Taking a share of the dip while the ocean
    // fades in through 6,000 ft would hang the path's far end a few pixels above the water's edge.)
    const below = Math.max(0, (p.sunElevation ?? 0) - SUN_PATH_LIFT);
    set(n.sunSeaSlide, 'transform', `translate(${R(p.sunShift ?? 0)} ${R((p.oceanDrop ?? 0) + below)})`);
    const levels = p.sunSeaGlints ?? [];
    const sway = p.sunSeaSway;
    n.sunSeaFlecks.forEach((node, i) => {
      set(node, 'opacity', glintAt(levels, i));
      if (sway) set(node, 'transform', `translate(${swayAt(sway, i)} 0)`);
    });
  }
  if (n.streak && show(n.streak, amount.streak)) {
    // (On the ocean at its dip; on the islands' rows at the horizon: by how much of each shows. The
    // ocean is drawn at its whole dip however little of it shows, so while no more of the rows shows
    // than of the ocean (the climb, where there are none: the ocean fading in through 6,000 ft) the
    // streak takes the whole dip, else it would hang a few pixels above the water's edge; under more
    // of the rows than of the ocean (the descent, the ocean fading out over them) it rises to the
    // horizon by the ocean's share of theirs, never a step.)
    const rows = p.islandsGround ? p.fieldsVisible ?? 0 : 0;
    const drop = (p.oceanDrop ?? 0) * (amount.ocean >= rows ? 1 : amount.ocean / rows);
    set(n.streak, 'transform', `translate(${R(at + (p.moonX ?? 0))} ${R(drop)})`);
    const glints = p.moonGlints ?? [];
    const sway = p.moonSway;
    n.streakGlints.forEach((node, i) => {
      set(node, 'fill', c.moonStreak);
      set(node, 'opacity', glintAt(glints, i));
      // (Both the breath and the sway are written in steps (GLINT_STEP, SWAY_STEP px): a group costs
      // a few writes a second, not one a frame, and neither step can be seen.)
      if (sway) set(node, 'transform', `translate(${swayAt(sway, i)} 0)`);
    });
  }
}
const layerOn = (x) => (x ?? 0) > 0.002;

// --- The rules (the data checker) ------------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;
// The islands' ground settings (shapes.ground.islands): the share of rows with an island, how far out
// they are placed (lateral lines either side), their size (lateral lines, smallest and biggest), the
// palms on each (about), the share with a volcanic peak.
export function islandsGroundProblems(g, at) {
  const s = g?.islands;
  if (!isObj(s)) return [`${at}.islands should be the islands' settings { share, reach, size, palms, peaks }`];
  const out = [];
  for (const [k, lo, hi] of [['share', 0, 1], ['reach', 1, 60], ['palms', 0, 12], ['peaks', 0, 1]]) if (!inRange(s[k], lo, hi)) out.push(`${at}.islands.${k} should be a number from ${lo} to ${hi}`);
  if (!Array.isArray(s.size) || s.size.length !== 2 || !s.size.every((v) => inRange(v, 0.2, 6)) || s.size[1] < s.size[0]) out.push(`${at}.islands.size should be [smallest, biggest], lateral lines from 0.2 to 6`);
  return out;
}
export function oceanProblems(o, at) {
  if (!isObj(o)) return [`${at} should be the ocean's settings { horizon }`];
  if (!Array.isArray(o.horizon)) return [`${at}.horizon should be a list of [x, width, height, palms]`];
  const out = [];
  if (o.smooth !== undefined && o.smooth !== true) out.push(`${at}.smooth should be true (one even fade towards the horizon), or left out`);
  o.horizon.forEach((v, i) => {
    if (!Array.isArray(v) || v.length !== 4 || !inRange(v[0], -400, 2000) || !inRange(v[1], 10, 1200) || !inRange(v[2], 0, 120) || !Number.isInteger(v[3]) || !inRange(v[3], 0, 12)) {
      out.push(`${at}.horizon[${i}] should be [x -400 to 2000, width 10 to 1200, height 0 to 120 (0: a low atoll), palms 0 to 12]`);
    }
  });
  return out;
}
export function moonProblems(m, at) {
  if (!isObj(m)) return [`${at} should be the moon's settings { x, height, radius, streak }`];
  const out = [];
  for (const [k, lo, hi] of [['x', -400, 2000], ['height', 20, 250], ['radius', 6, 60]]) if (!inRange(m[k], lo, hi)) out.push(`${at}.${k} should be a number from ${lo} to ${hi}`);
  const s = m.streak;
  if (!isObj(s) || !inRange(s.seed, 0, 1e6) || !inRange(s.spread, 0.1, 2) || !inRange(s.opacity, 0, 1) || !inRange(s.low, 0, 1)
    || !Array.isArray(s.periods) || s.periods.length !== GLINT_GROUPS || !s.periods.every((v) => inRange(v, 2, 60)) || !inRange(s.sway ?? 0, 0, MOST_SWAY)) {
    out.push(`${at}.streak should be { seed, spread 0.1 to 2, opacity 0 to 1, low 0 to 1, periods: ${GLINT_GROUPS} of 2 to 60 s, sway 0 to ${MOST_SWAY} px }`);
  } else if (glintMaxStep(s) > GLINT_MAX_STEP + 1e-12) {
    out.push(`${at}.streak: its glints can change by ${glintMaxStep(s).toFixed(3)} a second, more than ${GLINT_MAX_STEP} (a flash): longer periods or a higher low`);
  }
  return out;
}
// The most the flecks may sway sideways (px): a pixel or two is the water moving; more and the path
// itself would wander.
export const MOST_SWAY = 6;
// The sun's glitter path on the water (the shared sky detail sunSea, src/sky-details.js): where it
// fades in and out with the sun's height (from and full, px above the horizon), the shape's seed and
// how fast it opens out (spread), how strong its three parts are (bands, flecks, pool: 0 drops that
// part), how its flecks breathe (low and GLINT_GROUPS periods, held to GLINT_MAX_STEP as the moon's
// are) and sway (px), and its one colour; and (haze) the low haze under the sun with an island's map
// (src/windscreen-art.js SUN_HAZE).
export function sunSeaProblems(c, at) {
  if (!isObj(c)) return [`${at} should be the sun path's settings { from, full, seed, spread, bands, flecks, pool, low, periods, sway, colour }`];
  const out = [];
  if (!inRange(c.from, 10, 200) || !inRange(c.full, 0, 200) || !(c.full < c.from)) out.push(`${at}: from 10 to 200 px above the horizon and full 0 to 200, full below from (the lower the sun, the stronger the path)`);
  if (!inRange(c.seed, 0, 1e6) || !inRange(c.spread, 0.1, 2)) out.push(`${at}: seed 0 to 1000000, spread 0.1 to 2`);
  for (const k of ['bands', 'flecks', 'pool']) if (!inRange(c[k], 0, 0.6)) out.push(`${at}.${k} should be 0 to 0.6 (0 leaves that part out)`);
  if (!inRange(c.low, 0, 1) || !Array.isArray(c.periods) || c.periods.length !== GLINT_GROUPS || !c.periods.every((v) => inRange(v, 2, 60))) {
    out.push(`${at}: low 0 to 1 and periods: ${GLINT_GROUPS} of 2 to 60 s`);
  } else if (glintMaxStep(c) > GLINT_MAX_STEP + 1e-12) {
    out.push(`${at}: its flecks can change by ${glintMaxStep(c).toFixed(3)} a second, more than ${GLINT_MAX_STEP} (a flash): longer periods or a higher low`);
  }
  if (!inRange(c.sway ?? 0, 0, MOST_SWAY)) out.push(`${at}.sway should be 0 to ${MOST_SWAY} px (0 stops it)`);
  // (haze, optional: the low haze under the sun over an island's sea, its opacity at most; drawn with an island's map.)
  if (c.haze !== undefined && !inRange(c.haze, 0, 1)) out.push(`${at}.haze should be 0 to 1 (the low haze under the sun, with an island's map)`);
  if (!/^#[0-9A-Fa-f]{6}$/.test(c.colour ?? '')) out.push(`${at}.colour should be a colour like #FFEBC2`);
  return out;
}
