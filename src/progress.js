// The journey, saved on this computer (docs/archive/2026-11-30-map-build-plan.md, stage 2; the rules Remy decided on 30 Nov,
// docs/2026-11-30-map-rules.md, rules 1 to 5 and 9): where you are, the places you have visited and every flight
// you have flown. Pure: no page, no storage of its own; the storage is handed in (localStorage, the tab's
// sessionStorage when saving is off, or a test's fake), and every read and write is guarded, so the game plays the
// same with no storage at all. tests/progress.test.mjs.
//
// The record is one key of its own, PROGRESS_KEY, a small JSON with a version:
//   { version: 1, here: 'LFPO', visited: ['LFMN', 'LFPO'], flown: [{ id, at, way, crew, minutes }], tableaux: ['anvil'] }
//   here      where you are (an ICAO code of the map's places, scene1/flights.json)
//   visited   the places you have touched down at, and the road's start
//   flown     each flight flown to its touchdown, in order (the logbook to come): its id, when (an ISO time), how it
//             was flown (way: 'gate' from the gate, 'cruise' joined at cruise, 'arrival' just the arrival: the ways
//             in of stage 3, a ticket's or a chapter jump's, wayOfPhase; 'chapter', joined by a chapter jump, is what
//             stage 2 wrote, still read), whether the crew was flying it at the touchdown, and its minutes from where
//             it was joined to the touchdown, in the flight's own time (null when not known)
//   tableaux  the tableaux seen (src/tableaux.js names, stage 3), noted when one shows on the windscreen, so one
//             skipped by joining partway stays a surprise; a record from before stage 3 has none (read as [])
//   carryOn   (stage 4, optional) the flight being flown, noted as each of its chapters begins and gone at its
//             touchdown: { id, way, chapter, phase, at }, the flight, how it was first joined (its way in, kept when
//             you carry on, so the postcard is stamped by it), the chapter you were in (its id, and its phase, which
//             names it on the map before the flight's files are read and finds it again should a chapter be
//             renamed), when. A flight left before its touchdown (the window closed, a reload, the computer asleep,
//             the app quitting: none gives a reliable last moment, so it is never written on the way out) is offered
//             on the map, "carry on from the descent", and restarts that chapter as a chapter jump does (rule 9).
//             In the cruise it may also hold sight (Remy, 18 Dec, "Carry on: A then B", this is B): the last of the
//             flight's sight landings passed in it (the places "Skip ahead" lands, jumps.json's sights, by their
//             index), with sightStep, its step counted from the chapter's start (jumps.json's own `step`), so a
//             jumps.json made again with its sights moved is never mistaken for it; noted when passed. Carrying on
//             then restarts there, as a Skip ahead landing there would (carryStart). A record without them, or with
//             a landing the flight no longer has there at that step, restarts the chapter.
//             Likewise restart: { step, toGo }, the last of the cruise's own restart points passed (jumps.json's
//             restarts, about every 20 minutes of it, used by nothing else), by its step from the chapter's start and
//             its distance to go, so one that was moved or is gone is never mistaken for another. Of the two, carrying
//             on restarts at the one further along the route.
//             With either, lived: { once, told }, the once-only scenes of the flight's life already played by then (the
//             captain's break; how many parts of a story), by name (src/runner.js lived), only when there are any: given
//             back when it is carried on from there. A record without it: none.
//             And tally: { chapter, point }, the flight so far in a few numbers (src/flight-tally.js), as it stood at the
//             chapter's start and at the last sight or restart point noted, for the debrief of a flight carried on.
// The postcards are not stored: each place visited has one, stamped from the flights flown there (postcards).
// Stages 3 and 4 only added optional fields, so the version stays 1 (an older build reading it keeps the rest).
// A record from a version this file does not know starts afresh.
//
// The rules: a first visit (no record) is at the road's start, Nice (the first flight's departure in
// scene1/flights.json), with it visited. A landing marks its arrival visited and moves you there, except "fly
// again": a flight you had already flown that does not leave from where you are keeps you where you are (rule 4).
// "Start somewhere else" moves you to a place you have visited, never to another (rule 5). A record that is broken,
// from another version, or naming places or flights the game does not know is cleaned: the unknown entries are
// dropped, the rest kept, and you are at the start if where you were is gone. Nothing here ever touches another key
// (but the record's own held copy, HELD_KEY, in the tab's storage when this computer's refuses it: progressStore).

import { PHASES, AFTER_LANDING } from './phases.js';
import { isSpecial, specialOffered } from './map-list.js';
import { tallyNote } from './flight-tally.js';

export const PROGRESS_KEY = 'cockpit.progress';
export const PROGRESS_VERSION = 1;
export const WAYS = Object.freeze(['gate', 'cruise', 'arrival', 'chapter']);
// The three ways into every flight (rule 6, stage 3), each the chapter of a phase it starts (src/phases.js): gate
// to gate (the first chapter, the briefing first), join at cruise (the flight's cruise chapter) and just the
// arrival (its top-of-descent chapter), started as a chapter jump does. Their times are measured per flight
// (scene1/flights.json `minutes` and `ways`, tools/measure-ways.mjs).
export const WAYS_IN = Object.freeze([
  Object.freeze({ way: 'gate', phase: null }),
  Object.freeze({ way: 'cruise', phase: 'cruise' }),
  Object.freeze({ way: 'arrival', phase: 'top-of-descent' }),
]);
// How a flight started at a chapter of this phase was joined, for the record (the settings' chapter jump too):
// before the cruise, from the gate (the stage's own rounding: a jump to the push or the climb skips only a
// little of the flight, and a stamp there would say less than it saw); from the cruise up to the top of descent,
// at cruise; from the top of descent on, for the arrival. An unknown phase (or none): from the gate.
export function wayOfPhase(phase) {
  const i = PHASES.indexOf(phase);
  if (i === -1 || i < PHASES.indexOf('cruise')) return 'gate';
  return i < PHASES.indexOf('top-of-descent') ? 'cruise' : 'arrival';
}

const ICAO = /^[A-Z]{4}$/;
const isPlace = (road, icao) => typeof icao === 'string' && ICAO.test(icao) && Object.hasOwn(road.places, icao);
const flightOf = (road, id) => (typeof id === 'string' ? road.flights.find((f) => f.id === id) ?? null : null);

// The road, from the catalogue (src/flights.js FLIGHTS and PLACES): its flights, its places and its start, the
// departure of the first flight listed. allOpen (the public browser trial, src/build-flags.js): every flight of the
// road can be boarded from wherever you are, from the first visit (canBoard); the rest of the journey (where you
// are, the places visited, the flights flown, the postcards) is kept as ever.
export function roadOf(flights, places, { allOpen = false } = {}) {
  if (!flights?.length) throw new Error('The road has no flights');
  return { flights, places, start: flights[0].departureAirport, allOpen: !!allOpen };
}

// A first visit's record: at the start, the start visited, nothing flown.
export const freshRecord = (road) => ({ version: PROGRESS_VERSION, here: road.start, visited: [road.start], flown: [], tableaux: [] });

// One flown entry, cleaned: null (dropped) when it is not an entry or names no flight the game knows; else the
// entry with each field that does not hold together set to null (when, how, the crew, the minutes: the flight
// flown is what counts), and nulled: how many were.
function cleanFlown(road, e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  if (!flightOf(road, e.id)) return null;
  const ok = {
    at: typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at)),
    way: WAYS.includes(e.way),
    crew: typeof e.crew === 'boolean',
    minutes: Number.isFinite(e.minutes) && e.minutes >= 0,
  };
  const entry = { id: e.id };
  let nulled = 0;
  for (const k of ['at', 'way', 'crew', 'minutes']) {
    entry[k] = ok[k] ? e[k] : null;
    if (!ok[k] && e[k] !== null) nulled++;
  }
  return { entry, nulled };
}

// The record a stored text holds, cleaned: { record, fresh, why, dropped, nulled }. fresh: the record is a first
// visit's because there was none (why 'missing'), it was broken (not JSON, or the wrong shape: 'broken'), from an
// older version ('version'), or from a newer one ('newer': a newer build of the game ran here; openProgress then
// keeps it as it is and plays on a record of the tab's own). dropped: how many entries named something unknown or
// were not entries; nulled: how many fields of the flights flown did not hold together.
export function readRecord(text, road) {
  const start = (why) => ({ record: freshRecord(road), fresh: true, why, dropped: 0, nulled: 0 });
  if (text == null) return start('missing');
  let raw;
  try { raw = JSON.parse(text); } catch { return start('broken'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return start('broken');
  if (Number.isFinite(raw.version) && raw.version > PROGRESS_VERSION) return start('newer');
  if (raw.version !== PROGRESS_VERSION) return start('version');
  if (typeof raw.here !== 'string' || !Array.isArray(raw.visited) || !Array.isArray(raw.flown)) return start('broken');
  let dropped = 0;
  const visited = [road.start];
  for (const p of raw.visited) {
    if (!isPlace(road, p)) { dropped++; continue; }
    if (!visited.includes(p)) visited.push(p);
  }
  const flown = [];
  let nulled = 0;
  for (const e of raw.flown) {
    const c = cleanFlown(road, e);
    if (c) { flown.push(c.entry); nulled += c.nulled; } else dropped++;
  }
  let here = raw.here;
  if (!visited.includes(here)) { dropped++; here = road.start; }
  // Somewhere with nothing to board (no flight leaves from it, none flown to fly again: a flight renamed or taken
  // out of the road): back at the start, never stuck.
  if (!flown.length && !road.flights.some((f) => f.departureAirport === here)) here = road.start;
  // The tableaux seen: their names (a tableau of a newer build is kept, whatever it is called); none before stage 3.
  const tableaux = [];
  if (raw.tableaux !== undefined && !Array.isArray(raw.tableaux)) dropped++;
  for (const n of Array.isArray(raw.tableaux) ? raw.tableaux : []) {
    if (!isTableau(n)) { dropped++; continue; }
    if (!tableaux.includes(n)) tableaux.push(n);
  }
  // The flight left before its touchdown (stage 4): kept when it holds together, else dropped (nothing else lost).
  const record = { version: PROGRESS_VERSION, here, visited, flown, tableaux };
  if (raw.carryOn !== undefined && raw.carryOn !== null) {
    const c = cleanCarryOn(road, raw.carryOn);
    if (c) record.carryOn = c; else dropped++;
  }
  return { record, fresh: false, why: null, dropped, nulled };
}

// --- Stage 4: a flight left before its touchdown (rule 9's last part) ---------------------------------------------
// The chapter you are in, noted as each chapter begins (main.js), never on the way out: closing the window, a
// reload, the computer sleeping and an app quitting give no reliable last moment. Gone at the touchdown (landed), and
// replaced when a flight you board begins its first chapter (leftAt: never before, so leaving at the briefing keeps
// it); "Start over" forgets it.
const CHAPTER_ID = /^[A-Za-z0-9_-]{1,40}$/;
function cleanCarryOn(road, c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
  if (!flightOf(road, c.id) || !['gate', 'cruise', 'arrival'].includes(c.way)) return null;
  if (typeof c.chapter !== 'string' || !CHAPTER_ID.test(c.chapter)) return null;
  if (!PHASES.includes(c.phase) || AFTER_LANDING.includes(c.phase)) return null;
  if (typeof c.at !== 'string' || Number.isNaN(Date.parse(c.at))) return null;
  // The sight passed, with its step: in the cruise only, both small whole numbers; else both left out (the chapter's start).
  const ok = c.phase === 'cruise' && Number.isInteger(c.sight) && c.sight >= 0 && c.sight < MAX_SIGHTS && Number.isInteger(c.sightStep) && c.sightStep >= 1 && c.sightStep < MAX_STEP;
  // The restart point passed: the same way, on its own.
  const r = c.phase === 'cruise' ? c.restart : null;
  const point = Number.isInteger(r?.step) && r.step >= 1 && r.step < MAX_STEP && Number.isFinite(r.toGo) && r.toGo > 0 ? { restart: { step: r.step, toGo: r.toGo } } : {};
  return { id: c.id, way: c.way, chapter: c.chapter, phase: c.phase, at: c.at, ...(ok ? { sight: c.sight, sightStep: c.sightStep } : {}), ...point, ...(ok || point.restart ? livedNote(c.lived) : {}), ...tallyNote(c.tally, ok || !!point.restart) };
}
// What the record keeps of the flight's once-only life (runner.lived(), src/runner.js: { once, told }): { lived }, or {}
// when none has played yet or it does not hold together.
export function livedNote(lived) {
  const { once = [], told = {} } = lived && typeof lived === 'object' && !Array.isArray(lived) ? lived : {};
  if (!Array.isArray(once) || !told || typeof told !== 'object' || Array.isArray(told)) return {};
  const parts = Object.entries(told);
  if (once.length > MAX_LIVED || parts.length > MAX_LIVED || !once.length && !parts.length) return {};
  if (![...once, ...parts.map(([story]) => story)].every((name) => typeof name === 'string' && CHAPTER_ID.test(name))) return {};
  if (!parts.every(([, n]) => Number.isInteger(n) && n >= 1 && n < MAX_SIGHTS)) return {};
  return { lived: { ...(once.length ? { once: [...once] } : {}), ...(parts.length ? { told: Object.fromEntries(parts) } : {}) } };
}
const MAX_LIVED = 20;
const MAX_SIGHTS = 100;
const MAX_STEP = 100000;
// What noteChapter writes of the sight passed: { sight, sightStep } for landing n of the scene (src/screenplay.js:
// { chapters, sights }) when it is in chapter `chapter` (its id) and that chapter is the cruise, else {}.
export function sightNote(scene, n, chapter) {
  const s = Number.isInteger(n) ? scene?.sights?.[n] : null;
  const ch = scene?.chapters?.find((c) => c.id === chapter);
  if (!s || !ch || ch.phase !== 'cruise' || s.chapter !== chapter) return {};
  return { sight: n, sightStep: s.stepIndex - ch.stepIndex };
}
// The same for restart point n of the scene (its restarts): { restart: { step, toGo } }, else {}.
export function restartNote(scene, n, chapter) {
  const r = Number.isInteger(n) ? scene?.restarts?.[n] : null;
  const ch = scene?.chapters?.find((c) => c.id === chapter);
  if (!r || !ch || ch.phase !== 'cruise' || r.chapter !== chapter) return {};
  return { restart: { step: r.stepIndex - ch.stepIndex, toGo: r.toGo } };
}
// The restart point a carry-on restarts at (c.restart, noted in the cruise), or null: only when the flight still has
// that very point in that chapter, never the flight's first (as carrySight).
export function carryRestart(scene, c, chapter) {
  if (!c || c.phase !== 'cruise' || !c.restart || !Array.isArray(scene?.chapters) || !Array.isArray(scene?.restarts)) return null;
  const ch = scene.chapters.find((x) => x.id === chapter);
  if (!ch || ch === scene.chapters[0]) return null;
  return scene.restarts.find((r) => r.chapter === chapter && r.stepIndex - ch.stepIndex === c.restart.step && r.toGo === c.restart.toGo) ?? null;
}
// The sight landing a carry-on restarts at (c.sight, noted in the cruise), or null for the chapter's start: scene, the
// flight now ({ chapters, sights }: src/screenplay.js, the landings sightLandings); chapter, the chapter it restarts
// (its id, as Board finds it). Only when the flight still has that landing in that chapter, at the same step from its
// start (c.sightStep: jumps.json made again with its sights moved is never taken for it), and the chapter is not the
// flight's first (a start inside the first chapter would skip the briefing); else null.
export function carrySight(scene, c, chapter) {
  if (!c || c.phase !== 'cruise' || !Number.isInteger(c.sight) || !Number.isInteger(c.sightStep)) return null;
  const chapters = scene?.chapters, sights = scene?.sights;
  if (!Array.isArray(chapters) || !Array.isArray(sights)) return null;
  const ch = chapters.find((x) => x.id === chapter);
  const s = sights[c.sight];
  if (!ch || ch === chapters[0] || !s || s.chapter !== chapter) return null;
  return s.stepIndex - ch.stepIndex === c.sightStep ? s : null;
}
// Where Board on a carry-on starts (main.js carryOnBoard): { chapter, way, sight }. chapter: the chapter you were in,
// by its id (by its phase should it have been renamed), null for the flight's first (the briefing first); way: how
// it was first joined (counted so). Neither found (a flight rewritten since): an ordinary flight from the gate, chapter
// and way null. sight: the landing in the chapter it restarts at, null for the chapter's start: the sight's (carrySight)
// or the restart point (carryRestart), whichever is further along; only with a chapter (never in the first: a start
// there is the briefing's). lived, with a landing only: the once-only life already played by then, when there is any (from
// the chapter's start the whole of it is flown again, its life too). tally, when one was kept: the record's, its point
// left out when one of the landings noted is gone (it is the furthest one's: any other would count some of it twice).
export function carryStart(scene, c) {
  const chapters = Array.isArray(scene?.chapters) ? scene.chapters : [];
  const ch = chapters.find((x) => x.id === c?.chapter) ?? chapters.find((x) => x.phase === c?.phase);
  if (!ch) return { chapter: null, way: null, sight: null };
  const way = c.way ?? null;
  if (ch === chapters[0]) return { chapter: null, way, sight: null };
  const [sight, point] = [carrySight(scene, c, ch.id), carryRestart(scene, c, ch.id)];
  const from = sight && point ? (point.toGo < sight.toGo ? point : sight) : sight ?? point;
  const { point: furthest, ...start } = c.tally ?? {};
  const allThere = (sight || c.sight === undefined) && (point || c.restart === undefined);
  const tally = furthest && allThere ? c.tally : start;
  return { chapter: ch.id, way, sight: from, ...(from && c.lived ? { lived: c.lived } : {}), ...(c.tally ? { tally } : {}) };
}
// Starts the flight's screenplay (runner: src/runner.js) where Board on a carry-on restarts it: inside chapterId at the
// sight's landing (as a Skip ahead lands there), or, with no sight or no chapter, or should that start fail (a landing
// that no longer fits the screenplay), at the chapter's start, after reset() (the page puts the chapter's own state
// back), never a board left hanging. lived (carryStart's): the once-only life not to play again. Returns the sight it
// started at, or null.
export function startCarried(runner, chapterId, snapshot, sight, { reset = () => {}, warn = () => {}, lived = null } = {}) {
  if (sight && chapterId) {
    try {
      runner.start(chapterId, snapshot, { step: sight.stepIndex, elapsed: sight.elapsed, ...(lived ? { lived } : {}) });
      return sight;
    } catch (err) {
      warn(`Carrying on: ${err.message}; from the chapter's start instead`);
    }
  }
  if (sight) reset();
  runner.start(chapterId, snapshot);
  return null;
}
// The sights (or the restart points: a watch each) passed this flight, noted only when a later one is passed (never backwards, never twice: a write is
// rare). from: the one the flight restarted at (carrying on), else -1. passed(n): whether n (lastLandingPassed, src/
// skip.js) is newer than any noted, noting it; noted(): the latest, or -1.
export function createSightWatch(from = -1) {
  let last = Number.isInteger(from) ? from : -1;
  return {
    passed(n) {
      if (!Number.isInteger(n) || n <= last) return false;
      last = n;
      return true;
    },
    noted: () => last,
  };
}
// The record with the chapter you are in noted: { id, way, chapter, phase, at, sight?, sightStep?, restart? } (way: how the flight was first
// joined, 'gate', 'cruise' or 'arrival'; sight and sightStep, in the cruise: the last sight landing passed, sightNote; restart, the last restart point, restartNote); it replaces a carry-on of any flight (the flight now flown is the one to
// carry on). A chapter after the touchdown (the taxi in, the gate: AFTER_LANDING) is never noted: that flight's own
// carry-on is put aside (nothing left to carry on to), another flight's is kept (a jump into this one's taxi in is
// no reason to lose it). An entry that does not hold together leaves the record unchanged.
export function leftAt(record, road, entry) {
  if (AFTER_LANDING.includes(entry?.phase)) return record.carryOn?.id === entry?.id ? putAside(record) : record;
  const c = cleanCarryOn(road, entry);
  return c ? { ...record, carryOn: c } : record;
}
// The same for a sight or a restart point passed inside the chapter: it only brings this page's own note up to date. mine:
// the carry-on this page wrote last (its chapter's start, or the point before). The record unchanged when what it holds is
// another's by now: another flight boarded in another tab, or none ("Start over" there, a landing), so a tab left cruising
// never takes "Where you left off" from the one being flown. (at, the moment written, tells two tabs on one flight apart.)
export function pointPassed(record, road, entry, mine) {
  const c = record.carryOn;
  return c && mine && ['id', 'way', 'chapter', 'at'].every((k) => c[k] === mine[k]) ? leftAt(record, road, entry) : record;
}
// The record with no flight left to carry on (the same record when there is none).
export function putAside(record) {
  if (!record.carryOn) return record;
  const { carryOn, ...rest } = record;
  return rest;
}
// The flight the map offers to carry on, or null: the record's, when it can still be flown from where you are (it
// leaves from here, or you have flown it before: canBoard; after "Start somewhere else" elsewhere, it waits until
// you are back).
export function carryOnOffered(record, road) {
  const c = record.carryOn;
  return c && canBoard(record, road, c.id) ? c : null;
}
// Whether the page may note the chapter you are in: only on this computer's own record (mode 'saving'), never with
// saving off (the demo switch, ?save=0: the tab's own record), a newer build's record kept as it is, or no storage
// at all; and never under a developer's preview that must not record (?tableau=: a tableau forced on).
export const notesChapters = ({ mode, query = '' }) => mode === 'saving' && !new URLSearchParams(query).has('tableau');

// The ids of the flights flown, as a set.
export const flownIds = (record) => new Set(record.flown.map((e) => e.id));

// A landing (the systems' own touchdown): flight `id` touched down at its arrival. Returns the new record; an
// unknown flight changes nothing. Rule 2: the arrival is visited however it was flown. Rule 4: a flight already
// flown that does not leave from where you are ("fly again") keeps you where you are; any other moves you on.
export function landed(record, road, { id, at, way = 'gate', crew = false, minutes = null }) {
  const f = flightOf(road, id);
  if (!f) return record;
  const stay = f.departureAirport !== record.here && record.flown.some((e) => e.id === id);
  const { entry } = cleanFlown(road, { id, at, way, crew, minutes });
  // (Its carry-on, if any, is gone: it has touched down. Stage 4.)
  // (On an open road, the trial's, a flight can be boarded from anywhere, so its departure may be a place you have
  // never landed at: New York, where no trial flight lands. Flown from there, it is visited too, with its postcard.)
  const places = road.allOpen ? [f.departureAirport, f.arrivalAirport] : [f.arrivalAirport];
  const visited = [...record.visited];
  for (const p of places) if (!visited.includes(p)) visited.push(p);
  return {
    ...(record.carryOn?.id === id ? putAside(record) : record),
    here: stay ? record.here : f.arrivalAirport,
    visited: visited.length === record.visited.length ? record.visited : visited,
    flown: [...record.flown, entry],
  };
}

// A tableau showed on the windscreen (src/tableaux.js: its name): noted once. Returns the new record (the same
// record when it was already seen, or the name is not a tableau's).
const isTableau = (n) => typeof n === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(n);
export function sawTableau(record, name) {
  const seen = record.tableaux ?? [];
  return !isTableau(name) || seen.includes(name) ? record : { ...record, tableaux: [...seen, name] };
}

// How a flight flown was joined, as its postcard says it: 'gate', 'cruise' or 'arrival'. A stage 2 record's
// 'chapter' (a chapter jump, nobody knows which) and a way that did not hold together (null) are read from its
// minutes (from where it was joined to the touchdown, a little less than the same way's time to the gate, the taxi
// in): no more than the flight's arrival takes, the arrival; no more than its cruise takes, at cruise; more, it was
// joined before the cruise (a jump to the push, the take-off or the climb), which counts as from the gate
// (wayOfPhase). Not known (no minutes): from the gate, a clean card (nothing says it was joined partway).
export function wayFlown(entry, flight) {
  if (['gate', 'cruise', 'arrival'].includes(entry.way)) return entry.way;
  const m = entry.minutes, w = flight?.ways;
  if (!Number.isFinite(m) || !Number.isFinite(w?.arrival) || !Number.isFinite(w?.cruise)) return 'gate';
  return m <= w.arrival ? 'arrival' : m <= w.cruise ? 'cruise' : 'gate';
}

// The tableaux seen this flight (rule 9): seen(shown) gives the names of those that show on the windscreen for the
// first time this flight (shown: the windscreen's tableaux, { name: { amount } }, src/tableaux.js; a name counts
// when its amount is above 0), each once. forced: a developer's preview (scene1/?tableau=…, a tableau forced on) is
// not the player seeing it: nothing is ever noted then.
export function createTableauWatch({ forced = false } = {}) {
  const noted = new Set();
  return {
    seen(shown) {
      if (forced || !shown) return [];
      const fresh = Object.keys(shown).filter((n) => shown[n]?.amount > 0 && !noted.has(n));
      for (const n of fresh) noted.add(n);
      return fresh;
    },
  };
}

// The stamp on a place's postcard (rule 6): null (a clean card) when you have ever landed there gate to gate, or
// it is the road's start (you begin there: nothing skipped), or you never landed there (a place visited only as a
// start); else how the latest landing there was joined, 'cruise' ("joined at cruise") or 'arrival' ("joined for
// the arrival"). Fly again counts: you touched down there.
export function stampOf(record, road, icao) {
  if (icao === road.start) return null;
  const landings = record.flown.map((e) => ({ e, f: flightOf(road, e.id) })).filter(({ f }) => f?.arrivalAirport === icao);
  if (!landings.length || landings.some(({ e, f }) => wayFlown(e, f) === 'gate')) return null;
  const { e, f } = landings.at(-1);
  return wayFlown(e, f);
}

// How a flight shows on the chart as flown: null when never flown; 'gate' when ever flown gate to gate (the whole
// route flown); else the latest way it was joined, 'cruise' or 'arrival' (the stretch before it skipped).
export function howFlown(record, road, id) {
  const f = flightOf(road, id);
  const ways = record.flown.filter((e) => e.id === id).map((e) => wayFlown(e, f));
  if (!ways.length) return null;
  return ways.includes('gate') ? 'gate' : ways.at(-1);
}

// The chapter a way in starts (a ticket's Board): null for gate to gate (the first chapter, the briefing first),
// else the flight's chapter of that way's phase (src/phases.js chapterOfPhase), null when it has none.
export function chapterOfWay(chapters, way) {
  const phase = WAYS_IN.find((w) => w.way === way)?.phase;
  return phase ? chapters.find((c) => c.phase === phase)?.id ?? null : null;
}

// The postcards: one a place visited, in the road's order (the start first): [{ icao, stamp }] (stampOf).
export function postcards(record, road) {
  const order = [...new Set(road.flights.flatMap((f) => [f.departureAirport, f.arrivalAirport]))];
  const at = (p) => { const i = order.indexOf(p); return i === -1 ? order.length : i; };
  return [...record.visited].sort((a, b) => at(a) - at(b)).map((icao) => ({ icao, stamp: stampOf(record, road, icao) }));
}

// "Start somewhere else": you are at `icao`, when you have visited it; else nothing changes.
export const startAt = (record, icao) => (record.visited.includes(icao) && icao !== record.here ? { ...record, here: icao } : record);

// Whether a flight's ticket can be boarded from the map: it leaves from where you are, or you have flown it; on an
// open road (the trial: roadOf allOpen), any flight of the road. A special flight (flights.json's `special`) only once
// the map offers its ticket: its own flight flown, or on an open road (src/map-list.js specialOffered).
export function canBoard(record, road, id) {
  const f = flightOf(road, id);
  if (!f || !specialOffered(f, record.flown.map((e) => e.id), !!road.allOpen)) return false;
  return !!road.allOpen || f.departureAirport === record.here || record.flown.some((e) => e.id === id);
}

// The flight the map opens on, when no link names one: a flight left before its touchdown that can still be flown
// from here (stage 4: the map offers it first, carryOnOffered); else the one remembered when it leaves from where
// you are, else the first leaving from here; where nothing leaves (the end of the road), the flight flown last; else
// any flight that can be boarded (never one of the road ahead); else (a record that can board nothing, which
// readRecord never gives) the first of the road. A special flight is opened only as the one remembered (when its
// ticket is offered: canBoard), carried on or flown last: never as "the first leaving from here", so a first visit
// opens on Nice → Orly.
export function flightToOpen(record, road, storedId) {
  const stored = flightOf(road, storedId);
  const here = record.here;
  const last = record.flown.length ? flightOf(road, record.flown.at(-1).id) : null;
  const carry = carryOnOffered(record, road);
  return (carry ? flightOf(road, carry.id) : null)
    ?? (stored && (stored.departureAirport === here || road.allOpen) && canBoard(record, road, stored.id) ? stored : null) // (the trial's open road: any pick)
    ?? road.flights.find((f) => f.departureAirport === here && !isSpecial(f))
    ?? last
    ?? road.flights.find((f) => !isSpecial(f) && canBoard(record, road, f.id))
    ?? road.flights[0];
}

// The minutes a flight covered from where it was joined to its touchdown, by its own clock (the robot's flight,
// its chapter timeline in jumps.json, src/timeline.js flightSeconds): a skip's minutes count, as the flight
// covered them. from, to: the places on that clock in seconds (null when the flight has no timeline): null then.
export const minutesFlown = (from, to) => (Number.isFinite(from) && Number.isFinite(to) && to >= from ? Math.round((to - from) / 60) : null);

// Where the record is kept: this computer's storage when the build saves progress (src/build-flags.js) and the
// address does not say ?save=0, else the tab's own (it survives a reload of the tab, not a new visit); this
// computer's refused (a private window, storage blocked), the tab's own. local() and session() give the storages
// and may throw. storage: the one used, or null when neither can be had (then the road is open: every ticket can
// be boarded, as before the record, and nothing is remembered). saving: this computer's.
// A storage counts only when it can be written: a throwaway key of its own (never one of the game's) written and
// removed (a storage that reads but refuses writes, full or in an old private window, would keep you in Nice).
export const PROBE_KEY = '__cockpit_storage_probe__';
const wantsSaving = (saveProgress, query) => !!saveProgress && new URLSearchParams(query).get('save') !== '0';
export function progressStorage({ saveProgress, query = '', local, session }) {
  const wants = wantsSaving(saveProgress, query);
  const get = (f) => {
    try {
      const st = f();
      if (!st) return null;
      st.getItem(PROGRESS_KEY);
      st.setItem(PROBE_KEY, '1');
      st.removeItem(PROBE_KEY);
      return st;
    } catch { return null; }
  };
  const mine = wants ? get(local) : null;
  if (mine) return { storage: mine, saving: true };
  return { storage: get(session), saving: false };
}

// The journey for this page: { store, journey, mode, standIn, startOver() }. mode: 'saving' (this computer's), 'tab'
// (the tab's own: saving off, this computer's refused, or a record a newer build wrote here, which is kept as it is
// and never overwritten), or 'open' (no storage at all: every ticket open, nothing remembered). standIn: true when
// saving on this computer was wanted and the tab's own storage stands in for it: a landing kept there is told
// (landingHeld), as one held. This computer's storage full, but still read: a journey found there is this page's (mode
// 'saving'), and what it refuses is held in the tab (progressStore); with none there, a first visit held in the tab
// the same way (mode 'tab'), saved here once there is room.
// startOver(): "Start
// over", after its yes: the journey forgotten, and a newer build's record with it (its question says the journey is
// forgotten), so saving on this computer comes back.
// ?road=open (a developer switch, Remy 2 Dec: "make all the flights available so i can choose easily as the
// developer"): the 'open' road whatever the storage, every ticket boardable and nothing read or written, so a
// test flight never moves or forgets the journey saved on this computer.
export const roadOpenQuery = (query = '') => new URLSearchParams(query).get('road') === 'open';
export function openProgress({ saveProgress, query = '', local, session, road }) {
  const onTab = (st, standIn) => {
    const store = progressStore(st, road);
    return { store, journey: store.read(), mode: st ? 'tab' : 'open', standIn: standIn && !!st, startOver: () => store.clear() };
  };
  if (roadOpenQuery(query)) return onTab(null, false);
  const { storage, saving } = progressStorage({ saveProgress, query, local, session });
  const wants = wantsSaving(saveProgress, query);
  // This computer's storage, when it can at least be read (full, it refuses the probe but still gives the journey).
  let mine = null, text = null;
  if (wants) { try { mine = local() ?? null; text = mine ? mine.getItem(PROGRESS_KEY) : null; } catch { mine = null; } }
  const found = readRecord(text, road);
  if (!mine || (!storage && found.fresh)) return onTab(storage, wants);
  const tab = saving ? progressStorage({ saveProgress: false, query, local, session }).storage : storage;
  if (found.why === 'newer') {
    // A journey this tab held when the newer record first refused it (progressStore): the tab's own from now on.
    try {
      const held = tab?.getItem(HELD_KEY);
      if (held != null && !readRecord(held, road).fresh) tab.setItem(PROGRESS_KEY, JSON.stringify(readRecord(held, road).record)); // (later than any the tab had)
      tab?.removeItem(HELD_KEY);
    } catch { /* the tab's own refuses: a fresh record, as before */ }
    const page = onTab(tab, true);
    const newer = progressStore(mine, road);
    return { ...page, startOver: () => { page.store.clear(); return newer.clear(); } };
  }
  // The tab's own storage is the spare, where a journey this computer refused is held.
  const store = progressStore(mine, road, { spare: tab === mine ? null : tab });
  // One held by an earlier page of this tab: saved now if there is room again, never left to the tab's closing.
  const journey = store.read();
  if (store.held()) store.write(journey);
  return { store, journey: store.read(), mode: saving || !found.fresh ? 'saving' : 'tab', standIn: false, startOver: () => store.clear() };
}

// A journey held by one tab (progressStore) put together with the one another tab saved meanwhile: the record with
// every landing of both, each once, or null when the saved journey is no longer the one the held copy came from
// ("Start over" in another tab: some flight it had is gone), and the held copy goes with it.
//   base: the record on this computer when the held copy was last in step with it (null: not known); held, disk: the
//   two records, cleaned (readRecord).
// The landings go in by their times; you are where the only one that moved puts you, or, both moved, the later landing;
// the places visited and the tableaux seen of both; the flight to carry on, the one that changed (both: the later), and
// none when that flight has touched down since.
export function mergeHeld(base, held, disk, road) {
  const key = (e) => JSON.stringify([e.id, e.at, e.way, e.crew, e.minutes]);
  // list without the entries of `gone`, one for one; left: those of `gone` not found in it.
  const without = (list, gone) => {
    const left = gone.map(key);
    const kept = list.filter((e) => { const i = left.indexOf(key(e)); if (i === -1) return true; left.splice(i, 1); return false; });
    return { kept, left };
  };
  const from = base ?? freshRecord(road);
  const theirs = without(disk.flown, from.flown);
  if (theirs.left.length) return null;
  const ours = without(without(held.flown, from.flown).kept, theirs.kept).kept; // (one both have: the same landing)
  const time = (e) => (e?.at ? Date.parse(e.at) : NaN);
  const flown = [...disk.flown];
  for (const e of ours) {
    let i = flown.length;
    while (i > 0 && time(flown[i - 1]) > time(e)) i--;
    flown.splice(i, 0, e);
  }
  let here = disk.here;
  if (disk.here === from.here) here = held.here;
  else if (held.here !== from.here && ours.length && !(time(theirs.kept.at(-1)) > time(ours.at(-1)))) here = held.here;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  let carryOn;
  if (same(disk.carryOn, from.carryOn)) carryOn = held.carryOn;
  else if (same(held.carryOn, from.carryOn)) carryOn = disk.carryOn;
  else if (held.carryOn && disk.carryOn) carryOn = time(held.carryOn) > time(disk.carryOn) ? held.carryOn : disk.carryOn;
  else carryOn = held.carryOn ?? disk.carryOn;
  if (carryOn && flown.some((e) => e.id === carryOn.id && time(e) >= time(carryOn))) carryOn = undefined;
  return {
    version: PROGRESS_VERSION, here,
    visited: [...new Set([...disk.visited, ...held.visited])],
    flown,
    tableaux: [...new Set([...disk.tableaux, ...held.tableaux])],
    ...(carryOn ? { carryOn } : {}),
  };
}

// The record in a storage (or none): read() the record, cleaned (a first visit's when there is none or it cannot
// be read); write(record) true when kept; clear() forgets it ("Start over"). Only PROGRESS_KEY is ever touched, and
// HELD_KEY in the spare.
// A write counts only when the storage really kept it (read back the same): a storage can take the probe's tiny value
// when the page opens and still refuse the journey later (full). One it refuses is held instead (held(): where), so
// the page plays on with it: in the spare (the tab's own storage, when saving on this computer: it survives a reload
// of the tab, the way back to the map, and is read first when the page opens again in this tab), else only in the
// page's memory. A later write this computer keeps takes the held copy away. The held copy remembers the journey on
// this computer it came from (heldFrom): when another tab has saved since, the two are put together at the next read
// (mergeHeld), so no landing of either is lost or counted twice; when that journey was forgotten there ("Start over"),
// the held copy is forgotten too. A write is made from the record just read (read, change, write, in one go).
// Nor is a record a newer build of the game wrote here since this page opened (another tab, updated) ever
// overwritten: the write is held, as a refused one, and read() gives the last journey this page read or wrote.
// held(): null when the last write was kept (or none was refused), 'tab' when held in the spare, 'page' when only in
// the page's memory. No storage at all (the open road) keeps nothing, as ever: write() false, held() null.
export const HELD_KEY = 'cockpit.progress-held';
export function progressStore(storage, road, { spare = null } = {}) {
  let held = null; // the journey refused, as a record
  let heldIn = null;
  let heldFrom; // the text on this computer it came from: null, none there; undefined, not known
  let last = null; // the last journey read or written here, and its text on this computer
  let lastText;
  // A journey held in the tab by an earlier page (a refused write, then a reload): read first.
  try {
    const t = spare ? spare.getItem(HELD_KEY) : null;
    const r = readRecord(t, road);
    if (t != null && !r.fresh) { held = r.record; heldIn = 'tab'; heldFrom = JSON.parse(t).heldFrom; }
  } catch { /* no spare */ }
  const dropHeld = () => {
    held = null;
    heldIn = null;
    heldFrom = undefined;
    try { spare?.removeItem(HELD_KEY); } catch { /* nothing held there */ }
  };
  const hold = (record, from) => {
    const text = JSON.stringify({ ...record, heldFrom: from });
    held = readRecord(text, road).record;
    heldFrom = from;
    heldIn = 'page';
    try { if (spare) { spare.setItem(HELD_KEY, text); if (spare.getItem(HELD_KEY) === text) heldIn = 'tab'; } } catch { /* the page's memory only */ }
    return false;
  };
  // The held copy brought up to what this computer has now (text, read as r).
  // Two cases keep a landing "Start over" in another tab meant to forget, rather than risk losing one: held when no
  // journey was on this computer yet or it had no landing (nothing there to see gone), and a copy held by a build from
  // before heldFrom (where it came from is not known, so it is put together with what is there).
  const inStep = (text, r) => {
    if (text === heldFrom || (r.fresh && r.why !== 'missing')) return; // unchanged, or nothing there to put it together with
    if (r.why === 'missing') { if (typeof heldFrom === 'string') dropHeld(); return; } // (forgotten there: "Start over")
    const from = heldFrom === undefined ? null : readRecord(heldFrom, road).record;
    const both = mergeHeld(from, held, r.record, road);
    if (!both || JSON.stringify(both) === JSON.stringify(r.record)) dropHeld(); // (forgotten, or all of it saved there)
    else hold(both, text);
  };
  return {
    read() {
      let text = null;
      try { text = storage ? storage.getItem(PROGRESS_KEY) : null; } catch { return held ?? last ?? freshRecord(road); }
      const r = readRecord(text, road);
      if (r.why !== 'newer') { last = r.record; lastText = text; }
      if (held) inStep(text, r);
      return held ?? last ?? r.record;
    },
    write(record) {
      if (!storage) return false;
      const text = JSON.stringify(record);
      let from = lastText;
      try {
        const there = storage.getItem(PROGRESS_KEY);
        // A newer build's record, written since this page opened: never overwritten.
        if (readRecord(there, road).why === 'newer') return hold(record, from);
        from = there;
        storage.setItem(PROGRESS_KEY, text);
        if (storage.getItem(PROGRESS_KEY) !== text) return hold(record, from);
      } catch { return hold(record, from); }
      dropHeld();
      last = readRecord(text, road).record;
      lastText = text;
      return true;
    },
    held: () => heldIn,
    clear() {
      dropHeld();
      last = null;
      lastText = null;
      try { if (!storage) return false; storage.removeItem(PROGRESS_KEY); return true; } catch { return false; }
    },
  };
}

// A landing this computer would not keep (progressStore held, or no storage at all): the words the debrief says,
// calmly, so the player knows before closing (drafts for Remy). held: 'tab' (kept while the tab stays open: the way
// back to the map keeps it) or anything else (the page's memory, or nothing: gone when the page goes).
export const UNSAVED_LANDING = Object.freeze({
  tab: 'Your browser wouldn’t save this landing. It’s kept until you close this tab.',
  page: 'Your browser wouldn’t save this landing, so it will be forgotten when you leave this page.',
});
// Where the touchdown's landing is held when this computer has not kept it: null when it has (or keeping it here was
// never wanted), 'tab' (the store held it there, or the tab's storage stands in for this computer's: standIn), else
// 'page'. saved: what the store's write said.
export const landingHeld = ({ saved, held, standIn = false }) => (saved ? (standIn ? 'tab' : null) : held === 'tab' ? 'tab' : 'page');
export const unsavedWords = (held) => (held === 'tab' ? UNSAVED_LANDING.tab : UNSAVED_LANDING.page);

// The touchdown, once a flight: landed(wasDown, isDown) is true only the first time the wheels go from up to down
// (isDown: touchdown and not airborne). A flight that starts already down (a chapter after the landing) never
// counts; a bounce or a go-around and a second touchdown count once.
export function createLandingWatch() {
  let noted = false;
  return { landed(wasDown, isDown) { if (noted || wasDown || !isDown) return false; noted = true; return true; } };
}
