import { controlsFor } from './controls.js';
import { pathAt, cornerCurve, sharpCorner, tas, directRoute, bearing, distanceNm, destination, TCH_FT, vectoredRoute, turnPath, VECTOR_CALL_NM, climbVectorRoute, CLIMB_LEG_NM } from './route.js';
import { TURN, rateForBank, bankForRate, turnStep, turnLead, turnFloorFt } from './turn.js';
import { drawAir, airAt, stepCalm } from './air.js';
import { STAR_DOTS, GS_STAR_VS, CAPTURE_VS, ALT_HOLD_FT } from './fma.js';
import { departureFacts, departureOf, arrivalOf } from './airports.js';
import { aircraftOf, steadyThrust, assumedAircraft } from './aircraft.js';
import { SIGHTING_CALLS, callSighting } from './passing-traffic.js';
import { followJourney, groundSeenAt, weatherOf } from './weather.js';
import { speedMode, athrN1, accelAt, engineAt, spoolTo, tickDrag, tickLate } from './athr.js';

// The aircraft's numbers (the steady engine values for each thrust setting, the start, the APU, the
// fuel flows) come from its file (src/aircraft.js, state.aircraft): aircraftOf(s).
// The thrust settings: stab while the engines stabilise, flex for take-off, climb, cruise, speed on
// the approach (auto-thrust holding the target speed), rev: full reverse after touchdown (the REV
// flag), revidle: reverse at idle, from 70 kt; idle.
const REVERSE = ['rev', 'revidle'];
// The reversers only open on the ground: selected in the air, the engines stay at idle.
const thrustNow = (s) => (s.airborne && REVERSE.includes(s.thrust) ? 'idle' : s.thrust);
const steady = (s, thrust) => steadyThrust(aircraftOf(s), thrust);
// Puts both engines straight onto the steady values for the current thrust (a chapter jump or skip),
// or, with the auto-thrust holding the speed (src/athr.js), where it holds it.
function settleEngines(s) {
  let [n1, n2, egt, ff] = steady(s, thrustNow(s));
  const mode = speedMode(s);
  if (mode) {
    n1 = mode === 'thrust' ? athrN1(s) : aircraftOf(s).idleN1;
    [n2, egt, ff] = engineAt(s, n1);
  }
  for (const id of ['eng1', 'eng2']) Object.assign(s[id], { n1, n2, egt, ff, stable: true });
}
// A jump when the engines show no fuel flow yet (straight from the start screen) assumes the
// aircraft's jumpFlow.
// Positive climb (s.climbing): airborne, the V/S at 500 ft/min or more (the PFD's green number
// reads 5 or more) and the radio altitude at 10 ft or more, all three cues going up together.
export const POSITIVE_CLIMB = { vs: 500, radioAlt: 10 };
// After lift-off the V/S builds towards the take-off climb rate at this rate (per second): about
// 1,000 ft/min and 10 ft a second and a half after the wheels leave the runway.
const LIFTOFF_K = 0.5;

const engine = () => ({ n1: 0, n2: 0, egt: 20, ff: 0, stable: false });
const approach = (obj, key, target, k) => { obj[key] += (target - obj[key]) * Math.min(1, k); };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const wrap360 = (d) => ((d % 360) + 360) % 360;
export const wrap180 = (d) => ((((d % 360) + 540) % 360) - 180);

// Speed and power: in climb and cruise thrust the autothrust chases the target speed, so N1 sits
// a little under the table value while slowing down (at most 10 points) and a little over while
// speeding up (at most 6). On the approach (speed) the auto-thrust holds the speed with a balance of
// thrust and drag (src/athr.js); for an aircraft without one, it moves 5 points either way, 45 to 55 %
// N1. Take-off, stabilise, idle and reverse thrust are fixed. The target is the one the air of the day
// moves the speed to (air: airAt's offsets), so the wander itself doesn't count as a speed change.
function speedTrim(s, air) {
  if (!s.airborne || s.targetSpeed <= 0) return 0;
  const error = s.targetSpeed + air.speed - s.speed;
  if (s.thrust === 'speed') return clamp(error * 0.6, -5, 5);
  if (s.thrust !== 'climb' && s.thrust !== 'cruise') return 0;
  return clamp(error * 0.6, -10, 6);
}
// The auto-thrust answering the air of the day (A/THR on, SPEED mode): N1 hunts up and down as the
// speed wanders, a few % on the approach (most on short final), barely in the cruise. The thrust
// levers don't move (they stay in CL). Climb and idle thrust (THR CLB, IDLE) hold their N1.
function athrHunt(s, air) {
  if (!s.airborne || s.controls.athr !== 'on' || s.targetSpeed <= 0) return 0;
  if (s.thrust === 'speed') return air.n1Approach;
  if (s.thrust === 'cruise') return air.n1Cruise;
  return 0;
}
// Thrust settings the auto-thrust trims in the air: the EGT, N2 and fuel flow follow its N1.
const TRIMMED = ['climb', 'cruise', 'speed'];

// Turbulence: s.bump and s.bumpRoll (-1 to 1) wander at random, a new push every few tenths of
// a second (quicker in rougher air), smoothed so they bob rather than jump. The displays shake by
// turbulence x bump. In calm air, or on the ground, they die away to nothing.
function tickTurbulence(s, dt) {
  const rough = s.airborne ? clamp(Number(s.turbulence) || 0, 0, 1) : 0;
  const b = s.bumps;
  if (rough > 0) {
    b.wait -= dt;
    if (b.wait <= 0) {
      b.aim = 2 * s.rand() - 1;
      b.aimRoll = 2 * s.rand() - 1;
      b.wait = (0.15 + 0.35 * s.rand()) / (0.5 + rough);
    }
  } else Object.assign(b, { aim: 0, aimRoll: 0, wait: 0 });
  const k = Math.min(1, dt * 5);
  s.bump += (b.aim - s.bump) * k;
  s.bumpRoll += (b.aimRoll - s.bumpRoll) * k;
  if (rough === 0 && Math.abs(s.bump) < 1e-4 && Math.abs(s.bumpRoll) < 1e-4) { s.bump = 0; s.bumpRoll = 0; }
}

// Where the aircraft is: on the route's path (src/route.js pathAt), its leg, next point and
// distances; past the landing runway's threshold, down the runway, then off it along the taxi in.
// Off the route (s.free) its place is its own (flyFree): only the next point is worked out here.
// On the ground the track is the plan's leg (the take-off runway, the landing runway); in the air
// it is where the aircraft goes, its heading. Returns pathAt's answer (null off the route).
function placeOnRoute(s) {
  if (s.free) { placeFree(s); return null; }
  const at = pathAt(s.route, s.flown, s.curve);
  // The next waypoint: the leg's end, or past a turn's points (its roll-out, the vector's arc) the one after them.
  const { points, legs } = s.route;
  let [i, nextDist] = [at.leg + 1, at.nextDist];
  while (points[i]?.kind === 'arc' && i < points.length - 1) { nextDist += legs[i].length; i += 1; }
  Object.assign(s, { leg: at.leg, next: points[i]?.name ?? at.next, nextDist, toGo: at.toGo, lat: at.lat, lon: at.lon });
  if (!s.airborne) s.track = at.track;
  const rwy = runwayEnd(s.route);
  if (rwy && s.runwayM > 0) Object.assign(s, landedAt(s, rwy));
  return at;
}
// Down the landing runway (runwayM past the threshold, on its course), then, taxiing in, along the
// taxi route from where it turned off (its frame: y ahead along the runway's course, x to the right).
function landedAt(s, rwy) {
  const course = rwy.trueCourse ?? rwy.course;
  const exit = destination(rwy, course, s.runwayM / M_PER_NM);
  if (s.airborne || s.taxiRouteName !== 'in' || !s.taxiRoute) return exit;
  const at = taxiPlace(s.taxiRoute, s.taxiM, s.taxiTurnM);
  const c = (course * Math.PI) / 180;
  const north = (at.y * Math.cos(c) - at.x * Math.sin(c)) / M_PER_NM;
  const east = (at.y * Math.sin(c) + at.x * Math.cos(c)) / M_PER_NM;
  return { lat: exit.lat + north / 60, lon: exit.lon + east / (60 * Math.cos((exit.lat * Math.PI) / 180)) };
}

// Natural variation, drawn once per flight so no two flights are quite the same: how long the APU
// takes to AVAIL (35 to 55 s), each engine's spool rate during its start (±10 %), and each engine's
// peak EGT during its start (±30 °C). Then the arrival: the descent rate above FL100 (2,200 to
// 2,500 ft/min), the height the flare starts (26 to 34 ft), the sink rate at touchdown (140 to
// 260 ft/min, so the touchdown point varies too), the braking (±10 %) and the taxi speed the
// roll-out ends at (15 to 20 kt). Then the taxi: the captain's speed on the straights (13 to 17 kt,
// a knot either way on each leg), in the turns (8 to 10 kt) and how long a 90° turn takes at that
// speed (6 to 10 s). Last, the creep onto the stand at the arrival (2 to 3 kt), and the descent rate
// with the speedbrake out (3,200 to 3,400 ft/min, SET speedbrake=true). Then the climb rate the
// take-off settles to after lift-off, before the screenplay gives a cleared altitude (1,600 to
// 2,200 ft/min).
// rand: 0 to 1, like Math.random (seeded in tests). New draws go at the end, so the others stay put.
export function drawVariation(rand = Math.random) {
  return {
    apuSeconds: 35 + 20 * rand(),
    spool: [0.9 + 0.2 * rand(), 0.9 + 0.2 * rand()],
    egtPeak: [-30 + 60 * rand(), -30 + 60 * rand()],
    descent: 2200 + 300 * rand(),
    flareFt: 26 + 8 * rand(),
    sink: 140 + 120 * rand(),
    decel: 0.9 + 0.2 * rand(),
    taxiKt: 15 + 5 * rand(),
    taxiStraightKt: 13 + 4 * rand(),
    taxiTurnKt: 8 + 2 * rand(),
    taxiTurnSeconds: 6 + 4 * rand(),
    dockKt: 2 + rand(),
    speedbrake: 3200 + 200 * rand(),
    liftoffVs: 1600 + 600 * rand(),
  };
}
// The APU shows AVAIL at the aircraft's apu.availN; an engine start follows its engines.start.

// opts: { route (from buildRoute or fullRoute), fuelKg, zfwKg, rand, taxiRoutes, taxiRoute, airports, scenery, aircraft, towerFreq }.
// Without a route the aircraft goes nowhere (old callers); with a route that ends at a runway
// (fullRoute) it can land there. taxiRoutes: { out, in }, the taxi legs at the departure
// (flight.taxiOut) and at the arrival (flight.arrival.taxiIn), chosen by SET taxiRoute=out or in;
// taxiRoute: legs to start with. airports: { departure, arrival }, the two airport kits
// (src/airports.js, loadFlight): the take-off runway and its line-up, the stand's heading, the
// runway exit, the creep onto the stand. Kept in the state (airports), where the windscreen reads them.
// scenery: the flight's scenery (src/scenery.js, loadFlight), kept in the state (scenery) for the
// windscreen; null without one (it draws its plain fallback).
// aircraft: the aircraft file (src/aircraft.js, loadFlight): its engines, fuel flows and flaps. Kept
// in the state (aircraft), where the displays and the sound read it too.
// towerFreq: the departure's tower frequency (flight.json's towerFreq), where VHF 1 and its standby
// start; without one, the panel's own (src/controls.js, 118.700).
// turnFloorFt: flight.json's turnFloorFt, how high above the field before the first turn after
// take-off; over the departure kit's, else TURN.floorFt (src/turn.js turnFloorFt, never below 400).
// The aircraft starts at the departure field's elevation (the kit's; 0 without one).
export function createSystems(opts = {}) {
  const airports = { departure: opts.airports?.departure ?? null, arrival: opts.airports?.arrival ?? null };
  const aircraft = opts.aircraft ?? assumedAircraft();
  const dep = departureFacts(airports.departure);
  const fuel = opts.fuelKg ?? 6400;
  const zfw = opts.zfwKg ?? 60000;
  const rand = opts.rand ?? Math.random;
  const vary = drawVariation(rand);
  // The air of the day (src/air.js), drawn after the variation so its draws stay put; opts.air to
  // give one (STILL_AIR: none at all).
  const air = opts.air ?? drawAir(rand);
  const s = {
    vary,
    air,
    airports,
    scenery: opts.scenery ?? null,
    // groundSeen: the clouds below are open enough to see the ground (the weather journey, src/weather.js; true without
    // one), where the journey stands: weatherAt.
    groundSeen: false, weatherAt: null,
    aircraft,
    rand, // for the turbulence's bumps
    controls: Object.fromEntries(controlsFor(aircraft).map((c) => [c.id, opts.towerFreq && (c.id === 'freq' || c.id === 'stby') ? String(opts.towerFreq) : c.initial])),
    doors: 'open', parkbrake: 'set', thrust: 'idle', powered: false, fctl: 'neutral', taxiing: false, chronoT: 0,
    apu: { n: 0, avail: false },
    // Ground power plugged in by the ground crew (SET groundPower=true at the arrival gate).
    groundPower: false,
    eng1: engine(), eng2: engine(),
    speed: 0, rotated: false, rotateT: 0, airborne: false, climbing: false, gearUp: false, t: 0, airClock: 0,
    // takeoffClimb: from the rotation until the screenplay gives a target altitude, the aircraft
    // climbs away on its own (see LIFTOFF_K), so the positive climb shows on the PFD.
    takeoffClimb: false,
    // Flight model: feet, feet per minute, knots. Targets are set by the screenplay.
    altitude: dep.elevation, vs: 0, targetAltitude: 0, targetSpeed: 0, climbRate: 2500,
    // Along the flight plan (nautical miles, degrees). Before any route, the take-off runway's heading.
    // planNm: the planned route's length (a direct's new route doesn't change it: groundUnder).
    // leg: the plan's leg it is on. curve: the fly-by turn planned at the next corner (or being
    // flown); free: off the route, flying its nose (see flyPath). jumps: counts the jumps (a chapter
    // jump or a skip, a jump along the route), so the screens take the new heading at once.
    route: opts.route ?? null, flown: 0, toGo: opts.route ? opts.route.length : 0, planNm: opts.route ? opts.route.length : 0, track: dep.heading, next: '', nextDist: 0, lat: 0, lon: 0,
    leg: 0, curve: null, free: null, jumps: 0,
    // The aircraft called up for the crew to point at (SET sighting, src/passing-traffic.js): [{ kind, n, at }], and how
    // many so far in the flight.
    sightings: [], sighted: 0,
    // Fuel on board, zero-fuel weight and gross weight, in kg.
    fob: fuel, zfw, gw: zfw + fuel,
    // Turbulence, 0 (smooth) to 1 (set by the screenplay), and the bumps it makes (see tickTurbulence).
    turbulence: 0, bump: 0, bumpRoll: 0, bumps: { aim: 0, aimRoll: 0, wait: 0 },
    // The air of the day's small corrections, in degrees, on top of the autopilot's bank and the
    // pitch the displays work out (0 on the ground); and the speed trend, kt in the next 10 s (the
    // PFD's yellow arrow), smoothed over a second and a half.
    bankWobble: 0, pitchWobble: 0, speedTrend: 0,
    // How calm the air of the day is now, 0 to 1 (src/air.js stepCalm: a calm stretch in the cruise).
    calm: 0,
    // The auto-thrust holding the speed (src/athr.js): the drag as the flaps and gear run out (kt/s;
    // null: taken as it is at the next tick), and the air of the day's share of the speed (kt).
    // lateConfig: a late approach, not yet configured passing 1,500 ft on the glide (src/athr.js).
    dragNow: null, gustKt: 0, lateConfig: false,
    // Descent, approach and landing (see tickArrival). descentRate: ft/min above FL100 (this
    // flight's draw). radioAlt: ft above the ground (the destination field once near it).
    // onGlide: set by the screenplay at glide slope capture. flare, touchdown (and when, how hard,
    // how far past the threshold), spoilersOut, rev (reversers open), decel (braking over 2 kt/s),
    // decelRate (kt/s), runwayM (metres past the threshold). locDev, gsDev: ILS deviation in dots,
    // -2 to 2, positive when the aircraft is right of the localizer or above the glide path.
    // speedbrake: out (SET speedbrake=true), the descent rate is this flight's speedbrake draw.
    descentRate: Math.round(vary.descent), speedbrake: false, radioAlt: 0, onGlide: false, flare: false,
    touchdown: false, touchdownT: 0, touchdownSink: 0, touchdownM: 0,
    spoilersOut: false, rev: false, decel: false, decelRate: 0, runwayM: 0,
    locDev: 0, gsDev: 0, ils: { loc: 0, gs: 0, aimLoc: 0, aimGs: 0, wait: 0 },
    // The glide slope captured (G/S on the FMA, no longer G/S*): on the beam and going down it once;
    // held while on the glide, so the small corrections don't take it back to G/S*.
    gsCaptured: false,
    // Level at the cleared altitude (ALT on the FMA): captured once within ALT_HOLD_FT of it with the
    // V/S within CAPTURE_VS; held (altHeldAt: that cleared altitude) until it changes, a V/S or the
    // glide takes over, or the aircraft is more than ALT_HOLD_FT away. While held, the air of the
    // day's V/S flicker stays within LEVEL_VS.
    altHeld: false, altHeldAt: null,
    // The cabin crew's "cabin secure" before the landing (SET cabinReady=true; the E/WD's memo).
    cabinReady: false,
    // A special flight's gusty day and go-around (docs/2026-12-19-gusty-go-around-design.md), all
    // set by its screenplay, nothing on an ordinary flight: gusty, how lively the air is down low
    // (0 to 1, src/air.js airAt; SET gusty=1); gustT, when the big gust on the final came (SET
    // gust=on: the speed falls away and the aircraft sinks below the glide for a few seconds,
    // bigGustAt below); wentAround, the go-around flown (SET goAround=true: startGoAround); missed, on the
    // missed approach and the vectors, from the go-around to the glide slope caught again;
    // approachSeen, 0 to 1, how much of the runway and its lights the windscreen shows: away while
    // the missed approach is flown, back as the localiser is caught again (eased, never a pop).
    // gustAtFt, goAroundFloorFt (SET by the special, 0 = never): the aircraft's own safety net, whatever
    // the screenplay is doing (a player slow on the final): on the glide, the big gust comes by
    // itself at gustAtFt of radio altitude, and the go-around at goAroundFloorFt, above the minimum
    // (tickGoAroundNet); the screenplay's own SETs usually come first. ilsAgain: the controller has
    // cleared the second ILS (SET ilsAgain=true): until then, on the missed approach, APPR and LOC
    // capture nothing (a player pressing APPR in the go-around never takes the aircraft off the
    // circuit's headings). heldToGo: the distance to go the flight's clock reads round the circuit
    // (clockToGo: never growing again after the go-around, so the light and the timeline wait).
    gusty: 0, gustT: null, wentAround: false, missed: false, approachSeen: 1, gaPitch: 0,
    gustAtFt: 0, goAroundFloorFt: 0, ilsAgain: false, heldToGo: null, gustCame: false,
    // talkBehind: on the arrival, the talk is running behind the aircraft (tickTalkBehind): ×1 from there.
    talkBehind: false,
    // The taxi (see tickTaxi): the routes to choose from, the one chosen (its legs and name),
    // metres along it, the leg, the turn (-1 to 1: progress through it, negative turning left),
    // the heading change since the start (degrees, right positive), done at the end. taxiActive:
    // the taxi has the speed (not the roll-out or the take-off roll). taxiTurnM: a 90° turn's
    // length along the centreline, metres (this flight's draw). taxiLegKt: this leg's speed.
    taxiRoutes: opts.taxiRoutes ?? {}, taxiRoute: opts.taxiRoute ?? null, taxiRouteName: opts.taxiRoute ? 'given' : null,
    taxiM: 0, taxiLeg: 0, taxiTurn: 0, taxiHeadingChange: 0, taxiDone: false, taxiActive: false,
    taxiTurnM: vary.taxiTurnKt * KT_MS * vary.taxiTurnSeconds, taxiLegKt: vary.taxiStraightKt,
    // taxiHold: a taxiway to stop short of until cleared onto it (SET taxiHold=W1; none to clear).
    taxiHold: 'none',
    // taxiStop: the stop being braked for (planStop), seconds 0 when none.
    taxiStop: { ...NO_STOP },
    // runwayCrossing: where the taxi in crosses the landing runway, hold (stop at the runway-holding
    // position, RUNWAY_HOLD_M from its centreline, until cleared), cleared, or none (no rule: as before).
    // Set to hold when a taxi in with a leg marked crosses is chosen (chooseTaxiRoute).
    runwayCrossing: 'none',
    // The stand at the arrival (see tickDock): metres to the stop mark (the docking board's
    // countdown, the kit's creep from the end of the taxi route), and docked once there.
    dockM: 0, docked: false,
    // A hold in the cruise (SET holding=true): the aircraft flies a circle where it is, so the
    // distance to go stays put; out of it, direct to the next waypoint (see flyPath).
    holding: false,
    // climbed: turnFloorFt above the departure field since the take-off, so the aircraft may turn.
    // turnFloorFt: that height for this flight (TURN.floorFt unless the flight or its kit asks).
    climbed: false, turnFloorFt: turnFloorFt(opts.turnFloorFt, dep.turnFloorFt),
    // Where the nose points: in the air, along the path (flyPath), so heading and track (where it
    // goes) are the same; on the ground, the stand's, the taxi's, the runway's. bank in degrees
    // (right positive), turnRate in degrees a second. selectedHeading: a heading to fly instead of
    // the route (SET selectedHeading=330; nav: the route), selectedTurn 'left' or 'right' to force
    // the way round. pushT: seconds pushed back at the departure (the push turns us).
    heading: dep.gateHeading, bank: 0, turnRate: 0, selectedHeading: null, selectedTurn: null, pushT: 0,
    // A vertical speed from ATC (SET selectedVs=-2000, ft/min; off: managed again): the climb or
    // descent goes at that rate towards the target altitude, and the capture of that altitude ends
    // it (back to managed, as the FCU's V/S window goes back to dashes).
    selectedVs: null,
    // The localiser captured (LOC or APPR armed, in range, within LOC_CAPTURE_DOTS): a selected
    // heading gives way to the localiser's course. Held until LOC and APPR are both off.
    locCaptured: false,
    // The arrival's vector (src/route.js): a heading set on the way into the plan's vector point or
    // past it plans the vector again from where the aircraft is, at the next step (vectorPending,
    // after the turn's way: replanVector). plannedRoute: the flight plan as built, for a chapter jump
    // or a skip back onto it after such a re-plan.
    vectorPending: false, plannedRoute: opts.route ?? null,
    // The line-up at the departure (SET lineUp=true): the taxi carries on from the holding point onto
    // the runway, turning onto the centreline (the kit's lineUp); linedUp once stopped on it.
    lineUp: false, linedUp: false, taxiStartHeading: opts.taxiRoute ? taxiOutStart(opts.taxiRoute, vary.taxiTurnKt * KT_MS * vary.taxiTurnSeconds, dep) : dep.gateHeading,
  };
  if (s.route) { placeOnRoute(s); s.track = dep.heading; }
  return s;
}

// --- The taxi -------------------------------------------------------------
// A taxi route is a list of legs { taxiway, turn: 'straight' | 'left' | 'right', length (m) }.
// A leg with a turn starts with it: 90° (or the leg's angle) along an arc of turnM metres, then
// straight on. The route's frame: x metres to the right of the start, y ahead of it.
export const KT_MS = 1852 / 3600; // metres per second in a knot
const TAXI_ACCEL = 0.8; // kt/s, pulling away
const TAXI_BRAKE = 1; // kt/s, slowing
const TAXI_PLAN = 0.7; // kt/s, the slowing the captain plans for (so he's at turn speed in time)
const TAXI_LAST_KT = 0.5; // kt, the very last bit before a stop (the holding point, lined up, the stop mark at the stand)
const TAXI_LAST_M = 0.08; // m, where the brakes take that off too: at TAXI_BRAKE he is still within 3 cm of the stop, and there we are
// With no engine running there is no thrust: the aircraft rolls on slower and slower and stops, wherever it is,
// until one runs again (the captain sees to it: needsFor). kt/s, the wheels' rolling resistance, about 1.3 % of
// the weight (our estimate): some 260 m from 16 kt.
const TAXI_COAST = 0.25;
// The captain's speed on the ground towards the one he wants: pulling away, or on the brakes.
function rollTo(s, target, dt) {
  const slowed = Math.max(target, s.speed - TAXI_BRAKE * dt);
  if (s.eng1.stable || s.eng2.stable) s.speed = s.speed < target ? Math.min(target, s.speed + TAXI_ACCEL * dt) : slowed;
  else s.speed = Math.max(0, Math.min(s.speed - TAXI_COAST * dt, slowed));
}
// After the landing, metres to the exit the captain turns off at (the arrival kit's), while it is ahead
// of us on the runway and the turn off hasn't begun; 0 otherwise. Within EXIT_REACHED_M, we are there.
const EXIT_REACHED_M = 0.5;
function exitAhead(s) {
  if (!s.touchdown || s.airborne || s.taxiM > 0 || !runwayEnd(s.route)) return 0;
  const ahead = arrivalOf(s).exitM - (Number(s.runwayM) || 0);
  return Number.isFinite(ahead) && ahead > 0 ? ahead : 0;
}
// A stop d metres ahead from kt knots, braked evenly to nothing in the time the stop has always taken (planned
// braking down to TAXI_CREEP_KT, the last metres at that): so nothing after it in the flight comes a moment later.
// He brakes a little later and firmer than planned (0.8 kt/s from 15 kt, 0.9 from 9, just over 1 out of St Maarten's
// tight last corner). seconds 0: that would take more than STOP_BRAKE (under about 7 kt), so he eases to the stop
// instead (stopIn in tickTaxi).
const TAXI_CREEP_KT = 2;
const STOP_BRAKE = 1.05; // kt/s
const NO_STOP = { at: null, from: 0, kt: 0, brake: 0, roll: 0, seconds: 0, t: 0 };
function planStop(m, kt, at, dt) {
  let [v, x, n] = [kt, m, 0];
  while (x < at - 0.05) {
    const target = Math.max(TAXI_CREEP_KT, Math.sqrt((2 * TAXI_PLAN * (at - x)) / KT_MS));
    v = Math.max(Math.min(v, target), v - TAXI_BRAKE * dt);
    x += v * KT_MS * dt;
    if (++n > 1000 || v <= 0) return { ...NO_STOP, at };
  }
  const seconds = n * dt;
  const brake = (kt * kt) / (2 * (kt * seconds - (at - m) / KT_MS));
  const roll = seconds - kt / brake; // s, before the brakes
  return brake > 0 && brake <= STOP_BRAKE && roll >= 0 ? { at, from: m, kt, brake, roll, seconds, t: 0 } : { ...NO_STOP, at };
}
// At a stop m metres along the taxi, or stopped within a hand's breadth of it.
const stoppedAt = (s, m) => s.taxiM >= m || (s.speed === 0 && m - s.taxiM <= TAXI_LAST_M);
const TAXI_DEG = 90;
// The stand at the arrival: the taxi route ends at the stand entry, the stop mark is the kit's
// creep (its stand's dock, metres) further on.
// Holding short of a taxiway: the nose stops this far before the junction.
const HOLD_SHORT_M = 25;
// The runway-holding position before the landing runway, metres from its centreline (ICAO Annex 14's
// 90 m for a code 4 runway with a precision approach: docs/flight-facts.md, "Where an aircraft stops
// before a runway it may not yet cross"). Where a taxi in crosses the runway, not yet cleared to (SET
// runwayCrossing=hold), the captain stops there; cleared (SET runwayCrossing=cleared) he rolls on.
export const RUNWAY_HOLD_M = 90;
// The taxi in on a long straight (Remy's "faster on the long straights", 6 Dec 2026): a leg whose
// straight part is longer than this is taxied at the flight's long-straight speed (longStraightKt),
// still slowing in time for the turn after it. Airbus's normal maximum is 30 kt in a straight line
// (docs/flight-facts.md, "Taxi speed on a long straight"). The taxi out is as before. 1.2 km, Remy's "about
// 1 km": Bermuda's Alpha (2.4 km straight) and Bravo (1.33 km past its 34-degree turn) are over it; Orly's
// Whiskey 1 (1,100 m less its turn), the longest on any other flight, is not, so the others taxi as before.
export const LONG_STRAIGHT_M = 1200;
// The captain's speed there: his usual speed on the straights plus 11 kt, 24 to 27 kt (no new draw,
// so every other draw of the flight stays where it was).
// The slowing he plans for at the end of a long straight, kt/s: one smooth brake application down to
// the turn's speed (Airbus's technique, the same row), firmer than his usual 0.7, within the taxi's 1.
const LONG_STRAIGHT_BRAKE = 0.9;
export const longStraightKt = (vary) => clamp(vary.taxiStraightKt + 11, 24, 27);
// A hold in the cruise: a steady turn, degrees per second (a full circle in 4 minutes), at the
// aircraft's holding fuel flow (fuel.holdFlow), and never below its final reserve however long.
export const HOLD_TURN_RATE = 1.5;
// The captain turns off the landing runway at the kit's exit (inUse.exit), its metres past the
// threshold in the runway's exits. The roll-out normally reaches taxi speed and turns off before
// it; not cleared off yet, he stops there.
const turnSign = (turn) => (turn === 'right' ? 1 : turn === 'left' ? -1 : 0);
// Each leg with where it starts and ends along the route (from, to), its turn (sign: 1 right,
// -1 left, 0 straight), the turn's angle and length (turnM). Worked out once per route and turn
// length, and kept (frozen): the taxi and the windscreen ask for them many times a frame.
const legsMade = new WeakMap(); // route -> Map(turnM -> legs)
export function taxiLegs(route, turnM) {
  if (!route) return makeLegs([], turnM);
  let byTurn = legsMade.get(route);
  if (!byTurn) legsMade.set(route, (byTurn = new Map()));
  if (!byTurn.has(turnM)) byTurn.set(turnM, Object.freeze(makeLegs(route, turnM).map((L) => Object.freeze(L))));
  return byTurn.get(turnM);
}
function makeLegs(route, turnM) {
  let from = 0;
  return route.map((leg) => {
    const sign = turnSign(leg.turn);
    const angle = sign ? leg.angle ?? TAXI_DEG : 0;
    const out = { ...leg, from, to: from + leg.length, sign, angle, turnM: sign ? Math.min(leg.length, (turnM * angle) / TAXI_DEG) : 0 };
    from += leg.length;
    return out;
  });
}
export const taxiLength = (route) => (route ?? []).reduce((sum, leg) => sum + leg.length, 0);
// Where a taxi in first comes back within RUNWAY_HOLD_M of the landing runway's centreline (the route's
// x = 0: it starts at the exit, on the centreline) after leaving it: the metres along the route of the
// runway-holding position before a crossing, or null if the route never crosses back. Worked out
// once per route and turn length, metre by metre.
const crossingsMade = new WeakMap(); // route -> Map(turnM -> metres or null)
export function runwayHoldAt(route, turnM) {
  if (!route) return null;
  let byTurn = crossingsMade.get(route);
  if (!byTurn) crossingsMade.set(route, (byTurn = new Map()));
  if (!byTurn.has(turnM)) {
    const total = taxiLength(route);
    let away = false;
    let found = null;
    for (let m = 0; m <= total && found === null; m += 1) {
      const off = Math.abs(taxiPlace(route, m, turnM).x);
      if (off > RUNWAY_HOLD_M) away = true;
      else if (away) found = m - 1;
    }
    byTurn.set(turnM, found);
  }
  return byTurn.get(turnM);
}
// Where the aircraft is m metres along the route: { leg, turn, heading, x, y }. Before the start it
// is straight behind it; past the end, straight on along the last heading.
export function taxiPlace(route, m, turnM) {
  const legs = taxiLegs(route, turnM);
  let x = 0;
  let y = 0;
  let h = 0;
  const straight = (d) => { const r = (h * Math.PI) / 180; x += d * Math.sin(r); y += d * Math.cos(r); };
  if (!legs.length || m <= 0) { straight(Math.min(0, m)); return { leg: 0, turn: 0, heading: 0, x, y }; }
  for (let i = 0; i < legs.length; i++) {
    const L = legs[i];
    const local = m - L.from;
    const last = i === legs.length - 1;
    if (L.sign && L.turnM > 0) {
      const along = Math.min(local, L.turnM);
      const rad = (L.angle * Math.PI) / 180;
      const r = L.turnM / rad;
      const [a0, a1] = [(h * Math.PI) / 180, (h * Math.PI) / 180 + L.sign * (along / r)];
      x += L.sign * r * (Math.cos(a0) - Math.cos(a1));
      y += L.sign * r * (Math.sin(a1) - Math.sin(a0));
      h += (L.sign * L.angle * along) / L.turnM;
      if (local < L.turnM) return { leg: i, turn: (L.sign * along) / L.turnM, heading: h, x, y };
    }
    if (local < L.length || last) {
      straight(local - L.turnM);
      return { leg: i, turn: 0, heading: h, x, y };
    }
    straight(L.length - L.turnM);
  }
  return { leg: legs.length - 1, turn: 0, heading: h, x, y }; // not reached
}

function chooseTaxiRoute(s, name) {
  s.taxiStop = { ...NO_STOP };
  if (name !== 'out' && name !== 'in') throw new Error(`Unknown taxi route ${name} (out or in)`);
  const route = s.taxiRoutes[name] ?? null;
  Object.assign(s, {
    taxiRoute: route, taxiRouteName: name,
    taxiM: 0, taxiLeg: 0, taxiTurn: 0, taxiHeadingChange: 0, taxiDone: false, taxiActive: false,
    taxiLegKt: s.vary.taxiStraightKt, docked: false, lineUp: false, linedUp: false,
    taxiStartHeading: name === 'out' ? taxiOutStart(route, s.taxiTurnM, departureOf(s)) : runwayEnd(s.route)?.course ?? 0,
    // A taxi in whose route crosses the landing runway (a leg marked crosses, flight.json arrival.taxiIn): held
    // short of it from the start, until the screenplay clears the crossing (SET runwayCrossing=cleared) once it is
    // read back, however far behind the aircraft the screenplay is. Any other route: no rule.
    runwayCrossing: name === 'in' && (route ?? []).some((leg) => leg.crosses) ? 'hold' : 'none',
  });
}

// --- The line-up at the departure -------------------------------------------
// The taxi out ends at the holding point of the take-off runway, facing across it (the kit's
// runway lineUp): the runway's centreline is `centre` metres ahead (its holding point `hold` metres
// ahead), and lining up is a 90° turn onto it (`turn`), then `after` metres along it. The take-off
// heading is the runway's: the taxi out starts facing that, less the line-up turn and the taxi's
// own turns (the push back turns us onto it). The stand's heading (gateHeading) is where we start.
// dep: departureFacts (src/airports.js); with no kit, heading 0 and no line-up turn.
export const PUSH_TURN_SECONDS = 20; // the push back turns us onto the taxi heading in about 20 s
// The heading the taxi out starts on: the runway heading, less the line-up turn and the taxi's turns.
export function taxiOutStart(route, turnM, dep = departureFacts(null)) {
  const turned = taxiPlace(route ?? [], taxiLength(route), turnM).heading;
  return wrap360(dep.heading - turnSign(dep.lineUp?.turn) * TAXI_DEG - turned);
}
// The legs that take us from the holding point onto the centreline (marked lineUp): straight on to
// where the turn starts (so that it ends on the centreline), the turn, then a short roll along it.
// from: the taxiway we hold on (the taxi out's last).
export function lineUpLegs(turnM, from, dep) {
  const radius = turnM / (Math.PI / 2);
  const lu = dep.lineUp;
  return [
    { taxiway: from ?? '', turn: 'straight', length: lu.centre - radius, lineUp: true },
    { taxiway: dep.runway, turn: lu.turn, length: turnM + lu.after, lineUp: true },
  ];
}
// Where the line-up starts along a taxi route (the holding point), or null if it has none.
export function lineUpFrom(route) {
  let m = 0;
  for (const leg of route ?? []) {
    if (leg.lineUp) return m;
    m += leg.length;
  }
  return null;
}
function startLineUp(s) {
  const dep = departureOf(s);
  if (s.lineUp || s.airborne || s.touchdown || !dep.lineUp) return; // no kit, no runway to line up on
  if (s.taxiRouteName !== 'out') finishTaxi(s);
  const out = s.taxiRoute ?? [];
  Object.assign(s, {
    taxiRoute: [...out, ...lineUpLegs(s.taxiTurnM, out.at(-1)?.taxiway, dep)],
    lineUp: true, linedUp: false, taxiDone: false, taxiing: true,
  });
}
function placeOnTaxi(s) {
  const at = taxiPlace(s.taxiRoute, s.taxiM, s.taxiTurnM);
  Object.assign(s, { taxiLeg: at.leg, taxiTurn: at.turn, taxiHeadingChange: at.heading });
}
// Straight to the end of the route (a chapter that starts at the holding point, before any line-up).
function finishTaxi(s) {
  if (!s.taxiRoute || s.lineUp) chooseTaxiRoute(s, s.touchdown ? 'in' : 'out');
  s.taxiM = taxiLength(s.taxiRoute);
  s.taxiDone = true;
  placeOnTaxi(s);
}

// The taxi: with the parking brake off, the captain pulls away and taxis at his speed for the leg,
// slows so he is at turn speed when the turn begins, takes the turn at that speed, and slows to a
// stop at the end of the route (the holding point at the departure), where taxiDone holds us. Into the arrival the
// route ends at the stand entry: he slows to the creep speed instead, and the docking carries on
// from there (tickDock). Told to hold short of a taxiway (taxiHold), he stops before it until cleared.
// Without a route chosen, taxiing takes the one out of the departure (or in, after the landing).
// After the landing it takes over once the roll-out is down to taxi speed; the take-off roll
// ends it; once airborne the taxi is reset. rollStarted: the take-off roll has the speed.
function tickTaxi(s, dt, rollStarted) {
  s.taxiActive = false;
  if (s.airborne) {
    if (s.taxiing || s.taxiRouteName) Object.assign(s, { taxiing: false, taxiRoute: null, taxiRouteName: null, taxiM: 0, taxiLeg: 0, taxiTurn: 0, taxiHeadingChange: 0, taxiDone: false, docked: false, taxiHold: 'none', runwayCrossing: 'none' });
    return;
  }
  if (!s.taxiing) return;
  if (!s.taxiRouteName) chooseTaxiRoute(s, s.touchdown ? 'in' : 'out');
  const legs = taxiLegs(s.taxiRoute, s.taxiTurnM);
  if (!legs.length) return;
  if (rollStarted) { s.taxiDone = true; s.linedUp = s.lineUp; return; }
  const total = legs.at(-1).to;
  const toStand = s.taxiRouteName === 'in';
  if (s.taxiDone) { if (toStand) tickDock(s, dt, total); return; }
  // Still rolling out, or rolling on along the runway to the exit ahead (tickArrival): the turn off
  // begins at the exit (the kit's), not before.
  if (s.touchdown && s.taxiM === 0 && (s.speed > s.vary.taxiKt + 0.5 || exitAhead(s) > EXIT_REACHED_M)) return;
  s.taxiActive = true;
  const at = taxiPlace(s.taxiRoute, s.taxiM, s.taxiTurnM);
  const turnKt = s.vary.taxiTurnKt;
  // The fastest speed from which planned braking still gets down to v at d metres further on.
  const brakeFrom = (v, d, plan = TAXI_PLAN) => Math.sqrt(v * v + (2 * plan * Math.max(0, d)) / KT_MS);
  // The speed for a stop d metres further on: the planned braking, then the last bit, then nothing.
  const stopIn = (d) => (d <= TAXI_LAST_M ? 0 : Math.max(TAXI_LAST_KT, brakeFrom(0, d)));
  let target = s.taxiLegKt;
  // Into the stand, a long straight: the long-straight speed, and one firmer, smooth braking for the
  // turn at its end (LONG_STRAIGHT_BRAKE); the turns and the other slowing as before.
  const legNow = legs[at.leg];
  const long = toStand && legNow && legNow.length - legNow.turnM > LONG_STRAIGHT_M;
  if (long) target = longStraightKt(s.vary);
  if (s.parkbrake !== 'released') target = 0;
  else if (at.turn !== 0) target = turnKt;
  else {
    const next = legs.find((L) => L.sign && L.from >= s.taxiM);
    if (next) target = Math.min(target, brakeFrom(turnKt, next.from - s.taxiM, long ? LONG_STRAIGHT_BRAKE : TAXI_PLAN));
    target = Math.min(target, toStand ? brakeFrom(s.vary.dockKt, total - s.taxiM) : stopIn(total - s.taxiM));
  }
  // Holding short: stopped HOLD_SHORT_M before the junction (ignored once past it).
  const hold = legs.find((L, i) => i > 0 && L.taxiway === s.taxiHold);
  // And at the runway-holding position before the landing runway, not yet cleared across it: the nearer one ahead.
  const crossAt = toStand && s.runwayCrossing === 'hold' ? runwayHoldAt(s.taxiRoute, s.taxiTurnM) : null;
  const holdAt = [hold ? hold.from - HOLD_SHORT_M : null, crossAt].filter((h) => h !== null && s.taxiM <= h + 0.05).sort((a, b) => a - b)[0] ?? null;
  const holding = holdAt !== null && s.taxiM <= holdAt + 0.05;
  if (holding) target = Math.min(target, stopIn(holdAt - s.taxiM));
  // The stop at the end of the taxi out, planned once as its braking begins, and flown as planned while nothing
  // changes (the brakes, the engines). Holding short he only eases: the clearance may come as he brakes.
  const free = !toStand && !holding && s.parkbrake === 'released' && (s.eng1.stable || s.eng2.stable);
  if (free && s.taxiStop.at !== total && s.speed > target && target === stopIn(total - s.taxiM)) s.taxiStop = planStop(s.taxiM, s.speed, total, dt);
  if (!free && s.taxiStop.seconds) s.taxiStop = { ...NO_STOP, at: total }; // broken off: on again, he eases to it
  if (s.taxiStop.seconds) {
    const p = s.taxiStop;
    p.t += dt;
    const braked = Math.max(0, p.t - p.roll);
    const over = p.t >= p.seconds - dt / 2;
    s.speed = over ? 0 : p.kt - p.brake * braked;
    s.taxiM = over ? total : p.from + (p.kt * p.t - (p.brake * braked * braked) / 2) * KT_MS;
    if (over) s.taxiStop = { ...NO_STOP };
  } else {
    rollTo(s, target, dt);
    s.taxiM += s.speed * KT_MS * dt;
  }
  if (holding && stoppedAt(s, holdAt)) Object.assign(s, { taxiM: holdAt, speed: 0 });
  // The end of the route: holding short at the departure; at the arrival, the stand entry, rolling on at the creep.
  // (Into the stand, the last 5 cm are no stop short of it: we roll on into the creep.)
  if (toStand) { if (s.taxiM >= total) s.taxiDone = true; } else if (stoppedAt(s, total)) Object.assign(s, { taxiM: total, speed: 0, taxiDone: true, taxiActive: false });
  const leg = s.taxiLeg;
  placeOnTaxi(s);
  if (s.lineUp && s.taxiDone) s.linedUp = true;
  // Each new leg, the captain's speed for it: his usual speed, a knot or so either way.
  if (s.taxiLeg !== leg) s.taxiLegKt = clamp(s.vary.taxiStraightKt + 2 * s.rand() - 1, 12, 18);
}

// Onto the stand at the arrival: the captain creeps the last metres (the kit's stand dock) at this
// flight's 2 to 3 kt, easing off at the very end, and stops on the mark (docked), where the docking
// board shows STOP. The parking brake set stops us wherever we are.
function tickDock(s, dt, total) {
  const stopAt = total + arrivalOf(s).dockM;
  if (s.docked) { s.speed = 0; return; }
  s.taxiActive = true;
  const left = stopAt - s.taxiM;
  const brakeFrom = Math.sqrt((2 * TAXI_PLAN * Math.max(0, left)) / KT_MS);
  const target = s.parkbrake === 'released' ? Math.min(s.vary.dockKt, Math.max(TAXI_LAST_KT, brakeFrom)) : 0;
  rollTo(s, target, dt);
  s.taxiM += s.speed * KT_MS * dt;
  if (s.taxiM >= stopAt - 0.02) Object.assign(s, { taxiM: stopAt, speed: 0, docked: true, taxiActive: false });
  placeOnTaxi(s);
}
// Metres to the stop mark on the stand at the arrival (0 elsewhere).
function dockDistance(s) {
  if (s.taxiRouteName !== 'in' || !s.taxiRoute) return 0;
  return s.docked ? 0 : Math.max(0, taxiLength(s.taxiRoute) + arrivalOf(s).dockM - s.taxiM);
}

// --- Turns ----------------------------------------------------------------
// The autopilot's turn (src/turn.js): TURN, rateForBank, bankForRate, turnStep, turnLead.
export { TURN, rateForBank, bankForRate, turnStep, turnLead } from './turn.js';
// On the ground: at the departure, the stand's heading, turned by the push back, then the taxi's
// own turns (the line-up's too); at the arrival, the track (the runway, then the taxi in).
function groundHeading(s) {
  if (s.touchdown) return wrap360(s.track);
  if (s.taxiRouteName) return wrap360(s.taxiStartHeading + s.taxiHeadingChange);
  const dep = departureOf(s);
  if (s.speed >= 1) return dep.heading; // rolling with no taxi route: the take-off roll
  const start = taxiOutStart(s.taxiRoutes.out, s.taxiTurnM, dep);
  const u = clamp(s.pushT / PUSH_TURN_SECONDS, 0, 1);
  return wrap360(dep.gateHeading + wrap180(start - dep.gateHeading) * u * u * (3 - 2 * u));
}
// The quickest the nose turns on the ground (degrees a second): the taxi's corners, 9 to 15; more is no turn.
const GROUND_TURN_MAX = 30;
function tickGroundHeading(s, dt) {
  // Pushing back: the brakes off at the gate, nobody taxiing, no thrust.
  if (!s.touchdown && !s.taxiing && !s.taxiRouteName && s.parkbrake === 'released' && s.thrust === 'idle' && s.speed < 1) s.pushT += dt;
  const before = s.heading;
  Object.assign(s, { heading: groundHeading(s), bank: 0 });
  // Only a real turn has a rate: the taxi's, the push back's. The nose settling onto the runway's own heading as the
  // wheels touch (a twentieth of a degree off the route's) is none, nor is any other such hair's breadth: the page's
  // clock splits time into steps with a sliver left over (src/clock.js), and a hair in a sliver read as hundreds of
  // degrees a second, which the screens then followed: the nose swung up to 50 degrees off and took seconds to return.
  const rate = dt > 0 ? wrap180(s.heading - before) / dt : 0;
  if (s.touchdown && !s.taxiRouteName) s.turnRate = 0;
  else if (Math.abs(rate) <= GROUND_TURN_MAX) s.turnRate = rate;
}

// --- The path in the air ------------------------------------------------------
// One answer to where the aircraft is and where its nose points (docs/archive/2026-11-11-heading-diagnosis.md):
// in the air it flies one path, and its position, heading, bank and turn rate all come from it.
// - On the route (NAV): the plan's legs with the autopilot's turns between them (src/route.js
//   pathAt): a fly-by turn at each corner, planned as the aircraft comes near it at the speed it
//   flies (cornerCurve, kept in s.curve), and a route's own turns (the turn that starts a route
//   planned again from where the aircraft is, the plan's vector). `flown` counts along the plan, so
//   the distance to go runs on without a jump (a little faster while a turn cuts a corner).
// - Off the route (s.free): it flies its nose (turnStep), moving the way it points. kind 'heading':
//   a controller's heading (the distance to go is then the direct distance to the next point plus
//   the rest of the plan); 'hold': the hold's circle (the distance to go held); 'wait': straight on,
//   at the arrival's vector point until the crew sets the heading after its readback (with no heading
//   still due from the screenplay, at most VECTOR_WAIT_S; round the hold's circle once it is too near), or past
//   the departure's fly-over point until high enough to turn (the distance to go held).
// - Back onto a path: planned again from where the aircraft is, its heading and bank (replanTo: a
//   direct-to, back to NAV, out of the hold, the fly-over's turn; replanVector: the arrival's vector).
// After take-off nothing turns below s.turnFloorFt (TURN.floorFt by default) above the departure field: the first waypoint
// is flown over, the turn there (or straight on until that high, then direct to the next).
export const VECTOR_WAIT_S = 30;
const heightOverField = (s) => s.altitude - departureOf(s).elevation;
// The points that are only corners of a turn's line, never a waypoint to go to.
const TURN_POINTS = new Set(['arc', 'ppos', 'vector']);
// The waypoint ahead on the plan from this leg: its end, or past a turn's points the one after them.
function fixAhead(route, leg) {
  let i = leg + 1;
  while (TURN_POINTS.has(route.points[i]?.kind) && i < route.points.length - 1) i += 1;
  return Math.min(i, route.points.length - 1);
}
// A point the autopilot cuts with a fly-by turn: between two legs, not a turn's own point, not the
// departure's fly-over.
const isCorner = (route, i) => i > 0 && i < route.points.length - 1 && !TURN_POINTS.has(route.points[i].kind) && !route.points[i].passed && !flownOver(route, i);
// A point flown over, then direct to the next: the departure's first, and any corner too sharp to cut
// (src/route.js SHARP_DEG). (Not one a route planned again already flies over on its own turns:
// passed, src/route.js directRoute.)
const flownOver = (route, i) => !route.points[i]?.passed && (Boolean(route.points[i]?.flyOver) || sharpCorner(route, i));
// Where the aircraft is off the route: its next point and the distance to it, straight; on a heading,
// the distance to go from there.
function placeFree(s) {
  const fix = s.route.points[s.free.fix];
  const leg = s.route.legs[s.free.fix - 1];
  const d = distanceNm({ lat: s.lat, lon: s.lon }, fix);
  Object.assign(s, { leg: s.free.leg, next: fix.name, nextDist: d });
  if (s.free.kind === 'heading') {
    s.toGo = d + s.route.length - (leg.start + leg.length);
    s.flown = Math.max(0, s.route.length - s.toGo);
  }
}
// Off the route from here: kind and what ends it (then: 'vector', or the index of the point to go
// direct to). Its next point: the one ahead of the leg it was on.
function goFree(s, kind, then = null) {
  s.free = { kind, then, t: 0, leg: s.leg, fix: Number.isInteger(then) ? then : fixAhead(s.route, s.leg) };
  s.curve = null;
  placeFree(s);
}
// The path planned again from where the aircraft is, its heading and bank: direct to the route's
// point i, then the rest of the plan (src/route.js directRoute). false (nothing changes) for a point
// behind us or none.
function replanTo(s, i, place = null) {
  if (!s.route || !(i >= 0)) return false;
  if (place) Object.assign(s, { lat: place.lat, lon: place.lon, heading: place.track, track: place.track });
  else if (!s.free) placeOnRoute(s); // (where the distance flown puts us, if it was just set)
  const route = directRoute(s.route, { lat: s.lat, lon: s.lon, leg: s.leg }, i, planFrom(s));
  if (!route) return false;
  Object.assign(s, { route, flown: 0, curve: null, free: null });
  setFromPath(s, placeOnRoute(s));
  return true;
}
// The heading, bank and turn rate from where the path has us: the nose along it, the bank for its
// turn at the speed flown.
function setFromPath(s, at) {
  if (!at) return;
  s.heading = at.heading;
  s.turnRate = at.perNm * (tas(s.speed, s.altitude) / 3600);
  s.bank = bankForRate(s.turnRate);
  s.track = s.heading;
}
// The true airspeed a turn is planned at: the faster of the speed now and the target speed, a little
// more (TURN_MARGIN), so that flown faster by then (still speeding up, climbing) it still turns at no
// more than the autopilot's rate and bank. (A turn planned for less than that, flown, banks more.)
const TURN_MARGIN = 1.08;
// Climbing below FL100 the speed is on its way up to 250 kt (the limit there) whatever the target is
// yet: planned for up to 30 kt more than now (about what it gains in a long turn).
const planKt = (s) => {
  const climbing = s.vs > 300 && s.altitude < 10000 ? Math.min(250, s.speed + 30) : 0;
  return Math.max(1, tas(Math.max(s.speed, Number(s.targetSpeed) || 0, climbing), s.altitude) * TURN_MARGIN);
};
// Where a turn planned from here starts: the heading, and the bank that turns the same way at the
// planning speed as the aircraft's bank does now (so the turn goes on from it without a jerk).
function planFrom(s) {
  const kt = planKt(s);
  const now = Math.max(1, tas(s.speed, s.altitude));
  return { heading: s.heading, bank: clamp(bankForRate(rateForBank(s.bank) * (kt / now)), -TURN.maxBank, TURN.maxBank), tasKt: kt };
}
// The fly-by turn at the end of the leg the aircraft is on, planned once as it comes within reach of
// it (or, from = 0, at once: a jump into it).
function planCorner(s, earliest) {
  const i = s.leg + 1;
  // (Still on the one planned, past its point or not.)
  if (s.curve?.route === s.route && (s.curve.corner === i || s.flown < s.curve.u1)) return;
  s.curve = null;
  if (!isCorner(s.route, i)) return;
  const leg = s.route.legs[s.leg];
  const kt = planKt(s);
  const reach = 2 * turnLead(wrap180(s.route.legs[i].track - leg.track), kt) + 3;
  if (leg.start + leg.length - s.flown > reach) return;
  const c = cornerCurve(s.route, i, kt, earliest);
  if (c) s.curve = { ...c, route: s.route };
}
// The turn the aircraft is on at `flown`: the fly-by turn planned (s.curve), or one of the route's.
const curveOn = (s) => (s.curve && s.flown >= s.curve.u0 && s.flown < s.curve.u1 ? s.curve
  : s.route.curves?.find((c) => s.flown >= c.u0 && s.flown < c.u1) ?? null);

// One step along the path in the air.
function flyPath(s, dt, rwy, headingDue) {
  if (heightOverField(s) >= (s.turnFloorFt ?? TURN.floorFt)) s.climbed = true;
  const nm = (tas(s.speed, s.altitude) * dt) / 3600;
  if (s.free) { flyFree(s, dt, nm, headingDue); return; }
  // Along the plan: on a turn, at the plan's distance its share of the turn covers.
  const leg = s.route.legs[s.leg] ?? s.route.legs[0];
  const legEnd = leg.start + leg.length;
  const c = curveOn(s);
  if (c) {
    const per = c.length > 0 ? (c.u1 - c.u0) / c.length : 1;
    s.flown += nm * per;
    if (s.flown >= c.u1) { s.flown = c.u1 + (s.flown - c.u1) / per; if (c === s.curve) s.curve = null; }
  } else s.flown += nm;
  // Past the threshold at the route's end: on down the runway (runwayM).
  if (rwy && s.flown > s.route.length) s.runwayM += (s.flown - s.route.length) * M_PER_NM;
  s.flown = Math.min(s.route.length, s.flown);
  // A point where the path stops: the departure's fly-over, the plan's vector point.
  const to = leg.to;
  if (s.flown >= legEnd && (flownOver(s.route, s.leg + 1) || (to.kind === 'vector' && s.route.points.indexOf(to) > 0))) {
    s.flown = legEnd;
    placeOnRoute(s);
    const i = s.route.points.indexOf(to);
    if (to.kind === 'vector') goFree(s, 'wait', 'vector');
    else if (!s.climbed || !replanTo(s, i + 1)) goFree(s, 'wait', i + 1);
    return;
  }
  placeOnRoute(s);
  planCorner(s, s.flown);
  setFromPath(s, placeOnRoute(s));
}
// Too near for the height still to lose: the way in from here (direct to the intermediate fix, then to the final
// approach fix) is shorter than DOWN_NM for each 1,000 ft down to that fix's altitude. A player who answers slowly at
// ×2 or ×4 leaves the aircraft flying straight on at the vector point for minutes, on some arrivals towards the field:
// with 11 NM left and still thousands of feet high, it landed kilometres too far.
// (3 NM for 1,000 ft: the pilots' rule of thumb. At 2.25 some still landed too far; at 5 s an answer nobody meets it.)
const DOWN_NM = 3;
function tooNear(s) {
  const [fix, faf] = s.route.points.slice(-3);
  return distanceNm({ lat: s.lat, lon: s.lon }, fix) + distanceNm(fix, faf) < (DOWN_NM * (s.altitude - faf.altitude)) / 1000;
}
// One step off the route: the nose turned as the autopilot turns it (turnStep), the aircraft moving
// the way it points. headingDue: the screenplay still has the controller's heading to set (tickSystems).
function flyFree(s, dt, nm, headingDue) {
  const f = s.free;
  f.t += dt;
  const selected = Number(s.selectedHeading);
  // At the vector point, the heading still to come: straight on, until it gets too near. From there round the hold's
  // circle, so the vector still has its miles when the heading is read back.
  if (f.kind === 'wait' && f.then === 'vector' && headingDue && tooNear(s)) f.circling = true;
  const circling = f.kind === 'hold' || f.circling;
  const target = circling ? { heading: s.heading, rate: HOLD_TURN_RATE }
    : f.kind === 'heading' && s.climbed && s.selectedHeading !== null && Number.isFinite(selected) ? { heading: selected, rate: 0, turn: s.selectedTurn }
      : { heading: s.heading, rate: 0 };
  const before = s.heading;
  Object.assign(s, turnStep(s.heading, s.bank, target, dt, target.turn));
  // Rolled out on it (the autopilot's capture never quite ends): on it, wings level.
  if (!target.rate && Math.abs(wrap180(target.heading - s.heading)) < 0.01 && Math.abs(s.bank) < 0.05) Object.assign(s, { heading: wrap360(target.heading), bank: 0, turnRate: 0 });
  const mid = ((before + wrap180(s.heading - before) / 2) * Math.PI) / 180;
  s.lat += (nm * Math.cos(mid)) / 60;
  s.lon += (nm * Math.sin(mid)) / (60 * Math.cos((s.lat * Math.PI) / 180));
  s.track = s.heading;
  placeFree(s);
  if (f.kind !== 'wait') return;
  // At the arrival's vector point: the heading the screenplay still has to set is waited for, however
  // late the readback (the captain covers it); with none to come, VECTOR_WAIT_S, then the turn anyway.
  if (f.then === 'vector' && headingDue) f.t = 0;
  else if (f.then === 'vector' && f.t >= VECTOR_WAIT_S) {
    const p = s.route.points[f.leg + 1];
    replanVector(s, p.heading, p.turn);
  } else if (Number.isInteger(f.then) && s.climbed) replanTo(s, f.then);
}
// Straight onto the path at once (a chapter jump or a skip): on a fly-by turn if the jump lands in
// one, the hold's bank if holding.
function settleHeading(s) {
  if (!s.airborne) {
    Object.assign(s, { heading: groundHeading(s), bank: 0, turnRate: 0 });
    return;
  }
  s.climbed = true;
  if (!s.route) {
    const selected = s.selectedHeading !== null && Number.isFinite(Number(s.selectedHeading)) ? Number(s.selectedHeading) : s.track;
    Object.assign(s, { heading: wrap360(selected), bank: 0, turnRate: 0 });
    return;
  }
  if (s.free) {
    const selected = Number(s.selectedHeading);
    if (s.free.kind === 'heading' && s.selectedHeading !== null && Number.isFinite(selected)) s.heading = wrap360(selected);
    const bank = s.free.kind === 'hold' ? bankForRate(HOLD_TURN_RATE) : 0;
    Object.assign(s, { bank, turnRate: rateForBank(bank), track: s.heading });
    return;
  }
  placeOnRoute(s);
  // A jump into a fly-by turn: the one ending this leg, or the one that began it.
  planCorner(s, 0);
  if (!curveOn(s) && s.leg > 0 && isCorner(s.route, s.leg)) {
    const c = cornerCurve(s.route, s.leg, planKt(s));
    if (c && s.flown <= c.u1) s.curve = { ...c, route: s.route };
  }
  setFromPath(s, placeOnRoute(s));
}

// The arrival's vector (src/route.js). The index of the vector's first point on the route (the
// plan's vector point, or a re-planned vector's start), or -1.
const vectorIndex = (route) => route?.points.findIndex((p) => p.kind === 'vector') ?? -1;
// Whether a heading set now plans the vector again: in the air, the localiser not captured, on the
// leg into the plan's vector point or past it (not the climb's vector, long before); on a plan with
// no room for its vector, from where the controller would give it (VECTOR_CALL_NM to go).
function onVector(s) {
  if (!s.route || !s.airborne || s.locCaptured || !runwayEnd(s.route)) return false;
  // On the missed approach: only the heading given with the clearance for the ILS (APPR armed) is
  // the vector onto the localiser; the circuit's headings before it are flown as set.
  if (s.missed) return s.ilsAgain && (s.controls.appr === 'on' || s.controls.loc === 'on');
  const i = vectorIndex(s.route);
  return i >= 0 ? s.leg + 1 >= i : s.toGo <= VECTOR_CALL_NM + 1;
}
// Whether this heading is the vector's: the heading its point carries (the plan's, or the one
// planned again; the runway's, on a plan with no room for it), within VECTOR_SAME_DEG.
function isVectorHeading(s, heading) {
  const p = s.route?.points[vectorIndex(s.route)] ?? runwayEnd(s.route)?.vector;
  return Boolean(p) && Number.isFinite(p.heading) && Math.abs(wrap180(heading - p.heading)) <= VECTOR_SAME_DEG;
}
// Already on the localiser's legs, or turning onto them: the vector is behind us.
function onFinal(s) {
  if (s.route.legs[s.leg]?.to.loc) return true;
  const c = curveOn(s);
  return Boolean(c?.corner && s.route.legs[c.corner]?.to.loc);
}
// The vector planned again from where the aircraft is (src/route.js, vectoredRoute): the turn
// onto the heading as the autopilot flies it (turnPath), out on it to the localiser, then the final.
// The controller's way round is kept only when the turn that way is under 180° (a late "turn left"
// never makes an orbit): s.selectedTurn follows. A heading the aircraft already flies on the
// vector (past its point, on its heading within VECTOR_SAME_DEG) changes nothing. The vector's
// heading coming with the aircraft already onto the localiser's legs (the call long late) is done
// with at once, as when the localiser captures: the aircraft stays on its line (another heading
// there is flown as set, off the line: a go-around's, one day). One that never meets the localiser
// outside the final approach fix: straight from here to the intermediate fix and down the localiser.
const VECTOR_SAME_DEG = 2;
// How far the nose turns from one heading to another going this way round, degrees (no way asked: 0).
function turnThatWay(from, to, way) {
  const change = wrap180(to - from);
  if (way === 'left') return change < 0 ? -change : 360 - change;
  return way === 'right' ? (change > 0 ? change : 360 + change) : 0;
}
function replanVector(s, heading, way) {
  if (turnThatWay(s.heading, heading, way) >= 180) way = null;
  if (s.selectedHeading !== null) s.selectedTurn = way;
  if (!s.missed && onFinal(s)) {
    if (s.selectedHeading !== null && isVectorHeading(s, heading)) Object.assign(s, { selectedHeading: null, selectedTurn: null });
    else if (s.selectedHeading !== null) goFree(s, 'heading'); // another heading there: flown as set, off the line
    return;
  }
  const i = vectorIndex(s.route);
  const past = !s.missed && !s.free && i >= 0 && s.flown > s.route.legs[i].start + (i === 0 ? -1 : 0);
  if (past && isVectorHeading(s, heading)) return;
  const from = { lat: s.lat, lon: s.lon };
  const turn = turnPath(from, planFrom(s), { heading }, way);
  const route = vectoredRoute(s.route, from, turn.marks, heading, turn.pts);
  if (route) {
    Object.assign(s, { route, flown: 0, curve: null, free: null });
    setFromPath(s, placeOnRoute(s));
    return;
  }
  // Never meeting the localiser outside the final approach fix (an arrival with no room for its
  // vector, src/check-flight.js notes it): straight from here to the intermediate fix, then down the
  // localiser, so the flight still lands.
  const { points } = s.route;
  const fix = points.findIndex((p, j) => j > (s.missed ? 0 : s.leg) && (p.loc || (p.kind === 'fix' && points[j + 1]?.loc)));
  if (s.missed) { missedDirect(s, fix); return; }
  replanTo(s, fix);
}

// --- The go-around (a special flight's: docs/2026-12-19-gusty-go-around-design.md) ---------------
// SET goAround=true: thrust to TOGA, the glide and the localiser let go (APPR off, as the go-around
// modes take over: SRS and GA TRK), the flare never starts; on the runway's track, off the route
// (goFreeMissed). The screenplay gives the climb (targetAltitude), the speed and the turns.
function startGoAround(s) {
  if (!s.airborne || !s.route || s.touchdown || s.missed) return;
  Object.assign(s, {
    wentAround: true, missed: true, ilsAgain: false, heldToGo: s.toGo, gustAtFt: 0, goAroundFloorFt: 0, talkBehind: false, climbing: false, onGlide: false, gsCaptured: false, flare: false, locCaptured: false,
    thrust: 'toga', selectedVs: null, altHeld: false, altHeldAt: null, lateConfig: false, vectorPending: false,
    selectedHeading: wrap360(Math.round(s.heading)), selectedTurn: null,
  });
  s.missedTrack = s.selectedHeading; // (the FMA's GA TRK while it is still the heading flown: src/fma.js)
  s.controls.appr = 'off';
  s.controls.loc = 'off';
  goFreeMissed(s);
}
// Off the route on the missed approach: flying the selected heading, the next point the runway's
// threshold (the route's last), so the distance to go is the straight distance back to it, never a
// step (placeFree): it shrinks over the runway, then grows round the circuit.
function goFreeMissed(s) {
  const last = s.route.points.length - 1;
  s.free = { kind: 'heading', then: null, t: 0, leg: last - 1, fix: last };
  s.curve = null;
  placeFree(s);
}
// Cleared for the ILS on a heading that never meets the localiser outside the final approach fix
// (a circuit flown too tight): direct to the intermediate fix from here, then down the localiser.
function missedDirect(s, i) {
  const route = i >= 0 ? directRoute(s.route, { lat: s.lat, lon: s.lon, leg: 0 }, i, planFrom(s)) : null;
  if (!route) return;
  Object.assign(s, { route, flown: 0, curve: null, free: null, selectedHeading: null, selectedTurn: null });
  setFromPath(s, placeOnRoute(s));
}
// The big gust on the final (SET gust=on): its share now, 0 to 1, building over 2 s, held 4 s, gone
// over the next 6 (nothing before or after). Its size, each flight its own (from the air's own
// waves: no draw taken from the flight's generator): the speed lost, 11 to 16 kt below the air's
// own wander at its lowest (a fast moment of the air never cancels it: the speed always falls past
// the approach speed less 5, the "Speed" call's), and how far below the glide path it pushes, 30 to 50 ft.
export const GUST_S = 12;
export const BIG_GUST_DOWN = 8;
export function bigGustAt(s) {
  if (s.gustT === null || s.gustT === undefined || !Number.isFinite(s.gustT)) return { share: 0, kt: 0, ft: 0 };
  const since = s.t - s.gustT;
  if (since < 0 || since > GUST_S) return { share: 0, kt: 0, ft: 0 };
  const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };
  const share = smooth(since / 2) * (1 - smooth((since - 6) / 6));
  const phase = s.air?.waves?.speed?.[0]?.phase ?? Math.PI;
  const size = (phase / (2 * Math.PI)) % 1;
  return { share, kt: share * (11 + 5 * size), ft: share * (30 + 20 * size) };
}
// The climb's vector (src/route.js climbVectorRoute): a heading set while the fix the climb's
// direct-to will name is still ahead on the route (marked departureDirect) gives the ND a plan of
// its own (s.free.plan: the route and the leg of it the aircraft is on), from where the aircraft
// turns, out on the heading and on to that fix, so the green line is where the aircraft goes. Only
// the ND reads it: the aircraft flies the heading as before, the distance to go is the route's.
// Planned at the step after the heading is set (its way round comes just after it), once high
// enough to turn (s.climbed); again from where the aircraft is once rolled out on the heading (so
// the leg runs through it exactly) and as it comes within half the leg's length of its end (a leg
// cut short of where the fix is abeam). Gone
// with the free flight (a direct-to, back to NAV, a chapter jump).
const ROLLED_OUT_DEG = 0.05;
const ALL_BUT_THERE_DEG = 30; // more than the heading turns while a full bank rolls out
function planClimbVector(s) {
  const f = s.free;
  const heading = Number(s.selectedHeading);
  const fix = s.route.points.findIndex((p, j) => j > f.leg && p.departureDirect);
  f.plan = null;
  if (fix < 0 || s.selectedHeading === null || !Number.isFinite(heading)) return;
  const from = { lat: s.lat, lon: s.lon };
  const turn = turnPath(from, { heading: s.heading, bank: s.bank, tasKt: Math.max(1, tas(s.speed, s.altitude)) }, { heading }, s.selectedTurn);
  const route = climbVectorRoute(s.route, from, turn.marks, heading, fix);
  if (route) f.plan = { route, leg: 0, turning: turn.marks.length > 0 };
}
function followClimbVector(s) {
  const f = s.free;
  if (f.planDue && s.climbed) {
    f.planDue = false;
    // The controller's heading off the route, read back once the aircraft has turned past it: "left" would now be nearly
    // a full circle, so it goes the short way, as on the arrival (replanVector). So too with the nose all but there, still
    // banked that way in the route's own turn: rolling out it passes the heading, and "left" again would be the circle.
    if (!f.turned && !s.missed) {
      const thatWay = turnThatWay(s.heading, Number(s.selectedHeading), s.selectedTurn);
      if (thatWay >= 180 || thatWay < ALL_BUT_THERE_DEG) s.selectedTurn = null;
    }
    f.turned = true;
    planClimbVector(s);
  }
  const p = f.plan;
  if (!p) return;
  // The leg the aircraft is on: past a leg's end (along it, in a flat frame round the aircraft), the next.
  const k = Math.cos((s.lat * Math.PI) / 180);
  const xy = (q) => [wrap180(q.lon - s.lon) * 60 * k, (q.lat - s.lat) * 60];
  while (p.leg < p.route.legs.length - 1) {
    const [a, b] = [xy(p.route.legs[p.leg].from), xy(p.route.legs[p.leg].to)];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    if (-a[0] * dx - a[1] * dy < dx * dx + dy * dy) break;
    p.leg += 1;
  }
  const end = p.route.points.find((q) => q.kind === 'intercept');
  // (Rolled out: on it, wings level, as flyFree settles it at the end of the turn; then planned again once.)
  const rolledOut = s.bank === 0 && Math.abs(wrap180(Number(s.selectedHeading) - s.heading)) < ROLLED_OUT_DEG;
  // (Past the abeam point, the direct-to long late: no plan of its own, the route's line as before.)
  if (p.route.legs[p.leg].from === end) f.plan = null;
  else if (rolledOut && (p.turning || (end.shortCut && distanceNm(s, end) < CLIMB_LEG_NM / 2))) planClimbVector(s);
}
// The runway at the end of the route (fullRoute), or null.
const runwayEnd = (route) => {
  const p = route?.points.at(-1);
  return p?.kind === 'runway' ? p : null;
};
const FT_PER_NM = 6076.12;
const M_PER_NM = 1852;
// Below FL100 the descent eases to about 1,000 ft/min.
const SLOW_DESCENT = 1000;
const FL100 = 10000;
// The ILS: in range within 30 NM of the runway; a dot is 0.8° of localizer, 0.35° of glide slope.
const ILS_RANGE_NM = 30;
const LOC_DEG_PER_DOT = 0.8;
const GS_DEG_PER_DOT = 0.35;
// Autobrake MED with the ground spoilers out: about 4.4 kt/s (this flight's ±10 %) down to 60 kt,
// whatever the reverse adds (the autobrake holds a rate); then the reverse is at idle and the
// captain eases the braking off towards taxi speed, 1 kt/s at 20 kt.
// With the exit close (ahead: metres to it), the captain brakes harder when that slowing would leave
// him too little room to come down from taxi speed to exitKt by the exit (the turn speed once cleared
// off the runway; a stop there if not yet), at the taxi's braking (TAXI_BRAKE): the whole slowing
// scaled up just enough, to MAX_BRAKE at most. Only ever more than the normal rate, and only when
// needed; an exit beyond that, he rolls past. Without the ground spoilers (the lever left or put back
// in) there is no autobrake, and he plans the same way with his own feet once he is on the brakes.
const MAX_BRAKE = 3 / KT_MS; // kt/s (5.8): 3 m/s², the autobrake MED's rate (docs/flight-facts.md)
const SLOW_KT = 60; // kt, where the braking starts to ease off
const normalRate = (v) => (v >= SLOW_KT ? 4.4 : 1 + (3.4 * Math.max(0, v - 20)) / 40);
// Metres the normal slowing (normalRate times decel) takes from v down to vEnd (kt): ∫ v dv / rate,
// in three pieces. Between 20 and 60 kt the rate is a + b·v, whose integral is v/b - (a/b²)·ln(a + b·v).
function rollDistance(v, vEnd, decel = 1) {
  const b = 3.4 / 40, a = 1 - 20 * b;
  const F = (x) => x / b - (a / (b * b)) * Math.log(a + b * x);
  const part = (lo, hi, f) => (Math.min(v, hi) > Math.max(vEnd, lo) ? f(Math.max(vEnd, lo), Math.min(v, hi)) : 0);
  const kt2 = part(SLOW_KT, Infinity, (x, y) => (y * y - x * x) / (2 * 4.4))
    + part(20, SLOW_KT, (x, y) => F(y) - F(x))
    + part(0, 20, (x, y) => (y * y - x * x) / 2);
  return (kt2 * KT_MS) / decel;
}
function brakingFor(s, ahead = 0, exitKt = 0) {
  // The first second: the spoilers are still coming up and the brakes not yet on.
  if (s.t - s.touchdownT < 1) return 0.8;
  const taxiKt = s.vary.taxiKt;
  // Metres left to be down to taxi speed in: the exit, less the slowing from there to exitKt.
  const room = ahead - (Math.max(0, taxiKt * taxiKt - exitKt * exitKt) * KT_MS) / (2 * TAXI_BRAKE);
  if (!s.spoilersOut) {
    // No ground spoilers, so no autobrake: drag, the reverse and, after a few seconds, the captain's brakes.
    const onBrakes = s.t - s.touchdownT > 3;
    const drag = 0.8 + (s.rev && s.thrust === 'rev' ? 1 : 0) + (onBrakes ? 1.5 : 0);
    if (!(ahead > 0) || !onBrakes) return drag;
    const wanted = room > 0 ? ((s.speed * s.speed - taxiKt * taxiKt) * KT_MS) / (2 * room) : MAX_BRAKE;
    return Math.max(drag, Math.min(wanted, MAX_BRAKE));
  }
  const rate = normalRate(s.speed) * s.vary.decel;
  if (!(ahead > 0)) return rate;
  const needs = rollDistance(s.speed, taxiKt, s.vary.decel);
  if (needs <= room) return rate;
  const most = MAX_BRAKE / rate;
  return rate * (room > 0 ? Math.min(needs / room, most) : most);
}

// The glide path's slope in feet per NM: about 318 for 3°.
const glidePerNm = (rwy) => Math.tan((rwy.glideSlope * Math.PI) / 180) * FT_PER_NM;
// Height of the glide path above sea level, this far (NM) before the threshold: 3° above the
// threshold elevation, crossing the threshold at 50 ft.
export const glideAltitude = (rwy, nm) => rwy.elevation + TCH_FT + glidePerNm(rwy) * nm;
// The descent path's altitude this far (NM) to go (flight.arrival.descentPath, src/route.js fullRoute):
// the final approach fix's altitude from levelNm in, ftPerNm higher for each NM further out.
// The descent path rides only when the cleared altitude is more than this below (ft): not in the cruise or level.
export const PATH_FROM = 250;
export const descentPathAltitude = (p, toGo) => p.altitude + Math.max(0, toGo - p.levelNm) * p.ftPerNm;
// NM to go to the threshold, negative once past it (on the runway).
const toThreshold = (s) => s.toGo - s.runwayM / M_PER_NM;

// An engine's generator is on line from this N2 (%), a little under idle (a game rule: idle is about 60).
export const GENERATOR_N2 = 50;

// Both batteries on = the aircraft is powered; so it is on ground power selected on, and on the generator of a
// running engine or of the APU once available (a battery switched off then darkens nothing). Settled every tick and
// at a chapter's start (applyPreset), so its first frame has the power its switches give: a page that drew or booted
// its screens before the first step flown found them dark, then ran their self test in the air (24 Dec 2026).
function settlePower(s) {
  const c = s.controls;
  const generator = (master, e) => master === 'on' && e.n2 >= GENERATOR_N2;
  const batteries = (c.bat1 === 'on' && c.bat2 === 'on') || c.extpwr === 'on';
  const apuGenerator = c.apumaster === 'on' && s.apu.avail;
  s.powered = batteries || apuGenerator || generator(c.master1, s.eng1) || generator(c.master2, s.eng2);
  return { batteries, apuGenerator };
}

// headingDue (the screenplay's runner, src/runner.js headingDue): a controller's heading is still to
// be set, after its readback. The arrival's vector point then waits for it as long as it takes, so the
// turn never starts before the readback; without it (a jump past the readback, or no screenplay),
// the point waits VECTOR_WAIT_S, then turns anyway.
export function tickSystems(s, dt, { headingDue = false, playerAway = false } = {}) {
  const c = s.controls;
  const a = aircraftOf(s);
  s.t += dt;
  const speedBefore = s.speed;
  // The air of the day at this moment (src/air.js): nothing on the ground. gustStep: the speed its
  // gusts add (or take) this step.
  let air = airAt(s);
  // The big gust on a special flight's final (SET gust=on): the speed falls away and the glide path
  // the autopilot rides drops below the beam for a few seconds (nothing on an ordinary flight).
  const big = s.gustT === null ? null : bigGustAt(s);
  if (big && big.share > 0) air = { ...air, speed: air.speed - big.share * Math.max(0, air.speed) - big.kt, glide: air.glide - big.ft };
  const gustStep = air.speed - s.gustKt;
  // The auto-thrust holding the speed (src/athr.js): the N1 it asks for, or null (the steady values).
  // Approach thrust still well above the cleared altitude: idle, the elevator holding the speed.
  const mode = speedMode(s);
  const held = mode === 'thrust';
  if (held) tickDrag(s, dt); else s.dragNow = null;
  // In the flare the thrust only comes back (to idle at the RETARD), never up for the speed it loses.
  let athr = held ? athrN1(s, dt > 0 ? gustStep / dt : 0) : mode === 'pitch' ? a.idleN1 : null;
  if (athr !== null && s.flare) athr = Math.min(athr, (s.eng1.n1 + s.eng2.n1) / 2);
  if (c.chrono === 'run') s.chronoT += dt; else if (c.chrono === 'reset') s.chronoT = 0;

  // EXT PWR only stays on while ground power is plugged in.
  if (!s.groundPower) c.extpwr = 'off';
  const { batteries, apuGenerator } = settlePower(s);
  // The APU starts on the batteries (or ground power), whatever the engines give: without them it behaves as if its
  // master were off, until the captain puts them back (needsFor). Once available it keeps itself going.
  const apuPowered = batteries || apuGenerator;

  // APU: 35 to 55 s to AVAIL (this flight's draw); the START light goes out when available.
  if (c.apumaster === 'on' && apuPowered) {
    if (c.apustart === 'on' || s.apu.avail) s.apu.n = Math.min(100, s.apu.n + (dt * a.apuAvailN) / s.vary.apuSeconds);
    if (!s.apu.avail && s.apu.n >= a.apuAvailN) { s.apu.avail = true; c.apustart = 'off'; }
  } else {
    s.apu.n = Math.max(0, s.apu.n - dt * 5);
    s.apu.avail = false;
    c.apustart = 'off';
  }

  // Engines: starter to the light-up (22 % N2), fuel and light-up, EGT peak, stabilise at idle.
  const bleed = s.apu.avail && c.apubleed === 'on';
  const { lightUpN2, lightUpFlow, peakEgt, peakUntilN2 } = a.start;
  for (const [k, id, master] of [[0, 'eng1', c.master1], [1, 'eng2', c.master2]]) {
    const e = s[id];
    if (master !== 'on') {
      // Fuel off: the engine winds down, quickly at first, then slowly (N2 below 5 % in about
      // half a minute from idle, the fan stops a little sooner).
      e.n2 = Math.max(0, e.n2 - dt * Math.max(0.6, e.n2 * 0.07));
      e.n1 = Math.max(0, e.n1 - dt * Math.max(0.4, e.n1 * 0.12));
      e.ff = 0;
      approach(e, 'egt', 20, dt * 0.2);
      e.stable = false;
      continue;
    }
    if (!e.stable) {
      // In the air an engine whose master is back on relights by itself, windmilling (src/runner.js:
      // the captain puts back a master you switched off); on the ground it needs the starter.
      if (!s.airborne && (c.engmode !== 'start' || (!bleed && e.n2 < lightUpN2))) continue;
      e.n2 = Math.min(a.idleN2, e.n2 + dt * (e.n2 < lightUpN2 ? 1.5 : 1.4) * s.vary.spool[k]);
      e.ff = e.n2 >= lightUpN2 ? lightUpFlow : 0;
      approach(e, 'egt', e.n2 < lightUpN2 ? 20 : e.n2 < peakUntilN2 ? peakEgt + s.vary.egtPeak[k] : a.idleEgt, dt * 0.5);
      e.n1 = e.n2 < lightUpN2 ? e.n2 * 0.1 : 2.2 + ((e.n2 - lightUpN2) / (a.idleN2 - lightUpN2)) * (a.idleN1 - 2.2);
      if (e.n2 >= a.idleN2) e.stable = true;
    } else if (athr !== null) {
      // The auto-thrust holding the speed (or at idle, coming down): N1 follows it as fast as the
      // engine spools, and N2, EGT and fuel flow follow the N1.
      e.n1 = spoolTo(e.n1, athr, dt);
      const [n2, egt, ff] = engineAt(s, e.n1);
      approach(e, 'n2', n2, dt * 0.6);
      approach(e, 'egt', egt, dt * 0.3);
      e.ff = s.holding && s.airborne ? a.fuel.holdFlow / 2 : ff;
    } else {
      const [n1, n2, egt, ff] = steady(s, thrustNow(s));
      approach(e, 'n1', n1 + speedTrim(s, air) + athrHunt(s, air), dt * 0.6);
      // Trimmed by the auto-thrust, N2, EGT and fuel flow follow the N1 (a point of N1: about half
      // a point of N2, 6 °C and 3 % fuel flow).
      const off = s.airborne && TRIMMED.includes(s.thrust) ? clamp(e.n1 - n1, -12, 12) : 0;
      approach(e, 'n2', n2 + 0.45 * off, dt * 0.6);
      approach(e, 'egt', egt + 6 * off, dt * 0.3);
      e.ff = s.holding && s.airborne ? a.fuel.holdFlow / 2 : ff * (1 + 0.03 * off);
    }
  }

  // Take-off roll and lift-off (not after a landing: reverse thrust also spools the engines up).
  s.rev = !s.airborne && REVERSE.includes(s.thrust);
  const thrustUp = !s.rev && s.eng1.n1 > 70 && s.eng2.n1 > 70;
  const rollStarted = !s.airborne && !s.touchdown && s.parkbrake === 'released' && thrustUp;
  if (rollStarted) s.speed += dt * Math.max(1.5, 5 - s.speed * 0.015);
  tickTaxi(s, dt, rollStarted);
  s.dockM = dockDistance(s);
  if (s.rotated && !s.touchdown) s.airborne = s.t - s.rotateT >= 3;
  s.gearUp = s.airborne && c.gear === 'up';

  // Flight model: not a simulator, just smooth movement towards the screenplay's targets.
  // Until the screenplay gives a target altitude, the aircraft holds what it has.
  // A heading set on the arrival's vector: planned again from here, now its way round is known.
  if (s.vectorPending) {
    s.vectorPending = false;
    if (s.selectedHeading !== null && onVector(s)) replanVector(s, s.selectedHeading, s.selectedTurn);
  } else if (s.selectedHeading !== null && c.loc !== 'on' && c.appr !== 'on' && onVector(s) && isVectorHeading(s, s.selectedHeading) && onFinal(s)) {
    // The vector's heading still held at the turn onto the localiser, the approach not armed yet
    // (cleared for the ILS late): done with, as the localiser would take it; the route turns us in.
    Object.assign(s, { selectedHeading: null, selectedTurn: null });
  }
  const rwy = runwayEnd(s.route);
  const glide = Boolean(s.onGlide && rwy);
  // The auto-thrust holding the speed: the engines' push against the drag and the slope, and the gusts.
  // Otherwise the speed goes to the target (the air of the day's moved), at most 1.5 kt/s down, 2 up.
  if (s.airborne && s.flare) s.speed = Math.max(0, s.speed - dt); // thrust to idle: a few knots lost
  else if (held) s.speed = Math.max(0, s.speed + accelAt(s) * dt + gustStep);
  // (In the big gust the airspeed goes at once, as a gust takes it: up to 8 kt/s down, BIG_GUST_DOWN.)
  else if (s.airborne && s.targetSpeed > 0) s.speed += Math.max(-(big && big.share > 0 ? BIG_GUST_DOWN : 1.5) * dt, Math.min(2 * dt, s.targetSpeed + air.speed - s.speed));
  s.gustKt = air.speed;
  if (s.targetAltitude > 0) s.takeoffClimb = false;
  if (s.airborne && (s.targetAltitude > 0 || glide || s.flare || s.takeoffClimb)) {
    let wanted;
    let k = 0.5;
    if (s.takeoffClimb && !s.flare && !glide) {
      // Just off the runway, before the cleared altitude: the V/S builds from 0 at lift-off to this
      // flight's take-off climb rate (about 1,000 ft/min a second and a half later).
      wanted = s.vary.liftoffVs + air.vs;
      k = LIFTOFF_K;
    } else if (s.flare) {
      // The flare: the sink rate comes down to this flight's touchdown rate, about 200 ft/min. Floating
      // on (a soft touch, an early flare and a gust's knots all in one landing), the captain puts it
      // down: as firm as the firmest of the draws (FLOAT), so the wheels stay in the touchdown zone.
      const floated = clamp((s.runwayM - FLOAT.fromM) / (FLOAT.toM - FLOAT.fromM), 0, 1);
      wanted = -(s.vary.sink + Math.max(0, FLOAT.sink - s.vary.sink) * floated);
      k = 1.5;
    } else if (glide) {
      // On the glide slope: down at the ground speed's share of 3°, plus a pull back onto the
      // path. Below it (capturing from below), level until the path comes down to meet us.
      const path = glideAltitude(rwy, toThreshold(s)) + air.glide;
      const along = (tas(s.speed, s.altitude) * glidePerNm(rwy)) / 60;
      wanted = clamp(-along + air.glideRate + (path - s.altitude) * 4, -1500, 0);
    } else if (s.selectedVs !== null) {
      // A selected vertical speed, towards the target altitude; level if the target is the other way.
      // Once the capture would ask for less than the selected rate, the capture has it: V/S ends.
      const capture = (s.targetAltitude - s.altitude) * 3;
      const v = s.selectedVs;
      wanted = v < 0 ? Math.max(v, Math.min(0, capture)) : Math.min(v, Math.max(0, capture));
      if (v < 0 ? capture > v : capture < v) s.selectedVs = null;
    } else {
      // Climb at the climb rate; descend at the descent rate, easing to about 1,000 ft/min below FL100.
      // The air of the day: level, the altitude held within a few tens of feet (slow corrections);
      // climbing or descending, the rate a little either side of the aim.
      // An arrival with a descent path (flight.arrival.descentPath, on the runway's point: fullRoute):
      // the managed descent comes down at its rate to the path and then rides it (the FMS's path, the
      // "3 to 1"), never below it, at whatever rate the path asks, so the aircraft stays high longer.
      // Only once a lower altitude is cleared (more than PATH_FROM below): level (the cruise, a level-off),
      // the air of the day's wander stays, and the path never holds the aircraft down.
      const path = rwy?.descentPath && s.targetAltitude < s.altitude - PATH_FROM ? descentPathAltitude(rwy.descentPath, s.toGo) : null;
      const onPath = path !== null && path > s.targetAltitude;
      const down = path !== null ? s.descentRate : s.altitude > FL100 ? s.descentRate : Math.min(s.descentRate, SLOW_DESCENT);
      const floor = onPath ? path : s.targetAltitude;
      const slope = onPath ? (tas(s.speed, s.altitude) * rwy.descentPath.ftPerNm) / 60 : 0;
      const aim = clamp((floor + air.alt - s.altitude) * 3 - slope + air.altRate, -down, onPath ? 0 : s.climbRate);
      wanted = aim + air.vs * Math.min(1, Math.abs(aim) / 1000);
      if (s.altHeld && s.altHeldAt === s.targetAltitude) wanted = clamp(wanted, -LEVEL_VS, LEVEL_VS);
    }
    s.vs += (wanted - s.vs) * Math.min(1, dt * k);
    s.altitude = Math.max(0, s.altitude + (s.vs * dt) / 60);
  }

  // Along the route: true airspeed once rolling or flying; fuel burns with both engines' flow.
  // In the air, the path (flyPath: the position, the heading and the bank from it). On the runway,
  // along the route's first leg (the take-off roll) or, past the threshold at the route's end, on
  // down the runway (runwayM). Taxiing goes along the taxi route instead (taxiM).
  const circling = s.holding && s.airborne;
  if (s.route && s.airborne) {
    if (s.free?.kind === 'heading') followClimbVector(s);
    flyPath(s, dt, rwy, headingDue);
  } else if (s.route) {
    if (s.speed > 1 && !s.taxiActive) {
      const ahead = s.flown + (tas(s.speed, s.altitude) * dt) / 3600;
      if (rwy && ahead > s.route.length) s.runwayM += (ahead - Math.max(s.flown, s.route.length)) * M_PER_NM;
      s.flown = Math.min(s.route.length, ahead);
    }
    placeOnRoute(s);
  }
  tickArrival(s, dt, rwy);
  tickTalkBehind(s, rwy, playerAway);
  tickLate(s); // a late approach: needs this step's radio altitude
  // Positive climb: what the pilot monitoring sees before calling it, the V/S needle and its green
  // number up, the radio altitude and the altitude climbing off the runway (POSITIVE_CLIMB). Held
  // until touchdown, so a bump on the way up doesn't take it back.
  if (s.airborne && !s.climbing && s.vs >= POSITIVE_CLIMB.vs && s.radioAlt >= POSITIVE_CLIMB.radioAlt) s.climbing = true;
  // Before departure, on the ground (stopped or taxiing out): the take-off runway's heading, as
  // before (the taxi's turns are only seen out of the window). Stopped anywhere else (after a
  // landing), the track stays where the route left it.
  if (s.route && !s.airborne && (s.speed < 1 || s.taxiActive) && s.flown < 1) s.track = departureOf(s).heading;
  // Into the arrival, from the turn off the runway to the stand: the runway course plus the taxi's turns.
  if (rwy && !s.airborne && s.taxiRouteName === 'in') s.track = (rwy.course + s.taxiHeadingChange + 360) % 360;
  if (!s.airborne) tickGroundHeading(s, dt);
  else if (!s.route) {
    // No route (old callers): the nose turns towards the selected heading, or the track.
    const selected = s.selectedHeading !== null && Number.isFinite(Number(s.selectedHeading)) ? Number(s.selectedHeading) : s.track;
    Object.assign(s, turnStep(s.heading, s.bank, { heading: selected, rate: 0 }, dt, s.selectedTurn));
  }
  const burn = ((s.eng1.ff + s.eng2.ff) * dt) / 3600;
  // Holding, the fuel never goes below the final reserve.
  s.fob = Math.max(circling ? Math.min(s.fob, a.fuel.finalReserve) : 0, s.fob - burn);
  s.gw = s.zfw + s.fob;
  tickTurbulence(s, dt);
  // The wings and the nose never quite still in the air; the speed trend from this step's change.
  s.bankWobble = s.airborne ? air.bank : 0;
  s.pitchWobble = s.airborne ? air.pitch : 0;
  if (dt > 0) s.speedTrend += (((s.speed - speedBefore) / dt) * 10 - s.speedTrend) * Math.min(1, dt / TREND_SECONDS);
  tickMissed(s, dt);
  const weather = weatherOf(s.scenery?.weather);
  if (weather) s.weatherAt = followJourney(s.weatherAt, weather, { now: s.toGo - s.runwayM / 1852, route: s.route, lat: s.lat, lon: s.lon });
  s.groundSeen = !weather || groundSeenAt(weather, s.weatherAt.toGo);
}
// The talk behind the aircraft on the arrival, at ×2 or ×4 with a player who is there but answers slowly:
// each answer takes its real seconds, two or four times the flight, so the screenplay said "Glide slope"
// long after the aircraft had met it, and it landed kilometres past the threshold. So the aircraft's place
// says it too: still clean, or still at a clean speed, BEHIND_NM out (a prompt player has flaps one by 17 NM even at ×4), or on the
// localiser and BEHIND_DOTS above the glide path with the glide still not called (the screenplay calls it
// just below the path, at -0.3; saying "Localiser" first may take a prompt one a little past that). From
// there to the end of the roll the flight stays at ×1 (src/clock.js normalOnly).
// playerAway: nobody is answering (or the crew flies): the captain's steps are then timed in flight seconds
// (src/runner.js) and mostly keep up by themselves: clean at BEHIND_NM he is at times, well below the glide path, and lands
// well, so the speed stays. But with the tab held back by the browser the lines can't go on, and at ×4 even he fell behind
// (Nice–Innsbruck met the glide 1,200 ft high at 250 kt and landed at 1,116 m, others kilometres too far). So for him:
// still clean BEHIND_DOTS above the path, or AWAY_NM out (in an ordinary tab he has flaps one by 10.7 NM, 28 Dec 2026).
// Later still, whoever is or isn't there, the aircraft starts down the glide by itself (onGlide), while it can still
// land: the captain flies, and the words "Glide slope" come when the talk gets there. (A minute an answer at ×1, or nobody
// there at ×4, the lines still taking their real time, called it at 4.8 NM, far above, and landed kilometres too far.)
// When: coming down CATCH_FT a mile faster than the glide falls (what 1,500 ft/min gives at about 160 kt), it would be back
// on it only CATCH_NM from the runway. Not a number of dots: someone who answers within 12 s at ×4 is at times two dots
// above it, but far out; he never had less than 3.6 NM left (24 Dec 2026: 4,390 flights, all eleven), so he always hears it called first.
const BEHIND_NM = 15;
const BEHIND_DOTS = 0.5;
const AWAY_NM = 10;
const CLEAN_KT = 220; // still told to fly faster than this: the talk is not at flaps one yet, whoever moved the lever
const CATCH_FT = 200;
const CATCH_NM = 2.5;
function tickTalkBehind(s, rwy, playerAway) {
  if (!rwy || !s.airborne || s.onGlide) return;
  if (s.locCaptured && s.toGo - (s.altitude - glideAltitude(rwy, s.toGo)) / CATCH_FT <= CATCH_NM) { Object.assign(s, { talkBehind: true, onGlide: true }); return; }
  if (s.talkBehind) return;
  const above = s.gsDev >= BEHIND_DOTS;
  const clean = !s.missed && s.toGo <= BEHIND_NM && (s.controls.flaps === aircraftOf(s).flaps[0] || s.targetSpeed > CLEAN_KT);
  if (clean ? !playerAway || above || s.toGo <= AWAY_NM : s.locCaptured && above) s.talkBehind = true;
}
// The missed approach (a special flight's go-around): over once the glide slope is caught again. The
// runway and its lights (approachSeen) go as the nose comes up and stay away round the circuit; they
// come back as the localiser is caught, lined up with them again. Eased both ways: never a pop.
const APPROACH_GONE_S = 4;
const APPROACH_BACK_S = 8;
function tickMissed(s, dt) {
  if (s.missed && s.onGlide) s.missed = false;
  if (s.wentAround && Number.isFinite(s.heldToGo)) s.heldToGo = Math.min(s.heldToGo, s.toGo);
  // (The screenplay waits on it: the gust has come, or the go-around has.)
  s.gustCame = s.gustT !== null || s.wentAround;
  const seen = s.missed && !s.locCaptured ? 0 : 1;
  if (s.approachSeen !== seen) s.approachSeen = clamp(s.approachSeen + clamp(seen - s.approachSeen, -dt / APPROACH_GONE_S, dt / APPROACH_BACK_S), 0, 1);
  // The go-around's nose-up share (src/attitude.js goAroundPitch): up as the thrust comes to TOGA,
  // down slowly once it is back to climb.
  const ga = s.airborne && s.thrust === 'toga' ? 1 : 0;
  if (s.gaPitch !== ga) s.gaPitch = clamp(s.gaPitch + clamp(ga - s.gaPitch, -dt / GA_PITCH_DOWN_S, dt / GA_PITCH_UP_S), 0, 1);
}
// The special's safety net (gustAtFt, goAroundFloorFt: 0 on every other flight, so nothing): on the
// first glide, the big gust by the aircraft itself at its height, and the go-around at its floor.
function tickGoAroundNet(s) {
  if (s.wentAround || !s.airborne || !s.onGlide) return;
  if (s.gustAtFt > 0 && s.gustT === null && s.radioAlt <= s.gustAtFt) s.gustT = s.t;
  if (s.goAroundFloorFt > 0 && s.radioAlt <= s.goAroundFloorFt) startGoAround(s);
}
// The distance to go the flight's clock reads (src/timeline.js, src/light-clock.js): the systems' own,
// except round a go-around's circuit, where it waits at the nearest the first approach came.
export const clockToGo = (s) => (s?.wentAround && Number.isFinite(s.heldToGo) ? Math.min(s.heldToGo, s.toGo) : s?.toGo);
const GA_PITCH_UP_S = 3;
const GA_PITCH_DOWN_S = 10;
// The speed trend is smoothed over about this many seconds, so it flickers rather than jitters.
const TREND_SECONDS = 1.5;
// A long flare (metres past the threshold): from fromM the sink rate firms up, to sink (ft/min, the most
// drawVariation gives) at toM. The touchdown zone ends at 900 m.
const FLOAT = { fromM: 750, toM: 775, sink: 260 };

// The arrival, after the flight model has moved: radio altitude, the flare, touchdown, the
// roll-out and the ILS needles. rwy: the runway at the route's end, or null (no landing).
// The height above the ground: the ground under us is the departure field's elevation for the first
// 20 NM from it, falling to the sea's over the next 20, and rises to the destination field's
// elevation over the last 40 to 20 NM (the higher of the two where they meet). The distance from the
// departure is the planned route's length less the distance to go (planNm: a direct to a fix starts a
// new route from where we are, flown back at 0, but the departure stays behind us). On a short route
// (under 40 NM) each field's ground also goes by the time we reach the other's: the departure's is
// gone at the arrival, the arrival's not yet there at the departure (each over half the route at
// most). rwy: the runway at the route's end, or null.
export function groundUnder(s, rwy) {
  const toGo = Number(s.toGo) || 0;
  const plan = Math.max(Number(s.planNm) || 0, toGo + (Number(s.flown) || 0));
  const fromDep = Math.max(0, plan - toGo);
  const ramp = Math.min(20, plan / 2) || 1;
  const arrival = rwy ? rwy.elevation * Math.min(clamp((40 - toGo) / 20, 0, 1), clamp(fromDep / ramp, 0, 1)) : 0;
  const departure = departureOf(s).elevation * Math.min(clamp((40 - fromDep) / 20, 0, 1), clamp(toGo / ramp, 0, 1));
  return Math.max(arrival, departure);
}
function radioAltOf(s, rwy) {
  return s.airborne ? Math.max(0, s.altitude - groundUnder(s, rwy)) : 0;
}

function tickArrival(s, dt, rwy) {
  const c = s.controls;
  s.radioAlt = radioAltOf(s, rwy);
  tickGoAroundNet(s);
  const landing = rwy && s.airborne && s.toGo < 3 && !s.missed;
  if (landing && !s.flare && s.vs < 0 && s.radioAlt <= s.vary.flareFt) s.flare = true;
  if (landing && s.altitude <= rwy.elevation) {
    Object.assign(s, {
      airborne: false, climbing: false, flare: false, altitude: rwy.elevation, radioAlt: 0,
      touchdown: true, touchdownT: s.t, touchdownSink: Math.round(-s.vs), touchdownM: Math.round(s.runwayM), vs: 0,
    });
    s.spoilersOut = c.spoilers === 'armed'; // the ground spoilers deploy only if armed
    // (A gusty day's bumps end on the runway: no rattles on the roll and the taxi in.)
    if (s.gusty > 0) Object.assign(s, { turbulence: 0, gusty: 0 });
  }
  if (s.spoilersOut && c.spoilers === 'retracted') s.spoilersOut = false; // disarmed after landing
  // The roll-out: brakes (and reverse) down to taxi speed, then the roll is over. With the exit ahead
  // (the kit's), the captain plans his braking for it: never slower than the speed from which the
  // planned slowing (TAXI_PLAN) brings him to it at turn speed, so he rolls on to the exit and turns
  // off there (tickTaxi waits for it); not cleared off the runway yet, at a stop there, waiting.
  if (s.touchdown && !s.airborne) {
    const ahead = rwy ? exitAhead(s) : 0;
    const exitKt = s.taxiing ? s.vary.taxiTurnKt : 0;
    const planned = ahead > 0 ? Math.sqrt(exitKt * exitKt + (2 * TAXI_PLAN * ahead) / KT_MS) : 0;
    const rolling = s.speed > s.vary.taxiKt && s.speed > planned && !s.taxiActive;
    s.decelRate += ((rolling ? brakingFor(s, ahead, exitKt) : 0) - s.decelRate) * Math.min(1, dt * (rolling ? 1.2 : 3));
    if (rolling) s.speed = Math.max(s.vary.taxiKt, planned, s.speed - s.decelRate * dt);
    else if (ahead > EXIT_REACHED_M && !s.taxiActive) {
      // On along the runway at taxi speed at most, slowing as planned for the exit.
      rollTo(s, Math.min(s.vary.taxiKt, planned), dt);
    } else if (rwy && !s.taxiing && s.speed <= s.vary.taxiKt + 0.01) {
      // (At the exit, past it or without one, not cleared yet: a stop where we are.)
      s.speed = Math.max(0, s.speed - TAXI_BRAKE * dt);
    }
  }
  s.decel = s.touchdown && !s.airborne && s.decelRate > 2;
  tickIls(s, dt, rwy);
  tickLocCapture(s, rwy);
  s.gsCaptured = Boolean(s.onGlide && s.airborne && (s.gsCaptured || (Math.abs(s.gsDev) <= STAR_DOTS && s.vs <= GS_STAR_VS)));
  const nearLevel = s.airborne && s.targetAltitude > 0 && s.selectedVs === null && !s.onGlide && Math.abs(s.targetAltitude - s.altitude) < ALT_HOLD_FT;
  s.altHeld = nearLevel && ((s.altHeld && s.altHeldAt === s.targetAltitude) || Math.abs(s.vs) <= CAPTURE_VS);
  s.altHeldAt = s.altHeld ? s.targetAltitude : null;
  stepCalm(s, dt); // after ALT: the next step's air is calm only level in the cruise
}
// Level, the V/S the autopilot allows itself for the small corrections, ft/min.
export const LEVEL_VS = 220;

// The localiser capture: with LOC or APPR pressed, in range, the needle within LOC_CAPTURE_DOTS.
// Flying a heading from ATC (a vector), the autopilot turns onto the localiser there: the selected
// heading is done with, and the route's final course (the localiser's) takes over.
export const LOC_CAPTURE_DOTS = 0.3;
function tickLocCapture(s, rwy) {
  const c = s.controls;
  if (c.loc !== 'on' && c.appr !== 'on') { s.locCaptured = false; return; }
  // (On the missed approach, before the controller clears the second ILS: nothing to capture.)
  if (s.missed && !s.ilsAgain) { s.locCaptured = false; return; }
  if (!s.locCaptured && rwy && s.airborne && s.toGo <= ILS_RANGE_NM && Math.abs(s.locDev) <= LOC_CAPTURE_DOTS) s.locCaptured = true;
  if (s.locCaptured && s.selectedHeading !== null) Object.assign(s, { selectedHeading: null, selectedTurn: null });
}

// The ILS needles: where the aircraft really is against the localizer and glide path, plus a small
// wander so they're never dead still, near 0 once established. 0 when out of range.
function tickIls(s, dt, rwy) {
  if (!rwy || s.toGo > ILS_RANGE_NM || (!s.airborne && !s.touchdown)) {
    Object.assign(s, { locDev: 0, gsDev: 0 });
    return;
  }
  const w = s.ils;
  w.wait -= dt;
  if (w.wait <= 0) {
    w.aimLoc = (2 * s.rand() - 1) * 0.06;
    w.aimGs = (2 * s.rand() - 1) * 0.08;
    w.wait = 2 + 3 * s.rand();
  }
  w.loc += (w.aimLoc - w.loc) * Math.min(1, dt * 0.4);
  w.gs += (w.aimGs - w.gs) * Math.min(1, dt * 0.4);
  const nm = toThreshold(s);
  let loc = 0;
  if (nm > 0.2) {
    // Left of the centreline, the threshold bears right of the course: a negative deviation.
    const off = ((bearing({ lat: s.lat, lon: s.lon }, rwy) - rwy.trueCourse + 540) % 360) - 180;
    loc = -off / LOC_DEG_PER_DOT;
  }
  let gs = 0;
  // To the point where the glide path meets the runway, about 950 ft past the threshold.
  const toOrigin = nm + TCH_FT / glidePerNm(rwy);
  if (s.airborne && toOrigin > 0.05) {
    const angle = (Math.atan2(s.altitude - rwy.elevation, toOrigin * FT_PER_NM) * 180) / Math.PI;
    gs = (angle - rwy.glideSlope) / GS_DEG_PER_DOT;
  }
  s.locDev = clamp(loc + w.loc, -2, 2);
  s.gsDev = s.airborne ? clamp(gs + w.gs, -2, 2) : 0;
}

// Whether a switch can be set to this position now: EXT PWR only comes on with ground power
// plugged in, and the gear lever only goes up in the air (pressed otherwise, nothing happens).
export function canSelect(s, id, value) {
  if (id === 'extpwr' && value === 'on') return Boolean(s.groundPower);
  if (id === 'gear' && value === 'up') return Boolean(s.airborne);
  return true;
}

// The switches a wait on the aircraft (a WAITSYS's condition) can't come without, as they stand now:
// [[control, position], …] for each that isn't there, which the captain (or the first officer in
// your seat) puts back if you leave it (src/runner.js), so no single switch can stop a flight. Only
// what the aircraft's own systems wait on:
// - the APU, waited on: the batteries, its master, and its START pressed again (an interrupted start
//   sets it off: it resets itself);
// - an engine, waited on starting, and both engines from the taxi out to the touchdown, whatever the
//   wait (the take-off needs both, the flight model their thrust): its master; on the ground, until it
//   is stable, the mode selector at START, and the APU's bleed and the APU until it lights up (in the
//   air it relights by itself, windmilling: tickSystems); waited on winding down: its master off;
// - after the landing, until the stop on the stand, any wait at all: with no engine running the aircraft rolls
//   to a stop (rollTo), so both are started again. One is enough to taxi in on: the other is left as you put it;
// - the localiser, waited on: LOC or APPR armed.
// Any other condition: none. all: every such switch, also those already where they should be (so a
// WAIT's position held for the chapter never fights one of these).
export function needsFor(s, cond, { all = false } = {}) {
  const c = s?.controls;
  if (!c) return [];
  const out = [];
  const need = (id, value) => { if ((all || c[id] !== value) && !out.some(([i]) => i === id)) out.push([id, value]); };
  const apu = () => {
    if (!s.apu || s.apu.avail) return;
    if (c.extpwr !== 'on') { need('bat1', 'on'); need('bat2', 'on'); }
    need('apumaster', 'on');
    need('apustart', 'on'); // pressed again: an interrupted start set it off
  };
  const running = (engine) => {
    const e = s[engine];
    if (!e) return;
    need(engine === 'eng1' ? 'master1' : 'master2', 'on');
    if (e.stable || s.airborne) return;
    need('engmode', 'start');
    if (e.n2 < aircraftOf(s).start.lightUpN2) { need('apubleed', 'on'); apu(); }
  };
  const key = cond?.key ?? '';
  if (key.startsWith('apu.')) apu();
  const engine = /^(eng[12])\./.exec(key)?.[1];
  if (engine && cond.op === '<=') need(engine === 'eng1' ? 'master1' : 'master2', 'off'); // winding down
  else if (engine) running(engine);
  if (!s.touchdown && (s.airborne || s.rotated || s.taxiRouteName === 'out')) { running('eng1'); running('eng2'); }
  if (s.touchdown && !s.airborne && !s.docked && !s.eng1?.stable && !s.eng2?.stable) { running('eng1'); running('eng2'); }
  if (key === 'locCaptured' && c.loc !== 'on') need('appr', 'on');
  return out;
}

const SPOILERS_KT = 72; // the roll still fast: slower than this, the lever armed late raises nothing
// A captain action or chapter preset, e.g. SET thrust=flex or PRESET apu=running.
// A start's place: where the aircraft was as the robot that wrote the start flew (tools/lib/jumps.mjs).
export const PLACE_KEYS = ['lat', 'lon', 'track'];
// (A hand-written start may also leave its holding null: the screenplay's SET holding=true holds.)
export function applySet(s, key, value) {
  if (key === 'loops') return; // handled by the audio layer
  // The captain arming the ground spoilers for you as the wheels touch (src/runner.js dropToLanding: a player slow to
  // answer landed before that step): they come up all the same.
  if (key === 'controls.spoilers' && value === 'armed' && s.touchdown && !s.airborne && s.speed > SPOILERS_KT) s.spoilersOut = true;
  // An aircraft the crew are about to point at (src/passing-traffic.js sighting): called up now.
  if (key === 'sighting') {
    if (!SIGHTING_CALLS.includes(value)) throw new Error(`Unknown sighting ${value}: ${SIGHTING_CALLS.join(', ')}`);
    s.sightings = callSighting(s.sightings, value, s.sighted, s.t);
    if (value !== 'soon') s.sighted++;
    return;
  }
  // The air's clock (src/air.js airAt): a chapter start gives the flight time the robot that wrote it
  // had there (tools/lib/jumps.mjs), so from here the air reads that time plus the time since, and a
  // jump feels the air the whole flight felt at that point, wherever this flight's own clock is.
  // (null: the air goes by this flight's own clock, as Nice–Orly's hand-written starts keep it, whatever
  // an earlier start had set. On a flight whose starts are all null it stays 0: nothing changes there.)
  if (key === 'airClock') { s.airClock = value === null ? 0 : Number(value) - s.t; return; }
  // The aircraft's place (a generated start of the top of descent: applyPreset flies on from it); null,
  // as Nice–Orly's hand-written starts leave it: where the distance to go puts us on the plan.
  if ((PLACE_KEYS.includes(key) || key === 'holding') && value === null) return;
  if (key === 'apu') {
    const on = value === 'running';
    Object.assign(s.apu, { n: on ? 100 : 0, avail: on });
    s.controls.apumaster = on ? 'on' : 'off';
    if (on) { s.controls.bat1 = 'on'; s.controls.bat2 = 'on'; }
    return;
  }
  if (key === 'engines' && value === 'running') {
    settleEngines(s); // applyPreset settles them again once the thrust is known
    s.controls.master1 = 'on';
    s.controls.master2 = 'on';
    return;
  }
  // Jumping to a chapter in the air: already airborne and climbing.
  if (key === 'airborne' && value === true) {
    Object.assign(s, { rotated: true, rotateT: s.t - 60, airborne: true, climbing: true, gearUp: true, takeoffClimb: false });
    Object.assign(s, { touchdown: false, flare: false, spoilersOut: false, rev: false, decel: false, decelRate: 0, runwayM: 0 });
    s.controls.gear = 'up';
    return;
  }
  if (key === 'rotate') { s.rotated = true; s.rotateT = s.t; s.takeoffClimb = s.targetAltitude <= 0; return; }
  // Jump along the route to this many NM before the destination (a chapter jump or skip to descent).
  // Forwards, the fuel the skipped miles would have used is burnt: hours at the true airspeed,
  // times both engines' flow (or a typical flow if the engines show none).
  if (key === 'toGo' && s.route) {
    backOnPlan(s);
    s.jumps += 1;
    const flown = Math.max(0, s.route.length - Number(value));
    const jumped = flown - s.flown;
    const speed = tas(s.speed, s.altitude);
    if (jumped > 0 && speed > 0) {
      const flow = s.eng1.ff + s.eng2.ff || aircraftOf(s).fuel.jumpFlow;
      s.fob = Math.max(0, s.fob - (jumped / speed) * flow);
      s.gw = s.zfw + s.fob;
    }
    s.flown = flown;
    s.runwayM = 0;
    s.curve = null;
    placeOnRoute(s); // the distance to go and the position follow at once (the windscreen's first picture)
    settleHeading(s); // a jump: on the path's heading there at once, no turn from where we were
    return;
  }
  // ATC: "proceed direct DIJOO": the path planned again from here (the turn as the autopilot flies
  // it, then straight to it); the map and the distance to go follow. A direct-to is NAV again.
  if (key === 'direct') {
    if (!s.route) return;
    const i = s.route.points.findIndex((p) => p.name === String(value));
    if (!(i > s.leg)) return;
    Object.assign(s, { selectedHeading: null, selectedTurn: null, vectorPending: false });
    // Not yet s.turnFloorFt above the field after the take-off: straight on until then, then the turn.
    if (s.airborne && !s.climbed) goFree(s, 'wait', i);
    else replanTo(s, i);
    return;
  }
  // The hold: the aircraft circles where it is (the distance to go held); out of it, direct to the
  // next waypoint.
  if (key === 'holding') {
    s.holding = value === true || value === 'true';
    if (s.holding && s.airborne && s.route && s.free?.kind !== 'hold') goFree(s, 'hold');
    else if (!s.holding && s.free?.kind === 'hold') replanTo(s, s.free.fix);
    return;
  }
  if (key === 'fob') { s.fob = Number(value); s.gw = s.zfw + s.fob; return; }
  // A special flight's day (docs/2026-12-19-gusty-go-around-design.md): the air's liveliness down
  // low, the big gust on the final, the go-around.
  if (key === 'gusty') { s.gusty = clamp(Number(value) || 0, 0, 1); return; }
  if (key === 'gust') { s.gustT = value === 'on' || value === true || value === 'true' ? s.gustT ?? s.t : null; return; }
  if (key === 'goAround') { if (value === true || value === 'true') startGoAround(s); return; }
  if (key === 'gustAtFt' || key === 'goAroundFloorFt') { s[key] = Math.max(0, Number(value) || 0); return; }
  if (key === 'ilsAgain') { s.ilsAgain = value === true || value === 'true'; return; }
  // The speedbrake out or in: the descent rate is this flight's draw for it, or the normal one.
  if (key === 'speedbrake') {
    s.speedbrake = value === true || value === 'true';
    s.descentRate = Math.round(s.speedbrake ? s.vary.speedbrake : s.vary.descent);
    return;
  }
  // The taxi route: out (the departure, to the holding point) or in (the arrival, to the stand), from the start.
  if (key === 'taxiRoute') { chooseTaxiRoute(s, String(value)); return; }
  // "Line up and wait": from the holding point onto the runway (false: back to the holding point's route).
  if (key === 'lineUp') {
    if (value === true || value === 'true') startLineUp(s);
    else if (s.lineUp) finishTaxi(s);
    return;
  }
  // A heading to fly instead of the route (a number), or back to the route (null, none or nav).
  // Each new heading goes the shortest way round unless a turn direction is set after it:
  // SET selectedHeading=330 then SET selectedTurn=left ("turn left heading three three zero").
  if (key === 'selectedHeading') {
    const v = value === null || ['', 'none', 'nav', 'null'].includes(String(value).toLowerCase()) ? null : Number(value);
    s.selectedHeading = Number.isFinite(v) ? wrap360(v) : null;
    s.selectedTurn = null;
    // The arrival's vector: planned again from here at the next step (after the turn's way).
    s.vectorPending = s.selectedHeading !== null && onVector(s);
    if (!s.airborne || !s.route || s.vectorPending) return;
    // On the missed approach the controller's headings are flown as set, off the route (the
    // distance to go is the straight distance back to the threshold: placeFree).
    if (s.missed) {
      if (s.selectedHeading !== null && s.free?.kind !== 'heading') goFreeMissed(s);
      return;
    }
    // Any other heading: off the route, flying it; back to NAV: direct to the waypoint ahead.
    if (s.selectedHeading !== null && s.free?.kind !== 'heading') goFree(s, 'heading');
    else if (s.selectedHeading === null && s.free?.kind === 'heading') replanTo(s, s.free.fix);
    // The climb's vector: the ND's plan along it (followClimbVector), at the next step.
    if (s.free?.kind === 'heading' && s.selectedHeading !== null) s.free.planDue = true;
    return;
  }
  if (key === 'selectedTurn') {
    s.selectedTurn = value === 'left' || value === 'right' ? value : null;
    // The climb's vector: its turn drawn again the way now given (followClimbVector).
    if (s.free?.kind === 'heading' && s.selectedHeading !== null) s.free.planDue = true;
    return;
  }
  // A vertical speed in ft/min (SET selectedVs=-2000), or managed again (off, none, null).
  if (key === 'selectedVs') {
    const v = value === null || ['', 'off', 'none', 'null', 'managed'].includes(String(value).toLowerCase()) ? null : Number(value);
    s.selectedVs = Number.isFinite(v) && v !== 0 ? v : null;
    return;
  }
  if (key.startsWith('controls.')) {
    const id = key.slice('controls.'.length);
    if (!(id in s.controls)) throw new Error(`Unknown control ${id}`);
    s.controls[id] = String(value);
    return;
  }
  if (!(key in s) || typeof s[key] === 'object') throw new Error(`Unknown setting ${key}`);
  s[key] = value;
}

// Back on the plan as built (a chapter jump or a skip), wherever a re-plan (a direct-to, a vector,
// the hold, the fly-over's turn) had taken us: where the distance to go puts us on it, so a jump
// burns only the miles skipped. Off the route no more, no turn planned.
function backOnPlan(s) {
  if (s.plannedRoute && s.route !== s.plannedRoute) {
    Object.assign(s, { route: s.plannedRoute, flown: Math.max(0, s.plannedRoute.length - s.toGo) });
  }
  Object.assign(s, { free: null, curve: null, vectorPending: false });
  if (s.route) placeOnRoute(s);
}

// A chapter preset, applied so the order of its keys doesn't matter: the fuel on board is set last
// (it wins over the burn of a toGo jump), and running engines go straight to the steady values
// for the preset's thrust, so the dials don't dip to idle and spool back up after a jump.
// A chapter that starts taxiing without choosing a route starts at the route's end (the take-off
// chapter starts at the holding point); one that chooses its route (taxiRoute=in) starts at its
// start, unless it also says taxiDone=true (the arrival gate starts at the stand entry).
export function applyPreset(s, preset) {
  // A chapter starts on the route, with no heading or vertical speed from ATC (unless its preset
  // gives one), and the localiser not yet captured (worked out again at the next tick). The air's
  // calm (src/air.js stepCalm) starts again from none (and no turbulence, unless its preset has it: the scene that would have ended it is cut short): a jump out of a calm cruise into the descent
  // or the approach doesn't carry it there (in the cruise it eases back in on its own). Back on the
  // plan as built, wherever a re-plan had taken us (where the distance to go puts us on it).
  Object.assign(s, { selectedHeading: null, selectedTurn: null, selectedVs: null, locCaptured: false, vectorPending: false, speedTrend: 0, altHeld: false, altHeldAt: null, dragNow: null, lateConfig: false, calm: 0, missed: false, wentAround: false, gustT: null, approachSeen: 1, gaPitch: 0, turbulence: 0, gusty: 0, gustAtFt: 0, goAroundFloorFt: 0, ilsAgain: false, heldToGo: null, gustCame: false, talkBehind: false, weatherAt: null });
  // Every switch the start doesn't list is where a new flight has it, which is where the flown flight has
  // it there too: a skip early in the climb doesn't carry flaps 1, the landing lights and the armed
  // spoilers through the cruise. Left as they are: the player's own (free: the chrono, the lights for
  // comfort; and the dome, the panel and the annunciator lights), the radio (a start that lists no frequency goes on with the one tuned) and the engine
  // masters (a start that says nothing of the engines leaves them as they run).
  for (const c of controlsFor(s.aircraft)) if (!c.free && !['freq', 'master1', 'master2', 'dome', 'integlt', 'annlt'].includes(c.id)) s.controls[c.id] = c.initial;
  s.sightings = []; // (the line that called one is cut short too)
  s.jumps += 1;
  backOnPlan(s);
  // The speedbrake in unless the preset has it out: a skip from the descent (where it is out down
  // to FL100) doesn't carry it into the approach.
  if (!('speedbrake' in preset)) applySet(s, 'speedbrake', false);
  // (What puts the aircraft off the route, or onto a new path, last: once it is where the preset puts it.)
  const LAST = ['direct', 'holding', 'selectedHeading', 'selectedTurn'];
  for (const [key, value] of Object.entries(preset)) if (key !== 'fob' && !LAST.includes(key)) applySet(s, key, value);
  // A start with the aircraft's place (the top of descent's: tools/lib/jumps.mjs): the robot that wrote
  // it was off the plan's line there (a direct-to before it, a corner still being closed). Holding (it
  // circles where it is, the distance to go held), the hold starts from that place; otherwise straight
  // on from there to the next waypoint. Either way the direct out of it starts where the robot's did.
  const place = PLACE_KEYS.every((k) => Number.isFinite(preset[k])) && s.airborne && s.route ? { lat: preset.lat, lon: preset.lon, track: preset.track } : null;
  if (place) {
    if (preset.holding === true) Object.assign(s, { lat: place.lat, lon: place.lon, heading: place.track, track: place.track });
    else replanTo(s, fixAhead(s.route, s.leg), place);
  }
  for (const key of LAST) if (key in preset) applySet(s, key, preset[key]);
  if ('fob' in preset) applySet(s, 'fob', preset.fob);
  if (preset.engines === 'running') settleEngines(s);
  settlePower(s);
  // The radio altitude where the preset puts the aircraft (unless it gives one), and the air's share
  // of the speed as it is here and now, so the next tick adds only its change (not the difference
  // from where the last chapter left it).
  if (!('radioAlt' in preset)) s.radioAlt = radioAltOf(s, runwayEnd(s.route));
  s.gustKt = airAt(s).speed;
  const atEnd = preset.taxiDone === true || (!('taxiRoute' in preset) && !('taxiM' in preset));
  if (preset.taxiing === true && atEnd) {
    finishTaxi(s);
    // From a skip while taxiing: stopped at the holding point, creeping in at the stand, never still at taxi speed.
    if (!('speed' in preset)) s.speed = Math.min(s.speed, s.touchdown ? s.vary.dockKt : 0);
  }
  s.dockM = dockDistance(s);
  // Engines running on the ground at the departure: the push back is over (it turned us onto the taxi heading).
  if (!s.airborne && !s.touchdown && preset.engines === 'running') s.pushT = PUSH_TURN_SECONDS;
  // At the arrival's stand entry the nose is the taxi's already, not the runway's (tickSystems' own line): the
  // view would swing round to it in the first moments.
  const landedOn = runwayEnd(s.route);
  if (landedOn && s.touchdown && s.taxiRouteName === 'in') s.track = wrap360(landedOn.course + s.taxiHeadingChange);
  settleHeading(s);
  // A hold begun at the robot's place begins as its did: wings level, rolling into the circle.
  if (place && s.free?.kind === 'hold') Object.assign(s, { bank: 0, turnRate: 0 });
}
