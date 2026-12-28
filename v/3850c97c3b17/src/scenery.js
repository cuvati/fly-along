// Scenery: how the world outside looks on a flight, as data (engine data, like the airport kits).
// A flight names its scenery file (flight.json: scenery, a path in the flight's folder, e.g.
// "scenery.json"): the family it draws with, the light through the flight (where between the
// family's colour sets the picture is, by phase), the heading each phase's picture is drawn for,
// its cloud layers and whether the far-off mountains show on the right in the cruise. A family
// (scene1/scenery/<id>.json, shared by any flight) holds the colours and the shapes: its colour sets
// in order, the colours that don't change with the light, how the sky deepens high up, how its
// light goes (the dawn formulas, or each set's own values mixed between sets), the arrival's ground
// and, for some, the aurora. loadFlight (src/airports.js) reads both; the systems keep them in their
// state (createSystems' scenery option, state.scenery), where the windscreen reads them through
// sceneryOf; the windscreen's art built once takes the family (createWindscreen's scenery option).
// The data checker (src/check-flight.js) holds them to sceneryProblems' rules.
import { arrivalMapProblems } from './arrival-map.js';
import { PHASES, FIRST_PHASE } from './phases.js';
import { ISLAND_COLOUR_KEYS, MOON_COLOUR_KEYS, islandsGroundProblems, oceanProblems, moonProblems, seaProblems } from './islands.js';
import { cumulusProblems } from './cumulus-sea.js';
import { resolveDetails, skyDetailsProblems } from './sky-details.js';
import { resolveTableaux, forceTableau, tableauxProblems } from './tableaux.js';
import { clockProblems, bearingProblems, heightProblems, scaleReadsBack } from './light-clock.js';
import { icefjordProblems } from './icefjord.js';
import { eclipseProblems } from './eclipse.js';
import { valleyProblems } from './valley.js';
import { belowProblems, resolveBelow, hasWoods, hasSea, boatsProblems } from './far-ground.js';
import { resolveWeather, weatherProblems } from './weather.js';
import { FOREST_KINDS, FOREST_COLOUR_KEYS, forestProblems, watersProblems } from './far-patches.js';
import { townsProblems, hillsProblems } from './valley-towns.js';
import { departureIslandProblems } from './leaving-island.js';
import { cityProblems } from './city-lights.js';

export const familyPath = (id) => `scenery/${id}.json`;
// Developer previews (scene1/?look=<id>, tools/frames.html?look=<id>): a flight played with another
// scenery file, in place of its own. Nothing in the normal game uses them.
export const LOOKS = Object.freeze({
  'ice-aurora': 'scenery/preview-ice-aurora.json',
  skylines: 'scenery/preview-skylines.json',
  'skylines-blue': 'scenery/preview-skylines-blue.json',
  'skylines-neon': 'scenery/preview-skylines-neon.json',
  'france-day': 'scenery/preview-france-day.json',
  // (Nice–Orly's woods and towns the whole way under a clear sky: src/far-woods.js.)
  'france-woods': 'scenery/preview-france-woods.json',
  islands: 'scenery/preview-islands.json',
  'islands-day': 'scenery/preview-islands-day.json',
  'islands-sunset': 'scenery/preview-islands-sunset.json',
  // (The same moonlit night with no islands at all: the moon and its streak on the open sea.)
  'open-sea': 'scenery/preview-open-sea.json',
  // (The autumn valley, stage 1: Nice–Orly's arrival drawn as if it came down a mountain valley in
  // October, src/valley.js. On no flight yet.)
  'autumn-valley': 'scenery/preview-autumn-valley.json',
});
// The scenery a visit's ?look=<id> asks loadFlight for (src/airports.js): that preview's file, or true (the flight's
// own) for no look or an unknown one. Never in the public browser trial (trial: true, src/build-flags.js): its folder
// carries none of the preview files (desktop/ship.mjs trialLeftOut), so a look there plays the flight as it is.
export const lookOf = (id, trial = false) => (trial ? true : (Object.hasOwn(LOOKS, id ?? '') ? LOOKS[id] : true));

// What a family's colour set has: every one of these, each '#RRGGBB'.
export const COLOUR_KEYS = Object.freeze(['sky0', 'sky1', 'sky2', 'sky3', 'far', 'snow', 'hills', 'ground', 'grass', 'sea',
  'land', 'runway', 'terminal', 'bridge', 'cloud', 'cloudShade']);
// The family's colours that don't change with the light: the lit windows, the sun's disc, the shore
// seen from the air, the hills' two slope colours and their woods in the climb.
export const FIXED_KEYS = Object.freeze(['windows', 'sun', 'shore', 'sage0', 'sage1', 'woods']);
// A family's own colours that change with the light, as the ones above do (every set has them, the
// windscreen mixes them between sets): what its shapes need. The towers (shapes.towers): far and
// near, the warm and cool lit windows, the red obstacle lights, the haze the far ones fade into, the
// neon signs' pink and cyan. The city's carpet of lights (shapes.ground.kind 'city'): the dark ground,
// the street lights, the river.
export const SHAPE_COLOUR_KEYS = Object.freeze({
  towers: Object.freeze(['towerFar', 'towerNear', 'windowsWarm', 'windowsCool', 'beacon', 'haze', 'signPink', 'signCyan']),
  city: Object.freeze(['cityGround', 'street', 'river']),
  // The islands (src/islands.js): the sea near and far and its haze, the lagoon and its deep, the
  // reef, the beach, the island and its shade, the palms (with the islands' ground or the ocean); the
  // moon and its streak (with the moon).
  islands: ISLAND_COLOUR_KEYS,
  moon: MOON_COLOUR_KEYS,
  // The forests far below (src/far-patches.js): spruce, lichen, burns, larches, lakes, gold, maples...
  forest: FOREST_COLOUR_KEYS,
});
// The family colour keys a family's sets carry (by its shapes).
export function familyColourKeys(fam) {
  const shapes = fam !== null && typeof fam === 'object' && fam.shapes !== null && typeof fam.shapes === 'object' ? fam.shapes : {};
  return [...(shapes.towers !== undefined ? SHAPE_COLOUR_KEYS.towers : []), ...(shapes.ground?.kind === 'city' ? SHAPE_COLOUR_KEYS.city : []),
    ...(shapes.ground?.kind === 'islands' || shapes.ocean !== undefined ? SHAPE_COLOUR_KEYS.islands : []), ...(shapes.moon !== undefined ? SHAPE_COLOUR_KEYS.moon : []), ...(shapes.forest !== undefined ? SHAPE_COLOUR_KEYS.forest : [])];
}
// A colour set's own light (a family without a formula): how much of the stars and the sun show
// (0 to 1), the sun's height (px above the horizon), the lit windows' and the beacon's glow, the
// cockpit's daylight (src/lighting.js), the aurora's strength and the far contrail's (0 to 1); and
// its word for the screen reader.
export const LIGHT_KEYS = Object.freeze(['stars', 'sun', 'sunElevation', 'windowGlow', 'lightGlow', 'daylight', 'aurora', 'contrail']);
// A set's light may also have (0 when it doesn't): neon, how much the towers' neon signs show (0 to 1);
// moon, how much of the full moon and its streak show (0 to 1: src/islands.js);
// auroraPhoto, how far the aurora's colours are its photo's (shapes.aurora.photo: the vivid colours of a
// long-exposure photograph, Remy's playtest of 10 Nov), 0 to 1; afterglow, how much of the sky's last glow
// stays low where the sun went down, after the sunset (Montréal → New York's dusk), 0 to 1.
// (dawnGlow: the dawn's glow low where the sun is about to rise, drawn as the afterglow is, only for a flight
// with the real sun, sun: "real": src/windscreen.js setsLight.)
export const OPTIONAL_LIGHT_KEYS = Object.freeze(['neon', 'moon', 'auroraPhoto', 'afterglow', 'dawnGlow']);
// The light formulas the windscreen knows (a family's light: one of these, or each set's own).
export const LIGHT_FORMULAS = Object.freeze(['dawn']);
// How many colour sets each formula is written for (the dawn formulas: night, first light, dawn,
// sunrise, morning, late morning).
export const FORMULA_SETS = Object.freeze({ dawn: 6 });
// The shapes the windscreen knows, and the arrival's ground's kinds: the fields of France (squares
// in rows), patches (rounder, irregular: lava, old snow, moss) or a city's carpet of lights (streets
// of dots in perspective, its river: skylines at night; its colours are the sets' cityGround, street
// and river, and only hillWalls and hillRoofs of GROUND_KEYS, the departure hills' houses, are kept).
// The islands (src/islands.js): the ground's kind 'islands' (the sea and its islands in lagoon rings, in
// rows; its settings in shapes.ground.islands, its colours the sets' own, the base and the hills' houses
// kept as the city's), the ocean seen from the air (shapes.ocean) and the full moon with its streak
// (shapes.moon).
// The forests far below (shapes.forest, src/far-patches.js): the patches on the ground seen from the
// cruise where the route's below names a forest kind.
export const SHAPES = Object.freeze(['ground', 'aurora', 'towers', 'ocean', 'moon', 'forest']);
export const GROUND_KINDS = Object.freeze(['fields', 'patches', 'city', 'islands']);
export const CITY_GROUND_KEYS = Object.freeze(['base', 'hillWalls', 'hillRoofs']);
export const GROUND_KEYS = Object.freeze(['base', 'hedge', 'river', 'walls', 'roofs', 'hillWalls', 'hillRoofs']);
export const GROUND_FIELDS = 6;
// The cockpit's mood a family may name (src/lighting.js cockpitMood), each a colour, each optional:
// night, the colour of the outside's light in the dark (else the horizon's); glow, the lettering's
// backlight (else warm white by day to amber in the dark); aurora, the aurora's light in the cockpit
// (else the aurora's own bands, mixed by their opacity).
export const COCKPIT_KEYS = Object.freeze(['night', 'glow', 'aurora']);
// The aurora's ribbons (src/windscreen.js auroraRibbons): each fades in over the first AURORA_FADE of
// its travel and out over the last; never a flash: no ribbon's opacity may change by more than
// AURORA_MAX_STEP a second. ribbonMaxStep: the most a ribbon's opacity can change in a second at full
// strength, from auroraRibbons' own formula: its fade (smoothstep, steepest 1.5 / AURORA_FADE per unit
// of travel, crossed at drift / travel a second) plus its glow (glow sin(2πt / glowS), over 1 + glow).
// The data checker refuses a ribbon over the limit; the drawn opacity also follows it no faster
// (createSceneModel), so a tab coming back after a long time hidden can't make it pop either.
export const AURORA_FADE = 0.2;
export const AURORA_MAX_STEP = 0.05;
export const ribbonMaxStep = (r) => r.strength * ((1.5 / AURORA_FADE) * (r.drift / r.travel) + (2 * Math.PI * r.glow) / (r.glowS * (1 + r.glow)));
// The screen reader's words a family may fix for a moment of the flight (else the light's own word
// then): at the push, the take-off, the top of descent, the descent, the arrival.
export const WORD_MOMENTS = Object.freeze(['pushback', 'takeoff', 'topOfDescent', 'descent', 'arrival']);
// The screen reader's words a flight's own scenery file may give for its places (its said): the ground
// below the climb, the far-off mountains' name. (The arrival's ground is the family's shapes.ground.said.)
export const SAID_KEYS = Object.freeze(['climb', 'range']);
// The towers' lights (a family's shapes.towers; src/windscreen.js cityLights): a few windows in each
// of three small patterns cross-fade on and off (each on for two thirds of twinkle.period seconds,
// fading over twinkle.fadeS), and the red obstacle lights on the tallest masts fade softly between
// beacons.low and full over beacons.period seconds. Slow, never a flash: neither may change by more
// than TWINKLE_MAX_STEP a second (the steepest of each formula: twinkleMaxStep, beaconMaxStep); the
// data checker refuses settings over it, and the drawing follows them no faster (createSceneModel).
export const TWINKLE_MAX_STEP = 0.4;
export const TWINKLE_PATTERNS = 3;
export const twinkleMaxStep = (tw) => 1.5 / tw.fadeS;
export const beaconMaxStep = (b) => ((1 - b.low) * Math.PI) / b.period;

// --- The fallback, with no flight ------------------------------------------------------------------
// NOT a flight's look: what the windscreen draws when it is given no scenery at all (a caller that
// builds the systems without a flight: unit tests of something else). A plain grey day, neutral on
// purpose; every flight names its own scenery file.
const PLAIN = Object.freeze({
  family: {
    id: 'plain',
    sets: [{
      id: 'day',
      colours: {
        sky0: '#5A7090', sky1: '#7088A6', sky2: '#93A6BE', sky3: '#C2CCD8', far: '#8C95A6', snow: '#E8EAEE', hills: '#6E7688',
        ground: '#80828C', grass: '#6E7A6A', sea: '#4C6A86', land: '#646878', runway: '#464A52', terminal: '#6C7088',
        bridge: '#868AA0', cloud: '#F2F2F4', cloudShade: '#D2D6DE',
      },
      light: { stars: 0, sun: 0, sunElevation: -24, windowGlow: 0.35, lightGlow: 0.3, daylight: 1, aurora: 0, contrail: 1, word: 'day' },
    }],
    colours: { windows: '#F6C28B', sun: '#FCE3A1', shore: '#D8D2C4', sage0: '#7E8A6E', sage1: '#6C7660', woods: '#4A5444' },
    deepSky: {},
    shapes: {
      ground: {
        kind: 'fields', fields: ['#8C9470', '#A0A47E', '#768462', '#6A7858', '#929A76', '#8A8268'],
        base: '#7E8A68', hedge: '#566246', river: '#7C96AE', walls: '#DCD6CA', roofs: '#9A6E60', hillWalls: '#DCD6CA', hillRoofs: '#9A6E60',
      },
    },
  },
  light: { phases: Object.fromEntries(PHASES.map((p) => [p, [0, 0, 1]])) },
  clouds: { departure: { base: 8000, tops: 9500 }, arrival: { base: 6800, tops: 7500, ceiling: true } },
  alps: false,
});

// A scenery file may change one of its family's shapes for itself: shapes: { <shape>: { ...the settings
// it changes } }, merged over the family's own key by key. Only a shape the family already has - every
// shape's own colours live in the family's colour sets (familyColourKeys), so nothing new can be
// brought in this way - and only what it names. The developer previews (LOOKS) use it to look at one
// layer on its own: the open sea with its islands taken off it, to judge the moon's streak alone.
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export function shapesOf(fam, over) {
  const own = isObject(fam?.shapes) ? fam.shapes : {};
  if (!isObject(over)) return own;
  const out = { ...own };
  for (const k of SHAPES) if (isObject(over[k]) && isObject(own[k])) out[k] = { ...own[k], ...over[k] };
  return out;
}

// --- A flight that changes family on the way -------------------------------------------------------
// Ilulissat → Montréal leaves in the ice family and lands in the green and gold one (docs/archive/2026-11-24-
// ilulissat-montreal-build-plan.md, stage 2). Its scenery file names the first as its family and the
// second as change: { "family": "green-gold" }. The two are joined into one: the second's colour sets
// follow the first's, so the light's clock (src/light-clock.js) glides from the one family to the other
// as it glides between two sets of one family (from the first's last set to the second's first: the
// sky, the cloud and every colour mixed, no jump), and a place on the clock past the first's last set
// is the second's. Each family's own fixed colours (FIXED_KEYS: the sun, the windows, the hills...)
// go into each of its sets, so they are mixed by the light too; a colour one family has and the other
// has not (a shape's: the second's forests) is held at the other's nearest set. The arrival's ground
// is the second's (its hills' houses the first's: they stand round the departure), the departure's
// near rows keep the first's (departureGround); the aurora, the words, the cockpit's mood, the details
// and the tableaux are the first's where it has them, else the second's. The scenery file's own shapes
// change the first family's. Both families give each set its own light (no formula: the checker).
export function joinFamilies(a, b, over) {
  // (A second family with no colour sets is no change at all: the checker reports it.)
  if (!Array.isArray(b?.sets) || !b.sets.length || !Array.isArray(a?.sets) || !a.sets.length) return a;
  const keysOf = (f) => [...COLOUR_KEYS, ...familyColourKeys(f), ...FIXED_KEYS];
  const keys = [...new Set([...keysOf(a), ...keysOf(b)])];
  const fill = (set, own, other) => ({ ...set, colours: { ...Object.fromEntries(keys.map((k) => [k, other.colours[k] ?? own.colours[k]])), ...own.colours, ...set.colours } });
  const first = a.sets.map((x) => fill(x, a, { colours: { ...b.colours, ...b.sets[0].colours } }));
  const second = b.sets.map((x) => fill(x, b, { colours: { ...a.colours, ...a.sets.at(-1).colours } }));
  const sa = shapesOf(a, over);
  const sb = isObject(b.shapes) ? b.shapes : {};
  const shapes = { ...sb, ...sa, ground: { ...sb.ground, hillWalls: sa.ground?.hillWalls ?? sb.ground?.hillWalls, hillRoofs: sa.ground?.hillRoofs ?? sb.ground?.hillRoofs }, departureGround: sa.ground };
  if (sb.forest || sa.forest) shapes.forest = sa.forest ?? sb.forest;
  return {
    id: `${a.id}>${b.id}`,
    sets: [...first, ...second],
    colours: {},
    deepSky: Object.keys(a.deepSky ?? {}).length ? a.deepSky : b.deepSky ?? {},
    words: a.words ?? b.words,
    cockpit: a.cockpit ?? b.cockpit,
    details: a.details ?? b.details,
    tableaux: a.tableaux ?? b.tableaux,
    shapes,
    joinedKeys: keys,
    changeAt: a.sets.length,
  };
}

// --- Reading it ------------------------------------------------------------------------------------
// The flight's scenery as loadFlight gives it ({ ...the scenery file, family: the family file }),
// turned into what the windscreen uses. Worked out once per scenery (the same object each time).
const made = new WeakMap();
export function resolveScenery(s) {
  if (!s || typeof s !== 'object') return FALLBACK;
  let r = made.get(s);
  if (!r) made.set(s, (r = resolve(s)));
  return r;
}
function resolve(s) {
  // (A flight that changes family on the way, its scenery file's change: the two families joined, the
  // second's colour sets after the first's: joinFamilies.)
  const fam = isObject(s.changeFamily) ? joinFamilies(s.family, s.changeFamily, s.shapes) : s.family;
  const sets = fam.sets;
  const light = s.light ?? {};
  const arrival = s.clouds?.arrival ?? PLAIN.clouds.arrival;
  const freeze = (o) => Object.freeze(o);
  const keys = fam.joinedKeys ?? [...COLOUR_KEYS, ...familyColourKeys(fam)];
  // (The family's shapes, with anything this scenery file changes for itself: shapesOf. A joined
  // family's are already merged.)
  const shapes = fam.joinedKeys ? fam.shapes : shapesOf(fam, s.shapes);
  const towers = shapes.towers ?? null;
  // The everyday sky's details (src/sky-details.js): the shared file's, the family's, the flight's own.
  const details = resolveDetails(s.skyDetails ?? null, fam.details ?? null, s.details ?? null);
  // The tableaux (src/tableaux.js), the same way; forceTableau is the developer switch (?tableau=).
  const tableaux = forceTableau(resolveTableaux(s.sharedTableaux ?? null, fam.tableaux ?? null, s.tableaux ?? null), s.forceTableau ?? null);
  // The full moon and its streak on the sea, a shared layer: the family's own (shapes.moon), or the
  // shared one for a family whose colour sets bring the moon up (a set's light moon), in its colours.
  const sharedMoon = !shapes.moon && details.moon && sets.some((x) => (x.light?.moon ?? 0) > 0) ? details.moon : null;
  return freeze({
    family: fam.id,
    sets: freeze(sets.map((x) => x.id)),
    // Each colour key's value in each set, in order (the light is a place between them).
    stops: freeze(Object.fromEntries(keys.map((k) => [k, freeze(sets.map((x) => x.colours[k]))]))),
    fixed: freeze({ ...(sharedMoon ? sharedMoon.colours : {}), ...fam.colours }),
    deepSky: freeze(Object.entries(fam.deepSky ?? {}).map(([k, [colour, most]]) => freeze([k, colour, most]))),
    formula: typeof fam.light === 'string' ? fam.light : null,
    setLight: freeze(sets.map((x) => freeze({ ...(x.light ?? {}) }))),
    light: freeze({
      phases: freeze({ ...light.phases }),
      pushReleased: Array.isArray(light.pushReleased) ? freeze([...light.pushReleased]) : null,
      afterRotation: Number(light.afterRotation) || 0,
      // The light as a timeline, [[minutes, where between the colour sets], ...] (src/light-clock.js),
      // or null: the light by phase.
      clock: Array.isArray(light.clock) && light.clock.length ? freeze(light.clock.map((p) => freeze([...p]))) : null,
      // The light over which the sky warms to the valley's own (src/valley.js valleySkyAt): [from, to], or null.
      valleySky: s.valley && Array.isArray(light.valleySky) ? freeze([...light.valleySky]) : null,
    }),
    // The sun on its real side (the scenery's sun: "real", src/light-clock.js clockBearing): its bearing
    // through the flight (light.sunBearing) and the family's sunScale (its height is the light's: the scale
    // read backwards, src/windscreen.js realSunHeight); null: the sun where it always was, right of the
    // phase's picture heading. (height: the sun's own height by the minute, light.sunHeight, for a light that is the
    // author's (light.bends): drawn in place of the scale read backwards; null: the read-back.)
    sun: s.sun === 'real' && Array.isArray(light.sunBearing) && Array.isArray(fam.sunScale)
      ? freeze({
        bearing: freeze(light.sunBearing.map((p) => freeze([...p]))), scale: freeze(fam.sunScale.map((p) => freeze([...p]))),
        height: Array.isArray(light.sunHeight) && light.sunHeight.length ? freeze(light.sunHeight.map((p) => freeze([...p]))) : null,
      })
      : null,
    // The robot's flight, gate to gate (jumps.json's timeline, given by loadFlight): the light's clock
    // measures where the flight is in it. null when the flight's chapter starts weren't read.
    flightTimeline: s.flightTimeline ?? null,
    headings: freeze({ ...(s.headings ?? {}) }),
    clouds: freeze({
      departure: freeze({ ...(s.clouds?.departure ?? PLAIN.clouds.departure), overcast: s.clouds?.departure?.overcast === true }),
      arrival: freeze({ ...arrival, ceiling: arrival.ceiling !== false }),
    }),
    // A clear sky (clouds.clear): no cloud layer climbed or descended through, no sea of clouds: the
    // ground far below all the way (src/far-ground.js; the islands' own ocean, shapes.ocean).
    clear: s.clouds?.clear === true,
    // What lies below along the route (src/far-ground.js): the departure's kind, then each change with
    // the distance to go it starts at; null: land all the way.
    below: resolveBelow(s.below),
    // The weather along the route (src/weather.js): the deck's tops' kind and its cover by the distance to
    // go; null: today's broad deck all the way.
    weather: resolveWeather(s.weather),
    alps: s.alps === true,
    // The Alps beside the route, on their plain (src/alps-beside.js: Nice → Innsbruck's cruise).
    alpsBeside: s.alpsBeside === true,
    // The words the screen reader says for the flight's own places (src/windscreen.js labelFor): climb, the
    // ground below the climb ("the hills of Provence"); range, the far-off mountains' name alps draws
    // ("Alps"). null where the file has none: the windscreen then names nothing ("the ground", "mountains").
    said: freeze(Object.fromEntries(SAID_KEYS.map((k) => [k, typeof s.said?.[k] === 'string' && s.said[k].trim() ? s.said[k] : null]))),
    // Where the aurora stands (aurora.bearing, degrees true): drawn at that bearing whatever the
    // heading; or null: it slides with the stars from where the cruise put it (stage A's way).
    auroraBearing: Number.isFinite(s.aurora?.bearing) ? s.aurora.bearing : null,
    // Single far peaks on the arrival's horizon (peaks: a snow-capped cone each, placed from the
    // arrival airport: bearing, km, its height and base width, the snow line as a share of its height
    // from the top, and how much its height is drawn taller than it looks, rise).
    peaks: freeze((Array.isArray(s.peaks) ? s.peaks : []).map((l) => freeze({ ...l }))),
    ground: freeze({ ...shapes.ground }),
    // The departure's own ground where it isn't the arrival's (a flight that changes family on the way:
    // the first family's, for the departure's near rows, windscreen-art.js), else null.
    departureGround: shapes.departureGround ? freeze({ ...shapes.departureGround }) : null,
    // The far ground's forests (src/far-patches.js): the family's shapes.forest, or null.
    forest: shapes.forest ?? null,
    // Where the second family's colour sets begin on a flight that changes family (its light goes on
    // from there), or null.
    changeAt: fam.joinedKeys ? fam.changeAt : null,
    aurora: shapes.aurora ?? null,
    // The towers' settings (skylines at night), and the landmark the scenery file names among its
    // landmarks: drawn on the horizon in place of the arrival kit's city art.
    towers,
    landmark: typeof s.landmark === 'string' ? towers?.landmarks?.[s.landmark] ?? null : null,
    // Ilulissat's icefjord (src/icefjord.js): the bay of icebergs on this flight's arrival. The
    // flight's own scenery file names it, as it names its far peaks; no family carries one, and no
    // other flight draws a shape of it.
    icefjord: isObject(s.icefjord) ? freeze({ ...s.icefjord, town: freeze({ ...s.icefjord.town }) }) : null,
    // The total solar eclipse (src/eclipse.js; the eclipse special, docs/2026-12-20-eclipse-design.md): the moon's
    // disc against the sun by the minute, the sun's real height, the planets' places, as tools/make-eclipse.mjs wrote
    // them. null on every other flight.
    eclipse: isObject(s.eclipse) ? freeze({ ...s.eclipse }) : null,
    // The autumn valley (src/valley.js): stage 1 of docs/2026-12-09-autumn-valley-build-plan.md, the
    // picture on no flight: only the developer preview autumn-valley names one today.
    valley: isObject(s.valley) ? freeze({ ...s.valley }) : null,
    // The arrival's map (src/arrival-map.js): the real water and city round the landing runway, the
    // flight's own (Ilulissat → Montréal's), or null.
    arrivalMap: isObject(s.arrivalMap) ? s.arrivalMap : null,
    // The flight's own lakes and river seen far below from the cruise (src/far-patches.js waterPaths,
    // Montréal → New York's), or null; and its towns' lights at dusk and night (src/valley-towns.js), or null.
    waters: isObject(s.waters) ? s.waters : null,
    towns: isObject(s.towns) && Array.isArray(s.towns.places) ? s.towns : null,
    // Its boats' lights on the sea at night (src/far-ground.js boatsDrawn: fixed places, [lat, lon]), or null.
    boats: isObject(s.boats) && Array.isArray(s.boats.places) ? s.boats : null,
    // Its valley's hills standing on the arrival's ground (src/valley-towns.js hillArt), or null.
    hills: isObject(s.hills) && Array.isArray(s.hills.places) ? s.hills : null,
    // Its city of lights round the arrival at night, and the skyline on its horizon (src/city-lights.js,
    // Montréal → New York's stage 3), or null.
    nightCity: isObject(s.city) && Array.isArray(s.city.centre) ? s.city : null,
    // The dawn sea's cumulus in rows across the track, with their shadows (src/cumulus-sea.js, New York →
    // Bermuda's), or null.
    cumulus: isObject(s.cumulus) ? s.cumulus : null,
    // The sea's own colour along the route (src/islands.js oceanTint: the shelf's greener grey near the coast),
    // or null.
    sea: isObject(s.sea) ? s.sea : null,
    // The city of lights round the departure, seen climbing out, and the departure's water (src/city-lights.js,
    // src/arrival-map.js: New York → Bermuda's), or null.
    departureCity: isObject(s.departureCity) && Array.isArray(s.departureCity.centre) && isObject(s.departureMap) ? s.departureCity : null,
    departureMap: isObject(s.departureMap) ? s.departureMap : null,
    // The island it takes off from (src/leaving-island.js: the arrival map and hills of the flight that lands there), or null.
    departureIsland: s.departureIsland?.map?.land?.length && shapes.ocean ? s.departureIsland : null,
    // The islands (src/islands.js): the ocean seen from the air and the full moon with its streak.
    ocean: shapes.ocean ?? null,
    moon: shapes.moon ?? sharedMoon,
    details,
    tableaux,
    words: freeze({ ...(fam.words ?? {}) }),
    cockpit: freeze({
      night: fam.cockpit?.night ?? null,
      glow: fam.cockpit?.glow ?? null,
      aurora: fam.cockpit?.aurora ?? auroraLight(shapes.aurora),
    }),
  });
}
// The aurora's light, one colour: its bands' colours mixed by their opacity (null without an aurora).
export function auroraLight(aurora) {
  const bands = aurora?.bands ?? [];
  const total = bands.reduce((n, b) => n + b[2], 0);
  if (!(total > 0)) return null;
  const sum = [0, 0, 0];
  for (const [, colour, opacity] of bands) [1, 3, 5].forEach((at, i) => { sum[i] += parseInt(colour.slice(at, at + 2), 16) * opacity; });
  return `#${sum.map((v) => Math.round(v / total).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
const FALLBACK = resolve(PLAIN);
export const NO_SCENERY = FALLBACK;
// The scenery the windscreen draws by: the systems state's (state.scenery), else the fallback.
export const sceneryOf = (state) => resolveScenery(state?.scenery);
// The light's table for a phase ([from, to, seconds, hold]); an unknown phase is the first's.
export const lightFor = (sc, phase) => sc.light.phases[phase] ?? sc.light.phases[FIRST_PHASE] ?? [0, 0, 1];

// --- Developer switches for the arrival -------------------------------------------------------------
// ?rise=<n> (a developer switch): the flight's peak drawn n times taller than it looks instead of its own
// rise (Mount Royal ×2.5 beside ×4 on stage 3's first sheet); anything not a number from 1 to 20, as it is.
export function holdRise(scenery, rise) {
  const n = Number(rise);
  if (!scenery || !Array.isArray(scenery.peaks) || !scenery.peaks.length || rise === null || !(n >= 1 && n <= 20)) return scenery;
  return { ...scenery, peaks: scenery.peaks.map((l, i) => (i === 0 ? { ...l, rise: n } : l)) };
}
// A calm ground's settings (src/windscreen-art.js calmFieldRow).
const CALM_RANGES = [['width', 0.5, 10], ['stay', 0, 0.95], ['across', 1, 8], ['hedges', 0, 1], ['rangs', 0, 200], ['rangWood', 0.1, 10], ['woods', 0, 1], ['woodSize', 0.2, 5]];
function calmProblems(calm, at) {
  if (calm === undefined) return [];
  if (!isObj(calm)) return [`${at} should be the calm fields' settings`];
  const out = [];
  for (const [k, lo, hi] of CALM_RANGES) if (calm[k] !== undefined && !inRange(calm[k], lo, hi)) out.push(`${at}.${k} should be a number from ${lo} to ${hi}`);
  if (calm.weights !== undefined && !(Array.isArray(calm.weights) && calm.weights.length === GROUND_FIELDS && calm.weights.every((w) => inRange(w, 0, 100)) && calm.weights.some((w) => w > 0))) out.push(`${at}.weights should be ${GROUND_FIELDS} shares from 0 to 100, one above 0`);
  if (calm.woodColours !== undefined && !(Array.isArray(calm.woodColours) && calm.woodColours.length >= 1 && calm.woodColours.length <= 4 && calm.woodColours.every((c) => HEX.test(c)))) out.push(`${at}.woodColours should be 1 to 4 colours like #1A2B3C`);
  if ((calm.woods > 0 || calm.rangs > 0) && calm.woodColours === undefined) out.push(`${at}: woodlots need woodColours`);
  // (Rangs every so many lateral lines: none (0), or at least one line apart.)
  if (inRange(calm.rangs, 0, 200) && calm.rangs > 0 && calm.rangs < 1) out.push(`${at}.rangs should be 0 (none) or from 1 to 200`);
  return out;
}

// A ground's town (shapes.ground.town: the arrival map's town drawn as blocks between streets,
// src/windscreen-art.js blockRow; Montréal's street grid, Remy's pick on stage 3's second sheet).
const BLOCK_RANGES = [['width', 0.2, 5], ['jitter', 0, 1], ['rows', 1, 6], ['street', 0, 0.5], ['cross', 0, 6], ['stay', 0, 0.95], ['park', -1, GROUND_FIELDS - 1], ['lots', 0, 6], ['lotSpan', 1, 400], ['trees', 0, 1], ['houses', 0, 400], ['vary', 0, 1]];
const coloursOf = (v, lo, hi) => Array.isArray(v) && v.length >= lo && v.length <= hi && v.every((c) => HEX.test(c));
function blocksProblems(b, at) {
  if (b === undefined) return [];
  if (!isObj(b)) return [`${at} should be the blocks' settings`];
  const out = [];
  for (const [k, lo, hi] of BLOCK_RANGES) if (b[k] !== undefined && !inRange(b[k], lo, hi)) out.push(`${at}.${k} should be a number from ${lo} to ${hi}`);
  // (Whole numbers: a fractional park matched no block and silently drew none.)
  for (const k of ['rows', 'park', 'lots', 'houses']) if (inRange(b[k], -1, 1000) && !Number.isInteger(b[k])) out.push(`${at}.${k} should be a whole number`);
  if (b.weights !== undefined && !(Array.isArray(b.weights) && b.weights.length === GROUND_FIELDS && b.weights.every((w) => inRange(w, 0, 100)) && b.weights.some((w) => w > 0))) out.push(`${at}.weights should be ${GROUND_FIELDS} shares from 0 to 100, one above 0`);
  if (b.lotColours !== undefined && !coloursOf(b.lotColours, 1, 4)) out.push(`${at}.lotColours should be 1 to 4 colours like #1A2B3C`);
  if (b.woodColours !== undefined && !coloursOf(b.woodColours, 1, 4)) out.push(`${at}.woodColours should be 1 to 4 colours like #1A2B3C`);
  if (b.lots > 0 && b.lotColours === undefined) out.push(`${at}: roofs need lotColours`);
  if ((b.trees > 0 || (b.park ?? -1) >= 0) && b.woodColours === undefined) out.push(`${at}: trees need woodColours`);
  return out;
}
function townProblems(t, at) {
  if (t === undefined) return [];
  if (!isObj(t)) return [`${at} should be the town's colours and blocks`];
  const out = [];
  if (!coloursOf(t.fields, GROUND_FIELDS, GROUND_FIELDS)) out.push(`${at}.fields should be ${GROUND_FIELDS} colours like #1A2B3C`);
  for (const k of ['base', 'hedge', 'walls', 'roofs']) if (!HEX.test(t[k] ?? '')) out.push(`${at}.${k} should be a colour like #1A2B3C`);
  if (!isObj(t.blocks)) out.push(`${at}.blocks should be its blocks' settings`);
  out.push(...blocksProblems(t.blocks, `${at}.blocks`));
  return out;
}

// --- The rules (the data checker) ------------------------------------------------------------------
const HEX = /^#[0-9A-F]{6}$/;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;

// One shape's own rules (a family's, or a shape a scenery file changes for itself: shapesOf). The
// shape as the windscreen will draw it, merged, so the same rules hold either way.
export function shapeProblems(kind, shape, at) {
  const out = [];
  if (kind !== 'ground') {
    if (!isObj(shape)) return [`${at} should be the ${kind}'s settings`];
    if (kind === 'aurora') return auroraProblems(shape, at);
    if (kind === 'towers') return towersProblems(shape, at);
    if (kind === 'ocean') return oceanProblems(shape, at);
    if (kind === 'moon') return moonProblems(shape, at);
    if (kind === 'forest') return forestProblems(shape, at);
    return out;
  }
  const g = shape;
  if (!isObj(g)) return [`${at} is missing`];
  if (!GROUND_KINDS.includes(g.kind)) out.push(`${at}.kind should be one of ${GROUND_KINDS.join(', ')}`);
  const city = g.kind === 'city' || g.kind === 'islands';
  if (g.kind === 'islands') out.push(...islandsGroundProblems(g, at));
  if (!city && (!Array.isArray(g.fields) || g.fields.length !== GROUND_FIELDS || !g.fields.every((c) => HEX.test(c)))) out.push(`${at}.fields should be ${GROUND_FIELDS} colours like #1A2B3C`);
  for (const k of city ? CITY_GROUND_KEYS : GROUND_KEYS) if (!HEX.test(g[k] ?? '')) out.push(`${at}.${k} should be a colour like #1A2B3C`);
  // A snowfield's options (src/windscreen-art.js patchRow): how many patches and cracks, no river,
  // no villages, the base the colour of one of the sets' colours (it follows the light), its words.
  for (const k of ['cover', 'cracks']) if (g[k] !== undefined && !(g.kind === 'patches' && inRange(g[k], 0, 1))) out.push(`${at}.${k} should be a share from 0 to 1, for patches`);
  for (const k of ['riverRow', 'villages']) if (g[k] !== undefined && typeof g[k] !== 'boolean') out.push(`${at}.${k} should be true or false`);
  if (g.baseFrom !== undefined && !COLOUR_KEYS.includes(g.baseFrom)) out.push(`${at}.baseFrom should be one of the sets' colours (${COLOUR_KEYS.join(', ')})`);
  if (g.said !== undefined && !(typeof g.said === 'string' && g.said.trim())) out.push(`${at}.said should be words ("the snowfields")`);
  if (g.calm !== undefined && g.kind !== 'fields') out.push(`${at}.calm is for fields only`);
  // (A ground whose fixed colours go into the light's own land colour as it gets dark, src/windscreen.js:
  // how far at full night, a share.)
  if (g.darkens !== undefined && !(inRange(g.darkens, 0, 1) && ['fields', 'patches'].includes(g.kind))) out.push(`${at}.darkens should be a share from 0 to 1, for fields or patches`);
  out.push(...calmProblems(g.calm, `${at}.calm`));
  if (g.town !== undefined && g.kind !== 'fields') out.push(`${at}.town is for fields only`);
  out.push(...townProblems(g.town, `${at}.town`));
  return out;
}

// The problems with a family file (name: its path, for the messages).
export function familyProblems(fam, name) {
  const out = [];
  if (!isObj(fam)) return [`${name}: the file is missing or unreadable`];
  if (typeof fam.id !== 'string' || fam.id === '') out.push(`${name}: id is missing`);
  const sets = fam.sets;
  if (!Array.isArray(sets) || sets.length === 0) return [...out, `${name}: sets should be a list of colour sets`];
  const formula = fam.light;
  if (formula !== undefined && !LIGHT_FORMULAS.includes(formula)) out.push(`${name}: light ${JSON.stringify(formula)} is not a formula the windscreen knows (${LIGHT_FORMULAS.join(', ')}); leave it out to give each set its own light`);
  if (FORMULA_SETS[formula] && sets.length !== FORMULA_SETS[formula]) out.push(`${name}: the ${formula} light is written for ${FORMULA_SETS[formula]} colour sets, not ${sets.length}`);
  // The sun's height to the light, for tools/make-light.mjs's draft (sunScale: [[degrees above the
  // horizon as seen from the aircraft, where between the colour sets], ...], the degrees going up).
  if (fam.sunScale !== undefined) {
    const sc = fam.sunScale;
    if (!Array.isArray(sc) || sc.length < 2 || !sc.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) out.push(`${name}: sunScale should be a list of at least two [sun's degrees, where between the colour sets] points`);
    else sc.forEach(([deg, at], i) => {
      if (!inRange(deg, -90, 90)) out.push(`${name}: sunScale[${i}]: the sun's degrees should be from -90 to 90`);
      if (!inRange(at, 0, sets.length - 1)) out.push(`${name}: sunScale[${i}]: ${at} is outside the colour sets (0 to ${sets.length - 1})`);
      if (i > 0 && !(deg > sc[i - 1][0])) out.push(`${name}: sunScale[${i}]: the sun's degrees should go up`);
    });
  }
  const auroraShape = fam.shapes !== null && typeof fam.shapes === 'object' && fam.shapes.aurora !== undefined;
  const setKeys = [...COLOUR_KEYS, ...familyColourKeys(fam)];
  const ids = new Set();
  sets.forEach((set, i) => {
    const at = `${name}: sets[${i}]${set?.id ? ` (${set.id})` : ''}`;
    if (!isObj(set)) { out.push(`${at} is not a colour set`); return; }
    if (typeof set.id !== 'string' || set.id === '') out.push(`${at}: id is missing`);
    else if (ids.has(set.id)) out.push(`${at}: id is there twice`);
    ids.add(set.id);
    for (const k of setKeys) if (!HEX.test(set.colours?.[k] ?? '')) out.push(`${at}: colours.${k} should be a colour like #1A2B3C`);
    for (const k of Object.keys(set.colours ?? {})) if (!setKeys.includes(k)) out.push(`${at}: colours.${k} is not a colour the windscreen knows (for this family's shapes)`);
    if (formula === undefined) {
      const l = set.light;
      if (!isObj(l)) { out.push(`${at}: light is missing (each set needs its own without a formula)`); return; }
      for (const k of LIGHT_KEYS) {
        const [lo, hi] = k === 'sunElevation' ? [-100, 200] : [0, 1];
        if (!inRange(l[k], lo, hi)) out.push(`${at}: light.${k} should be a number from ${lo} to ${hi}`);
      }
      for (const k of OPTIONAL_LIGHT_KEYS) if (l[k] !== undefined && !inRange(l[k], 0, 1)) out.push(`${at}: light.${k} should be a number from 0 to 1`);
      for (const k of Object.keys(l)) if (![...LIGHT_KEYS, ...OPTIONAL_LIGHT_KEYS, 'word'].includes(k)) out.push(`${at}: light.${k} is not a light the windscreen knows`);
      if (typeof l.word !== 'string' || l.word.trim() === '') out.push(`${at}: light.word is missing`);
      if (isNum(l.aurora) && l.aurora > 0 && !auroraShape) out.push(`${at}: light.aurora is ${l.aurora}, but the family has no aurora (shapes.aurora) to show`);
      if (isNum(l.moon) && l.moon > 0 && fam.shapes?.moon === undefined) out.push(`${at}: light.moon is ${l.moon}, but the family has no moon (shapes.moon) to show`);
      if (isNum(l.auroraPhoto) && l.auroraPhoto > 0 && !(auroraShape && isObj(fam.shapes.aurora) && fam.shapes.aurora.photo !== undefined)) out.push(`${at}: light.auroraPhoto is ${l.auroraPhoto}, but the family's aurora has no photo colours (shapes.aurora.photo)`);
      if (isNum(l.neon) && l.neon > 0 && fam.shapes?.towers === undefined) out.push(`${at}: light.neon is ${l.neon}, but the family has no towers (shapes.towers) to light`);
    }
  });
  if (fam.words !== undefined) {
    if (!isObj(fam.words)) out.push(`${name}: words should map moments (${WORD_MOMENTS.join(', ')}) to words`);
    else for (const [k, w] of Object.entries(fam.words)) {
      if (!WORD_MOMENTS.includes(k)) out.push(`${name}: words.${k} is not a moment the windscreen knows (${WORD_MOMENTS.join(', ')})`);
      if (typeof w !== 'string' || w.trim() === '') out.push(`${name}: words.${k} should be a word`);
    }
  }
  for (const k of FIXED_KEYS) if (!HEX.test(fam.colours?.[k] ?? '')) out.push(`${name}: colours.${k} should be a colour like #1A2B3C`);
  for (const [k, v] of Object.entries(fam.deepSky ?? {})) {
    if (!COLOUR_KEYS.includes(k)) out.push(`${name}: deepSky.${k} is not a colour key`);
    if (!Array.isArray(v) || !HEX.test(v[0] ?? '') || !inRange(v[1], 0, 1)) out.push(`${name}: deepSky.${k} should be [a colour like #1A2B3C, how far from 0 to 1]`);
  }
  if (fam.cockpit !== undefined) {
    if (!isObj(fam.cockpit)) out.push(`${name}: cockpit should name the cockpit's colours (${COCKPIT_KEYS.join(', ')})`);
    else for (const [k, v] of Object.entries(fam.cockpit)) {
      if (!COCKPIT_KEYS.includes(k)) out.push(`${name}: cockpit.${k} is not a colour the cockpit knows (${COCKPIT_KEYS.join(', ')})`);
      else if (!HEX.test(v ?? '')) out.push(`${name}: cockpit.${k} should be a colour like #1A2B3C`);
    }
  }
  const shapes = fam.shapes;
  if (!isObj(shapes)) return [...out, `${name}: shapes is missing`];
  for (const k of Object.keys(shapes)) if (!SHAPES.includes(k)) out.push(`${name}: shapes.${k} is not a shape the windscreen knows (${SHAPES.join(', ')})`);
  out.push(...shapeProblems('ground', shapes.ground, `${name}: shapes.ground`));
  for (const k of ['aurora', 'towers', 'ocean', 'moon', 'forest']) if (shapes[k] !== undefined) out.push(...shapeProblems(k, shapes[k], `${name}: shapes.${k}`));
  return out;
}
// A change of family on the way (joinFamilies): change: { "family": <the second family's id>, "about"? },
// both families giving each set its own light (no formula: the clock goes from the one's sets into the
// other's), neither with towers, an ocean or a moon (the windscreen draws one family's of each).
function changeProblems(s, name) {
  if (s.change === undefined) return [];
  const out = [];
  if (!isObj(s.change) || typeof s.change.family !== 'string' || s.change.family === '') return [`${name}: change should be { "family": <the family it changes to> }`];
  for (const k of Object.keys(s.change)) if (k !== 'family' && k !== 'about') out.push(`${name}: change.${k} is not a setting of a change (family, about)`);
  const two = [s.family, s.changeFamily];
  if (!isObj(s.changeFamily)) return [...out, `${name}: change.family ${s.change.family}: there is no family file ${familyPath(s.change.family)}`];
  if (isObj(s.family) && s.family.id === s.changeFamily.id) out.push(`${name}: change.family is the family it already has (${s.family.id})`);
  for (const f of two) {
    if (!isObj(f)) continue;
    if (f.light !== undefined) out.push(`${name}: change: ${f.id} has a light formula (${f.light}); a change needs each set's own light`);
    for (const k of ['towers', 'ocean', 'moon']) if (isObj(f.shapes) && f.shapes[k] !== undefined) out.push(`${name}: change: ${f.id} has ${k}, which a change of family can't carry`);
    // (Each end draws its family's ground in rows of fields or patches: a city's or the islands' is drawn
    // round its own family's other layers.)
    const kind = isObj(f.shapes) && isObj(f.shapes.ground) ? f.shapes.ground.kind : undefined;
    if (kind !== undefined && kind !== 'fields' && kind !== 'patches') out.push(`${name}: change: ${f.id}'s ground is ${kind}; a change of family draws fields or patches at each end`);
  }
  return out;
}

// The tower kinds the windscreen draws (src/windscreen-art.js towersPaths): a flat top, setbacks
// ('stepped'), a crown and a mast with its obstacle light ('spire'), a flat top with two masts ('twin').
export const TOWER_KINDS = Object.freeze(['flat', 'stepped', 'spire', 'twin']);
// A band of the landmark's towers made at random (towerBlocks): seed, x from and to (px, at full size),
// the lowest and highest tower (px; the tallest in the middle), the windows' scale and lit share.
const BAND = [['seed', 0, 1e6], ['from', -400, 2000], ['to', -400, 2000], ['low', 2, 300], ['high', 2, 300]];
function towersProblems(t, at) {
  const out = [];
  if (!isObj(t)) return [`${at} should be the towers' settings`];
  for (const [k, lo, hi] of [['pitchX', 2, 20], ['pitchY', 2, 20], ['windowW', 0.5, 10], ['windowH', 0.5, 10], ['lit', 0, 1], ['cool', 0, 1], ['signs', 0, 1]]) {
    if (!inRange(t[k], lo, hi)) out.push(`${at}.${k} should be a number from ${lo} to ${hi}`);
  }
  if (isNum(t.windowW) && isNum(t.pitchX) && t.windowW >= t.pitchX) out.push(`${at}.windowW should be less than pitchX (windows apart)`);
  if (isNum(t.windowH) && isNum(t.pitchY) && t.windowH >= t.pitchY) out.push(`${at}.windowH should be less than pitchY (windows apart)`);
  const tw = t.twinkle;
  if (!isObj(tw) || !inRange(tw.share, 0, 0.5) || !inRange(tw.period, 10, 600) || !inRange(tw.fadeS, 0.5, 60)) out.push(`${at}.twinkle should be { share 0 to 0.5, period 10 to 600 s, fadeS 0.5 to 60 s }`);
  else {
    if (tw.fadeS * 2 > (tw.period * 2) / 3) out.push(`${at}.twinkle: fadeS should be at most a third of the period (each pattern fades in and out within its two thirds on)`);
    if (twinkleMaxStep(tw) > TWINKLE_MAX_STEP + 1e-12) out.push(`${at}.twinkle: a window can change by ${twinkleMaxStep(tw).toFixed(3)} a second, more than ${TWINKLE_MAX_STEP} (a flash): a longer fadeS`);
  }
  const b = t.beacons;
  if (!isObj(b) || !inRange(b.low, 0, 1) || !inRange(b.period, 2, 120)) out.push(`${at}.beacons should be { low 0 to 1, period 2 to 120 s }`);
  else if (beaconMaxStep(b) > TWINKLE_MAX_STEP + 1e-12) out.push(`${at}.beacons: they can change by ${beaconMaxStep(b).toFixed(3)} a second, more than ${TWINKLE_MAX_STEP} (a flash): a longer period or a higher low`);
  if (!isObj(t.landmarks) || Object.keys(t.landmarks).length === 0) return [...out, `${at}.landmarks should map each place's id to its skyline`];
  for (const [id, l] of Object.entries(t.landmarks)) {
    const lm = `${at}.landmarks.${id}`;
    if (!isObj(l)) { out.push(`${lm} should be a skyline`); continue; }
    for (const depth of ['far', 'near']) {
      const band = l[depth];
      if (!isObj(band)) { out.push(`${lm}.${depth} should be a band of towers { ${BAND.map(([k]) => k).join(', ')} }`); continue; }
      for (const [k, lo, hi] of BAND) if (!inRange(band[k], lo, hi)) out.push(`${lm}.${depth}.${k} should be a number from ${lo} to ${hi}`);
      if (isNum(band.from) && isNum(band.to) && band.to <= band.from) out.push(`${lm}.${depth}: to should be right of from`);
      if (isNum(band.low) && isNum(band.high) && band.high < band.low) out.push(`${lm}.${depth}: high should be at least low`);
      if (band.scale !== undefined && !inRange(band.scale, 0.3, 2)) out.push(`${lm}.${depth}.scale should be a number from 0.3 to 2`);
      if (band.lit !== undefined && !inRange(band.lit, 0, 1)) out.push(`${lm}.${depth}.lit should be a number from 0 to 1`);
    }
    if (!Array.isArray(l.towers)) out.push(`${lm}.towers should be a list of [x, width, height, kind]`);
    else l.towers.forEach((tw2, i) => {
      if (!Array.isArray(tw2) || !inRange(tw2[0], -400, 2000) || !inRange(tw2[1], 4, 120) || !inRange(tw2[2], 4, 300) || !TOWER_KINDS.includes(tw2[3])) {
        out.push(`${lm}.towers[${i}] should be [x, width 4 to 120, height 4 to 300, one of ${TOWER_KINDS.join(', ')}]`);
      }
    });
    if (l.river !== undefined && (!Array.isArray(l.river) || l.river.length !== 2 || !inRange(l.river[0], -30, 30) || !inRange(l.river[1], 0.05, 10))) {
      out.push(`${lm}.river should be [where, lateral lines -30 to 30 (0 straight ahead), its half width 0.05 to 10]`);
    }
  }
  return out;
}
function auroraProblems(a, at) {
  const out = [];
  if (!isObj(a)) return [`${at} should be the aurora's settings`];
  if (!Array.isArray(a.bands) || a.bands.length === 0) out.push(`${at}.bands should be a list of [height 0 to 1, colour, opacity 0 to 1]`);
  else a.bands.forEach((b, i) => { if (!Array.isArray(b) || !inRange(b[0], 0, 1) || !HEX.test(b[1] ?? '') || !inRange(b[2], 0, 1)) out.push(`${at}.bands[${i}] should be [height 0 to 1, colour, opacity 0 to 1]`); });
  if (!isObj(a.rays) || !HEX.test(a.rays.colour ?? '') || !inRange(a.rays.opacity, 0, 1)) out.push(`${at}.rays should be { colour, opacity 0 to 1 }`);
  // Its photo colours (optional): each band's [colour, opacity] and the rays', the same shapes in a
  // long-exposure photograph's colours; a set's light.auroraPhoto says how far they are drawn.
  if (a.photo !== undefined) {
    const p = a.photo;
    const pair = (v) => Array.isArray(v) && v.length === 2 && HEX.test(v[0] ?? '') && inRange(v[1], 0, 1);
    if (!isObj(p)) out.push(`${at}.photo should be { bands: [[colour, opacity], ...], rays: { colour, opacity } }`);
    else {
      if (!Array.isArray(p.bands) || p.bands.length !== (Array.isArray(a.bands) ? a.bands.length : -1) || !p.bands.every(pair)) out.push(`${at}.photo.bands should be one [colour, opacity 0 to 1] for each of the aurora's bands`);
      if (!isObj(p.rays) || !HEX.test(p.rays.colour ?? '') || !inRange(p.rays.opacity, 0, 1)) out.push(`${at}.photo.rays should be { colour, opacity 0 to 1 }`);
      for (const k of Object.keys(p)) if (!['bands', 'rays'].includes(k)) out.push(`${at}.photo.${k} is not a photo colour the windscreen knows (bands, rays)`);
    }
  }
  if (!Array.isArray(a.ribbons) || a.ribbons.length === 0) return [...out, `${at}.ribbons should be a list of ribbons`];
  a.ribbons.forEach((r, i) => {
    const rib = `${at}.ribbons[${i}]`;
    if (!isObj(r)) { out.push(`${rib} is not a ribbon`); return; }
    for (const [k, lo, hi] of [['y', -200, 500], ['x0', -2000, 4000], ['x1', -2000, 4000], ['strength', 0, 1], ['seed', 0, 1e6],
      ['drift', 0, 20], ['travel', 50, 4000], ['phase', 0, 1], ['breathe', 0, 0.3], ['breatheS', 10, 600], ['glow', 0, 0.5], ['glowS', 10, 600]]) {
      if (!inRange(r[k], lo, hi)) out.push(`${rib}.${k} should be a number from ${lo} to ${hi}`);
    }
    if (isNum(r.x0) && isNum(r.x1) && r.x1 <= r.x0) out.push(`${rib}: x1 should be right of x0`);
    const step = ['strength', 'drift', 'travel', 'glow', 'glowS'].every((k) => isNum(r[k])) && r.travel > 0 && r.glowS > 0 ? ribbonMaxStep(r) : null;
    if (step !== null && step > AURORA_MAX_STEP + 1e-12) out.push(`${rib}: its opacity can change by ${step.toFixed(3)} a second, more than ${AURORA_MAX_STEP} (a flash): slower drift, more travel, less glow or a longer glowS`);
    if (!Array.isArray(r.waves) || !r.waves.every((w) => Array.isArray(w) && w.length === 3 && w.every(isNum) && w[1] > 0)) out.push(`${rib}.waves should be [[amplitude, wavelength above 0, phase], ...]`);
    if (!Array.isArray(r.tall) || r.tall.length !== 3 || !r.tall.every(isNum) || r.tall[2] <= 0) out.push(`${rib}.tall should be [height, how much it varies, over what length above 0]`);
  });
  return out;
}

// The problems with a flight's scenery file (as loadFlight gives it: { ...file, family }); name:
// its path. sets: how many colour sets its family has (to check the light stays within them).
export function sceneryProblems(s, name) {
  if (!isObj(s)) return [`${name}: the file is missing or unreadable`];
  const out = [];
  if (typeof s.family !== 'string' && !isObj(s.family)) out.push(`${name}: family (the look it draws with, scene1/scenery/<family>.json) is missing`);
  const fam = isObj(s.family) ? s.family : null;
  // (A change of family on the way: the second's sets after the first's, joinFamilies.)
  const second = isObj(s.changeFamily) ? s.changeFamily : null;
  const top = fam && Array.isArray(fam.sets) ? fam.sets.length - 1 + (second && Array.isArray(second.sets) ? second.sets.length : 0) : Infinity;
  out.push(...changeProblems(s, name));
  const light = s.light;
  const entry = (v, at) => {
    if (!Array.isArray(v) || v.length < 3 || v.length > 4 || !v.every(isNum)) return out.push(`${at} should be [from, to, seconds] or [from, to, seconds, hold]`);
    if (!(inRange(v[0], 0, top) && inRange(v[1], 0, top))) out.push(`${at}: from and to should be within the family's colour sets (0 to ${top})`);
    if (!(v[2] > 0 && v[2] <= 36000)) out.push(`${at}: the seconds should be above 0`);
    if (v.length === 4 && !inRange(v[3], 0, 36000)) out.push(`${at}: the hold should be 0 or more seconds`);
    return null;
  };
  if (isObj(light) && light.clock !== undefined) out.push(...clockProblems(light.clock, `${name}: light.clock`, top));
  // (The sun on its real side: sun "real", its bearing by the minute with the light's clock, and a family
  // whose sunScale turns the light back into the sun's height.)
  if (s.sun !== undefined && s.sun !== 'real') out.push(`${name}: sun should be "real" (the sun at its real bearing) or left out (where it always was)`);
  if (s.sun === 'real') {
    if (!isObj(light) || light.clock === undefined) out.push(`${name}: sun "real" needs the light by the minute (light.clock)`);
    if (!isObj(light) || light.sunBearing === undefined) out.push(`${name}: sun "real" needs its bearing by the minute (light.sunBearing: node tools/make-light.mjs <folder> --write)`);
    if (fam && !Array.isArray(fam.sunScale)) out.push(`${name}: sun "real" needs a family with a sunScale (its height is the light's)`);
  }
  if (isObj(light) && light.sunBearing !== undefined) {
    if (s.sun !== 'real') out.push(`${name}: light.sunBearing is drawn only with sun "real"`);
    out.push(...bearingProblems(light.sunBearing, `${name}: light.sunBearing`));
  }
  // (The sun's own height: with the author's light (light.bends) the light no longer says how high the sun is.)
  if (s.sun === 'real' && isObj(light) && Array.isArray(light.bends) && light.bends.length && light.sunHeight === undefined) {
    out.push(`${name}: sun "real" with the author's light (light.bends) needs the sun's height by the minute (light.sunHeight: node tools/make-light.mjs <folder> --write)`);
  }
  // (Nor with a family whose light goes up as the sun goes down: src/light-clock.js scaleReadsBack. An eclipse
  // carries the sun's height in its own list, eclipse.sunHeight, src/eclipse.js.)
  else if (s.sun === 'real' && s.eclipse?.sunHeight === undefined && isObj(light) && light.sunHeight === undefined && Array.isArray(fam?.sunScale) && !scaleReadsBack(fam.sunScale)) {
    out.push(`${name}: sun "real" with a family whose light goes up as the sun goes down (its sunScale) needs the sun's height by the minute (light.sunHeight: node tools/make-light.mjs <folder> --write)`);
  }
  // (The minute the author's light sets the sun, light.sunsetAt: the sun's height drafted to meet the sea's horizon
  // then, tools/make-light.mjs; only with that height.)
  if (isObj(light) && light.sunsetAt !== undefined) {
    if (light.sunHeight === undefined) out.push(`${name}: light.sunsetAt is used only with light.sunHeight (the sun's own height by the minute)`);
    if (!(Number.isFinite(light.sunsetAt) && light.sunsetAt > 0)) out.push(`${name}: light.sunsetAt should be the minute the light sets the sun, more than 0, not ${JSON.stringify(light.sunsetAt)}`);
  }
  if (isObj(light) && light.sunHeight !== undefined) {
    if (s.sun !== 'real') out.push(`${name}: light.sunHeight is drawn only with sun "real"`);
    out.push(...heightProblems(light.sunHeight, `${name}: light.sunHeight`));
  }
  if (isObj(light) && light.valleySky !== undefined) {
    const v = light.valleySky;
    if (!s.valley) out.push(`${name}: light.valleySky (the sky warming to the valley's) needs a valley`);
    if (!(Array.isArray(v) && v.length === 2 && v.every((x) => inRange(x, 0, top)) && v[0] < v[1])) out.push(`${name}: light.valleySky should be [from, to], two places between the colour sets, the first the lower`);
  }
  if (!isObj(light) || (!isObj(light.phases) && light.clock === undefined)) out.push(`${name}: light.phases (the light through the flight, by phase) or light.clock (by the minute) is missing`);
  else if (isObj(light.phases)) {
    for (const p of PHASES) if (!Object.hasOwn(light.phases, p)) out.push(`${name}: light.phases has no ${p} (every phase of src/phases.js needs its light)`);
    for (const [p, v] of Object.entries(light.phases)) {
      if (!PHASES.includes(p)) out.push(`${name}: light.phases.${p} is not a phase (src/phases.js)`);
      else entry(v, `${name}: light.phases.${p}`);
    }
    if (light.pushReleased !== undefined) entry(light.pushReleased, `${name}: light.pushReleased`);
    if (light.afterRotation !== undefined && !inRange(light.afterRotation, 0, top)) out.push(`${name}: light.afterRotation should be a number from 0 to ${top}`);
  }
  // The everyday sky's details: the shared file's values, with the family's and this file's own on top.
  out.push(...skyDetailsProblems(s.skyDetails ?? null, 'sky-details.json', [[fam?.details, `${name}'s family details`], [s.details, `${name}: details`]]));
  // (The shared moon, held to the family moon's own rules: src/islands.js moonProblems.)
  if (isObj(s.skyDetails)) {
    const moon = resolveDetails(s.skyDetails, isObj(fam?.details) ? fam.details : null, isObj(s.details) ? s.details : null).moon;
    if (moon) out.push(...moonProblems(moon, 'sky-details.json: moon'));
  }
  // The tableaux (src/tableaux.js): the shared file's values, with the family's and this file's own on top.
  out.push(...tableauxProblems(s.sharedTableaux ?? null, 'tableaux.json', [[fam?.tableaux, `${name}'s family tableaux`], [s.tableaux, `${name}: tableaux`]]));
  if (s.headings !== undefined) {
    if (!isObj(s.headings)) out.push(`${name}: headings should map phases to headings`);
    else for (const [p, h] of Object.entries(s.headings)) {
      if (!PHASES.includes(p)) out.push(`${name}: headings.${p} is not a phase (src/phases.js)`);
      if (!inRange(h, 0, 360)) out.push(`${name}: headings.${p} should be a heading from 0 to 360`);
    }
  }
  const clouds = s.clouds;
  if (!isObj(clouds)) out.push(`${name}: clouds (the departure's and the arrival's cloud layers) is missing`);
  else for (const side of ['departure', 'arrival']) {
    const c = clouds[side];
    if (!isObj(c)) { out.push(`${name}: clouds.${side} is missing`); continue; }
    if (!inRange(c.base, 1000, 30000)) out.push(`${name}: clouds.${side}.base should be from 1,000 to 30,000 ft`);
    if (!inRange(c.tops, 1000, 30000)) out.push(`${name}: clouds.${side}.tops should be from 1,000 to 30,000 ft`);
    if (isNum(c.base) && isNum(c.tops) && c.tops <= c.base) out.push(`${name}: clouds.${side}.tops should be above its base`);
    if (c.ceiling !== undefined && typeof c.ceiling !== 'boolean') out.push(`${name}: clouds.${side}.ceiling should be true or false`);
  }
  if (s.alps !== undefined && typeof s.alps !== 'boolean') out.push(`${name}: alps should be true or false`);
  if (s.alpsBeside !== undefined && typeof s.alpsBeside !== 'boolean') out.push(`${name}: alpsBeside should be true or false`);
  if (s.said !== undefined) {
    if (!isObj(s.said)) out.push(`${name}: said should map ${SAID_KEYS.join(' and ')} to words`);
    else for (const [k, w] of Object.entries(s.said)) {
      if (k === 'about') continue;
      if (!SAID_KEYS.includes(k)) out.push(`${name}: said.${k} is not one of ${SAID_KEYS.join(', ')}`);
      else if (!(typeof w === 'string' && w.trim())) out.push(`${name}: said.${k} should be words ("the hills of Provence")`);
    }
  }
  if (isObj(clouds) && clouds.clear !== undefined) {
    if (typeof clouds.clear !== 'boolean') out.push(`${name}: clouds.clear should be true or false`);
  }
  if (isObj(clouds) && isObj(clouds.departure) && clouds.departure.overcast !== undefined && typeof clouds.departure.overcast !== 'boolean') out.push(`${name}: clouds.departure.overcast should be true or false`);
  if (s.aurora !== undefined) {
    if (!isObj(s.aurora) || !inRange(s.aurora.bearing, 0, 360)) out.push(`${name}: aurora should be { bearing: a heading from 0 to 360 } (where it stands in the sky)`);
    else if (!(isObj(fam?.shapes) && fam.shapes.aurora) && !(isObj(second?.shapes) && second.shapes.aurora)) out.push(`${name}: aurora has a bearing, but the family has no aurora (shapes.aurora)`);
  }
  if (s.peaks !== undefined) {
    if (!Array.isArray(s.peaks)) out.push(`${name}: peaks should be a list of peaks (a snow-capped cone each)`);
    else if (s.peaks.length > 1) out.push(`${name}: peaks has ${s.peaks.length}: the windscreen draws one peak a flight (the first)`);
    else s.peaks.forEach((l, i) => {
      const at = `${name}: peaks[${i}]${l?.name ? ` (${l.name})` : ''}`;
      if (!isObj(l)) { out.push(`${at} is not a peak`); return; }
      if (typeof l.name !== 'string' || l.name.trim() === '') out.push(`${at}: name is missing`);
      for (const [k, lo, hi] of [['bearing', 0, 360], ['km', 1, 400], ['heightM', 10, 9000], ['widthKm', 0.1, 100], ['snowLine', 0, 1], ['rise', 1, 20]]) {
        if (!inRange(l[k], lo, hi)) out.push(`${at}: ${k} should be a number from ${lo} to ${hi}`);
      }
      // (Its art: a snow-capped cone, or a wooded hill; where it stands: on the horizon, or on the
      // arrival's ground near the final, src/windscreen.js groundPeak.)
      if (l.kind !== undefined && !['cone', 'hill'].includes(l.kind)) out.push(`${at}: kind should be cone or hill`);
      if (l.stand !== undefined && !['horizon', 'ground'].includes(l.stand)) out.push(`${at}: stand should be horizon or ground`);
    });
  }
  out.push(...icefjordProblems(s.icefjord, `${name}: icefjord`));
  if (s.eclipse !== undefined) out.push(...eclipseProblems(s.eclipse, `${name}: eclipse`));
  out.push(...valleyProblems(s.valley, `${name}: valley`));
  out.push(...arrivalMapProblems(s.arrivalMap, `${name}: arrivalMap`));
  out.push(...watersProblems(s.waters, `${name}: waters`));
  out.push(...townsProblems(s.towns, `${name}: towns`));
  out.push(...boatsProblems(s.boats, `${name}: boats`));
  if (s.boats !== undefined && !hasSea(s.below)) out.push(`${name}: boats are drawn on the sea far below, and its below names no sea`);
  // (A family with its own ocean, the islands', draws no far ground: nothing would draw them.)
  if (s.boats !== undefined && (fam?.shapes?.ocean !== undefined || second?.shapes?.ocean !== undefined)) out.push(`${name}: boats are drawn on the sea far below, and its family has its own ocean (no far ground)`);
  out.push(...hillsProblems(s.hills, `${name}: hills`));
  out.push(...cityProblems(s.city, `${name}: city`));
  // (New York → Bermuda's: the cumulus in rows, the sea's colour, the city of lights round the departure.)
  out.push(...cumulusProblems(s.cumulus, `${name}: cumulus`));
  if (s.cumulus !== undefined && !(isObj(s.clouds) && s.clouds.clear === true)) out.push(`${name}: cumulus are drawn under a clear sky only (clouds.clear)`);
  out.push(...seaProblems(s.sea, `${name}: sea`));
  // (Its city as an arrival's, and its ridge of towers: where they stand, how many degrees brought forward.)
  if (isObj(s.departureCity)) {
    const { ridge, ...city } = s.departureCity;
    out.push(...cityProblems(city, `${name}: departureCity`));
    if (ridge !== undefined && !(isObj(ridge) && Array.isArray(ridge.centre) && ridge.centre.length === 2 && ridge.centre.every(isNum) && inRange(ridge.forward ?? 0, 0, 60))) {
      out.push(`${name}: departureCity.ridge should be { centre: [lat, lon], forward: degrees towards the nose, 0 to 60 }`);
    }
  } else out.push(...cityProblems(s.departureCity, `${name}: departureCity`));
  out.push(...arrivalMapProblems(s.departureMap, `${name}: departureMap`));
  if (s.departureCity !== undefined && !isObj(s.departureMap)) out.push(`${name}: departureCity needs the departure's map (departureMap): its lamps keep off the water`);
  out.push(...departureIslandProblems(s.departureIsland, `${name}: departureIsland`));
  if (s.departureIsland !== undefined && fam?.shapes?.ocean === undefined) out.push(`${name}: departureIsland is drawn on its family's open ocean, and its family has none (shapes.ocean)`);
  if (s.departureIsland !== undefined && s.departureCity !== undefined) out.push(`${name}: departureIsland and departureCity both draw the ground under the climb: name one`);
  // (The city's lamps keep off the arrival map's water: a city needs one.)
  if (s.city !== undefined && !isObj(s.arrivalMap)) out.push(`${name}: city needs the arrival's map (arrivalMap): its lamps keep off the water`);
  // (The waters are drawn with the forests far below - a family with shapes.forest, while a forest kind lies
  // below - or else with France's woods, a below that names them (src/far-woods.js); a family with its own
  // ocean draws no far ground at all.)
  if (s.waters !== undefined) {
    const forestFamily = isObj(fam?.shapes?.forest) || isObj(second?.shapes?.forest);
    const ocean = fam?.shapes?.ocean !== undefined || second?.shapes?.ocean !== undefined;
    const below = Array.isArray(s.below) ? s.below : [];
    const drawn = !ocean && (forestFamily ? below.some((b) => FOREST_KINDS.includes(b?.kind)) : hasWoods(below));
    if (!drawn) out.push(`${name}: waters are drawn with the forests far below or the woods, and nothing here draws them (${ocean ? 'its family has its own ocean' : forestFamily ? 'a forest family, but no forest kind below' : 'no forest family, and no woods below'})`);
  }
  out.push(...belowProblems(s.below, `${name}: below`));
  // (A forest below needs a family that draws one: shapes.forest, the first's or the second's.)
  if (Array.isArray(s.below) && s.below.some((b) => FOREST_KINDS.includes(b?.kind)) && !(isObj(fam?.shapes?.forest) || isObj(second?.shapes?.forest))) {
    out.push(`${name}: below names a forest (${FOREST_KINDS.join(', ')}), but no family of it has one (shapes.forest)`);
  }
  // (Under clouds.clear the weather's journey has nothing to draw: the clear sky wins, as the islands'
  // preview of Nice–Orly's file has it.)
  out.push(...weatherProblems(s.weather, `${name}: weather`));
  if (s.landmark !== undefined) {
    const known = isObj(fam?.shapes?.towers?.landmarks) ? Object.keys(fam.shapes.towers.landmarks) : [];
    if (typeof s.landmark !== 'string' || !known.includes(s.landmark)) out.push(`${name}: landmark ${JSON.stringify(s.landmark)} is not one of its family's landmarks (shapes.towers.landmarks: ${known.join(', ') || 'none'})`);
  }
  // What this scenery file changes in its family's shapes (shapesOf): a shape the family has, and the
  // shape as changed must still keep that shape's own rules.
  if (s.shapes !== undefined) {
    if (!isObj(s.shapes)) out.push(`${name}: shapes should be an object of its family's shapes to change`);
    else {
      for (const k of Object.keys(s.shapes)) {
        if (!SHAPES.includes(k)) out.push(`${name}: shapes.${k} is not a shape the windscreen knows (${SHAPES.join(', ')})`);
        else if (!isObj(s.shapes[k])) out.push(`${name}: shapes.${k} should be an object of the settings it changes`);
        else if (!isObj(fam?.shapes?.[k])) out.push(`${name}: shapes.${k}: its family has no ${k} to change`);
      }
      // (The shape as the windscreen will draw it keeps that shape's whole rules, the family's own:
      // a change may not leave a ground without its colours, a moon outside its limits, and so on.)
      const merged = shapesOf(fam, s.shapes);
      for (const k of SHAPES) if (isObj(s.shapes[k]) && isObj(fam?.shapes?.[k])) out.push(...shapeProblems(k, merged[k], `${name}: shapes.${k}`));
    }
  }
  return out;
}
