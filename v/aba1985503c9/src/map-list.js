// The start page's list of flights (src/map-page.js draws it): the flight tickets in three groups and "the time I
// have" chips that sort them (docs/2026-11-30-map-rules.md, rules 3, 4 and 7). Pure: the page only draws what this
// says (tests/map-list.test.mjs).
//
// Stage 2 of the build plan (docs/archive/2026-11-30-map-build-plan.md): the saved record (src/progress.js) says where you
// are and what you have flown. "From here" holds the flights leaving where you are (open, flown or not); "fly
// again" the flights you have flown that leave from elsewhere (they keep you where you are); "the road ahead" every
// other flight, shown but not boardable until you reach its departure.
//
// Stage 3 (rules 6 and 7): every flight has three ways in, gate to gate (its `minutes` in scene1/flights.json),
// join at cruise and just the arrival (its `ways`), each the robot's time to the gate. Each ticket offers the
// longest way in that fits the chip (waysOf, wayFor), and rule 7 sorts "from here" by that way's minutes.

import { flightSeconds } from './timeline.js';

// The chips, as Remy's drafts name them; minutes null is "All day" (everything fits).
export const CHIPS = Object.freeze([
  Object.freeze({ minutes: 30, label: '30 min' }),
  Object.freeze({ minutes: 60, label: '1 hour' }),
  Object.freeze({ minutes: 120, label: '2 hours' }),
  Object.freeze({ minutes: 240, label: '4 hours' }),
  Object.freeze({ minutes: null, label: 'All day' }),
]);
// Where the chip is remembered on this computer: its own key, never one of the settings' keys.
export const MAP_TIME_KEY = 'cockpit.map-time';
// "About" the time you have: up to 15% over still fits ("a little over").
export const GRACE = 0.15;

// The chip remembered (the stored text), or All day (a first visit, or anything not a chip's).
export function savedChip(text) {
  const n = Number(text);
  return text != null && text !== '' && CHIPS.some((c) => c.minutes === n) ? n : null;
}
// What is stored for a chip.
export const chipText = (minutes) => (minutes == null ? 'all' : String(minutes));

// Whether a flight of `minutes` fits the time you have (null: all day), with the grace.
export const fits = (minutes, have) => have == null || minutes <= have * (1 + GRACE);
// Fits only thanks to the grace: "a little over".
export const aLittleOver = (minutes, have) => have != null && minutes > have && fits(minutes, have);

// The ticket follows your seat (Remy, 18 Dec: "Ticket time: A, follows your seat"; docs/2026-12-17-after-trial-fixes-
// build-plan.md, H): with "Let the crew fly" the choice remembered (crew), a flight's times are the crew's (its
// crewMinutes and crewWays, measured by tools/measure-ways.mjs), otherwise the helping ones (minutes and ways, a player
// who answers at once). The flight as the tickets see it: the same entry with `minutes` and `ways` those of the seat,
// so everything that reads them (the ticket's stub, its ways in, its bar, the chip's fit and rule 7's sort, the
// "closest" line) shows and offers one time. A time the flight lacks for the crew stays the helping one.
export function seatFlight(flight, crew = false) {
  if (!crew || (flight.crewMinutes === undefined && flight.crewWays === undefined)) return flight;
  const pick = (c, h) => (Number.isFinite(c) && c > 0 ? c : h);
  return {
    ...flight,
    minutes: pick(flight.crewMinutes, flight.minutes),
    ways: { cruise: pick(flight.crewWays?.cruise, flight.ways?.cruise), arrival: pick(flight.crewWays?.arrival, flight.ways?.arrival) },
  };
}
// A time left to the gate as the helper flies it (carryMinutes: from the robot's chapter timeline), as your seat would
// take it: with the crew flying, drawn between the flight's measured times either side (the arrival, join at cruise,
// gate to gate, and 0 at the gate), each helping time taken to the crew's, rounded. Unchanged for the helper, a
// flight without the crew's times, or an unknown time (null).
export function seatMinutes(flight, minutes, crew = false) {
  if (!crew || !Number.isFinite(minutes)) return minutes;
  const seat = seatFlight(flight, true);
  if (seat === flight) return minutes;
  const points = [[0, 0], [flight.ways?.arrival, seat.ways.arrival], [flight.ways?.cruise, seat.ways.cruise], [flight.minutes, seat.minutes]]
    .filter(([h, c]) => Number.isFinite(h) && Number.isFinite(c));
  const i = points.findIndex(([h]) => h >= minutes);
  if (i === 0) return points[0][1];
  const [[h0, c0], [h1, c1]] = i === -1 ? points.slice(-2) : [points[i - 1], points[i]];
  return Math.max(1, Math.round(h1 === h0 ? c1 : c0 + ((minutes - h0) * (c1 - c0)) / (h1 - h0)));
}

// A flight's ways in, longest first: [{ way: 'gate' | 'cruise' | 'arrival', minutes }] (only those it has).
export function waysOf(flight) {
  return [['gate', flight.minutes], ['cruise', flight.ways?.cruise], ['arrival', flight.ways?.arrival]]
    .filter(([, m]) => Number.isFinite(m) && m > 0)
    .map(([way, minutes]) => ({ way, minutes }));
}
// Rule 7, "longest part that fits": the longest way in that fits the time you have (with the grace); when none
// does, the shortest (the arrival: the closest to your time). All day: gate to gate. { way, minutes }.
export function wayFor(flight, have) {
  const ways = waysOf(flight);
  return ways.find((w) => fits(w.minutes, have)) ?? ways.at(-1);
}
// Where a way in starts on the whole flight, as a share of it (0: the gate), and its marks: where the cruise and
// the arrival begin. For the ticket's bar: the whole flight, the part the way covers drawn strong.
export function barOf(flight, way) {
  const whole = flight.minutes;
  const at = (m) => (Number.isFinite(m) && whole > 0 ? Math.min(1, Math.max(0, (whole - m) / whole)) : null);
  const w = waysOf(flight).find((x) => x.way === way);
  return { from: w ? at(w.minutes) : 0, marks: [at(flight.ways?.cruise), at(flight.ways?.arrival)].filter((m) => m !== null) };
}

// Stage 4: the time left when you carry on a flight from a chapter (the carry-on ticket's stub and bar): at its
// cruise and top-of-descent chapters the measured ways (the very starts "join at cruise" and "just the arrival"
// take), at its first chapter the whole flight; else from its chapter timeline (jumps.json, the robot's flight from
// the gate): from where a jump to that chapter puts you (toGo: src/map-chart.js joinToGo; none, the chapter's own
// start) to the gate. At least a minute, no more than the whole flight; null when the flight has no timeline or that chapter is not in it.
// phases (flight.json's, chapter id -> phase): a chapter not in the timeline (renamed) is found by its phase, as Board
// finds it.
// sight (carrying on from a sight or a restart point passed in the cruise: its entry in jumps.json, as carrySightOf gives
// it): the time from there, "join at cruise"'s minutes less the cruise flown to it on the chapter timeline (from the
// timeline alone for a flight without those minutes), so it shortens as sights are passed.
export function carryMinutes(flight, { chapter, phase, timeline = null, toGo = null, phases = null, sight = null } = {}) {
  const fromSight = sight ? sightMinutes(flight, timeline, sight) : null;
  if (fromSight !== null) return fromSight;
  if (phase === 'cruise' && Number.isFinite(flight.ways?.cruise)) return flight.ways.cruise;
  if (phase === 'top-of-descent' && Number.isFinite(flight.ways?.arrival)) return flight.ways.arrival;
  const list = timeline?.chapters;
  const byPhase = Object.entries(phases ?? {}).find(([, p]) => p === phase)?.[0];
  const c = Array.isArray(list) ? list.find((x) => x.id === chapter) ?? list.find((x) => x.id === byPhase) : null;
  if (c && c.id !== chapter) chapter = c.id;
  if (!c) return null;
  if (c === list[0] && Number.isFinite(flight.minutes)) return flight.minutes;
  const at = flightSeconds(timeline, { chapter, phaseTime: 0, toGo: Number.isFinite(toGo) ? toGo : c.toGo });
  // (Never more than the whole flight: a timeline flown a little slower than the flight's measured minutes.)
  return at === null ? null : Math.max(1, Math.min(flight.minutes ?? Infinity, Math.round((Number(timeline.end) - at) / 60)));
}
function sightMinutes(flight, timeline, sight) {
  const list = timeline?.chapters;
  const c = Array.isArray(list) ? list.find((x) => x.id === sight.chapter) : null;
  const toGo = Number(sight.start?.toGo);
  if (!c || !Number.isFinite(toGo)) return null;
  const start = flightSeconds(timeline, { chapter: c.id, phaseTime: 0, toGo: c.toGo });
  const at = flightSeconds(timeline, { chapter: c.id, phaseTime: Number(sight.phaseTime) || 0, toGo });
  if (start === null || at === null) return null;
  const whole = Number.isFinite(flight.ways?.cruise) ? flight.ways.cruise * 60 + start : Number(timeline.end);
  return Math.max(1, Math.min(flight.minutes ?? Infinity, Math.round((whole - at) / 60)));
}
// The landing a carry-on restarts at, from its flight's chapter starts (jumps.json) as the page finds it
// (src/progress.js carryStart), or null for its chapter's start: the sight landing passed (c.sight, one of sights, at
// the same step from its chapter's start: c.sightStep, jumps.json's own `step`) or the restart point passed (c.restart,
// one of restarts, at the same step and distance to go), whichever is further along; each only in the chapter Board
// restarts (c.chapter, or by its phase should it have been renamed: phases, flight.json's, whose first chapter never
// has one).
export function carrySightOf(jumps, c, phases = null) {
  if (!c || c.phase !== 'cruise') return null;
  const chapter = phases && !Object.hasOwn(phases, c.chapter) ? Object.entries(phases).find(([, p]) => p === c.phase)?.[0] : c.chapter;
  if (phases && Object.keys(phases)[0] === chapter) return null;
  const listed = (list) => (Array.isArray(list) ? list : []);
  const noted = Number.isInteger(c.sight) && Number.isInteger(c.sightStep) ? listed(jumps?.sights)[c.sight] : null;
  const sight = noted && noted.step === c.sightStep && noted.chapter === chapter ? noted : null;
  const point = (c.restart && listed(jumps?.restarts).find((r) => r?.chapter === chapter && r.step === c.restart.step && r.start?.toGo === c.restart.toGo)) || null;
  return sight && point ? (point.start.toGo < sight.start?.toGo ? point : sight) : sight ?? point;
}
// Where a carry-on starts on the whole flight, as a share of it (for its ticket's bar: barOf's `from`).
export const carryFrom = (flight, minutes) => (Number.isFinite(minutes) && flight.minutes > 0 ? Math.min(1, Math.max(0, (flight.minutes - minutes) / flight.minutes)) : null);

// Rule 7's order: the flights that fit first, longest first (they use your time well); the rest after, shortest
// first. Equal times keep the catalogue's order. (A row's minutes are its way in's: wayFor.)
export function sortByTime(rows, have) {
  return rows
    .map((row, i) => ({ row, i, fit: fits(row.minutes, have) }))
    .sort((a, b) => (b.fit - a.fit) || (a.fit ? b.row.minutes - a.row.minutes : a.row.minutes - b.row.minutes) || (a.i - b.i))
    .map(({ row }) => row);
}

// A special flight (flights.json's `special`: a special day of an ordinary flight, its `of`; Remy, 8 Dec 2026: "A
// checkerboard ticket on the map, its card saying what it holds"; the sheet it came from: "offered once you have
// landed at its airport"): its ticket is offered once its own flight has been flown (or itself, by a link), or on an
// open road (nothing locked: no storage, ?road=open, the trial's), never on a first visit. Until then it is nowhere on
// the map: not even on the road ahead. Offered, it is "from here" at its departure, or "fly again" once flown itself,
// never on the road ahead (ticketGroups): a locked copy of a route already there would only crowd the panel.
// flown: the ids of the flights flown (a Set or a list).
export const isSpecial = (flight) => !!flight?.special && typeof flight.special === 'object';
export function specialOffered(flight, flown = new Set(), openRoad = false) {
  if (!isSpecial(flight)) return true;
  const has = (id) => (flown instanceof Set ? flown.has(id) : Array.from(flown ?? []).includes(id));
  return !!openRoad || has(flight.special.of) || has(flight.id);
}

// The tickets: { fromHere, flyAgain, ahead, elsewhere }, each a list of { flight, way, minutes, fits, over, open }:
// way and minutes the way in the chip chooses (wayFor), the road ahead's always gate to gate (not boardable: the
// whole flight to come).
// flights: the catalogue's (src/flights.js FLIGHTS), in the road's order; here: the ICAO code of where you are;
// flown: the ids of the flights flown (src/progress.js flownIds). open: the ticket can be boarded (from here, or
// flown). "From here" is sorted by rule 7; "fly again" and the road ahead keep the road's own order, whatever the
// chip (Remy, 1 Dec: "Order of the road": they read as the journey flown and the journey still to come). openRoad (no storage at all, src/progress.js openProgress): nothing is locked, as
// before the record: every other flight is in `elsewhere`, open, sorted by rule 7, and the other groups are empty.
// A special flight not yet offered (specialOffered) is in none of them, unless it is the flight loaded (pick: its id),
// which only a link can load then (?flight=, for the tools and Remy's testing): it is then in its group as any flight.
export function ticketGroups(flights, here, have, flown = new Set(), { openRoad = false, pick = null } = {}) {
  flights = flights.filter((f) => f.id === pick || specialOffered(f, flown, openRoad));
  const row = (flight, open) => {
    const { way, minutes } = open ? wayFor(flight, have) : { way: 'gate', minutes: flight.minutes };
    return { flight, way, minutes, fits: fits(minutes, have), over: aLittleOver(minutes, have), open };
  };
  const fromHere = sortByTime(flights.filter((f) => f.departureAirport === here).map((f) => row(f, true)), have);
  if (openRoad) return { fromHere, flyAgain: [], ahead: [], elsewhere: sortByTime(flights.filter((f) => f.departureAirport !== here).map((f) => row(f, true)), have) };
  const flyAgain = flights.filter((f) => f.departureAirport !== here && flown.has(f.id));
  // (A special flight is never on the road ahead: offered, it is boarded from its departure, or flown again.)
  const ahead = flights.filter((f) => f.departureAirport !== here && !flown.has(f.id) && (!isSpecial(f) || f.id === pick));
  return {
    fromHere,
    flyAgain: flyAgain.map((f) => row(f, true)),
    ahead: ahead.map((f) => row(f, false)),
    elsewhere: [],
  };
}

// The end of the road: nowhere to fly on from here (New York today), found from the flights, not named.
export const endOfRoad = (flights, here) => !flights.some((f) => f.departureAirport === here);

// "Start somewhere else": the other places visited, in the order the road's flights reach them (the start first),
// so the line reads along the road.
export function otherPlaces(visited, here, flights) {
  const order = [...new Set(flights.flatMap((f) => [f.departureAirport, f.arrivalAirport]))];
  const at = (p) => { const i = order.indexOf(p); return i === -1 ? order.length : i; };
  return visited.filter((p) => p !== here).sort((a, b) => at(a) - at(b));
}

// A time as the tickets show it: "58 min", "1 h 23", "3 h 05".
export const timeText = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`);

// How a ticket sits with the time you have, in a few words (null when it fits within the time): "a little over your
// time" (within the 15% grace), else by how much it is over ("23 min over your time", "2 h 25 over your time").
export function overText(minutes, have) {
  if (have == null || minutes <= have) return null;
  return fits(minutes, have) ? 'a little over your time' : `${timeText(minutes - have)} over your time`;
}

// The time of day a flight leaves, from its start page words (flights.json's label, "Nice → Paris Orly ·
// morning"): "morning", or null when the label has none.
export function departureWord(label) {
  const parts = String(label ?? '').split(' · ');
  return parts.length > 1 && parts.at(-1).trim() ? parts.at(-1).trim() : null;
}
