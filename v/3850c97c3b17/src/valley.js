// The autumn valley (docs/2026-12-09-autumn-valley-build-plan.md, stage 1): a mountain valley in
// October, its walls covered in a quilt of larch gold, beech orange, maple red and dark spruce, grey
// peaks with first snow at its end, a green floor with a river, a few white houses and one church.
// Round one's drawing is the reference (docs/2026-12-08-palettes-postcards/13-autumn-valley.png):
// simple and flat, close to it. Remy's picks of 9 Dec: an October afternoon with one side of the
// valley in sun, snow on the peaks only, a few houses and one church.
//
// Stage 1 is the picture on no flight: only the developer preview `autumn-valley` (src/scenery.js
// LOOKS, scene1/scenery/preview-autumn-valley.json) names a `valley`, which draws Nice → Orly's
// arrival as if it came down this valley. The flight that carries it (Nice → Innsbruck) is stage 2.
//
// A leaf module built the way src/icefjord.js is: the art is built ONCE and drawn by transform and
// colour only, never by rewriting an outline. Flat fills, no blur, no filter and no part-opacity group,
// with one exception asked for in round three (desk, 9 Dec, on Remy's yes, "Golden haze and glow"):
// soft fades (gradients, built once like the shapes; a frame only recolours their stops). Each layer
// fades into the warm pale haze towards its foot, the sky runs from peach to soft blue, and the low
// sun's glow and its veil over the left of the picture are radial fades.
//
// HOW THE WALLS STAND BESIDE US. They are the first thing in the game to stand beside the aircraft
// rather than below it or ahead, and if they move wrong the valley reads as a painted backdrop. So
// every piece is placed in a real perspective (TAXI_FOCAL px a radian, the taxi view's) from where we
// are in the valley, and each kind of piece is moved by the one flat transform that is exact for it:
//
//  - **Cards** (a thing at one distance: the spurs, the peaks, the village): built as seen from a
//    reference distance and height, then scaled about the vanishing point by how much nearer they
//    are and moved down by how much higher we are. Exact for anything at one distance, which a spur
//    nearly is: it is a ridge running across the valley, coming down to the floor in front of us.
//  - **The floor** (the meadow and the river, the ground plane itself): only squashed or stretched
//    about the horizon by our height. Exact for the ground, and it never needs to move along.
//  - **The long walls** behind the spurs, one each side (the valley's sides running ahead to the
//    peaks): a wall that runs along the valley at one distance to the side looks the same however far
//    along it we are, and only leans with our height (a shear about the vanishing point, exact for
//    its crest).
//
// The spurs are what carries the motion: three each side, one valley "bay" apart, the sides staggered
// half a bay (interlocking spurs). The nearest grows and slides out past the window's edge as we
// close on it; once it is past the side window it is moved SPURS bays on, to the far end of
// its side, where it arrives in exactly the long wall's own colour and only then takes its trees.
// Four depths a side: the three spurs, each further one bluer, and the long wall behind.
import { EN_ROUTE, ARRIVAL } from './phases.js';

const R1 = (v) => Math.round(v * 10) / 10;
const R2 = (v) => Math.round(v * 100) / 100;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
// A seeded random sequence in [0, 1) (mulberry32), as src/islands.js and src/icefjord.js use.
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

// --- The palette: Remy's mock of 11 Nov (his reference, kept out of the repo: Remy, 9 Dec, "Yes, that
// one"): vivid crowns (red, orange, gold, never brown or muddy) with dark pine spikes among them, the
// distance in blue-grey ridges each paler than the one in front, a snowy range lit warm from the left, a
// peach horizon. Fixed for stage 1: the preview holds an October afternoon.
export const VALLEY_COLOURS = Object.freeze({
  crimson: '#C42A2C', // maple, deep
  red: '#E0402C', // maple
  orange: '#F27426', // beech
  amber: '#F7982A',
  gold: '#F9BC38', // larch
  pine: '#2A423E', // spruce and fir: dark, a little blue
  ground: '#902228', // the walls' ground between the crowns: the crowns' own shadow, never brown
  canopy: '#D4522E', // the crowns run together, far off (their average)
  rock: '#7A80AC', // the range, blue-grey far off, its lit faces a little warm
  rockShade: '#4E5A7E',
  snow: '#FFE8DC', // lit pink-white by a low, warm sun
  snowShade: '#A4B0D0',
  floor: '#5E7C34', // the floor's hedges and wood lines, between its fields
  fieldGreen: '#9CB848',
  fieldYellow: '#D4C452',
  fieldOlive: '#7E9A3C',
  river: '#8EC2E4',
  roof: '#C4503A',
  roofDark: '#9C4234',
  walls: '#F6E8D6', // the houses' and the church's white walls
  blue: '#6E7A9E', // the distance's ridges
  pale: '#E2CCBA', // and further, paler and warm (the low sun's haze)
  glare: '#E4AA7C', // the distance towards the sun: warm, lit haze
  warmHaze: '#F8C88E', // the middle distance's warm haze, the low sun's
  wash: '#C6D6F2', // the sky softened towards the mock's pale blue
  shade: '#4C2E5A', // what the wall in shade is taken towards (plum: it keeps its colour)
  light: '#FFD39E', // the sun's glow and its shafts
  sunlit: '#FFC24C', // a crown's side towards the sun: gold, keeping its colour vivid
  mist: '#F2D4BE', // the warm pale haze in the valley, at the foot of each layer
  ridge: '#3C5288', // the ridges across the valley's end, nearest
  mistShade: '#E6CEC4', // the mist on the side away from the sun: a cooler rose (round five: not mauve)
  floorLight: '#FFD27A', // the low sun's light across the floor, from its side
  floorShade: '#5A6A8A', // and the shade of the far slopes across its other side
  cloud: '#FBE4CE',
  cloudShade: '#E2BAA8',
});
// The crowns' colours, near walls first: all, the pines last (spikes standing among the clumps); the
// long walls far behind keep three (blue with distance, the pines' spikes on their crests).
export const NEAR_TREES = Object.freeze(['gold', 'amber', 'crimson', 'orange', 'red', 'pine']);
export const FAR_TREES = Object.freeze(['red', 'orange', 'pine']);
export const EDGE_TREES = Object.freeze(NEAR_TREES.filter((c) => c !== 'pine')); // (along the floor's edges: no firs, which stood there like poles)
// How often each colour is picked (the mock's mix: red and orange most, gold less, pines a sixth).
const TREE_SHARE = Object.freeze({ crimson: 0.15, red: 0.2, orange: 0.23, amber: 0.15, gold: 0.11, pine: 0.16 });
// How far the wall in shade is taken towards VALLEY_COLOURS.shade.
export const SHADE_K = 0.2;

// --- The valley, in km: lateral (right of the centreline), height above the floor, along the valley
// (0 at the runway's threshold, beyond it positive) ---------------------------------------------------
export const FLOOR_HALF = 2.1; // the floor either side of the centreline
export const WALL_CREST = 7; // the long walls' crest, out to the side
export const WALL_TOP = 2.3; // and its height above the floor
export const BAY = 4.5; // from one spur to the next along a side
export const SPURS = 3; // a side, at any moment (three layers, each further and bluer)
export const RIGHT_OFFSET = BAY / 2; // the right side's spurs half a bay on from the left's
export const NEAR_KM = 0.35; // a spur this near is past the side window: it is moved SPURS bays on
export const FAR_KM = NEAR_KM + SPURS * BAY; // where it arrives
export const ARRIVE_KM = 2; // over the last 2 km of the way in from there it takes its trees
export const HEAD_KM = 16; // the range at the valley's end
export const TOWN_KM = -8; // the village, on the floor under the approach, by the river (in the middle of the postcard; we pass over it)
export const TOWN_LAT = -0.3; // its middle, km right of the centreline
// The long walls' slope: its height above the floor `lat` km out, foot to crest.
export const wallSlope = (lat) => { const u = clamp01((lat - FLOOR_HALF) / (WALL_CREST - FLOOR_HALF)); return WALL_TOP * (1 - (1 - u) ** 1.6); };
// The reference the cards and the floor are built at: seen from REF_Z km off, REF_A km above the floor.
export const REF_Z = 5;
export const REF_A = 1;

// --- Where we are in the valley, from the distance to go and the height ---------------------------
// Shaped by hand, not by physics, as src/icefjord.js iceGrow is: from the cruise a real valley
// 200 km ahead and 10 km below is a hairline. Distances run true near the valley and are drawn in
// beyond (EYE_FAR_KM is as far as the eye is ever put), and heights run true low down and are drawn
// in above (EYE_HIGH_KM), so the valley reads from the top of the descent and the walls are true
// where they stand beside us. Both smooth all the way: no speed of the picture ever jumps.
export const EYE_FAR_KM = 50;
export const EYE_HIGH_KM = 5.7;
export const KM_PER_NM = 1.852;
export const valleyAlong = (toGo) => {
  const d = Math.max(0, Number(toGo) || 0) * KM_PER_NM;
  return -EYE_FAR_KM * (1 - Math.exp(-d / EYE_FAR_KM));
};
export const valleyHeight = (heightFt) => {
  const h = (Math.max(0, Number(heightFt) || 0) * 0.3048) / 1000;
  return Math.max(0.015, h / Math.sqrt(1 + (h / EYE_HIGH_KM) ** 2));
};
// The postcard view (round three, Remy's mock): from LIFT_FROM_NM in to LIFT_TO_NM, as we come down the
// valley on the approach, it is seen as the mock sees it. valleyView is how much (0 to 1): nothing from
// VIEW_UNTIL_NM + VIEW_OVER_NM out (from the cruise the valley is where it truly is), all of it from
// VIEW_UNTIL_NM to LIFT_FROM_NM, and nothing again by LIFT_TO_NM (on short final it is true: the runway
// on its floor). Smooth all the way.
export const LIFT_FROM_NM = 13;
export const LIFT_TO_NM = 3;
export const VIEW_UNTIL_NM = 22;
export const VIEW_OVER_NM = 20;
export const valleyView = (toGo) => { const d = Number(toGo) || 0; return smooth((d - LIFT_TO_NM) / (LIFT_FROM_NM - LIFT_TO_NM)) * (1 - smooth((d - VIEW_UNTIL_NM) / VIEW_OVER_NM)); };
// - Coming in from higher up, looking down into the valley at its floor, river and village with the
//   range beyond: the eye drawn LIFT_KM above the flight's own height.
export const LIFT_KM = 1.1;
export const valleyLift = (toGo) => LIFT_KM * valleyView(toGo);
// - The far end (the range, the ridges across the valley's end, where the floor and the long walls end)
//   drawn nearer: its distance from the runway's end drawn HEAD_SQUEEZE of what it is.
export const HEAD_SQUEEZE = 0.85;
// - Seen through a longer lens (the mock's view is narrower than the windscreen's wide one): the whole
//   valley scaled about the vanishing point by up to ZOOM, which is exactly a longer focal length.
export const ZOOM = 1.35;
export const valleyZoom = (toGo) => 1 + (ZOOM - 1) * valleyView(toGo);
// - Looking down into it (the mock's view is pitched down at the valley, its floor in the middle of the
//   picture; the windscreen's horizon sits low on the glass): the valley drawn RAISE px higher, its
//   vanishing point above the windscreen's own.
export const RAISE = 110;
export const valleyRaise = (toGo) => RAISE * valleyView(toGo);
// How much haze a thing this far off is drawn in, in fortieths so the colours are written a few times a
// minute, not every frame. Three steps, as the mock has them: nothing near (the crowns keep their
// colours); the middle distance softer, warmer and paler (still forest: warmAt, towards the low sun's
// warm haze); then the ridges behind each other, each bluer (hazeAt); and far off paler still (hazeFar).
export const WARM_MAX = 0.35;
export const warmAt = (km) => Math.round(40 * WARM_MAX * smooth((Math.max(0, km) - 4) / 7)) / 40;
export const HAZE_MAX = 0.7;
export const HAZE_FROM_KM = 6;
export const HAZE_OVER_KM = 8;
export const hazeAt = (km) => Math.round(40 * HAZE_MAX * smooth((Math.max(0, km) - HAZE_FROM_KM) / HAZE_OVER_KM) + 40 * 0.1 * (1 - Math.exp(-Math.max(0, km) / 40))) / 40;
export const hazeFar = (km) => Math.round(40 * 0.6 * (1 - Math.exp(-Math.max(0, km - 16) / 30))) / 40;

// --- Where the picture is seen from on a frame ------------------------------------------------------
// First sight, and fully drawn: the layer fades in over these, by the distance to go alone (never
// because a chapter began), so it arrives rather than appears.
export const SEEN_NM = 170;
export const FROM_NM = 160;
const NONE = Object.freeze({ valleyVisible: 0, valleyAlong: valleyAlong(FROM_NM), valleyHeight: valleyHeight(35000) });
// sc: the resolved scenery (src/scenery.js). Only one that names a valley has it.
// The valley lies along the final course: as we come in, it swings round onto the course with the
// arrival's own ground (shift: px, the windscreen's arrivalShift), fully from ALIGN_NM in, and straight
// ahead from ALIGN_FROM_NM out (from far off, the cruise's heading may be anything: the valley is drawn
// ahead, a picture of where we are going).
export const ALIGN_NM = 20;
export const ALIGN_FROM_NM = 40;
const wrap180 = (d) => ((((d % 360) + 540) % 360) - 180);
// --- Stage 3: the valley placed along a flight (a scenery's valley.place) ---------------------------
// A flight's valley can be placed where it really is (docs/2026-12-09-autumn-valley-build-plan.md,
// stage 3; Nice → Innsbruck's scenery): `course`, the valley's line, the landing runway's true course
// (we land up the valley); `town`, its church (the village's middle) in km along from the landing
// threshold (negative: before it, under the final) and km right of the final; `river`, the river's
// general line beside the field (`lat`, km right) and its course past the town (`town`: [km along,
// km right] points, near to far); `glowRef`, the sun's bearing from the valley's line (degrees, negative
// left) that the low sun's glow was drawn for (stage 1's: ahead-left). Without a place (the preview on
// Nice → Orly) the valley is drawn as stage 1 drew it, ahead and swung onto the final course.
export function placeOf(cfg) {
  const pl = cfg?.place;
  const isNum2 = (x) => typeof x === 'number' && Number.isFinite(x);
  if (!pl || typeof pl !== 'object') return { placed: false, townKm: TOWN_KM, townLat: TOWN_LAT, riverLat: RIVER_LAT, townRiver: null, course: null, glowRef: 0 };
  return {
    placed: true,
    townKm: isNum2(pl.town?.km) ? pl.town.km : TOWN_KM,
    townLat: isNum2(pl.town?.lat) ? pl.town.lat : TOWN_LAT,
    riverLat: isNum2(pl.river?.lat) ? pl.river.lat : RIVER_LAT,
    townRiver: Array.isArray(pl.river?.town) && pl.river.town.length >= 2 ? pl.river.town : null,
    course: isNum2(pl.course) ? pl.course : null,
    glowRef: isNum2(pl.glowRef) ? pl.glowRef : 0,
  };
}
// Which way the valley's line is drawn (degrees true): along its course near (the valley seen up its
// length, as on the final), and from far off (ALIGN_FROM_NM out and beyond, in the air) towards where
// the field is from us, so the valley stands where it is on the descent; in between, smoothly from one
// to the other with the distance to go. `toField`: the field's bearing from us (null: unknown).
export function valleyBearing(course, toField, toGo, airborne) {
  if (!airborne || !Number.isFinite(toField)) return course;
  const w = smooth(((Number(toGo) || 0) - ALIGN_NM) / (ALIGN_FROM_NM - ALIGN_NM));
  return course + w * wrap180(toField - course);
}
// The low sun's glow (and its veil and shafts) where the real sun is: `glowPx`, px the sun stands from
// where the glow was drawn for (on the screen, before the valley's lens); `offNose`, degrees between the
// sun and the nose. Behind us it fades (from SUN_SEEN_DEG off the nose, gone by SUN_GONE_DEG): no glow
// ahead with the sun behind.
export const TOWN_RIVER_KM = [4.5, 2.5];
// (And it comes in from TOWN_RIVER_IN_KM[0] off, whole by TOWN_RIVER_IN_KM[1]: further off it cannot meet
// the floor's own river, which stands for it there.)
export const TOWN_RIVER_IN_KM = [14, 10];
export const GROUND_LIFT_KM = 1.2;
export const GROUND_HAZE = 0.4;
export const TOWN_FAR_BOOST = 1.45;
export const TOWN_BOOST_KM = [6, 20];
export const SUN_SEEN_DEG = 60;
export const SUN_GONE_DEG = 110;
export const glowSeen = (offNose) => 1 - smooth((Math.abs(Number(offNose) || 0) - SUN_SEEN_DEG) / (SUN_GONE_DEG - SUN_SEEN_DEG));
// Turned away from the valley's line (taxiing back along the runway, its line behind us), the valley
// drawn up its length cannot be seen: it fades out from LINE_SEEN_DEG off the nose, gone by
// LINE_GONE_DEG. In the air only: on the airfield, ROUND_DEG.
export const LINE_SEEN_DEG = 110;
export const LINE_GONE_DEG = 165;
// On the airfield the mountains stand all round it, each at its own bearing, and go past the windows as we turn, exactly
// as fast as everything else does (nothing fades, nothing waits). The range at the valley's end is drawn once and
// looks ROUND_DEG[0] left and ROUND_DEG[1] right of the valley's line; the other half of the round, back down the
// valley, is the same range the other way about, so the two meet at both ends on the very same slope with no step (both
// ends on a low saddle between two peaks), and the sun, behind us there, lights its other side, as it should.
export const ROUND_DEG = Object.freeze([-74, 106]); // (together 180: half the round each)
// The pieces of the round on the glass besides the range as it is drawn (piece 0): { k, flip, dx }, where one of its
// points at x (px right of the valley's line as drawn) is drawn: dx + x, or dx - x the other way about. shift: where
// the valley's line is, px right of the nose; glass: how far the windows show, [left, right] px; perDeg: px a degree.
export function roundPieces(shift, [left, right], perDeg) {
  const [from, to] = ROUND_DEG.map((d) => d * perDeg);
  const half = to - from;
  const out = [];
  for (const k of [-2, -1, 1, 2]) {
    if (shift + from + k * half < right && shift + to + k * half > left) out.push(k % 2 ? { k, flip: true, dx: k > 0 ? 2 * to : 2 * from } : { k, flip: false, dx: k * half });
  }
  return out;
}
export const CLOUDS_PX = 720; // how far either side of the valley's line its clouds reach, as drawn
export const lineSeen = (offLine) => 1 - smooth((Math.abs(Number(offLine) || 0) - LINE_SEEN_DEG) / (LINE_GONE_DEG - LINE_SEEN_DEG));
export function valleyParams(sc, { phase, airborne, toGo, heightFt, taxiGround = 0, shift = 0, sun = null, offLine = 0 }) {
  if (!sc?.valley) return NONE;
  const placed = Boolean(sc.valley.place);
  const inAir = airborne && (EN_ROUTE.includes(phase) || ARRIVAL.includes(phase));
  const onArrival = ARRIVAL.includes(phase);
  if (!inAir && !onArrival) return NONE;
  const d = Math.max(0, Number(toGo) || 0);
  const zoom = valleyZoom(d);
  return {
    // (Gone again with the arrival's own ground on the roll-out, as the icefjord goes; a placed valley
    // stays: on the roll-out, the taxi in and at the gate its walls and range stand round the field.)
    valleyVisible: smooth((SEEN_NM - d) / (SEEN_NM - FROM_NM)) * (!placed ? 1 - clamp01(taxiGround) : airborne ? lineSeen(offLine) : 1),
    valleyAlong: valleyAlong(d),
    // (A placed valley on the ground is seen from GROUND_LIFT_KM higher as the airfield's ground comes in:
    // its range sits lower, a backdrop behind the airfield, the ridges' feet below its horizon.)
    valleyHeight: valleyHeight(heightFt) + valleyLift(d) + (placed ? GROUND_LIFT_KM * clamp01(taxiGround) : 0),
    valleyZoom: zoom,
    valleyRaise: valleyRaise(d),
    valleyView: valleyView(d),
    // (Placed: the shift is the valley's own line's, from windscreen.js: valleyBearing.)
    // (In half pixels: turning slowly, as in the descent's turns, it is rewritten a few times less a
    // second, and half a pixel's step never shows.)
    valleyShift: placed ? Math.round(2 * (Number(shift) || 0)) / 2 : (Number(shift) || 0) * (1 - smooth((d - ALIGN_NM) / (ALIGN_FROM_NM - ALIGN_NM))),
    // (Placed, once the arrival's own ground has taken over on the roll-out: the floor, under the airfield's
    // ground at our eye's height, is not drawn.)
    ...(placed ? { valleyGround: clamp01(taxiGround) } : {}),
    ...(placed && sun ? { valleyGlowShift: R1((Number(sun.glowPx) || 0) / zoom), valleyGlow: Math.round(40 * glowSeen(sun.offNose) * (1 - clamp01(taxiGround))) / 40 } : {}),
  };
}
export const valleyAmounts = (p) => ({ valley: p.valleyVisible ?? 0 });

// --- The transforms (each exact for its kind of piece) --------------------------------------------
// A card at `km` along the valley, built as seen from REF_Z km off and REF_A km up, seen from `along`
// and `height`: scaled about the vanishing point (cx, horizon) by how much nearer it is, and moved
// down by how much higher we are. null once it is NEAR_KM or nearer (behind the side window).
export function cardMatrix(km, along, height, f, cx, horizon) {
  const z = km - along;
  if (!(z > NEAR_KM * 0.5)) return null;
  const k = REF_Z / z;
  const dy = (f * (height - REF_A)) / z;
  return [k, 0, 0, k, cx * (1 - k), horizon * (1 - k) + dy];
}
// The ground plane, squashed or stretched about the horizon by our height; its far end (built at
// REF_Z) put at the valley's end `endKm` off. The floor between its edges is a wedge from the vanishing
// point, which scaling about that point leaves where it is: only its far end moves, as it should.
export const floorMatrix = (height, endKm, cx, horizon) => {
  const q = height / REF_A;
  const k = REF_Z / Math.max(REF_Z * 0.2, endKm);
  return [k, 0, 0, k * q, cx * (1 - k), horizon * (1 - k * q)];
};
// A long wall at `lateral` km to the side (negative: the left), leaning with our height, its far end
// at the valley's end `endKm` off. A wall that runs along the valley at one distance to the side has
// its crest and its foot on lines from the vanishing point: scaling about that point leaves them where
// they are (only its far end moves, and its crowns stream out towards the edges as we come up the
// valley), and our height leans it (a shear about the same point).
export const wallMatrix = (height, lateral, endKm, cx, horizon) => {
  const c = (height - REF_A) / lateral;
  const k = REF_Z / Math.max(REF_Z * 0.2, endKm);
  return [k, c * k, 0, k, cx * (1 - k), horizon * (1 - k) - c * k * cx];
};
const matrix = (m) => `matrix(${m.map((v, i) => (i < 4 ? v.toFixed(4) : R1(v))).join(' ')})`;

// The spur that stands in slot `slot` (0 or 1) of a side now: its place along the valley, and which
// one it is (its index: the slot's art is the same spur every second bay, so it is drawn by index).
// `offset`: the side's own (0 left, RIGHT_OFFSET right). The nearest of a side is beyond NEAR_KM.
export function spurAt(slot, along, offset) {
  // The spurs of a side are at offset + k BAY; the first one further than NEAR_KM ahead is k0.
  const k0 = Math.floor((along + NEAR_KM - offset) / BAY) + 1;
  // Of k0 and k0 + 1, the one whose index is this slot's (mod SPURS).
  const k = k0 + (((slot - k0) % SPURS) + SPURS) % SPURS;
  return { k, km: offset + k * BAY };
}

// --- The geometry, built once ------------------------------------------------------------------------
// Projection at the reference: (lateral, height, distance ahead) in km → picture px.
const at = (geo, lat, h, z = REF_Z, a = REF_A) => [geo.cx + (geo.f * lat) / z, geo.horizon + (geo.f * (a - h)) / z];
const poly = (pts) => `M${pts.map(([x, y]) => `${R1(x)} ${R1(y)}`).join('L')}Z`;
// A crown: a soft clump of three rounded lobes on a flat foot, 2.3 r px across, standing at (x, y): the
// mock's big rounded clumps, one outline each (a tenth of a pixel is the smallest that is kept).
// (Round four: its foot rounded too, a soft mass, not a cloud icon on a flat line.)
const clump = (x, y, r) => `M${R1(x - 1.15 * r)} ${R1(y)}a${R1(0.52 * r)} ${R1(0.52 * r)} 0 0 1 ${R1(0.55 * r)} ${R1(-0.62 * r)}a${R1(0.6 * r)} ${R1(0.6 * r)} 0 0 1 ${R1(1.05 * r)} ${R1(-0.12 * r)}a${R1(0.55 * r)} ${R1(0.55 * r)} 0 0 1 ${R1(0.7 * r)} ${R1(0.74 * r)}a${R1(1.15 * r)} ${R1(0.4 * r)} 0 0 1 ${R1(-2.3 * r)} 0Z`;
// A pine: a dark spike of two tiers standing among the clumps, taller than they are (1.9 r px).
const spike = (x, y, r) => { const s = 0.85 * r; return `M${R1(x)} ${R1(y - 3 * s)}l${R1(0.42 * s)} ${R1(1.3 * s)}h${R1(-0.16 * s)}l${R1(0.5 * s)} ${R1(1.7 * s)}h${R1(-1.52 * s)}l${R1(0.5 * s)} ${R1(-1.7 * s)}h${R1(-0.16 * s)}Z`; };
// A clump outline built at the origin, mirrored and put at (x, y) (its relative arcs flipped).
const mirror = (d, x, y) => d.replace(/^M(-?[\d.]+) (-?[\d.]+)/, (m, a, b) => `M${R1(x - Number(a))} ${R1(y + Number(b))}`).replace(/a([\d.]+) ([\d.]+) 0 0 1 (-?[\d.]+) (-?[\d.]+)/g, (m, rx, ry, dx, dy) => `a${rx} ${ry} 0 0 0 ${R1(-Number(dx))} ${dy}`);
const crown = (colour, x, y, r) => (colour === 'pine' ? spike(x, y, r) : clump(x, y, r));
// Its lit side (the mock's crowns: a lighter tone towards the sun, the body darker on the far side): a
// round lobe in its upper corner towards the sun (dir -1: the sun on the left), or the spike's half
// towards it. Drawn over the crown in the colour's lit tone.
const litSide = (colour, x, y, r, dir) => {
  if (colour === 'pine') { const s = 0.85 * r; return `M${R1(x)} ${R1(y - 3 * s)}l${R1(dir * 0.42 * s)} ${R1(1.3 * s)}h${R1(-dir * 0.16 * s)}l${R1(dir * 0.5 * s)} ${R1(1.7 * s)}h${R1(-dir * 0.76 * s)}Z`; }
  // (A smaller clump in the crown's corner towards the sun: its outer edge on the crown's own.)
  const k = 0.7;
  const lx = x + dir * 1.15 * r * (1 - k);
  const ly = y - 0.2 * r;
  return dir < 0 ? clump(lx, ly, k * r) : mirror(clump(0, 0, k * r), lx, ly);
};
// Both, into a set of paths by colour: trees[colour] the bodies, lit[colour] their lit sides.
const plant = (set, colour, x, y, r, dir) => { set.trees[colour] += crown(colour, x, y, r); if (r >= 1.5) set.lit[colour] += litSide(colour, x, y, r, dir); };
const pickTree = (r, colours) => {
  const total = colours.reduce((s, c) => s + TREE_SHARE[c], 0);
  let u = r() * total;
  for (const c of colours) { u -= TREE_SHARE[c]; if (u <= 0) return c; }
  return colours.at(-1);
};
// A gentle seeded wave in [-1, 1] (two sines of seeded phase), for ridges.
const wave = (r) => { const p1 = r() * 6.3, p2 = r() * 6.3, f1 = 0.6 + r() * 0.5, f2 = 1.7 + r() * 0.9; return (x) => 0.65 * Math.sin(f1 * x + p1) + 0.35 * Math.sin(f2 * x + p2); };

// A quilt of crowns over a stretch of a card: rows up the slope from h0 to the top (heightAt), from
// lat0(h) out to lat1, each crown `grow(h)` times the base size and spaced to match, so the quilt is as
// close near as far. Returns nothing: adds to trees (colour: path).
// Fewer, bigger clumps than before (round three: the mock's big soft masses, not busy small ones).
// crest(lat, reach): keep every crown under it, smaller near it (the outer bands).
function quilt(geo, side, r, set, colours, { h0, lat0, lat1, heightAt, grow, dir, crest = null }) {
  const px = geo.f / REF_Z; // px a km at the reference
  for (let h = h0; h < 5; ) {
    const g = grow(h);
    const top = heightAt;
    let any = false;
    for (let lat = lat0(h) + r() * 0.2 * g; lat < lat1; lat += (0.34 + r() * 0.16) * g) {
      if (h > top(lat) - 0.07) continue;
      any = true;
      const rad = (0.27 + r() * 0.13) * g * px; // a clump 440 to 670 m across: they overlap, no ground between
      const stand = [lat + (r() - 0.5) * 0.2 * g, h + (r() - 0.5) * 0.2 * g];
      const [x, y] = at(geo, side * stand[0], stand[1]);
      const colour = pickTree(r, colours);
      if (!crest) { plant(set, colour, x, y, rad, dir); continue; }
      const room = (crest(stand[0], (1.2 * rad) / px) - stand[1]) * px;
      // (A fir with too little room for its height is a clump instead.)
      const fir = colour === 'pine' && room / 2.6 > 0.45 * rad;
      const small = Math.min(rad, room / (fir ? 2.6 : 0.76));
      if (small > 0.15 * px) plant(set, fir || colour !== 'pine' ? colour : 'red', x, y, small, dir);
    }
    h += (0.21 + r() * 0.08) * g;
    if (!any && h > 0) break;
  }
}
const treeSet = (colours) => ({ trees: Object.fromEntries(colours.map((c) => [c, ''])), lit: Object.fromEntries(colours.map((c) => [c, ''])) });

// One spur, as seen face-on from REF_Z km off: its inner foot on the floor's edge, its face rising
// outward to its crest, which runs on out past the long wall's crest. Below its foot, outside the floor,
// its apron: the slope between us and it, painted on the spur so that it streams past with it (the
// spurs are clipped to beside the floor, so whatever of the apron lies on the floor is not drawn). side: 1 right, -1 left.
// Returns { ground, trees: { colour: path } }.
export const APRON_KM = 2; // how far below the floor the apron reaches, at the reference
export const OUT_KM = 40; // how far out to the side a spur's crest runs
// (Round five: the apron reaches this far in past the floor's straight edge, so that the floor's own
// wandering edge, the clip, is where the slope ends.)
export const APRON_IN = 0.5;
const apronIn = (h) => (FLOOR_HALF - APRON_IN) * (1 - h / REF_A);
// The mist in the valley: from the floor up to MIST_TOP km, each spur and the long walls fade into the
// warm pale haze towards their feet (the mock's ridges, soft at the foot), more the further off.
export const MIST_TOP = 0.9;
export const MIST_BELOW = 0.6; // (and fading out again below the floor's level, over the slope in front)
export const QUILT_KM = 16; // the crowns out to here, always drawn
// Further out the crowns go on along the slope, in bands from each of these to the next, bigger clumps the further
// out (OUTER_GROW), each drawn only while some of it is on the glass (bandOnGlass). (24 Dec 2026: with the valley
// well off the nose, entering it on Nice → Innsbruck or in the hold, the side window looks far out along the slope
// beside us, past QUILT_KM, and its bare ground stood there as a flat dark red slab with an upright edge.)
export const OUTER_KM = Object.freeze([QUILT_KM, 26, OUT_KM]);
export const OUTER_GROW = Object.freeze([1.5, 2.1]);
// They are always solid, never see-through, and none may start against the sky in one frame. So the bands stay under the
// slope's crest (their tops at it at most: over the slope, in its colour as it arrives, nothing shows of them), and the
// trees that stand over the crest are a set of their own (skyline) painted behind the slope: down behind it as it
// arrives or while we are high, they come up over it as it takes its colours, whole at SKYLINE_COME.
export const SKYLINE_COME = 0.7;
export const SKYLINE_TREES = Object.freeze(['orange', 'pine']);
export const SKYLINE_TOGETHER = 0.25; // (its firs run into the ridge's colour no more than this: the grey-brown of the firs nearer in, never red ones)
export const OUTER_TREES = Object.freeze(['gold', 'orange', 'red', 'pine']); // (two colours fewer to draw: the ones between or close to others)
// How far in from its start a band's crowns may reach (they start a little inside it, under the last ones there, and
// the biggest, low on the apron, are 1.3 and 1.9 km in radius): it is drawn from before its first crown is on the glass.
export const BAND_LEAD_KM = Object.freeze([2.2, 3]);
// Is any of band `i` on the glass? For a slope `z` km off on `side`; shift and zoom, the valley's
// (valleyParams); glass, how far the windows show to the left and right of the middle (px, the left negative).
export const bandOnGlass = (i, side, z, shift, zoom, f, [left, right]) => {
  const x = shift + (zoom * f * side * (OUTER_KM[i] - BAND_LEAD_KM[i])) / z;
  return side > 0 ? x < right : x > left;
};
// ro: the outer bands' own random stream, so that the crowns inside QUILT_KM stay exactly as they were picked.
export function spurShapes(geo, side, r, dir = -1, ro = r) {
  const tip = FLOOR_HALF - 0.08 - r() * 0.2;
  const face = 2.5 + r() * 0.9; // km across, foot to crest
  const top = 1.9 + r() * 0.5;
  const bump = wave(r);
  // (Out past its face it goes on rising, gently, to the mountainside: from high up the slopes beside
  // the valley still stand above us at the edges of the glass.)
  const heightAt = (lat) => {
    if (lat <= tip) return 0;
    if (lat < tip + face) { const u = (lat - tip) / face; return top * (1 - (1 - u) ** 1.8) + 0.06 * bump(lat * 3) * u; }
    return top + 0.09 * Math.min(8, lat - tip - face) + 0.1 * bump(lat * 2.2);
  };
  const pts = [];
  const mistTop = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const lat = tip + ((OUT_KM - tip) * i) / steps;
    pts.push(at(geo, side * lat, heightAt(lat)));
    mistTop.push(at(geo, side * lat, Math.min(MIST_TOP, heightAt(lat))));
  }
  pts.push(at(geo, side * OUT_KM, -APRON_KM), at(geo, side * apronIn(-APRON_KM), -APRON_KM), at(geo, side * (FLOOR_HALF - APRON_IN), 0));
  const ground = poly(pts);
  // The mist over its foot: from the floor (h 0) up to MIST_TOP, under its crest.
  const mist = poly([...mistTop, at(geo, side * OUT_KM, -MIST_BELOW), at(geo, side * tip, -MIST_BELOW)]);
  const set = treeSet(NEAR_TREES);
  const grow = (h) => (h < 0 ? 1 + 0.6 * -h : 1);
  // The crowns: the apron's bigger the nearer (lower) they are, the face's all one size (a face seen
  // square-on is all the one distance off: its size by distance comes from the spur's own scale).
  quilt(geo, side, r, set, NEAR_TREES, {
    h0: -APRON_KM + 0.05,
    lat0: (h) => (h < 0 ? apronIn(h) + 0.05 : tip + 0.05),
    lat1: QUILT_KM,
    heightAt,
    grow,
    dir,
  });
  // The crest as drawn (its points joined up), the lowest of it within `reach` km either side.
  const px = geo.f / REF_Z;
  const drawn = (lat) => { const u = Math.min(steps - 1e-6, Math.max(0, ((lat - tip) * steps) / (OUT_KM - tip))); const k = Math.floor(u); const [a, b] = [k, k + 1].map((q) => heightAt(tip + ((OUT_KM - tip) * q) / steps)); return a + (b - a) * (u - k); };
  const crest = (lat, reach) => Math.min(...[-1, -0.5, 0, 0.5, 1].map((q) => drawn(lat + q * reach))) - 0.02;
  const outer = OUTER_GROW.map((k, i) => {
    const band = treeSet(OUTER_TREES);
    quilt(geo, side, ro, band, OUTER_TREES, { h0: -APRON_KM + 0.05, lat0: () => OUTER_KM[i] - 0.3, lat1: OUTER_KM[i + 1], heightAt, grow: (h) => k * grow(h), dir, crest });
    // (Up to the crest itself: a row of small clumps along it.)
    for (let lat = OUTER_KM[i] - 0.3; lat < OUTER_KM[i + 1]; lat += 0.42 + ro() * 0.12) {
      const rad = 0.3 + ro() * 0.08;
      const [x, y] = at(geo, side * lat, crest(lat, 1.2 * rad) - 0.76 * rad);
      plant(band, pickTree(ro, OUTER_TREES.filter((c) => c !== 'pine')), x, y, rad * px, dir);
    }
    return band;
  });
  // The trees over its crest, one by one along it: bushes, and firs never two in a row (the ones nearer in fall as they
  // may; a row of these stood there as four alike).
  const skyline = { ...treeSet(SKYLINE_TREES), down: 0 };
  let fir = false;
  for (let lat = QUILT_KM + 0.4; lat < OUT_KM - 1; lat += 0.75 + ro() * 0.7) {
    fir = !fir && ro() < 0.55;
    const rad = (fir ? 0.3 + ro() * 0.2 : 0.42 + ro() * 0.25);
    const h = crest(lat, rad) - (fir ? 0.15 + 0.5 * ro() : 0.1 + 0.25 * ro());
    const [x, y] = at(geo, side * lat, h);
    plant(skyline, fir ? 'pine' : 'orange', x, y, rad * px, dir);
    // (How far down it is all behind the slope, px.)
    skyline.down = Math.max(skyline.down, px * (h + (fir ? 2.55 : 0.74) * rad - crest(lat, 1.2 * rad)));
  }
  return { ground, mist, trees: set.trees, lit: set.lit, outer, skyline, tip, top };
}

// One long wall, the valley's side running ahead to the peaks, seen from REF_A km up as if the peaks
// stood REF_Z km off (wallMatrix scales it to where they are): its crest a line from its far end out
// past the window's edge, everything below it the wall (the floor is drawn over the part of it that is
// the floor). In two pieces split along the wall's own cross-section at SPLIT_KM (so the seam is a rib
// down the slope, not a line across the picture): the near piece in the near colours and all five
// crowns, the far one hazy with three. The crowns sampled in equal steps of the log of the distance,
// as many from 1 to 2 km as from 2 to 4: big near, dots far off.
export const SPLIT_KM = 2;
// (wallMatrix is exact on the crest; at a lateral l it moves a point by l/WALL_CREST of its true
// shift with our height, so a foot drawn at most (1 - FLOOR_HALF/WALL_CREST) x 4.7 km = 3.3 km too high:
// built this far below the floor, it stays under it from the floor to the cruise.)
export const FOOT_DEEP_KM = 3.5;
export const CREST_WANDER = 0.6; // km in and out
export const CREST_BUMP = 0.45; // km up and down
export function wallShapes(geo, side, r, dir = -1) {
  const bump = wave(r);
  const bump2 = wave(r);
  // (Round five: bigger, rougher, so that from the cruise its crest is a broken line.)
  const crestH = (z) => WALL_TOP + CREST_BUMP * (0.6 * bump(Math.log(z) * 7) + 0.4 * bump2(Math.log(z) * 19));
  // (Round five: its crest wanders in and out as well, so from the cruise, looking down on it, it is a
  // broken edge and not a ruled wedge; true at the split, where the near and far pieces meet.)
  const ph = r() * 6;
  const wander = (z) => { const L = Math.log(z / SPLIT_KM); return CREST_WANDER * (0.65 * Math.sin(5 * L) + 0.35 * Math.sin(11 * L + ph) - 0.35 * Math.sin(ph)); };
  const crestAt = (z) => at(geo, side * (WALL_CREST + wander(z)), crestH(z), z);
  const far = [];
  const near = [];
  for (let i = 0; i <= 24; i++) far.push(crestAt(REF_Z * (SPLIT_KM / REF_Z) ** (i / 24)));
  for (let i = 0; i <= 40; i++) near.push(crestAt(SPLIT_KM * (0.1 / SPLIT_KM) ** (i / 40)));
  // Its far end, at the valley's end (built at REF_Z: wallMatrix puts it at the peaks' foot).
  const end = [];
  // (Up to its crest as drawn there: no step where they meet.)
  const endCrest = WALL_CREST + wander(REF_Z);
  for (let i = 0; i <= 12; i++) { const u = i / 12; end.push(at(geo, side * (FLOOR_HALF + (endCrest - FLOOR_HALF) * u), (wallSlope(FLOOR_HALF + (WALL_CREST - FLOOR_HALF) * u) * crestH(REF_Z)) / WALL_TOP, REF_Z)); }
  // The wall's cross-section at SPLIT_KM, from its crest down to its foot.
  const rib = [];
  for (let i = 0; i <= 12; i++) { const lat = WALL_CREST - ((WALL_CREST - FLOOR_HALF) * i) / 12; rib.push(at(geo, side * lat, wallSlope(lat), SPLIT_KM)); }
  // Below the foot, the wall runs on under the floor (FOOT_DEEP_KM down, along the floor's edge), so
  // that however wallMatrix leans it the floor, drawn over it, meets it with no gap and no edge.
  const deep = (z) => at(geo, side * FLOOR_HALF, -FOOT_DEEP_KM, z);
  const nearGround = poly([...near, deep(0.1), deep(SPLIT_KM), ...[...rib].reverse()]);
  const farGround = poly([...end, ...far, ...rib, deep(SPLIT_KM), deep(REF_Z)]);
  const trees = (colours, zNear, zFar, n, size, onCrest) => {
    const out = treeSet(colours);
    for (let i = 0; i < n + onCrest; i++) {
      const z = zNear * (zFar / zNear) ** r();
      // Up the slope, foot to crest; the last `onCrest` on the crest itself, a line of crowns against
      // what is beyond (round five tried it for the view from the cruise; none now: it cost too much to
      // draw for what it gave, and the crest's own bumps break the edge).
      const u = i < n ? r() ** 0.8 : 0.97 + 0.03 * r();
      const lat = FLOOR_HALF + 0.08 + (WALL_CREST + wander(z) * u - FLOOR_HALF - 0.08) * u;
      const h = (wallSlope(FLOOR_HALF + 0.08 + (WALL_CREST - FLOOR_HALF - 0.08) * u) * crestH(z)) / WALL_TOP - 0.04; // (the slope follows its crest's rise and fall)
      if (h < 0.02) continue;
      const [x, y] = at(geo, side * lat, h, z);
      const rad = (size * (0.6 + r() * 0.9) * geo.f) / z;
      if (rad < 0.6) continue; // too small to be a crown: the ground's own colour carries it
      plant(out, pickTree(r, colours), x, y, rad, dir);
    }
    return out;
  };
  return {
    lateral: side * WALL_CREST,
    near: { ground: nearGround, ...trees(NEAR_TREES, 0.1, SPLIT_KM, 520, 0.2, 0) },
    far: { ground: farGround, ...trees(FAR_TREES, SPLIT_KM, REF_Z, 300, 0.13, 0) },
  };
}

// The country round the valley, seen from high: three bands of ridges far off (COUNTRY_KM from us,
// always: a range that far barely moves as we fly), each hazier than the one in front, filled down
// past the bottom of the glass. From low down they show only as the far ridges over the valley's end.
export const COUNTRY_KM = Object.freeze([70, 36, 18]);
export function countryShapes(geo, r) {
  return COUNTRY_KM.map((z, i) => {
    const bump = wave(r);
    const bump2 = wave(r);
    const pts = [];
    const steps = 90;
    for (let k = 0; k <= steps; k++) {
      const x = -3000 + (7600 * k) / steps;
      const lat = ((x - geo.cx) * z) / geo.f;
      const h = 1.5 + 0.25 * i + 0.55 * bump(lat / (6 + 3 * i)) + 0.3 * bump2(lat / 2.2);
      pts.push([x, geo.horizon + (geo.f * (REF_A - h)) / z]);
    }
    pts.push([4600, geo.horizon + 4000], [-3000, geo.horizon + 4000]);
    return { d: poly(pts), z };
  });
}

// The range at the valley's end, seen from REF_Z km off: a wide wall of snowy peaks above blue-grey
// rock, each a face lit by the low sun and a face in shade, the snow down to about half their height
// (Remy's pick: snow on the peaks only), its lower edge in tongues down the gullies. Lit from the left
// (the sun low ahead and to the left: an afternoon, flying west up the valley), or the right when `sun`
// is 'right'. In front of their feet, a ridge of blue foothills closing the valley's end.
export const PEAKS = Object.freeze([
  // [lateral, height, half-width] in km, all at the valley's end
  [-3.6, 7.0, 4.6],
  [6.2, 7.6, 4.2],
  [1.4, 6.1, 3.0],
  [-8.8, 5.8, 3.6],
  [-12.6, 6.4, 3.4],
  [11, 6.3, 3.4],
  [15.2, 5.4, 3.8],
  [-18, 5.0, 4.4],
  [20, 4.6, 4.4],
  [-0.8, 5.2, 2.4],
]);
export const PEAK_SCALE = 1; // (round three: the range looms, as the mock's does)
export const PEAK_WIDE = 1.45;
export const SNOW_LINE = 0.47; // the snow from this share of each peak's height up
// A rough line from a to b (lateral, height in km): its midpoints displaced `depth` times, each time by
// less (a natural ridgeline, not a ruled one).
export function ridgeline(a, b, depth, rough, r) {
  let pts = [a, b];
  let k = rough;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      next.push([(p[0] + q[0]) / 2 + (r() - 0.5) * k * len * 0.3, (p[1] + q[1]) / 2 + (r() - 0.5) * k * len], q);
    }
    pts = next;
    k *= 0.6;
  }
  return pts;
}
export function massifShapes(geo, sun = 'left', r) {
  const keys = ['rock', 'rockShade', 'snow', 'snowShade'];
  const polys = Object.fromEntries(keys.map((k) => [k, []]));
  const lit = sun === 'right' ? 1 : -1; // the lit face's side of the apex
  // The foothills in front of the peaks' feet, closing the valley's end: from any height the walls end
  // against them and not against open country.
  // (The range's own body behind them, so the peaks rise from one massif; its ends far out, sloping down.)
  const range = [[-60, -0.4]];
  const ph = r() * 6;
  for (let i = 0; i <= 60; i++) { const lat = -60 + (120 * i) / 60; const fall = smooth((Math.abs(lat) - 22) / 30); range.push([lat, (3.1 + 0.45 * Math.sin(lat * 0.55 + ph) + 0.2 * Math.sin(lat * 1.7)) * (1 - fall) - 0.4 * fall]); }
  range.push([60, -0.4]);
  // (Drawn lowest first, so the bigger peak is in front of its neighbours.)
  for (const [lat, h0, w0] of [...PEAKS].sort((a, b) => a[1] - b[1])) {
    const height = h0 * PEAK_SCALE;
    const half = w0 * PEAK_WIDE; // (broad massifs, not cones)
    const apex = [lat + (r() - 0.5) * half * 0.5, height]; // (off its middle: no two peaks alike)
    const left = [lat - half, -0.4];
    const right = [lat + half, -0.4];
    // A shoulder on each flank (a lesser summit), so a peak is not a plain triangle.
    const sl = [lat - half * (0.42 + r() * 0.15), height * (0.62 + r() * 0.12)];
    const sr = [lat + half * (0.42 + r() * 0.15), height * (0.58 + r() * 0.12)];
    const sl2 = [lat - half * (0.75 + r() * 0.1), height * (0.4 + r() * 0.08)];
    const sr2 = [lat + half * (0.75 + r() * 0.1), height * (0.38 + r() * 0.08)];
    // (Round four: natural ridgelines, each span between them broken into a rough line.)
    const outline = [left];
    for (const [a, b] of [[left, sl2], [sl2, sl], [sl, apex], [apex, sr], [sr, sr2], [sr2, right]]) outline.push(...ridgeline(a, b, 3, 0.35, r).slice(1));
    polys.rock.push(outline);
    // The face in shade: from the apex down a crooked spine to the foot, everything on the side away from
    // the sun (its edge a rib down the face, not a straight line).
    const ai0 = outline.indexOf(apex);
    const spine = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; spine.push(i === 0 ? apex : [apex[0] - lit * half * (0.04 + 0.3 * t) + (r() - 0.5) * half * 0.14 * t, height * (1 - t) - 0.4 * t]); }
    polys.rockShade.push(lit < 0 ? [...outline.slice(ai0), ...[...spine].reverse()] : [...outline.slice(0, ai0 + 1), ...spine.slice(1)]);
    // The snow: the outline above the snow line, its lower edge in tongues down the gullies.
    const snowH = height * (SNOW_LINE + (r() - 0.5) * 0.12);
    const cut = (pts) => {
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        if (a[1] >= snowH) out.push(a);
        if ((a[1] - snowH) * (b[1] - snowH) < 0) { const t = (snowH - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, snowH]); }
      }
      if (pts.at(-1)[1] >= snowH) out.push(pts.at(-1));
      return out;
    };
    const cap = cut(outline);
    const lE = cap[0];
    const rE = cap.at(-1);
    const teeth = [];
    const n = 9;
    for (let i = 1; i < n; i++) teeth.push([rE[0] + ((lE[0] - rE[0]) * (i + (r() - 0.5) * 0.6)) / n, snowH + (i % 2 ? -0.2 - r() * 0.8 : 0.05 + r() * 0.25)]);
    polys.snow.push([...cap, ...teeth]);
    // The snow in shade: the cap's side away from the sun, from the apex down to the spine.
    const ai = cap.indexOf(apex);
    const spineUp = spine.filter(([, hh]) => hh >= snowH).reverse();
    polys.snowShade.push(lit < 0 ? [...cap.slice(ai), ...teeth.slice(0, 3), ...spineUp] : [...cap.slice(0, ai + 1), ...spineUp.reverse(), ...teeth.slice(5)]);
  }
  const out = Object.fromEntries(keys.map((k) => [k, polys[k].map((pts) => poly(pts.map(([x, h]) => at(geo, x, h)))).join('')]));
  out.range = poly(range.map(([x, h]) => at(geo, x, h)));
  return out;
}

// The ridges across the valley's end, in front of the range (the mock's blue ridges overlapping behind
// each other, each paler): cards at RIDGES_KM, furthest first, each coming in from one side, the sides
// taking turns, its end coming down past the valley's middle (so they interlock and the floor winds
// on behind them), their crests rough with pines. `side`: where each comes in from (-1 left, 1 right).
export const RIDGES_KM = Object.freeze([HEAD_KM - 0.6, HEAD_KM - 1.6, HEAD_KM - 2.6, HEAD_KM - 3.6, HEAD_KM - 4.6, HEAD_KM - 5.6, HEAD_KM - 6.6]);
// Each fades from its own colour at its crest into the warm pale haze at its foot (its fade's ends: the
// height of its crest and the floor, at the reference).
export function ridgeShapes(geo, r) {
  return RIDGES_KM.map((km, i) => {
    const side = i % 2 ? 1 : -1;
    const top = 2.5 - 0.1 * i + r() * 0.3;
    const reach = 0.3 + r() * 0.7; // how far past the middle its end comes down
    const ph = r() * 6;
    const pts = [[-side * reach, -0.3], [-side * reach, 0]];
    for (let u = 0.12; u < 26; u += 0.15) {
      const lat = -side * reach + side * u;
      const w = clamp01(u / (3.5 + r() * 0.05));
      // (Its outer end far out falling away, so from high it has no square end.)
      let h = (top * (1 - (1 - w) ** 1.6) + 0.22 * Math.sin(u * 0.7 + ph) * w) * (1 - smooth((u - 15) / 9)) - 0.3 * smooth((u - 22) / 4);
      // (A pine's spike every few steps on the crest.)
      if (r() < 0.45) h += 0.07 + r() * 0.07;
      pts.push([lat, h]);
    }
    pts.push([-side * reach + side * 26, -0.3]);
    return { km, side, d: poly(pts.map(([x, h]) => at(geo, x, h))), y1: R1(at(geo, 0, top)[1]), y2: R1(at(geo, 0, 0)[1]) };
  });
}

// The floor, from REF_A km up: a patchwork of fields in greens and yellows between hedges and wood
// lines (the meadow under them is the hedges' colour), and a river winding through it, all running from
// right under us to the range's foot at the valley's end. The fields in rows as deep as they are far
// (so they look as deep near as far), each row cut into fields of its own widths.
export const FIELDS = Object.freeze(['fieldGreen', 'fieldYellow', 'fieldOlive']);
export const RIVER_KM = 0.13; // its width
export const riverHalf = (z) => (RIVER_KM * (1 + 0.9 * smooth(z / 3))) / 2; // (a little wider far off, so it never breaks into pieces there)
export const RIVER_LAT = -1; // its general line, km right (negative: left of the runway)
export const riverAt = (z, base = RIVER_LAT) => { const a = 0.3 + 0.45 * smooth(z / 1.5); const ph = 2.6 * z + 0.9 * z * z; return base + a * Math.sin(ph + 0.6) + 0.22 * a * Math.sin(2.4 * ph + 2); }; // its middle, km right: S-bends, wider further on (clear of the runway near)
// Everything but the floor, at the reference (floorMatrix moves it with the floor): the sky above the
// horizon and the ground beside the floor's edges. The slopes in front (v.front) are clipped to it, so
// their aprons never paint over the floor, however high we are.
// (Round five: along the floor's own wandering edges, so the slopes in front end against it in bays
// and tongues, not on a straight line. `left`, `right`: its edges' points, near to far.)
export function besideFloorShape(geo, left, right) {
  const T = 6000;
  const e = FLOOR_HALF + 0.6;
  const B = 40000;
  const at0 = (lat) => [geo.cx + lat * T, geo.horizon + REF_A * T];
  // (Its edges from a little way off: their nearest points lie far outside the box, which would cross it.)
  const off = (pts) => pts.filter(([x, y]) => y < geo.horizon + REF_A * T * 0.5 && Math.abs(x - geo.cx) < B * 0.5);
  return poly([[geo.cx, geo.horizon], ...off(right).reverse(), at0(e), [geo.cx + B, geo.horizon + REF_A * T], [geo.cx + B, geo.horizon - B], [geo.cx - B, geo.horizon - B], [geo.cx - B, geo.horizon + REF_A * T], at0(-e), ...off(left)]);
}
// The floor's edges (round five: a meadow, not a board): each side wanders in and out in bays and
// tongues, and over its far part the floor narrows and swings towards the river's line, so that it
// winds out of sight behind the ridges instead of ending on a line. [left, right] in km at z.
export const FLOOR_TAPER_FROM = 0.62; // of the way to its far end: where it starts to narrow
export function floorEdges(r, base = RIVER_LAT) {
  const wl = wave(r);
  const wr = wave(r);
  return (z) => {
    const t = smooth((z / REF_Z - FLOOR_TAPER_FROM) / (1 - FLOOR_TAPER_FROM));
    const c = riverAt(z, base) * t;
    const w = (FLOOR_HALF + 0.05) * (1 - 0.62 * t);
    const lz = Math.log(z) * 3.2;
    // (Only ever inwards: the river and the runway stay on it.)
    const k = 0.14 * (1 - 0.6 * t);
    const e = FLOOR_HALF + 0.05;
    // (Never inside the river's banks, nor the runway's strip near: they stay on it.)
    const rv = riverAt(z, base);
    const bw = riverHalf(z) + 0.08;
    const strip = z < 1.5 ? 0.6 : -e;
    return [Math.min(Math.max(-e, c - w) + k * (1 + wl(lz)), rv - bw, -strip), Math.max(Math.min(e, c + w) - k * (1 + wr(lz)), rv + bw, strip)];
  };
}
export function floorShapes(geo, r, base = RIVER_LAT) {
  const zNear = 0.02;
  const zFar = REF_Z; // its far end, at the range's foot (floorMatrix puts it there)
  const half = FLOOR_HALF + 0.05;
  const edges = floorEdges(r, base);
  const zs = [];
  for (let i = 0; i <= 120; i++) zs.push(zNear * (zFar / zNear) ** (i / 120));
  const left = zs.map((z) => at(geo, edges(z)[0], 0, z));
  const right = zs.map((z) => at(geo, edges(z)[1], 0, z));
  const meadow = poly([...left, ...[...right].reverse()]);
  const fields = Object.fromEntries(FIELDS.map((k) => [k, '']));
  for (let z = 0.06; z < zFar; ) {
    const dz = z * (0.08 + r() * 0.1);
    const z2 = Math.min(zFar, z + dz);
    const gap = dz * 0.08;
    const zf2 = Math.min(zFar, z2 + dz);
    // (Each row within the floor's edges at both its ends.)
    const lo = Math.max(edges(z)[0], edges(zf2)[0]);
    const hi = Math.min(edges(z)[1], edges(zf2)[1]);
    for (let lat = lo + r() * 0.2; lat < hi - 0.12; ) {
      const w = 0.14 + r() * 0.26;
      const l2 = Math.min(hi, lat + w);
      if (r() < 0.88) {
        const k = FIELDS[Math.floor(r() * FIELDS.length)];
        const gl = 0.025;
        // (Skewed, each its own shape: a patchwork, not a grid.)
        const sa = (r() - 0.5) * 0.45 * (l2 - lat > 0.3 ? 1 : 0.4);
        const sb = (r() - 0.5) * 0.45 * (l2 - lat > 0.3 ? 1 : 0.4);
        const zf = r() < 0.25 ? zf2 : z2; // (some two rows deep)
        const cl = (x) => Math.min(hi - gl, Math.max(lo + gl, x));
        fields[k] += poly([at(geo, cl(lat + gl + sa), 0, zf - gap), at(geo, cl(l2 - gl + sb), 0, zf - gap), at(geo, l2 - gl, 0, z + gap), at(geo, lat + gl, 0, z + gap)]);
      }
      lat = l2;
    }
    z = z2;
  }
  // The woods coming down onto the floor along its edges, in tongues under the crowns (the dark
  // between them).
  let woods = '';
  for (const [j, side] of [-1, 1].entries()) {
    const pts = [];
    const ph = r() * 6;
    for (const z of zs) {
      const reach = Math.max(0, 0.08 + 0.3 * Math.sin(Math.log(z) * 5.5 + ph + side) + 0.15 * Math.sin(Math.log(z) * 13 + ph * 2));
      pts.push(at(geo, edges(z)[j] - side * reach, 0, z));
    }
    woods += poly([...pts, at(geo, side * (half + 0.6), 0, zFar), at(geo, side * (half + 0.6), 0, zNear)]);
  }
  // The crowns along its edges: the slopes' tree masses spilling onto the floor, over its edges, so
  // no edge is a line (from the slopes beside it to its far end, where they close over it). Upright
  // crowns, sized as seen from REF_A km up (floorMatrix squashes them a little as we come down, when
  // they are far off to the sides anyway).
  const edgeSet = treeSet(NEAR_TREES);
  const px = geo.f;
  for (const [j, side] of [-1, 1].entries()) {
    for (let i = 0; i < 110; i++) {
      const z = 0.35 * (zFar / 0.35) ** ((i + r()) / 110);
      const lat = edges(z)[j] + side * (0.08 - r() * 0.2);
      const rad = ((0.16 + r() * 0.12) * px) / z;
      const [x, y] = at(geo, lat, 0, z);
      plant(edgeSet, pickTree(r, EDGE_TREES), x, y, rad, side < 0 ? 1 : -1);
    }
  }
  // A few copses out on the floor, between the fields.
  for (let i = 0; i < 14; i++) {
    const z = 0.6 * (zFar * 0.7 / 0.6) ** r();
    const [lo, hi] = edges(z);
    const lat0 = lo + (hi - lo) * (0.15 + 0.7 * r());
    if (Math.abs(lat0 - riverAt(z, base)) < 0.2 || Math.abs(lat0) < 0.35) continue; // (off the river and the runway)
    for (let k = 0; k < 3; k++) {
      const zz = z * (1 + (r() - 0.5) * 0.06);
      const [x, y] = at(geo, lat0 + (r() - 0.5) * 0.15, 0, zz);
      plant(edgeSet, pickTree(r, EDGE_TREES), x, y, ((0.05 + r() * 0.04) * px) / zz, -1);
    }
  }
  // The river, a ribbon winding left of the runway.
  const rz = [];
  for (let i = 0; i <= 360; i++) rz.push(zNear * (zFar / zNear) ** (i / 360)); // (finely: its bends far off are tight)
  // (A little wider far off, so it never breaks into pieces there.)
  const bank = (sideK) => rz.map((z) => at(geo, riverAt(z, base) + sideK * riverHalf(z), 0, z));
  const river = poly([...bank(-1), ...bank(1).reverse()]);
  // The light across it: its fade's ends either side of the floor a km and a half off (nearer, the
  // floor is wider than that and the ends hold; further, narrower).
  const zMid = 2.5;
  const lightX1 = R1(at(geo, -half, 0, zMid)[0]);
  const lightX2 = R1(at(geo, half, 0, zMid)[0]);
  // The haze over its far part (its fade: strongest at the range's foot, gone half way to us).
  return { meadow, fields, river, woods, edgeTrees: edgeSet.trees, edgeLit: edgeSet.lit, lightX1, lightX2, beside: besideFloorShape(geo, left, right), mistY1: R1(at(geo, 0, 0, zFar)[1]), mistY2: R1(at(geo, 0, 0, zFar * 0.45)[1]) };
}

// The village, as a card at TOWN_KM: white houses with red roofs clustered by the river, and one church
// with its tower and spire in their midst (Remy's pick), each house at its own distance and side so the
// cluster has depth. Drawn TOWN_SIZE times life size, as the mock does: at life size a house a few
// kilometres off is two pixels, and the village would not be there at all.
export const TOWN_SIZE = 14;
export function townShapes(geo, houses, r, townLat = TOWN_LAT) {
  let walls = '';
  const roofs = ['', ''];
  const box = (x, y, k, w, hgt, roofH, roofOver = 1.15, roof = 0) => {
    const hw = (w * k) / 2;
    walls += `M${R2(x - hw)} ${R2(y)}V${R2(y - hgt * k)}H${R2(x + hw)}V${R2(y)}Z`;
    roofs[roof] += `M${R2(x - hw * roofOver)} ${R2(y - hgt * k)}L${R2(x)} ${R2(y - (hgt + roofH) * k)}L${R2(x + hw * roofOver)} ${R2(y - hgt * k)}Z`;
  };
  const place = (lat, dz) => { const z = REF_Z + dz; const [x, y] = at(geo, lat, 0, z); return [x, y, (TOWN_SIZE * geo.f) / z / 1000]; };
  // Far to near, so the nearer houses stand in front.
  const spots = [];
  for (let i = 0; i < houses; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    spots.push([townLat + Math.cos(a) * d * 0.55, Math.sin(a) * d * 0.6, r() < 0.5 ? 0 : 1]);
  }
  const church = [townLat, 0.05];
  for (const [lat, dz, roof] of spots.filter((s) => s[1] > church[1]).sort((a, b) => b[1] - a[1])) {
    const [x, y, k] = place(lat, dz);
    box(x, y, k, 12 + r() * 10, 6 + r() * 4, 5 + r() * 3, 1.15, roof);
  }
  // The church: its nave, and its tower beside it with a tall spire.
  const [x, y, k] = place(...church);
  box(x, y, k, 24, 11, 7);
  box(x + 14 * k, y, k, 7, 30, 20, 1.3, 1);
  for (const [lat, dz, roof] of spots.filter((s) => s[1] <= church[1]).sort((a, b) => b[1] - a[1])) {
    const [hx, hy, hk] = place(lat, dz);
    box(hx, hy, hk, 12 + r() * 10, 6 + r() * 4, 5 + r() * 3, 1.15, roof);
  }
  return { walls, roofs };
}

// A placed valley's river past its town (placeOf: river.town, [km along, km right] from the landing
// threshold), a ribbon on the village's card (the card at the town's distance: drawn by the card's
// own transform, not the village's, which comes down towards life size as it passes under us). null
// without one.
export function townRiverShape(geo, pl) {
  if (!pl.townRiver) return null;
  const pts = pl.townRiver.map(([km, lat]) => [lat, REF_Z + km - pl.townKm]);
  const side = (k) => pts.map(([lat, z], i) => {
    const [la, za] = pts[Math.max(0, i - 1)];
    const [lb, zb] = pts[Math.min(pts.length - 1, i + 1)];
    // (Its banks either side of its line, across its course; narrowing to nothing at its two ends, so it
    // comes out of the floor and goes back into it, no blunt end.)
    const w = (RIVER_KM * Math.min(1, i / 2, (pts.length - 1 - i) / 2)) / (Math.hypot(lb - la, zb - za) || 1) / 2;
    return at(geo, lat + k * w * (zb - za), 0, z - k * w * (lb - la));
  });
  return poly([...side(-1), ...side(1).reverse()]);
}

// The sky round the valley (far off and always as far: they only swing with the valley): the low sun's
// glow on its side of the horizon, a few long pale clouds lit warm, and long shafts of its light slanting
// down across the distance. Flat fills, each glow and shaft a little of its colour (fill-opacity), as
// the game's afterglow is (src/windscreen-art.js).
// The glow: soft ellipses round the sun low off the left of the glass, each a little of the sun's light.
// The sky: soft blue overhead to peach at the horizon (its fade's stops: offset, colour).
export const SKY_STOPS = Object.freeze([[0, '#6A8ACB'], [0.5, '#96AEDA'], [0.78, '#EDCDB4'], [1, '#FCD8A4']]);
// The low sun's glow round its place low off the left of the glass (radial: offset, colour, opacity), and
// its veil over the left of the picture, in front of the slopes (Remy's first priority: "Golden haze and
// glow").
export const GLOW_STOPS = Object.freeze([[0, '#FFF8E0', 1], [0.1, '#FFEDB8', 0.95], [0.35, '#FFD894', 0.62], [0.7, '#FBC488', 0.24], [1, '#F6B888', 0]]);
export const VEIL_STOPS = Object.freeze([[0, '#FFE0A0', 0.28], [0.45, '#FFCA84', 0.1], [1, '#FFC080', 0]]);
// The sky as the valley paints it, y px down the picture (its horizon at `horizon`), for a scenery whose light warms
// to it (light.valleySky): the flight's own sky then is this one before the valley is in sight, and whichever way
// the nose points on its airfield, where the valley itself may be out of the picture.
const SKY_TOP = 140;
const hexMix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
export function valleySkyAt(y, horizon) {
  const u = clamp01((y - SKY_TOP) / (horizon - SKY_TOP));
  const i = Math.max(1, SKY_STOPS.findIndex(([at]) => at >= u));
  const [[a, from], [b, to]] = [SKY_STOPS[i - 1], SKY_STOPS[i]];
  return hexMix(from, to, (u - a) / (b - a));
}
// How far the sky has warmed to it (0 to 1) at a light (its place between the colour sets): from none at `from` to
// all of it at `to`. (The light's place goes as the square of the time out of the high afternoon, so its root is even.)
export const valleySkyAmount = ([from, to], tod) => smooth(Math.sqrt(clamp01((tod - from) / (to - from))));
export const SHAFT_OPACITY = 0.24;
export const EDGE_HAZE_KM = 3;
export const SPUR_STREAM = 7; // (which of the place's slopes: picked on the stills, round five)
export const FLOOR_LIGHT_STOPS = Object.freeze([[0, '#FFD27A', 0.5], [0.45, '#FFD27A', 0.1], [0.65, '#5A6A8A', 0], [1, '#5A6A8A', 0.3]]);
export function skyShapes(geo, sun = 'left', r) {
  const dir = sun === 'right' ? -1 : 1; // from the sun's side across
  const sunX = geo.cx - dir * 620;
  const ellipse = (x, y, rx, ry) => `M${R1(x - rx)} ${R1(y)}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
  const sunAt = [geo.cx - dir * 210, geo.horizon - 50]; // (in the postcard view: above the left slopes, in the main window)
  const glow = ellipse(sunAt[0], sunAt[1], 1100, 460);
  const veil = ellipse(sunX, geo.horizon - 20, 1000, 420);
  // The sky above the horizon, peach low down to soft blue overhead (a little below the horizon too:
  // the far ground covers it).
  const wash = `M-2000 -3000H3600V${geo.horizon + 40}H-2000Z`;
  // The clouds: long lenses with a lumpy top, their undersides a shade darker.
  let lit = '';
  let under = '';
  for (const [x0, y, w] of [[300, 200, 420], [900, 172, 520], [1230, 212, 340], [560, 236, 200]]) {
    const x = geo.cx + (x0 - geo.cx) * dir;
    const t = 9 + r() * 6;
    // Lumps of their own widths, biggest near the middle, the ends drawn out thin.
    const n = 3 + Math.floor(r() * 3);
    const ws = Array.from({ length: n }, () => 0.5 + r());
    const sum = ws.reduce((a, b) => a + b, 0);
    let d = `M${R1(x - w / 2)} ${R1(y)}`;
    ws.forEach((wi, i) => {
      const bw = (w * wi) / sum;
      const mid = 1 - Math.abs((i + 0.5) / n - 0.5) * 1.4;
      d += `q${R1(bw / 2)} ${R1(-(t * (0.5 + r() * 0.6) * (0.4 + mid)))} ${R1(bw)} 0`;
    });
    lit += `${d}q${R1(-w / 2)} ${R1(t * 0.5)} ${R1(-w)} 0Z`;
    under += `M${R1(x - w * 0.36)} ${R1(y + 0.5)}h${R1(w * 0.72)}q${R1(-w * 0.36)} ${R1(t * 0.45)} ${R1(-w * 0.72)} 0Z`;
  }
  // The shafts: thin wedges from the sun, off the glass on its side, fanning down across the distance.
  const from = [sunAt[0] - dir * 60, sunAt[1] - 160]; // (from the sky above it, never from a hillside)
  let shafts = '';
  for (const [a, b] of [[-520, -440], [-360, -250], [-170, -120], [-40, 60], [140, 190]]) {
    const xa = geo.cx + dir * a;
    const xb = geo.cx + dir * b;
    shafts += poly([from, [xa, geo.horizon + 240], [xb, geo.horizon + 240]]);
  }
  return { glow, veil, wash, lit, under, shafts, skyY1: SKY_TOP, skyY2: geo.horizon, shaftY1: from[1], shaftY2: geo.horizon + 240, shaftX1: from[0] };
}

// Every shape, built once. cfg: the scenery's `valley` ({ seed, sun, houses }); geo: { cx, horizon, f }.
export function valleyShapes(cfg, geo) {
  const r = seeded(cfg.seed);
  const sides = [-1, 1];
  const dir = cfg.sun === 'right' ? 1 : -1; // the crowns' lit side
  return {
    sky: skyShapes(geo, cfg.sun, r),
    country: countryShapes(geo, r),
    massif: massifShapes(geo, cfg.sun, r),
    ridges: ridgeShapes(geo, r),
    walls: sides.map((s) => wallShapes(geo, s, r, dir)),
    // (The floor its own stream, so its fields and crowns can change without moving anything else's.)
    floor: floorShapes(geo, seeded(cfg.seed * 31 + 1001), placeOf(cfg).riverLat),
    town: townShapes(geo, cfg.houses ?? 14, r, placeOf(cfg).townLat),
    townRiver: townRiverShape(geo, placeOf(cfg)),
    // SPURS a side, slot 0 to SPURS - 1, left then right.
    // (Their own stream too, so a change elsewhere does not redraw the slopes beside us.)
    spurs: ((rs, ro) => sides.map((s) => Array.from({ length: SPURS }, () => spurShapes(geo, s, rs, dir, ro))))(seeded(cfg.seed * 17 + SPUR_STREAM), seeded(cfg.seed * 23 + SPUR_STREAM)),
  };
}

// --- The art, built once ----------------------------------------------------------------------------
// Painted far to near: the sky's wash, glow and clouds, the country round the valley (seen from high),
// the range, the long walls, then the floor over their feet (it is exact, so it trims the walls to the
// floor's edge), its fields and river, the ridges across the valley's end and the sun's shafts. The
// spurs are in a group of their own (v.front) that src/windscreen-art.js puts over the airfield's
// grass, clipped to beside the floor (the same exact transform as the floor), so the slopes stand in
// front of the grass beyond the floor's edges and never paint over the floor; the village (v.town) is
// over the grass as well. `parent`: the windscreen's world, where src/icefjord.js goes.
const MASSIF_KEYS = Object.freeze(['rock', 'rockShade', 'snow', 'snowShade']);
const pathsOf = (make, g, trees, colours) => Object.fromEntries(colours.map((c) => [c, make('path', { d: trees[c] || 'M0 0' }, g)]));
// Crowns of each colour, then their lit sides over them (the bodies first, so a lit side is never
// covered by its own crown).
const crownsOf = (make, g, part, colours) => ({ trees: pathsOf(make, g, part.trees, colours), lit: pathsOf(make, g, part.lit, colours) });
let clipCount = 0;
let fadeCount = 0;
// A fade (a gradient), built once: its stops are what a frame recolours. kind: 'linearGradient' or
// 'radialGradient'; stops [offset, colour, opacity].
const fade = (make, defs, kind, attrs, stops) => {
  const id = `valley-fade-${(fadeCount += 1)}`;
  const node = make(kind, { id, ...attrs }, defs);
  return { url: `url(#${id})`, stops: stops.map(([offset, colour, opacity = 1]) => make('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, node)) };
};
// A vertical fade in the user space of what it fills (so it moves with that piece's own transform).
const down = (y1, y2) => ({ gradientUnits: 'userSpaceOnUse', x1: 0, y1, x2: 0, y2 });
export function valleyArt(make, n, parent, cfg, geo, skyLayer = null) {
  const s = valleyShapes(cfg, geo);
  const pl = placeOf(cfg);
  const v = { shapes: s, sun: cfg.sun === 'right' ? 'right' : 'left', townKm: pl.townKm, townLat: pl.townLat, placed: pl.placed };
  const C = VALLEY_COLOURS;
  const defs = make('defs', {}, parent);
  v.g = make('g', { display: 'none' }, parent);
  // The sky, peach low down to soft blue overhead, the low sun's glow and the clouds (their colours
  // fixed: the preview holds one afternoon).
  const sky = fade(make, defs, 'linearGradient', down(s.sky.skyY1, s.sky.skyY2), SKY_STOPS);
  // (Placed, wide enough to cover the glass whichever way we have turned from the valley's line on the airfield.)
  const wash = pl.placed ? `M-4000 -3000H6000V${geo.horizon + 40}H-4000Z` : s.sky.wash;
  v.wash = make('path', { d: wash, fill: sky.url }, v.g);
  // (The same sky under everything, for a light that warms to it: valleySkyAt. In the sky's own layer.)
  if (skyLayer) v.sky = make('path', { d: wash, fill: sky.url, display: 'none' }, skyLayer);
  v.glow = make('path', { d: s.sky.glow, fill: fade(make, defs, 'radialGradient', {}, GLOW_STOPS).url }, v.g);
  const roundId = `valley-round-${(clipCount += 1)}`;
  v.cloudsG = make('g', pl.placed ? { id: `${roundId}-clouds` } : {}, v.g);
  v.clouds = [make('path', { d: s.sky.lit, fill: C.cloud }, v.cloudsG), make('path', { d: s.sky.under, fill: C.cloudShade }, v.cloudsG)];
  v.cloudsRound = pl.placed ? make('use', { href: `#${roundId}-clouds`, display: 'none' }, v.g) : null;
  v.countryG = make('g', {}, v.g);
  v.country = s.country.map((band) => ({ z: band.z, node: make('path', { d: band.d }, v.countryG) }));
  // (The range, and further down its ridges, each in a group that on the airfield is cut to its half of the round, and
  // is used again for the rest of it, v.round: roundPieces. At most two more are ever on the glass.)
  const perDeg = (geo.f * Math.PI) / 180;
  v.roundClip = `url(#${roundId})`;
  // (Half a px over at both ends, so no hairline of sky shows where two pieces meet.)
  if (pl.placed) make('rect', { x: R1(geo.cx + ROUND_DEG[0] * perDeg - 0.5), y: -3000, width: R1((ROUND_DEG[1] - ROUND_DEG[0]) * perDeg + 1), height: 6000 }, make('clipPath', { id: roundId }, parent));
  v.rangeG = make('g', pl.placed ? { id: `${roundId}-range` } : {}, v.g);
  v.massifG = make('g', {}, v.rangeG);
  v.round = pl.placed ? [0, 1].map(() => { const g = make('g', { display: 'none' }, v.g); for (const part of ['range', 'ridges']) make('use', { href: `#${roundId}-${part}` }, g); return g; }) : [];
  v.rangeFade = fade(make, defs, 'linearGradient', down(R1(geo.horizon + (geo.f * (REF_A - 3.1)) / REF_Z), R1(geo.horizon + (geo.f * (REF_A + 0.4)) / REF_Z)), [[0, C.blue], [1, C.mist]]);
  v.range = make('path', { d: s.massif.range, fill: v.rangeFade.url }, v.massifG);
  v.massif = Object.fromEntries(MASSIF_KEYS.map((k) => [k, make('path', { d: s.massif[k] }, v.massifG)]));
  v.walls = s.walls.map((w) => {
    const g = make('g', {}, v.g);
    const piece = (part, colours) => ({ ground: make('path', { d: part.ground }, g), ...crownsOf(make, g, part, colours) });
    return { g, lateral: w.lateral, far: piece(w.far, FAR_TREES), near: piece(w.near, NEAR_TREES) };
  });
  // The floor before the spurs: they stand on it, their aprons coming down over its edges. The haze
  // over its far part last.
  v.floorG = make('g', {}, v.g);
  v.meadow = make('path', { d: s.floor.meadow }, v.floorG);
  v.fields = Object.fromEntries(FIELDS.map((k) => [k, make('path', { d: s.floor.fields[k] || 'M0 0' }, v.floorG)]));
  v.woods = make('path', { d: s.floor.woods }, v.floorG);
  // The low sun's light across it from its side, the far slopes' shade on the other (fixed colours).
  const sunL = v.sun === 'left';
  v.floorLight = make('path', { d: s.floor.meadow, fill: fade(make, defs, 'linearGradient', { gradientUnits: 'userSpaceOnUse', x1: s.floor.lightX1, y1: 0, x2: s.floor.lightX2, y2: 0 }, sunL ? FLOOR_LIGHT_STOPS : [...FLOOR_LIGHT_STOPS].reverse().map(([o, c, a]) => [R2(1 - o), c, a])).url }, v.floorG);
  v.river = make('path', { d: s.floor.river }, v.floorG); // (over the light: it keeps its blue)
  v.edge = crownsOf(make, v.floorG, { trees: s.floor.edgeTrees, lit: s.floor.edgeLit }, NEAR_TREES);
  v.floorMist = fade(make, defs, 'linearGradient', down(s.floor.mistY1, s.floor.mistY2), [[0, C.mist, FLOOR_MIST], [1, C.mist, 0]]);
  make('path', { d: s.floor.meadow, fill: v.floorMist.url }, v.floorG);
  // The ridges across the valley's end, on the floor's far part, each fading into the haze at its foot.
  v.ridgesG = make('g', pl.placed ? { id: `${roundId}-ridges` } : {}, v.g);
  v.ridges = s.ridges.map((rg) => {
    // (Round five: its foot dissolving into the haze over the floor, not standing on it in a line.)
    const f = fade(make, defs, 'linearGradient', down(rg.y1, rg.y2), [[0, C.blue, 1], [0.62, C.mist, 1], [1, C.mist, 0]]);
    return { km: rg.km, side: rg.side, fade: f, node: make('path', { d: rg.d, fill: f.url }, v.ridgesG) };
  });
  // The spurs, in a group of their own in front (v.front: src/windscreen-art.js puts it over the
  // airfield's grass, which the slopes beside the floor stand in front of), each side in a group of its
  // own, so the one arriving far off can be put behind its neighbours (the only time anything here is
  // re-ordered: once a bay, every half-minute or so). Each with the mist over its foot.
  const clipId = `valley-beside-floor-${(clipCount += 1)}`;
  v.besideFloor = make('path', { d: s.floor.beside }, make('clipPath', { id: clipId }, parent));
  v.front = make('g', { display: 'none', 'clip-path': `url(#${clipId})` }, parent);
  const mistY = (h) => R1(geo.horizon + (geo.f * (REF_A - h)) / REF_Z);
  v.spurs = s.spurs.map((side, i) => {
    const sideG = make('g', {}, v.front);
    return side.map((sp, slot) => {
      const g = make('g', { display: 'none' }, sideG);
      // (The trees over its far crest, behind it.)
      const sg = make('g', { display: 'none' }, g);
      const skyline = { g: sg, down: sp.skyline.down, ...crownsOf(make, sg, sp.skyline, SKYLINE_TREES) };
      const ground = make('path', { d: sp.ground }, g);
      // (The outer bands first, under the crowns that were always there.)
      const outer = sp.outer.map((band) => { const og = make('g', { display: 'none' }, g); return { g: og, ...crownsOf(make, og, band, OUTER_TREES) }; });
      const crowns = crownsOf(make, g, sp, NEAR_TREES);
      // (Warm on the sun's side, bluer on the other.)
      const mc = (i === 0) === (v.sun === 'left') ? C.mist : C.mistShade;
      const mist = fade(make, defs, 'linearGradient', down(mistY(MIST_TOP), mistY(-MIST_BELOW)), [[0, mc, 0], [MIST_TOP / (MIST_TOP + MIST_BELOW), mc, 0], [1, mc, 0]]);
      make('path', { d: sp.mist, fill: mist.url }, g);
      return { g, sideG, slot, side: i === 0 ? -1 : 1, k: null, ground, ...crowns, outer, skyline, mist };
    });
  });
  // The village, over the airfield's grass too (v.town, put there with v.front): it stands on the floor.
  // Then the low sun's veil over the left of the picture, in front of everything.
  v.town = make('g', { display: 'none' }, parent);
  // (A placed valley's river past its town, under the houses.)
  v.townRiver = s.townRiver ? make('path', { d: s.townRiver }, v.town) : null;
  v.townG = make('g', {}, v.town);
  v.houseWalls = make('path', { d: s.town.walls }, v.townG);
  v.roofs = s.town.roofs.map((d) => make('path', { d: d || 'M0 0' }, v.townG));
  v.veil = make('path', { d: s.sky.veil, fill: fade(make, defs, 'radialGradient', {}, VEIL_STOPS).url }, v.town);
  // The shafts of the low sun's light, slanting down across the slopes on its side, in front of
  // everything (as the veil is), each fading out as it comes down.
  const shaft = fade(make, defs, 'linearGradient', { gradientUnits: 'userSpaceOnUse', x1: s.sky.shaftX1, y1: s.sky.shaftY1, x2: geo.cx, y2: s.sky.shaftY2 }, [[0, C.light, 1], [0.3, C.light, 0.45], [0.65, C.light, 0]]);
  v.shafts = make('path', { d: s.sky.shafts, fill: shaft.url, 'fill-opacity': SHAFT_OPACITY }, v.town);
  n.valley = v;
  return v;
}

// --- Drawing, each frame (transform and colour only) ------------------------------------------------
// The colour of a thing `km` off, on a side (-1 left, 1 right, 0 neither), with the sun where it is:
// taken towards the distance's blue-grey (warm, lit haze on the side towards the sun), then paler still.
export function hazeColour(side, sun, mix) {
  const towards = side === 0 ? 0 : (sun === 'left' ? side < 0 : side > 0) ? 1 : -1;
  return mix(VALLEY_COLOURS.blue, VALLEY_COLOURS.glare, towards > 0 ? 0.85 : towards === 0 ? 0.4 : 0.32); // (round five: the shaded side a cooler rose, not mauve)
}
export function valleyColour(key, km, side, sun, mix) {
  let c = VALLEY_COLOURS[key];
  // (The sun low ahead and to the left lights the right-hand wall, which faces it; the left one is in
  // shade, and the haze towards the sun on its side is lit.)
  const shaded = side !== 0 && (sun === 'left' ? side < 0 : side > 0);
  if (shaded) c = mix(c, VALLEY_COLOURS.shade, SHADE_K);
  // (The warm haze is the low sun's: golden on its side, little on the far side, which goes blue.)
  const towards = side === 0 ? 0 : (sun === 'left' ? side < 0 : side > 0) ? 1 : -1;
  c = mix(c, VALLEY_COLOURS.warmHaze, warmAt(km) * (towards > 0 ? 1 : towards === 0 ? 0.6 : 0.25));
  return mix(mix(c, hazeColour(side, sun, mix), hazeAt(km)), VALLEY_COLOURS.pale, hazeFar(km));
}
// The long walls' near piece is drawn at this haze, its far piece at the spurs' where they arrive
// (FAR_KM), so a spur arriving is the same colour as the wall it stands in front of.
export const WALL_NEAR_KM = 2;
export const WALL_HAZE_RISE = 3.5; // km more haze a km higher than the reference
export const HIGH_FROM_KM = 1.8; // the crowns start to run together above this (the drawn height)
export const HIGH_OVER_KM = 2.6;
export const HIGH_BLUR = 0.6; // (round five: from the cruise their crowns still show, a hint of the masses)
// And with distance (the mock's ridges behind each other: smooth, only their crests' pines showing).
export const FAR_BLUR = 0.88;
export const BLUR_FROM_KM = 3.5;
export const BLUR_OVER_KM = 7;
// The haze in the valley at the foot of each layer: as much as MIST_MAX on the floor's far part and at
// the foot of a spur MIST_FAR_KM off, none on one MIST_NEAR_KM off (the crowns beside us keep their
// colours), in fortieths.
export const MIST_MAX = 0.22; // (round five: lighter still, its edge along each face read as a sheet of glass)
export const FLOOR_MIST = 0.9; // (on the floor's far end: it runs into the mist, no edge)
export const MIST_NEAR_KM = 2;
export const MIST_FAR_KM = 11;
export const mistAt = (km) => Math.round(40 * MIST_MAX * smooth((km - MIST_NEAR_KM) / (MIST_FAR_KM - MIST_NEAR_KM))) / 40;
// A crown's lit side: its colour taken this far towards the sun's light; its body this far towards the
// shade.
export const LIT_K = 0.3;
export const BODY_K = 0.1;
// h: windscreen.js's helpers { set, show, mix, R, f, cx, horizon }, and glass: how far the windows show to the left
// and right of the middle, bank and pitch included (px, windscreen.js groundSidesShown).
export function drawValley(n, p, amount, h) {
  const v = n.valley;
  if (!v) return;
  const { set, show, mix } = h;
  // (A placed valley on the ground, once the airfield's own ground has come in over the roll-out:
  // only the range and the ridges across the valley's end stand above the airfield, far off; the
  // slopes beside us, the village, the long walls and the floor fade out with that ground coming in.
  // (The long walls too: seen from the eye's height on the ground, sheared by it, their far crests
  // hung in the sky as loose strips.))
  const near = 1 - (p.valleyGround ?? 0);
  const frontShown = show(v.front, (amount.valley ?? 0) * near);
  show(v.town, (amount.valley ?? 0) * near);
  const skyShown = v.sky ? show(v.sky, (p.valleySky ?? 0) ** 2) : 0;
  if (!show(v.g, amount.valley ?? 0) && !skyShown) return;
  const wallsShown = p.valleyGround === undefined || show(v.walls[0].g, near) + show(v.walls[1].g, near) > 0;
  const { cx, horizon: hz, f, glass = [-Infinity, Infinity] } = h;
  // Swung onto the final course as we come in (valleyParams), and seen through its lens (valleyZoom).
  const zoom = p.valleyZoom ?? 1;
  const view = matrix([zoom, 0, 0, zoom, (p.valleyShift ?? 0) + cx * (1 - zoom), hz * (1 - zoom) - (p.valleyRaise ?? 0)]);
  if (skyShown) set(v.sky, 'transform', view);
  if (!((amount.valley ?? 0) > 0)) return;
  set(v.g, 'transform', view);
  set(v.front, 'transform', view);
  set(v.town, 'transform', view);
  const along = p.valleyAlong ?? valleyAlong(FROM_NM);
  const height = p.valleyHeight ?? REF_A;
  // The far end drawn nearer from far off (HEAD_SQUEEZE).
  const farAlong = along * (1 - (1 - HEAD_SQUEEZE) * (p.valleyView ?? 0));
  const C = VALLEY_COLOURS;
  const rise = WALL_HAZE_RISE * Math.max(0, height - REF_A);
  // A crown's body and lit side, from its colour.
  const body = (c) => mix(c, C.shade, BODY_K);
  const lit = (c) => mix(c, C.sunlit, LIT_K);
  // The country, far off and always as far: it only moves with our height.
  // (On the ground, placed, the far range and its ridges in more haze: a soft backdrop. The country round
  // the valley, seen from high, is not there at all.)
  const gnd = p.valleyGround ?? 0;
  const soft = (c) => (gnd > 0 ? mix(c, C.pale, Math.round(40 * GROUND_HAZE * gnd) / 40) : c);
  for (const band of p.valleyGround === undefined || show(v.countryG, 1 - gnd) ? v.country : []) {
    set(band.node, 'transform', `translate(0 ${R1((f * (height - REF_A)) / band.z)})`);
    set(band.node, 'fill', valleyColour('canopy', band.z * 0.6 + rise, 0, v.sun, mix));
  }
  // (On the airfield, the mountains all round it: the range and its ridges cut to their half, and used for the rest.)
  if (v.round.length) {
    const pieces = gnd > 0 ? roundPieces(p.valleyShift ?? 0, glass, (f * Math.PI) / 180) : [];
    for (const g of [v.rangeG, v.ridgesG]) set(g, 'clip-path', gnd > 0 ? v.roundClip : 'none');
    // (Turned round from them, its clouds come on at one side of the glass before they have gone off at the other.)
    const turn = -Math.sign(p.valleyShift ?? 0) * f * 2 * Math.PI;
    const far = (p.valleyShift ?? 0) + turn;
    if (show(v.cloudsRound, gnd > 0 && far - CLOUDS_PX < glass[1] && far + CLOUDS_PX > glass[0] ? 1 : 0)) set(v.cloudsRound, 'transform', `translate(${R1(turn)} 0)`);
    for (const [i, g] of v.round.entries()) {
      if (!show(g, pieces[i] ? 1 : 0)) continue;
      const { flip, dx } = pieces[i];
      set(g, 'transform', flip ? `matrix(-1 0 0 1 ${R1(2 * cx + dx)} 0)` : `translate(${R1(dx)} 0)`);
    }
  }
  // The range, as a card at the valley's end.
  const headKm = HEAD_KM - farAlong;
  set(v.massifG, 'transform', matrix(cardMatrix(HEAD_KM, farAlong, height, f, cx, hz)));
  // (Its snow stays bright through the haze: the haze only softens it.)
  for (const k of MASSIF_KEYS) set(v.massif[k], 'fill', soft(k.startsWith('snow') ? mix(C[k], C.pale, hazeFar(headKm) * 0.5) : mix(C[k], C.pale, Math.round(40 * (0.12 + 0.6 * hazeFar(headKm))) / 40)));
  // Its foothills, in front of it: blue, a layer nearer than the rock.
  // (Fading into the mist at its foot, where the floor's far end is in the same mist: no edge.)
  const foot = soft(valleyColour('pine', Math.min(headKm, FAR_KM + 2) + rise, 0, v.sun, mix));
  set(v.rangeFade.stops[0], 'stop-color', foot);
  set(v.rangeFade.stops[1], 'stop-color', mix(foot, C.mist, FLOOR_MIST));
  // The long walls, leaning with our height. Seen from high their far piece is seen from further off
  // and hazier (so is a spur arriving in front of it, in the same colour, and the valley's head).
  const wallKm = FAR_KM + rise;
  // From high up the walls' crowns run together into their ground's colour (from the cruise a forest
  // is a colour, not trees), in fortieths.
  const high = smooth((height - HIGH_FROM_KM) / HIGH_OVER_KM);
  const blur = Math.round(40 * HIGH_BLUR * high) / 40;
  // The shafts only from low down (from high, the haze is below us).
  // (And only in the postcard view: from lower down their source stands on the slopes, a searchlight.)
  set(v.shafts, 'fill-opacity', R2(SHAFT_OPACITY * (1 - high) * (p.valleyView ?? 0) * (p.valleyGlow ?? 1)));
  // (A placed valley's glow, veil and shafts where the real sun is: valleyParams.)
  if (Number.isFinite(p.valleyGlowShift)) {
    set(v.glow, 'fill-opacity', R2(p.valleyGlow ?? 1));
    set(v.veil, 'fill-opacity', R2(p.valleyGlow ?? 1));
    // (Moved only while it shows: with the sun behind us nothing of it is drawn.)
    if ((p.valleyGlow ?? 1) > 0) {
      const g = `translate(${R1(p.valleyGlowShift)} 0)`;
      for (const node of [v.glow, v.veil, v.shafts]) set(node, 'transform', g);
    }
  }
  // A piece's crowns: each colour's body and lit side, by its haze, run together into its ground.
  // (firs: the most its firs run together.)
  const crowns = (piece, colours, km, side, ground, together, from = null, come = 1, firs = 1) => {
    for (const c of colours) {
      const own = valleyColour(c, km, side, v.sun, mix);
      const at = (x) => mix(from === null ? x : mix(from, x, come), ground, c === 'pine' ? Math.min(firs, together) : together);
      set(piece.trees[c], 'fill', at(body(own)));
      set(piece.lit[c], 'fill', at(c === 'pine' ? mix(own, C.light, 0.12) : lit(own)));
    }
  };
  for (const w of wallsShown ? v.walls : []) {
    set(w.g, 'transform', matrix(wallMatrix(height, w.lateral, headKm, cx, hz)));
    const side = Math.sign(w.lateral);
    const farGround = valleyColour('canopy', wallKm, side, v.sun, mix);
    set(w.far.ground, 'fill', farGround);
    // (Its crowns all but run together with distance: a blue ridge, the pines on its crest.)
    crowns(w.far, FAR_TREES, wallKm + 1, side, farGround, Math.max(blur, FAR_BLUR));
    // (From high up the near piece is as far off as the far one, near enough: one colour, no seam.)
    // (So it is in the postcard view, where we look down onto the walls' near pieces past the spurs.)
    const nearKm = WALL_NEAR_KM + rise + (FAR_KM - WALL_NEAR_KM) * Math.max(high, p.valleyView ?? 0);
    // (Its ground between the crowns most of the way to their average: its crowns are fewer and bigger
    // than the spurs', and bare shadow between them read as dark blocks.)
    const nearGround = mix(valleyColour('ground', nearKm, side, v.sun, mix), valleyColour('canopy', nearKm, side, v.sun, mix), 0.65);
    set(w.near.ground, 'fill', nearGround);
    crowns(w.near, NEAR_TREES, nearKm, side, nearGround, blur);
  }
  // The floor, by our height alone. (Hazier the higher we are, as the walls are: from the cruise the
  // floor is far off.)
  const fm = matrix(floorMatrix(height, headKm, cx, hz));
  set(v.besideFloor, 'transform', fm);
  const floorKm = WALL_NEAR_KM + rise + 3;
  if (p.valleyGround === undefined || show(v.floorG, near)) {
  set(v.floorG, 'transform', fm);
  set(v.meadow, 'fill', valleyColour('floor', floorKm, 0, v.sun, mix));
  for (const k of FIELDS) set(v.fields[k], 'fill', valleyColour(k, floorKm, 0, v.sun, mix));
  set(v.river, 'fill', valleyColour('river', floorKm * 0.6, 0, v.sun, mix));
  // (The slopes' own colour, in the dark under their crowns: where the floor narrows it is slope.)
  set(v.woods, 'fill', mix(valleyColour('canopy', floorKm, 0, v.sun, mix), valleyColour('pine', floorKm, 0, v.sun, mix), 0.35));
  // (In the postcard view, looking down across it; not on short final, where it greyed the river.)
  // (Not drawn at all when it is not seen: it covers the whole floor.)
  if (show(v.floorLight, (1 - high) * (p.valleyView ?? 0) > 0.01 ? 1 : 0)) set(v.floorLight, 'fill-opacity', R2((1 - high) * (p.valleyView ?? 0)));
  // (Its crowns as the near slopes' where they meet it, a little hazier.)
  // (As hazy as the spurs beside them, a few km off: no seam where they meet.)
  crowns(v.edge, NEAR_TREES, floorKm + EDGE_HAZE_KM, 0, valleyColour('canopy', floorKm + EDGE_HAZE_KM, 0, v.sun, mix), blur);
  }
  // The ridges across the valley's end: each a card, each further one bluer, fading into the haze at
  // its foot.
  for (const [i, rg] of v.ridges.entries()) {
    const rm = cardMatrix(rg.km, farAlong, height, f, cx, hz);
    if (!show(rg.node, rm ? 1 : 0)) continue;
    set(rg.node, 'transform', matrix(rm));
    // (From high up they are lost in the haze below us: only the range stands out of it.)
    set(rg.node, 'fill-opacity', R2(1 - high));
    // (Blue-grey, each further one paler: the mock's ridges behind each other.)
    // (Those on the sun's side lit golden by its haze: the mock's left.)
    const sunSide = (v.sun === 'left') === (rg.side < 0);
    const blue = mix(mix(C.ridge, C.pale, Math.round(40 * (0.04 + 0.07 * (v.ridges.length - 1 - i))) / 40), C.pale, hazeFar(rg.km - farAlong + rise));
    const top = soft(sunSide ? mix(blue, C.glare, 0.35) : blue);
    set(rg.fade.stops[0], 'stop-color', top);
    const foot = mix(top, sunSide ? C.mist : C.mistShade, 0.45);
    set(rg.fade.stops[1], 'stop-color', mix(top, foot, 0.62));
    set(rg.fade.stops[2], 'stop-color', foot);
  }
  // The village, a card on the floor.
  const tm = cardMatrix(v.townKm, along, height, f, cx, hz);
  // (The river past the town is on the town's card, at the card's one distance: near, its far end
  // would slide out below the glass faster than the ground, so it fades out from TOWN_RIVER_KM[0] to
  // TOWN_RIVER_KM[1] off.)
  if (v.townRiver && show(v.townRiver, tm ? smooth((v.townKm - along - TOWN_RIVER_KM[1]) / (TOWN_RIVER_KM[0] - TOWN_RIVER_KM[1])) * smooth((TOWN_RIVER_IN_KM[0] - (v.townKm - along)) / (TOWN_RIVER_IN_KM[0] - TOWN_RIVER_IN_KM[1])) : 0)) {
    set(v.townRiver, 'transform', matrix(tm));
    set(v.townRiver, 'fill', valleyColour('river', floorKm * 0.6, 0, v.sun, mix));
  }
  if (show(v.townG, tm ? 1 : 0)) {
    // (Drawn TOWN_SIZE times life size far off; nearer, as it passes under us, it comes down towards
    // life size about its own foot, so its spire never stands at the bottom of the glass.)
    // (A placed village far off is drawn up to TOWN_FAR_BOOST bigger, easing to its own size by
    // TOWN_BOOST_KM[0]: at its true place, 3 km before the runway, from 14 NM it would be a few dots.)
    const boost = v.placed ? 1 + (TOWN_FAR_BOOST - 1) * smooth((v.townKm - along - TOWN_BOOST_KM[0]) / (TOWN_BOOST_KM[1] - TOWN_BOOST_KM[0])) : 1;
    const k = (0.25 + 0.75 * smooth((v.townKm - along - 1.5) / 6)) * boost;
    const [ax, ay] = [cx + (f * v.townLat) / REF_Z, hz + (f * REF_A) / REF_Z];
    set(v.townG, 'transform', matrix([tm[0] * k, 0, 0, tm[3] * k, tm[0] * ax * (1 - k) + tm[4], tm[3] * ay * (1 - k) + tm[5]]));
    const townKm = Math.max(0, (v.townKm - along) / boost - 6) + rise;
    set(v.houseWalls, 'fill', valleyColour('walls', townKm, 0, v.sun, mix));
    set(v.roofs[0], 'fill', valleyColour('roof', townKm, 0, v.sun, mix));
    set(v.roofs[1], 'fill', valleyColour('roofDark', townKm, 0, v.sun, mix));
  }
  // The spurs: each slot's spur now, scaled by its own distance, its colours by its haze and by how
  // far it has come in from where it arrived (its trees out of the wall's own colour).
  // (Not coloured or moved while they are not drawn.)
  for (const side of frontShown ? v.spurs : []) {
    let moved = false;
    for (const sp of side) {
      const { k, km } = spurAt(sp.slot, along, sp.side < 0 ? 0 : RIGHT_OFFSET);
      if (sp.k !== k) { sp.k = k; moved = true; }
      const sm = cardMatrix(km, along, height, f, cx, hz);
      if (!show(sp.g, sm ? 1 : 0)) continue;
      set(sp.g, 'transform', matrix(sm));
      const z = km - along;
      const wall = valleyColour('canopy', wallKm, sp.side, v.sun, mix);
      // (From high up, every spur is the long wall's own colour: from the cruise the valley's sides are one
      // hazy slope, with no edge where a spur stands in front of the wall.)
      const arrived = smooth((FAR_KM - z) / ARRIVE_KM) * (1 - high);
      const come = Math.round(40 * arrived) / 40;
      // (Its crowns run together with distance too: far off, a smooth ridge, bluer the further, with its
      // pines on its crest; its ground then their average, not their shadow.)
      const runTogether = Math.max(blur, Math.round(40 * FAR_BLUR * smooth((z - BLUR_FROM_KM) / BLUR_OVER_KM)) / 40);
      const own = mix(valleyColour('ground', z, sp.side, v.sun, mix), valleyColour('canopy', z, sp.side, v.sun, mix), runTogether);
      const ground = mix(wall, own, come);
      set(sp.ground, 'fill', ground);
      crowns(sp, NEAR_TREES, z, sp.side, ground, runTogether, wall, come);
      // (Further out along it, only what is on the glass, and nothing while it is all the wall's own colour.)
      const far = (i) => (come > 0 && bandOnGlass(i, sp.side, z, p.valleyShift ?? 0, zoom, f, glass) ? 1 : 0);
      for (const [i, band] of sp.outer.entries()) if (show(band.g, far(i))) crowns(band, OUTER_TREES, z, sp.side, ground, runTogether, wall, come);
      if (show(sp.skyline.g, far(0))) {
        set(sp.skyline.g, 'transform', `translate(0 ${R1(sp.skyline.down * (1 - smooth(arrived / SKYLINE_COME)))})`);
        crowns(sp.skyline, SKYLINE_TREES, z, sp.side, ground, runTogether, wall, come, SKYLINE_TOGETHER);
      }
      // The mist over its foot, by its distance.
      // (Round five: little of it in the postcard view, looking down past the spurs onto the floor: there
      // its edge would draw their faces' outline as a line beside the floor.)
      set(sp.mist.stops[1], 'stop-opacity', R2(mistAt(z + rise) * (1 - 0.75 * (p.valleyView ?? 0))));
    }
    // A spur moved SPURS bays on is now the furthest of its side: painted first (furthest first). Only
    // when one moved.
    if (moved) for (const sp of [...side].sort((a, b) => b.k - a.k)) sp.sideG.append(sp.g);
  }
}

// --- The rules (the data checker) -------------------------------------------------------------------
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// A scenery file's valley: its own seed (the place: the same every flight), the sun's side, and how
// many houses the village has (the church comes with them).
export function valleyProblems(cfg, at) {
  if (cfg === undefined) return [];
  if (!isObj(cfg)) return [`${at} should be the valley's settings ({ seed, sun, houses })`];
  const out = [];
  if (!isNum(cfg.seed) || cfg.seed < 1 || cfg.seed > 1e9) out.push(`${at}.seed should be the valley's own seed, a number from 1 to 1,000,000,000`);
  if (cfg.sun !== undefined && !['left', 'right'].includes(cfg.sun)) out.push(`${at}.sun should be left or right: the side of the nose the afternoon sun stands on`);
  if (cfg.houses !== undefined && !(Number.isInteger(cfg.houses) && cfg.houses >= 2 && cfg.houses <= 30)) out.push(`${at}.houses should be a whole number from 2 to 30 (a village round its church: Remy's pick, fuller since round four)`);
  if (cfg.place !== undefined) {
    const pl = cfg.place;
    const km = (x, lo, hi) => isNum(x) && x >= lo && x <= hi;
    if (!isObj(pl)) out.push(`${at}.place should be where the valley lies ({ course, town, river, glowRef })`);
    else {
      if (!km(pl.course, 0, 360)) out.push(`${at}.place.course should be the valley's line, the landing runway's true course (0 to 360)`);
      if (!isObj(pl.town) || !km(pl.town.km, -12, -0.5) || !km(pl.town.lat, -FLOOR_HALF, FLOOR_HALF)) out.push(`${at}.place.town should be { km, lat }: its church, km before the threshold (-12 to -0.5) and km right of the final, on the floor (within ${FLOOR_HALF})`);
      if (!isObj(pl.river) || !km(pl.river.lat, -1.5, -0.4) && !km(pl.river.lat, 0.4, 1.5)) out.push(`${at}.place.river.lat should be the river's line beside the field, km right of the runway, clear of it and on the floor (0.4 to 1.5 either side)`);
      const pts = pl.river?.town;
      if (pts !== undefined && !(Array.isArray(pts) && pts.length >= 2 && pts.every((q) => Array.isArray(q) && km(q[0], -12, 2) && km(q[1], -FLOOR_HALF, FLOOR_HALF)))) out.push(`${at}.place.river.town should be its course past the town: two or more [km along, km right] points on the floor`);
      if (pl.glowRef !== undefined && !km(pl.glowRef, -90, 90)) out.push(`${at}.place.glowRef should be the sun's bearing from the valley's line at the landing, -90 to 90 degrees`);
    }
  }
  return out;
}
