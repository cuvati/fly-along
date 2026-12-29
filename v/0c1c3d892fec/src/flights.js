// The flights the game can fly, and which one this visit plays (the ice-and-aurora stage C: a plain
// choice on the start page until the real menu comes). The list is data, scene1/flights.json (the
// catalogue: each flight's id, folder, start page words, region, airports, minutes gate to gate and by its
// other ways in, helping and with the crew flying, and hops), read here as a JSON module so the page and Node see
// the same list with no build step. Each
// flight is a folder under scene1/: Nice–Orly is scene1/ itself, the others scene1/flights/<id>/, with
// their own flight.json and the files it names (jumps, scenery, moments); everything else (the
// airport kits, the aircraft, the screenplay's shared files, the scenery families, the cast, the
// mix...) is scene1/'s, as tools/lib/jumps.mjs folderReader reads them in Node.
import catalogue from '../scene1/flights.json' with { type: 'json' };
import { SIDES } from './map-chart.js';
import { BUILD_FLAGS, trialFlightIds } from './build-flags.js';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ICAO = /^[A-Z]{4}$/;
const text = (v) => typeof v === 'string' && v.trim() !== '';
const known = (o, k) => o && typeof o === 'object' && Object.hasOwn(o, k);

// A special flight's card (its `special.card`): at most this many characters, so it stays a few lines on its ticket.
export const SPECIAL_CARD_MAX = 140;
// Whether a flight is a special day of another (its `special`: its ticket shows once that one is flown, src/map-list.js).
export { isSpecial } from './map-list.js';

// What is wrong with a catalogue (scene1/flights.json's shape), in plain words; [] when it holds
// together. The files each entry names are checked by catalogueFileProblems.
export function catalogueProblems(cat) {
  if (!cat || typeof cat !== 'object' || !Array.isArray(cat.flights)) return ['flights.json: no "flights" list'];
  const problems = [];
  const ids = new Set();
  cat.flights.forEach((f, i) => {
    const at = `flights.json, flight ${i + 1}${f && typeof f.id === 'string' ? ` (${f.id})` : ''}`;
    if (!f || typeof f !== 'object') { problems.push(`${at}: not an entry`); return; }
    if (typeof f.id !== 'string' || !ID.test(f.id)) problems.push(`${at}: id should be lower-case words joined by dashes, like "nice-orly"`);
    else if (ids.has(f.id)) problems.push(`${at}: the id "${f.id}" is used twice`);
    else ids.add(f.id);
    if (typeof f.folder !== 'string' || (f.folder !== '' && !/^flights\/[a-z0-9-]+\/$/.test(f.folder))) problems.push(`${at}: folder should be "" (scene1/ itself) or "flights/<name>/"`);
    for (const k of ['label', 'title']) if (!text(f[k])) problems.push(`${at}: no ${k}`);
    if (!known(cat.regions, f.region)) problems.push(`${at}: region "${f.region}" is not one of the regions (${Object.keys(cat.regions ?? {}).join(', ')})`);
    for (const k of ['departureAirport', 'arrivalAirport']) if (typeof f[k] !== 'string' || !ICAO.test(f[k])) problems.push(`${at}: ${k} should be an ICAO code, like "LFPO"`);
    if (!(Number.isFinite(f.minutes) && f.minutes > 0)) problems.push(`${at}: minutes (gate to gate) should be a number above 0`);
    // The two other ways in (rule 6), measured as the minutes are (node tools/measure-ways.mjs --write): each
    // shorter than the one before it, gate to gate, then join at cruise, then just the arrival.
    const w = f.ways;
    if (!w || typeof w !== 'object' || !(Number.isFinite(w.cruise) && w.cruise > 0) || !(Number.isFinite(w.arrival) && w.arrival > 0)) problems.push(`${at}: ways should be { "cruise": <minutes>, "arrival": <minutes> }, measured by node tools/measure-ways.mjs --write`);
    else if (!(w.arrival < w.cruise && (!Number.isFinite(f.minutes) || w.cruise < f.minutes))) problems.push(`${at}: ways should get shorter: gate to gate (${f.minutes}) > join at cruise (${w.cruise}) > just the arrival (${w.arrival})`);
    // The same three with "Let the crew fly" (optional: without them its tickets show the helping times), measured by
    // the same tool: both or neither, each shorter than the one before.
    if (f.crewMinutes !== undefined || f.crewWays !== undefined) {
      const c = f.crewWays;
      if (!(Number.isFinite(f.crewMinutes) && f.crewMinutes > 0) || !c || typeof c !== 'object' || !(Number.isFinite(c.cruise) && c.cruise > 0) || !(Number.isFinite(c.arrival) && c.arrival > 0)) problems.push(`${at}: crewMinutes should be a number above 0 and crewWays { "cruise": <minutes>, "arrival": <minutes> }, both measured by node tools/measure-ways.mjs --write`);
      else if (!(c.arrival < c.cruise && c.cruise < f.crewMinutes)) problems.push(`${at}: the crew's times should get shorter: gate to gate (${f.crewMinutes}) > join at cruise (${c.cruise}) > just the arrival (${c.arrival})`);
    }
    if (!Array.isArray(f.hops)) problems.push(`${at}: hops should be a list (empty when it belongs to none)`);
    else for (const h of f.hops) if (!known(cat.hops, h)) problems.push(`${at}: hop "${h}" is not one of the hops (${Object.keys(cat.hops ?? {}).join(', ')})`);
    if (f.words !== undefined && !(Array.isArray(f.words) && f.words.length && f.words.every(text))) problems.push(`${at}: words, when given, should be a list of words`);
    if (f.onMap !== undefined && typeof f.onMap !== 'boolean') problems.push(`${at}: onMap, when given, should be true or false`);
  });
  // A special flight (optional `special`: docs/2026-12-19-gusty-go-around-design.md; Remy, 8 Dec 2026: "A checkerboard
  // ticket on the map, its card saying what it holds"): a special day of an ordinary flight of the catalogue (of),
  // between the same two airports, with its few words (name) and what it holds, said plainly on its ticket (card).
  cat.flights.forEach((f, i) => {
    if (!f || typeof f !== 'object' || f.special === undefined) return;
    const at = `flights.json, flight ${i + 1}${typeof f.id === 'string' ? ` (${f.id})` : ''}`;
    const s = f.special;
    if (!s || typeof s !== 'object' || Array.isArray(s)) { problems.push(`${at}: special, when given, should be { "of": <the id of the flight it is a special day of>, "name": <its few words>, "card": <what it holds> }`); return; }
    const of = typeof s.of === 'string' ? cat.flights.find((g) => g && g.id === s.of && g !== f) : null;
    if (!of) problems.push(`${at}: special.of should be the id of another flight in the list (the ordinary flight it is a special day of)`);
    else if (of.special !== undefined) problems.push(`${at}: special.of "${s.of}" is itself a special flight; it should be an ordinary one`);
    else if (of.departureAirport !== f.departureAirport || of.arrivalAirport !== f.arrivalAirport) problems.push(`${at}: a special flight flies the same way as its flight "${s.of}" (${of.departureAirport} → ${of.arrivalAirport}), not ${f.departureAirport} → ${f.arrivalAirport}`);
    if (!text(s.name)) problems.push(`${at}: special.name should be its few words, like "A gusty day"`);
    if (!text(s.card)) problems.push(`${at}: special.card should say plainly what it holds`);
    else if (s.card.length > SPECIAL_CARD_MAX) problems.push(`${at}: special.card is ${s.card.length} characters; at most ${SPECIAL_CARD_MAX} fit on its ticket`);
    if (f.id === cat.default) problems.push(`flights.json: the default flight "${f.id}" is a special flight; a first visit plays an ordinary one`);
    if (f === cat.flights[0]) problems.push('flights.json: the first flight starts the road, so it should be an ordinary flight (no special)');
  });
  if (!ids.has(cat.default)) problems.push(`flights.json: the default flight "${cat.default}" is not in the list`);
  // A flight in the making (onMap: false) is not on the map, so it can be neither the map's first pick nor the road's
  // start (the first flight's departure).
  else if (cat.flights.find((f) => f?.id === cat.default)?.onMap === false) problems.push(`flights.json: the default flight "${cat.default}" is not on the map (onMap: false)`);
  if (cat.flights[0]?.onMap === false) problems.push('flights.json: the first flight starts the road, so it should be on the map (no onMap: false)');
  if (cat.flights.length && cat.flights.every((f) => f?.onMap === false)) problems.push('flights.json: no flight on the map');
  // The start page's map (src/map-page.js): its charts, one per part of the world, and a place for every airport a
  // flight leaves from or lands at (src/map-chart.js chartPlaces).
  const places = cat.places && typeof cat.places === 'object' ? cat.places : {};
  problems.push(...chartProblems(cat, places));
  if (places !== cat.places) problems.push('flights.json: places should be { "<ICAO>": { "name", "country" } }');
  const airports = new Set(cat.flights.flatMap((f) => [f?.departureAirport, f?.arrivalAirport]).filter((a) => typeof a === 'string' && ICAO.test(a)));
  for (const a of airports) if (!known(places, a)) problems.push(`flights.json: places has no "${a}" (a flight leaves from or lands at it, so the map shows it)`);
  for (const [a, p] of Object.entries(places)) {
    if (!ICAO.test(a)) problems.push(`flights.json: places "${a}" should be an ICAO code`);
    if (!text(p?.name) || !text(p?.country)) problems.push(`flights.json: places "${a}" should have a name and a country`);
    if (p?.label !== undefined && !SIDES.includes(p.label)) problems.push(`flights.json: places "${a}": label should be one of ${SIDES.join(', ')}`);
    // Its postcard (stage 3): the game's own windscreen still and the crop of it (node tools/make-postcards.mjs).
    const c = p?.card;
    if (!c || typeof c.still !== 'string' || !ID.test(c.still) || !Array.isArray(c.crop) || c.crop.length !== 4 || !c.crop.every((n) => Number.isInteger(n) && n >= 0) || !(c.crop[2] > 0 && c.crop[3] > 0)) {
      problems.push(`flights.json: places "${a}" should have a card { "still": "<a still of docs/2026-11-29-screenshots/, like 02-nice-takeoff-roll>", "crop": [x, y, width, height] }`);
    }
  }
  return problems;
}

// What is wrong with the map's charts (flights.json map.charts; Remy, 21 Dec 2026: "One chart per region"), in plain
// words. Each chart: an id, its title (the words over it), its land file (map/<name>.json, made by
// node tools/make-map-land.mjs), its places (ICAO codes of places), home (where you are when it is the one shown: some
// of its places) and its frame (centre [lon, lat], parallels [a, b], fit: some of its places). Every place a flight on
// the map uses is home on exactly one chart, and every flight on the map lies on a chart (both its airports on one).
export function chartProblems(cat, places = cat?.places ?? {}) {
  const charts = cat?.map?.charts;
  const shape = 'flights.json: map should be { "charts": [{ "id", "title", "land", "places", "home", "frame" }, ...] }';
  if (!Array.isArray(charts) || !charts.length) return [shape];
  const problems = [];
  const ids = new Set();
  const homes = new Map(); // place -> the charts it is home on
  const nums = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  const codes = (v) => Array.isArray(v) && v.length && v.every((a) => typeof a === 'string' && ICAO.test(a));
  charts.forEach((c, i) => {
    const at = `flights.json, map chart ${i + 1}${c && typeof c.id === 'string' ? ` (${c.id})` : ''}`;
    if (!c || typeof c !== 'object') { problems.push(`${at}: not a chart`); return; }
    if (typeof c.id !== 'string' || !ID.test(c.id)) problems.push(`${at}: id should be lower-case words joined by dashes, like "north-atlantic"`);
    else if (ids.has(c.id)) problems.push(`${at}: the id "${c.id}" is used twice`);
    else ids.add(c.id);
    if (!text(c.title)) problems.push(`${at}: no title (the words over the chart)`);
    if (typeof c.land !== 'string' || !/^map\/[a-z0-9-]+\.json$/.test(c.land)) problems.push(`${at}: land should be its land file under scene1/, like "map/land.json" (node tools/make-map-land.mjs)`);
    if (!codes(c.places)) { problems.push(`${at}: places should be a list of ICAO codes`); return; }
    for (const a of c.places) if (!known(places, a)) problems.push(`${at}: places has "${a}", which is not one of flights.json's places`);
    if (!Array.isArray(c.home) || !c.home.every((a) => c.places.includes(a))) problems.push(`${at}: home should be a list of some of its places (where you are when it is the one shown)`);
    else for (const a of c.home) homes.set(a, [...(homes.get(a) ?? []), c.id]);
    const f = c.frame;
    if (!f || !nums(f.centre, 2) || !nums(f.parallels, 2) || !(codes(f.fit) && f.fit.every((a) => c.places.includes(a)))) problems.push(`${at}: frame should be { "centre": [lon, lat], "parallels": [a, b], "fit": [some of its places] } (tools/make-map-land.mjs)`);
  });
  const onMap = cat.flights.filter((f) => f && f.onMap !== false);
  for (const a of new Set(onMap.flatMap((f) => [f.departureAirport, f.arrivalAirport]))) {
    const n = homes.get(a)?.length ?? 0;
    if (n !== 1) problems.push(`flights.json: the place "${a}" should be home on exactly one map chart (it is on ${n ? homes.get(a).join(' and ') : 'none'})`);
  }
  for (const fl of onMap) {
    if (!charts.some((c) => Array.isArray(c?.places) && c.places.includes(fl.departureAirport) && c.places.includes(fl.arrivalAirport))) problems.push(`flights.json (${fl.id}): on no map chart (no chart has both ${fl.departureAirport} and ${fl.arrivalAirport} among its places)`);
  }
  return problems;
}

// What is wrong between the catalogue and the flights' own files: each entry's folder has a
// flight.json, and its airports are the entry's. readFlightJson(folder) gives that flight.json's text,
// or null when there is none. hasFile(path under scene1/), when given: each place's postcard is there
// (cardPath; made by node tools/make-postcards.mjs).
export async function catalogueFileProblems(cat, readFlightJson, hasFile = null) {
  const problems = [];
  if (hasFile) {
    // Each map chart's land file (node tools/make-map-land.mjs).
    for (const c of cat.map?.charts ?? []) if (typeof c?.land === 'string' && !(await hasFile(c.land))) problems.push(`flights.json: map chart "${c.id}": no land file scene1/${c.land} (node tools/make-map-land.mjs)`);
    for (const [a, p] of Object.entries(cat.places ?? {})) {
      if (p?.card?.still && !(await hasFile(cardPath(p.card)))) problems.push(`flights.json: places "${a}": no postcard scene1/${cardPath(p.card)} (node tools/make-postcards.mjs)`);
    }
  }
  for (const f of cat.flights) {
    const at = `flights.json (${f.id})`;
    const raw = await readFlightJson(f.folder);
    if (raw == null) { problems.push(`${at}: no flight.json in scene1/${f.folder}`); continue; }
    let file;
    try { file = JSON.parse(raw); } catch { problems.push(`${at}: scene1/${f.folder}flight.json is not valid JSON`); continue; }
    for (const k of ['departureAirport', 'arrivalAirport']) {
      if (file[k] !== f[k]) problems.push(`${at}: ${k} is ${f[k]} here but ${file[k] ?? 'missing'} in scene1/${f.folder}flight.json`);
    }
    // Its ways in start at its cruise and top-of-descent chapters (src/progress.js WAYS_IN): without one, a ticket's
    // "join at cruise" or "just the arrival" would quietly start at the gate.
    if (f.ways) {
      const phases = Object.values(file.phases ?? {});
      for (const p of ['cruise', 'top-of-descent']) if (!phases.includes(p)) problems.push(`${at}: it has ways, but no chapter of the phase "${p}" in scene1/${f.folder}flight.json's phases for its way in to start at`);
    }
  }
  return problems;
}

// Where a place's postcard is, under scene1/ (its card: { still, crop }).
export const cardPath = (card) => `map/cards/${card.still}.jpg`;

// The catalogue the game plays from, frozen; a broken one is refused with its problems.
export function readCatalogue(cat) {
  const problems = catalogueProblems(cat);
  if (problems.length) throw new Error(`The flights catalogue (scene1/flights.json) has problems:\n${problems.join('\n')}`);
  const flights = Object.freeze(cat.flights.map((f) => Object.freeze({ ...f, hops: Object.freeze([...f.hops]), ways: Object.freeze({ ...f.ways }), ...(f.crewWays ? { crewWays: Object.freeze({ ...f.crewWays }) } : {}), ...(f.words ? { words: Object.freeze([...f.words]) } : {}), ...(f.special ? { special: Object.freeze({ ...f.special }) } : {}) })));
  const places = Object.freeze(Object.fromEntries(Object.entries(cat.places).map(([k, v]) => [k, Object.freeze({ ...v, card: Object.freeze({ ...v.card, crop: Object.freeze([...v.card.crop]) }) })])));
  const map = Object.freeze({ ...cat.map, charts: Object.freeze(cat.map.charts.map((c) => Object.freeze({ ...c, places: Object.freeze([...c.places]), home: Object.freeze([...c.home]) }))) });
  return { flights, defaultId: cat.default, places, map };
}

// The flights a build offers: all of them, or in the public browser trial only the trial's (src/build-flags.js
// TRIAL), in the catalogue's order (the road's start stays the first one's departure). The default flight is the
// catalogue's when the trial has it, else the trial's first. An id the trial names that the catalogue does not have
// is refused, so a typo can never quietly leave a flight out of the trial.
export function offeredFlights(flights, defaultId, ids = null) {
  if (!ids) return { flights, defaultId };
  const unknown = ids.filter((id) => !flights.some((f) => f.id === id));
  if (unknown.length) throw new Error(`The trial names flights the catalogue does not have: ${unknown.join(', ')}`);
  const kept = Object.freeze(flights.filter((f) => ids.includes(f.id)));
  if (!kept.length) throw new Error('The trial has no flights');
  return { flights: kept, defaultId: kept.some((f) => f.id === defaultId) ? defaultId : kept[0].id };
}

// The flights on the start page's map: all but the ones still in the making (onMap: false in flights.json, until
// their map stage: no ticket, no place or route on the chart, not on the saved journey's road, src/progress.js
// roadOf). Such a flight still plays by its link (?flight=<id>, chooseFlight), and every tool and test that goes
// through all the flights (FLIGHTS) has it.
export const onTheMap = (flights) => flights.filter((f) => f.onMap !== false);

export const CATALOGUE = catalogue;
const loaded = readCatalogue(catalogue);
const offered = offeredFlights(loaded.flights, loaded.defaultId, BUILD_FLAGS.trial ? trialFlightIds() : null);
// label: the start page's words for it; title: the page's title ("Cockpit · Nice to Orly").
export const FLIGHTS = offered.flights;
export const DEFAULT_FLIGHT = offered.defaultId;
// The map's flights and the saved journey's road (main.js roadOf): FLIGHTS without the ones in the making.
export const MAP_FLIGHTS = Object.freeze(onTheMap(FLIGHTS));
// The places a build's flights leave from or land at, out of the catalogue's (ICAO -> its entry), in its order.
// The public trial's road has only these (src/progress.js roadOf): a journey saved by another build (a trial with
// another fourth flight) then drops a place this one has no flight to, and the map never pins its postcard, which
// the trial's folder does not carry (desktop/ship.mjs trialLeftOut).
export const placesOf = (places, flights) => {
  const used = new Set(flights.flatMap((f) => [f.departureAirport, f.arrivalAirport]));
  return Object.freeze(Object.fromEntries(Object.entries(places).filter(([icao]) => used.has(icao))));
};
// The start page map's names for the airports (ICAO -> { name, country, label }) and its own words ({ charts }: each
// chart's title, its places, where it is shown, its land file; src/map-chart.js chartOf):
// every place of the catalogue, or in the trial only its flights' places.
export const PLACES = BUILD_FLAGS.trial ? placesOf(loaded.places, FLIGHTS) : loaded.places;
export const MAP_WORDS = loaded.map;
// Where the page remembers the last flight chosen (this computer's browser storage).
export const FLIGHT_KEY = 'cockpit.flight';

const byId = (id) => FLIGHTS.find((f) => f.id === id) ?? null;

// This visit's flight: the link's (?flight=orly-keflavik), else the one remembered, else Nice–Orly.
// An unknown id is passed over (unknown: the link's, for a warning). remember: the link's flight, to
// keep for the next visit.
export function chooseFlight(linked, stored) {
  const fromLink = byId(linked);
  const flight = fromLink ?? byId(stored) ?? byId(DEFAULT_FLIGHT);
  return { flight, remember: fromLink ? fromLink.id : null, unknown: linked && !fromLink ? linked : null };
}

// The address that plays another flight: this one with ?flight=<id>, its other settings kept.
export function flightUrl(href, id) {
  const url = new URL(href);
  url.searchParams.set('flight', id);
  return url.href;
}

// read(path) for the flight in folder: its own files from there (flight.json and the files it names:
// jumps, scenery, moments), the rest from scene1/ (read's own paths). For loadFlight and loadScript
// (src/airports.js, src/script.js), sync or async; flight.json is read once.
export function flightReader(read, folder) {
  if (!folder) return read;
  let first = null; // flight.json's text, and the files it names
  const own = () => {
    first ??= Promise.resolve(read(`${folder}flight.json`)).then((text) => {
      let f = null;
      try { f = JSON.parse(text); } catch { /* loadFlight reports it */ }
      return { text, names: new Set([f?.jumps, f?.scenery, f?.moments].filter((p) => typeof p === 'string')) };
    });
    return first;
  };
  return async (path) => {
    const { text, names } = await own();
    if (path === 'flight.json') return text;
    return names.has(path) ? read(`${folder}${path}`) : read(path);
  };
}
