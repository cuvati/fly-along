// Static art for the windscreen view: builds the SVG layers once, in a flat
// "vintage travel poster" style (plain fills, no gradients, filters or images).
// windscreen.js moves and recolours these layers every frame.

export const W = 1600;
export const H = 500;
export const CX = 800;
export const HORIZON = 300;
export const PITCH_PX = 6; // screen pixels per degree of pitch

import { NO_SCENERY, GROUND_FIELDS, TWINKLE_PATTERNS } from './scenery.js';
import { taxiLightArt } from './taxi-light.js';
import { moonArt, oceanArt, streakArt, sunSeaArt, islandRowsArt, islandNearRowArt } from './islands.js';
import { twinkleStars, detailsArt, trafficLightsArt } from './sky-details.js';
import { tableauxArt } from './tableaux.js';
import { icefjordArt } from './icefjord.js';
import { eclipseSkyArt, eclipseSunArt, eclipseBelowArt, eclipseColours } from './eclipse.js';
import { valleyArt } from './valley.js';
import { farGroundArt, hasWoods, hasSea } from './far-ground.js';
import { townArt, wetTest, hillArt } from './valley-towns.js';
import { cityArt, glowPaths, softenTowers, taperBlocks } from './city-lights.js';
import { cumulusArt } from './cumulus-sea.js';
import { seaWavesArt } from './sea-waves.js';
import { departureCityArt } from './departure-city.js';
import { BOAT_COLOURS } from './water-life.js';
import { waterPieces } from './far-patches.js';
import { leavingArt } from './leaving-island.js';
import { MAP_DRAWN, MAP_DOTS, MAP_BEACH_PX, GROUND_LAYERS, GROUND_BANDS } from './arrival-map.js';
import { DECK_BUCKETS } from './weather.js';

const NS = 'http://www.w3.org/2000/svg';
// The far-off airliner, nose to +x: seen side on (fuselage, swept wing, tailplane and fin) crossing,
// or from below (its wings and tailplane spread) coming at us and passing overhead.
export const PLANE_ART = Object.freeze({
  side: 'M-9 -0.9L6 -1.1Q9.5 -1 10 0Q9.5 1 6 1.1L-9 0.9Z'
    + 'M1.5 0.6L-2.5 5.2L-0.6 5.2L4 0.6Z'
    + 'M1.5 -0.6L-1.2 -3L0.2 -3L3.6 -0.6Z'
    + 'M-6.5 0.6L-8.8 2.8L-7.6 2.8L-5 0.6Z'
    + 'M-6 -0.8L-9.4 -4.6L-8 -4.6L-4.6 -0.8Z',
  below: 'M-9 -0.9L6 -1.1Q9.5 -1 10 0Q9.5 1 6 1.1L-9 0.9Z'
    + 'M2.5 -1L-3 -8.5L-1.2 -8.5L4.5 -1Z'
    + 'M2.5 1L-3 8.5L-1.2 8.5L4.5 1Z'
    + 'M-6 -0.8L-9 -3.6L-8 -3.6L-4.8 -0.8Z'
    + 'M-6 0.8L-9 3.6L-8 3.6L-4.8 0.8Z',
  // Head-on, level: the body, the wings rising a little to their tips, an engine under each, the tail behind.
  front: 'M-1.6 0A1.6 1.6 0 1 1 1.6 0A1.6 1.6 0 1 1 -1.6 0Z'
    + 'M-1 0L-9.5 -1.6L-9.5 -0.9L-1 1.3Z' + 'M1 0L9.5 -1.6L9.5 -0.9L1 1.3Z'
    + 'M-4.3 1.2A0.9 0.9 0 1 1 -2.5 1.2A0.9 0.9 0 1 1 -4.3 1.2Z' + 'M2.5 1.2A0.9 0.9 0 1 1 4.3 1.2A0.9 0.9 0 1 1 2.5 1.2Z'
    + 'M-0.5 -1L-0.3 -4.4L0.3 -4.4L0.5 -1Z',
});
export const TRAIL_WIDTHS = Object.freeze([2.6, 2.2, 1.9, 1.6]); // a contrail's four segments, from the plane back
// The one coming at us is seen from its shaded side: darker than the haze behind it.
export const FRONT_FILL = '#4E5D78';
const FRAME = '#11131A';
// The beacon's and strobes' reflections on the window frames (the windscreen's and the side window's):
// a faint wash over the frame (tint, its peak opacity) and a thin line along the glass's edge (edge:
// its peak opacity; width, in the drawing's units). Thin and soft since 12 Nov (Remy: the flashes
// were "too thick", "too aggressive to the eye"; until then 0.16/0.5/6 and 0.12/0.6/10).
export const FLASH = Object.freeze({
  beacon: Object.freeze({ tint: 0.08, edge: 0.3, width: 3 }),
  strobe: Object.freeze({ tint: 0.05, edge: 0.35, width: 3 }),
});

// Window panes as seen from the right-hand seat: a sliver of the captain's pane,
// the slanted centre post, our own pane, then the side pillar.
const PANES = [
  'M0 46H284Q298 46 300 62L314 480H0Z',
  'M330 46H1500Q1522 46 1526 68L1556 480H348Z',
];
const FRAME_PATH = `M0 0H${W}V${H}H0Z ${PANES.join(' ')}`;
const GLARESHIELD = 'M0 500V440Q800 408 1600 440V500Z';
const GLARE_LINE = 'M0 440Q800 408 1600 440';
// The glareshield's top edge in the middle of the view: the bottom of what we see straight ahead.
export const VIEW_BOTTOM = 424;

// Mountain ridges as [x, y] points along the skyline (y = HORIZON is the horizon).
// The base goes well below the horizon, so in the cruise the peaks rise out of the cloud floor.
const ridge = (pts, bottom = 420) => `M${pts[0][0] - 120} ${bottom} ${pts.map(([x, y]) => `L${x} ${y}`).join(' ')} L${pts.at(-1)[0] + 120} ${bottom}Z`;
// The Alps of the cruise stand on the ground far below (src/far-ground.js): closed a hair under their
// foot (y 300), not 120 px down as the ranges seen from the ground are, so nothing of them shows below
// their foot between the cloud tops.
const RIGHT_FOOT = 303;
const FAR_LEFT = [[-400, 300], [-300, 250], [-180, 214], [-90, 236], [20, 196], [120, 228], [230, 206], [330, 240], [420, 226], [520, 262], [640, 250], [760, 276], [880, 286], [1050, 300]];
const NEAR_LEFT = [[-400, 300], [-260, 272], [-150, 256], [-40, 268], [80, 246], [200, 262], [320, 252], [440, 272], [560, 266], [700, 284], [860, 292], [1000, 300]];
// The right range goes on past the windscreen's edge, so it still fills the view when the taxi
// turns right and the mountains pan left.
// It goes on far enough to fill the view when the push back and the taxi have turned us 180° from it.
const FAR_RIGHT = [[900, 300], [1000, 272], [1120, 242], [1230, 222], [1330, 246], [1440, 214], [1560, 238], [1680, 226], [1800, 262], [1920, 250], [2060, 230], [2200, 256], [2340, 244], [2480, 266], [2620, 240], [2760, 258], [2900, 232], [3040, 254], [3180, 246], [3320, 300]];
// The right range's highest point (smallest y), and the x it is scaled around in the cruise.
export const RIGHT_PEAK_Y = Math.min(...FAR_RIGHT.map(([, y]) => y));
export const RIGHT_RANGE_X = 1300;
const NEAR_RIGHT = [[950, 300], [1080, 284], [1200, 268], [1320, 276], [1430, 258], [1560, 270], [1700, 262], [1850, 282], [1990, 272], [2140, 280], [2300, 268], [2450, 284], [2600, 270], [2760, 280], [2920, 266], [3080, 278], [3260, 300]];
const snowCaps = (peaks) => peaks
  .map(([x, y]) => `M${x} ${y}L${x + 15} ${y + 12}L${x + 6} ${y + 9}L${x} ${y + 14}L${x - 7} ${y + 9}L${x - 16} ${y + 13}Z`).join(' ');
// The left range's easternmost snowy summit (x): where an airport kit's look.alpsBearing puts it.
export const HILLS_EAST_PEAK_X = 230;
const SNOW_LEFT = snowCaps([[-180, 214], [20, 196], [HILLS_EAST_PEAK_X, 206]]);
const SNOW_RIGHT = snowCaps([[1230, 222], [1440, 214]]);
// The taxi view's focal length (px): the scenery pans 2π x TAXI_FOCAL px in a full turn (TURN_PX).
export const TAXI_FOCAL = 460;
export const TURN_PX = 2 * Math.PI * TAXI_FOCAL;
// Nice's horizon all the way round (look.coast nice-bay), in the left range's own x (its snowy
// summit HILLS_EAST_PEAK_X at the Cime du Gélas, 015°; about 8 px a degree): west of the Alps the
// hills behind Cagnes and the Prealps of Grasse (250-300°), the jagged Estérel far off across the
// bay (226-248°) and the low Cap d'Antibes (205-214°); between Cap d'Antibes and the far end of the
// Alps (about 117°) the open sea. The city of Nice along the bay at the foot of the hills (about
// 28-66°): low blocks with a few lit windows, the castle hill and Mont Boron.
const FAR_WEST = [[-1150, 300], [-1130, 297], [-1110, 295], [-1088, 296], [-1066, 300], [-1000, 300], [-978, 292], [-962, 285], [-950, 289],
  [-936, 277], [-921, 284], [-906, 273], [-890, 281], [-872, 270], [-857, 279], [-840, 276], [-820, 285], [-800, 291], [-770, 292], [-730, 287],
  [-690, 290], [-650, 283], [-620, 276], [-590, 268], [-560, 263], [-530, 267], [-500, 255], [-470, 259], [-440, 251], [-410, 256], [-370, 253],
  [-330, 258], [-290, 250]];
const NEAR_WEST = [[-720, 300], [-690, 295], [-650, 292], [-610, 288], [-565, 283], [-520, 286], [-470, 279], [-430, 283], [-380, 279], [-330, 282], [-270, 274]];
const CITY_BLOCKS = [[322, 8, 5], [332, 6, 8], [340, 10, 6], [352, 7, 4], [361, 12, 7], [375, 8, 5], [385, 9, 9], [396, 6, 6], [404, 11, 4], [417, 7, 7],
  [426, 9, 5], [437, 6, 8], [445, 12, 6], [459, 8, 4], [469, 7, 7], [478, 10, 5], [520, 9, 6], [531, 7, 4], [540, 8, 7], [551, 6, 5]];
const CITY = CITY_BLOCKS.map(([x, w, h]) => `M${x} 300V${300 - h}h${w}V300Z`).join('') + 'M486 300Q503 286 514 300ZM556 300Q575 287 600 289Q622 291 646 300Z';
const CITY_WINDOWS = CITY_BLOCKS.filter((_, i) => i % 3 !== 1).map(([x, w, h]) => `M${x + 2} ${300 - h + 2}h2v1.6h-2Z`).join('');
// A path drawn three times, a full turn apart, so the panorama wraps without a seam (windscreen.js
// moves it by the heading, wrapped to the nearest turn).
const PANORAMA_COPIES = [-TURN_PX, 0, TURN_PX];
const thrice = (d) => PANORAMA_COPIES.map((dx) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x, y) => `${R1(Number(x) + dx)} ${y}`)).join('');

// Clouds: a row of half-circle puffs along a baseline, periodic over the width W so the
// floor can drift sideways and wrap without a seam. up = puffs bulge upwards (the floor),
// otherwise they hang down (the ceiling seen from below). copies: where the period is repeated.
export function puffRow(y, r, seed, up = true, copies = [0, W]) {
  let d = '';
  let x = 0;
  let i = seed;
  while (x < W) {
    const rr = r * (0.7 + (0.6 * ((i * 7919) % 97)) / 97);
    for (const offset of copies) d += `M${x + offset} ${y}a${rr} ${rr} 0 0 ${up ? 1 : 0} ${2 * rr} 0Z`;
    x += rr * 1.6;
    i++;
  }
  return d;
}

// One row of the cloud layer seen from below (the ceiling), at unit scale, centred on CX with its baseline at y = 0:
// lumpy puffs (lit tops) and, over their lower part, a shaded underside with a scalloped top
// edge. Wide enough to cover the windscreen even when scaled down at the far end (high up, the
// puffs are drawn smaller still: windscreen.js's floorDetail). The pattern repeats every
// FLOOR_PERIOD units, and the row goes on a period past its half-width each side, so it can
// slide sideways as we turn and wrap by a whole period without a seam.
export const FLOOR_ROWS = 7;
export const FLOOR_ROW_HALF = 10000; // half-width at unit scale (the far rows are drawn at under 1/10)
export const FLOOR_PERIOD = 2400;
// The cloud layer seen from below has rows too, the same puffs hanging down (drawn flipped):
// fewer and narrower, as its far rows sit at the layer's far edge.
export const CEILING_ROWS = 6;
export const CEILING_ROW_HALF = 4800;
// The sea of clouds' near rows, under us: only drawn in a bank, when the world's low side swings
// into view (windscreen.js floorNearRows). Drawn large (up to about 33 times), so a narrower row covers it.
export const FLOOR_NEAR_ROWS = 12;
export const FLOOR_NEAR_HALF = 1000;
// (Since 20 Nov the sea of clouds itself is drawn by seaRow below; this row is the cloud layer's,
// seen from below.)
export function floorRow(seed, half = FLOOR_ROW_HALF, lumps = true) {
  const r = 52;
  const size = (k) => 0.65 + (0.7 * ((k * 7919) % 97)) / 97;
  // One period of puffs: [x from the period's start, radius, index].
  const one = [];
  for (let x = 0, i = seed; x < FLOOR_PERIOD; i++) {
    const rr = r * size(i);
    one.push([x, rr, i]);
    x += rr * 1.55;
  }
  // Spread the last gap so the pattern closes on itself.
  const end = one.at(-1)[0] + one.at(-1)[1] * 1.55;
  const k = FLOOR_PERIOD / end;
  const first = CX - half - FLOOR_PERIOD;
  let puffs = '';
  let shade = `M${R1(first)} ${R1(r * 0.7)}`;
  let x = first;
  for (let p = first; p < CX + half + FLOOR_PERIOD; p += FLOOR_PERIOD) {
    for (const [dx, rr, i] of one) {
      x = p + dx * k;
      puffs += `M${R1(x)} 0a${R1(rr)} ${R1(rr * 0.82)} 0 0 1 ${R1(2 * rr)} 0Z`;
      // now and then a smaller lump riding on top
      if (lumps && i % 3 === 0) {
        const s = rr * 0.55;
        puffs += `M${R1(x + rr * 0.5)} ${R1(-rr * 0.55)}a${R1(s)} ${R1(s * 0.85)} 0 0 1 ${R1(2 * s)} 0Z`;
      }
      // the shaded underside: a low scallop under each puff
      shade += `L${R1(x)} ${R1(-rr * 0.12)}a${R1(rr)} ${R1(rr * 0.22)} 0 0 1 ${R1(2 * rr)} 0`;
    }
  }
  x += 2 * r;
  shade += `L${R1(x + r)} ${R1(-r * 0.1)}L${R1(x + r)} ${R1(r * 0.7)}Z`;
  return { puffs, shade };
}
const R1 = (v) => Math.round(v * 10) / 10;
const R2 = (v) => Math.round(v * 100) / 100;

// One row of the sea of clouds (the deck below us at cruise; floorRow above is now the cloud layer
// seen from below only), at unit scale, centred on CX, baseline y = 0. Remy, 19 Nov: "Fewer, bigger
// clouds." So: a few broad, low tops with open gaps of the deck's darker underlay between them, never
// a chain of equal scallops (rows of those read as stripes in a turn). Each top keeps to the cloud
// rules (docs/archive/2026-11-14-epic-clouds-round2.md): one shape first, a shallow cap (well under
// half a circle); one or two crown bumps of other sizes, smaller towards the top; one lit mass (puffs)
// and one shadow mass (shade, the side towards us), with a gently scalloped border between them and a
// low belly under the foot, so a top never stands on a ruled line. Sizes, gaps and a small rise or
// fall of each foot vary top to top. The pattern repeats every FLOOR_PERIOD units, as every other
// cloud row's does (a longer period moves each row's place further from the middle, and the row's
// transform is then rewritten on more frames: measured, 20 Nov), and the row runs a period past its
// half-width each side.
export const SEA_TOP = { wMin: 280, wSpread: 360, gMin: 120, gSpread: 260 };
// How far above its row's line any top of a far row reaches, at most (its rise, cap and crown bump):
// windscreen.js squashes the far rows by it to keep them under the deck's far edge.
export const SEA_HIGH = 170;
// The arc from (ax, ay) to (bx, by) bulging `sag` units to the left of the way (up, going right).
const capTo = (ax, ay, bx, by, sag, sweep = 1) => {
  const c = Math.hypot(bx - ax, by - ay);
  const r = (c * c) / 4 / (2 * sag) + sag / 2;
  return `A${R1(r)} ${R1(r)} 0 0 ${sweep} ${R1(bx)} ${R1(by)}`;
};
// What a row of the sea of clouds covers (src/windscreen.js deckCoverAt: the night sea's boats are hidden
// behind its lumps, not seen through a row while it fades in or out). The row's outline in its own units, as
// a few plain pieces built beside its paths (seaRow, smallRow), each with its bucket (b), for the period from
// `first` (the pattern repeats every FLOOR_PERIOD): an arc's piece, between the chord from (x0, y0) to
// (x1, y1) and its arc `up` units above it (below if negative: a belly), half an ellipse (round: the chord
// its width) or a circle's arc (`up` its sagitta), as a lump's dome, a cap, a crown; or a box (no `up`): a
// run's foot, from y0 down to y1.
export const arcPiece = (b, x0, y0, x1, y1, up, round = false) => ({ b, x0, x1, y0, y1, up, round });
export function rowCover(first, pieces) {
  let top = 0;
  let bottom = 0;
  for (const q of pieces) {
    const [lo, hi] = [Math.min(q.y0, q.y1), Math.max(q.y0, q.y1)];
    top = Math.min(top, q.up > 0 ? lo - q.up : lo);
    bottom = Math.max(bottom, q.up < 0 ? hi - q.up : hi);
  }
  return { first, pieces, top, bottom };
}
// Whether a piece of a row's cover holds the point (u, v: the row's own units).
export function inPiece(q, u, v) {
  if (u < q.x0 || u > q.x1) return false;
  if (q.up === undefined) return v >= q.y0 && v <= q.y1;
  const c = (q.x1 - q.x0) / 2;
  const d = Math.abs(u - q.x0 - c);
  const chord = q.y0 + ((q.y1 - q.y0) * (u - q.x0)) / (2 * c);
  const s = Math.abs(q.up);
  const R = (c * c + s * s) / (2 * s);
  const h = q.round ? s * Math.sqrt(Math.max(0, 1 - (d / c) ** 2)) : Math.sqrt(Math.max(0, R * R - d * d)) - (R - s);
  return q.up > 0 ? v <= chord && v >= chord - h : v >= chord && v <= chord + h;
}
// The buckets of a row's tops over the point (u, v: the row's own units), each once: [] where it is open.
// feet: how closed the old rug draws its feet (smallRow; windscreen.js rugFeet): 1, closed, with their rims;
// 0, open, with their toes instead; between, neither (deckCoverAt weighs those); or 'rim' or 'toe': those alone.
export function coverBuckets(cover, u, v, feet = 1) {
  const out = [];
  if (!cover || v < cover.top || v > cover.bottom) return out;
  const at = cover.first + ((((u - cover.first) % FLOOR_PERIOD) + FLOOR_PERIOD) % FLOOR_PERIOD);
  const take = (q) => (feet === 'rim' ? !!q.rim : feet === 'toe' ? !!q.toe : q.rim ? feet >= 1 : q.toe ? feet <= 0 : true);
  // (A piece of the period before reaches into this one: the point a period on, against the same pieces.)
  for (const x of [at, at + FLOOR_PERIOD]) for (const q of cover.pieces) if (!out.includes(q.b) && take(q) && inPiece(q, x, v)) out.push(q.b);
  return out;
}
// A repeatable number in [0, 1) for a row's seed, a top and one of its features: a mixed integer
// hash, so a top's size, gap, rise and height are independent of each other and of the next top's.
export function seaHash(seed, i, j) {
  let h = Math.imul(seed + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(j + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// size: the tops' (and gaps') widths, times; flat: their heights, times (the near rows, drawn large
// under us, take smaller and flatter tops, so the deck still grows from small far to big near
// without a few huge domes filling a window).
// One period of a sea-of-clouds row's tops, laid out at full size: [x from its start, width, index], the
// gaps spread so the pattern closes on itself (seaRow draws them).
export function seaTops(seed, size = 1) {
  const { wMin, wSpread, gMin, gSpread } = SEA_TOP;
  const rnd = (i, j) => seaHash(seed, i, j);
  const period = FLOOR_PERIOD / size;
  const one = [];
  for (let x = 0, i = 0; ; i++) {
    let w = wMin + wSpread * rnd(i, 0);
    // never the size of the one before (nor of the period's first, its neighbour round the wrap)
    const near = (v) => one.length && [one.at(-1)[1], one[0][1]].some((o) => Math.abs(v - o) < 0.12 * v);
    if (near(w)) w = wMin + ((w - wMin + 0.4 * wSpread) % wSpread);
    if (x + w + gMin > period) break;
    one.push([x, w, i]);
    x += w + gMin + gSpread * rnd(i, 1);
  }
  return one;
}
// The order a top is dealt in (dealDeck): a repeatable number of its own.
export const seaTopOrder = (seed, i) => seaHash(seed, i, 7);
// buckets: the tops are dealt into this many buckets (src/weather.js DECK_BUCKETS: the weather's cover
// draws a bucket or not), evenly over each period's tops in a repeatable order of their own, and each
// bucket's tops are also given apart (bucketPuffs, bucketShade): the joined puffs and shade are the
// whole row, as before.
// deal: each of the period's tops' bucket, as dealDeck deals a whole deck's rows together (else the row's
// own tops dealt alone).
export function seaRow(seed, half = FLOOR_ROW_HALF, { size = 1, flat = 1, buckets = 1, deal = null } = {}) {
  const { gMin } = SEA_TOP;
  const rnd = (i, j) => seaHash(seed, i, j);
  const period = FLOOR_PERIOD / size; // laid out at full size, then drawn `size` times
  const one = seaTops(seed, size);
  const used = one.at(-1)[0] + one.at(-1)[1] + gMin;
  const k = (period / used) * size; // stretches the gaps (and tops, a little) to fill the period
  const bucketOf = deal ?? dealBuckets(one.map(([, , i]) => seaTopOrder(seed, i)), buckets);
  const bucketPuffs = Array(buckets).fill('');
  const bucketShade = Array(buckets).fill('');
  let puffs = '';
  let shade = '';
  const first = CX - half - FLOOR_PERIOD;
  const pieces = [];
  for (let p = first; p < CX + half + FLOOR_PERIOD; p += FLOOR_PERIOD) {
    for (const [o, [dx, w0, i]] of one.entries()) {
      const b = bucketOf[o];
      const [puffs0, shade0] = [puffs.length, shade.length];
      const w = w0 * k;
      const x0 = p + dx * k + (gMin * k) / 2;
      // The foot nearer or further (more often further), so the rows never line up.
      const dy = size * (100 * rnd(i, 2) - 30);
      // The cap's height: low, seen from high up (the far rows are drawn flatter still: windscreen.js
      // seaSquash, so their tops stay under the deck's far edge).
      const h = flat * w * (0.075 + 0.045 * rnd(i, 3));
      const R = (w * w) / 4 / (2 * h) + h / 2; // its circle
      const dome = (x) => dy - (Math.sqrt(Math.max(0, R * R - (x - x0 - w / 2) ** 2)) - (R - h)); // y of its top edge
      const x1 = x0 + w;
      puffs += `M${R1(x0)} ${R1(dy)}${capTo(x0, dy, x1, dy, h)}Z`;
      // Crown bumps: one middling (a third to a half of the top), and on most tops a small one.
      const u = rnd(i, 4);
      const bumps = [[0.36 + 0.14 * u, 0.22 + 0.2 * u, 0.18]];
      if (u > 0.3) bumps.push([0.15 + 0.08 * u, 0.62 + 0.14 * u, 0.22]);
      // (Its cover, the period's first only: the cap, the crowns and the belly, rowCover.)
      if (p === first) pieces.push(arcPiece(b, x0, dy, x1, dy, h), arcPiece(b, x0, dy, x1, dy, -w * 0.045));
      for (const [bs, at, tall] of bumps) {
        const a = x0 + w * at;
        const e = a + w * bs;
        puffs += `M${R1(a)} ${R1(dome(a))}${capTo(a, dome(a), e, dome(e), w * bs * tall)}Z`;
        if (p === first) pieces.push(arcPiece(b, a, dome(a), e, dome(e), w * bs * tall));
      }
      // The shadow mass: from the foot up to under two-fifths of the cap, its border two or three
      // uneven shallow scallops; and under the foot a low belly.
      const cuts = [0, 0.25 + 0.15 * u, 0.6 + 0.15 * (1 - u), 1].map((f) => x0 + w * f);
      const rim = (x) => dy + 0.38 * (dome(x) - dy);
      shade += `M${R1(x0)} ${R1(dy)}`;
      for (let j = 1; j < cuts.length; j++) shade += capTo(cuts[j - 1], rim(cuts[j - 1]), cuts[j], rim(cuts[j]), h * 0.07);
      shade += `${capTo(x1, dy, x0, dy, w * 0.045)}Z`;
      bucketPuffs[b] += puffs.slice(puffs0);
      bucketShade[b] += shade.slice(shade0);
    }
  }
  return { puffs, shade, bucketPuffs, bucketShade, cover: rowCover(first, pieces) };
}
// Deals a period's tops (one repeatable number each, their order) into `count` buckets as evenly as
// they go: the tops in that order, bucket after bucket, so a share of the buckets keeps that share of the
// tops. Returns each top's bucket.
export function dealBuckets(order, count) {
  const ranked = order.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = Array(order.length).fill(0);
  ranked.forEach(([, i], r) => { out[i] = Math.min(count - 1, Math.floor((r * count) / order.length)); });
  return out;
}
// The same for a whole deck's rows together (orders: each row's), so that, with only a few tops a row,
// each bucket still holds its share of the deck's tops. Returns each row's tops' buckets.
export function dealDeck(orders, count) {
  const all = dealBuckets(orders.flat(), count);
  let at = 0;
  return orders.map((o) => all.slice(at, (at += o.length)));
}

// The old deck (Remy, 20 Nov: "I like the 1,100 fine scallops"; the git tag old-cloud-deck, which drew
// every row of the sea of clouds this way until 20 Nov): small, closely-packed lumps along the row, a
// low scallop of shade under each, now and then a smaller lump riding on top. The same lumps, sizes and
// places as the tag's floorRow; the shade under each lump is its own closed piece (the tag's was one
// joined chain: the same area), so that a weather journey can open gaps between them (src/weather.js):
// the lumps go in runs of two to five, a run in one bucket, so a gap opens a few lumps wide and what is
// left still reads as small lumps. near: the near rows' shade (drawn large: one low scallop from each
// lump to the next, as the tag's).
// One period of the old deck's lumps: [x from its start, radius, index], and each lump's run (two to five
// lumps each, from the period's start; the last run takes what is left).
export function smallLumps(seed) {
  const r = 52;
  const size = (k) => 0.65 + (0.7 * ((k * 7919) % 97)) / 97;
  const one = [];
  for (let x = 0, i = seed; x < FLOOR_PERIOD; i++) {
    const rr = r * size(i);
    one.push([x, rr, i]);
    x += rr * 1.55;
  }
  const runOf = [];
  for (let o = 0, run = 0; o < one.length; run++) {
    const len = 2 + Math.floor(4 * seaHash(seed, run, 11));
    for (let j = 0; j < len && o < one.length; j++, o++) runOf.push(run);
  }
  return { one, runOf, runs: runOf.at(-1) + 1 };
}
// Two tones (docs/archive/2026-11-25-rug-two-tones/), the sketch's three leftovers: the near rows' scallops of
// shade rise only NEAR_SCALLOP of a lump (0.3 until 25 Nov): what peeps between the domes of the row in
// front, the dark V "birds", is smaller; and a run's belly is RUN_BELLY deep (0.6 until 25 Nov): while the
// rug fills in or opens, a run of lumps stands on a shallower dish ("buns on plates"). (No shallower: closed,
// in Nice's descent, the deck would show more under-colour than tests/weather.test.mjs allows - 34 % at
// FL150 with 0.45, 31 % with 0.6, the limit 35 %: the flat sheet between the rows.)
const NEAR_SCALLOP = 0.15;
const RUN_BELLY = 0.45;
// The rug's feet (Remy, 7 Dec: "Q4 rug feet"; docs/2026-12-07-rug-feet/): that rounded foot, as wide as its
// run and RUN_BELLY deep under a band, is right where the rug is closed (packed, on the deck's under-colour,
// it merges into it), but where the rug is open it read as a flat oval dish under each run, a bush's shadow
// on a floor. So a run's foot is in two parts: its narrow foot, always drawn (shade), a low rounded belly
// under each lump (from one lump's start to the next's, FOOT_SAG of that span deep, never deeper than a share
// FOOT_IN of today's foot there), so a run's underside is bumpy and tucked in, never a ruled line; and the rest
// of today's foot (rim: the band and the belly under it), drawn only as much as the rug is closed
// (windscreen.js rugFeet, --rug-feet). Closed, the two together are exactly today's foot. And each run's two
// toes (toe: drawn only as much as the rug is open, --rug-toes): at either end a half-ellipse from the middle
// of the end lump's belly out to the end of the run's outermost dome, as deep as that belly, so where a dome
// ends (straight down at its base, and the near rows' last dome hangs past its scallop) the underside goes
// round it, never a flat base with a square corner (the 7 Dec critic).
export const FOOT_SAG = 0.12;
const FOOT_IN = 0.8;
// The order a run of lumps is dealt in (dealDeck).
export const smallRunOrder = (seed, run) => seaHash(seed, run, 13);
// deal: each run's bucket (dealDeck), else the row's own runs dealt alone.
export function smallRow(seed, half = FLOOR_ROW_HALF, { near = false, buckets = 1, deal = null } = {}) {
  const { one, runOf, runs } = smallLumps(seed);
  const end = one.at(-1)[0] + one.at(-1)[1] * 1.55;
  const k = FLOOR_PERIOD / end;
  const runBucket = deal ?? dealBuckets(Array.from({ length: runs }, (_, run) => smallRunOrder(seed, run)), buckets);
  const bucketPuffs = Array(buckets).fill('');
  const bucketShade = Array(buckets).fill('');
  const bucketGrey = Array(buckets).fill('');
  const bucketRim = Array(buckets).fill('');
  const bucketToe = Array(buckets).fill('');
  // Two tones (Remy, 25 Nov: "C, build it"; docs/archive/2026-11-25-rug-two-tones/): about every other lump a
  // touch greyer (its own path, drawn over the lit ones and under the shade, its colour the deck's
  // --rug-grey), so where lit meets lit the eye still sees where one lump ends: overlapping domes.
  // (Where a run ends and the next, in another bucket, begins, their lumps overlap. Whole, the greyer one
  // is painted over the lit one; in buckets, while the cover moves, the higher bucket is painted on top.
  // So a greyer lump that the buckets would paint under a lit neighbour is lit too: the overlap never
  // changes tone when the deck turns from whole to buckets and back.)
  const greyer = one.map(([, , i]) => seaHash(seed, i, 31) < 0.5);
  for (let again = true; again;) {
    again = false;
    for (let o = 0; o < one.length; o++) {
      const q = (o + 1) % one.length; // (the last lump overlaps the next period's first)
      if (runOf[o] === runOf[q] || greyer[o] === greyer[q]) continue;
      const [g, l] = greyer[o] ? [o, q] : [q, o];
      if (runBucket[runOf[g]] < runBucket[runOf[l]]) { greyer[g] = false; again = true; }
    }
  }
  const first = CX - half - FLOOR_PERIOD;
  // The shade: one piece a run, as the tag's chain of low scallops under its lumps (one from each
  // lump's left foot over to its right, overlapping the next), closed underneath by one low belly from
  // the run's end back to its start: in the open, a run of lumps stands on a rounded foot, never a ruled
  // line; closed up, the next row and the deck's under-colour cover it, as the tag's flat band was.
  const r = 52; // (the lumps' base radius, smallLumps)
  const foot = R1(r * (near ? 0.15 : 0.1));
  const pieces = [];
  // (Its belly as deep at its middle as the tag's flat band reached under the lumps: closed up, the deck
  // shows about as much shade and as little under-colour as the tag's did.)
  for (let p = first; p < CX + half + FLOOR_PERIOD; p += FLOOR_PERIOD) {
    let shade = '';
    let from = 0;
    let to = 0;
    let lows = [];
    let starts = [];
    let ends = 0;
    for (const [o, [dx, rr, i]] of one.entries()) {
      const b = runBucket[runOf[o]];
      const x = p + dx * k;
      let puffs = `M${R1(x)} 0a${R1(rr)} ${R1(rr * 0.82)} 0 0 1 ${R1(2 * rr)} 0Z`;
      // (Its cover, the period's first only: each lump's dome and its bump, each run's foot and belly, rowCover.)
      if (p === first) pieces.push(arcPiece(b, x, 0, x + 2 * rr, 0, rr * 0.82, true));
      if (i % 3 === 0) {
        const s = rr * 0.55;
        puffs += `M${R1(x + rr * 0.5)} ${R1(-rr * 0.55)}a${R1(s)} ${R1(s * 0.85)} 0 0 1 ${R1(2 * s)} 0Z`;
        if (p === first) pieces.push(arcPiece(b, x + rr * 0.5, -rr * 0.55, x + rr * 0.5 + 2 * s, -rr * 0.55, s * 0.85, true));
      }
      if (greyer[o]) bucketGrey[b] += puffs;
      else bucketPuffs[b] += puffs;
      const startsRun = o === 0 || runOf[o - 1] !== runOf[o];
      if (startsRun) { shade = ''; from = x; lows = []; starts = []; ends = x; }
      starts.push(x);
      ends = Math.max(ends, x + 2 * rr);
      if (!near) { shade += `L${R1(x)} ${R1(-rr * 0.12)}a${R1(rr)} ${R1(rr * 0.22)} 0 0 1 ${R1(2 * rr)} 0`; to = x + 2 * rr; }
      else {
        const step = rr * 1.55 * k;
        shade += `L${R1(x)} ${R1(rr * 0.05)}a${R1(step / 2)} ${R1(rr * NEAR_SCALLOP)} 0 0 1 ${R1(step)} 0`;
        to = x + step;
        lows.push([x, x + step, R1(rr * 0.05)]);
      }
      const endsRun = o === one.length - 1 || runOf[o + 1] !== runOf[o];
      if (endsRun) {
        const w = to - from;
        // (The narrow foot: back from the run's end to its start, a low belly under each lump. The rim:
        // today's band and belly under it, so closed the two draw today's foot.)
        const today = (u) => foot + r * RUN_BELLY * Math.sqrt(Math.max(0, 1 - ((2 * (u - from)) / w - 1) ** 2));
        const marks = [...starts.slice(1).filter((u) => u < to), to];
        const bellies = marks.map((bx, j) => {
          const ax = j === 0 ? from : marks[j - 1];
          return [ax, bx, Math.min(FOOT_SAG * (bx - ax), FOOT_IN * Math.min(today(ax + (bx - ax) / 4), today(bx - (bx - ax) / 4)))];
        });
        bucketShade[b] += `M${R1(from)} 0${shade}L${R1(to)} 0${bellies.toReversed().map(([ax, bx, sag]) => capTo(bx, 0, ax, 0, sag)).join('')}Z`;
        // (A near row's rim is today's whole foot, the very same path: its scallops dip below the base line, and a
        // rim from the line would fill the notches between them. A far row's, lighter, from the line: its lumps'
        // undersides above the line are the narrow foot's, the same in both.)
        bucketRim[b] += near ? `M${R1(from)} ${foot}${shade}L${R1(to)} ${foot}a${R1(w / 2)} ${R1(r * RUN_BELLY)} 0 0 1 ${R1(-w)} 0Z`
          : `M${R1(from)} 0H${R1(to)}V${foot}a${R1(w / 2)} ${R1(r * RUN_BELLY)} 0 0 1 ${R1(-w)} 0Z`;
        // (The toes: [x0, x1, depth], half-ellipses under the run's two ends.)
        const [fa, fb, fs] = bellies[0];
        const [la, lb, ls] = bellies.at(-1);
        const toes = [[from, R1((fa + fb) / 2), R1(fs)], [R1((la + lb) / 2), R1(Math.max(ends, to)), R1(ls)]];
        for (const [x0, x1, d] of toes) bucketToe[b] += `M${R1(x0)} 0H${R1(x1)}a${R1((x1 - x0) / 2)} ${d} 0 0 1 ${R1(x0 - x1)} 0Z`;
        if (p === first) {
          for (const [ax, bx, sag] of bellies) pieces.push(arcPiece(b, ax, 0, bx, 0, -sag));
          // (The near rows' scallops reach a little under the base line, each lump's as far as its own.)
          for (const [x0, x1, y1] of lows) pieces.push({ b, x0, x1, y0: 0, y1 });
          pieces.push({ b, x0: from, x1: to, y0: 0, y1: foot, rim: true }, { ...arcPiece(b, from, foot, to, foot, -r * RUN_BELLY, true), rim: true });
          for (const [x0, x1, d] of toes) pieces.push({ ...arcPiece(b, x0, 0, x1, 0, -d, true), toe: true });
        }
      }
    }
  }
  return { puffs: bucketPuffs.join(''), shade: bucketShade.join(''), grey: bucketGrey.join(''), rim: bucketRim.join(''), toe: bucketToe.join(''), bucketPuffs, bucketShade, bucketGrey, bucketRim, bucketToe, cover: rowCover(first, pieces) };
}

// ---- The climb out of Nice, layer by layer (windscreen.js streams each layer's rows towards us
// like the sea of clouds' rows, at the layer's own height: see climbRows there). Every row repeats
// every FLOOR_PERIOD units, so it slides sideways in a turn and wraps without a seam.
// A small repeatable random number in [0, 1) from two integers.
const rnd2 = (seed, k) => ((((seed * 104729 + k * 7919) % 99991) + 99991) % 99991) / 99991;
// The places along one period where something stands: [x from the period's start, width, index],
// each width in [wMin, wMin + wSpread) and the gaps between them in [gMin, gMin + gSpread).
function spread(seed, wMin, wSpread, gMin, gSpread) {
  const out = [];
  let x = gMin / 2;
  for (let i = 0; ; i++) {
    const w = wMin + wSpread * rnd2(seed, 3 * i);
    if (x + w + gMin / 2 > FLOOR_PERIOD) break;
    out.push([x, w, i]);
    x += w + gMin + gSpread * rnd2(seed, 3 * i + 1);
  }
  return out;
}
// Each period's copies from far left to far right of a row half units wide each side.
const periods = (half) => {
  const list = [];
  for (let p = CX - half - FLOOR_PERIOD; p < CX + half + FLOOR_PERIOD; p += FLOOR_PERIOD) list.push(p);
  return list;
};
const ellipse = (cx, cy, rx, ry) => `M${R1(cx - rx)} ${R1(cy)}a${R1(rx)} ${R1(ry)} 0 0 1 ${R1(2 * rx)} 0a${R1(rx)} ${R1(ry)} 0 0 1 ${R1(-2 * rx)} 0Z`;

// Scattered fair-weather cumulus: one row of separate clouds with clear air between them, at unit
// scale, their flat bases on y = 0. Each cloud: a low body, round puffs heaped on it (biggest in
// the middle), and a shaded flat underside. Wider than tall (fair-weather cumulus: drawn at the
// climb's 35 ft a unit, their bases about 6,000 ft and the biggest tops about 10,000).
export const CUMULUS_ROWS = 8;
export function cumulusRow(seed, half = FLOOR_ROW_HALF) {
  const clouds = spread(seed, 150, 240, 260, 700);
  let puffs = '';
  let shade = '';
  for (const p of periods(half)) {
    for (const [dx, w, i] of clouds) {
      const x0 = p + dx;
      const body = w * 0.1;
      puffs += `M${R1(x0)} 0V${R1(-body)}H${R1(x0 + w)}V0Z`;
      const n = 3 + Math.floor(rnd2(seed, 5 * i + 2) * 3);
      for (let j = 0; j < n; j++) {
        const mid = Math.sin((Math.PI * (j + 0.5)) / n); // 1 in the middle, less at the ends
        const r = (w / (n * 1.3)) * (0.55 + 0.45 * mid) * (0.85 + 0.3 * rnd2(seed, 5 * i + j + 3));
        const ry = 0.72 * r;
        const cx = x0 + (w * (j + 0.5)) / n;
        // Resting on the body: no puff hangs below the flat base.
        const lift = Math.max(ry - body, 0) + 0.2 * ry * mid;
        puffs += ellipse(cx, -(body + lift), r, ry);
      }
      // The shaded underside: a flat bottom, its top edge in shallow scallops.
      const s = body * 0.7;
      shade += `M${R1(x0)} 0V${R1(-s)}`;
      const k = Math.max(2, Math.round(w / 60));
      for (let j = 0; j < k; j++) shade += `a${R1(w / (2 * k))} ${R1(s * 0.5)} 0 0 1 ${R1(w / k)} 0`;
      shade += `V0Z`;
    }
  }
  return { puffs, shade };
}

// A high, thin cirrus layer: long wisps in loose groups, at unit scale along y = 0.
export const CIRRUS_ROWS = 6;
export function cirrusRow(seed, half = FLOOR_ROW_HALF) {
  const groups = spread(seed, 380, 700, 200, 900);
  let d = '';
  for (const p of periods(half)) {
    for (const [dx, w, i] of groups) {
      const strands = 2 + Math.floor(rnd2(seed, 4 * i + 2) * 2);
      for (let j = 0; j < strands; j++) {
        const x = p + dx + w * 0.25 * rnd2(seed, 4 * i + j + 3);
        const len = w * (0.55 + 0.45 * rnd2(seed, 4 * i + j + 7));
        const t = 4 + 6 * rnd2(seed, 4 * i + j + 11);
        const y = -j * 14;
        // A thin lens, fuller at its leading end, swept a little upwards.
        d += `M${R1(x)} ${R1(y)}Q${R1(x + len * 0.3)} ${R1(y - t)} ${R1(x + len)} ${R1(y - t * 0.6)}Q${R1(x + len * 0.45)} ${R1(y + t * 0.3)} ${R1(x)} ${R1(y)}Z`;
      }
    }
  }
  return d;
}

// The hills of Provence inland from Nice, as rows of rolling ridges one behind the other, at unit
// scale with the ridge line around y = 0 and the row's ground running on down to LAND_ROW_DEPTH
// (each nearer row covers the foot of the one behind it). On each: dark patches of wood and,
// now and then, a hill village (cream walls, terracotta roofs).
export const LAND_ROWS = 10;
export const LAND_ROW_DEPTH = 700;
// (Their colours are the scenery family's: shapes.ground's hillWalls and hillRoofs.)
export function landRow(seed, half = FLOOR_ROW_HALF) {
  const hills = spread(seed, 160, 260, 0, 40);
  let ridge = '';
  let woods = '';
  let walls = '';
  let roofs = '';
  const all = periods(half);
  // One outline along the whole row (no seams between the periods).
  ridge = `M${R1(all[0])} ${LAND_ROW_DEPTH}L${R1(all[0])} 0`;
  for (const p of all) {
    for (const [dx, w, i] of hills) {
      const h = 14 + 36 * rnd2(seed, 6 * i + 2);
      const x0 = p + dx;
      ridge += `L${R1(x0)} 0Q${R1(x0 + w * 0.5)} ${R1(-2 * h)} ${R1(x0 + w)} 0`;
      if (rnd2(seed, 6 * i + 3) < 0.55) {
        const ww = w * (0.3 + 0.3 * rnd2(seed, 6 * i + 4));
        const wx = x0 + (w - ww) * rnd2(seed, 6 * i + 5);
        woods += `M${R1(wx)} ${R1(-h * 0.35)}q${R1(ww / 2)} ${R1(-h * 0.5)} ${R1(ww)} 0q${R1(-ww / 2)} ${R1(h * 0.9)} ${R1(-ww)} 0Z`;
      }
      if (rnd2(seed, 6 * i + 6) < 0.22) {
        // A perched village near the hilltop: a few houses side by side.
        const cx = x0 + w * (0.35 + 0.3 * rnd2(seed, 6 * i + 7));
        for (let k = 0; k < 4; k++) {
          const hx = cx + (k - 2) * 9 + 3 * rnd2(seed, 6 * i + k + 8);
          const hy = -h * 0.95 + 4 * Math.abs(k - 1.5) + 2;
          walls += `M${R1(hx)} ${R1(hy)}h7v-5h-7Z`;
          roofs += `M${R1(hx - 1)} ${R1(hy - 5)}h9l-2 -3h-5Z`;
        }
      }
    }
  }
  const end = all.at(-1) + FLOOR_PERIOD;
  ridge += `L${R1(end)} 0L${R1(end)} ${LAND_ROW_DEPTH}Z`;
  return { ridge, woods, walls, roofs };
}

// The take-off view's grass: up to the horizon on the left, dipping a little below it on the right
// where the sea shows (depth 1: as at take-off, 0: no sea), x moved by shift px. Wide enough for
// the line-up's turn and the bank.
export const GRASS_EDGE = (shift = 0, depth = 1) => {
  const x = (v) => R1(v + shift);
  return `M${x(-3200)} 300L${x(860)} 300L${x(1000)} ${R1(300 + 6 * depth)}L${x(2100)} ${R1(300 + 18 * depth)}L${x(4800)} ${R1(300 + 48 * depth)}V1400H${x(-3200)}Z`;
};

// (The ground seen below the horizon once airborne at the departure is the land, a plain fill, and the
// sea from the departure kit's look.sea, drawn in perspective by windscreen.js from where we are:
// seaPaths, buildArt's n.below and n.seaTop.)

// The arrival's ground: French fields on the way into Paris, late morning (its colours the scenery
// family's, shapes.ground: GROUND_FIELDS crop colours, the base under them, the hedges, the river,
// the villages' walls and roofs): rows of the patchwork stream towards us
// like the cloud floor's rows. One row at unit scale has its far edge at y = 0 and its near edge
// at FIELD_ROW_DEPTH; its field edges all run towards (CX, -FIELD_EYE), which windscreen.js puts
// on the horizon, so the edges converge on the vanishing point like real ground lines.
export const FIELD_ROWS = 8;
export const FIELD_EYE = 90;
export const FIELD_ROW_DEPTH = 44;
// The patchwork goes on far enough out to either side to fill the windscreen and the side window
// whatever the heading (the rows slide by the turn: up to half a turn, about 1,450 px, at the far
// rows' 1/11 scale): FIELD_SPAN lateral lines. Far out to the side the field edges would run almost
// flat towards the vanishing point (the wide view's own stretch), long smooth bands: beyond
// FIELD_SHEAR lines out they lean no more than that, so the fields there stay fields. They grow a
// little wider out to the sides (FIELD_GROW of a line per line out), fewer of them to draw.
export const FIELD_SPAN = 380;
// The ground's near rows (windscreen.js groundNearRows): the same ground, nearer than the far rows,
// down to anything a window can show (under us, in a bank, in the side window). Built once from the
// family's ground like the far rows, twice as deep (four bands: GROUND_NEAR_DEPTH), so fewer of them
// cover every depth; GROUND_NEAR_SPAN lateral lines either side (they are drawn at most 1 / 4 as far as
// a far row's farthest, and put back where they start each time round).
export const GROUND_NEAR_ROWS = 8;
export const GROUND_NEAR_DEPTH = 88;
export const GROUND_NEAR_SPAN = 130;
export const GROUND_NEAR_CITY = 90;
// Out to the sides a near row is seen only at a slant: its fields grow wider faster, a city's street
// lights further apart, than a far row's (fewer of them to draw).
export const GROUND_NEAR_GROW = 0.1;
export const GROUND_NEAR_SPREAD = 0.15;
export const FIELD_SHEAR = 8;
export const FIELD_GROW = 0.03;
// A small repeatable random number in [0, 1) from an integer.
const hash = (k) => (((k * 7919 + 104729) % 9973) * 7 % 9973) / 9973;
// A ground quad between lateral lines a0 and a1 (the line x = CX + a (EYE + y)) and depths y0, y1.
export const fieldX = (a, y) => CX + a * FIELD_EYE + Math.max(-FIELD_SHEAR, Math.min(FIELD_SHEAR, a)) * y;
const groundQuad = (a0, a1, y0, y1) => {
  const x = (a, y) => R1(fieldX(a, y));
  return `M${x(a0, y0)} ${y0}L${x(a1, y0)} ${y0}L${x(a1, y1)} ${y1}L${x(a0, y1)} ${y1}Z`;
};
// A house standing at lateral line a, its front on the ground at depth y (unit scale): a wall
// HOUSE_WALL px high, then a hipped roof HOUSE_ROOF px high, slightly overhanging.
export const HOUSE_WALL = 2.6;
export const HOUSE_ROOF = 1.8;
export function house(a, y, span) {
  const x0 = R1(CX + a * (FIELD_EYE + y));
  const x1 = R1(CX + (a + span) * (FIELD_EYE + y));
  const w = x1 - x0;
  const base = R1(y);
  const top = R1(y - HOUSE_WALL);
  return {
    walls: `M${x0} ${base}H${x1}V${top}H${x0}Z`,
    roof: `M${R1(x0 - 0.1 * w)} ${top}H${R1(x1 + 0.1 * w)}L${R1(x1 - 0.2 * w)} ${R1(top - HOUSE_ROOF)}H${R1(x0 + 0.2 * w)}Z`,
  };
}
// A row's bands of ground, each FIELD_ROW_DEPTH / 2 deep: [band, y0, y1] (two for a far row; a near
// row, GROUND_NEAR_DEPTH deep, has four).
const rowBands = (depth) => Array.from({ length: Math.max(1, Math.round(depth / (FIELD_ROW_DEPTH / 2))) }, (_, band) => [band, band * FIELD_ROW_DEPTH / 2, (band + 1) * FIELD_ROW_DEPTH / 2]);
// span: lateral lines either side (FIELD_SPAN for the far rows); depth: the row's depth at unit scale.
// grow: how much wider the fields get per lateral line out (FIELD_GROW for the far rows).
export function fieldRow(seed, { span = FIELD_SPAN, depth = FIELD_ROW_DEPTH, grow = FIELD_GROW, calm = null } = {}) {
  if (calm) return calmFieldRow(seed, { span, depth, grow, calm });
  const colours = Array.from({ length: GROUND_FIELDS }, () => '');
  let hedges = '';
  let village = '';
  let roofs = '';
  // Two bands of fields, each with its own field edges: narrow ahead, wider out to the sides.
  // Wide enough to fill the view far out even slid sideways in a turn (FIELD_SPAN lateral lines).
  for (const [band, y0, y1] of rowBands(depth)) {
    let k = seed * 31 + band * 977;
    let a = -span - 3 * hash(k);
    while (a < span) {
      const width = (1.3 + grow * Math.abs(a)) * (0.6 + 0.8 * hash(k + 1));
      const b = Math.min(span, a + width);
      colours[Math.floor(hash(k + 2) * GROUND_FIELDS)] += groundQuad(a, b, y0, y1);
      if (hash(k + 3) < 0.45) hedges += groundQuad(b - 0.035, b + 0.035, y0, y1);
      a = b;
      k += 5;
    }
    hedges += groundQuad(-span - 6, span + 6, y0, y0 + 1.4);
  }
  // Now and then a village: a few small houses standing on the ground, cream walls under brown-red
  // roofs. Seen from a few thousand feet they are little blocks about twice as wide as they are tall;
  // drawn as long flat strips they looked like red and white light bars lying in the fields.
  if (seed % 3 === 1) {
    const centre = (hash(seed) - 0.5) * 10;
    for (let i = 0; i < 9; i++) {
      const a = centre + (hash(seed * 13 + i) - 0.5) * 2.4;
      const y = 6 + (depth - 14) * hash(seed * 17 + i);
      const { walls, roof } = house(a, y, 0.08 + 0.05 * hash(seed * 19 + i));
      village += walls;
      roofs += roof;
    }
  }
  return { colours, hedges, village, roofs };
}
// Calmer fields (a family's shapes.ground.calm, src/scenery.js calmProblems; Remy on the stand-in arrival
// into Montréal, 25 Nov: "too busy and stripy"): fewer, larger fields, fewer colour changes from one
// to the next, the autumn in the woodlots and the field edges rather than in every field. In the same
// frame as fieldRow (so the rows stream, slide and converge the same way). Its settings:
//   width   how much wider the fields are than fieldRow's;
//   weights how often each of the GROUND_FIELDS colours is a field (0: never);
//   stay    the chance a field keeps the colour of the one before it (one large field, not two);
//   across  strips across each band (1: none; more: the rangs, long lots lying across our way);
//   hedges  the share of field edges with a tree line (ground.hedge);
//   rangs   every how many lateral lines a wooded band runs along the ground (the woods at the end of
//           each rang), 0 for none; rangWood its width in lateral lines;
//   woods   the share of fields with a woodlot (a soft blob) on them; woodSize how big;
//   woodColours the woodlots' and wooded bands' colours (up to WOOD_COLOURS), drawn in that order.
// hash is consumed in its own way here (seeded): the calm ground's places are its own, not fieldRow's.
export const WOOD_COLOURS = 4;
export const WOOD_ACROSS = 0.02;
function calmFieldRow(seed, { span, depth, grow, calm }) {
  const colours = Array.from({ length: GROUND_FIELDS }, () => '');
  const woods = Array.from({ length: Math.min(WOOD_COLOURS, calm.woodColours?.length ?? 0) }, () => '');
  let hedges = '';
  const r = seeded(seed * 97 + 13);
  const weights = calm.weights ?? Array.from({ length: GROUND_FIELDS }, () => 1);
  const total = weights.reduce((s, w) => s + w, 0) || 1;
  const pick = () => {
    let u = r() * total;
    for (let c = 0; c < weights.length; c++) { u -= weights[c]; if (u < 0) return c; }
    return weights.findLastIndex((w) => w > 0);
  };
  const woodPick = () => Math.floor(r() * woods.length);
  const across = Math.max(1, Math.round(calm.across ?? 1));
  const width = calm.width ?? 1;
  for (const [, b0, b1] of rowBands(depth)) {
    for (let s = 0; s < across; s++) {
      const y0 = b0 + ((b1 - b0) * s) / across;
      const y1 = b0 + ((b1 - b0) * (s + 1)) / across;
      let a = -span - 3 * r();
      let colour = pick();
      while (a < span) {
        const w = width * (1.3 + grow * Math.abs(a)) * (0.6 + 0.8 * r());
        const b = Math.min(span, a + w);
        if (r() >= (calm.stay ?? 0)) colour = pick();
        colours[colour] += groundQuad(a, b, y0, y1);
        if (r() < (calm.hedges ?? 0) * 0.5) hedges += groundQuad(b - 0.035, b + 0.035, y0, y1);
        if (woods.length && r() < (calm.woods ?? 0)) {
          const size = calm.woodSize ?? 1;
          // (Seen at a slant a round wood is wider than deep on the glass, but not a lens: WOOD_ACROSS
          // lateral lines across for every unit of depth.)
          // (High in the band, where the next row nearer, painted over this one's foot, leaves it in view:
          // a wood low in the band was cut by it into a sliver.)
          const hy = Math.min(0.25 * (y1 - y0), 6 * size);
          woods[woodPick()] += blob((a + b) / 2 + (r() - 0.5) * 0.4 * (b - a), y0 + (y1 - y0) * (0.2 + 0.15 * r()), Math.min(0.45 * (b - a), WOOD_ACROSS * hy * (FIELD_EYE + y0) / FIELD_EYE), hy, Math.floor(r() * 9973), depth);
        }
        a = b;
      }
      // A tree line across between strips, now and then (the lots' long edges).
      if (s > 0 && r() < (calm.hedges ?? 0)) hedges += groundQuad(-span - 6, span + 6, y0, y0 + (across > 1 ? 0.6 : 1.4));
    }
    if (across === 1) hedges += groundQuad(-span - 6, span + 6, b0, b0 + 1.4);
  }
  // The wooded bands along the ground, where each rang's lots end: a chain of soft blobs down a
  // lateral line, a few gaps in it, in the woods' colours.
  if (calm.rangs > 0 && woods.length) {
    const wide = calm.rangWood ?? 0.8;
    const first = Math.ceil(-span / calm.rangs) * calm.rangs;
    for (let line = first; line < span; line += calm.rangs) {
      const at = line + (r() - 0.5) * 0.3 * calm.rangs;
      const half = (wide * (1 + grow * Math.abs(at))) / 2;
      // (Each blob long along our way and narrow across, overlapping the next: a band, not a dash.)
      for (let y = 4; y < depth - 2; y += 8) {
        if (r() < 0.15) continue;
        woods[woodPick()] += blob(at + (r() - 0.5) * 0.4 * half, y + 2 * r(), half * (0.8 + 0.4 * r()), 6 + 3 * r(), Math.floor(r() * 9973), depth);
      }
    }
  }
  return { colours, hedges, village: '', roofs: '', woods };
}

// The city's own rows (the arrival's map): a town seen from a few thousand feet in autumn, its streets'
// and parks' trees as soft patches over the streets' and gardens' muted ground, in the same frame as
// fieldRow (so the rows stream, slide and converge the same way), one path a colour (GROUND_FIELDS of
// them: src/arrival-map.js mapColours). TOWN_DOTS dots a far row (TOWN_NEAR_DOTS a near one),
// more of them near the middle, where a row is seen nearest; each TOWN_ACROSS lateral lines across for a
// unit of its depth, so seen at a slant it is a little wider than deep, not a long lens.
export const TOWN_DOTS = 110;
// (A near row is seen nearer and bigger: fewer, TOWN_NEAR_DOTS, cover it.)
export const TOWN_NEAR_DOTS = 80;
// Out to the side only as far as a row is seen (a far row about 45 lateral lines either side of the nose, a
// near one about 20): the dots go where the eye is, and a wide turn shows the town's plain ground there.
export const TOWN_SPAN = 45;
export const TOWN_NEAR_SPAN = 20;
export const TOWN_ACROSS = 0.018;
// A town of blocks (a ground's town) out to the side a little further (its plain ground beyond, the
// blocks' average colour, a distant blur of them).
export const TOWN_BLOCK_SPAN = 70;
export const TOWN_BLOCK_NEAR_SPAN = 45;
export function townRow(seed, { span = 150, depth = FIELD_ROW_DEPTH, grow = FIELD_GROW, count = TOWN_DOTS } = {}) {
  const r = seeded(seed * 53 + 7);
  const out = Array.from({ length: GROUND_FIELDS }, () => '');
  // Each a soft irregular patch (a park, a wooded street, a block of gardens: blob), a little wider than
  // deep on the glass, more of them near the middle, where the row is seen nearest.
  for (let i = 0; i < count; i++) {
    const a = (r() < 0.5 ? -1 : 1) * span * r() ** 1.3;
    const hy = depth > FIELD_ROW_DEPTH ? 3 + 5 * r() : 2 + 3 * r();
    const y = Math.max(hy, Math.min(depth - hy, 2 + (depth - 4) * r()));
    const wa = TOWN_ACROSS * hy * (1 + r()) * (1 + 0.5 * grow * Math.abs(a)) * (FIELD_EYE + y) / FIELD_EYE;
    const slot = Math.min(GROUND_FIELDS - 1, Math.floor(r() ** 1.3 * GROUND_FIELDS));
    out[slot] += blob(a, y, wa, hy, Math.floor(r() * 9973), depth);
  }
  return out;
}
// A town's ground as blocks between streets (the ground's town's blocks: src/scenery.js
// blocksProblems; Remy on stage 3's sheet, 25 Nov: "something more urban and classic"), in the same frame
// as fieldRow (so the rows stream, slide and converge the same way, the avenues running to the vanishing
// point): the blocks tile the row like fields (one path a colour, GROUND_FIELDS of them), the streets
// drawn over their edges (hedges: the street colour), then the roofs on the blocks (lots: small flat
// shapes, up to LOT_COLOURS colours), the trees (woods: parks and street trees, up to WOOD_COLOURS) and
// a few houses standing (village and roofs, as fieldRow's). Its settings:
//   width   a block's width in lateral lines ahead (wider out to the sides by grow, as fields are);
//   jitter  how much the widths vary (0: a regular grid; 0.8: fieldRow's quilt);
//   rows    blocks down each band (cross streets between them);
//   street  an avenue's width in lateral lines; cross a cross street's depth (unit px);
//   weights how often each block colour is a block; stay the chance a block keeps the last one's;
//   park    the block colour that is a park (no roofs, more trees), -1 for none;
//   lots    roofs across a block (0: none), lotSpan the lateral lines either side they go out to;
//   lotColours their colours; trees the share of blocks with a tree, woodColours theirs;
//   houses  houses standing in each row, near the middle;
//   vary    how irregular the grid is (0: as above; up to 1): neighbourhoods of wider and narrower
//           blocks, leafier or more built-up (their colours, trees and roofs), lines of blocks of
//           uneven depth, now and then two blocks with no street between them, a wider avenue, and
//           the cross streets broken here and there (Remy on stage 3's sheet: "like a board game").
export const LOT_COLOURS = 4;
// A slow, smooth value in [0, 1) along the lateral lines (a neighbourhood's), from integer cells
// CELL lines wide, eased between them: the same for every block in about one cell.
const BLOCK_CELL = 5;
const slowNoise = (a, k) => {
  const u = a / BLOCK_CELL;
  const i = Math.floor(u);
  const t = u - i;
  const e = t * t * (3 - 2 * t);
  return hash(k + i * 31 + 100000) * (1 - e) + hash(k + (i + 1) * 31 + 100000) * e;
};
export function blockRow(seed, { span = FIELD_SPAN, depth = FIELD_ROW_DEPTH, grow = FIELD_GROW, blocks }) {
  const colours = Array.from({ length: GROUND_FIELDS }, () => '');
  const lots = Array.from({ length: Math.min(LOT_COLOURS, blocks.lotColours?.length ?? 0) }, () => '');
  const woods = Array.from({ length: Math.min(WOOD_COLOURS, blocks.woodColours?.length ?? 0) }, () => '');
  let hedges = '';
  let village = '';
  let roofs = '';
  const r = seeded(seed * 89 + 29);
  const weights = blocks.weights ?? Array.from({ length: GROUND_FIELDS }, () => 1);
  const total = weights.reduce((s, w) => s + w, 0) || 1;
  const pick = () => {
    let u = r() * total;
    for (let c = 0; c < weights.length; c++) { u -= weights[c]; if (u < 0) return c; }
    return weights.findLastIndex((w) => w > 0);
  };
  const jitter = blocks.jitter ?? 0.3;
  const down = Math.max(1, Math.round(blocks.rows ?? 1));
  const street = blocks.street ?? 0.05;
  const cross = blocks.cross ?? 1;
  const nLots = Math.round(blocks.lots ?? 0);
  const lotSpan = blocks.lotSpan ?? span;
  const park = blocks.park ?? -1;
  const vary = blocks.vary ?? 0;
  const k0 = seed * 211;
  // A neighbourhood's colour: leafier ones lean to the park's and the first colour, built-up ones
  // to the others (weights eased by the slow noise, so a block's tone follows its district's).
  const pickIn = (leafy) => {
    if (vary <= 0) return pick();
    const lean = (leafy - 0.5) * 2 * vary;
    const w = weights.map((v, c) => v * Math.max(0.15, 1 + (c === park || c === 0 ? lean : -0.6 * lean)));
    let u = r() * w.reduce((t, v) => t + v, 0);
    for (let c = 0; c < w.length; c++) { u -= w[c]; if (u < 0) return c; }
    return w.findLastIndex((v) => v > 0);
  };
  let band = 0;
  for (const [, b0, b1] of rowBands(depth)) {
    band++;
    // (The lines of blocks of uneven depth: the cuts between them moved a little, the same across the row.)
    const cuts = Array.from({ length: down + 1 }, (_, s) => (s === 0 || s === down || vary <= 0 ? s / down : (s + (r() - 0.5) * 0.5 * vary) / down));
    for (let s = 0; s < down; s++) {
      const y0 = b0 + (b1 - b0) * cuts[s];
      const y1 = b0 + (b1 - b0) * cuts[s + 1];
      const kl = k0 + band * 97 + s * 13;
      let a = -span - (blocks.width ?? 1) * r();
      let colour = pick();
      while (a < span) {
        const grown = 1 + grow * Math.abs(a) / 1.3;
        // (A district's blocks wider or narrower than the next one's.)
        const district = vary > 0 ? 1 + vary * (slowNoise(a, kl) - 0.5) : 1;
        const w = (blocks.width ?? 1) * grown * district * (1 - jitter / 2 + jitter * r());
        const b = Math.min(span, a + w);
        const leafy = vary > 0 ? slowNoise(a + 2.5, kl + 7) : 0.5;
        if (r() >= (blocks.stay ?? 0)) colour = pickIn(leafy);
        colours[colour] += groundQuad(a, b, y0, y1);
        // (Now and then two blocks with no street between them, now and then a wider avenue.)
        const gap = vary > 0 ? r() : 1;
        const half = gap < 0.12 * vary ? 0 : (street * grown * (gap > 1 - 0.08 * vary ? 1.9 : 1)) / 2;
        if (half > 0) hedges += groundQuad(b - half, b + half, y0, y1);
        // The roofs: a row of small flat shapes along the block's street side, a garden between them
        // (fewer in a leafy district, more in a built-up one).
        const here = vary > 0 ? Math.max(1, Math.round(nLots + vary * 1.6 * (0.5 - leafy))) : nLots;
        if (colour !== park && lots.length && nLots > 0 && Math.abs(a) < lotSpan) {
          const lw = (b - a - 2 * half) / here;
          for (let i = 0; i < here; i++) {
            if (r() < 0.3) continue;
            const la = a + half + lw * (i + 0.12 + 0.1 * r());
            const lb = a + half + lw * (i + 0.78 + 0.1 * r());
            const ly0 = y0 + cross + (y1 - y0 - cross) * (0.08 + 0.12 * r());
            const ly1 = y0 + cross + (y1 - y0 - cross) * (0.45 + 0.4 * r());
            lots[Math.floor(r() * lots.length)] += groundQuad(la, lb, ly0, ly1);
          }
        }
        // The trees: a park's few big ones, a street tree now and then on a block's corner (more of
        // them in a leafy district).
        if (woods.length && (colour === park || r() < (blocks.trees ?? 0) * (vary > 0 ? 0.6 + 1.4 * leafy : 1))) {
          const big = colour === park;
          // (A park's trees: with a varied grid, more of them and smaller, a clump of trees rather than a
          // few flat discs, which read as counters on a felt tile.)
          const clump = big && vary > 0;
          for (let t = clump ? 6 : big ? 3 : 1; t > 0; t--) {
            const hy = Math.min(0.22 * (y1 - y0), clump ? 2 : big ? 3.5 : 2);
            const y = y0 + cross + hy + (y1 - y0 - cross - 2 * hy) * (big ? r() : 0.15 * r());
            const ac = big ? a + (b - a) * (0.2 + 0.6 * r()) : b - half - 0.5 * (b - a) * 0.15;
            woods[Math.floor(r() * woods.length)] += blob(ac, y, Math.min(0.3 * (b - a), WOOD_ACROSS * hy * 1.4 * (FIELD_EYE + y) / FIELD_EYE), hy, Math.floor(r() * 9973), depth);
          }
        }
        a = b;
      }
      // The cross street along the top of each line of blocks (broken here and there when the grid
      // varies: a long block or a park running through to the next line).
      if (vary <= 0) hedges += groundQuad(-span - 6, span + 6, y0, y0 + cross);
      else {
        let from = -span - 6;
        for (let at = from; at < span + 6;) {
          const run = (4 + 14 * r()) * (blocks.width ?? 1) * (1 + grow * Math.abs(at) / 1.3);
          if (r() < 0.22 * vary && at > from) {
            hedges += groundQuad(from, at, y0, y0 + cross);
            from = at + (blocks.width ?? 1) * (1 + grow * Math.abs(at) / 1.3) * (0.8 + 0.6 * r());
            at = from;
          } else at += run;
        }
        if (from < span + 6) hedges += groundQuad(from, span + 6, y0, y0 + cross);
      }
    }
  }
  // A few houses standing, as fieldRow's villages (cream walls, the ground's roofs), near the middle.
  for (let i = 0; i < (blocks.houses ?? 0); i++) {
    const at = (r() < 0.5 ? -1 : 1) * Math.min(span, 20) * r() ** 1.4;
    const y = 4 + (depth - 8) * r();
    // (Narrower than a village's: low on the final the town's rows are widened (windscreen.js townStretch).)
    const { walls, roof } = house(at, y, 0.035 + 0.03 * r());
    village += walls;
    roofs += roof;
  }
  return { colours, hedges, village, roofs, woods, lots };
}
let cityClips = 0;
// A calm row's woodlots, one path a colour (none for any other ground).
function woodsArt(make, row, woods, calm) {
  (woods ?? []).forEach((d, c) => { if (d) make('path', { d, fill: calm.woodColours[c] }, row); });
}
// A row of blocks (blockRow) drawn for a ground-like g (its fields, hedge for the streets, walls and
// roofs, blocks): the blocks, their roofs, the streets over their edges, the trees, the houses standing.
function blockRowArt(make, row, art, g) {
  art.colours.forEach((d, c) => { if (d) make('path', { d, fill: g.fields[c] }, row); });
  art.lots.forEach((d, c) => { if (d) make('path', { d, fill: g.blocks.lotColours[c] }, row); });
  make('path', { d: art.hedges, fill: g.hedge }, row);
  woodsArt(make, row, art.woods, g.blocks);
  if (art.village) { make('path', { d: art.village, fill: g.walls }, row); make('path', { d: art.roofs, fill: g.roofs }, row); }
}

// The other kind of ground (a family's shapes.ground.kind 'patches': lava, old snow, moss): rounder,
// irregular patches instead of the fields' squares, in the same frame as fieldRow (so the rows
// stream, slide and converge on the vanishing point the same way), over the base colour (the
// black lava itself). Each patch is a rounded blob of PATCH_POINTS points, its radius jittered, in
// lateral lines and depth, so it lies flat on the ground in perspective. The cracks (hedges' colour)
// are thin dark slivers here and there; a village, as in fieldRow.
const PATCH_POINTS = 9;
function blob(a, y, wa, hy, k, depth = FIELD_ROW_DEPTH) {
  const pts = [];
  for (let i = 0; i < PATCH_POINTS; i++) {
    const t = (2 * Math.PI * i) / PATCH_POINTS + hash(k + 11) * 0.7;
    const r = 0.65 + 0.5 * hash(k + 13 * i + 17);
    pts.push([a + wa * r * Math.cos(t), Math.max(0, Math.min(depth, y + hy * r * Math.sin(t)))]);
  }
  // Smooth: through the midpoints, each point a control point (rounded corners, no straight edges).
  const xy = ([pa, py]) => `${R1(fieldX(pa, py))} ${R1(py)}`;
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  let d = `M${xy(mid(pts.at(-1), pts[0]))}`;
  for (let i = 0; i < pts.length; i++) d += `Q${xy(pts[i])} ${xy(mid(pts[i], pts[(i + 1) % pts.length]))}`;
  return `${d}Z`;
}
// cover: the share of slots with a patch (0.8: most, the lava between; low: a snowfield, a few dark
// rocks showing through), cracks: the share with a thin dark crack (0.2). From the family's ground
// (src/scenery.js); hash is consumed the same whatever they are, so the patches left keep their places.
export const PATCH_COVER = 0.8;
export const PATCH_CRACKS = 0.2;
// width: the slots' width as a share of the fields' (smaller: a finer texture, the city's trees).
export function patchRow(seed, { cover = PATCH_COVER, cracks = PATCH_CRACKS, span = FIELD_SPAN, depth = FIELD_ROW_DEPTH, grow = FIELD_GROW, width: slot = 1 } = {}) {
  const colours = Array.from({ length: GROUND_FIELDS }, () => '');
  let hedges = '';
  for (const [band, y0, y1] of rowBands(depth)) {
    let k = seed * 31 + band * 977;
    let a = -span - 3 * hash(k);
    while (a < span) {
      const width = slot * (1.3 + grow * Math.abs(a)) * (0.6 + 0.8 * hash(k + 1));
      const b = Math.min(span, a + width);
      // Most slots a patch (a few left bare: the lava between), each a little off the slot's middle.
      if (hash(k + 4) < cover) {
        const yc = y0 + (y1 - y0) * (0.3 + 0.4 * hash(k + 5));
        colours[Math.floor(hash(k + 2) * GROUND_FIELDS)] += blob((a + b) / 2 + (hash(k + 6) - 0.5) * 0.3 * width, yc, 0.5 * width * (0.7 + 0.5 * hash(k + 7)), (y1 - y0) * (0.35 + 0.3 * hash(k + 8)), k, depth);
      }
      if (hash(k + 3) < cracks) hedges += groundQuad(b - 0.02, b + 0.02, y0 + 2, y1 - 2);
      a = b;
      k += 5;
    }
  }
  const { village, roofs } = fieldRow(seed, { span, depth, grow });
  return { colours, hedges, village, roofs };
}
// A river winding across one of the rows (unit scale, same frame as fieldRow).
export function riverPath(seed) {
  const pts = [];
  const reach = FIELD_SPAN * FIELD_EYE + FIELD_SHEAR * FIELD_ROW_DEPTH;
  for (let x = CX - reach; x <= CX + reach; x += 160) {
    const u = (x - CX) / 800;
    pts.push([x, 22 + 9 * Math.sin(u * 1.3 + seed) + 4 * Math.sin(u * 3.1 + 2 * seed)]);
  }
  const top = pts.map(([x, y]) => `${R1(x)} ${R1(y - 2.2)}`).join('L');
  const bottom = pts.slice().reverse().map(([x, y]) => `${R1(x)} ${R1(y + 2.2)}`).join('L');
  return `M${top}L${bottom}Z`;
}

// The third kind of ground (a family's shapes.ground.kind 'city': skylines at night): a city's carpet
// of lights seen from the approach, in the same frame as fieldRow (so the rows stream, slide and
// converge on the vanishing point the same way), over the ground's dark base. No fills between the
// lights: the rows overlap (each nearer row over the foot of the one behind it), so the lights grow
// denser towards the horizon, as a city's do. In each row: cross streets (rows of sodium dots across,
// spaced wider out to the sides, where they are only ever seen far off and small), avenues running
// towards the horizon (brighter dots, along lateral lines), and the place's river (its landmark's
// river: [where, half width] in lateral lines, straight, so it runs on unbroken from row to row
// towards the vanishing point), the lights left out over it. Out to CITY_REACH lateral lines either
// side; beyond, the dark ground. Its colours are the light's (the sets' street, windowsWarm and river).
export const CITY_REACH = 44;
// A seeded random sequence in [0, 1) (mulberry32): the towers' windows and the city's lights need one
// without hash's regular steps, which show as stripes in a grid.
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CITY_STREETS = [3, 14, 25, 36];
// reach: lateral lines either side (CITY_REACH for the far rows); depth: the row's depth at unit scale
// (its cross streets every FIELD_ROW_DEPTH / 4 or so down it).
// spread: how much further apart the street lights get per lateral line out (0.05 for the far rows);
// gap: the avenues' lights this many times further apart down the row (1 for the far rows).
export function cityRow(seed, river = null, { reach = CITY_REACH, depth = FIELD_ROW_DEPTH, spread = 0.05, gap = 1 } = {}) {
  let streets = '';
  let avenues = '';
  const r = seeded(seed * 131 + 7);
  const wet = river ? (a, w) => a + w > river[0] - river[1] - 0.06 && a < river[0] + river[1] + 0.06 : () => false;
  // A light at lateral line a, depth y: w wide (unit px), h tall.
  const dot = (a, y, w, h) => `M${R1(fieldX(a, y))} ${R1(y)}h${R1(w)}v${R1(h)}h${R1(-w)}Z`;
  for (const y0 of CITY_STREETS.flatMap((y) => rowBands(depth).filter(([band]) => band % 2 === 0).map(([, top]) => top + y))) {
    const y = y0 + 4 * r();
    let a = -reach - r();
    while (a < reach) {
      const out = Math.abs(a);
      const w = 1.7 * (1 + 0.06 * out);
      const lit = r() < 0.8;
      const dy = 1.4 * (r() - 0.5);
      if (lit && !wet(a, w / (FIELD_EYE + y))) streets += dot(a, y + dy, w, 1.2 + 0.03 * out);
      a += (0.17 + spread * out) * (0.6 + 0.8 * r());
    }
  }
  for (let a = -14 + r(); a < 14; a += 1 + 0.7 * r()) {
    if (wet(a, 0.02)) continue;
    for (let y = 1 + 2 * r(); y < depth - 1; y += gap * (2.4 + 1.6 * r())) {
      if (r() < 0.75) avenues += dot(a, y, 1.6, 1.4);
    }
  }
  return { streets, avenues };
}
// The place's river under the city's rows: lateral lines a0..a1 run straight to the vanishing point
// whatever the row (each row's x is CX + a (y - HORIZON) on screen), so it is one shape, drawn once,
// from the horizon to the bottom of the view (panned with the rows: windscreen.js).
export function cityRiver([at, half], bottom = H + 400) {
  const x = (a, y) => R1(CX + a * (y - HORIZON));
  return `M${x(at - half, HORIZON)} ${HORIZON}L${x(at + half, HORIZON)} ${HORIZON}L${x(at + half, bottom)} ${bottom}L${x(at - half, bottom)} ${bottom}Z`;
}

// Paris on the horizon, poster style: a low city, a few towers to the left, a dome on a hill to
// the right, and a small generic iron tower. Drawn with its base a little below the horizon.
const B = HORIZON + 4;
export const PARIS_BASE = B;
const cityBand = () => {
  let d = `M960 ${B}`;
  let x = 960;
  let k = 3;
  while (x < 1500) {
    const h = 3 + 6 * hash(k) + (x > 1120 && x < 1400 ? 3 : 0);
    const w = 10 + 16 * hash(k + 1);
    d += `L${R1(x)} ${R1(B - 4 - h)}L${R1(x + w)} ${R1(B - 4 - h)}`;
    x += w;
    k += 2;
  }
  return `${d}L1500 ${B}Z`;
};
const TOWERS = [[1046, 7, 24], [1056, 9, 34], [1068, 6, 28], [1077, 8, 40], [1088, 6, 22], [1172, 9, 30]]
  .map(([x, w, h]) => `M${x} ${B}V${B - h}H${x + w}V${B}Z`).join('');
const HILL = `M1340 ${B}Q1390 ${B - 22} 1440 ${B}Z`;
const DOME = `M1381 ${B - 13}a9 8 0 0 1 18 0ZM1387 ${B - 20}h6v-4h-6ZM1389.4 ${B - 24}v-5h1.2v5Z`;
// The iron tower: legs with an arch, a waist between the platforms, then the needle (about 62 px).
const ironTower = (x0) => {
  const X = (dx) => R1(x0 + dx);
  return `M${X(-11)} ${B}Q${X(-6.5)} ${B - 12} ${X(-4.4)} ${B - 16}H${X(-5.6)}V${B - 18.5}H${X(5.6)}V${B - 16}H${X(4.4)}Q${X(6.5)} ${B - 12} ${X(11)} ${B}`
    + `H${X(7)}Q${X(0)} ${B - 11} ${X(-7)} ${B}Z`
    + `M${X(-4.2)} ${B - 18.5}L${X(-2.6)} ${B - 31}H${X(-3.4)}V${B - 33}H${X(3.4)}V${B - 31}H${X(2.6)}L${X(4.2)} ${B - 18.5}Z`
    + `M${X(-2.4)} ${B - 33}L${X(-0.6)} ${B - 57}V${B - 62}H${X(0.6)}V${B - 57}L${X(2.4)} ${B - 33}Z`;
};
export const IRON_TOWER_X = 1250;

// Taxiway signs, poster style, drawn at 40 units to the metre with the base of the posts at 0:
// a location sign (yellow on black, with a yellow border) and a direction sign (black on yellow,
// with an arrow) side by side; and the red runway sign. windscreen.js sets the words and lays the
// panels out to fit them.
export const SIGN_YELLOW = '#F2C230';
export const SIGN_RED = '#C8323C';
const SIGN_BLACK = '#16181F';
const SIGN_FONT = 'Helvetica, Arial, sans-serif';
export const SIGN_FONT_SIZE = 28;
export const SIGN_CHAR = 18; // about a bold character's width at that size
function taxiSignArt(make, parent) {
  const g = make('g', {}, parent);
  const part = (tag, attrs) => make(tag, attrs, g);
  return {
    g,
    posts: part('path', { fill: '#2A2E3A' }),
    locBorder: part('rect', { y: -84, height: 44, rx: 2, fill: SIGN_YELLOW }),
    loc: part('rect', { y: -81, height: 38, rx: 1, fill: SIGN_BLACK }),
    locText: part('text', { y: -52, 'text-anchor': 'middle', fill: SIGN_YELLOW, 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': SIGN_FONT_SIZE }),
    dir: part('rect', { y: -84, height: 44, rx: 2, fill: SIGN_YELLOW }),
    dirText: part('text', { y: -52, 'text-anchor': 'middle', fill: SIGN_BLACK, 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': SIGN_FONT_SIZE }),
    arrow: part('path', { fill: SIGN_BLACK }),
  };
}
function runwaySignArt(make, parent) {
  const g = make('g', {}, parent);
  return {
    g,
    posts: make('path', { fill: '#2A2E3A' }, g),
    panel: make('rect', { y: -84, height: 44, rx: 2, fill: SIGN_RED }, g),
    text: make('text', { y: -52, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': SIGN_FONT_SIZE }, g),
  };
}

// The docking board at the head of the stand at Orly (a Safedock-style visual docking guidance
// display), poster style, at 40 units to the metre with the foot of its mast at 0: a dark housing on
// a mast, with the aircraft type (or SLOW) at the top, the closing bar between two steering arrows,
// and the metres to go; at the stop mark, a red STOP between two red bars. windscreen.js fills it in.
export const DOCK_POST = 72; // the mast, units: the board's foot just above eye height (as drawn)
const DOCK_W = 120;
const DOCK_H = 150;
const DOCK_TOP = -DOCK_POST - DOCK_H;
export const DOCK_AMBER = '#FFB43A';
export const DOCK_RED = '#FF4A3D';
export const DOCK_BAR = { bottom: DOCK_TOP + 112, height: 58 };
function dockBoardArt(make, parent) {
  const g = make('g', {}, parent);
  const part = (tag, attrs) => make(tag, attrs, g);
  const text = (y, size, fill) => part('text', { x: 0, y, 'text-anchor': 'middle', fill, 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': size, 'letter-spacing': 1 });
  part('rect', { x: -5, y: -DOCK_POST, width: 10, height: DOCK_POST, fill: '#2A2E3A' });
  part('rect', { x: -DOCK_W / 2 - 4, y: DOCK_TOP - 4, width: DOCK_W + 8, height: DOCK_H + 8, rx: 8, fill: '#3A3E4C' });
  part('rect', { x: -DOCK_W / 2, y: DOCK_TOP, width: DOCK_W, height: DOCK_H, rx: 6, fill: '#14161D' });
  return {
    g,
    top: text(DOCK_TOP + 36, 28, DOCK_AMBER),
    bar: part('rect', { x: -6, width: 12, fill: DOCK_AMBER }),
    left: part('path', { d: `M-50 ${DOCK_TOP + 83}L-28 ${DOCK_TOP + 66}V${DOCK_TOP + 100}Z`, fill: DOCK_AMBER }),
    right: part('path', { d: `M50 ${DOCK_TOP + 83}L28 ${DOCK_TOP + 66}V${DOCK_TOP + 100}Z`, fill: DOCK_AMBER }),
    digits: text(DOCK_TOP + 138, 30, DOCK_AMBER),
    stop: part('g', {}),
  };
}
function dockStopArt(make, art) {
  const top = DOCK_TOP;
  make('rect', { x: -48, y: top + 30, width: 96, height: 10, fill: DOCK_RED }, art.stop);
  make('rect', { x: -48, y: top + 108, width: 96, height: 10, fill: DOCK_RED }, art.stop);
  const t = make('text', { x: 0, y: top + 89, 'text-anchor': 'middle', fill: DOCK_RED, 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': 40, 'letter-spacing': 2 }, art.stop);
  t.textContent = 'STOP';
}

// Orly's far skyline, on the horizon behind the airport: a line of trees and low hazy blocks
// (offices, hotels, Rungis), wide enough to pan through the taxi's turns.
const ORLY_TREES = (() => {
  let d = `M-1200 ${HORIZON + 2}`;
  for (let x = -1200, k = 1; x < 2800; k++) {
    const r = 9 + 9 * hash(k);
    d += `L${R1(x)} ${HORIZON - 4}a${R1(r)} ${R1(r * 0.8)} 0 0 1 ${R1(2 * r)} 0`;
    x += 2 * r;
  }
  return `${d}L2800 ${HORIZON + 2}Z`;
})();
const ORLY_FAR = (() => {
  let d = '';
  for (let x = -1100, k = 40; x < 2700; k += 3) {
    const w = 24 + 46 * hash(k);
    const h = 5 + 9 * hash(k + 1) + (hash(k + 2) < 0.12 ? 14 : 0);
    if (hash(k + 4) < 0.55) d += `M${R1(x)} ${HORIZON}V${R1(HORIZON - h)}H${R1(x + w)}V${HORIZON}Z`;
    x += w + 20 * hash(k + 3);
  }
  return d;
})();

// Where the moon is drawn (before windscreen.js slides it with the stars).
export const MOON_X = 1186;
// Where the sun is drawn (before windscreen.js pans it), and its halo's radius.
export const SUN_X = 1180;
// The low sun's strokes on the departure's sea: [x, y, width], 3 px tall.
export const SEA_GLINTS = Object.freeze([[-26, 306, 52], [-40, 316, 80], [-18, 330, 36], [-56, 348, 112], [-30, 372, 60]].map(([dx, y, w]) => Object.freeze([SUN_X + dx, y, w])));
// The afterglow's domes: [half width px, height px, opacity], the widest the lowest.
export const AFTERGLOW = Object.freeze([[640, 18, 0.1], [520, 36, 0.08], [420, 58, 0.07], [330, 84, 0.06], [250, 112, 0.05], [180, 146, 0.04]]);
export const SUN_HALO = 104;
// The real sun's disc and its two halos (px): a flight with sun: "real" (Bermuda stage 2).
export const REAL_SUN = Object.freeze([12, 26, 48]);
// Its dawn glow's domes (a set's dawnGlow), as AFTERGLOW's: many, wide, low and faint, each edge a step too small to see.
export const REAL_GLOW = Object.freeze(Array.from({ length: 12 }, (_, i) => Object.freeze([980 - 62 * i, 8 + 11 * i, 0.03])));

// How much wider than in the sky it lies on the sea under it.
export const SEA_GLOW_WIDER = 1.1;

// A small deterministic star field. Each star has its own size and its own brightness, STAR_DIM to 1
// (Remy, 13 Nov: "some stars should be slightly brighter than others"), fixed from its place in the
// field: written into the art once, so it costs nothing per frame. [x, y, r, brightness] each.
export const STAR_DIM = 0.55;
export const STARS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 7919) % 1597;
  const b = (i * 104729) % 211;
  return [40 + ((a * 13) % 1520), 18 + b, 0.9 + ((i * 37) % 10) / 9, R2(STAR_DIM + (1 - STAR_DIM) * (((i * 73) % 19) / 18))];
}).filter(([x, y]) => !(x > 1130 && x < 1240 && y < 140));
// The sky above them, seen only in the full view (FULL_VIEW): more stars up to its top, a little
// more of them than lower down (the sky darker overhead), one path a copy. [x, y, r] each.
export const HIGH_STARS_TOP = -800;
export const HIGH_STARS = (() => {
  let a = 20261110;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const out = [];
  for (let k = 0; k < 90; k++) out.push([R1(10 + 1580 * rnd()), R1(HIGH_STARS_TOP + (18 - HIGH_STARS_TOP) * rnd()), R1(0.9 + rnd())]);
  return out;
})();
const starDots = (stars) => stars.map(([x, y, r]) => `M${R1(x - r)} ${y}a${r} ${r} 0 1 0 ${R1(2 * r)} 0a${r} ${r} 0 1 0 ${R1(-2 * r)} 0Z`).join('');

// The full view's higher sky bands' bottom edges (world y): above the top band's (HORIZON - 196), 135
// then 200 px more; and how much darker each is than the top band (towards black).
export const HIGH_SKY = [HORIZON - 196 - 135, HORIZON - 196 - 335];
export const HIGH_SKY_DEEPER = [0.1, 0.2];
export const HIGH_SKY_FIRST = '#0B1230';
// The sky's colours (the frame's p.sky, top to horizon: sky0 to sky3) were four flat bands, edge to edge,
// meeting at these world y (sky0|sky1, sky1|sky2, sky2|sky3; the last one's down to the horizon), and the
// full view's two higher bands above them (HIGH_SKY). Each edge was a hard step (the critics' "hard bands in
// the sky", 7 Dec). Now one fade: each colour sits at its band's middle (the top one's half the next band's
// height above its edge, the higher bands' likewise), the same colours, a smooth fade from one to the next
// between them (skyFadeColours), flat beyond the first and the last. [y] each, top first: SKY_STOPS the
// cockpit's (sky0..sky3), FULL_SKY_STOPS the full view's (the two higher bands', deepest first, then the same four).
export const SKY_EDGES = Object.freeze([HORIZON - 196, HORIZON - 108, HORIZON - 48]);
const skyStops = (edges, bottom) => edges.map((e, i) => (i === 0 ? e - (edges[1] - e) / 2 : (edges[i - 1] + e) / 2)).concat((edges.at(-1) + bottom) / 2);
export const SKY_STOPS = Object.freeze(skyStops(SKY_EDGES, HORIZON));
export const FULL_SKY_STOPS = Object.freeze(skyStops([...HIGH_SKY.slice().reverse(), ...SKY_EDGES], HORIZON));
// The fade is a curve through those colours, not straight lines from one to the next: a straight fade's
// corners, where it changes speed, read as faint lines across the sky (the critic, 8 Dec: a "crease" at the
// top one's, a bright line at the last one's). Each channel (red, green, blue) on its own, a monotone cubic
// (PCHIP: it never overshoots, so no colour beyond its two neighbours' appears between them), level at both
// ends so it eases into the flat colours beyond. The gradient draws it in SKY_STEPS straight pieces between
// two colours (skyFadeYs: the stops' y; their colours, skyFadeColours, the given ones every SKY_STEPS-th).
export const SKY_STEPS = 4;
export const skyFadeYs = (ys) => ys.flatMap((y, i) => (i === 0 ? [y] : Array.from({ length: SKY_STEPS }, (_, j) => ys[i - 1] + ((y - ys[i - 1]) * (j + 1)) / SKY_STEPS)));
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
// The curve itself: (y) => [r, g, b], unrounded, flat beyond the first and last colour.
export function skyCurve(colours, ys) {
  const rgb = colours.map(hexRgb);
  const n = ys.length;
  const h = ys.slice(1).map((y, i) => y - ys[i]);
  // Each channel's slope at each colour: level at the ends; inside, the weighted harmonic mean of the slopes on
  // either side (level where they disagree in sign, or either is level).
  const slopes = [0, 1, 2].map((ch) => {
    const d = h.map((hi, i) => (rgb[i + 1][ch] - rgb[i][ch]) / hi);
    return ys.map((_, i) => {
      if (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0) return 0;
      const [h0, h1] = [h[i - 1], h[i]];
      return (3 * (h0 + h1)) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i]);
    });
  });
  return (y) => {
    if (y <= ys[0]) return rgb[0].slice();
    if (y >= ys[n - 1]) return rgb[n - 1].slice();
    const i = Math.min(n - 2, ys.findIndex((v) => v > y) - 1);
    const t = (y - ys[i]) / h[i];
    const [a, b, c, e] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2];
    return [0, 1, 2].map((ch) => a * rgb[i][ch] + b * h[i] * slopes[ch][i] + c * rgb[i + 1][ch] + e * h[i] * slopes[ch][i + 1]);
  };
}
// The fade's stops' colours (at skyFadeYs): the given ones exactly, the curve's between them.
export function skyFadeColours(colours, ys) {
  const curve = skyCurve(colours, ys);
  return skyFadeYs(ys).map((y, k) => (k % SKY_STEPS === 0 ? colours[k / SKY_STEPS] : rgbHex(curve(y))));
}
const R4 = (v) => Math.round(v * 10000) / 10000;
// (The fade's ends: a gradient from y1 to y2, its stops at their share of the way.)
const skyFade = (make, defs, id, ys) => {
  const g = make('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: ys[0], x2: 0, y2: ys.at(-1) }, defs);
  return skyFadeYs(ys).map((y) => make('stop', { offset: R4((y - ys[0]) / (ys.at(-1) - ys[0])), 'stop-color': HIGH_SKY_FIRST }, g));
};

// The full view (the cruise view: the windscreen over the whole stage, src/ui.js cruiseView): the
// same windscreen, looked out of from further back. Its picture is about the normal view's width
// of the world (W) and twice its height and more, so the sky and the sea of clouds have room and
// nothing is drawn bigger than about a third more than in the cockpit. height: how much of the world
// it shows top to bottom (art px); bottom: its bottom edge (world y, level), its glareshield's top
// 60 to 76 above it (the sea of clouds goes on under it in its near rows, drawn level too in the
// full view: windscreen.js inFullView); maxWidth: no wider than the cockpit's picture (a wider box shows less
// height instead), as far as the sea of clouds' far rows reach.
export const FULL_VIEW = { height: 1000, bottom: 585, maxWidth: 1600 };
// The full view's viewBox for a box of width x height (page px): as wide as the box's shape asks,
// centred on the view's middle (CX), its bottom at FULL_VIEW.bottom. null for an empty box.
export function fullViewBox(width, height, fv = FULL_VIEW) {
  if (!(width > 0 && height > 0)) return null;
  const aspect = width / height;
  const h = Math.min(fv.height, fv.maxWidth / aspect);
  const w = h * aspect;
  return { x: R1(CX - w / 2), y: R1(fv.bottom - h), width: R1(w), height: R1(h) };
}
// The aircraft in the full view (vb: its viewBox): only the glareshield along the bottom, as thick as
// in the cockpit, and its edge line; no window frame, the picture edge to edge (Remy's choice, 10 Nov:
// "Without the frame"). The frame's own shapes (and the beacon's and strobes' flashes on it) drawn empty.
export function fullFramePaths(vb) {
  const x0 = R1(vb.x), x1 = R1(vb.x + vb.width), y1 = R1(vb.y + vb.height);
  const g = R1(y1 - 60); // the glareshield's ends, as high above the picture's bottom as the cockpit's (440 in 500)
  return {
    frame: 'M0 0', panes: 'M0 0',
    glareshield: `M${x0} ${y1}V${g}Q${CX} ${R1(g - 32)} ${x1} ${g}V${y1}Z`,
    glareLine: `M${x0} ${g}Q${CX} ${R1(g - 32)} ${x1} ${g}`,
  };
}
// The cockpit's own (the normal view): what fullFramePaths replaces, put back.
export const COCKPIT_FRAME = { frame: FRAME_PATH, panes: PANES.join(' '), glareshield: GLARESHIELD, glareLine: GLARE_LINE };

// The slanted frame (a choice for Remy, 12 Nov: "the bottom of our cockpit window is straight", where
// an A320's is "a bit crooked"; docs/archive/2026-11-12-window-shape/). The windscreen is a V seen from the
// right seat: its two front panes meet at the centre post, further away than their outer ends. So
// each pane's bottom edge (the glareshield's top, a straight line on a flat pane) is highest at the
// post and comes down towards us, to the right across our own pane and to the left across the
// captain's; their top edges the other way, lowest at the post (the panes' lower corners sit under
// the glareshield, out of sight). The same posts as today's, the same few
// shapes, only their outline changes. The glareshield's top meets the corner pillar no higher than
// the picture's bottom edge in the wide layout (the side window's sill carries on from there), and
// never lower than today's (440), so nothing below the old line is newly shown.
// sill: [the left edge, the post, the right edge] (y); top: the same for the panes' top edge.
function slantedFrame({ sill: [sl, sp, sr], top: [tl, tp, tr] }) {
  const POST = 322; // the glareshield's peak, under the post's middle
  const lerp = (y0, y1, x0, x1) => (x) => y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  const sillL = lerp(sl, sp, 0, POST), sillR = lerp(sp, sr, POST, W);
  const topL = lerp(tl, tp, 0, POST), topR = lerp(tp, tr, POST, W);
  // The posts lean as today's: the captain's pane's right edge, ours' left edge, the corner pillar.
  const postL = (y) => 300 + 14 * (y - 46) / 434;
  const postR = (y) => 330 + 18 * (y - 46) / 434;
  const pillar = (y) => 1522 + 34 * (y - 46) / 434;
  const HIDE = 16; // the panes reach this far under the glareshield, out of sight
  const at = (f, x) => [R1(x), R1(f(x))];
  // Where a pane's edge (x = edge(y)) meets a sloping line (y = line(x)): a few rounds settle it.
  const meet = (edge, line) => { let y = line(edge(250)); for (let i = 0; i < 4; i++) y = line(edge(y)); return [R1(edge(y)), R1(y)]; };
  const captain = [[-10, R1(topL(-10))], meet(postL, topL), meet(postL, (x) => sillL(x) + HIDE), [-10, R1(sillL(-10) + HIDE)]];
  const ours = [meet(postR, topR), meet(pillar, topR), meet(pillar, (x) => sillR(x) + HIDE), meet(postR, (x) => sillR(x) + HIDE)];
  const panes = [roundedPath(captain, [0, 14, 0, 0]), roundedPath(ours, [12, 22, 34, 0])].join(' ');
  const PEAK = 18; // the glareshield's peak under the post, rounded over this far either side
  const edge = `M${at(sillL, 0).join(' ')}L${at(sillL, POST - PEAK).join(' ')}Q${POST} ${sp} ${at(sillR, POST + PEAK).join(' ')}L${at(sillR, W).join(' ')}`;
  return {
    frame: `M0 0H${W}V${H}H0Z ${panes}`, panes,
    glareshield: `${edge}V${H}H0Z`, glareLine: edge,
  };
}
// The window frames: the straight one (the first, until 12 Nov) and the slanted one, a gentle and
// a stronger slant. The player picks straight or slanted (the gentle one) in the game's Window
// setting; the gentle slant is the default (Remy, 12 Nov: "I like the gentle one"). The strong one is
// for developers only (?frame=slanted-strong: scene1/main.js, tools/frames.html).
export const COCKPIT_FRAMES = Object.freeze({
  straight: COCKPIT_FRAME,
  slanted: slantedFrame({ sill: [414, 398, 432], top: [60, 72, 40] }),
  'slanted-strong': slantedFrame({ sill: [410, 380, 436], top: [72, 94, 34] }),
});
export const DEFAULT_FRAME = 'slanted';
// A frame by its name: the default for anything else.
export const cockpitFrame = (name) => COCKPIT_FRAMES[Object.hasOwn(COCKPIT_FRAMES, name ?? '') ? name : DEFAULT_FRAME];

// The aurora (a family's shapes.aurora; the look Remy approved in tools/aurora-proto.js), poster
// style like the rest: plain fills, no gradient, filter, mask or image. Each ribbon is a curtain
// hanging from a wavy lower hem, drawn as nested bands of the same shape, each shorter and brighter
// than the last (the settings' bands: [how much of the height, colour, opacity], violet top, teal,
// green, a pale mint hem), and thin upright rays; its ends taper to nothing and fade in (Remy, 1 Dec
// 2026: "Soften the aurora's ends": no hard point at either end). A ribbon's y: its hem's
// height (px, world), x0..x1 its span, waves: [amplitude, wavelength, phase] of the hem, tall:
// [height, how much it varies, over what length]; seed: its rays' fixed pseudo-random pattern.
export function ribbonPaths({ y, x0, x1, waves, tall: [h, dh, hl], seed = 1 }, bands) {
  const step = 16;
  const pts = [];
  for (let x = x0; x <= x1 + 1e-6; x += step) {
    const u = (x - x0) / (x1 - x0);
    const taper = Math.sin(Math.PI * u) ** 0.7;
    const yb = y + waves.reduce((s, [a, l, ph]) => s + a * Math.sin((x / l) * 2 * Math.PI + ph), 0) - 6 * (1 - taper);
    const ht = taper * Math.max(14, h + dh * Math.sin((x / hl) * 2 * Math.PI + 1.3) + 0.4 * dh * Math.sin((x / (hl * 0.37)) * 2 * Math.PI));
    pts.push([x, yb, ht]);
  }
  const f = (x, yy) => `${x.toFixed(0)} ${yy.toFixed(1)}`;
  const out = bands.map(([k, colour, opacity]) => ({
    colour, opacity,
    d: `M${pts.map(([x, yb]) => f(x, yb + 2)).join('L')}L${[...pts].reverse().map(([x, yb, ht]) => f(x, yb - k * ht)).join('L')}Z`,
  }));
  // Rays: thin upright strips from the hem, of varied heights.
  let r = seed * 9301 + 49297;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  let rays = '';
  for (let i = 2; i < pts.length - 2; i++) {
    if (rand() < 0.45) continue;
    const [x, yb, ht] = pts[i];
    const w = 2 + 5 * rand();
    const top = yb - ht * (0.55 + 0.55 * rand());
    rays += `M${x.toFixed(0)} ${(yb + 1).toFixed(1)}h${w.toFixed(1)}V${top.toFixed(1)}h${(-w).toFixed(1)}Z`;
  }
  return { bands: out, rays };
}
// Its id: one of its own per windscreen built (a page may build several: tools/aurora-proto.html), so
// each one's wrap copies show its own ribbons.
export const AURORA_ID = 'ws-aurora';
let auroraCount = 0;
// Each ribbon fades in from nothing at either end over this share of its span (and its rays with it),
// eased (smoothstep) so the fade has no edge of its own: a horizontal gradient of its band's colour,
// clear at the ends, the band's own colour from END_FADE in. Its offsets and how opaque at each.
export const AURORA_END_FADE = 0.18;
export const auroraEndStops = (fade = AURORA_END_FADE) => {
  const ease = [0, 1 / 3, 2 / 3, 1].map((u) => [u * fade, u * u * (3 - 2 * u)]);
  return [...ease, ...[...ease].reverse().map(([o, a]) => [1 - o, a])].map(([o, a]) => [Number(o.toFixed(4)), Number(a.toFixed(3))]);
};
// Built once: n.aurora (the layer, shown or not), n.auroraTurn (slid by the heading, as the stars:
// the ribbons drawn three times a turn apart so it wraps without a seam behind us), n.auroraRibbons
// (each ribbon's group: windscreen.js moves it sideways, stretches its height about its hem and
// fades it, by transform and opacity only; no path is rebuilt). Each band and the rays are filled by
// a gradient of their own (the ends' fade, in the ribbon's own x0..x1, so a band and its rays fade
// alike), built once and never written while flying but for the photo colours' steps.
function auroraArt(make, n, parent, aurora) {
  n.aurora = make('g', {}, parent);
  const defs = make('defs', {}, n.aurora);
  n.auroraTurn = make('g', {}, n.aurora);
  const id = `${AURORA_ID}-${++auroraCount}`;
  const art = make('g', { id }, n.auroraTurn);
  const stops = auroraEndStops();
  // (A gradient across x0..x1 in the colour given: its stops, for the photo colours to repaint.)
  const fadeFill = (gid, x0, x1, colour) => {
    const g = make('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1: x0, y1: 0, x2: x1, y2: 0 }, defs);
    return stops.map(([offset, a]) => make('stop', { offset, 'stop-color': colour, 'stop-opacity': a }, g));
  };
  // (With photo colours, shapes.aurora.photo: each band's and the rays' paths with their own colour
  // and their photo's, n.auroraPaint, for windscreen.js to mix by the light's auroraPhoto: the colour
  // on its gradient's stops, the opacity on the path.)
  const photo = aurora.photo ?? null;
  n.auroraPaint = photo ? [] : null;
  n.auroraRibbons = aurora.ribbons.map((rb, r) => {
    const { bands, rays } = ribbonPaths(rb, aurora.bands);
    const g = make('g', {}, art);
    bands.forEach((b, i) => {
      const gid = `${id}-r${r}-b${i}`;
      const fill = fadeFill(gid, rb.x0, rb.x1, b.colour);
      const node = make('path', { d: b.d, fill: `url(#${gid})`, 'fill-opacity': b.opacity }, g);
      if (photo) n.auroraPaint.push({ node, stops: fill, own: [b.colour, b.opacity], photo: photo.bands[i] });
    });
    const rid = `${id}-r${r}-rays`;
    const rayFill = fadeFill(rid, rb.x0, rb.x1, aurora.rays.colour);
    const rayNode = make('path', { d: rays, fill: `url(#${rid})`, 'fill-opacity': aurora.rays.opacity }, g);
    if (photo) n.auroraPaint.push({ node: rayNode, stops: rayFill, own: [aurora.rays.colour, aurora.rays.opacity], photo: [photo.rays.colour, photo.rays.opacity] });
    return g;
  });
  for (const dx of [-TURN_PX, TURN_PX]) make('use', { href: `#${id}`, x: R1(dx) }, n.auroraTurn);
}

// A city's lights on the departure's horizon at night (Paris from Orly: the departure kit's
// look.cityGlow), drawn round CX (windscreen.js moves it to the city's bearing), three times a turn
// apart (thrice) so it wraps: the glow its lights cast on the haze above it (three flat domes, each
// fainter and wider), its lights in a band a few px tall, thicker towards the middle, and its iron
// tower, a dark silhouette against them (unlit: windscreen.js colours it). Plain fills, no gradient.
export const GLOW_HALF = 210; // px either side of the city's bearing (about 26°)
const domePath = (half, tall) => {
  let d = `M${CX - half} ${HORIZON}`;
  for (let i = 1; i < 16; i++) {
    const a = (i / 16) * Math.PI;
    d += `L${R1(CX - half * Math.cos(a))} ${R1(HORIZON - tall * Math.sin(a))}`;
  }
  return `${d}L${CX + half} ${HORIZON}Z`;
};
const CITY_GLOW_DOMES = [[GLOW_HALF, 40, 0.12], [GLOW_HALF * 0.62, 26, 0.15], [GLOW_HALF * 0.3, 15, 0.2]];
const CITY_GLOW_LIGHTS = (() => {
  let d = '';
  // (Its own small generator: hash's neighbouring draws line up.)
  let a = 20261109;
  const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  for (let k = 0; k < 220; k++) {
    // Spread across the band, more of them near the middle (the city's centre).
    const u = 2 * rnd() - 1;
    const x = CX + GLOW_HALF * 0.95 * u * (0.35 + 0.65 * Math.abs(u));
    const near = 1 - Math.abs(x - CX) / GLOW_HALF;
    const y = HORIZON - 0.8 - rnd() * (2 + 6 * near);
    const w = 1.2 + 1.4 * rnd();
    d += `M${R1(x)} ${R1(y)}h${R1(w)}v${R1(w * 0.7)}h${R1(-w)}Z`;
  }
  return d;
})();
// The iron tower, dark against the city's glow (no lights: its night lighting is protected, its shape is not), 115 px
// left of the middle (about 15° west of the centre of Paris, seen from Orly).
const GLOW_TOWER = (() => {
  const x = CX - 115;
  const b = HORIZON - 1;
  return `M${x - 3.6} ${b}L${x - 1} ${b - 8.5}L${x - 0.5} ${b - 17.5}L${x} ${b - 20.5}L${x + 0.5} ${b - 17.5}L${x + 1} ${b - 8.5}L${x + 3.6} ${b}L${x + 2} ${b}L${x} ${b - 4}L${x - 2} ${b}Z`;
})();
function cityGlowArt(make, n, parent) {
  n.cityGlow = make('g', {}, parent);
  n.cityGlowDomes = CITY_GLOW_DOMES.map(([half, tall, opacity]) => make('path', { d: thrice(domePath(half, tall)), 'fill-opacity': opacity }, n.cityGlow));
  n.cityGlowLights = make('path', { d: thrice(CITY_GLOW_LIGHTS) }, n.cityGlow);
  n.cityGlowTower = make('path', { d: thrice(GLOW_TOWER) }, n.cityGlow);
}

// A single far peak (the flight's scenery: peaks[0], Snæfellsjökull): a broad cone with
// a snow cap, drawn once at unit size (200 wide, 100 tall, its foot's middle at 0 0) and placed,
// scaled and moved by windscreen.js (its bearing and distance from where we are). snowLine: how far
// down the snow comes, as a share of its height from the top. The cone's outline: [x, height] from
// -100 to 100 wide, 0 to 100 tall, a gently concave volcano with two small summits (nunataks).
const CONE = [[-100, 0], [-78, 8], [-58, 20], [-40, 38], [-26, 60], [-16, 78], [-9, 90], [-4, 96], [0, 98], [3, 100], [6, 97],
  [10, 99], [14, 95], [20, 85], [30, 66], [44, 42], [62, 20], [82, 7], [100, 0]];
export function peakPaths(snowLine = 0.5) {
  const pts = CONE.map(([x, h]) => [x, -h]);
  const body = `M${pts.map(([x, y]) => `${x} ${y}`).join('L')}Z`;
  // The snow: the cone above its snow line, its lower edge a little ragged.
  const line = 100 * (1 - snowLine);
  const xAt = (side) => {
    // Where the outline crosses the snow line on one side (side -1 left, 1 right).
    const list = side < 0 ? CONE.filter(([x]) => x <= 3) : CONE.filter(([x]) => x >= 3).reverse();
    for (let i = 0; i < list.length - 1; i++) {
      const [[x0, h0], [x1, h1]] = [list[i], list[i + 1]];
      if (h0 <= line && h1 >= line) return x0 + ((line - h0) / (h1 - h0)) * (x1 - x0);
    }
    return 0;
  };
  const [l, r] = [xAt(-1), xAt(1)];
  const top = CONE.filter(([x, h]) => x > l && x < r && h > line).map(([x, h]) => `${x} ${-h}`);
  const ragged = [];
  for (let i = 1; i < 8; i++) {
    const x = r - ((r - l) * i) / 8;
    ragged.push(`${R1(x)} ${R1(-line + (i % 2 ? 4 : -1.5))}`);
  }
  const snow = `M${R1(l)} ${R1(-line)}L${top.join('L')}L${R1(r)} ${R1(-line)}L${ragged.join('L')}Z`;
  return { body, snow };
}
function peakArt(make, n, parent, peak) {
  n.peak = make('g', {}, parent);
  if (peak.kind === 'hill') {
    // (A wooded hill: its body, a shade on its lower slopes and its autumn crowns, no snow.)
    const { foot, body, shade, crowns } = hillPaths(peak.seed ?? 7);
    n.peakFoot = make('path', { d: foot }, n.peak);
    n.peakBody = make('path', { d: body }, n.peak);
    n.peakShade = make('path', { d: shade }, n.peak);
    n.peakCrowns = crowns.map((d) => make('path', { d }, n.peak));
    return;
  }
  const { body, snow } = peakPaths(peak.snowLine);
  n.peakBody = make('path', { d: body }, n.peak);
  n.peakSnow = make('path', { d: snow }, n.peak);
}
// A wooded hill (a peak's kind 'hill': Mount Royal), at the same unit size as the cone (200 wide, 100 tall,
// its foot's middle at 0 0): a long low dome with a higher summit left of its middle and a lower one to the
// right (seen from the north-east, Mount Royal's main summit and its Outremont one), its outline gently
// lumpy with the crowns of its trees; a darker band along its foot (the slopes away from the low sun) and
// the crowns themselves in three autumn colours (the family's maple, flame and gold, src/windscreen.js).
// Drawn once and placed, scaled and coloured by transform and fill only. The crowns are small rounded
// blobs, flattened by the hill's own squash (it is far wider than tall).
// (Remy's polish of 27 Nov, "Mount Royal reads as a heap at 12 NM": its wooded foot slopes now spread
// out low into the town (foot, in a colour between the hill's shade and the town's, a few crowns on
// it), its right shoulder lower, and more crowns over it.)
// (The outline: a broad dome, (1 - u²)^0.7, with a second, lower rise to the right and a shallow saddle
// between, every 10 units: steep only near the foot, round over the top, never a cone.)
export const HILL_SHAPE = Array.from({ length: 21 }, (_, i) => {
  const x = -100 + 10 * i;
  const u = x / 100;
  const dome = (1 - u * u) ** 0.7;
  const second = 0.07 * Math.exp(-(((x - 42) / 18) ** 2));
  const saddle = 0.08 * Math.exp(-(((x - 18) / 10) ** 2));
  // (Its right shoulder lower than its left, 0.25 (0.18 until 27 Nov): not a symmetric mound.)
  return [x, Math.round(100 * Math.max(0, Math.min(1, dome * (x > 0 ? 1 - 0.25 * u : 1) + second - saddle)))];
});
export const HILL_CROWNS = 3;
export const HILL_FOOT = 165;
export function hillPaths(seed = 7) {
  const r = seeded(seed);
  // The outline, each span between its points broken into small bumps (the treetops).
  // (Its foot not a ruled line: the trees at its edge step down onto the town a little unevenly.)
  let body = 'M-100 0';
  for (let i = 1; i < HILL_SHAPE.length; i++) {
    const [[x0, h0], [x1, h1]] = [HILL_SHAPE[i - 1], HILL_SHAPE[i]];
    const steps = 3;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const x = x0 + (x1 - x0) * t;
      const h = h0 + (h1 - h0) * t + (k < steps && h0 + h1 > 8 ? 2.6 * r() : 0);
      body += `L${R1(x)} ${R1(-h)}`;
    }
  }
  for (let x = 92; x > -100; x -= 8) body += `L${x} ${R1(2 + 7 * r())}`;
  body += 'Z';
  // Height of the outline at x (for the crowns and the shade).
  const top = (x) => {
    for (let i = 1; i < HILL_SHAPE.length; i++) if (x <= HILL_SHAPE[i][0]) { const [[x0, h0], [x1, h1]] = [HILL_SHAPE[i - 1], HILL_SHAPE[i]]; return h0 + ((h1 - h0) * (x - x0)) / (x1 - x0); }
    return 0;
  };
  // The shade: the side away from the low western sun (the left, as we come in heading south and
  // south-west), just under the outline, its edge towards the lit side wavy down the slope. (Until 27
  // Nov a band along the foot, which read as a grey skirt.)
  let shade = 'M-100 0';
  for (let x = -96; x <= -14; x += 8) shade += `L${x} ${R1(-Math.max(0, top(x) - 1.5))}`;
  for (let h = top(-14) - 6; h > 4; h -= 9) shade += `L${R1(-14 + 10 * (r() - 0.5) + 0.35 * (top(-14) - h))} ${R1(-h)}`;
  shade += `L${R1(10 + 8 * r())} ${R1(-2)}`;
  for (let x = 4; x > -100; x -= 12) shade += `L${x} ${R1(2 + 6 * r())}`;
  shade += 'Z';
  // The foot: the wooded slopes spreading out low on either side, from HILL_FOOT units out to the
  // hill, a third of its height under its summit, their outline and their lower edge uneven.
  const footTop = (x) => { const u = Math.min(1, Math.abs(x) / HILL_FOOT); return 32 * (1 - u * u) ** 2; };
  let foot = `M${-HILL_FOOT} ${R1(2 + 3 * r())}`;
  for (let x = -HILL_FOOT + 10; x < HILL_FOOT; x += 10) foot += `L${x} ${R1(-(footTop(x) + 1.2 * r()))}`;
  foot += `L${HILL_FOOT} ${R1(2 + 3 * r())}`;
  for (let x = HILL_FOOT - 12; x > -HILL_FOOT; x -= 12) foot += `L${x} ${R1(3 + 6 * r())}`;
  foot += 'Z';
  // The crowns: rounded blobs scattered over the body, more of them near the top.
  const crowns = Array.from({ length: HILL_CROWNS }, () => '');
  const crown = (x, y, rx, ry) => { crowns[Math.floor(r() * HILL_CROWNS)] += `M${R1(x - rx)} ${R1(y)}a${R1(rx)} ${R1(ry)} 0 1 0 ${R1(2 * rx)} 0a${R1(rx)} ${R1(ry)} 0 1 0 ${R1(-2 * rx)} 0Z`; };
  for (let i = 0; i < 150; i++) {
    const x = -92 + 184 * r();
    const h = top(x);
    if (h < 8) continue;
    const rx = 4 + 4 * r();
    const ry = 4 + 3 * r();
    // (Its top no higher than the outline's bumps: no crown stands up in the sky.)
    crown(x, -Math.min(h - ry + 1.5, 4 + (h - 8) * Math.sqrt(r())), rx, ry);
  }
  // A few on the foot slopes either side: the woods spreading out into the town.
  for (let i = 0; i < 24; i++) {
    const x = (r() < 0.5 ? -1 : 1) * (95 + (HILL_FOOT - 105) * r());
    const h = footTop(x);
    if (h < 4) continue;
    const ry = Math.min(3.5, h / 2);
    crown(x, -Math.max(ry, h * r() * 0.6), 3 + 3 * r(), ry);
  }
  return { foot, body, shade, crowns };
}

// Towers with lit window grids (a family's shapes.towers: skylines at night), poster style: plain fills.
// A landmark (shapes.towers.landmarks[id], the scenery file's landmark) is a city's skyline: two bands
// of towers made at random (towerBlocks: far and near, the tallest in the middle) and its own few tall
// towers among the near ones. Drawn at full size as the arrival kit's city is (its base on PARIS_BASE,
// x in the windscreen's px), in its place; windscreen.js places, scales and pans it as it does Paris.
// A band's blocks: [x, width, height, kind] from its seed, from x `from` to `to`.
export function towerBlocks({ seed, from, to, low, high }) {
  const out = [];
  const r = seeded(seed * 17 + 3);
  for (let x = from; x < to;) {
    const w = 8 + 18 * r();
    const mid = 1 - Math.abs(((x - from) / (to - from)) * 2 - 1);
    const h = low + (high - low) * (0.25 + 0.75 * mid) * (0.4 + 0.6 * r());
    const kind = r() < 0.08 ? 'stepped' : 'flat';
    out.push([Math.round(x), Math.round(w), Math.round(h), kind]);
    x += w + (r() < 0.2 ? 4 + 10 * r() : 0.5);
  }
  return out;
}
// One band's paths: the towers' bodies, their lit windows (warm, a share cool, and a share in each of
// TWINKLE_PATTERNS small patterns that windscreen.js fades on and off), the neon signs (pink, cyan)
// and the obstacle lights' places ([x, y], on the masts). t: the towers' settings; band: the band's
// own (scale: the windows' size, lit: its lit share). needle: false draws a stepped tower without the thin
// needle on its top (New York's night skyline, src/city-lights.js softenTowers: a stepped tower with a spire
// reads as a famous one).
export function towersPaths(blocks, t, band, base = PARIS_BASE, { needle = true } = {}) {
  const scale = band.scale ?? 1;
  const lit = band.lit ?? t.lit;
  const share = t.twinkle?.share ?? 0;
  let body = '';
  let warm = '';
  let cool = '';
  const twinkle = Array.from({ length: TWINKLE_PATTERNS }, () => '');
  const signs = ['', ''];
  const beacons = [];
  const r = seeded(band.seed * 29 + 11);
  for (const [x, w, h, kind] of blocks) {
    const top = base - h;
    if (kind === 'stepped') {
      body += `M${x} ${base}V${R1(top + h * 0.3)}h${R1(w * 0.15)}V${R1(top + h * 0.12)}h${R1(w * 0.15)}V${top}h${R1(w * 0.4)}V${R1(top + h * 0.12)}h${R1(w * 0.15)}V${R1(top + h * 0.3)}h${R1(w * 0.15)}V${base}Z`;
      if (needle) body += `M${R1(x + w * 0.48)} ${top}l${R1(w * 0.02)} ${R1(-h * 0.18)}l${R1(w * 0.02)} ${R1(h * 0.18)}Z`;
    } else if (kind === 'spire') {
      body += `M${x} ${base}V${top + 8}l${R1(w * 0.3)} -8h${R1(w * 0.4)}l${R1(w * 0.3)} 8V${base}Z`;
      body += `M${R1(x + w / 2 - 1)} ${top}V${R1(top - h * 0.25)}h2V${top}Z`;
      beacons.push([R1(x + w / 2), R1(top - h * 0.25)]);
    } else if (kind === 'twin') {
      body += `M${x} ${base}V${top}h${w}V${base}Z`;
      body += `M${R1(x + w * 0.25)} ${top}v${R1(-h * 0.14)}h1.5v${R1(h * 0.14)}Z M${R1(x + w * 0.7)} ${top}v${R1(-h * 0.12)}h1.5v${R1(h * 0.12)}Z`;
      beacons.push([R1(x + w * 0.25 + 0.75), R1(top - h * 0.14)]);
    } else {
      body += `M${x} ${base}V${top}h${w}V${base}Z`;
    }
    // The window grid: small squares on a regular pitch, some rows dark, some windows lit.
    const px = t.pitchX * scale;
    const py = t.pitchY * scale;
    const cols = Math.floor((w - 3) / px);
    const rows = Math.floor((h - 6) / py);
    const ox = x + (w - cols * px) / 2 + 0.8;
    const ww = R1(t.windowW * scale);
    const wh = R1(t.windowH * scale);
    for (let j = 0; j < rows; j++) {
      const rowLit = r() < 0.85;
      for (let i = 0; i < cols; i++) {
        const on = r() < lit;
        const pick = r();
        if (!rowLit || !on) continue;
        const d = `M${R1(ox + i * px)} ${R1(top + 5 + j * py)}h${ww}v${wh}h${-ww}Z`;
        if (pick < share) twinkle[Math.floor((pick / share) * TWINKLE_PATTERNS) % TWINKLE_PATTERNS] += d;
        else if (pick < share + t.cool * (1 - share)) cool += d;
        else warm += d;
      }
    }
    // Now and then a neon sign across a tower (shown in the neon mood only).
    if (r() < t.signs) {
      const sy = R1(top + 8 + r() * h * 0.4);
      const sw = R1(Math.max(4, w * 0.5));
      signs[r() < 0.5 ? 0 : 1] += `M${R1(x + 2)} ${sy}h${sw}v3h${-sw}Z`;
    }
  }
  return { body, warm, cool, twinkle, signs, beacons };
}
// New York's night skyline (src/city-lights.js, Montréal → New York's stage 3; Remy: "Big, like the prototype"):
// the skylines family's generic New York towers (its two random bands and its tall towers, copied into the
// flight's city.skyline) drawn by the tower art above, softened for the licence (softenTowers: no needle, the
// tallest a plain tower with a short mast, one mast on the slab; no crown lighting, no signs, no twinkle) and
// tapered at both ends with low blocks. Built once, base on y = 0; windscreen.js places and scales it a frame.
export function nightSkylineArt(make, parent, sky) {
  const g = make('g', { display: 'none' }, parent);
  const t = { ...sky.windows, signs: 0, twinkle: { share: 0 } };
  const beacons = [];
  const bands = ['far', 'near'].map((depth) => {
    const band = sky[depth];
    const { blocks, masts } = depth === 'near' ? softenTowers(sky.towers) : { blocks: [], masts: [] };
    const paths = towersPaths([...taperBlocks(band), ...towerBlocks(band), ...blocks], t, band, 0, { needle: false });
    for (const [x, w, h, at, up] of masts) {
      paths.body += `M${R1(x + w * (at - 0.05))} ${-h}v${R1(-h * up)}h${R1(w * 0.1)}v${R1(h * up)}Z`;
      paths.beacons.push([R1(x + w * at), R1(-h * (1 + up))]);
    }
    beacons.push(...paths.beacons);
    const bg = make('g', {}, g);
    return {
      // (A hairline round each body, so a mast stays a line of a pixel however small.)
      body: make('path', { d: paths.body, 'stroke-width': 0.8, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }, bg),
      warm: make('path', { d: paths.warm || 'M0 0' }, bg),
      cool: make('path', { d: paths.cool || 'M0 0' }, bg),
    };
  });
  const bea = make('g', {}, g);
  return { node: g, bands, beacons: beacons.map(([cx, cy]) => make('circle', { cx, cy, r: 1 }, bea)), from: sky.far.from, to: sky.far.to };
}
// Built once, in the arrival city's group (n.paris) in place of Paris: n.landmark, each band's nodes
// (n.towerBands: { body, warm, cool, twinkle: [...], signs: [pink, cyan] }, far first), the signs'
// group (n.towerSigns, shown in the neon light) and the obstacle lights' group (n.towerBeacons).
function towersArt(make, n, parent, towers, landmark) {
  n.landmark = make('g', {}, parent);
  n.towerSigns = [];
  const beacons = [];
  n.towerBands = ['far', 'near'].map((depth) => {
    const band = landmark[depth];
    const blocks = [...towerBlocks(band), ...(depth === 'near' ? landmark.towers : [])];
    const paths = towersPaths(blocks, towers, band);
    beacons.push(...paths.beacons);
    const g = make('g', {}, n.landmark);
    const node = {
      body: make('path', { d: paths.body }, g),
      warm: make('path', { d: paths.warm || 'M0 0' }, g),
      cool: make('path', { d: paths.cool || 'M0 0' }, g),
      twinkle: paths.twinkle.map((d) => make('path', { d: d || 'M0 0' }, g)),
    };
    const signs = make('g', {}, g);
    node.signs = paths.signs.map((d) => make('path', { d: d || 'M0 0' }, signs));
    n.towerSigns.push(signs);
    return node;
  });
  n.towerBeacons = make('g', {}, n.landmark);
  n.towerBeaconLights = beacons.map(([cx, cy]) => make('circle', { cx, cy, r: 2.2 }, n.towerBeacons));
}

// The art an airport kit can name (look.terminal, look.city.skyline, look.coast): one of each
// today ('long-glass' is the same terminal as 'orly-4', a long low one with a lit glass band: Keflavík's). The data checker (src/check-flight.js) refuses an id that isn't here.
export const ART_IDS = Object.freeze({ terminal: ['orly-4', 'long-glass'], skyline: ['paris'], coast: ['nice-bay'] });

// Runway lights, poster style: warm white edge lights, the centreline's white and red, the green
// threshold bar and the red end bar.
export const RUNWAY_WHITE = '#FFF3D6';
export const RUNWAY_RED = '#FF5A44';
export const RUNWAY_GREEN = '#5BE08A';
// The departure's runway lights (beside the edge lights: the centreline's, the start and the end
// bars) and the other runway's edge lights, in one group of a set: n[name(...)] with name('Lights')
// the group (prefix '' for the take-off view's: n.centreWhite...; 'taxi' for the taxi view's:
// n.taxiCentreWhite...).
function runwayLightsArt(make, n, parent, prefix) {
  const name = (s) => (prefix ? prefix + s : s.charAt(0).toLowerCase() + s.slice(1));
  const g = n[name('Lights')] = make('g', {}, parent);
  n[name('OtherLights')] = make('path', { fill: RUNWAY_WHITE }, g);
  n[name('CentreWhite')] = make('path', { fill: '#FFFFFF' }, g);
  n[name('CentreRed')] = make('path', { fill: RUNWAY_RED }, g);
  n[name('EndLights')] = make('path', { fill: RUNWAY_RED }, g);
  n[name('StartLights')] = make('path', { fill: RUNWAY_GREEN }, g);
}

// The arrival's airfield round the landing runway (the arrival kit's look.airfield, windscreen.js
// airfieldPaths): its flat ground (the airfield's grass, the aprons, the other runways with their
// markings and lights) under the landing runway, and what stands on it (the buildings, parked
// aircraft, the control tower) over it. Drawn twice: in the approach set from the air, in the taxi
// set on the ground (n[prefix + 'AfGround']...), the same paths in whichever shows.
export const AIRCRAFT_WHITE = '#F4F3EE';
export const TAIL_COLOURS = ['#C8323C', '#2F5D9E', '#E2A72E', '#3A8F6E', '#7A4E9C'];
export const AIRCRAFT_GREY = '#C9CED6'; // the wings, the engines and the tailplane
export const AIRCRAFT_WINDOWS = '#2E3A50';
function airfieldFlatArt(make, n, parent, prefix, taxiLights = false) {
  n[`${prefix}AfGround`] = make('path', {}, parent);
  n[`${prefix}AfMown`] = make('path', { display: 'none' }, parent);
  n[`${prefix}AfAprons`] = make('path', {}, parent);
  n[`${prefix}AfRunways`] = make('path', {}, parent);
  n[`${prefix}AfMarks`] = make('path', { fill: '#E9E6DC' }, parent);
  n[`${prefix}AfLights`] = make('path', { fill: RUNWAY_WHITE }, parent);
  // The taxiways' blue edge and green centre lights (an arrival kit's taxiLights: windscreen.js airfieldPaths).
  if (taxiLights) {
    n[`${prefix}AfBlue`] = make('path', { fill: TAXI_LIGHT_COLOURS.blue }, parent);
    n[`${prefix}AfGreen`] = make('path', { fill: TAXI_LIGHT_COLOURS.green }, parent);
  }
}
// (Soft, not neon: a blue and a green a little towards the night's grey.)
export const TAXI_LIGHT_COLOURS = Object.freeze({ blue: '#7F92E6', green: '#82CFA0' });
// The aircraft on their stands (src/parked-aircraft.js), one layer: the wings and engines behind the
// fuselages, the fuselages, the wings and engines in front, the windows, the fins in their colours.
// (Coloured by the light of the moment: windscreen.js drawAirfield.)
// (In a group of its own, moved as one: layer.g.)
function planesArt(make, parent) {
  const g = make('g', {}, parent);
  const layer = { g };
  layer.wingsBack = make('path', {}, g);
  layer.planes = make('path', { fill: AIRCRAFT_WHITE }, g);
  layer.wingsFront = make('path', {}, g);
  layer.windows = make('path', {}, g);
  layer.tails = TAIL_COLOURS.map((fill) => make('path', { fill }, g));
  return layer;
}
function airfieldTallArt(make, n, parent, prefix) {
  n[`${prefix}AfWalls`] = make('path', {}, parent);
  n[`${prefix}AfGlass`] = make('path', {}, parent);
  n[`${prefix}AfRoofs`] = make('path', {}, parent);
  n[`${prefix}AfPlaneLayer`] = planesArt(make, parent);
  n[`${prefix}AfTower`] = make('path', {}, parent);
  n[`${prefix}AfTowerGlass`] = make('path', {}, parent);
}

// The glass's clip above the glareshield (see buildArt): everything above its top line (glareLine,
// the frame's or the full view's: from its left end to its right end).
export function glassClipPath(glareLine) {
  const pairs = [...glareLine.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  return `${glareLine}H9000V-9000H-9000V${pairs[0][1]}Z`;
}
const GLASS_CLIP_ID = 'ws-glass';
let glassCount = 0;

// terminalName: the word on the arrival terminal (the arrival kit's look.name). scenery: the flight's
// scenery (src/scenery.js resolveScenery; the plain fallback without one): its family's arrival
// ground (colours and kind) and its aurora, built once here.
export function buildArt(doc, { terminalName = '', scenery = NO_SCENERY, frame = cockpitFrame(), seed = 0, taxiLights = false, sea = null, iceLands = [] } = {}) {
  const ground = scenery.ground;
  const make = (tag, attrs = {}, parent = null) => {
    const node = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.append(node);
    return node;
  };
  const n = {};
  const svg = make('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', role: 'img', 'aria-label': 'Windscreen' });
  svg.style.display = 'block';

  // The aircraft's frame, its beacon and strobe reflections and the glareshield are painted first,
  // and what is seen through the glass (the world, the tug, the white-out) over them, clipped to the
  // glass: the panes (n.paneShape, the frame's own) and above the glareshield's top line
  // (n.glassShape, glassClipPath); windscreen.js follows the frame chosen, and the full view, with no
  // frame, keeps only the glareshield's. The browser clips each shape at the picture's edge on its
  // own: with the world painted under the frame, where that edge cut part-way across a pixel the world
  // showed through the frame there, a one-pixel line of sky down the right of the windscreen (Remy's
  // playtest, 19 Nov). Now no world is painted where the frame is, and each glass edge is drawn once,
  // the world's own edge over the frame (the windscreen box's background is the frame's colour too).
  // (Named, so the full view can give them its own shape: fullFramePaths.)
  n.frame = make('path', { d: frame.frame, 'fill-rule': 'evenodd', fill: FRAME }, svg);
  n.beaconTint = make('path', { d: frame.frame, 'fill-rule': 'evenodd', fill: '#D2343E', opacity: 0 }, svg);
  n.strobeTint = make('path', { d: frame.frame, 'fill-rule': 'evenodd', fill: '#FFFFFF', opacity: 0 }, svg);
  n.glareshield = make('path', { d: frame.glareshield, fill: FRAME }, svg);
  const glassClip = `${GLASS_CLIP_ID}-${++glassCount}`;
  const clipDefs = make('defs', {}, svg);
  n.glassShape = make('path', { d: glassClipPath(frame.glareLine) }, make('clipPath', { id: `${glassClip}-above` }, clipDefs));
  n.paneShape = make('path', { d: frame.panes }, make('clipPath', { id: `${glassClip}-panes` }, clipDefs));
  n.glassClips = [`url(#${glassClip}-above)`, `url(#${glassClip}-panes)`];
  // Above the glareshield: the glass, and the flashes' glints along the panes' edges over it.
  n.glassAbove = make('g', { 'clip-path': n.glassClips[0] }, svg);
  const glass = n.glass = make('g', { 'clip-path': n.glassClips[1] }, n.glassAbove);
  // World: everything outside the aircraft. Pitch and roll move this group. The side window shows
  // it too (a <use> of each of its layers, by their ids: worldLayers, sideWorldArt).
  const world = n.world = make('g', { id: WORLD_ID }, glass);
  // The sky: one rect, wide and deep enough to fill the windscreen when the world is banked 25° (and
  // pitched), painted with the sky's fade (SKY_STOPS: its colours' places; n.skyStops, every stop of it,
  // skyFadeYs). The full view's (FULL_VIEW) has two more colours above the top one, each deeper (HIGH_SKY:
  // the bands they were), n.fullSkyStops, its own gradient; windscreen.js layout puts the one in use on the
  // rect. (A night blue on every stop until the first frame drawn gives them the sky's.) The fades are in
  // the sky's own layer, so a copy of the layer (the side window's <use>, a playtest note's picture of it)
  // has them too.
  const skyLayer = make('g', {}, world);
  const skyFadeDefs = make('defs', {}, skyLayer);
  n.skyFades = [`${glassClip}-sky`, `${glassClip}-sky-full`];
  n.skyStops = skyFade(make, skyFadeDefs, n.skyFades[0], SKY_STOPS);
  n.fullSkyStops = skyFade(make, skyFadeDefs, n.skyFades[1], FULL_SKY_STOPS);
  n.sky = [make('rect', { x: -1500, y: -1500, width: 4600, height: HORIZON + 2652, fill: `url(#${n.skyFades[0]})` }, skyLayer)];
  // The night sky three times, side by side (n.starField slides it as the push back turns us,
  // wrapping): the windscreen and, further right, the side window. (Anonymous stars may repeat.)
  n.stars = make('g', { fill: '#F4EBD0' }, world);
  n.starField = make('g', {}, n.stars);
  // (The everyday sky's twinkle, src/sky-details.js: a handful of the lowest stars, in groups, each
  // group's opacity a CSS variable on n.stars, one write for them all.)
  const details = scenery.details ?? {};
  const twinkling = twinkleStars(STARS, details.twinkle);
  if (twinkling.length) n.starsTwinkle = n.stars;
  for (const dx of [0, W, 2 * W]) {
    const copy = make('g', { transform: `translate(${dx} 0)` }, n.starField);
    STARS.forEach(([x, y, r, bright], i) => {
      const g = twinkling.indexOf(i);
      // (Its own brightness is the fill's; a twinkling star's breathing is the opacity on top of it.)
      make('circle', { cx: x, cy: y, r: r.toFixed(1), ...(bright < 1 ? { 'fill-opacity': bright } : {}),
        ...(g >= 0 ? { style: `opacity:var(--tw${g % details.twinkle.groups},1)` } : {}) }, copy);
    });
    // (The full view's higher sky: hidden in the cockpit.)
    (n.highStars ??= []).push(make('path', { d: starDots(HIGH_STARS), display: 'none' }, copy));
    for (const [x, y] of [[520, 70], [1010, 46], [1420, 150]]) {
      make('path', { d: `M${x} ${y - 9}L${x + 2} ${y - 2}L${x + 9} ${y}L${x + 2} ${y + 2}L${x} ${y + 9}L${x - 2} ${y + 2}L${x - 9} ${y}L${x - 2} ${y - 2}Z` }, copy);
    }
  }
  // The moon: once a full turn (the star field repeats every W, about 199°, so a moon in it showed
  // twice, in the windscreen and again in the side window). Three copies a turn apart, TURN_PX, so it
  // wraps behind us; windscreen.js slides n.moonTurn with the stars (wrapped a turn at a time).
  n.moonTurn = make('g', {}, n.stars);
  // (A family with its own full moon, the islands': that one instead, src/islands.js.)
  const islandsGeo = { horizon: HORIZON, turn: TURN_PX, fieldX, depth: FIELD_ROW_DEPTH, sunX: SUN_X };
  if (scenery.moon) moonArt(make, n, world, scenery.moon, islandsGeo);
  else for (const dx of [-TURN_PX, 0, TURN_PX]) {
    const x = R1(MOON_X + dx);
    make('path', { d: `M${x} 70A24 24 0 1 0 ${x} 118A19 24 0 1 1 ${x} 70Z`, fill: '#F4E3B5' }, n.moonTurn);
  }
  // The aurora, just after the stars (a family with one: its shapes.aurora), built once: auroraArt.
  if (scenery.aurora) auroraArt(make, n, world, scenery.aurora);
  // The eclipse's planets and bright stars (a scenery with an eclipse, src/eclipse.js): after the stars, before the sun.
  const eclipsePal = scenery.eclipse ? eclipseColours(scenery.eclipse) : null;
  if (scenery.eclipse) eclipseSkyArt(make, n, world, { sky: scenery.eclipse.sky ?? [], pxPerDeg: [TAXI_FOCAL * Math.PI / 180, PITCH_PX], pal: eclipsePal });
  // The everyday sky's details (src/sky-details.js), each hidden until it shows: the shooting star with
  // the stars, a storm's glow far off on the horizon, then (below) the traffic's lights, the sunbeams
  // under the cloud layer, the glory on the sea of clouds and the low sun's glare over it all.
  const skyDefs = make('defs', {}, svg);
  const skyPlaces = { stars: n.stars, storm: make('g', {}, world) };

  // The afterglow after the sunset (a family whose sets have light.afterglow): stacked low domes, flat and
  // translucent, wide and low where the sun went down (windscreen.js moves them with the sun), behind it.
  // (Or before the sunrise, a set's dawnGlow, with the real sun only: scenery.sun.)
  if (scenery.setLight?.some((l) => l.afterglow > 0 || (scenery.sun && l.dawnGlow > 0))) {
    n.afterglow = make('g', { display: 'none' }, world);
    // (With the real sun, scenery.sun, the dawn's glow: more, wider, fainter domes, so no edge shows as a hill.)
    // (Each a half ellipse, round on top: the dusk's pointed domes, stacked this many, read as a pyramid.)
    // (Twice, the second a turn away, n.afterglowTurn: the glow is so wide that with the sun behind us both its ends
    // are in view, one on each side; windscreen.js shows the second only then, glowTurn.)
    n.afterglowTurn = make('g', { display: 'none' }, n.afterglow);
    for (const g of [n.afterglow, n.afterglowTurn]) {
      if (scenery.sun) for (const [w, h, o] of REAL_GLOW) make('path', { d: `M${SUN_X - w} ${HORIZON + 1}A${w} ${h} 0 0 1 ${SUN_X + w} ${HORIZON + 1}Z`, 'fill-opacity': o }, g);
      else for (const [w, h, o] of AFTERGLOW) make('path', { d: `M${SUN_X - w} ${HORIZON + 1}Q${SUN_X - w * 0.55} ${HORIZON - h * 0.98} ${SUN_X} ${HORIZON - h}Q${SUN_X + w * 0.55} ${HORIZON - h * 0.98} ${SUN_X + w} ${HORIZON + 1}Z`, 'fill-opacity': o }, g);
    }
  }
  n.sunGroup = make('g', {}, world);
  // (The real sun, scenery.sun: its disc nearer its true size, as the dawn sheet drew it, its halo a soft glow
  // round it; the sun's place matters there, so it no longer fills a band of sky as the poster sun does.)
  // (An eclipse's bigger sun, eclipse.bite.size: the disc that many times bigger, its glow a little less so; and its
  // glow is the eclipse's own, one soft fall-off, in place of the two halos.)
  const bigger = scenery.eclipse?.bite?.size ?? 1;
  const [sunR, halo1, halo2] = (scenery.sun ? REAL_SUN : [44, 72, SUN_HALO]).map((r, i) => Math.round(r * (i ? 1 + (bigger - 1) * 0.6 : bigger)));
  if (!scenery.eclipse) {
    n.sunHalo2 = make('circle', { cx: SUN_X, cy: HORIZON, r: halo2, 'fill-opacity': 0.12 }, n.sunGroup);
    n.sunHalo1 = make('circle', { cx: SUN_X, cy: HORIZON, r: halo1, 'fill-opacity': 0.22 }, n.sunGroup);
  }
  n.sun = make('circle', { cx: SUN_X, cy: HORIZON, r: sunR }, n.sunGroup);
  // (The eclipse's glow, crown, crescent, moon and bead, at the sun: src/eclipse.js.)
  if (scenery.eclipse) eclipseSunArt(make, n, n.sunGroup, { size: sunR, halo: halo2, defs: skyDefs, id: `${glassClip}-eclipse`, pal: eclipsePal });
  // The low sun's glare's glow (src/sky-details.js): just after the sun, so the ground, the deck, the clouds and the
  // hills lie over its lower half and it stays in the sky (Remy's pick of 15 Dec, "Glare: 1, sky only").
  skyPlaces.glareSky = make('g', {}, world);

  // The cloud layer seen from below while climbing: a solid base with puffs hanging down.
  // windscreen.js moves it down towards the horizon as we climb.
  // Its far edge is a row of puffs; rows of bigger puffs stream from it towards us, overhead.
  n.ceiling = make('g', {}, world);
  n.ceilingBase = make('rect', { x: -1500, y: -1400, width: 4600, height: 1402 }, n.ceiling);
  const ceilingCopies = [-W, 0, W, 2 * W];
  n.ceilingPuffs = make('path', { d: puffRow(0, 26, 3, false, ceilingCopies) + puffRow(0, 14, 11, false, ceilingCopies) }, n.ceiling);
  n.ceilingRowsGroup = make('g', {}, n.ceiling);
  n.ceilingRows = [];
  for (let i = 0; i < CEILING_ROWS; i++) n.ceilingRows.push(make('path', { d: floorRow(3 + i * 7, CEILING_ROW_HALF, false).puffs }, n.ceilingRowsGroup));

  // A far-away aircraft and its contrail, passing now and then in the cruise (src/passing-traffic.js).
  // The trail is four segments, fainter and thinner towards its old end.
  const contrailArt = (group) => ({
    group,
    segments: [0.9, 0.6, 0.34, 0.15].map((opacity, i) => make('path', {
      fill: 'none', stroke: '#FFFFFF', 'stroke-width': TRAIL_WIDTHS[i], 'stroke-opacity': opacity, 'stroke-linecap': 'butt',
    }, group)),
    // A tiny poster-style airliner (PLANE_ART): windscreen.js gives it its outline for the kind.
    plane: make('path', { d: PLANE_ART.side, fill: '#F2F4F8' }, group),
  });
  n.contrail = make('g', {}, world);
  ({ segments: n.contrailSegments, plane: n.contrailPlane } = contrailArt(n.contrail));
  skyPlaces.traffic = make('g', {}, world);
  // The aircraft the crew point at (SET sighting): the same art, one more made each time more are in the sky at once
  // than ever before in the flight (most flights: one or two), and kept.
  n.sightings = [];
  n.addSighting = () => {
    const art = contrailArt(make('g', { display: 'none' }, skyPlaces.traffic));
    // (belly: its underside, for the one coming at us; the lights with a steady white one.)
    const belly = make('path', { d: PLANE_ART.below, fill: FRONT_FILL, display: 'none' }, art.group);
    n.sightings.push({ ...art, belly, lights: details.nightTraffic ? trafficLightsArt(make, skyPlaces.traffic, true) : null });
  };
  skyPlaces.beams = make('g', {}, world);

  // The ground far below from the air (src/far-ground.js): under the mountains, the departure's ground,
  // the climb's land and the sea of clouds, so all of them stand or lie on it. (A family with its own
  // ocean, the islands, has that instead.)
  // (No town's lamp stands on the water: the far waters' pieces and the arrival map's water.)
  const townsWet = scenery.towns ? wetTest([...waterPieces(scenery.waters).map((q) => q.pts), ...(scenery.arrivalMap?.water ?? [])], scenery.arrivalMap?.islands ?? []) : null;
  // (Its clear night sea, on a route with a sea below: the moon's path under the crescent drawn above, MOON_X, a
  // turn apart as it is; the aurora's sheen under the family's ribbons; the flight's own boats.)
  if (!scenery.ocean) farGroundArt(make, n, world, { horizon: HORIZON, sunX: SUN_X, cx: CX, forest: scenery.forest ?? null, woods: hasWoods(scenery.below), waters: scenery.waters ?? null, towns: scenery.towns ?? null, townsWet,
    sea: hasSea(scenery.below), turn: TURN_PX, moonX: scenery.moon ? null : MOON_X, aurora: scenery.aurora ?? null, boats: scenery.boats ?? null, alpsBeside: scenery.alpsBeside });
  n.terrain = make('g', {}, world);
  // The left range (the departure's hills and snowy mountains) is a panorama all the way round,
  // drawn three times a turn apart (thrice): windscreen.js wraps its shift.
  n.farLeft = make('path', { d: thrice(ridge(FAR_LEFT)) }, n.terrain);
  n.farWest = make('path', { d: thrice(ridge(FAR_WEST)) }, n.terrain);
  n.farRight = make('path', { d: ridge(FAR_RIGHT, RIGHT_FOOT) }, n.terrain);
  n.snow = make('g', {}, n.terrain);
  n.snowLeft = make('path', { d: thrice(SNOW_LEFT) }, n.snow);
  n.snowRight = make('path', { d: SNOW_RIGHT }, n.snow);
  n.nearLeft = make('path', { d: thrice(ridge(NEAR_LEFT)) }, n.terrain);
  n.nearWest = make('path', { d: thrice(ridge(NEAR_WEST)) }, n.terrain);
  n.nearRight = make('path', { d: ridge(NEAR_RIGHT, RIGHT_FOOT) }, n.terrain);
  n.city = make('path', { d: thrice(CITY) }, n.terrain);
  n.cityWindows = make('path', { d: thrice(CITY_WINDOWS) }, n.terrain);
  // A city's lights on the departure's horizon (its kit's look.cityGlow), hidden without one.
  cityGlowArt(make, n, world);

  // Below the horizon when airborne: the land (the sea is drawn over the hills of Provence, below).
  n.below = make('g', {}, world);
  n.belowLand = make('rect', { x: -9000, y: HORIZON, width: 18000, height: 3000 }, n.below);
  n.belowNearSlot = make('g', {}, n.below);
  n.town = make('path', {}, n.below);

  // Climbing inland: the hills of Provence below (rows streaming towards us over a plain base), the
  // blue haze that deepens over them with height, and the scattered cumulus we climb past.
  n.land = make('g', {}, world);
  n.landBase = make('rect', { x: -1500, y: 0, width: 4600, height: 1400 }, n.land);
  n.landNearSlot = make('g', {}, n.land); // (the ground's near rows while climbing inland: windscreen.js)
  n.landRowsGroup = make('g', {}, n.land);
  n.landRows = [];
  n.landRidges = [];
  n.landWoods = [];
  for (let i = 0; i < LAND_ROWS; i++) {
    const { ridge, woods, walls, roofs } = landRow(2 + i * 11);
    const row = make('g', {}, n.landRowsGroup);
    n.landRidges.push(make('path', { d: ridge }, row));
    n.landWoods.push(make('path', { d: woods }, row));
    make('path', { d: walls, fill: ground.hillWalls }, row);
    make('path', { d: roofs, fill: ground.hillRoofs }, row);
    n.landRows.push(row);
  }
  // The haze over the land: all over it (thicker the higher we are), and a band along its far edge.
  n.landHaze = make('rect', { x: -1500, y: 0, width: 4600, height: 1400 }, n.land);
  n.landHazeBand = make('g', {}, n.land);
  make('rect', { x: -1500, y: 0, width: 4600, height: 0.4, 'fill-opacity': 0.85 }, n.landHazeBand);
  make('rect', { x: -1500, y: 0.4, width: 4600, height: 0.3, 'fill-opacity': 0.5 }, n.landHazeBand);
  make('rect', { x: -1500, y: 0.7, width: 4600, height: 0.3, 'fill-opacity': 0.2 }, n.landHazeBand);

  // The sea seen from the air at the departure, where it really is (windscreen.js projects the
  // departure kit's look.sea from where we are): over the hills' rows, so they never show through it.
  n.seaTop = make('g', {}, world);
  // (On a mainland's shore whose ground has patches: a strip of bare land along the water, under the sea's edge.)
  if (sea?.horizon && ground.cover !== 0) n.shoreLand = make('path', { fill: 'none', 'stroke-width': 14, 'stroke-linejoin': 'round' }, n.seaTop);
  n.sea = make('path', {}, n.seaTop);
  n.shore = make('path', { fill: 'none', 'stroke-width': 1.5, 'stroke-linejoin': 'round', 'stroke-opacity': 0.85 }, n.seaTop);
  // (Its bergs, a departure kit's look.sea.bergs, over each drawing of that sea: src/bay-bergs.js; none elsewhere.)
  const bergNodes = (parent) => { const group = make('g', {}, parent); return { group, lit: make('path', {}, group), shade: make('path', {}, group) }; };
  const bergs = Boolean(sea?.bergs);
  if (bergs) n.bergs = bergNodes(n.seaTop);
  n.glints = make('g', { 'fill-opacity': 0.7 }, n.seaTop);
  // (A mainland's shore, sea.horizon: one path, the strokes cut to the water as we pass: windscreen.js glintsOnSea.)
  if (sea?.horizon) n.glintsOnSea = make('path', {}, n.glints);
  else for (const [x, y, w] of SEA_GLINTS) make('rect', { x, y, width: w, height: 3 }, n.glints);
  // The ocean seen from the air (a family with one: the islands', src/islands.js), over the departure's sea.
  if (scenery.ocean) oceanArt(make, n, world, scenery.ocean, scenery.sea ? { ...islandsGeo, fineBands: true } : islandsGeo);
  // (The small waves on it, low down: src/sea-waves.js; under all that stands on the sea or flies over it.)
  if (scenery.ocean) n.seaWaves = seaWavesArt(make, world);
  // The city of lights round the departure, seen climbing out over it (src/departure-city.js: a scenery's
  // departureCity, New York → Bermuda's), its land laid on the ocean, under the horizon's haze.
  // (The real sun's dawn glow mirrored on the sea under it, scenery.sun with a set's dawnGlow: the same faint half
  // ellipses, flat, below the sea's horizon; windscreen.js moves it with the sun and the sea's dip.)
  if (scenery.sun && scenery.ocean && scenery.setLight?.some((l) => l.dawnGlow > 0)) {
    n.seaGlow = make('g', { display: 'none' }, world);
    n.seaGlowTurn = make('g', { display: 'none' }, n.seaGlow); // (a turn away, as n.afterglowTurn)
    for (const g of [n.seaGlow, n.seaGlowTurn]) {
      for (const [w, h, o] of REAL_GLOW) make('path', { d: `M${SUN_X - w * SEA_GLOW_WIDER} ${HORIZON}A${w * SEA_GLOW_WIDER} ${h * 0.28} 0 0 0 ${SUN_X + w * SEA_GLOW_WIDER} ${HORIZON}Z`, 'fill-opacity': o }, g);
    }
  }
  if (scenery.departureCity) n.depCity = departureCityArt(make, world, scenery.departureCity, scenery.departureMap);
  // The haze where the ground meets the sky: a band one unit tall that windscreen.js stretches
  // (deeper as we climb and see further).
  n.groundHaze = make('g', {}, world);
  make('rect', { x: -1500, y: 0, width: 4600, height: 0.4, 'fill-opacity': 0.8 }, n.groundHaze);
  make('rect', { x: -1500, y: 0.4, width: 4600, height: 0.3, 'fill-opacity': 0.45 }, n.groundHaze);
  make('rect', { x: -1500, y: 0.7, width: 4600, height: 0.3, 'fill-opacity': 0.2 }, n.groundHaze);

  n.cumulus = make('g', {}, world);
  n.cumulusRows = [];
  n.cumulusShades = [];
  for (let i = 0; i < CUMULUS_ROWS; i++) {
    const { puffs, shade } = cumulusRow(5 + i * 13);
    const row = make('g', {}, n.cumulus);
    make('path', { d: puffs }, row);
    n.cumulusShades.push(make('path', { d: shade }, row));
    n.cumulusRows.push(row);
  }

  // The sea of clouds below us, above the cloud layer: a base and rows of puffs that
  // windscreen.js streams towards us, each moved and scaled in perspective around CX.
  n.cloudFloor = make('g', {}, world);
  n.floorBase = make('rect', { x: -1500, y: HORIZON + 4, width: 4600, height: 1600 - HORIZON - 4 }, n.cloudFloor);
  // A flight with a weather journey (src/weather.js) has its tops dealt into DECK_BUCKETS buckets, each
  // drawn or not (n.floorBuckets, n.floorNearBuckets: per row, [lit, shade] per bucket); its tops' kind
  // (weather.kinds, by the journey's states): today's broad tops (seaRow) or the old deck's small lumps
  // (smallRow), each kind's rows built by deckArt. Each row is
  // its lit tops, then its shade over them (in a group of their own when bucketed), as before.
  const weather = scenery.weather ?? null;
  const buckets = weather ? DECK_BUCKETS : 1;
  // (Bucketed, a row also keeps its whole lit path and shade path, drawn while every bucket is whole, so
  // a deck the weather leaves whole draws as few shapes as one without a journey; the buckets are drawn
  // only while the cover moves or keeps some of the tops: the same tops, so nothing changes as they swap.
  // Each bucket is a group of its lit tops and their shade (class "shade"), faded as one: a top thins
  // towards what lies behind it, never its shade showing through its lit side.)
  // (The old rug's rows, smallRow, also have their greyer lumps, `grey`: one more path, between the lit
  // tops and the shade, its fill the deck's --rug-grey; the shade then marked class "shade" in every row.)
  // (Its feet's rims, `rim`, too: one more path after the shade, class "rim", in the shade's colour, drawn as
  // much as the deck's under-colour is, --rug-feet: smallRow's FOOT_SAG; and their toes, `toe`, class "toe", the
  // rest, --rug-toes.)
  const deckRowArt = (parent, { puffs, shade, bucketPuffs, bucketShade, grey = null, bucketGrey = null, rim = null, bucketRim = null, toe = null, bucketToe = null }) => {
    const row = make('g', {}, parent);
    const greyArt = (d, g) => (grey === null || !d ? null : make('path', { d, style: 'fill:var(--rug-grey)' }, g));
    const rimArt = (d, g) => (rim === null || !d ? null : make('path', { d, class: 'rim', style: 'opacity:var(--rug-feet,1)' }, g));
    const toeArt = (d, g) => (toe === null || !d ? null : make('path', { d, class: 'toe', style: 'opacity:var(--rug-toes,0)' }, g));
    if (buckets === 1) {
      make('path', { d: puffs }, row);
      greyArt(grey, row);
      const shades = [make('path', grey === null ? { d: shade } : { d: shade, class: 'shade' }, row), rimArt(rim, row), toeArt(toe, row)].filter(Boolean);
      return { row, shades, parts: null };
    }
    const wholeLit = make('path', { d: puffs }, row);
    const wholeGrey = greyArt(grey, row);
    const wholeShade = make('path', { d: shade, class: 'shade' }, row);
    const wholeRim = rimArt(rim, row);
    const wholeToe = toeArt(toe, row);
    const shades = [wholeShade, wholeRim, wholeToe].filter(Boolean);
    const groups = bucketPuffs.map((d, b) => {
      const g = make('g', { display: 'none' }, row);
      make('path', { d }, g);
      greyArt(bucketGrey?.[b], g);
      shades.push(make('path', { d: bucketShade[b], class: 'shade' }, g));
      for (const f of [rimArt(bucketRim?.[b], g), toeArt(bucketToe?.[b], g)]) if (f) shades.push(f);
      return g;
    });
    return { row, shades, parts: { whole: [wholeLit, wholeGrey, wholeShade, wholeRim, wholeToe].filter(Boolean), buckets: groups } };
  };
  // The deck's rows of one kind of tops: its far rows (rowsGroup) and its near rows under us (nearGroup:
  // hidden until a bank shows them), in `parent`.
  const deckArt = (parent, small) => {
    // (The tops of all the far rows are dealt together, and those of all the near rows: so each bucket
    // holds its share of the deck, though a row has only a few tops a period.)
    const dealt = (seeds, size) => (buckets === 1 ? seeds.map(() => null) : dealDeck(seeds.map((seed) => (small
      ? Array.from({ length: smallLumps(seed).runs }, (_, run) => smallRunOrder(seed, run))
      : seaTops(seed, size).map(([, , i]) => seaTopOrder(seed, i)))), buckets));
    const farSeeds = Array.from({ length: FLOOR_ROWS }, (_, i) => 1 + i * 5);
    const nearSeeds = Array.from({ length: FLOOR_NEAR_ROWS }, (_, i) => 41 + i * 5);
    const farDeal = dealt(farSeeds, 1);
    const nearDeal = dealt(nearSeeds, 0.7);
    // (covers: each row's outline, for what lies under it: rowCover.)
    const deck = { rowsGroup: make('g', {}, parent), rows: [], rowShades: [], covers: [], buckets: buckets > 1 ? [] : null };
    for (let i = 0; i < FLOOR_ROWS; i++) {
      const deal = farDeal[i];
      const spec = small ? smallRow(farSeeds[i], FLOOR_ROW_HALF, { buckets, deal }) : seaRow(farSeeds[i], FLOOR_ROW_HALF, { buckets, deal });
      deck.covers.push(spec.cover);
      const { row, shades, parts } = deckRowArt(deck.rowsGroup, spec);
      deck.rowShades.push(shades);
      deck.rows.push(row);
      if (parts) deck.buckets.push(parts);
    }
    // ... and its near rows, nearer than those, under us: hidden until a bank shows them.
    Object.assign(deck, { nearGroup: make('g', { display: 'none' }, parent), nearRows: [], nearShades: [], nearCovers: [], nearBuckets: buckets > 1 ? [] : null });
    for (let i = 0; i < FLOOR_NEAR_ROWS; i++) {
      const deal = nearDeal[i];
      const spec = small ? smallRow(nearSeeds[i], FLOOR_NEAR_HALF, { near: true, buckets, deal }) : seaRow(nearSeeds[i], FLOOR_NEAR_HALF, { size: 0.7, flat: 0.9, buckets, deal });
      deck.nearCovers.push(spec.cover);
      const { row, shades, parts } = deckRowArt(deck.nearGroup, spec);
      deck.nearShades.push(shades);
      deck.nearRows.push(row);
      if (parts) deck.nearBuckets.push(parts);
    }
    return deck;
  };
  // (The deck drawn is n's floorRowsGroup, floorRows... A journey that changes its kind of tops - only
  // through a clear stretch, src/weather.js - has both kinds built, each in a group of its own (n.decks,
  // by kind: the one not drawn hidden); windscreen.js useDeck swaps which one n's names point at.)
  const kinds = weather ? (weather.kinds ?? [weather.tops]) : ['broad'];
  const asDeck = (deck, kind) => ({
    kind, floorPuffs: deck.rowsGroup, floorRowsGroup: deck.rowsGroup, floorRows: deck.rows, floorRowShades: deck.rowShades, floorBuckets: deck.buckets,
    floorNearGroup: deck.nearGroup, floorNearRows: deck.nearRows, floorNearShades: deck.nearShades, floorNearBuckets: deck.nearBuckets,
    floorCovers: deck.covers, floorNearCovers: deck.nearCovers,
  });
  if (kinds.length === 1) {
    Object.assign(n, asDeck(deckArt(n.cloudFloor, kinds[0] === 'small'), kinds[0]));
    n.decks = null;
  } else {
    n.decks = {};
    for (const kind of kinds) {
      const group = make('g', kind === kinds[0] ? {} : { display: 'none' }, n.cloudFloor);
      n.decks[kind] = { group, ...asDeck(deckArt(group, kind === 'small'), kind) };
    }
    const { group: _first, ...first } = n.decks[kinds[0]];
    Object.assign(n, first);
  }
  n.deckKind = kinds[0];

  skyPlaces.glory = make('g', {}, n.cloudFloor);
  // The high cirrus: thin wisps above us, then at our level, then below over the sea of clouds.
  n.cirrus = make('g', {}, world);
  n.cirrusRows = [];
  for (let i = 0; i < CIRRUS_ROWS; i++) n.cirrusRows.push(make('path', { d: cirrusRow(7 + i * 17) }, n.cirrus));

  // The tableaux (src/tableaux.js): the tall cloud over the sea and the near lightning storm, each
  // hidden until its moment. Here, over the sea of clouds and the cirrus and under the arrival's
  // ground, so a tableau stands in the sky where a far cloud stands.
  skyPlaces.tableau = make('g', {}, world);

  // Paris on the horizon (it sits behind the fields, which hide its base); or, when the scenery names
  // one, its landmark: a skyline of towers with lit windows (towersArt), in the same place.
  n.paris = make('g', {}, world);
  if (scenery.landmark && scenery.towers) towersArt(make, n, n.paris, scenery.towers, scenery.landmark);
  else {
    n.parisCity = make('path', { d: cityBand() + TOWERS + HILL }, n.paris);
    n.parisDome = make('path', { d: DOME }, n.paris);
    n.ironTower = make('path', { d: ironTower(IRON_TOWER_X) }, n.paris);
  }
  // The scenery's far peak on the arrival's horizon (a flight with one: Snæfellsjökull). (A hill that
  // stands on the arrival's ground, Mount Royal, is drawn over that ground instead: below.)
  if (scenery.peaks?.length && scenery.peaks[0].stand !== 'ground') peakArt(make, n, world, scenery.peaks[0]);

  // The French countryside below the clouds: a base, rows of the patchwork that windscreen.js
  // streams towards us (each moved and scaled in perspective around CX), and a haze at the horizon.
  n.fields = make('g', {}, world);
  n.fieldBase = make('rect', { x: -1500, y: HORIZON + 1, width: 4600, height: 1200, fill: ground.base }, n.fields);
  n.snowBase = !!ground.baseFrom; // its fill follows the light (windscreen.js)
  // (A city's river under its rows, one shape: windscreen.js pans it with them.)
  if (ground.kind === 'city' && scenery.landmark?.river) n.cityRiver = make('path', { d: cityRiver(scenery.landmark.river, HORIZON + 1400) }, n.fields); // (down to the side window's low corner in a bank)
  // The ground's near rows: the same ground nearer than the far rows (windscreen.js groundNearRows),
  // under them, so they show only where the far rows leave the base bare (below the nearest, between
  // them, in a bank). Hidden until drawn; windscreen.js moves the group into the departure's ground
  // (n.belowNearSlot, over its land and under its towns) while that is the ground in view, and back
  // (n.fieldsNearSlot).
  n.fieldsNearSlot = make('g', {}, n.fields);
  n.groundNear = make('g', { display: 'none' }, n.fieldsNearSlot);
  n.groundNearRows = [];
  n.groundNearCity = ground.kind === 'city' ? [] : null;
  for (let i = 0; i < GROUND_NEAR_ROWS; i++) {
    const seed = 61 + i * 7;
    const row = make('g', { display: 'none' }, n.groundNear);
    if (ground.kind === 'city') {
      const { streets, avenues } = cityRow(seed, scenery.landmark?.river ?? null, { reach: GROUND_NEAR_CITY, depth: GROUND_NEAR_DEPTH, spread: GROUND_NEAR_SPREAD, gap: 2 });
      n.groundNearCity.push({ streets: make('path', { d: streets }, row), avenues: make('path', { d: avenues }, row) });
    } else if (ground.kind === 'islands') {
      // (The islands' sea nearer: the base under it, an island in its lagoon now and then: src/islands.js.)
      islandNearRowArt(make, n, row, seed, ground.islands, { ...islandsGeo, depth: GROUND_NEAR_DEPTH });
    } else {
      const near = { span: GROUND_NEAR_SPAN, depth: GROUND_NEAR_DEPTH, grow: GROUND_NEAR_GROW };
      const { colours, hedges, village, roofs, woods } = ground.kind === 'patches' ? patchRow(seed, { ...ground, ...near }) : fieldRow(seed, { ...near, calm: ground.calm });
      colours.forEach((d, c) => { if (d) make('path', { d, fill: ground.fields[c] }, row); });
      woodsArt(make, row, woods, ground.calm);
      make('path', { d: hedges, fill: ground.hedge }, row);
      if (village && ground.villages !== false) { make('path', { d: village, fill: ground.walls }, row); make('path', { d: roofs, fill: ground.roofs }, row); }
    }
    n.groundNearRows.push(row);
  }
  // A flight that changes family on the way (src/scenery.js joinFamilies): the departure's near rows are
  // its own family's ground (Ilulissat's snowfield), the arrival's the second's (windscreen.js picks).
  const dg = scenery.departureGround;
  if (dg && (dg.kind === 'patches' || dg.kind === 'fields')) {
    n.groundNearDep = make('g', { display: 'none' }, n.fieldsNearSlot);
    n.groundNearDepRows = [];
    for (let i = 0; i < GROUND_NEAR_ROWS; i++) {
      const row = make('g', { display: 'none' }, n.groundNearDep);
      const near = { span: GROUND_NEAR_SPAN, depth: GROUND_NEAR_DEPTH, grow: GROUND_NEAR_GROW };
      const { colours, hedges, village, roofs, woods } = dg.kind === 'patches' ? patchRow(61 + i * 7, { ...dg, ...near }) : fieldRow(61 + i * 7, { ...near, calm: dg.calm });
      colours.forEach((d, c) => { if (d) make('path', { d, fill: dg.fields[c] }, row); });
      woodsArt(make, row, woods, dg.calm);
      make('path', { d: hedges, fill: dg.hedge }, row);
      if (village && dg.villages !== false) { make('path', { d: village, fill: dg.walls }, row); make('path', { d: roofs, fill: dg.roofs }, row); }
      n.groundNearDepRows.push(row);
    }
  }
  n.fieldRowsGroup = make('g', {}, n.fields);
  n.fieldRows = [];
  // A city's carpet of lights: its rows' paths (n.cityRows: water, streets, avenues each), coloured
  // by the light in windscreen.js; the base rect's too (n.fieldBase).
  if (ground.kind === 'city') {
    n.cityRows = [];
    const river = scenery.landmark?.river ?? null;
    for (let i = 0; i < FIELD_ROWS; i++) {
      const { streets, avenues } = cityRow(1 + i * 7, river);
      const row = make('g', {}, n.fieldRowsGroup);
      n.cityRows.push({
        streets: make('path', { d: streets }, row),
        avenues: make('path', { d: avenues }, row),
      });
      n.fieldRows.push(row);
    }
  // (Under an island's own map (New York → Bermuda's: its land), the arrival's rows have no generic islands: Bermuda
  // stands alone, about 600 miles from anything, its islets the map's.)
  } else if (ground.kind === 'islands') islandRowsArt(make, n, scenery.arrivalMap?.land?.length ? { ...ground.islands, share: 0 } : ground.islands, FIELD_ROWS, islandsGeo);
  else for (let i = 0; i < FIELD_ROWS; i++) {
    // (A snowfield, the family's ground's options: few patches, few cracks, no river, no villages.)
    const { colours, hedges, village, roofs, woods } = ground.kind === 'patches' ? patchRow(1 + i * 7, ground) : fieldRow(1 + i * 7, { calm: ground.calm });
    const row = make('g', {}, n.fieldRowsGroup);
    colours.forEach((d, c) => { if (d) make('path', { d, fill: ground.fields[c] }, row); });
    woodsArt(make, row, woods, ground.calm);
    if (i === 3 && ground.riverRow !== false) make('path', { d: riverPath(i), fill: ground.river }, row);
    make('path', { d: hedges, fill: ground.hedge }, row);
    if (village && ground.villages !== false) { make('path', { d: village, fill: ground.walls }, row); make('path', { d: roofs, fill: ground.roofs }, row); }
    n.fieldRows.push(row);
  }
  // The dark coming over the fields (a family whose ground darkens: its fields' colours are fixed, so at
  // dusk and night a flat veil of the light's own land colour lies over them, its opacity from the dark:
  // windscreen.js), over the rows and under the arrival's map, whose water keeps the sky's last light.
  if (ground.darkens) n.fieldsDark = make('rect', { x: -1500, y: HORIZON + 1, width: 4600, height: 1200, display: 'none' }, n.fields);
  // The arrival's map (src/arrival-map.js, the flight's own: Ilulissat → Montréal): the city as flat
  // ground, then the real water, over the rows and under the haze at the horizon; their outlines are
  // worked out a frame by windscreen.js (nonzero: the islands are wound the other way).
  // The city is the map's outline filled with a muted ground (streets and roofs), and over it, clipped to
  // the same outline, its own rows of soft patches (the streets' and the parks' trees in autumn) that
  // windscreen.js moves exactly as it moves the field rows, so the town streams in perspective with the
  // fields round it instead of lying on them as one flat colour.
  if (scenery.arrivalMap) {
    n.arrivalMap = make('g', {}, n.fields);
    // (An island's map, New York → Bermuda's (src/arrival-map.js MAP_LAYERS): its layers first, under the city and
    // the water a map of those has: the platform's lagoon, its darker floor, the rim reef, the land with its beach
    // (the land's own outline stroked in the beach's colour, under its fill: a thin pale line outside it), the
    // sounds and ponds over the land. Only the layers the map has; a map without them makes none.)
    // (An island's map is drawn in two parts (src/arrival-map.js mapSplit): each layer's far rings, then its near ones,
    // n.mapNear, worked out every frame; a map of the other kind has only the one.)
    const island = Boolean(scenery.arrivalMap.land?.length);
    const layerPath = (k) => make('path', { d: '', 'fill-rule': 'nonzero', ...(k === 'land' ? { 'stroke-width': MAP_BEACH_PX, 'paint-order': 'stroke', 'stroke-linejoin': 'round' } : {}) }, n.arrivalMap);
    n.mapLayers = {};
    if (island) n.mapNear = {};
    for (const k of MAP_DRAWN.filter((key) => scenery.arrivalMap[key]?.length)) {
      n.mapLayers[k] = layerPath(k);
      if (island) n.mapNear[k] = layerPath(k);
    }
    if (!Object.keys(n.mapLayers).length) n.mapLayers = null;
    // (Its trees and houses (src/arrival-map.js mapDots, stage 3's part B): over its layers, the trees, then each
    // house's wall and its white roof. Only on a map that has them.)
    // (An island's map (its land) also has the sun's glitter on its water: the sea's own glitter path (sunSea) shown
    // again over its lagoon and its sounds, a <use> of it masked to them (their outline in white, written as the map
    // is: carried on every frame while the glitter shows), over the water's layers and under the dots. Its href is
    // given once the glitter is made. A mask, not a clip: a clip's outline changed every frame cost the main thread
    // about 5 % of the time in the turn onto the final (Chrome's PrePaint, traced; the trim, 5 Dec), a mask's about
    // nothing.)
    if (scenery.arrivalMap.land?.length && scenery.ocean && details.sunSea) {
      const glint = `ws-map-glint-${++cityClips}`;
      const mask = make('mask', { id: glint, maskUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 }, make('defs', {}, n.arrivalMap));
      n.mapGlintClip = make('path', { d: '', fill: '#fff' }, mask);
      n.mapGlintClipNear = make('path', { d: '', fill: '#fff' }, mask);
      n.mapGlint = make('use', { mask: `url(#${glint})`, display: 'none' }, n.arrivalMap);
    }
    if (scenery.arrivalMap.houses?.length || scenery.arrivalMap.trees?.length) {
      n.mapDots = Object.fromEntries(MAP_DOTS.map((k) => [k, make('path', { d: '' }, n.arrivalMap)]));
      if (island) n.mapDotsNear = Object.fromEntries(MAP_DOTS.map((k) => [k, make('path', { d: '' }, n.arrivalMap)]));
    }
    const clip = `ws-city-${++cityClips}`;
    // (One outline, written once a frame: the clip's path, and the town's ground a <use> of it.)
    n.mapCityClip = make('path', { d: '', id: `${clip}-outline` }, make('clipPath', { id: clip }, make('defs', {}, n.arrivalMap)));
    n.mapCity = make('use', { href: `#${clip}-outline` }, n.arrivalMap);
    n.cityTexture = make('g', { 'clip-path': `url(#${clip})` }, n.arrivalMap);
    // (Its near rows first, under its far ones, as the ground's own near rows are: windscreen.js moves
    // and shows them with the ground's near rows of the same number.)
    // (A ground's town (shapes.ground.town, a variant's: the urban treatments of stage 3's second sheet):
    // its rows are blocks in its own fixed colours; otherwise the soft patches, coloured by the light.)
    const town = ground.town;
    const townRows = (parent, count, seed, opts) => Array.from({ length: count }, (_, i) => {
      const row = make('g', {}, parent);
      if (town) {
        blockRowArt(make, row, blockRow(seed + i * 7, { ...opts, blocks: town.blocks }), town);
        return { row, patches: [] };
      }
      return { row, patches: townRow(seed + i * 7, opts).map((d) => (d ? make('path', { d }, row) : null)) };
    });
    // (A map with no city, water only (Montréal → New York's stage 2: the Hudson), has no town rows: they
    // would be painted under an empty outline every frame for nothing.)
    if (scenery.arrivalMap.city?.length) {
      n.cityTextureNearGroup = make('g', { display: 'none' }, n.cityTexture);
      n.cityTextureNear = townRows(n.cityTextureNearGroup, GROUND_NEAR_ROWS, 361, { span: town ? TOWN_BLOCK_NEAR_SPAN : TOWN_NEAR_SPAN, depth: GROUND_NEAR_DEPTH, grow: GROUND_NEAR_GROW, count: TOWN_NEAR_DOTS });
      n.cityTextureRows = townRows(n.cityTexture, FIELD_ROWS, 301, { span: town ? TOWN_BLOCK_SPAN : TOWN_SPAN });
    }
    // (The town under the same veil as the fields: one more use of its outline.)
    if (n.fieldsDark) n.mapCityDark = make('use', { href: `#${clip}-outline`, display: 'none' }, n.arrivalMap);
    n.mapWater = make('path', { d: '', 'fill-rule': 'nonzero' }, n.arrivalMap);
  }
  n.fieldHaze = make('rect', { x: -1500, y: HORIZON + 1, width: 4600, height: 5 }, n.fields);
  n.fieldHaze2 = make('rect', { x: -1500, y: HORIZON + 6, width: 4600, height: 4 }, n.fields);
  // The towns' lights at dusk and night on this ground (src/valley-towns.js: the approach's own depth, as
  // the arrival's map), over its haze.
  // The valley's hills on this ground (E, the Hudson Highlands: src/valley-towns.js), under the towns' lights.
  // (Over an island's map (Bermuda → St Maarten's hills) in the map's own layer, over its land and dots: the fields are
  // not drawn under an island's map.)
  if (scenery.hills) n.hills = hillArt(make, scenery.arrivalMap?.land?.length ? n.arrivalMap : n.fields, scenery.hills);
  if (scenery.towns) n.townsLow = townArt(make, n.fields, scenery.towns.places, 'low', townsWet);
  // The city of lights at night (src/city-lights.js, Montréal → New York's stage 3): the city's glow low in the
  // sky over it, the generic skyline on its horizon (its feet under the far city's lamps), then the lamps,
  // tile by tile as they are first needed.
  if (scenery.nightCity) {
    n.nyGlow = make('g', { display: 'none' }, n.fields);
    n.nyGlowDomes = glowPaths().map((d) => make('path', { d }, n.nyGlow));
    if (scenery.nightCity.skyline) n.nightSkyline = nightSkylineArt(make, n.fields, scenery.nightCity.skyline);
    n.nightCity = cityArt(make, n.fields, scenery.nightCity, scenery.arrivalMap);
    // The boats on the water (src/water-life.js, stage 4): each a white masthead light and its two side lights.
    n.nyBoats = (scenery.nightCity.boats ?? []).map(() => {
      const g = make('g', { display: 'none' }, n.fields);
      return { g, mast: make('circle', { r: 1, fill: BOAT_COLOURS.mast }, g), green: make('circle', { r: 0.85, fill: BOAT_COLOURS.green }, g), red: make('circle', { r: 0.85, fill: BOAT_COLOURS.red }, g) };
    });
  }
  // A hill standing on the arrival's ground (Mount Royal): over the ground and its haze.
  if (scenery.peaks?.length && scenery.peaks[0].stand === 'ground') peakArt(make, n, n.fields, scenery.peaks[0]);
  // The light on the water, over the sea below and under the airfield: by day the sun's glitter path
  // (the shared sky detail sunSea, over a family's ocean), by night the moon's streak.
  if (scenery.ocean && details.sunSea) sunSeaArt(make, n, world, details.sunSea, islandsGeo);
  // An island's map (New York → Bermuda's, stage 3's part B): not in the fields but over the ocean and its glitter, under
  // the cumulus and the runway, so the island is seen from its first sight high in the descent, over the sea's own
  // colours, its land over the glitter (its lagoon's own glitter the map's <use> of it), and the clouds over it; the
  // low haze under the sun (sunSea.haze) over it: five flat lenses (SUN_HAZE), faint, on the sea's horizon.
  if (scenery.arrivalMap?.land?.length) {
    world.append(n.arrivalMap);
    n.mapIsland = true;
    // (A city of lights on an island's map (St Maarten → Panama's): its glow, skyline, lamps and boats moved out of the
    // fields, which are not drawn under the map, to over the map's land, in the same order.)
    if (n.nightCity) world.append(...[n.nyGlow, n.nightSkyline?.node, n.nightCity.node, ...(n.nyBoats ?? []).map((b) => b.g)].filter(Boolean));
    if (n.mapGlint) {
      const id = `ws-sun-sea-${cityClips}`;
      n.sunSea.setAttribute('id', id);
      n.mapGlint.setAttribute('href', `#${id}`);
    }
    if (details.sunSea?.haze) {
      n.sunHaze = make('g', { display: 'none' }, world);
      n.sunHazeBands = SUN_HAZE.map(([rx, ry, k]) => make('path', { d: hazeLens(rx, ry), 'fill-opacity': R2(details.sunSea.haze * k) }, n.sunHaze));
    }
  }
  // The dawn sea's cumulus in rows across the track and their shadows (src/cumulus-sea.js: a scenery's cumulus,
  // New York → Bermuda's), over the sea and the sun's glitter on it, which their shadows dim.
  if (scenery.cumulus) n.cumulusSea = cumulusArt(make, world, scenery.cumulus, { cx: CX, horizon: HORIZON, pxRad: TAXI_FOCAL, pyRad: (PITCH_PX * 180) / Math.PI, turnPx: TURN_PX, sunX: SUN_X });
  // The island we take off from (src/leaving-island.js: a scenery's departureIsland, Bermuda's and St Maarten's), over the
  // ocean, its waves and the sun's glitter on it, and over the small clouds of the climb (low on the sky they are far
  // beyond its hills), under the runway.
  if (scenery.departureIsland) n.leaving = leavingArt(make, world, scenery.departureIsland);
  if (scenery.moon) streakArt(make, n, world, scenery.moon, islandsGeo);
  // (Over an island's map with a city on it the moon's streak lies on the sea, under the land: St Maarten → Panama's
  // night, the map's land the isthmus. Only there: the other islands' flights keep their layers as they were.)
  if (n.streak && n.mapIsland && n.nightCity) world.insertBefore(n.streak, n.arrivalMap);
  // Ilulissat's icefjord (src/icefjord.js): the bay of icebergs on the Reykjavík - Ilulissat
  // arrival, in the same slot and for the same reason — over the arrival's ground and the sea of
  // clouds, under the runway and the airfield, which are drawn on the coast it beaches against.
  // Only a flight whose scenery file names one has it; `seed` is that flight's own variation, which
  // reaches the bergs' arrangement and nothing else in the picture.
  if (scenery.icefjord) icefjordArt(make, n, world, scenery.icefjord, { horizon: HORIZON, cx: CX, sunX: SUN_X, lands: iceLands }, seed);
  // The autumn valley (src/valley.js), in the same slot: over the ground below and the sea of clouds,
  // under the runway and the airfield, which stand on its floor. Only a scenery that names one.
  if (scenery.valley) valleyArt(make, n, world, scenery.valley, { horizon: HORIZON, cx: CX, f: TAXI_FOCAL }, scenery.light.valleySky ? skyLayer : null);

  // Runway 25 on the approach and the roll-out: airport grass, the runway, its white markings,
  // edge lights, the green threshold bar, the approach light bars and the four slope lights (PAPI).
  // windscreen.js draws them in perspective from the height and the distance to go.
  n.approachSet = make('g', {}, world);
  n.apGrass = make('path', {}, n.approachSet);
  airfieldFlatArt(make, n, n.approachSet, 'ap', taxiLights);
  n.apRunway = make('path', {}, n.approachSet);
  n.apMarks = make('path', { fill: '#F3F1EA' }, n.approachSet);
  n.apEdge = make('path', { fill: '#FFF1C9' }, n.approachSet);
  n.apThreshold = make('path', { fill: '#58D27A' }, n.approachSet);
  n.apLights = make('path', { fill: '#FFFFFF' }, n.approachSet);
  // (The approach lights' red side rows, and the sequenced flasher running in towards the runway.)
  n.apLightsRed = make('path', { fill: RUNWAY_RED }, n.approachSet);
  n.apFlash = make('path', { fill: '#FFFFFF' }, n.approachSet);
  airfieldTallArt(make, n, n.approachSet, 'ap');
  n.papiBox = make('path', { fill: '#2A2E3A' }, n.approachSet);
  n.papiWhite = make('path', { fill: '#FFFFFF' }, n.approachSet);
  n.papiRed = make('path', { fill: '#F0453A' }, n.approachSet);
  // The autumn valley's slopes beside the floor (src/valley.js v.front) stand in front of the airfield's
  // grass, which runs out past the floor's edges, and its village on the floor (v.town) on it.
  if (n.valley) world.append(n.valley.front, n.valley.town);

  // Runway set: the airport's ground, the wide grass and the sea (the departure kit's), the other
  // runway, the take-off runway, its dashes and its lights.
  n.runwaySet = make('g', {}, world);
  n.runwayStrip = make('path', {}, n.runwaySet); // the airport's own ground, under the wide grass
  n.grass = make('path', { d: GRASS_EDGE(0, 0) }, n.runwaySet);
  n.runwaySea = make('path', {}, n.runwaySet);
  if (bergs) n.runwayBergs = bergNodes(n.runwaySet);
  n.otherRunway = make('path', {}, n.runwaySet);
  n.otherMarks = make('path', { fill: '#E9E6DC' }, n.runwaySet);
  n.runway = make('path', {}, n.runwaySet);
  n.dashes = make('path', { fill: '#F3F1EA' }, n.runwaySet);
  n.edgeLights = make('path', { fill: RUNWAY_WHITE }, n.runwaySet);
  runwayLightsArt(make, n, n.runwaySet, '');

  // Apron: plain ground, under the taxi set.
  n.apron = make('rect', { x: -1500, y: HORIZON, width: 4600, height: 1200 }, world);

  // Taxi set, drawn in perspective along the taxi route by windscreen.js: the airport's grass, the
  // arrival's skyline (panned as we turn), the taxiway, runways to cross, the red ground paint and
  // the yellow holding position bars, the centreline, blue edge lights, the arrival's buildings (its
  // kit's look), then the signs.
  n.taxiSet = make('g', {}, world);
  n.orlySkyline = make('g', {}, n.taxiSet);
  n.orlyTrees = make('path', { d: ORLY_TREES }, n.orlySkyline);
  n.orlyFar = make('path', { d: ORLY_FAR }, n.orlySkyline);
  // The airport's grass: all the ground, or (lining up at the departure) with the sea strip of the take-off view.
  n.taxiGrass = make('path', { d: GRASS_EDGE(0, 0) }, n.taxiSet);
  n.taxiSea = make('path', {}, n.taxiSet);
  if (bergs) n.taxiBergs = bergNodes(n.taxiSet);
  // (An island's map on the ground (New York → Bermuda's, src/arrival-map.js mapOnGround): over the taxi view's ground,
  // which is then the sea's, its layers as from the air, then its trees and houses standing on them, under the airfield:
  // in GROUND_BANDS bands, the farthest first, in each the houses' walls and roofs under its trees.)
  if (scenery.arrivalMap?.land?.length) {
    n.taxiIsland = make('g', {}, n.taxiSet);
    n.taxiIslandLayers = Object.fromEntries(GROUND_LAYERS.filter((k) => scenery.arrivalMap[k]?.length).map((k) => [k, make('path', { d: '', 'fill-rule': 'nonzero' }, n.taxiIsland)]));
    n.taxiIslandDots = Array.from({ length: GROUND_BANDS }, () => Object.fromEntries(['walls', 'roofs', 'trees'].map((k) => [k, make('path', { d: '' }, n.taxiIsland)])));
  }
  airfieldFlatArt(make, n, n.taxiSet, 'taxi');
  n.taxiway = make('path', {}, n.taxiSet);
  n.taxiOtherRunway = make('path', {}, n.taxiSet);
  n.taxiOtherMarks = make('path', { fill: '#E9E6DC' }, n.taxiSet);
  n.taxiRunway = make('path', {}, n.taxiSet);
  n.taxiRunwayMarks = make('path', { fill: '#F3F1EA' }, n.taxiSet);
  n.taxiRunwayLights = make('path', { fill: RUNWAY_WHITE }, n.taxiSet);
  runwayLightsArt(make, n, n.taxiSet, 'taxi');
  airfieldTallArt(make, n, n.taxiSet, 'taxi');
  // (The island's trees and houses that stand in front of the airfield's buildings: mapOnGround's fore.)
  if (n.taxiIsland) {
    const g = make('g', {}, n.taxiSet);
    n.taxiIslandFore = { g, ...Object.fromEntries(['walls', 'roofs', 'trees'].map((k) => [k, make('path', { d: '' }, g)])) };
  }
  n.groundPaint = make('path', { fill: SIGN_RED }, n.taxiSet);
  n.groundWords = [0, 1].map(() => {
    const t = make('text', { x: 50, y: 31, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': 30 }, n.taxiSet);
    return t;
  });
  n.holdBars = make('path', { fill: SIGN_YELLOW }, n.taxiSet);
  n.centreline = make('path', { fill: SIGN_YELLOW }, n.taxiSet);
  // The taxi light's pool (src/taxi-light.js): over the ground and its paint, under the edge lights
  // and the signs. windscreen.js moves it to the runway set (or the landing's) when that is the ground drawn.
  n.taxiPool = taxiLightArt(make, make('defs', {}, svg));
  n.taxiSet.append(n.taxiPool);
  n.edgeMarkers = make('path', { fill: '#5B8DEF' }, n.taxiSet);
  // Terminal set at the departure: our stand, the terminal, the jet bridge, the tower and two
  // floodlight masts. It stands on the taxi set's ground (in it, above the ground, below the signs):
  // windscreen.js places it by its bearing and distance from where we are.
  n.terminalSet = make('g', { id: TERMINAL_ID }, n.taxiSet);
  const t = n.terminalSet;
  make('path', { d: 'M797 336L803 336L828 540L772 540Z', fill: '#F2C230' }, t);
  n.tower = make('g', {}, t);
  // (Its stem goes down behind the roof (186 to 202): it stands behind the terminal, no sky under it.)
  make('rect', { x: 1290, y: 70, width: 26, height: 140 }, n.tower);
  make('path', { d: 'M1268 52H1338L1328 82H1278Z' }, n.tower);
  n.towerGlass = make('rect', { x: 1278, y: 60, width: 50, height: 10 }, n.tower);
  n.terminalBody = make('rect', { x: 140, y: 200, width: 1320, height: 136 }, t);
  n.terminalRoof = make('rect', { x: 120, y: 186, width: 1360, height: 16 }, t);
  n.glazing = make('rect', { x: 170, y: 226, width: 1260, height: 62 }, t);
  n.mullions = make('g', {}, t);
  for (let x = 170; x <= 1430; x += 90) make('rect', { x: x - 4, y: 222, width: 8, height: 70 }, n.mullions);
  n.terminalBase = make('rect', { x: 140, y: 312, width: 1320, height: 24 }, t);
  n.masts = make('g', {}, t);
  for (const x of [560, 1060]) {
    make('rect', { x: x - 3, y: 128, width: 6, height: 208 }, n.masts);
    make('rect', { x: x - 18, y: 122, width: 36, height: 8 }, n.masts);
  }
  n.lamps = make('g', {}, t);
  for (const x of [560, 1060]) make('rect', { x: x - 15, y: 130, width: 30, height: 5 }, n.lamps);
  n.bridge = make('g', {}, t);
  make('path', { d: 'M340 246L-80 186V360L340 300Z' }, n.bridge);
  // (Its leg and foot, a darker shade of it: they stand on the apron, whose colour the bridge's own is by night.)
  n.bridgeLeg = make('path', { d: 'M150 300H164V384H186V398H128V384H150Z' }, t);
  n.bridgeWindows = make('g', {}, t);
  for (const [x, y, w, h] of [[280, 254, 26, 14], [196, 244, 34, 17], [96, 230, 44, 21]]) make('rect', { x, y, width: w, height: h }, n.bridgeWindows);

  // The terminal again, a full turn away: where it is wide and behind us, part of it shows at
  // each edge of the view (windscreen.js: terminalEcho).
  n.terminalEcho = make('use', { href: `#${TERMINAL_ID}` }, n.taxiSet);

  // The arrival's buildings (its kit's look.buildings): walls, roofs, glass and dark doors and posts, each one path.
  n.orlyWalls = make('path', {}, n.taxiSet);
  n.orlyRoofs = make('path', {}, n.taxiSet);
  n.orlyGlass = make('path', {}, n.taxiSet);
  n.orlyDark = make('path', { fill: '#3A3E52' }, n.taxiSet);
  n.orlyBridges = make('path', {}, n.taxiSet); // the jet bridges, over the glass and its bars
  n.orlyBridgeGlass = make('path', {}, n.taxiSet); // and their windows
  // The airport's name on the terminal (the arrival kit's look.name, buildArt's terminalName).
  n.orlyName = make('text', { x: 50, y: 36, 'text-anchor': 'middle', fill: '#F6F1E4', 'font-family': SIGN_FONT, 'font-weight': 700, 'font-size': 40, 'letter-spacing': 4 }, n.taxiSet);
  n.orlyName.textContent = terminalName;
  // The airfield's buildings on our side of that terminal's front, over it (windscreen.js buildingsOnTheApron), and the
  // aircraft parked there (inFrontOfTerminal).
  n.taxiAfNear = make('g', {}, n.taxiSet);
  n.taxiAfNearWalls = make('path', {}, n.taxiAfNear);
  n.taxiAfNearGlass = make('path', {}, n.taxiAfNear);
  n.taxiAfNearRoofs = make('path', {}, n.taxiAfNear);
  n.taxiAfFore = planesArt(make, n.taxiSet);
  // The docking board at the head of the stand.
  n.dockBoard = dockBoardArt(make, n.taxiSet);
  dockStopArt(make, n.dockBoard);
  // Two taxiway sign boards (location and direction) and one red runway sign.
  n.taxiSigns = [0, 1].map(() => taxiSignArt(make, n.taxiSet));
  n.runwaySign = runwaySignArt(make, n.taxiSet);

  // The tug, just under the nose during pushback (screen space, not part of the world).
  n.tug = make('g', {}, glass);
  make('rect', { x: 690, y: 396, width: 220, height: 80, rx: 10, fill: '#E8B04A' }, n.tug);
  make('rect', { x: 752, y: 362, width: 96, height: 40, rx: 6, fill: '#E8B04A' }, n.tug);
  make('rect', { x: 762, y: 370, width: 76, height: 20, rx: 3, fill: '#2A2E40' }, n.tug);
  make('rect', { x: 690, y: 420, width: 220, height: 8, fill: '#3A2F22' }, n.tug);
  n.tugLight = make('rect', { x: 792, y: 352, width: 16, height: 10, rx: 3, fill: '#FF9F2E' }, n.tug);

  // The eclipse's shadow on the sea of clouds and its far lit edge, over all the world below the horizon.
  if (scenery.eclipse) eclipseBelowArt(make, n, world, { horizon: HORIZON, defs: skyDefs, id: `${glassClip}-eclipse`, pal: eclipsePal });

  // The low sun's glare, over everything outside (src/sky-details.js), and the details' art.
  skyPlaces.glare = make('g', {}, world);
  detailsArt(make, n, details, skyDefs, skyPlaces, { horizon: HORIZON });
  tableauxArt(make, n, scenery.tableaux ?? null, skyDefs, { ...skyPlaces, near: world });
  // (The two fighters are a few hundred metres off: built last, over the sea's glitter and every cloud, under the glare.)
  if (n.tabFighters) world.append(skyPlaces.glare);

  // Inside the cloud layer: everything goes white.
  n.whiteout = make('rect', { x: 0, y: 0, width: W, height: H, fill: '#F2F1F4' }, glass);

  // Over the glass: the beacon's and strobes' glints along the panes' edges (above the glareshield's
  // line only, so in n.glassAbove), the glareshield's edge line, the standby compass.
  // frame: its shapes (COCKPIT_FRAMES; the default's unless given).
  n.beaconEdge = make('path', { d: frame.panes, fill: 'none', stroke: '#E2464E', 'stroke-width': FLASH.beacon.width, opacity: 0 }, n.glassAbove);
  n.strobeEdge = make('path', { d: frame.panes, fill: 'none', stroke: '#FFFFFF', 'stroke-width': FLASH.strobe.width, opacity: 0 }, n.glassAbove);
  n.glareLine = make('path', { d: frame.glareLine, fill: 'none', stroke: '#262A36', 'stroke-width': 3 }, svg);
  n.compass = [
    make('rect', { x: 302, y: 54, width: 26, height: 22, rx: 4, fill: '#1E212C' }, svg),
    make('rect', { x: 308, y: 63, width: 14, height: 3, fill: '#8A7F6A' }, svg),
  ];

  n.dark = make('rect', { x: 0, y: 0, width: W, height: H, fill: '#04050A', opacity: 0 }, svg);
  n.worldLayers = worldLayers(n);
  return { svg, n };
}

// The world's layers as the side window shows them (sideWorldArt): each of the world's own groups, and the
// fields' groups one by one inside it, by id (given here when it has none): [{ node, id, layers }], layers the
// fields' own. Why not one <use> of the whole world: Chrome rebuilds a <use>'s copy whole whenever anything
// in what it shows changes, which is every frame, so a single copy of the world was rebuilt every frame
// whole, its hidden layers too (at night on New York's short final, about 3,900 elements every frame:
// docs/archive/2026-11-30-night-cost/). A copy a layer is rebuilt only when its own layer has changed.
const idOf = (node) => (node.getAttribute ? node.getAttribute('id') : node.attrs?.id) || null;
export function worldLayers(n) {
  const named = (node, id) => {
    if (!idOf(node)) node.setAttribute('id', id);
    return idOf(node);
  };
  return [...n.world.children].map((node, i) => ({
    node, id: named(node, `${WORLD_ID}-${i}`),
    layers: node === n.fields ? [...node.children].map((f, j) => ({ node: f, id: named(f, `${WORLD_ID}-fields-${j}`) })) : null,
  }));
}
// The side window's copy of the world, in its group `parent` (buildSideArt's n.world): a <use> of each layer,
// in the world's order, the fields' in a group of their own (which windscreen.js gives the fields' display and
// opacity, as it gives `parent` the world's transform). Returns { uses: [[use, id]], fields }; the uses carry no
// href until windscreen.js shows the side window.
export function sideWorldArt(doc, parent, layers) {
  const make = (tag, parent) => {
    const node = doc.createElementNS(NS, tag);
    parent.append(node);
    return node;
  };
  const uses = [];
  let fields = null;
  for (const layer of layers) {
    if (!layer.layers) { uses.push([make('use', parent), layer.id]); continue; }
    fields = make('g', parent);
    for (const f of layer.layers) uses.push([make('use', fields), f.id]);
  }
  return { uses, fields };
}

// The low haze under the sun over an island's sea (sunSea.haze): [rx, ry (px), share of the haze's opacity], widest first.
// Lenses whose ends thin out to nothing along the horizon (hazeLens), five of them: three ellipses, as at first, began
// bluntly, so the sea's edge had a corner where the widest one started (22 Dec 2026, the blind critic, at 19 NM).
export const SUN_HAZE = Object.freeze([[620, 16, 0.2], [500, 13, 0.22], [380, 10, 0.26], [270, 7.5, 0.32], [170, 5, 0.42]]);
// A lens rx either side of the middle and ry above and below it, its half height ry cos² across: flat at its ends.
export function hazeLens(rx, ry) {
  const top = [];
  for (let i = -12; i <= 12; i++) top.push([R1((rx * i) / 12), Math.round(ry * Math.cos((Math.PI * i) / 24) ** 2 * 100) / 100]);
  return `M${[...top.map(([x, y]) => `${x} ${-y}`), ...top.slice(1, -1).reverse().map(([x, y]) => `${x} ${y}`)].join('L')}Z`;
}

// ---- The side window: the first officer's side window, as seen from the right seat looking right,
// above the cockpit's side wall and its console. Drawn once, flat, in a 340 x 880 box (the wide
// layout's right column). The outside is the windscreen's own world, shown again through <use>s, one a
// layer (sideWorldArt; nothing is drawn twice per frame); windscreen.js points its viewBox at the part of the world just
// right of the windscreen, and nudges the whole drawing up or down (sideShift) so the window stays on
// the windscreen's lines. Everything inside the aircraft sits under one night veil (style.css dims it
// with the cockpit's light); the tablet floats above it all (drawn by the page).
export const WORLD_ID = 'ws-world';
export const TERMINAL_ID = 'ws-terminal';
export const SIDE_W = 340;
export const SIDE_H = 880;
// The glass's top, in the column's units: the windscreen's own top line, where the wide layout puts
// the windscreen's glass (measured: 101.69 below the column's top), so one frame runs on round the
// corner pillar. Its bottom at the front: the windscreen's bottom line (333.69), the glareshield's
// top carried on round the corner. From there the sill slopes down towards the back, as an A320's
// side window does, so the window is deepest at the back (SIDE_SILL) and shows more of the outside.
// The dark reveal round the glass reaches 7 further, to the overhead panel's foot above and the
// glareshield's top below at the front, as the page's gaps do.
export const SIDE_GLASS = { top: 101.7, bottom: 333.7 };
const GT = SIDE_GLASS.top;
const GB = SIDE_GLASS.bottom;
// The sill's lowest point, at the back.
export const SIDE_SILL = 487;
// The drawing reaches this far past the column's top and foot, so a nudge never shows its edge.
const SIDE_BLEED = 40;
// Where the outside is drawn: a box just bigger than the glass and its reveal (the wall covers the
// rest of it), down past the back of the sloping sill.
// It keeps 4 off the column's sides (the glass is 8 from its front, the reveal ends 4 from its back):
// reaching them, the outside showed through the wall's edge there, a line of sky down the column's
// front beside the page's gap (Remy's playtest, 19 Nov; as the windscreen's glass clip, buildArt).
export const SIDE_OUTSIDE = { x: 4, y: 90, width: SIDE_W - 8, height: 420 };
// A closed path through the points, each corner rounded by r (one radius, or one per corner).
export function roundedPath(points, r) {
  let d = '';
  points.forEach(([x, y], i) => {
    const [px, py] = points.at(i - 1);
    const [nx, ny] = points[(i + 1) % points.length];
    const ri = Array.isArray(r) ? r[i] : r;
    const toward = (ax, ay) => { const len = Math.hypot(ax - x, ay - y); const k = Math.min(ri, len / 2) / len; return `${R1(x + (ax - x) * k)} ${R1(y + (ay - y) * k)}`; };
    d += `${i ? 'L' : 'M'}${toward(px, py)}Q${x} ${y} ${toward(nx, ny)}`;
  });
  return `${d}Z`;
}
// The one window: straight along the top (the windscreen's top line carried on); its front edge
// leaning as the windscreen's corner pillar does (17 px across the windscreen's height, the top
// further forward), so the corner reads as one post; a straight sill sloping down from the
// windscreen's bottom line at the front to SIDE_SILL at the back; its back edge leaning a little
// less; the back corners well rounded, the front ones barely.
export const SIDE_PANE = [[8, GT], [304, GT], [322, SIDE_SILL], [25, GB]];
const SIDE_PANE_RADII = [6, 24, 28, 6];
// The sill's slope (down per unit aft).
const SILL_SLOPE = (SIDE_SILL - GB) / (322 - 25);
// Its reveal: flush with the column's front edge (the corner pillar carries straight on across the
// page's gap), 7 above the glass and below it at the front, then 7 under the sill all along it.
const REVEAL_FRONT = 25 - 7 * Math.hypot(1, SILL_SLOPE) / SILL_SLOPE + 7 / SILL_SLOPE; // where the sloping reveal leaves the glareshield's line
const revealY = (x) => GB + 7 + SILL_SLOPE * (x - REVEAL_FRONT);
const SIDE_REVEAL = [[0, GT - 7], [318, GT - 7], [336, R1(revealY(336))], [R1(REVEAL_FRONT), GB + 7], [0, GB + 7]];
const SIDE_PANE_PATH = roundedPath(SIDE_PANE, SIDE_PANE_RADII);
const SIDE_WALL = `M0 ${-SIDE_BLEED}H${SIDE_W}V${SIDE_H + SIDE_BLEED}H0Z${SIDE_PANE_PATH}`;
// The window's frame: the dark reveal round the glass. The beacon's and strobes' flashes light it
// (and the glass's edge) only, as on the windscreen's frame, never the whole wall.
const SIDE_FRAME_PATH = roundedPath(SIDE_REVEAL, [0, 30, 34, 4, 0]) + SIDE_PANE_PATH;
const SIDE_LINING = '#4A5662';
const SIDE_LINING_LOW = '#424D59';
const SIDE_CEILING = '#55616D';
const SIDE_SEAM = '#323B45';
const SIDE_LEDGE = '#1C2127';
const SIDE_LEDGE_TOP = '#3A434D';
const CONSOLE_TOP = '#5E6A77';
const CONSOLE = '#36414C';

export function buildSideArt(doc) {
  const make = (tag, attrs = {}, parent = null) => {
    const node = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.append(node);
    return node;
  };
  const n = {};
  const svg = make('svg', { viewBox: `0 0 ${SIDE_W} ${SIDE_H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'side-art' });
  // Everything in one group, which windscreen.js nudges up or down to keep the window on the windscreen's lines.
  const all = n.shift = make('g', {}, svg);
  // The outside: the windscreen's world (by reference: a <use> a layer, sideWorldArt, which windscreen.js puts in
  // n.world), the white-out inside a cloud, the night.
  const o = SIDE_OUTSIDE;
  n.outside = make('svg', { x: o.x, y: o.y, width: o.width, height: o.height, viewBox: `0 0 ${o.width} ${o.height}`, preserveAspectRatio: 'none', class: 'side-outside' }, all);
  n.world = make('g', {}, n.outside);
  n.whiteout = make('rect', { x: -9000, y: -9000, width: 18000, height: 18000, fill: '#F2F1F4', display: 'none' }, n.outside);
  n.dark = make('rect', { x: -9000, y: -9000, width: 18000, height: 18000, fill: '#04050A', opacity: 0 }, n.outside);

  // The inside of the aircraft. The wall lining, the window cut out of it.
  const inside = n.inside = make('g', { class: 'side-inside' }, all);
  make('path', { d: SIDE_WALL, 'fill-rule': 'evenodd', fill: SIDE_LINING }, inside);
  // The ceiling above the window.
  make('path', { d: `M0 ${-SIDE_BLEED}H340V44Q170 32 0 40Z`, fill: SIDE_CEILING }, inside);
  make('path', { d: 'M0 40Q170 32 340 44', fill: 'none', stroke: SIDE_SEAM, 'stroke-width': 2 }, inside);
  // Below the window: a dark ledge carrying the glareshield's line on round the corner, then down
  // along the sloping sill, its edge catching the light; then the lower wall, a shade darker.
  const rf = R1(REVEAL_FRONT);
  const ledge = (dy) => `M0 ${R1(GB + 7 + dy)}L${rf} ${R1(GB + 7 + dy)}L${SIDE_W} ${R1(revealY(SIDE_W) + dy)}`;
  make('path', { d: `${ledge(0)}V${R1(revealY(SIDE_W) + 13)}L${rf} ${GB + 20}H0Z`, fill: SIDE_LEDGE }, inside);
  make('path', { d: ledge(0.8), fill: 'none', stroke: SIDE_LEDGE_TOP, 'stroke-width': 1.6 }, inside);
  make('path', { d: `${ledge(13)}V${SIDE_H + SIDE_BLEED}H0Z`, fill: SIDE_LINING_LOW }, inside);
  // The dark reveal round the glass (the frame's depth), like the windscreen's frame and its pillar.
  make('path', { d: SIDE_FRAME_PATH, 'fill-rule': 'evenodd', fill: FRAME }, inside);
  // The window's handle low on its front frame, leaning with it: the grip on two mounts, the red lock
  // button. It stands over the glass's edge, so it gets its own share of the night veil (below).
  const handle = (parent, veil) => {
    const g = make('g', { transform: 'rotate(-4.2 22 290)', ...(veil ? { class: 'side-veil' } : {}) }, parent);
    const fill = (colour) => (veil ? '#000' : colour);
    make('path', { d: 'M8 258h22v9H8ZM8 314h22v9H8Z', fill: fill('#2A323B') }, g);
    make('rect', { x: 14, y: 261, width: 10, height: 60, rx: 4, fill: fill('#C9D1DA') }, g);
    if (!veil) make('rect', { x: 14, y: 261, width: 3, height: 60, rx: 1.5, fill: '#E9EDF1' }, g);
    make('circle', { cx: 19, cy: 250, r: 4.5, fill: fill('#C8323C') }, g);
  };
  handle(inside, false);
  // Screw heads along the lining's seams.
  for (const [x, y] of [[6, 520], [6, 660], [6, 800], [332, 560], [332, 690], [332, 810], [60, 24], [280, 26], [329, 200]]) make('circle', { cx: x, cy: y, r: 2.2, fill: SIDE_SEAM }, inside);

  // The side console under the elbow, its top edge catching the light (the tablet hides most of
  // it): the tiller's handwheel at the front, the oxygen mask stowage box at the back, its OXY tab.
  make('path', { d: `M0 850Q170 842 340 846V${SIDE_H + SIDE_BLEED}H0Z`, fill: CONSOLE }, inside);
  make('path', { d: 'M0 850Q170 842 340 846V853Q170 849 0 857Z', fill: CONSOLE_TOP }, inside);
  make('ellipse', { cx: 30, cy: 872, rx: 26, ry: 9, fill: '#1C2127' }, inside);
  make('ellipse', { cx: 30, cy: 872, rx: 18, ry: 5, fill: CONSOLE }, inside);
  make('circle', { cx: 52, cy: 868, r: 3.5, fill: '#C9D1DA' }, inside);
  make('rect', { x: 258, y: 852, width: 80, height: 28, rx: 3, fill: '#2A323B' }, inside);
  make('rect', { x: 262, y: 856, width: 35, height: 24, rx: 2, fill: '#353E48' }, inside);
  make('rect', { x: 299, y: 856, width: 35, height: 24, rx: 2, fill: '#353E48' }, inside);
  make('rect', { x: 300, y: 861, width: 30, height: 11, rx: 2, fill: '#E2E6EA' }, inside);
  const oxy = make('text', { x: 315, y: 869.5, 'text-anchor': 'middle', fill: '#2A323B', 'font-family': 'Helvetica, Arial, sans-serif', 'font-weight': 700, 'font-size': 8, 'letter-spacing': 1 }, inside);
  oxy.textContent = 'OXY';

  // The night veil over the inside (opacity from the cockpit's light, set by style.css), then the
  // beacon's and strobes' flashes on the window's frame and the glass's edge only, as on the
  // windscreen's frame (Remy's playtest, 10 Nov: the whole wall flashing was too much).
  make('path', { d: SIDE_WALL, 'fill-rule': 'evenodd', fill: '#000', class: 'side-veil' }, all);
  handle(all, true);
  n.beaconTint = make('path', { d: SIDE_FRAME_PATH, 'fill-rule': 'evenodd', fill: '#D2343E', opacity: 0 }, all);
  n.beaconEdge = make('path', { d: SIDE_PANE_PATH, fill: 'none', stroke: '#E2464E', 'stroke-width': FLASH.beacon.width, opacity: 0 }, all);
  n.strobeTint = make('path', { d: SIDE_FRAME_PATH, 'fill-rule': 'evenodd', fill: '#FFFFFF', opacity: 0 }, all);
  n.strobeEdge = make('path', { d: SIDE_PANE_PATH, fill: 'none', stroke: '#FFFFFF', 'stroke-width': FLASH.strobe.width, opacity: 0 }, all);
  return { svg, n };
}
