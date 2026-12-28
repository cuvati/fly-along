// The dawn sea's cumulus (New York → Bermuda, stage 2 of docs/archive/2026-12-02-newyork-bermuda-build-plan.md; the
// dawn sheet Remy approved on 3 Dec, docs/archive/2026-12-03-bermuda-dawn/, A2 and A3; his answers of 4 Dec: "Across our
// track", "Taller cumulus band"). The first flight with no cloud rug: under a clear sky (the scenery's
// clouds.clear) the open ocean below, and on it fair-weather cumulus in rows (streets) lying across our track,
// each cloud a lumpy top seen from above with a shaded side under its near edge, dark against the rising sun
// with a thin bright rim on its sun side, lit warm on that side once the sun is up; and each cloud's shadow on
// the water, away from the sun: a long streak under the low sun, shorter by the morning.
//
// WHAT IT IS. A flight's scenery file may carry `cumulus`:
//   cover     [[NM to go, share], ...]: how much of the sky has cloud along the route (0 none, 1 every street
//             and every cloud in it), straight between the points, held beyond the ends;
//   tall      [{ from, to }, ...] (NM to go): stretches drawn as a band of taller cumulus (the Gulf Stream's
//             warm water about a third of the way across: Remy's pick, a few minutes long, nothing drawn in the
//             sea itself);
//   base      the clouds' base (ft); tops: their tops (ft, [the small ones', the big ones']); tallTops: the
//             tall band's.
//
// THE STREETS. The sea ahead is cut into streets STREET_KM apart, from STREETS_FAR to STREETS_NEAR km ahead; each
// is a row drawn by one group, streaming towards us at the true ground speed from the distance to go (the scene
// model's own, windscreen.js woodsToGo: a direct-to never moves them), the same street always at the same place
// along the route: a street's number is its place, so a jump lands on the same sky and ×4 goes four times as
// fast. Whether a street has cloud, how far it is pushed off its line, how much it is turned, and its clouds
// (cells CELL_KM across it, each with a cloud or not, its size and its rank) all come from its number by a hash:
// nothing repeats and nothing is random at draw time. A street is on where its own place's cover reaches it, and
// a cloud in it where that cover reaches its rank.
//
// DRAWN IN PERSPECTIVE, BUILT IN STEPS. A street's art is worked out from where we are (each lump of each cloud a
// sphere seen at its true distance and height, the earth's curve included, so the far streets crowd down to the
// sea's dipped horizon as the sea itself does; each shadow its cloud's footprint swept away from the sun from its
// base's height to its middle's, on the water), written as path data, and then only moved: one transform a street
// (its sea-level line where it is now, scaled by how much nearer it has come). It is worked out again when it
// has come nearer by more than REBUILD_SCALE, when the height has changed by more than REBUILD_ALT, when a turn has
// slid it more than REBUILD_SLIDE px, or when the sun has moved a step (SUN_STEP): at most REBUILDS_A_FRAME
// streets a frame, the stalest first, so a turn never costs a long frame (a street that has become another, far
// off, always). Only the clouds the windscreen and the side window can see are built; a far street's small clouds
// are a lump each. Beyond the last street, out to the horizon, a band of far specks built once, slid with our
// turns.
//
// MOVED 30 TIMES A SECOND. The streets come nearer every frame (the scene model leads the distance to go and the
// height on between the flight's ten steps a second), but their transforms are written MOVES_PER_S times a second,
// evenly, in real time (the frames' own clock, p.drawClock: a 120 Hz screen and ×4 keep 30), to the hundredth of a px and the
// hundred-thousandth of a scale: steady quarter-pixel steps in the cruise, half a pixel in the climb. Every frame
// cost the graphics process about +20 points of one core redrawing the clouds' shapes, 30 a second +6 (the
// shakiness report, 4 Dec). (Until 6 Dec they moved only at the flight's steps, 1 to 2 px each, then stood still for
// five frames, and their transforms' rounding ate the small moves.)
//
// House style: flat fills, no gradient, no blur, no filter. A leaf module: windscreen-art.js makes the group
// (cumulusArt), windscreen.js asks for the frame's settings (cumulusParams) and draws (drawCumulus).
import { createFramePace } from './frame-pace.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const R1 = (v) => Math.round(v * 10) / 10;
const RAD = Math.PI / 180;
const KM_NM = 1.852;
const FT_KM = 0.0003048;

// The streets: STREETS of them STREET_KM apart, from STREETS_FAR to STREETS_NEAR km ahead.
export const STREETS = 18;
export const STREETS_NEAR = 8;
export const STREET_KM = 8;
export const STREETS_FAR = STREETS_NEAR + STREETS * STREET_KM;
// A street's cells across (km): each has a cloud or not.
export const CELL_KM = 3;
// How far a street is pushed off its line (km, either way) and how much it is turned (km ahead a km across).
export const STREET_JITTER = 2;
export const STREET_TURN = 0.016;
// The earth's radius (km): the far streets lie lower by its curve, towards the sea's dipped horizon.
export const EARTH_KM = 6371;
// The streets' moves a second (above).
export const MOVES_PER_S = 30;
// A street's art is worked out again past these: its scale (nearer by 3.5 %), the height (3 %), a slide (px).
export const REBUILD_SCALE = 0.035;
export const REBUILD_ALT = 0.03;
export const REBUILD_SLIDE = 260;
// A slide that moves this far in one frame (px: half the windows' reach left of the glass, SEEN_X) is a leap, not a
// turn: back from a hidden tab or a jump, or a turn through 180° from the rows' own ahead (they wrap). Every street is
// worked out again at once, as on its first frame: built only where the windows saw from the old slide, worked out
// again a few a frame, a side of the glass would show part-empty streets filling in.
export const SLIDE_LEAP = 230;
// The sun's step for the shadows and the rims: its height in half degrees, its bearing in two degrees.
export const SUN_STEP = Object.freeze([0.5, 2]);
export const REBUILDS_A_FRAME = 3;
// The clouds show from these heights (ft): coming in over the climb, going on the way down.
export const CUMULUS_ALT = Object.freeze([10000, 14000]);
// The windows' reach (px across, world; and below the horizon): built only where the windscreen or the side
// window can see, with a margin.
export const SEEN_X = Object.freeze([-460, 2620]);
export const SEEN_BELOW = 360;
// A street fades in over the first FADE_IN of its way in, and out over its last (from FADE_OUT on), before it is put
// back far off: so the nearest never leaves the glass in one frame (in the climb and the descent it is in view).
export const FADE_IN = 0.1;
export const FADE_OUT = 0.97;
export const streetFade = (approach) => smooth(approach / FADE_IN) * (1 - smooth((approach - FADE_OUT) / (1 - FADE_OUT)));
// The shadows: their longest (km: a streak, not the tens of km a sun a degree or two up really throws) and how
// dark (opacity at a sun well up, near).
export const SHADOW_MOST_KM = 6;
export const SHADOW_OPACITY = 0.32;
// A shadow's depth on the glass, at least this share of its width (Remy's "wider shadows", 7 Dec).
export const SHADOW_DEPTH = 0.3;
// A shadow is never worked out nearer than this share of its cloud's distance, and no part of it grows past this many
// times its foot under the cloud (streetArt).
export const SHADOW_NEAREST = 0.5;
export const SHADOW_GROW = 2;
// The light on a cloud (streetArt): its lit share at most LIT_MOST of a heap's size (a shaded side always shows), and
// coming in between LIT_PX px across (a smaller cloud is its shade: the sunrise's far clouds no bright specks).
export const LIT_MOST = 0.9;
export const LIT_PX = Object.freeze([5, 22]);
// How much more the light comes from above on a heap than on a ball (its dome about half as tall as it is wide).
export const DOME_UP = 2;
// Around this many px across a cloud goes from its three biggest heaps to all its heaps (smoothly, from 0.6 to 1.4
// times it: see streetArt's form).
export const SIMPLE_PX = 16;
// The far specks' band, out to the horizon beyond the last street: how many, over one turn.
export const SPECKS = 520;
// The paths of a street, in drawing order: the shadows on the water, the bright rim on the sun's side, the clouds'
// sunlit domes (their tops' heaps and their sides'), and over them the same in shade, moved away from the sun so the
// light shows along each cloud's sun side. (Until 7 Dec the side was a path of its own under the light, unlit, in a
// hazier colour: with the light it read as a halo round a disc, or a pebble (the picture critic, 7 Dec).)
// The underside ('under'; Remy, 22 Dec 2026, docs/2026-12-22-cumulus-underside/): a third, darker tone along each
// cloud's lower outline, thicker away from the sun, where the sea's dark light is all that reaches it; drawn between
// the light and the shade.
export const STREET_PATHS = Object.freeze(['shadow', 'rim', 'lit', 'under', 'shade']);
// The under tone (streetArt): a base heap's shade shrunk by this share towards its top, a little towards the sun (so
// the crescent of under tone left below is at most UNDER_BAND of its height deep); and how far towards the sea's dark
// light its colour goes, near and in full shade's light (streetColours).
export const UNDER_BAND = 0.2;
export const UNDER_AWAY = 0.35;
// (The heaps that reach the base: their bottom within this share of their own height of the lowest.)
export const UNDER_REACH = 0.6;
export const UNDER_DARK = 0.38;
// A cloud's body is at least this much lighter (L*, 0 to 100) than the sea drawn behind it (streetColours' behind). Before
// the sun is up its shade came out as dark as the water the dawn already lights, or darker, over New York's paler shelf
// above all: with no lit side and no shadow yet, the clouds, the far ones first, read as dark ovals on the water.
export const BODY_OVER_SEA = 4;
// (Where the sea behind a cloud is looked for: past its middle, about this high, km.)
export const BODY_KM = 1.2;
// (Looked for only while the sun is lower than this, degrees: on New York → Bermuda every body is that much lighter on its
// own from half a degree under the horizon.)
export const BODY_SUN_UP = 2;
// The haze: the share of a cloud's colour lost at z km.
export const hazeAt = (z) => 0.6 * (1 - Math.exp(-z / 160));

// A repeatable number in [0, 1) from two integers and a salt.
export function hash(a, b, salt = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 1013904223)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822519) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// A seeded sequence in [0, 1) (mulberry32).
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// The cover at toGo NM to go (0 to 1): straight between the points, held beyond the ends.
export function coverAt(list, toGo) {
  if (!Array.isArray(list) || !list.length) return 0;
  const pts = [...list].sort((a, b) => b[0] - a[0]);
  if (toGo >= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x0, y0] = pts[i - 1];
    if (toGo >= x1) return y0 + ((y1 - y0) * (x0 - toGo)) / (x0 - x1);
  }
  return pts.at(-1)[1];
}
// Whether a place (NM to go) is in a tall band.
export const tallAt = (tall, toGo) => (tall ?? []).some((b) => toGo <= b.from && toGo >= b.to);

// The streets at toGoKm km to go: [{ slot, street (its number), approach (0 far, 1 near), z (km to its line before
// its own push) }], far first. A slot is one row of art; as it passes under us it comes back far off as the next
// street (the number of a street is fixed by its place: toGoKm - z = STREET_KM x street - STREETS_FAR).
export function streetsAt(toGoKm) {
  const span = STREETS_FAR - STREETS_NEAR;
  const phase = Number.isFinite(toGoKm) ? -toGoKm / span : 0;
  const out = [];
  for (let i = 0; i < STREETS; i++) {
    const u = phase + i / STREETS;
    const f = u - Math.floor(u);
    out.push({ slot: i, street: i - STREETS * Math.floor(u), approach: f, z: STREETS_FAR - span * f });
  }
  return out.sort((a, b) => b.z - a.z);
}
// A street's own (n its number; at toGoKm km to go it is z km ahead): whether it has cloud (on), its push off its
// line (km), its turn (km ahead a km across), its place (NM to go), its cover and whether it is in a tall band.
export function streetOf(cfg, n, toGoKm, z) {
  const place = (toGoKm - z) / KM_NM;
  const cover = coverAt(cfg.cover, place);
  return {
    n, place, cover,
    on: cover > 0 && hash(n, 1, 11) < Math.min(1, 0.2 + 1.2 * cover),
    push: (hash(n, 2, 11) - 0.5) * 2 * STREET_JITTER,
    turn: (hash(n, 3, 11) - 0.5) * 2 * STREET_TURN,
    tall: tallAt(cfg.tall, place),
  };
}

// Near the arrival (a flight's cumulus.low: { from: NM to go, tops: [ft, ft], alt: [ft, ft] }, New York → Bermuda's
// since stage 3's part B: "a few cumulus over and round the island, none blocking the final"): the streets whose place
// is within `from` NM of the arrival have lower tops (low.tops, small fair-weather cumulus over the island), and within
// it they show down to a lower height (low.alt: gone below its first, whole above its second, instead of
// CUMULUS_ALT's), so they are there for the first sight of the island and gone before the final. (A street's tops by
// its own place, which never changes: nothing pops; the heights change at `from`, where the flight is far above both.)
const lowHere = (cfg, toGo) => Boolean(cfg.low) && Number(toGo) < cfg.low.from;

// The settings for the frame (windscreen.js sceneParams): how much shows (by the height, in the air only), where
// along the route (km to go), how high (km), how far our turns have slid the rows (px), the sun (its bearing from
// the nose, degrees, left negative; its height above the true horizon, degrees; how much it shows) and the cover
// far ahead (the specks'). null without cumulus.
// (The sun is the picture's as drawn, read at the drawing: p.sunShift, p.sunElevation, p.sunVisible.)
export function cumulusParams(cfg, { airborne, alt, toGo, slide }) {
  if (!cfg) return null;
  const [lo, hi] = lowHere(cfg, toGo) ? cfg.low.alt : CUMULUS_ALT;
  const amount = airborne ? Math.round(smooth((alt - lo) / (hi - lo)) * 50) / 50 : 0;
  if (!(amount > 0)) return { amount: 0 };
  const toGoKm = Math.max(0, Number(toGo) || 0) * KM_NM;
  return {
    amount, toGoKm, altKm: Math.max(0.5, alt * FT_KM), slide: Number(slide) || 0,
    far: coverAt(cfg.cover, Math.max(0, toGoKm / KM_NM - 110)),
  };
}
// The sun as the picture draws it (p: the frame's settings; geo: the art's): its bearing from the nose (degrees,
// left negative), its height above the true horizon (degrees) and how much of it shows.
export const pictureSun = (p, geo) => ({
  rel: (geo.sunX + (Number(p.sunShift) || 0) - geo.cx) / (geo.pxRad * RAD),
  up: (Number(p.sunElevation) || 0) / (geo.pyRad * RAD),
  on: clamp01(p.sunVisible ?? 0),
});

// --- One street's art ----------------------------------------------------------------------------------------
// g: the moment's geometry { altKm, slide, cx, horizon, pxRad, pyRad, sun: { rel (from the row's own ahead), up,
// on } }. A point X km across, d km ahead and h km up seen from the eye: px across from straight ahead, px below
// the horizon (the earth's curve included).
const below = (g, d, h) => g.pyRad * ((g.altKm - h) / d + d / (2 * EARTH_KM));
const across = (g, X, d) => (g.pxRad * X) / d;
// The street's sea-level line z km ahead, px below the horizon.
export const lineBelow = (g, z) => below(g, z, 0);
// The clouds of a street in the cells across from X0 to X1 (km): { X, d (its push ahead off the line, km), w (km),
// base, top (km), rank, seed }.
export function streetClouds(cfg, st, X0, X1) {
  const out = [];
  const base = (cfg.base ?? 2000) * FT_KM;
  const tops = (st.tall ? cfg.tallTops : lowHere(cfg, st.place) ? cfg.low.tops : cfg.tops) ?? [4500, 8000];
  for (let k = Math.floor(X0 / CELL_KM); k <= Math.ceil(X1 / CELL_KM); k++) {
    const r = seeded(Math.floor(hash(st.n, k, 29) * 4294967296));
    const X = (k + r()) * CELL_KM;
    // (Groups and gaps along the street: a slow swell in how likely a cell is to have a cloud.)
    const clump = 0.5 + 0.5 * Math.sin(X * 0.11 + st.n * 1.7) * Math.sin(X * 0.037 - st.n * 0.9 + 2);
    const chance = 0.25 + 0.8 * clump;
    const roll = r();
    if (roll > chance) continue;
    const big = r();
    const w = (st.tall ? 1.7 : 1) * (0.5 + big ** 4 * 3.5 + r() * 0.7);
    // (Fair-weather cumulus are three or four times as wide as they are tall; the tall band's bigger, about as tall as they are wide.
    // Never under the small ones' tops, never over the big ones'.)
    const tall = w * (st.tall ? 0.8 + 0.3 * r() : 0.22 + 0.18 * r());
    const top = Math.min(tops[1] * FT_KM, Math.max(tops[0] * FT_KM, base + tall));
    out.push({ X, d: X * st.turn + (r() - 0.5) * 1.2, w, base: base * (0.9 + 0.2 * r()), top: Math.max(base + 0.3, top), rank: roll / chance, seed: Math.floor(r() * 1e9) });
  }
  return out;
}

// The convex hull of points (Andrew's monotone chain), in order round it.
function hull(points) {
  const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); }
  const upper = [];
  for (const p of pts.slice().reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
const ell = (x, y, rx, ry) => `M${R1(x - rx)} ${R1(y)}a${R1(rx)} ${R1(ry)} 0 1 0 ${R1(2 * rx)} 0a${R1(rx)} ${R1(ry)} 0 1 0 ${R1(-2 * rx)} 0Z`;

// A street's path data seen from the moment g at z km (its line's distance, its push included): { d: { shadow,
// rim, lit, under, shade }, count (the clouds drawn) }. Its origin is the street's sea-level line at z, straight
// ahead of the slide g.slide (x from cx + slide, y from the line).
// (pick: which of its clouds to draw, for the tests: all of them by default.)
export function streetArt(cfg, st, z, g, pick = null) {
  const d = { shadow: '', rim: '', lit: '', under: '', shade: '' };
  if (!st.on || z < 2) return { d, count: 0 };
  const y0 = lineBelow(g, z);
  // (Where the windows see, km across at this distance.)
  const left = SEEN_X[0] - g.cx - g.slide;
  const right = SEEN_X[1] - g.cx - g.slide;
  const clouds = streetClouds(cfg, st, (left * z) / g.pxRad, (right * z) / g.pxRad);
  // The sun as the clouds see it, and the way away from it on the water (across and ahead, a km of height: the
  // shadows').
  const { rel, up, on } = g.sun;
  const tanUp = Math.tan(Math.max(0.2, up) * RAD);
  const awayX = -Math.sin(rel * RAD);
  const awayD = -Math.cos(rel * RAD);
  // (Once the sun shows over the sea's horizon up here: the dawn sheet's A2 had the low sun's long shadows.)
  // (Since 7 Dec none while it sits on the horizon, as their colour fades out there: Remy's s1.)
  const shadows = on > 0 && up > -4;
  // The sun as a direction (km across, ahead, up: Remy's b2 of 7 Dec, docs/2026-12-07-bermuda-clouds/), for the
  // light on each cloud: where on the glass a step towards the sun goes from it, and how much of it we see lit.
  const upL = Math.max(-1, up) * RAD;
  const L = [Math.sin(rel * RAD) * Math.cos(upL), Math.cos(rel * RAD) * Math.cos(upL), Math.sin(upL)];
  const sunIn = on > 0 ? smooth((up + 6) / 3) : 0;
  // Under a low sun (his s1): the shadow a little shorter (to three quarters on the horizon) and pulled in towards
  // its cloud; above 10° as it was. (Its colour fades too: streetColours.)
  const lowKeep = 0.75 + 0.25 * smooth(up / 10);
  const nearKeep = 0.45 + 0.55 * smooth(up / 10);
  let count = 0;
  for (const c of clouds) {
    // (The cover reaches its rank: a street thins out cloud by cloud as its cover falls.)
    if (c.rank > Math.min(1, st.cover * 1.3) || (pick && !pick(c))) continue;
    const dc = z + c.d;
    if (dc < 2) continue;
    const cx = across(g, c.X, dc);
    const wPx = (g.pxRad * c.w) / dc;
    if (wPx < 1.2 || cx + wPx < left || cx - wPx > right) continue;
    const cyTop = below(g, dc, c.top) - y0;
    if (cyTop + y0 > SEEN_BELOW) continue;
    count++;
    // (Each part of the cloud draws from its own seeded sequence, and how many heaps it has comes from its size in km,
    // never from its size on the glass: so a cloud keeps its shape as it comes nearer and is worked out again.)
    const rT = seeded(c.seed ^ 0x5bd1e995);
    const rL = seeded(c.seed ^ 0x27d4eb2f);
    const rS = seeded(c.seed ^ 0x165667b1);
    const rW = seeded(c.seed ^ 0x2545f491);
    // How far along its way from a speck to a heaped cloud it is drawn, by its size on the glass: every form below
    // changes smoothly with it, never in one rebuild (form: its heaps beyond the three biggest, its side, its crescent;
    // speck: its second and third heaps; its shadow and its rim come in the same way).
    const form = smooth((wPx - SIMPLE_PX * 0.6) / (SIMPLE_PX * 0.8));
    const speck = smooth((wPx - 3) / 5);
    // The shadow on the water: apart from the cloud by the height it floats at, away from the sun (no more than a
    // cloud's width and a half off, where it still reads as this cloud's), stretched away from it by what its body's
    // height casts (a share, held to SHADOW_MOST_KM); a few points each seen at their own distance, a wobble of its
    // own so no two are the same ellipse. It grows in from a speck's size, never at once.
    const shadowIn = smooth((wPx - 4) / 8);
    if (shadows && shadowIn > 0.02) {
      const a = Math.min(c.base / tanUp, c.w * 1.5) * nearKeep;
      const b = a + Math.min(SHADOW_MOST_KM, ((c.top - c.base) / tanUp) * 0.15 + c.w * 0.6) * lowKeep;
      // (The ends' and the middle's middles on the water, and the footprint's size there, on the glass; the streak no
      // longer than a few of its cloud's widths, so out at the side the wide view never draws it as a long line. Its
      // depth on the glass at least a share of its width: seen this flat, a true footprint is a pencil stroke, much
      // narrower than its cloud (the round-2 critic; Remy's "wider shadows").)
      // (Never seen nearer than half its cloud's distance: a shadow thrown towards us from a cloud on the nearest
      // street would otherwise be worked out a km or so ahead, thousands of px across and down.)
      const end = (k, size) => {
        const X = c.X + awayX * k;
        const dd = Math.max(1, dc * SHADOW_NEAREST, dc + awayD * k);
        const rx = (g.pxRad * c.w * size * shadowIn) / dd;
        return [across(g, X, dd), lineBelow(g, dd) - y0, rx, Math.max(rx * SHADOW_DEPTH, (g.pyRad * c.w * size * shadowIn * ((g.altKm / dd) + 0.02)) / dd)];
      };
      // (And no part of it far beyond its cloud's scale: each part no bigger than SHADOW_GROW times its foot, its far
      // end no further than `most` from its nearer end. Without them the nearest street's shadows, under a sun ahead,
      // grew to a wedge from the sea up the whole sky (the picture critic, 12 Dec).)
      const foot = end(0, 0.42);
      const most = wPx * 2.2 * lowKeep;
      const held = ([x, y, rx, ry], from) => {
        const len = from ? Math.hypot(x - from[0], y - from[1]) : 0;
        const k = len > most ? most / len : 1;
        return [from ? from[0] + (x - from[0]) * k : x, from ? from[1] + (y - from[1]) * k : y, Math.min(rx, foot[2] * SHADOW_GROW), Math.min(ry, foot[3] * SHADOW_GROW)];
      };
      const p0 = held(end(a, 0.52), null);
      const p1 = held(end(b, 0.4 + 0.12 * rW()), p0);
      const pm = [(p0[0] + p1[0]) / 2 + (rW() - 0.5) * p0[2] * 0.4, (p0[1] + p1[1]) / 2, p0[2] * (0.8 + 0.3 * rW()), p0[3] * (0.8 + 0.3 * rW())];
      // (One shape, from a foot on the water right under the cloud out to the shadow (his s2): so it reads as its
      // cloud's, never a loose dash beside it. Seen from low down the sea under a cloud shows between them, as it
      // does: a foot drawn up to the cloud's base read as a pedestal under it (the critic, round 2). Each part round,
      // with as many points at every size, so its outline never steps as it grows.)
      const pts = [];
      for (const [x, y, rx, ry] of [foot, p0, pm, p1]) {
        const n = 14;
        for (let i = 0; i < n; i++) pts.push([x + Math.cos((i * 2 * Math.PI) / n) * rx, y + Math.sin((i * 2 * Math.PI) / n) * ry]);
      }
      d.shadow += `M${hull(pts).map(([x, y]) => `${R1(x)} ${R1(y)}`).join('L')}Z`;
    }
    // How steeply we look down on it: the more, the more of its heaps' domes we see; seen this far off, from this
    // high, they are shallow (a heap's dome is wider than it is tall).
    const steep = Math.min(1, ((g.altKm - c.top) / dc) * 3);
    const flat = 0.42 + 0.3 * steep;
    // The cloud's top: its heaps, domes inside its footprint, a turret or two standing up (higher, bigger); each seen
    // from here as a shallow dome (pxRad across, pyRad up: the glass's own scales). Its heaps are always the same ones
    // (by its size in km); far off its three biggest grow to cover what the others would, the others shrinking away,
    // and a speck is its biggest alone: so its outline keeps its size as it comes nearer.
    const turrets = Array.from({ length: 1 + Math.floor(rT() * (st.tall ? 3 : 2)) }, () => [(rT() - 0.5) * 0.6, (rT() - 0.5) * 0.5, 0.7 + 0.6 * rT()]);
    const heaps = Math.max(3, Math.min(10, Math.round(2 + c.w * 2.8)));
    const tops = [];
    const sides = [];
    const dome = (u, v, rr, h) => {
      const X = c.X + u * c.w;
      const dd = dc + v * c.w * 0.8;
      return [across(g, X, dd), below(g, dd, h) - y0, (g.pxRad * rr) / dd, ((g.pyRad * rr) / dd) * flat];
    };
    const all = [];
    for (let i = 0; i < 48 && all.length < heaps; i++) {
      const u = rL() - 0.5;
      const v = rL() - 0.5;
      const size = rL();
      if (u * u + v * v > 0.22) continue;
      let lift = 0;
      for (const [tu, tv, tk] of turrets) lift = Math.max(lift, tk * Math.exp(-(((u - tu) / 0.16) ** 2 + ((v - tv) / 0.2) ** 2)));
      const rr = c.w * (0.09 + 0.13 * size ** 1.5) * (1 + 0.4 * lift);
      const h = Math.max(c.base + (c.top - c.base) * 0.45, c.top - (1 - Math.min(1, lift)) * (u * u + v * v) * (c.top - c.base) * 1.6 - rr * 0.3);
      all.push({ u, v, rr, h });
    }
    // (The three biggest, in order; the rest by their share of the cloud.)
    const order = all.map((x, i) => i).sort((i, j) => all[j].rr - all[i].rr);
    order.forEach((i, rank) => {
      const { u, v, rr, h } = all[i];
      const k = rank === 0 ? 1 + 0.9 * (1 - speck) + 0.35 * (1 - form) : rank < 3 ? speck * (1 + 0.35 * (1 - form)) : form;
      if (k <= 0.02) return;
      const t = dome(u * (rank === 0 ? form : 1), v * (rank === 0 ? form : 1), rr * k, h);
      if (t[2] > 0.7) tops.push(t);
    });
    // Its side, seen from above at a slant: a wall of heaps the whole width of its near edge, from its domed top
    // down to its flat base, a heap every two thirds of its own size, so the wall bulges rather than stacks. Its
    // columns and heaps by its size in km too; growing in from a small cloud's size.
    const sideIn = smooth((wPx - 7) / 22);
    const cols = Math.max(3, Math.min(5, Math.round(1.4 + c.w * 0.9)));
    for (let i = 0; i < cols; i++) {
      const u = (i + 0.5) / cols - 0.5;
      const edge = Math.sqrt(Math.max(0, 1 - (2 * u) ** 2));
      const rr = (c.w / cols) * (1.05 + 0.3 * rS()) * (0.7 + 0.4 * edge);
      const X = c.X + u * c.w * 0.92;
      const dd = dc - c.w * 0.36 * edge;
      const hTop = c.base + (c.top - c.base) * (0.55 + 0.35 * edge) - rr * 0.5;
      const steps = Math.max(1, Math.min(2, Math.ceil((hTop - c.base) / (rr * 1.1))));
      for (let k = 0; k <= steps; k++) {
        const hs = Math.max(c.base + rr * 0.45, hTop - ((hTop - c.base) * k) / steps);
        const grow = (1 + 0.14 * Math.sin(k * 1.9 + i * 2.3 + (c.seed % 7))) * sideIn;
        const jig = (rS() - 0.5) * 0.4 * ((g.pxRad * rr) / dd);
        if ((g.pxRad * rr * grow) / dd > 1) sides.push([across(g, X, dd) + jig, below(g, dd, hs) - y0, ((g.pxRad * rr) / dd) * grow, ((g.pyRad * rr) / dd) * 0.8 * grow]);
      }
    }
    tops.sort((p, q) => p[1] - q[1]);
    sides.sort((p, q) => p[1] - q[1]);
    // The light on it, from the real sun (Remy's b2 of 7 Dec, docs/2026-12-07-bermuda-clouds/): the way towards the
    // sun on the glass at this cloud (a step from its top towards the sun in 3D, seen from here), and how much of a
    // ball we see lit, (1 + cos) / 2 of the angle at the cloud between us and the sun: a thin edge while we look into
    // the sun, more as it comes round behind us. Every heap's lit dome goes under every heap's shaded dome, those
    // all moved the same share of their size away from the sun: so the light shows only along the whole cloud's
    // outline on the sun's side (one lit side, one shaded body, not a highlight on every heap); and under the lit
    // domes a thin rim of brighter light, the low sun's silver edge, gone as the sun comes round behind us. All come
    // in with the cloud's size: a far cloud is its shade with at most a thin lit edge, never a bright speck.
    const hMid = (c.base + c.top) / 2;
    const V = [-c.X, -dc, g.altKm - hMid];
    const seenLit = (1 + (V[0] * L[0] + V[1] * L[1] + V[2] * L[2]) / (Math.hypot(V[0], V[1], V[2]) || 1)) / 2;
    const step = dc * 0.05;
    const tx = across(g, c.X + L[0] * step, dc + L[1] * step) - cx;
    const ty = below(g, dc + L[1] * step, c.top + L[2] * step) - below(g, dc, c.top);
    // (The way in each heap's own round shape, its dome's flattening on the glass taken out; and its upward part
    // DOME_UP times stronger, as a heap is a dome flatter than a ball: the light on its top and its sun side, never
    // along the lower edges of its front heaps, where it read as fish scales (the round-2 critic).)
    const flatK = (g.pyRad * flat) / g.pxRad;
    const unit = (x, y) => { const n = Math.hypot(x, y) || 1; return [x / n, y / n]; };
    const [ux, uy] = unit(tx, (ty / flatK) * (ty < 0 ? DOME_UP : 1));
    // (Its side's heaps, rounder than the top's domes, take the sun's own way.)
    const [sx, sy] = unit(tx, ty / flatK);
    // (How much: the share we see lit, a thin edge at least; less with the sun on the horizon, where it only grazes
    // the tops; and coming in with the cloud's size.)
    const lit = Math.min(LIT_MOST, Math.max(0.1, 1.7 * seenLit)) * sunIn * (0.35 + 0.65 * smooth((up + 2) / 8)) * smooth((wPx - LIT_PX[0]) / (LIT_PX[1] - LIT_PX[0]));
    const rimIn = smooth((wPx - 10) / 16) * (1 - smooth((seenLit - 0.3) / 0.4));
    // (Each heap's share of it by where it stands in the whole cloud, its side's heaps and its top's: whole on the
    // sun's side, none on the far side; so the heaps away from the sun take no light and no rim of their own, and
    // the cloud is one body lit on one side, never a crescent on every heap (the critic, round 1). Its side is part
    // of that one body, in its shade and its light.)
    // (Measured from the cloud's own middle on the glass, never from its heaps' mean, which would move as a heap
    // comes in with the size.)
    const body = sides.map((e) => [...e, sx, sy]).concat(tops.map((e) => [...e, ux, uy]));
    const [mx, my] = [cx, below(g, dc, hMid) - y0];
    const half = Math.max(1, wPx / 2);
    // (Every heap's shaded ellipse, kept for the under tone below.)
    const wall = [];
    for (const [x, y, rx, ry, ux, uy] of body) {
      const f = ((x - mx) * sx + ((y - my) / flatK) * sy) / half;
      const rimShare = smooth(f / 0.6);
      const rim = Math.min(1.6, 0.5 + rx * 0.08) * rimIn * rimShare;
      if (rim > 0.05) d.rim += ell(x + ux * rim, y + (uy * rim * ry) / rx, rx, ry);
      // (Every heap keeps its lit dome while the cloud has light, so a cloud's shapes stay the same heaps as it comes
      // nearer; a heap away from the sun has its shaded dome right over it, whole.)
      const l = lit * smooth((f + 0.7) / 0.9);
      const thin = 1 - 0.03 * rimIn * rimShare;
      const s = lit * rx > 0.05 ? [x - ux * rx * l, y - uy * ry * l, rx * thin, ry * thin] : [x, y, rx, ry];
      if (lit * rx > 0.05) d.lit += ell(x, y, rx, ry);
      wall.push([s, y + ry, ry]);
    }
    // The under tone: the heaps that reach down to the cloud's base (their bottom within UNDER_REACH of their own
    // height of the lowest; by the heaps as they stand, never their shade's shift, which moves with the sun's steps:
    // so a heap is a base heap or not whatever the light, and no crescent comes and goes) keep their shaded ellipse
    // as it is, in the under tone, and their shade over it shrinks a share (UNDER_BAND) towards its top, a little
    // towards the sun: a darker crescent along the cloud's own lower outline, thicker away from the sun, never past
    // the outline nor onto the light. (Under a tenth of a px deep it would not show: none, for the light on the
    // computer.)
    if (wall.length) {
      const lowest = Math.max(...wall.map(([, bottom]) => bottom));
      const [ax, ay] = unit(sx * UNDER_AWAY, -1);
      for (const [e, bottom, ry] of wall) {
        const [X, Y, RX, RY] = e;
        // (Its depth grows in with the heap's size on the glass, from nothing at a px tall: never all at once.)
        const k = 1 - UNDER_BAND * smooth((RY - 1) / 4);
        if (bottom < lowest - UNDER_REACH * ry || RY * (1 - k) < 0.1) { d.shade += ell(...e); continue; }
        d.under += ell(...e);
        d.shade += ell(X + RX * ax * (1 - k), Y + RY * ay * (1 - k), RX * k, RY * k);
      }
    }
  }
  return { d, count };
}

// The colours of a street at z km in the light of the moment (c: the scenery's colour keys mixed by the light; mix:
// the windscreen's colour mixer; up: the sun's height, degrees): its paths' fills and how strong each is, a share
// of the street's own opacity. Against the low sun the bodies are dark and only their rims bright; as it climbs
// their sun side lights up.
// (What the colours of a street at z km depend on, in steps: its haze, how much it is against the sun, how far the
// sun has risen on it, its shadows' strength. The colours are worked out only when this changes: colourKey.)
const steps = (z, up, on) => {
  const k = Math.round(hazeAt(z) * 20) / 20;
  const back = Math.round((1 - smooth((up - 1) / 11)) * 20) / 20;
  // (Their rims catch the sun from the moment it shows over the sea's horizon up here, its first edge a few degrees
  // under the true one: the dawn sheet's A2.)
  const risen = Math.round(on * smooth((up + 6) / 3) * 20) / 20;
  const dark = Math.round(on * smooth((up + 5.5) / 3) * 20) / 20;
  // (A low sun's shadows fainter: none while the sun sits on the horizon, about three quarters at 6°, whole from 10°.)
  const low = Math.round(smooth((up + 4) / 4) * (0.35 + 0.65 * smooth(up / 10)) * 20) / 20;
  const glow = Math.round((0.5 + 0.5 * smooth((up + 3) / 7)) * 20) / 20;
  return { k, back, risen, dark, low, glow };
};
export const colourKey = (z, up, on) => { const t = steps(z, up, on); return `${t.k}|${t.back}|${t.risen}|${t.dark}|${t.low}|${t.glow}`; };
// How light a colour looks (L*, 0 to 100).
export function lightness(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}
// A cloud's body, taken towards the cloud's own light just as far as it needs to be told from the sea behind it, and not
// at all where it already is (New York → Bermuda: from twelve minutes or so into the cruise, all of them).
function overSea(body, light, behind, mix) {
  const least = lightness(behind) + BODY_OVER_SEA;
  if (lightness(body) >= least) return body;
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 8; i++) { const k = (lo + hi) / 2; if (lightness(mix(body, light, k)) < least) lo = k; else hi = k; }
  return mix(body, light, hi);
}
// behind: the sea's colour behind the clouds there (none: their own colours alone).
export function streetColours(c, mix, z, up, on, behind = null) {
  const { k, back, risen, dark, low, glow } = steps(z, up, on);
  const haze = c.seaHaze ?? c.sky3;
  const sea = c.seaNear ?? c.sea;
  // (In shade: dark against the low sun, lighter as it climbs and the sky lights the sides we see.)
  // (A little darker and less hazed than before 7 Dec: the body against its lit side, Remy's b2.)
  const own = mix(mix(mix(c.cloudShade, sea, back * 0.15), c.cloud, 0.1 * (1 - back)), haze, k * 0.6);
  const shade = behind ? overSea(own, c.cloud, behind, mix) : own;
  return {
    fill: {
      shadow: mix(sea, '#05061A', 0.55),
      rim: mix(mix(c.cloud, c.sun ?? c.cloud, 0.55), haze, k * 0.35),
      // (The lit side warm while the sun is low, white by the morning; before it reaches them, hardly lit at all.)
      // (Dimmer while the sun sits on the horizon, its light long through the air: the sunrise's far clouds no
      // bright specks, the critic's round 2.)
      lit: mix(mix(shade, mix(c.cloud, c.sun ?? c.cloud, 0.35 * back), 0.25 + 0.75 * risen * glow), haze, k * 0.5),
      shade,
      // (The under tone: the shade towards the sea's own dark light below it, less in the haze and less
      // against a low sun, where the whole body is already dark. From the shade and the sea of the moment: it follows
      // the time of day.)
      under: mix(shade, mix(sea, '#05061A', 0.35), UNDER_DARK * (1 - 0.7 * k) * (1 - 0.5 * back)),
    },
    strength: {
      // (Fainter under a sun below 10°, gone while it sits on the horizon: Remy's s1.)
      shadow: Math.round(SHADOW_OPACITY * dark * low * (1 - 0.6 * k) * 50) / 50,
      rim: Math.round((0.3 + 0.7 * back) * risen * 50) / 50,
      lit: 1,
      shade: 1,
      under: 1,
    },
    key: `${k}|${back}|${risen}|${dark}|${low}|${glow}`,
  };
}

// --- The far specks: beyond the last street, out to the horizon -----------------------------------------------
// One turn's width of small specks (TURN_PX px) and its copies either side, in a band one unit tall: windscreen.js
// stretches it from the sea's horizon down to the last street's line (it is a few px).
export function speckPath(turnPx) {
  const r = seeded(4242);
  let d = '';
  for (let i = 0; i < SPECKS; i++) {
    const x = r() * turnPx;
    const t = r() ** 1.6;
    const rx = 0.5 + r() * r() * 2.4;
    for (const dx of [-turnPx, 0, turnPx]) d += ell(x + dx, t, rx, 0.07 + 0.08 * r());
  }
  return d;
}

// --- The art and the drawing ------------------------------------------------------------------------------------
// The group (in parent: over the ocean and the sun's glitter on it, under the arrival's runway), the far specks,
// then a group a street with its paths, empty until it is first drawn. geo: { cx, horizon, pxRad, pyRad, turnPx, sunX
// (where the sun is drawn before its slide) }.
export function cumulusArt(make, parent, cfg, geo) {
  const node = make('g', { display: 'none' }, parent);
  const specks = make('path', { d: speckPath(geo.turnPx) }, node);
  const rowsGroup = make('g', {}, node);
  const rows = Array.from({ length: STREETS }, () => {
    const g = make('g', { display: 'none' }, rowsGroup);
    const paths = Object.fromEntries(STREET_PATHS.map((k) => [k, make('path', { d: 'M0 0' }, g)]));
    return { g, paths, built: null, colourKey: '', shown: false };
  });
  return { node, specks, rowsGroup, rows, cfg, geo, order: '', rebuilds: 0, pace: createFramePace({ fps: MOVES_PER_S }) };
}

const wrapTo = (x, period) => ((x % period) + period) % period;
// Draw the streets from the frame's settings (p.cumulusSea, cumulusParams'): each street where it is now, worked
// out again in steps (above); its colours when the light has changed. h: the windscreen's set, show and colour
// mixer. Returns how many clouds are drawn (for the tests and the measure).
export function drawCumulus(art, p, c, h) {
  if (!art) return 0;
  const { set, show, mix } = h;
  const q = p.cumulusSea;
  if (!show(art.node, q?.amount > 0 ? 1 : 0)) return 0;
  const { cx, horizon, pxRad, pyRad, turnPx } = art.geo;
  const amount = q.amount;
  const seen = pictureSun(p, art.geo);
  // (The sun from the rows' own ahead: our turns have slid them, so it stands that much further round.)
  const rel = seen.rel - q.slide / (pxRad * RAD);
  const sun = { rel: Math.round(rel / SUN_STEP[1]) * SUN_STEP[1], up: Math.round(seen.up / SUN_STEP[0]) * SUN_STEP[0], on: seen.on > 0.5 ? 1 : 0 };
  const sunKey = `${sun.rel}|${sun.up}|${sun.on}`;
  const g = { altKm: q.altKm, slide: q.slide, cx, horizon, pxRad, pyRad, sun };
  // The far specks: from the sea's horizon down to the last street's line, slid with our turns.
  const edge = pyRad * Math.acos(EARTH_KM / (EARTH_KM + q.altKm));
  const farLine = lineBelow(g, STREETS_FAR);
  // (Pale, in the horizon's haze, and faint until the sun reaches them: unlit, a row of dark bumps reads as a hedge.)
  const { risen } = steps(STREETS_FAR, seen.up, seen.on);
  const speckOpacity = Math.round(amount * clamp01(q.far * 1.4) * 0.7 * risen * 50) / 50;
  // (Moved this frame: MOVES_PER_S times a second; a picture without the model's clock, every time. And every frame
  // in a turn, as the sun and the sea slide: slid at 30 a second, a turn at 3° a second stepped them 0.8 px every
  // other frame against the sea. `slid`: the slide moved by more than a twentieth of a px since
  // the last write, so a slow drift still goes at the 30 a second, in steps no eye sees.)
  const moves = !Number.isFinite(p.drawClock) || art.pace.due(p.drawClock * 1000, false);
  const slid = !(Math.abs(q.slide - (art.slideMoved ?? NaN)) < 0.05);
  if (moves || slid) art.slideMoved = q.slide;
  // (The specks shown again: moved at once, as a street is: they kept the place they had when they were hidden.)
  if (!show(art.specks, speckOpacity > 0 ? 1 : 0)) art.specksMoved = false;
  else if (moves || slid || !art.specksMoved) {
    art.specksMoved = true;
    set(art.specks, 'transform', `translate(${(wrapTo(q.slide, turnPx) - turnPx).toFixed(2)} ${R1(horizon + edge)}) scale(1 ${Math.max(0.5, farLine - edge).toFixed(2)})`);
    set(art.specks, 'fill', mix(c.cloud, c.seaHaze ?? c.sky3, 0.7));
    set(art.specks, 'fill-opacity', speckOpacity);
  }
  const streets = streetsAt(q.toGoKm);
  // (Far first in the drawing: a street put back far off goes under the others.)
  const order = streets.map((s) => s.slot).join();
  if (order !== art.order) {
    art.order = order;
    for (const s of streets) art.rowsGroup.append(art.rows[s.slot].g);
  }
  const stale = [];
  const leap = Math.abs(q.slide - (art.lastSlide ?? q.slide)) > SLIDE_LEAP;
  art.lastSlide = q.slide;
  let clouds = 0;
  for (const s of streets) {
    const row = art.rows[s.slot];
    const st = streetOf(art.cfg, s.street, q.toGoKm, s.z);
    const z = s.z + st.push;
    const lineNow = lineBelow(g, z);
    const fade = streetFade(s.approach);
    const opacity = Math.round(amount * fade * 50) / 50;
    if (!st.on || !(opacity > 0)) {
      if (row.shown) { set(row.g, 'display', 'none'); row.shown = false; }
      continue;
    }
    const b = row.built;
    const fresh = !b || b.n !== st.n || leap;
    const off = fresh ? Infinity : Math.max(Math.abs(Math.log(z / b.z)) / REBUILD_SCALE, Math.abs(q.altKm / b.altKm - 1) / REBUILD_ALT, Math.abs(q.slide - b.slide) / REBUILD_SLIDE, b.sunKey === sunKey ? 0 : 1.01);
    if (fresh) build(art, row, st, z, g, sunKey);
    else if (off > 1) stale.push({ row, st, z, off });
    row.target = { z, opacity, lineNow };
  }
  // (The stalest few, worked out again this frame.)
  stale.sort((a, b) => b.off - a.off).slice(0, REBUILDS_A_FRAME).forEach(({ row, st, z }) => build(art, row, st, z, g, sunKey));
  for (const s of streets) {
    const row = art.rows[s.slot];
    if (!row.built || !row.target || row.built.n !== s.street) continue;
    const { z, opacity, lineNow } = row.target;
    row.target = null;
    if (!row.built.count) {
      if (row.shown) { set(row.g, 'display', 'none'); row.shown = false; }
      continue;
    }
    clouds += row.built.count;
    const showing = !row.shown;
    if (showing) { set(row.g, 'display', 'inline'); row.shown = true; }
    const k = row.built.z / z;
    // (Its sea-level line where it is now; nearer, bigger by its distance, and up and down by the height too. Only at
    // the streets' moves, MOVES_PER_S, in a turn (every frame, slid with the sea), or when it has just been worked out
    // again (its new shapes are drawn for here) or shown again.)
    if (moves || slid || showing || row.built.moved !== true) {
      row.built.moved = true;
      set(row.g, 'transform', `translate(${(cx + q.slide).toFixed(2)} ${(horizon + lineNow).toFixed(2)}) scale(${k.toFixed(5)} ${(k * (q.altKm / row.built.altKm)).toFixed(5)})`);
    }
    // (Its fade on the street's group as a whole: path by path its lit domes and its shadows would show through its
    // shaded ones and its side, a see-through ghost of each cloud. Only while it fades (far off coming in, the last
    // few km before it is put back, and the climb's and the descent's band of heights), so a row is blended on its own
    // only then.)
    set(row.g, 'opacity', opacity);
    const behind = h.seaAt && seen.up < BODY_SUN_UP ? h.seaAt(below(g, z, BODY_KM) - edge) : null;
    const key = `${behind}|${colourKey(z, seen.up, seen.on)}|${c.cloud}|${c.cloudShade}|${c.seaNear}|${c.seaHaze}|${c.sun}`;
    if (key !== row.colourKey) {
      row.colourKey = key;
      const col = streetColours(c, mix, z, seen.up, seen.on, behind);
      for (const name of STREET_PATHS) {
        set(row.paths[name], 'fill', col.fill[name]);
        set(row.paths[name], 'fill-opacity', col.strength[name]);
      }
    }
  }
  return clouds;
}
function build(art, row, st, z, g, sunKey) {
  const { d, count } = streetArt(art.cfg, st, z, g);
  for (const name of STREET_PATHS) row.paths[name].setAttribute('d', d[name] || 'M0 0');
  row.built = { n: st.n, z, altKm: g.altKm, slide: g.slide, sunKey, count };
  art.rebuilds++;
}

// --- The rules (the data checker) -------------------------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function cumulusProblems(cfg, at) {
  if (cfg === undefined) return [];
  if (!isObj(cfg)) return [`${at} should be { cover: [[NM to go, share]...], tall, base, tops, tallTops }`];
  const out = [];
  if (!Array.isArray(cfg.cover) || cfg.cover.length < 1 || !cfg.cover.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum) && p[0] >= 0 && p[1] >= 0 && p[1] <= 1)) out.push(`${at}.cover should be a list of [NM to go, share from 0 to 1]`);
  if (cfg.tall !== undefined && (!Array.isArray(cfg.tall) || !cfg.tall.every((b) => isObj(b) && isNum(b.from) && isNum(b.to) && b.from > b.to && b.to >= 0))) out.push(`${at}.tall should be a list of { from, to } (NM to go, from the further)`);
  if (!isNum(cfg.base) || cfg.base < 500 || cfg.base > 10000) out.push(`${at}.base should be the clouds' base, 500 to 10,000 ft`);
  for (const k of ['tops', 'tallTops']) {
    const v = cfg[k];
    if (k === 'tallTops' && v === undefined && cfg.tall === undefined) continue;
    if (!Array.isArray(v) || v.length !== 2 || !v.every(isNum) || !(v[0] > (cfg.base ?? 0)) || v[1] < v[0] || v[1] > 30000) out.push(`${at}.${k} should be [the small ones' tops, the big ones'] (ft, above the base, up to 30,000)`);
  }
  if (cfg.low !== undefined) {
    const l = cfg.low;
    if (!isObj(l) || !isNum(l.from) || l.from <= 0 || l.from > 1000
      || !Array.isArray(l.tops) || l.tops.length !== 2 || !l.tops.every(isNum) || !(l.tops[0] > (cfg.base ?? 0)) || l.tops[1] < l.tops[0] || l.tops[1] > 30000
      || !Array.isArray(l.alt) || l.alt.length !== 2 || !l.alt.every(isNum) || !(l.alt[0] >= 1000) || !(l.alt[1] > l.alt[0]) || l.alt[1] > CUMULUS_ALT[1]) {
      out.push(`${at}.low should be { from (NM to go), tops: [the small ones', the big ones'] (ft, above the base), alt: [gone below, whole above] (ft, 1,000 to ${CUMULUS_ALT[1]}) }`);
    }
  }
  return out;
}
