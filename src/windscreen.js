// The windscreen view: what you see outside, as a flat-colour travel poster.
// sceneParams() is pure (numbers and colours from the scene and aircraft state);
// createSceneModel() adds the little memory it needs (distance rolled, smoothing);
// createWindscreen() draws it in the browser.
import { buildArt, buildSideArt, sideWorldArt, SIDE_W, SIDE_H, SIDE_OUTSIDE, SIDE_GLASS, CX, HORIZON, PITCH_PX, FLOOR_ROWS, FLOOR_NEAR_ROWS, CEILING_ROWS, CUMULUS_ROWS, CIRRUS_ROWS, LAND_ROWS, RIGHT_RANGE_X, FIELD_ROWS, FIELD_EYE, SIGN_CHAR, DOCK_BAR, PARIS_BASE, W, H, SUN_X, SEA_GLINTS, SUN_HALO, REAL_SUN, FLOOR_PERIOD, SEA_HIGH, HILLS_EAST_PEAK_X, TAXI_FOCAL, TURN_PX, RUNWAY_WHITE, VIEW_BOTTOM, CITY_REACH, FIELD_ROW_DEPTH, LAND_ROW_DEPTH, GROUND_NEAR_ROWS, GROUND_NEAR_DEPTH, fullViewBox, fullFramePaths, FULL_VIEW, coverBuckets, cockpitFrame, glassClipPath, FLASH, HIGH_SKY_DEEPER, SKY_STOPS, FULL_SKY_STOPS, skyFadeColours, skyFadeYs, PLANE_ART, FRONT_FILL, TRAIL_WIDTHS, AIRCRAFT_WHITE, AIRCRAFT_GREY, AIRCRAFT_WINDOWS, TAIL_COLOURS, REAL_GLOW, AFTERGLOW, SEA_GLOW_WIDER } from './windscreen-art.js';
import { taxiLegs, taxiPlace, taxiLength, KT_MS, lineUpFrom, taxiOutStart, wrap180, TURN, PUSH_TURN_SECONDS, clockToGo } from './systems.js';
import { departureOf, airportsOf, arrivalOf, arrivalFacts, departureFacts } from './airports.js';
import { aircraftOf } from './aircraft.js';
import { tas, positionAt, bearing, distanceNm } from './route.js';
import { createScreenHeading } from './screen-heading.js';
import { createFramePace } from './frame-pace.js';
import { airPitch, approachWanted, easeApproach, goAroundPitch } from './attitude.js';
import { FIRST_PHASE, isPhase, AT_DEPARTURE_STAND, DEPARTURE_GROUND, LEAVING, EN_ROUTE, ARRIVAL, FINAL, AFTER_LANDING } from './phases.js';
import { taxiLightTarget, followTaxiLight, taxiLightTransform, TAXI_LIGHT_PEAK } from './taxi-light.js';
import { islandsParams, islandsAmounts, followGlints, drawIslands, oceanAt, GLINT_MAX_STEP, seaDip, oceanTint, sunPathInSight, SUN_PATH_LIFT } from './islands.js';
import { cumulusParams, drawCumulus } from './cumulus-sea.js';
import { drawSeaWaves, wavesShown } from './sea-waves.js';
import { departureCityAt, ridgeDrawn } from './departure-city.js';
import { AIRCRAFT_M, AF_PLANE_PX, planePlan, planePaths, planeAnchorPoints, emptyPlanes, PLANE_ANCHORS, PLANE_LAYERS, standsInTheWay } from './parked-aircraft.js';
import { crossingAt, trafficSeed, trafficAmount, trafficPose, sightingsAt, heldBack, crossingSettled } from './passing-traffic.js';
import { twinkleLevels, shootingStar, lightningGlow, trafficLights, trafficNight, sunGlare, flareDiscs, sunbeamsAmount, beamsSize, gloryAmount, gloryX, drawDetails, drawTrafficLights } from './sky-details.js';
import { tableauxParams, tableauxVisible, drawTableaux } from './tableaux.js';
import { icefjordParams, icefjordSun, icefjordAmounts, waterCovers, drawIcefjord, iceColours, LAND_LOOKS } from './icefjord.js';
import { eclipseAt, followEclipse, eclipseFrameColours, eclipseColours, drawEclipse } from './eclipse.js';
import { bergPaths } from './bay-bergs.js';
import { valleyParams, valleyAmounts, drawValley, valleyBearing, valleySkyAt, valleySkyAmount } from './valley.js';
import { farGroundParams, drawFarGround, kindColours, nightSeaAmounts, nightSeaShare, seaSheenTargets } from './far-ground.js';
import { mapPaths, mapDots, mapDrift, mapDriftError, driftMost, mapSplit, mapDotLimits, mapDotsSeen, mapKitFrame, mapOnGround, DRIFT_DEPTH_PX, mapColours, mapHaze, MAP_DOTS, MAP_DRAWN, MAP_BEACH_PX, HAZE_MOST, mapOnGlass, DRIFT_GLASS, tenths, mapGlance } from './arrival-map.js';
import { islandKit, leavingShown, leavingInView, airOf, drawLeaving } from './leaving-island.js';
import { townsOn, lowTownsAt, drawTownsFrom, drawHills, aheadOf } from './valley-towns.js';
import { drawCity, cityOut, cityRest, glowDrawn, skylineDrawn, GLOW, GLOW_COLOUR, CITY_LIGHT } from './city-lights.js';
import { boatDrawn } from './water-life.js';
import { slidePatches, patchRows } from './far-patches.js';
import { coverAt, topsAt, bucketTargets, followDeck, weatherCatchUp } from './weather.js';
import { sceneryOf, resolveScenery, lightFor, NO_SCENERY, AURORA_FADE, AURORA_MAX_STEP, TWINKLE_MAX_STEP, TWINKLE_PATTERNS } from './scenery.js';
import { clockTimeOfDay, followLight, lightPlace, skyPlace, LIGHT_MAX_STEP, clockBearing, followBearing, clockHeight, followHeight } from './light-clock.js';

// The look comes from the flight's scenery (src/scenery.js: sceneryOf(state), the systems state's
// scenery, else a plain fallback): its family's colour sets (the time of day is a place between them:
// 0 the first set, 1 the second...), the light through the flight by phase, the heading each phase's
// picture is drawn for, its cloud layers, whether the far-off mountains show.
const CIRRUS_OPACITY = 0.75;

// The windscreen works by the flight's phase (src/phases.js), never by a chapter's id: view.phase.
// An unknown phase is drawn as the first.
const knownPhase = (phase) => (isPhase(phase) ? phase : FIRST_PHASE);
// How much of the hills shows on the ground at the departure: STAND_HILLS on the stand, the
// terminal close ahead (it hides some), more as it falls behind (terrainVisible, by its size).
const STAND_HILLS = 0.55;
const ROTATE_SECONDS = 3;
// The take-off runway's goodbye, by the height from the lift-off (the wheels leave it 3 s after
// the rotation): the ground seen from higher, as the approach sees it (runwayEye: eyeRatio, the
// same squeezed heights), so the runway lies down below the horizon, its far end (the kit's
// length: runwayEndZ) coming down towards the glareshield and passing under us, the runway then
// behind. As the nose settles from the rotation's 10° to the climb's, the rest of the world comes
// back up a little, but not the runway: it keeps sinking (lift, px: noseDown, the degrees the nose
// has come down since the rotation). runwayScale stays 1 (kept for the drawing's transform). The
// set is never drawn above 1,100 ft (runwayFade), nor in a steep bank (bankFade), so the first
// turn can't swing its ground back into view on the low side.
// The wide airfield grass fades over the first few hundred feet (runwayGrass), leaving the
// airport's own ground (the kit's look.ground) on the coast.
// The departure's hills (the left range) sink below the horizon over this climb, ft.
export const HILLS_SINK_FT = [500, 3000];
export const GRASS_FADE_FT = 300;
export function runwayGoodbye(height, noseDown = 0, bank = 0) {
  const h = Math.max(0, height);
  const bankFade = h > 0 ? 1 - smooth((Math.abs(bank) - 15) / 10) : 1;
  return {
    lift: Math.max(0, noseDown) * PITCH_PX,
    runwayScale: 1,
    runwayEye: eyeRatio(h),
    runwayGrass: 1 - smooth(h / GRASS_FADE_FT),
    runwayFade: (1 - smooth((h - 920) / 180)) * bankFade,
  };
}
export const SCROLL_PER_KT = 0.035; // runway units per second per knot
export const DASH_SPACING = 2;
// The take-off runway has an end: its length (the departure kit's) less the line-up's roll along
// it, in the units the take-off view rolls by (ROLL_M_PER_UNIT metres each), so the end comes
// towards us exactly as fast as the dashes do. Without a length in the kit: no end (Infinity).
export const ROLL_M_PER_UNIT = KT_MS / SCROLL_PER_KT; // about 14.7 m
export function runwayEndUnits(dep) {
  if (!(dep?.length > 0)) return Infinity;
  return Math.max(0, dep.length - (dep.lineUp?.after ?? 0)) / ROLL_M_PER_UNIT;
}
// The airport's ground goes on this far past the runway's end (runway units).
export const STRIP_PAST_END = 10;
// Once the wheels leave the runway its ground is seen as the approach sees the ground ahead: its
// distances squeezed (AIR_M_PER_UNIT metres a unit, against ROLL_M_PER_UNIT on the roll), so the
// rest of the runway comes towards us more slowly as we climb away and its end passes under us at
// about 800 to 1,100 ft (as the runway's goodbye was before it had an end), not at about 600 ft.
// The metres flown since the lift-off are the seconds since then (the wheels leave 3 s after the
// rotation) at the speed now: from the systems alone, so a hidden tab comes back to the same place.
export const AIR_M_PER_UNIT = 32;
export function takeoffUnitsFlown(state) {
  const flownM = (Number(state.flown) || 0) * FT_PER_NM * 0.3048;
  const since = state.rotated ? Math.max(0, (Number(state.t) || 0) - (Number(state.rotateT) || 0) - 3) : 0;
  const airM = Math.min(flownM, since * Math.max(0, Number(state.speed) || 0) * KT_MS);
  return (flownM - airM) / ROLL_M_PER_UNIT + airM / AIR_M_PER_UNIT;
}
// Where we are over the departure's ground (its kit's frame: metres ahead of the take-off runway's
// threshold along it, metres to its left) and how high the eye is (m): from the systems' position,
// the route starting at the kit's reference point (arp), which is where we stop lined up (the
// line-up's after: the roll and the climb then move us on from there as the route does, a direct
// to a fix included).
const M_PER_DEG_LAT = 111132;
// How high we are above the departure's field (ft): the altitude less its kit's elevation.
export const heightOverDeparture = (state, dep = departureOf(state)) => Math.max(0, (Number(state.altitude) || 0) - (dep.elevation ?? 0));
export function belowEye(state, dep) {
  const after = dep.lineUp?.after ?? 0;
  const h = EYE_M + heightOverDeparture(state, dep) * 0.3048;
  // (Without a reference point the kit places nothing round the airport: where the line-up stops.)
  if (!dep.arp || !state.route || !Number.isFinite(state.lat) || !Number.isFinite(state.lon)) return { belowA: after, belowL: 0, belowH: h };
  const [lat0, lon0] = dep.arp;
  const east = (state.lon - lon0) * M_PER_DEG_LAT * Math.cos(rad(lat0));
  const north = (state.lat - lat0) * M_PER_DEG_LAT;
  const hr = rad(dep.heading ?? 0);
  return { belowA: after + east * Math.sin(hr) + north * Math.cos(hr), belowL: -east * Math.cos(hr) + north * Math.sin(hr), belowH: h };
}
// Where a place over the departure's ground is ({ belowA, belowL }, belowEye's), as a latitude and longitude: belowEye
// undone. The picture's own position (the scene model's `below`, moved every frame) as the departure city places its
// lamps and its land; null without the kit's reference point (belowEye then places nothing).
export function belowLatLon(below, dep) {
  if (!dep.arp || !Number.isFinite(below?.belowA) || !Number.isFinite(below?.belowL)) return null;
  const [lat0, lon0] = dep.arp;
  const hr = rad(dep.heading ?? 0);
  const a = below.belowA - (dep.lineUp?.after ?? 0);
  const l = below.belowL;
  const east = a * Math.sin(hr) - l * Math.cos(hr);
  const north = a * Math.cos(hr) + l * Math.sin(hr);
  return { lat: lat0 + north / M_PER_DEG_LAT, lon: lon0 + east / (M_PER_DEG_LAT * Math.cos(rad(lat0))) };
}

// Where the departure's snowy mountains (the left range) are drawn, px from where the art has them
// (drawn for the runway's heading): the range's easternmost snowy summit (HILLS_EAST_PEAK_X) at the
// kit's look.alpsBearing (0 without one).
export function alpsShift(dep) {
  if (!Number.isFinite(dep?.alpsBearing)) return 0;
  return wrap180(dep.alpsBearing - (dep.heading ?? 0)) * PAN_PER_DEG - (HILLS_EAST_PEAK_X - CX);
}

// The left range is a panorama all the way round (the art draws it three times, a turn apart): its
// shift wrapped to the turn that puts the panorama's middle (PANORAMA_MID, art x) nearest the view's.
const PANORAMA_MID = -50;
export const wrapPanorama = (shift) => {
  const at = PANORAMA_MID + shift - CX;
  return shift - at + (((at + TURN_PX / 2) % TURN_PX) + TURN_PX) % TURN_PX - TURN_PX / 2;
};

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const ease = (t, tau) => 1 - Math.exp(-Math.max(0, t) / tau);
const frac = (x) => x - Math.floor(x);
const bump = (x, a, b, c) => (x <= a || x >= c ? 0 : x < b ? smooth((x - a) / (b - a)) : 1 - smooth((x - b) / (c - b)));
// In the air between the take-off and the descent (EN_ROUTE); the arrival (ARRIVAL): src/phases.js.
// Turbulence: the view tips by up to 1.2° in pitch and roll and jolts up and down by up to 3 px,
// scaled by how rough the air is (the systems' bumps, -1 to 1).
export const BUMP_DEG = 1.2;
export const SHAKE_PX = 3;
function jolt(state) {
  const rough = Number(state.turbulence) || 0;
  if (rough <= 0) return { pitch: 0, roll: 0, y: 0 };
  const [b, r] = [state.bump ?? 0, state.bumpRoll ?? 0];
  return {
    pitch: rough * b * BUMP_DEG,
    roll: rough * r * BUMP_DEG,
    y: rough * SHAKE_PX * (0.6 * b * r + 0.4 * Math.sin(state.t * 23)),
  };
}
// The sea of clouds streams towards us: FLOOR_ROWS rows of broad tops, each from far (at the
// horizon) to near (under the nose) in 1 / (speed x FLOOR_RATE) seconds, then back to the far end.
export { FLOOR_ROWS };
export const FLOOR_RATE = 1 / (24 * 260); // one row's whole approach takes 24 s at 260 kt, close above the clouds
// The cloud layers are the scenery's (clouds: the departure's, a deck the climb meets from below,
// passes through (a short white-out) and leaves below as the sea of clouds the cruise flies over; and
// the arrival's, descended through), ft. Without one, the fallback's (as Nice–Orly's).
const ARRIVAL_TOPS = NO_SCENERY.clouds.arrival.tops;
// An island's map is drawn from this many NM to go (faded in over the next 10): src/arrival-map.js, p.islandMap.
export const ISLAND_MAP_FROM = 80;
// The most frames an island's map is carried on (mapDrift) before it is worked out again, however little it has moved
// (sooner when it would stray: mapDriftError).
export const ISLAND_MAP_MOST = 12;
// How often an island's map is moved, a second of real time (drawIslandMap: evenly, as the departure city's lamps), and
// how far the picture must have jumped since its last move for it to move at once, whatever its time (as the lamps'
// LAMPS_AT_ONCE): over 1° of heading, 0.002° of place (about 200 m) or a twentieth of the eye's height.
export const ISLAND_MAP_PER_S = 20;
export const ISLAND_AT_ONCE = Object.freeze({ heading: 1, deg: 0.002, eye: 0.05 });
const islandFar = (at, view) => Math.abs(wrap180(view.heading - at.heading)) > ISLAND_AT_ONCE.heading || Math.abs(view.lat - at.lat) > ISLAND_AT_ONCE.deg
  || Math.abs(view.lon - at.lon) > ISLAND_AT_ONCE.deg || Math.abs(Math.max(1, view.eye) / Math.max(1, at.eye) - 1) > ISLAND_AT_ONCE.eye;
// Where an island's map is seen from: the scene model's position led on between the systems' steps (p.latLed, p.lonLed),
// so it moves every frame as the runway and the sea do, not in their ten steps a second (Remy, 6 Dec, on the short final:
// "it is shuttering here, mainly the island details"); the systems' own where the model gives none (a tool's single
// picture). POS_RATE_MOST: degrees of latitude a flight second no aircraft flies (about 1,100 m a second), a jump.
export const POS_RATE_MOST = 0.01;
export const mapSpot = (p, state) => (Number.isFinite(p.latLed) && Number.isFinite(p.lonLed) ? { lat: p.latLed, lon: p.lonLed } : { lat: state.lat, lon: state.lon });
// An island's water far off goes towards the open sea's colour, at most this share at the haze's most (mapHaze), by the
// square of the way there; its beach's line thins by at most this share (islandColours).
export const ISLAND_GLANCE = 0.7;
// (A map with its own `glance` goes further, src/arrival-map.js mapGlance: its shallows are a thin line far off.)
export const ISLAND_GLANCE_OWN = 0.92;
export const ISLAND_BEACH_FAR = 0.75;
// (Its land, darker than the water round it, keeps its green further: hazed this share of the water's haze.)
export const ISLAND_LAND_HAZE = 0.6;
// Where an island's map is split (px under the horizon, when it is worked out whole): nearer, worked out every frame.
export const MAP_SPLIT_PX = 50;
// The sea of clouds' tops: the departure's layer on the way out and in the cruise, the arrival's from
// the top of descent (both far below at FL360, where the two meet).
export const deckTops = (phase, sc = NO_SCENERY) => (phase === 'climb' || phase === 'cruise' ? sc.clouds.departure.tops : sc.clouds.arrival.tops);
// The higher above the cloud tops, the slower they seem to pass: about 2 minutes per row at
// FL360, back to the full pace when skimming just above them (descent).
export const floorPace = (altitude, tops = ARRIVAL_TOPS) => Math.min(1, Math.max(0.05, 6000 / Math.max(1, altitude - tops)));
// How high above the tops, from just above them (0) to FL360 (1): the sea of clouds' top edge drops
// below the horizon (floorDrop, px) and its puffs are drawn smaller (floorDetail): further below,
// finer, flatter.
const deckHeight = (altitude, tops) => clamp01((altitude - tops - 500) / (36000 - tops - 500));
export const floorDrop = (altitude, tops = ARRIVAL_TOPS) => 6 + 40 * deckHeight(altitude, tops); // 46 px at FL360, as the Alps are drawn for
export const FLOOR_FINEST = 0.6;
export const floorDetail = (altitude, tops = ARRIVAL_TOPS) => 1 - (1 - FLOOR_FINEST) * deckHeight(altitude, tops);
const FLOOR_FAR = 8; // world distance of the far end (a row there is drawn at 1/8 scale)
const FLOOR_NEAR = 0.5; // ... and of the near end: well under the glareshield
const FLOOR_EYE = 90; // px below the horizon of a row at distance 1
// The cloud layer from below: rows of puffs stream from its far edge towards us, overhead (up the
// view), the faster the closer we are to its base (ceilingPace, by the gap in ft).
export const CEILING_EYE = 140; // px above the far edge of a row at distance 1 (less 1/8 of it)
export const ceilingPace = (gap) => Math.min(2.5, Math.max(1, 5000 / Math.max(1, gap)));
// The departure's sea seen from the air is drawn in perspective from where we are (belowEye, seaPaths):
// the higher we are, the further below the horizon and the smaller it looks, by itself.
// The sky deepens in blue with altitude: from the ground (0) to FL360 (1).
export const skyDepthAt = (altitude) => clamp01((altitude - 500) / 35500);
// The Alps from the air. Mont Blanc is about 15,800 ft and we cruise at 36,000: seen from up
// there the range sits below the horizon, small and far, its snowy tops just poking out of the
// sea of clouds. The higher we are, the smaller and lower it gets (all of it at FL360).
// dreamMountains keeps the big poster range towering over the horizon instead.
export const RANGE_SINK = 0.65; // how much the range shrinks at cruise height
export const RANGE_DROP = 55; // px the range's base line moves down at cruise height
export function rangePose(altitude, dream = false) {
  if (dream) return { rangeScale: 1, rangeDrop: 0 };
  const h = clamp01((altitude - 8000) / 28000);
  return { rangeScale: 1 - RANGE_SINK * h, rangeDrop: RANGE_DROP * h };
}

// --- The climb out of Nice, by altitude -------------------------------------
// The change from the take-off to the cruise is spread over the whole climb (about 15 minutes at
// 2,500 ft a minute), each band of height looking different:
//   0-5,000 ft: the coast and the sea below and behind, shrinking; small clouds ahead, above us.
//   5,000-12,000: the hills of Provence take over below; we climb past scattered cumulus (bases
//     about 6,000 ft), through a puff or two for a few seconds, and on above them.
//   12,000-22,000: the hills smaller and bluer through the haze and the broken cloud below; the
//     snowy Alps rising far off to the right; the sky deepening.
//   22,000-30,000: the cloud below closing into a deck, the hills only between its rows at first;
//     a thin cirrus layer above coming down to meet us and passed.
//   30,000-36,000: the cruise picture (the sea of clouds, the far-off Alps).
// Each layer's rows stream towards us like the sea of clouds' rows (streamRows), at the layer's
// height: a layer h ft below us has its row at distance z drawn h / FT_PER_PX / z px below the
// horizon (above it for a layer above us), so it comes up to the horizon as we reach its height,
// then drops away below. Their rows all come towards us at the same rate whatever the height, so
// the higher we are the slower the ground and the clouds below seem to pass.
export const CUMULUS_BASE = 6000; // ft
export const CIRRUS_FT = 29000;
export const CLIMB_FT_PER_PX = 35; // the clouds' rows (at distance 1)
export const LAND_FT_PER_PX = 50; // the ground's (it lies flatter, further off)
const CLIMB_NEAR = 0.5;
const CUMULUS_FAR = 10;
const CIRRUS_FAR = 10;
const LAND_FAR = 12;
// Calm, as the cruise: one row of the hills' whole approach in about 100 s at 250 kt, the clouds'
// rows a little slower (CUMULUS_PACE: about 130 s, as the sea of clouds' rows at FL360, which come
// on at the same rate). The height does the rest, as from a real cockpit: the higher above (or
// below) a layer, the further from the horizon and the smaller its near rows are drawn, so the
// slower it seems to pass. Nothing in the climb seems to pass more than about 1.4 times as fast as
// the sea of clouds in the cruise (tests/windscreen.test.mjs measures it).
export const CLIMB_ROW_RATE = FLOOR_RATE * 0.25;
// The brief fly-throughs: the middle of each puff of cloud we climb through, ft (about 150 ft
// either side: a few seconds of white at 2,500 ft a minute).
export const FLY_THROUGH = [6600, 7700];
const FLY_HALF = 150;
// How much of each layer shows in the climb, by altitude (ft). The sea of clouds comes as a deck
// seen from afar: first only its far rows, at the horizon; then, as we climb, its near edge comes
// towards us (floorReach: how far along its rows' approach it reaches, 0 to 1) until it lies under
// us, the hills and the scattered cloud showing nearer than its edge. field: the departure field's
// elevation (ft): the scattered cloud fades in from the ground, whatever its height.
export function climbLayers(alt, field = 0) {
  return {
    seaVisible: 1 - smooth((alt - 7000) / 1000),
    landVisible: smooth((alt - 4500) / 2000) * (1 - smooth((alt - 29000) / 2500)),
    cumulusVisible: smooth((alt - field - 300) / 1200) * (1 - smooth((alt - 24000) / 4000)),
    cirrusVisible: smooth((alt - 17000) / 4000) * (1 - smooth((alt - 31500) / 2500)),
    floorVisible: smooth((alt - 18500) / 1000),
    floorReach: smooth((alt - 19000) / 10000),
    whiteout: 0.85 * Math.max(...FLY_THROUGH.map((c) => bump(alt, c - FLY_HALF, c, c + FLY_HALF))),
    // The haze over the hills: a little low down, more and bluer the higher we are.
    landHaze: 0.12 + 0.48 * smooth((alt - 5000) / 20000),
    rightRangeVisible: smooth((alt - 11000) / 4000),
  };
}
// The Alps in the climb: far off at first (smaller, and still coming up from behind the hills),
// then as in the cruise (rangePose) from about 20,000 ft, the same at the top of the climb.
export const RANGE_RISE = 40; // px still hidden behind the hills when they first show
export function climbRangePose(alt) {
  const base = rangePose(alt);
  const rise = smooth((alt - 11000) / 9000);
  const far = 1 - 0.3 * (1 - smooth((alt - 15000) / 21000));
  return { rangeScale: base.rangeScale * far, rangeDrop: base.rangeDrop + RANGE_RISE * (1 - rise) };
}
// Where each climb layer's rows are drawn: eye (px at distance 1, negative above the horizon) and
// drop (px the whole layer sits below the horizon, as the sea of clouds' floorDrop, once well above it).
// hillsFt: how high the hills inland of the departure stand (its kit's look.hillsFt).
export function climbGeometry(alt, tops = NO_SCENERY.clouds.departure.tops, hillsFt = 0) {
  const drop = floorDrop(alt, tops);
  return {
    landEye: Math.max(0, alt - hillsFt) / LAND_FT_PER_PX,
    landDrop: drop,
    cumulusEye: (alt - CUMULUS_BASE) / CLIMB_FT_PER_PX,
    cumulusDrop: drop * smooth((alt - CUMULUS_BASE) / 6000),
    cirrusEye: (alt - CIRRUS_FT) / CLIMB_FT_PER_PX,
    cirrusDrop: drop * smooth((alt - CIRRUS_FT) / 4000),
  };
}
// The phases of the three layers' rows from the one the model keeps (each layer a little offset,
// so their rows don't arrive together).
export const CUMULUS_PACE = 0.75;
const climbPhases = (phase) => ({ landPhase: phase, cumulusPhase: CUMULUS_PACE * phase + 0.43, cirrusPhase: CUMULUS_PACE * phase + 0.17 });

// --- The arrival: fields, the landing runway, the slope lights ---------------
export const GLIDE_DEG = 3;
export const FT_PER_NM = 6076;
// Height above the runway: the radio altitude near the arrival, else the altitude above its field
// (the arrival kit's elevation).
export function heightAbove(state) {
  const ra = Number(state.radioAlt);
  return Number.isFinite(ra) ? Math.max(0, ra) : Math.max(0, (state.altitude ?? 0) - arrivalOf(state).elevation);
}
// The glide path crosses the threshold at 50 ft, so it meets the runway (and the slope lights
// stand) about 0.16 NM past it.
export const CROSSING_FT = 50;
const FT_PER_NM_ON_GLIDE = Math.tan((GLIDE_DEG * Math.PI) / 180) * FT_PER_NM; // about 318
export const PAPI_PAST_NM = CROSSING_FT / FT_PER_NM_ON_GLIDE;
// NM to the threshold: toGo, less the metres already past it (runwayM), so negative once over
// the runway; or, without toGo, where the 3° glide path puts us at this height.
export function distanceToGo(state) {
  const toGo = Number(state.toGo);
  if (!Number.isFinite(toGo)) return (heightAbove(state) - CROSSING_FT) / FT_PER_NM_ON_GLIDE;
  return toGo - (Number(state.runwayM) || 0) / 1852;
}
// The four slope lights (PAPI), left to right, the outer one first. Each shows white when we see it
// from above its angle: 2.5°, 2.83°, 3.17° and 3.5°. On the 3° path: two white, two red.
export const PAPI_ANGLES = [2.5, 2.83, 3.17, 3.5];
export function papiLights(height, toGo) {
  const angle = (Math.atan2(height, Math.max(0.02, toGo + PAPI_PAST_NM) * FT_PER_NM) * 180) / Math.PI;
  return PAPI_ANGLES.map((a) => (angle > a ? 'white' : 'red'));
}
// The approach picture uses the take-off runway's projection (E, K), seen from height: ground at
// distance z is drawn E x eyeRatio / z below the horizon, where eyeRatio is our eye height over the
// eye height on the ground. Distances are squeezed (APPROACH_UNITS per NM) and heights halved
// (HEIGHT_SQUASH), so the runway is a readable shape from a few miles out, yet the picture at
// touchdown is exactly the take-off runway's.
export const APPROACH_UNITS = 22; // runway units per NM on the approach
export const HEIGHT_SQUASH = 0.5;
export const EYE_FT = 16; // eye height on the ground
// How dark a ground whose colours are fixed goes (its veil's opacity, shapes.ground.darkens at most): none
// at the sunset's daylight (0.55) or brighter, all of it from 0.1 (between the dusk and the night), in fiftieths.
export const fieldsDarkAt = (daylight, darkens = 0) => Math.round((Number(darkens) || 0) * smoothDark((0.55 - (Number.isFinite(daylight) ? daylight : 1)) / 0.45) * 50) / 50;
const smoothDark = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
export const eyeRatio = (height) => (EYE_FT + HEIGHT_SQUASH * Math.max(0, height)) / EYE_FT;
// The town's rows (the arrival's map) widened as we come down below TOWN_STRETCH_FT: with the heights
// squeezed (HEIGHT_SQUASH) the ground's rows hardly grow from 3,000 ft to short final, and the town's
// blocks, unlike fields, have a size the eye knows: at 480 ft they looked like a tiled floor beside the
// runway (stage 3's second sheet, the critic). Real ground at a fixed place on the glass is as many times
// wider as we are lower; a part of that (the power TOWN_STRETCH_POW), up to TOWN_STRETCH_MAX times. Only
// across, so the blocks seen low are wide and shallow, as they are, and the avenues still meet on the
// horizon (every row stretched alike about the same point).
export const TOWN_STRETCH_FT = 2500;
export const TOWN_STRETCH_POW = 0.6;
export const TOWN_STRETCH_MAX = 4;
export const townStretch = (height) => Math.min(TOWN_STRETCH_MAX, Math.max(1, (TOWN_STRETCH_FT / Math.max(1, height)) ** TOWN_STRETCH_POW));
// The town far off calmed (Remy's polish of 27 Nov, after stage 3's sheet: "the town near the horizon is a
// fine speckle"): far rows' blocks, streets and roofs are a pixel or two wide and shimmer as they stream,
// so a town row's detail fades towards the town's base (the blocks' average colour) the further it is,
// from TOWN_CALM_FROM (row distance, FIELD_EYE units / px) to TOWN_CALM_AT, down to 1 - TOWN_CALM of it:
// a soft, even texture on the horizon, the grid coming out of it as it nears. (Its opacity only, in steps
// of 1/40, too small to see: a row's opacity is written a few dozen times on its way in, no new shapes.)
export const TOWN_CALM_FROM = 1.2;
export const TOWN_CALM_AT = 4;
export const TOWN_CALM = 0.5;
export const TOWN_WARM = 0.12;
export const townDetail = (z) => 1 - TOWN_CALM * smooth((z - TOWN_CALM_FROM) / (TOWN_CALM_AT - TOWN_CALM_FROM));
// The fields stream towards us like the cloud floor's rows, but they are the same ground as the
// runway: a row drawn d px below the horizon is at the runway's distance FIELD_EYE x eyeRatio / d
// (runway units), and it comes closer exactly as the runway does (createSceneModel moves them
// together). Each row is a strip of ground at its own distance; descending, the ground beyond the
// aiming point spreads out towards the horizon, and the ground before it towards us, as it does
// from a real cockpit. fieldPhase (with FIELD_RATE and fieldPace) is the old even stream, kept
// for sceneParams called without the model.
export const FIELD_RATE = 1 / (25 * 140);
export const fieldPace = (height) => Math.min(1.6, Math.max(0.08, 1500 / Math.max(1, height)));
export const FIELD_FAR = 10;
export const FIELD_NEAR = 0.6;
// A row passing under the nose is put back (moveGround) only once it is nearer than FIELD_LEAVE, its
// top FIELD_LEAVE_PX below the horizon: past anything a window shows (the side window in a 30° bank
// with the nose 2° down shows about 1,010 px; the full view 285 px level, about 650 at 30°). Put back
// at FIELD_NEAR (150 px), it went while the full view or a bank still showed it, and the near rows
// under it took its place at once: the bottom strip of fields re-dealt from one second to the next
// (Montréal's stage 3 sheet, 25 NM). Nearer than FIELD_NEAR a row goes on calmer than true
// perspective (each step the same share of its distance, the share true perspective gives at
// FIELD_NEAR: no kink in its speed there, and never faster than real below), and it is no row of the
// view's gaps (moveGround). (Until 22 Dec that was also the near rows' pace, so it slid with them;
// they are calmer now, GN_MATCH, and it slides over them a little faster, still slower than real.)
// The rows' spacing is their whole way (FIELD_FAR to FIELD_NEAR, then the calmer way on to
// FIELD_LEAVE) over their number, so each comes back at the far end just as the nearest leaves (any
// other spacing leaves one gap in eight wider, which is then filled mid-view).
// The arrival's near rows' pace (groundNearStep): all of them come nearer by the same share of their
// distance (they stay evenly spaced in its log, so they cover the ground), the share true perspective
// gives ground GN_MATCH away (FIELD_EYE / GN_MATCH = 45 px below the horizon). Rows further off move
// faster than real by their distance over GN_MATCH, nearer ones slower. Until 22 Dec it was FIELD_NEAR
// (150 px): the near rows seen between the far rows, 20 to 100 px down, streamed 1.5 to 7.5 times
// faster than the far rows beside them (Remy's note on Bermuda → St Maarten, 21 Dec: "the ground seems
// going too fast"; docs/2026-12-22-island-rows/). Descending, the eye's fall works against that calmed
// pace (on the 3° glide, heights halved, ground about 2.2 away stands still): groundNearStep keeps them
// coming on at no less than GN_DESCENT_FLOOR of their level pace.
export const GN_MATCH = 2;
export const FIELD_LEAVE_PX = 1125;
export const FIELD_LEAVE = FIELD_EYE / FIELD_LEAVE_PX;
export const FIELD_GAP = (FIELD_FAR - FIELD_NEAR + FIELD_NEAR * Math.log(FIELD_NEAR / FIELD_LEAVE)) / FIELD_ROWS; // between rows, in FIELD_EYE / px
const FIELD_FADE_IN = 1.5; // s: a row put back in the middle of the view fades in
// A gap this many times the even spacing gets a row put back into it (level, the rows stay even).
const FILL_GAP = 1.3;
// The city on the horizon (the arrival kit's look.city): its centre `north` NM north and `west` NM
// west of the landing runway's threshold, the final course coming in from `finalFrom` degrees, so
// the city lies off to one side. Seen from toGo NM out along that line, it is this far away; it is
// drawn full size from about 5 NM out (where it is as close as on the ground at the airport), and
// smaller further out, shrinking towards a point on the horizon (its pivotX, px): far away, it is
// nearer the nose. (The skyline's art: windscreen-art.js, the city's skyline id.)
export const cityNearNm = (city) => Math.hypot(city.west, city.north);
export function cityDistance(toGo, city) {
  const d = Math.max(0, Number(toGo) || 0);
  return Math.hypot(city.west + d * Math.sin((city.finalFrom * Math.PI) / 180), city.north - d * Math.cos((city.finalFrom * Math.PI) / 180));
}
// Never below a quarter size, so the far-off city still reads on the haze line. No city: 1.
export const CITY_SMALLEST = 0.25;
export const parisScale = (toGo, city) => (city ? Math.max(CITY_SMALLEST, Math.min(1, cityNearNm(city) / cityDistance(toGo, city))) : 1);
// The skyline's transform: scaled about (pivotX, its base on the horizon), then panned.
export function parisTransform(shift, k, pivotX) {
  if (k > 0.999) return `translate(${R(shift)} 0)`;
  return `translate(${R(shift + pivotX * (1 - k))} ${R(PARIS_BASE * (1 - k))}) scale(${k.toFixed(3)})`;
}

// --- The taxi: the route's centreline in perspective, signs, markings ------
// The taxi view is drawn in metres along the systems' taxi route (taxiPlace): ground d metres ahead
// and x to the side is at CX + F x / d, HORIZON + F EYE / d. Far scenery pans opposite the heading
// change at F px per radian, so the mountains and the centreline turn together.
export const TAXI_F = TAXI_FOCAL;
export const EYE_M = 5; // eye height above the taxiway
export const PAN_PER_DEG = (TAXI_F * Math.PI) / 180; // about 8 px per degree
const TAXI_LOOK = 340; // metres ahead drawn
const TAXI_NEAR = 6; // metres: nearer than this is under the nose
const TAXI_HALF = 11.5; // the taxiway's half-width
export const SIGN_BEFORE = 35; // metres before the turn, a sign for it
const SIGN_SIDE = -17; // signs stand on the left, past the edge lights
// A straight taxiway, when the systems have no route (old callers).
const STRAIGHT = [{ taxiway: '', turn: 'straight', length: 100000 }];
const RUNWAY_HALF = 22.5;

// --- The departure's ground, from where we stand and where we point ---------
// From the stand to the holding point the taxi view draws the ground (the departure's taxi set,
// shown all the way), seen from the eye's pose in the taxi route's frame (systems.js taxiPlace:
// metres from the route's start, where the push back ends, heading 0 along its start heading).
// On the stand and pushing back the eye is on the line from the stand to the route's start: the
// stand PUSH_BACK_M metres from it along the stand's heading, the terminal's front
// STAND_TERMINAL_M ahead of the stand (where its art's base sits on the taxi view's ground, 36 px
// below the horizon). The push moves us back along that line and turns us (the systems' heading),
// both eased as the systems turn us (PUSH_TURN_SECONDS).
export const PUSH_BACK_M = 50;
export const STAND_TERMINAL_M = 64;
// The terminal fades into the morning haze as we taxi away, gone before the runway whatever the
// airport: from TERMINAL_HAZE[0] to TERMINAL_HAZE[1] of its distance from the holding point.
export const TERMINAL_HAZE = [0.55, 0.95];
// The terminal's art about its middle at full size, px: from its jet bridge on the left to its right end.
const TERMINAL_LEFT_PX = 880;
const TERMINAL_RIGHT_PX = 680;
// Out of sight past these x (px, world): the windscreen, and the side window further right (it
// shows about a third of the windscreen's width more, past the pillar, in the wide layout).
export const SEEN_FROM = -40;
export const SEEN_TO = W + 600;
const rad = (deg) => (deg * Math.PI) / 180;
// A pose's point lat m to its right and ahead m in front, in the route's frame.
const offsetPose = (pose, lat, ahead) => {
  const r = rad(pose.heading);
  return { x: pose.x + lat * Math.cos(r) + ahead * Math.sin(r), y: pose.y - lat * Math.sin(r) + ahead * Math.cos(r) };
};
// The eye on the stand or pushing back (the route's frame): start, the route's start heading
// (absolute); heading, the heading drawn (absolute).
export function pushPose(state, start, heading, dep) {
  const u = smooth((Number(state.pushT) || 0) / PUSH_TURN_SECONDS);
  const g = { x: 0, y: 0, heading: wrap180(dep.gateHeading - start) };
  return { ...offsetPose(g, 0, PUSH_BACK_M * (1 - u)), heading: wrap180(heading - start) };
}
// The terminal from the eye (the route's frame), drawn facing groundHeading (absolute): its
// sideways place (px from the middle, by its bearing, as the hills pan), its size (by its
// distance) and how much of it shows (none once out of the windscreen and the side window,
// fading into the haze far off).
// holdM: the terminal's distance from the holding point (where the taxi out ends).
const TERMINAL_ROUND = 360 * PAN_PER_DEG;
export function terminalSeen(eye, start, groundHeading, dep, holdM = Infinity) {
  const front = offsetPose({ x: 0, y: 0, heading: wrap180(dep.gateHeading - start) }, 0, PUSH_BACK_M + STAND_TERMINAL_M);
  const [dx, dy] = [front.x - eye.x, front.y - eye.y];
  const d = Math.max(1, Math.hypot(dx, dy));
  const bearing = start + (Math.atan2(dx, dy) * 180) / Math.PI;
  const k = Math.min(1, STAND_TERMINAL_M / d);
  const x = wrap180(bearing - groundHeading) * PAN_PER_DEG;
  const seen = (at) => CX + at + TERMINAL_RIGHT_PX * k > SEEN_FROM && CX + at - TERMINAL_LEFT_PX * k < SEEN_TO;
  // Behind us it is drawn on one side (±180°), but it is wide: a part of it past 180° shows at the
  // other edge of the view too, a copy drawn a full turn away (terminalEcho: px, or 0 for none),
  // so it slides out of one edge and in at the other rather than popping.
  const echoAt = x > 0 ? -TERMINAL_ROUND : TERMINAL_ROUND;
  const echo = seen(x + echoAt) ? echoAt : 0;
  const inView = seen(x) || echo !== 0;
  const [near, far] = TERMINAL_HAZE.map((f) => f * holdM);
  const haze = Number.isFinite(holdM) ? 1 - smooth((d - near) / (far - near)) : 1;
  // terminalNear: how big and clear it is, wherever it is (how much of the hills it hides ahead). apronShown: how clear
  // the apron under it is (GATE_APRON), wherever we look.
  return { apronShown: haze, terminalVisible: inView ? haze : 0, terminalX: x, terminalEcho: echo, terminalY: 0, terminalScale: k, terminalRecede: 1 - k, terminalM: d, terminalNear: k * haze };
}
// The terminal's front from the holding point at the taxi out's end (m), worked out once per route.
const holdDistances = new WeakMap();
function terminalFromHold(route, turnM, start, dep) {
  if (route === STRAIGHT || !route?.length) return Infinity;
  const key = `${turnM}|${start}|${dep.gateHeading}`;
  let byKey = holdDistances.get(route);
  if (!byKey) holdDistances.set(route, (byKey = new Map()));
  if (!byKey.has(key)) {
    const out = route.filter((L) => !L.lineUp);
    const hold = taxiPlace(out, taxiLength(out), turnM);
    const front = offsetPose({ x: 0, y: 0, heading: wrap180(dep.gateHeading - start) }, 0, PUSH_BACK_M + STAND_TERMINAL_M);
    byKey.set(key, Math.hypot(front.x - hold.x, front.y - hold.y));
  }
  return byKey.get(key);
}
const NO_TERMINAL = { apronShown: 0, terminalVisible: 0, terminalX: 0, terminalEcho: 0, terminalY: 0, terminalScale: 1, terminalRecede: 0, terminalM: Infinity, terminalNear: 0 };

// The departure's apron, metres beside the taxiway we push back onto (towards the terminal; first past its other edge)
// and along it, either way from where the push back ends: past the stand and the terminal, which stand beside it. Wide,
// because the terminal is drawn turned to us wherever we are and by its bearing: its foot and its bridge's stand on
// it all through the push back, and never on the sea after it (Bermuda's). Square to the taxiway, so it ends straight
// across it, both sides at once: cornered beside it, it left chips of grass and snow along the taxiway's far end. In
// the apron's colour of the arrivals (the taxi view's own path for theirs), on the ground, under the taxiway: without
// it the stands stood on the plain grass, and at Bermuda the sea went on under the terminal. It fades with the terminal
// as we taxi away (apronShown), gone before the runway.
export const GATE_APRON = [[-20, -320], [245, -320], [245, 320], [-20, 320]];

// What stands along the route: the signs (a location and direction board SIGN_BEFORE m before each
// turn off a taxiway, the red runway signs at the holding points), the holding points and the
// runways. airport: the airport's facts (src/airports.js: departureFacts or arrivalFacts). Its
// crossings: a runway across a taxiway (its holding point `hold` m in, the runway 45 m wide, centred
// `centre` m in). The departure's end: past the route's end, the take-off runway (its lineUp: the
// holding point just ahead of where we stop, the runway beyond). The arrival's end is the stand: the
// terminal is drawn ahead of it (standPaths).
const featuresMade = new WeakMap(); // route -> WeakMap(airport -> Map(turnM -> features))
export function taxiFeatures(route, turnM, airport) {
  if (!route) return makeFeatures(route, turnM, airport);
  let byRoute = featuresMade.get(route);
  if (!byRoute) featuresMade.set(route, (byRoute = new WeakMap()));
  let made = byRoute.get(airport);
  if (!made) byRoute.set(airport, (made = new Map()));
  if (!made.has(turnM)) made.set(turnM, makeFeatures(route, turnM, airport));
  return made.get(turnM);
}
// Worked out once per route (taxiFeatures keeps them): the windscreen draws every frame.
function makeFeatures(route, turnM, airport) {
  const legs = taxiLegs(route, turnM);
  const signs = [];
  const holds = [];
  const runways = [];
  // The take-off runway past the holding point, where the taxi out ends (or the line-up starts):
  // drawn straight on from there (pose), whichever way the line-up then turns.
  const lu = airport.lineUp;
  const outRoute = (route ?? []).filter((L) => !L.lineUp);
  let takeoff = null;
  if (lu && legs.length) {
    const end = lineUpFrom(route) ?? legs.at(-1).to;
    const at = taxiPlace(outRoute, end, turnM);
    const ahead = (d) => ({ ...at, ...shift(at, d) });
    takeoff = { end, pose: ahead(lu.centre), hold: ahead(lu.hold) };
  }
  // A crossing of a runway the kit places beside the take-off runway (its `at`) is where the route
  // meets that runway's centreline as drawn (one place for both: the kit's `left`), its holding
  // point as far before it as the kit's crossing says (centre less hold); else the kit's metres.
  const crossingAt = (L, cross) => {
    const other = takeoff && (airport.others ?? []).find((o) => o.runway === cross.runway);
    if (!other) return L.from + cross.centre;
    const c = takeoff.pose;
    const r = rad(c.heading);
    const across = (m) => { const q = taxiPlace(outRoute, m, turnM); return (q.x - c.x) * Math.sin(r) + (q.y - c.y) * Math.cos(r); };
    const want = (lu.turn === 'left' ? -1 : 1) * other.left;
    const [m1, m2] = [L.from + cross.centre, L.from + cross.centre + 10];
    const [f1, f2] = [across(m1), across(m2)];
    const m = Math.abs(f2 - f1) > 1e-6 ? m1 + ((want - f1) * (m2 - m1)) / (f2 - f1) : m1;
    return m > L.from && m < L.to ? m : m1;
  };
  legs.forEach((L, i) => {
    if (i > 0 && L.sign && !L.lineUp) {
      const prev = legs[i - 1];
      signs.push({ kind: 'turn', at: Math.max(prev.from + 10, L.from - SIGN_BEFORE), here: prev.taxiway, next: L.taxiway, dir: L.turn });
    }
    for (const cross of airport.crossings ?? []) {
      if (L.taxiway !== cross.taxiway) continue;
      const centre = crossingAt(L, cross);
      const at = centre - (cross.centre - cross.hold);
      holds.push({ at, runway: cross.runway });
      signs.push({ kind: 'runway', at, text: cross.runway });
      runways.push({ at: centre, runway: cross.runway, crossing: true });
    }
  });
  if (takeoff) {
    holds.push({ at: takeoff.end + lu.hold, runway: airport.runway, pose: takeoff.hold });
    signs.push({ kind: 'runway', at: takeoff.end + lu.hold, text: airport.runway });
    runways.push({ at: takeoff.end + lu.centre, runway: airport.runway, pose: takeoff.pose, takeoff: true });
  }
  return { signs: signs.sort((a, b) => a.at - b.at), holds, runways, lineUpFrom: lineUpFrom(route) };
}
// The signs to show from m metres along: those ahead, nearest first (the two nearest boards
// and the nearest runway sign).
export function signsAhead(features, m) {
  const ahead = features.signs.filter((sg) => sg.at - m > TAXI_NEAR && sg.at - m < TAXI_LOOK);
  return { boards: ahead.filter((sg) => sg.kind === 'turn').slice(0, 2), runway: ahead.find((sg) => sg.kind === 'runway') ?? null };
}
// Taxiway letters spoken, for the label: C1 is Charlie 1.
const PHONETIC = { A: 'Alpha', B: 'Bravo', C: 'Charlie', D: 'Delta', E: 'Echo', F: 'Foxtrot', G: 'Golf', H: 'Hotel', K: 'Kilo', L: 'Lima', M: 'Mike', N: 'November', P: 'Papa', Q: 'Quebec', R: 'Romeo', S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', Y: 'Yankee', Z: 'Zulu' };
const spoken = (taxiway) => String(taxiway).replace(/^([A-Z])(\d*)$/, (all, l, d) => (PHONETIC[l] ? `${PHONETIC[l]}${d ? ` ${d}` : ''}` : all));

// The docking board at the head of the stand at the arrival, on a mast the stand's board metres
// past the stop mark (its kit), drawn DOCK_BOARD_SCALE times life size so it reads from the seat
// (poster style).
export const DOCK_BOARD_SCALE = 2.8;
export const DOCK_SLOW_M = 3; // the last metres: SLOW, and the distance to a tenth
const STEER_M = 0.12; // off the lead-in line by more than this, an arrow says which way to steer
// What the board shows, from the metres to the stop mark (the systems' dockM), how far right of the
// lead-in line we are (m), whether we're stopped on the mark, and the stand's creep (the kit's dock,
// metres). Before the countdown (more than the creep to go): the aircraft's designator, and a full
// closing bar. Then the metres counting down (rounded), the bar shrinking with them, an arrow
// towards the line when off it; in the last 3 m, SLOW and tenths; on the mark, STOP. mode: 'type',
// 'count', 'slow' or 'stop'; arrow: -1 steer left, 1 right, 0 none.
// type: the designator the board shows, from the aircraft file (scene1/aircraft/<id>/aircraft.json:
// type, read by src/aircraft.js) — the one name of the aircraft a player sees today. Never a name
// written in here: renaming the aircraft is that file alone (AGENTS.md: nothing public carries a
// real trademark; tests/names.test.mjs fails if any code writes one).
export function dockBoard(dockM, sway = 0, docked = false, creep = 0, type = '') {
  if (docked) return { mode: 'stop', top: '', digits: '', bar: 0, arrow: 0 };
  if (!(dockM <= creep + 0.05)) return { mode: 'type', top: type, digits: '', bar: 1, arrow: 0 };
  const arrow = Math.abs(sway) > STEER_M ? -Math.sign(sway) : 0;
  const slow = dockM < DOCK_SLOW_M;
  return {
    mode: slow ? 'slow' : 'count',
    top: slow ? 'SLOW' : type,
    digits: slow ? Math.max(0, dockM).toFixed(1) : String(Math.round(dockM)),
    bar: creep > 0 ? clamp01(dockM / creep) : 0,
    arrow,
  };
}

// The taxi's numbers for sceneParams: which route, how far along (view.taxiM, smoothed by the
// model, else the systems' own), where that puts us, and the pan.
// Lining up at the departure: the take-off phase, still taxiing and not yet lined up on the runway.
export const liningUp = (phase, state) => phase === 'takeoff' && state.taxiing === true && state.linedUp !== true && !state.airborne && Boolean(state.taxiRoute);
// The arrival's roll-out: the landing picture (the runway, the fields) gives way to the taxi view
// (the airport's own grass, its skyline, the taxiway off the runway) over ROLLOUT_BLEND_M metres,
// done EXIT_SOLID_M before the exit, as we slow down: by where we are on the runway, never by the
// phase. The exit itself (the taxi route's start: its lead-off line curving off the centreline, the
// taxiway and its edge lights) comes into view from EXIT_SEEN_M[0] metres before it, all there by
// EXIT_SEEN_M[1], so the taxiway is in view, solid, well before we turn onto it.
export const ROLLOUT_BLEND_M = 520;
export const taxiBlend = (toExit) => 1 - smooth(Math.max(0, toExit - EXIT_SOLID_M) / ROLLOUT_BLEND_M);
export const EXIT_SEEN_M = [750, 350];
// (Rolled past it without turning off, it goes as it falls behind us.)
export const exitSeen = (toExit) => (1 - smooth((toExit - EXIT_SEEN_M[1]) / (EXIT_SEEN_M[0] - EXIT_SEEN_M[1]))) * smooth((toExit + 60) / 60);
export const ROUTE_FADE_M = 60;
export const EXIT_LEAD_M = 60;
const ALPS_GONE = 1e9; // (seconds of cruise: long past)
// The Alps in the cruise: in view for its first ten minutes, then fading (by the seconds since it
// began; none without them: a chapter jump into the arrival).
const alpsByCruise = (cruiseT, sc = NO_SCENERY) => (sc.alps && Number.isFinite(cruiseT) ? 1 - smooth((cruiseT - 600) / 300) : 0);
// The picture's phase: the top of descent once we are on the way down is the descent's picture
// (view.descending, the model's: below the level we cruised at; else a descent rate), so the
// picture follows the aircraft, not the chapter (the descent may start long before its chapter).
export function picturePhase(phase, view, state) {
  const descending = view.descending ?? (Number(state.vs) || 0) < -300;
  return phase === 'top-of-descent' && state.airborne && descending ? 'descent' : phase;
}
// On the ground at the departure, from the stand to the line-up (not the take-off roll).
export const onDepartureGround = (phase, state) => !state.airborne && (AT_DEPARTURE_STAND.includes(phase) || phase === 'taxi-out' || liningUp(phase, state));
function taxiParams(ch, view, state) {
  const lining = liningUp(ch, state);
  const nice = onDepartureGround(ch, state); // the departure's ground: the stand, the push, the taxi, the line-up
  // Rolling out at the arrival, before the taxi in: on the runway, towards the exit (the kit's); the
  // taxi in once we turn off (cleared, at the exit or wherever we are past it: src/systems.js).
  const arr = arrivalOf(state);
  const rolledM = Math.max(0, Number(state.runwayM) || 0);
  const begun = state.taxiM > 0 || (state.taxiing === true && !(arr.exitM - rolledM > 0.5 && state.touchdown === true));
  const onRoute = AFTER_LANDING.includes(ch) && state.taxiRouteName === 'in' && begun; // the arrival's
  const rollingOut = !onRoute && onTheGround(ch, state) && Number.isFinite(arr.exitM);
  const orly = onRoute || rollingOut;
  const routes = state.taxiRoutes ?? {};
  const route = (rollingOut ? routes.in : state.taxiRoute ?? (nice ? routes.out : routes.in)) ?? STRAIGHT;
  const turnM = state.taxiTurnM ?? 40;
  const m = rollingOut ? 0 : Math.max(0, Number(view.taxiM ?? state.taxiM) || 0);
  const at = taxiPlace(route, m, turnM);
  const total = taxiLength(route);
  const legs = taxiLegs(route, turnM);
  const kit = orly ? arrivalOf(state) : departureOf(state);
  const features = taxiFeatures(route, turnM, kit);
  const crossing = features.runways.find((r) => r.crossing && Math.abs(m - r.at) < RUNWAY_HALF + 20 && r.at < total);
  const wobble = 1 - Math.sin(Math.PI * Math.abs(at.turn));
  // Onto the stand at the arrival the wander dies away: we arrive on the lead-in line. Lining up at
  // the departure, the same onto the centreline.
  const dockM = Math.max(0, Number(state.dockM) || 0);
  const docked = onRoute && state.docked === true;
  const lineUpAt = features.lineUpFrom;
  const settle = orly ? (docked ? 0 : clamp01(dockM / 30)) : lineUpAt !== null && lineUpAt !== undefined ? clamp01((total - m) / 60) : 1;
  const sway = settle * wobble * (0.35 * Math.sin(m / 41) + 0.15 * Math.sin(m / 13.7)) || 0;
  // The heading on the ground: the systems' taxi start heading plus the turns so far (drawn).
  const start = rollingOut ? finalCourse(state) : Number.isFinite(state.taxiStartHeading) && state.taxiRouteName ? state.taxiStartHeading
    : orly ? 0 : taxiOutStart(route === STRAIGHT ? [] : route.filter((L) => !L.lineUp), turnM, kit);
  // The arrival: where the landing runway lies in the route's frame (the route starts where we turn
  // off it: the exit, or where we stopped on it), and how far we are from the exit.
  const runwayM = rolledM;
  const offRunway = onRoute ? runwayM : arr.exitM;
  // Rolling out, the ground is drawn `stretch` life size (the landing roll's: rollStretch, the model's,
  // life size by the exit), from where the model has us on the runway (rollM): the exit ahead, its
  // metres to go drawn that much nearer, and the route's paint coming into view (exitSeen).
  const stretch = rollingOut && Number.isFinite(view.groundStretch) ? view.groundStretch : 1;
  const eyeM = rollingOut && Number.isFinite(view.rollM) ? view.rollM : runwayM;
  const toExit = arr.exitM - runwayM;
  // (Turned off at the exit, its paint was in view already; turned off short of it, it comes into
  // view as we taxi it.)
  const routeSeen = onRoute ? Math.max(smooth(m / ROUTE_FADE_M), exitSeen(arr.exitM - offRunway)) : rollingOut ? exitSeen(toExit) : 0;
  // (Never more than the metres rolled since the touchdown allow, should we touch down near or
  // past the exit.)
  const blend = taxiBlend(toExit) * smooth((runwayM - (Number(state.touchdownM) || 0)) / ROLLOUT_BLEND_M);
  // The eye, in the route's frame: on the route (swaying a little), or on the stand and pushing back.
  const hr = rad(at.heading);
  const onStand = nice && !state.taxiRouteName;
  const drawn = Number.isFinite(view.heading) ? view.heading : Number.isFinite(state.heading) ? state.heading : kit.gateHeading ?? 0;
  const eye = onStand ? pushPose(state, start, drawn, kit)
    // (Past the exit the eye is where it is: what lies ahead is drawn from it, stretched.)
    : rollingOut ? { x: 0, y: (arr.exitM > eyeM ? stretch : 1) * (eyeM - arr.exitM), heading: wrap180(drawn - start) }
      : { x: at.x + sway * Math.cos(hr), y: at.y - sway * Math.sin(hr), heading: at.heading };
  const groundHeading = start + eye.heading;
  return {
    // The taxi view: all the way on the departure's ground, and on the ground at the arrival.
    taxiVisible: nice || orly ? 1 : 0,
    // At the arrival its own ground (the airport's grass, its skyline: taxiGround) comes in over the
    // last ROLLOUT_BLEND_M before the exit (taxiBlend), the fields going; turned off the runway
    // sooner (cleared early), the rest of it over the first ROUTE_FADE_M. From the touchdown the
    // landing runway is the taxi view's to draw (landingDrawer), the landing picture's marks
    // (landingMarks) where that picture puts them ('live': they stream by as the landing picture
    // streams its ground), until its ground has all come in or we turn off ('fixed': the marks stay
    // where they were then, on the ground, as we taxi off).
    taxiGround: !orly ? 1 : rollingOut ? blend : 1 - (1 - blend) * (1 - routeSeen),
    landingDrawer: !orly ? null : onRoute || blend >= 0.999 ? 'fixed' : 'live',
    // How much of the route's own paint, lights, signs and buildings shows (taxiRouteSeen): at the
    // arrival the route starts wherever we turn off the runway, so it comes into view as we taxi it.
    taxiRouteSeen: orly ? routeSeen : 1,
    arrivalTaxi: onRoute,
    // (Rolling out, its far end where the stretched ground has it: eye.y is eyeM, drawn stretch life
    // size; its threshold, behind us, where the marks are counted from.)
    landingRunway: orly && Number.isFinite(offRunway) ? { from: -offRunway, to: eye.y + Math.min(stretch * ((arr.length || eyeM + 1000) - eyeM), rollLinesMin(view.rollLines, arr.length || eyeM + 1000)) } : null,
    // Where the eye is on the landing runway, metres past its threshold as the taxi view draws it.
    landingEyeM: orly && Number.isFinite(offRunway) ? offRunway + eye.y : null,
    // The arrival kit's frame (metres past the landing runway's threshold, a) in the route's (y):
    // rolling out y = eyeY + s (a - eyeM), drawn s life size from where we are (eyeM); on the route
    // life size from where it starts. Either way no further than the roll ever drew it (lines, the
    // model's rollLines: frameAhead), so nothing ahead moves away as the stretch grows. On the route
    // the far side settles back to life size as we taxi on towards it (relax: the roll's
    // lines let go by ROUTE_RELAX of the metres we have come forward), so what we taxi up to (the
    // stands, the terminal) is where the route is, never drawn short of it: we never taxi into it.
    // The arrival kit's airfield as drawn, from the air and on the ground: the stands in the way of
    // the taxi in empty (parkedClear).
    arrivalField: parkedClear(arrivalOf(state), routes.in ?? null, turnM),
    arrivalFrame: !orly ? null : rollingOut ? { s: stretch, eyeY: eye.y, eyeM, lines: view.rollLines ?? null } : { s: 1, eyeY: 0, eyeM: offRunway, lines: view.rollLines ?? null, relax: ROUTE_RELAX * routeGained(route, m, turnM) },
    liningUp: lining,
    lineUpFrom: lineUpAt ?? null,
    // Which airport's taxi: 'departure' or 'arrival' (taxiSide), its kit's id and facts (taxiKit).
    taxiSide: orly ? 'arrival' : 'departure',
    taxiAirport: kit.id,
    taxiKit: kit,
    taxiGroundHeading: groundHeading,
    taxiEye: eye,
    ...(nice ? terminalSeen(eye, start, groundHeading, kit, terminalFromHold(route, turnM, start, kit)) : NO_TERMINAL),
    taxiRoute: route, taxiTurnM: turnM, taxiM: m, taxiFeatures: features,
    taxiHeading: at.heading, taxiLeg: at.leg, taxiTurn: at.turn,
    taxiway: legs[at.leg]?.taxiway ?? '',
    taxiCrossing: crossing ? crossing.runway : null,
    taxiDone: m >= total - 0.5 && state.taxiDone === true,
    // A gentle wander either side of the centreline on the straights, metres right.
    taxiSway: sway,
    // The arrival: the docking board, and where we are on the stand.
    dock: onRoute ? dockBoard(dockM, sway, docked, kit.dockM, aircraftOf(state).type) : null,
    dockM: onRoute ? dockM : null,
    docked,
    pan: -eye.heading * PAN_PER_DEG || 0,
  };
}

// --- Turns: the scenery banks and slides ------------------------------------
// The world rotates by the bank (the cockpit frame stays put). Each phase's picture is drawn for
// a heading (phaseHeading); turned away from it, the scenery slides sideways PAN_PER_DEG px per
// degree, opposite the turn, the same rate as the taxi's pan, wrapping round at 360°. On the
// ground at the departure the picture's heading is the take-off runway's (its kit): the push back
// and the taxi turn us away from it, the line-up back onto it. The arrival's ground (the city, the
// fields, the landing runway) is drawn for the final course; the sea of clouds and the cloud layer, the same everywhere, slide by the
// turn so far (the model's `turned`) and wrap by their own pattern. In the air, the model moves
// the sun, the mountains and the sea only as the heading turns (sceneOffsets): a new phase's
// picture heading applies to a layer only while that layer is out of sight, so flying straight
// across a chapter change (or a skip) nothing slides.
// The final course: the route's runway's, else the arrival kit's landing runway heading (0 without).
export function finalCourse(state) {
  const end = state.route?.points?.at(-1);
  return end?.kind === 'runway' && Number.isFinite(end.course) ? end.course : arrivalOf(state).heading ?? 0;
}
// The route's own track for a phase in the air with no heading in the scenery: the cruise's, the
// track at the route's middle; the top of descent's and the descent's, the way from there to its end.
// (From the route as a whole, not from where we are, so it never changes under the picture.)
export function routeTrack(phase, state) {
  // The arrival's vector planned again (src/systems.js) is its last miles: the plan as a whole still.
  const route = state.route?.points?.[0]?.kind === 'vector' && state.plannedRoute ? state.plannedRoute : state.route;
  if (!route?.legs?.length || !(route.length > 0)) return null;
  const mid = positionAt(route, route.length / 2);
  return phase === 'cruise' ? mid.track : bearing(mid, route.points.at(-1));
}
// The heading a phase's picture is drawn for: the scenery's (headings); else from the approach the
// landing runway's, in the cruise and the descent the route's own track there, before that (on the
// ground at the departure, the take-off and the climb) the take-off runway's.
export function phaseHeading(phase, state) {
  const given = sceneryOf(state).headings;
  if (Object.hasOwn(given, phase)) return given[phase];
  if (FINAL.includes(phase)) return finalCourse(state);
  if (phase === 'cruise' || phase === 'top-of-descent' || phase === 'descent') {
    const track = routeTrack(phase, state);
    if (track !== null) return track;
  }
  return departureOf(state).heading;
}
export const slideFor = (heading, ref) => -wrap180(heading - ref) * PAN_PER_DEG || 0;
// x wrapped into [0, period).
export const wrapTo = (x, period) => ((x % period) + period) % period;

// (Some two hundred colours are mixed every frame, most from the same few: each one's numbers are kept once read, and a
// number's two letters looked up, not made again.)
const RGB = new Map();
const hexToRgb = (hex) => {
  let c = RGB.get(hex);
  if (!c) {
    if (RGB.size >= 4096) RGB.clear(); // (the mixed ones mixed again change with the light)
    RGB.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))));
  }
  return c;
};
const HEX = Array.from({ length: 256 }, (_, v) => v.toString(16).padStart(2, '0').toUpperCase());
export function mixColor(a, b, t) {
  const [ca, cb] = [hexToRgb(a), hexToRgb(b)];
  const u = clamp01(t);
  const at = (i) => HEX[Math.round(ca[i] + (cb[i] - ca[i]) * u)] ?? 'NAN';
  return `#${at(0)}${at(1)}${at(2)}`;
}
export function keyframeColor(stops, tod) {
  if (stops.length < 2) return stops[0];
  const x = Math.min(stops.length - 1, Math.max(0, tod));
  const i = Math.min(stops.length - 2, Math.floor(x));
  return mixColor(stops[i], stops[i + 1], x - i);
}

// The time of day: where between the scenery's colour sets the picture is (0 the first set, 1 the
// second...), from its light table by phase ([from, to, seconds, hold]: from, held for hold seconds,
// then easing towards to). since: { tod, at } to go on from the time of day drawn when the phase began
// (tod, at its phaseTime `at`) rather than the phase's own start, so the light never jumps at a phase
// change (createSceneModel keeps it); without it, the phase's own start (a chapter jump).
export const pushReleased = (phase, state) => phase === 'pushback' && state.parkbrake === 'released';
export function timeOfDay(phase, phaseTime, state, since = null) {
  const sc = sceneryOf(state);
  let [from, to, tau, hold = 0] = lightFor(sc, knownPhase(phase));
  if (pushReleased(phase, state) && sc.light.pushReleased) [from, to, tau, hold = 0] = sc.light.pushReleased;
  let t = phaseTime;
  if (since && Number.isFinite(since.tod)) [from, t] = [since.tod, phaseTime - since.at];
  let tod = from + (to - from) * ease(t - hold, tau);
  if (phase === 'takeoff' && state.rotated && sc.light.afterRotation) tod += sc.light.afterRotation * smooth((state.t - state.rotateT) / 40);
  return tod;
}

// A flight whose light follows the clock (its scenery's light.clock, src/light-clock.js): where it
// is in the robot's flight, in seconds from the gate (src/light-clock.js lightPlace; seconds: the
// seconds into its chapter, view.chapter, else the first), or null without the robot's timeline.
export function lightSeconds(sc, view, state, seconds) {
  const chapter = view.chapter ?? sc.flightTimeline?.chapters?.[0]?.id;
  return lightPlace(sc.flightTimeline, { chapter, phaseTime: seconds, toGo: clockToGo(state) ?? 0 });
}

// The sun on its real side (a scenery with sun: "real", src/light-clock.js clockBearing; Bermuda stage 2).
// Where the light's clock puts the flight (minutes from the gate), as the light itself reads it.
export function lightMinutes(sc, view, state) {
  return (Number.isFinite(view.lightClock) ? view.lightClock : lightSeconds(sc, view, state, chapterTime(view)) ?? 0) / 60;
}
// The sun's bearing now (degrees true): the model's, eased (view.sunBearing), else the timeline's at the
// light's place. null without the real sun.
export function sunBearingNow(sc, view, state) {
  if (!sc.sun) return null;
  return Number.isFinite(view.sunBearing) ? view.sunBearing : clockBearing(sc.sun.bearing, lightMinutes(sc, view, state));
}
// The sun's slide (px, as sunShift: the sun is drawn at SUN_X + it) for a sun at that bearing, seen from
// the heading drawn (bearingShift: the taxi's own heading on the ground, the aircraft's in the air).
export const realSunShift = (bearingShift) => bearingShift - (SUN_X - CX);
// The sun's height seen above the sea's horizon (degrees) for a light: the family's sunScale read backwards
// (the light is the real sun's, tools/make-light.mjs), held at its ends.
export function sunSeenAt(scale, tod) {
  if (!Array.isArray(scale) || !scale.length) return 0;
  if (tod <= scale[0][1]) return scale[0][0];
  for (let i = 1; i < scale.length; i++) {
    const [d1, l1] = scale[i];
    const [d0, l0] = scale[i - 1];
    if (tod <= l1 && l1 > l0) return d0 + ((d1 - d0) * (tod - l0)) / (l1 - l0);
  }
  return scale.at(-1)[0];
}
// The departure sea's glints (n.glints, a few short strokes on the water just under the horizon, below the sun) are a
// low sun's: under a sun higher than about 10° its glitter lies far below the horizon, behind the glareshield (as the
// islands' glitter path, src/islands.js sunPathAmount). Whole up to GLINTS_LOW[0] px of sun height, none from
// GLINTS_LOW[1]. (Every flight that drew them before 21 Dec had its sun at or under the horizon over that sea: Nice's
// dawns; Bermuda's departure, its sun 34° up, has none.)
export const GLINTS_LOW = Object.freeze([60, 120]);
export const lowSunGlints = (elevation) => 1 - smooth(((Number(elevation) || 0) - GLINTS_LOW[0]) / (GLINTS_LOW[1] - GLINTS_LOW[0]));
// The sun's own height now (degrees above the true horizon), for a light that is the author's (the scenery's
// light.sunHeight, src/light-clock.js clockHeight): the model's, eased (view.sunHeight), else the timeline's at the
// light's place. null without one (the light read back instead: sunSeenAt).
export function sunHeightNow(sc, view, state) {
  if (!sc.sun?.height) return null;
  return Number.isFinite(view.sunHeight) ? view.sunHeight : clockHeight(sc.sun.height, lightMinutes(sc, view, state));
}
// Its height drawn (px above the windscreen's horizon, as sunElevation): above the true horizon, the sea's
// horizon being drawn the dip lower up high (src/islands.js seaDip, the ocean's oceanDrop). With the sun's own
// height (height: degrees above the true horizon, sunHeightNow; St Maarten → Panama's, the real sun's time-mapped to
// the light's sunset, light.sunsetAt), that; else the light read back, less the dip (Bermuda → St Maarten's).
export const realSunHeight = (sc, tod, alt, height = null) => (Number.isFinite(height) ? height * PITCH_PX : sunSeenAt(sc.sun.scale, tod) * PITCH_PX - seaDip(alt, PITCH_PX));
// The colour sets' sun over the islands' ocean, today only the islands' ?look previews' (no flight of the game: every
// islands flight has the real sun, St Maarten → Panama's evening too since 21 Dec), stands on the sea's own horizon too, the dip lower up high, so a sun set below it is under the sea, not a pale disc above it (the picture
// critic, 20 Dec 2026).
export const setSunHeight = (elevation, alt) => (Number(elevation) || 0) - seaDip(alt, PITCH_PX);
// And, set under that horizon, it goes with its halo: gone SET_SUN_GONE px under (its halo would ring a pale disc
// on the dusk's sky where it went down, a second moon), in steps of a fiftieth.
export const SET_SUN_GONE = 30;
export const setSunShown = (elevation, gone = SET_SUN_GONE) => Math.round(clamp01(1 + (Number(elevation) || 0) / gone) * 50) / 50;
// The sun at its own height (light.sunHeight) over the islands' ocean (St Maarten → Panama's evening) sets into
// the sea's horizon, the dip under the true one: once its disc (REAL_SUN[0] px) has gone under that horizon, it goes,
// halo and glitter path with it (the glitter is the sun's: src/islands.js sunPathAmount), in steps of a fiftieth.
// (A sun that stays up, Bermuda → St Maarten's, is whole: 1.)
export const realSunShown = (elevation, alt) => setSunShown((Number(elevation) || 0) + seaDip(alt, PITCH_PX), REAL_SUN[0]);
// How much of the sun shows over the islands' ocean, by its height drawn (sunElevation) and ours: the real sun at its own
// height (realSunShown), or the colour sets' (setSunShown); whole elsewhere.
export const sunOverSea = (sc, elevation, alt) => (!sc.ocean ? 1 : sc.sun ? (sc.sun.height ? realSunShown(elevation, alt) : 1) : setSunShown(elevation));
// The eclipse (a scenery's eclipse, src/eclipse.js) on a frame's sums: e, eclipseAt's or followEclipse's (null:
// nothing). The sun at its real height (the eclipse's sunHeight: the sun seen, degrees, as make-light reckons it,
// less the sea's dip), the colours warming and darkening, the daylight falling with them (so the cockpit darkens
// too: src/lighting.js), and where the shadow comes from. Its amounts are quantised (to a 200th) so the colours,
// and the sky's fade worked out from them, change in small steps rather than every frame.
const smoothEclipse = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export function applyEclipse(p, sc, e, alt) {
  if (!sc.eclipse || !e) return p;
  // (From the frame's colours as they were before any eclipse: the scene model applies it again on sceneParams' p,
  // which has had it once already; it clears eclipseBase when it works the light out afresh.)
  const base = p.eclipseBase ?? (p.eclipseBase = { colors: p.colors, daylight: p.daylight, contrailGlow: p.contrailGlow });
  const q = (v) => Math.round(v * 200) / 200;
  const shown = { ...e, dim: q(e.dim), gold: q(e.gold), totality: q(e.totality), bead: q(e.bead) };
  p.eclipse = shown;
  p.eclipseSide = sc.eclipse.side ?? 1;
  if (Number.isFinite(e.sunHeight)) p.sunElevation = e.sunHeight * PITCH_PX - seaDip(alt, PITCH_PX);
  if (base.colors) {
    p.colors = eclipseFrameColours(base.colors, shown, eclipseColours(sc.eclipse));
    p.sky = [p.colors.sky0, p.colors.sky1, p.colors.sky2, p.colors.sky3];
  }
  if (Number.isFinite(base.daylight)) p.daylight = base.daylight * (1 - 0.9 * shown.dim);
  // (A passing aircraft's contrail, white in the sun, is not lit in the shadow: it fades with the light.)
  if (Number.isFinite(base.contrailGlow)) p.contrailGlow = base.contrailGlow * (1 - smoothEclipse(shown.dim / 0.6));
  return p;
}

// The light that follows from the time of day, by the family's formula: 'dawn' (night at 0, first
// light at 1, dawn, sunrise at 3, morning, late morning at 5: the stars going, the sun rising).
const FORMULAS = {
  dawn: (tod) => ({
    starsVisible: 1 - smooth(tod / 1.2),
    windowGlow: 1 - 0.65 * smooth(tod / 2.5),
    sunVisible: smooth((tod - 2.45) / 0.2),
    sunElevation: -24 + 110 * clamp01((tod - 2.45) / 1.05), // px above the horizon
    // Beacon and strobe reflections: full strength at night, about 30 % in full daylight.
    lightGlow: 1 - 0.7 * smooth((tod - 1) / 2),
    // The cockpit's daylight (src/lighting.js): first light at 1, full day at 3.
    daylight: clamp01((tod - 1) / 2),
    auroraVisible: 0,
    contrailGlow: 1,
    phase: tod < 0.48 ? 'night' : tod < 1.6 ? 'first light' : tod < 2.55 ? 'dawn' : tod < 4.5 ? 'sunrise' : 'late morning',
  }),
};
// The full moon after a sunset: nothing of it until the light is most of the way from the sunset's set to the night's (u, 0
// to 1), the sun's glitter gone and its orange down to a dull band, then gently in. (Mixed as the rest, it came in as the
// sun's last light went, right over where it had set, bigger than it: St Maarten → Panama City, from 44 minutes on, it
// read as the sun coming back, with two paths of light on the water, one over the other. 25 Dec 2026.)
export const MOON_AFTER_SUN = Object.freeze([0.7, 1]);
export const moonAfterSun = (u) => smooth((u - MOON_AFTER_SUN[0]) / (MOON_AFTER_SUN[1] - MOON_AFTER_SUN[0]));
// Without a formula: each colour set's own light, mixed between the two sets the time of day is
// between (in proportion), and the nearer set's word.
function setsLight(sc, tod) {
  const n = sc.setLight.length;
  const x = Math.min(n - 1, Math.max(0, tod));
  const i = Math.min(Math.max(0, n - 2), Math.floor(x));
  const a = sc.setLight[i];
  const b = sc.setLight[Math.min(n - 1, i + 1)];
  const u = x - i;
  const mix = (k) => a[k] + (b[k] - a[k]) * u;
  return {
    // (A set without neon signs has none: 0.)
    neonVisible: (a.neon ?? 0) + ((b.neon ?? 0) - (a.neon ?? 0)) * u,
    // (Nor a set without the full moon: src/islands.js.)
    // (From a set with the sun to one with the moon, the moon waits for the dusk to go: moonAfterSun.)
    moonVisible: a.sun > 0 && !(a.moon > 0) && b.moon > 0 ? b.moon * moonAfterSun(u) : (a.moon ?? 0) + ((b.moon ?? 0) - (a.moon ?? 0)) * u,
    // (And without photo colours, none: 0.)
    auroraPhoto: (a.auroraPhoto ?? 0) + ((b.auroraPhoto ?? 0) - (a.auroraPhoto ?? 0)) * u,
    // (Nor a set without an afterglow: 0. With the real sun, a set's dawnGlow too: the dawn's glow where the
    // sun is about to rise, drawn as the afterglow is.)
    afterglow: (a.afterglow ?? 0) + ((b.afterglow ?? 0) - (a.afterglow ?? 0)) * u
      + (sc.sun ? (a.dawnGlow ?? 0) + ((b.dawnGlow ?? 0) - (a.dawnGlow ?? 0)) * u : 0),
    starsVisible: mix('stars'), windowGlow: mix('windowGlow'), sunVisible: mix('sun'), sunElevation: mix('sunElevation'),
    lightGlow: mix('lightGlow'), daylight: mix('daylight'), auroraVisible: mix('aurora'), contrailGlow: mix('contrail'),
    phase: (u < 0.5 ? a : b).word,
  };
}
// Everything that follows from the time of day alone (and how deep the sky is: skyDepthAt), in the
// scenery's family: its colours (high up, the sky overhead deepens towards its deepSky blues, the
// horizon staying pale) and its light.
const VALLEY_SKY = SKY_STOPS.map((y) => valleySkyAt(y, HORIZON)); // (at the heights of the sky's own four colours)
export function lightAt(tod, depth = 0, sc = NO_SCENERY) {
  const colors = Object.fromEntries(Object.entries(sc.stops).map(([k, stops]) => [k, keyframeColor(stops, tod)]));
  if (depth > 0) for (const [k, deep, most] of sc.deepSky) colors[k] = mixColor(colors[k], deep, most * depth);
  // (A light that warms to its valley's sky, light.valleySky: src/valley.js valleySkyAt. What takes its colour from
  // the sky, the haze, the Alps beside us, the cockpit's mood, goes with it.)
  const valleySky = sc.valley && sc.light.valleySky ? valleySkyAmount(sc.light.valleySky, tod) : 0;
  if (valleySky > 0) VALLEY_SKY.forEach((colour, i) => { colors[`sky${i}`] = mixColor(colors[`sky${i}`], colour, valleySky); });
  // (The ground's base: a city's from the light, its dark ground; else the family's ground's own.)
  // (A ground whose base follows the light, baseFrom: a snowfield the colour of the airfield's snow.)
  // (The islands' sea: its near colour, from the light too.)
  Object.assign(colors, sc.fixed, { fieldBase: colors.cityGround ?? (sc.ground.kind === 'islands' ? colors.seaNear : undefined) ?? (sc.ground.baseFrom ? colors[sc.ground.baseFrom] : sc.ground.base) });
  return {
    colors,
    sky: [colors.sky0, colors.sky1, colors.sky2, colors.sky3],
    ...(sc.light.valleySky ? { valleySky } : {}),
    ...(sc.formula ? FORMULAS[sc.formula](tod) : setsLight(sc, tod)),
  };
}
// The aurora's ribbons (the family's shapes.aurora) at the systems' time t (s), at strength 0 to 1
// (the light's: auroraVisible): for each, how far it has drifted sideways (x, px), its height's
// stretch about its hem (scale, 1 ± breathe) and its opacity. Each drifts `drift` px a second across
// its `travel`, fading in over the first AURORA_FADE of it and out over the last, so it wraps back
// unseen; its height breathes over breatheS seconds and its brightness over glowS. Repeatable (by t
// alone) and never a flash: the data checker refuses a ribbon whose opacity could change by more than
// AURORA_MAX_STEP a second (src/scenery.js ribbonMaxStep, this formula's steepest), createSceneModel
// draws it following this no faster than that (whatever the time between two frames), and
// tests/windscreen-continuity.test.mjs checks it over whole flights.
export { AURORA_FADE, AURORA_MAX_STEP };
export function auroraRibbons(aurora, strength, t) {
  if (!aurora) return [];
  const time = Number(t) || 0;
  const k = clamp01(strength);
  return aurora.ribbons.map((r) => {
    const u = frac(r.phase + (r.drift * time) / r.travel);
    const fade = smooth(u / AURORA_FADE) * (1 - smooth((u - (1 - AURORA_FADE)) / AURORA_FADE));
    const glow = (1 + r.glow * Math.sin((2 * Math.PI * time) / r.glowS + r.seed)) / (1 + r.glow);
    const scale = 1 + r.breathe * Math.sin((2 * Math.PI * time) / r.breatheS + 1.7 * r.seed);
    return { x: (u - 0.5) * r.travel, y: r.y, scale, opacity: k * r.strength * fade * glow };
  });
}

// The towers' lights (the family's shapes.towers) at the systems' time t (s): each of the
// TWINKLE_PATTERNS small window patterns' opacity (twinkle: each on for two thirds of the period, the
// patterns a third apart, so two are on at any time, fading over fadeS: a window now and then going
// on or off, never all at once) and the obstacle lights' (beacon: between beacons.low and full, a
// slow sine). Repeatable (by t alone) and never a flash: the data checker refuses settings that
// could change faster than TWINKLE_MAX_STEP a second (src/scenery.js twinkleMaxStep, beaconMaxStep),
// createSceneModel draws them following this no faster than that, and
// tests/windscreen-continuity.test.mjs checks it over whole flights. No towers: null.
export { TWINKLE_MAX_STEP, GLINT_MAX_STEP };
export function cityLights(towers, t) {
  if (!towers) return null;
  const time = Number(t) || 0;
  const { period, fadeS } = towers.twinkle;
  const onS = (2 * period) / 3 - fadeS;
  const twinkle = Array.from({ length: TWINKLE_PATTERNS }, (_, i) => {
    const s = frac(time / period + i / TWINKLE_PATTERNS) * period;
    return smooth(s / fadeS) * (1 - smooth((s - onS) / fadeS));
  });
  const { low, period: bp } = towers.beacons;
  const beacon = low + (1 - low) * (0.5 - 0.5 * Math.cos((2 * Math.PI * time) / bp));
  return { twinkle, beacon };
}

const PAPI_WORDS = ['all red: low', 'one white, three red: a little low', 'two white, two red: on the glide path',
  'three white, one red: a little high', 'all white: high'];
export const papiWords = (papi) => PAPI_WORDS[papi.filter((c) => c === 'white').length];

// The screen reader's words for places come from the kits: " at Orly", "stand F18", "runway 04R".
const atPlace = (kit) => (kit.spoken ? ` at ${kit.spoken}` : '');
// Its words for the light at a moment of the flight: the scenery family's own (words: pushback,
// takeoff, topOfDescent, descent, arrival; Nice–Orly's "first light", "sunrise", "late morning"),
// else the light's own word now (p.phase: "night", "blue hour"...). A flight whose light follows the
// clock (light.clock) always says the light's own word: the family's were set for a light by phase.
const lightWord = (state, p, moment) => {
  const sc = sceneryOf(state);
  return (sc.light.clock ? undefined : sc.words[moment]) ?? p.phase;
};
function taxiLabel(p, state) {
  if (p.taxiSide === 'arrival') {
    const arr = arrivalOf(state);
    const at = atPlace(arr);
    const lateMorning = lightWord(state, p, 'arrival');
    if (p.docked) return `Windscreen: ${lateMorning}${at}, stopped on stand ${arr.stand}, the docking board showing STOP, the terminal beyond`;
    if (p.dock && p.dock.mode !== 'type') {
      return `Windscreen: ${lateMorning}${at}, creeping onto stand ${arr.stand}, the docking board counting down: ${p.dock.digits} m${p.dock.mode === 'slow' ? ', SLOW' : ''}`;
    }
    if (p.taxiDone) return `Windscreen: ${lateMorning}${at}, stopped on the stand, the terminal ahead`;
    if (p.taxiTurn !== 0) return `Windscreen: ${lateMorning}${at}, turning ${p.taxiTurn > 0 ? 'right' : 'left'} onto taxiway ${spoken(p.taxiway)}`;
    return `Windscreen: ${lateMorning}, taxiing in${at} on taxiway ${spoken(p.taxiway)}${p.taxiLeg === p.taxiRoute.length - 1 ? ', the terminal ahead' : ''}`;
  }
  const dep = departureOf(state);
  if (!state.taxiing && p.taxiM === 0) return `Windscreen: ${p.phase}${dep.flat ? '' : ' over the mountains'}, apron`;
  if (p.lineUpFrom !== null && p.taxiM > p.lineUpFrom + 0.5) {
    return p.taxiTurn !== 0 || p.taxiM < p.lineUpFrom + (dep.lineUp?.centre ?? 0) ? `Windscreen: ${p.phase}, lining up on runway ${dep.runway}`
      : `Windscreen: ${p.phase}, lined up on runway ${dep.runway}`;
  }
  if (p.taxiDone) return `Windscreen: ${p.phase}, holding short of runway ${dep.runway}`;
  if (p.taxiCrossing) return `Windscreen: ${p.phase}, crossing runway ${p.taxiCrossing}`;
  if (p.taxiTurn !== 0) return `Windscreen: ${p.phase}, turning ${p.taxiTurn > 0 ? 'right' : 'left'} onto taxiway ${spoken(p.taxiway)}`;
  return `Windscreen: ${p.phase}, taxiing on taxiway ${spoken(p.taxiway)}`;
}

function arrivalLabel(ch, state, p) {
  if (p.arrivalTaxi) return taxiLabel(p, state);
  const arr = arrivalOf(state);
  const rwy = `runway ${arr.runway}`;
  // The city and its landmark: "Paris and the Eiffel Tower".
  const city = arr.city ? `${arr.city.name}${arr.city.landmark ? ` and ${arr.city.landmark}` : ''}` : '';
  if (ch === 'taxi-in') return `Windscreen: ${lightWord(state, p, 'arrival')}, taxiing in${atPlace(arr)}`;
  if (ch === 'arrival-gate') return `Windscreen: ${lightWord(state, p, 'arrival')}${atPlace(arr)}`;
  if (p.grounded) {
    return (state.speed ?? 0) > 40 ? `Windscreen: touchdown, rolling out on ${rwy}, the runway rushing by`
      : `Windscreen: slowing to taxi speed on ${rwy}`;
  }
  if (p.whiteout > 0.5) return 'Windscreen: inside the clouds, descending';
  // (Going into the layer, the deck above fades before the white is thick: still in the cloud.)
  if (p.whiteout > 0.1 && p.floorVisible <= 0.5 && !p.grounded) return 'Windscreen: inside the clouds, descending';
  // (The scenery's far peak, Snæfellsjökull, when it shows.)
  const peak = sceneryOf(state).peaks[0]?.name;
  const mark = peak && p.peakVisible > 0.5 ? `, ${peak} far off` : '';
  if (p.floorVisible > 0.5) return `Windscreen: ${lightWord(state, p, 'descent')}, descending towards the sea of clouds${mark}`;
  const slope = `, the slope lights ${papiWords(p.papi)}`;
  if (ch === 'landing') return p.flare > 0.1 ? `Windscreen: the flare over ${rwy}, the nose a little up` : `Windscreen: short final, ${rwy}${slope}`;
  // (The ground's words: its family's own (shapes.ground.said: the French fields, the snowfields, the sea
  // and its islands...), else words that name no place.)
  const ground = sceneryOf(state).ground;
  const over = ground.said ?? (ground.kind === 'islands' ? 'the sea below' : 'the ground below');
  if (p.approachVisible > 0.5) {
    return p.toGo > 4 ? `Windscreen: approach over ${over}, ${rwy} in the distance${city ? `, ${city} to the right` : ''}`
      : `Windscreen: final approach, ${rwy} ahead${p.approachLights === false ? '' : ', the approach lights'}${slope}`;
  }
  const paris = city && p.parisVisible > 0.5 ? `, ${city} on the horizon` : '';
  // (The north's snowfields: the far peak when it shows.)
  if (ground.kind === 'patches') {
    return ch === 'approach' ? `Windscreen: approach over ${over}${mark}`
      : `Windscreen: below the clouds, descending over ${over}${mark}`;
  }
  // (The islands': the sea, its lagoons, under the moon when it shows.)
  if (ground.kind === 'islands') {
    const moon = (p.moonVisible ?? 0) > 0.5 ? ', the moon on the water' : '';
    return ch === 'approach' ? `Windscreen: approach over ${over}${moon}${paris}`
      : `Windscreen: descending over ${over}${moon}${paris}`;
  }
  return ch === 'approach' ? `Windscreen: approach over ${over}${paris}`
    : `Windscreen: below the clouds, descending over ${over}${paris}`;
}

// The far-off mountains' name (the scenery's said.range: "Alps"), else a word that names none.
const rangeSaid = (state) => sceneryOf(state).said.range ?? 'mountains';

function labelFor(ch, state, p) {
  if (ARRIVAL.includes(ch)) return arrivalLabel(ch, state, p);
  if (ch === 'climb' && sceneryOf(state).clouds.departure.overcast) {
    // (A low overcast over the departure: the lights below, the cloud, then the deck under us.)
    if (p.whiteout > 0.5) return 'Windscreen: climbing through the overcast';
    if (p.floorVisible > 0.5) return 'Windscreen: climbing above the overcast, a sea of clouds below';
    return 'Windscreen: climbing out under a low overcast, the lights of the towns below';
  }
  // (Over the islands' open ocean under a clear sky: the sea, the moon on it when it shows.)
  if (ch === 'climb' && (p.leaving ?? 0) > 0.5 && p.belowH < 1500) return 'Windscreen: climbing out, the island below and behind us, the open sea all round';
  if ((ch === 'climb' || ch === 'cruise') && (p.oceanVisible ?? 0) > 0.5) {
    const moon = (p.moonVisible ?? 0) > 0.5 ? ', the full moon and its streak on the water' : '';
    return `Windscreen: ${ch === 'climb' ? 'climbing' : 'cruising'} over the open ocean, islands far off${moon}`;
  }
  if (ch === 'climb') {
    if (p.whiteout > 0.5) return 'Windscreen: climbing through a puff of cloud';
    if (p.seaVisible > 0.5 && p.landVisible < 0.5) return 'Windscreen: climbing out, the coast and the sea below, small clouds ahead';
    if (p.floorReach > 0.9) return 'Windscreen: climbing above a sea of clouds, blue sky';
    if (p.floorVisible > 0.5) return `Windscreen: the cloud below closing into a deck${p.cirrusVisible > 0.3 ? ', thin cirrus high up' : ''}`;
    // (The places' names are the flight's own, its scenery's said: else words that name none.)
    if (p.cumulusEye < 3000 / CLIMB_FT_PER_PX) return `Windscreen: climbing past scattered clouds, ${sceneryOf(state).said.climb ?? 'the ground'} below`;
    return `Windscreen: the hills far below through haze and broken cloud${p.rightRangeVisible > 0.5 ? `, the ${rangeSaid(state)} far off to the right` : ''}`;
  }
  if (ch === 'cruise') {
    const alps = p.dreamMountains ? `, the ${rangeSaid(state)} towering to the right` : `, the far-off ${rangeSaid(state)} peeking out of the clouds to the right`;
    return 'Windscreen: cruising above a sea of clouds' + (p.rightRangeVisible > 0.5 ? alps : '');
  }
  if (ch === 'top-of-descent') return `Windscreen: cruise, ${lightWord(state, p, 'topOfDescent')}, ready for the descent`;
  if (ch === 'takeoff') {
    if (p.liningUp) return taxiLabel(p, state);
    const sunrise = lightWord(state, p, 'takeoff');
    // (Inland, without a coast in the departure's kit: no sea; a city's lights if it has one.)
    const dep = departureOf(state);
    const glow = dep.cityGlow?.name ? `, the lights of ${dep.cityGlow.name} behind us` : '';
    if (!dep.coast) {
      if (state.gearUp) return `Windscreen: ${sunrise}, gear up, climbing out`;
      if (state.rotated) return `Windscreen: ${sunrise}, lifting off runway ${dep.runway}`;
      if (state.speed > 1) return `Windscreen: ${sunrise}, take-off roll on runway ${dep.runway}`;
      return `Windscreen: ${sunrise}, lined up on runway ${dep.runway}${glow}`;
    }
    if (state.gearUp) return `Windscreen: ${sunrise}, gear up, climbing out over the sea`;
    if (state.rotated) return `Windscreen: ${sunrise}, lifting off over the sea`;
    if (state.speed > 1) return `Windscreen: ${sunrise}, take-off roll on runway ${departureOf(state).runway}`;
    return `Windscreen: ${sunrise} over the sea, lined up on runway ${departureOf(state).runway}`;
  }
  if (ch === 'taxi-out') return taxiLabel(p, state);
  if (ch === 'pushback' || ch === 'engine-start') {
    const word = lightWord(state, p, 'pushback');
    return state.parkbrake === 'released' ? `Windscreen: ${word}, pushing back from the terminal` : `Windscreen: ${word}, terminal ahead`;
  }
  return `Windscreen: ${p.phase} at the gate${state.powered ? '' : ', cockpit unpowered'}`;
}

// The cloud floor's rows for a phase (one unit = one row's whole approach), far first.
// approach: 0 at the far end, 1 at the near end. y: the row's baseline, below the horizon in
// perspective. scale: of the row's unit-size puffs. opacity: fades in near the horizon.
function streamRows(phase, count, far, near, eye, fadeIn) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    const approach = frac(phase + i / count);
    const z = far - (far - near) * approach;
    rows.push({ row: i, approach, y: HORIZON + eye / z, scale: 1 / z, opacity: smooth(approach / fadeIn) });
  }
  return rows.sort((a, b) => a.approach - b.approach);
}
export const floorRows = (phase) => streamRows(phase, FLOOR_ROWS, FLOOR_FAR, FLOOR_NEAR, FLOOR_EYE, 0.12);
// In a bank the world's low side swings into view, down to far nearer than the level view's lowest
// row (in the side window, at 30° of bank, about 1,000 px below the horizon): the sea of clouds goes
// on under us there, in its near rows (FLOOR_NEAR_ROWS of them, from NEAR_FAR to NEAR_NEAR). They are
// spaced evenly in the log of their distance (each NEAR_STEP times nearer than the one before), their
// broad tops (flatter than the far rows': windscreen-art.js seaRow) with the deck's darker underlay
// open between them; larger and further apart on the screen the nearer. They stream on with the far rows
// (their pace matched to the far rows' at NEAR_MATCH; nearer, slower than true perspective would
// have them, calmer), each coming in at its far end and fading out at its near end, where it lies past
// anything a window shows (only its tallest lumps still reach up into the view). It comes in by rising (Remy,
// 14 Dec 2026, "A, the tops rise"; docs/2026-12-14-shakiness-points/): drawn whole (shown in NEAR_SHOW, a few
// frames, so the flat row does not pop in), its tops grow up out of the deck over NEAR_FADE (`rise`, the height
// they are drawn at). Faded in over NEAR_FADE as they were until then, half there over the dark sea, they read as
// flat grey ghosts, and one row always was (the picture critic, 6 Dec, Reykjavík → Ilulissat's cruise). They show only in a
// bank (bankBelow, by the drawn bank: none up to BANK_BELOW[0]°, all from BANK_BELOW[1]°; a linear
// fade, so at the drawn bank's roll rate it comes on over 2 s), so the level picture stays as it was.
export const NEAR_FAR = 1.3;
export const NEAR_NEAR = 0.03;
export const NEAR_STEP = (NEAR_FAR / NEAR_NEAR) ** (1 / FLOOR_NEAR_ROWS);
const NEAR_MATCH = 0.6;
const NEAR_PACE = (FLOOR_FAR - FLOOR_NEAR) / (NEAR_MATCH * Math.log(NEAR_FAR / NEAR_NEAR));
const NEAR_FADE = 1 / FLOOR_NEAR_ROWS; // each rise, and fade out, over one row's spacing
export const NEAR_SHOW = NEAR_FADE / 10;
// The old rug's two tones (Remy, 25 Nov: "C, build it"; docs/archive/2026-11-25-rug-two-tones/, from the sketch
// round docs/archive/2026-11-25-rug-closeup/): its shade goes `shade` of the way towards the lit tops (about half
// strength), its under-colour at least `base` of the way, and its greyer lumps (smallRow's grey) go `grey`
// of the way from the lit tops towards the shade.
// In a pale light (Nice's morning) the lit tops and the shade are close, and 0.24 of the way is a step
// the eye hardly sees ("pale on pale"): the greyer lumps then go at least `step` darker than the lit ones
// (in luminance, 0-255), but never more than `most` of the way, well clear of the shade at 0.6 (nearer,
// and the greyer lumps and the shade merge into one flat grey; the shade is not darkened either: a
// darker shade is what brings the dark notches back as birds).
export const RUG_TONES = { shade: 0.4, base: 0.55, grey: 0.24, step: 10, most: 0.33 };
const luma = (hex) => { const [r, g, b] = hexToRgb(hex); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
// The airport's name on its terminal: white letters, as they are at dusk and at night; on the pale wall of an island's
// full day, where white can't be read (St Maarten's, Bermuda's, Panama City's), the windows' bars' own dark. wall: the
// terminal's colour; between NAME_PALE's two luminances the letters turn from one to the other.
export const NAME_PALE = [160, 180];
export const nameColour = (wall) => mixColor('#F6F1E4', '#3A3E52', smooth((luma(wall) - NAME_PALE[0]) / (NAME_PALE[1] - NAME_PALE[0])));
// The old rug's colours from the light's cloud (its lit tops) and cloudShade: { grey, shade }.
export function rugTones(cloud, cloudShade) {
  const gap = luma(cloud) - luma(cloudShade);
  const t = gap > 0 ? Math.min(RUG_TONES.most, Math.max(RUG_TONES.grey, RUG_TONES.step / gap)) : RUG_TONES.grey;
  return { grey: mixColor(cloud, cloudShade, t), shade: mixColor(cloudShade, cloud, RUG_TONES.shade) };
}
// How much of the old rug's feet's rims is drawn (their toes: the rest; windscreen-art.js smallRow, FOOT_SAG): as much as the rug is
// closed (src/weather.js: 1 packed, whatever lies under it; 0 open, its lumps in runs with gaps between, on the
// ground far below or, close above the tops, on its under-colour) and its under-colour drawn; in fiftieths (a
// change of the weather or the height rewrites it a few times a minute at most).
export const rugFeet = (n, p) => Math.round(clamp01(Math.min(p.deckClosed ?? 1, n.farGround ? 1 - (p.deckOpen ?? 0) : 1)) * 50) / 50;
export const BANK_BELOW = [4, 17];
export const bankBelow = (bank) => clamp01((Math.abs(Number(bank) || 0) - BANK_BELOW[0]) / (BANK_BELOW[1] - BANK_BELOW[0]));
export function floorNearRows(phase) {
  const rows = [];
  for (let i = 0; i < FLOOR_NEAR_ROWS; i++) {
    const approach = frac(phase * NEAR_PACE + (i + 0.5) / FLOOR_NEAR_ROWS);
    const z = NEAR_FAR * (NEAR_NEAR / NEAR_FAR) ** approach;
    rows.push({ row: i, approach, y: HORIZON + FLOOR_EYE / z, scale: 1 / z, rise: smooth(approach / NEAR_FADE), opacity: smooth(approach / NEAR_SHOW) * (1 - smooth((approach - 1 + NEAR_FADE) / NEAR_FADE)) });
  }
  return rows.sort((a, b) => a.approach - b.approach);
}
// The sea of clouds' far rows are drawn flatter (their height times this): a row's tallest top
// (SEA_HIGH units above its line, drawn `scale` times) is squashed to fit under the deck's far edge,
// `room` px above the row's line, so far off the tops lie low along the edge and never stand up
// above it into the sky; nearer rows, with room to spare, are drawn as they are. Close above the deck
// the tops near us are close and big, as tall as they are: there the squash is let go from a row's
// first fifth of the way on (seaLow: 1 up to about halfway from the tops to FL360, 0 at FL360).
export const seaLow = (detail) => 1 - smooth(((1 - detail) / (1 - FLOOR_FINEST) - 0.6) / 0.4);
export const seaSquash = (room, scale, approach = 0, low = 0) => {
  const fit = Math.min(1, Math.max(0.2, (0.9 * room) / (SEA_HIGH * scale)));
  return fit + (1 - fit) * low * smooth((approach - 0.15) / 0.35);
};
// A row's sideways place, in its own units (a whole period of its pattern either way is the same).
const wrapPeriod = (u) => wrapTo(u + FLOOR_PERIOD / 2, FLOOR_PERIOD) - FLOOR_PERIOD / 2;
// (They come out of the layer's far edge gently, fading in over the first third of their way, and fade out over
// the last CEILING_FADE_OUT of it, before they are put back at the far edge: the nearest row is still on the glass
// there (the full view reaches 400 px above the cockpit's top edge, and a bank swings one side of the layer down
// into view), so without the fade it went out in one frame and the layer's lower edge jumped back up to the next
// row: the picture critic's "overcast's edge jumps" on the Orly approach, 6 Dec.)
export const CEILING_FADE_OUT = 0.1;
export const ceilingRows = (phase) => streamRows(phase, CEILING_ROWS, FLOOR_FAR, FLOOR_NEAR, 0, 0.35)
  .map((r) => ({ ...r, opacity: r.opacity * (1 - smooth((r.approach - 1 + CEILING_FADE_OUT) / CEILING_FADE_OUT)) }));
// Each row's sideways place (its own units, by row number) after `by` px more of turn: a turn moves
// every row by the same px on the screen, so a far (small) row by more of its own units. Without
// earlier places, every row where the turn so far (shift px) puts it.
export function slideRows(places, rows, by, shift) {
  const next = places ? places.slice() : [];
  for (const r of rows) next[r.row] = wrapPeriod(places ? places[r.row] + by / r.scale : shift / r.scale);
  return next;
}
const floorScaled = (p) => floorRows(p.floorPhase ?? 0).map((r) => ({ ...r, scale: r.scale * (p.floorDetail ?? 1) }));
// (z: the row's distance, for the deck's reach in the far rows' terms.)
const floorNearScaled = (p) => floorNearRows(p.floorPhase ?? 0).map((r) => ({ ...r, z: 1 / r.scale, scale: r.scale * (p.floorDetail ?? 1) }));
// How much of a row of the sea of clouds shows when its deck reaches `reach` of the rows' approach:
// all of it on the far side of the deck's near edge, fading out over a tenth of the way past it.
export const deckRow = (approach, reach) => (reach >= 1 ? 1 : 1 - smooth((approach - reach) / 0.1));
// The deck's solid underlay (a rect from FLOOR_BASE_TOP down, FLOOR_BASE_HEIGHT tall, in the sea of
// clouds' own coordinates) is drawn down to just short of the near edge: the vertical scale for that,
// or null for the whole of it.
export const FLOOR_BASE_TOP = HORIZON + 4;
export const FLOOR_BASE_HEIGHT = 1600 - HORIZON - 4; // (deep enough for the side window's low corner in a 30° bank)
export function deckEdge(reach) {
  if (reach >= 1) return null;
  const z = FLOOR_FAR - (FLOOR_FAR - FLOOR_NEAR) * Math.max(0, reach - 0.05);
  return Math.max(0, HORIZON + FLOOR_EYE / z - FLOOR_BASE_TOP) / FLOOR_BASE_HEIGHT;
}
// The climb's layers' rows (see climbGeometry): far first, each at its height below or above us.
const layerRows = (phase, count, far, eye, drop) => streamRows(phase, count, far, CLIMB_NEAR, eye, 0.15).map((r) => ({ ...r, y: r.y + drop }));
export const landRows = (p) => layerRows(p.landPhase ?? 0, LAND_ROWS, LAND_FAR, p.landEye ?? 0, p.landDrop ?? 0);
export const cumulusRows = (p) => layerRows(p.cumulusPhase ?? 0, CUMULUS_ROWS, CUMULUS_FAR, p.cumulusEye ?? 0, p.cumulusDrop ?? 0);
export const cirrusRows = (p) => layerRows(p.cirrusPhase ?? 0, CIRRUS_ROWS, CIRRUS_FAR, p.cirrusEye ?? 0, p.cirrusDrop ?? 0);
// Where each row of the two cloud layers is drawn, far rows first: x of its middle and y of its
// baseline (world px), its scale and opacity. The sea of clouds' rows sit floorDrop lower and are
// drawn floorDetail smaller; the cloud layer's rows go up from its far edge (ceilingY), their
// puffs hanging down. Every row grows about the middle of the view as it comes towards us; a turn
// slides them all sideways by the same px, and only while turning (createSceneModel keeps each
// row's place: floorPlaces, ceilingPlaces). Without the model, the rows sit where the turn so far
// puts them.
// How much of the sea of clouds lies over a point of the ground far below (x, y: world px), as it is drawn: 0
// open, 1 a lump wholly there. Each row by its outline (the deck's covers, src/windscreen-art.js rowCover),
// as solid as the row and its bucket are drawn (a row fading in far off, or where the far rows hand over to the
// near rows under us, is half there); the deck's under-colour where it reaches; one layer over another lets
// through what each lets through. For the night sea's boats (src/far-ground.js boatShows): a bright point is
// hidden behind a lump, never seen through it. deck (deckCoverOf): { floor, near (cloudRowsDrawn's rows),
// covers, nearCovers (each row's outline, by row), visible (the deck's opacity), nearOn (its near rows'),
// steps (each bucket's, as drawn: null when whole), base: null or { opacity, top, bottom } (world px), rim (the old
// rug's feet's rims, as drawn: rugFeet; 1 if left out) }.
export function deckCoverAt(deck, x, y) {
  if (!(deck?.visible > 0)) return 0;
  let through = deck.base && y >= deck.base.top && y <= deck.base.bottom ? 1 - deck.base.opacity : 1;
  // (Each layer's rows one over another, then the layer's group faded as one: a near row's cover times the near
  // rows' group opacity, never each row's.)
  const layer = (rows, covers, group) => {
    if (!(group > 0)) return;
    let own = 1;
    for (const r of rows ?? []) {
      const cover = covers?.[r.row];
      const shown = Math.round(r.opacity * 100) / 100;
      if (!cover || !(shown > 0)) continue;
      // (Each row as tall as drawn: the far rows squashed, the near rows' tops as risen; a flat row covers nothing.)
      const tall = r.scale * (r.squash ?? 1);
      const v = (y - r.y) / tall;
      if (!(tall > 0) || v < cover.top || v > cover.bottom) continue;
      // (The old rug's feet's rims count as much as they are drawn, deck.rim, and their toes as much as they
      // are not.)
      const u = CX + (x - r.x) / r.scale;
      const rim = deck.rim ?? 1;
      const buckets = coverBuckets(cover, u, v, rim);
      const part = (kind) => (rim > 0 && rim < 1 ? coverBuckets(cover, u, v, kind).filter((b) => !buckets.includes(b)) : []);
      const [rims, toes] = [part('rim'), part('toe')];
      if (!buckets.length && !rims.length && !toes.length) continue;
      const step = (b) => (deck.steps ? deck.steps[b] ?? 1 : 1);
      const left = (bs, share) => bs.reduce((t, b) => t * (1 - share * step(b)), 1);
      const kept = 1 - left(buckets, 1) * left(rims, rim) * left(toes, 1 - rim);
      own *= 1 - shown * kept;
    }
    through *= 1 - Math.min(1, group) * (1 - own);
  };
  layer(deck.floor, deck.covers, 1);
  layer(deck.near, deck.nearCovers, deck.nearOn);
  return clamp01(Math.min(1, deck.visible) * (1 - through));
}
// The deck as the frame draws it, for deckCoverAt (n: the art's names; full: the full view is on).
export function deckCoverOf(n, p, full) {
  const visible = layerShown(p.floorVisible) ? Math.min(1, p.floorVisible) : 0;
  if (!visible || !n.floorCovers) return { visible: 0 };
  const clouds = cloudRowsDrawn(inFullView(p, full));
  const nearOn = full ? 1 : p.floorBelow ?? 0;
  const kept = p.deckBuckets ?? (p.deckKeep === undefined ? null : bucketTargets(p.deckKeep));
  const steps = n.floorBuckets && kept ? kept.map((v) => Math.round(clamp01(v) * 50) / 50) : null;
  // (Its under-colour: as drawn, gone where the ground shows through, reaching only as far as the deck.)
  const baseOn = n.farGround ? 1 - (p.deckOpen ?? 0) : 1;
  const reach = deckEdge(p.floorReach ?? 1);
  const top = FLOOR_BASE_TOP + (p.floorDrop ?? 0);
  return {
    floor: clouds.floor, near: layerShown(nearOn) ? clouds.floorNear : [], covers: n.floorCovers, nearCovers: n.floorNearCovers, visible, nearOn: Math.min(1, nearOn),
    // (The old rug's feet's rims, as drawn: rugFeet.)
    rim: n.deckKind === 'small' ? rugFeet(n, p) : 1,
    steps: steps && !steps.every((v) => v === 1) ? steps : null,
    base: layerShown(baseOn) ? { opacity: Math.min(1, baseOn), top, bottom: top + FLOOR_BASE_HEIGHT * (reach ?? 1) } : null,
  };
}
// Only what of the deck (deckCoverOf) is drawn partly there, for deckCoverAt, or null for none: what lies under a top
// drawn whole is hidden by it anyway, what lies under one fading in or out shows through it (the sun's glints:
// src/far-ground.js glintsUnder). The whole deck while it fades as one; else its rows faded (a row at either end of
// its way, the near rows' group as a bank comes and goes), those only; all of it while a bucket of its tops fades (the
// weather's).
// (Its under-colour left out: a sea seen through a thin floor is not a cloud top over it.)
export function deckFading(deck) {
  if (!(deck?.visible > 0)) return null;
  const part = (v) => v > 0 && v < 1;
  const shown = (r) => Math.round(r.opacity * 100) / 100;
  // (Whole tops over a glint counted too then: hidden under them anyway. And while the old rug's feet's rims are half
  // drawn (rugFeet, its floor opening or closing): Orly → Keflavík and Ilulissat → Montréal draw it over the sea by day.)
  if (part(deck.visible) || deck.steps?.some(part) || part(deck.rim ?? 1)) return { ...deck, base: null };
  const floor = deck.floor.filter((r) => part(shown(r)));
  const near = part(deck.nearOn) ? deck.near : deck.near.filter((r) => part(shown(r)));
  return floor.length || near.length ? { ...deck, base: null, floor, near } : null;
}
export function cloudRowsDrawn(p) {
  const place = (places, r) => r.scale * (places ? places[r.row] : wrapPeriod(p.cloudShift / r.scale));
  const reach = p.floorReach ?? 1;
  // (In a bank the far rows' nearest, under the near rows, fades as it reaches its near end rather
  // than going in one step: the bank shows it.)
  const below = p.floorBelow ?? 0;
  const floor = floorScaled(p).map((r) => ({
    row: r.row, approach: r.approach, x: CX + place(p.floorPlaces, r), y: r.y + p.floorDrop, scale: r.scale, squash: p.deckSmall ? 1 : seaSquash(r.y - FLOOR_BASE_TOP, r.scale, r.approach, seaLow(p.floorDetail ?? 1)),
    opacity: r.opacity * deckRow(r.approach, reach) * (1 - below * smooth((r.approach - 0.9) / 0.1)),
  }));
  // The near rows (only in a bank): as far as the deck reaches under us.
  const floorNear = below > 0 ? floorNearScaled(p).map((r) => ({
    row: r.row, approach: r.approach, x: CX + place(p.floorNearPlaces, r), y: r.y + p.floorDrop, scale: r.scale, squash: r.rise,
    opacity: r.opacity * deckRow((FLOOR_FAR - r.z) / (FLOOR_FAR - FLOOR_NEAR), reach),
  })) : [];
  const ceiling = ceilingRows(p.ceilingPhase ?? 0).map((r) => ({
    row: r.row, approach: r.approach, x: CX + place(p.ceilingPlaces, r),
    y: p.ceilingY - CEILING_EYE * (r.scale - 1 / FLOOR_FAR), scale: r.scale, opacity: r.opacity,
  }));
  const drawn = (rows, places) => rows.map((r) => ({ row: r.row, approach: r.approach, x: CX + place(places, r), y: r.y, scale: r.scale, opacity: r.opacity }));
  return {
    floor, floorNear, ceiling,
    land: drawn(landRows(p), p.landPlaces), cumulus: drawn(cumulusRows(p), p.cumulusPlaces), cirrus: drawn(cirrusRows(p), p.cirrusPlaces),
  };
}
// The rows of fields, the same way (their field edges run to the vanishing point at any scale).
export const fieldRows = (phase) => streamRows(phase, FIELD_ROWS, FIELD_FAR, FIELD_NEAR, FIELD_EYE, 0.1);

// --- The ground's near rows: the ground all the way down to what the windows show --------------
// Why the ground went flat under a turn (Remy's playtests of 10 Nov: the Orly approach's vector
// turns, the climb-outs): the ground's rows were laid out for the level view straight ahead. The
// arrival's rows stop FIELD_NEAR away (about 220 px below the horizon at best, about 75 px just
// after the nearest has been put back far off), and the departure's ground under the hills has no
// rows at all; everything nearer was the base's one flat colour. Level, the windscreen shows the
// ground only to about 140 px below the horizon, so it hardly showed; a bank, or the side window,
// shows it down to about 1,000 px. Now the ground goes on nearer, in its near rows (the same art,
// GROUND_NEAR_ROWS of them, built once from the family's ground: windscreen-art.js), under the far
// rows, from GN_FAR to GN_NEAR (a row at distance z covers FIELD_EYE / z to (FIELD_EYE +
// GROUND_NEAR_DEPTH) / z below the horizon). They are spaced evenly in the log of their distance
// (each GN_STEP nearer than the one before, so each overlaps the next) and stream on with the ground
// (each the same share of its distance, as true perspective moves ground GN_MATCH away at the arrival,
// GN_MATCH_DEPARTURE elsewhere: nearer, calmer than true perspective), deeper
// than any window shows (to about 1,800 px). Which are drawn is the camera's to say, each frame:
// those whose top is above the deepest point the windows show at this pitch and bank
// (groundDepthShown: the windscreen's box and the side window's, as the page lays them out), and over
// the arrival's far rows only where those leave the base bare (groundNearDrawn). Nothing in it is per
// flight, per airport or per look: any flight and any family's ground (fields, patches, a city) is
// covered as far as the camera sees. tests/flights.test.mjs (every flight) and
// tests/ground-cover.test.mjs (every look in scene1/scenery/) check it in banks.
export const GN_FAR = 6;
export const GN_NEAR = 0.05;
export const GN_STEP = (GN_FAR / GN_NEAR) ** (1 / GROUND_NEAR_ROWS);
const GN_LOG = Math.log(GN_FAR / GN_NEAR);
// Over the departure's land and the hills (no far rows over them at the top: the near rows are the
// ground from the horizon down), the pace true perspective gives ground at GN_FAR, where they come
// in (15 px below the horizon): no near row moves faster than real ground at its drawn distance, the
// nearer ones slower (by their distance over GN_FAR: a sixth at 90 px). Until 22 Dec it was FIELD_NEAR
// (150 px): the rows in the climb's view, 20 to 90 px down, streamed 1.7 to 7.5 times faster than real
// (docs/2026-12-22-island-rows/). (Climbing, the eye's rise brings every row down as it really does:
// groundNearStep's grow, true at every depth.)
export const GN_MATCH_DEPARTURE = GN_FAR;
// Descending, the near rows' pace is never less than this share of their level pace (groundNearStep).
// 0.7: on the 3° glide at 1,000 ft, 140 kt, rows 120 px down move 1.1 px/s (real ground 2.8, main 3.9), 244
// px 2.3 (real 14.6); where real ground nearly stands still (about 30 to 60 px down, near the aiming
// point) they drift on at 0.3 to 0.6 px/s (main 1 to 1.9). More would push those rows several times
// faster than real; less leaves the rows low in a bank near frozen.
export const GN_DESCENT_FLOOR = 0.7;
const GN_FADE = 1 / GROUND_NEAR_ROWS; // each fade over one row's spacing
// Over the departure's land (no far rows there), the near rows are drawn this strong over its own
// colour (so it stays the departure's land, with the family's ground in it); a city's lights as the
// towns' (windowGlow).
export const GN_DEPARTURE = 0.5;
const GN_SNOW = 0.2; // (over a mainland's snow, Ilulissat's: at half strength its bare rock read as a stain on the white)
// The rows for a phase (one unit: a row's whole way in), far first: approach 0 at GN_FAR, 1 at GN_NEAR.
export function groundNearRows(phase) {
  const rows = [];
  for (let i = 0; i < GROUND_NEAR_ROWS; i++) {
    const approach = frac(phase + (i + 0.5) / GROUND_NEAR_ROWS);
    const z = GN_FAR * (GN_NEAR / GN_FAR) ** approach;
    rows.push({ row: i, approach, z, y: HORIZON + FIELD_EYE / z, scale: 1 / z, opacity: smooth(approach / GN_FADE) * (1 - smooth((approach - 1 + GN_FADE) / GN_FADE)) });
  }
  return rows.sort((a, b) => a.approach - b.approach);
}
// How far the near rows' phase moves for `ahead` runway units flown with the eye ratio going from
// eyeBefore to eye (descending, the ground draws back towards the horizon; climbing, it comes down).
// A step of more than e-fold is taken as a jump (no move), unless `ownJumps` is false: at the arrival,
// where the field rows over the near rows move on however long the frame (moveGround), and a jump of
// the ground (a chapter's start, a seek, a big step) comes as ahead null and puts both back afresh
// (createSceneModel, nearGround). There a long frame (×4 low down, a hidden tab's coarse tick) moves
// both on, so neither stands still while the other moves on; only the eye ratio changing by more
// than e-fold at once is still taken as a jump.
// match: the distance whose true pace they all take (GN_MATCH at the arrival, GN_MATCH_DEPARTURE elsewhere).
// Descending while flying on, they never draw back towards the horizon nor stand still: at least
// GN_DESCENT_FLOOR of their level pace (on the glide the eye's fall would otherwise all but cancel the
// calmed forward pace, and on anything steeper than about 3.3° win: the near rows crawling back while the
// far rows beside them stream down; review of 22 Dec).
export function groundNearStep(ahead, eye, eyeBefore = eye, ownJumps = true, match = GN_MATCH) {
  const grow = Math.log(Math.max(1, eye) / Math.max(1, eyeBefore));
  const level = ahead / (Math.max(1, eye) * match);
  const move = ahead > 0 ? Math.max(level + grow, GN_DESCENT_FLOOR * level) : level + grow;
  // (A jump: no move. Told by the ground covered as it was before the paces were calmed, 22 Dec: more
  // than FIELD_NEAR x the eye ratio, the same steps as ever.)
  if (Math.abs(ownJumps ? ahead / (Math.max(1, eye) * FIELD_NEAR) + grow : grow) > 1) return 0;
  return move / GN_LOG;
}
// (The full view's box runs on under its glareshield, whose top is about this far up from its bottom: fullFramePaths.)
const FULL_SILL = 70;
// The windscreen's own window, in its picture's px: above the glareshield.
export const COCKPIT_VIEW = Object.freeze({ x0: 0, y0: 0, x1: W, y1: VIEW_BOTTOM });
// The deepest the windows show the ground (px below the horizon, in the world's own frame): the
// lowest of their corners once the picture is moved down by `down` px (the pitch) and turned by the
// bank (the world group's transform: translate(0 down) rotate(-roll CX HORIZON)). views: boxes
// { x0, y0, x1, y1 } in the windscreen picture's px (COCKPIT_VIEW, the side window's, the full view's).
export function groundDepthShown(views, roll, down) {
  const a = rad(Number(roll) || 0);
  let deepest = 0;
  for (const v of views) {
    for (const sx of [v.x0, v.x1]) for (const sy of [v.y0, v.y1]) deepest = Math.max(deepest, (sx - CX) * Math.sin(a) + (sy - down - HORIZON) * Math.cos(a));
  }
  return deepest;
}
// The near rows to draw, far first: in view (their top above the deepest point shown), not faded
// out, and only where the far rows drawn whole (cover: their [top, bottom] world y) leave a stretch
// of the row's band in view bare.
export function groundNearDrawn(rows, deepest, cover = []) {
  const bands = cover.slice().sort((a, b) => a[0] - b[0]);
  const bare = (top, bottom) => {
    let y = top;
    for (const [t, b] of bands) {
      if (t > y + 0.5) break;
      y = Math.max(y, b);
      if (y >= bottom) return false;
    }
    return y < bottom;
  };
  const low = HORIZON + deepest;
  return rows.filter((r) => r.opacity > 0.004 && r.y < low && bare(r.y, Math.min(low, r.y + GROUND_NEAR_DEPTH * r.scale)));
}
// The far rows drawn whole, as the cover groundNearDrawn takes (depth: theirs at unit scale: the
// fields' FIELD_ROW_DEPTH, the hills' LAND_ROW_DEPTH).
// A city's far rows reach only CITY_REACH lateral lines either side (beyond, its dark ground): they
// cover a band only if they reach as wide as the windows show (wide: px either side of the middle).
// (shift: where they are all drawn, as a city's rows are, at the arrival's shift; else each its own.)
export const farCover = (rows = [], depth = FIELD_ROW_DEPTH, { reach = Infinity, wide = 0, shift = null } = {}) => rows
  .filter((r) => r.opacity >= 0.99 && reach * FIELD_EYE * r.scale >= wide + Math.abs(Number.isFinite(shift) ? shift : r.shift ?? 0))
  .map((r) => [r.y, r.y + depth * r.scale]);
// How far the windows reach to the left and to the right of the centre on the ground's own level (px, the left one
// negative): as groundWidthShown below, each side on its own (the side window looks out to the right only).
export function groundSidesShown(views, roll, down) {
  const a = rad(Number(roll) || 0);
  let left = 0, right = 0;
  for (const v of views) {
    for (const sx of [v.x0, v.x1]) for (const sy of [v.y0, v.y1]) {
      const x = (sx - CX) * Math.cos(a) - (sy - down - HORIZON) * Math.sin(a);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return [left, right];
}
// What the windows can show across, [x0, x1] (px, in the world's own frame): the sides above, and never less than an
// island's map counts as its glass (DRIFT_GLASS: the windscreen and the side window), ACROSS_MARGIN_PX more either side
// (the picture moves on a little between two workings out). On the landing roll what an island's map has beyond it is
// not written: of St Maarten's and Panama's outlines, a fifth to a third.
export const ACROSS_MARGIN_PX = 100;
export function shownAcross(views, roll, down) {
  const [left, right] = groundSidesShown(views, roll, down);
  // (In steps of 50 px, so the bumps of the roll don't move it.)
  return [50 * Math.floor((CX + Math.min(left, DRIFT_GLASS[0]) - ACROSS_MARGIN_PX) / 50), 50 * Math.ceil((CX + Math.max(right, DRIFT_GLASS[2]) + ACROSS_MARGIN_PX) / 50)];
}
// How far either side of the middle (px, in the world's own frame) the windows show, as groundDepthShown.
export function groundWidthShown(views, roll, down) {
  const a = rad(Number(roll) || 0);
  let widest = 0;
  for (const v of views) {
    for (const sx of [v.x0, v.x1]) for (const sy of [v.y0, v.y1]) widest = Math.max(widest, Math.abs((sx - CX) * Math.cos(a) - (sy - down - HORIZON) * Math.sin(a)));
  }
  return widest;
}
// Which ground the near rows are on: the arrival's (under its far rows), else the hills' (climbing
// inland, under their rows, as far below the horizon as the hills are: landDrop), else the
// departure's land (under its towns and its sea); null with none of them in view.
export function groundNearOn(amount, belowShown) {
  if (layerShown(amount.fields)) return 'fields';
  if (amount.land >= 0.5) return 'land';
  return belowShown ? 'below' : null;
}

// The arrival phases where the wheels are on the runway: after the touchdown in the landing,
// and everything after it.
// (By the wheels, not the chapter: a touchdown before the landing chapter begins is on the ground too.)
function onTheGround(ch, state) {
  if (AFTER_LANDING.includes(ch)) return true;
  return FINAL.includes(ch) && (state.touchdown === true || state.airborne === false);
}

// The landing roll's ground, from the touchdown to taxi speed. The approach draws the ground squeezed
// (APPROACH_UNITS runway units a NM: a metre of ground as `s0` metres, about 0.3); the taxi view draws
// it life size (1). The roll goes from the one to the other as the speed falls, never by a jump: the
// ground passes at the speed times the stretch, which starts where the approach left it (so nothing
// speeds up at the touchdown) and grows by the speed's own power p (under 1), so the ground seen
// passing only ever slows down, reaching life size at the flight's taxi speed (taxiKt). Turning off
// at an exit ahead, it is life size by EXIT_SOLID_M before it (the taxi view's picture there), as far
// as the slowing allows: the stretch never grows faster than the speed falls. fit: what the touchdown
// gave (rollFit); shown, at shownSpeed: the stretch drawn the step before (it never shrinks).
// (This is the runway's own picture: its outline, threshold, far end and the airfield. The marks,
// edge lights and fields are drawn by the touchdown variant on top of it, b by default: life size
// from the wheels, TOUCHDOWN_VARIANTS below.)
export const EXIT_SOLID_M = 80;
export const EXIT_STRETCH_M = 520; // over this many metres before that, at the most
export function rollFit(speed, altitude, taxiKt = 17, exitAhead = false) {
  const v = Math.max(0, Number(speed) || 0);
  if (!(v > 1)) return { s0: 1, v0: v, p: 0, exit: false };
  const s0 = Math.min(1, (APPROACH_UNITS * TO_U) / 1852);
  const ref = Math.max(1, Math.min(0.9 * v, Number(taxiKt) || 17));
  const p = s0 >= 1 ? 0 : Math.min(0.9, Math.max(0, Math.log(1 / s0) / Math.log(v / ref)));
  return { s0, v0: v, p, exit: Boolean(exitAhead) };
}
// Touchdown variants: how fast the runway passes at the touchdown and through the roll (see
// docs/archive/2026-11-10-touchdown/). b, the real speed, is every flight's picture (Remy chose it on 10 Nov
// 2026); a (the old picture) and c stay as developer switches for comparison (?touchdown=a|c).
// a: the ground squeezed as on the approach all the way to the wheels, life size only at taxi speed
// (rollFit, rollStretch alone). b and c: the runway's marks, its edge lights and the fields (the
// ground passing near us) are drawn faster through the flare: below fromFt their stretch eases from
// the approach's squeeze (s0) to `touchdown` at the wheels (flareStretch), so the touchdown is fast;
// on the roll it grows from there to life size by lifeKt (the taxi speed when null) as rollStretch
// has it, so the drawn speed only ever falls and the braking is felt. What the marks run ahead of
// a's picture (marksAhead, in runway units: in the flare, then on the roll) only moves those marks
// along the runway (marksZ, their own threshold): the runway's outline, its threshold and far end,
// the approach lights, the airfield and the exit stay where a's picture puts them (thresholdZ,
// rollFit, rollLines: nothing pops or moves away).
// b: life size at the touchdown (the true ground speed); c: two thirds, life size by 60 kt.
export const TOUCHDOWN_VARIANTS = {
  a: null,
  b: { touchdown: 1, lifeKt: null, fromFt: 50 },
  c: { touchdown: 0.65, lifeKt: 60, fromFt: 50 },
};
export const DEFAULT_TOUCHDOWN = 'b';
// The variant a switch names; absent or unknown: the default, b.
export const touchdownVariant = (id) => {
  const key = typeof id === 'string' ? id.toLowerCase() : '';
  return TOUCHDOWN_VARIANTS[Object.hasOwn(TOUCHDOWN_VARIANTS, key) ? key : DEFAULT_TOUCHDOWN];
};
// The marks' stretch at this height in the flare (s0, the approach's, above it or without a variant).
export function flareStretch(variant, height, s0) {
  if (!variant) return s0;
  const at = Math.max(s0, Math.min(1, variant.touchdown));
  return s0 + (at - s0) * smooth((variant.fromFt - Math.max(0, Number(height) || 0)) / variant.fromFt);
}
// The marks' roll from the touchdown (rollFit's shape): from the variant's touchdown stretch to life
// size at its lifeKt. A chapter jump onto the ground: life size, as rollFit.
export function touchdownFit(variant, speed, taxiKt = 17, exitAhead = false) {
  const fit = rollFit(speed, 0, taxiKt, exitAhead);
  if (!variant || fit.s0 >= 1) return fit;
  const s0 = Math.max(fit.s0, Math.min(1, variant.touchdown));
  const ref = Math.max(1, Math.min(0.9 * fit.v0, Number(variant.lifeKt ?? taxiKt) || 17));
  const p = s0 >= 1 ? 0 : Math.min(0.9, Math.max(0, Math.log(1 / s0) / Math.log(fit.v0 / ref)));
  return { ...fit, s0, p };
}
export function rollStretch(fit, speed, toExit = Infinity, shown = fit.s0, shownSpeed = Infinity) {
  const v = Math.max(0.1, Number(speed) || 0);
  const bySpeed = fit.p > 0 ? fit.s0 * (fit.v0 / v) ** fit.p : fit.s0;
  const byExit = fit.exit && Number.isFinite(toExit) ? 1 - (1 - fit.s0) * smooth((toExit - EXIT_SOLID_M) / EXIT_STRETCH_M) : fit.s0;
  const most = Number.isFinite(shownSpeed) ? (shown * Math.max(v, shownSpeed)) / v : Infinity;
  return Math.min(1, Math.max(shown, bySpeed, Math.min(most, byExit)));
}

// What lies ahead on the landing roll, never further: drawn `stretch` life size from the eye, the
// ground ahead would move away as the stretch grows faster than we close in (far off, braking hard).
// So each point is drawn no further than it was ever drawn: at the least of every step's
// s (a - e) so far (s the stretch, e the eye, metres past the threshold; a the point's), the lower
// edge of those lines, kept as in the convex hull trick (the stretch never shrinks: the slopes only
// grow). Near us the step's own line is the least (the ground passes as the runway's marks do); far
// off an older one, and those come on at ROLL_DRIFT of the ground's drawn speed (drift: that share of
// the drawn metres rolled), so far things never stand still: they close in slowly, the more slowly
// the further, as the near ground spreads out to life size. rollLines: an empty edge; addRollLine: a
// step's line; rollLinesMin(lines, a): the least of them at a (Infinity for none).
export const ROLL_DRIFT = 0.2;
export const rollLines = () => ({ s: [], c: [], b: [], drift: 0 });
const crossAt = (h, i, s, c) => (h.c[i] - c) / (s - h.s[i]); // where line i and (s, c) meet (s > its slope)
export function addRollLine(h, s, e) {
  if (!Number.isFinite(s) || !Number.isFinite(e)) return h;
  const c = -s * e + h.drift;
  let n = h.s.length;
  if (n && s < h.s[n - 1]) return h; // (never: the stretch never shrinks)
  if (n && s - h.s[n - 1] < 1e-12) {
    if (c >= h.c[n - 1]) return h; // as steep and no lower: never the least
    h.s.pop(); h.c.pop(); h.b.pop(); n--;
  }
  // (The last line drops out where the new one undercuts it all the way to the one before.)
  while (n >= 2 && crossAt(h, n - 1, s, c) >= h.b[n - 2]) { h.s.pop(); h.c.pop(); h.b.pop(); n--; }
  if (n) h.b[n - 1] = crossAt(h, n - 1, s, c);
  h.s.push(s); h.c.push(c); h.b.push(-Infinity);
  return h;
}
export function rollLinesMin(h, a) {
  const n = h?.s?.length ?? 0;
  if (!n) return Infinity;
  // (b falls along the edge: the line for a is the first whose b is at or below it.)
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (h.b[mid] <= a) hi = mid; else lo = mid + 1; }
  return h.s[lo] * a + h.c[lo] - h.drift;
}
// The arrival kit's frame (taxiParams' arrivalFrame) at a point a m past the threshold: its distance
// ahead of the frame's eye, as drawn (at most what the roll's lines allow, let go by relax m on the
// route).
export const frameAhead = (af, a) => Math.min(af.s * (a - af.eyeM), rollLinesMin(af.lines, a) + (af.relax ?? 0));
// On the taxi in, the roll's lines let go by this share of the metres we come forward (in the frame,
// along the landing runway's heading): what was drawn short of where it is closes in on us at
// 1 - ROUTE_RELAX of our speed (the roll's ROLL_DRIFT) until it stands where it is, life size. Never
// moving away, and at its place long before we reach it: once we have come forward 1.25 times its shortfall.
export const ROUTE_RELAX = 1 - ROLL_DRIFT;
// The most we have come forward (m, along the landing runway's heading: the route's y) anywhere on
// the route up to m metres along it: never less further on, so a leg that turns back never sends the
// far side away again. From the route alone (a table per route, every metre), so a jump or a hidden
// tab lands on the same value as flying there.
const gainedTables = new WeakMap();
export function routeGained(route, m, turnM = 40) {
  if (!route?.length) return 0;
  let byTurn = gainedTables.get(route);
  if (!byTurn) gainedTables.set(route, (byTurn = new Map()));
  let table = byTurn.get(turnM);
  if (!table) {
    const n = Math.ceil(taxiLength(route)) + 1;
    table = new Float64Array(n + 1);
    let most = 0;
    for (let i = 0; i <= n; i++) { most = Math.max(most, taxiPlace(route, i, turnM).y); table[i] = most; }
    byTurn.set(turnM, table);
  }
  // (Between two metres, in between: never falling, never a step.)
  const at = Math.min(table.length - 1, Math.max(0, Number(m) || 0));
  const i = Math.min(table.length - 2, Math.floor(at));
  return table[i] + (table[i + 1] - table[i]) * (at - i);
}

// The base of the cloud layer overhead (the scenery's): the arrival's (Nice–Orly's clears below about
// 6,800 ft), the departure's before.
const layerBase = (ch, sc = NO_SCENERY) => (ARRIVAL.includes(ch) ? sc.clouds.arrival.base : sc.clouds.departure.base);

// The arrival's own numbers: clouds by altitude (the climb in reverse), the fields below them,
// the city, the landing runway from the glide path, the slope lights, and the pitch through the flare.
// view.rolled: distance rolled on the runway since the touchdown (runway units);
// view.touchdownToGo: toGo at the touchdown; view.sinceTouchdown: seconds since it.
function arrivalParams(ch, view, state) {
  const sc = sceneryOf(state);
  // The arrival's cloud layer (the scenery's: Nice–Orly's base 6,800 ft, tops 7,500 ft over Paris).
  const { base, tops, ceiling } = sc.clouds.arrival;
  const alt = state.altitude ?? 0;
  const height = heightAbove(state);
  const toGo = distanceToGo(state);
  const grounded = onTheGround(ch, state);
  const flying = !grounded;
  const city = arrivalOf(state).city;
  const vs = state.vs ?? 0;
  const fieldsVisible = grounded ? 1 : 1 - smooth((alt - base) / 800);
  // The runway: the threshold toGo ahead while flying; on the runway, it slides behind us.
  // Flying, the model's approachZ: toGo glided between the systems' 0.1 s steps.
  const thresholdZ = grounded ? (view.touchdownToGo ?? 0) * APPROACH_UNITS - (view.rolled ?? 0)
    : Number.isFinite(view.approachZ) ? view.approachZ : toGo * APPROACH_UNITS;
  let pitch;
  let flare = 0;
  if (grounded) {
    // The main wheels touch at about 5° nose up, then the nose comes down over a few seconds.
    const since = Number.isFinite(state.touchdownT) && Number.isFinite(state.t) ? state.t - state.touchdownT : view.sinceTouchdown ?? 99;
    pitch = 5 * (1 - smooth(since / 4));
  } else if (state.flare) {
    // The flare: from about 35 ft the nose comes up a little, about 2.5° more by the touchdown.
    flare = smooth((35 - height) / 25);
    pitch = 2.5 + 2.5 * flare;
  } else {
    // As the PFD shows it (src/attitude.js): the approach's attitude eased in (the model's configured).
    pitch = airPitch(vs, Number.isFinite(view.configured) ? view.configured : approachWanted(state)) + goAroundPitch(state);
  }
  return {
    // The Alps of the cruise's first minutes, gone by the descent on a long flight; a short one still
    // has them: they go on fading by the time since the cruise began (cruiseT), sinking as in the air.
    terrainVisible: 1, rightRangeVisible: alpsByCruise(view.cruiseT, sc), leftRangeVisible: 0, seaVisible: 0, runwayVisible: 0,
    ...rangePose(alt),
    // Above the cloud tops the sea of clouds, then the white-out, then the layer overhead.
    // (Its base seen overhead below it only when the scenery says so: none on a clear night.)
    // Going down into the layer the deck gives way to the ground as the ground comes in (the two add
    // up to the whole), so the bottom of the view never shows the pale sky between them (13 Nov: it
    // used to fade 100-1,000 ft above the tops, the fields only from 800 ft above the base).
    floorVisible: flying ? 1 - fieldsVisible : 0,
    whiteout: flying ? bump(alt, base - 1000, base + 200, tops + 900) * 0.95 : 0,
    ceilingVisible: ceiling ? 1 - smooth((alt - (base - 300)) / 600) : 0,
    ceilingY: 40 + 230 * clamp01((alt - 500) / (base - 300)),
    fieldsVisible,
    // The city on the horizon (none without one in the arrival's kit).
    // (Both by the distance to go, whichever chapter: never because the approach began.)
    parisVisible: city ? fieldsVisible * smooth((50 - toGo) / 15) : 0,
    parisScale: parisScale(toGo, city),
    // (A special flight's missed approach takes the runway away and brings it back as the localiser
    // is caught again: approachSeen, eased by src/systems.js tickMissed; 1 on every other flight.)
    approachVisible: grounded ? 1 : fieldsVisible * (1 - smooth((toGo - 14) / 4)) * (Number.isFinite(state.approachSeen) ? state.approachSeen : 1),
    // Turning west onto the approach, the late-morning sun goes behind us, and stays gone (the model
    // hides it only once it is out of sight: sunInSight).
    sunHide: ch === 'descent' ? 0 : 1,
    grounded, height, toGo, flare,
    thresholdZ,
    // (A touchdown variant's marks, run ahead of the picture in the flare: the marks' own threshold.)
    ...(view.marksAhead ? { marksZ: thresholdZ - view.marksAhead } : {}),
    // (Over an island's map, from the height led on between the systems' steps (view.altLed), as the map is seen from
    // where we are led on (mapSpot): the runway, the airfield and the island come down every frame together, not in their
    // ten steps a second. Elsewhere still from the steps': the other arrivals' ground (their fields, maps, hills, towns)
    // is placed from the steps' own position, and a smooth eye over a stepping place would rock it back and forth.)
    eyeRatio: grounded ? 1 : eyeRatio(Number.isFinite(view.altLed) && sc.arrivalMap?.land?.length ? Math.max(0, height + view.altLed - alt) : height),
    papi: papiLights(height, toGo),
    fieldPhase: view.fieldPhase ?? 0,
    fieldRows: view.fieldRows ?? fieldRows(view.fieldPhase ?? 0),
    pitch,
    roll: grounded ? 0 : (ch === 'descent' ? 0.3 : 0.2) * Math.sin(state.t * 0.13),
    lift: 0, runwayScale: 1, runwayEye: 1, runwayGrass: 1, runwayFade: 1,
  };
}

// What the windscreen is shown (its view), kept from the flight's events as main.js keeps it, and
// the robot (tests/golden.mjs, the continuity test, tools/frames.html): view.phase, the chapter's
// phase; view.phaseTime, the seconds flown in it (the caller adds them), from 0 at each chapter (the
// push carries on into the engine start) and again when the brakes come off for the push.
// view.chapter, the chapter's id, and view.chapterLead, what to add to phaseTime for the seconds
// into the chapter itself (chapterTime): the light by the clock goes by them (src/light-clock.js).
export function followView(view, ev) {
  if (ev.type === 'chapter') {
    view.chapter = ev.id;
    const carried = view.phase === 'pushback' && ev.phase === 'engine-start';
    view.chapterLead = carried ? -(view.phaseTime ?? 0) : 0;
    if (!carried) view.phaseTime = 0;
    view.phase = ev.phase;
  }
  if (ev.type === 'set' && ev.key === 'parkbrake' && ev.value === 'released' && view.phase === 'pushback') {
    view.chapterLead = (view.chapterLead ?? 0) + (view.phaseTime ?? 0);
    view.phaseTime = 0;
  }
  return view;
}
// The seconds into the view's chapter (followView), from the flight's own clock (view.phaseTime).
export const chapterTime = (view) => Math.max(0, (view.phaseTime ?? 0) + (view.chapterLead ?? 0));

// view: { phase, phaseTime, taxiM?, rollDistance?, floorPhase?, dreamMountains? }: phase, the flight's
// phase (src/phases.js; an unknown one is drawn as the first), phaseTime, the seconds flown in it. taxiM (metres
// along the taxi route, smoothed between the systems' steps), rollDistance and floorPhase are kept
// by createSceneModel; without them sceneParams uses the systems' taxiM and starts the others at 0.
// dreamMountains (default false): the Alps tower over the horizon whatever the altitude.
// The moon's slide, px: the stars' shift wrapped to half a turn either way (the moon is drawn once a
// turn, TURN_PX: windscreen-art.js n.moonTurn); where it is in view it is where the star field's copy in
// view drew it before (the star field repeats every W).
export const moonShift = (starShift) => wrapTo(starShift + TURN_PX / 2, TURN_PX) - TURN_PX / 2;

// Where a bearing (degrees true) is drawn, px from CX, within ±180° of the way we face: at the arrival
// on the ground by the taxi's pan from the final course (arrivalTaxi, pan, finalCourse); at the
// departure on the ground by the taxi's own heading (departureTaxi, groundHeading); in the air by the
// heading drawn.
export function bearingShiftOf(b, { arrivalTaxi = false, pan = 0, finalCourse: course = 0, departureTaxi = false, groundHeading = 0, heading = 0 } = {}) {
  if (arrivalTaxi) return wrap180(pan / PAN_PER_DEG + wrap180(b - course)) * PAN_PER_DEG || 0;
  if (departureTaxi) return -wrap180(groundHeading - b) * PAN_PER_DEG || 0;
  return slideFor(heading, b);
}

// A city's lights on the departure's horizon (dep.cityGlow, from its kit): how much of it shows (on the
// ground and low in the climb, fading by 2,000 ft above the field, the overcast's base above us by
// then) and where (px: base, where the take-off runway's heading is drawn; the city at its bearing).
export const CITY_GLOW_FT = [400, 2000];
export function cityGlowParams(ch, dep, above, base) {
  const g = dep.cityGlow;
  if (!g) return { cityGlowVisible: 0, glowShift: 0 };
  const low = DEPARTURE_GROUND.includes(ch) || ch === 'climb' ? 1 - smooth((above - CITY_GLOW_FT[0]) / (CITY_GLOW_FT[1] - CITY_GLOW_FT[0])) : 0;
  return { cityGlowVisible: low, glowShift: base + wrap180(g.bearing - (dep.heading ?? 0)) * PAN_PER_DEG };
}

// The scenery's far peak (sc.peaks[0]: a snow-capped cone, Snæfellsjökull), placed from the
// arrival airport (its kit's arp, else the route's end) by its bearing and distance, and seen from
// where we are: its bearing (drawn there: bearingShift), how far (it shows from PEAK_KM[0] km,
// fully by PEAK_KM[1], and only on the second half of the route), its size by the distance (its
// height drawn `rise` times taller than it looks), and sinking towards the clouds as the Alps do
// high up (rangePose). Hidden under the arrival's cloud ceiling.
export const PEAK_KM = [320, 240];
const KM_PER_NM = 1.852;
const placeMade = new WeakMap();
export function peakPoint(lm, from) {
  let byFrom = placeMade.get(lm);
  if (!byFrom) placeMade.set(lm, (byFrom = new Map()));
  const key = `${from.lat},${from.lon}`;
  if (!byFrom.has(key)) {
    const d = lm.km / 6371;
    const [la, lo, b] = [rad(from.lat), rad(from.lon), rad(lm.bearing)];
    const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lon = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
    byFrom.set(key, { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI });
  }
  return byFrom.get(key);
}
const NO_PEAK = { peakVisible: 0, peakShift: 0, peakW: 0, peakH: 0, peakDrop: 0 };
// A mountain nearer than the horizon stands on the ground in front of it: its foot never above the
// ground far below's horizon as drawn (p.farGroundDrop, a pixel under it), whatever the height. (High up
// its own drop is the deeper; coming down, below about FL150, the horizon's: the deck's far edge.)
export const standOnGround = (drop, groundDrop) => Math.max(drop, groundDrop + 1);
// A hill that stands on the arrival's ground (a peak's stand 'ground': Mount Royal, a few miles off the
// final) is near enough that its foot lies well down on the ground, not on the horizon: it is placed as the
// arrival's map places the ground (src/arrival-map.js: across by its true bearing in perspective, down in
// the approach's own depth), so it stands on its own part of the island. Its width is its true width there,
// its height its true height at that depth drawn `rise` times taller. Hidden while the arrival's ground is (fields) and
// once it is nearer than PEAK_NEAR_M ahead (passing it, it has gone out of the side window).
export const PEAK_NEAR_M = 1500;
export const GROUND_PEAK_KM = [42, 30];
function groundPeak(lm, here, at, heading, state, seen) {
  const m = distanceNm(here, at) * 1852;
  const angle = rad(wrap180(bearing(here, at) - heading));
  const ahead = m * Math.cos(angle);
  if (!(ahead > PEAK_NEAR_M)) return { ...NO_PEAK, peakOnGround: true };
  const eye = eyeRatio(heightAbove(state));
  return {
    // (Far off a hill a few hundred metres high is a speck: it comes in between GROUND_PEAK_KM.)
    peakVisible: seen * smooth((GROUND_PEAK_KM[0] - m / 1000) / (GROUND_PEAK_KM[0] - GROUND_PEAK_KM[1])),
    peakOnGround: true,
    peakShift: (TAXI_F * m * Math.sin(angle)) / ahead,
    peakW: (TAXI_F * lm.widthKm * 1000) / ahead,
    peakH: ((TAXI_F * lm.heightM) / ahead) * lm.rise,
    peakDrop: (FIELD_EYE * eye * M_APP) / ahead,
    // (How far it is washed into the haze: none near, about half 40 km off.)
    peakHaze: Math.min(0.7, m / 80000),
  };
}
// A placed valley (src/valley.js placeOf) from where we are: the shift of its line (px: valleyBearing,
// from the field's bearing far off to its course near), and the real sun's from where its glow was drawn
// ({ glowPx, offNose }; none without the real sun).
export function valleyPlace(sc, state, p, bearingShift) {
  const course = Number.isFinite(sc.valley.place?.course) ? sc.valley.place.course : finalCourse(state);
  const end = state.route?.points?.at(-1);
  const arp = arrivalOf(state).arp;
  const field = end && Number.isFinite(end.lat) ? end : arp ? { lat: arp[0], lon: arp[1] } : null;
  const here = Number.isFinite(state.lat) && Number.isFinite(state.lon) && (state.lat !== 0 || state.lon !== 0) ? { lat: state.lat, lon: state.lon } : null;
  const toField = field && here && distanceNm(here, field) > 0.5 ? bearing(here, field) : null;
  const along = valleyBearing(course, toField, p.toGo ?? distanceToGo(state), Boolean(state.airborne));
  // (On the ground too it stands at its own bearing, and turns past the windows exactly as we turn; the mountains go
  // on all round the airfield: src/valley.js ROUND_DEG.)
  const shift = bearingShift(along);
  const offLine = shift / PAN_PER_DEG;
  if (!Number.isFinite(p.sunBearing)) return { shift, sun: null, offLine };
  const ref = Number(sc.valley.place.glowRef) || 0;
  return { shift, offLine, sun: { glowPx: (wrap180(p.sunBearing - along) - ref) * PAN_PER_DEG, offNose: bearingShift(p.sunBearing) / PAN_PER_DEG } };
}
export function peakParams(sc, state, bearingShift, alt, heading = state.heading) {
  const lm = sc.peaks?.[0];
  const end = state.route?.points?.at(-1);
  const arp = arrivalOf(state).arp;
  const from = arp ? { lat: arp[0], lon: arp[1] } : end;
  if (!lm || !from || !state.route) return NO_PEAK;
  const here = Number.isFinite(state.lat) && Number.isFinite(state.lon) && (state.lat !== 0 || state.lon !== 0) ? { lat: state.lat, lon: state.lon } : from;
  const at = peakPoint(lm, from);
  const km = Math.max(1, distanceNm(here, at) * KM_PER_NM);
  const b = bearing(here, at);
  // (The planned route's length: a direct-to or the vector planned again starts a shorter one.)
  const second = (state.toGo ?? Infinity) < (state.planNm || state.route.length || 0) / 2;
  const seen = second ? smooth((PEAK_KM[0] - km) / (PEAK_KM[0] - PEAK_KM[1])) : 0;
  if (lm.stand === 'ground') return groundPeak(lm, here, at, Number.isFinite(heading) ? heading : 0, state, seen);
  const deg = (x) => (Math.atan(x) * 180) / Math.PI;
  return {
    peakVisible: seen,
    peakShift: seen > 0 ? bearingShift(b) : 0,
    peakW: 2 * deg(lm.widthKm / 2 / km) * PAN_PER_DEG,
    peakH: deg(lm.heightM / 1000 / km) * PAN_PER_DEG * lm.rise,
    peakDrop: state.airborne ? rangePose(alt).rangeDrop : 0,
  };
}

// The arrival also takes fieldPhase, rolled, touchdownToGo and sinceTouchdown (see arrivalParams).
// The strobes' glint on the window frame (t: the systems' clock, s): two flashes every 1.1 s, at 0
// and 0.14 s, as the real strobes' double flash; each at full for 0.025 s, then fading out over
// 0.1 s, a soft glint rather than a hard on and off (Remy, 12 Nov: the flashes "too aggressive to
// the eye"; kinder to light-sensitive players too). 0 to 1.
// The systems' step at ×1 (s): the most the glint clock is led on past their time (a step at the clock's rate).
export const GLINT_STEP = 0.1;
export function strobeFlash(t) {
  const s = (((Number(t) || 0) % 1.1) + 1.1) % 1.1;
  const one = (d) => (d < 0 ? 0 : d <= 0.025 ? 1 : Math.max(0, 1 - (d - 0.025) / 0.1) ** 2);
  return Math.max(one(s), one(s - 0.14));
}
export function sceneParams(view, state) {
  const ch = picturePhase(knownPhase(view.phase), view, state);
  const t = Math.max(0, view.phaseTime ?? 0);
  const rollDistance = view.rollDistance ?? 0;
  const floorPhase = view.floorPhase ?? 0;
  const dreamMountains = Boolean(view.dreamMountains);
  const sc = sceneryOf(state);
  const timeOfDayValue = Number.isFinite(view.lightTod) ? view.lightTod
    : sc.light.clock ? clockTimeOfDay(sc.light.clock, (Number.isFinite(view.lightClock) ? view.lightClock : lightSeconds(sc, view, state, chapterTime(view)) ?? 0) / 60)
    : timeOfDay(ch, t, state, view.todSince ?? null);
  const skyDepth = state.airborne ? skyDepthAt(state.altitude ?? 0) : 0;
  const light = lightAt(timeOfDayValue, skyDepth, sc);
  const released = state.parkbrake === 'released';

  // Take-off: rotate over 3 s (the nose up to 10°, a little bank), then, as the PFD does (pfd.js
  // pitchOf), from 8 s to 20 s after the rotation settle to the climb's pitch (by the climb rate)
  // and its gentle sway: the same in the take-off and the climb phases, so no jump between them.
  const since = state.rotated ? Math.max(0, state.t - state.rotateT) : 0;
  const r = smooth(since / ROTATE_SECONDS);
  const settle = smooth((since - ROTATE_SECONDS) / 12);
  const rotationPitch = 10 * r;
  const roll = state.rotated ? r * (3.5 - 1.2 * settle) + 0.4 * settle * Math.sin(since * 0.31) : 0;
  const settled = smooth((since - 8) / 12);

  // Climb and cruise, all by altitude (so the picture is the same at any speed, or after a jump):
  // pitch follows the climb rate; the coast shrinking below; the departure's cloud layer coming down to
  // meet us from above, a short white-out in it, then the sea of clouds below, dropping and
  // finer as we go up, and the sky deepening; the Alps on the right early in the cruise; a
  // contrail now and then.
  const air = EN_ROUTE.includes(ch);
  const alt = state.altitude ?? 0;
  // (Above the departure's field: what the take-off and the climb see of its ground.)
  const above = heightOverDeparture(state);
  const { base, tops } = sc.clouds.departure;
  // The nose in the air as the PFD has it (src/attitude.js).
  const nosePitch = airPitch(state.vs ?? 0, Number.isFinite(view.configured) ? view.configured : approachWanted(state)) + goAroundPitch(state);
  const airSway = 0.3 * Math.sin(state.t * 0.13);
  // From the rotation through the climb: the take-off's pitch and bank settling to the climb's.
  const fromTakeoff = state.rotated && (ch === 'takeoff' || ch === 'climb');
  // A low overcast over the departure (the scenery's clouds.departure.overcast: Paris in November): its
  // base seen overhead from soon after the lift-off, climbed through, then the deck under us; nothing
  // of the climb's own layers by height below it (the hills, the sea, the scattered cloud).
  const overcast = sc.clouds.departure.overcast;
  const ceilingVisible = !air ? 0 : overcast ? smooth((above - 300) / 1200) * (1 - smooth((alt - (base + 350)) / 400))
    : smooth((alt - 500) / 1500) * (1 - smooth((alt - (base + 350)) / 400));
  const whiteout = air ? bump(alt, base - 200, base + 600, tops + 100) * 0.95 : 0;
  const floorVisible = air ? smooth((alt - (base + 600)) / 700) : 0;
  // The climb itself: its layers by altitude (climbLayers), the take-off to the cruise.
  const climbing = ch === 'climb';
  // (A low cruise, a short hop's FL240: the climb's land, small clouds and cirrus are still there at the
  // top of the climb, so they go on by the altitude into the cruise and fade over its first minutes
  // (by the cruise's own seconds, kept on into the descent) rather than going when the chapter changes.
  // At FL360 they are all gone by the top of the climb: nothing changes there.)
  const cruiseSeconds = Number.isFinite(view.cruiseT) ? view.cruiseT : ch === 'cruise' ? t : 9999;
  const fromClimb = climbing ? 1 : state.airborne && ['cruise', 'top-of-descent', 'descent'].includes(ch) ? 1 - smooth((cruiseSeconds - 30) / 120) : 0;
  const layers = fromClimb > 0 ? climbLayers(alt, alt - above) : null;
  // (A flat departure, Orly: no hills behind it, none below the climb.)
  const flat = departureOf(state).flat;
  // Seconds since the cruise began, on into the arrival (the model keeps them: view.cruiseT).
  const cruiseT = Number.isFinite(view.cruiseT) ? view.cruiseT : ch === 'cruise' ? t : ch === 'top-of-descent' ? 9999 : 0;
  // Passing traffic, its contrail behind it, now and then in the cruise (src/passing-traffic.js). (One
  // crossing the sky as the cruise ends finishes its crossing, by the cruise's own seconds, cruiseT,
  // fading as we come down through FL260 to FL200 (contrailHigh); no new one starts.)
  const afterCruise = (ch === 'top-of-descent' || ch === 'descent') && Number.isFinite(view.cruiseT) && Number.isFinite(view.cruiseEndT);
  // (How dark it is for the passing traffic: the model keeps it (view.cruiseNight), taking the light of
  // the moment until the stretch's crossing comes in and holding it from then (crossingSettled), so a crossing never changes
  // kind under the player's eyes; a flight that crosses dusk or dawn still gets the right mix for its
  // next crossing. Without the model, the light now. At night the crossing kinds are much the likelier:
  // src/passing-traffic.js OPPOSITE_SHARE.)
  const cruiseNight = Number.isFinite(view.cruiseNight) ? view.cruiseNight : 1 - clamp01(light.daylight ?? 0);
  // (By the flight's own clock, which the runner goes by too (skyTaken): the cruise's drawn seconds and those flown with no
  // frame, a hidden tab: view.unseenT, and of them those before the cruise's end, view.unseenEndT.)
  const everyday = ch === 'cruise' || afterCruise ? crossingAt(trafficSeed(state), cruiseT + (view.unseenT ?? 0), ch === 'cruise' ? Infinity : view.cruiseEndT + (view.unseenEndT ?? 0), cruiseNight) : null;

  // And the ones the crew point at (SET sighting), by the systems' clock (the model's, moved on between their steps:
  // view.sightT): those in the sky as the cruise ends finish their crossing the same way.
  // (30 times a second of real time, at any speed, under a pixel a step at ×1: drawn at every frame it cost over the budget, docs/performance-measurements.md.)
  const sightStep = (Number(view.clockRate) > 0 ? Number(view.clockRate) : 1) / 30;
  const sightT = Math.round((Number.isFinite(view.sightT) ? view.sightT : Number(state.t) || 0) / sightStep) * sightStep;
  const sightings = ch === 'cruise' || ch === 'top-of-descent' || ch === 'descent'
    ? sightingsAt(trafficSeed(state), state.sightings, sightT).map((c) => ({ ...c, pose: trafficPose(c) })) : [];
  // (One at a time: a regular one that would come in beside them is held back.)
  const traffic = everyday && !heldBack(trafficSeed(state), state.sightings, sightT, everyday) ? everyday : null;

  // Taxi: along the route, the scenery panning as we turn.
  const taxi = taxiParams(ch, view, state);

  // Turns: the heading (the model's, followed between the systems' steps), the bank, the slides.
  const dep = departureOf(state);
  const flownUnits = Number.isFinite(view.runwayFlown) ? view.runwayFlown : state.route ? takeoffUnitsFlown(state) : rollDistance;
  const heading = Number.isFinite(view.heading) ? view.heading : Number.isFinite(state.heading) ? state.heading : dep.heading;
  // The bank: the model's, followed between the systems' 0.1 s steps, or the systems' own.
  const bank = state.airborne ? (Number.isFinite(view.bank) ? view.bank : Number(state.bank) || 0) : 0;
  const ref = phaseHeading(ch, state);
  const turnShift = slideFor(heading, ref);
  // Taxiing at the departure (or lining up), the drawn taxi's own heading, so the scenery turns with the taxiway.
  const departureTaxi = taxi.taxiVisible === 1 && taxi.taxiSide === 'departure';
  const shift = departureTaxi ? -(taxi.taxiGroundHeading - dep.heading) * PAN_PER_DEG || 0 : turnShift;
  const arrivalShift = slideFor(heading, finalCourse(state));

  const beacon = state.controls.beacon === 'on' ? Math.max(0, Math.sin(2 * Math.PI * state.t)) ** 4 : 0;
  // (The strobes by the scene model's glint clock, led on between the systems' steps, or the systems' own.)
  const strobe = state.controls.strobe === 'on' && (state.speed > 0 || ch === 'takeoff') ? strobeFlash(Number.isFinite(view.glintT) ? view.glintT : state.t) : 0;
  const bumps = jolt(state);

  const p = {
    flightPhase: ch, // (phase is the time of day's word: night, first light...)
    timeOfDay: timeOfDayValue,
    skyDepth,
    ...light,
    // (The terminal close ahead hides some of the hills: STAND_HILLS on the stand.)
    terrainVisible: air ? 1 : 1 - (1 - STAND_HILLS) * taxi.terminalNear,
    // The Alps of the cruise (the right range), far off on the right from the climb on. On the
    // departure's ground the snowy mountains are the left range's, at their real bearing (alpsShift).
    rightRangeVisible: !sc.alps ? 0 : climbing ? layers.rightRangeVisible : air ? alpsByCruise(cruiseT, sc) : 0,
    dreamMountains,
    ...(climbing && !dreamMountains ? climbRangePose(alt) : rangePose(air ? alt : 0, dreamMountains)),
    // The hills behind the departure, on the horizon from the ground; climbing, they sink below us.
    leftRangeVisible: flat ? 0 : 1 - smooth((above - HILLS_SINK_FT[0]) / (HILLS_SINK_FT[1] - HILLS_SINK_FT[0])),
    // The sea and the coast: on the ground at the departure at their bearing (the taxi view's
    // grass shows the sea where the shore is), and climbing until the hills inland have taken over below.
    // (Inland, without a coast or a sea in the departure's kit, the same ground below has no sea: seaward. A sea
    // without the coast's art: an island's field, Bermuda's as a departure, the sea all round it: its look.sea.)
    seaVisible: DEPARTURE_GROUND.includes(ch) ? 1 : climbing ? (overcast ? 1 - smooth((alt - tops) / 800) : layers.seaVisible) : 0,
    seaward: Boolean(dep.coast || dep.sea),
    // The haze where the ground meets the sky: deeper the higher we are (0 to 1 by the layer).
    groundHaze: ch === 'takeoff' || ch === 'climb' ? clamp01(above / (base - 500)) : 0,
    // The tug, hooked on from the push's chapter, until the push is done and the brakes are set:
    // it drives up and away (the model fades it over a few seconds).
    tugVisible: ch === 'pushback' || (ch === 'engine-start' && (released || (Number(state.pushT) || 0) < PUSH_TURN_SECONDS)) ? 1 : 0,
    ...taxi,
    heading, bank,
    // Sideways, px: the mountains and the sun, the stars, the sea and the coast, the take-off runway;
    // the clouds (by the turn so far); the arrival's ground.
    // (In the climb the Alps are drawn for the cruise's heading: they show from the climb on, and
    // so sit where the cruise has them by the top of the climb.)
    mountainShift: ARRIVAL.includes(ch) ? 0 : climbing ? slideFor(heading, phaseHeading('cruise', state)) : shift,
    // The hills and the snowy mountains behind the departure: drawn for its runway's heading (on the
    // ground, the taxi's pan), moved round to where its kit says they stand (alpsShift).
    leftShift: ARRIVAL.includes(ch) ? 0 : (departureTaxi ? shift : slideFor(heading, dep.heading)) + alpsShift(dep),
    sunShift: shift,
    starShift: shift,
    // The tableaux (src/tableaux.js) stand where they stand: their layer pans with our turns.
    tableauShift: shift,
    runwayShift: shift,
    cloudShift: Number.isFinite(view.turned) ? -view.turned * PAN_PER_DEG : turnShift,
    arrivalShift,
    runwayVisible: ch === 'takeoff' ? 1 : ch === 'climb' ? 1 - smooth((above - 2000) / 3000) : 0,
    scrollRate: Math.max(0, state.speed) * SCROLL_PER_KT,
    rollDistance,
    runwayScroll: frac(rollDistance / DASH_SPACING),
    // The take-off runway's far end, runway units ahead (Infinity without a length in the kit).
    runwayEndUnits: runwayEndUnits(dep),
    // (From the metres the systems have flown since the line-up, so a hidden tab, drawing nothing
    // while the systems fly on, comes back to the right place; the dashes scroll by rollDistance.)
    // (The model glides it between the systems' 0.1 s steps: view.runwayFlown.)
    runwayEndZ: runwayEndUnits(dep) - flownUnits,
    // The same, as the runway units flown from the line-up's stop (the ground beside the runway,
    // the other runway and the sea are placed by it, as the runway's end is).
    runwayFlown: flownUnits,
    // Where we are over the departure's ground, for the sea seen from the air (belowEye): metres
    // ahead of the take-off runway's threshold, to its left, and the eye's height (m). (The model
    // glides it: view.below.)
    ...belowEye(state, dep),
    ...(view.below ?? {}),
    // The departure's coast art (its kit's look.coast): Nice's hills, the Estérel, the city.
    coastArt: dep.coast,
    // The departure's ground drawn from the take-off view, then as it is from where we are
    // (groundViewOf): how far from one to the other, the runway's heading and the line-up's after.
    groundT: groundMorph(state),
    runwayHeading: dep.heading ?? 0,
    lineUpAfter: dep.lineUp?.after ?? 0,
    pitch: (fromTakeoff ? rotationPitch + (nosePitch - rotationPitch) * settled : air ? nosePitch : 0) + bumps.pitch,
    roll: (fromTakeoff ? roll + (airSway - roll) * settled : air ? airSway : roll) + bank + bumps.roll,
    shakeY: bumps.y, // px down, on top of the pitch
    // The take-off runway lies down and falls behind from the lift-off, by the height (runwayGoodbye):
    // the same into the climb as in the take-off.
    ...runwayGoodbye(ch === 'climb' || (ch === 'takeoff' && state.rotated) ? above : 0, fromTakeoff ? (rotationPitch - nosePitch) * settled : 0, bank),
    ceilingVisible: climbing && !overcast ? 0 : ceilingVisible, ceilingY: 40 + 230 * clamp01((alt - 500) / (base - 900)),
    ceilingPhase: view.ceilingPhase ?? 0,
    whiteout: climbing && !overcast ? layers.whiteout : whiteout,
    floorVisible: climbing && !overcast ? layers.floorVisible : floorVisible,
    floorReach: climbing && !overcast ? layers.floorReach : 1,
    landVisible: layers && !overcast && !flat ? layers.landVisible * fromClimb : 0,
    // (The small clouds ahead come out from 300 ft, in the take-off too if it's still going on then.)
    cumulusVisible: overcast ? 0 : layers ? layers.cumulusVisible * fromClimb : ch === 'takeoff' && state.airborne ? climbLayers(alt, alt - above).cumulusVisible : 0,
    cirrusVisible: layers ? layers.cirrusVisible * fromClimb : 0,
    landHaze: layers ? layers.landHaze : 0,
    ...climbGeometry(alt, tops, dep.hillsFt),
    ...climbPhases(view.climbPhase ?? 0),
    floorDrop: floorDrop(alt, deckTops(ch, sc)),
    floorDetail: floorDetail(alt, deckTops(ch, sc)),
    floorPhase,
    // How much of the sea of clouds' near rows shows: by the bank (the drawn one, without the bumps).
    floorBelow: bankBelow(bank),
    traffic, trafficPose: traffic ? trafficPose(traffic) : null, trafficSettled: crossingSettled(trafficSeed(state), cruiseT + (view.unseenT ?? 0)), cruiseNight, sightings, sightT,
    // (By the height alone, the cruise too: a short hop's FL240 cruise has its traffic a little fainter,
    // and leaving it changes nothing. At FL360 it is 1 either way.)
    contrailHigh: smooth((alt - 20000) / 6000),
    beacon, strobe,
    darkness: state.powered ? 0 : 0.3,
    // The arrival's layers, off before it.
    fieldsVisible: 0, parisVisible: 0, parisScale: parisScale(distanceToGo(state), arrivalOf(state).city), approachVisible: 0, sunHide: 0,
    // Where the city's skyline shrinks towards, px (the arrival kit's city.pivotX).
    parisPivotX: arrivalOf(state).city?.pivotX ?? CX,
    // The landing runway's length (the arrival kit's, m), and where the approach lights' flasher is
    // on its run in (0 to 1, ALS_FLASH runs a second, by the systems' clock).
    arrivalLength: arrivalOf(state).length,
    edgeLightsPx: arrivalOf(state).airfield?.edgeLightsPx,
    // (False: the runway has no approach lights, look.airfield.approachLights.)
    approachLights: arrivalOf(state).airfield?.approachLights !== false,
    alsFlash: frac((Number(state.t) || 0) * ALS_FLASH),
    fieldPhase: view.fieldPhase ?? 0,
    fieldRows: [],
    // A city's lights on the departure's horizon (its kit's look.cityGlow: Paris from Orly), at its
    // bearing, on the ground and low in the climb.
    ...cityGlowParams(ch, dep, above, departureTaxi ? shift : slideFor(heading, dep.heading)),
    // The far skyline on the taxi in (the arrival kit's: Orly's trees and blocks; none at Keflavík).
    farSkyline: arrivalOf(state).farSkyline,
  };
  const bearingShift = (b) => bearingShiftOf(b, { arrivalTaxi: taxi.arrivalTaxi, pan: taxi.pan, finalCourse: finalCourse(state), departureTaxi, groundHeading: taxi.taxiGroundHeading, heading });
  // The aurora at its bearing (the scenery's aurora.bearing), or with the stars (null).
  p.auroraShift = sc.auroraBearing === null ? null : bearingShift(sc.auroraBearing);
  // The sun on its real side (a scenery with sun: "real"): at its bearing from the heading drawn, its height
  // the light's (the sunScale read backwards) above the true horizon; never hidden on the arrival.
  if (sc.sun) {
    p.sunBearing = sunBearingNow(sc, view, state);
    p.sunShift = realSunShift(bearingShift(p.sunBearing));
    p.sunElevation = realSunHeight(sc, timeOfDayValue, alt, sunHeightNow(sc, view, state));
  } else if (sc.ocean) p.sunElevation = setSunHeight(p.sunElevation, alt);
  if (sc.ocean) p.sunVisible = (p.sunVisible ?? 0) * sunOverSea(sc, p.sunElevation, alt);
  // The scenery's far peak (Snæfellsjökull) where it stands, seen from where we are.
  Object.assign(p, peakParams(sc, state, bearingShift, alt, heading));
  if (ARRIVAL.includes(ch)) {
    const a = arrivalParams(ch, view, state);
    Object.assign(p, a, { pitch: a.pitch + bumps.pitch, roll: a.roll + bank + bumps.roll, darkness: 0 });
    // Rolling out and taxiing in: the taxi view takes over (taxiBlend); the city pans with the turns.
    if (taxi.taxiSide === 'arrival') {
      Object.assign(p, { approachVisible: p.approachVisible * (1 - taxi.taxiGround), fieldsVisible: p.fieldsVisible * (1 - taxi.taxiGround) });
      if (taxi.landingDrawer) p.landingMarks = landingMarksAt(p.thresholdZ, taxi.landingEyeM, p.arrivalLength, p.marksZ);
    }
  }
  // The air of the day: the wings and the nose never quite still in the air (0 on the ground), the
  // same small corrections the PFD shows; the side window shows the same world.
  if (state.airborne) {
    p.pitch += Number(state.pitchWobble) || 0;
    p.roll += Number(state.bankWobble) || 0;
  }
  p.parisShift = taxi.arrivalTaxi ? taxi.pan : ARRIVAL.includes(ch) ? arrivalShift : 0;
  // Lining up at the departure the taxi view stays until we're on the centreline, then the take-off runway.
  if (taxi.liningUp) p.runwayVisible = 0;
  // (With its departure's city of lights drawn below the climb, src/departure-city.js, the departure kit's glow on the
  // horizon goes as the wheels leave the ground: seen from above, the city is the lights below, not a skyline.)
  if (sc.departureCity && state.airborne) p.cityGlowVisible = (p.cityGlowVisible ?? 0) * (1 - smooth((heightOverDeparture(state) - 30) / 250));
  // (The real sun is never hidden for the arrival: it is where it is, in view or not.)
  if (sc.sun) p.sunHide = 0;
  p.sunVisible *= 1 - p.sunHide;
  p.auroraRibbons = auroraRibbons(sc.aurora, p.auroraVisible, state.t);
  p.cityLights = cityLights(sc.towers, state.t);
  // The islands (src/islands.js): the ocean from the air, the full moon and its streak's glints.
  // (The full moon stands at one bearing, as the real sun and the aurora do: where the arrival has it, drawn for the
  // runway's course (shapes.moon.x is its place on final). With each phase's own picture heading, as the stars start
  // from, it jumped with its streak as the approach began; only the stars are eased from phase to phase.)
  Object.assign(p, islandsParams(sc, { phase: ch, airborne: Boolean(state.airborne), alt, moonShift: bearingShift(finalCourse(state)), t: state.t, pxPerDeg: PITCH_PX }));
  // The island we take off from (src/leaving-island.js: Bermuda's and St Maarten's), over that ocean, in place of the
  // departure's plain ground and its sea; going far behind us. (Its ground is the picture's own all the way to the sea's
  // horizon: no lift, runwayGoodbye's, which moved the runway's ground down from the horizon as the nose came down.)
  if (sc.departureIsland && LEAVING.includes(ch)) {
    p.leaving = leavingShown(Math.hypot(p.belowA, p.belowL) / 1000);
    // (The sun's glitter on the water from a little way up: from the runway the sea is a thin line behind the land.)
    p.sunSeaIn = smooth((p.belowH - 15) / 60);
    p.lift = 0;
  }
  // An island's map (src/arrival-map.js; New York → Bermuda's since stage 3's part B): over the ocean (which stays all the
  // arrival: islandsParams) from its first sight in the descent (faded in over the 10 NM from ISLAND_MAP_FROM NM to go:
  // a speck on the sea's horizon then), on the ground as the fields would be; its far edge on the sea's dipped horizon
  // (p.mapDrop). The fields' own ground is not drawn under it (fieldsVisible stays, for the runway's and the airfield's
  // sake): neither their flat sea nor the generic islands of their near rows under a bank.
  if (sc.arrivalMap?.land?.length && ARRIVAL.includes(ch)) {
    p.islandMap = state.airborne ? smooth((ISLAND_MAP_FROM - distanceToGo(state)) / 10) : p.fieldsVisible ?? 0;
    p.mapDrop = p.oceanDrop ?? 0;
    // (On the ground, at the eye's height, the taxi view's: taxiPaths.)
    p.groundMap = sc.arrivalMap;
  }
  // New York → Bermuda's dawn sea (src/cumulus-sea.js, src/islands.js oceanTint): the cumulus in rows across the
  // track on the model's own distance to go (as France's woods: a direct-to never moves them), slid by our turns;
  // the sea's colour over the shelf. Its cumulus stand for the climb's own small clouds, seen side on.
  if (sc.cumulus) {
    // (The rows' slide: our turns since the picture's heading, wrapped to the nearest turn, so the rows' own ahead is
    // never far off the glass after the taxi's and the climb's turns; a turn through 180° from it lays them out again.
    // The turns no frame drew taken in too (the model's rowsTurned): left out, after a turn in a hidden tab or across
    // a jump the rows' own ahead stood tens of degrees off the nose, and every shadow and lit side leaned one way
    // against the sun drawn (Remy's trial flight, 11 Dec). Taken in only then, when the picture is new anyway. Only
    // with the sun drawn where it really is (a scenery with sun: "real", from the heading every frame): a fixed sun
    // moves by the turns drawn alone (OFFSET_LAYERS), and so the rows go with it.)
    const rowsShift = sc.sun && Number.isFinite(view.rowsTurned) ? -view.rowsTurned * PAN_PER_DEG : p.cloudShift;
    // (The height and the distance to go led on between the systems' steps, as the scene model has them: the streets
    // move every frame, not in a tick's steps of 1 to 2 px.)
    p.cumulusSea = cumulusParams(sc.cumulus, { airborne: Boolean(state.airborne), alt: Number.isFinite(view.altLed) ? view.altLed : alt, toGo: Number.isFinite(view.toGoLed) ? view.toGoLed : Number.isFinite(view.woodsToGo) ? view.woodsToGo : distanceToGo(state), slide: wrapTo(rowsShift + TURN_PX / 2, TURN_PX) - TURN_PX / 2 });
    p.cumulusVisible = 0;
  }
  // (On the same distance as the cumulus: a direct-to never steps the sea's colour.)
  if (sc.sea) p.oceanTint = oceanTint(sc.sea, Number.isFinite(view.woodsToGo) ? view.woodsToGo : distanceToGo(state));
  // Ilulissat's icefjord (src/icefjord.js): the bay of icebergs on the arrival, by the distance to
  // go alone (never because a chapter began), and the sun's side, which every shadow in it lies away
  // from. Only a flight whose scenery file names one has it.
  Object.assign(p, icefjordParams(sc, { phase: ch, toGo: p.toGo ?? distanceToGo(state), taxiGround: taxi.taxiSide === 'arrival' ? taxi.taxiGround ?? 0 : 0, ahead: p.thresholdZ, eye: p.eyeRatio }));
  // The autumn valley (src/valley.js): where we are in it, by the distance to go and the height alone.
  // Only a scenery that names one has it (the developer preview autumn-valley, today).
  // Placed along the flight (its valley.place, stage 3): drawn along its line where it stands from us
  // (valleyBearing), turning with our heading (on the ground by the taxi's pan), the low sun's glow
  // where the real sun is.
  if (sc.valley) {
    const place = sc.valley.place ? valleyPlace(sc, state, p, bearingShift) : null;
    Object.assign(p, valleyParams(sc, { phase: ch, airborne: Boolean(state.airborne), toGo: p.toGo ?? distanceToGo(state), heightFt: heightAbove(state), taxiGround: taxi.taxiSide === 'arrival' ? taxi.taxiGround ?? 0 : 0, shift: place ? place.shift : p.arrivalShift, sun: place?.sun ?? null, offLine: place?.offLine ?? 0 }));
  }
  // The weather along the route (src/weather.js): how much of the sea of clouds' tops is kept here and
  // how closed its floor is, by the distance to go alone (the scene model fades the tops' buckets in and
  // out: followBuckets).
  // (Read at the scene model's own distance for it, view.weatherToGo: the real distance to go but for a while
  // after a new plan, a direct-to, which it eases across rather than stepping: src/weather.js weatherCatchUp.)
  const weatherToGo = Number.isFinite(view.weatherToGo) ? view.weatherToGo : distanceToGo(state);
  const cover = coverAt(sc.weather, weatherToGo);
  p.deckKeep = cover.keep;
  p.deckClosed = cover.closed;
  // Its kind of tops here (the scene model draws a new kind only once the old one's tops have all gone).
  // (The old deck's small lumps are drawn as the tag old-cloud-deck drew them: never squashed, as they
  // never reach up past the deck's far edge; its under-colour paler towards the tops' white up high.)
  p.deckTops = topsAt(sc.weather, weatherToGo);
  p.deckSmall = p.deckTops === 'small';
  // A clear sky (the scenery's clouds.clear, or where the weather's journey is clear): no cloud layer to
  // climb or descend through, no sea of clouds, nor the hills inland below the climb: the family's ocean
  // below instead.
  // (The weather's clear comes in by a ramp, as its last tops go: the same layers, as far as it is clear.)
  const clearSky = sc.clear ? 1 : cover.clear;
  if (clearSky >= 1) Object.assign(p, { ceilingVisible: 0, whiteout: 0, floorVisible: 0, landVisible: 0 });
  else if (clearSky > 0) for (const k of ['ceilingVisible', 'whiteout', 'floorVisible', 'landVisible']) p[k] = (Number(p[k]) || 0) * (1 - clearSky);
  // The ground far below (src/far-ground.js): its horizon along the sea of clouds' far edge for our height,
  // whatever the weather (after the clear sky's own say on the deck), what lies below by
  // the distance to go, and how open the sea of clouds is to it (by our height over the deck's tops).
  Object.assign(p, farGroundParams(sc, { phase: ch, airborne: Boolean(state.airborne), alt, toGo: distanceToGo(state), tops: deckTops(ch, sc), pxPerDeg: PITCH_PX, floor: p.floorVisible, floorDrop: p.floorDrop, fields: p.fieldsVisible, closed: p.deckClosed, lat: state.lat, lon: state.lon, heading, panPerRad: PAN_PER_DEG * 180 / Math.PI, rowsToGo: view.woodsToGo }));
  // (The thin high cloud, by then just under us, would lie on the Alps' plain like sand: it goes as the plain comes.)
  if (p.alpsPlain > 0) p.cirrusVisible *= 1 - p.alpsPlain;
  // The far peak, and the Alps on the way down, on that ground (standOnGround): its horizon comes up to
  // the arrival's own as that takes over, so on the approach they stand a pixel into the fields, not buried.
  // (On the ground too, where the fields' horizon is the same: nothing moves at the touchdown. Not the
  // developer's dream mode, whose towering range keeps its own place.)
  p.peakDrop = standOnGround(p.peakDrop, p.farGroundDrop);
  // (The Alps too, in the air: in the climb, FL190 to FL280, the deck's far edge lies up to 4 px under
  // where the range's own pose puts its foot, so it comes down onto it; by the height alone, no jump.)
  if ((ARRIVAL.includes(ch) || state.airborne) && !dreamMountains) p.rangeDrop = standOnGround(p.rangeDrop, p.farGroundDrop);
  // (No Paris over the islands: their own landmarks come with their flights.)
  if (p.islandsGround) p.parisVisible = 0;
  // The eclipse (src/eclipse.js): the model's, eased (view.eclipse), else the clock's at the light's place.
  if (sc.eclipse) applyEclipse(p, sc, view.eclipse ?? eclipseAt(sc.eclipse, lightMinutes(sc, view, state)), alt);
  // (The scene model works them out again from the picture as drawn: skyDetailsFor.)
  p.skyCruiseT = cruiseT;
  if (sc.tableaux?.fighters?.flights > 0) p.skyCruiseEndT = afterCruise ? view.cruiseEndT : null;
  skyDetailsFor(p, state);
  p.label = labelFor(ch, state, p);
  return p;
}

// How far under the eye's level what stands on the far horizon (a tableau's foot, the storm's glow) is
// drawn, px: the sea of clouds' rows and the islands' ocean as far as they show, and where neither does
// (a clear sky), the ground's horizon (far-ground.js horizonDrop), as far as it is the deck's edge.
export function belowDrop(p) {
  const floor = Math.min(1, p.floorVisible ?? 0);
  const ocean = Math.min(1, p.oceanVisible ?? 0);
  const ground = (p.farGroundOver ?? 0) * Math.min(1, p.farGroundVisible ?? 0) * Math.max(0, 1 - floor - ocean);
  return (p.floorDrop ?? 0) * floor + (p.oceanDrop ?? 0) * ocean + (p.farGroundDrop ?? 0) * ground;
}
// The everyday sky's details on p (p.skyDetails, p.trafficNight), from p as it is: sceneParams' targets,
// then again in the scene model from the picture as drawn (the sun and the stars where they are drawn
// after a phase's new heading, the fades smoothed), so they follow what is on the screen.
export function skyDetailsFor(p, state) {
  const sc = sceneryOf(state);
  const seed = trafficSeed(state);
  p.skyDetails = skyDetailsParams(sc.details, seed, p, { ch: p.flightPhase, t: state.t, cruiseT: p.skyCruiseT ?? 0, airborne: Boolean(state.airborne), alt: state.altitude ?? 0, realSun: Boolean(sc.sun) });
  p.trafficNight = p.skyDetails?.lights?.night ?? 0;
  // The aircraft the crew point at, the same way.
  p.sightings = (p.sightings ?? []).map((s) => {
    // (Its lights come on as the plane itself goes from view, in the dark of an eclipse too: one or the other can be seen.)
    const lights = sc.details?.nightTraffic ? nightLights(sc.details.nightTraffic, p, s, s.pose, p.sightT, 1 - smooth(((p.contrailGlow ?? 1) - 0.2) / 0.5)) : null; // (sightT moves 30 times a real second, so its strobe's flash, a tenth of a second of flight, shows at ×1 and ×2; at ×4 some fall between)
    if (lights?.amount) {
      // A touch brighter than the regular ones, with a steady white light: between the wings' two, or behind the one.
      lights.amount = Math.min(1, lights.amount * 1.25);
      if (s.kind === 'opposite') lights.scale *= 0.6;
      else lights.white = s.kind === 'right' ? -5 : 5;
    }
    return { ...s, lights, amount: planeAmount(p, s, trafficNight(sc.details?.nightTraffic, p.daylight ?? 0)) };
  });
  // And the tableaux (src/tableaux.js), from the same picture: the moments worth looking up for.
  const clear = skyClear(p.whiteout);
  p.tableaux = tableauxParams(sc.tableaux, seed, {
    ch: p.flightPhase, t: state.t, cruiseT: p.skyCruiseT ?? 0, cruiseEndT: p.skyCruiseEndT ?? null, airborne: Boolean(state.airborne),
    clear, day: p.daylight ?? 0,
    shift: wrapTo((p.tableauShift ?? 0) + TURN_PX / 2, TURN_PX) - TURN_PX / 2,
    drop: belowDrop(p),
    // How much of a floor lies below us (a sea of clouds, or the ocean from the air): the storm's
    // city ribbon belongs over ground, so it fades away above the weather.
    floor: Math.min(1, (p.floorVisible ?? 0) + (p.oceanVisible ?? 0)),
    cx: CX, horizon: HORIZON,
  });
  p.tableauVisible = tableauxVisible(p.tableaux);
  // And Ilulissat's icefjord's sun (src/icefjord.js): which way its dark sides and its shadows lie,
  // from the sun where it is drawn.
  if (sc.icefjord) icefjordSun(p, { sunX: SUN_X, cx: CX });
  return p;
}
// A passing aircraft's lights at night (c, its pose q): { night, amount, ... } as drawTrafficLights draws them, or null by day.
function nightLights(cfg, p, c, q, t, dark = 0) {
  const l = trafficLights(cfg, p.daylight ?? 0, t, c.kind, dark);
  if (!l) return null;
  const amount = trafficAmount(c) * q.plane * l.night * (p.contrailHigh ?? 1) * skyClear(p.whiteout);
  if (!(amount > SHOWN_MIN)) return { night: l.night, amount: 0 };
  return { ...l, amount: amount * cfg.nav, x: q.x, y: q.y, scale: q.art === 'side' ? 0.5 : q.scale };
}
// How strongly a passing aircraft and its trail are drawn (0 to 1): its own fades, the light, the height, the white-out,
// and at night (night) not at all: its lights only.
const planeAmount = (p, c, night) => trafficAmount(c) * (p.contrailGlow ?? 1) * (p.contrailHigh ?? 1) * skyClear(p.whiteout) * (1 - night);
// The everyday sky's details for the frame (src/sky-details.js): only what shows, by the systems' clock
// and the flight's own seed. null without any.
export function skyDetailsParams(d, seed, p, { ch, t, cruiseT, airborne, realSun = false }) {
  if (!d) return null;
  const clear = skyClear(p.whiteout);
  const stars = p.starsVisible * clear;
  const day = p.daylight ?? 0;
  const out = {};
  if (d.twinkle && stars > SHOWN_MIN) out.twinkle = twinkleLevels(d.twinkle, seed, t);
  if (d.shootingStar && d.shootingStar.phases.includes(ch)) out.meteor = shootingStar(d.shootingStar, seed, t, stars);
  if (d.lightning && airborne) {
    out.storm = lightningGlow(d.lightning, seed, t, stars, ch);
    // (On the far horizon: with the stars, at the sea of clouds' far edge when it shows.)
    // (Once a turn, at its place among the stars: wrapped behind us, never in sight.)
    if (out.storm) out.storm.x += wrapTo(p.starShift + TURN_PX / 2, TURN_PX) - TURN_PX / 2;
    out.stormDrop = belowDrop(p);
  }
  if (d.nightTraffic && p.traffic && p.trafficPose) out.lights = nightLights(d.nightTraffic, p, p.traffic, p.trafficPose, t) ?? undefined;
  const sunX = SUN_X + (p.sunShift ?? 0);
  const sunY = HORIZON - (p.sunElevation ?? 0);
  const sunUp = (p.sunVisible ?? 0) * clear;
  if (d.sunGlare) {
    const amount = sunGlare(d.sunGlare, sunX, p.sunElevation ?? 0, sunUp * day, CX);
    if (amount > 0) out.glare = { amount, x: sunX, y: sunY, discs: flareDiscs(d.sunGlare, sunX, sunY, CX, HORIZON - 40), panels: amount * d.sunGlare.panels };
  }
  if (d.sunbeams) {
    // (Light breaking through a gap in the cloud deck seen overhead: only where that deck is drawn, so
    // the beams always have a deck to come out of. The gap sits on its far edge (ceilingY, where the
    // deck meets the air below it), under the sun but kept away from the picture's edges.)
    const under = p.ceilingVisible ?? 0;
    const amount = sunbeamsAmount(d.sunbeams, under, p.whiteout, day, p.sunVisible ?? 0);
    const y = (p.ceilingY ?? 0) + 6;
    if (amount > 0) out.beams = { amount, x: Math.min(W - 260, Math.max(260, sunX)), y, size: beamsSize(HORIZON - y) };
  }
  if (d.glory && ch === 'cruise') {
    // Our shadow on the deck below, at the point opposite the sun (half a turn from it): by day, the sun
    // well up, the glory a little below the deck's far edge, lower the higher the sun. Only where that
    // point is in view (the windscreen or the side window), so only with the sun behind us. sunAhead
    // (Remy's call): the picture's stylised sun is always drawn ahead, so instead show it across the
    // view from the sun, the sun out of glare.
    const anti = CX + wrapTo(sunX - CX + TURN_PX, TURN_PX) - TURN_PX / 2;
    // (With the real sun (realSun: the scenery's sun), the glory stands where it really is, opposite the sun, never the
    // sunAhead picture's mirror across the middle.)
    const ahead = d.glory.sunAhead && !realSun;
    const x = ahead ? Math.min(W - 200, Math.max(200, 2 * CX - sunX + gloryX(seed))) : anti + gloryX(seed);
    const seen = ahead ? !out.glare : !sunInSight(p.sunShift ?? 0) && x > 150 && x < SEEN_TO - 150;
    const ok = (p.floorVisible ?? 0) * smooth((day - 0.6) / 0.3) * smooth(((p.sunElevation ?? 0) - 40) / 30) * (seen ? 1 : 0) * clear;
    const amount = gloryAmount(d.glory, seed, cruiseT, ok);
    if (amount > 0) out.glory = { amount, x, y: HORIZON + 6 + Math.min(20, Math.max(0, p.sunElevation ?? 0) * 0.15) };
  }
  return out;
}

// Flight seconds with no frame drawn before the light by the clock is taken at once (a hidden tab, never a slow frame).
const AWAY_S = 20;
// Further than this (flight s) from the systems' clock, the model's own (sightT) takes it at once: a hidden tab, a skip.
const SIGHT_BEHIND_S = 2;
const UNSEEN_S = 1; // (more than the systems' tick at ×4: 0.4 s)
// Smoothed fields and their time constants (s): phase changes fade rather than cut.
const SMOOTH = {
  timeOfDay: 3, skyDepth: 3, tugVisible: 2.5, seaVisible: 1.2,
  runwayVisible: 1.2, rightRangeVisible: 1.2, terrainVisible: 2, darkness: 0.5,
  ceilingVisible: 2, whiteout: 1.5, floorVisible: 2, floorReach: 2,
  landVisible: 2, cumulusVisible: 2, cirrusVisible: 2, landHaze: 2,
  fieldsVisible: 2, parisVisible: 3, parisScale: 2, approachVisible: 1.2, oceanVisible: 2,
  farGroundVisible: 2, deckOpen: 2, farGroundDrop: 2, farGroundHaze: 2,
  // The systems move on in 0.1 s steps: a touch of smoothing turns the bumps into a shake, not a flicker.
  pitch: 0.08, roll: 0.08, shakeY: 0.05,
};

// One smoothing step from shown towards target. It arrives exactly once within SETTLED: an
// exponential alone never quite gets there, and a fade stuck at 1e-300 still counts as "on" for a
// layer drawn whenever its amount is above zero (the take-off runway once stayed on all flight).
export const SETTLED = 1e-4;
// The drawn bank follows the systems' (0.1 s steps of up to 0.5°) at a little over their roll rate,
// so the world rolls smoothly rather than in steps; a jump (a chapter preset) snaps.
const BANK_FOLLOW = TURN.rollRate * 1.25;
export function followBank(shown, target, dt) {
  if (!Number.isFinite(shown) || Math.abs(target - shown) > 3) return target;
  const step = BANK_FOLLOW * Math.max(0, dt);
  return shown + Math.max(-step, Math.min(step, target - shown));
}
// The layers the model keeps in place in the air, each with the shift sceneParams draws it at (the
// phase's picture heading) and how much of it shows.
const OFFSET_LAYERS = {
  sunShift: (p) => p.sunVisible,
  // (The stars and the aurora: only seen at night, and never on a phase's change of picture heading.)
  // (So are the islands' full moon and the far islands on their ocean: src/islands.js.)
  starShift: (p) => Math.max(p.starsVisible, p.auroraVisible ?? 0, p.moonVisible ?? 0, p.oceanVisible ?? 0),
  // (The tableaux, drawn all the way round like the stars: their layer slides on and wraps.)
  tableauShift: (p) => p.tableauVisible ?? 0,
  mountainShift: (p) => p.terrainVisible * p.rightRangeVisible,
  leftShift: (p) => p.terrainVisible * p.leftRangeVisible,
  glowShift: (p) => p.cityGlowVisible ?? 0,
  runwayShift: (p) => Math.max(p.seaVisible, p.runwayVisible),
};
const wrapShift = (px) => -wrap180(-px / PAN_PER_DEG) * PAN_PER_DEG;
export function settle(shown, target, dt, tau) {
  const v = shown + (target - shown) * (1 - Math.exp(-Math.max(0, dt) / tau));
  return Math.abs(target - v) < SETTLED ? target : v;
}
// Whether the sun (with its halo), panned by shift px, is where the windscreen or the side window shows it.
export const sunInSight = (shift) => SUN_X + shift + SUN_HALO > SEEN_FROM && SUN_X + shift - SUN_HALO < SEEN_TO;
// The glow round the sun is far wider than its disc (half: px to each side), so with the sun behind us its two ends are
// in view at once, one on each side. Where its second copy goes, px from the first (a turn, to the other side of us),
// or null while no part of that copy is in view. The sun's slide jumps a turn as it passes behind us: the two copies
// change places there, and the picture stays.
export function glowTurn(shift, half) {
  const x = SUN_X + shift;
  const by = x > CX ? -TURN_PX : TURN_PX;
  return x + by + half > SEEN_FROM && x + by - half < SEEN_TO ? by : null;
}
// Whether a layer is drawn, from its amount: the same rule for every fading layer.
export const SHOWN_MIN = 0.002;
export const layerShown = (amount) => amount > SHOWN_MIN;
// Inside a cloud nothing of the sky shows (Remy's playtest of 10 Nov: the stars, the moon and the
// aurora stayed crisp over the white-out descending into Keflavík). The white-out is one sheet
// (insideCloud) over the whole picture, never quite opaque (0.95 at most), and a bright star or ribbon showed
// through it. So the sky's own shapes, far beyond the cloud (the stars, the moon, the planets, the
// aurora, the sun, a far peak, a city's lights on the horizon, a far-off contrail), fade out as the
// white-out thickens, gone by SKY_GONE_IN_CLOUD of it, and come back as it thins: how much of them
// shows, 0 to 1, by the white-out as drawn (smoothed), so they fade with it, never pop.
// (0.6, not sooner: the sky goes softly in the climb's short puffs of cloud, a cozy fade; Remy's
// review of 10 Nov.)
export const SKY_GONE_IN_CLOUD = 0.6;
// The aurora's photo colours (a family's shapes.aurora.photo) are redrawn in this many steps from its
// own to its photo's: a change of 1/40 at a time, too small to see, never every frame.
export const AURORA_PHOTO_STEPS = 40;
export const skyClear = (whiteout) => 1 - smooth((Number(whiteout) || 0) / SKY_GONE_IN_CLOUD);
// The colour of the inside of a cloud (the white-out's sheet). It was one near-white, whatever the hour: a cloud entered
// at night lit the whole windscreen like a lamp (a night evening's cozy picture, 25 Dec 2026). The cloud is lit as the sky
// round it is at that moment: CLOUD_WHITE under the light's own cloud colour, so white by day exactly as it was, cream
// or rose under a low sun; as the daylight goes (IN_CLOUD_LIGHT: none of it to all of it) its shade rather than its lit tops,
// half way to the sky's own middle colours and a little greyed (IN_CLOUD_GREY), a dim slate. A city's lights near the departure warm it a little (IN_CLOUD_CITY).
export const CLOUD_WHITE = '#F2F1F4';
export const IN_CLOUD_LIGHT = Object.freeze([0.1, 0.6]);
export const IN_CLOUD_SKY = 0.5;
export const IN_CLOUD_GREY = 0.3;
export const IN_CLOUD_CITY = 0.07;
export function insideCloud(p) {
  const c = p.colors;
  const dark = 1 - smooth(((p.daylight ?? 1) - IN_CLOUD_LIGHT[0]) / (IN_CLOUD_LIGHT[1] - IN_CLOUD_LIGHT[0]));
  const lit = tintedBy(CLOUD_WHITE, dark > 0 ? mixColor(c.cloud, c.cloudShade, dark) : c.cloud);
  if (dark <= 0) return lit;
  const city = (p.cityGlowVisible ?? 0) * (p.windowGlow ?? 1) * dark;
  const dim = mixColor(lit, mixColor(c.sky1, c.sky2, 0.5), IN_CLOUD_SKY * dark);
  const grey = HEX[Math.round(luma(dim))];
  return mixColor(mixColor(dim, `#${grey}${grey}${grey}`, IN_CLOUD_GREY * dark), c.windows, IN_CLOUD_CITY * city);
}
// A colour under a coloured light: each of its channels times the light's.
const tintedBy = (colour, light) => {
  const [a, b] = [hexToRgb(colour), hexToRgb(light)];
  return `#${a.map((v, i) => HEX[Math.round((v * b[i]) / 255)]).join('')}`;
};
// How much of each layer the windscreen draws (0 to 1, drawn above SHOWN_MIN), from sceneParams:
// createWindscreen draws by these, and tests/windscreen-continuity.test.mjs watches them.
// How fast France's woods' share follows a step (a second): src/far-woods.js, the scene model's woodsShown.
export const WOODS_EASE = 0.15;
const nightSeaLayers = (p, farGround, stars) => {
  if (!(farGround > 0)) return { seaGlow: 0, seaMoon: 0 };
  const a = nightSeaAmounts(p, stars);
  return { seaGlow: farGround * a.glow, seaMoon: farGround * a.moon };
};
export function layerAmounts(p) {
  const ph = p.flightPhase;
  // (The ground far below: see farGround below.)
  const farGround = (p.farGroundVisible ?? 0) * (1 - smooth((Math.min(p.deckClosed ?? 0, p.floorVisible ?? 0, p.floorReach ?? 1, 1 - (p.landVisible ?? 0)) - 0.95) / 0.05));
  // (Inside a cloud nothing of the sky shows: skyClear.)
  const clear = skyClear(p.whiteout);
  return {
    stars: p.starsVisible * clear,
    aurora: (p.auroraVisible ?? 0) * clear,
    sun: p.sunVisible * clear,
    hills: p.terrainVisible * p.leftRangeVisible,
    alps: p.terrainVisible * p.rightRangeVisible,
    ceiling: p.ceilingVisible,
    floor: p.floorVisible,
    // (The sea of clouds' near rows, under us: only in a bank.)
    floorBelow: p.floorVisible * (p.floorBelow ?? 0),
    land: p.landVisible,
    cumulus: p.cumulusVisible,
    cirrus: CIRRUS_OPACITY * p.cirrusVisible,
    // (Passing traffic and its contrail: src/passing-traffic.js.)
    // (At night, its lights only: src/sky-details.js nightTraffic.)
    contrail: planeAmount(p, p.traffic, p.trafficNight ?? 0),
    paris: p.parisVisible,
    // (A city's lights at the departure: only where lit, windowGlow.)
    cityGlow: (p.cityGlowVisible ?? 0) * (p.windowGlow ?? 1) * clear,
    // (The far peak: under a cloud ceiling, hidden.)
    // (A hill on the arrival's ground: only while that ground is drawn.)
    peak: (p.peakVisible ?? 0) * (1 - (p.ceilingVisible ?? 0)) * clear * (p.peakOnGround ? p.fieldsVisible ?? 0 : 1),
    fields: p.fieldsVisible,
    approach: p.approachVisible,
    // (Leaving an island, its map and the ocean instead, all the way: src/leaving-island.js.)
    below: Number.isFinite(p.leaving) ? 0 : p.seaVisible,
    groundHaze: Number.isFinite(p.leaving) ? 0 : p.seaVisible * (0.3 + 0.5 * p.groundHaze),
    // (The last of it, under the nose, fades as it goes behind us.)
    runway: layerShown(p.runwayVisible) ? p.runwayFade * Math.max(layerShown(p.runwayGrass) ? 1 : 0, smooth((p.runwayEndZ + STRIP_PAST_END) / 2)) : 0,
    apron: EN_ROUTE.includes(ph) || ARRIVAL.includes(ph) || ph === 'takeoff' ? 0 : 1 - p.taxiVisible,
    terminal: p.terminalVisible,
    // (At the arrival, how much of its own ground shows: its runway is the landing picture's until then.)
    taxi: p.taxiVisible * (p.taxiGround ?? 1),
    tug: p.tugVisible,
    whiteout: p.whiteout,
    // The islands' ocean, the full moon and its streak on the water (src/islands.js).
    ...islandsAmounts(p),
    // Ilulissat's icefjord (src/icefjord.js).
    ...icefjordAmounts(p),
    // The autumn valley (src/valley.js).
    ...valleyAmounts(p),
    // The ground far below (src/far-ground.js), and the sea of clouds' under-colour, giving way to it.
    // (Not under a deck the weather keeps closed - the old dense deck, src/weather.js - whose whole flat
    // under-colour covers it from its tucked-in horizon down: nothing of it would show, so it isn't drawn.
    // Eased over the last twentieth of the deck's closing and of its showing, never with the climb's land.)
    farGround,
    // France's woods and towns on it (src/far-woods.js): drawn inside it, by their own share (watched by
    // the continuity robot like any layer).
    woods: farGround * (p.woodsVisible ?? 0),
    // Its clear night sea (src/far-ground.js): the sky's glow on the water (the boats' lights with it) and the
    // moon's path, inside it. (The aurora's sheen follows each ribbon: p.seaSheen.)
    ...nightSeaLayers(p, farGround, p.starsVisible ?? 0),
    floorBase: (p.floorVisible ?? 0) * (1 - (p.deckOpen ?? 0)),
  };
}

// The field rows for the drawing, from each row's distance (runway units) and the eye ratio:
// far rows first, each placed and scaled like fieldRows, faded in at the far end (and while new).
// shift: each row's own sideways place, px (from its lateral place r.x, as the row's distance
// scales it: rowShift); without one, the arrival's shift (the final course's bearing), as before.
export function groundRows(rows, eye, shift = 0) {
  return rows.map((r) => {
    const z = r.z / eye;
    const approach = (FIELD_FAR - z) / (FIELD_FAR - FIELD_NEAR);
    return { row: r.row, z, approach, y: HORIZON + FIELD_EYE / z, scale: 1 / z, shift: Number.isFinite(r.x) ? r.x / z : shift, opacity: smooth(approach / 0.1) * smooth(r.fade ?? 1), placed: r.placed ?? 0 };
  }).sort((a, b) => a.approach - b.approach);
}
// The ground streams from straight ahead (Remy's playtest of 10 Nov, 114909: on the approach into
// Keflavík, heading 261 for the downwind, the snowfield seemed to turn under us). Each row of the
// arrival's ground was slid by the final course's bearing (arrivalShift: 109° to the right there,
// about 870 px) and grew about that point as it came closer, so the ground streamed in from far off
// to the right, sideways across the view, as if the aircraft were yawing, not flying straight. Now
// each row keeps its own lateral place, x (px at the row's unit distance: on screen x / z): put back
// at the far end where the arrival's shift is then (as before), slid by our turns (as the sky is)
// and otherwise fixed on the ground, so a row grows about the nose as it comes closer, wherever the
// runway lies. Flying the final course (shift 0) nothing changes. ground: the model's rows; shift: the
// arrival's shift now; turned: px the view has panned since the last step (our turn).
export function slideGround(rows, eye, shift, turned) {
  for (const r of rows) {
    const z = r.z / eye;
    r.x = Number.isFinite(r.x) ? r.x + turned * z : shift * z;
  }
  return rows;
}
// Moves the rows by `ahead` runway units of ground covered (the same as the runway), then puts
// back any row that has gone (under the nose, or spread out past the far end while descending)
// where the ground shows least: usually beyond the far row, coming in from the horizon; but where
// a wide gap has opened (descending, the ground near the aiming point spreads apart) into its
// middle, fading in. eye: the eye ratio now. dt: seconds (the fade-in).
export function moveGround(rows, ahead, eye, dt) {
  for (const r of rows) {
    // (Nearer than FIELD_NEAR, calmer: the same share of its distance each step, as at FIELD_NEAR.)
    if (r.z / eye < FIELD_NEAR) r.z *= Math.exp(-ahead / (Math.max(1, eye) * FIELD_NEAR));
    else r.z -= ahead;
    r.fade = Math.min(1, (r.fade ?? 1) + dt / FIELD_FADE_IN);
  }
  for (const r of rows) {
    const z = r.z / eye;
    // (Passing under the nose it keeps its fields until it is out of view, FIELD_LEAVE.)
    if (z >= FIELD_LEAVE && z <= FIELD_FAR + FIELD_GAP) continue;
    // (Put back: placed again where the arrival's shift is, slideGround. placed: how many times, so a
    // check can tell a row put back from one that moved on: tests/flights.test.mjs, the arrival's rows.)
    delete r.x;
    r.placed = (r.placed ?? 0) + 1;
    const others = rows.filter((o) => o !== r).map((o) => o.z / eye).filter((o) => o >= FIELD_NEAR && o <= FIELD_FAR).sort((a, b) => a - b);
    const last = others.at(-1) ?? FIELD_NEAR;
    // The widest gap in view, the stretch under the nose included.
    let best = [FIELD_NEAR, others[0] ?? FIELD_FAR];
    for (let i = 1; i < others.length; i++) if (others[i] - others[i - 1] > best[1] - best[0]) best = [others[i - 1], others[i]];
    if (best[1] - best[0] > FILL_GAP * Math.max(FIELD_GAP, FIELD_FAR - last)) {
      r.z = ((best[0] + best[1]) / 2) * eye;
      r.fade = 0;
    } else {
      r.z = Math.max(FIELD_FAR, last + FIELD_GAP) * eye;
      r.fade = 1; // it fades in at the far end by its place
    }
  }
  // Descending, a gap can open with no row leaving: the farthest row, a sliver at the horizon,
  // comes to fill it.
  const byZ = rows.slice().sort((a, b) => a.z - b.z);
  const far = byZ.at(-1);
  if (far.z / eye > FIELD_FAR - FIELD_GAP) {
    const zs = byZ.slice(0, -1).map((o) => o.z / eye).filter((o) => o >= FIELD_NEAR && o <= FIELD_FAR);
    let best = [FIELD_NEAR, zs[0] ?? FIELD_FAR];
    for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > best[1] - best[0]) best = [zs[i - 1], zs[i]];
    if (best[1] - best[0] > FILL_GAP * FIELD_GAP) { far.z = ((best[0] + best[1]) / 2) * eye; far.fade = 0; delete far.x; far.placed = (far.placed ?? 0) + 1; }
  }
  return rows;
}
const evenRows = (eye) => Array.from({ length: FIELD_ROWS }, (_, i) => ({ row: i, z: (FIELD_NEAR + FIELD_GAP * (i + 0.5)) * eye, fade: 1 }));
// The near rows one step on (near: the model's memory of them, changed; move: { on, ahead, eye,
// shift } this step, null on the ground at the departure; turned: px the view has panned since the
// last step). Each row keeps its lateral place as the far rows do (slideGround: slid by our turns,
// fixed on the ground otherwise), put back where the ground's shift is now (straight ahead at the
// departure, the arrival's shift at the arrival) each time it comes round to the far end, or on a
// jump. The rows drawn: [] while there is no ground under us to stream.
export function nearGround(near, move, turned = 0) {
  if (!move) { near.eye = null; near.on = null; return []; }
  const fresh = move.ahead === null || near.on !== move.on || near.eye === null;
  if (!fresh) near.phase += groundNearStep(move.ahead, move.eye, near.eye, move.on !== 'arrival', move.on === 'arrival' ? GN_MATCH : GN_MATCH_DEPARTURE);
  near.eye = move.eye;
  near.on = move.on;
  return groundNearRows(near.phase).map((r) => {
    const was = near.approaches[r.row];
    if (fresh || !Number.isFinite(was) || Math.abs(r.approach - was) > 0.5 || !Number.isFinite(near.places[r.row])) near.places[r.row] = move.shift * r.z;
    else near.places[r.row] += turned * r.z;
    near.approaches[r.row] = r.approach;
    return { ...r, shift: near.places[r.row] / r.z };
  });
}

// Adds memory to sceneParams: distance rolled on the runway, distance taxied, and smoothing.
// The first step snaps to the scene, so a chapter jump shows the right picture at once.
// keepTargets: each step's result also carries `target`, the scene before the smoothing (what the
// smoothing heads for: tests/windscreen-continuity.test.mjs checks that it never jumps either).
export function createSceneModel({ keepTargets = false, touchdown = null } = {}) {
  let shown = null;
  // The touchdown variant (TOUCHDOWN_VARIANTS: b unless ?touchdown= names another; a, null: the old
  // picture) and how far its marks have run ahead of the approach's picture (runway units).
  const variant = touchdownVariant(touchdown);
  let marksAhead = 0;
  // The taxi distance drawn: it moves on at the speed every frame and is pulled gently to the
  // systems' own (which moves in 0.1 s steps), so the taxiway glides rather than ticks.
  let taxiM = null;
  let taxiRoute = null;
  let rollDistance = 0;
  // The runway units flown from the line-up's stop, and where we are over the departure's ground
  // (belowEye): each moves on at the speed every frame and is pulled to the systems' own (which
  // move in 0.1 s steps), so the runway's end, the other runway and the sea glide rather than tick.
  let runwayFlown = null;
  let below = null;
  let floorPhase = 0;
  let ceilingPhase = 0;
  // Each cloud row's sideways place (see slideRows): moved only by turning.
  let floorPlaces = null;
  let floorNearPlaces = null;
  let ceilingPlaces = null;
  // The climb's layers (the hills, the cumulus, the cirrus): one phase, and each layer's row places.
  let climbPhase = 0;
  let landPlaces = null;
  let cumulusPlaces = null;
  let cirrusPlaces = null;
  let forestPlaces = null;
  // France's woods' rows (src/far-woods.js): the distance they stream by, and their places. It follows the
  // distance to go step by step on the same plan; when the plan is made again (a direct-to: the route's
  // distance drops by miles while we fly on smoothly, perhaps while the tab was hidden) it goes on by the
  // distance we have really moved (where we were to where we are); a jump puts it back on the distance to go.
  // (Only the rows stream by it: how much of the woods shows goes by the real distance to go.)
  let woodsToGo = null;
  let woodsLast = null;
  let woodsWhere = null;
  let woodsPlaces = null;
  let woodsShown = null;
  // (How fast it runs down, NM a flight second, from the systems' last two steps, and when the last was: the dawn
  // sea's cumulus stream by it led on between their steps, toGoLed.)
  let woodsRate = 0;
  let woodsTick = null;
  // (Where we are, from the systems' last two steps: their latitude and longitude, and how fast each moved, degrees a
  // flight second: an island's map seen from there led on between their steps (latLed, lonLed), every frame, not in
  // their ten steps a second.)
  let posTick = null;
  let posRate = null;
  // The strobes' glint clock (strobeFlash): the systems' time, moved on by the frames since their last step, at
  // most a step's length at the clock's rate (0.1 s, 0.4 s at ×4), so a flash keeps its 25 ms peak and soft fade
  // rather than holding a whole step; never back (a rate dropped mid-step), but at once on a jump or time going back.
  let glintTick = null;
  let glintLead = 0;
  let glintShown = null;
  // The weather journey's own distance to go and how far it is off the real one (src/weather.js
  // weatherCatchUp): 0 but for a while after a new plan.
  let weatherToGo = null;
  let weatherOff = null;
  let fieldPhase = 0;
  // The landing roll: distance rolled since the touchdown, toGo at the touchdown, seconds since it.
  let landed = null;
  // The arrival's ground: the threshold's distance flying (runway units, glided between the
  // systems' 0.1 s steps like taxiM), and the field rows moving with it ({ z, eye, rows }).
  let approachZ = null;
  // Easing onto a new distance to go after the arrival's vector point: there the systems hold the
  // distance to go while the aircraft flies on, waiting for the crew's heading (src/systems.js, the free
  // flight's kind 'wait'); when the heading is set and the plan made again it can drop by a mile or two
  // at once (×4 with the crew talking: about 2 NM on Ilulissat–Montreal). Not a jump: the picture glides
  // onto it, so the field rows run on rather than start afresh.
  let easing = false;
  const EASE_S = 10;
  let ground = null;
  // The ground's near rows (groundNearRows): their phase, each row's lateral place (as the far rows'
  // x, slideGround) and approach last step, the eye ratio and which ground they were on.
  const near = { phase: 0, places: [], approaches: [], eye: null, on: null };
  // The heading drawn: the screens' one (src/screen-heading.js), given by the page with the frame
  // (view.heading, view.headingTurned, view.headingSnapped) so the ND, the PFD and the windscreen turn
  // together, or followed here (the tests, the tools); turned: degrees turned since the start,
  // unwrapped (the clouds slide by it).
  const ownHeading = createScreenHeading();
  let heading = null;
  let turned = 0;
  // The turns no frame drew (a hidden tab, a jump: `turned` leaves them out), added up: the dawn sea's cumulus rows
  // take them in, so their own ahead stays where a flight watched all the way has it, near the nose (sceneParams).
  let missedTurn = 0;
  let lining = false;
  let bank = null;
  // Where the sun, the mountains and the sea are drawn in the air (px), moved only by turning.
  let offsets = null;
  let told = {}; // the layers placed by the flown flight's sky at a start or a skip, until each is in sight (skyPlace)
  let toldSun; // its sun there: a bearing, null (hidden), or undefined (this frame no jump, or not told)
  let lastFlown = null;
  let lastJumps = null;
  let lastT = null;
  let stepLead = 0;
  // The model's own running seconds of real time (the frames' dt added up, each divided by the time control's rate,
  // view.clockRate: ×1 if none): the clock the drawing's cadences go by (the departure city's lamps 20 times a second,
  // the cumulus 30), in time, not in frames, so a 120 Hz screen keeps them, and in real time, not the flight's, so ×2
  // and ×4 keep them too (on the flight's time ×4 drew them every frame, the cost they are paced to save). What they
  // draw still moves by the flight's time: at ×4, four times as far each time.
  let drawClock = 0;
  let lastRoute = null;
  // The time of day goes on from where it was at each phase change (timeOfDay's since).
  let todSince = null;
  let todKey = null;
  // Seconds since the cruise began, counted on into the top of descent (sceneParams' cruiseT).
  let cruiseT = null;
  // How dark it was where the cruise began (0 day, 1 night): sampled once, then held, so the passing
  // traffic's kind can lean on it without a crossing in sight ever changing kind (sceneParams).
  let cruiseNight = null;
  // (And where the cruise ended, in those seconds: a far contrail crossing then finishes after it.)
  let cruiseEndT = null;
  // The landing runway's marks as the landing picture had them when the taxi view took it over.
  let landingMarks = null;
  // The highest the top of descent has been (the descent begins below it), and the flaps' easing.
  let peakAlt = null;
  let configured = null;
  // Each aurora ribbon's opacity as drawn: it follows auroraRibbons' at no more than AURORA_MAX_STEP
  // a second of dt, so a frame long after the last (a tab back from hidden) never makes it pop.
  let auroraShown = null;
  // Each ribbon's sheen on the night sea as drawn, the same way (src/far-ground.js seaSheenTargets).
  let sheenShown = null;
  let deckShown = null;
  // The towers' lights as drawn, the same way (TWINKLE_MAX_STEP a second).
  let lightsShown = null;
  // The moon's streak's glints as drawn, the same way (src/islands.js GLINT_MAX_STEP a second), and
  // the sun's glitter path's flecks by day (src/islands.js sunSea), which breathe the same way.
  let glintsShown = null;
  let seaGlintsShown = null;
  // The taxi light's pool as drawn (src/taxi-light.js): it fades, never pops.
  let taxiLightShown = null;
  // A light that follows the clock (src/light-clock.js): the time of day drawn, and the model's own
  // seconds (a flight without the robot's timeline).
  let lightShown = null;
  let ownClock = 0;
  // The real sun's bearing as drawn (a scenery with sun: "real"): it glides as the light does
  // (src/light-clock.js followBearing).
  let sunBearingShown = null;
  let eclipseShown = null; // the eclipse's amounts drawn (src/eclipse.js followEclipse)
  // Its own height as drawn (a scenery with light.sunHeight): it glides too (followHeight).
  let sunHeightShown = null;
  let frameT = null; // the flight's seconds at the last frame
  // The same, moved on smoothly between the systems' steps (ten a second of real time): what the aircraft the crew
  // point at move by (sceneParams' sightings), as the regular ones do by cruiseT.
  let sightT = null;
  // The seconds of the flight cruiseT has missed (a frame draws one at most: a hidden tab, a stall): unseenT, counted in
  // once over UNSEEN_S; its value as the cruise ended; the time and the drawn seconds it is reckoned from.
  let unseenT = 0;
  let unseenEndT = 0;
  let unseenFrom = null;
  return {
    step(view, state, dt) {
      const d = Math.max(0, dt);
      const speed = Math.max(0, state.speed ?? 0);
      const named = view.phase;
      const drawn = Number.isFinite(view.heading) ? { heading: view.heading, turned: Number(view.headingTurned) || 0, snapped: Boolean(view.headingSnapped) }
        : ownHeading.step(Number.isFinite(state.heading) ? state : { ...state, heading: departureOf(state).heading }, d);
      // A jump (along the route, a chapter's start or a skip: the systems' jumps): the ground starts
      // afresh. The screens' heading taken at once (that, or a gap with no frames, a hidden tab): no
      // turn is drawn, nothing slides, but the ground goes on where it was.
      const jumped = (state.route === lastRoute && lastFlown !== null && Math.abs((state.flown ?? 0) - lastFlown) > 5)
        || (lastJumps !== null && state.jumps !== lastJumps);
      const headingJumped = jumped || (heading !== null && drawn.snapped);
      // Back from a hidden tab: the flight went on with no frames, and nobody saw the light change, so by the clock it
      // and the real sun are at once where the flight is. Not so for a skip or a chapter's start, a leap the player
      // watches: there the light glides.
      const away = frameT !== null && (Number(state.t) || 0) - frameT > AWAY_S && state.jumps === lastJumps;
      frameT = Number(state.t) || 0;
      const behind = sightT === null ? Infinity : frameT - (sightT + d);
      sightT = jumped || Math.abs(behind) > SIGHT_BEHIND_S ? frameT : sightT + d + behind * Math.min(1, d);
      const lightAtOnce = jumped || away;
      {
        const now = distanceToGo(state);
        const here = Number.isFinite(state.lat) && Number.isFinite(state.lon) ? { lat: state.lat, lon: state.lon } : null;
        const fresh = jumped || woodsToGo === null || !Number.isFinite(woodsToGo);
        const replanned = !fresh && state.route !== lastRoute;
        // (The distance really flown this tick: along the same plan, what the distance to go came down by;
        // across a new one, where we were to where we are.)
        const moved = fresh ? 0 : !replanned ? Math.abs(now - woodsLast) : here && woodsWhere ? distanceNm(woodsWhere, here) : 0;
        if (fresh) woodsToGo = now;
        else if (!replanned) woodsToGo += now - woodsLast;
        else woodsToGo -= moved;
        if (!Number.isFinite(woodsToGo)) woodsToGo = now;
        // The weather journey's own distance (src/weather.js weatherCatchUp): the real distance to go, exactly,
        // until a new plan steps it; then it carries on by the distance flown and catches up smoothly. At once
        // on a jump.
        if (fresh || weatherOff === null || !Number.isFinite(now)) weatherOff = 0;
        else {
          if (replanned) weatherOff = weatherToGo - moved - now;
          weatherOff = weatherCatchUp(sceneryOf(state).weather, weatherToGo, now, weatherOff, moved);
        }
        weatherToGo = weatherOff === 0 ? now : now + weatherOff;
        [woodsLast, woodsWhere] = [now, here];
        const tNow = Number(state.t) || 0;
        if (jumped || !woodsTick || tNow < woodsTick.t) { woodsRate = 0; woodsTick = { t: tNow, at: woodsToGo }; }
        else if (tNow > woodsTick.t) { woodsRate = (woodsToGo - woodsTick.at) / (tNow - woodsTick.t); woodsTick = { t: tNow, at: woodsToGo }; }
        // (Its rate thrown away after a jump, time going back, or a move no aircraft makes in a step: led
        // on from nothing, the map stands where the systems are until their next step.)
        if (!here) [posTick, posRate] = [null, null];
        // (A new route (a direct-to, the arrival's plan made again) moves nothing: the rate goes on.)
        else if (jumped || !posTick || tNow < posTick.t) [posTick, posRate] = [{ t: tNow, ...here }, null];
        else if (tNow > posTick.t) {
          const dt = tNow - posTick.t;
          const rate = { lat: (here.lat - posTick.lat) / dt, lon: (here.lon - posTick.lon) / dt };
          posRate = Math.abs(rate.lat) < POS_RATE_MOST && Math.abs(rate.lon) < POS_RATE_MOST * 2 ? rate : null;
          posTick = { t: tNow, ...here };
        }
      }
      [lastFlown, lastRoute, lastJumps] = [state.flown ?? 0, state.route, state.jumps];
      {
        const tNow = Number(state.t) || 0;
        const afresh = glintTick === null || jumped || tNow < glintTick || tNow - glintTick > 1;
        if (tNow !== glintTick) [glintTick, glintLead] = [tNow, 0];
        else glintLead = Math.min(GLINT_STEP * Math.max(1, Number(view.clockRate) || 1), glintLead + d);
        glintShown = afresh || glintShown === null ? glintTick + glintLead : Math.max(glintShown, glintTick + glintLead);
      }
      let turnStep = 0;
      if (heading === null) turned = wrap180(drawn.heading - phaseHeading(knownPhase(named), state));
      else if (!headingJumped) {
        turnStep = drawn.turned;
        turned += turnStep;
      } else missedTurn += wrap180(drawn.heading - heading);
      heading = drawn.heading;
      bank = followBank(bank, state.airborne ? Number(state.bank) || 0 : 0, d);
      const sysM = Math.max(0, Number(state.taxiM) || 0);
      if (taxiM === null || state.taxiRoute !== taxiRoute || Math.abs(sysM - taxiM) > 30) taxiM = sysM;
      else {
        if (state.taxiActive) taxiM += speed * KT_MS * d;
        taxiM += (sysM - taxiM) * (1 - Math.exp(-d / 0.4));
      }
      taxiRoute = state.taxiRoute;
      // Lining up, the take-off runway waits with its markings where the taxi view draws them.
      rollDistance = liningUp(named, state) ? 0 : rollDistance + speed * SCROLL_PER_KT * d;
      const dep = departureOf(state);
      const pull = 1 - Math.exp(-d / 0.4);
      if (state.route) {
        const sys = takeoffUnitsFlown(state);
        // (The wheels leave the runway 3 s after the rotation: from then on, AIR_M_PER_UNIT a unit.)
        const inAir = state.rotated && (Number(state.t) || 0) - (Number(state.rotateT) || 0) > 3;
        const rate = (speed * KT_MS) / (inAir ? AIR_M_PER_UNIT : ROLL_M_PER_UNIT);
        // (Taxiing, the systems don't move us along the route: no glide ahead of them, so lined up
        // the runway's lights are where the taxi view put them.)
        if (runwayFlown === null || jumped || state.taxiActive || Math.abs(sys - runwayFlown) > 3) runwayFlown = sys;
        // (Never back: the end only comes nearer.)
        else runwayFlown = Math.max(runwayFlown, runwayFlown + rate * d + (sys - runwayFlown - rate * d) * pull);
      } else runwayFlown = null;
      const eyeNow = belowEye(state, dep);
      // How far the frames are ahead of the systems' last step (flight seconds: as src/screen-heading.js
      // counts it), so the ground is pulled to where the systems' aircraft is by now, not where it was
      // at their step (at ×4 a step is 0.4 s, some 80 m in the climb).
      const t = Number(state.t) || 0;
      // (A step of theirs this frame puts it back within the frame's own time: after a long frame with none (the Mac asleep,
      // the page stalled: a frame's dt held at 1 s) it would otherwise stay up to half a second ahead for the rest of the
      // flight, the island and the height led on that far: the reviewer, 6 Dec. Never more than leadMost either: the
      // first frame after the Mac's sleep has its dt held at 1 s, second review.)
      // (Never more than two of their steps ahead at the time control's rate (view.clockRate; half a second when not given):
      // with no step for longer the systems are held, and the picture waits for them.)
      const leadMost = Math.min(0.5, Number(view.clockRate) > 0 ? 0.2 * Number(view.clockRate) : 0.5);
      stepLead = lastT === null ? 0 : t > lastT ? Math.max(0, Math.min(leadMost, d, stepLead + d - (t - lastT))) : Math.min(leadMost, stepLead + d);
      lastT = t;
      // (On the way the nose points through the frame, as the aircraft moves: src/systems.js flyPath; at
      // the true airspeed, as the systems move it.)
      const along = rad(heading - turnStep / 2 - (dep.heading ?? 0));
      const mps = dep.arp && state.route && (Number(state.flown) || 0) > 0 ? tas(speed, Number(state.altitude) || 0) * KT_MS : 0;
      const eyeBy = { belowA: eyeNow.belowA + mps * stepLead * Math.cos(along), belowL: eyeNow.belowL - mps * stepLead * Math.sin(along) };
      // (resync: where the picture had to start afresh with no jump to explain it: a pop, for the tests.)
      const resync = { below: false, rows: false, rowsAfresh: false };
      if (!below || jumped || Math.hypot(eyeBy.belowA - below.belowA, eyeBy.belowL - below.belowL) > 60) {
        resync.below = Boolean(below) && !jumped;
        below = { ...eyeNow, ...eyeBy };
      } else {
        below.belowA += mps * d * Math.cos(along);
        below.belowL -= mps * d * Math.sin(along);
        below.belowA += (eyeBy.belowA - below.belowA) * pull;
        below.belowL += (eyeBy.belowL - below.belowL) * pull;
        below.belowH = eyeNow.belowH;
      }
      const alt = state.altitude ?? 0;
      drawClock += d / (Number(view.clockRate) > 0 ? Number(view.clockRate) : 1);
      // (The height led on from the systems' last step by the time since, stepLead, as `below` is, at their own
      // vertical speed: the height the picture's smooth layers (the departure city) are drawn from, not the ticks'.)
      const altLed = alt + (state.airborne ? ((Number(state.vs) || 0) / 60) * stepLead : 0);
      // (And the distance to go the same way, at the rate it ran down over the systems' last step: the dawn sea's
      // cumulus stream by it, every frame, not in a tick's steps.)
      const toGoLed = woodsToGo + woodsRate * stepLead;
      // (Where we are, led on the same way: an island's map is seen from there, mapSpot.)
      const posLed = posRate && posTick ? { latLed: posTick.lat + posRate.lat * stepLead, lonLed: posTick.lon + posRate.lon * stepLead } : {};
      const sc = sceneryOf(state);
      if (state.airborne) floorPhase += speed * FLOOR_RATE * floorPace(alt, deckTops(named, sc)) * d;
      if (state.airborne) climbPhase += speed * CLIMB_ROW_RATE * d;
      // The cloud layer overhead streams by at the speed, the faster the nearer its base.
      ceilingPhase += speed * FLOOR_RATE * ceilingPace(layerBase(named, sc) - alt) * d;
      fieldPhase += speed * FIELD_RATE * fieldPace(heightAbove(state)) * d;
      const ch = named;
      if (onTheGround(ch, state)) {
        const exitM = arrivalOf(state).exitM;
        const runM = Math.max(0, Number(state.runwayM) || 0);
        if (!landed) {
          // (Flown in: the approach's picture carries on; a chapter jump onto the ground: life size.)
          const flew = Number.isFinite(approachZ);
          const toGo = flew ? approachZ / APPROACH_UNITS : Number.isFinite(Number(state.toGo)) ? distanceToGo(state) : 0;
          const fit = flew ? rollFit(speed, state.altitude, state.vary?.taxiKt, exitM - runM > EXIT_SOLID_M) : rollFit(0);
          // (Where the approach's picture had us, gliding to the systems' place; far from it, theirs.)
          const pictured = -toGo * 1852;
          landed = { rolled: 0, touchdownToGo: toGo, sinceTouchdown: 0, fit, groundStretch: fit.s0, rollM: Math.abs(pictured - runM) < 50 ? pictured : runM, rollSpeed: speed, rollLines: rollLines() };
          // (A touchdown variant: its marks roll by their own stretch, from where the flare left them.)
          if (variant) {
            const marksFit = flew ? touchdownFit(variant, speed, state.vary?.taxiKt, exitM - runM > EXIT_SOLID_M) : rollFit(0);
            Object.assign(landed, { marksFit, marksStretch: marksFit.s0, flareAhead: flew ? marksAhead : 0, marksRolled: 0, marksAhead: flew ? marksAhead : 0 });
          }
        }
        // (The touchdown's own step rolls on too: the ground never stops for a frame.)
        landed.groundStretch = rollStretch(landed.fit, speed, exitM - runM, landed.groundStretch, landed.rollSpeed);
        if (landed.marksFit) landed.marksStretch = rollStretch(landed.marksFit, speed, exitM - runM, landed.marksStretch, landed.rollSpeed);
        landed.rollSpeed = speed;
        // The ground passes at the speed (true, as the systems roll: tas), drawn landed.groundStretch
        // life size (TO_U m a unit); a touchdown variant's marks, landed.marksStretch.
        const groundKt = tas(speed, state.altitude ?? 0);
        landed.rolled += ((groundKt * KT_MS * landed.groundStretch) / TO_U) * d;
        // (A touchdown variant's marks: ahead of the runway's roll by the flare's lead and their own roll's.)
        if (landed.marksFit) {
          landed.marksRolled += ((groundKt * KT_MS * landed.marksStretch) / TO_U) * d;
          landed.marksAhead = landed.flareAhead + landed.marksRolled - landed.rolled;
        }
        if (!landed.turnedOff) landed.rollLines.drift = ROLL_DRIFT * landed.rolled * TO_U;
        // Where we are on the runway (m past its threshold): on at the speed, pulled to the systems'.
        landed.rollM += groundKt * KT_MS * d;
        landed.rollM += (runM - landed.rollM) * (1 - Math.exp(-d / 0.4));
        landed.sinceTouchdown += d;
      } else if (state.airborne) landed = null;
      const arrival = {};
      let nearMove = null;
      if (ARRIVAL.includes(ch)) {
        const grounded = onTheGround(ch, state);
        // (Over an island's map the eye from the height led on, as arrivalParams' eyeRatio.)
        const eye = grounded ? 1 : eyeRatio(Math.max(0, heightAbove(state) + (sc.arrivalMap?.land?.length ? altLed - alt : 0)));
        let z;
        if (grounded) z = landed.touchdownToGo * APPROACH_UNITS - landed.rolled;
        else {
          const target = distanceToGo(state) * APPROACH_UNITS;
          const units = (tas(speed, state.altitude ?? 0) / 3600) * APPROACH_UNITS * d;
          const held = state.free?.kind === 'wait' && state.free.then === 'vector';
          if (jumped) easing = false;
          else if (held) easing = true;
          const far = Math.abs(target - approachZ) > Math.max(3, 0.05 * Math.abs(target));
          if (!held && !far) easing = false;
          if (!Number.isFinite(approachZ) || (far && !easing)) { approachZ = target; marksAhead = 0; easing = false; }
          else {
            approachZ -= units;
            // (Easing: over about ten seconds, so the rows' places across the ground move no faster than our turn.)
            approachZ += (target - approachZ) * (1 - Math.exp(-d / (easing && !held ? EASE_S : 0.4)));
            // A touchdown variant: in the flare its marks run faster than the approach's picture by
            // their stretch over the squeeze; above it (a go-around) they catch it up, never going back.
            if (variant) {
              const s0 = rollFit(speed, 0).s0;
              const height = heightAbove(state);
              if (height < variant.fromFt) marksAhead += (flareStretch(variant, height, s0) / s0 - 1) * units;
              else marksAhead = Math.max(0, marksAhead - 0.5 * units);
            }
          }
          z = approachZ;
          arrival.approachZ = z;
          if (marksAhead) arrival.marksAhead = marksAhead;
        }
        // (The fields, as the marks: a touchdown variant's run ahead with them.)
        if (variant) z -= grounded ? landed.marksAhead ?? 0 : marksAhead;
        // A jump (a chapter started, a big step in toGo or height): the rows start afresh, evenly.
        const stepped = !ground || Math.abs(z - ground.z) > Math.max(3, 0.05 * Math.abs(z)) || Math.abs(eye - ground.eye) > 0.2 * ground.eye + 0.5;
        // (The near rows move as the far ones: by the ground covered and the eye ratio's change.)
        // Afresh on a jump of the systems (a chapter's start, a skip, along the route: `jumped`), or
        // on a big step in the ground or the eye; not for the screens' heading taken at once after a
        // gap with no frames: the rows go on where they were. (A big step with no jump of the
        // systems is a pop: resync.rows, for the tests.)
        const rowsJumped = jumped || stepped;
        resync.rows = Boolean(ground) && stepped && !jumped;
        resync.rowsAfresh = rowsJumped;
        nearMove = { on: 'arrival', ahead: rowsJumped ? null : ground.z - z, eye };
        if (rowsJumped) ground = { z, eye, rows: evenRows(eye) };
        else moveGround(ground.rows, ground.z - z, eye, d);
        Object.assign(ground, { z, eye });
        // (Each row's lateral place: from straight ahead, slid by our turns, slideGround.)
        const shiftNow = slideFor(heading, finalCourse(state));
        slideGround(ground.rows, eye, shiftNow, -turnStep * PAN_PER_DEG);
        arrival.fieldRows = groundRows(ground.rows, eye, shiftNow);
        nearMove.shift = shiftNow;
      } else {
        approachZ = null; ground = null; marksAhead = 0; easing = false;
        // (Elsewhere in the air, over the departure's ground: by the speed and the height over it.)
        if (state.airborne) nearMove = { on: 'departure', ahead: jumped ? null : (tas(speed, alt) / 3600) * APPROACH_UNITS * d, eye: eyeRatio(heightOverDeparture(state, dep)), shift: 0 };
      }
      const groundNear = nearGround(near, nearMove, -turnStep * PAN_PER_DEG);
      // A new phase (or the push's start, or the phase's clock reset): the light goes on from here.
      const phaseTime = Math.max(0, view.phaseTime ?? 0);
      if (knownPhase(named) === 'top-of-descent' && state.airborne) peakAlt = Math.max(peakAlt ?? 0, state.altitude ?? 0);
      else peakAlt = null;
      const descending = peakAlt !== null && (state.altitude ?? 0) < peakAlt - 300;
      configured = easeApproach(configured, state, d, jumped);
      const pictured = picturePhase(knownPhase(named), { descending }, state);
      const key = `${pictured}|${pushReleased(knownPhase(named), state)}`;
      if (key !== todKey || (todSince && phaseTime < todSince.last - 1e-9)) {
        todSince = shown && !jumped ? { tod: shown.timeOfDay, at: phaseTime, last: phaseTime } : null;
        todKey = key;
      }
      if (todSince) todSince.last = phaseTime;
      const ph = knownPhase(named);
      // A jump along the route (a skip, a chapter's preset) leaves the Alps behind for good.
      if (jumped && ph !== 'cruise' && cruiseT !== null) cruiseT = ALPS_GONE;
      else if (ph === 'cruise') cruiseT = cruiseT === null || jumped ? phaseTime : cruiseT + d;
      else if ((ph === 'top-of-descent' || ARRIVAL.includes(ph)) && cruiseT !== null) cruiseT += d;
      else cruiseT = null;
      if (cruiseT === null || jumped || unseenFrom === null) { unseenT = 0; unseenEndT = 0; unseenFrom = cruiseT === null ? null : { t: frameT, at: cruiseT }; }
      const missed = unseenFrom === null ? 0 : frameT - unseenFrom.t - (cruiseT - unseenFrom.at) - unseenT;
      if (missed > UNSEEN_S) unseenT += missed;
      if (ph === 'cruise') unseenEndT = unseenT;
      cruiseEndT = ph === 'cruise' ? cruiseT : cruiseT === null || jumped ? null : cruiseEndT;
      if (cruiseT === null) cruiseNight = null;
      // Lined up, the take-off view takes over only once the drawn taxi has caught up with the
      // systems' (the same picture, light for light): until then the taxi view stays.
      const catchingUp = lining && state.linedUp === true && state.taxiRoute === taxiRoute && Math.abs(sysM - taxiM) > 0.05;
      if (catchingUp) state = { ...state, linedUp: false };
      // The light by the clock: where the flight is in the robot's flight, by the flight's own clock
      // (chapterTime: right after a hidden tab too); a jump lands there at once, otherwise the light
      // drawn glides (followLight). A chapter the timeline lacks (a stale file) holds the light; no
      // timeline at all, the model's own seconds.
      let lightTod = null;
      if (sc.light.clock) {
        ownClock += d;
        const place = lightSeconds(sc, view, state, chapterTime(view));
        const target = place !== null ? clockTimeOfDay(sc.light.clock, place / 60)
          : sc.flightTimeline && lightShown !== null ? lightShown : clockTimeOfDay(sc.light.clock, ownClock / 60);
        lightTod = lightShown = followLight(lightShown, target, d, lightAtOnce);
        if (sc.sun) {
          const bearing = place !== null ? clockBearing(sc.sun.bearing, place / 60) : sunBearingShown ?? clockBearing(sc.sun.bearing, ownClock / 60);
          sunBearingShown = followBearing(sunBearingShown, bearing, d, lightAtOnce);
          if (sc.sun.height) {
            const height = place !== null ? clockHeight(sc.sun.height, place / 60) : sunHeightShown ?? clockHeight(sc.sun.height, ownClock / 60);
            sunHeightShown = followHeight(sunHeightShown, height, d, lightAtOnce);
          }
        }
      }
      const p = sceneParams({ ...view, ...(lightTod === null ? {} : { lightTod }), ...(sunBearingShown === null ? {} : { sunBearing: sunBearingShown }), ...(sunHeightShown === null ? {} : { sunHeight: sunHeightShown }), taxiM, rollDistance, ...(runwayFlown === null ? {} : { runwayFlown }), below: { ...below }, floorPhase, ceilingPhase, climbPhase, fieldPhase, heading, turned, rowsTurned: turned + missedTurn, bank, todSince, descending, configured, woodsToGo, weatherToGo, altLed, toGoLed, ...posLed, glintT: glintShown, sightT, unseenT, unseenEndT, ...(cruiseT === null ? {} : { cruiseT }), ...(cruiseEndT === null ? {} : { cruiseEndT }), ...(cruiseNight === null ? {} : { cruiseNight }), ...landed, ...arrival }, state);
      Object.assign(p, { altLed, drawClock }, posLed);
      // (France's woods' share, eased: a direct-to steps the distance to go by miles at once, and with it their
      // share by a few hundredths; they follow at WOODS_EASE a second, at once after a jump.)
      if (Number.isFinite(p.woodsVisible)) {
        woodsShown = jumped || woodsShown === null ? p.woodsVisible : woodsShown + Math.max(-WOODS_EASE * d, Math.min(WOODS_EASE * d, p.woodsVisible - woodsShown));
        p.woodsVisible = Math.round(woodsShown * 50) / 50;
      } else woodsShown = null;
      // (The light the passing traffic's kind leans on: kept fresh until the stretch's crossing comes in, held
      // from then to the stretch's end (drawn, or held back by one the crew point at), so a crossing never changes kind under the player's eyes - not even when a tab
      // back from hidden catches a long way up at once. See sceneParams' cruiseNight.)
      if (cruiseT !== null && (cruiseNight === null || !p.trafficSettled)) cruiseNight = 1 - clamp01(p.daylight ?? 0);
      const by = -turnStep * PAN_PER_DEG;
      floorPlaces = slideRows(floorPlaces, floorScaled(p), by, p.cloudShift);
      floorNearPlaces = slideRows(floorNearPlaces, floorNearScaled(p), by, p.cloudShift);
      ceilingPlaces = slideRows(ceilingPlaces, ceilingRows(p.ceilingPhase), by, p.cloudShift);
      landPlaces = slideRows(landPlaces, landRows(p), by, p.cloudShift);
      cumulusPlaces = slideRows(cumulusPlaces, cumulusRows(p), by, p.cloudShift);
      cirrusPlaces = slideRows(cirrusPlaces, cirrusRows(p), by, p.cloudShift);
      // (The forests' rows far below, src/far-patches.js: each slid by our turns, straight again when put back far off.
      // France's woods and towns, src/far-woods.js, the same way, on their own distance: woodsToGo.)
      forestPlaces = jumped ? null : forestPlaces;
      woodsPlaces = jumped ? null : woodsPlaces;
      if (p.woodsRows) woodsPlaces = slidePatches(woodsPlaces, patchRows(woodsToGo), by);
      if (p.forestRows) forestPlaces = slidePatches(forestPlaces, patchRows(distanceToGo(state)), by);
      Object.assign(p, { floorPlaces, floorNearPlaces, ceilingPlaces, landPlaces, cumulusPlaces, cirrusPlaces, groundNear, forestPlaces, woodsPlaces });
      // In the air the sun, the mountains and the sea move only as we turn; out of sight (or on the
      // ground at the departure, drawn from the taxi) they take the phase's picture heading.
      const niceGround = !state.airborne && !state.touchdown && DEPARTURE_GROUND.includes(named);
      if (!offsets) offsets = {};
      // (A flight started at a chapter, or skipped to one: the sun and the stars where the flight flown from the gate
      // has them there, src/light-clock.js skyPlace, not where this phase's own picture would put them. Kept (told)
      // until the layer has come into sight: after a skip the stars are still fading in, hidden, for a few frames.)
      if (!shown || jumped) {
        const place = niceGround ? null : skyPlace(sc.flightTimeline, lightSeconds(sc, view, state, chapterTime(view)));
        toldSun = place && !sc.sun ? place.sun : undefined;
        told = {};
        if (Number.isFinite(toldSun)) told.sunShift = slideFor(p.heading, toldSun);
        if (Number.isFinite(place?.stars)) told.starShift = slideFor(p.heading, place.stars);
        for (const [key, shift] of Object.entries(told)) offsets[key] = p[key] = shift;
      } else toldSun = undefined;
      for (const [key, amount] of Object.entries(OFFSET_LAYERS)) {
        // (The real sun is drawn at its bearing from the heading drawn, every frame: it turns with us as is.)
        if (key === 'sunShift' && sc.sun) continue;
        const hidden = !shown || !layerShown(amount(shown));
        if (niceGround || (!hidden && !jumped)) delete told[key];
        if (niceGround || (hidden && !(key in told)) || !Number.isFinite(offsets[key])) offsets[key] = p[key];
        // (Only the sun wraps round behind us, where it is out of sight either way; the hills, the
        // Alps and the coast are drawn once each, not all the way round: they just slide on.)
        // (The stars and the aurora are drawn all the way round, each wrapping by its own period: they slide on too.)
        else offsets[key] = key === 'sunShift' ? wrapShift(offsets[key] - turnStep * PAN_PER_DEG) : offsets[key] - turnStep * PAN_PER_DEG;
        p[key] = offsets[key];
      }
      // Rolling out, this step's line joins the roll's (rollLines): from now on nothing ahead is drawn
      // further than it is now. (Turned off, they stay as they were.)
      if (landed && p.arrivalFrame && !p.arrivalTaxi) addRollLine(landed.rollLines, p.arrivalFrame.s, p.arrivalFrame.eyeM);
      if (landed) landed.turnedOff = Boolean(p.arrivalTaxi);
      if (p.landingDrawer !== 'fixed') landingMarks = null;
      else if (!landingMarks) landingMarks = p.landingMarks; // fixed from here, where they were
      else p.landingMarks = landingMarks;
      // The sun is hidden or shown again (sunHide) only while it is out of sight.
      if (toldSun !== undefined) p.sunHide = toldSun === null ? 1 : 0;
      else if (shown && sunInSight(p.sunShift) && sunInSight(shown.sunShift)) p.sunHide = shown.sunHide;
      p.sunVisible = lightAt(p.timeOfDay, p.skyDepth, sc).sunVisible * sunOverSea(sc, p.sunElevation, state.altitude ?? 0) * (1 - p.sunHide);
      // Lined up at the departure: the take-off runway takes over from the taxi view at once (the same picture).
      const handover = lining && !p.liningUp ? { taxiVisible: p.taxiVisible, runwayVisible: p.runwayVisible } : null;
      lining = p.liningUp;
      const target = keepTargets ? { ...p } : null;
      if (shown) {
        const lightNow = p.timeOfDay;
        for (const [key, tau] of Object.entries(SMOOTH)) p[key] = handover && key in handover ? handover[key] : settle(shown[key], p[key], d, tau);
        // A light by the clock never moves faster than it follows (src/light-clock.js LIGHT_MAX_STEP),
        // its softening included: after a skip that leaps far (a short hop's whole cruise) the 3 s
        // softening's first seconds would, so it glides at that pace until the softening is gentler.
        // (Back from a hidden tab, neither: at once.)
        if (sc.light.clock && away) p.timeOfDay = lightNow;
        else if (sc.light.clock) {
          const most = LIGHT_MAX_STEP * d;
          p.timeOfDay = shown.timeOfDay + Math.max(-most, Math.min(most, p.timeOfDay - shown.timeOfDay));
        }
        Object.assign(p, lightAt(p.timeOfDay, p.skyDepth, sc));
        p.eclipseBase = null; // (the light afresh: the eclipse below starts from it)
        if (sc.sun) p.sunElevation = realSunHeight(sc, p.timeOfDay, state.altitude ?? 0, sunHeightShown);
        else if (sc.ocean) p.sunElevation = setSunHeight(p.sunElevation, state.altitude ?? 0);
        p.sunVisible *= sunOverSea(sc, p.sunElevation, state.altitude ?? 0);
        p.sunVisible *= 1 - p.sunHide;
        p.auroraRibbons = auroraRibbons(sc.aurora, p.auroraVisible, state.t);
      }
      // The eclipse (src/eclipse.js): at the light's place, its light never moving faster than ECLIPSE_MAX_STEP a
      // second (at once on a jump); on the colours just worked out.
      if (sc.eclipse) {
        const place = lightSeconds(sc, view, state, chapterTime(view));
        eclipseShown = followEclipse(eclipseShown, eclipseAt(sc.eclipse, (place ?? ownClock) / 60), d, lightAtOnce);
        applyEclipse(p, sc, eclipseShown, state.altitude ?? 0);
      }
      if (auroraShown && auroraShown.length === p.auroraRibbons.length) {
        const most = AURORA_MAX_STEP * d;
        p.auroraRibbons = p.auroraRibbons.map((r, i) => ({ ...r, opacity: auroraShown[i] + Math.max(-most, Math.min(most, r.opacity - auroraShown[i])) }));
      }
      auroraShown = p.auroraRibbons.map((r) => r.opacity);
      // The aurora's sheen on the night sea (src/far-ground.js): each ribbon's follows its ribbon (its opacity ×
      // the night sea's share) no faster than AURORA_MAX_STEP a second either, so it never flashes.
      const sheenTarget = seaSheenTargets(p.auroraRibbons, nightSeaShare(p));
      if (sheenShown && sheenShown.length === sheenTarget.length) {
        const most = AURORA_MAX_STEP * d;
        p.seaSheen = sheenTarget.map((o, i) => sheenShown[i] + Math.max(-most, Math.min(most, o - sheenShown[i])));
      } else p.seaSheen = sheenTarget;
      sheenShown = p.seaSheen;
      // The sea of clouds' tops, bucket by bucket (src/weather.js): each fades in or out over DECK_FADE_S
      // as the weather's cover along the route reaches it; at once on a jump.
      // (A new kind of tops only once every bucket of the old one has faded out: src/weather.js followDeck.)
      deckShown = followDeck(deckShown, p.deckTops ?? 'broad', bucketTargets(p.deckKeep ?? 1), d, jumped);
      p.deckBuckets = deckShown.buckets;
      p.deckTops = deckShown.tops;
      p.deckSmall = p.deckTops === 'small';
      const held = sceneryOf(state).weather?.hold;
      if (held) p.deckBuckets = held.slice();
      if (lightsShown && p.cityLights) {
        const most = TWINKLE_MAX_STEP * d;
        const follow = (was, now) => was + Math.max(-most, Math.min(most, now - was));
        p.cityLights = { twinkle: p.cityLights.twinkle.map((o, i) => follow(lightsShown.twinkle[i], o)), beacon: follow(lightsShown.beacon, p.cityLights.beacon) };
      }
      lightsShown = p.cityLights;
      // The moon's glints, the same way (GLINT_MAX_STEP a second), and by day the sun's glitter path's
      // flecks (their sway follows the clock; only how bright they are is held back).
      p.moonGlints = glintsShown = followGlints(glintsShown, p.moonGlints, d);
      p.sunSeaGlints = seaGlintsShown = followGlints(seaGlintsShown, p.sunSeaGlints, d);
      if (shown) {
        // The words for the screen reader, from the picture as drawn (the white-out, the deck...),
        // not from where its fades are heading: inside the cloud only while the white shows.
        p.label = labelFor(p.flightPhase, state, p);
      }
      // The everyday sky's details, from the picture as drawn (src/sky-details.js).
      skyDetailsFor(p, state);
      // The taxi light's pool on the ground ahead: by the switch, the dark and the wheels on the ground.
      p.taxiLight = taxiLightShown = followTaxiLight(taxiLightShown, taxiLightTarget(state, p.daylight), d);
      shown = p;
      if (target) p.target = target;
      p.resync = resync;
      return p;
    },
  };
}

// --- Browser drawing -------------------------------------------------------

const E = 90; // eye height: ground at distance z appears E / z px below the horizon
const K = 70; // px per world unit across, at distance 1
// The take-off view in metres: a runway unit is TO_U m along (its eye height E over ours) and
// TO_LAT m across, so the take-off runway and the taxi view's take-off runway are the same shape on the screen.
const TO_U = (TAXI_F * EYE_M) / E;
const TO_LAT = (K * TO_U) / TAXI_F;
const R = (x) => Math.round(x * 10) / 10;
const R2 = (x) => Math.round(x * 100) / 100;
const sx = (lateral, z) => CX + (lateral * K) / z;
// (eye: the eye's height over its height on the ground, eyeRatio: the ground seen from higher.)
const sy = (z, eye = 1) => HORIZON + (E * eye) / z;
const dot = (x, y, r) => { const t = tenths(r); return `M${tenths(x - r)} ${tenths(y)}a${t} ${t} 0 1 0 ${tenths(2 * r)} 0a${t} ${t} 0 1 0 ${tenths(-2 * r)} 0`; };
const xyText = (q) => `${tenths(q[0])} ${tenths(q[1])}`; // a point of an outline
// --- One view of the departure's ground, from the roll to the climb --------------------------------
// The departure's ground (its kit's frame: a, metres ahead of the take-off runway's threshold along it;
// l, metres to its left) seen in perspective from an eye at (ea, el), h metres high, looking `turn`
// degrees right of the runway's heading, TAXI_F px for a unit of sideways or downward angle (as the
// taxi view and the panning scenery), the picture moved xShift px across and lift px down. Distances
// along the runway are stretched s times. at(a, l): the point as [right, ahead] (m) from the eye;
// xy: that on the screen; near: nearer than this ahead, behind us.
export function groundView({ ea = 0, el = 0, h = EYE_M, s = 1, turn = 0, xShift = 0, lift = 0 } = {}) {
  const [c, sn] = [Math.cos(rad(turn)), Math.sin(rad(turn))];
  return {
    ea, h, near: Math.max(0.1 * TO_U, 0.05 * h),
    at: (a, l) => {
      const da = s * (a - ea);
      const r = el - l;
      return [-da * sn + r * c, da * c + r * sn];
    },
    xy: ([x, d]) => [CX + xShift + (TAXI_F * x) / d, HORIZON + lift + (TAXI_F * h) / d],
  };
}
// The take-off view as a ground view: the eye on the centreline where the runway units flown put it
// (flown: runwayFlown, from the line-up's stop, `after` m past the threshold), EYE_M x eye (runwayEye)
// high, the runway's distances stretched TO_U / ROLL_M_PER_UNIT (the view rolls ROLL_M_PER_UNIT m a
// unit but draws a unit TO_U m deep: so its runway and its dashes look as they always have), panned
// by shift (runwayShift) and lifted by lift px (runwayGoodbye).
const takeoffParams = ({ flown = 0, after = 0, eye = 1, shift = 0, lift = 0 } = {}) => ({ ea: after + flown * ROLL_M_PER_UNIT, el: 0, h: EYE_M * eye, s: TO_U / ROLL_M_PER_UNIT, turn: 0, xShift: shift, lift });
export const takeoffView = (o) => groundView(takeoffParams(o));
// From the lift-off the take-off view turns into the ground as it really is, seen from where we are
// (belowEye), between these heights (ft): until the first the runway's goodbye is as it always was;
// by the second the airport, its runways and the sea are where the climb's sea is. One drawing all
// along (the runway set's and the sea below's are the same view), so no second coastline.
export const GROUND_MORPH_FT = [300, 1100];
export const groundMorph = (state) => (state.airborne ? smooth((heightOverDeparture(state) - GROUND_MORPH_FT[0]) / (GROUND_MORPH_FT[1] - GROUND_MORPH_FT[0])) : 0);
// p's view of the departure's ground (sceneParams): the take-off view, blended into the true view by
// p.groundT (groundMorph).
export function groundViewOf(p) {
  const a = takeoffParams({ flown: p.runwayFlown ?? p.rollDistance ?? 0, after: p.lineUpAfter ?? 0, eye: p.runwayEye ?? 1, shift: p.runwayShift ?? 0, lift: p.lift ?? 0 });
  const t = clamp01(p.groundT ?? 0);
  if (t <= 0) return groundView(a);
  const b = { ea: p.belowA ?? a.ea, el: p.belowL ?? 0, h: Math.max(EYE_M, p.belowH ?? EYE_M), s: 1, turn: wrap180((Number.isFinite(p.heading) ? p.heading : 0) - (p.runwayHeading ?? 0)), xShift: 0, lift: 0 };
  return groundView(Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t])));
}
// The sea is drawn where it is, up to the horizon, except where a runway reaches the horizon: within
// SEA_WEDGE_DEG of the direction of its far end, water within SEA_HORIZON_PX of the horizon is lost in
// the haze with the land, so no runway points at a line of sea. On the screen that band is the ground
// further than seaFar ahead (the eye V.h m high).
export const SEA_HORIZON_PX = 3;
export const SEA_WEDGE_DEG = 10;
const seaFar = (h) => (TAXI_F * h) / SEA_HORIZON_PX;
// A polygon of eye-space points (q[0] m right, q[1] m ahead, any more carried along) clipped to
// f(q) >= 0, f linear (Sutherland-Hodgman), as clipNear does the taxi view's.
function clipBy(pts, f) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    const [fa, fb] = [f(a), f(b)];
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const u = fa / (fa - fb);
      out.push(a.map((v, k) => v + (b[k] - v) * u));
    }
  }
  return out;
}
// The sea (eye-space polygon) as pieces to draw: nearer than near is behind us; beyond far, the
// directions within SEA_WEDGE_DEG of a runway end further than far ahead (ends: eye-space points)
// are left out. (The pieces overlap a little, the same way round, so no seam shows between them.)
function seaPieces(pts, near, far, ends = []) {
  const all = clipBy(pts, (q) => q[1] - near);
  const w = (SEA_WEDGE_DEG * Math.PI) / 180;
  const wedges = ends.filter((q) => q[1] > far).map((q) => Math.atan2(q[0], q[1])).sort((a, b) => a - b)
    .reduce((list, t) => {
      const last = list.at(-1);
      if (last && t - w <= last[1]) last[1] = t + w;
      else list.push([t - w, t + w]);
      return list;
    }, []);
  if (!wedges.length || all.length < 3) return [all];
  const pieces = [clipBy(all, (q) => far + 1 - q[1])];
  const beyond = clipBy(all, (q) => q[1] - far);
  // (Right of the angle t: x cos t - d sin t >= 0, for points ahead.)
  const from = (t) => (q) => q[0] * Math.cos(t) - q[1] * Math.sin(t);
  const to = (t) => (q) => q[1] * Math.sin(t) - q[0] * Math.cos(t);
  const eps = 0.002;
  let lo = null;
  for (const [a, b] of [...wedges, [null, null]]) {
    let piece = beyond;
    if (lo !== null) piece = clipBy(piece, from(lo - eps));
    if (a !== null) piece = clipBy(piece, to(a + eps));
    pieces.push(piece);
    lo = b;
  }
  return pieces.filter((c) => c.length >= 3);
}
// The runways' far ends in a kit's frame ([a, l] points: the take-off runway's two ends, each other
// runway's), for seaPieces. dep: departureFacts.
const runwayEnds = (dep) => [[0, 0], [dep.length > 0 ? dep.length : 1e6, 0],
  ...(dep.others ?? []).flatMap((o) => [[o.ahead, o.left], [o.ahead + o.length, o.left]])];
const SEA_REACH_M = [10, 150]; // (the eye's height)
const shoreFrom = new WeakMap(); // how far the nearest shore is from the take-off runway, m
// How far a mainland's coast is drawn, in distances of the line of sea along the horizon (islandSeaLine, 2 px under it).
// From the air a little past that line (1.3, so no seam shows between the two): further off the coasts, a px or less thick, came and went as rows of dashes. From the
// ground further, so a bay beside the runway (Ilulissat's) runs on under the horizon, to half a px; with no shore near
// (Keflavík's bay in the east, 3 km off) to one px: it was a hairline of steps and gaps. By the height between, no jump.
function seaReach(V, dep) {
  if (!shoreFrom.has(dep.sea)) shoreFrom.set(dep.sea, Math.min(...dep.sea.shore.map(([a, l]) => Math.hypot(a - Math.max(0, Math.min(dep.length, a)), l))));
  const low = shoreFrom.get(dep.sea) < islandSeaLine(EYE_M) ? 4 : 2;
  return low + (1.3 - low) * smooth((V.h - SEA_REACH_M[0]) / (SEA_REACH_M[1] - SEA_REACH_M[0]));
}
// The departure's sea in a ground view, as a path. (The runways' wedges only on a coast drawn with its art, Nice's,
// where the runway's far end is in the land's haze; an island's field without that art, Bermuda's, has the sea all
// round it, the runway's far end too: no wedge, or the grass would reach the horizon there along a straight edge.)
const seaViewPath = (V, dep) => {
  // (A mainland's coast only as far as seaReach; the line of sea goes on to the horizon, where it lies: seaSectors.)
  const pieces = (dep.sea.horizon ? seaRings(dep.sea).map((r) => clipBy(clipBy(r.map(([a, l]) => V.at(a, l).slice(0, 2)), (q) => q[1] - V.near), (q) => seaReach(V, dep) * islandSeaLine(V.h) - q[1]))
    : seaPieces(seaOutline(dep.sea).map(([a, l]) => V.at(a, l)), V.near, seaFar(V.h), dep.coast ? runwayEnds(dep).map(([a, l]) => V.at(a, l)) : []))
    .filter((c) => c.length >= 3); // (a piece clipped away to nothing: no "MZ" for the browser to refuse)
  // (A mainland's far fjords are slivers under a tenth of a px at the horizon: placed finer down the glass, so they don't
  // come and go from frame to frame. The same outline, lighter to write: of points in a row at one height only the row's
  // two ends, and off the windows (V.across, shownAcross) only where a run of points on one side begins and ends.)
  const thin = (l, same) => l.filter((q, i) => !same(q, l[(i + l.length - 1) % l.length]) || !same(q, l[(i + 1) % l.length]));
  const fine = (c) => thin(thin(c.map((q) => V.xy(q)).map(([x, y]) => [R(x), R2(y)]), (q, r) => q[1] === r[1]), (q, r) => sideOf(V, q[0]) !== 0 && sideOf(V, q[0]) === sideOf(V, r[0]));
  const path = (c) => {
    const pts = dep.sea.horizon ? fine(c) : c.map((q) => V.xy(q).map(R));
    return pts.length < 3 ? '' : `M${pts.map((q) => q.join(' ')).join('L')}Z`;
  };
  if (dep.coast || !pieces.length) return pieces.map(path).join('');
  // An island's sea also lies along the whole horizon, ISLAND_SEA_LINE_PX deep: from a few metres up (the roll) the
  // sea beyond the island's far shores is under a pixel, and its land would seem to run to the horizon. The band
  // (the ground further than seaLine) is wound as the sea's outline is, so the fill (nonzero) adds it to the sea.
  const d = islandSeaLine(V.h);
  const area = (c) => c.reduce((sum, q, i) => { const r = c[(i + 1) % c.length]; return sum + q[0] * r[1] - r[0] * q[1]; }, 0);
  // (A mainland's shore, Keflavík's and Ilulissat's: only where no land lies within about 60 km beyond the coast, sea.horizon.)
  const bands = dep.sea.horizon ? seaSectors(V, dep, d) : [[[-1e6, d], [1e6, d], [1e6, 1e8], [-1e6, 1e8]]];
  return [...pieces, ...bands.map((band) => (area(band) > 0 === area(pieces[0]) > 0 ? band : band.reverse()))].map(path).join('');
};
// Which side of what the windows show (V.across: [x0, x1] px, or none: all of it) a place across the glass is: -1, 1, or 0 in it.
const sideOf = (V, x) => (!V.across ? 0 : x < V.across[0] ? -1 : x > V.across[1] ? 1 : 0);
// The ground further than d ahead within the kit's sea.horizon (true bearings [from, to], clockwise), as eye-space
// polygons: the eye and points far off along its bearings, cut at d; and over the last SEA_LINE_TAPER degrees at either
// end a point of it narrowing to nothing at the horizon, so the line of sea never ends square.
export const SEA_LINE_TAPER = 20;
const seaSectors = (V, dep, d) => dep.sea.horizon.flatMap(([from, to]) => {
  const wide = (to - from + 360) % 360;
  const taper = Math.min(SEA_LINE_TAPER, wide / 3);
  // (Two numbers each: the taxi view's points carry their height too, which the eye's own here doesn't.)
  const ray = (bearing) => { const b = rad(bearing - (dep.heading ?? 0)); return V.at(1e8 * Math.cos(b), -1e8 * Math.sin(b)).slice(0, 2); };
  const n = Math.ceil((wide - 2 * taper) / 30);
  const middle = [[0, 0], ...Array.from({ length: n + 1 }, (_, i) => ray(from + taper + ((wide - 2 * taper) * i) / n))];
  const end = (tip, full, clockwise) => {
    const [t, f] = [ray(tip), ray(full)];
    if (!(f[1] > 0)) return [];
    const near = f.map((v) => (v * d) / f[1]);
    return clockwise ? [near, t, f] : [near, f, t];
  };
  return [middle, end(from, from + taper, true), end(to, to - taper, false)].map((c) => clipBy(c, (q) => q[1] - d * (1 - 1e-9)));
}).filter((c) => c.length >= 3);
// (How deep that band is on the glass, and where it begins, for an eye h metres up: the ground seen within this
// many px of the horizon.)
export const ISLAND_SEA_LINE_PX = 2;
export const islandSeaLine = (h) => (TAXI_F * h) / ISLAND_SEA_LINE_PX;
// A kit polygon ([a, l] points) in a ground view, as a path ('' when none of it is ahead).
const viewPath = (V, pts) => {
  const c = clipBy(pts.map(([a, l]) => V.at(a, l)), (q) => q[1] - V.near);
  return c.length < 3 ? '' : `M${c.map((q) => V.xy(q).map(R).join(' ')).join('L')}Z`;
};
// A light at a kit point: its dot (r: its radius, from the depth ahead d), or '' behind us.
const viewDot = (V, a, l, r) => {
  const q = V.at(a, l);
  if (q[1] < Math.max(V.near, 0.3 * TO_U)) return '';
  const [x, y] = V.xy(q);
  return dot(x, y, r(q[1]));
};
const RW = 5.8; // runway half-width (take-off view units)
const RUNWAY_FAR = 80; // runway units: the farthest the take-off view draws (at the horizon)
const RUNWAY_HALF_M = 22.5;
// The airport's own ground along the take-off runway when the kit has none (look.ground): wider on
// the left than on the right, ending STRIP_PAST_END units past the runway's end (units across, TO_LAT m).
const STRIP = { left: 24, right: 11, far: 120 };
// The take-off runway in a ground view (dep: departureFacts; scale: runwayScale, its lights at
// least about a pixel across): its band (to its end, or RUNWAY_FAR units ahead), its centreline
// dashes, edge lights, centreline lights and the red bar across its end, all where they are on the
// runway (as the take-off view always placed them from the line-up's stop: the dashes and lights
// every DASH_SPACING and 1 unit), so they pass exactly as its end does. The centreline lights white,
// then (ICAO) alternately red and white from 900 m before the end and all red over the last 300 m;
// the green bar across the threshold (behind us lined up).
export const CENTRE_RED_M = 300;
export const CENTRE_MIXED_M = 900;
const CENTRE_LIGHT_MAX = 3.5; // px: set flush in the runway, they never get big
export function runwayDrawing(V, dep, scale = 1) {
  const after = dep.lineUp?.after ?? 0;
  const len = dep.length > 0 ? dep.length : Infinity;
  const unitAt = (u) => after + u * ROLL_M_PER_UNIT; // kit metres of u units past the stop
  const ue = (V.ea - after) / ROLL_M_PER_UNIT; // the eye, in those units
  const far = Math.min(len, unitAt(ue + RUNWAY_FAR));
  const half = RW * TO_LAT;
  const out = { band: viewPath(V, [[0, half], [0, -half], [far, -half], [far, half]]), dashes: '', edgeLights: '', centreWhite: '', centreRed: '', endLights: '', startLights: '', edgePoints: [] };
  const lightR = (d) => Math.max(0.8 / scale, (0.1 * K * TO_U) / d);
  const dashes = [];
  for (let k = Math.floor((ue - 1.3) / DASH_SPACING) + 1, n = 0; n < 24; k++, n++) {
    const [a0, a1] = [unitAt(0.3 + k * DASH_SPACING), Math.min(len, unitAt(1.3 + k * DASH_SPACING))];
    if (a1 > a0) dashes.push(viewPath(V, [[a0, 0.14 * TO_LAT], [a0, -0.14 * TO_LAT], [a1, -0.14 * TO_LAT], [a1, 0.14 * TO_LAT]]));
  }
  out.dashes = dashes.join('');
  const edges = [];
  for (let i = Math.floor(ue) + 1, n = 0; n < 47; i++, n++) {
    const a = unitAt(0.3 + i);
    if (a > len) break;
    for (const side of [-1, 1]) {
      const q = V.at(a, side * (RW + 0.2) * TO_LAT);
      if (q[1] < V.near) continue;
      const [x, y] = V.xy(q);
      out.edgePoints.push([x, y]);
      edges.push(dot(x, y, lightR(q[1])));
    }
  }
  out.edgeLights = edges.join('');
  const [white, red] = [[], []];
  for (let i = Math.floor(ue), n = 0; n < 48; i++, n++) {
    const a = unitAt(0.8 + i);
    if (a > len || a > unitAt(ue + RUNWAY_FAR)) break;
    const toEnd = len - a;
    const isRed = toEnd < CENTRE_RED_M || (toEnd < CENTRE_MIXED_M && i % 2 === 0);
    (isRed ? red : white).push(viewDot(V, a, 0, (d) => Math.min(CENTRE_LIGHT_MAX, Math.max(0.6 / scale, (0.06 * K * TO_U) / d))));
  }
  [out.centreWhite, out.centreRed] = [white.join(''), red.join('')];
  const across = (a) => Array.from({ length: 6 }, (_, k) => viewDot(V, a, -(-RW + 0.6 + (k * (2 * RW - 1.2)) / 5) * TO_LAT, lightR)).join('');
  if (len < Infinity && len <= unitAt(ue + RUNWAY_FAR)) out.endLights = across(len);
  out.startLights = across(0);
  return out;
}
// The departure's ground round the take-off runway in a ground view, from the kit (dep:
// departureFacts): the sea (to the horizon, but not along a runway that reaches it: seaPieces), the airport's own ground
// (where the runways lie once the wide grass has faded: without one in the kit, a strip along the
// runway), the other runways (their bands, edge lights every OTHER_LIGHT_EVERY units, a green bar at
// their first end and a red one at the far end).
const seaOutline = (sea) => (sea ? [...sea.shore, ...sea.open] : []);
// A mainland's sea as rings of its own, the open sea's far edge first, then the lands the other way round: the outline
// without the lines of no width that join them, which the browser draws over the land as a hairline of dashes. (Each ring
// in it ends by coming back to its first point.)
const ringsOf = new WeakMap();
function seaRings(sea) {
  if (ringsOf.has(sea)) return ringsOf.get(sea);
  const same = (p, q) => p[0] === q[0] && p[1] === q[1];
  const line = seaOutline(sea);
  const rings = [];
  for (let i = 0; i < line.length - 1; i++) {
    if (rings[1] && same(line[i], rings[1][0])) continue; // (back at the far edge's corner, between two lands)
    const back = line.findIndex((q, j) => j > i && same(q, line[i]));
    if (back < 0) break;
    rings.push(line.slice(i, back));
    i = back;
  }
  const [land, far, ...others] = rings;
  const out = [far, land, ...others];
  ringsOf.set(sea, out);
  return out;
}
const OTHER_LIGHT_EVERY = 4; // units (about 60 m) between the other runway's edge lights
const OTHER_LIGHTS_FAR = 120; // units: beyond, they have merged into the horizon
export function takeoffGround(dep, V, scale = 1) {
  const after = dep.lineUp?.after ?? 0;
  const len = dep.length > 0 ? dep.length : Infinity;
  const out = { sea: '', ground: '', other: '', otherLights: '', otherStart: '', otherEnd: '' };
  if (dep.sea) out.sea = seaViewPath(V, dep);
  const stripEnd = Math.min(len + STRIP_PAST_END * ROLL_M_PER_UNIT, V.ea + STRIP.far * ROLL_M_PER_UNIT);
  out.ground = viewPath(V, dep.ground ?? [[0, STRIP.left * TO_LAT], [0, -STRIP.right * TO_LAT], [stripEnd, -STRIP.right * TO_LAT], [stripEnd, STRIP.left * TO_LAT]]);
  const lightR = (d) => Math.max(0.8 / scale, (0.1 * K * TO_U) / d);
  const [lights, starts, ends] = [[], [], []];
  for (const o of dep.others ?? []) {
    const lo = o.left - RUNWAY_HALF_M;
    const hi = o.left + RUNWAY_HALF_M;
    const end = o.ahead + o.length;
    out.other += viewPath(V, [[o.ahead, hi], [o.ahead, lo], [end, lo], [end, hi]]);
    // (Its lights as the take-off view lined up draws them, as far as OTHER_LIGHTS_FAR units ahead.)
    const near = (a) => (a - V.ea) / ROLL_M_PER_UNIT < OTHER_LIGHTS_FAR;
    for (let a = o.ahead + (OTHER_LIGHT_EVERY / 2) * ROLL_M_PER_UNIT; a < end && near(a); a += OTHER_LIGHT_EVERY * ROLL_M_PER_UNIT) {
      for (const side of [lo - 0.8, hi + 0.8]) lights.push(viewDot(V, a, side, lightR));
    }
    for (const [a, list] of [[o.ahead, starts], [end, ends]]) {
      if (near(a)) for (let k = 0; k < 5; k++) list.push(viewDot(V, a, lo + 4 + 9 * k, lightR));
    }
  }
  Object.assign(out, { otherLights: lights.join(''), otherStart: starts.join(''), otherEnd: ends.join('') });
  return out;
}
// The take-off view's pieces as they always were (tests, the taxi view's comparisons): from the
// line-up's stop, distance units rolled on, the end endZ units ahead, seen from eye.
const unitRunway = (distance, endZ) => ({ length: endZ < Infinity ? (distance + endZ) * ROLL_M_PER_UNIT : 0, lineUp: { after: 0 } });
export function runwayPaths(distance, scale = 1, endZ = Infinity, eye = 1) {
  const d = runwayDrawing(takeoffView({ flown: distance, eye }), unitRunway(distance, endZ), scale);
  return [d.dashes, d.edgeLights];
}
export function centreLightPaths(distance, scale = 1, endZ = Infinity, eye = 1) {
  const d = runwayDrawing(takeoffView({ flown: distance, eye }), unitRunway(distance, endZ), scale);
  return { centreWhite: d.centreWhite, centreRed: d.centreRed, endLights: d.endLights };
}
export const runwayPath = (endZ = Infinity, eye = 1) => runwayDrawing(takeoffView({ eye }), unitRunway(0, endZ)).band;
export const RUNWAY_PATH = runwayPath();
// Where the far edge of the take-off runway's ground (past: STRIP_PAST_END units past its end), or
// with past 0 the runway's own far end, is on the screen, px down from the top, as p's view draws it
// (groundViewOf; each no further than that view draws it: STRIP.far, RUNWAY_FAR units ahead): under
// the glareshield (VIEW_BOTTOM) once it has gone behind us.
export const runwayEndY = (p, past = STRIP_PAST_END) => {
  const V = groundViewOf(p);
  const after = p.lineUpAfter ?? 0;
  const flown = p.runwayFlown ?? 0;
  const end = Number.isFinite(p.runwayEndUnits) ? p.runwayEndUnits : (p.runwayEndZ ?? 0) + flown;
  const units = Math.min(end + past, flown + (past > 0 ? STRIP.far : RUNWAY_FAR));
  const q = V.at(after + units * ROLL_M_PER_UNIT, 0);
  return q[1] <= V.near ? Infinity : V.xy(q)[1] + (p.pitch ?? 0) * PITCH_PX;
};

// --- Leaving an island (src/leaving-island.js) ------------------------------------------------------
// The taxi out's own ground, in the departure kit's frame (metres ahead of the take-off runway's threshold, metres to
// its left): the drawn route is a simple one, not the airport's real taxiways, so where it strays off the field's real
// outline the field goes with it, ROAD_HALF m either side of it and round the stand. Outlines, worked out once a route.
const ROAD_HALF = 70;
const STAND_REACH = 260;
const roads = new WeakMap();
const NO_ROAD = Object.freeze([]);
function leavingRoad(route, turnM, dep) {
  if (!route || !dep.lineUp) return NO_ROAD;
  const known = roads.get(route);
  if (known && known.dep === dep && known.turnM === turnM) return known.road;
  const c = taxiFeatures(route, turnM, dep).runways.find((rw) => rw.takeoff)?.pose;
  const road = [];
  if (c) {
    const [s, k] = [Math.sin(rad(c.heading)), Math.cos(rad(c.heading))];
    const { dir, stop } = lineUpStop(dep.lineUp, turnM);
    // (departureFrame undone.)
    const kitAt = ({ x, y }) => {
      const lat = (x - c.x) * k - (y - c.y) * s;
      const ahead = (x - c.x) * s + (y - c.y) * k;
      return [dep.lineUp.after + (dir * (lat - stop) * ROLL_M_PER_UNIT) / TO_U, dir * ahead];
    };
    const total = taxiLength(route);
    const side = (q, lat, ahead = 0) => {
      const r = rad(q.heading);
      return kitAt({ x: q.x + lat * Math.cos(r) + ahead * Math.sin(r), y: q.y - lat * Math.sin(r) + ahead * Math.cos(r) });
    };
    const at = taxiPlace(route, 0, turnM);
    road.push(Array.from({ length: 24 }, (_, i) => side(at, STAND_REACH * Math.cos((i * Math.PI) / 12), STAND_REACH * Math.sin((i * Math.PI) / 12))));
    for (let m = 0; m < total; m += 40) {
      const [a, b] = [taxiPlace(route, m, turnM), taxiPlace(route, Math.min(total, m + 48), turnM)];
      road.push([side(a, -ROAD_HALF), side(a, ROAD_HALF), side(b, ROAD_HALF), side(b, -ROAD_HALF)]);
    }
  }
  roads.set(route, { dep, turnM, road });
  return road;
}
// The view of the departure's ground its runway is drawn in now (the taxi view's, lined up and rolling the take-off
// view's, then the true one: groundViewOf), as src/leaving-island.js reads it.
export function leavingView(p, dep) {
  const edge = { drop: p.oceanDrop ?? 0, horizon: HORIZON, focal: TAXI_F };
  const c = p.taxiVisible >= 1 && p.taxiSide === 'departure' && dep.lineUp ? p.taxiFeatures?.runways.find((rw) => rw.takeoff)?.pose : null;
  const V = c ? null : groundViewOf(p);
  const at = c ? departureFrame(c, seenFrom(p.taxiEye), p.taxiTurnM, dep.lineUp) : V.at;
  const [[r0, d0], [r1, d1], [r2, d2]] = [at(0, 0), at(1000, 0), at(0, 1000)];
  const [ra, da, rl, dl] = [(r1 - r0) / 1000, (d1 - d0) / 1000, (r2 - r0) / 1000, (d2 - d0) / 1000];
  const view = { ...edge, r0, ra, rl, d0, da, dl, h: V ? V.h : EYE_M, cx: V ? V.xy([0, 1])[0] : CX, near: V ? V.near : TAXI_NEAR };
  // (Where the eye really is: on the taxi, the place of the kit's ground that lies under it.)
  const det = ra * dl - rl * da;
  view.eye = c ? { a: (rl * d0 - r0 * dl) / det, l: (r0 * da - ra * d0) / det, turn: wrap180(p.taxiGroundHeading - dep.heading), cx: CX }
    : { a: p.belowA, l: p.belowL, turn: wrap180(p.heading - dep.heading), cx: CX };
  return view;
}
// The island's kit for a flight's state: its map and hills in the departure's frame, the arrival kit's field on it.
export const leavingKit = (p, state, dep = departureOf(state)) => {
  const route = state.taxiRoutes?.out ?? (state.taxiRouteName === 'in' ? null : state.taxiRoute) ?? null;
  return islandKit(sceneryOf(state).departureIsland, dep, airportsOf(state).departure?.look?.airfield?.ground ?? null, leavingRoad(route, state.taxiTurnM ?? 40, dep));
};
// An island's colours (its map's layers and dots, its beach's line), its haze by the map's distance (islandColours below says
// why each is as it is): { <layer>, beach, trees, walls, roofs, far (0 to 1: how far off) }.
export function islandFills(c, map, spot, tinted = null, low = 0, air = 1) {
  const mc = mapColours(c, mixColor);
  const haze = mapHaze(map, spot.lat, spot.lon);
  const glance = (map.glance ? ISLAND_GLANCE_OWN : ISLAND_GLANCE) * mapGlance(map, spot.lat, spot.lon);
  const hazed = (col) => (haze > 0 ? mixColor(col, c.seaHaze ?? c.sky3, haze) : col);
  // (The open sea's colour where the island lies, as the ocean draws it: between its near and far, tinted alike.)
  const tint = (col, k) => (tinted && col ? mixColor(col, tinted.colour, tinted.amount * k) : col);
  const sea = c.seaNear && c.seaFar ? mixColor(tint(c.seaNear, 1), tint(c.seaFar, 0.6), 0.5) : c.sea;
  const out = { far: haze / HAZE_MOST, beach: hazed(mc.beach) };
  for (const k of MAP_DRAWN) out[k] = k !== 'land' ? (glance > 0 ? mixColor(hazed(mc[k]), sea, glance) : hazed(mc[k])) : haze > 0 ? mixColor(mc.land, c.seaHaze ?? c.sky3, haze * ISLAND_LAND_HAZE) : mc.land;
  for (const k of MAP_DOTS) out[k] = hazed(mc[k === 'trees' ? 'treeDots' : k]);
  // (low: leaving under a low sun, its shallows gone this far towards the open sea's own colour.)
  if (low > 0) for (const k of ['platform', 'flats', 'patches', 'reef']) out[k] = mixColor(out[k], c.seaNear ? mixColor(sea, tint(c.seaNear, 1), 0.6 * air) : sea, low * (k === 'reef' ? 0.5 : 1));
  // (Its banks no longer to be told from the water round them: the same, and so not drawn.)
  if (low > 0.6) out.flats = out.platform;
  // (And its lagoons lit as the sea is: seen across from the ground (air 0) pale with the sky, from above (1) as the near sea.)
  if (low > 0 && c.seaNear) out.deep = mixColor(out.deep, mixColor(sea, tint(c.seaNear, 1), 0.8 * air), low * 0.85);
  if (out.deep && out.platform) out.shoal = mixColor(out.platform, out.deep, 0.5);
  return out;
}
// Leaving an island under a low sun, its shallow water: lit from the side, seen across, it shows the sky and not its floor.
// In the evening's colours the lagoon's own pale rose lay round St Maarten like a flat of dry sand. This much of the way
// to the open sea's colour for each bit of the daylight gone; by day (Bermuda) as bright as on the arrival.
const LOW_SUN_SHALLOWS = 1.7;
// An island's hills' colours: in its own greens, gone towards the haze far off as its land is.
export function islandHillFills(c, map, spot) {
  const haze = mapHaze(map, spot.lat, spot.lon) * ISLAND_LAND_HAZE;
  const hazed = (col) => mixColor(col, c.seaHaze ?? c.sky3, haze);
  return { body: hazed(mixColor(c.island ?? c.hills, c.islandShade ?? c.hills, 0.3)), shade: hazed(c.islandShade ?? c.hills), crowns: hazed(mixColor(c.palm ?? c.hills, c.islandShade ?? c.hills, 0.4)) };
}

// How far under the horizon (px) a mainland's shore must be for the bare land along it (n.shoreLand: the ground's own
// patches kept off the water's edge, where the coast cut them and they read as lying on the sea).
const SHORE_LAND_PX = 8;
// The departure's sea, its shore and its towns as p's view draws them (groundViewOf): from the
// roll the take-off view's, from GROUND_MORPH_FT the ground as seen from where we are. The shore
// line is the shore's own (not the far sea that closes the outline). dep: departureFacts.
export function seaPaths(p, dep) {
  if (!dep?.sea && !dep?.towns?.length) return { sea: '', shore: '', towns: '' };
  const V = groundViewOf({ runwayHeading: dep.heading ?? 0, lineUpAfter: dep.lineUp?.after ?? 0, ...p });
  if (p.across) V.across = p.across;
  const sea = dep.sea ? seaViewPath(V, dep) : '';
  const pts = (dep.sea?.shore ?? []).map(([a, l]) => V.at(a, l));
  let shore = '';
  const xy = (q) => V.xy(q).map(R).join(' ');
  // (A mainland's shore, written as lines on end to end and only where the windows show it; shoreLand, the nearer part of
  // it, more than SHORE_LAND_PX under the horizon: the bare land along it.)
  let shoreLand = '';
  let [last, lastLand] = ['', ''];
  for (let i = 0; i < pts.length - 1; i++) {
    let [a, b] = [pts[i], pts[i + 1]];
    if (a[1] < V.near && b[1] < V.near) continue;
    const cut = (u, v) => [u[0] + (v[0] - u[0]) * ((V.near - u[1]) / (v[1] - u[1])), V.near];
    if (a[1] < V.near) a = cut(a, b);
    else if (b[1] < V.near) b = cut(b, a);
    if (!dep.sea.horizon) { shore += `M${xy(a)}L${xy(b)}`; continue; }
    const [qa, qb] = [V.xy(a), V.xy(b)];
    if (sideOf(V, qa[0]) && sideOf(V, qa[0]) === sideOf(V, qb[0])) continue;
    const [ta, tb] = [xy(a), xy(b)];
    if (ta === tb) continue;
    shore += ta === last ? `L${tb}` : `M${ta}L${tb}`;
    last = tb;
    if (Math.min(qa[1], qb[1]) > HORIZON + SHORE_LAND_PX) { shoreLand += ta === lastLand ? `L${tb}` : `M${ta}L${tb}`; lastLand = tb; }
  }
  // The towns: a few lit windows each (TOWN_LIGHTS, metres round its point), a pixel or two across.
  const lights = [];
  for (const [ta, tl] of dep.towns ?? []) {
    for (const [da, dl] of TOWN_LIGHTS) {
      const q = V.at(ta + da, tl + dl);
      if (q[1] < V.near) continue;
      const w = Math.min(4, Math.max(1, 900 / q[1]));
      lights.push(`M${xy(q)}h${R(w)}v${R(w * 0.7)}h${R(-w)}Z`);
    }
  }
  return { sea, shore, shoreLand, towns: lights.join(''), seaView: V };
}
const TOWN_LIGHTS = [[0, 0], [180, -120], [-150, 90], [320, 60], [-60, -260], [90, 240], [-300, -80], [240, 330]];

// The aprons' colour: the taxiways' pavement, paler.
const apronColour = (c) => mixColor(c.ground, '#FFFFFF', 0.22);
// The departure's sea's colour: the light's own sea; off a mainland's shore (sea.horizon) the sea as the flight then has
// it far below (src/far-ground.js kindColours: with the sky's blue in it, water and not plum under a low sun), so the
// climb hands over from one to the other without a change of colour.
const departureSeaColour = (c, dep) => (dep.sea?.horizon ? kindColours(c, 'sea', mixColor).near : c.sea);
// The land beside that sea, ft over the departure: the airport's grass near the ground, then the hills inland as they
// look from afar (their two greens, a touch of their haze), so neither tints it as it comes in. Leaving a mainland's
// shore (sea.horizon: Keflavík's, Ilulissat's snow) it keeps its pale winter colour well into the climb and turns later
// and more slowly, as that ground itself fades (from 7,000 ft to 8,000: climbLayers seaVisible). (The desk's pick of 24 Dec
// 2026, made at Remy's request: from the ground up to 3,000 ft, it turned from snow to slate in front of you.)
export const COAST_LAND_FT = [0, 3000];
export const SNOW_LAND_FT = [3800, 8000];
// Under a low sun that snow lies in the light the clouds' own shaded sides are in, not in the sun that lights their tops:
// this much of their shade (cloudShade) for each bit of the daylight gone, coming in as we leave the runway's grass. By
// day it is as white as it was; at dusk, as pale as the clouds' tops, it read as sand or an unpainted hole.
export const SNOW_DUSK = 0.7;
const SNOW_DUSK_FT = [200, 1500];
export function coastLand(c, dep, height, daylight = 1) {
  const rows = mixColor(mixColor(mixColor(c.sage0, c.land, 0.3), mixColor(c.sage1, c.land, 0.3), 0.5), mixColor(c.sky1, c.sky0, 0.3), 0.12);
  const snow = Boolean(dep.sea?.horizon);
  const [from, to] = snow ? SNOW_LAND_FT : COAST_LAND_FT;
  const dusk = snow ? SNOW_DUSK * (1 - clamp01(daylight)) * smooth((height - SNOW_DUSK_FT[0]) / (SNOW_DUSK_FT[1] - SNOW_DUSK_FT[0])) : 0;
  return mixColor(dusk > 0 ? mixColor(c.grass, c.cloudShade, dusk) : c.grass, rows, smooth((height - from) / (to - from)));
}
// The haze on the horizon over that ground: the low sky's own, but over a mainland's snow a little of the blue above it
// (SNOW_HAZE of it, coming in as we leave the ground, going as the land turns), or the white land melts into the white
// sky and the horizon is lost. By full day only: at dusk (Keflavík's, daylight 0.4) the low sky is orange, well apart
// from the snow, and what is above it is purple: mixed, the band went brown.
export const SNOW_HAZE = 0.3;
const SNOW_HAZE_DAY = [0.5, 1];
export function coastHaze(c, dep, height, daylight = 1) {
  const day = smooth((daylight - SNOW_HAZE_DAY[0]) / (SNOW_HAZE_DAY[1] - SNOW_HAZE_DAY[0]));
  if (!dep.sea?.horizon || !(day > 0)) return c.sky3;
  return mixColor(c.sky3, c.sky1, SNOW_HAZE * day * smooth(height / 1000) * (1 - smooth((height - SNOW_LAND_FT[0]) / (SNOW_LAND_FT[1] - SNOW_LAND_FT[0]))));
}
// The low sun's strokes on that sea ([x, y, width] each, x at the sun's slide dx) only where it is water: the parts of
// each stroke over the sea, as a path. (An open shore, Nice's, has them whole: its sun is over the open sea.)
export function glintsOnSea(V, dep, strokes, dx = 0) {
  const pts = seaOutline(dep.sea).map(([a, l]) => V.at(a, l));
  let out = '';
  for (const [x0, y, w] of strokes) {
    const xs = V.xy([0, 1])[0];
    const d = (TAXI_F * V.h) / (y + 1.5 - V.xy([0, 1e9])[1]);
    if (!(d > V.near)) continue;
    // (Where the outline crosses the stroke's distance, left to right, and which way: sea between two crossings while
    // the winding so far isn't 0.)
    const cuts = [];
    for (let i = 0; i < pts.length; i++) {
      const [p, q] = [pts[i], pts[(i + 1) % pts.length]];
      if ((p[1] <= d) !== (q[1] <= d)) cuts.push([xs + (TAXI_F * (p[0] + ((q[0] - p[0]) * (d - p[1])) / (q[1] - p[1]))) / d, p[1] <= d ? 1 : -1]);
    }
    cuts.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    cuts.forEach(([x, way], i) => {
      wind += way;
      const [from, to] = [Math.max(x, x0 + dx), Math.min(cuts[i + 1]?.[0] ?? x, x0 + dx + w)];
      if (wind && to > from) out += `M${R(from)} ${y}H${R(to)}V${y + 3}H${R(from)}Z`;
    });
  }
  return out;
}
// The kit's bergs on that sea (src/bay-bergs.js) in a ground view, into its two nodes: lit and in the shade.
function drawBergs(nodes, V, dep, p, c, set) {
  if (!nodes) return;
  const sunTurn = (SUN_X + (p.sunShift ?? 0) - CX) / PAN_PER_DEG;
  const d = V ? bergPaths(V, dep.sea?.bergs, { px: TAXI_F, sunTurn }) : { lit: '', shade: '' };
  const ice = iceColours(c, mixColor);
  set(nodes.lit, 'fill', ice.bergLit);
  set(nodes.shade, 'fill', ice.bergShade);
  for (const k of ['lit', 'shade']) set(nodes[k], 'd', d[k] || 'M0 0');
}

// Runway 25 seen from height (the approach) or from the runway (the roll-out), from the threshold's
// distance thresholdZ (runway units, negative once it is behind us) and eyeRatio (see above).
export const RUNWAY_LEN = 100; // runway units (squeezed like the approach distances), without a length in the kit
// The approach lights before the threshold (ICAO's precision approach lighting): a centre line of
// barrettes every 30 m out to 900 m, a crossbar 30 m wide at 300 m and a shorter one at 150 m, red
// side barrettes over the inner 270 m; from 900 m in to 300 m a flasher runs in towards the runway
// twice a second (ALS_FLASH a second).
export const ALS_M = 900;
export const ALS_STEP_M = 30;
export const ALS_FLASH = 2;
// Edge lights shown from further out than the runway's own 6 px (an arrival kit's edgeLightsPx) fade in over this
// much more of its half-width on the glass (px).
export const EDGE_FADE_PX = 1.4;
// The landing runway's length in runway units (the kit's, squeezed as the approach is).
const runwayUnits = (p) => (p.arrivalLength > 0 ? p.arrivalLength / M_APP : RUNWAY_LEN);
const Z_MIN = 0.12;
// How far the approach picture is moved to stand where an island's map has its threshold ([x, y] px; [0, 0] without an
// island's map or until it shows): all of the difference far out, none from FIX_NEAR runway units in (eased over the
// FIX_EASE before), so the short final, the flare and the roll are the approach picture's own.
export const FIX_NEAR = 30, FIX_EASE = 30;
export function islandApproachFix(p, map, state) {
  if (!map?.land?.length || !(p.islandMap > 0) || !Number.isFinite(p.thresholdZ)) return [0, 0];
  const w = smooth((p.thresholdZ - FIX_NEAR) / FIX_EASE);
  if (!(w > 0)) return [0, 0];
  const g = approachGeometry(p);
  const at = mapOnGlass(map, { ...mapSpot(p, state), heading: p.heading, eye: p.eyeRatio ?? 1, cx: CX, horizon: HORIZON, focal: TAXI_F, fieldEye: FIELD_EYE, mApp: M_APP, drop: p.mapDrop ?? 0 });
  if (!at) return [0, 0];
  return [w * (at[0] - g.X(0, g.near) - (p.arrivalShift ?? 0)), w * (at[1] - g.Y(g.near))];
}
export function approachGeometry(p) {
  const zt = p.thresholdZ;
  const eye = p.eyeRatio;
  const X = (lateral, z) => CX + (lateral * K) / z;
  // (Over an island's map, eased down onto the sea's dipped horizon as the map is (p.mapDrop: src/arrival-map.js
  // belowFor), so the far runway, its lights and the airfield stand on the island, not above it on the open sea.)
  const drop = p.mapDrop > 0 ? p.mapDrop : 0;
  const Y = drop ? (z) => HORIZON + Math.hypot((E * eye) / z, drop) : (z) => HORIZON + (E * eye) / z;
  // Its far end (the kit's length), never closer than 25 units: on the roll the runway goes on
  // beyond the turn-off (the taxi view ends the band where the stretched ground has its end).
  const far = Math.max(25, zt + runwayUnits(p));
  return { zt, far, X, Y, near: Math.max(Z_MIN, zt), threshold: { y: Y(Math.max(Z_MIN, zt)), halfWidth: (RW * K) / Math.max(Z_MIN, zt) } };
}
// A smooth value in [-1, 1] along the ground (u runway units past the threshold, a wave every few units),
// for the natural grass's edge; k picks the side.
const groundWave = (u, k) => {
  const v = u / 4;
  const i = Math.floor(v);
  const t = v - i;
  const e = t * t * (3 - 2 * t);
  const h = (j) => ((((j + k * 7919 + 100003) * 2654435761) % 9973) + 9973) % 9973 / 9973;
  return 2 * (h(i) * (1 - e) + h(i + 1) * e) - 1;
};
// Its outline as [lateral, z] (runway units: right, ahead), for zt the threshold's distance ahead.
export function naturalGrassPoints(zt, far) {
  const z0 = zt - ALS_M / M_APP - 3;
  const z1 = far + 6;
  const half = 18;
  // (Its near corners softly rounded, CORNER units across and deep; straight sides with a gentle wave.
  // Until the critic's second round, 27 Nov, a narrowing tongue with a round end: "a spilled puddle".)
  const corner = 3;
  const zs = [];
  for (let z = z0 + corner; z < z1; z += Math.max(0.6, (z - z0) * 0.12)) zs.push(z);
  zs.push(z1);
  const edge = (z, k) => half + GRASS_WAVE * groundWave(z - zt, k) * smooth((z - z0 - corner) / 4);
  const pts = [];
  for (const z of [...zs].reverse()) pts.push([edge(z, 1), z]);
  // The near edge: the right corner's quarter round, a straight edge across with a slight wave, the left's.
  for (let i = 1; i <= 4; i++) { const t = (Math.PI / 2) * (i / 4); pts.push([half - corner + corner * Math.cos(t), z0 + corner - corner * Math.sin(t)]); }
  for (let i = 1; i < 6; i++) { const l = half - corner - ((2 * (half - corner)) * i) / 6; pts.push([l, z0 + 0.25 * groundWave(l * 2, 3)]); }
  for (let i = 0; i < 4; i++) { const t = (Math.PI / 2) * (i / 4); pts.push([-(half - corner + corner * Math.sin(t)), z0 + corner - corner * Math.cos(t)]); }
  for (const z of zs) pts.push([-edge(z, 2), z]);
  return pts;
}
function naturalGrass(zt, far, X, Y) {
  // (Behind us, on the near plane, as the plain grass's quad is.)
  if (far + 6 <= Z_MIN) return '';
  const pts = naturalGrassPoints(zt, far);
  return `M${pts.map(([l, z]) => { const q = Math.max(Z_MIN, z); return `${R(X(l, q))} ${R(Y(q))}`; }).join('L')}Z`;
}
// natural: the approach's grass with a natural edge (an airfield with natural grass, naturalField:
// Montréal's; Remy's polish of 27 Nov, "one flat plate with straight edges"): its sides gently wavy, its
// near corners softly rounded, the waves fixed on the ground (by the distance past the threshold), so
// they come towards us with it and never crawl.
export const GRASS_WAVE = 0.6; // runway units either way
// The grass of an airfield with mown strips: the light's grass drawn towards a muted autumn green (the
// town's parks' green, src/windscreen-art.js blockRow), so it reads as grass beside the town, not earth.
export const MOWN_GREEN = '#76844A';
// (Whether an airfield (the arrival kit's look.airfield) has natural grass: look.airfield.natural, or
// mown strips. Montréal's: natural, its strips dropped after the critic's second round, "searchlight beams".)
export const naturalField = (af) => af?.natural === true || (af?.mown?.length ?? 0) > 0;
// (What edge the grass under the approach's lights has, approachPaths' natural: such an airfield's true; 'shore' where
// it ends in the water, an icefjord's (Ilulissat's), its colour the light's own; else false, a plain quad.)
export const naturalEdge = (sc, af) => naturalField(af) || (sc?.icefjord ? 'shore' : false);
// The 'shore' end, [across, how far past the quad's near side] (runway units): a few points, so it costs next to nothing.
// Its sides spread into the airfield's own ground, no square step where the two meet.
const SHORE_END = [[44, 12], [14, 2.2], [5, 0], [-6, 0.8], [-15, 3.4], [-34, 12]];
// The taxi view's own grass: at the arrival, the airfield's (so nothing changes colour on the roll-out,
// when the airfield's grass hands over to it); at the departure the light's.
export const taxiGrassColour = (c, side, af) => (side === 'arrival' ? airfieldGrass(c, naturalField(af)) : c.grass);
export const airfieldGrass = (c, mown) => (mown ? mixColor(c.grass, MOWN_GREEN, 0.45) : c.grass);
// The field's grass on an island's map (one with its own land: New York → Bermuda's), drawn ISLAND_FIELD of the way
// towards the map's land, so the field reads as part of the island and not a plate laid on it (Remy's playtest of
// 4 Dec: "island hidden by the square green land"); elsewhere airfieldGrass.
// And a shade drier: ISLAND_DRY of the way on towards the island's own sand (its beach colour), so it reads as an
// airfield's grass, not a lawn (Bermuda stage 3's critic; Remy's pick of 6 Dec, "drier grass": colour only).
export const ISLAND_FIELD = 0.65;
export const ISLAND_DRY = 0.12;
// dark (0 to 1, St Maarten → Panama's night): how far on the grass goes to the map's own land, so at night a big field
// (Tocumen's 7 km² of grass) is as dark as the land round it, not a pale plate under the city's lights; 0 elsewhere.
export const fieldGrass = (c, map, natural, dark = 0) => (map?.land?.length ? mixColor(mixColor(mixColor(airfieldGrass(c, natural), mapColours(c, mixColor).land, ISLAND_FIELD), c.beach ?? c.ground, ISLAND_DRY), mapColours(c, mixColor).land, dark) : airfieldGrass(c, natural));
// How dark a city of lights' airfield is (fieldGrass's dark): with the night, as the lamps come on (townsOn), on a
// flight with a city of lights over an island's map only (St Maarten → Panama); 0 otherwise, so no other field changes.
export const fieldDark = (sc, daylight) => (sc.nightCity && sc.arrivalMap?.land?.length ? Math.round(townsOn(daylight) * 0.85 * 40) / 40 : 0);
// The runway seen from far off over an island's map (New York → Bermuda's): drawn paler, ISLAND_RUNWAY_PALE of the way
// towards the island's sand (its beach colour) from ISLAND_RUNWAY_NM[1] NM out and beyond, eased back to the light's
// own runway grey by ISLAND_RUNWAY_NM[0] NM (a runway at a low angle catches the sky's light), so end-on from 3 NM it
// reads as a pale strip on the island, not a dark tower (Remy's pick of 15 Dec, "Runway: B, Bermuda's runway paler far
// off": docs/2026-12-14-bermuda-points/). In steps of a fortieth, so its colour is written a few times on the way in,
// not every frame. Elsewhere, the light's runway grey.
export const ISLAND_RUNWAY_PALE = 0.55;
export const ISLAND_RUNWAY_NM = [1, 3];
export function islandRunway(c, map, thresholdZ) {
  if (!map?.land?.length) return c.runway;
  const [a, b] = ISLAND_RUNWAY_NM.map((nm) => nm * APPROACH_UNITS);
  return mixColor(c.runway, c.beach ?? c.ground, Math.round(ISLAND_RUNWAY_PALE * smooth(((thresholdZ ?? 0) - a) / (b - a)) * 40) / 40);
}
// grassOnly: the runway, its marks and its lights left out (on the ground, where the taxi view draws them).
export function approachPaths(p, { natural = false, grassOnly = false } = {}) {
  const { zt, far, X, Y, near } = approachGeometry(p);
  const ground = (x0, x1, z0, z1) => {
    const [a, b] = [Math.max(Z_MIN, z0), z1];
    if (b <= a) return '';
    return `M${R(X(x0, a))} ${R(Y(a))}L${R(X(x1, a))} ${R(Y(a))}L${R(X(x1, b))} ${R(Y(b))}L${R(X(x0, b))} ${R(Y(b))}Z`;
  };
  // A light bar across, at least 1.4 px wide and thick (lights are bright, even far away).
  const bar = (x0, x1, z) => {
    if (z < Z_MIN) return '';
    const [a, b] = [X(x0, z), X(x1, z)];
    const mid = (a + b) / 2;
    const half = Math.max(0.7, (b - a) / 2);
    const th = Math.min(5, Math.max(1.4, (0.25 * K) / z));
    return `M${R(mid - half)} ${R(Y(z) - th / 2)}h${R(2 * half)}v${R(th)}h${R(-2 * half)}Z`;
  };
  const halfPx = (RW * K) / near; // the runway's half-width at its near end, px
  // (The marks and edge lights from their own threshold: a touchdown variant's, run ahead in the flare.)
  const zm = Number.isFinite(p.marksZ) ? p.marksZ : zt;
  const out = { edgeFade: Number.isFinite(p.edgeLightsPx) ? 0 : 1, grass: '', runway: '', marks: '', edge: '', threshold: '', lights: '', lightsRed: '', flash: '', papiBox: '', papiWhite: '', papiRed: '' };
  if (natural === 'shore' && far + 6 > Z_MIN) {
    const pts = [[-18, far + 6], [18, far + 6], ...SHORE_END.map(([l, z]) => [l, Math.max(Z_MIN, zt - ALS_M / M_APP - 3 + z)])];
    out.grass = `M${pts.map(([l, z]) => `${R(X(l, z))} ${R(Y(z))}`).join('L')}Z`;
  } else out.grass = natural === true ? naturalGrass(zt, far, X, Y) : ground(-18, 18, zt - ALS_M / M_APP - 3, far + 6);
  if (grassOnly) return out;
  out.runway = ground(-RW, RW, zt, far);
  // Markings, once the runway is wide enough to show them: the threshold stripes, the aiming
  // point blocks and the centreline dashes (streaming past on the roll).
  if (halfPx > 10) {
    const marks = [];
    for (const c of [1.2, 2.4, 3.6, 4.8]) for (const side of [-1, 1]) marks.push(ground(side * c - 0.35, side * c + 0.35, zm + 0.5, zm + 4.5));
    for (const side of [-1, 1]) marks.push(ground(side > 0 ? 1.6 : -3, side > 0 ? 3 : -1.6, zm + 14, zm + 20));
    const first = Math.max(0, Math.ceil((Z_MIN - 1 - zm - 24) / DASH_SPACING)); // include one half under the nose
    for (let i = first; i < first + 30; i++) {
      const z0 = zm + 24 + i * DASH_SPACING;
      if (z0 > Math.min(far, 70)) break;
      marks.push(ground(-0.14, 0.14, z0, z0 + 1));
    }
    out.marks = marks.join('');
  }
  // Edge lights every 2 units, once the runway is near (or from further out where the arrival kit says:
  // look.airfield.edgeLightsPx, the runway's half-width on the glass they show from; New York's stage 4).
  if (halfPx > (p.edgeLightsPx ?? 6)) {
    // (Shown from further out, they fade in over EDGE_FADE_PX more of the half-width, not all at once.)
    if (Number.isFinite(p.edgeLightsPx)) out.edgeFade = Math.round(smooth((halfPx - p.edgeLightsPx) / EDGE_FADE_PX) * 50) / 50;
    const lights = [];
    const first = Math.max(0, Math.ceil((0.3 - zm) / 2));
    for (let i = first; i < first + 45; i++) {
      const z = zm + i * 2;
      if (z > far) break;
      const r = Math.min(6, Math.max(0.8, (0.1 * K) / z));
      lights.push(dot(X(-RW - 0.3, z), Y(z), r), dot(X(RW + 0.3, z), Y(z), r));
    }
    out.edge = lights.join('');
  }
  // The green threshold bar and the approach lights (ALS_M): the centre line's white barrettes, the
  // crossbars, the red side barrettes and the flasher (p.alsFlash, 0 to 1 along its run in).
  out.threshold = zt > Z_MIN ? bar(-RW - 0.6, RW + 0.6, zt - 0.2) : '';
  const bars = [];
  const reds = [];
  const lat = (m) => m / TO_LAT; // metres across, in the picture's lateral units
  for (let m = ALS_STEP_M; m <= (p.approachLights === false ? 0 : ALS_M); m += ALS_STEP_M) {
    const z = zt - m / M_APP;
    if (z < 0.3) break;
    bars.push(bar(-lat(2), lat(2), z));
    if (m === 300) bars.push(bar(-lat(15), -lat(4), z), bar(lat(4), lat(15), z));
    if (m === 150) bars.push(bar(-lat(9), -lat(4), z), bar(lat(4), lat(9), z));
    if (m <= 270) reds.push(bar(-lat(11.5), -lat(8.5), z), bar(lat(8.5), lat(11.5), z));
  }
  out.lights = bars.join('');
  out.lightsRed = reds.join('');
  const steps = Math.round((ALS_M - 300) / ALS_STEP_M) + 1;
  const flashM = ALS_M - ALS_STEP_M * Math.min(steps - 1, Math.floor(clamp01(p.alsFlash ?? 0) * steps));
  const zf = zt - flashM / M_APP;
  out.flash = zf >= 0.3 && Number.isFinite(p.alsFlash) && p.approachLights !== false ? dot(X(0, zf), Y(zf), Math.min(6, Math.max(2, (0.5 * K) / zf))) : '';
  // The slope lights, left of the runway beside the aiming point, 2.4 radii apart at least (papiRadius:
  // small points far out, side by side at the smallest: papiApart, a dark gap between them again from
  // about 6 NM in: papiSpread); their dark box only from PAPI_BOX_R (papiBoxHalf). (To a tenth of a px, as
  // the rest: to a hundredth, against the dash's length wobbling by a tenth, the lights' paths change every
  // frame on the approach, +15 % of the windscreen's writes there; tests/draw-weight.test.mjs, 7 Dec.)
  const zp = zt + 17; // abeam the aiming point blocks
  if (zp > 0.5 && !p.grounded) {
    const r = papiRadius(zp);
    const step = Math.max(papiApart(r), (1.4 * K) / zp, papiSpread(zp));
    const inner = X(-RW - 3, zp);
    const y = Y(zp) - r;
    const half = papiBoxHalf(r);
    p.papi.forEach((colour, i) => {
      const x = inner - (3 - i) * step;
      if (half === r * 1.3) out.papiBox += `M${R(x - r * 1.3)} ${R(y - r * 1.3)}h${R(r * 2.6)}v${R(r * 2.6)}h${R(-r * 2.6)}Z`;
      else if (half > 0) out.papiBox += `M${R(x - half)} ${R(y - half)}h${R(2 * half)}v${R(2 * half)}h${R(-2 * half)}Z`;
      out[colour === 'white' ? 'papiWhite' : 'papiRed'] += r >= PAPI_R ? dot(x, y, r) : papiPoint(x, y, r);
    });
  }
  return out;
}
// A slope light smaller than on short final: a square at the smallest, its corners rounding as it grows to a
// circle by PAPI_R (then dot). (The critic, 7 Dec: a 1.6 px round point sliding across the screen's pixels
// flickers, its light spread over one to four pixels; a square's total light stays the same wherever it
// stands: measured over 30 positions, its spread 1 to 2 % against 16 to 35 % for the round point.)
function papiPoint(x, y, r) {
  const c = r * smooth((r - PAPI_FAR_R) / (PAPI_R - PAPI_FAR_R));
  const s = 2 * (r - c);
  if (c < 0.05) return `M${R(x - r)} ${R(y - r)}h${R(2 * r)}v${R(2 * r)}h${R(-2 * r)}Z`;
  const a = (dx, dy) => `a${R(c)} ${R(c)} 0 0 1 ${R(dx)} ${R(dy)}`;
  return `M${R(x - r + c)} ${R(y - r)}h${R(s)}${a(c, c)}v${R(s)}${a(-c, c)}h${R(-s)}${a(-c, -c)}v${R(-s)}${a(c, -c)}Z`;
}
// The slope lights' radius (px) zp runway units ahead: PAPI_R (or their own size, once nearer than that
// makes them) from PAPI_FULL_Z in, about 1 NM out, as they were until 7 Dec; further out smaller as the
// runway is (as 1 / zp), but never under PAPI_FAR_R, a 1.6 px point as the runway's own edge lights are at
// their smallest (Remy's polish list, 6 Dec: "a red block too big for 13.7 NM and still big at 3.7 NM";
// 0.7 until the critic's round of 7 Dec: dim and pinkish at night beside the edge lights).
// From about 6 NM out the four are 6.4 px across, side by side (the runway 2.7 px at 13.7 NM); at 3.7 NM
// 9.4 px with a gap of about 1 px between each (the runway 10 px).
export const PAPI_R = 1.6;
export const PAPI_FAR_R = 0.8;
export const PAPI_FULL_Z = APPROACH_UNITS + 17;
export const papiRadius = (zp) => Math.min(6, Math.max(PAPI_R * Math.min(1, PAPI_FULL_Z / zp), PAPI_FAR_R, (0.4 * K) / zp));
// How far apart (px, centre to centre) lights of radius r stand at least: 2.4 radii at PAPI_R and up, as
// until 7 Dec; closing to 2 (side by side, touching) at PAPI_FAR_R.
export const papiApart = (r) => (r >= PAPI_R ? r * 2.4 : r * (2 + (0.4 * (r - PAPI_FAR_R)) / (PAPI_R - PAPI_FAR_R)));
// And zp runway units ahead, from PAPI_GAP_Z in (about 6 NM) to PAPI_FULL_Z: from side by side at their
// smallest, opening smoothly to the spacing of 1 NM (so they read as four points by 4 or 5 NM; the
// critic, 7 Dec: "a white-to-red smear about 3 px long" at 3.7 NM). 0 outside (papiApart's rule).
export const PAPI_GAP_Z = 6 * APPROACH_UNITS + 17;
export const papiSpread = (zp) => (zp <= PAPI_FULL_Z || zp >= PAPI_GAP_Z ? 0
  : 2 * PAPI_FAR_R + (2.4 * PAPI_R - 2 * PAPI_FAR_R) * smooth((PAPI_GAP_Z - zp) / (PAPI_GAP_Z - PAPI_FULL_Z)));
// The dark box behind each light, half its side (px; 0 for none): none until the light is PAPI_BOX_R
// (about 2 NM out), then growing out from under it (0.6 radii, hidden by the light) to 1.3 radii by
// PAPI_R (1 NM), as it was until 7 Dec.
export const PAPI_BOX_R = 1;
export function papiBoxHalf(r) {
  const b = smooth((r - PAPI_BOX_R) / (PAPI_R - PAPI_BOX_R));
  if (b >= 1) return r * 1.3;
  return b > 0 ? r * (0.6 + 0.7 * b) : 0;
}

// The parked aircraft's colours (src/parked-aircraft.js's layers, PLANE_LAYERS, and the fins'), from
// the scenery's colours of the moment (c) and the daylight (0 night, 1 day): white with light grey
// wings and dark windows, a touch of the haze by day; by night as the apron's lights show them,
// greyed towards the terminal's colour, the windows lit like the terminal's, the fins dimmed.
export function planeColours(c, daylight = 1) {
  const night = 1 - clamp01(daylight);
  const dusk = (day, dark) => (night > 0 ? mixColor(day, dark, night) : day);
  const wings = dusk(mixColor(AIRCRAFT_GREY, c.sky3, 0.1), mixColor(AIRCRAFT_GREY, c.terminal, 0.6));
  return {
    layers: { planes: dusk(mixColor(AIRCRAFT_WHITE, c.sky3, 0.08), mixColor(AIRCRAFT_WHITE, c.terminal, 0.4)), wingsBack: wings, wingsFront: wings, windows: dusk(AIRCRAFT_WINDOWS, c.windows) },
    tails: TAIL_COLOURS.map((t) => dusk(t, mixColor(t, c.terminal, 0.35))),
  };
}

// --- The arrival's airfield round the landing runway (the arrival kit's look.airfield) -------------
// The other runways (their bands, centreline dashes, edge lights), the aprons, the airfield's grass,
// the buildings (blocks: their walls, a lighter roof, terminals with a band of glass), the aircraft
// on their stands (poster silhouettes standing up, a white fuselage and a coloured tail) and the
// control tower, all from the kit (metres past the landing runway's threshold, metres to its left).
// The same drawing from the air (the approach's view, arrivalViewOf) and on the ground (the taxi
// view's): pt(a, l, h) gives a point h m up as seen from the eye ([right, ahead, up], m), proj puts
// it on the screen, near: nearer than this ahead is behind us.
export const AF_DASH = [30, 50]; // the centreline's dashes: 30 m long, every 50 m
// The buildings stand AF_RAISE times their height (poster style, as the hills are drawn taller): seen
// low across the airfield, life size they are thin slivers.
export const AF_RAISE = 1.7;
const [AF_WALLS, AF_GLASS, AF_ROOFS] = ['#E6E0D2', '#4A6282', '#BEB8AC'];
export const AF_LIGHT_EVERY = 60; // m between edge lights
export const AF_MARKS_FAR = 900; // m ahead (as drawn): beyond, no dashes, and every other edge light (lighter to draw: 1,500 until 9 Nov 2026)
export { AF_PLANE_PX, AIRCRAFT_M }; // (the aircraft on their stands: src/parked-aircraft.js)
export const TOWER_M = { height: 60, shaft: 6, cab: 16, cabHeight: 8 };
// The aircraft on their stands (src/parked-aircraft.js) in layers (PLANE_LAYERS and the fins, tails):
// in the taxi set, those standing in front of the arrival's terminal (inFront(a, l), from taxiPaths)
// in a layer of their own over it (out.fore), the others under it.
// The airfield's paths come in groups (AF_GROUPS): the few big shapes (its grass, the other runways'
// bands, the tower: 'base') are worked out every frame; the many small ones (the aprons, the dashes,
// the lights, the buildings, the aircraft) are drawn again only when their drawing, stretched and slid
// on the screen to follow them (a transform, cheap), would be AF_STEP px or more off somewhere in view
// (airfieldScheduler, from airfieldAnchors: points of each group seen as they are drawn). So nothing
// stands still against what moves (never a step over AF_STEP px), and far off, where things move
// together, the paths are rarely worked out. due: the groups to work out (null: all); the others'
// paths are left undefined (keep what is drawn, moved).
export const AF_GROUPS = { base: ['ground', 'mown', 'runways', 'tower', 'towerGlass'], aprons: ['aprons'], marks: ['marks'], lights: ['lights', 'blue', 'green'], buildings: ['walls', 'roofs', 'glass', 'nearWalls', 'nearRoofs', 'nearGlass'], planes: ['wingsBack', 'planes', 'wingsFront', 'windows', 'tails', 'fore'] };
// The taxiways' own lights at night (a kit's look.airfield.taxiLights, New York's stage 4: the runway on a lit
// island): blue edge lights either side of the `edge` taxiways (TAXI_HALF_M off their centre line, every
// AF_LIGHT_EVERY m) and green centre lights along the `centre` ones (every TAXI_CENTRE_EVERY m). Only from the
// air (the approach's drawing); faded out over the last few hundred feet (taxiLightsShown), where the taxi view's
// own lights take over.
export const TAXI_HALF_M = 12;
export const TAXI_CENTRE_EVERY = 60;
// The taxiways' lights as points [a, l, 0], each with its kind (blue or green) and its rank along its line (0
// every fourth light, 1 the others of every second, 2 the rest): worked out once per kit. Far off the higher
// ranks shrink away (taxiLightR), so the far lines stay chains of points, never a solid stroke, and no light pops.
export function taxiLightPoints(af) {
  const out = { points: [], green: [], rank: [] };
  const t = af?.taxiLights;
  if (!t) return out;
  const along = (line, every, offsets, green) => {
    let k = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const [[a1, l1], [a2, l2]] = [line[i], line[i + 1]];
      const len = Math.hypot(a2 - a1, l2 - l1);
      if (!(len > 0)) continue;
      const [ua, ul] = [(a2 - a1) / len, (l2 - l1) / len];
      for (let u = every / 2; u < len; u += every, k++) {
        for (const v of offsets) {
          out.points.push([a1 + ua * u - ul * v, l1 + ul * u + ua * v, 0]);
          out.green.push(green);
          out.rank.push(k % 4 === 0 ? 0 : k % 2 === 0 ? 1 : 2);
        }
      }
    }
  };
  for (const line of t.edge ?? []) along(line, AF_LIGHT_EVERY, [TAXI_HALF_M, -TAXI_HALF_M], false);
  for (const line of t.centre ?? []) along(line, TAXI_CENTRE_EVERY, [0], true);
  return out;
}
// A taxiway light's half-size on the glass (px) at depth d (the view's depth units), by its rank: small and dim
// points (smaller than the runways' edge lights), the ranks 2 then 1 shrinking to nothing over TAXI_THIN (a
// light is left out once under TAXI_R_MIN: a speck that small shows nothing).
export const TAXI_THIN = [[Infinity, Infinity], [1100, 1900], [450, 850]];
export const TAXI_R_MIN = 0.12;
export const taxiLightR = (d, rank) => {
  const [from, to] = TAXI_THIN[rank];
  const k = rank ? smooth((to - d) / (to - from)) : 1;
  return Math.min(1.3, Math.max(0.6, (0.05 * K * TO_U) / d)) * k;
};
// How much the taxiways' lights show from the approach: with the dark (townsOn), dim far off (never brighter than
// the city round them: TAXI_DIM at 7 NM and beyond, TAXI_FULL from 3 NM in), and out between TAXI_LIGHTS_FT above
// the field (eyeRatio's height) on the short final. nm: the distance to the threshold.
export const TAXI_LIGHTS_FT = [120, 320];
export const TAXI_DIM = 0.6;
export const TAXI_FULL = 0.85;
export const taxiLightsShown = (daylight, eye, nm = 0) => Math.round(townsOn(daylight) * smooth(((eye - 1) * (EYE_FT / HEIGHT_SQUASH) - TAXI_LIGHTS_FT[0]) / (TAXI_LIGHTS_FT[1] - TAXI_LIGHTS_FT[0]))
  * (TAXI_DIM + (TAXI_FULL - TAXI_DIM) * smooth((7 - nm) / 4)) * 50) / 50;
export const AF_STEP = 1; // px: 20 px a second or slower moves a pixel in three frames at 60 Hz
// sunk: the buildings the gate's own terminal stands for, going down as it comes in, and those not there on the last
// stretch (gone: null before it) (buildingsAtTheStand, buildingsOnTheApron).
const buildingHeight = (b, i, sunk) => (sunk?.gone?.has(i) ? 0 : AF_RAISE * b.h * (sunk?.which?.has(i) ? 1 - sunk.by : 1));
// A hangar's sliding door, on each side of it: how high (of its height) and how far in from the side's ends (of its
// width), in the roofs' colour, so it reads as a hangar and not a plain block where the pavement ends.
export const DOOR_UP = 0.72;
export const DOOR_IN = 0.16;
// What of a building is drawn: what is more than `near` ahead of us, and within two widths of the view's middle (well off
// the glass and the side window), as true perspective cuts it. So one we pass slides off the edge; dropped whole as its
// first corner passed us, it went out in sight, as Orly's halls did beside the taxiway (25 Dec 2026). (Each cut, a point
// of the eye space in: above 0 is kept. The two sides are asked only of points ahead of us.)
const seenCuts = (proj, near) => [(q) => q[1] - near, (q) => (proj(q)[0] - CX + 2 * W) * q[1], (q) => (CX + 2 * W - proj(q)[0]) * q[1]];
// The part of a side from q to r so cut, as [from, to] along it. None of it: from >= to.
function seenPart(q, r, cuts) {
  let [from, to] = [0, 1];
  for (const f of cuts) {
    const at = (u) => (u === 0 ? q : u === 1 ? r : [q[0] + (r[0] - q[0]) * u, q[1] + (r[1] - q[1]) * u, q[2]]);
    const [a, b] = [f(at(from)), f(at(to))];
    if (a <= 0 && b <= 0) return [1, 0];
    if (a * b >= 0) continue;
    const u = from + ((to - from) * a) / (a - b);
    if (a < 0) from = u; else to = u;
  }
  return [from, to];
}
export function airfieldPaths(af, pt, proj, near, scale = 1, eyeH = EYE_M, due = null, inFront = null, sunk = null) {
  const want = (g) => !due || due.has(g);
  const out = { ground: '', mown: '', aprons: '', runways: '', marks: '', lights: '', blue: '', green: '', walls: '', roofs: '', glass: '', nearWalls: '', nearRoofs: '', nearGlass: '', ...emptyPlanes(), fore: inFront ? emptyPlanes() : null, tower: '', towerGlass: '' };
  if (!af) return out;
  if (due) for (const [g, keys] of Object.entries(AF_GROUPS)) if (!due.has(g)) for (const k of keys) out[k] = undefined;
  const xy = (q) => xyText(proj(q));
  const poly = (list, h = 0) => {
    const c = clipBy(list.map(([a, l]) => pt(a, l, h)), (q) => q[1] - near);
    return c.length < 3 ? '' : `M${c.map(xy).join('L')}Z`;
  };
  if (want('base') && af.ground.length) out.ground = poly(af.ground);
  // (The mown strips, af.mown, a shade lighter on the grass: none on most airfields.)
  if (want('base') && af.mown?.length) out.mown = af.mown.map((o) => poly(o)).join('');
  if (want('aprons')) out.aprons = af.aprons.map((o) => poly(o)).join('');
  const lightR = (d) => Math.max(0.8 / scale, (0.1 * K * TO_U) / d);
  // (Only what is in view, and only what is big enough to see: the cost is in the paths' size.)
  const seenX = (x) => x > SEEN_FROM - 40 && x < SEEN_TO + 40;
  const marks = [];
  const lights = [];
  for (const [, a1, l1, a2, l2, w] of af.runways) {
    const len = Math.hypot(a2 - a1, l2 - l1);
    const [ua, ul] = [(a2 - a1) / len, (l2 - l1) / len];
    const at = (u, v) => [a1 + ua * u - ul * v, l1 + ul * u + ua * v]; // u m along it, v m to its left
    if (want('base')) out.runways += poly([at(0, w / 2), at(0, -w / 2), at(len, -w / 2), at(len, w / 2)]);
    for (let u = AF_DASH[1] / 2; want('marks') && u + AF_DASH[0] < len; u += AF_DASH[1]) {
      const q = pt(...at(u, 0), 0);
      if (q[1] < near || q[1] > AF_MARKS_FAR || !seenX(proj(q)[0])) continue;
      marks.push(poly([at(u, 0.45), at(u, -0.45), at(u + AF_DASH[0], -0.45), at(u + AF_DASH[0], 0.45)]));
    }
    for (let u = AF_LIGHT_EVERY / 2; want('lights') && u < len; u += AF_LIGHT_EVERY) {
      for (const v of [w / 2 + 1, -w / 2 - 1]) {
        const q = pt(...at(u, v), 0);
        if (q[1] < Math.max(near, 0.3 * TO_U)) continue;
        // (Far off, every other light: they run together into a line there anyway.)
        if (q[1] > AF_MARKS_FAR && Math.round(u / AF_LIGHT_EVERY) % 2) continue;
        const [x, y] = proj(q);
        if (!seenX(x)) continue;
        // (A small one is a square: it reads as the same speck, a shorter path to draw.)
        const r = lightR(q[1]);
        lights.push(r < 1.5 ? `M${R(x - r)} ${R(y - r)}h${R(2 * r)}v${R(2 * r)}h${R(-2 * r)}Z` : dot(x, y, r));
      }
    }
  }
  if (want('marks')) out.marks = marks.join('');
  if (want('lights')) out.lights = lights.join('');
  // The taxiways' lights (the kit's taxiLights), as the runways' edge lights are drawn: small ones a square.
  if (want('lights') && af.taxiLights) {
    const plan = anchorPlan(af);
    const lit = [[], []];
    plan.taxi.forEach(([a, l, h], i) => {
      const q = pt(a, l, h);
      if (q[1] < Math.max(near, 0.3 * TO_U)) return;
      const r = taxiLightR(q[1], plan.taxiRank[i]);
      if (r < TAXI_R_MIN) return;
      const [x, y] = proj(q);
      if (!seenX(x)) return;
      lit[plan.taxiGreen[i] ? 1 : 0].push(`M${R(x - r)} ${R(y - r)}h${R(2 * r)}v${R(2 * r)}h${R(-2 * r)}Z`);
    });
    [out.blue, out.green] = lit.map((list) => list.join(''));
  }
  // The buildings, far first: their outline raised to their height, each side we see a wall (terminals
  // a band of glass along it), the roof over them when we are above it. (Only what is in view of each: seenCuts.)
  const blocks = !want('buildings') ? [] : af.buildings.map((b, i) => {
    const base = b.outline.map(([a, l]) => pt(a, l, 0));
    return { b, h: buildingHeight(b, i, sunk), keys: sunk?.near?.has(i) ? ['nearWalls', 'nearRoofs', 'nearGlass'] : ['walls', 'roofs', 'glass'], base, d: base.reduce((sum, q) => sum + q[1], 0) / base.length };
  }).filter((x) => x.h > 0 && x.base.some((q) => q[1] > near)).sort((x, y) => y.d - x.d);
  const cuts = seenCuts(proj, near);
  for (const { b, h, keys: [walls, roofs, glass], base } of blocks) {
    // (The outline's turn as seen from above, eye space: a side faces us when we are on its outer side.)
    const turn = Math.sign(base.reduce((sum, q, i) => { const r = base[(i + 1) % base.length]; return sum + q[0] * r[1] - r[0] * q[1]; }, 0));
    // (inset: how far in from the side's two ends, as a part of it.)
    const faces = (h0, h1, inset = 0) => b.outline.map(([a0, l0], i) => {
      const [q, r] = [base[i], base[(i + 1) % base.length]];
      if (turn * ((r[0] - q[0]) * q[1] - (r[1] - q[1]) * q[0]) <= 0) return '';
      const [a1, l1] = b.outline[(i + 1) % b.outline.length];
      const part = seenPart(q, r, cuts);
      const [from, to] = [Math.max(inset, part[0]), Math.min(1 - inset, part[1])];
      if (from >= to) return '';
      const [a, l] = [a0 + (a1 - a0) * from, l0 + (l1 - l0) * from];
      const [a2, l2] = [a0 + (a1 - a0) * to, l0 + (l1 - l0) * to];
      return `M${xy(pt(a, l, h0))}L${xy(pt(a2, l2, h0))}L${xy(pt(a2, l2, h1))}L${xy(pt(a, l, h1))}Z`;
    }).join('');
    out[walls] += faces(0, h);
    if (b.kind === 'terminal') out[glass] += faces(0.35 * h, 0.65 * h);
    else out[roofs] += faces(0, DOOR_UP * h, DOOR_IN);
    if (eyeH > h) {
      const top = cuts.reduce((list, f) => clipBy(list, f), b.outline.map(([a, l]) => pt(a, l, h)));
      if (top.length > 2) out[roofs] += `M${top.map(xy).join('L')}Z`;
    }
  }
  // The aircraft on their stands, far first, each as seen from here (a speck smaller than
  // AF_PLANE_PX is left to the aprons), the few nearest in detail.
  if (want('planes')) planePaths(planePlan(af, pt, proj, near, PLANES_SEEN), pt, proj, out, out.fore, inFront);
  // The control tower: a shaft and a glazed cab on top, standing up from its point.
  if (want('base') && af.tower) {
    const q = pt(af.tower[0], af.tower[1], 0);
    if (q[1] > near) {
      const k = TAXI_F / q[1];
      const [x, y] = proj(q);
      const t = TOWER_M;
      const top = y - t.height * k;
      out.tower = `M${R(x - (t.shaft / 2) * k)} ${R(y)}V${R(top + t.cabHeight * k)}H${R(x + (t.shaft / 2) * k)}V${R(y)}Z`
        + `M${R(x - (t.cab / 2) * k)} ${R(top + t.cabHeight * k)}H${R(x + (t.cab / 2) * k)}L${R(x + (t.cab / 2 + 1) * k)} ${R(top)}H${R(x - (t.cab / 2 + 1) * k)}Z`;
      out.towerGlass = `M${R(x - (t.cab / 2 + 0.5) * k)} ${R(top + 2 * k)}H${R(x + (t.cab / 2 + 0.5) * k)}V${R(top + 5.5 * k)}H${R(x - (t.cab / 2 + 0.5) * k)}Z`;
    }
  }
  return out;
}
// The points that say where each group of the airfield is on the screen (airfieldPaths' due): the
// aprons' corners (and where their sides meet `near`, as drawn), the dashes' ends, the edge lights, the
// buildings' corners at the foot and at the top, each stand's foot, fin top and wing tip side; for
// each group [x, y] pairs in a fixed order (NaN for one behind us), so two frames compare point by
// point. (The kit's points are listed once per kit: anchorPlan.)
const anchorPlans = new WeakMap();
function anchorPlan(af) {
  let plan = anchorPlans.get(af);
  if (plan) return plan;
  const marks = [];
  const lights = [];
  const lightOdd = [];
  for (const [, a1, l1, a2, l2, w] of af.runways) {
    const len = Math.hypot(a2 - a1, l2 - l1);
    const [ua, ul] = [(a2 - a1) / len, (l2 - l1) / len];
    const at = (u, v, h = 0) => [a1 + ua * u - ul * v, l1 + ul * u + ua * v, h];
    for (let u = AF_DASH[1] / 2; u + AF_DASH[0] < len; u += AF_DASH[1]) marks.push(at(u, 0), at(u + AF_DASH[0], 0));
    for (let u = AF_LIGHT_EVERY / 2; u < len; u += AF_LIGHT_EVERY) for (const v of [w / 2 + 1, -w / 2 - 1]) { lights.push(at(u, v)); lightOdd.push(Math.round(u / AF_LIGHT_EVERY) % 2 === 1); }
  }
  // (How many numbers the buildings' points take, buildingAnchors: each corner's foot and top, and those of the two cuts of
  // the side after it; a hangar's door's two feet too.)
  const buildings = af.buildings.reduce((n, b) => n + b.outline.length * (b.kind === 'terminal' ? 12 : 16), 0);
  const taxi = taxiLightPoints(af);
  plan = { aprons: af.aprons, marks, lights, lightOdd, buildings, taxi: taxi.points, taxiGreen: taxi.green, taxiRank: taxi.rank };
  anchorPlans.set(af, plan);
  return plan;
}
// (The anchors' arrays are the kit's own, filled again each time: no new arrays a frame. A scheduler
// keeps a copy of what it drew.)
function anchorBuffer(plan, key, n) {
  plan.buffers ??= {};
  let b = plan.buffers[key];
  if (!b || b.length !== n) b = plan.buffers[key] = new Float64Array(n);
  return b.fill(NaN);
}
export function airfieldAnchors(af, pt, proj, near, eyeH = EYE_M, scale = 1, inFront = null, sunk = null) {
  const plan = anchorPlan(af);
  // (A point drawn only when `shown` says so (as airfieldPaths leaves out what is out of view, too far
  // or too small): NaN when not, so it coming into the drawing redraws its group at once.)
  const project = (list, shown = null, per = 1) => {
    const out = anchorBuffer(plan, 'p' + list.length, list.length * 2);
    for (let i = 0; i < list.length; i += per) {
      const q0 = pt(...list[i]);
      if (!(q0[1] > near) || (shown && !shown(q0, i / per))) continue;
      for (let j = i; j < i + per; j++) {
        const q = j === i ? q0 : pt(...list[j]);
        if (q[1] > near) [out[2 * j], out[2 * j + 1]] = proj(q);
      }
    }
    return out;
  };
  const seenX = (q) => { const x = proj(q)[0]; return x > SEEN_FROM - 40 && x < SEEN_TO + 40; };
  // (The aprons: each corner, and the point where the side after it crosses `near`, if it does.)
  const corners = plan.aprons.reduce((n, o) => n + o.length, 0);
  const aprons = anchorBuffer(plan, 'aprons', corners * 4);
  let k = 0;
  for (const o of plan.aprons) {
    const qs = o.map(([a, l]) => pt(a, l, 0));
    qs.forEach((q, i) => {
      const r = qs[(i + 1) % qs.length];
      if (q[1] > near) [aprons[k], aprons[k + 1]] = proj(q);
      if ((q[1] - near) * (r[1] - near) < 0) {
        const u = (near - q[1]) / (r[1] - q[1]);
        [aprons[k + 2], aprons[k + 3]] = proj(q.map((v, j) => v + (r[j] - v) * u));
      }
      k += 4;
    });
  }
  return {
    aprons,
    marks: project(plan.marks, (q) => q[1] <= AF_MARKS_FAR && seenX(q), 2),
    lights: lightAnchors(plan, pt, proj, near, scale, seenX),
    buildings: buildingAnchors(af, pt, proj, near, eyeH, sunk),
    planes: planeAnchors(af, pt, proj, near, inFront),
  };
}
// (Each aircraft drawn, as airfieldPaths draws it: its nose, tail, wing tips and roots, fin top, and
// up close an engine; which layers it is in, in .sig: src/parked-aircraft.js planeAnchorPoints.)
const PLANES_SEEN = [SEEN_FROM - 40, SEEN_TO + 40];
function planeAnchors(af, pt, proj, near, inFront) {
  const out = anchorBuffer(anchorPlan(af), 'planes', af.stands.length * PLANE_ANCHORS * 2);
  return planeAnchorPoints(planePlan(af, pt, proj, near, PLANES_SEEN), pt, proj, out, inFront);
}
// (Each edge light drawn: two corners of its box, as it grows as we close in: lightR's size.)
function lightAnchors(plan, pt, proj, near, scale, seenX) {
  const n = plan.lights.length;
  const out = anchorBuffer(plan, 'lights', (n + plan.taxi.length) * 4);
  plan.lights.forEach(([a, l, h], i) => {
    const q = pt(a, l, h);
    if (!(q[1] > near) || q[1] < 0.3 * TO_U || (q[1] > AF_MARKS_FAR && plan.lightOdd[i]) || !seenX(q)) return;
    const [x, y] = proj(q);
    const r = Math.max(0.8 / scale, (0.1 * K * TO_U) / q[1]);
    out.set([x - r, y - r, x + r, y + r], 4 * i);
  });
  // (The taxiways' lights, as airfieldPaths draws them: each shrinking by its rank.)
  plan.taxi.forEach(([a, l, h], i) => {
    const q = pt(a, l, h);
    if (!(q[1] > near) || q[1] < 0.3 * TO_U || !seenX(q)) return;
    const r = taxiLightR(q[1], plan.taxiRank[i]);
    if (r < TAXI_R_MIN) return;
    const [x, y] = proj(q);
    out.set([x - r, y - r, x + r, y + r], 4 * (n + i));
  });
  return out;
}
// (A building's corners at the foot and the top, and the points where its sides are cut, as airfieldPaths draws them.)
// (Its sides seen, cut or whole, and its roof seen, as airfieldPaths decides them, in .sig: a side turning to face
// us, or a roof going out of sight as we come down, means drawing it again; and so does its going over the gate's
// terminal, `n`.)
function buildingAnchors(af, pt, proj, near, eyeH, sunk) {
  const out = anchorBuffer(anchorPlan(af), 'buildings', anchorPlan(af).buildings);
  const cuts = seenCuts(proj, near);
  let sig = '';
  let k = 0;
  for (const [i, b] of af.buildings.entries()) {
    const n = b.outline.length;
    const per = b.kind === 'terminal' ? 12 : 16;
    const h = buildingHeight(b, i, sunk);
    const base = b.outline.map(([a, l]) => pt(a, l, 0));
    if (!(h > 0) || !base.some((q) => q[1] > near)) { sig += '-|'; k += per * n; continue; }
    const turn = Math.sign(base.reduce((sum, q, j) => { const r = base[(j + 1) % n]; return sum + q[0] * r[1] - r[0] * q[1]; }, 0));
    b.outline.forEach(([a, l], j) => {
      const [a1, l1] = b.outline[(j + 1) % n];
      const [q, r] = [base[j], base[(j + 1) % n]];
      const [from, to] = seenPart(q, r, cuts);
      const facing = turn * ((r[0] - q[0]) * q[1] - (r[1] - q[1]) * q[0]) > 0;
      sig += from >= to ? '.' : (facing ? 1 : 0) + (from > 0 ? 2 : 0) + (to < 1 ? 4 : 0);
      // (A point of this side, `u` along it, `up` high.)
      const put = (u, up, slot) => { [out[k + slot], out[k + slot + 1]] = proj(pt(a + (a1 - a) * u, l + (l1 - l) * u, up)); };
      if (from < to) {
        if (from === 0) { put(0, 0, 0); put(0, h, 2); }
        if (facing || eyeH > h) {
          if (from > 0) { put(from, 0, 4); put(from, h, 6); }
          if (to < 1) { put(to, 0, 8); put(to, h, 10); }
        }
        // (The two ends of the door on this side: its corners may be off the glass with the door on it.)
        const [d0, d1] = [Math.max(DOOR_IN, from), Math.min(1 - DOOR_IN, to)];
        if (b.kind !== 'terminal' && d0 < d1) { put(d0, 0, 12); put(d1, 0, 14); }
      }
      k += per;
    });
    sig += `${eyeH > h ? 'r' : ''}${sunk?.near?.has(i) ? 'n' : ''}|`;
  }
  out.sig = sig;
  return out;
}
// How much of a point's slip can show on the glass (the windscreen and the side window, x SEEN_FROM to
// SEEN_TO; y from the full view's top to its bottom, the cockpit's own glass, 0 to VIEW_BOTTOM, inside
// it): all of it in view. Out of view, only along the group's edges that run from it into view, and an
// edge's slip goes evenly from one end's to the other's, so it shows at most the share of the way from
// its other end that the view's edge is: largest when that other end is the group's furthest point
// the other way (box: [x0, y0, x1, y1] over its points). None when the whole group lies beyond that
// side of the view. (So the slip seen where such an edge enters the view is at most its in-view end's
// plus this share of the far end's: up to twice off, two pixels at AF_STEP.) (An apron we stand on:
// its far edge on the horizon in view, its near side under the glareshield, far below, whose slip
// shows where the apron's sides meet the glareshield. Its corners there move fast as we roll; left
// out, the apron drawn was slid along with the horizon while it really swept down past us, 98 px out
// by the time it was drawn again, a snap.)
const GLASS_TOP = Math.min(0, FULL_VIEW.bottom - FULL_VIEW.height);
const GLASS_BOTTOM = Math.max(VIEW_BOTTOM, FULL_VIEW.bottom);
const share = (w, far, edge, out) => Math.min(w, (far - edge) * (out - edge) >= 0 ? 0 : (edge - far) / (out - far));
function glassShare(x, y, box) {
  let w = 1;
  if (y > GLASS_BOTTOM) w = share(w, box[1], GLASS_BOTTOM, y);
  if (y < GLASS_TOP) w = share(w, box[3], GLASS_TOP, y);
  if (x > SEEN_TO) w = share(w, box[0], SEEN_TO, x);
  if (x < SEEN_FROM) w = share(w, box[2], SEEN_FROM, x);
  return w;
}
// How a group drawn at `was` is best moved to `now` by stretching and sliding its drawing on the
// screen (x' = a x + b, y' = c y + d), and how far that still leaves any of it on the glass (px):
// [a, b, c, d, off]. Least squares over its points, each weighed by how much of its slip can show
// (glassShare, in either frame), and drawn towards no stretch by FIT_SPREAD: points bunched within
// FIT_SPREAD px along an axis say little of its stretch there and mostly slide it, smoothly, never a
// switch from one way to the other. off: the largest slip left, each point's times its share; Infinity
// when a point that could show came to be drawn or stopped being drawn.
const IDENTITY = [1, 0, 1, 0];
export const FIT_SPREAD = 4; // px
// (Kept from call to call: it runs for every group every frame.)
const FIT_BOX = [0, 0, 0, 0];
let fitShares = new Float64Array(64);
export function anchorsFit(was, now) {
  if (!was || was.length !== now.length) return [...IDENTITY, Infinity];
  const box = FIT_BOX;
  box[0] = box[1] = Infinity;
  box[2] = box[3] = -Infinity;
  for (const list of [was, now]) {
    for (let i = 0; i < list.length; i += 2) {
      const [x, y] = [list[i], list[i + 1]];
      if (!Number.isFinite(x)) continue;
      if (x < box[0]) box[0] = x;
      if (y < box[1]) box[1] = y;
      if (x > box[2]) box[2] = x;
      if (y > box[3]) box[3] = y;
    }
  }
  if (fitShares.length < now.length / 2) fitShares = new Float64Array(now.length);
  const shares = fitShares.fill(0, 0, now.length / 2);
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, su = 0, sv = 0, sxu = 0, syv = 0;
  for (let i = 0; i < now.length; i += 2) {
    const [x, y, u, v] = [was[i], was[i + 1], now[i], now[i + 1]];
    const w = Math.max(Number.isFinite(x) ? glassShare(x, y, box) : 0, Number.isFinite(u) ? glassShare(u, v, box) : 0);
    if (!(w > 0)) continue;
    if (Number.isFinite(x) !== Number.isFinite(u)) return [...IDENTITY, Infinity];
    shares[i / 2] = w;
    n += w; sx += w * x; sy += w * y; sxx += w * x * x; syy += w * y * y; su += w * u; sv += w * v; sxu += w * x * u; syv += w * y * v;
  }
  if (!n) return [...IDENTITY, 0];
  const pull = n * FIT_SPREAD * FIT_SPREAD;
  const line = (s0, s00, s1, s01) => {
    const vr = s00 - (s0 * s0) / n;
    const a = (s01 - (s0 * s1) / n + pull) / (Math.max(0, vr) + pull);
    return [a, (s1 - a * s0) / n];
  };
  const [a, b] = line(sx, sxx, su, sxu);
  const [c, d] = line(sy, syy, sv, syv);
  let off = 0;
  for (let i = 0; i < now.length; i += 2) {
    const w = shares[i / 2];
    if (!w) continue;
    const [x, y, u, v] = [was[i], was[i + 1], now[i], now[i + 1]];
    off = Math.max(off, w * Math.abs(a * x + b - u), w * Math.abs(c * y + d - v));
  }
  return [a, b, c, d, off];
}
// Which groups to draw this frame (airfieldPaths' due), for one set: base every frame, the others
// when their drawing, stretched and slid to follow their points (moves: [a, b, c, d] a group, as
// anchorsFit), would be AF_STEP px or more off somewhere in view. pick(anchors) chooses, remembers
// what it draws and leaves the moves of the others in .moves; reset() when the set stops drawing the
// airfield (next time: all of it).
export function airfieldScheduler(step = AF_STEP) {
  let drawn = {};
  const scheduler = {
    moves: {},
    pick(anchors) {
      const due = new Set(['base']);
      scheduler.moves = {};
      for (const [g, now] of Object.entries(anchors)) {
        const [a, b, c, d, off] = anchorsFit(drawn[g], now);
        if (off >= step || now.sig !== drawn[g]?.sig) {
          due.add(g);
          if (drawn[g]?.length !== now.length) drawn[g] = new Float64Array(now.length);
          drawn[g].set(now);
          drawn[g].sig = now.sig;
        } else scheduler.moves[g] = [a, b, c, d];
      }
      return due;
    },
    reset() { drawn = {}; scheduler.moves = {}; },
  };
  return scheduler;
}
// A group's move as an SVG transform ('' for none).
export const moveTransform = (m) => (m ? `matrix(${m[0].toFixed(4)} 0 0 ${m[2].toFixed(4)} ${(Math.round(m[1] * 4) / 4).toFixed(2)} ${(Math.round(m[3] * 4) / 4).toFixed(2)})` : '');
// The approach's view of the arrival's ground (the kit's frame): from thresholdZ runway units out
// (APPROACH_UNITS a NM), its distances drawn TO_U / M_APP of life size, the eye EYE_M x eyeRatio up,
// as approachPaths draws the landing runway (the same points on the screen).
export const M_APP = 1852 / APPROACH_UNITS;
export const arrivalViewOf = (p) => groundView({ ea: -(p.thresholdZ ?? 0) * M_APP, el: 0, h: EYE_M * (p.eyeRatio ?? 1), s: TO_U / M_APP, turn: 0, xShift: 0, lift: 0 });
// The airfield as the given picture draws it (the tests compare the two where one takes over from the
// other): the approach set's from the air ('approach', its paths moved by the arrival's pan as the set
// is), or the taxi set's ('taxi'). af: the arrival kit's airfield.
// pick: a scheduler's (airfieldScheduler), to draw only the groups due (as the windscreen does).
export function airfieldDrawn(p, af, drawer = p.landingDrawer ? 'taxi' : 'approach', pick = null) {
  if (drawer === 'taxi') return taxiPaths({ ...p, airfieldPick: pick }).airfield;
  const V = groundView({ ea: -(p.thresholdZ ?? 0) * M_APP, el: 0, h: EYE_M * (p.eyeRatio ?? 1), s: TO_U / M_APP, turn: 0, xShift: p.arrivalShift ?? 0, lift: 0 });
  // (The stands in the way of the taxi in empty, as the windscreen draws them: parkedClear.)
  const field = af && p.arrivalField?.stands === af.stands ? p.arrivalField : af;
  return arrivalAirfield(field, viewPt(V), viewProj(V, p.mapDrop), V.near, 1, V.h, pick);
}
// The line the taxi in follows across the arrival kit's airfield ([a, l] m every 2 m: from where we
// turn off the runway, startM m past its threshold (the exit's by default), to the stop mark), as the
// taxi view places the airfield along it (taxiParams' arrivalFrame: from offRunway, life size).
export function taxiInPath(kit, route, turnM = 40, startM = kit?.exitM) {
  if (!route?.length || !Number.isFinite(startM)) return [];
  const end = taxiLength(route) + (kit.dockM ?? 0);
  const out = [];
  for (let m = 0; m <= end + 1e-6; m += 2) { const q = taxiPlace(route, m, turnM); out.push([startM + q.y, -q.x]); }
  return out;
}
// Where the taxi in can start on the landing runway (m past its threshold): we turn off at the exit
// (src/systems.js waits until within half a metre of it), or wherever we are once past it (touched
// down beyond it, or a jump), as far as the runway's end. Every TURN_OFF_STEP m of that.
const TURN_OFF_STEP = 10;
export function turnOffPoints(kit) {
  if (!Number.isFinite(kit?.exitM)) return [];
  const last = Math.max(kit.exitM, Number(kit.length) || 0);
  const out = [kit.exitM - 0.5];
  for (let a = kit.exitM; a < last; a += TURN_OFF_STEP) out.push(a);
  out.push(last);
  return out;
}
// The arrival kit's airfield with the stands in the way of the taxi in left empty (its vacant set,
// src/parked-aircraft.js standsInTheWay): no aircraft is parked across our path, nor on our own stand,
// wherever we turn off the runway (turnOffPoints: the same stands from the air, on the roll and on
// the route, so none comes or goes as we turn off). Worked out once per kit and route.
const clearedFields = new WeakMap();
export function parkedClear(kit, route, turnM = 40) {
  const af = kit?.airfield;
  if (!af || !route) return af ?? null;
  let byRoute = clearedFields.get(af);
  if (!byRoute) clearedFields.set(af, (byRoute = new Map()));
  const key = `${turnM}`;
  let byTurn = byRoute.get(route);
  if (!byTurn) byRoute.set(route, (byTurn = {}));
  if (!byTurn[key]) {
    const vacant = new Set();
    // (The same line slid along the runway: worked out once.)
    const base = taxiInPath(kit, route, turnM, 0);
    for (const startM of turnOffPoints(kit)) for (const i of standsInTheWay(af, base.map(([a, l]) => [startM + a, l]))) vacant.add(i);
    byTurn[key] = vacant.size ? Object.freeze({ ...af, vacant }) : af;
  }
  return byTurn[key];
}
// The buildings of the arrival's airfield that the gate's own terminal (the kit's look.buildings, standPaths) stands
// for: their numbers in af.buildings. The same terminal is on the airfield's map, seen from the air and on the roll;
// drawn at the gate too it stood behind, over or in front of the gate's own, a second building not matching it (a
// wedge at Keflavík, cream blocks over and under St Maarten's: the blind critics, 24 Dec 2026). A building is one of
// them when half its width or more lies across the terminal's front, from the stand to STAND_IN_M behind that front.
// Worked out once per kit and route, for the turn off at the exit. taxiPaths lowers them to the ground as the gate's
// terminal comes in (taxiRouteSeen), so neither pops.
export const STAND_IN_M = 60;
export const buildingsAtTheStand = (kit, route, turnM = 40) => atTheGate(kit, route, turnM)?.which ?? null;
// And the other buildings that stand, all or part of them, on the stand's own apron, this side of that front (Orly 3, and
// Orly 1 and 2, whose piers come past our stand): the gate's terminal is painted over the airfield, so they came out over
// its roof, cut in a straight line above the docking board, and under its foot, a cream slab on the ground (25 Dec
// 2026). Beside the taxiway on the way in they stay; from the last turn to the stand they are not there
// (taxiPaths): we have passed them by then, off the glass and the side window, so none goes out in sight. (Where there are
// such, every building this side of that front is painted over the gate's terminal, `near`: from the taxiway beside them
// it stands behind them.)
export const buildingsOnTheApron = (kit, route, turnM = 40) => atTheGate(kit, route, turnM)?.before ?? null;
const atGates = new WeakMap();
function atTheGate(kit, route, turnM) {
  const af = kit?.airfield;
  const front = kit?.buildings?.find((b) => b[0] === 'walls');
  if (!af || !front || !route?.length || !Number.isFinite(kit.exitM)) return null;
  let byRoute = atGates.get(kit);
  if (!byRoute) atGates.set(kit, (byRoute = new Map()));
  const made = byRoute.get(route);
  if (made?.turnM === turnM) return made;
  const total = taxiLength(route);
  const end = taxiPlace(route, total, turnM);
  const r = rad(end.heading);
  const [, lo, hi, ahead] = front;
  // (The last stretch: from the last turn, `lastM` m along the route.)
  const lastM = taxiLegs(route, turnM).findLast((L) => L.sign)?.from ?? 0;
  const [which, before, near] = [new Set(), new Set(), new Set()];
  af.buildings.forEach((b, i) => {
    const pts = b.outline.map(([a, l]) => [-l - end.x, a - kit.exitM - end.y]);
    const right = pts.map(([x, y]) => x * Math.cos(r) - y * Math.sin(r));
    const ups = pts.map(([x, y]) => x * Math.sin(r) + y * Math.cos(r));
    const [forward, back] = [Math.min(...ups), Math.max(...ups)];
    const [from, to] = [Math.min(...right), Math.max(...right)];
    const across = Math.min(hi, to) - Math.max(lo, from);
    if (forward > 0 && forward < ahead + STAND_IN_M && across >= (to - from) / 2) which.add(i);
    else if (forward < ahead && back > lastM - total && across > 0) before.add(i);
    if (forward < ahead) near.add(i);
  });
  if (!before.size) near.clear();
  const now = { turnM, which, before, near, lastM };
  byRoute.set(route, now);
  return now;
}
// An airfield's buildings' outlines (null: none), listed once.
const outlines = new WeakMap();
const outlinesOf = (af) => {
  if (!af?.buildings?.length) return null;
  if (!outlines.has(af)) outlines.set(af, af.buildings.map((b) => b.outline));
  return outlines.get(af);
};
// The airfield's paths, all of them or (pick: a scheduler's) only the groups due.
// (With a scheduler, out.moves: each kept group's move, AF_GROUPS' keys.) inFront: airfieldPaths'.
// sunk: the buildings going down as the gate's own terminal comes in, { which, by, gone } (buildingHeight); near: those
// painted over that terminal (buildingsOnTheApron).
export function arrivalAirfield(af, pt, proj, near, scale, eyeH, pick = null, inFront = null, sunk = null) {
  if (!pick || !af) return airfieldPaths(af, pt, proj, near, scale, eyeH, null, inFront, sunk);
  const out = airfieldPaths(af, pt, proj, near, scale, eyeH, pick.pick(airfieldAnchors(af, pt, proj, near, eyeH, scale, inFront, sunk)), inFront, sunk);
  out.moves = pick.moves;
  return out;
}
// A ground view's point with a height ([right, ahead, up]) and where it is on the screen.
const viewPt = (V) => (a, l, h = 0) => [...V.at(a, l), h];
// (drop: over an island's map, the ground eased down onto the sea's dipped horizon as the map is: approachGeometry.)
const viewProj = (V, drop = 0) => ([x, d, h = 0]) => {
  const [sx, sy] = V.xy([x, d]);
  return [sx, (drop > 0 ? HORIZON + Math.hypot(sy - HORIZON, drop) : sy) - (TAXI_F * h) / d];
};

// The taxi view in perspective (see TAXI_F): ground polygons are clipped TAXI_NEAR m ahead, then
// projected. Points are [lateral m, ahead m, height m] from the eye.
const clipNear = (pts) => {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const [ina, inb] = [a[1] >= TAXI_NEAR, b[1] >= TAXI_NEAR];
    if (ina) out.push(a);
    if (ina !== inb) {
      const u = (TAXI_NEAR - a[1]) / (b[1] - a[1]);
      out.push(a.map((v, k) => v + (b[k] - v) * u));
    }
  }
  return out;
};
// (By index, not taken apart by name: some thousands of points a frame go through here.)
const taxiProject = (q) => [CX + (TAXI_F * q[0]) / q[1], HORIZON + (TAXI_F * (EYE_M - (q[2] ?? 0))) / q[1]];
const polyPath = (pts) => {
  const c = clipNear(pts);
  if (c.length < 3) return '';
  return `M${c.map((q) => xyText(taxiProject(q))).join('L')}Z`;
};
// Sample distances along the route from m: close together near us, further apart far off, plus
// the turns' arcs (so they curve smoothly however far away).
function taxiSamples(legs, m, from, to) {
  const list = [];
  for (let d = from - m; m + d <= to; d += Math.max(3, Math.abs(d) * 0.12)) list.push(m + d);
  list.push(to);
  for (const L of legs) {
    if (!L.sign) continue;
    for (let k = 0; k <= 8; k++) {
      const at = L.from + (L.turnM * k) / 8;
      if (at > from && at < to) list.push(at);
    }
  }
  return [...new Set(list.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);
}

// A ground point beside a pose (lat m to its right, ahead m in front), seen from the taxi view's eye: (pose, lat, ahead, h).
function seenFrom(eye) {
  const hr = rad(eye.heading);
  const [sh, chd] = [Math.sin(hr), Math.cos(hr)];
  const [ex, ey] = [eye.x, eye.y];
  return (pose, lat, ahead = 0, h = 0) => {
    const r = (pose.heading * Math.PI) / 180;
    const x = pose.x + lat * Math.cos(r) + ahead * Math.sin(r) - ex;
    const y = pose.y - lat * Math.sin(r) + ahead * Math.cos(r) - ey;
    return [x * chd - y * sh, x * sh + y * chd, h];
  };
}
// p.routeOff: the route's own things (its taxiway, centreline, lights, ground paint, signs, buildings, docking board) are
// not shown, and so not worked out: left empty.
export function taxiPaths(p) {
  const route = p.taxiRoute;
  const turnM = p.taxiTurnM;
  const m = p.taxiM;
  const legs = taxiLegs(route, turnM);
  const total = taxiLength(route);
  const place = (at) => taxiPlace(route, at, turnM);
  // The eye (taxiParams' taxiEye; else on the route, swaying taxiSway m right).
  const here = place(m);
  const sway = p.taxiSway ?? 0;
  const eye = p.taxiEye ?? { x: here.x + sway * Math.cos(rad(here.heading)), y: here.y - sway * Math.sin(rad(here.heading)), heading: here.heading };
  const view = seenFrom(eye);
  // A strip along a list of poses, between lateral lo and hi.
  const strip = (poses, lo, hi) => {
    let d = '';
    for (let i = 0; i < poses.length - 1; i++) {
      const [a, b] = [poses[i], poses[i + 1]];
      d += polyPath([view(a, lo), view(a, hi), view(b, hi), view(b, lo)]);
    }
    return d;
  };
  const out = { taxiway: '', centre: '', runway: '', runwayMarks: '', runwayLights: '', paint: '', bars: '', lights: '', words: [], boards: [], runwaySign: null };
  // The taxiway: the route, a little past its end (onto the runway's lead-on, or the stand). Lining
  // up, to the end of the turn onto the runway (the lead-on line meets the centreline there).
  const turnOn = legs.find((L) => L.lineUp && L.sign);
  const kit = p.taxiKit ?? arrivalFacts(null);
  const to = Math.min(m + TAXI_LOOK, turnOn ? turnOn.from + turnOn.turnM : total + (p.taxiSide === 'departure' && kit.lineUp ? kit.lineUp.centre + 10 : 60));
  if (!p.routeOff) {
    const poses = taxiSamples(legs, m, m - 10, to).map(place);
    out.taxiway = strip(poses, -TAXI_HALF, TAXI_HALF);
    out.centre = strip(poses, -0.3, 0.3);
  }
  // Rolling out towards the exit at the arrival, its lead-off line starts on the runway's centreline
  // EXIT_LEAD_M before the turn (where we roll along it), and a sign on the runway's edge on the
  // turn's side, SIGN_BEFORE before it, says where we are and where it goes (runway 25, W35 right).
  const exitAhead = !p.routeOff && p.taxiSide === 'arrival' && !p.arrivalTaxi && p.landingRunway && legs.length && legs[0].sign;
  if (exitAhead) out.centre += strip([place(-EXIT_LEAD_M), place(-10)], -0.3, 0.3);
  // Where we turn off, the taxiway goes on straight ahead too.
  for (let i = 1; i < legs.length && !p.routeOff; i++) {
    const L = legs[i];
    if (!L.sign || L.lineUp || L.from < m - 150 || L.from > m + TAXI_LOOK) continue;
    const start = place(L.from);
    const stub = [0, 15, 40, 80, 140].map((ahead) => ({ ...start, ...shift(start, ahead) }));
    out.taxiway += strip(stub, -TAXI_HALF, TAXI_HALF);
    out.centre += strip(stub, -0.3, 0.3);
  }
  // Blue edge lights every 25 m, on both sides.
  const lights = [];
  const onRunway = (at) => p.taxiFeatures.runways.some((rw) => Math.abs(at - rw.at) < RUNWAY_HALF + 3);
  // (At the arrival none on the landing runway, which runs along the route's start: x 0 in its frame.)
  const onLanding = (pose, side) => p.landingRunway && Math.abs(offsetPose(pose, side, 0).x) < RUNWAY_HALF + 3;
  for (let at = Math.ceil((m - 10) / 25) * 25; at <= to && !p.routeOff; at += 25) {
    if (onRunway(at)) continue;
    const pose = place(at);
    for (const side of [-TAXI_HALF - 1, TAXI_HALF + 1]) {
      if (onLanding(pose, side)) continue;
      const q = view(pose, side);
      if (q[1] < TAXI_NEAR) continue;
      const [x, y] = taxiProject(q);
      const r = Math.min(7, Math.max(0.9, (TAXI_F * 0.3) / q[1]));
      lights.push(dot(x, y - r, r));
    }
  }
  out.lights = lights.join('');
  const f = p.taxiFeatures;
  // At the departure, the ground round the take-off runway from its kit (the sea, the other runways),
  // placed as the take-off view places it (departureFrame), so lined up the two pictures are the same.
  if (p.taxiSide === 'departure' && p.apronShown > 0) {
    // (The taxiway as it runs past the stand: after the turn onto it, where the push back ends in one, as at Nice.)
    const along = place(legs[0]?.turnM ?? 0);
    const side = Math.sin(rad(kit.gateHeading - (p.taxiGroundHeading - eye.heading) - along.heading)) < 0 ? -1 : 1;
    out.apron = polyPath(GATE_APRON.map(([beside, far]) => view(along, beside * side, far)));
  }
  const takeoffAt = p.taxiSide === 'departure' && kit.lineUp ? f.runways.find((rw) => rw.takeoff) : null;
  const placed = new Set();
  Object.assign(out, { sea: '', otherRunway: '', otherMarks: '', otherLights: '', otherStart: '', otherEnd: '', centreWhite: '', centreRed: '', endLights: '', startLights: '' });
  if (takeoffAt) {
    const g = departureFrame(takeoffAt.pose, view, turnM, kit.lineUp);
    departureGround(out, g, kit, p.across ?? null);
    for (const o of kit.others ?? []) placed.add(o.runway);
  }
  // Runways across our path: the dark band, its edge lines and centreline dashes (a runway the kit
  // places is drawn whole, above). The take-off runway is drawn as the take-off view draws it
  // (takeoffRunway), so lined up on it the two pictures are the same.
  for (const rw of f.runways) {
    if (Math.abs(rw.at - m) > TAXI_LOOK + 40) continue;
    const c = rw.pose ?? place(rw.at);
    if (rw.takeoff) {
      takeoffRunway(out, c, view, turnM, kit.lineUp, p.runwayEndUnits ?? Infinity);
      continue;
    }
    if (placed.has(rw.runway)) continue;
    out.runway += polyPath([view(c, -1500, -RUNWAY_HALF), view(c, 1500, -RUNWAY_HALF), view(c, 1500, RUNWAY_HALF), view(c, -1500, RUNWAY_HALF)]);
    for (const a of [-RUNWAY_HALF + 1.2, RUNWAY_HALF - 1.2]) out.runwayMarks += polyPath([view(c, -1500, a - 0.45), view(c, 1500, a - 0.45), view(c, 1500, a + 0.45), view(c, -1500, a + 0.45)]);
    for (let x = -480; x < 480; x += 50) out.runwayMarks += polyPath([view(c, x, -0.45), view(c, x + 30, -0.45), view(c, x + 30, 0.45), view(c, x, 0.45)]);
  }
  // Holding points: the red boxes painted on the taxiway either side of the centreline (with the
  // runway in white), then the yellow bars across it: two solid, then two dashed.
  for (const hold of p.routeOff ? [] : f.holds) {
    if (hold.at - m < 0 || hold.at - m > TAXI_LOOK) continue;
    const c = hold.pose ?? place(hold.at);
    for (const [lo, hi] of [[-9, -1.5], [1.5, 9]]) {
      const box = [view(c, lo, -9), view(c, hi, -9), view(c, hi, -3), view(c, lo, -3)];
      out.paint += polyPath(box);
      // The word, fitted to the box's far-left, near-left and near-right corners.
      if (box.every((q) => q[1] >= TAXI_NEAR) && out.words.length < 2) {
        const [fl, nl, nr] = [box[3], box[0], box[1]].map(taxiProject);
        const a = (nr[0] - nl[0]) / 100;
        const b = (nr[1] - nl[1]) / 100;
        const cc = (nl[0] - fl[0]) / 40;
        const dd = (nl[1] - fl[1]) / 40;
        out.words.push({ text: hold.runway, transform: `matrix(${[a, b, cc, dd, fl[0], fl[1]].map((v) => v.toFixed(3)).join(' ')})` });
      }
    }
    for (const a of [0, 1.1]) out.bars += polyPath([view(c, -TAXI_HALF, a), view(c, TAXI_HALF, a), view(c, TAXI_HALF, a + 0.6), view(c, -TAXI_HALF, a + 0.6)]);
    for (const a of [2.4, 3.5]) {
      for (let x = -TAXI_HALF; x < TAXI_HALF; x += 3.2) out.bars += polyPath([view(c, x, a), view(c, Math.min(TAXI_HALF, x + 2), a), view(c, Math.min(TAXI_HALF, x + 2), a + 0.6), view(c, x, a + 0.6)]);
    }
  }
  // The signs, on the left: where their posts stand, and their size (about twice life size).
  const standing = (sg, side) => {
    const q = view(place(sg.at), side);
    if (q[1] < TAXI_NEAR * 1.5) return null;
    const [x, y] = taxiProject(q);
    return `translate(${R(x)} ${R(y)}) scale(${((2.2 * TAXI_F) / (40 * q[1])).toFixed(4)})`;
  };
  const ahead = p.routeOff ? { boards: [], runway: null } : signsAhead(f, m);
  for (const sg of ahead.boards) {
    const transform = standing(sg, SIGN_SIDE);
    if (transform) out.boards.push({ ...sg, transform });
  }
  if (exitAhead) {
    const sg = { kind: 'turn', at: -SIGN_BEFORE, here: kit.runway, next: legs[0].taxiway, dir: legs[0].turn };
    const q = view(place(sg.at), legs[0].sign * (RUNWAY_HALF + 12));
    if (q[1] >= TAXI_NEAR * 1.5 && q[1] <= TAXI_LOOK * 3) {
      const transform = standing(sg, legs[0].sign * (RUNWAY_HALF + 12));
      if (transform) out.boards.unshift({ ...sg, transform });
    }
  }
  if (ahead.runway) {
    const transform = standing(ahead.runway, -TAXI_HALF - 5);
    if (transform) out.runwaySign = { ...ahead.runway, transform };
  }
  // The arrival's landing runway, along the route's start (landingRunway: from and to, metres along
  // it from where the route starts), drawn as the landing picture draws it (landingMarks: its
  // centreline dashes and edge lights where that picture had them when the taxi view took over).
  const lr = p.landingRunway;
  if (lr && p.landingDrawer) {
    const c = { x: 0, y: 0, heading: 0 };
    const off = -lr.from; // the threshold, metres behind the route's start
    const mk = p.landingMarks ?? defaultLandingMarks(off + eye.y, off + lr.to);
    const to = mk.farM - off; // the marks' end (the landing picture's, squeezed)
    // (The band goes on to the runway's end as the stretched ground has it, beyond the marks.)
    const bandTo = Math.max(to, lr.to);
    const near = (a) => Math.abs(a - eye.y) < TAXI_LOOK * 7;
    const half = RW * TO_LAT;
    out.runway += polyPath([view(c, -half, lr.from), view(c, half, lr.from), view(c, half, bandTo), view(c, -half, bandTo)]);
    const step = DASH_SPACING * TO_U;
    const mark = (lo, hi, a0, a1) => { out.runwayMarks += polyPath([view(c, lo * TO_LAT, a0), view(c, hi * TO_LAT, a0), view(c, hi * TO_LAT, a1), view(c, lo * TO_LAT, a1)]); };
    // The threshold's stripes and the aiming point's blocks, then the centreline's dashes.
    if (mk.stripesAt !== undefined) {
      for (const cc of [1.2, 2.4, 3.6, 4.8]) for (const side of [-1, 1]) mark(side * cc - 0.35, side * cc + 0.35, mk.stripesAt - off, mk.stripesAt - off + 4 * TO_U);
      for (const side of [-1, 1]) mark(side > 0 ? 1.6 : -3, side > 0 ? 3 : -1.6, mk.aimAt - off, mk.aimAt - off + 6 * TO_U);
    }
    let dashes = 0;
    for (let a = mk.dashFrom - off; a <= mk.dashTo - off + 1e-6 && dashes < 30; a += step) {
      if (a - eye.y < (Z_MIN - 1) * TO_U || !near(a)) continue;
      mark(-0.14, 0.14, a, a + TO_U);
      dashes++;
    }
    const lights = [];
    out.landingLights = [];
    let count = 0;
    for (let a = mk.lightFrom - off; a <= to + 1e-6; a += step) {
      if (a - eye.y < 0.3 * TO_U || !near(a)) continue;
      if (count++ >= 45) break; // (as the landing picture: 45 pairs at most)
      for (const side of [-1, 1]) {
        const q = view(c, side * (RW + 0.3) * TO_LAT, a);
        if (q[1] < TAXI_NEAR) continue;
        const [x, y] = taxiProject(q);
        out.landingLights.push([x, y]);
        lights.push(dot(x, y, Math.min(6, Math.max(0.8, (0.1 * K * TO_U) / q[1]))));
      }
    }
    out.runwayLights += lights.join('');
  }
  if (p.taxiSide === 'arrival') {
    // The airfield round the landing runway (the kit's), as the approach drew it from the air: rolling
    // out, panned by the little we are off the runway's heading, as the approach's picture is (so it
    // stays where it was at the touchdown); on the route, turning with us.
    const af = p.arrivalFrame;
    const c0 = { x: 0, y: 0, heading: 0 };
    const rolling = af && !p.arrivalTaxi;
    const pan = rolling ? p.pan ?? 0 : 0;
    const panned = (q) => { const at = taxiProject(q); at[0] += pan; return at; };
    const pt = rolling ? (a, l, h = 0) => [-l - eye.x, af.eyeY + frameAhead(af, a) - eye.y, h] : (a, l, h = 0) => view(c0, -l, af.eyeY + frameAhead(af, a), h);
    // (p.airfieldPick: the windscreen's scheduler, which groups to work out: arrivalAirfield.)
    // (The aircraft standing on our side of the terminal's front, drawn over it: inFrontOfTerminal.)
    const inFront = af && kit.buildings.length ? inFrontOfTerminal(place(legs.at(-1).to), kit, eye, (a, l) => [-l, af.eyeY + frameAhead(af, a)]) : null;
    // (An island's map on the ground at the eye's height (src/arrival-map.js mapOnGround): its water, its far shores, its
    // trees and houses standing on the horizon, placed as the airfield is. Only while the taxi view's own ground shows
    // (p.taxiGround: it comes in near the exit, the landing roll before it is the landing picture's): worked out and
    // not shown, it took about half of the drawing's time from the touchdown to there.)
    out.island = p.groundMap && af && Number.isFinite(kit.heading) && layerShown(p.taxiGround ?? 1) ? mapOnGround(mapKitFrame(p.groundMap, kit.heading), pt, panned, TAXI_NEAR, false, p.across ?? null, outlinesOf(kit.airfield)) : null;
    const gate = (p.taxiRouteSeen ?? 1) > 0 ? atTheGate(kit, route, turnM) : null;
    const gone = gate?.before.size && m >= gate.lastM ? gate.before : null;
    const sunk = gate?.which.size || gate?.before.size ? { which: gate.which, by: p.taxiRouteSeen ?? 1, gone, near: gate.near } : null;
    out.airfield = kit.airfield && af ? arrivalAirfield(parkedClear(kit, route, turnM), pt, panned, TAXI_NEAR, 1, EYE_M, p.airfieldPick ?? null, inFront, sunk) : null;
    if (p.routeOff) return Object.assign(out, { walls: '', roofs: '', glass: '', dark: '', bridges: '', name: null, dockBoard: null });
    Object.assign(out, standPaths(legs, place, view, kit));
    // The docking board on its mast, on the lead-in line past the stop mark.
    const q = view(place(total + kit.dockM + kit.boardAhead), 0);
    if (p.dock && q[1] >= TAXI_NEAR * 1.5 && q[1] <= TAXI_LOOK) {
      const [x, y] = taxiProject(q);
      out.dockBoard = { ...p.dock, transform: `translate(${R(x)} ${R(y)}) scale(${((DOCK_BOARD_SCALE * TAXI_F) / (40 * q[1])).toFixed(4)})` };
    } else out.dockBoard = null;
  }
  return out;
}
// The take-off runway from the taxi view, around its crossing point c (lateral: along the runway):
// the band, and the take-off view's centreline dashes and edge lights, placed from where the
// line-up (the kit's lineUp) stops (its turn's radius and the roll after it along the centreline),
// as the take-off view draws them with the roll distance at 0.
// endUnits: the runway's far end, units ahead of the stop (runwayEndUnits): nothing past it.
function takeoffRunway(out, c, view, turnM, lineUp, endUnits = Infinity) {
  const dir = lineUp.turn === 'left' ? -1 : 1;
  const stop = dir * (turnM / (Math.PI / 2) + lineUp.after);
  const along = (u) => stop + dir * u * TO_U; // lateral (along the runway) of u units ahead of the stop
  const half = RW * TO_LAT;
  // The far end, lateral: the runway's (endUnits), or as far as the take-off view draws it; the near
  // end at its threshold, the line-up's after behind the stop.
  const end = Math.max(-2400, Math.min(2400, along(Math.min(endUnits, RUNWAY_FAR))));
  const start = along(-lineUp.after / ROLL_M_PER_UNIT);
  const [lo, hi] = dir < 0 ? [end, start] : [start, end];
  out.runway += polyPath([view(c, lo, -half), view(c, hi, -half), view(c, hi, half), view(c, lo, half)]);
  // (The take-off view's 24 dashes and 47 pairs of lights ahead, no more: the same picture.)
  for (let i = -50; i < 24; i++) {
    if (1.3 + 2 * i > endUnits) break;
    const [a, b] = [along(0.3 + 2 * i), along(1.3 + 2 * i)];
    out.runwayMarks += polyPath([view(c, a, -0.14 * TO_LAT), view(c, b, -0.14 * TO_LAT), view(c, b, 0.14 * TO_LAT), view(c, a, 0.14 * TO_LAT)]);
  }
  const lights = [];
  out.takeoffLights = [];
  const r = (q) => Math.max(0.8, (0.1 * K * TO_U) / q[1]);
  for (let i = -90; i < 48; i++) {
    if (0.3 + i > endUnits) break;
    for (const side of [-1, 1]) {
      const q = view(c, along(0.3 + i), side * (RW + 0.2) * TO_LAT);
      if (q[1] < TAXI_NEAR) continue;
      const [x, y] = taxiProject(q);
      out.takeoffLights.push([x, y]);
      lights.push(dot(x, y, r(q)));
    }
  }
  out.runwayLights += lights.join('');
  // The centreline lights (as centreLightPaths at the roll's start), the red bar across the end, and
  // the green bar across the threshold behind the line-up's stop (its after).
  const white = [];
  const red = [];
  out.centreLights = [];
  for (let i = -6; i < 48; i++) {
    const u = 0.8 + i;
    if (u > endUnits || u > RUNWAY_FAR) break;
    const q = view(c, along(u), 0);
    if (q[1] < TAXI_NEAR) continue;
    const [x, y] = taxiProject(q);
    const toEnd = (endUnits - u) * ROLL_M_PER_UNIT;
    out.centreLights.push([x, y]);
    ((toEnd < CENTRE_RED_M || (toEnd < CENTRE_MIXED_M && i % 2 === 0)) ? red : white).push(dot(x, y, Math.min(CENTRE_LIGHT_MAX, Math.max(0.6, (0.06 * K * TO_U) / q[1]))));
  }
  out.centreWhite += white.join('');
  out.centreRed += red.join('');
  const across = (u, list) => {
    for (let k = 0; k < 6; k++) {
      const q = view(c, along(u), (-RW + 0.6 + (k * (2 * RW - 1.2)) / 5) * TO_LAT);
      if (q[1] < TAXI_NEAR) continue;
      const [x, y] = taxiProject(q);
      list.push(dot(x, y, r(q)));
    }
  };
  const ends = [];
  const starts = [];
  if (endUnits <= RUNWAY_FAR) across(endUnits, ends);
  across(-lineUp.after / ROLL_M_PER_UNIT, starts);
  out.endLights += ends.join('');
  out.startLights += starts.join('');
}
// The departure kit's frame (a: metres ahead of the take-off runway's threshold, l: metres to its
// left) in the taxi view, around the take-off runway's crossing point c: a function (a, l, h) giving
// the point seen from the eye (view). Along the runway, as takeoffRunway draws it: the take-off view's
// units (ROLL_M_PER_UNIT m of the kit's) each TO_U m here, from where the line-up stops (its after),
// so lined up the taxi view and the take-off view put everything in the same place.
const lineUpStop = (lineUp, turnM) => {
  const dir = lineUp.turn === 'left' ? -1 : 1;
  return { dir, stop: dir * (turnM / (Math.PI / 2) + lineUp.after) };
};
function departureFrame(c, view, turnM, lineUp) {
  const { dir, stop } = lineUpStop(lineUp, turnM);
  return (a, l, h = 0) => view(c, stop + dir * ((a - lineUp.after) / ROLL_M_PER_UNIT) * TO_U, dir * l, h);
}
// The departure's ground in the taxi view (g: departureFrame): the sea (the kit's), the other runways
// (their bands, edge lines, centreline dashes near us, edge lights, green and red end bars), as the
// take-off view draws them (takeoffGround) where both show them.
function departureGround(out, g, kit, across = null) {
  // (The sea to the horizon, but not along a runway that reaches it, as the take-off view: seaPieces.)
  if (kit.sea?.horizon) {
    const V = { at: g, xy: taxiProject, near: TAXI_NEAR, h: EYE_M, across };
    out.sea = seaViewPath(V, kit);
    out.seaView = V;
  } else if (kit.sea) {
    out.sea = seaPieces(seaOutline(kit.sea).map(([a, l]) => g(a, l)), TAXI_NEAR, seaFar(EYE_M), runwayEnds(kit).map(([a, l]) => g(a, l)))
      .map((c) => `M${c.map((q) => taxiProject(q).map(R).join(' ')).join('L')}Z`).join('');
  }
  const after = kit.lineUp.after;
  const lightR = (q) => Math.max(0.8, (0.1 * K * TO_U) / q[1]);
  const lights = [];
  const starts = [];
  const ends = [];
  for (const o of kit.others ?? []) {
    const lo = o.left - RUNWAY_HALF_M;
    const hi = o.left + RUNWAY_HALF_M;
    const end = o.ahead + o.length;
    out.otherRunway += polyPath([g(o.ahead, hi), g(o.ahead, lo), g(end, lo), g(end, hi)]);
    for (const e of [lo + 1.2, hi - 1.2]) out.otherMarks += polyPath([g(o.ahead, e + 0.45), g(o.ahead, e - 0.45), g(end, e - 0.45), g(end, e + 0.45)]);
    // The centreline's dashes (30 m, every 50 m), only near us.
    for (let a = o.ahead + 30; a + 30 <= end; a += 50) {
      const q = g(a, o.left);
      if (q[1] < -60 || q[1] > TAXI_LOOK * 2) continue;
      out.otherMarks += polyPath([g(a, o.left + 0.45), g(a, o.left - 0.45), g(a + 30, o.left - 0.45), g(a + 30, o.left + 0.45)]);
    }
    // (The take-off view's lights, every OTHER_LIGHT_EVERY units from the runway's start, as far as it draws them lined up.)
    for (let u = OTHER_LIGHT_EVERY / 2; o.ahead + u * ROLL_M_PER_UNIT < end; u += OTHER_LIGHT_EVERY) {
      const a = o.ahead + u * ROLL_M_PER_UNIT;
      if ((a - after) / ROLL_M_PER_UNIT >= OTHER_LIGHTS_FAR) break;
      for (const side of [lo - 0.8, hi + 0.8]) {
        const q = g(a, side);
        if (q[1] < TAXI_NEAR) continue;
        const [x, y] = taxiProject(q);
        lights.push(dot(x, y, lightR(q)));
      }
    }
    for (const [a, list] of [[o.ahead, starts], [end, ends]]) {
      if ((a - after) / ROLL_M_PER_UNIT > OTHER_LIGHTS_FAR) continue;
      for (let k = 0; k < 5; k++) {
        const q = g(a, lo + 4 + 9 * k);
        if (q[1] < TAXI_NEAR) continue;
        const [x, y] = taxiProject(q);
        list.push(dot(x, y, lightR(q)));
      }
    }
  }
  out.otherLights += lights.join('');
  out.otherStart += starts.join('');
  out.otherEnd += ends.join('');
}

// The landing runway's marks in metres from its threshold, as the landing picture (approachPaths)
// draws them from thresholdZ zt with us runwayM down the runway: the centreline's dashes from 24
// units past the threshold to 70 ahead, the edge lights every 2 units from it, the far end at 25
// units ahead or more (each unit TO_U metres: on the ground the two pictures' projections are the same).
// (zm: a touchdown variant's marks' own threshold, run ahead of the runway's: its paint and lights.)
export function landingMarksAt(zt, runwayM, length = 0, zm = zt) {
  const at = (z) => runwayM + z * TO_U;
  const far = Math.max(25, zt + runwayUnits({ arrivalLength: length }));
  const m = Number.isFinite(zm) ? zm : zt;
  return { stripesAt: at(m + 0.5), aimAt: at(m + 14), dashFrom: at(m + 24), dashTo: at(Math.min(far, 70)), lightFrom: at(m), farM: at(far) };
}
// Without the landing picture's (a chapter jump to the taxi in): from the threshold, to the end.
const defaultLandingMarks = (eyeM, endM) => ({ dashFrom: 24 * TO_U, dashTo: endM, lightFrom: 0, farM: Math.max(endM, eyeM + 25 * TO_U) });
// The take-off runway's edge lights on the screen ([x, y]) as the given picture draws them: the
// taxi view's ('taxi', lining up) or the take-off view's ('runway', panned, lifted and seen from
// the height as the drawing's transform puts them). The continuity test checks they agree where
// the take-off view takes over, lined up.
export function takeoffLightPoints(p, drawer) {
  if (drawer === 'taxi') return taxiPaths({ ...p, liningUp: true }).takeoffLights ?? [];
  return runwayDrawing(groundViewOf(p), runwayOf(p), p.runwayScale ?? 1).edgePoints;
}
// The take-off runway as p has it (its length from its end's units, the line-up's after).
const runwayOf = (p) => {
  const after = p.lineUpAfter ?? 0;
  return { length: Number.isFinite(p.runwayEndUnits) ? after + p.runwayEndUnits * ROLL_M_PER_UNIT : 0, lineUp: { after } };
};
// The landing runway's edge lights on the screen ([x, y]) as the given picture draws them: the
// landing picture's ('approach', panned) or the taxi view's ('live' or 'fixed' marks). The
// continuity test checks two agree where one takes over from the other.
export function landingLightPoints(p, drawer = p.landingDrawer ?? 'approach') {
  if (drawer === 'approach') {
    const { zt, far, X, Y } = approachGeometry(p);
    const zm = Number.isFinite(p.marksZ) ? p.marksZ : zt;
    const pts = [];
    for (let i = Math.max(0, Math.ceil((0.3 - zm) / 2)), n = 0; n < 45; i++, n++) {
      const z = zm + i * 2;
      if (z > far) break;
      for (const side of [-1, 1]) pts.push([X(side * (RW + 0.3), z) + (p.arrivalShift ?? 0), Y(z)]);
    }
    return pts;
  }
  return taxiPaths({ ...p, landingDrawer: drawer }).landingLights ?? [];
}
// A pose moved straight ahead along its heading.
function shift(pose, ahead) {
  const r = (pose.heading * Math.PI) / 180;
  return { x: pose.x + ahead * Math.sin(r), y: pose.y + ahead * Math.cos(r) };
}

// The arrival's buildings, around the stand at the route's end (the kit's look.buildings, in metres
// from it: ahead, and to the right when facing the terminal; each [kind, right from, right to,
// ahead, height from, height to], kind walls, roofs, glass or dark). With the terminal's art
// (look.terminal 'orly-4': a long terminal with its glass band 110 m ahead), its mullions, two jet
// bridges and the airport's name (look.name) above the glass.
// The arrival's terminal (its kit's look.buildings, standPaths) is drawn over the airfield: whether
// a point of the airfield (where(a, l): where it is on the taxi route's ground, [x, y] m) stands on
// our side of the terminal's front (the line along its nearest wall, `ahead` m past the stand's end
// pose `end`), and so drawn over it too. On the line, either; a point's side changes only when we
// cross the line, where the terminal is seen edge on.
export function inFrontOfTerminal(end, kit, eye, where) {
  const ahead = Math.min(...kit.buildings.map((b) => b[3]));
  const r = rad(end.heading);
  const [fx, fy] = [Math.sin(r), Math.cos(r)]; // ahead, from the stand
  const side = (x, y) => (x - end.x) * fx + (y - end.y) * fy - ahead;
  const ours = Math.sign(side(eye.x, eye.y)) || -1;
  return (a, l) => Math.sign(side(...where(a, l))) === ours;
}
function standPaths(legs, place, view, kit) {
  const end = place(legs.at(-1).to);
  const out = { walls: '', roofs: '', glass: '', dark: '', bridges: '', bridgeGlass: '', name: null };
  const wall = (kind, lo, hi, ahead, h0, h1) => {
    out[kind] += polyPath([view(end, lo, ahead, h0), view(end, hi, ahead, h0), view(end, hi, ahead, h1), view(end, lo, ahead, h1)]);
  };
  const front = kit.buildings.find((b) => b[0] === 'walls');
  // (A building behind the front's wall is hidden by it as far as it reaches: a roof is painted over every wall, and
  // Ilulissat's second building's lay on the terminal's as a pale bar. Where we stand, in the stand's frame: ex, ea.)
  const [o, u, w] = [view(end, 0, 0, 0), view(end, 1, 0, 0), view(end, 0, 1, 0)];
  const [ux, uy, wx, wy] = [u[0] - o[0], u[1] - o[1], w[0] - o[0], w[1] - o[1]];
  const det = ux * wy - wx * uy;
  const [ex, ea] = [(o[1] * wx - o[0] * wy) / det, (o[0] * uy - o[1] * ux) / det];
  const eaves = front ? Math.max(...kit.buildings.filter((b) => b[3] === front[3]).map((b) => b[5])) : 0;
  for (const [kind, lo, hi, ahead, h0, h1] of kit.buildings) {
    const far = front && kind !== 'walls' && ahead > front[3] && front[3] - ea > 1 ? (ahead - ea) / (front[3] - ea) : 0;
    const [from, to] = [front?.[1], front?.[2]].map((x) => Math.min(hi, Math.max(lo, far ? ex + (x - ex) * far : lo)));
    if (from > lo) wall(kind, lo, from, ahead, h0, h1);
    const over = Math.max(h0, far ? EYE_M + (eaves - EYE_M) * far : h0);
    if (to > from && over < h1) wall(kind, from, to, ahead, over, h1);
    if (to < hi) wall(kind, to, hi, ahead, h0, h1);
  }
  if (kit.terminal !== 'orly-4' && kit.terminal !== 'long-glass') return out;
  // Mullions across the terminal's glass, and two jet bridges reaching out from it: on the kit's own front and its
  // glass, wherever they stand. Drawn first for a front 110 m ahead with 4.5 m of wall over its glass (Orly's), so on
  // a smaller building nearer by they are that much smaller (k), and look the same from the stand.
  if (!front) return out;
  const [ahead, low, high] = front.slice(3);
  // (A front with no glass has no bars; its name and bridges go where Orly's do on a wall that high.)
  const [from, to, sill, head] = kit.buildings.filter((b) => b[0] === 'glass' && b[3] === ahead).map((b) => [b[1], b[2], b[4], b[5]])[0] ?? [1, 0, low, low + ((high - low) * 12.5) / 17];
  const k = (high - head) / 4.5;
  // (The bars from the glass's one end to its other, about 30 m apart at Orly's size.)
  const panes = Math.round((to - from) / (30 * k));
  for (let i = 0; i <= panes && panes > 0; i++) {
    const x = from + ((to - from) * i) / panes;
    wall('dark', x - 0.6 * k, x + 0.6 * k, ahead - 0.1, sill, head);
  }
  // The airport's name in big letters above the glass, fitted like the runway words on the ground
  // (left of the stand's line, so the docking board doesn't hide it).
  // (A longer name than ORLY's four letters moves left, about 2.1 m a letter, clear of the board.)
  const left = -2.1 * Math.max(0, [...(kit.name ?? '')].length - 4);
  const name = [[left - 30, 4.4], [left - 30, 0.4], [left - 16, 0.4]].map(([x, h]) => view(end, x * k, ahead - 0.2, head + h * k));
  if (name.every((q) => q[1] >= TAXI_NEAR)) {
    const [tl, bl, br] = name.map(taxiProject);
    out.name = { text: kit.name, transform: `matrix(${[(br[0] - bl[0]) / 100, (br[1] - bl[1]) / 100, (bl[0] - tl[0]) / 40, (bl[1] - tl[1]) / 40, tl[0], tl[1]].map((v) => v.toFixed(3)).join(' ')})` };
  }
  // (Each bridge its near end and its side towards us, over the glass (bridges: a path of its own), the departure gate's
  // in small: three lit windows along it, a leg with a foot under its cab, and at the terminal's wall the square stair
  // tower it comes out of, from the ground to over the bridge's roof. Its heights from the eye's, EYE_M, as its size.)
  // (Each face written the same way round on the glass, left to right along its foot, so where two overlap, seen from
  // the side, the path's fill keeps both.)
  const [floor, top] = [EYE_M - k, EYE_M + 2.5 * k];
  const wall3 = (kind, a, b, lo, hi) => {
    const [p, q] = [view(end, ...a), view(end, ...b)];
    const [[x0, a0], [x1, a1]] = p[0] * q[1] > q[0] * p[1] ? [b, a] : [a, b];
    out[kind] += polyPath([view(end, x0, a0, lo), view(end, x1, a1, lo), view(end, x1, a1, hi), view(end, x0, a0, hi)]);
  };
  const face = (a, b) => wall3('bridges', a, b, floor, top);
  for (const side of [-1, 1]) {
    const near = ahead - 26 * k;
    const inner = 87.5 * side * k;
    face([inner, near], [92.5 * side * k, near]);
    face([inner, near], [inner, ahead]);
    for (const [a, b] of [[2.5, 6.5], [8, 12], [13.5, 17.5]]) wall3('bridgeGlass', [inner, near + a * k], [inner, near + b * k], floor + 1.5 * k, floor + 2.7 * k);
    const [t0, t1] = [inner - 1.5 * side * k, inner + 4.5 * side * k];
    wall('bridges', Math.min(t0, t1), Math.max(t0, t1), ahead - 0.2, 0, top + 0.8 * k);
    wall('dark', (90 * side - 0.7) * k, (90 * side + 0.7) * k, near + 0.5 * k, 0, floor + 0.2 * k);
    wall('dark', (90 * side - 2) * k, (90 * side + 2) * k, near + 0.5 * k, 0, 0.35 * k);
  }
  return out;
}

// The side window's view: the part of the world just right of the windscreen, at the same scale,
// so the horizon, the clouds and the turns carry on past the pillar. screen: the windscreen
// picture's box (its svg, drawn W x H with "slice": scaled to cover, centred); side: the side
// window's outside box, in the same page pixels. The viewBox to give the side window, or null when
// either is not shown (the stacked layout has no side window).
export function sideViewBox(screen, side, w = W, h = H) {
  if (!(screen.width > 0 && screen.height > 0 && side.width > 0 && side.height > 0)) return null;
  const s = Math.max(screen.width / w, screen.height / h);
  const x0 = (w - screen.width / s) / 2;
  const y0 = (h - screen.height / s) / 2;
  return { x: x0 + (side.left - screen.left) / s, y: y0 + (side.top - screen.top) / s, width: side.width / s, height: side.height / s };
}

// How far to move the side window's drawing down (in its own units, up if negative) so its glass
// starts on the windscreen's top line: the page's fonts set the overhead panel's height, and with it
// where the windscreen sits. screen: the windscreen picture's box; column: the side window's box (page
// pixels). 0 when either is not shown; at most 30 either way.
export function sideShift(screen, column) {
  if (!(screen.height > 0 && column.height > 0)) return 0;
  const shift = (screen.top - column.top) / (column.height / SIDE_H) - SIDE_GLASS.top;
  return Math.round(Math.max(-30, Math.min(30, shift)) * 100) / 100;
}

// The full view's sea of clouds: in the cockpit its rows near us go on under the glareshield, where
// they come far apart (perspective); the full view's taller picture shows them. There it draws the
// near rows under us as a bank does (floorNearRows, bankBelow), level too: the far rows' nearest
// fade out and the near rows take over. The scene as the full view draws it (full false: as it is).
export const inFullView = (p, full) => (full ? { ...p, floorBelow: 1 } : p);

// container: the windscreen's box. side: the side window's box (wide layout; empty while hidden).
// sideHeld(): true while the side window keeps the picture it has (the cruise view enlarges the
// windscreen; the side window stays as it was, the horizon still in it).
// full(): true while the full view is on (the cruise view): the picture then shows more of the world
// (FULL_VIEW in src/windscreen-art.js), set when the windscreen's box changes size or the page's classes
// change, not per frame.
// airports: the flight's two kits ({ departure, arrival }, src/airports.js), for the art that is
// built once (the terminal's name).
// airports: the flight's two kits, scenery: its scenery (loadFlight), for the art built once (the
// terminal's name; the family's ground and aurora). The picture itself comes from the state drawn.
// The city of lights a frame (src/city-lights.js; Montréal → New York's stage 3): how much shows (on with the dark
// as the towns' lights, under the arrival's cloud), its glow, its skyline and its lamps. h: the windscreen's set,
// show and the windows it looks through (views).
// island (an island's map, St Maarten → Panama's): its spot (mapSpot), the sea's dipped horizon (drop) and how much of
// the map shows (shown, p.islandMap), so the city stands on the map's land where the map draws it.
function drawNightCity(n, p, c, state, { set, show, views }, island = null) {
  const sc = sceneryOf(state);
  const city = sc.nightCity;
  const on = townsOn(p.daylight);
  const amount = lowTownsAt(state.altitude ?? 0, sc.clouds.arrival.base) * (island ? Math.round(island.shown * 50) / 50 : 1);
  const pitchDown = (p.pitch ?? 0) * PITCH_PX + (p.shakeY ?? 0);
  const view = {
    lat: island ? island.lat : state.lat, lon: island ? island.lon : state.lon, ...(island ? { drop: island.drop } : {}), heading: p.heading, cx: CX, horizon: HORIZON, pan: TAXI_F,
    down: (FIELD_EYE * Math.max(1, p.eyeRatio ?? 1) * M_APP) / 1000,
    deepest: groundDepthShown(views(), p.roll, pitchDown), wide: groundWidthShown(views(), p.roll, pitchDown),
  };
  [view.left, view.right] = groundSidesShown(views(), p.roll, pitchDown);
  drawCity(n.nightCity, view, on, amount, { set, show });
  // The glow: warm and low over the city, in fiftieths.
  const glow = on * amount > 0 ? glowDrawn(city, view, on * amount) : null;
  if (show(n.nyGlow, glow && glow.opacity > 0 ? 1 : 0)) {
    set(n.nyGlow, 'transform', glow.transform);
    const col = mixColor(mixColor(c.sky3, GLOW_COLOUR, 0.65), c.sky1, 0.1);
    n.nyGlowDomes.forEach((node, i) => { set(node, 'fill', col); set(node, 'fill-opacity', Math.round(GLOW[i][2] * glow.opacity * 100) / 100); });
  }
  // The skyline: placed and scaled, its towers dark against the sky, hazed a little by their distance.
  if (n.nightSkyline) {
    const sky = { ...city.skyline, from: n.nightSkyline.from, to: n.nightSkyline.to };
    const at = on * amount > 0 ? skylineDrawn(sky, view) : null;
    if (show(n.nightSkyline.node, at ? Math.round(on * amount * smoothSky(at.dist) * 50) / 50 : 0)) {
      set(n.nightSkyline.node, 'transform', at.transform);
      const k = sky.colours;
      const haze = Math.round(Math.min(0.6, 0.25 * (1 - Math.exp(-at.dist / 30))) * 20) / 20;
      const glowCol = mixColor(c.sky3, GLOW_COLOUR, 0.35);
      n.nightSkyline.bands.forEach((b, i) => {
        const body = mixColor(i ? k.towerNear : mixColor(k.towerFar, k.towerNear, 0.3), glowCol, Math.min(0.9, haze + (i ? 0 : 0.1)));
        set(b.body, 'fill', body); set(b.body, 'stroke', body);
        set(b.warm, 'fill', mixColor(k.windowsWarm, '#FFE8C8', 0.3)); set(b.cool, 'fill', k.windowsCool);
      });
      for (const node of n.nightSkyline.beacons) { set(node, 'r', at.beaconR); set(node, 'fill', k.beacon); }
    }
  }
  // The boats (src/water-life.js): where the flight's clock puts them, their side lights by the side we see.
  (n.nyBoats ?? []).forEach((b, i) => {
    const at = on * amount > 0 ? boatDrawn(city.boats[i], state.t ?? 0, view, aheadOf) : null;
    if (!show(b.g, at ? Math.round(on * amount * at.opacity * 50) / 50 : 0)) return;
    set(b.mast, 'cx', at.x); set(b.mast, 'cy', Math.round((at.y - at.lift) * 10) / 10);
    // (The side light a touch to the side it is on as we see it, dimmer than the masthead's.)
    // (Each on its own side of the boat as we see it: green to starboard.)
    for (const [node, o, dx] of [[b.green, at.green, 0.5 * at.across], [b.red, at.red, -0.5 * at.across]]) {
      if (show(node, Math.round(o * 0.8 * 50) / 50)) { set(node, 'cx', Math.round((at.x + dx) * 10) / 10); set(node, 'cy', at.y); }
    }
  });
}
// The city of lights round the departure (src/departure-city.js; New York → Bermuda's), seen climbing out over it in
// true perspective from the height over the field: its land on the ocean, its lakes and bays, its lamps (on with the
// dark, as the arrival's), the ridge of towers at the windscreen's right edge. h: the windscreen's set, show and
// the windows it looks through (views).
// (Out to the side, |X| / d: past the windscreen's edge, into the side window, fading over its last 45 %, so the city
// never ends in a straight line on the windscreen.)
const DEPARTURE_CITY_SIDE = 1.6;
// (Seen out to this many km, km: the near city, the haze over the far one; its lamps are what the climb pays for.)
const DEPARTURE_CITY_KM = 20;
// How the city follows us: its lamps re-placed LAMPS_PER_S times a second, evenly (in time, the model's drawClock),
// from the picture's own position as it is then, and panned by the heading turned since between (their tiles moved
// every frame cost the climb +7 points of the main thread; 20 a second, +3.5: the shakiness report, 4 Dec); its land
// worked out again when we have moved by a step (0.0001°, about 10 m, 0.08° of heading, 8 ft), panned between.
// (Until 6 Dec both went by the systems' position, which moves ten times a second only, in coarser steps (20 m and
// 1° for the lamps, 55 m, 0.4° and 40 ft for the land): the lamps stood still for five frames, then jumped 2 to 3 px,
// up to 8 at a degree's rebuild in a turn; the rivers in the side window 1.8 px about four times a second.)
const DEPARTURE_STEP = Object.freeze({ lampsPerS: 20, land: 0.0001, landHeading: 0.08, landFt: 8 });
// (And at once, whatever their time, when the picture is far from where they were placed: a jump (a chapter's start,
// a skip, the screens' heading taken at once) or a gap with no frames. Held, they would stand where they were while
// the land is drawn at the new place, a 40° jump about 320 px off. Between two placings a turn at 3° a second moves
// 0.15°, a climb at ×4 about 25 m and 15 ft: these are far beyond them.)
const LAMPS_AT_ONCE = Object.freeze({ heading: 1, deg: 0.002, ft: 100 });
const lampsFar = (at, spot, heading, aboveFt) => Math.abs(wrap180(heading - at.heading)) > LAMPS_AT_ONCE.heading
  || Math.abs(spot.lat - at.lat) > LAMPS_AT_ONCE.deg || Math.abs(spot.lon - at.lon) > LAMPS_AT_ONCE.deg || Math.abs(aboveFt - at.aboveFt) > LAMPS_AT_ONCE.ft;
// Where the departure city is drawn from: the picture's own position over the departure's ground (the scene model's
// `below`, moved every frame, belowLatLon) and its height led on between the systems' steps (altLed); the systems'
// own where the model gives neither (a tool's single picture).
export function departureCitySpot(p, state, dep = departureOf(state)) {
  const at = state.route && Number.isFinite(state.lat) && Number.isFinite(state.lon) ? belowLatLon(p, dep) : null;
  const altitude = Number.isFinite(p.altLed) ? p.altLed : state.altitude;
  return { lat: at ? at.lat : state.lat, lon: at ? at.lon : state.lon, aboveFt: Math.max(50, heightOverDeparture({ altitude }, dep)) };
}
// The small waves on the open sea (src/sea-waves.js), seen as the ground they lie beside is drawn, or they would slide on
// it: climbing, as the departure's shore (groundViewOf's true view) or, over a city of lights, as that city's land
// (drawDepartureCity: a degree down is a degree of pitch there); coming down, as the arrival's island (mapOnGlass).
const M_PER_NM = 1852;
export function seaWavesView(p, state) {
  const airborne = Boolean(state.airborne);
  const up = airborne && ['takeoff', 'climb'].includes(p.flightPhase);
  const down = airborne && ARRIVAL.includes(p.flightPhase);
  const alt = Number.isFinite(p.altLed) ? p.altLed : Number(state.altitude) || 0;
  const shared = { heading: p.heading, cx: CX, horizon: HORIZON, focal: TAXI_F, jumps: state.jumps, clock: p.drawClock };
  if (up) {
    const dep = departureOf(state);
    const { lat, lon, aboveFt } = departureCitySpot(p, state, dep);
    const city = Boolean(sceneryOf(state).departureCity);
    const m = city || !Number.isFinite(p.belowH) ? aboveFt * 0.3048 : p.belowH;
    const eye = ((city ? (PITCH_PX * 180) / Math.PI : TAXI_F) * m) / M_PER_NM;
    // (The city's land is not eased onto the ocean's dipped edge, nor the shore; the ocean over the shore is.)
    const edge = (p.oceanDrop ?? 0) * clamp01(p.oceanVisible ?? 0);
    return { ...shared, lat, lon, eye, drop: city ? 0 : edge, edge, along: (dep.heading ?? 0) + 90, shown: wavesShown({ up, alt, over: aboveFt }), isLand: dep.sea ? landOff(dep) : null };
  }
  const eye = (FIELD_EYE * Math.max(1, p.eyeRatio ?? 1) * M_APP) / M_PER_NM;
  return { ...shared, ...mapSpot(p, state), eye, drop: p.oceanDrop ?? 0, along: (arrivalOf(state).heading ?? 0) + 90, shown: wavesShown({ down, alt, over: heightAbove(state) }), isLand: null };
}
// Whether a place is land off the departure's shore, by its kit: outside its sea's outline (nonzero winding; the
// outline goes 1,500 km out). One test a departure, kept.
const landOffs = new WeakMap();
function landOff(dep) {
  if (!landOffs.has(dep)) {
    const line = seaOutline(dep.sea);
    landOffs.set(dep, (lat, lon) => {
      const { belowA: x, belowL: y } = belowEye({ lat, lon, altitude: 0, route: true }, dep);
      let w = 0;
      for (let i = 0; i < line.length; i++) {
        const [[x0, y0], [x1, y1]] = [line[i], line[(i + 1) % line.length]];
        const side = (x1 - x0) * (y - y0) - (x - x0) * (y1 - y0);
        if (y0 <= y && y1 > y && side > 0) w++;
        else if (y0 > y && y1 <= y && side < 0) w--;
      }
      return w === 0;
    });
  }
  return landOffs.get(dep);
}
function drawDepartureCity(n, p, c, state, { set, show, views }) {
  const dep = n.depCity;
  const sc = sceneryOf(state);
  const alt = state.altitude ?? 0;
  const amount = departureCityAt(Boolean(state.airborne), p.flightPhase, alt) * clamp01(p.oceanVisible ?? 0);
  // (Not drawn: its tiles out of the page, src/city-lights.js cityOut; they come back as they were if it is.)
  if (!show(dep.node, amount)) { cityOut(dep.lamps); return; }
  const spot = departureCitySpot(p, state);
  const aboveFt = spot.aboveFt;
  const pitchDown = (p.pitch ?? 0) * PITCH_PX + (p.shakeY ?? 0);
  const pyRad = (PITCH_PX * 180) / Math.PI;
  const q = (v, k) => Math.round(v / k) * k;
  // (The lamps' place, held between their times; a picture without the model's clock re-places them every time, and
  // one far from where they were placed at once, LAMPS_AT_ONCE.)
  dep.lampPace ??= createFramePace({ fps: DEPARTURE_STEP.lampsPerS });
  const due = !Number.isFinite(p.drawClock) || dep.lampPace.due(p.drawClock * 1000, false);
  if (!dep.lampsAt || due || lampsFar(dep.lampsAt, spot, p.heading, aboveFt)) {
    dep.lampsAt = { lat: spot.lat, lon: spot.lon, heading: p.heading, down: pyRad * aboveFt * 0.0003048, aboveFt };
  }
  const { aboveFt: _placedFt, ...lampsAt } = dep.lampsAt;
  const view = {
    ...lampsAt, cx: CX, horizon: HORIZON, pan: TAXI_F, side: DEPARTURE_CITY_SIDE, seen: DEPARTURE_CITY_KM, span: 1.2, yError: 12, minor: false, avenues: 1.8,
    deepest: groundDepthShown(views(), p.roll, pitchDown), wide: groundWidthShown(views(), p.roll, pitchDown),
  };
  [view.left, view.right] = groundSidesShown(views(), p.roll, pitchDown);
  // The land and its lakes: worked out again only when we have moved by a step (DEPARTURE_STEP): two long paths
  // rewritten are the dearest thing here. In a turn it is panned by the heading turned since it was worked out (a pan
  // is exact only ahead: off the nose a rebuild steps it a little, at 0.08° about 2 px at the glass's edges).
  const at = { lat: q(spot.lat, DEPARTURE_STEP.land), lon: q(spot.lon, DEPARTURE_STEP.land), heading: q(p.heading, DEPARTURE_STEP.landHeading) };
  const landDown = pyRad * q(aboveFt, DEPARTURE_STEP.landFt) * 0.0003048;
  const key = `${at.lat}|${at.lon}|${at.heading}|${landDown}`;
  if (key !== dep.key) {
    dep.key = key;
    dep.builtHeading = at.heading;
    const mv = { lat: at.lat, lon: at.lon, heading: at.heading, eye: 1, cx: CX, horizon: HORIZON, focal: TAXI_F, fieldEye: landDown * 1000, mApp: 1 };
    set(dep.land, 'd', mapPaths(dep.maps.land, mv).water || 'M0 0');
    set(dep.lakes, 'd', mapPaths(dep.maps.lakes, mv).water || 'M0 0');
  }
  set(dep.mapGroup, 'transform', `translate(${R(-wrap180(p.heading - dep.builtHeading) * PAN_PER_DEG)} 0)`);
  set(dep.land, 'fill', mixColor(c.land, c.ground, 0.3));
  set(dep.lakes, 'fill', mixColor(mixColor(c.seaNear ?? c.sea, '#05061A', 0.35), c.sky2, 0.06));
  drawCity(dep.lamps, view, townsOn(p.daylight), 1, { set, show });
  // (Between their times the lamps are panned by the heading turned since: a lamp is a point, so off the nose the
  // next placing steps it a hair.)
  set(dep.lamps.node, 'transform', `translate(${R(-wrap180(p.heading - view.heading) * PAN_PER_DEG)} 0)`);
  // The ridge of towers, dark against the lights, their roofs catching the sky.
  if (dep.ridge) {
    const at = ridgeDrawn(sc.departureCity.ridge, { ...view, lat: spot.lat, lon: spot.lon, heading: p.heading, pyRad, aboveKm: aboveFt * 0.0003048 }, aboveFt);
    if (show(dep.ridge.g, at ? at.opacity : 0)) {
      set(dep.ridge.g, 'transform', at.transform);
      const haze = Math.round(Math.min(0.5, at.km / 60) * 20) / 20;
      set(dep.ridge.body, 'fill', mixColor(mixColor(c.land, '#0A0818', 0.4), c.sky3, haze));
      set(dep.ridge.roofs, 'fill', mixColor(mixColor(c.land, c.sky2, 0.45), c.sky3, haze));
      set(dep.ridge.lit, 'fill', CITY_LIGHT.sodium);
      set(dep.ridge.lit, 'fill-opacity', Math.round(townsOn(p.daylight) * 0.8 * 50) / 50);
    }
  }
}
// The water's colour at night under a city of lights (mixed in by the dark).
const WATER_NIGHT = '#04060B';
// The skyline comes out of the haze between 70 and 55 km.
const smoothSky = (km) => smooth((70 - km) / 15);

// The arrival's land as the approach draws it, for the icefjord to keep its bergs off (src/icefjord.js LAND_LOOKS): the
// ground under the approach's lights and the airfield's own, on the glass, straight ahead on the 3 degree slope.
export function iceLands(kit) {
  if (!kit?.airfield) return [];
  return LAND_LOOKS.map((ahead) => {
    const eye = ahead > -4 ? Math.max(1, eyeRatio((ahead / APPROACH_UNITS) * 318 + 50)) : 1;
    const p = { thresholdZ: ahead, eyeRatio: eye, arrivalLength: kit.length, arrivalShift: 0 };
    const shapes = [approachPaths(p, { natural: 'shore', grassOnly: true }).grass, airfieldDrawn(p, { ...kit.airfield, aprons: [], buildings: [], stands: [], tower: null }, 'approach').ground]
      .filter(Boolean).map((d) => d.slice(1, -1).split('L').map((q) => q.split(' ').map(Number)));
    return { ahead, eye, shapes };
  });
}

export function createWindscreen(container, { side: sideBox = null, sideHeld = () => false, full = () => false, airports = {}, scenery = null, touchdown = null, frame = null, seed = 0 } = {}) {
  // frame: the window frame's name (src/windscreen-art.js COCKPIT_FRAMES: the player's Window setting,
  // or ?frame=), the default (the gentle slant) if none; setFrame() changes it while playing.
  let cockpitShapes = cockpitFrame(frame);
  // seed: this flight's own variation (scene1/main.js gives it the systems' trafficSeed), for art
  // built once that may differ between flights: the icefjord's bergs and nothing else today.
  const { svg, n } = buildArt(container.ownerDocument, { iceLands: scenery?.icefjord ? iceLands(arrivalFacts(airports.arrival)) : [], terminalName: arrivalFacts(airports.arrival).name, taxiLights: Boolean(arrivalFacts(airports.arrival).airfield?.taxiLights), scenery: resolveScenery(scenery), frame: cockpitShapes, seed, sea: departureFacts(airports.departure).sea });
  container.replaceChildren(svg);
  const model = createSceneModel({ touchdown });
  const cache = new WeakMap();
  const set = (node, attr, value) => {
    let c = cache.get(node);
    if (!c) cache.set(node, (c = {}));
    const v = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value;
    if (c[attr] !== v) { c[attr] = v; node.setAttribute(attr, v); }
  };
  // The windows the camera looks through (groundDepthShown): the windscreen's (the full view's box
  // while it is on) and the side window's while it shows the world, set by the layout, not per frame.
  // What watches the page for us (the side window's place, the full view's layout). They let go on
  // their own when the windscreen they belong to is gone, but only when they next fire; stop() lets
  // go at once, for a caller that draws a new windscreen over this one (tools/frames.html rebuilds
  // one every time a value built into the art is turned).
  const watching = [];
  let mainView = COCKPIT_VIEW;
  let sideView = null;
  const views = () => (sideView ? [mainView, sideView] : [mainView]);
  // The side window shows the same world (a <use> of it), placed when the layout changes, not per
  // frame. Hidden (stacked layout), it drops the reference, so the browser keeps no copy up to date.
  const sideArt = sideBox ? buildSideArt(container.ownerDocument) : null;
  const side = sideArt?.n;
  // (Its copy of the world: a <use> a layer, sideWorldArt, given the world's transform and the fields' display
  // and opacity as draw writes them: mirrorSide.)
  const sideWorld = side ? sideWorldArt(container.ownerDocument, side.world, n.worldLayers) : null;
  const mirrorSide = (from, to, attrs) => {
    if (!to) return;
    const c = cache.get(from);
    for (const a of attrs) if (c?.[a] !== undefined) set(to, a, c[a]);
  };
  if (side) {
    sideBox.replaceChildren(sideArt.svg);
    const place = () => {
      if (!svg.isConnected) { observer.disconnect(); return; } // a new flight drew a new windscreen
      if (sideHeld()) return;
      // (An inner svg's own box would be its contents' box: the column's, scaled, says where it is.)
      const col = sideBox.getBoundingClientRect();
      const kx = col.width / SIDE_W;
      const ky = col.height / SIDE_H;
      const screen = svg.getBoundingClientRect();
      const dy = sideShift(screen, col);
      const o = SIDE_OUTSIDE;
      const outside = { left: col.left + o.x * kx, top: col.top + (o.y + dy) * ky, width: o.width * kx, height: o.height * ky };
      const box = sideViewBox(screen, outside);
      if (box) {
        set(side.shift, 'transform', `translate(0 ${dy})`);
        set(side.outside, 'viewBox', [box.x, box.y, box.width, box.height].map((v) => Math.round(v * 10) / 10).join(' '));
        for (const [use, id] of sideWorld.uses) set(use, 'href', `#${id}`);
        sideView = { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height };
      } else if (sideView) {
        sideView = null;
        for (const [use] of sideWorld.uses) {
          use.removeAttribute('href');
          cache.get(use).href = null;
        }
      }
    };
    const observer = new ResizeObserver(place);
    observer.observe(svg);
    observer.observe(sideBox);
    watching.push(observer);
  }
  // The full view: its viewBox for the box's shape, the glareshield along its bottom (no frame), the
  // higher sky and its stars; put back as the cockpit's when it ends. width, height: the picture's box (page px).
  let fullOn = false;
  function layout(width, height, on) {
    const vb = on ? fullViewBox(width, height) : null;
    fullOn = !!vb;
    mainView = vb ? { x0: vb.x, y0: vb.y, x1: vb.x + vb.width, y1: vb.y + vb.height } : COCKPIT_VIEW;
    const box = vb ?? { x: 0, y: 0, width: W, height: H };
    set(svg, 'viewBox', [box.x, box.y, box.width, box.height].join(' '));
    frameShapes(vb ? fullFramePaths(vb) : cockpitShapes);
    for (const node of n.compass) set(node, 'display', vb ? 'none' : 'inline');
    set(n.glass, 'clip-path', vb ? 'none' : n.glassClips[1]); // edge to edge, no panes (the glareshield's clip stays)
    // (The sky's fade: the full view's, with its higher sky, or the cockpit's, in the sky's colours as
    // last drawn, before the next frame: this runs after a frame's draw and before it is painted.)
    set(n.sky[0], 'fill', `url(#${n.skyFades[vb ? 1 : 0]})`);
    skyFill();
    for (const node of n.highStars) set(node, 'display', vb ? 'inline' : 'none');
    for (const node of [n.whiteout, n.dark]) for (const k of ['x', 'y', 'width', 'height']) set(node, k, box[k]);
  }
  function frameShapes(shapes) {
    for (const node of [n.frame, n.beaconTint, n.strobeTint]) set(node, 'd', shapes.frame);
    for (const node of [n.beaconEdge, n.strobeEdge]) set(node, 'd', shapes.panes);
    set(n.glareshield, 'd', shapes.glareshield);
    set(n.glareLine, 'd', shapes.glareLine);
    set(n.glassShape, 'd', glassClipPath(shapes.glareLine));
    set(n.paneShape, 'd', shapes.panes);
  }
  // Another window frame, at once (the Window setting, changed on the pause screen); the full view,
  // which has none, keeps its own until it ends.
  function setFrame(name) {
    cockpitShapes = cockpitFrame(name);
    if (!fullOn) frameShapes(cockpitShapes);
  }
  // The sky's colours (p.sky, top to horizon) on the fade in use: the cockpit's four, or the full view's
  // six (the two higher ones the top colour deepened, HIGH_SKY_DEEPER, deepest first), with the fade's
  // colours between them (skyFadeColours), worked out again only when the sky's colours or the view change.
  // (Before any frame is drawn, the night blue they were made with.)
  let skyColours = null;
  let skyFaded = '';
  let skyShown = null; // the fade as drawn: its stops' heights and colours
  const skyAt = (y) => {
    const { ys, colours } = skyShown;
    const i = ys.findIndex((v) => v >= y);
    return i < 0 ? colours.at(-1) : i === 0 ? colours[0] : mixColor(colours[i - 1], colours[i], (y - ys[i - 1]) / (ys[i] - ys[i - 1]));
  };
  function skyFill() {
    if (!skyColours) return;
    const key = `${fullOn}${skyColours.join('')}`;
    if (key === skyFaded) return;
    skyFaded = key;
    const colours = fullOn ? [...HIGH_SKY_DEEPER.map((d) => mixColor(skyColours[0], '#000000', d)).reverse(), ...skyColours] : skyColours;
    const faded = skyFadeColours(colours, fullOn ? FULL_SKY_STOPS : SKY_STOPS);
    skyShown = { ys: skyFadeYs(fullOn ? FULL_SKY_STOPS : SKY_STOPS), colours: faded };
    (fullOn ? n.fullSkyStops : n.skyStops).forEach((stop, i) => set(stop, 'stop-color', faded[i]));
  }
  // Laid out again when the box changes size and when the page's classes change (the full view
  // turning on or off: in a window where the box keeps its size, only that says so).
  const relayout = () => {
    if (!svg.isConnected) return false;
    const r = svg.getBoundingClientRect();
    layout(r.width, r.height, full());
    return true;
  };
  if (typeof ResizeObserver !== 'undefined') {
    const fullObserver = new ResizeObserver(() => { if (!relayout()) fullObserver.disconnect(); });
    fullObserver.observe(svg);
    watching.push(fullObserver);
  }
  const body = container.ownerDocument?.body;
  if (typeof MutationObserver !== 'undefined' && body) {
    const classObserver = new MutationObserver(() => { if (!relayout()) classObserver.disconnect(); });
    classObserver.observe(body, { attributes: true, attributeFilter: ['class'] });
    watching.push(classObserver);
  }
  // Let go of the page: after this the windscreen is still drawable, but nothing of it watches for a
  // resize or a class change any more. Only a caller that is about to replace it needs this.
  const stop = () => { for (const w of watching.splice(0)) w.disconnect(); };
  // The aurora's photo colours as drawn (light.auroraPhoto, in steps): null until first drawn.
  let auroraPhotoDrawn = null;
  // The second copy of a glow round the sun (glowTurn), inside its group: a turn away, while in view.
  const drawGlowTurn = (node, shift, half) => {
    const by = glowTurn(shift, half);
    set(node, 'display', by === null ? 'none' : 'inline');
    if (by !== null) set(node, 'transform', `translate(${R(by)} 0)`);
  };
  const show = (node, amount) => {
    set(node, 'display', layerShown(amount) ? 'inline' : 'none');
    set(node, 'opacity', Math.min(1, amount));
    return layerShown(amount);
  };
  // A deck's buckets of tops (rows of { whole: its whole paths, buckets: a group a bucket }), each as far
  // as it is kept: whole, gone, or between while it fades (the group's opacity, in fiftieths, so a fade
  // writes a node a few times a second). With every bucket whole, the row's whole paths instead.
  const bucketsDrawn = new WeakMap();
  // The deck's shade colour as last written to every far row's and every near row's shade paths.
  let shadeFill = null;
  let nearShadeFill = null;
  const drawBuckets = (rows, kept) => {
    if (!kept) return;
    const steps = kept.map((v) => Math.round(clamp01(v) * 50) / 50);
    const key = steps.join();
    if (bucketsDrawn.get(rows) === key) return;
    bucketsDrawn.set(rows, key);
    const whole = steps.every((v) => v === 1);
    for (const { whole: pair, buckets } of rows) {
      for (const node of pair) set(node, 'display', whole ? 'inline' : 'none');
      // (Each bucket's group faded as one: its tops thin towards what lies behind them.)
      buckets.forEach((g, b) => {
        const v = whole ? 0 : steps[b] ?? 1;
        set(g, 'display', v > 0 ? 'inline' : 'none');
        set(g, 'opacity', v);
      });
    }
  };
  const setText = (node, text) => {
    let c = cache.get(node);
    if (!c) cache.set(node, (c = {}));
    if (c.text !== text) { c.text = text; node.textContent = text; }
  };
  // A taxiway sign board: the location panel (where we are), then the direction panel (where we
  // turn, with its arrow on that side), laid out to fit the words, centred on the posts.
  function drawBoard(art, sign, amount = 1) {
    if (!show(art.g, sign ? amount : 0)) return;
    set(art.g, 'transform', sign.transform);
    const key = `${sign.here}|${sign.next}|${sign.dir}`;
    let c = cache.get(art.g);
    if (c.layout === key) return;
    c.layout = key;
    const locW = 26 + SIGN_CHAR * sign.here.length;
    const dirW = 26 + SIGN_CHAR * sign.next.length + 34;
    const x0 = -(locW + dirW + 4) / 2;
    set(art.locBorder, 'x', x0);
    set(art.locBorder, 'width', locW);
    set(art.loc, 'x', x0 + 3);
    set(art.loc, 'width', locW - 6);
    set(art.locText, 'x', x0 + locW / 2);
    setText(art.locText, sign.here);
    const dx = x0 + locW + 4;
    set(art.dir, 'x', dx);
    set(art.dir, 'width', dirW);
    const left = sign.dir === 'left';
    set(art.dirText, 'x', dx + dirW / 2 + (left ? 15 : -15));
    setText(art.dirText, sign.next);
    // The arrow, 26 wide, on the side of the turn, pointing that way.
    const ax = left ? dx + 8 : dx + dirW - 34;
    const arrow = left
      ? `M${ax} -62L${ax + 12} -73V-66H${ax + 26}V-58H${ax + 12}V-51Z`
      : `M${ax + 26} -62L${ax + 14} -73V-66H${ax}V-58H${ax + 14}V-51Z`;
    set(art.arrow, 'd', arrow);
    set(art.posts, 'd', `M${x0 + 10} 0V-40h6V0ZM${-x0 - 16} 0V-40h6V0Z`);
  }
  // The docking board: the words, the closing bar, the steering arrow, or STOP.
  function drawDockBoard(art, board, amount = 1) {
    if (!show(art.g, board ? amount : 0)) return;
    set(art.g, 'transform', board.transform);
    const stop = board.mode === 'stop';
    show(art.stop, stop ? 1 : 0);
    setText(art.top, board.top);
    setText(art.digits, board.digits ? `${board.digits} m` : '');
    if (show(art.bar, !stop && board.bar > 0.04 ? 1 : 0)) {
      const h = Math.max(2, DOCK_BAR.height * board.bar);
      set(art.bar, 'y', DOCK_BAR.bottom - h);
      set(art.bar, 'height', h);
    }
    show(art.left, board.arrow < 0 ? 1 : 0);
    show(art.right, board.arrow > 0 ? 1 : 0);
  }
  function drawRunwaySign(art, sign, amount = 1) {
    if (!show(art.g, sign ? amount : 0)) return;
    set(art.g, 'transform', sign.transform);
    const w = 26 + SIGN_CHAR * sign.text.length;
    set(art.panel, 'x', -w / 2);
    set(art.panel, 'width', w);
    set(art.text, 'x', 0);
    setText(art.text, sign.text);
    set(art.posts, 'd', `M${-w / 2 + 8} 0V-40h6V0ZM${w / 2 - 14} 0V-40h6V0Z`);
  }
  let floorOrder = '';
  let floorNearOrder = '';
  // A journey that changes its kind of tops (src/weather.js, only through a clear stretch): the other
  // kind's rows drawn from now on, the old ones hidden; n's names for the deck point at the new ones.
  const useDeck = (kind) => {
    const now = n.decks[kind];
    if (!now) return;
    set(n.decks[n.deckKind].group, 'display', 'none');
    set(now.group, 'display', 'inline');
    const { group: _group, ...names } = now;
    Object.assign(n, names);
    n.deckKind = kind;
    floorOrder = '';
    floorNearOrder = '';
    shadeFill = null;
    nearShadeFill = null;
  };
  let ceilingOrder = '';
  // A climb layer's rows (each a node in group), far first: moved and scaled in perspective
  // about the middle of the view, and put back in order when one wraps to the far end.
  const rowOrder = {};
  // (shown: how much of the whole layer shows, put on each row instead of on the group.)
  function drawRows(group, nodes, rows, key, each = null, shown = 1) {
    const order = rows.map((r) => r.row).join();
    if (order !== rowOrder[key]) {
      rowOrder[key] = order;
      for (const r of rows) group.append(nodes[r.row]);
    }
    for (const r of rows) {
      each?.(r);
      set(nodes[r.row], 'transform', `translate(${R(r.x)} ${R(r.y)}) scale(${r.scale.toFixed(4)}) translate(${-CX} 0)`);
      set(nodes[r.row], 'opacity', shown < 1 ? Number((r.opacity * shown).toFixed(3)) : R(r.opacity * 100) / 100);
    }
  }
  let fieldOrder = '';
  // An island's map (drawIslandMap): how it was last split, whether its glitter was on then.
  let islandMapSplit = { flags: {}, limit: { trees: 1, houses: 1 }, near: 0 };
  let islandMapGlint = false;
  // (Its two parts, far and near: their nodes, the view each was last worked out from, the frames since, where it is
  // drawn and the depth it is carried on at.)
  const islandMapParts = [[0, n.mapLayers, n.mapDots, n.mapGlintClip], [1, n.mapNear, n.mapDotsNear, n.mapGlintClipNear]].map(([want, layers, dots, glintClip]) => ({
    want, layers, dots, glintClip, nodes: n.mapIsland ? [...Object.values(layers ?? {}), ...Object.values(dots ?? {}), glintClip].filter(Boolean) : [], at: null, frames: 0, box: null, depth: 0,
  }));
  // (Their working out paced in real time, ISLAND_MAP_PER_S, by the scene model's clock, the two parts on one pace:
  // drawIslandMap.)
  const islandPace = createFramePace({ fps: ISLAND_MAP_PER_S });
  // (The view of its last move: a jump is judged against it, not against the last full working out, which may be up to
  // ISLAND_MAP_MOST moves old: at ×4 on a fast descent that was a burst of moves every eleven or so, the reviewer, 6 Dec.)
  let islandMovedAt = null;
  // The ground's near rows: the ground they are on ('fields' or 'below') and their order drawn.
  let nearHost = 'fields';
  let nearOrder = '';
  let nearShown = null;
  // The airfield's small things are worked out again only when they have moved (airfieldScheduler),
  // one scheduler a set; all of it again once a set starts drawing it.
  const afPick = { ap: airfieldScheduler(), taxi: airfieldScheduler() };
  function airfieldOn(prefix, on) {
    if (!on) afPick[prefix].reset();
    return on;
  }
  // The arrival's airfield (airfieldPaths' paths, or null for none) in the approach set ('ap') or the
  // taxi set ('taxi'), coloured by the light of the moment.
  // (grass: the field's grass when not the airfield's own, airfieldGrass: an island's, fieldGrass.)
  const afDrawn = {}; // (which of its paths have something in them, by prefix and name)
  let towerOver = false; // (whether the airfield's tower was put over the buildings over the gate's terminal, below)
  function drawAirfield(prefix, af, c, daylight = 1, natural = false, taxiLit = 0, grassOf = null) {
    const node = (k) => n[`${prefix}Af${k}`];
    // (Light concrete and dark glass, a touch of the haze: they stand out from the city's skyline. By
    // night, less the cockpit's daylight: the walls and roofs in the light's own terminal colours, the
    // glass lit like the windows.)
    const night = 1 - clamp01(daylight);
    const dusk = (day, dark) => (night > 0 ? mixColor(day, dark, night) : day);
    // (An airfield with natural grass (Montréal's) has it a muted green, as the town's parks,
    // airfieldGrass; mown strips, where an airfield has them, a shade lighter, less so as the light goes.)
    const grass = grassOf ?? airfieldGrass(c, natural);
    const fills = { Ground: grass, Mown: mixColor(grass, '#F2EDD8', 0.09 * clamp01(daylight)), Aprons: apronColour(c), Runways: c.runway, Walls: dusk(mixColor(AF_WALLS, c.sky3, 0.15), c.terminal),
      Glass: dusk(mixColor(AF_GLASS, c.sky0, 0.15), c.windows), Roofs: dusk(mixColor(AF_ROOFS, c.sky3, 0.15), c.bridge), Tower: dusk(mixColor(AF_WALLS, c.sky3, 0.1), c.terminal), TowerGlass: dusk(AF_GLASS, c.windows) };
    // (A path left undefined is kept as drawn, moved by its group's move: not due this frame.)
    const groupOf = (key) => Object.keys(AF_GROUPS).find((g) => AF_GROUPS[g].includes(key));
    const moved = (key) => (af && af[key] === undefined ? moveTransform(af.moves?.[groupOf(key)]) : '');
    // (The mown strips' path only shown on an airfield that has them: on the others, nothing more to paint.)
    if (!af || af.mown !== undefined) set(node('Mown'), 'display', af?.mown ? 'inline' : 'none');
    for (const [k, key] of [['Ground', 'ground'], ['Mown', 'mown'], ['Aprons', 'aprons'], ['Runways', 'runways'], ['Marks', 'marks'], ['Lights', 'lights'], ['Walls', 'walls'],
      ['Glass', 'glass'], ['Roofs', 'roofs'], ['Tower', 'tower'], ['TowerGlass', 'towerGlass'], ['Blue', 'blue'], ['Green', 'green'],
      ['NearWalls', 'nearWalls'], ['NearGlass', 'nearGlass'], ['NearRoofs', 'nearRoofs']]) {
      // (The taxiways' lights only where the art has them: a kit with taxiLights, from the air. The buildings over the
      // gate's terminal, on the taxi alone.)
      if (!node(k)) continue;
      if (!af || af[key] !== undefined) {
        set(node(k), 'd', (af && af[key]) || 'M0 0');
        afDrawn[prefix + k] = Boolean(af && af[key]);
      }
      // (An empty path isn't moved along; the buildings over the gate's terminal move as one, below.)
      if (!key.startsWith('near')) set(node(k), 'transform', afDrawn[prefix + k] ? moved(key) : '');
      if (af && fills[k.replace('Near', '')]) set(node(k), 'fill', fills[k.replace('Near', '')]);
    }
    // (Most airfields have no such buildings: nothing to paint or move then.)
    if (node('Near')) {
      const nearDrawn = afDrawn[`${prefix}NearWalls`];
      set(node('Near'), 'display', nearDrawn ? 'inline' : 'none');
      if (nearDrawn) set(node('Near'), 'transform', moved('nearWalls'));
      // (The tower stands over them too.)
      if (nearDrawn && !towerOver) for (const k of ['Tower', 'TowerGlass']) node('Fore').g.parentNode.insertBefore(node(k), node('Fore').g);
      towerOver ||= nearDrawn;
    }
    for (const k of ['Blue', 'Green']) if (node(k)) set(node(k), 'opacity', af ? taxiLit : 0);
    const { layers: planeFills, tails: tailFills } = planeColours(c, daylight);
    const planesMove = moved('planes');
    const drawPlanes = (layer, paths) => {
      set(layer.g, 'transform', planesMove);
      for (const key of PLANE_LAYERS) {
        if (!af || paths !== undefined) set(layer[key], 'd', paths?.[key] || 'M0 0');
        if (af) set(layer[key], 'fill', planeFills[key]);
      }
      layer.tails.forEach((tail, i) => {
        if (!af || paths !== undefined) set(tail, 'd', paths?.tails[i] || 'M0 0');
        if (af) set(tail, 'fill', tailFills[i]);
      });
    };
    drawPlanes(node('PlaneLayer'), af && af.planes === undefined ? undefined : af);
    if (n[`${prefix}AfFore`]) drawPlanes(n[`${prefix}AfFore`], af ? af.fore : null);
  }

  function update(view, state, dt) {
    return draw(model.step(view, state, dt), state);
  }
  // A passing aircraft: the plane (seen side on crossing, from below coming at us: its outline changes only with the
  // kind) and its trail, four segments, each fainter and thinner towards the old end.
  function drawPassing(plane, segments, q) {
    const k = q.scale.toFixed(3);
    set(plane, 'd', PLANE_ART[q.art]);
    // (Passing overhead, the plane fades before the top; its trail stays.)
    set(plane, 'opacity', q.plane.toFixed(3));
    set(plane, 'transform', `translate(${R(q.x)} ${R(q.y)}) rotate(${R(q.angle)}) scale(${q.mirror ? `-${k}` : k} ${k})`);
    segments.forEach((seg, i) => {
      const [x0, y0, x1, y1] = q.trail[i];
      set(seg, 'd', `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`);
    });
  }
  // The one coming at us, level: its underside, its length foreshortened (deep) along its way (slant), its wings flat
  // across; darker than the haze behind it, its trail no wider than its body.
  function drawBelly(art, q) {
    const front = q.art === 'front';
    set(art.plane, 'fill', front ? FRONT_FILL : '#F2F4F8');
    set(art.belly, 'display', front ? 'inline' : 'none');
    art.segments.forEach((seg, i) => set(seg, 'stroke-width', front ? (Math.min(2.6, 1.7 * q.scale) * (1 - 0.13 * i)).toFixed(1) : TRAIL_WIDTHS[i]));
    if (!front) return;
    const k = q.scale;
    const long = k * q.deep;
    set(art.belly, 'opacity', q.plane.toFixed(3));
    set(art.belly, 'transform', `matrix(${(long * q.slant[0]).toFixed(3)} ${(long * q.slant[1]).toFixed(3)} ${k.toFixed(3)} 0 ${R(q.x)} ${R(q.y)})`);
  }
  // The landmark's towers (a skylines family): far ones faded into the haze, their windows lit and
  // twinkling (opacity only), the neon signs in the neon light, the obstacle lights fading softly.
  function drawTowers(p, c) {
    const lights = p.cityLights ?? { twinkle: [], beacon: 1 };
    n.towerBands.forEach((band, i) => {
      const far = i === 0;
      set(band.body, 'fill', far ? mixColor(c.towerFar, c.haze, 0.35) : c.towerNear);
      const warm = far ? mixColor(c.windowsWarm, c.haze, 0.3) : c.windowsWarm;
      set(band.warm, 'fill', warm);
      set(band.cool, 'fill', far ? mixColor(c.windowsCool, c.haze, 0.3) : c.windowsCool);
      band.twinkle.forEach((node, k) => { set(node, 'fill', warm); set(node, 'opacity', Math.round((lights.twinkle[k] ?? 1) * 1000) / 1000); });
      set(band.signs[0], 'fill', c.signPink);
      set(band.signs[1], 'fill', c.signCyan);
    });
    for (const g of n.towerSigns) show(g, p.neonVisible ?? 0);
    set(n.towerBeacons, 'fill', c.beacon);
    set(n.towerBeacons, 'opacity', Math.round(lights.beacon * 1000) / 1000);
  }
  // Draws a scene (the model's step) as it is: update does both; tools/frames.html steps its own
  // model through a whole robot flight and draws only the moment it wants.
  function draw(p, state) {
    const c = p.colors;
    const amount = layerAmounts(p);
    set(svg, 'aria-label', p.label);
    // (The bank to a hundredth of a degree: in tenths, each step turned the whole outside at once, 1.25 px at the
    // windscreen's right and 2 px at its ends, rolling in and out of a turn and in the cruise's small wander.)
    set(n.world, 'transform', `translate(0 ${R(p.pitch * PITCH_PX + p.shakeY)}) rotate(${R2(-p.roll)} ${CX} ${HORIZON})`);
    mirrorSide(n.world, side?.world, ['transform']);
    skyColours = p.sky;
    skyFill();
    if (show(n.stars, amount.stars)) {
      set(n.starField, 'transform', `translate(${R(wrapTo(p.starShift, W) - W)} 0)`);
      // (The moon, once a turn: where the star field's copy in view had it, wrapped by a turn.)
      set(n.moonTurn, 'transform', `translate(${R(moonShift(p.starShift))} 0)`);
    }
    // The aurora: slid with the stars (wrapped a turn at a time: it is drawn three times, a turn
    // apart), each ribbon moved, stretched about its hem and faded (its own opacity is all of it).
    const clearSky = skyClear(p.whiteout);
    if (n.aurora) {
      const on = layerShown(amount.aurora);
      set(n.aurora, 'display', on ? 'inline' : 'none');
      if (on) {
        // (At its own bearing when the scenery gives one: auroraShift.)
        const at = Number.isFinite(p.auroraShift) ? p.auroraShift : p.starShift;
        set(n.auroraTurn, 'transform', `translate(${R(wrapTo(at + TURN_PX / 2, TURN_PX) - TURN_PX / 2)} 0)`);
        // Its colours: the family's own, or towards its photo's (light.auroraPhoto), redrawn only when
        // they have moved by a step (AURORA_PHOTO_STEPS a whole change: a few minutes' deepening).
        const photo = Math.round(clamp01(p.auroraPhoto ?? 0) * AURORA_PHOTO_STEPS) / AURORA_PHOTO_STEPS;
        if (n.auroraPaint && photo !== auroraPhotoDrawn) {
          auroraPhotoDrawn = photo;
          for (const { node, stops, own, photo: vivid } of n.auroraPaint) {
            // (The colour on its gradient's stops: the ends' fade, src/windscreen-art.js auroraArt.)
            const colour = photo > 0 ? mixColor(own[0], vivid[0], photo) : own[0];
            for (const stop of stops) set(stop, 'stop-color', colour);
            set(node, 'fill-opacity', Math.round((own[1] + (vivid[1] - own[1]) * photo) * 1000) / 1000);
          }
        }
        p.auroraRibbons.forEach((r, i) => {
          const node = n.auroraRibbons[i];
          if (!node) return;
          set(node, 'transform', `matrix(1 0 0 ${r.scale.toFixed(4)} ${R(r.x)} ${R(r.y * (1 - r.scale))})`);
          set(node, 'opacity', Math.round(r.opacity * clearSky * 1000) / 1000);
        });
      }
    }

    // The everyday sky's details (src/sky-details.js): each only while it shows.
    drawDetails(n, p, { set, show, R });
    // The tableaux (src/tableaux.js): the tall cloud and the night storm, each only while it shows.
    drawTableaux(n, p, c, { set, show, R, mix: mixColor });
    // The islands' full moon, its ocean and its streak (src/islands.js).
    if (n.sunSea && layerShown(amount.sunSea ?? 0)) {
      const windows = views().map((v, i) => ({ x0: v.x0, x1: v.x1, sill: i === 0 && fullOn ? v.y1 - FULL_SILL : v.y1 }));
      const below = Math.max(0, (p.sunElevation ?? 0) - SUN_PATH_LIFT);
      amount.sunSea *= sunPathInSight(windows, { below, drop: (p.oceanDrop ?? 0) + below, x: SUN_X + (p.sunShift ?? 0), roll: p.roll, down: p.pitch * PITCH_PX + (p.shakeY ?? 0), cx: CX, horizon: HORIZON });
    }
    drawIslands(n, p, c, amount, { set, show, mix: mixColor, R, wrapTurn: (x) => wrapTo(x + TURN_PX / 2, TURN_PX) - TURN_PX / 2 });
    // The small waves on the open sea, low down (src/sea-waves.js), in the scene's own sea colours.
    if (n.seaWaves) {
      const turned = (x) => wrapTo(x + TURN_PX / 2, TURN_PX) - TURN_PX / 2;
      const sunX = SUN_X + (p.sunShift ?? 0);
      drawSeaWaves(n.seaWaves, {
        ...seaWavesView(p, state),
        colour: mixColor(c.seaNear, c.seaHaze, 0.8),
        windows: views(), roll: p.roll, rise: p.pitch * PITCH_PX + (p.shakeY ?? 0),
        // (The sun's path, the moon's streak, and the low sun's strokes on the departure's own sea, n.glints.)
        glitters: [
          { x: sunX, reach: (n.sunSeaReach ?? 0) * 0.6, amount: amount.sunSea ?? 0 },
          { x: turned(p.moonShiftX ?? p.starShift ?? 0) + (p.moonX ?? 0), reach: 110, amount: amount.streak ?? 0 },
          { x: sunX, reach: 70, amount: (amount.below ?? 0) * (amount.sun ?? 0) * lowSunGlints(p.sunElevation) },
        ],
      }, { set, show });
    }
    // The dawn's glow mirrored on the sea under the real sun (windscreen-art.js n.seaGlow), over the ocean.
    if (n.seaGlow && show(n.seaGlow, Math.round((p.afterglow ?? 0) * clamp01(amount.ocean ?? 0) * 50) / 50)) {
      set(n.seaGlow, 'transform', `translate(${R(p.sunShift)} ${R(p.oceanDrop ?? 0)})`);
      set(n.seaGlow, 'fill', mixColor(c.sky3, c.sun, 0.35));
      drawGlowTurn(n.seaGlowTurn, p.sunShift, REAL_GLOW[0][0] * SEA_GLOW_WIDER);
    }
    // The city of lights round the departure, over the ocean (src/departure-city.js).
    if (n.depCity) drawDepartureCity(n, p, c, state, { set, show, views });
    // The dawn sea's cumulus in rows and their shadows (src/cumulus-sea.js), over the ocean drawn just now.
    if (n.cumulusSea) drawCumulus(n.cumulusSea, p, c, { set, show, mix: mixColor, seaAt: n.oceanBandList ? (px) => oceanAt(n.oceanBandList, c, p.oceanTint, px, mixColor) : null });
    // Ilulissat's icefjord (src/icefjord.js): the bay of icebergs on the arrival.
    drawIcefjord(n, p, c, amount, { set, show, mix: mixColor, R, cx: CX, horizon: HORIZON, ...(skyShown ? { skyAt } : {}) });
    // The autumn valley (src/valley.js).
    if (n.valley) drawValley(n, p, amount, { set, show, mix: mixColor, R, cx: CX, horizon: HORIZON, f: TAXI_FOCAL, glass: groundSidesShown(views(), p.roll, p.pitch * PITCH_PX + (p.shakeY ?? 0)) });

    set(n.sunGroup, 'transform', `translate(${R(p.sunShift)} 0)`);
    // The afterglow (a set's light.afterglow: the dusk's): warm and low where the sun went down, moved with it.
    if (n.afterglow && show(n.afterglow, Math.round((p.afterglow ?? 0) * 50) / 50)) {
      // (With the real sun, on the sea's dipped horizon, where its sun rises: src/islands.js oceanDrop.)
      set(n.afterglow, 'transform', `translate(${R(p.sunShift)} ${sceneryOf(state).sun ? R(p.oceanDrop ?? 0) : 0})`);
      set(n.afterglow, 'fill', mixColor(c.sky3, c.sun, 0.45));
      drawGlowTurn(n.afterglowTurn, p.sunShift, (sceneryOf(state).sun ? REAL_GLOW : AFTERGLOW)[0][0]);
    }
    if (show(n.sunGroup, amount.sun)) {
      for (const node of n.eclipseSun ? [n.sun] : [n.sun, n.sunHalo1, n.sunHalo2]) { set(node, 'fill', c.sun); set(node, 'cy', R(HORIZON - p.sunElevation)); }
      // (Under an eclipse the sun's glow and what is left of its disc are the eclipse's own: src/eclipse.js.)
      if (n.eclipseSun) set(n.sun, 'opacity', p.eclipse?.cover > 0 ? 0 : 1);
    }
    // The eclipse (src/eclipse.js): the sun's glow, the crown, the crescent, the moon, the planets, the shadow below and its far lit edge.
    // (The shadow and the far lit edge lie on the sea of clouds, drawn the dip lower up high: belowDrop.)
    if (n.eclipseSun) drawEclipse(n, p, c, { set, show, R, cx: CX, horizon: HORIZON, sunX: SUN_X, drop: belowDrop(p) });

    // (The kind of tops drawn, src/weather.js: turned over while none is drawn, so even with the deck hidden;
    // before the ground far below, whose boats go by the deck's outlines.)
    if (n.decks && p.deckTops && p.deckTops !== n.deckKind) useDeck(p.deckTops);
    // The ground far below (src/far-ground.js), under the mountains and the clouds. (Its night sea's boats go
    // with what of the sea of clouds lies over them, as drawn below: cover, read only while a boat shows.)
    let deckNow = null;
    const cover = n.nightSeaBoats ? (x, y) => deckCoverAt((deckNow ??= deckCoverOf(n, p, fullOn)), x, y) : null;
    // (And the sun's glints by day go with what of it lies over them only partly drawn: glintCover, read only while
    // they show.)
    const glintCover = n.farGroundGlints ? () => { const thin = deckFading((deckNow ??= deckCoverOf(n, p, fullOn))); return thin ? (x, y) => deckCoverAt(thin, x, y) : null; } : null;
    const farGround = drawFarGround(n, p, c, amount, { set, show, mix: mixColor, R, clear: clearSky, cover, glintCover, ...(skyShown ? { skyAt } : {}), jumps: state?.jumps, auroraPhoto: Math.round(clamp01(p.auroraPhoto ?? 0) * AURORA_PHOTO_STEPS) / AURORA_PHOTO_STEPS, wrapTurn: (x) => wrapTo(x + TURN_PX / 2, TURN_PX) - TURN_PX / 2 });

    // The hills (left) at their own bearing, the Alps (right) at theirs: each panned on its own.
    show(n.terrain, Math.max(amount.hills, amount.alps) > 0 ? p.terrainVisible : 0);
    set(n.farLeft, 'fill', c.far);
    set(n.farRight, 'fill', c.far);
    set(n.snow, 'fill', c.snow);
    set(n.nearLeft, 'fill', c.hills);
    set(n.nearRight, 'fill', c.hills);
    set(n.farRight, 'opacity', p.rightRangeVisible);
    set(n.nearRight, 'opacity', p.rightRangeVisible);
    // (Drawn three times a turn apart: moved by its shift wrapped to the turn nearest the view.)
    const leftAt = R(wrapPanorama(p.leftShift));
    const nice = p.coastArt === 'nice-bay';
    set(n.farWest, 'fill', c.far);
    set(n.nearWest, 'fill', c.hills);
    set(n.city, 'fill', mixColor(c.far, c.snow, 0.3));
    set(n.cityWindows, 'fill', c.windows);
    for (const node of [n.farLeft, n.nearLeft, n.snowLeft, n.farWest, n.nearWest, n.city, n.cityWindows]) {
      const west = node === n.farWest || node === n.nearWest || node === n.city || node === n.cityWindows;
      set(node, 'opacity', (west && !nice ? 0 : p.leftRangeVisible) * (node === n.cityWindows ? p.windowGlow : 1));
      set(node, 'transform', `translate(${leftAt} 0)`);
    }
    set(n.snowRight, 'opacity', p.rightRangeVisible);
    // A city's lights on the departure's horizon (Paris from Orly), at its bearing, lit at night.
    if (show(n.cityGlow, amount.cityGlow)) {
      set(n.cityGlow, 'transform', `translate(${R(wrapTo(p.glowShift + TURN_PX / 2, TURN_PX) - TURN_PX / 2)} 0)`);
      for (const node of n.cityGlowDomes) set(node, 'fill', c.windows);
      set(n.cityGlowLights, 'fill', c.windows);
      // The iron tower stands dark against the glow, unlit: its shape is free to draw, its night lighting is not
      // (docs/2026-11-09-world-and-scenes-decisions.md §7; Remy, 8 Dec 2026: "Eiffel: A dark silhouette, no lights"),
      // a shade lighter towards the horizon's haze, so it stands some way off (Remy, 8 Dec: "Tower: A shade lighter,
      // towards the haze").
      set(n.cityGlowTower, 'fill', mixColor(c.hills, c.sky3, 0.3));
      // (A flight with its departure's city of lights, New York's: no tower in its glow (the glow's art is Paris's from
      // Orly, its tower the Eiffel Tower's shape: a landmark), src/departure-city.js draws the city.)
      if (sceneryOf(state).departureCity) set(n.cityGlowTower, 'display', 'none');
      set(n.cityGlow, 'opacity', Math.min(1, amount.cityGlow));
    }
    // The right range shrinks and sinks towards the cloud floor as we climb (scaled around its middle).
    const rangeT = `translate(${R(RIGHT_RANGE_X + p.mountainShift)} ${R(HORIZON + p.rangeDrop)}) scale(${p.rangeScale.toFixed(3)}) translate(${-RIGHT_RANGE_X} ${-HORIZON})`;
    for (const node of [n.farRight, n.nearRight, n.snowRight]) set(node, 'transform', rangeT);
    const showCeiling = show(n.ceiling, p.ceilingVisible);
    const showFloor = show(n.cloudFloor, p.floorVisible);
    const showLand = show(n.land, p.landVisible);
    // (With an island behind us the small clouds' fade is on their rows, not on their group: Chrome paints a see-through
    // group as a picture of its own, and all that stands in front of it, the island's hills, houses and the runway, as more
    // of them, each again at every frame: a seventh of St Maarten's climb. The same picture, as one, costs what it did
    // before there was an island.)
    const cumulusByRow = n.leaving && layerShown(amount.cumulus);
    const showCumulus = show(n.cumulus, cumulusByRow ? 1 : amount.cumulus);
    const showCirrus = show(n.cirrus, amount.cirrus);
    // (The full view draws the sea of clouds' near rows level too: inFullView.)
    const deckBelow = fullOn ? 1 : p.floorBelow ?? 0;
    const clouds = showCeiling || showFloor || showLand || showCumulus || showCirrus ? cloudRowsDrawn(inFullView(p, fullOn)) : null;
    if (showCeiling) {
      set(n.ceiling, 'transform', `translate(0 ${R(p.ceilingY)})`);
      set(n.ceilingPuffs, 'transform', `translate(${R(wrapTo(p.cloudShift, W) - W)} 0)`);
      set(n.ceilingPuffs, 'fill', c.cloud);
      set(n.ceilingBase, 'fill', c.cloudShade);
      set(n.ceilingRowsGroup, 'fill', c.cloud);
      // Far rows first: when a row wraps back to the far edge, it moves to the back.
      const order = clouds.ceiling.map((r) => r.row).join();
      if (order !== ceilingOrder) {
        ceilingOrder = order;
        for (const r of clouds.ceiling) n.ceilingRowsGroup.append(n.ceilingRows[r.row]);
      }
      // The puffs hang down from each row's line: the floor's row, drawn upside down.
      for (const r of clouds.ceiling) {
        const node = n.ceilingRows[r.row];
        set(node, 'transform', `translate(${R(r.x)} ${R(r.y - p.ceilingY)}) scale(${r.scale.toFixed(4)} ${(-r.scale).toFixed(4)}) translate(${-CX} 0)`);
        set(node, 'opacity', R(r.opacity * 100) / 100);
      }
    }
    if (showFloor) {
      set(n.cloudFloor, 'transform', `translate(0 ${R(p.floorDrop)})`);
      set(n.floorPuffs, 'fill', c.cloud);
      // High up the sea of clouds flattens: its shade between the rows pales a little towards the tops'
      // white (0.15 at FL360; 0.45 until 20 Nov, when the deck's tops got open gaps between them and the
      // gaps had to read as dark by day).
      // (Well above the tops it gives way to the ground far below, which shows through the gaps between
      // them: deckOpen. Its own opacity, in the sea of clouds' group.)
      const baseOn = show(n.floorBase, n.farGround ? 1 - (p.deckOpen ?? 0) : 1);
      // (The old rug, n.deckKind 'small', in two tones: RUG_TONES.)
      const rug = n.deckKind === 'small';
      const tones = rug ? rugTones(c.cloud, c.cloudShade) : null;
      const deckShade = tones ? tones.shade : c.cloudShade;
      const baseMix = (p.deckSmall ? 0.45 : 0.15) * (1 - p.floorDetail) / (1 - FLOOR_FINEST);
      if (baseOn) set(n.floorBase, 'fill', mixColor(c.cloudShade, c.cloud, rug ? Math.max(baseMix, RUG_TONES.base) : baseMix));
      // (Its feet's rims, smallRow's FOOT_SAG, as much as its under-colour is drawn, in fiftieths.)
      if (tones) { const feet = rugFeet(n, p); set(n.cloudFloor, 'style', `--rug-grey:${tones.grey};--rug-feet:${feet};--rug-toes:${R2(1 - feet)}`); }
      // (Climbing, its solid underlay reaches only as far towards us as the deck: deckEdge.)
      const reach = deckEdge(p.floorReach);
      if (baseOn) set(n.floorBase, 'transform', reach === null ? 'translate(0 0)' : `translate(0 ${FLOOR_BASE_TOP}) scale(1 ${reach.toFixed(4)}) translate(0 ${-FLOOR_BASE_TOP})`);
      const rows = clouds.floor;
      // Far rows first: when a row wraps back to the far end, it moves to the back.
      const order = rows.map((r) => r.row).join();
      if (order !== floorOrder) {
        floorOrder = order;
        for (const r of rows) n.floorRowsGroup.append(n.floorRows[r.row]);
      }
      // The weather's cover (src/weather.js): each bucket of every row's tops drawn as far as it is kept.
      // (Drawn without the scene model, e.g. straight from sceneParams: the buckets its cover asks for.)
      const kept = p.deckBuckets ?? (p.deckKeep === undefined ? null : bucketTargets(p.deckKeep));
      if (n.floorBuckets) drawBuckets(n.floorBuckets, kept);
      for (const r of rows) {
        const node = n.floorRows[r.row];
        if (shadeFill !== deckShade) for (const shade of n.floorRowShades[r.row]) set(shade, 'fill', deckShade);
        set(node, 'transform', `translate(${R(r.x)} ${R(r.y - p.floorDrop)}) scale(${r.scale.toFixed(4)} ${(r.scale * r.squash).toFixed(4)}) translate(${-CX} 0)`);
        set(node, 'opacity', R(r.opacity * 100) / 100);
      }
      shadeFill = deckShade; // (every far row's shade has it now: written again only when it changes)
      // In a bank (and always in the full view), its near rows under us (hidden level: nothing to move then).
      if (show(n.floorNearGroup, deckBelow)) {
        set(n.floorNearGroup, 'fill', c.cloud);
        const near = clouds.floorNear;
        if (n.floorNearBuckets) drawBuckets(n.floorNearBuckets, kept);
        const nearOrder = near.map((r) => r.row).join();
        if (nearOrder !== floorNearOrder) {
          floorNearOrder = nearOrder;
          for (const r of near) n.floorNearGroup.append(n.floorNearRows[r.row]);
        }
        for (const r of near) {
          const node = n.floorNearRows[r.row];
          if (nearShadeFill !== deckShade) for (const shade of n.floorNearShades[r.row]) set(shade, 'fill', deckShade);
          set(node, 'transform', `translate(${R(r.x)} ${R(r.y - p.floorDrop)}) scale(${r.scale.toFixed(4)} ${(r.scale * r.squash).toFixed(4)}) translate(${-CX} 0)`);
          set(node, 'opacity', R(r.opacity * 100) / 100);
        }
        if (near.length === FLOOR_NEAR_ROWS) nearShadeFill = deckShade;
      }
    }
    // The climb inland: the hills of Provence below, hazier and bluer the higher we are.
    if (showLand) {
      const edge = R(HORIZON + p.landDrop);
      set(n.landBase, 'transform', `translate(0 ${edge})`);
      set(n.landHaze, 'transform', `translate(0 ${edge})`);
      const hills = [c.sage0, c.sage1].map((sage) => mixColor(sage, c.land, 0.3));
      set(n.landBase, 'fill', mixColor(hills[0], c.sky3, 0.35));
      set(n.landHaze, 'fill', mixColor(c.sky1, c.sky0, 0.3));
      set(n.landHaze, 'opacity', R(p.landHaze * 100) / 100);
      set(n.landHazeBand, 'transform', `translate(0 ${edge}) scale(1 ${R(8 + 40 * p.landHaze)})`);
      // (Its far edge lies on the ground far below once that shows: hazed with that ground's own far
      // colour, not the sky's, so no strip of sky shows between the two.)
      set(n.landHazeBand, 'fill', farGround ? mixColor(c.sky3, farGround.far, Math.min(1, amount.farGround)) : c.sky3);
      drawRows(n.landRowsGroup, n.landRows, clouds.land, 'land', (r) => {
        set(n.landRidges[r.row], 'fill', hills[r.row % 2]);
        set(n.landWoods[r.row], 'fill', mixColor(c.woods, c.land, 0.25));
      });
    }
    if (showCumulus) {
      set(n.cumulus, 'fill', c.cloud);
      drawRows(n.cumulus, n.cumulusRows, clouds.cumulus, 'cumulus', (r) => set(n.cumulusShades[r.row], 'fill', c.cloudShade), cumulusByRow ? amount.cumulus : 1);
    }
    if (showCirrus) {
      set(n.cirrus, 'fill', c.cloud);
      drawRows(n.cirrus, n.cirrusRows, clouds.cirrus, 'cirrus');
    }
    if (show(n.contrail, amount.contrail)) drawPassing(n.contrailPlane, n.contrailSegments, p.trafficPose);
    // The aircraft the crew point at (SET sighting): the same, drawn by art made as they are first needed.
    const called = p.sightings ?? [];
    while (n.sightings.length < called.length) n.addSighting();
    n.sightings.forEach((art, i) => {
      const s = called[i];
      if (show(art.group, s ? s.amount : 0)) {
        drawPassing(art.plane, art.segments, s.pose);
        drawBelly(art, s.pose);
      }
      if (art.lights) drawTrafficLights(art.lights, s?.lights, { set, show, R });
    });

    // The arrival: the city on the horizon, the fields streaming below, the landing runway ahead.
    if (show(n.paris, p.parisVisible)) {
      // Smaller and nearer the nose far out, growing as we close in (a transform only).
      set(n.paris, 'transform', parisTransform(p.parisShift, p.parisScale, p.parisPivotX));
      if (n.landmark) drawTowers(p, c);
      else {
        set(n.parisCity, 'fill', mixColor(c.far, c.sky3, 0.2));
        set(n.parisDome, 'fill', c.snow);
        set(n.ironTower, 'fill', c.hills);
      }
    }
    // The scenery's far peak (Snæfellsjökull): at its bearing, its size by the distance, its
    // foot sinking towards the clouds high up (a transform only); the far colour and the snow.
    if (n.peak && show(n.peak, amount.peak)) {
      set(n.peak, 'transform', `translate(${R(CX + p.peakShift)} ${R(HORIZON + p.peakDrop)}) scale(${(p.peakW / 200).toFixed(4)} ${(p.peakH / 100).toFixed(4)})`);
      if (n.peakCrowns) {
        // (A wooded hill in autumn, hazed by its distance: src/windscreen-art.js hillPaths.)
        const k = Math.round((p.peakHaze ?? 0) * 20) / 20;
        // (Over a town of blocks, a ground's town (an urban treatment's), the hill drawn towards its light
        // ground: a dark olive dome on it read as a heap of leaves.)
        const town = sceneryOf(state).ground?.town?.base;
        const olive = c.olive ?? c.hills;
        const body = mixColor(town ? mixColor(olive, town, 0.3) : olive, c.far, k);
        set(n.peakBody, 'fill', body);
        // (Its wooded foot slopes in the town's tones, a little of the hill's in them.)
        set(n.peakFoot, 'fill', mixColor(mixColor(town ?? c.ground, olive, town ? 0.35 : 0.5), c.far, k));
        // (Its side away from the low sun a little darker: hillPaths' shade.)
        set(n.peakShade, 'fill', mixColor(body, '#2E3020', 0.22));
        // (The crowns muted towards the ground, as the city's trees are: a hillside of autumn trees, not paint.)
        [c.maple, c.flame, c.gold].forEach((col, i) => set(n.peakCrowns[i], 'fill', mixColor(mixColor(col ?? c.hills, c.olive ?? c.ground, town ? 0.55 : 0.5), c.far, k)));
      } else {
        set(n.peakBody, 'fill', mixColor(c.far, c.hills, 0.4));
        set(n.peakSnow, 'fill', c.snow);
      }
    }
    // (An island's map, in two parts (src/arrival-map.js mapSplit): what lay nearer than MAP_SPLIT_PX under the horizon
    // when it was split, and the rest, far off, with most of the map's points and dots. Each part is worked out a few
    // times a second and carried on in between by one transform (mapDrift, true at the middle of its depth on the
    // glass), and worked out again whenever carrying it on would put any of it more than DRIFT_MOST_PX from where it is
    // (mapDriftError over where it is drawn: by the distance flown, the turn, the height and the sea's dip, so the same
    // at 30 frames a second or at ×4; in a turn a little more, driftMost), at the latest every ISLAND_MAP_MOST frames; the far part's working out splits
    // the map again. Both at once when the glitter comes or goes.
    // The map is seen from where we are led on between the flight's steps (mapSpot), and moved at an even
    // ISLAND_MAP_PER_S times a second of real time (the scene model's clock, as the departure city's lamps): moved every
    // frame, Chrome draws its big shapes again every frame, about 20 points of one core at the turn onto the final
    // (measured: docs/2026-12-06-island-smooth/); at the flight's ten steps a second, as before, it stood still for five
    // frames and jumped. Between its moves nothing of it is written. At once, whatever its time, on its first drawing, when
    // the glitter comes or goes, and when the picture has jumped since its last move (ISLAND_AT_ONCE: a chapter's start, a
    // skip, the heading taken at once).)
    const partDue = (part, view, glint) => {
      if (!part.at || glint !== islandMapGlint) return true;
      part.frames++;
      return part.frames >= ISLAND_MAP_MOST || mapDriftError(sceneryOf(state).arrivalMap, part.at, view, part.box, part.depth) > driftMost(part.at, view, part.frames);
    };
    const islandMoves = (map, view, glint) => {
      const clock = Number.isFinite(p.drawClock) ? p.drawClock * 1000 : null;
      if (clock === null) return true;
      const [far] = islandMapParts;
      const now = !far.at || !islandMovedAt || glint !== islandMapGlint || islandFar(islandMovedAt, view);
      if (!islandPace.due(clock, now)) return false;
      islandMovedAt = { lat: view.lat, lon: view.lon, heading: view.heading, eye: view.eye };
      return true;
    };
    // (An island's colours, its haze by the map's distance: set when it is split. Far off, its water's own colours go
    // towards the open sea's as well (mapGlance, ISLAND_GLANCE: seen at a glance across it, shallow water shows the sky's
    // reflection as the sea does, its floor hardly), and the beach's line round the land thins (ISLAND_BEACH_FAR), so the
    // first sight is a low green land in a faint paler sea, not a pale wedge with a tan line; the land keeps its green further:
    // ISLAND_LAND_HAZE.)
    const islandColours = (map) => {
      const fills = islandFills(c, map, state, p.oceanTint);
      for (const nodes of [n.mapLayers, n.mapNear]) {
        for (const [k, node] of Object.entries(nodes ?? {})) {
          set(node, 'fill', fills[k]);
          if (k === 'land') {
            set(node, 'stroke', fills.beach);
            set(node, 'stroke-width', Math.round(MAP_BEACH_PX * (1 - ISLAND_BEACH_FAR * fills.far) * 100) / 100);
          }
        }
      }
      for (const nodes of [n.mapDots, n.mapDotsNear]) for (const k of MAP_DOTS) if (nodes) set(nodes[k], 'fill', fills[k]);
    };
    // (One part of an island's map worked out and written: its layers' outlines, its water's glitter outline, its
    // dots; where it is drawn and the depth it is carried on at kept.)
    const islandPart = (part, map, view, glint) => {
      const only = { ...islandMapSplit, want: part.want };
      const lines = mapPaths(map, { ...view, box: true }, only);
      for (const [k, node] of Object.entries(part.layers ?? {})) set(node, 'd', lines[k] || 'M0 0');
      if (part.glintClip && glint) set(part.glintClip, 'd', (lines.glint ?? `${lines.platform ?? ''}${lines.landHoles ?? ''}${lines.deep ?? ''}`) || 'M0 0');
      if (part.dots) {
        const dots = mapDots(map, view, only);
        for (const k of MAP_DOTS) set(part.dots[k], 'd', dots[k] || 'M0 0');
      }
      for (const node of part.nodes) set(node, 'transform', '');
      part.at = view;
      part.frames = 0;
      part.box = lines.box ?? null;
      part.depth = part.box ? Math.max((view.drop ?? 0) + 1, (part.box[1] + part.box[3]) / 2) : DRIFT_DEPTH_PX;
    };
    const carry = (part, map, view) => {
      const t = mapDrift(map, part.at, view, part.depth, part.box);
      for (const node of part.nodes) set(node, 'transform', t);
    };
    const across = () => shownAcross(views(), p.roll, p.pitch * PITCH_PX + (p.shakeY ?? 0));
    const drawIslandMap = (map, glint) => {
      const view = { ...mapSpot(p, state), heading: p.heading, eye: p.eyeRatio ?? 1, cx: CX, horizon: HORIZON, focal: TAXI_F, fieldEye: FIELD_EYE, mApp: M_APP, drop: p.mapDrop ?? 0, glint, across: null, glintAcross: null };
      if (p.landingDrawer && !p.arrivalTaxi) {
        view.across = across();
        if (glint) view.glintAcross = [-1, 1].map((k) => SUN_X + (p.sunShift ?? 0) + k * (n.sunSeaReach + ACROSS_MARGIN_PX));
      }
      if (n.mapGlint) set(n.mapGlint, 'display', glint ? 'inline' : 'none');
      if (!islandMoves(map, view, glint)) return;
      const [far, near] = islandMapParts;
      const whole = partDue(far, view, glint);
      if (whole) {
        // (Split where the ground is MAP_SPLIT_PX under the horizon, its depth under the sea's dip undone.)
        const down = FIELD_EYE * Math.max(1, view.eye) * M_APP;
        const plain = MAP_SPLIT_PX > view.drop + 1 ? Math.sqrt(MAP_SPLIT_PX ** 2 - view.drop ** 2) : 1;
        const split = mapSplit(map, view, down / plain);
        const seen = mapDotsSeen(map, view);
        islandMapSplit = { flags: split.flags, limit: mapDotLimits(map, view, seen), near: split.near, seen };
        islandPart(far, map, view, glint);
        islandColours(map);
      } else carry(far, map, view);
      // (The near part: worked out with the far one, or again when it is due, or carried on; once empty, written empty
      // once.)
      if (islandMapSplit.near > 0 || near.box) {
        if (whole || partDue(near, view, glint)) islandPart(near, map, view, glint);
        else carry(near, map, view);
      }
      islandMapGlint = glint;
    };
    // The arrival's map (src/arrival-map.js): the city and the water seen from where we are. In the fields' group (a
    // city's, a river's), or (an island's, n.mapIsland) a layer of its own over the ocean, from the island's first
    // sight high in the descent (p.islandMap): drawIslandMap.
    const drawArrivalMap = (dark) => {
      const { arrivalMap: map, ground: mapGround } = sceneryOf(state);
      if (n.mapIsland) {
        drawIslandMap(map, Boolean(n.mapGlint) && layerShown(amount.sunSea ?? 0));
        return;
      }
      const view = { lat: state.lat, lon: state.lon, heading: p.heading, eye: p.eyeRatio ?? 1, cx: CX, horizon: HORIZON, focal: TAXI_F, fieldEye: FIELD_EYE, mApp: M_APP };
      const lines = mapPaths(map, view);
      const mc = mapColours(c, mixColor);
      set(n.mapCityClip, 'd', lines.city || 'M0 0');
      // (A ground's town, an urban treatment's: its own street colour under its blocks.)
      // (Warmed a little by the low light's band, TOWN_WARM: far off, where its rows fade into it, it
      // read cool and foggy under a sunset.)
      set(n.mapCity, 'fill', mapGround?.town?.base ? mixColor(mapGround.town.base, c.sky3, TOWN_WARM) : mc.city);
      for (const { patches } of [...(n.cityTextureRows ?? []), ...(n.cityTextureNear ?? [])]) patches.forEach((node, i) => node && set(node, 'fill', mc.trees[i]));
      set(n.mapWater, 'd', lines.water || 'M0 0');
      // (Under a city of lights the water goes black at night, as Remy's night sheet drew it: the lit shores
      // and the city's lamps read against it.)
      set(n.mapWater, 'fill', n.nightCity ? mixColor(mc.water, WATER_NIGHT, Math.round(dark * 0.8 * 50) / 50) : mc.water);
    };
    // (Nor under Ilulissat's bay once its water covers it whole: waterCovers.)
    const fieldsOn = show(n.fields, (n.mapIsland && Number.isFinite(p.islandMap)) || (n.iceNear && waterCovers(p, amount)) ? 0 : p.fieldsVisible);
    mirrorSide(n.fields, sideWorld?.fields, ['display', 'opacity']);
    if (fieldsOn) {
      // The dark over a ground whose colours are fixed (shapes.ground.darkens): the light's own land colour
      // over the fields (and the town), by how dark it is (none at the sunset's daylight), in fiftieths.
      const dark = n.fieldsDark ? fieldsDarkAt(p.daylight, sceneryOf(state).ground.darkens) : 0;
      if (n.fieldsDark && show(n.fieldsDark, dark)) set(n.fieldsDark, 'fill', c.land);
      if (n.mapCityDark && show(n.mapCityDark, dark)) set(n.mapCityDark, 'fill', c.land);
      // (The haze where the ground meets the sky, mixed from the ground's own base: the fields' green, the lava's grey;
      // as dark as the fields under their veil.)
      set(n.fieldHaze, 'fill', mixColor(mixColor(c.sky3, c.fieldBase, 0.3), c.land, dark));
      set(n.fieldHaze2, 'fill', mixColor(mixColor(c.sky3, c.fieldBase, 0.6), c.land, dark));
      // The valley's hills on this ground (src/valley-towns.js): wooded, in the light's own colours, as dark as
      // the fields under their veil.
      if (n.hills) {
        // (At dusk and night their sunward slopes catch a little of the sky's last light, a touch paler than the
        // dark fields, and their shaded slopes go darker than them: so the hills read as shapes, not a plate.)
        const wood = mixColor(mixColor(mixColor(c.spruce2 ?? c.hills, c.beech ?? c.hills, 0.35), c.land, dark * 0.5), c.sky3, 0.22 * dark);
        const down = (FIELD_EYE * Math.max(1, p.eyeRatio ?? 1) * M_APP) / 1000;
        drawHills(n.hills, { lat: state.lat, lon: state.lon, heading: p.heading, cx: CX, horizon: HORIZON, pan: TAXI_F, down },
          { body: wood, shade: mixColor(mixColor(wood, c.land, 0.5), '#000000', 0.35 * dark), crowns: mixColor(mixColor(c.russet ?? c.hills, c.gold ?? c.hills, 0.4), c.land, 0.35 + dark * 0.4) }, 1, { set, show });
      }
      // The towns' lights on this ground (src/valley-towns.js), in the approach's own depth as the map's water.
      if (n.townsLow) {
        const on = townsOn(p.daylight);
        const amount = lowTownsAt(state.altitude ?? 0, sceneryOf(state).clouds.arrival.base);
        const down = (FIELD_EYE * Math.max(1, p.eyeRatio ?? 1) * M_APP) / 1000;
        drawTownsFrom(n.townsLow, { lat: state.lat, lon: state.lon, heading: p.heading, cx: CX, horizon: HORIZON, pan: TAXI_F, down }, on, amount, { set, show });
      }
      // The city of lights (src/city-lights.js): its glow in the sky, its skyline, its lamps tile by tile, in the
      // approach's own depth as the map's water, on with the dark and under the arrival's cloud as the towns'.
      if (n.nightCity && !n.mapIsland) drawNightCity(n, p, c, state, { set, show, views });
      // A city's carpet of lights takes its colours from the light (the fields and patches keep theirs,
      // but a snowfield's base, baseFrom, follows the light too).
      if (n.snowBase) set(n.fieldBase, 'fill', c.fieldBase);
      if (n.cityRows) {
        set(n.fieldBase, 'fill', c.cityGround);
        if (n.cityRiver) { set(n.cityRiver, 'fill', c.river); set(n.cityRiver, 'transform', `translate(${R(p.arrivalShift)} 0)`); }
        for (const row of n.cityRows) {
          set(row.streets, 'fill', c.street);
          set(row.avenues, 'fill', c.windowsWarm);
        }
      }
      if (n.arrivalMap && !n.mapIsland) drawArrivalMap(dark);
      const rows = p.fieldRows;
      const stretch = n.cityTextureRows ? townStretch(p.grounded ? 0 : p.height ?? TOWN_STRETCH_FT) : 1;
      const order = rows.map((r) => r.row).join();
      if (order !== fieldOrder) {
        fieldOrder = order;
        for (const r of rows) n.fieldRowsGroup.append(n.fieldRows[r.row]);
        if (n.cityTextureRows) for (const r of rows) n.cityTexture.append(n.cityTextureRows[r.row].row);
      }
      for (const r of rows) {
        const node = n.fieldRows[r.row];
        // (Each row at its own sideways place, slideGround; a city's rows all at the arrival's, so
        // its lights stay clear of its river, one shape slid by that.)
        const rowShift = n.cityRows || !Number.isFinite(r.shift) ? p.arrivalShift : r.shift;
        set(node, 'transform', `translate(${R(CX + rowShift)} ${R(r.y)}) scale(${r.scale.toFixed(4)}) translate(${-CX} 0)`);
        set(node, 'opacity', R(r.opacity * 100) / 100);
        // (The city's own rows, where the map's town is: moved with the field row of the same number,
        // all at the arrival's shift, as a city's are: each at its row's own slide, the town's narrower
        // rows slid off the middle of the view in the turn onto the final, leaving its plain ground.)
        const town = n.cityTextureRows?.[r.row];
        if (town) {
          set(town.row, 'transform', `translate(${R(CX + p.arrivalShift)} ${R(r.y)}) scale(${(r.scale * stretch).toFixed(4)} ${r.scale.toFixed(4)}) translate(${-CX} 0)`);
          set(town.row, 'opacity', Math.round(r.opacity * townDetail(1 / r.scale) * 40) / 40);
        }
      }
    }
    if (n.mapIsland) {
      if (show(n.arrivalMap, p.islandMap ?? 0)) {
        drawArrivalMap(0);
        // The island's hills (Bermuda → St Maarten's: src/valley-towns.js), standing on its map in its own depth, in the
        // island's greens, gone towards the haze far off as its land is (mapHaze, ISLAND_LAND_HAZE).
        if (n.hills) {
          const map = sceneryOf(state).arrivalMap;
          const spot = mapSpot(p, state);
          drawHills(n.hills, { ...spot, heading: p.heading, cx: CX, horizon: HORIZON, pan: TAXI_F, down: (FIELD_EYE * Math.max(1, p.eyeRatio ?? 1) * M_APP) / 1000, drop: p.mapDrop ?? 0 },
            islandHillFills(c, map, spot), 1, { set, show });
        }
      } else for (const part of islandMapParts) part.at = null;
      // The city of lights on the island's map (St Maarten → Panama's), over its land where the map draws it; gone with it.
      if (n.nightCity) drawNightCity(n, p, c, state, { set, show, views }, { ...mapSpot(p, state), drop: p.mapDrop ?? 0, shown: p.islandMap ?? 0 });
    }
    // The low haze under the sun over an island's sea (sunSea.haze): with its map, under the sun, on the sea's horizon.
    if (n.sunHaze && show(n.sunHaze, Math.round((p.islandMap ?? 0) * clamp01(p.sunVisible ?? 0) * 50) / 50)) {
      set(n.sunHaze, 'transform', `translate(${R(SUN_X + (p.sunShift ?? 0))} ${R(HORIZON + (p.mapDrop ?? 0))})`);
      const haze = mixColor(c.sky3, '#FFFFFF', 0.45);
      for (const node of n.sunHazeBands) set(node, 'fill', haze);
    }
    if (show(n.approachSet, p.approachVisible)) {
      // (Over an island's map, off the final (the base, the turn in), the approach picture has us on the runway's
      // extended centreline while the map is where it really is: the set moved so its threshold sits on the map's, far
      // out only (islandApproachFix). On the final the two agree.)
      const [fixX, fixY] = islandApproachFix(p, sceneryOf(state).arrivalMap, state);
      set(n.approachSet, 'transform', `translate(${R(p.arrivalShift + fixX)} ${R(fixY)})`);
      // (An airfield with natural grass has its approach grass's edges natural too.)
      const mown = naturalField(p.arrivalField ?? arrivalOf(state).airfield);
      set(n.apGrass, 'fill', airfieldGrass(c, mown));
      set(n.apRunway, 'fill', islandRunway(c, sceneryOf(state).arrivalMap, p.thresholdZ));
      // On the ground at the arrival the runway is the taxi set's to draw (landingDrawer), above its grass.
      const runwayHere = !p.landingDrawer;
      const a = approachPaths(p, { natural: naturalEdge(sceneryOf(state), p.arrivalField ?? arrivalOf(state).airfield), grassOnly: !runwayHere });
      // (An island's map draws the land and the water round the runway itself (its land, New York → Bermuda's): no
      // strip of grass under the final.)
      if (sceneryOf(state).arrivalMap?.land?.length) a.grass = '';
      for (const [key, node] of [['grass', n.apGrass], ['runway', n.apRunway], ['marks', n.apMarks], ['edge', n.apEdge],
        ['threshold', n.apThreshold], ['lights', n.apLights], ['lightsRed', n.apLightsRed], ['flash', n.apFlash], ['papiBox', n.papiBox], ['papiWhite', n.papiWhite], ['papiRed', n.papiRed]]) {
        set(node, 'd', (key === 'grass' || runwayHere ? a[key] : '') || 'M0 0');
      }
      // (A runway whose edge lights show from far off: faded in, a.edgeFade.)
      if (runwayHere && Number.isFinite(p.edgeLightsPx)) set(n.apEdge, 'opacity', a.edgeFade);
      // The airfield round it (the arrival kit's), seen from the air; on the ground the taxi set's.
      const V = arrivalViewOf(p);
      if (airfieldOn('ap', runwayHere)) drawAirfield('ap', arrivalAirfield(p.arrivalField ?? arrivalOf(state).airfield, viewPt(V), viewProj(V, p.mapDrop), V.near, p.runwayScale, V.h, afPick.ap), c, p.daylight, mown, taxiLightsShown(p.daylight, p.eyeRatio ?? 1, (p.thresholdZ ?? 0) / APPROACH_UNITS), fieldGrass(c, sceneryOf(state).arrivalMap, mown, fieldDark(sceneryOf(state), p.daylight)));
      else drawAirfield('ap', null, c, p.daylight);
    }

    // The ground below at the departure: the land (the airport's grass near the ground, the land's
    // colour as the hills inland have it higher up, so neither the grass fading nor the hills coming
    // in tint it), and the sea where it really is, seen from where we are (seaPaths), over the hills.
    // (On the departure's ground the grass of the taxi view or of the take-off view covers it all: not drawn.)
    const covered = (p.taxiVisible >= 1 && (p.taxiGround ?? 1) >= 1) || (layerShown(amount.runway) && p.runwayGrass >= 0.999);
    const below = show(n.below, covered ? 0 : amount.below) ? seaPaths(departureOf(state).sea?.horizon ? { ...p, across: across() } : p, departureOf(state)) : null;
    let belowLand = c.grass;
    if (below) {
      belowLand = p.seaward === false ? mixColor(c.land, c.hills, 0.3) : coastLand(c, departureOf(state), heightOverDeparture(state), p.daylight);
      set(n.belowLand, 'fill', belowLand);
      set(n.town, 'fill', c.windows);
      set(n.town, 'opacity', p.windowGlow);
      set(n.town, 'd', below.towns || 'M0 0');
    }
    // The island we take off from (src/leaving-island.js), in the view its runway is drawn in.
    const leaving = Boolean(n.leaving) && Number.isFinite(p.leaving);
    if (n.leaving) {
      const dep = departureOf(state);
      const amountLeft = leaving ? p.leaving : 0;
      const view = amountLeft > 0 ? { ...leavingView(p, dep), deep: groundDepthShown(views(), p.roll, p.pitch * PITCH_PX + (p.shakeY ?? 0)) } : null;
      const kit = view && leavingKit(p, state, dep);
      const side = view && across();
      if (show(n.leaving.node, view && leavingInView(kit, view, side) ? amountLeft : 0)) {
        const { map } = sceneryOf(state).departureIsland;
        const spot = mapSpot(p, state);
        const air = (p.daylight ?? 1) < 1 ? Math.round(airOf(view.h) * 40) / 40 : 1;
        const light = [air, ...Object.values(c), p.oceanTint?.colour, p.oceanTint?.amount?.toFixed(2), (p.daylight ?? 1).toFixed(3), Math.round(spot.lat * 200), Math.round(spot.lon * 200)].join();
        drawLeaving(n.leaving, kit, view, { set, across: side, light, colours: () => {
          const hill = islandHillFills(c, map, spot);
          const fills = islandFills(c, map, spot, p.oceanTint, clamp01(LOW_SUN_SHALLOWS * (1 - (p.daylight ?? 1))), air);
          return { ...fills, beachPx: MAP_BEACH_PX * (1 - ISLAND_BEACH_FAR * fills.far), field: fieldGrass(c, map, naturalField(airportsOf(state).departure?.look?.airfield)), hill: fills.land, hillShade: hill.shade, crowns: hill.crowns };
        } });
      } else if (!(amountLeft > 0)) n.leaving.free();
    }
    // The ground's near rows (groundNearRows), on the ground in view: the arrival's (under its far
    // rows) or the departure's land (under its towns and its sea); the ones the camera shows.
    const nearOn = groundNearOn(amount, Boolean(below));
    // (A flight that changes family on the way: on the departure's ground, its own family's near rows,
    // n.groundNearDep; the arrival's, the second's. Each group keeps its own order of rows.)
    const depNear = Boolean(n.groundNearDep) && Boolean(nearOn) && nearOn !== 'fields';
    const nearGroup = depNear ? n.groundNearDep : n.groundNear;
    const nearRows = depNear ? n.groundNearDepRows : n.groundNearRows;
    if (n.groundNearDep) show(depNear ? n.groundNear : n.groundNearDep, 0);
    if (nearShown !== null && nearGroup !== nearShown) { nearHost = null; nearOrder = ''; }
    nearShown = nearGroup;
    if (nearOn && nearOn !== nearHost) ({ fields: n.fieldsNearSlot, land: n.landNearSlot, below: n.belowNearSlot })[nearOn].append(nearGroup);
    if (nearOn) nearHost = nearOn;
    // (Not worked out while the fields they are in are hidden: over an island's map, all the way in.)
    if (show(nearGroup, nearOn && p.groundNear?.length ? 1 : 0) && (nearOn !== 'fields' || fieldsOn)) {
      const deepest = groundDepthShown(views(), p.roll, p.pitch * PITCH_PX + (p.shakeY ?? 0));
      const drop = nearOn === 'land' ? p.landDrop ?? 0 : 0;
      const down = p.pitch * PITCH_PX + (p.shakeY ?? 0);
      const city = n.groundNearCity;
      const cover = nearOn === 'fields' ? farCover(p.fieldRows, FIELD_ROW_DEPTH, city ? { reach: CITY_REACH, wide: groundWidthShown(views(), p.roll, down), shift: p.arrivalShift } : {}) : nearOn === 'land' ? farCover(clouds?.land, LAND_ROW_DEPTH) : [];
      const drawn = groundNearDrawn(drop ? p.groundNear.map((r) => ({ ...r, y: r.y + drop })) : p.groundNear, deepest, cover);
      const order = drawn.map((r) => r.row).join();
      if (order !== nearOrder) {
        nearOrder = order;
        for (const r of drawn) nearGroup.append(nearRows[r.row]);
        // (The town's own near rows in the same order, so a nearer one is painted over a farther one.)
        if (n.cityTextureNear && nearOn === 'fields') for (const r of drawn) n.cityTextureNearGroup.append(n.cityTextureNear[r.row].row);
      }
      const on = new Set(drawn.map((r) => r.row));
      nearRows.forEach((node, i) => set(node, 'display', on.has(i) ? 'inline' : 'none'));
      const strength = nearOn === 'fields' ? 1 : city ? p.windowGlow ?? 1 : departureOf(state).sea?.horizon ? GN_SNOW : GN_DEPARTURE;
      const townK = n.cityTextureNear ? townStretch(p.grounded ? 0 : p.height ?? TOWN_STRETCH_FT) : 1;
      for (const r of drawn) {
        const node = nearRows[r.row];
        if (city) { set(city[r.row].streets, 'fill', c.street); set(city[r.row].avenues, 'fill', c.windowsWarm); }
        // (A city's rows at the arrival's shift, as its far rows, so its lights stay clear of its river.)
        const shift = city && nearOn === 'fields' ? p.arrivalShift : r.shift;
        set(node, 'transform', `translate(${R(CX + shift)} ${R(r.y)}) scale(${r.scale.toFixed(4)}) translate(${-CX} 0)`);
        set(node, 'opacity', R(r.opacity * strength * 100) / 100);
        // (The town's own near rows, where the arrival's map has one: with the ground's near row.)
        const town = nearOn === 'fields' && n.cityTextureNear?.[r.row];
        if (town) {
          set(town.row, 'transform', `translate(${R(CX + p.arrivalShift)} ${R(r.y)}) scale(${(r.scale * townK).toFixed(4)} ${r.scale.toFixed(4)}) translate(${-CX} 0)`);
          // (Calmed far off as the far rows are: townDetail.)
          set(town.row, 'opacity', Math.round(r.opacity * townDetail(1 / r.scale) * 40) / 40);
        }
      }
      if (n.cityTextureNear && nearOn === 'fields') n.cityTextureNear.forEach((t, i) => set(t.row, 'display', on.has(i) ? 'inline' : 'none'));
    }
    if (n.cityTextureNearGroup) set(n.cityTextureNearGroup, 'display', nearOn === 'fields' && p.groundNear?.length ? 'inline' : 'none');
    // (As the hills take over in the climb, the sea goes down to the horizon rather than fading
    // over them: seaVisible squeezes it towards the horizon.)
    const seaShown = p.seaward !== false && Boolean(below);
    set(n.seaTop, 'display', seaShown ? 'inline' : 'none');
    if (seaShown) {
      const k = Math.min(1, amount.below);
      set(n.seaTop, 'transform', k >= 1 ? 'translate(0 0)' : `translate(0 ${HORIZON}) scale(1 ${k.toFixed(4)}) translate(0 ${-HORIZON})`);
      const seen = below;
      set(n.sea, 'fill', departureSeaColour(c, departureOf(state)));
      set(n.sea, 'd', seen.sea || 'M0 0');
      if (n.shoreLand) { set(n.shoreLand, 'stroke', belowLand); set(n.shoreLand, 'd', seen.shoreLand || 'M0 0'); }
      set(n.shore, 'stroke', c.shore);
      set(n.shore, 'd', seen.shore || 'M0 0');
      drawBergs(n.bergs, seen.seaView, departureOf(state), p, c, set);
      set(n.glints, 'fill', c.sun);
      set(n.glints, 'opacity', amount.sun * lowSunGlints(p.sunElevation));
      set(n.glints, 'transform', n.glintsOnSea ? 'translate(0 0)' : `translate(${R(p.sunShift)} 0)`);
      if (n.glintsOnSea) set(n.glintsOnSea, 'd', (lowSunGlints(p.sunElevation) > 0 && glintsOnSea(seen.seaView, departureOf(state), SEA_GLINTS, p.sunShift)) || 'M0 0');
    }
    // The haze along the horizon over the ground, deeper as we climb (a band stretched, not redrawn).
    if (show(n.groundHaze, amount.groundHaze)) {
      set(n.groundHaze, 'transform', `translate(0 ${HORIZON}) scale(1 ${R(4 + 26 * p.groundHaze)})`);
      set(n.groundHaze, 'fill', coastHaze(c, departureOf(state), heightOverDeparture(state), p.daylight));
    }
    // The take-off runway sinks and shrinks away rather than fading: drawn whole while it shows at
    // all, shrunk towards its far end (the vanishing point), the wide grass around it fading; once
    // out of sight ahead, the whole of it fades (runwayFade).
    if (show(n.runwaySet, amount.runway)) {
      // One view of the ground (groundViewOf), the same as the sea below's: drawn where it is, not moved.
      const V = groundViewOf(p);
      const dep = departureOf(state);
      set(n.runwaySet, 'transform', 'translate(0 0)');
      set(n.grass, 'transform', `translate(0 ${R(p.lift)})`);
      set(n.grass, 'fill', c.grass);
      set(n.grass, 'opacity', leaving ? 0 : R(p.runwayGrass * 100) / 100);
      set(n.runwayStrip, 'fill', c.grass);
      set(n.runway, 'fill', c.runway);
      // The airport's ground, the sea (going with the wide grass: the sea below, the same, stays) and
      // the other runway, from the kit; the take-off runway, its marks and lights.
      if (dep.sea?.horizon) V.across = across();
      // (Over the island we take off from, its own ground and the open sea: only its other runways.)
      const ground = takeoffGround(leaving ? { ...dep, sea: null, ground: [] } : dep, V, p.runwayScale);
      const rw = runwayDrawing(V, dep, p.runwayScale);
      set(n.runway, 'd', rw.band || 'M0 0');
      set(n.runwayStrip, 'd', ground.ground || 'M0 0');
      set(n.runwaySea, 'fill', departureSeaColour(c, departureOf(state)));
      set(n.runwaySea, 'd', (p.seaward !== false && ground.sea) || 'M0 0');
      set(n.runwaySea, 'opacity', R(p.runwayGrass * 100) / 100);
      if (n.runwayBergs) set(n.runwayBergs.group, 'opacity', R(p.runwayGrass * 100) / 100);
      drawBergs(n.runwayBergs, V, dep, p, c, set);
      set(n.otherRunway, 'fill', c.runway);
      set(n.otherRunway, 'd', ground.other || 'M0 0');
      set(n.dashes, 'd', rw.dashes || 'M0 0');
      set(n.edgeLights, 'd', rw.edgeLights || 'M0 0');
      set(n.lights, 'opacity', R((0.75 + 0.25 * p.lightGlow) * 100) / 100);
      set(n.otherLights, 'd', ground.otherLights || 'M0 0');
      set(n.centreWhite, 'd', rw.centreWhite || 'M0 0');
      set(n.centreRed, 'd', rw.centreRed || 'M0 0');
      set(n.endLights, 'd', rw.endLights + ground.otherEnd || 'M0 0');
      set(n.startLights, 'd', rw.startLights + ground.otherStart || 'M0 0');
    }
    // (Lining up, the taxi view's own grass covers the ground, the sea showing at the horizon.)
    show(n.apron, amount.apron);
    set(n.apron, 'fill', c.ground);

    if (show(n.terminalSet, amount.terminal)) {
      set(n.terminalSet, 'transform', `translate(${R(CX + p.terminalX)} ${R(HORIZON + p.terminalY)}) scale(${p.terminalScale.toFixed(3)}) translate(${-CX} ${-HORIZON})`);
      for (const node of [n.terminalBody, n.mullions]) set(node, 'fill', c.terminal);
      for (const node of [n.terminalRoof, n.terminalBase, n.bridge, n.masts, n.tower]) set(node, 'fill', c.bridge);
      set(n.bridgeLeg, 'fill', mixColor(c.bridge, '#10131C', 0.4));
      for (const node of [n.glazing, n.lamps, n.bridgeWindows, n.towerGlass]) { set(node, 'fill', c.windows); set(node, 'opacity', p.windowGlow); }
    }
    // (Its copy a full turn away, where part of it shows past 180°: terminalSeen. The copy carries
    // the terminal's own opacity.)
    if (show(n.terminalEcho, p.terminalEcho && layerShown(amount.terminal) ? 1 : 0)) set(n.terminalEcho, 'transform', `translate(${R(p.terminalEcho)} 0)`);

    if (show(n.taxiSet, p.taxiVisible)) {
      // (Under an island's map on the ground (n.taxiIsland), the sea.)
      set(n.taxiGrass, 'fill', n.taxiIsland && p.taxiSide === 'arrival' ? c.seaNear ?? c.sea : p.taxiSide === 'arrival' ? fieldGrass(c, sceneryOf(state).arrivalMap, naturalField(arrivalOf(state).airfield), fieldDark(sceneryOf(state), p.daylight)) : taxiGrassColour(c, p.taxiSide, arrivalOf(state).airfield));
      set(n.taxiGrass, 'opacity', leaving ? 0 : p.taxiGround ?? 1);
      set(n.taxiway, 'fill', c.ground);
      set(n.taxiRunway, 'fill', c.runway);
      set(n.taxiOtherRunway, 'fill', c.runway);
      // (On the landing roll, until the exit comes into sight, the route's own things (its paint, lights, signs, buildings)
      // are at opacity 0: neither worked out nor written, routeOff.)
      const seen = p.taxiRouteSeen ?? 1;
      const routeOff = Math.round(seen * 1000) === 0;
      const taxi = taxiPaths({ ...p, routeOff, across: n.taxiIsland || (p.taxiSide === 'departure' && departureOf(state).sea?.horizon) ? across() : null, airfieldPick: airfieldOn('taxi', p.taxiSide === 'arrival') ? afPick.taxi : null });
      // At the departure: the sea where it really is (its kit's), the other runway, the runway lights.
      set(n.taxiSea, 'fill', departureSeaColour(c, departureOf(state)));
      set(n.taxiSea, 'd', (p.seaward !== false && !leaving && taxi.sea) || 'M0 0');
      drawBergs(n.taxiBergs, taxi.seaView, departureOf(state), p, c, set);
      // (An island's map on the ground: the taxi view's ground the sea's, its map over it, coming in with it.)
      if (n.taxiIsland && show(n.taxiIsland, taxi.island ? p.taxiGround ?? 1 : 0)) {
        const mc = mapColours(c, mixColor);
        for (const [k, node] of Object.entries(n.taxiIslandLayers)) { set(node, 'fill', mc[k]); set(node, 'd', taxi.island[k] || 'M0 0'); }
        [...taxi.island.dots, taxi.island.fore].forEach((dots, b) => { const band = n.taxiIslandDots[b] ?? n.taxiIslandFore; for (const k of MAP_DOTS) { set(band[k], 'fill', mc[k === 'trees' ? 'treeDots' : k]); set(band[k], 'd', dots[k] || 'M0 0'); } });
      }
      if (n.taxiIsland) show(n.taxiIslandFore.g, taxi.island ? p.taxiGround ?? 1 : 0);
      set(n.taxiLights, 'opacity', R((0.75 + 0.25 * p.lightGlow) * 100) / 100);
      for (const [key, node] of [['otherRunway', n.taxiOtherRunway], ['otherMarks', n.taxiOtherMarks], ['otherLights', n.taxiOtherLights],
        ['centreWhite', n.taxiCentreWhite], ['centreRed', n.taxiCentreRed]]) {
        set(node, 'd', taxi[key] || 'M0 0');
      }
      set(n.taxiEndLights, 'd', (taxi.endLights ?? '') + (taxi.otherEnd ?? '') || 'M0 0');
      set(n.taxiStartLights, 'd', (taxi.startLights ?? '') + (taxi.otherStart ?? '') || 'M0 0');
      // (At the arrival the route's own paint, lights, signs and buildings come in as we taxi it.)
      const route = [n.taxiway, n.centreline, n.edgeMarkers, n.groundPaint, n.holdBars];
      for (const node of route) set(node, 'opacity', seen);
      // (While the route's own paint is at opacity 0 (on the landing roll, until the exit comes into sight) its paths
      // are not written: rewritten every frame and never seen, they were most of what the roll wrote. They are written
      // again, as they are then, in the frame they come in.)
      for (const [key, node] of [['taxiway', n.taxiway], ['centre', n.centreline], ['lights', n.edgeMarkers], ['runway', n.taxiRunway],
        ['runwayMarks', n.taxiRunwayMarks], ['runwayLights', n.taxiRunwayLights], ['paint', n.groundPaint], ['bars', n.holdBars]]) {
        if (!(routeOff && route.includes(node))) set(node, 'd', taxi[key] || 'M0 0');
      }
      // (The landing runway's lights, as the landing picture has them.)
      set(n.taxiRunwayLights, 'fill', p.landingDrawer ? '#FFF1C9' : RUNWAY_WHITE);
      n.groundWords.forEach((node, i) => {
        const w = taxi.words[i];
        if (show(node, w ? seen : 0)) { setText(node, w.text); set(node, 'transform', w.transform); }
      });
      n.taxiSigns.forEach((art, i) => drawBoard(art, taxi.boards[i], seen));
      drawDockBoard(n.dockBoard, taxi.dockBoard ?? null, seen);
      drawRunwaySign(n.runwaySign, taxi.runwaySign, seen);
      const orly = p.taxiSide === 'arrival';
      // (Once the taxi view's own grass covers everything, the airfield's grass under it isn't drawn.)
      if (taxi.airfield !== undefined) drawAirfield('taxi', orly ? taxi.airfield && ((p.taxiGround ?? 1) >= 0.999 && !taxi.island ? { ...taxi.airfield, ground: '' } : taxi.airfield) : null, c, p.daylight, naturalField(arrivalOf(state).airfield), 0, orly ? fieldGrass(c, sceneryOf(state).arrivalMap, naturalField(arrivalOf(state).airfield), fieldDark(sceneryOf(state), p.daylight)) : null);
      // (At the departure the same path is the gate's apron: GATE_APRON.)
      if (show(n.taxiAfAprons, orly ? 1 : p.apronShown ?? 0) && !orly) {
        set(n.taxiAfAprons, 'd', taxi.apron || 'M0 0');
        set(n.taxiAfAprons, 'fill', apronColour(c));
      }
      if (show(n.orlySkyline, orly && p.farSkyline !== false ? p.taxiGround ?? 1 : 0)) {
        set(n.orlySkyline, 'transform', `translate(${R(p.pan)} 0)`);
        set(n.orlyTrees, 'fill', mixColor(c.hills, c.grass, 0.5));
        set(n.orlyFar, 'fill', mixColor(c.far, c.sky3, 0.35));
      }
      if (show(n.orlyName, orly && taxi.name ? seen : 0)) { set(n.orlyName, 'transform', taxi.name.transform); set(n.orlyName, 'fill', nameColour(c.terminal)); }
      for (const [key, node, fill] of [['walls', n.orlyWalls, c.terminal], ['roofs', n.orlyRoofs, c.bridge], ['glass', n.orlyGlass, c.windows], ['dark', n.orlyDark, null], ['bridges', n.orlyBridges, c.bridge], ['bridgeGlass', n.orlyBridgeGlass, c.windows]]) {
        if (show(node, orly ? seen : 0)) {
          set(node, 'd', taxi[key] || 'M0 0');
          if (fill) set(node, 'fill', fill);
        }
      }
    }

    // The taxi light's pool, in whichever ground is drawn most (the taxi view's, the take-off
    // runway's, the landing's), over its paint and under its lights; moved only when that changes.
    if (show(n.taxiPool, (p.taxiLight?.strength ?? 0) * TAXI_LIGHT_PEAK)) {
      const hosts = [[p.taxiVisible, n.taxiSet, n.edgeMarkers], [amount.runway, n.runwaySet, n.edgeLights], [amount.approach, n.approachSet, n.apEdge]];
      const [, host, before] = hosts.reduce((a, b) => ((b[0] ?? 0) > (a[0] ?? 0) ? b : a));
      if (n.taxiPool.parentNode !== host) host.insertBefore(n.taxiPool, before);
      set(n.taxiPool, 'transform', taxiLightTransform(p.taxiLight.reach));
    }

    if (show(n.tug, amount.tug)) {
      set(n.tug, 'transform', `translate(${R(4 * Math.sin(state.t * 0.7))} 0)`);
      set(n.tugLight, 'opacity', state.t % 0.8 < 0.4 ? 1 : 0.25);
    }

    // (Lit as the sky round it is: insideCloud.)
    const inside = layerShown(p.whiteout) ? insideCloud(p) : null;
    if (show(n.whiteout, p.whiteout)) set(n.whiteout, 'fill', inside);

    set(n.beaconTint, 'opacity', FLASH.beacon.tint * p.beacon * p.lightGlow);
    set(n.beaconEdge, 'opacity', FLASH.beacon.edge * p.beacon * p.lightGlow);
    set(n.strobeTint, 'opacity', FLASH.strobe.tint * p.strobe * p.lightGlow);
    set(n.strobeEdge, 'opacity', FLASH.strobe.edge * p.strobe * p.lightGlow);
    set(n.dark, 'opacity', p.darkness);
    if (side) {
      if (show(side.whiteout, p.whiteout)) set(side.whiteout, 'fill', inside);
      set(side.dark, 'opacity', p.darkness);
      set(side.beaconTint, 'opacity', FLASH.beacon.tint * p.beacon * p.lightGlow);
      set(side.beaconEdge, 'opacity', FLASH.beacon.edge * p.beacon * p.lightGlow);
      set(side.strobeTint, 'opacity', FLASH.strobe.tint * p.strobe * p.lightGlow);
      set(side.strobeEdge, 'opacity', FLASH.strobe.edge * p.strobe * p.lightGlow);
    }
    return p;
  }

  // The flight is over and nothing more is drawn (scene1/main.js, at the gate): the last picture stays as it is, and what
  // was kept to draw again is let go (the cities' tiles, most of the page's memory after New York).
  const rest = () => { cityRest(n.nightCity); cityRest(n.depCity?.lamps); };

  // (n: the art's nodes, for the tests and the tools that look at what was drawn.)
  return { update, draw, layout, setFrame, stop, rest, svg, n };
}
