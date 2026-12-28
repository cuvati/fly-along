// The start page: the map (docs/archive/2026-11-30-map-build-plan.md, stages 1b and 2; the look Remy approved on the stage
// 1a stills, docs/archive/2026-11-30-map-stage1/). A's poster chart with the flights' routes as flown, "you are here", the
// places not yet visited quieter, D's flight tickets in three groups (from here, fly again, the road ahead: only the
// first two can be boarded), "the time I have" chips, "Start somewhere else" (the other places visited), and a
// quiet "Settings and chapters" that opens the panel holding everything the old start page held (scene1/index.html
// #settings: your voice, the volumes, the window, the music, your music at cruise, the notifications, the keys, the
// credits, "Jump to a chapter", and "Start over"). Where you are, the places visited and the flights flown come
// from the saved record (src/progress.js, read by main.js). Stage 3: the three ways into every flight (gate to gate,
// join at cruise, just the arrival) on the tickets and the chart, and the postcards pinned on it.
//
// The ticket picked is always the flight the page has loaded: picking another one reloads the page with it
// (onPick: ?flight=<id>), as the old flight choice did, so the chapter list, the cruise playlist, the weather line
// and Board all belong to the picked flight. Board starts it by the way in chosen on its ticket.
//
// It is drawn once, on the 1440 x 900 stage scaled to the window like the cockpit (main.js fit); in a narrow
// window (style.css) the panel stacks above the chart (the postcards a row under it), and on a phone the chart is
// left out. Nothing on it moves: no animation frame, no timer. A chip re-sorts the tickets and chooses their ways
// in. Once a flight begins its chart, cards and tickets are taken off the page (leave), so a flight's frames never
// carry them.
//
// What it shows comes from src/map-list.js (the tickets, the chips, the ways in) and src/map-chart.js (the chart's
// places, routes, join points and where the cards go), fed by the flights' own data: scene1/flights.json, each
// flight.json's route and its chapter starts (jumps.json), the loaded flight's scenery file's weather line, the
// postcards in scene1/map/cards/ and the coastlines of the chart shown (its land file: scene1/map/land.json, the North
// Atlantic's). Every word on it is a draft for Remy.
// One chart per part of the world (Remy, 21 Dec 2026, the Panama form's Q26: "One chart per region"; scene1/flights.json
// map.charts): the page shows the chart that is home to where you are (src/map-chart.js chartOf: in St Maarten and
// Panama City "The Caribbean", everywhere else "The North Atlantic"), with the flights between two of its places, their
// places and the postcards of those places. The tickets are the whole road's, as ever: a ticket picked whose route is
// on the other chart is simply not drawn; "Start somewhere else" and flying are how you go to the other chart.
import { CHIPS, MAP_TIME_KEY, savedChip, chipText, ticketGroups, isSpecial, specialOffered, timeText, departureWord, overText, endOfRoad, otherPlaces, waysOf, barOf, fits, carryMinutes, carrySightOf, carryFrom, seatFlight, seatMinutes } from './map-list.js';
import { chartFor, chartFlights, chartModel, pathData, placeLabels, smallLakePoints, joinToGo, crossBar, placeCards, settleNames, joinMarked, besideLine, pinX, carryPlan } from './map-chart.js';
import { postcards, howFlown, wayOfPhase } from './progress.js';
import { cardPath } from './flights.js';
import { resolveWeather, weatherCard } from './weather.js';
import { loadFlight } from './airports.js';
import { defaultFlight } from './airlines.js';
import { loadScript, parseScript } from './script.js';
import { restartLandings } from './screenplay.js';

const SVG = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Today's weather line for a flight, from its scenery file (src/weather.js: its weather's card), or null.
export const weatherLine = (scenery) => weatherCard(resolveWeather(scenery?.weather));

// A flight's name on the map: "Nice → Paris Orly", by the catalogue's places.
export const flightName = (f, places) => `${places[f.departureAirport]?.name ?? f.departureAirport} → ${places[f.arrivalAirport]?.name ?? f.arrivalAirport}`;

// The three ways in, as the tickets name them (stage 1a's words: drafts for Remy).
export const WAY_WORDS = Object.freeze({ gate: 'Gate to gate', cruise: 'Join at cruise', arrival: 'Just the arrival' });
// A postcard's stamp (rule 6; 1a's words, drafts). (The red bar where you joined a flight on the chart has no words:
// the key says what it is.)
export const STAMPS = Object.freeze({ cruise: 'joined at cruise', arrival: 'joined for the arrival' });
// A stamp's words in two halves, split at the space nearest half its length ("joined at" / "cruise", "joined for" /
// "the arrival"): the first over the top of the postmark, the rest along its bottom.
export function stampHalves(words) {
  const sp = [...words.matchAll(/ /g)].map((m) => m.index);
  if (!sp.length) return [words, ''];
  const at = sp.reduce((a, b) => (Math.abs(b - words.length / 2) < Math.abs(a - words.length / 2) ? b : a));
  return [words.slice(0, at), words.slice(at + 1)];
}
// A postmark (Remy, 1 Dec: "A round postmark"): a ring in quiet ink, its words round the rim, the first half over the
// top and the rest along the bottom, both upright as a town's postmark is, a small aircraft in the middle (the rings worn, the
// words clean, to read at a laptop's size). 90 units across, its letters 14 (style.css sizes it from the text, so it grows with the floor in a small window). id: unique
// on the page (its arcs and its ink are referred to by id).
export function postmarkHtml(words, id) {
  const [top, bottom] = stampHalves(words);
  const a = `pm-${id}`;
  return `<svg class="postmark" viewBox="0 0 90 90" role="img" aria-label="${esc(words)}">`
    + `<defs><path id="${a}-t" d="M 13.5 45 A 31.5 31.5 0 0 1 76.5 45"/><path id="${a}-b" d="M 5 45 A 40 40 0 0 0 85 45"/>`
    + `<filter id="${a}-ink" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${id.length * 7}"/>`
    + `<feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 1.7"/><feComposite in="SourceGraphic" operator="in"/></filter></defs>`
    + `<g filter="url(#${a}-ink)"><circle class="ring" cx="45" cy="45" r="44"/><circle class="ring in" cx="45" cy="45" r="27.5"/>`
    + `<path class="plane" transform="translate(-5 -5)" d="M50 37.5c1.2 0 1.7 1.3 1.7 3v6.2l9.3 5.3v2.6l-9.3-2.8v6.3l2.8 2.1v2.1L50 61l-4.5 1.3v-2.1l2.8-2.1v-6.3l-9.3 2.8V52l9.3-5.3v-6.2c0-1.7.5-3 1.7-3z"/></g>`
    + `<text><textPath href="#${a}-t" startOffset="50%">${esc(top)} </textPath></text>`
    + `<text class="lo"><textPath href="#${a}-b" startOffset="50%">${esc(bottom)}</textPath></text></svg>`;
}
// How far beside a route flown before the pick is drawn (px), so its history shows (1a).
export const PICK_BESIDE = 6;
// The words by the bar where the pick's way in would join its route (1a's, drafts).
export const JOIN_WORDS = Object.freeze({ cruise: 'join here, at cruise', arrival: 'join here, for the arrival' });
// A ticket's bar (stage 3, 1a's look): the whole flight, a mark where the cruise and the arrival begin, the part
// its way in covers drawn strong (from where it joins to the gate), the part it skips quiet.
const pct = (x) => `${(100 * x).toFixed(1)}%`;
export function barHtml(flight, way, start = null) {
  const { from: wayFrom, marks } = barOf(flight, way);
  const from = Number.isFinite(start) ? start : wayFrom;
  return `<div class="bar" aria-hidden="true"><i style="left:${pct(from)}"></i>${marks.map((m) => `<b style="left:${pct(m)}"></b>`).join('')}</div>`;
}

// One ticket's HTML. t: a ticket (src/map-list.js ticketGroups: the way in the chip chose, and its minutes); have:
// the time you have (null: all day); picked: it is the flight loaded (full strength whatever its time, its weather
// line, its three ways in to pick from, and Board); way: the way in picked on it (null: the chip's); weather: its
// weather line or null. One rule for the time: a flight that fits (within the 15% grace) is bright, "a little over
// your time" when over; one that does not fit is quieter and says by how much. Every ticket that can be boarded
// has its bar, and its line and its stub say its way in. A ticket not yet open (t.open false: the road ahead) is
// quieter still and cannot be picked: it says where it opens ("opens when you reach Montréal"), or, when you have
// been there already, "start in Nice to board" (Remy, 13 Dec: "Start somewhere else" takes you there), and its whole
// flight's time. (Only a link, ?flight=, can load one: then it is the pick, with its ways and Board, for the tools
// and Remy's testing.)
export function ticketHtml(t, { places, have = null, picked = false, weather = null, way = null, visited = null } = {}) {
  const f = t.flight;
  const when = departureWord(f.label);
  const [from, to] = [places[f.departureAirport]?.name ?? f.departureAirport, places[f.arrivalAirport]?.name ?? f.arrivalAirport];
  const locked = t.open === false;
  const ways = waysOf(f);
  const chosen = (picked && ways.find((w) => w.way === way)) || { way: t.way ?? 'gate', minutes: t.minutes };
  const opens = visited?.has(f.departureAirport) ? `start in ${esc(from)} to board` : `opens when you reach ${esc(from)}`;
  const notes = [locked ? opens : null, locked && !picked ? null : overText(chosen.minutes, have)].filter(Boolean);
  const nw = (text) => `<span class="nw">${text}</span>`;
  const special = isSpecial(f) ? f.special : null;
  const cls = `ticket${special ? ' special' : ''}${picked ? ' sel' : ''}${locked && !picked ? ' locked' : ''}${!locked && !fits(chosen.minutes, have) && !picked ? ' nofit' : ''}`;
  const pid = `tk-${esc(f.id)}`; // (its parts' ids, for its radio's name: radioAttrs)
  const line = locked && !picked ? '' : `<span class="t-line" id="${pid}-line">${nw(WAY_WORDS[chosen.way] ?? WAY_WORDS.gate)}${when ? ` · ${nw(`${esc(when)} departure`)}` : ''}</span>`;
  // The picked ticket's ways in, each with its time, the chosen one selected: Board starts it.
  const pickWays = picked ? `<div class="t-ways" role="group" aria-label="Ways in">${ways.map((w) => `<button type="button" class="way${w.way === chosen.way ? ' on' : ''}" aria-pressed="${w.way === chosen.way}" data-way="${w.way}"><span>${WAY_WORDS[w.way]}</span><b>${timeText(w.minutes)}</b></button>`).join('')}</div>` : '';
  // The ticket reads in parts (a screen reader's): its main part is the radio, named by its own words (route, line,
  // notes, today's weather, time: radioAttrs), while Board and the ways in sit beside it in the ticket, buttons of
  // their own (a radio's children are not exposed as controls). The ticket's box draws the focus ring
  // (style.css .ticket:has(> .t-main:focus-visible)). (A ticket not yet open takes no focus, not even from a click:
  // tabindex only on the others.)
  // A special flight (flights.json's `special`; Remy, 8 Dec 2026: "A checkerboard ticket on the map, its card saying
  // what it holds"): its few words over the route, always, and once picked its card, what it holds, under its line;
  // the checkerboard is drawn on its stub's edge (style.css .ticket.special). Its words are drafts for Remy.
  const name = special ? `<span class="t-special" id="${pid}-special">${esc(special.name)}</span>` : '';
  const card = special && picked ? `<span class="t-card" id="${pid}-card">${esc(special.card)}</span>` : '';
  const parts = [name ? `${pid}-special` : null, `${pid}-route`, line ? `${pid}-line` : null, card ? `${pid}-card` : null, ...notes.map((_, i) => `${pid}-note${i}`), picked && weather ? `${pid}-wx` : null, `${pid}-time`];
  return `<div class="${cls}" data-flight="${esc(f.id)}" data-way="${chosen.way}">
      <div class="t-main"${radioAttrs(parts, picked, locked && !picked)}>${name}<span class="t-route" id="${pid}-route">${esc(from)} <span class="arr">→</span> ${esc(to)}</span>
        ${line}${card}${notes.map((n, i) => `<span class="t-note" id="${pid}-note${i}">${n}</span>`).join('')}${picked && weather ? `<span class="t-wx" id="${pid}-wx">Today: ${esc(weather.charAt(0).toLowerCase() + weather.slice(1))}</span>` : ''}${locked && !picked ? '' : barHtml(f, chosen.way)}</div>
      <div class="t-stub"><b id="${pid}-time">${timeText(chosen.minutes)}</b>${picked ? '<button id="start-full" type="button" class="go">Board</button>' : ''}</div>${pickWays}
    </div>`;
}
// A ticket's radio (its .t-main): checked when picked; named by the ids of its own words (aria-labelledby, so Board
// and the ways in beside it are not read into its name); focusable unless the ticket is not yet open (locked).
function radioAttrs(parts, picked, locked) {
  return ` role="radio" aria-checked="${picked}" aria-labelledby="${parts.filter(Boolean).join(' ')}"${locked ? ' aria-disabled="true"' : ` tabindex="${picked ? 0 : -1}"`}`;
}
// A ticket's radio, the element that takes the focus (its .t-main).
export const radioOf = (ticket) => ticket?.querySelector(':scope > .t-main[role="radio"]') ?? null;

// Stage 4, a flight left before its touchdown (rule 9): its ticket, first on the panel, and its words (drafts for
// Remy). The group's title; the ticket's line, by the phase of the chapter it restarts ("Carry on from the descent",
// and once its time left is known ", about 28 min to the gate": carryToGate);
// the words by the navy dot on the chart where it restarts.
export const CARRY_TITLE = 'Where you left off';
export const CARRY_FROM = Object.freeze({
  'cold-and-dark': 'the gate', 'before-start': 'the before start checklist', pushback: 'the pushback',
  'engine-start': 'the engine start', 'taxi-out': 'the taxi out', takeoff: 'the take-off', climb: 'the climb',
  cruise: 'the cruise', 'top-of-descent': 'the top of descent', descent: 'the descent', approach: 'the approach',
  landing: 'the landing',
});
// The ticket's line once its time left is known: where carrying on restarts and how long to the gate. Remy's words
// (18 Dec, the form: "Carry on: A then B", A being the build plan of 17 Dec's G1 sentence, "Carry on from the cruise,
// about 2 h 30 to the gate"); the time as the tickets write it (src/map-list.js timeText: "2 h 30", "28 min"). In two
// halves, each kept whole on its line (a narrow ticket wraps between them, after the comma).
export const carryToGate = (from, time) => [`Carry on from ${from},`, `about ${time} to the gate`];
// The line (one string: the screen reader's, the tests'): with its time left when known (minutes, src/map-list.js
// carryMinutes), else as before ("Carry on from the descent").
export const carryLineParts = (phase, minutes = null) => {
  const from = CARRY_FROM[phase] ?? 'where you left off';
  return Number.isFinite(minutes) ? carryToGate(from, timeText(minutes)) : [`Carry on from ${from}`];
};
export const carryLine = (phase, minutes = null) => carryLineParts(phase, minutes).join(' ');
export const CARRY_HERE = 'carry on here';
// "Nothing fits … yet. Closest: carry on Nice → Paris Orly, 28 min." when the closest is the flight to carry on (its
// time is from where it restarts, not the flight's own ticket's).
export const CARRY_CLOSEST = 'carry on';
// A carried flight's chapter starts (jumps, its jumps.json) with only the restart points the game itself would keep: one
// whose chapter has had a step added, moved or taken out since it was made is left out when the flight loads
// (src/screenplay.js restartLandings), and Board then restarts the chapter; so the ticket must not count its minutes
// from there. That is known only from the screenplay (a jumps.json older than it, or either still in the browser's store
// after the game was updated), read here only when the flight left (c) was past such a point: the page reads the same
// files for its Board. read(path): the flight's files; file: its flight.json. The screenplay not coming: as they are
// (Board says so for itself).
export async function jumpsThatFit(read, file, jumps, c) {
  if (!c?.restart || !Array.isArray(jumps?.restarts)) return jumps;
  try {
    const text = async (path) => read(path);
    const [{ flight }, script, airlines, { speakers }] = await Promise.all([
      loadFlight(text, { jumps: false, scenery: false }), loadScript(text, file),
      text('airlines.json').then(JSON.parse), text('speakers.json').then(JSON.parse),
    ]);
    const vars = defaultFlight(flight, airlines);
    const { steps, chapters } = parseScript(script, vars, { speakers });
    return { ...jumps, restarts: jumps.restarts.filter((r) => restartLandings([r], steps, chapters, vars).length > 0) };
  } catch { return jumps; }
}
// The carry-on ticket's HTML. c: the record's carry-on (src/progress.js carryOnOffered: { id, chapter, phase, way }),
// flight: its flight in the catalogue; minutes: its time left (src/map-list.js carryMinutes; null while its files
// are read: no time yet); picked: it is the selection (its Board restarts that chapter, and today's weather line
// shows as on the picked ticket); have: the time you have (the same rule for the time as every ticket). Its bar: the
// whole flight, the part still to fly strong.
export function carryTicketHtml(c, flight, { places, have = null, picked = false, minutes = null, weather = null } = {}) {
  const [from, to] = [places[flight.departureAirport]?.name ?? flight.departureAirport, places[flight.arrivalAirport]?.name ?? flight.arrivalAirport];
  const known = Number.isFinite(minutes);
  const over = known ? overText(minutes, have) : null;
  const cls = `ticket carry${picked ? ' sel' : ''}${known && !fits(minutes, have) && !picked ? ' nofit' : ''}`;
  const pid = `tc-${esc(flight.id)}`; // (its parts' ids: the flight's own ticket may be on the panel too, tk-…)
  const parts = [`${pid}-route`, `${pid}-line`, over ? `${pid}-note0` : null, picked && weather ? `${pid}-wx` : null, `${pid}-time`];
  return `<div class="${cls}" data-flight="${esc(flight.id)}" data-way="carry" data-chapter="${esc(c.chapter)}">
      <div class="t-main"${radioAttrs(parts, picked, false)}><span class="t-route" id="${pid}-route">${esc(from)} <span class="arr">→</span> ${esc(to)}</span>
        <span class="t-line" id="${pid}-line">${carryLineParts(c.phase, known ? minutes : null).map((part) => `<span class="nw">${esc(part)}</span>`).join(' ')}</span>${over ? `<span class="t-note" id="${pid}-note0">${over}</span>` : ''}${picked && weather ? `<span class="t-wx" id="${pid}-wx">Today: ${esc(weather.charAt(0).toLowerCase() + weather.slice(1))}</span>` : ''}${barHtml(flight, wayOfPhase(c.phase), known ? carryFrom(flight, minutes) : null)}</div>
      <div class="t-stub"><b id="${pid}-time">${known ? timeText(minutes) : ''}</b>${picked ? '<button id="carry-board" type="button" class="go">Board</button>' : ''}</div>
    </div>`;
}

// The line under "Fly again", once for the group (Remy, 1 Dec: "Once, under the title"): flying one of them again
// keeps you where you are.
export const stayLine = (placeName) => `you stay in ${placeName}`;

// The line at the end of the road, where no flight leaves from where you are (Remy's words, 30 Nov).
export const END_OF_ROAD = 'New flights are on their way.';

// The chips' minutes in words, for the line when nothing fits.
const IN_WORDS = { 30: 'half an hour', 60: 'an hour', 120: 'two hours', 240: 'four hours' };

// What Esc closes on the start page: the innermost thing open, one a press ('credits': the Credits screen, opened
// from the settings; 'start-over': the "Start over" question; 'settings': the settings panel), or null (nothing
// open, or the start page not showing: the briefing, a flight).
export function escCloses({ startShown, credits, startOver, settings }) {
  if (credits) return 'credits';
  if (!startShown) return null;
  if (startOver) return 'start-over';
  return settings ? 'settings' : null;
}

// Board's states (the review of 16 Dec, finding 4: Board looked ready before it could do anything, and a boarding that
// failed could not be tried again). 'loading': the page is still reading the flight (Board says so and does nothing);
// 'ready': Board starts it; 'boarding': pressed, the sound starting and the first recordings coming (Board says so
// until the briefing or the cockpit shows); 'failed': a plain line on the picked ticket says what went wrong, and
// Board tries again. Its words are drafts for Remy.
export const BOARD_WORDS = Object.freeze({ ready: 'Board', loading: 'Loading…', boarding: 'Boarding…', failed: 'Board' });
export const BOARD_FAILED = Object.freeze({
  load: 'The flight didn’t load. Check your connection, then press Board to try again.',
  sound: 'The sound didn’t start. Press Board to try again.',
});
// The button in each state: its words, and whether it waits (does nothing when pressed, drawn quieter).
export const boardLook = (state) => ({ label: BOARD_WORDS[state] ?? BOARD_WORDS.ready, waits: state === 'loading' || state === 'boarding' });
// Board's state from the page's side: look() its words, whether it waits, and the message (or null); ready(go): the
// page is ready, Board calls go(...); boarding(): pressed; failed(message, retry): what went wrong, Board calls retry()
// (null: go again); press(...args): Board pressed, true when it did something (never while it waits).
export function createBoardState() {
  let state = 'loading';
  let message = null;
  let retry = null;
  let go = null;
  const set = (s, m = null, r = null) => { state = s; message = m; retry = r; };
  return {
    look: () => ({ ...boardLook(state), state, message }),
    ready(fn) { go = fn; set('ready'); },
    boarding() { set('boarding'); },
    failed(m, r = null) { set('failed', m, r); },
    press(...args) {
      if (boardLook(state).waits) return false;
      if (state === 'failed' && retry) { retry(); return true; }
      if (!go) return false;
      go(...args);
      return true;
    },
  };
}

// doc: the page; flights, places, words, defaultId: the catalogue (src/flights.js; words: the map's own, { charts }); loaded: the flight this page
// plays (the ticket picked); journey: the saved record's { here, visited, flown } (src/progress.js: where you are, the
// places visited, the ids of the flights flown, a Set); start: the ICAO code of the road's start (a first visit's
// place, src/progress.js roadOf); read(flight, path): a file as text (flight null: scene1/'s own; src/flights.js
// flightReader); storage: localStorage, or null (the chip); onPick(id, how): another open ticket picked, by 'key'
// or 'pointer' (main.js reloads with it); onMove(icao): "Start somewhere else" picked a place visited (main.js saves
// the record and reloads); onStartOver(): "Start over" confirmed (main.js clears the record and reloads); picked:
// how the ticket now loaded was picked just before (after that reload: its ticket brought into view, and the focus
// back on it after a keyboard pick), or null. openRoad: no storage at all (src/progress.js openProgress): nothing is
// locked or "not yet visited", every flight can be boarded, as before the record (stage 1b). record, road (stage 3):
// the saved record itself and the road (src/progress.js), for the postcards and how each flight was flown; with
// none, Nice's card only and nothing flown. crew: "Let the crew fly" is the choice remembered (main.js): every time the
// map shows is the crew's (src/map-list.js seatFlight, seatMinutes; Remy, 18 Dec: the ticket follows your seat).
// Returns { drawing, ready(onBoard), boarding(), failed(message, retry), leave() }; onBoard(id, way): Board, with the
// way in chosen ('gate', 'cruise', 'arrival'), once ready() has it (Board says "Loading…" until then); boarding():
// pressed, Board says so and waits; failed(message, retry): the message on the picked ticket, and Board calls retry()
// (none: onBoard again).
// carry (stage 4): the flight left before its touchdown that the map offers (src/progress.js carryOnOffered), or
// null; carryFirst: its ticket is the selection when the page opens (the map's own pick, or its ticket picked just
// before: main.js), else the loaded flight's own ticket is. onPick(id, how, { carry }): carry, its ticket picked.
// Board on it: onBoard(id, 'carry').
export function createMap(doc, { flights, places, words, defaultId, loaded, journey, start, openRoad = false, record = null, road = null, read, storage = null, onPick, onMove, onStartOver, picked = null, carry = null, carryFirst = false, crew = false }) {
  const $ = (id) => doc.getElementById(id);
  // The catalogue's flights with your seat's times (its own entries kept for the carry-on's time left: carryMinutes
  // reads the helper's chapter timeline, then seatMinutes takes it to your seat).
  const catalogue = flights;
  flights = catalogue.map((f) => seatFlight(f, crew));
  const stage = $('map-stage');
  const panel = $('map-panel');
  const place = (icao) => places[icao] ?? { name: icao, country: '' };
  const here = journey.here;
  const visited = new Set(openRoad ? Object.keys(places) : journey.visited);
  // Every ticket boardable: no storage at all (openRoad), or an open road (the public browser trial, src/progress.js
  // roadOf allOpen: the journey, its postcards and "Start over" kept as ever).
  const boardAll = openRoad || !!road?.allOpen;
  const flown = journey.flown;
  // The chart shown: the one home to where you are (src/map-chart.js chartFor); on the open road, the loaded flight's
  // when it is not on that one (picking a ticket reloads the page with its flight, so the chart follows the pick);
  // its flights and the places they use.
  const sheet = chartFor(words.charts, here, loaded, boardAll);
  const sheetFlights = chartFlights(sheet, flights);
  const sheetPlaces = new Set(sheetFlights.flatMap((f) => [f.departureAirport, f.arrivalAirport]));
  // The postcards (one a place visited, stamped: src/progress.js postcards) and how each flight was flown, for the
  // chart; with no record (or no storage at all), the start's card only.
  const cards = record && road && !openRoad ? postcards(record, road) : [{ icao: start, stamp: null }];
  const how = (id) => (record && road && !openRoad ? howFlown(record, road, id) : null);
  let have = null;
  try { have = savedChip(storage?.getItem(MAP_TIME_KEY)); } catch { /* All day */ }
  const pickId = loaded.id;
  let wayPicked = null; // the way in picked on the picked ticket (null: the chip's choice)
  // The flight left before its touchdown (stage 4), its catalogue entry, and whether its ticket is the selection
  // (only when its flight is the one loaded: its Board restarts its chapter).
  const carryFlight = carry ? flights.find((f) => f.id === carry.id) ?? null : null;
  let carrySel = !!(carryFlight && carryFirst && carry.id === pickId);
  let carryMin = null; // its time left, once its flight's files are read (carryMinutes)
  // The way in Board starts: the picked ticket's, as drawn (the chip's choice, or the one picked on it).
  const chosenWay = () => panel.querySelector('.ticket.sel')?.dataset.way ?? 'gate';
  const board = createBoardState(); // Board's state: "Loading…" until the rest of the page is ready (main.js)
  let weather = null; // today's weather line for the flight loaded
  let chart = null; // the chart's places and routes, once the flights' files are read
  let lakeDots = []; // the small lakes (a dash's size), kept clear of the names: they read as a stroke beside one
  let left = false; // a flight began: nothing more is drawn

  // ---------- the tickets ----------
  // What has the focus in the panel, to give it back once the panel is drawn again (a chip, the chart loaded).
  function focusKey() {
    const a = doc.activeElement;
    if (!a || !panel.contains(a)) return null;
    // (A ticket's radio: its .t-main, radioOf.)
    const t = a.closest('.ticket');
    if (t && a === radioOf(t)) return t.classList.contains('carry') ? '.ticket.carry > .t-main' : `.ticket:not(.carry)[data-flight="${t.dataset.flight}"] > .t-main`;
    if (a.dataset.way && !a.dataset.flight) return `.t-ways [data-way="${a.dataset.way}"]`;
    if (a.dataset.minutes) return `.chip[data-minutes="${a.dataset.minutes}"]`;
    if (a.dataset.place) return `.m-move [data-place="${a.dataset.place}"]`;
    return a.id ? `#${a.id}` : null;
  }
  function drawPanel() {
    const keep = focusKey();
    const scrolled = panel.scrollTop;
    const groups = ticketGroups(flights, here, have, flown, { openRoad: boardAll, pick: pickId });
    const open = [...groups.fromHere, ...groups.flyAgain, ...groups.elsewhere];
    // Nothing open fits the time you have: one quiet line says so and names the closest.
    // (The flight to carry on counts too, once its time is known: stage 4.)
    // (Not said before the carry-on's time is known: it might fit.)
    const offered = [...(carryFlight && Number.isFinite(carryMin) ? [{ flight: carryFlight, minutes: carryMin, fits: fits(carryMin, have), carry: true }] : []), ...open];
    const none = have != null && offered.length && !offered.some((t) => t.fits) && !(carryFlight && !Number.isFinite(carryMin));
    const closest = none ? offered.reduce((a, b) => (b.minutes < a.minutes ? b : a), offered[0]) : null;
    const at = place(here);
    const begins = here === start;
    const isPick = (t) => t.flight.id === pickId && !carrySel;
    const ticket = (t) => ticketHtml(t, { places, have, visited, picked: isPick(t), way: isPick(t) ? wayPicked : null, weather: isPick(t) ? weather : null });
    // First, above "From here": the flight left before its touchdown (stage 4).
    const carried = carryFlight ? `<div class="m-group m-carry" role="radiogroup" aria-label="${esc(CARRY_TITLE)}"><span class="k">${esc(CARRY_TITLE)}</span>${carryTicketHtml(carry, carryFlight, { places, have, picked: carrySel, minutes: carryMin, weather: carrySel ? weather : null })}</div>` : '';
    const group = (rows, title, note = null) => (rows.length ? `<div class="m-group" role="radiogroup" aria-label="${esc(title)}"><span class="k">${esc(title)}</span>${note ? `<p class="m-stay">${esc(note)}</p>` : ''}${rows.map(ticket).join('')}</div>` : '');
    const elsewhere = otherPlaces(journey.visited, here, flights);
    panel.innerHTML = `
      <div class="m-top"><div><span class="k">You are in</span><h1>${esc(at.name)}</h1><p class="sub">${[at.country, begins ? 'where the road begins' : ''].filter(Boolean).map((w) => `<span class="nw">${esc(w)}</span>`).join(' · ')}</p></div>
        <button id="map-settings" type="button" class="m-link">Settings and chapters</button></div>
      <div class="m-time"><span class="k" id="map-time-title">The time I have</span><div class="chips" role="radiogroup" aria-labelledby="map-time-title">${CHIPS.map((c) => `<button type="button" class="chip${c.minutes === have ? ' on' : ''}" role="radio" aria-checked="${c.minutes === have}" data-minutes="${chipText(c.minutes)}">${esc(c.label)}</button>`).join('')}</div>
        ${none ? `<p class="m-none">Nothing fits in ${IN_WORDS[have] ?? `${have} minutes`} yet. Closest: <span class="nw">${closest.carry ? `${esc(CARRY_CLOSEST)} ` : ''}${esc(flightName(closest.flight, places))},</span> ${timeText(closest.minutes)}.</p>` : ''}</div>
      ${carried}
      ${endOfRoad(flights, here) ? `<div class="m-group m-end"><span class="k">From ${esc(at.name)}</span><p class="m-end-line">${esc(END_OF_ROAD)}</p></div>` : group(groups.fromHere, `From ${at.name}`)}
      ${group(groups.flyAgain, 'Fly again', stayLine(at.name))}
      ${group(groups.ahead, 'The road ahead')}
      ${group(groups.elsewhere, 'Elsewhere on the road')}
      ${elsewhere.length ? `<div class="m-move"><p class="mv-list"><span class="mv-k">Start somewhere else:</span>${elsewhere.map((p, i) => `<span class="mv-place${i ? '' : ' first'}"><button type="button" class="m-link" data-place="${esc(p)}">${esc(place(p).name)}</button></span>`).join('')}</p></div>` : ''}`;
    panel.scrollTop = scrolled;
    fitPanel();
    drawBoard();
    if (keep) panel.querySelector(keep)?.focus({ preventScroll: true });
  }
  // Board as its state says (its words, waiting or not), and what went wrong, if anything, on the picked ticket.
  // (aria-disabled, not disabled: a button that waits keeps the keyboard's focus.)
  // The line is drawn where it always was, under the ticket's own words (in its .t-main), but that part is the
  // ticket's radio, whose children a screen reader may treat as presentational and never announce: so the drawn line
  // is hidden from it (aria-hidden), and the same words go into an alert of their own beside the radio, in the ticket
  // itself, kept off the screen (style.css .t-board-said). Nothing drawn changes.
  function drawBoard() {
    const look = board.look();
    for (const b of panel.querySelectorAll('.go')) {
      b.textContent = look.label;
      b.classList.toggle('waits', look.waits);
      if (look.waits) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    }
    for (const line of panel.querySelectorAll('.t-board, .t-board-said')) line.remove();
    const ticket = look.message && panel.querySelector('.ticket.sel');
    const main = ticket && radioOf(ticket);
    if (main) {
      const line = doc.createElement('span');
      line.className = 't-board';
      line.setAttribute('aria-hidden', 'true');
      line.textContent = look.message;
      main.append(line);
      const said = doc.createElement('span');
      said.className = 't-board-said';
      said.setAttribute('role', 'alert');
      said.textContent = look.message;
      main.after(said);
    }
  }
  function pressBoard() {
    if (!left) board.press(pickId, chosenWay());
  }
  // A panel taller than the stage (New York with a carry-on): a soft fade at its foot while there is more below.
  function moreBelow() { panel.classList.toggle('more', panel.scrollHeight - panel.clientHeight - panel.scrollTop > 2); }
  // A panel a little taller than the stage (six flights to fly again, New York → Bermuda's stage 1): its tickets drawn
  // a little closer together (style.css .map-panel.snug) so the whole of it shows, "Start somewhere else" too; only a
  // panel still taller than that scrolls, with its fade. Seven flights (the autumn valley's stage 5: Nice → Innsbruck
  // ahead or to fly again, beside the six) need a second step, closer still (style.css .map-panel.snugger); eight
  // (Bermuda → St Maarten, 19 Dec 2026) a third (.map-panel.snuggest); ten (St Maarten → Panama City on the map, 22 Dec
  // 2026: in Panama City, every flight flown) a last one, the tickets not picked without their second line
  // (.map-panel.briefest).
  function fitPanel() {
    // (Over by more than a pixel: the first visit on a small laptop, 1024 x 640, two tickets from Nice, is 2 px over.)
    panel.classList.remove('snug', 'snugger', 'snuggest', 'briefest');
    for (const step of ['snug', 'snugger', 'snuggest', 'briefest']) if (panel.scrollHeight - panel.clientHeight > 1) panel.classList.add(step);
    moreBelow();
  }
  panel.addEventListener('scroll', moreBelow, { passive: true });
  const openIds = new Set((boardAll ? flights.map((f) => f.id) : [...flights.filter((f) => f.departureAirport === here).map((f) => f.id), ...flown])
    .filter((id) => specialOffered(flights.find((f) => f.id === id), flown, boardAll)));
  // The special flights (flights.json's `special`): their routes are their own flights' (drawRoutes).
  const specials = new Set(flights.filter(isSpecial).map((f) => f.id));
  // A ticket picked: another flight's reloads the page with it; the loaded flight's own ticket, or its carry-on's,
  // is selected in place (stage 4: the two tickets of the flight loaded).
  const pick = (ticket, how) => {
    const id = ticket?.dataset.flight;
    const isCarry = !!ticket?.classList.contains('carry');
    if (!id || !openIds.has(id)) return;
    if (id !== pickId) { onPick?.(id, how, { carry: isCarry }); return; }
    if (isCarry === carrySel || (isCarry && !carryFlight)) return;
    carrySel = isCarry;
    drawPanel();
    drawPick();
    radioOf(panel.querySelector('.ticket.sel'))?.focus({ preventScroll: true });
  };
  panel.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) {
      have = savedChip(chip.dataset.minutes);
      try { storage?.setItem(MAP_TIME_KEY, chipText(have)); } catch { /* not remembered */ }
      wayPicked = null; // the chip chooses the way in again
      drawPanel();
      drawPick();
      panel.querySelector('.chip.on')?.focus();
      return;
    }
    // One of the picked ticket's ways in: chosen (its stub, its bar and its join point on the chart follow).
    const wayButton = e.target.closest('.t-ways [data-way]');
    if (wayButton) {
      wayPicked = wayButton.dataset.way;
      drawPanel();
      drawPick();
      panel.querySelector(`.t-ways [data-way="${wayPicked}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('#map-settings')) { openSettings(true); return; }
    if (e.target.closest('.go')) { pressBoard(); return; }
    const to = e.target.closest('.m-move [data-place]')?.dataset.place;
    if (to) { if (visited.has(to) && to !== here) onMove?.(to); return; }
    // (A click anywhere on an open ticket gives its radio the focus, as on the whole ticket before it read in parts;
    // one not yet open takes none: no tabindex.)
    const ticket = e.target.closest('.ticket');
    const radio = radioOf(ticket);
    if (radio?.hasAttribute('tabindex') && doc.activeElement !== radio) radio.focus({ preventScroll: true, focusVisible: false });
    pick(ticket, 'pointer');
  });
  // The keyboard, as in a group of radio buttons: the arrows move between the open tickets (Down and Right on, Up
  // and Left back, round the ends), Home and End to the first and the last; Enter or Space picks one.
  panel.addEventListener('keydown', (e) => {
    const t = e.target.closest?.('.ticket');
    if (!t || e.target !== radioOf(t)) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(t, 'key'); return; }
    const all = [...panel.querySelectorAll('.ticket')].map(radioOf).filter((r) => r && r.getAttribute('aria-disabled') !== 'true');
    const i = all.indexOf(e.target), n = all.length;
    if (i === -1) return; // (a ticket not yet open never has the focus; just in case)
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1 + n, ArrowLeft: i - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = all[to % n];
    e.target.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  });

  // ---------- the settings ----------
  // Which flight its chapters and its cruise music are for: the picked one.
  if ($('chapter-list-flight')) $('chapter-list-flight').textContent = flightName(loaded, places);
  if ($('playlist-flight')) $('playlist-flight').textContent = `on ${flightName(loaded, places)}`;
  const settings = $('settings');
  function openSettings(open) {
    settings.hidden = !open;
    panel.hidden = open;
    stage.classList.toggle('settings-open', open); // the chart quieter behind it, its names and routes away
    (open ? $('settings-close') : $('map-settings'))?.focus();
  }
  $('settings-close').addEventListener('click', () => openSettings(false));
  // "Start over": the journey forgotten after a yes (an in-page question: the browser's own would block the page).
  // Only the record goes (main.js onStartOver); every setting stays.
  // (With no storage at all there is no journey to forget: no "Start over".)
  if (openRoad && $('start-over-ask')) $('start-over-ask').closest('.start-over').hidden = true;
  const askOver = (open) => {
    if (!$('start-over-confirm')) return;
    $('start-over-confirm').hidden = !open;
    $('start-over-ask').hidden = open;
    (open ? $('start-over-no') : $('start-over-ask'))?.focus({ preventScroll: true });
    // The question in view (only as far as needed: the panel's heading stays when it can).
    if (open) $('start-over-confirm').scrollIntoView({ block: 'nearest' });
  };
  if ($('start-over-q')) $('start-over-q').textContent = `Start again in ${place(start).name}? The places you have visited and the flights you have flown are forgotten. Your settings stay as they are.`;
  $('start-over-ask')?.addEventListener('click', () => askOver(true));
  $('start-over-no')?.addEventListener('click', () => askOver(false));
  $('start-over-yes')?.addEventListener('click', () => onStartOver?.());
  // Esc closes the innermost thing open (escCloses), the focus back on the button that opened it. (The playtest
  // note's box keeps its own keys: src/playtest-notes.js. In a flight the start page is hidden: Esc is the pause.)
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || e.repeat) return; // one thing a press: a held key closes no more
    const shut = escCloses({
      startShown: !$('start')?.hidden,
      credits: !!$('credits') && !$('credits').hidden,
      startOver: !!$('start-over-confirm') && !$('start-over-confirm').hidden,
      settings: !settings.hidden,
    });
    if (!shut) return;
    e.preventDefault();
    if (shut === 'credits') $('credits-back').click(); // (src/ui.js: the start page again, the focus on Credits)
    else if (shut === 'start-over') askOver(false);
    else openSettings(false);
  });

  // ---------- the chart ----------
  // The words by the pick's bar for each way in, and for carrying on when the pick has a carry-on (stage 4).
  const JOIN_HERE = carryFlight && carry.id === pickId ? { ...JOIN_WORDS, carry: CARRY_HERE } : JOIN_WORDS;
  // The carry-on on its route (src/map-chart.js carryPlan): the navy dot where it restarts, kept clearly apart from the
  // places' dots (DOT_GAP px, the strong part still showing between them) and from the halo of where you are
  // (HALO_GAP), the stretches before it, the rest; null for any other route.
  const DOT_GAP = 26, HALO_GAP = 36;
  const carryPlanOf = (r) => (r?.joins?.carry && carryFlight?.id === r.id
    ? carryPlan(r.points, r.joins.carry.at, carry.way !== 'gate' ? r.joins[carry.way]?.at ?? null : null, { start: r.from === here ? HALO_GAP : DOT_GAP, end: r.to === here ? HALO_GAP : DOT_GAP })
    : null);
  const svg = $('map-chart');
  const el = (name, attrs = {}, text = null) => {
    const n = doc.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text != null) n.textContent = text;
    return n;
  };
  // The routes (stage 3): each as flown, or not yet; a flight joined partway (and never flown gate to gate) shows the
  // stretch it skipped faint, and a short red bar where you joined (1a's look; no words: the key says what it is),
  // only when that is far enough from both its places to read as a mark on the route (joinMarked). The pick is drawn
  // over it (drawPick), or beside it when it has a history to keep in view: from where its way in joins, with a navy
  // bar there and "join here, …" (again only clear of its places).
  let layers = null; // the chart's layers: leaders, routes, marks, pick, places
  let routeKinds = []; // [{ id, kinds }]: what each route shows, for the key
  let marks = []; // the bars where you joined: { id, at, angle, kind, label, text }
  let pickMark = null; // the bar where the pick joins, or null (gate to gate)
  function markEl(m) {
    // (Where a flight carries on, stage 4: a navy dot on its route, ringed in paper, so it reads at a laptop's size.)
    if (m.kind === 'cy') {
      const g = el('g', { class: 'mark cy', 'data-flight': m.id });
      m.text = m.label ? el('text', {}, m.label) : null;
      g.append(el('circle', { class: 'halo', cx: m.at[0].toFixed(1), cy: m.at[1].toFixed(1), r: 9 }), el('circle', { class: 'mk', cx: m.at[0].toFixed(1), cy: m.at[1].toFixed(1), r: 6 }), ...(m.text ? [m.text] : []));
      return g;
    }
    const d = crossBar(m.at, m.angle, 8);
    const g = el('g', { class: `mark ${m.kind}`, 'data-flight': m.id });
    m.text = m.label ? el('text', {}, m.label) : null;
    g.append(el('path', { class: 'halo', d }), el('path', { class: 'mk', d }), ...(m.text ? [m.text] : []));
    return g;
  }
  function drawRoutes() {
    routeKinds = [];
    const paths = [];
    marks = [];
    for (const r of chart.routes) {
      // (A special flight's route is its own flight's, the same way: drawn only as the pick, drawPick.)
      if (specials.has(r.id)) continue;
      const hw = how(r.id);
      const base = r.from === here ? 'onward' : openRoad ? 'other' : hw ? 'flown' : boardAll ? 'other' : 'ahead'; // (the trial's road: nothing "not yet open")
      const join = hw && hw !== 'gate' ? r.joins?.[hw] : null;
      if (join) {
        paths.push(el('path', { class: 'rt skipped', d: pathData(join.before), 'data-flight': r.id }), el('path', { class: `rt ${base}`, d: pathData(join.after), 'data-flight': r.id }));
        const marked = joinMarked(join, r.points);
        if (marked) marks.push({ id: r.id, at: join.at, angle: join.angle, kind: 'jn', label: null });
        routeKinds.push({ id: r.id, kinds: [base, 'skipped', ...(marked ? ['joined'] : [])] });
      } else {
        paths.push(el('path', { class: `rt ${base}`, d: pathData(r.points), 'data-flight': r.id }));
        routeKinds.push({ id: r.id, kinds: [base] });
      }
    }
    layers.routes.replaceChildren(...paths);
    layers.marks.replaceChildren(...marks.map(markEl));
  }
  // The pick, over its route: the whole of it gate to gate, else from where its way in joins (a navy bar there, "join
  // here, …", when that is clear of its places), the stretch it skips drawn as every skipped stretch is (the key's
  // "skipped"), whether or not there is room for a bar. A route flown before keeps its history in view: the pick is
  // drawn beside it (1a), not over it. Again when the chip or a way in changes the way.
  let pickKinds = []; // what the pick's route shows, for the key
  function drawPick() {
    if (!chart || left) return;
    const r = chart.routes.find((x) => x.id === pickId);
    const way = chosenWay();
    const plan = way === 'carry' ? carryPlanOf(r) : null;
    const own = [...layers.routes.querySelectorAll('.rt')].filter((n) => n.dataset.flight === pickId);
    // (Its red bar from a flight before, too, while it is carried on.)
    for (const n of layers.marks.querySelectorAll('.mark')) if (n.dataset.flight === pickId) n.style.display = plan ? 'none' : '';
    if (plan) {
      // Carrying on (stage 4): on its own route (its earlier history out of view while it is picked), the stretch
      // skipped before where it was first joined, the stretch flown since, then the rest strong from the navy dot.
      for (const n of own) n.style.display = 'none';
      pickMark = { id: pickId, at: plan.mark, kind: 'cy', label: CARRY_HERE };
      const path = (cls, pts) => (pts?.length > 1 ? [el('path', { class: `rt ${cls}`, d: pathData(pts), 'data-flight': r.id })] : []);
      const parts = [...path('skipped', plan.skipped), ...path('flown', plan.flown), ...path('pick', plan.ahead)];
      // (Where it was first joined, its red bar, as every flight joined partway has, when it shows: joinMarked.)
      const jn = plan.join && joinMarked({ at: plan.join }, r.points) ? r.joins[carry.way] : null;
      layers.pick.replaceChildren(...parts, ...(jn ? [markEl({ id: pickId, at: jn.at, angle: jn.angle, kind: 'jn', label: null })] : []), markEl(pickMark));
      pickKinds = ['pick', ...(plan.skipped ? ['skipped'] : []), ...(plan.flown ? ['flown'] : []), ...(jn ? ['joined'] : [])];
    } else {
      const join = way !== 'gate' ? r?.joins?.[way] : null;
      pickMark = join && joinMarked(join, r.points) ? { id: pickId, at: join.at, angle: join.angle, kind: 'tk', label: JOIN_HERE[way] } : null;
      const history = !!(r && how(r.id));
      const line = r ? (join ? join.after : r.points) : null;
      // (Partway with no history: the route's own line gives way to the stretch skipped and the pick.)
      const skips = join && !history;
      for (const n of own) n.style.display = skips ? 'none' : '';
      const skipped = skips ? [el('path', { class: 'rt skipped', d: pathData(join.before), 'data-flight': r.id })] : [];
      layers.pick.replaceChildren(...skipped, ...(r ? [el('path', { class: 'rt pick', d: pathData(history ? besideLine(line, PICK_BESIDE) : line), 'data-flight': r.id })] : []), ...(pickMark ? [markEl(pickMark)] : []));
      // The key: what shows (the pick drawn whole over its route hides it; a route from here is the pick today, so "from
      // here" is not in the key: Remy's critic read it as "the route from where you are").
      pickKinds = [...(r ? ['pick'] : []), ...(skipped.length ? ['skipped'] : []), ...(history ? (routeKinds.find((k) => k.id === pickId)?.kinds ?? []) : [])];
    }
    const key = $('map-key');
    const before = `${key.offsetWidth}x${key.offsetHeight}`;
    drawKey();
    // The key grew or shrank (a chip or a way in changed what shows): everything is placed again clear of it.
    if (blocks.length && `${key.offsetWidth}x${key.offsetHeight}` !== before) layout();
    else placePickMark();
  }
  // The key: what the chart shows now, and the postcards to come. Again after every layout() (the pick's words may
  // have found room, or lost it: "join here" is in the key only when its bar has no words).
  function drawKey() {
    // ("from here": the other flights leaving where you are, beside the pick; only where two or more leave, Nice since
    // the autumn valley's stage 5. Stage 1b's words, out of the key while the route from here was always the pick.)
    const drawn = new Set([...routeKinds.filter((k) => k.id !== pickId).flatMap((k) => k.kinds), ...pickKinds]);
    if (pickMark && !joinSpots[chosenWay()]) drawn.add(chosenWay() === 'carry' ? 'carryhere' : 'joinhere');
    const L = [['pick', 'your pick'], ['joinhere', 'join here'], ['carryhere', CARRY_HERE], ['onward', 'from here'], ['other', 'other flights'], ['flown', 'flown'], ['skipped', 'skipped'], ['joined', 'where you joined'], ['ahead', 'not yet open']].filter(([c]) => drawn.has(c));
    // (The places on the road: the trial's road leaves some of the catalogue's out.)
    // (The chart's places: its postcards to come, those of another chart on that one.)
    const toCome = openRoad ? 0 : sheetPlaces.size - cards.filter((c) => sheetPlaces.has(c.icao)).length;
    const html = `<p class="legend">${L.map(([c, t]) => `<span class="lgi"><span class="lg ${c}"></span>${esc(t)}</span>`).join(' ')}</p>${toCome > 0 ? `<p class="tocome">${toCome === 1 ? '1 postcard to come' : `${toCome} postcards to come`}</p>` : ''}`;
    if ($('map-key').innerHTML !== html) $('map-key').innerHTML = html;
  }
  // The places: a dot each, its name and code (and "You are here") beside it, clear of the routes and the panels.
  let blocks = [];
  function drawPlaces(layer) {
    blocks = chart.places.map((p) => {
      const isHere = p.icao === here;
      const seen = visited.has(p.icao);
      const g = el('g', { class: `pl${isHere ? ' here' : ''}${seen ? '' : ' unvisited'}`, transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`, 'data-place': p.icao });
      if (isHere) g.append(el('circle', { class: 'halo', r: 22 }), el('circle', { class: 'ring', r: 14 }));
      g.append(el('circle', { class: 'dot', r: isHere ? 7 : 5.5 }));
      const lines = [...(isHere ? [['you', 'You are here']] : []), ['nm', p.name], ['code', p.icao], ...(seen ? [] : [['nv', 'not yet visited']])];
      const texts = lines.map(([cls, t]) => el('text', { class: cls }, t));
      g.append(...texts);
      layer.append(g);
      return { p, texts, isHere };
    });
  }
  // The postcards (stage 3; the look of the 1a stills): one a place visited, the game's own windscreen still of it
  // (scene1/flights.json places' card, scene1/map/cards/), its name, and its stamp on the card's paper ("joined at
  // cruise", "joined for the arrival": rule 6); the card of where you are with a navy edge; a thin line to its place.
  // Pinned by layout() as near their places as the chart allows; in a stacked window, a row under the chart.
  let cardEls = [];
  const MANY_CARDS = 7;
  function drawCards() {
    const box = $('map-cards');
    if (!box) return;
    cardEls = cards.filter((c) => places[c.icao]?.card && sheetPlaces.has(c.icao)).map((c, i) => {
      const fig = doc.createElement('figure');
      fig.className = `mcard${c.icao === here ? ' herecard' : ''}${c.stamp ? ' stamped' : ''}`;
      fig.dataset.place = c.icao;
      fig.style.setProperty('--tilt', `${i % 2 ? 1.5 : -1.5}deg`);
      fig.innerHTML = `<div class="pic"><img src="${esc(cardPath(places[c.icao].card))}" alt="" width="188" height="106"></div><figcaption><span class="cn">${esc(place(c.icao).name)}</span>${c.stamp ? `<span class="stamp">${postmarkHtml(STAMPS[c.stamp], c.icao)}</span>` : ''}</figcaption><i class="pin"></i>`;
      return { c, fig };
    });
    // Seven postcards or more (Bermuda → St Maarten's eighth place, 19 Dec 2026): each a little smaller (style.css
    // .map-cards.many), eight smaller again (.most), so they find room round the crowded New York, Bermuda and St Maarten.
    box.classList.toggle('many', cardEls.length >= MANY_CARDS);
    box.classList.toggle('most', cardEls.length >= MANY_CARDS + 1);
    box.replaceChildren(...cardEls.map((x) => x.fig));
  }
  // Where everything on the chart goes: each place's name (measured, clear of the routes, the dots, the panels and
  // the title where they lie over the chart, by its own dot), then the postcards clear of the names, then the names
  // again clear of the cards (where they were when they can), then the pick's words. Again when the window's size changes (the text grows in a small window, style.css).
  let taken = []; // what the pick's words must keep clear of, on the stage
  let dotsAt = []; // the places' dots: a label is never nearer another place's than its own (placeLabels dots)
  let joinSpots = {}; // way -> the room kept for the pick's "join here, …" (layout)
  let routePoints = [];
  let lineHeight = 19;
  function layout() {
    if (!chart || !blocks.length || left) return;
    const size = parseFloat(getComputedStyle(blocks[0].texts.find((t) => t.getAttribute('class') === 'nm')).fontSize) || 15;
    const line = lineHeight = Math.ceil(size * 1.25);
    const width = (t) => t.getComputedTextLength?.() || t.textContent.length * size * 0.62; // (a hidden page measures nothing: about 0.62 em a letter)
    const items = blocks.map(({ p, texts, isHere }) => ({ id: p.icao, x: p.x, y: p.y, w: Math.max(...texts.map(width)) + 4, h: texts.length * line + 2, gap: isHere ? 26 : 13, prefer: p.label ?? undefined }));
    const points = [...lakeDots]; // the small lakes, then the routes (the cards may lie over a lake, never a route)
    for (const r of chart.routes) {
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
        for (let k = 0; k < n; k++) points.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
      }
    }
    // (Stacked in a narrow window, the panels are above or below the chart, not over it.)
    const over = (node) => node && !node.hidden && node.offsetWidth && getComputedStyle(node).position === 'absolute';
    const box = (node) => (over(node) ? { l: node.offsetLeft, t: node.offsetTop, r: node.offsetLeft + node.offsetWidth, b: node.offsetTop + node.offsetHeight } : null);
    // (Where you are, its halo: the cards keep off it too.)
    const rects = [box(panel), box(stage.querySelector('.map-title')), box($('map-key')), ...chart.places.map((p) => { const s = p.icao === here ? 24 : 9; return { l: p.x - s, t: p.y - s, r: p.x + s, b: p.y + s, owner: p.icao, dot: true }; })].filter(Boolean);
    dotsAt = chart.places.map((p) => ({ id: p.icao, x: p.x, y: p.y }));
    // Where you are last (its block is the biggest: placed first it pushed its neighbours off their own sides). Then the room for the pick's "join here, …" at each of its ways'
    // join points (both kept, so a chip or a way picked moves nothing else: placePickMark uses the one it needs).
    const pickRoute = chart.routes.find((r) => r.id === pickId);
    const joinItems = Object.entries(JOIN_HERE).flatMap(([way, label]) => {
      // (Carrying on: always its dot, kept clear of the places: carryPlanOf.)
      const j = way === 'carry' ? (carryPlanOf(pickRoute) ? { at: carryPlanOf(pickRoute).mark } : null) : pickRoute?.joins?.[way];
      return j && (way === 'carry' || joinMarked(j, pickRoute.points)) ? [{ id: `join-${way}`, x: j.at[0], y: j.at[1], w: label.length * Math.max(14, size === 15 ? 14 : size) * 0.62 + 4, h: line + 2, gap: 14, byDot: false }] : [];
    });
    const order = [...[...items].sort((a, b) => (a.id === here) - (b.id === here)), ...joinItems];
    const nameBoxes = (named) => Object.entries(named).map(([id, b]) => ({ l: b.l, t: b.t, r: b.r, b: b.b, owner: id, name: true }));
    const isName = ([id]) => !id.startsWith('join-');
    // The names where they would go on a chart with no cards; then the postcards, pinned as near their places as the
    // chart allows, clear of the panels, the routes, the dots, those names and each other, their lines crossing no
    // name (not in a stacked window: there they are a row under the chart); then the names again, clear of the cards
    // and their lines too (mostly where they were: the cards kept clear of them).
    const pinned = !stacked.matches;
    const leaders = [];
    const leaderPoints = [];
    const firstSides = {};
    let firstBoxes = {};
    if (pinned && cardEls.length) {
      const first = placeIn(order, rects, points);
      for (const [id, b] of Object.entries(first)) firstSides[id] = b.side;
      firstBoxes = first;
      const at = Object.fromEntries(chart.places.map((p) => [p.icao, p]));
      // The cards placed together, the set that crosses least (src/map-chart.js placeCards), where you are first.
      const asCard = ({ c, fig }) => ({ id: c.icao, x: at[c.icao]?.x ?? 0, y: at[c.icao]?.y ?? 0, w: fig.offsetWidth || 204, h: fig.offsetHeight || 146 });
      const hereFirst = (list) => [...list].sort((a, b) => (b.c.icao === here) - (a.c.icao === here));
      const spots = placeCards(hereFirst(cardEls).map(asCard), { rects: [...rects, ...nameBoxes(first)], points: points.slice(lakeDots.length) });
      for (const { c, fig } of cardEls) {
        const s = spots[c.icao], p = at[c.icao];
        if (!s || !p) { fig.hidden = true; continue; }
        fig.hidden = false;
        fig.style.left = `${s.l.toFixed(0)}px`;
        fig.style.top = `${s.t.toFixed(0)}px`;
        const from = [pinX(s, p.x), s.t + 2]; // (its pin, on its top edge, above its place as near as it can)
        fig.querySelector('.pin')?.style.setProperty('left', `${(from[0] - s.l - 7).toFixed(0)}px`);
        leaders.push(el('path', { class: 'ld', d: pathData([from, [p.x, p.y]]), 'data-place': c.icao }));
        const n = Math.ceil(Math.hypot(p.x - from[0], p.y - from[1]) / 3);
        for (let k = 0; k <= n; k++) leaderPoints.push([from[0] + ((p.x - from[0]) * k) / n, from[1] + ((p.y - from[1]) * k) / n]);
      }
    } else for (const { fig } of cardEls) { fig.hidden = false; fig.style.left = ''; fig.style.top = ''; }
    layers.leaders.replaceChildren(...leaders);
    const cardRects = pinned ? cardEls.filter(({ fig }) => !fig.hidden).map(({ fig }) => ({ l: fig.offsetLeft - 12, t: fig.offsetTop - 14, r: fig.offsetLeft + fig.offsetWidth + 12, b: fig.offsetTop + fig.offsetHeight + 12, card: true })) : [];
    // Each name stays exactly where it went first when that is still clear of the cards and their lines (the cards
    // were placed clear of it); only the others are placed again, clear of those kept too.
    const hits = (b) => cardRects.some((r) => b.l < r.r && r.l < b.r && b.t < r.b && r.t < b.b) || leaderPoints.some(([x, y]) => x > b.l - 4 && x < b.r + 4 && y > b.t - 4 && y < b.b + 4);
    const kept = Object.fromEntries(Object.entries(firstBoxes).filter(([id, b]) => !id.startsWith('join-') && !hits(b))); // (the pick's words always again, after the names: a name moved by a card has the first say, stage 4)
    const names = settleNames(order, { kept, sides: firstSides, here, obstacles: [...rects, ...cardRects], points: [...points, ...leaderPoints], place: placeIn });
    // (Only where it is clear of everything: else the bar or the dot has no words, and the key says what it is.)
    // (Carrying on, the words also only beside its dot, never pushed far off where they would read as another place's.)
    // (and far nearer its dot than any place's dot, twice as near and 16 px more, so they never read as a place's label:
    // review round 2).
    const gapTo = (b, x, y) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));
    const nearDot = (id, b) => { const it = joinItems.find((j) => j.id === id); if (!it || id !== 'join-carry') return true; const own = gapTo(b, it.x, it.y); return own <= 24 && dotsAt.every((d) => gapTo(b, d.x, d.y) > Math.max(own * 2, own + 16)); };
    joinSpots = Object.fromEntries(Object.entries(names).filter(([id, b]) => id.startsWith('join-') && b.cost === 0 && nearDot(id, b)).map(([id, b]) => [id.slice(5), b]));
    for (const { p, texts } of blocks) {
      const at = names[p.icao];
      const x = (at.anchor === 'start' ? at.l + 2 : at.anchor === 'end' ? at.r - 2 : (at.l + at.r) / 2) - p.x;
      texts.forEach((t, i) => {
        t.setAttribute('x', x.toFixed(1));
        t.setAttribute('y', (at.t - p.y + size * 0.95 + i * line).toFixed(1));
        t.setAttribute('text-anchor', at.anchor);
      });
    }
    const nameRects = nameBoxes(Object.fromEntries(Object.entries(names).filter(isName)));
    routePoints = [...points, ...leaderPoints];
    taken = [...rects, ...nameRects, ...cardRects];
    placePickMark();
    drawKey(); // (whether the pick's words found room: the key's "join here")
  }
  // Labels placed on the stage (or the stacked chart's own view): placeLabels, shifted by the view.
  function placeIn(items, rects, points, { byOwnDot = true } = {}) {
    const shift = (r) => ({ ...r, l: r.l - view.x, r: r.r - view.x, t: r.t - view.y, b: r.b - view.y });
    const placed = placeLabels(items.map((it) => ({ ...it, x: it.x - view.x, y: it.y - view.y })), { rects: rects.map(shift), points: points.map(([x, y]) => [x - view.x, y - view.y]), stage: { w: view.w, h: view.h }, dots: byOwnDot ? dotsAt.map((d) => ({ ...d, x: d.x - view.x, y: d.y - view.y })) : [] });
    return Object.fromEntries(Object.entries(placed).map(([id, b]) => [id, { ...b, l: b.l + view.x, r: b.r + view.x, t: b.t + view.y, b: b.b + view.y }]));
  }
  // The pick's words ("join here, …") beside its bar, in the room layout() kept for them.
  function placePickMark() {
    const m = pickMark;
    if (!m?.text) return;
    const size = parseFloat(getComputedStyle(m.text).fontSize) || 14;
    const b = joinSpots[chosenWay()];
    m.text.style.display = b ? '' : 'none';
    if (!b) return;
    m.text.setAttribute('x', ((b.anchor === 'start' ? b.l + 2 : b.anchor === 'end' ? b.r - 2 : (b.l + b.r) / 2)).toFixed(1));
    m.text.setAttribute('y', (b.t + size * 0.95).toFixed(1));
    m.text.setAttribute('text-anchor', b.anchor);
  }
  // Its size: the 1440 x 900 stage scaled into the window like the cockpit's (--fit on #start, which also raises the
  // smallest text, style.css --floor); in a narrow window (style.css's stacked map) the chart alone, the window's
  // width, closed in on the places (its viewBox) so they read larger.
  const stacked = doc.defaultView.matchMedia('(max-width: 899.98px), (max-height: 559.98px)');
  let view = { x: 0, y: 0, w: 1440, h: 900 };
  function fitMap() {
    const { clientWidth: w, clientHeight: h } = doc.documentElement;
    view = { x: 0, y: 0, w: 1440, h: 900 };
    if (stacked.matches && chart) {
      const xs = chart.places.map((p) => p.x), ys = chart.places.map((p) => p.y);
      const x0 = Math.max(0, Math.min(...xs) - 200), y0 = Math.max(0, Math.min(...ys) - 130);
      view = { x: x0, y: y0, w: Math.min(1440, Math.max(...xs) + 120) - x0, h: Math.min(900, Math.max(...ys) + 120) - y0 };
    }
    svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    const scale = stacked.matches ? w / view.w : Math.min(w / 1440, h / 900);
    $('start').style.setProperty('--fit', Math.floor(scale * 10000) / 10000); // never a hair too big
  }
  fitMap();
  let resized = null;
  const onResize = () => { fitMap(); fitPanel(); clearTimeout(resized); resized = setTimeout(layout, 150); };
  doc.defaultView.addEventListener('resize', onResize);
  async function drawChart() {
    const text = (f, path) => Promise.resolve(read(f, path));
    const [land, airlines, files] = await Promise.all([
      text(null, sheet.land).then(JSON.parse),
      text(null, 'airlines.json').then(JSON.parse, () => null),
      Promise.all(flights.map(async (f) => {
        const file = JSON.parse(await text(f, 'flight.json'));
        // Today's weather line: the loaded flight's scenery file's (src/weather.js), as the old start page showed it.
        const scenery = f.id === pickId && typeof file.scenery === 'string' ? await text(f, file.scenery).then(JSON.parse, () => null) : null;
        // Its chapter starts: where its ways in join it (src/map-chart.js joinToGo); without them, no join points.
        const jumps = typeof file.jumps === 'string' ? await text(f, file.jumps).then(JSON.parse, () => null) : null;
        const toGo = { cruise: joinToGo(file, jumps, 'cruise'), arrival: joinToGo(file, jumps, 'top-of-descent') };
        // The flight left before its touchdown (stage 4): where it restarts, and the time left from there.
        let remain = null;
        if (carryFlight?.id === f.id) {
          // (A sight passed in the cruise: from its landing, where Board restarts it.)
          const fitting = await jumpsThatFit((path) => text(f, path), file, jumps, carry);
          const sight = carrySightOf(fitting, carry, file.phases);
          toGo.carry = Number.isFinite(sight?.start?.toGo) ? sight.start.toGo : joinToGo(file, jumps, carry.phase);
          const entry = catalogue.find((x) => x.id === f.id) ?? f;
          remain = seatMinutes(entry, carryMinutes(entry, { chapter: carry.chapter, phase: carry.phase, timeline: jumps?.timeline, toGo: toGo.carry, phases: file.phases, sight }), crew);
        }
        return { id: f.id, route: file.route, airlineId: file.airlineId, weather: weatherLine(scenery), toGo, remain };
      })),
    ]);
    if (left) return; // a flight began while the files came: the map stays empty
    weather = files.find((f) => f.id === pickId)?.weather ?? null;
    carryMin = files.find((f) => f.id === carry?.id)?.remain ?? null;
    // The airline over the region's name: the one the first visit's flight is flown for (scene1/airlines.json).
    const airlineId = files.find((f) => f.id === defaultId)?.airlineId;
    $('map-airline').textContent = airlines?.airlines?.find((a) => a.id === airlineId)?.name ?? '';
    chart = chartModel({ flights: sheetFlights, places }, Object.fromEntries(files.map((f) => [f.id, f.route])), land.projection, Object.fromEntries(files.map((f) => [f.id, f.toGo])));
    lakeDots = smallLakePoints(land.lakes);
    layers = { leaders: el('g', { class: 'leaders' }), routes: el('g', { class: 'routes' }), marks: el('g', { class: 'marks' }), pick: el('g', { class: 'pickroute' }), places: el('g', { class: 'places' }) };
    svg.replaceChildren(
      el('rect', { class: 'ocean', width: 1440, height: 900 }),
      el('path', { class: 'grat', d: land.graticule }),
      el('path', { class: 'shelf', d: land.land + land.ice }),
      el('path', { class: 'land', d: land.land }),
      el('path', { class: 'ice', d: land.ice }),
      el('path', { class: 'lake', d: land.lakes }),
      layers.leaders, layers.routes, layers.marks, layers.pick, layers.places,
    );
    drawRoutes();
    drawPanel(); // with today's weather on the pick
    drawPick();
    fitMap(); // (stacked: closed in on the places)
    drawPlaces(layers.places);
    drawCards();
    // The cards' pictures are drawn once they come (their size is set: nothing moves when they do).
    layout();
    drawPick(); // (the key now knows whether the pick's words found room)
    showPicked();
    stage.dataset.map = 'ready';
  }
  // Just after a pick (the page reloaded with it): its ticket in view (the stacked page, a scrolling panel), and the
  // focus back on it when it was picked from the keyboard.
  function showPicked() {
    const t = picked && panel.querySelector('.ticket.sel');
    if (!t) return;
    t.scrollIntoView({ block: 'nearest' });
    if (picked === 'key') radioOf(t)?.focus({ preventScroll: true });
  }

  $('map-region').textContent = sheet.title ?? '';
  stage.dataset.chart = sheet.id;
  doc.body.classList.add('on-map'); // (the developer's Note chip, bottom right, clear of the panels: style.css)
  drawPanel();
  showPicked();
  const drawing = drawChart().catch((err) => { console.warn(`The map's chart could not be drawn: ${err.message}`); stage.dataset.map = 'no-chart'; });

  return {
    drawing,
    // The rest of the page is ready: Board starts the flight loaded (onBoard(id)).
    ready(fn) { board.ready(fn); if (!left) drawBoard(); },
    // Board pressed: it says so, and waits, until the flight shows (leave) or fails (failed).
    boarding() { board.boarding(); if (!left) drawBoard(); },
    // What went wrong (BOARD_FAILED), on the picked ticket, the settings closed so it shows; Board tries again: retry()
    // (the page again, when the page itself could not load), else onBoard.
    failed(message, retry = null) {
      board.failed(message, retry);
      if (left) return;
      if (!settings.hidden) openSettings(false);
      drawBoard();
    },
    // A flight began: the chart and the tickets leave the page (the settings stay: the pause screen's twins).
    leave() {
      left = true;
      doc.body.classList.remove('on-map');
      doc.defaultView.removeEventListener('resize', onResize);
      clearTimeout(resized);
      svg.replaceChildren();
      panel.replaceChildren();
      $('map-cards')?.replaceChildren();
      chart = null;
      layers = null;
      blocks = [];
      cardEls = [];
    },
  };
}
