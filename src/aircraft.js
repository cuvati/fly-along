// The aircraft file: what belongs to the aircraft rather than to the route or the game, one folder
// per aircraft (scene1/aircraft/<id>/aircraft.json, today a320). Its names (name, the written one a
// player sees; maker, the fictional manufacturer; type, the short designator the docking board at
// the stand shows, the only one on screen today), the engines (the steady values for each thrust setting, the start,
// the E/WD's thrust limits), the APU, the fuel flows, the flaps lever's positions with what the E/WD
// shows for each and the PFD's VLS table, and the speed hold (the auto-thrust's thrust and drag
// balance, src/athr.js). The flight names its aircraft (flight.json: aircraft) and
// loadFlight (src/airports.js) reads it, so the page, the robot, the tools and the tests all get it
// the same way.
//
// The systems keep the file in their state (createSystems' aircraft option, state.aircraft); the
// systems, the displays and the sound read it there with aircraftOf(state). aircraftFacts turns a
// file into the values the code uses, with neutral ones when there is none (old callers, tests of
// something else): no engine that ever lights, no thrust, no fuel flow, no flap positions.

export const aircraftPath = (id) => `aircraft/${id}/aircraft.json`;

const freeze = Object.freeze;
const NEUTRAL_ROW = freeze([0, 0, 20, 0]);
const NO_AIRCRAFT = freeze({
  id: '', type: '', name: '', maker: '',
  thrust: freeze({ idle: NEUTRAL_ROW }),
  idleN1: 0, idleN2: 0, idleEgt: 20,
  // Never lights: the starter never reaches the light-up.
  start: freeze({ lightUpN2: Infinity, lightUpFlow: 0, peakEgt: 20, peakUntilN2: Infinity }),
  limits: freeze({ flx: 0, clb: 0, toga: 0 }),
  apuAvailN: 100,
  fuel: freeze({ jumpFlow: 0, holdFlow: 0, finalReserve: 0 }),
  flaps: freeze([]), flapsShown: freeze({}), flapsOnGround: freeze({}), vlsOverVapp: freeze({}),
  // No speed hold: the auto-thrust's thrust and drag balance (src/athr.js) is left out.
  speedHold: null,
});

// A thrust row as the systems use it: [N1 %, N2 %, EGT °C, fuel flow kg/h per engine].
const row = (r) => freeze([r.n1, r.n2, r.egt, r.ff]);
const obj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});

// Worked out once per file (the systems ask every tick); the same object each time.
const made = new WeakMap();
export function aircraftFacts(file) {
  if (!file || typeof file !== 'object') return NO_AIRCRAFT;
  if (!made.has(file)) made.set(file, make(file));
  return made.get(file);
}
function make(file) {
  const engines = obj(file.engines);
  const thrust = Object.fromEntries(Object.entries(obj(engines.thrust)).filter(([, r]) => r && typeof r === 'object').map(([k, r]) => [k, row(r)]));
  thrust.idle ??= NEUTRAL_ROW;
  const [idleN1, idleN2, idleEgt] = thrust.idle;
  const start = obj(engines.start);
  const limits = obj(engines.limits);
  const fuel = obj(file.fuel);
  const flaps = obj(file.flaps);
  const hold = obj(file.speedHold);
  const shown = Object.fromEntries(Object.entries(obj(flaps.shown)).map(([k, s]) => [k, freeze([s?.label ?? '', s?.slats ?? 0, s?.flaps ?? 0])]));
  return freeze({
    id: file.id ?? '', type: file.type ?? '', name: file.name ?? '', maker: file.maker ?? '',
    thrust: freeze(thrust),
    idleN1, idleN2, idleEgt,
    start: freeze({ ...NO_AIRCRAFT.start, ...start }),
    limits: freeze({ ...NO_AIRCRAFT.limits, ...limits }),
    apuAvailN: obj(file.apu).availN ?? NO_AIRCRAFT.apuAvailN,
    fuel: freeze({ ...NO_AIRCRAFT.fuel, ...fuel }),
    flaps: freeze(Array.isArray(flaps.positions) ? flaps.positions.map(String) : []),
    flapsShown: freeze(shown),
    flapsOnGround: freeze({ ...obj(flaps.onGround) }),
    vlsOverVapp: freeze({ ...obj(flaps.vlsOverVapp) }),
    speedHold: speedHold(hold, thrust.climb?.[0] ?? obj(limits).clb, idleN1),
  });
}

// The speed hold (src/athr.js): each flaps position's drag [kt/s, at kt], the gear's and the
// speedbrake's, the thrust at idle and climb N1 and its curve and lapse. null without one (or with
// no drag table, or no climb N1 above idle's to spread the thrust over): the auto-thrust then trims
// the steady values as before.
function speedHold(h, climbN1, idleN1) {
  if (!(Number.isFinite(climbN1) && climbN1 > idleN1)) return null;
  const drag = Object.fromEntries(Object.entries(obj(h.drag)).filter(([, d]) => Array.isArray(d) && d.length === 2 && d.every(Number.isFinite) && d[1] > 0).map(([k, d]) => [k, freeze([...d])]));
  if (!Object.keys(drag).length) return null;
  const n = (v, fallback) => (Number.isFinite(v) ? v : fallback);
  return freeze({
    drag: freeze(drag),
    gearDrag: n(h.gearDrag, 0), speedbrakeDrag: n(h.speedbrakeDrag, 0),
    idleThrust: n(h.idleThrust, 0), climbThrust: n(h.climbThrust, 1), thrustCurve: n(h.thrustCurve, 2),
    lapsePer10000ft: n(h.lapsePer10000ft, 0),
  });
}

// The steady engine values for a thrust setting, idle's for one the aircraft doesn't have.
export const steadyThrust = (facts, setting) => facts.thrust[setting] ?? facts.thrust.idle;

// The aircraft as the systems state holds it (createSystems' aircraft option), as facts.
export const aircraftOf = (state) => aircraftFacts(state?.aircraft);

// The aircraft createSystems takes when its caller gives none: none (neutral), except in test files
// written before the aircraft file, which tests/robot.mjs gives today's aircraft (as it gives them
// today's airports). The page and the tools always pass theirs. To go once every test passes its own.
let assumed = null;
export const assumeAircraft = (file) => { assumed = file ?? null; };
export const assumedAircraft = () => assumed;
