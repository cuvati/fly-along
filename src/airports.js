// Airport kits: one file per airport (scene1/airports/<ICAO>.json), engine data for now. A kit
// holds what the engine knows of an airport: its names, elevation, runways (heading, length, exits,
// the line-up from the holding point), the runways a taxi route crosses, stands, which runway, exit
// and stand are in use, and how it looks (the art's ids, the buildings round the stand, the city on
// the horizon). The flight names its two airports (flight.json: departureAirport, arrivalAirport).
//
// loadFlight reads the flight, both kits and the aircraft it names (flight.json: aircraft, see
// src/aircraft.js), so the page, the robot, the tools and the tests all get them the same way. The systems keep the two kits in their state (createSystems' airports option,
// state.airports); the windscreen reads them from there, and its art from createWindscreen's
// airports option. departureFacts and arrivalFacts turn a kit into the values the code uses, with
// neutral ones when there is no kit (old callers, tests of something else): heading 0, no line-up,
// no crossing, no exit to stop at, no stand creep, elevation 0, no city, no buildings.

import { aircraftPath } from './aircraft.js';
import { familyPath } from './scenery.js';

export const kitPath = (id) => `airports/${id}.json`;

// The airport's life heard at the gate (sound pass 1): a kit's gateSounds { beds, events }, mix sound
// names. beds loop under everything while the gate's ambience is on; events play now and then at random
// (src/foley.js nextGateEvent). The screenplay turns them on and off with LOOP departure-ambience or
// LOOP arrival-ambience (shared procedures stay airport-neutral: gulls at Nice, none inland).
export const GATE_AMBIENCE = Object.freeze({ 'departure-ambience': 'departure', 'arrival-ambience': 'arrival' });
export function gateSounds(kit) {
  const g = kit?.gateSounds ?? {};
  const names = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  return Object.freeze({ beds: Object.freeze(names(g.beds)), events: Object.freeze(names(g.events)) });
}

// read(path): the text of a file under the flight's folder (scene1/), sync or async.
// strict (default true): a missing or broken kit or aircraft file throws; false: it comes back null
// (the data checker reports it). The flight's chapter starts (flight.json: jumps, a path in the
// flight's folder, e.g. "jumps.json"; see src/screenplay.js and tools/make-jumps.mjs) too, the same
// way; a flight that names none gets null (the data checker reports it; the game's chapter jumps
// would start from the gate's state). jumps: false leaves them unread (null), for the callers that
// never start a chapter mid-flight (the voices' tools, the page's chapter list in tools/lib/chrome.mjs,
// a robot flight from the gate), so a broken jumps.json can't stop them.
// The flight's scenery (flight.json: scenery, a path in the flight's folder, e.g. "scenery.json"; see
// src/scenery.js) and the family it names (scenery/<family>.json, read through the same read: a flight
// folder that lacks it gets scene1/'s), the same way: { ...the scenery file, family: the family file,
// familyName: its id }, or null for a flight that names none (the data checker reports it; the
// windscreen then draws its plain fallback). scenery: false leaves it unread (the voices' tools); a
// path reads that scenery file instead of the flight's own (a developer preview: src/scenery.js LOOKS).
// Gives { flight, airports: { departure, arrival }, aircraft, jumps, scenery }.
export const SKY_DETAILS_PATH = 'sky-details.json';
// The tableaux (src/tableaux.js), shared by every flight the same way. `tableau`: a developer switch
// (scene1/?tableau=anvil) that forces one of them on; it only reaches the resolved scenery.
export const TABLEAUX_PATH = 'tableaux.json';
export async function loadFlight(read, { strict = true, jumps: withJumps = true, scenery: withScenery = true, tableau = null } = {}) {
  const flight = JSON.parse(await read('flight.json'));
  const file = async (key, path, what) => {
    const id = flight[key];
    try {
      if (typeof id !== 'string' || id === '') throw new Error(`flight.json has no ${key}`);
      return JSON.parse(await read(path(id)));
    } catch (e) {
      if (strict) throw new Error(`${what} for ${key} ${id ?? ''}: ${e.message}`);
      return null;
    }
  };
  const kit = (key) => file(key, kitPath, 'Airport kit');
  const airports = { departure: await kit('departureAirport'), arrival: await kit('arrivalAirport') };
  const aircraft = await file('aircraft', aircraftPath, 'Aircraft file');
  const jumps = !withJumps || flight.jumps === undefined ? null : await file('jumps', (path) => path, 'Chapter starts');
  let scenery = null;
  const sceneryFile = typeof withScenery === 'string' ? withScenery : withScenery ? flight.scenery : undefined;
  const json = async (path, what) => {
    try {
      if (typeof path !== 'string' || path === '') throw new Error('not named');
      return JSON.parse(await read(path));
    } catch (e) {
      if (strict) throw new Error(`${what}: ${e.message}`);
      return null;
    }
  };
  if (sceneryFile !== undefined) {
    const named = await json(sceneryFile, `Scenery ${sceneryFile}`);
    if (named) {
      const familyName = named.family;
      const family = await json(typeof familyName === 'string' && familyName !== '' ? familyPath(familyName) : '', `Scenery family ${familyName ?? ''} of ${sceneryFile}`);
      // The everyday sky's details (src/sky-details.js), shared by every flight: optional (none: no details).
      let skyDetails = null;
      try { skyDetails = JSON.parse(await read(SKY_DETAILS_PATH)); } catch { skyDetails = null; }
      // The tableaux (src/tableaux.js), shared by every flight: optional (none: no tableaux).
      let tableaux = null;
      try { tableaux = JSON.parse(await read(TABLEAUX_PATH)); } catch { tableaux = null; }
      // (The robot's flight, gate to gate, from the chapter starts' file: the light's clock goes by it,
      // src/light-clock.js. null without the file.)
      // (A change of family on the way, its change.family: src/scenery.js joinFamilies.)
      const changeName = named.change?.family;
      const changeFamily = typeof changeName === 'string' && changeName !== '' ? await json(familyPath(changeName), `Scenery family ${changeName} of ${sceneryFile}`) : null;
      // (The island it leaves, its departureIsland: the arrival map and hills of the flight that lands there,
      // src/leaving-island.js. Without that file, a web trial that leaves that flight out, the departure has its plain
      // ground; the data checker says so in the repo.)
      let lands = null;
      try { lands = named.departureIsland?.from ? JSON.parse(await read(named.departureIsland.from)) : null; } catch { lands = null; }
      if (named.departureIsland?.from) named.departureIsland = { ...named.departureIsland, map: lands?.arrivalMap ?? null, hills: lands?.hills ?? null };
      scenery = { ...named, familyName, family, ...(changeFamily ? { changeFamily, changeFamilyName: changeName } : {}), skyDetails, sharedTableaux: tableaux, forceTableau: tableau, flightTimeline: jumps?.timeline ?? null };
    }
  }
  return { flight, airports, aircraft, jumps, scenery };
}

const NO_DEPARTURE = Object.freeze({
  id: '', spoken: '', runway: '', heading: 0, length: 0, lineUp: null, coast: null, gateHeading: 0, crossings: Object.freeze([]), hillsFt: 0, alpsBearing: null, elevation: 0,
  others: Object.freeze([]), sea: null, ground: null, towns: Object.freeze([]), arp: null, flat: false, cityGlow: null,
  turnFloorFt: null,
});
const NO_ARRIVAL = Object.freeze({
  id: '', spoken: '', runway: '', heading: null, length: 0, exit: '', exitM: Infinity, stand: '', dockM: 0, boardAhead: 0,
  elevation: 0, terminal: null, name: '', buildings: Object.freeze([]), city: null, airfield: null, farSkyline: true, arp: null,
});
// A city's lights on the departure's horizon (look.cityGlow): its name, its bearing from the airport
// (degrees true) and its distance (km), or none.
function cityGlowOf(g) {
  if (!g || typeof g !== 'object' || !Number.isFinite(g.bearing) || !Number.isFinite(g.km)) return null;
  return Object.freeze({ name: typeof g.name === 'string' ? g.name : '', bearing: g.bearing, km: g.km });
}
// The airfield round the landing runway (look.airfield), in its frame (points [metres past its
// threshold, metres to its left]): its grass (ground; natural: its grass a muted green with a natural edge; mown: strips of it mown, outlines inside it), the other runways ([name, from ahead, from
// left, to ahead, to left, width m]), the aprons (outlines), the buildings ({ name, kind terminal or
// hangar, h: height m, outline }), the control tower ([ahead, left]) and the stands where aircraft
// stand ([ahead, left] each); the taxiways' lights (taxiLights) and where the runway's edge lights show
// from (edgeLightsPx), if it has them; approachLights false for a runway with none before it (St Maarten's 10:
// the beach and the sea). Or none.
const freezeDeep = (v) => (Array.isArray(v) ? Object.freeze(v.map(freezeDeep)) : v && typeof v === 'object' ? Object.freeze(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, freezeDeep(x)]))) : v);
function airfieldOf(af) {
  if (!af || typeof af !== 'object') return null;
  return freezeDeep({
    ground: af.ground ?? [], natural: af.natural === true, mown: af.mown ?? [], runways: af.runways ?? [], aprons: af.aprons ?? [], buildings: af.buildings ?? [],
    tower: Array.isArray(af.tower) ? af.tower : null, stands: af.stands ?? [],
    // (The taxiways' own lights, { edge: [lines], centre: [lines] } of [ahead, left] points, and the runway's half
    // width on the glass its edge lights show from: New York's stage 4, the runway on a lit island.)
    ...(af.taxiLights ? { taxiLights: af.taxiLights } : {}),
    ...(Number.isFinite(af.edgeLightsPx) ? { edgeLightsPx: af.edgeLightsPx } : {}),
    ...(af.approachLights === false ? { approachLights: false } : {}),
  });
}

// A kit that serves both ends of flights (Orly: landed on from Nice, taken off from for Keflavík) may
// hold a block for one side, `departure` or `arrival`: its fields replace the kit's own for that side
// (its inUse, runways, stands, arp, look...), each as a whole. kitSide gives the kit as that side sees
// it (without either block); a kit without one is the same at both ends.
export const KIT_SIDES = Object.freeze(['departure', 'arrival']);
export function kitSide(kit, side) {
  if (!kit || typeof kit !== 'object' || Array.isArray(kit)) return kit;
  const { departure, arrival, ...rest } = kit;
  const block = side === 'departure' ? departure : side === 'arrival' ? arrival : null;
  return block && typeof block === 'object' && !Array.isArray(block) ? { ...rest, ...block } : rest;
}

// Worked out once per kit (the systems and the windscreen ask many times a frame); the same object
// each time, so it can key a cache.
const made = new WeakMap();
function once(kit, side, make) {
  let byKit = made.get(kit);
  if (!byKit) made.set(kit, (byKit = {}));
  if (!byKit[side]) byKit[side] = Object.freeze(make(kitSide(kit, side)));
  return byKit[side];
}

// The departure airport, as the ground and the windscreen use it: the take-off runway (its name,
// heading and length in m, 0 when the kit doesn't say) and its line-up from the holding point (turn, metres to the holding point, to the
// centreline, and rolled along it after the turn), the heading at the stand, the runways the taxi
// out crosses, how high the hills inland stand (ft) and where the snowy mountains stand (their bearing), and the elevation (where the
// aircraft starts: src/systems.js, and the ground under it, groundUnder).
export function departureFacts(kit) {
  if (!kit) return NO_DEPARTURE;
  return once(kit, 'departure', (k) => {
    const use = k.inUse ?? {};
    const rwy = k.runways?.[use.runway] ?? {};
    const heading = rwy.heading ?? 0;
    return {
      id: k.id ?? '', spoken: k.spoken ?? '',
      runway: use.runway ?? '', heading, length: rwy.length ?? 0,
      lineUp: rwy.lineUp ? Object.freeze({ ...rwy.lineUp }) : null,
      gateHeading: k.stands?.[use.stand]?.heading ?? heading,
      crossings: Object.freeze((k.crossings ?? []).map((c) => Object.freeze({ ...c }))),
      hillsFt: k.look?.hillsFt ?? 0,
      // The bearing (degrees true) of the mountains' easternmost snowy summit seen from the airport
      // (look.alpsBearing), or null: the windscreen then draws them for the runway's heading as they are.
      alpsBearing: Number.isFinite(k.look?.alpsBearing) ? k.look.alpsBearing : null,
      // The coast's art (look.coast), or none: an inland airport has no sea at the end of its runway.
      coast: k.look?.coast ?? null,
      elevation: k.elevation ?? 0,
      // The airport's other runways that the kit places (runway `at`: where its first end is, metres
      // ahead of the take-off runway's threshold along it and to its left; parallel to it): name,
      // length, ahead, left. The windscreen draws them beside the take-off runway.
      others: Object.freeze(Object.entries(k.runways ?? {})
        .filter(([name, r]) => name !== use.runway && Number.isFinite(r?.at?.ahead) && Number.isFinite(r?.at?.left) && r.length > 0)
        .map(([name, r]) => Object.freeze({ runway: name, length: r.length, ahead: r.at.ahead, left: r.at.left }))),
      // The sea round the airport (look.sea), in the same frame (metres ahead of the take-off
      // runway's threshold, metres to its left): the shore, west to east with the land on its left,
      // and the open sea far off that closes it; or none (an inland airport). The airport's own
      // ground (look.ground), an outline in that frame, or none.
      // (A mainland's shore also says where the sea meets the horizon (no land within about 60 km past the coast), horizon: true bearings [from, to], clockwise; and
      // bergs adrift on it, bergs: [ahead, left, width, height], if any: tools/make-departure-sea.mjs.)
      sea: k.look?.sea ? Object.freeze({ shore: freezePoints(k.look.sea.shore), open: freezePoints(k.look.sea.open),
        ...(Array.isArray(k.look.sea.horizon) ? { horizon: freezePoints(k.look.sea.horizon) } : {}), ...(Array.isArray(k.look.sea.bergs) ? { bergs: freezePoints(k.look.sea.bergs) } : {}) }) : null,
      ground: k.look?.ground ? freezePoints(k.look.ground) : null,
      // The towns round it (look.towns: points in that frame), their windows lit at dawn.
      towns: freezePoints(k.look?.towns),
      // Flat all round (look.flat: true, Orly): no hills or snowy mountains behind it, none below the
      // climb; and a city's lights on its horizon (look.cityGlow), or none.
      flat: k.look?.flat === true,
      cityGlow: cityGlowOf(k.look?.cityGlow),
      // The airport's reference point [lat, lon] (arp): where flight.json's route starts, so the
      // windscreen knows where we are over that ground from the systems' position. Or none. The
      // windscreen takes it as where the line-up stops (the route starts there, the roll moves us on
      // from it), though the real reference point is elsewhere on the airport (at Nice about 1.65 km
      // down 04R and 150 m to its left): the take-off and the climb then agree with the roll.
      arp: Array.isArray(k.arp) && k.arp.length === 2 && k.arp.every(Number.isFinite) ? Object.freeze([...k.arp]) : null,
      // How high above the field before the first turn after take-off (ft), or null: the default
      // (src/turn.js turnFloorFt; flight.json's turnFloorFt wins over it).
      turnFloorFt: Number.isFinite(k.turnFloorFt) ? k.turnFloorFt : null,
    };
  });
}

const freezePoints = (list) => Object.freeze((list ?? []).map((pt) => Object.freeze([...pt])));

// The arrival airport: the landing runway (name, heading, length in m), the exit the captain takes
// and how far past the threshold it is (m), the stand (the creep onto it from the end of the taxi
// route, dockM, and the docking board's mast past the stop mark, boardAhead), the elevation (ft),
// and its look: the terminal's art and name, the buildings round the stand, the city on the horizon.
export function arrivalFacts(kit) {
  if (!kit) return NO_ARRIVAL;
  return once(kit, 'arrival', (k) => {
    const use = k.inUse ?? {};
    const rwy = k.runways?.[use.runway] ?? {};
    const stand = k.stands?.[use.stand] ?? {};
    const look = k.look ?? {};
    return {
      id: k.id ?? '', spoken: k.spoken ?? '',
      runway: use.runway ?? '', heading: rwy.heading ?? null, length: rwy.length ?? 0,
      exit: use.exit ?? '', exitM: rwy.exits?.[use.exit] ?? Infinity,
      stand: use.stand ?? '', dockM: stand.dock ?? 0, boardAhead: stand.board ?? 0,
      elevation: k.elevation ?? 0,
      terminal: look.terminal ?? null, name: look.name ?? '',
      buildings: Object.freeze((look.buildings ?? []).map((b) => Object.freeze([...b]))),
      city: look.city ? Object.freeze({ ...look.city }) : null,
      airfield: airfieldOf(look.airfield),
      // The far skyline behind the airfield on the taxi in (trees and low blocks: Orly's), unless the
      // kit says there is none (look.farSkyline: false, Keflavík's bare lava).
      farSkyline: look.farSkyline !== false,
      // The airport's reference point [lat, lon] (arp), where flight.json's route ends; or none.
      arp: Array.isArray(k.arp) && k.arp.length === 2 && k.arp.every(Number.isFinite) ? Object.freeze([...k.arp]) : null,
    };
  });
}

// The two kits as the systems state holds them (createSystems' airports option), or none.
export const airportsOf = (state) => state?.airports ?? {};
export const departureOf = (state) => departureFacts(airportsOf(state).departure);
export const arrivalOf = (state) => arrivalFacts(airportsOf(state).arrival);
