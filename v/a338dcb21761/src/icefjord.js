// Ilulissat's icefjord: the bay of icebergs the Reykjavík → Ilulissat flight comes down over and
// lands beside (docs/2026-11-18-reykjavik-ilulissat-build-plan.md, stage 3). A leaf module, built
// the way src/islands.js is: the art is built ONCE and drawn by transform, opacity and colour only,
// never by rewriting an outline.
//
// WHERE IT LIVES. Not a tableau: a tableau is shared by every flight, arrives by chance on a share
// of them and stands in the sky over the cloud deck. This bay is **always** there and **only** at
// Ilulissat, and it is the water below us. So it is the arrival's own scenery: the flight's scenery
// file names it (`icefjord`, like `peaks`), nothing else in the game carries the key, and no other
// flight draws a shape of it. It goes into the windscreen's world just after the arrival's ground
// and before the approach's runway (src/windscreen-art.js), the same slot the moon's streak and the
// sun's path on the water use: over the sea of clouds, under the runway and the airfield.
//
// THE COMPOSITION IS REMY'S, from the sketch round of 18 November (docs/archive/2026-11-18-ilulissat-light/,
// picture 2, the polar blue hour): the bay crowded with ice — tabular slabs and jagged bergs, dark
// water between them — the coast and the little town on the headland to the LEFT, the Greenland ice
// cap low on the horizon behind, open water out to the right where the side window looks. The
// geometry below is that sketch's, seed 6924, rebuilt about the game's own horizon; the sketch's own
// throwaway code (tools/ilulissat-light-sketches.*) was deleted with this build, as it promised.
// What is new here is everything the sketch left out on purpose:
//
//  - **It takes its colours from the family's colour sets** (src/scenery.js), mixed by the light like
//    every other layer, so the picture stays right if the light ever changes. The ice family's sets
//    carry no icefjord colours of their own and none were added: every colour here is derived from
//    the set's own sea, far, snow, hills, land and the family's fixed windows and shore.
//  - **It grows.** One number, `iceGrow`, from the distance to go: a pale field far ahead early in
//    the descent, filling the windscreen on the approach, the bergs at their biggest on short final
//    (Remy's answer 1 of 19 November). The ice field is one group scaled about the horizon by it, so
//    as it grows every berg moves down the glass and out towards the edges: that is answer 2, the
//    bergs passing down and behind as we descend.
//  - **The shadows point away from the sun** (answer/criterion 6; the sketch cheated and said so).
//    Each berg's dark side and the dark water beside it are baked TWICE, once for a sun left of the
//    nose and once for a sun right of it, and the drawing cross-fades between them by where the sun
//    actually is (`sunSide`): two CSS variables on the layer, so it costs two writes, not one a
//    shape. The cast shadow's own strength follows how much sun there is (`leeShow`); what is left
//    under the blue hour, when the sun is below the horizon, is the dark lee water, which lies away
//    from the afterglow — which is where the sun is. Nothing in the picture can point the wrong way.
//  - **The same bay, packed differently each flight** (answer 4): the coast, the headland, the town
//    and the ice cap ridge come from the data's own seed and never change; the bergs come from that
//    seed mixed with the flight's (`createWindscreen`'s `seed`, the flight's own variation), so the
//    ice drifts and calves between flights and the place stays the place.
//
// House style, as everywhere outside: flat fills, layered shapes, no gradient, no blur, no glow, no
// SVG filter.
import { ARRIVAL } from './phases.js';

const R1 = (v) => Math.round(v * 10) / 10;
const R2 = (v) => Math.round(v * 100) / 100;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
// A seeded random sequence in [0, 1) (mulberry32), as src/islands.js and src/windscreen-art.js use.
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
// The flight's own seed mixed into the bay's: the bergs' stream, and nothing else's.
export const bergSeed = (seed, flightSeed) => (Math.imul((seed >>> 0) ^ 0x9E3779B1, 0x85EBCA77) ^ ((flightSeed >>> 0) * 2654435761)) >>> 0 || 1;

// --- How big the bay is drawn ---------------------------------------------------------------------
// One number from the distance to go: the whole build-up. GROW_FROM is where the bay first shows and
// GROW_FAR what is drawn then (a pale field a few pixels deep at the waterline); GROW_NEAR is the
// scale at the threshold, and CLOSE_RISE the extra the last CLOSE_NM bring, which is what makes the
// ice sweep past on the final. Shaped by hand, not by physics: at 50 NM and 6,600 ft a real Disko Bay
// is a degree below the horizon and would fill nothing, so the picture is squeezed here exactly as the
// engine squeezes the ground it streams (src/windscreen.js APPROACH_UNITS, HEIGHT_SQUASH).
// **Nothing is drawn before about 45 miles** (Remy, 19 Nov: "From about 45 miles"). The bay used to
// come in at 112 NM, and at that range it was wrong: from 31,000 ft the geometric horizon is about
// 200 NM, so a coast 107 NM off is a hairline sitting on the horizon and a town the size of Ilulissat
// cannot be seen at all. Drawn as a readable band it read to three different pairs of eyes as a bar
// floating in the sky, mountains over the clouds, or nothing identifiable. Forty-five miles is the
// first range where the coast is a line a pilot could really pick out, so the picture is honest
// rather than rescued. It fades in over the 3 NM above that — about forty seconds at the speed flown
// — so it arrives rather than appears.
export const GROW_SEEN_NM = 48; // first sight: the layer fades in from here
export const GROW_FROM = 45; // fully drawn, and where the scale below starts
export const GROW_FAR = 0.035;
export const GROW_NEAR = 0.8;
export const GROW_POWER = 1.2;
export const CLOSE_NM = 3;
export const CLOSE_RISE = 1.6;
// How much of the layer is drawn, by the distance to go: in over the 3 NM after GROW_SEEN_NM.
export const iceSeen = (toGo) => smooth((GROW_SEEN_NM - (Number(toGo) || 0)) / (GROW_SEEN_NM - GROW_FROM));
// The scale the ice field is drawn at. Goes up all the way in, never flat: measurably bigger a few
// seconds later, wherever on the way in you stand (tests/icefjord.test.mjs).
export function iceGrow(toGo) {
  const d = Math.min(GROW_FROM, Math.max(0, Number(toGo) || 0));
  const u = 1 - d / GROW_FROM;
  const base = GROW_FAR + (GROW_NEAR - GROW_FAR) * u ** GROW_POWER;
  return base + CLOSE_RISE * (1 - smooth(d / CLOSE_NM));
}
// The water, the ice cap's ridge and the coast keep their width and only deepen: a uniform scale
// would pull them away from the edges of the glass, and the far shore spans the horizon however far
// off it is. Each is one y scale about the horizon.
// The bay is as deep as it is wide: its near shore comes towards us as it opens up, and until then
// whatever lies below it — at altitude the sea of clouds — shows under it, as it should. So the
// water, its bands and its haze are one group at one scale, and nothing of the bay is painted over
// the whole glass while the bay is still a line at the horizon.
export const WATER_DEEP = 460; // px below the waterline at the drawn scale 1
export const WATER_NEAR = 1150; // px below the waterline a window can show at most (src/windscreen.js FIELD_LEAVE_PX)
// The bay's water whole over the arrival's own ground (drawIcefjord's n.iceNear, opaque to the bottom of any window):
// nothing of that ground can show, so it is not drawn at all (src/windscreen.js n.fields).
export const waterCovers = (p, amount) => amount.icefjord > 0.998 && (p.icefjordRise ?? 0) >= 1 && p.fieldsVisible >= 1;
export const waterDeep = (grow) => Math.max(0.05, grow);
// The Greenland ice cap is a hundred and fifty kilometres inland: coming the last fifty miles in
// barely changes how big it looks, so its ridge is all but fixed. (It used to rise by a quarter,
// which on short final pinched the one warm band of the sky to a knife point and stood the ridge up
// behind the near ice — the picture critic caught both, 19 Nov.)
export const capRise = (grow) => 0.9 + 0.08 * Math.min(2, grow);
// How much of the horizon's haze the ice cap's ridge keeps however near the bay is: it never comes
// any closer, so it never clears.
export const CAP_AIR = 0.32;
// How far the bay's near water is taken towards black, away from the airfield's own ground colour
// (iceColours, where the measured numbers are).
export const WATER_DARK = 0.62;
// How far the whole bay is washed into the horizon's haze: all of it while it is a line far off (at
// 100 NM a bay of ice is a pale smudge, not black water), none of it once we are down in it.
export const HAZE_GONE = 0.6; // the scale by which the haze has lifted
export const iceHaze = (grow) => 0.8 * (1 - clamp01(grow / HAZE_GONE));
export const coastRise = (grow) => 0.8 + 0.3 * Math.min(2, grow);

// --- How the bay comes towards you ----------------------------------------------------------------
// **The rows' depth opens out more slowly than the ice grows.** Both used to be the one scale, which
// looked right until it was measured: as the scale rose, the near rows - the ones carrying the big
// slabs - slid off the bottom of the glass, and the forward view was left with the far rows' small
// ice. The widest berg actually drawn on the glass went DOWN, 120 px at twenty miles to 80 px at one
// mile, which is the opposite of what Remy asked for ("biggest on short final"). Spreading the depth
// by a power below 1 keeps the near rows in the picture while their ice goes on growing.
// (tests/icefjord.test.mjs measures the drawn width on the glass, not this number.)
export const DEPTH_SPREAD = 0.7;
export const rowSpread = (grow) => grow ** DEPTH_SPREAD;
// **On the short final the ice lies on the same water as the shore.** The picture above is a composition: the rows open
// out by the distance to go alone, and the airfield's land by the real perspective, so in the last half mile the land
// overtook the ice on the glass and its snow was painted across bergs that stood in open water a moment before (a blind
// critic, 25 Dec 2026). So from PIN_AHEAD to the threshold on, each row is where it is on the water: `ahead` runway units
// off (src/windscreen.js approachGeometry: the ground z ahead lies GROUND_DOWN × eye / z below the horizon and is drawn in
// proportion to 1 / z), nearer as we go, passed as we pass it. Eased over PIN_EASE before, where the two are nearly one.
export const PIN_AHEAD = 20; // runway units before the threshold (22 a mile)
export const PIN_EASE = 10;
export const PIN_EYE = 11.5; // our eye's height there, over its height on the ground, on the 3 degree slope
export const GROUND_DOWN = 90; // windscreen.js E
const ROW_STILL_PX = 0.15; // px
const PASSED = 0.6; // runway units: a row nearer than this is behind us
// Where a row stands on the glass: `down` px below the horizon, its ice `size` times life size; null once passed.
export function rowShown(deep, p) {
  const grow = p.icefjordGrow ?? GROW_FAR;
  const free = { down: deep * (p.icefjordSpread ?? rowSpread(grow)), size: grow };
  const zt = p.icefjordAhead;
  const w = Number.isFinite(zt) ? smooth((zt - PIN_AHEAD) / PIN_EASE) : 1;
  if (w >= 1) return free;
  const size0 = iceGrow(PIN_AHEAD / 22);
  const z0 = (GROUND_DOWN * PIN_EYE) / (deep * rowSpread(size0));
  const z = z0 - PIN_AHEAD + zt;
  if (z < PASSED) return null;
  const pin = { down: (GROUND_DOWN * (p.icefjordEye ?? PIN_EYE)) / z, size: (size0 * z0) / z };
  return { down: pin.down * (free.down / pin.down) ** w, size: pin.size * (free.size / pin.size) ** w };
}
// The settlement is a thing at a distance, so it grows as the ice does, about its own place on the
// shore. TOWN_MID sets how big it ever gets: at 1.4 the cluster is a few pixels wide at forty-five
// miles (nothing you could read a building out of, which is the truth of it), about sixty across
// well into the approach, and three hundred on short final - a recognisable little town off to the
// left, rather than the row of towers across the glass that a smaller number gave.
export const TOWN_MID = 1.4;
export const townGrow = (grow) => grow / TOWN_MID;

// Where the sun stands, 0 (left of the nose) to 1 (right of it): which way every dark side and every
// shadow lies. Crosses over smoothly, so nothing jumps as the sun passes the nose.
export const SUN_SIDE_PX = 300;
export const sunSide = (sunX, cx, shift) => clamp01(((sunX + (Number(shift) || 0) - cx) / SUN_SIDE_PX + 1) / 2);
// How strong the cast shadow is. The lee water is always there (LEE_BASE: in a polar blue hour the
// light comes from the glow where the sun just went down, so the dark water still lies away from it);
// the rest is the sun's own, by how much of it shows and how far it is above the horizon.
export const LEE_BASE = 0.45;
export const leeShow = (sunVisible, sunElevation) => LEE_BASE + (1 - LEE_BASE) * clamp01(sunVisible) * smooth(((Number(sunElevation) || 0) + 4) / 10);

// --- What the frame needs (sceneParams) -----------------------------------------------------------
const NONE = Object.freeze({ icefjordVisible: 0, icefjordRise: 0, icefjordGrow: GROW_FAR, icefjordWater: GROW_FAR, icefjordCap: capRise(GROW_FAR), icefjordCoast: coastRise(GROW_FAR), icefjordHaze: iceHaze(GROW_FAR), icefjordSpread: rowSpread(GROW_FAR), icefjordTown: townGrow(GROW_FAR) });
// The bay on this frame: only on the arrival, by the distance to go alone (never because a chapter
// began), gone again as the taxi view takes the ground over on the roll-out.
export function icefjordParams(sc, { phase, toGo, taxiGround = 0, ahead, eye }) {
  if (!sc.icefjord || !ARRIVAL.includes(phase)) return NONE;
  const grow = iceGrow(toGo);
  return {
    // (On the roll-out it goes with the arrival's own ground, over the same blend the airfield's
    // grass and the approach's picture use: taxiGround. Taking the taxi view's own `taxiVisible`
    // instead cut the bay off at the touchdown, which tests/windscreen-continuity.test.mjs caught.)
    icefjordVisible: iceSeen(toGo) * (1 - clamp01(taxiGround)),
    // (How far it has come out of the haze: drawIcefjord.)
    icefjordRise: iceSeen(toGo),
    icefjordGrow: grow,
    icefjordWater: waterDeep(grow),
    icefjordCap: capRise(grow),
    icefjordCoast: coastRise(grow),
    icefjordHaze: iceHaze(grow),
    icefjordSpread: rowSpread(grow),
    icefjordTown: townGrow(grow),
    icefjordAhead: ahead,
    icefjordEye: eye,
  };
}
// Which way every dark side and every shadow in the bay lies, and how strong the cast shadow is:
// from the sun as it is DRAWN, so it follows the picture on the glass and not sceneParams' target
// (the scene model settles the sun's own slide over a moment when a phase changes the picture's
// heading, and then works these out again: skyDetailsFor).
export function icefjordSun(p, { sunX, cx }) {
  p.icefjordSide = sunSide(sunX, cx, p.sunShift ?? 0);
  p.icefjordLee = leeShow(p.sunVisible ?? 0, p.sunElevation ?? 0);
  return p;
}
// How much of it the windscreen draws (layerAmounts).
export const icefjordAmounts = (p) => ({ icefjord: p.icefjordVisible ?? 0 });

// --- The geometry, built once ---------------------------------------------------------------------
const R = R1;
// A closed ridge along the horizon from a list of [x, y] tops, smoothed through the midpoints (the
// trick src/islands.js smoothPath uses), its skirt dropped below the water's edge.
export function ridge(tops, foot) {
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let d = `M${R(tops[0][0])} ${R(foot)}L${R(tops[0][0])} ${R(tops[0][1])}`;
  for (let i = 1; i < tops.length - 1; i++) {
    const n = mid(tops[i], tops[i + 1]);
    d += `Q${R(tops[i][0])} ${R(tops[i][1])} ${R(n[0])} ${R(n[1])}`;
  }
  const last = tops.at(-1);
  return `${d}L${R(last[0])} ${R(last[1])}L${R(last[0])} ${R(foot)}Z`;
}

// One iceberg floating on the waterline at (cx, wy), w wide and h tall. Returns its whole outline,
// then — for a sun on the LEFT of the nose and for a sun on the RIGHT — the shaded face (the side
// away from the sun) and the dark water lying away from the sun; and the broken water at its foot,
// which belongs to neither side.
//
// THE SHADOW'S DIRECTION. On a ground plane a shadow runs away from the sun, so on the glass every
// shadow leans away from where the sun stands and comes towards us as the sun gets low. At 69°N in
// November the sun sits about 1.3° up all day (docs/flight-facts.md), so they are long all day:
// SHADOW_LONG times the berg's height. Tabular ones are flat-topped, jagged ones have peaks.
export const SHADOW_LONG = 1.5;
export function berg(cx, wy, w, h, jagged, r) {
  const x0 = cx - w / 2;
  const x1 = cx + w / 2;
  const splitIn = 0.02 + r() * 0.1;
  const body = [];
  let shadeL = '';
  let shadeR = '';
  if (jagged) {
    const apexX = cx + w * (r() * 0.16 - 0.04);
    const p1 = [x0 + w * 0.12, wy - h * (0.34 + r() * 0.2)];
    const p2 = [x0 + w * 0.34, wy - h * (0.6 + r() * 0.2)];
    const p4 = [apexX + w * 0.2, wy - h * (0.42 + r() * 0.22)];
    const p5 = [x1 - w * 0.1, wy - h * (0.5 + r() * 0.2)];
    body.push(`M${R(x0)} ${R(wy)}L${R(p1[0])} ${R(p1[1])}L${R(p2[0])} ${R(p2[1])}L${R(apexX)} ${R(wy - h)}`
      + `L${R(p4[0])} ${R(p4[1])}L${R(p5[0])} ${R(p5[1])}L${R(x1)} ${R(wy)}Z`);
    // The sun on the right: the left flank is in shade, from the apex down to x0.
    shadeR = `M${R(x0)} ${R(wy)}L${R(p1[0])} ${R(p1[1])}L${R(p2[0])} ${R(p2[1])}L${R(apexX)} ${R(wy - h)}L${R(apexX)} ${R(wy)}Z`;
    // The sun on the left: the right flank instead.
    shadeL = `M${R(x1)} ${R(wy)}L${R(p5[0])} ${R(p5[1])}L${R(p4[0])} ${R(p4[1])}L${R(apexX)} ${R(wy - h)}L${R(apexX)} ${R(wy)}Z`;
  } else {
    const inL = w * (0.04 + r() * 0.12);
    const inR = w * (0.02 + r() * 0.09);
    const topL = wy - h * (0.78 + r() * 0.18);
    const topR = wy - h;
    const atX = (x) => {
      const t = clamp01((x - (x0 + inL)) / Math.max(1, (x1 - inR) - (x0 + inL)));
      return topL + (topR - topL) * t;
    };
    body.push(`M${R(x0)} ${R(wy)}L${R(x0 + inL)} ${R(topL)}L${R(x1 - inR)} ${R(topR)}L${R(x1)} ${R(wy)}Z`);
    const sxR = cx - w * splitIn;
    const sxL = cx + w * splitIn;
    shadeR = `M${R(x0)} ${R(wy)}L${R(x0 + inL)} ${R(topL)}L${R(sxR)} ${R(atX(sxR))}L${R(sxR)} ${R(wy)}Z`;
    shadeL = `M${R(x1)} ${R(wy)}L${R(x1 - inR)} ${R(topR)}L${R(sxL)} ${R(atX(sxL))}L${R(sxL)} ${R(wy)}Z`;
  }
  const len = h * SHADOW_LONG + w * 0.25;
  const drop = Math.max(1.2, h * 0.16);
  // Away from the sun, flat on the water: to the left of the berg when the sun is on the right, to
  // the right of it when the sun is on the left.
  const shadowR = `M${R(x0)} ${R(wy)}L${R(x0 - len)} ${R(wy + drop * 0.45)}L${R(x0 - len * 0.9)} ${R(wy + drop * 1.5)}L${R(x1)} ${R(wy + drop)}Z`;
  const shadowL = `M${R(x1)} ${R(wy)}L${R(x1 + len)} ${R(wy + drop * 0.45)}L${R(x1 + len * 0.9)} ${R(wy + drop * 1.5)}L${R(x0)} ${R(wy + drop)}Z`;
  // The broken water at its foot: a thin flat lens on the waterline, which is what tells the eye the
  // ice is floating and not standing on a plain. It leans neither way.
  const fy = wy + drop * 0.35;
  const fh = Math.max(0.9, drop * 0.7);
  const foot = `M${R(x0 - w * 0.08)} ${R(fy)}Q${R(cx)} ${R(fy - fh)} ${R(x1 + w * 0.08)} ${R(fy)}Q${R(cx)} ${R(fy + fh)} ${R(x0 - w * 0.08)} ${R(fy)}Z`;
  return { body: body.join(''), shadeL, shadeR, shadowL, shadowR, foot };
}

// The bay's own frame. The art is built about the windscreen's horizon and out to either side far
// enough for the side window (which the game points at the world in the windscreen's own units).
export const WATER_BANDS = Object.freeze([[132, 0.1], [86, 0.24], [52, 0.42], [28, 0.62], [12, 0.8], [5, 0.92]]);
export const ROWS = Object.freeze([
  { y: 3, s: 0.26, n: 56 },
  { y: 9, s: 0.40, n: 41 },
  { y: 19, s: 0.62, n: 29 },
  { y: 37, s: 0.90, n: 19 },
  { y: 66, s: 1.30, n: 11 },
  { y: 112, s: 1.85, n: 8 },
  { y: 180, s: 2.60, n: 6 },
  { y: 232, s: 3.10, n: 5 },
]);
export const BERG_SPAN = 2300; // px across, at the drawn scale 1, from BERG_FROM
export const BERG_FROM = -150;
export const WATER_WIDE = Object.freeze({ x: -1600, width: 4800 });

// --- Two places the ice must keep out of -----------------------------------------------------------
// **The land the runway stands on.** The approach's own grass (src/windscreen.js approachPaths) is a
// wedge of ground with its point at the threshold, and it is painted over this layer. Ice drawn
// inside it is simply hidden; ice drawn across its edge is cut by a hard straight diagonal, and a
// pale slab cut that way reads as ice lying on the tarmac — which is what the picture critic found on
// short final (19 Nov). So no berg is built where that wedge will be. The wedge opens out with depth
// below the waterline, and so does this: `cullHalf` is its shape in the picture's own frame, held to
// CULL_MAX so that far out, where the wedge is a point and no runway is drawn at all, the bay is not
// given a bare lane down the middle. (It cannot be an exact match at every distance: the wedge's
// slope is set by our height above the ground, which falls away on the final, while the ice is scaled
// by the distance to go. This clears the ice from around the runway, where the eye is; a berg beyond
// the cleared zone is still met by the land's edge, which is the shore.)
export const CULL_NEAR = 26; // px either side of the nose at the waterline
export const CULL_SLOPE = 6; // how fast the cleared zone opens out with depth
export const CULL_MAX = 150;
export const cullHalf = (deep) => Math.min(CULL_MAX, CULL_NEAR + CULL_SLOPE * Math.max(0, deep));

// (And the airfield's own shore, 25 Dec 2026: `lands`, the land as the approach draws it from LAND_LOOKS runway units out
// to the roll, src/windscreen.js iceLands: { ahead, eye, shapes: [[x, y], …] on the glass }. A berg that would stand on it
// on any of them, or be painted over by it, is left out whole: some fifteen of the bay's 235.)
export const LAND_LOOKS = Object.freeze([...Array.from({ length: 18 }, (_, i) => 66 - 2 * i), ...Array.from({ length: 47 }, (_, i) => 30 - i)]);
const LAND_PX = 4; // this far off it at least
const GLASS = Object.freeze({ left: -50, right: 2200, bottom: 440 }); // (what the windscreen and the side window show of it)
const within = (o, x, y) => {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [[ax, ay], [bx, by]] = [o[i], o[j]];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
};
// Whether a berg (its middle, waterline, width and height at life size, in the row `deep` px down) meets the land.
function meetsLand(cx, wy, w, h, deep, { horizon, noseX, lands }) {
  return lands.some(({ at, shapes }) => {
    const row = at(deep);
    if (!row) return false;
    const [mid, half, foot, tall] = [noseX + (cx - noseX) * row.size, (w * row.size) / 2 + LAND_PX, horizon + row.down + (wy - horizon - deep) * row.size, h * row.size];
    if (mid + half < GLASS.left || mid - half > GLASS.right || foot - tall > GLASS.bottom) return false;
    return shapes.some(({ o, box }) => {
      if (mid + half < box[0] || mid - half > box[1] || foot + LAND_PX < box[2] || foot - tall > box[3]) return false;
      // (The berg's box, narrower towards the top: jagged ice is.)
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 4; j++) {
        if (within(o, mid + half * (i / 5 - 1) * (1 - j * 0.12), foot + LAND_PX - ((tall + LAND_PX) * j) / 4)) return true;
      }
      return false;
    });
  });
}

// **The side window's water.** The ice field is one group scaled about the nose, so halfway in it
// reaches about x 1345 while the side window looks out past x 1600: the forward view was packed with
// ice and the side window held none (the picture critic, 19 Nov). The near rows are meant to be open
// water out to the right — that is the composition — but the far shoreline band has to carry on
// across the side window at every distance. So the first WING_ROWS rows run out into two wings
// either side of the main span, thinned to WING_SHARE of its density: the shoreline continues, and
// the picture does not pay for a full-density field three times as wide.
export const WING_FROM = -1700;
export const WING_TO = 4750;
export const WING_ROWS = 4;
export const WING_SHARE = 0.3;

// The whole bay as path strings, built once. `cfg` is the flight's icefjord data; `flightSeed` is
// this flight's own variation, which reaches the bergs and nothing else.
// Returns { cap: {lit, shade}, coast: {land, edge}, town: {blocks, windows}, water: {bands, haze, patches},
//           rows: [{ body, shadeL, shadeR, shadowL, shadowR, foot, depth }], bergs: how many }.
export function icefjordShapes(cfg, flightSeed = 0, { horizon = 300, cx: noseX = 800, lands = [] } = {}) {
  const hz = horizon;
  const fixed = seeded(cfg.seed); // the place: the same every flight
  const wide = WATER_WIDE;

  // --- The Greenland ice cap, low on the horizon behind everything. It dips where the sun stands so
  // a low sun is not swallowed by it.
  const capTops = [[-320, hz], [-320, hz - 28], [-120, hz - 44], [120, hz - 36], [380, hz - 52],
    [640, hz - 45], [880, hz - 31], [1060, hz - 18], [1240, hz - 14], [1420, hz - 27], [1640, hz - 46],
    [1900, hz - 36], [2200, hz - 44], [2400, hz - 38], [2400, hz]];
  const cap = {
    lit: ridge(capTops, hz + 4),
    // Its shaded foot: the same ridge dropped, so the cap reads as two flat tones, not one slab.
    shade: ridge(capTops.map(([x, y]) => [x, Math.min(hz, y + 10)]), hz + 4),
  };

  // --- The coast: a headland on the left carrying the town, and a smaller one far off on the right.
  const headY = (x) => hz - 34 + 35 * smooth((x + 300) / 760);
  const headTops = [[-300, hz], ...Array.from({ length: 9 }, (_, i) => { const x = -300 + i * 95; return [x, headY(x)]; }), [460, hz + 2]];
  const rightTops = [[1400, hz], [1400, hz - 5], [1550, hz - 13], [1700, hz - 9], [1900, hz - 12], [2150, hz - 7], [2400, hz - 11], [2400, hz]];
  let edge = '';
  for (let i = 0; i < 8; i++) {
    const x = -280 + i * 94;
    edge += `M${R(x)} ${R(headY(x))}h${R(88)}v2.4h${R(-88)}Z`;
  }
  const coast = { land: ridge(headTops, hz + 8) + ridge(rightTops, hz + 4), edge };

  // --- The town: a small cluster of blocks on the headland's shoulder, to the LEFT of the nose,
  // with a few lit windows. Not made legible as a town (Remy's answer 3): a scatter of lights.
  // **Built about its own place on the shore**, not about the picture's frame: the blocks' x is
  // measured from the middle of the cluster and their y from the shoreline under it. That is what
  // lets the drawing scale the town as what it is - a thing at a distance that comes closer - rather
  // than stretching it with the shoreline. Until round 3 it was drawn in the picture's frame inside
  // the coast's group, which is only ever scaled up and down, so the settlement came out exactly the
  // same width at 45 miles and at 1 mile and the destination read as a painted backdrop.
  const townMid = cfg.town.from + (cfg.town.blocks * 11.5) / 2;
  const townFoot = headY(townMid);
  let blocks = '';
  let windows = '';
  for (let i = 0; i < cfg.town.blocks; i++) {
    const x = cfg.town.from + i * 11.5 + fixed() * 5;
    const base = headY(x) + 1.8 - townFoot; // down from the shoreline under the cluster
    const bw = 3.8 + fixed() * 5;
    const bh = 2.8 + fixed() * 5;
    const lx = x - townMid; // out from the middle of the cluster
    blocks += `M${R(lx)} ${R(base)}V${R(base - bh)}h${R(bw)}V${R(base)}Z`;
    if (i % 3 !== 1) windows += `M${R(lx + 1)} ${R(base - bh + 1)}h1.4v1.2h-1.4Z`;
  }
  // `at`: where the cluster stands - x in the picture's frame, y as a height above the horizon, so
  // the drawing can put it back on the shoreline whatever the coast is scaled to.
  const town = { blocks, windows, at: { x: R(townMid), above: R(hz - townFoot) } };

  // --- The water: bands growing paler towards the horizon, the haze line at the water's edge, and
  // long flat lenses of calmer sea, so the bay reads as water and not as a plain.
  let patches = '';
  for (let i = 0; i < 7; i++) {
    const y = hz + 16 + fixed() * 250;
    const x = -200 + fixed() * 1800;
    const rx = 120 + fixed() * 320;
    const ry = 3 + (y - hz) * 0.035;
    patches += `M${R(x - rx)} ${R(y)}Q${R(x)} ${R(y - ry)} ${R(x + rx)} ${R(y)}Q${R(x)} ${R(y + ry)} ${R(x - rx)} ${R(y)}Z`;
  }
  const water = {
    bands: WATER_BANDS.map(([h, k]) => ({ y: hz, height: h, k, ...wide })),
    haze: [{ y: hz - 0.5, height: 2.6, opacity: 0.6, ...wide }, { y: hz + 2.1, height: 2.6, opacity: 0.3, ...wide }],
    patches,
  };

  // --- The icebergs: eight rows, near to far, the bay crowded with ice and dark water between them.
  // Each row is a handful of flat paths however many bergs it holds, the way src/islands.js draws its
  // horizon islands. The bergs' stream is the only thing the flight's own seed reaches.
  const r = seeded(bergSeed(cfg.seed, flightSeed));
  const seen = lands.map(({ ahead, eye, shapes }) => {
    const grow = iceGrow(ahead / 22);
    return { shapes: shapes.map((o) => { const [xs, ys] = [o.map((q) => q[0]), o.map((q) => q[1])]; return { o, box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] }; }), at: (deep) => rowShown(deep, { icefjordGrow: grow, icefjordSpread: rowSpread(grow), icefjordAhead: ahead, icefjordEye: eye }) };
  });
  let bergs = 0;
  let cleared = 0;
  const rows = ROWS.map((row, i) => {
    const depth = 1 - i / (ROWS.length - 1); // 1 at the far row, 0 at the nearest: how hazy it is
    const out = { body: '', shadeL: '', shadeR: '', shadowL: '', shadowR: '', foot: '', depth, y: row.y };
    // The main span, and (for the far shoreline rows) a thinned wing either side of it, so the side
    // window's water carries the same band of ice the windscreen shows.
    const runs = [[BERG_FROM, BERG_FROM + BERG_SPAN, row.n]];
    if (i < WING_ROWS) {
      const share = (from, to) => Math.round((row.n * (to - from) * WING_SHARE) / BERG_SPAN);
      runs.push([WING_FROM, BERG_FROM, share(WING_FROM, BERG_FROM)]);
      runs.push([BERG_FROM + BERG_SPAN, WING_TO, share(BERG_FROM + BERG_SPAN, WING_TO)]);
    }
    for (const [from, to, count] of runs) {
      const span = (to - from) / Math.max(1, count);
      for (let k = 0; k < count; k++) {
        const cx = from + span * (k + 0.1 + r() * 0.8);
        const wy = hz + row.y + (r() - 0.5) * row.s * 8;
        const jagged = r() < 0.5;
        // A few big ones among many small: the size is squared, so most bergs are modest and now and
        // then a slab goes right across the picture, as the fjord really looks. But every third one
        // is large on purpose: close in, the glass shows only a narrow slice of this field, and with
        // the big ones left to chance that slice usually held none - which is part of why the ice
        // read as no bigger on short final than at twenty miles.
        const big = k % 3 === 2 ? 0.72 + 0.28 * r() : r() ** 2;
        const w = (16 + big * 60) * row.s * (jagged ? 1 : 1.35);
        const h = w * (jagged ? 0.32 + r() * 0.4 : 0.14 + r() * 0.14);
        // Not where the land the runway stands on will be drawn (cullHalf): the whole berg is left
        // out rather than half of it, so nothing is ever cut by that wedge's straight edge. The
        // stream is drawn from either way, so the arrangement of the rest does not change.
        const b = berg(cx, wy, w, h, jagged, r);
        if (Math.abs(cx - noseX) - w / 2 < cullHalf(wy - hz) || meetsLand(cx, wy, w, h, row.y, { horizon: hz, noseX, lands: seen })) { cleared += 1; continue; }
        for (const key of ['body', 'shadeL', 'shadeR', 'shadowL', 'shadowR', 'foot']) out[key] += b[key];
        bergs += 1;
      }
    }
    return out;
  });
  return { cap, coast, town, water, rows, bergs, cleared, wide };
}

// --- The art, built once --------------------------------------------------------------------------
// The layer goes in over the arrival's ground and under the approach's runway. Five groups, each
// moved by one transform a frame and nothing else: the water's bands, the ice cap, the coast with
// its town, and the ice field (the only one scaled both ways, so the bergs grow and spread).
// `vars`: the two CSS variables the two lee sets are drawn at, so a sun crossing the nose costs two
// writes and not one a shape (the same trick the stars' twinkle uses, src/windscreen-art.js).
export const LEE_VARS = Object.freeze(['--ice-lee-l', '--ice-lee-r']);
export function icefjordArt(make, n, parent, cfg, geo, flightSeed = 0) {
  const s = icefjordShapes(cfg, flightSeed, { horizon: geo.horizon, cx: geo.cx, lands: geo.lands });
  const hz = geo.horizon;
  n.ice = make('g', { display: 'none' }, parent);
  n.iceShapes = s;
  // The bay's water, its bands and the haze at the water's edge: wide, deepening as we come down,
  // and no deeper than the bay itself.
  // (And its near water under it all, to the bottom of any window: what showed under the bay from 38 to 20 NM was
  // the arrival's own snowfields, a cream strip with a ruler-straight edge, 25 Dec 2026. drawIcefjord.)
  n.iceNear = make('rect', { x: s.wide.x, y: hz, width: s.wide.width, height: WATER_NEAR }, n.ice);
  n.iceDeep = make('g', {}, n.ice);
  n.iceWater = make('rect', { x: s.wide.x, y: hz, width: s.wide.width, height: WATER_DEEP }, n.iceDeep);
  n.iceBands = s.water.bands.map((b) => make('rect', { x: b.x, y: b.y, width: b.width, height: b.height }, n.iceDeep));
  n.iceHaze = s.water.haze.map((b) => make('rect', { x: b.x, y: b.y, width: b.width, height: b.height, 'fill-opacity': b.opacity }, n.iceDeep));
  n.icePatches = make('path', { d: s.water.patches || 'M0 0', 'fill-opacity': 0.07 }, n.iceDeep);
  // The ice cap on the horizon behind, in two flat tones.
  n.iceCap = make('g', {}, n.ice);
  n.iceCapLit = make('path', { d: s.cap.lit }, n.iceCap);
  n.iceCapShade = make('path', { d: s.cap.shade }, n.iceCap);
  // The coast, its sunward shoulder, and the town on the left headland.
  n.iceCoast = make('g', {}, n.ice);
  n.iceLand = make('path', { d: s.coast.land }, n.iceCoast);
  n.iceLandEdge = make('path', { d: s.coast.edge || 'M0 0' }, n.iceCoast);
  // The town in a group of its own, outside the coast's: the shoreline only ever rises and falls,
  // but the settlement on it comes closer, so it is scaled about its own place on that shore.
  n.iceTownGroup = make('g', {}, n.ice);
  n.iceTown = make('path', { d: s.town.blocks || 'M0 0' }, n.iceTownGroup);
  n.iceTownWindows = make('path', { d: s.town.windows || 'M0 0' }, n.iceTownGroup);
  // The ice field: the rows far to near, each one's shadows and dark water first, then its foot on
  // the water, then the lit ice, then its shaded faces over it.
  n.iceField = make('g', {}, n.ice);
  n.iceRows = [];
  n.iceLee = [];
  for (const row of s.rows) {
    const g = make('g', {}, n.iceField);
    // (the row's own group: the drawing gives each row its depth and its size, see drawIcefjord)
    const lee = (key, i) => make('path', { d: row[key] || 'M0 0', style: `opacity:var(${LEE_VARS[i]},1)` }, g);
    const node = {
      shadowL: lee('shadowL', 0),
      shadowR: lee('shadowR', 1),
      foot: make('path', { d: row.foot || 'M0 0' }, g),
      body: make('path', { d: row.body || 'M0 0' }, g),
      shadeL: lee('shadeL', 0),
      shadeR: lee('shadeR', 1),
      depth: row.depth,
      y: row.y,
      g,
    };
    n.iceRows.push(node);
    n.iceLee.push(node.shadowL, node.shadowR, node.shadeL, node.shadeR);
  }
}

// --- Drawing, each frame (by transform, opacity and colour only) ----------------------------------
// h: windscreen.js's helpers { set, show, mix, R }. c: the light's colours now (a place between the
// family's colour sets), from which every colour here is derived: the family's sets carry no
// icefjord colours of their own.
// A y scale about the horizon, keeping the width: the far shore and the water's bands span the glass
// however far off they are.
export const deepen = (k, horizon, R) => `matrix(1 0 0 ${k.toFixed(4)} 0 ${R(horizon * (1 - k))})`;
// One row of ice: its waterline sits `deep * spread` below the horizon, and its ice is drawn `size`
// times life size about that waterline. Two numbers, not one, so the near rows stay on the glass
// while their ice goes on growing (DEPTH_SPREAD).
export const rowAt = (deep, { down, size }, cx, horizon, R) =>
  `translate(${R(cx)} ${R(horizon + down)}) scale(${size.toFixed(4)}) translate(${R(-cx)} ${R(-(horizon + deep))})`;
// The settlement, about its own place on the shore: `above` is its height over the horizon at the
// scale the coast is drawn at, so it stays on the shoreline as that rises and falls.
export const townAt = (at, coast, size, horizon, R) =>
  `translate(${R(at.x)} ${R(horizon - at.above * coast)}) scale(${size.toFixed(4)})`;

// The colours, every one derived from the light's own (lightAt): nothing was added to the family.
export function iceColours(c, mix, haze = 0) {
  const far = c.far;
  // Far off, everything in the bay is washed towards the horizon's haze; down in it, nothing is.
  const air = (colour, extra = 1) => (haze > 0 ? mix(colour, far, Math.min(0.95, haze * extra)) : colour);
  const sea = c.sea;
  return {
    // The near water, close to black under a blue hour - and deliberately well clear of the colour
    // the airfield's ground is drawn in (the set's `grass`), which on short final meets it at a
    // straight edge. Under the blue hour the arrival is flown in, 0.45 left the two only 35 levels
    // apart in their strongest channel (#162037 against #38425A), and over the paler bands that
    // actually touch the airfield's edge nearer 15; the runway read as afloat with no shoreline
    // (the picture critic, round 2). At WATER_DARK the near water is 52 levels off it and those
    // bands 19 to 27. tests/icefjord.test.mjs holds the gap open in every one of the family's
    // lights.
    water: air(mix(sea, '#000000', WATER_DARK)),
    waterFar: air(mix(sea, far, 0.85)),
    haze: far,
    bergLit: air(c.snow, 0.5),
    bergShade: air(mix(c.snow, c.hills, 0.55)),
    shadow: air(mix(sea, '#000000', 0.75)),
    land: air(c.land),
    landEdge: air(mix(c.land, c.shore, 0.3)),
    town: air(mix(c.land, '#000000', 0.4), 0.6),
    windows: c.windows,
    // The ice cap is a hundred and fifty kilometres off and always in the air between: it keeps a
    // haze of its own (CAP_AIR) whatever the distance to the bay. Without it the ridge and the
    // nearest berg came out the same colour to the byte (#A9B1D4 under the blue hour), so a cone of
    // near ice standing in front of the ridge vanished into it - the picture critic, 19 Nov.
    capLit: mix(air(c.snow, 0.5), far, CAP_AIR),
    capShade: mix(air(mix(c.snow, c.hills, 0.62)), far, CAP_AIR * 0.6),
  };
}

export function drawIcefjord(n, p, c, amount, h) {
  if (!n.ice) return;
  const { set, show, mix, R } = h;
  // Coming in it is never glass: the ice cap and the coast rise from the horizon whole, in the sky's own colour behind them
  // first, then in theirs, so a low sun goes down behind them. (They used to fade in as see-through hills, the sun's disc
  // and its rings showing through: a brown film over the sky, 25 Dec 2026.) Only the roll-out's leaving still fades it all.
  const rise = clamp01(p.icefjordRise ?? 1);
  if (!show(n.ice, amount.icefjord > 0.002 ? amount.icefjord / Math.max(rise, amount.icefjord) : 0)) return;
  const grow = p.icefjordGrow ?? GROW_FAR;
  const cx = h.cx ?? 800;
  const hz = h.horizon ?? 300;
  set(n.iceDeep, 'transform', deepen((p.icefjordWater ?? waterDeep(grow)) * rise, hz, R));
  set(n.iceCap, 'transform', deepen((p.icefjordCap ?? capRise(grow)) * rise, hz, R));
  const coast = (p.icefjordCoast ?? coastRise(grow)) * rise;
  set(n.iceCoast, 'transform', deepen(coast, hz, R));
  // The ice, row by row: the depth opens out more slowly than the ice grows, so the near rows - and
  // the big slabs they carry - are still on the glass when we are on top of them.
  for (const row of n.iceRows) {
    const at = rowShown(row.y, p);
    if (!show(row.g, at ? 1 : 0)) { row.at = null; continue; }
    // (Left where it is until it has moved ROW_STILL_PX, anywhere across the glass: the far rows hardly move.)
    if (row.at && Math.abs(at.down - row.at.down) < ROW_STILL_PX && Math.abs(at.size - row.at.size) * cx < ROW_STILL_PX) continue;
    row.at = at;
    set(row.g, 'transform', rowAt(row.y, at, cx, hz, R));
  }
  // The settlement, growing out of its place on the shore as we close on it.
  set(n.iceTownGroup, 'transform', townAt(n.iceShapes.town.at, coast, p.icefjordTown ?? townGrow(grow), hz, R));
  // Which way the dark sides and the shadows lie, and how strong the cast shadow is: two CSS
  // variables for every lee shape in the picture.
  const side = p.icefjordSide ?? 1;
  const lee = p.icefjordLee ?? LEE_BASE;
  set(n.ice, 'style', `${LEE_VARS[0]}:${R2(lee * (1 - side))};${LEE_VARS[1]}:${R2(lee * side)}`);
  // (The small things on it, the ice and the town, too small for a hill's glass, come in with it.)
  for (const node of [n.iceField, n.iceTownGroup]) set(node, 'opacity', R2(rise));
  const ic = iceColours(c, mix, p.icefjordHaze ?? iceHaze(grow));
  if (rise < 1) {
    // (The sky behind each, by its height over the horizon: the cap's middle, the coast's, the waterline.)
    const sky = (up) => (h.skyAt ? h.skyAt(hz - up * rise) : c.sky3 ?? c.far);
    for (const [k, up] of [['capLit', 34], ['capShade', 24], ['land', 14], ['landEdge', 20], ['water', 0], ['waterFar', 0], ['haze', 0]]) ic[k] = mix(sky(up), ic[k], rise);
  }
  set(n.iceWater, 'fill', ic.water);
  n.iceBands.forEach((node, i) => set(node, 'fill', mix(ic.water, ic.waterFar, n.iceShapes.water.bands[i].k)));
  // (Over the sea of clouds the bay ends where it ends; as the deck gives way to the arrival's ground, in the cloud,
  // the water comes under us instead of that ground.)
  if (show(n.iceNear, Math.round(rise * clamp01(p.fieldsVisible) * 50) / 50)) set(n.iceNear, 'fill', ic.water);
  for (const node of n.iceHaze) set(node, 'fill', ic.haze);
  set(n.icePatches, 'fill', ic.haze);
  set(n.iceCapLit, 'fill', ic.capLit);
  set(n.iceCapShade, 'fill', ic.capShade);
  set(n.iceLand, 'fill', ic.land);
  set(n.iceLandEdge, 'fill', ic.landEdge);
  set(n.iceTown, 'fill', ic.town);
  set(n.iceTownWindows, 'fill', ic.windows);
  set(n.iceTownWindows, 'fill-opacity', R2(clamp01(p.windowGlow ?? 1)));
  // The far rows sit in the horizon's haze: the same shapes, washed towards the haze colour.
  for (const row of n.iceRows) {
    const k = row.depth;
    set(row.body, 'fill', mix(ic.bergLit, ic.haze, 0.55 * k));
    for (const node of [row.shadeL, row.shadeR]) set(node, 'fill', mix(ic.bergShade, ic.haze, 0.6 * k));
    for (const node of [row.shadowL, row.shadowR]) set(node, 'fill', mix(ic.shadow, ic.haze, 0.45 * k));
    set(row.foot, 'fill', ic.haze);
    set(row.foot, 'fill-opacity', R2(0.45 * (1 - 0.4 * k)));
  }
}

// --- The rules (the data checker) -----------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;
// A flight's icefjord (its scenery file's `icefjord`): the bay's own seed (the place: the coast, the
// headland, the town and the ice cap ridge are the same every flight) and the town on the headland
// (how many blocks, and where the cluster starts, px left of the nose in the picture's own frame).
export function icefjordProblems(cfg, at) {
  if (cfg === undefined) return [];
  if (!isObj(cfg)) return [`${at} should be the bay's settings ({ seed, town })`];
  const out = [];
  if (!inRange(cfg.seed, 1, 1e9)) out.push(`${at}.seed should be the bay's own seed, a number from 1 to 1,000,000,000 (the place is the same every flight; only the ice drifts)`);
  const t = cfg.town;
  if (!isObj(t)) out.push(`${at}.town should be the town on the headland ({ blocks, from })`);
  else {
    if (!inRange(t.blocks, 1, 60)) out.push(`${at}.town.blocks should be how many blocks, from 1 to 60`);
    // The town is on the headland to the LEFT of the nose (Remy, 19 Nov): the headland runs from
    // x -300 to 460 in the picture's frame, and the nose is at x 800.
    if (!inRange(t.from, -280, 380)) out.push(`${at}.town.from should be from -280 to 380: the left headland the town stands on (the nose is at 800)`);
  }
  return out;
}
