import { loadScript, parseScript } from '../src/script.js';
import { createRunner, randomPick, FO } from '../src/runner.js';
import { createSystems, tickSystems, applySet, applyPreset, canSelect, clockToGo } from '../src/systems.js';
import { controlSounds, clickSound, isDescending, createApCharge } from '../src/controls.js';
import { createFlightTally } from '../src/flight-tally.js';
import { restAtGate, wakesSound } from '../src/gate-rest.js';
import { createSamplePlayer } from '../src/voice-sample.js';
import { parseLedger } from '../src/ledger.js';
import { clipFile, loadVoiceIndex } from '../src/voice-key.js';
import { createAudio, soundsLater, GATE_SOUNDS } from '../src/audio.js';
import { createUi, sunWash, debriefNotes, fitWindow, savedTraffic, savedWindow, savedVolumes, flightKeysOn, letterOf, notTheGames, menuClick, callBackAway } from '../src/ui.js';
import { cockpitLight, cockpitMood, daylight } from '../src/lighting.js';
import { eclipseCoolOf, eclipseScreensOf } from '../src/eclipse.js';
import { createWindscreen, followView } from '../src/windscreen.js';
import { parkedJumped } from '../src/parked-aircraft.js';
import { COCKPIT_FRAMES } from '../src/windscreen-art.js';
import { createPfd, createBankFollower } from '../src/displays/pfd.js';
import { createApproachFollower } from '../src/attitude.js';
import { createEwd } from '../src/displays/ewd.js';
import { createNd } from '../src/displays/nd.js';
import { createScreenHeading } from '../src/screen-heading.js';
import { createSd, flightTemps } from '../src/displays/sd.js';
import { createBoot, buildBootCover, SCREEN_BOOT, WINDOW_BOOT } from '../src/displays/boot.js';
import { svgBuilder, WIDTH, HEIGHT, FONT } from '../src/displays/pfd.js';
import { rollCast, sampleLine, voiceFor, trafficVoice, RANDOM, cleanRatings, keptVoices, keptChoices, retiredVoices, renamedChoices, partVoices, voiceLevel, fitChoices, pickChoice, reservedVoice, ownPartVoices } from '../src/cast.js';
import { keepCrew, keptCrew } from '../src/kept-crew.js';
import { allSpokenLines } from '../src/lines.js';
import { parseAnnouncements, chooseVariant, performAnnouncement } from '../src/announcements.js';
import { rollFlight, enabledAirlines, checkAirlines } from '../src/airlines.js';
import { createClock, createFinalGate, normalOnly } from '../src/clock.js';
import { createSleptNotice, sleptSeen } from '../src/slept.js';
import { createOnceLines } from '../src/once-lines.js';
import { skipOffer, createSkipGate, nextSight, momentSaid, lastLandingPassed, lastRestartPassed } from '../src/skip.js';
import { createMusicDirector, musicCues, musicMix, savedMusic, MUSIC_KEY } from '../src/music.js';
import { createPlaylistDirector } from '../src/playlist.js';
import { createPlaylistStore } from '../src/playlist-store.js';
import { createPlaylistControl } from '../src/playlist-control.js';
import { parseCondition, testCondition } from '../src/screenplay.js';
import { flightProgress, flightSeconds, dotMoves, nextPhaseWords } from '../src/timeline.js';
import { tune } from '../src/radio.js';
import { fullRoute } from '../src/route.js';
import { nextFoley, flapsMotorSeconds, nextFlush, flushRetry, flushAllowed, nextGateEvent } from '../src/foley.js';
import { createEfbDrag } from '../src/efb-drag.js';
import { createTabletToggle, waitsForPlayer, createTabletFocus } from '../src/tablet.js';
import { FIRST_PHASE, chapterOfPhase } from '../src/phases.js';
import { borrowedVoices } from '../src/speakers.js';
import { loadFlight, GATE_AMBIENCE, gateSounds } from '../src/airports.js';
import { lookOf, sceneryOf, holdRise } from '../src/scenery.js';
import { holdWeather } from '../src/weather.js';
import { holdBelow } from '../src/far-ground.js';
import { glintStep, glintLevel } from '../src/sky-details.js';
import { trafficSeed, skyTaken } from '../src/passing-traffic.js';
import { aircraftOf } from '../src/aircraft.js';
import { FLIGHTS, MAP_FLIGHTS, FLIGHT_KEY, DEFAULT_FLIGHT, PLACES, MAP_WORDS, chooseFlight, flightReader, flightUrl } from '../src/flights.js';
import { createMap, BOARD_FAILED } from '../src/map-page.js';
import { roadOf, openProgress, progressStorage, flightToOpen, startAt, landed as landedRecord, flownIds, createLandingWatch, minutesFlown, wayOfPhase, sawTableau, chapterOfWay, createTableauWatch, carryOnOffered, leftAt, carryStart, sightNote, restartNote, livedNote, pointPassed, startCarried, createSightWatch, notesChapters, landingHeld, unsavedWords, roadOpenQuery } from '../src/progress.js';
import { joinToGo } from '../src/map-chart.js';
import { BUILD_FLAGS, GAME_TITLE, feedbackFormUrl } from '../src/build-flags.js';
import { fetchFile } from '../src/fetch-again.js';
import { createPerfMonitor } from '../src/perf-overlay.js';
import { createFramePace } from '../src/frame-pace.js';
import { createChecklistCard } from '../src/checklist-card.js';
import { ANSWER_WAITS, createAnswer, createCardPress } from '../src/answer.js';
import { isFirstFlight, createFirstLines } from '../src/first-flight.js';
import { devMode, createEventLog, collapseRepeats, summariseSystems, clockText, sceneEvent, pageText, drawCockpit, createNoteBox, createNotePause, NOTES_URL, RECENT_SECONDS } from '../src/playtest-notes.js';

// The cockpit fits the window like a game: drawn at 1440 x 900 and scaled to the window's visible
// area (set first thing, before anything loads). Phones and very small windows (the same query as
// style.css) get the stacked layout, which scrolls like a normal page.
const stacked = matchMedia('(max-width: 699.98px), (max-height: 419.98px)');
function fit() {
  const page = document.documentElement;
  fitWindow(() => ({ width: page.clientWidth, height: page.clientHeight }), (scale) => document.getElementById('cockpit').style.setProperty('--fit', scale), requestAnimationFrame);
}
addEventListener('resize', fit);
fit();

// The tablet floats above the cockpit in the wide layout: moved by its bezel or its title strip,
// put back by a double-click there, its place remembered on this computer.
{
  const efb = document.querySelector('.efb');
  let storage = null;
  try { storage = localStorage; } catch { /* no storage: not remembered */ }
  createEfbDrag(efb, {
    stage: document.getElementById('stage'),
    handle: (t) => t === efb || !!t.closest?.('.efb .chapter'),
    wide: () => !stacked.matches,
    storage,
  });
}
// The tablet can be tucked away (T, its hide button; the tab brings it back), remembered on this
// computer. While the captain waits for the player it comes back on its own (src/tablet.js); the
// wide layout only (style.css), the stacked one always shows the crew panel.
const tablet = (() => {
  let storage = null;
  try { storage = localStorage; } catch { /* no storage: not remembered */ }
  // The keyboard's focus on its hide button or its tab follows to the one on screen (src/tablet.js tabletFocus).
  const focus = createTabletFocus({
    toggles: { hide: document.getElementById('efb-hide'), show: document.getElementById('efb-show') },
    body: document.body,
    active: () => document.activeElement,
    wide: () => !stacked.matches,
  });
  return createTabletToggle({
    storage,
    apply: (state) => {
      focus.before();
      document.body.classList.toggle('efb-hidden', !state.shown);
      document.body.classList.toggle('efb-kept', state.shown && state.hidden);
      focus.after(state);
    },
  });
})();
document.getElementById('efb-hide').addEventListener('click', () => tablet.hide());
document.getElementById('efb-show').addEventListener('click', () => tablet.show());

const load = (url, as) => fetchFile(new URL(url, import.meta.url).href, as).catch((err) => { if (err.status !== 404) throw err; return fetchFile(url, as); }).catch((err) => { throw Object.assign(new Error(`${url}: ${err.message}`), { status: err.status }); });
// The journey (src/progress.js): where you are, the places visited and the flights flown, kept on this computer
// under its own key (cockpit.progress), or only while the tab is open when the build does not save progress
// (src/build-flags.js) or the address says ?save=0. A first visit, or a record that cannot be read, is in Nice. With
// no storage at all, the road is open: every ticket can be boarded (as before the record), nothing remembered.
// ?road=open (a developer switch, src/progress.js roadOpenQuery) opens it the same way, the saved journey untouched.
// (A flight still in the making, onMap: false in scene1/flights.json, is on no road: flown by its link, it changes
// nothing in the journey. src/flights.js MAP_FLIGHTS.)
const road = roadOf(MAP_FLIGHTS, PLACES, { allOpen: BUILD_FLAGS.trial }); // (the public trial: its flights all open, src/build-flags.js)
// The public trial's feedback form (src/build-flags.js): its link on the Credits screen, at the top of the debrief at
// the gate, and under the region's name on the map.
{
  const form = feedbackFormUrl();
  for (const id of ['credits-feedback', 'debrief-feedback', 'map-feedback']) {
    const line = document.getElementById(id);
    if (!form || !line) continue;
    line.querySelector('.feedback-link').href = form;
    line.hidden = false;
  }
}
const { store: progress, journey, mode: progressMode, standIn: progressStandIn, startOver } = openProgress({ saveProgress: BUILD_FLAGS.saveProgress, query: location.search, local: () => localStorage, session: () => sessionStorage, road });
// Which flight this visit plays (src/flights.js): the link's (?flight=orly-keflavik: any flight, open or not, for
// the tools, the gallery and testing), else the one chosen last time on this computer when the map can board it
// from where you are, else the first leaving from here (src/progress.js flightToOpen). Picking another flight's
// ticket on the start page's map reloads the page with it. The page's title follows it.
let storedFlight = null;
try { storedFlight = localStorage.getItem(FLIGHT_KEY); } catch { /* private window: Nice–Orly */ }
const linked = chooseFlight(new URLSearchParams(location.search).get('flight'), storedFlight);
if (linked.unknown) console.warn(`No flight "${linked.unknown}": the map's pick instead (${FLIGHTS.map((f) => f.id).join(', ')})`);
if (linked.remember) { try { localStorage.setItem(FLIGHT_KEY, linked.remember); } catch { /* not remembered */ } }
const choice = linked.remember ? linked : { ...linked, flight: flightToOpen(journey, road, storedFlight) };
// A flight left before its touchdown (stage 4, src/progress.js carryOnOffered): the map offers it first, and Board on
// its ticket restarts the chapter you were in (carryOnBoard), or in the cruise the last sight passed in it. Each chapter's start notes it, on this computer's own
// record only (notesChapters: never with saving off, a newer build's record, no storage, or the ?tableau= preview).
const carryNow = carryOnOffered(journey, road);
const notesChapter = notesChapters({ mode: progressMode, query: location.search });
// A first flight (src/first-flight.js): the radio's quiet lines, once each, and a patient captain (begin, below).
const firstFlight = isFirstFlight(journey, location.search);
const firstLines = createFirstLines(firstFlight);
document.title = `${GAME_TITLE} · ${choice.flight.title}`;
// The start page: the map (src/map-page.js), drawn while the rest loads, from the journey. Picking a ticket reloads
// the page with its flight, remembered, so its chapters, its cruise music, its weather and Board are the picked
// flight's; the reload carries how the ticket was picked (&picked=key|pointer), read once and taken out of the
// address at once. (&here=, stage 1b's way of keeping where you were, is taken out too: the journey says it now.)
let localStore = null;
try { localStore = localStorage; } catch { /* private window: nothing remembered */ }
const pageQuery = new URLSearchParams(location.search);
const pickedBy = ['key', 'pointer'].includes(pageQuery.get('picked')) ? pageQuery.get('picked') : null;
// Its ticket is the selection whenever its flight is the one loaded (the map's own pick, a reload of the address a
// ticket left, ?flight=, its ticket picked just before: &carry=1, read once like &picked=), except just after its
// flight's own ticket was picked (&picked= without &carry=1): then that ticket is.
const carryFirst = !!carryNow && choice.flight.id === carryNow.id && (!pickedBy || pageQuery.get('carry') === '1');
if (pageQuery.has('here') || pageQuery.has('picked') || pageQuery.has('carry')) {
  const url = new URL(location.href);
  url.searchParams.delete('here');
  url.searchParams.delete('picked');
  url.searchParams.delete('carry');
  history.replaceState(history.state, '', url.href);
}
// The page again, on the map's own pick (no ?flight=), the other switches kept: after "Start somewhere else" and
// "Start over", so the flight loaded is always one the map can board.
const reopen = () => {
  const url = new URL(location.href);
  url.searchParams.delete('flight');
  location.replace(url.href);
};
// "Let the crew fly", the choice remembered on this computer (noteCrew, below, the switch and the briefing's seat):
// read here, before the map, whose tickets follow your seat (Remy, 18 Dec: the crew's times when it is on).
const CREW_FLIES_KEY = 'cockpit.crew-flies';
let crewFlies = false;
try { crewFlies = localStorage.getItem(CREW_FLIES_KEY) === '1'; } catch { /* not remembered */ }
// (One reader a flight: its flight.json asked for once.)
const mapReaders = new Map();
const mapReader = (f) => mapReaders.get(f.id) ?? mapReaders.set(f.id, flightReader((p) => load(p, 'text'), f.folder)).get(f.id);
const map = createMap(document, {
  // (The map's flights; a flight in the making joins them only when its link loaded it, so its ticket can Board it.)
  flights: choice.flight.onMap === false ? [...MAP_FLIGHTS, choice.flight] : MAP_FLIGHTS, places: PLACES, words: MAP_WORDS, defaultId: DEFAULT_FLIGHT, loaded: choice.flight, storage: localStore, picked: pickedBy,
  journey: { here: journey.here, visited: journey.visited, flown: flownIds(journey) }, start: road.start, openRoad: progressMode === 'open', record: journey, road,
  carry: carryNow, carryFirst, crew: crewFlies,
  read: (f, path) => (f ? mapReader(f)(path) : load(path, 'text')),
  // (location.replace: picks don't pile up in the history, Back leaves the game as before.)
  onPick: (id, how, { carry = false } = {}) => {
    try { localStorage.setItem(FLIGHT_KEY, id); } catch { /* not remembered */ }
    const url = new URL(flightUrl(location.href, id));
    url.searchParams.set('picked', how);
    if (carry) url.searchParams.set('carry', '1');
    location.replace(url.href);
  },
  onMove: (icao) => { progress.write(startAt(progress.read(), icao)); reopen(); },
  onStartOver: () => { startOver(); reopen(); },
});
// Board says "Loading…" until the page is ready (map.ready, below). Should the page fail before then (a file of the
// flight that does not come, an error), Board says so, and pressing it tries the page again.
let pageReady = false;
let pageFailedOnce = false;
function pageFailed(err) {
  if (pageReady || pageFailedOnce) return;
  pageFailedOnce = true;
  console.error(`The page did not load: ${err?.message ?? err}`);
  map.failed(BOARD_FAILED.load, () => location.reload());
}
addEventListener('error', (e) => pageFailed(e.error ?? e.message));
// The flight, its two airport kits (scene1/airports/, src/airports.js), its aircraft
// (scene1/aircraft/, src/aircraft.js) and its chapter starts (jumps.json), read the same way
// everywhere; then the screenplay's files the flight lists (flight.json's script, src/script.js), joined in order.
// The chosen flight's own files (flight.json and what it names) from its folder, the rest from scene1/.
const loadText = flightReader((path) => load(path, 'text'), choice.flight.folder);
// Its scenery too (scenery.json and its family, src/scenery.js). ?look=ice-aurora (a developer
// preview, src/scenery.js LOOKS) plays the flight with another scenery file instead; nothing else changes. Not in
// the public trial, whose folder has no preview files (src/scenery.js lookOf).
const look = lookOf(new URLSearchParams(location.search).get('look'), BUILD_FLAGS.trial);
// ?touchdown=a|c (a developer switch, src/windscreen.js TOUCHDOWN_VARIANTS): how fast the runway passes
// at the touchdown and through the roll; absent, b, the real speed (the game's picture), a the old one.
const touchdown = new URLSearchParams(location.search).get('touchdown');
// ?tableau=anvil|storm|fighters (a developer switch, src/tableaux.js): that tableau forced on from the start of
// the cruise instead of waiting for its chance, so the look can be reviewed without flying for it.
const tableau = new URLSearchParams(location.search).get('tableau');
// ?iceSeed=<number> (a developer switch, src/icefjord.js): the icefjord's bergs packed from this
// number instead of the flight's own variation, so two stills of the same moment show the same ice
// (tools/shoot-cockpit.mjs: a look review needs the picture to hold still between shots). The place
// - the coast, the headland, the town, the ice cap - never varies either way.
const iceSeedQuery = Number(new URLSearchParams(location.search).get('iceSeed'));
// The window's shape (src/windscreen-art.js COCKPIT_FRAMES): the player's Window setting, 'slanted'
// (the gentle slant, the default) or 'straight', on the start page and the pause screen, remembered on
// this computer and changed at once. ?frame=straight|slanted|slanted-strong (a developer switch) wins
// at the start; a pick in the setting still changes it.
const WINDOW_KEY = 'cockpit.window';
let savedPick = 'slanted';
try { savedPick = savedWindow(localStorage.getItem(WINDOW_KEY)); } catch { /* default */ }
const frameQuery = new URLSearchParams(location.search).get('frame');
let frameShape = Object.hasOwn(COCKPIT_FRAMES, frameQuery ?? '') ? frameQuery : savedPick;
const [{ flight: flightFile, airports, aircraft, jumps, scenery: loadedScenery, script }, mix, ledgerText, castFile, announcementsText, airlinesFile, speakersFile, songsFile] = await Promise.all([
  loadFlight(loadText, { scenery: look, tableau }).then(async (f) => ({ ...f, script: await loadScript(loadText, f.flight) })),
  load('mix.json', 'json'), load('../assets/LEDGER.csv', 'text'),
  load('cast.json', 'json'), load('announcements.txt', 'text'), load('airlines.json', 'json'), load('speakers.json', 'json'),
  // The songs (src/music.js): their credits and lengths, small; a song's file loads only when its moment comes.
  load('songs.json', 'json').catch(() => ({ songs: {} })),
]).catch((err) => { pageFailed(err); throw err; });
// ?weather=dense|broad|scattered|clear (a developer switch, src/weather.js): the deck held at that one
// state the whole flight instead of the flight's own weather journey, to look at a state (or measure its
// cost, tools/measure-cpu.mjs --query) without flying to where the journey has it.
// ?below=<kind> (a developer switch, src/far-ground.js holdBelow): what lies far below held at that one kind the
// whole flight (taiga, gold, flame: Ilulissat → Montréal's forests), to measure the forest's cost at the
// cruise's start (tools/measure-cpu.mjs --query 'flight=ilulissat-montreal&weather=clear&below=flame').
// ?rise=<n> (src/scenery.js holdRise): the flight's peak n times taller (Ilulissat → Montréal's Mount Royal).
const devQuery = new URLSearchParams(location.search);
const scenery = holdRise(holdBelow(holdWeather(loadedScenery, devQuery.get('weather')), devQuery.get('below')), devQuery.get('rise'));
// Sound pass 1 (gate and holding-point life, docs/archive/2026-11-09-gate-and-holding-sounds-build-plan.md):
// ?newsounds=off in the address leaves its sounds out (mix entries marked "pass"), to hear the flight
// without them. The game skips a sound it has no entry for, so nothing else changes.
if (new URLSearchParams(location.search).get('newsounds') === 'off') {
  for (const [name, s] of Object.entries(mix.sounds)) if (s.pass) delete mix.sounds[name];
}
// The speakers (scene1/speakers.json, src/speakers.js): who is known, their kind, effect, name, and
// the speakers that borrow a crew role's voice.
const speakers = speakersFile.speakers;
const borrowed = borrowedVoices(speakers);
// (Not there: subtitles only. There but not coming, twice: the page says so on Board, as for any file of the flight.)
let voices = await loadVoiceIndex(() => load('generated/voices/index.json', 'json')).catch((err) => { pageFailed(err); throw err; });
if (!voices) {
  console.warn('No voice clips found: run "node tools/make-voices.mjs". Subtitles only for now.');
  voices = { voices: [], clips: {} };
}
if (!voices.clips) { voices.voices = []; voices.clips = {}; } // clips from an older version: regenerate them

// Today's airline (scene1/airlines.json): the player's pick on the briefing, remembered on this
// computer, or Random among the enabled ones, rolled once per page (a replay rolls again). Its
// callsign, name and flight number fill the screenplay and the announcements, so both are read
// again when the pick changes. With one airline enabled it is always that one.
const AIRLINE_KEY = 'cockpit.airline';
for (const problem of checkAirlines(airlinesFile)) console.warn(`airlines.json: ${problem}`);
let airlinePick = RANDOM;
try { airlinePick = localStorage.getItem(AIRLINE_KEY) ?? RANDOM; } catch { /* private window: Random */ }
let flight = null;
let scene = null;
let announcements = null;
let spokenLines = [];
function useFlight(f) {
  flight = f;
  scene = parseScript(script, flight, { speakers, jumps }); // each chapter's start (preset) from jumps.json
  announcements = parseAnnouncements(announcementsText, flight);
  spokenLines = allSpokenLines(scene, announcements);
}
useFlight(rollFlight(flightFile, airlinesFile, airlinePick));

// Voice ratings: the player keeps or drops voices as they hear them. Saved to a file in the
// project by tools/serve.py, with a copy on this computer in case that server isn't there.
// Dropped voices are no longer offered (Random, the pickers, other traffic) from the next flight.
// The file and its server are this Mac's only (as the private sounds below): on a host (the public trial) the
// ratings stay in the player's own browser, and nothing is asked of the host's root (/api/...) or of a file it
// does not have.
const RATINGS_KEY = 'cockpit.voice-ratings';
const RATINGS_URL = '/api/voice-rating';
const ratingsServer = ['127.0.0.1', 'localhost'].includes(location.hostname);
let localRatings = {};
try { localRatings = cleanRatings(JSON.parse(localStorage.getItem(RATINGS_KEY))); } catch { localRatings = {}; }
const fileRatings = ratingsServer
  ? await fetch('generated/voice-ratings.json')
    .then((r) => (r.ok ? r.json() : {})) // 404: nothing rated yet
    .then(cleanRatings, () => ({}))
  : {};
let ratings = { ...localRatings, ...fileRatings };
const saveLocalRatings = () => {
  try { localStorage.setItem(RATINGS_KEY, JSON.stringify(ratings)); } catch { /* private window: not remembered */ }
};
async function rateVoice(voice, rating) {
  ratings = { ...ratings, [voice]: rating };
  saveLocalRatings();
  if (!ratingsServer) return;
  try {
    const res = await fetch(RATINGS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voice, rating }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    console.warn(`Voice rating kept on this computer only (${err.message})`);
  }
}
async function resetRatings() {
  ratings = {};
  saveLocalRatings();
  if (ratingsServer) {
    try {
      const res = await fetch(RATINGS_URL, { method: 'DELETE', headers: { 'Content-Type': 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      console.warn(`Voice ratings reset on this computer only (${err.message})`);
    }
  }
  offerVoices();
  crew = rollCast(castFile.roles, voiceIds, choices, Math.random, crew, casting);
  showCrew();
}

// Crew voices: the player's picks per role (remembered on this computer), Random for the rest.
// A pick of a voice the player has since dropped, or that was retired, goes back to Random.
// Retired voices (cast.json) are never offered; a fixed voice (the aircraft's) still plays.
const CREW_KEY = 'cockpit.crew-voices';
const retired = retiredVoices(castFile);
// Remy's roles casting (cast.json's parts): who may play the captain, the first officer (yours when
// the crew flies), the controllers and the cabin crew; the first officer always sounds clearly
// different from the captain (src/cast.js).
const casting = { roleParts: castFile.roleParts ?? {}, voices: castFile.voices };
const madeIds = voices.voices.map((v) => v.id);
let offered = [];
let voiceIds = [];
let choices = {};
try { choices = JSON.parse(localStorage.getItem(CREW_KEY)) ?? {}; } catch { choices = {}; }
const saveChoices = () => {
  try { localStorage.setItem(CREW_KEY, JSON.stringify(choices)); } catch { /* private window: not remembered */ }
};
// Picks saved before the roles were renamed (Marseille became the centre...) carry over.
{
  const renamed = renamedChoices(choices);
  if (JSON.stringify(renamed) !== JSON.stringify(choices)) { choices = renamed; saveChoices(); }
}
function offerVoices() {
  offered = keptVoices(voices.voices, ratings, retired);
  voiceIds = offered.map((v) => v.id);
  // Picks that break the casting (a voice outside the role's part, one voice for two people on board,
  // a pair not clearly different) go back to Random too.
  const kept = fitChoices(castFile.roles, voiceIds, keptChoices(choices, ratings, retired), casting);
  if (Object.keys(kept).length !== Object.keys(choices).length) { choices = kept; saveChoices(); }
}
offerVoices();
// This flight waiting to be carried on: the crew you left (src/kept-crew.js), so "Your voice" names who will be heard.
const crewLeft = carryNow?.id === choice.flight.id ? keptCrew(() => localStorage, choice.flight.id) : {};
let crew = rollCast(castFile.roles, voiceIds, choices, Math.random, crewLeft, casting);
// Your picked voice (the first officer's), yours alone: other traffic never takes it while there is
// another voice (src/cast.js PLAYER). null with Random.
const reserved = () => reservedVoice(castFile.roles, voiceIds, choices, casting);
const voiceLabel = (id) => voices.voices.find((v) => v.id === id)?.label.replace(/^\d+ · /, '') ?? null;
const clipFor = (voice, text) => {
  const file = clipFile(voices.clips, voice, text);
  return file ? `generated/voices/${file}` : null;
};
// Each voice played as loud as the others (src/cast.js voiceLevel, from the loudness make-voices
// measured); the fixed voices (the aircraft's callouts, the ATIS) keep the level they were tuned at.
const levelFor = (speaker, voice) => (Object.hasOwn(castFile.fixedVoices ?? {}, speaker) ? 1 : voiceLevel(voices.voices.find((v) => v.id === voice)?.loudness));
// A pick for one role (a voice, or Random), from the crew panel or the start page's "Your voice":
// one saved choice for both (src/cast.js pickChoice, the latest pick winning), the others in the
// crew keeping their voices where the casting allows.
function pickVoice(role, value) {
  choices = pickChoice(castFile.roles, voiceIds, choices, casting, role, value);
  saveChoices();
  const previous = { ...crew };
  delete previous[role];
  crew = rollCast(castFile.roles, voiceIds, choices, Math.random, previous, casting);
}
// A voice's sample in a role (its own line in the scene, src/cast.js sampleLine). Before the flight
// (the start page) the game's sound isn't running yet, so it plays plainly, at the voices' volume
// and the voice's level; one at a time; the silent key reaches it (src/voice-sample.js).
const samples = createSamplePlayer();
function playSample(role, voice) {
  const text = sampleLine(spokenLines, role, borrowed);
  if (!text) return;
  const url = clipFor(voice, text);
  if (!url) console.warn(`No clip of "${text}" in ${voice ?? 'any voice'}: run "node tools/make-voices.mjs"`);
  if (audio) { audio.speak(role, text, url, null, null, levelFor(role, voice)); return; }
  // Boarding (Board pressed, the game's sound not ready yet): begin has stopped the samples, and none starts now
  // (it would carry on over the briefing).
  if (!url || starting) return;
  samples.play(url, (volumes.voices ?? 1) * levelFor(role, voice));
}
// Your voice on the start page: the first officer's, among the voices of their own part still
// offered (none left: the row is hidden, Random as before).
function showFoVoice() {
  ui.foVoiceChoice({
    voices: ownPartVoices(FO, offered, casting), choice: choices[FO], today: crew[FO],
    onPick: (value) => { pickVoice(FO, value); showFoVoice(); },
    onListen: (value) => playSample(FO, value === RANDOM ? crew[FO] : value),
  });
}
function showCrew() {
  showFoVoice();
  ui.crew({
    roles: castFile.roles, voices: offered, choices, cast: crew, voicesFor: (role) => partVoices(role, offered, casting),
    dropped: keptVoices(voices.voices, {}, retired).length - offered.length, onResetRatings: resetRatings,
    onPick: (role, value) => { pickVoice(role, value); showCrew(); },
    onShuffle: () => { crew = rollCast(castFile.roles, voiceIds, choices, Math.random, {}, casting); showCrew(); },
    onListen: (role) => playSample(role, voiceFor(role, crew, voiceIds, Math.random, castFile.fixedVoices, madeIds, borrowed, reserved())),
  });
}
// The roles heard on this flight: the first officer only if they took your seat (the crew flew: src/debrief.js foHeard).
const rolesHeard = (foHeard) => castFile.roles.filter((role) => role !== FO || foHeard);
// The debrief's "Rate today's voices": each crew role with its voice.
const crewVoices = (foHeard) => rolesHeard(foHeard)
  .filter((role) => voiceLabel(crew[role]))
  .map((role) => ({ role, voice: crew[role], label: voiceLabel(crew[role]) }));

// The SD's page for each phase (src/phases.js): APU until the engines run, F/CTL for the control
// check and the take-off, CRUISE in the air, WHEEL from the approach to the stand, then APU again at
// the arrival gate (the APU takes over as the engines shut down).
const LOWER_PAGE = {
  'cold-and-dark': 'apu', 'before-start': 'apu', pushback: 'apu', 'engine-start': 'apu', 'taxi-out': 'fctl', takeoff: 'fctl',
  climb: 'cruise', cruise: 'cruise', 'top-of-descent': 'cruise', descent: 'cruise', approach: 'wheel', landing: 'wheel',
  'taxi-in': 'wheel', 'arrival-gate': 'apu',
};

// The flight plan, built once, from the departure to the runway threshold at the arrival: the systems fly along it and burn fuel.
// The taxi routes: out of the departure to the holding point, into the arrival to the stand (SET taxiRoute=out or in).
// The airport kits go with the systems (the line-up, the exit, the stand); the windscreen reads them there.
// So does the aircraft (its engines, fuel flows and flaps); the displays and the sound read it there.
const route = fullRoute(flight);
const taxiRoutes = { out: flight.taxiOut, in: flight.arrival.taxiIn };
let systems = createSystems({ route, fuelKg: flight.fuelKg, zfwKg: flight.zfwKg, taxiRoutes, airports, scenery, aircraft, towerFreq: flight.towerFreq, turnFloorFt: flight.turnFloorFt });
let audio = null;
let eclipseCool = 0; // °C the eclipse's shadow takes off the outside air (src/eclipse.js eclipseCoolOf; drawLight)
let windscreen = null;
// The four screens (PFD, ND, E/WD, SD), drawn in SVG on animation frames like the windscreen.
let pfd = null;
let ewd = null;
let nd = null;
let sd = null;
// The screens' and windows' boot after power-on (black, self test, alive), and the covers drawn
// over each screen while it boots.
const BOOT_SPECS = { pfd: SCREEN_BOOT, nd: SCREEN_BOOT, ewd: SCREEN_BOOT, sd: SCREEN_BOOT, fcu: WINDOW_BOOT, radio: WINDOW_BOOT };
let boot = null;
let bootCovers = {};
// The heading the screens draw, one for all (src/screen-heading.js): the windscreen's view, the ND's
// map and the PFD's heading strip, moved on once per frame.
const screenHeading = createScreenHeading();
// The bank the PFD shows: followed between the systems' steps, so the horizon rolls smoothly.
const followBank = createBankFollower();
const followApproach = createApproachFollower(); // the nose eases into the approach's attitude, as outside
// The SD's outside air temperature at the departure, from the weather (e.g. "18 °C"), and at the
// arrival (flight.json's arrival.temperature, °C: src/check-flight.js checks it agrees with the words).
const { groundTemp, arrivalTemp } = flightTemps(flight);
// What the windscreen shows: the current chapter's phase (src/phases.js), and seconds since it began
// (or since the push began).
const view = { phase: FIRST_PHASE, phaseTime: 0 };
let runner = null;
let paused = false;
let starting = false;
let started = false;
let finished = false; // the flight's end: the debrief shows, the flight's keys are over (src/ui.js flightKeysOn)
let elapsed = 0; // flight seconds since the flight began
// The journey moves at the touchdown (src/progress.js, rule 2: touching down, however flown), once a flight.
const landingWatch = createLandingWatch();
let joinedAt = null; // how this flight was joined: 'gate', 'cruise' or 'arrival' (src/progress.js wayOfPhase: the chapter it started at)
let joinedSeconds = null; // where it was joined on the flight's own clock (src/timeline.js flightSeconds)
let touchedDown = false; // this flight's touchdown is written: no chapter after it is noted to carry on
// The chapter you are in (stage 4, src/progress.js leftAt), noted as each begins: the flight, how it was first
// joined, the chapter. Never on the way out (closing, a reload, sleep, an app quitting give no reliable last moment).
// After the touchdown nothing (it is gone with the landing's write); a chapter after the landing puts it aside. A
// flight boarded replaces a waiting carry-on only when its first chapter begins (after the briefing's Ready): leaving
// at the briefing, or a start that fails, keeps it.
// In the cruise, the last of its sight landings and of its restart points passed too (noteSight), so carrying on
// restarts there, with the once-only scenes already played (runner.lived). Those only bring this page's own note up to
// date (inside: src/progress.js pointPassed): another tab's flight, or a journey started over there, is left as it is.
let noted = null; // the carry-on this page wrote last
function noteChapter(ch, { inside = false } = {}) {
  if (!notesChapter || touchedDown) return;
  const was = progress.read();
  const entry = { id: choice.flight.id, way: joinedAt ?? 'gate', chapter: ch.id, phase: ch.phase, at: new Date().toISOString(), ...sightNote(scene, sightWatch.noted(), ch.id), ...restartNote(scene, restartWatch.noted(), ch.id), ...livedNote(runner.lived()), ...tally.note(ch.id, { inside }) };
  const next = inside ? pointPassed(was, road, entry, noted) : leftAt(was, road, entry);
  if (inside && next === was) return;
  progress.write(next);
  noted = next.carryOn ?? null;
  keepCrew(() => localStorage, choice.flight.id, crew); // (the same voices when it is carried on)
}
// The sights passed in the cruise (src/skip.js lastLandingPassed: flown past, or landed on by Skip ahead) and its
// restart points (jumps.json's restarts, about every 20 minutes: only for carrying on, never a skip), each noted once
// as it is passed (a rare write: src/progress.js createSightWatch), never backwards.
let sightWatch = createSightWatch();
let restartWatch = createSightWatch();
function noteSight() {
  if (!notesChapter || touchedDown || chapterNow?.phase !== 'cruise') return;
  const { step, waited } = runner.position();
  const now = { chapter: chapterNow.id, step, toGo: systems.toGo, waited };
  const passed = [sightWatch.passed(lastLandingPassed(scene.sights, now)), restartWatch.passed(lastRestartPassed(scene.restarts, now))];
  if (passed.includes(true)) noteChapter(chapterNow, { inside: true });
}
// After a landing the page's way back to the map (the debrief's button, a reload) opens on the map's own pick, the
// onward flight: the address forgets the flight a ticket or a link put in it (the other switches stay). With no
// storage at all nothing moves on: the address keeps the flight, so the way back reopens it (as before the record).
// A landing this computer would not keep (storage full or refused: src/progress.js progressStore held it, or there is
// no storage at all; or the tab's own storage stands in for this computer's: landingHeld): the debrief says so,
// calmly (unsavedWords); the journey plays on from the held copy. Only one
// kept (on this computer, or held in the tab) moves the way back to the map on. (Not said under the developer's
// ?road=open, which keeps nothing on purpose.)
function noteLanding() {
  const landedAt = flightSeconds(jumps?.timeline, { chapter: chapterNow?.id, phaseTime: view.phaseTime, toGo: clockToGo(systems) });
  const next = landedRecord(progress.read(), road, { id: choice.flight.id, at: new Date().toISOString(), way: joinedAt ?? 'gate', crew: crewFlies, minutes: minutesFlown(joinedSeconds, landedAt) });
  const saved = progress.write(next);
  touchedDown = true; // (after the write: written, or held)
  const held = landingHeld({ saved, held: progress.held(), standIn: progressStandIn });
  const unsaved = document.getElementById('debrief-unsaved');
  if (held && unsaved && !roadOpenQuery(location.search)) {
    unsaved.textContent = unsavedWords(held);
    unsaved.hidden = false;
  }
  const url = new URL(location.href);
  if (progressMode !== 'open' && (saved || held === 'tab') && url.searchParams.has('flight')) {
    url.searchParams.delete('flight');
    history.replaceState(history.state, '', url.href);
  }
}
// The tableaux seen (rule 9; src/progress.js createTableauWatch, sawTableau): each noted in the record the first
// frame it shows on the windscreen (src/tableaux.js, the windscreen's own sums: amount above 0), once a flight. Only
// noted: nothing here changes whether or how a tableau plays. One skipped by joining partway, or shown only while the
// tab was hidden, is not seen; nor one forced on by the developer's ?tableau= preview.
const tableauWatch = createTableauWatch({ forced: !!tableau });
function noteTableaux(shown) {
  for (const name of tableauWatch.seen(shown)) progress.write(sawTableau(progress.read(), name));
}
// The flight's clock: real time between ticks, split into 0.1 s steps, ×1, ×2 or ×4 (the time control).
const clock = createClock();
const finalGate = createFinalGate(); // on final, back to ×1 (src/clock.js)
// When the browser held the flight (a gap the clock threw away): one quiet line once the player is back (src/slept.js).
const sleptNotice = createSleptNotice();
const sayIfSlept = (words) => { if (words !== null) ui.slept(words); };
// Seen only with the page in front and the tablet on screen (not folded into the cruise view, not tucked away; the
// stacked layout always shows it): the page's own state, no layout read.
const sleptVisible = () => sleptSeen({ visible: !document.hidden, stacked: stacked.matches, cruiseView: ui.isCruiseView(), tabletShown: tablet.shown() });
// The small lines said once over the window: the cockpit folded away, the seat taken back (src/once-lines.js).
const touchOnly = matchMedia('(hover: none) and (pointer: coarse)'); // (as style.css asks it)
const onceLines = createOnceLines({
  storage: progressStorage({ saveProgress: BUILD_FLAGS.saveProgress, query: location.search, local: () => localStorage, session: () => sessionStorage }).storage,
  touch: () => touchOnly.matches,
});
const sayOnce = (words) => { if (words !== null) ui.onceLine(words); };
// The traffic setting: 'calm', 'normal' or 'busy', chosen on the briefing or the pause screen and
// remembered on this computer. It spaces out the life moments (the runner) and the cockpit's quiet
// life sounds (the foley).
const TRAFFIC_KEY = 'cockpit.traffic';
let traffic = 'normal';
try { traffic = savedTraffic(localStorage.getItem(TRAFFIC_KEY)); } catch { /* default */ }

// Volumes, remembered on this computer: the ambience, the voices and the moment's music (src/music.js;
// it scales mix.json's music level; Music: Off still means no music, and M still silences everything).
const VOL_KEY = 'cockpit.volumes';
let volumes = savedVolumes(null);
try { volumes = savedVolumes(localStorage.getItem(VOL_KEY)); } catch { /* defaults */ }
function setVolume(key, value) {
  volumes[key] = value;
  try { localStorage.setItem(VOL_KEY, JSON.stringify(volumes)); } catch { /* not remembered */ }
  audio?.setVolumes(volumes);
  ui.volumes(volumes);
}

// "Let the crew fly" (the switch by the time control): another first officer takes your seat and
// does every task of yours, in their own voice (src/runner.js FO), the flight never waits for you (src/runner.js setCrew); any control, Space or the switch takes your
// seat back. Remembered on this computer, like the tablet's tucked state.
// (The choice itself is read before the start page, which shows the crew's times when it is on: CREW_FLIES_KEY.)
function noteCrew(on) {
  crewFlies = on;
  try { if (on) localStorage.setItem(CREW_FLIES_KEY, '1'); else localStorage.removeItem(CREW_FLIES_KEY); } catch { /* not remembered */ }
  ui.crewFlying(on);
}
let bySwitch = false; // the switch itself pressed, not a control
function toggleCrew() {
  bySwitch = true;
  if (runner) runner.setCrew(!runner.crewFlies()); // its 'crew' event notes it (onScene)
  else noteCrew(!crewFlies);
  bySwitch = false;
}
// The silent button (M): every sound off at once, the flight carrying on; the sliders keep their
// values. Not remembered: each visit starts with its sound.
let silent = false;
function toggleSilent() {
  silent = !silent;
  audio?.setSilent(silent);
  samples.setSilent(silent); // the start page's voice sample too
  ui.silent(silent);
}

// Moment music (src/music.js, docs/archive/2026-11-12-music-step1-build-plan.md): a song for a beautiful moment,
// as the flight's music cues say (flight.json's music). The Music setting: Off, Ask (the default: a play
// button fades in at the moment) or Auto (it starts by itself, softly), on the start page and the pause
// screen, remembered on this computer. The director decides when; the sound engine plays it (audio.music).
const songs = songsFile?.songs ?? {};
const MUSIC = musicMix(mix);
let musicMode = 'ask';
try { musicMode = savedMusic(localStorage.getItem(MUSIC_KEY)); } catch { /* default */ }
let cues = [];
try { cues = musicCues(flightFile, songs, mix, (when) => parseCondition(when, flight, 0)); } catch (err) { console.warn(`Music: ${err.message}`); }
let music = null; // the director, once the flight starts
let musicShowing = false; // the stop control showing
function onMusic(action) {
  logEvent({ kind: 'music', action: action.type, songs: action.cue?.songs.map((s) => s.id) ?? null });
  switch (action.type) {
    // The song is fetched only once the button is pressed (or Auto starts it): an ignored button costs nothing.
    case 'offer': showOffer(MUSIC.button.fadeIn); break;
    case 'withdraw': showOffer(MUSIC.button.fadeOut); break;
    case 'play': {
      const { from, breath, fadeIn, dip, ambience, voices, ease, plays } = action;
      // A moment song wins over the cruise playlist (src/playlist.js): the playlist steps aside (it comes
      // back after the song), and whatever music is still heard (the playlist, or the rest of its fade)
      // fades away first, in mix.json's music.stop at most (src/audio.js handoverSeconds), then the song starts.
      playlist.yieldTo(audio.music.at());
      // Once through its songs, the engine says so: the music is over (the stop control goes). The browser
      // refusing to start it: the hum comes back and the moment's song is kept for next time (music.refused()).
      audio.music.play({ songs: action.songs.map((s) => ({ url: s.file })), plays, from, breath, fadeIn, dip, ambience, voices, ease, handover: MUSIC.stop, onEnd: () => music?.ended(), onRefused: () => music?.refused() });
      break;
    }
    case 'fade-out': audio.music.fadeOut(action.after, action.length); break;
    case 'stop': audio.music.fadeOut(0, action.length); break;
    default: break;
  }
  showMusic();
}
// The stop control while a song plays (to the end of its fade), or the cruise playlist.
function showMusic() {
  const on = Boolean(music?.playing()) || playlist.playing();
  if (on !== musicShowing) { musicShowing = on; ui.musicPlaying(on); }
}
// The play button, for a moment song or the cruise playlist (one button: a moment's comes first when pressed).
let offerShowing = false;
function showOffer(seconds) {
  const on = Boolean(music?.offer()) || playlist.offered();
  if (on !== offerShowing) { offerShowing = on; ui.musicOffer(on, seconds); }
}

// The cruise playlist (music step 2, src/playlist.js): the player's own tracks for this flight, chosen on
// the start page (src/playlist-store.js: kept on this computer, never uploaded), started by themselves
// softly at cruise through the moment songs' path (audio.music), the Music setting ruling them.
const playlist = createPlaylistDirector({ mode: musicMode, mix, emit: onPlaylist });
function onPlaylist(action) {
  logEvent({ kind: 'playlist', action: action.type });
  switch (action.type) {
    case 'offer': showOffer(MUSIC.button.fadeIn); break;
    case 'withdraw': showOffer(MUSIC.button.fadeOut); break;
    case 'play': {
      // One track for each in the order, so where the engine is (audio.music.at().index) names the right
      // one when a moment song comes (the order is made from the tracks chosen now: setTracks).
      const urls = playlistStore.urls();
      const tracks = action.order.map((i) => ({ url: urls[i] }));
      if (tracks.some((t) => !t.url)) { playlist.ended(); break; }
      // Its fades, dip and the sound eased under it: the moment songs' (mix.json's music). None of its
      // tracks would play, or the browser refuses to start it: the engine says so (onEnd), and it gives up for
      // the cruise (no try again each tick).
      audio?.music.play({ songs: tracks, plays: 'loop', from: 0, breath: action.breath, fadeIn: MUSIC.fadeIn, dip: MUSIC.dip.depth, ambience: MUSIC.under.ambience, voices: MUSIC.under.voices, ease: MUSIC.under.down, handover: action.handover, onEnd: () => playlist.ended(action.round) });
      break;
    }
    case 'fade-out': case 'stop': audio?.music.fadeOut(0, action.length); break;
    default: break;
  }
  showMusic();
}
const playlistStore = createPlaylistStore(choice.flight.id, {
  onChange: () => { playlistControl?.draw(); playlist.setTracks(playlistStore.tracks().length); },
});
let playlistControl = null;

const ui = createUi(document, {
  flight, places: PLACES, speakers, aircraft, chapters: scene.chapters, ledger: parseLedger(ledgerText),
  onControl, onStart: begin, onRadio, onSkip, onSpeed: setSpeed, onVolume: setVolume, onNotify, onRate: rateVoice,
  onCrew: toggleCrew, onSilent: toggleSilent,
  voiceRatings: !BUILD_FLAGS.trial, // (the public trial: a rating would stay on the player's computer, never reach Remy)
  songs, castVoices: castFile.voices, onMusicPlay: () => { if (started && !paused && !music?.press()) playlist.press(); }, onMusicStop: () => { music?.stop(); playlist.stop(); },
});
ui.volumes(volumes);
ui.crewFlying(crewFlies);
ui.render(systems);
function showAirline() {
  ui.showFlight(flight);
  ui.airlineChoice({
    airlines: enabledAirlines(airlinesFile), choice: airlinePick, today: flight.airline,
    onPick: (value) => {
      airlinePick = value;
      try { localStorage.setItem(AIRLINE_KEY, value); } catch { /* private window: not remembered */ }
      useFlight(rollFlight(flightFile, airlinesFile, airlinePick));
      showAirline();
    },
  });
}
showAirline();
// Your voice (the first officer's) in the start page's settings.
showFoVoice();
// Board on the map: the flight loaded (always the ticket picked) starts by the way in chosen on its ticket: gate to
// gate from the gate, the briefing first, as "Start from the gate" did; join at cruise and just the arrival at the
// flight's cruise and top-of-descent chapters, exactly as the settings' chapter jump starts them (begin(chapter)).
// Carrying on (stage 4): the chapter you were in, by its id (by its phase should it have been renamed), started as
// a chapter jump does, the flight still counted as it was first joined; its first chapter is the flight's start (the
// briefing first). In the cruise, at the last sight landing or restart point passed (src/progress.js carryStart), as a
// Skip ahead landing there would put it; one the flight no longer has there: the chapter's start.
pageReady = true;
map.ready((id, way) => (way === 'carry' ? carryOnBoard() : begin(chapterOfWay(scene.chapters, way))));
// Neither its chapter nor its phase found (a flight rewritten since): an ordinary flight from the gate, counted so.
function carryOnBoard() {
  const { chapter, way, sight, lived, tally: kept } = carryStart(scene, carryNow);
  begin(chapter, { way, sight, lived, kept });
}

// Who makes the welcome announcement: the captain, or the player ('me'). Remembered on this computer.
const WELCOME_KEY = 'cockpit.welcome';
let welcomeBy = 'captain';
try { if (localStorage.getItem(WELCOME_KEY) === 'me') welcomeBy = 'me'; } catch { /* default */ }
ui.welcomeChoice(welcomeBy, (value) => {
  welcomeBy = value;
  try { localStorage.setItem(WELCOME_KEY, value); } catch { /* private window: not remembered */ }
});
ui.musicChoice(musicMode, (value) => {
  musicMode = value;
  try { localStorage.setItem(MUSIC_KEY, value); } catch { /* private window: not remembered */ }
  music?.setMode(value);
  playlist.setMode(value);
});
playlistControl = createPlaylistControl(document, playlistStore);
ui.windowChoice(frameShape, (value) => {
  frameShape = value;
  try { localStorage.setItem(WINDOW_KEY, value); } catch { /* private window: not remembered */ }
  windscreen?.setFrame(value);
});
// A change on the pause screen takes effect from the next life moment and the next quiet sound.
ui.trafficChoice(traffic, (value) => {
  traffic = value;
  try { localStorage.setItem(TRAFFIC_KEY, value); } catch { /* private window: not remembered */ }
  runner?.setTraffic(value);
});

// The chrono at take-off: when the take-off thrust was set, and when the player started the chrono
// in that chapter. Started within 20 s of the thrust, it earns a word in the debrief.
const takeoffChrono = { thrustSetAt: null, chronoStarts: [] };
// The whole flight's sums for the debrief, those from before it was left and carried on too (src/flight-tally.js): noted
// with the chapter you are in (noteChapter).
const tally = createFlightTally({ steps: scene.steps, read: () => ({ log: runner.logged(), seconds: elapsed, systems, chrono: debriefNotes(takeoffChrono).length > 0 }) });

// Private sounds (assets/private/, Remy's Mac only): asked only of the local server, so a public
// build never requests them (and logs no error).
async function privateSounds() {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) return [];
  try {
    const res = await fetch('/api/private-sounds');
    const list = res.ok ? await res.json() : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

// chapterId: a chapter jump, or null for the whole flight (the briefing first). way: how the flight was first joined,
// when carrying it on (stage 4); else from the chapter it starts at.
// Board says "Boarding…" until the briefing or the cockpit shows. The browser's sound is made, and asked to start, in
// the player's own click (the lines before begin's first await run within it), so a browser that allows sound only
// from a click allows it; should it still not start (src/audio.js startSound), Board says so and tries again. The
// recordings a flight hears only minutes in come after it has started (src/audio.js soundsLater): the gate's beds
// wait too when the flight starts after the gate. The first recordings come while the briefing is read (from the
// gate: the flight starts at Ready, whatever has not come yet fading in when it comes); a chapter started at once
// waits for them, at most a few seconds (audio.ready). sight (carrying on in the cruise): one of the scene's sight
// landings or restart points in that chapter, where it restarts, as onSkip lands a Skip ahead there; lived, the
// once-only scenes of its life already played by then; kept, the tally of the flight so far.
async function begin(chapterId, { way = null, sight: landing = null, lived = null, kept } = {}) {
  if (starting) return;
  let sight = chapterId ? landing : null; // (a landing is always inside a chapter: src/progress.js carryStart)
  starting = true;
  map.boarding();
  samples.stop(); // a start page sample still playing
  let ctx = null;
  try { ctx = new AudioContext(); ctx.resume().catch(() => {}); } catch (err) { console.warn(`No sound: ${err.message}`); }
  const startLoops = chapterId ? String((sight ?? scene.chapters.find((c) => c.id === chapterId))?.preset?.loops ?? '').split(',') : null;
  const atGate = !startLoops || startLoops.some((name) => Object.hasOwn(GATE_AMBIENCE, name) || GATE_SOUNDS.includes(name));
  try {
    if (!ctx) throw new Error('this browser has no sound');
    audio = await createAudio(mix, { ctx, later: soundsLater(Object.keys(mix.sounds), { atGate }), waitFirst: false, privateSounds: await privateSounds(), speakers, onEvent: eventLog ? logEvent : null });
    if (chapterId) await audio.ready;
  } catch (err) {
    console.warn(`Boarding: ${err.message}`);
    try { ctx?.close().catch(() => {}); } catch { /* already closed */ }
    starting = false;
    map.failed(BOARD_FAILED.sound);
    return;
  }
  // Anything else that fails before the cockpit shows (a flight's file that does not hold together): back to the map,
  // Board says so, and pressing it tries the page again (the flight's state is already partly set: a fresh page).
  try {
    audio.setVolumes(volumes);
    audio.setSilent(silent);
    // A ticket's way in and the settings' chapter jump alike: by the phase of the chapter it starts at.
    joinedAt = way ?? (chapterId ? wayOfPhase(scene.chapters.find((c) => c.id === chapterId)?.phase) : 'gate');
    if (chapterId) {
      const chapter = scene.chapters.find((c) => c.id === chapterId);
      applyPreset(systems, chapter.preset);
      if (sight) applyPreset(systems, sight.preset); // (onSkip's Skip ahead: the landing's state)
      presetLoops((sight ?? chapter).preset.loops);
      audio.setDoorsClosed(systems.doors === 'closed');
    } else {
      showCrew();
      // The seat chosen on the briefing: "Let the crew fly" as the cockpit's switch sets it, remembered (the switch
      // still changes it in the flight). Joined at cruise or for the arrival, no briefing: the choice as remembered.
      noteCrew(await ui.waitBriefing(crewFlies));
    }
    flapsHeard = systems.controls.flaps; // a chapter's preset flaps are already set: no motor
    scheduleFoley();
    scheduleFlush();
    // autoCover: the captain takes over any step you leave for 25 to 30 s, so the flight never waits long.
    // (patient: on a first flight, each of them, not only the first he takes: src/runner.js.)
    // crew: "let the crew fly" as remembered (no cover line for a flight that starts with it on).
    runner = createRunner({ ...scene, emit: onScene, pick: randomPick, welcomeBy, traffic, autoCover: { min: 25, max: 30, patient: firstFlight }, crew: crewFlies, skyTaken: () => view.phase === 'cruise' && skyTaken(trafficSeed(systems), view.phaseTime, systems.sightings, systems.t) }); // after the briefing's choices
    music = createMusicDirector({ cues, mode: musicMode, mix, test: testCondition, steps: scene.steps, where: script.where, momentSaid, emit: onMusic });
  } catch (err) {
    console.error(`Boarding: ${err.message}`);
    try { ctx?.close().catch(() => {}); } catch { /* already closed */ }
    ui.show('start');
    map.failed(BOARD_FAILED.load, () => location.reload());
    return;
  }
  ui.show('cockpit');
  map.leave(); // the map's chart and tickets leave the page: a flight's frames never carry them
  fit(); // the start page's scrollbar, if it had one, is gone
  const first = chapterId ? scene.chapters.find((c) => c.id === chapterId) : scene.chapters[0];
  joinedSeconds = flightSeconds(jumps?.timeline, { chapter: first?.id, phaseTime: 0, toGo: systems.toGo });
  // Carried on: its minutes still count from where it was first joined (that way's chapter start; the gate's first).
  // (A way whose chapter this flight no longer has: its minutes from where it restarts, never more than it flew.)
  const wayStart = way === 'gate' ? scene.chapters[0] : scene.chapters.find((c) => c.id === chapterOfWay(scene.chapters, way));
  if (way && wayStart) {
    joinedSeconds = flightSeconds(jumps?.timeline, { chapter: wayStart.id, phaseTime: 0, toGo: joinToGo(flight, jumps, wayStart.phase) ?? 0 });
  }
  view.phase = first?.phase ?? FIRST_PHASE;
  view.chapter = first?.id; // (the light's clock, from the first frame: src/light-clock.js)
  if (sight) Object.assign(view, { phaseTime: sight.phaseTime, chapterLead: 0 }); // (the seconds into its chapter)
  windscreen = createWindscreen(document.getElementById('windscreen'), { side: document.getElementById('side-window'), sideHeld: () => ui.isCruiseView(), full: () => ui.isCruiseView(), airports, scenery, touchdown, frame: frameShape, seed: Number.isFinite(iceSeedQuery) && iceSeedQuery !== 0 ? iceSeedQuery : trafficSeed(systems) });
  const shown = screenHeading.step(systems, 0);
  Object.assign(view, { heading: shown.heading, headingTurned: shown.turned, headingSnapped: shown.snapped });
  parkedJumped(); // (a chapter's start: src/parked-aircraft.js keepDetail)
  drawLight(windscreen.update(view, systems, 0));
  pfd = createPfd(document.getElementById('pfd'));
  ewd = createEwd(document.getElementById('ewd'));
  nd = createNd(document.getElementById('nd'));
  sd = createSd(document.getElementById('sd'), { groundTemp, arrivalTemp, cool: () => eclipseCool });
  // A chapter that starts with power, whatever gives it (src/systems.js settlePower), starts with the screens alive.
  boot = createBoot(BOOT_SPECS, { powered: systems.powered });
  const addSvg = svgBuilder(document);
  bootCovers = Object.fromEntries(Object.entries({ pfd, nd, ewd, sd })
    .map(([name, display]) => [name, buildBootCover(addSvg, display.svg, { width: WIDTH, height: HEIGHT, font: FONT })]));
  ui.place(systems, boot.state); // (the switches and levers there from the first frame, none sliding from idle)
  drawScreens(0, shown.heading);
  started = true;
  wakeAudio(); // stopped during the briefing: the flight never starts silent
  sightWatch = createSightWatch(scene.sights.indexOf(sight));
  restartWatch = createSightWatch(scene.restarts.indexOf(sight));
  if (way && chapterId) tally.carry(chapterId, kept, !!sight); // (way: carried on)
  // (A landing that no longer fits: the chapter's start, its own state put back.)
  sight = startCarried(runner, chapterId, systems, sight, {
    lived,
    warn: (m) => console.warn(m),
    reset: () => {
      const chapter = scene.chapters.find((c) => c.id === chapterId);
      tally.carry(chapterId, kept);
      applyPreset(systems, chapter.preset);
      presetLoops(chapter.preset.loops);
      flapsHeard = systems.controls.flaps;
      ui.place(systems, boot.state); // (the landing's levers were placed above: the chapter's now)
      sightWatch = createSightWatch();
      restartWatch = createSightWatch();
    },
  });
  if (sight) {
    music?.jumped(systems); // (as onSkip)
    Object.assign(view, { phaseTime: sight.phaseTime, chapterLead: 0 }); // (its chapter event set them to its start)
  }
  setRate(1); // every flight starts at ×1
  finalGate.reset();
  clock.reset();
  clearSkip();
  lastFrame = performance.now();
  requestAnimationFrame(frame);
}

let saying = null; // the id of the line being heard, or null
let blankAfter = false; // a chapter began meanwhile: its text goes when it is over
function onScene(ev) {
  logEvent(sceneEvent(ev));
  music?.event(ev, systems, runner.position()); // a moment with a song may come with this line
  switch (ev.type) {
    case 'chapter':
      chapterNow = { id: ev.id, title: ev.title, phase: ev.phase };
      noteChapter(chapterNow); // (stage 4: the chapter you are in, to carry on from)
      playlist.chapter(ev.phase); // the cruise playlist plays in the cruise (src/playlist.js)
      ui.chapter(ev.title);
      // A new chapter starts with no old line on screen; one still being said (the landing begun as the wheels touch,
      // src/runner.js dropToLanding) stays as long as its voice.
      if (saying === null) ui.subtitle('', '');
      else blankAfter = true;
      sd.page(LOWER_PAGE[ev.phase] ?? 'apu');
      followView(view, ev); // its phase, and its clock from 0 (the push carries on into engine start)
      clearSkip(); // a new chapter: its quiet stretch starts afresh
      timelineDue = realElapsed; // the dot looks again at the next tick
      lastInput = performance.now();
      if (!crewFlies) ui.cruiseView(false);
      break;
    case 'say': {
      if (!ev.interject) ui.prompt(null);
      // The subtitle shows when the line is heard, not when it joins the queue. The voice is picked
      // once per line, so the rating buttons rate the voice heard. Other traffic: one voice per
      // aircraft, so the pilot who calls is the pilot who reads back. A controller talking to other
      // traffic (ev.effect, src/runner.js) is heard at the other pilots' level.
      const voice = ev.speaker === 'TRAFFIC' ? trafficVoice(ev.text, crew, voiceIds, Math.random, reserved()) : voiceFor(ev.speaker, crew, voiceIds, Math.random, castFile.fixedVoices, madeIds, borrowed, reserved());
      const url = clipFor(voice, ev.text);
      audio.speak(ev.speaker, ev.text, url, () => { saying = ev.id; blankAfter = false; ui.subtitle(ev.speaker, ev.text, url ? voice : null); }, ev.effect, levelFor(ev.speaker, voice))
        .then(() => {
          if (saying === ev.id) { saying = null; if (blankAfter) ui.subtitle('', ''); blankAfter = false; }
          runner.handle({ type: 'speech-done', id: ev.id });
        });
      break;
    }
    // Anything the player must see unfolds the cockpit again. With the crew flying, nothing asks
    // anything of you: no prompt, no hint, nothing unfolds (taking your seat back asks again).
    case 'crew':
      noteCrew(ev.on);
      if (ev.on) { ui.prompt(null); hinted = null; ui.hint(null); }
      else if (!bySwitch) onceLines.seatBack();
      break;
    case 'radio-prompt': if (!crewFlies) { ui.cruiseView(false); ui.prompt('radio', ev.text, firstLines.words('call', ev.text)); } break;
    case 'you-prompt': if (!crewFlies) { ui.cruiseView(false); ui.prompt('say', ev.text); } break;
    case 'callout-armed': if (!crewFlies) { ui.cruiseView(false); ui.prompt('callout', ev.text); } break;
    case 'welcome-prompt': if (!crewFlies) { ui.cruiseView(false); ui.prompt('welcome', ev.text); } break;
    case 'radio-sent': case 'you-covered': ui.prompt(null); break;
    case 'hint':
      if (ev.control && crewFlies) break;
      if (ev.control) ui.cruiseView(false);
      hinted = ev.control ?? null;
      ui.hint(ev.control ?? null, ev.value, ev.control === 'freq' ? firstLines.words('tune', ev.value) : '');
      break;
    case 'checklist-open': if (!crewFlies) ui.cruiseView(false); checklistCard.event(ev); break;
    case 'checklist-item': checklistCard.event(ev, { ask: !crewFlies }); break;
    case 'checklist-close': checklistCard.event(ev); break;
    case 'callback': ui.cruiseView(false); callBack(); break; // never while the crew flies (src/runner.js)
    case 'announce': playAnnouncement(ev.id); break;
    case 'sound': if (apCharge.scripted(ev.name)) audio.play(ev.name); break; // the charge once per disconnection
    case 'loop': setLoop(ev.name, ev.on); break;
    case 'set': {
      const id = ev.key.startsWith('controls.') ? ev.key.slice('controls.'.length) : null;
      const was = id ? systems.controls[id] : null;
      const spoilersWere = systems.spoilersOut;
      applySet(systems, ev.key, ev.value);
      if (systems.spoilersOut && !spoilersWere) audio.play('spoilers'); // armed for you as the wheels touched
      listenFlaps(); // the captain covering, or the screenplay setting them
      // The captain moving a control for you: it sounds as it does when you move it (its click, the
      // signs' chime, an engine starting...), but it isn't your input.
      if (id) playControl(id, was, systems.controls[id]);
      if (ev.key === 'doors') audio.setDoorsClosed(ev.value === 'closed');
      followView(view, ev); // the brakes off for the push: the windscreen's clock from 0
      if (ev.key === 'thrust' && ev.value === 'flex') {
        audio.play('takeoff');
        if (view.phase === 'takeoff') takeoffChrono.thrustSetAt = elapsed;
      }
      break;
    }
    case 'finish':
      finished = true;
      restAtGate({ audio, heartbeat }); // the sound fades and closes; nothing more is flown or drawn (src/gate-rest.js)
      windscreen.rest(); // the last picture stays; what was kept to draw again is let go
      const report = tally.debrief();
      ui.debrief(report, ev.text, { crew: crewVoices(report.foHeard), ratings }, debriefNotes({ kept: report.chrono }));
      clearSkip();
      ui.onceLine(onceLines.end());
      ui.slept(sleptNotice.end()); // the sleeping-browser line never sits behind the after-landing screen, nor is owed
      ui.cruiseView(false);
      ui.show('debrief');
      break;
    default: break;
  }
}

// The cabin and captain announcements (ANNOUNCE in the screenplay): one variant per flight, not the
// one heard last time (remembered on this computer), one alternative per line. They play on their
// own channel and nothing waits for them. The cabin crew's lines come muffled through the door,
// unsubtitled; the captain's are his voice in the cockpit, subtitled like his other lines.
const LAST_ANNOUNCEMENTS_KEY = 'cockpit.last-announcements';
function playAnnouncement(id) {
  const variants = announcements[id];
  if (!variants) { console.warn(`No announcement "${id}" in announcements.txt`); return; }
  let last = {};
  try { last = JSON.parse(localStorage.getItem(LAST_ANNOUNCEMENTS_KEY)) ?? {}; } catch { last = {}; }
  const variant = chooseVariant(variants, last[id], clock.rate()); // at ×4, the shortest
  try { localStorage.setItem(LAST_ANNOUNCEMENTS_KEY, JSON.stringify({ ...last, [id]: variant.variant })); } catch { /* not remembered */ }
  const lines = performAnnouncement(variant).map((line) => {
    const voice = voiceFor(line.speaker, crew, voiceIds, Math.random, castFile.fixedVoices, madeIds, borrowed, reserved());
    const url = clipFor(voice, line.text);
    const onStart = line.speaker === 'CAPTAINPA' ? () => ui.subtitle(line.speaker, line.text, url ? voice : null) : null;
    return { ...line, url, onStart, level: levelFor(line.speaker, voice) };
  });
  audio.announce(lines);
}

function onControl(id, value) {
  if (!runner) return;
  logEvent({ kind: 'input', id, value });
  runner.setCrew(false); // any control takes your seat back, even one that doesn't move
  if (id === 'apustart' && systems.controls.apustart === 'on') return; // latched until AVAIL
  // EXT PWR without ground power: the button clicks, nothing lights.
  if (!canSelect(systems, id, value)) { audio.play(clickSound(id)); return; }
  const was = systems.controls[id];
  systems.controls[id] = value;
  playControl(id, was, value);
  if (id === 'flaps') listenFlaps();
  if (id === 'chrono' && value === 'run' && view.phase === 'takeoff') takeoffChrono.chronoStarts.push(elapsed);
  runner.handle({ type: 'control', id, value });
}
// A control's sounds as it moves, whoever moves it (src/controls.js).
const apCharge = createApCharge();
function playControl(id, was, now) {
  const sounds = controlSounds(id, was, now, { airborne: systems.airborne, descending: isDescending(systems), controls: systems.controls });
  apCharge.moved(id, now, sounds);
  for (const { name, pan } of sounds) audio.play(name, pan === undefined ? {} : { pan });
}

// Knob turns tick softly, at most one tick every 70 ms however fast the knob spins.
let lastKnobTick = 0;
function onRadio(action) {
  if (!runner) return;
  logEvent({ kind: 'input', id: 'radio', value: action });
  runner.setCrew(false);
  const c = systems.controls;
  if (action === 'swap') {
    audio.play('push');
    if (Number(c.freq) === Number(c.stby)) return; // nothing to swap
    [c.freq, c.stby] = [c.stby, c.freq];
    runner.handle({ type: 'control', id: 'freq', value: c.freq });
    return;
  }
  const nowMs = performance.now();
  if (nowMs - lastKnobTick >= 70) { lastKnobTick = nowMs; audio.play('knob-tick'); }
  const [knob, sign] = [action.startsWith('outer') ? 'outer' : 'inner', action.endsWith('+') ? 1 : -1];
  c.stby = tune(c.stby, knob, sign);
  runner.handle({ type: 'control', id: 'stby', value: c.stby });
}

// Calling the player back: a chime, and if the tab is hidden, the tab title and a notification.
// Silent: no chime; the title, and the notification only if the player allowed them.
function onNotify() {
  if (!('Notification' in window)) { ui.notifyState('Notifications are not available in this browser'); return; }
  Notification.requestPermission().then((p) => ui.notifyState(p === 'granted' ? 'Notifications on' : 'Notifications off'));
}
function callBack() {
  if (!silent) audio.play('callback-chime');
  if (!document.hidden) return;
  callBackAway(window, ui.callback); // the title, then the notification if allowed (src/ui.js: never throws)
}
// The browser may have stopped the sound (the tab away, a call, the briefing left open): wake it up, as the flight
// starts, on a click, a key (not Escape, which pauses) and the tab coming back.
function wakeAudio() {
  if (wakesSound({ started, paused, finished })) audio.resume(); // never at the gate: its sound fades and closes
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  ui.callback(false);
  wakeAudio();
});

// The time control: the flight's speed (×1, ×2, ×4) and the skip offered in the long quiet
// stretches (src/skip.js), shown once the stretch has been quiet a few seconds.
const skipGate = createSkipGate();
let skipShown = null; // the skip on the button now, or null
// The tablet's checklist card (src/checklist-card.js): a checklist being read, and a completed one taken off as a go-around starts.
const checklistCard = createChecklistCard(ui);
// slowOnly: on final and the landing roll ×2 and ×4 can't be chosen (src/clock.js normalOnly); shown so.
let slowOnly = false;
const showTime = () => ui.timeControl(clock.rate(), skipShown, slowOnly);
// The flight's clock and the runner change speed together: the runner keeps your reaction times
// (the captain's takeover, the callout's window...) in real seconds.
function setRate(n) {
  clock.setRate(n);
  runner?.setRate(n);
}
function setSpeed(n) {
  if (!started || paused) return;
  if (n > 1 && normalOnly(systems)) return; // on final: ×1 until the landing roll is over
  setRate(n);
  showTime();
  timelineDue = realElapsed; // the timeline's words go by the new speed at the next tick
}
function clearSkip() {
  skipGate.reset();
  skipShown = null;
  showTime();
}
// The skip that would be offered now (src/skip.js): a named one, or Skip ahead while one of the
// flight's sights (scene.sights, from its jumps.json) is still to come.
function offerNow() {
  const { step, waited } = runner.position();
  return skipOffer({
    phase: view.phase, waiting: runner.waitingFor(), checklist: checklistCard.open(), toGo: systems.toGo, chapters: scene.chapters,
    step, waited, ahead: nextSight(scene.sights, { step, toGo: systems.toGo }),
  });
}
// Called every tick with the real seconds since the last one.
function offerSkip(realSeconds) {
  const shown = skipGate.update(offerNow(), realSeconds);
  if (shown !== skipShown) { skipShown = shown; showTime(); }
}

// The flight's timeline (src/timeline.js): the dot moved a few times a minute (TIMELINE_EVERY real
// seconds, and only by a pixel or more), at once on a new chapter or a skip; never per frame.
const TIMELINE_EVERY = 5;
let timelineShown = null; // the progress drawn, or null
let timelineDue = 0; // realElapsed when it is next looked at
let timelineWords = ''; // the hover's words shown ("Descent in about 20 min")
function showTimeline() {
  timelineDue = realElapsed + TIMELINE_EVERY;
  const now = started && chapterNow ? flightProgress(jumps?.timeline, { chapter: chapterNow.id, phaseTime: view.phaseTime, toGo: clockToGo(systems) }) : null;
  // The words go by the place now and the speed flown (at ×4, the minutes you'll wait); they change
  // about once a minute, and are written only then.
  const words = nextPhaseWords(jumps?.timeline, now, clock.rate(), chapterNow?.id);
  if (words !== timelineWords) { timelineWords = words; ui.timelineWords(words); }
  if (!dotMoves(timelineShown, now)) return;
  timelineShown = now;
  ui.timeline(now);
}

// A skip jumps to the chapter of the phase it names, with that chapter's preset, and the speed goes back to ×1.
// Lines still queued are dropped (their speech waits still finish) and the line being heard stops,
// so the new chapter's first line comes straight away. The flush goes first: the jump queues the new lines.
// Skip ahead lands inside a chapter, about a minute before a sight: that moment's state (its preset),
// the screenplay from its step, and the phase's clock as it was there (the light outside goes by it).
function onSkip() {
  const offer = skipShown;
  if (!started || paused || !offer) return;
  // Offered now? The button may be a tick behind (a radio call, a checklist just began): ignore the click.
  const now = offerNow();
  if (offer.ahead ? now?.ahead !== offer.ahead : now?.to !== offer.to) return;
  const sight = offer.ahead;
  const chapter = scene.chapters.find((c) => c.id === (sight ? sight.chapter : chapterOfPhase(scene.chapters, offer.to)));
  if (!chapter) return; // this flight has no chapter of that phase
  audio.flushSpeech();
  audio.stopAnnouncement(0.3);
  ui.subtitle('', '');
  ui.prompt(null);
  hinted = null;
  ui.hint(null);
  checklistCard.jump(); // a checklist half-read closes; one already closed keeps its single "· complete"
  ui.transmitting(false);
  const preset = sight ? sight.preset : chapter.preset;
  applyPreset(systems, preset);
  presetLoops(preset.loops);
  audio.setDoorsClosed(systems.doors === 'closed');
  flapsHeard = systems.controls.flaps; // a jump, not a flaps movement
  apCharge.reset(); // a jump, not a disconnection
  setRate(1);
  finalGate.reset();
  runner.jumpTo(chapter.id, systems, sight ? { step: sight.stepIndex, elapsed: sight.elapsed } : null); // its chapter event clears the skip
  parkedJumped(); // (the parked aircraft: no past to keep their detail by: src/parked-aircraft.js keepDetail)
  music?.jumped(systems); // the music plays on; a moment not yet come still comes
  if (sight) Object.assign(view, { phaseTime: sight.phaseTime, chapterLead: 0 }); // (the seconds into its chapter)
  ui.place(systems, boot.state); // (a jump: every lever where it is now, none seen moving there)
  clearSkip();
  showTimeline();
}
let lastInput = performance.now();
function noteInput() {
  lastInput = performance.now();
  ui.callback(false);
  ui.cruiseView(false);
}
// The cruise view is offered in the cruise while the captain isn't waiting for the player (with the
// crew flying, he never is).
function cruiseViewAllowed() {
  const kind = runner?.waitingFor()?.kind;
  return view.phase === 'cruise' && (crewFlies || kind === undefined || kind === 'pause' || kind === 'sys' || kind === 'speech');
}
// A click anywhere folds the cruise view away; a click on the windscreen, when it is allowed,
// unfolds it. This pointerdown does both, so the one that unfolds never folds it straight back.
const windscreenBox = document.getElementById('windscreen');
addEventListener('pointerdown', (e) => {
  wakeAudio();
  if (!started || menuClick(e)) return; // (a right-click is the browser's menu, not yours on the cockpit)
  // A cockpit control touched takes your seat back, even one already where you put it (its click
  // then does nothing more).
  if (e.target.closest?.('.control')) runner.setCrew(false);
  // The time corner and the music's play button (over the picture, so the cruise view stays as it is): their clicks do the rest.
  if (e.target.closest?.('#time-control, #music-play')) { lastInput = performance.now(); return; }
  if (!ui.isCruiseView() && windscreenBox.contains(e.target) && cruiseViewAllowed()) {
    lastInput = performance.now();
    ui.callback(false);
    ui.cruiseView(true);
    return;
  }
  noteInput();
});

// The flaps' hydraulic motors: heard whenever the flaps lever moves, whoever moves it (the
// player, the captain covering, the screenplay), running about 4 s per position travelled.
let flapsHeard = null;
function listenFlaps() {
  const now = systems.controls.flaps;
  if (flapsHeard === null || now === flapsHeard) return;
  audio.flaps(flapsMotorSeconds(flapsHeard, now, aircraftOf(systems).flaps));
  flapsHeard = now;
}

// The cockpit's quiet life: now and then a pen, a page, a cup, a seat, a passenger's call or
// the printer. Never during the line-up and take-off, and no seat sounds while the captain is out
// on his break (his seat is empty).
const SEAT_SOUNDS = new Set(['captain-shift', 'seat-creak']);
// They keep real time: at ×2 or ×4 the cockpit doesn't get busier.
let foley = null; // the next one, and when (in real seconds flown, realElapsed)
let realElapsed = 0;
function scheduleFoley() {
  const f = nextFoley(Math.random, traffic, { powered: systems.powered });
  foley = { ...f, at: realElapsed + f.in };
}
function playFoley() {
  if (!foley || realElapsed < foley.at) return;
  const seatEmpty = runner?.lifePlaying() === 'break' && SEAT_SOUNDS.has(foley.name);
  if (view.phase !== 'takeoff' && !seatEmpty) {
    const s = mix.sounds[foley.name] ?? {};
    audio.play(foley.name, { gain: (s.gain ?? 1) * foley.level, pan: foley.pan, rate: (s.rate ?? 1) * foley.rate });
  }
  scheduleFoley();
}
// Now and then, the forward lavatory's flush through the door (src/foley.js): rare, in real time
// like the rest, only in the air with the signs off. Due while it can't be heard, it waits a minute
// or two and looks again.
let flush = null;
function scheduleFlush() {
  const f = nextFlush(Math.random, traffic);
  flush = { ...f, at: realElapsed + f.in };
}
function playFlush() {
  if (!flush || realElapsed < flush.at) return;
  if (!flushAllowed(systems, view.phase)) { flush.at = realElapsed + flushRetry(); return; }
  const s = mix.sounds['toilet-flush'] ?? {};
  audio.play('toilet-flush', { gain: (s.gain ?? 1) * flush.level, rate: (s.rate ?? 1) * flush.rate });
  scheduleFlush();
}

// The airport's life at the gate (sound pass 1). LOOP departure-ambience / arrival-ambience in the
// screenplay turn on that airport kit's gate beds (src/airports.js gateSounds), and its events then come
// now and then (src/foley.js nextGateEvent) while the aircraft stands still on the ground with both engines
// off (at the stand the systems still say taxiing, so that isn't asked). Any other
// LOOP name is an ordinary mix loop.
let gateKit = null; // the kit whose gate sounds are on
let gateEvent = null; // the next event, and when (realElapsed)
function setLoop(name, on) {
  const side = GATE_AMBIENCE[name];
  if (!side) { audio.loop(name, on); return; }
  const kit = airports[side];
  for (const bed of gateSounds(kit).beds) audio.loop(bed, on, on ? 4 : 8);
  if (on) { gateKit = kit; scheduleGateEvent(); } else if (gateKit === kit) { gateKit = null; gateEvent = null; }
}
// A chapter's preset loops (a jump or a skip): those listed come on; the gate's ambience, if not listed, goes.
function presetLoops(list) {
  const names = String(list ?? '').split(',').filter(Boolean);
  for (const name of Object.keys(GATE_AMBIENCE)) if (!names.includes(name)) setLoop(name, false);
  for (const name of names) setLoop(name, true);
}
function scheduleGateEvent() {
  const e = gateKit ? nextGateEvent(Math.random, gateSounds(gateKit).events, traffic) : null;
  gateEvent = e ? { ...e, at: realElapsed + e.in } : null;
}
function playGateLife() {
  if (!gateEvent || realElapsed < gateEvent.at) return;
  if (!systems.airborne && systems.speed < 1 && systems.eng1.n2 < 5 && systems.eng2.n2 < 5) {
    const s = mix.sounds[gateEvent.name] ?? {};
    audio.play(gateEvent.name, { gain: (s.gain ?? 1) * gateEvent.level, pan: gateEvent.pan, rate: (s.rate ?? 1) * gateEvent.rate });
  }
  scheduleGateEvent();
}
// The smoothness monitor (src/perf-overlay.js): always measuring, shown with F or ?perf in the address.
const perf = createPerfMonitor({ parent: document.querySelector('.windscreen-wrap'), on: new URLSearchParams(location.search).has('perf') });

// The flight: driven by a worker's timer and the real clock, so it keeps going in a hidden tab
// (the page's own timers slow to one a minute there, a worker's don't). At ×2 or ×4 each tick
// flies two or four times as many 0.1 s steps (src/clock.js).
function simTick() {
  if (finished) return; // at the gate, the game rests (src/gate-rest.js): the heartbeat is stopping
  perf.tick();
  if (!started || paused) sayOnce(onceLines.tick({ visible: false })); // (owed its time again after the pause)
  if (!started || paused) { clock.reset(); sayIfSlept(sleptNotice.tick({ underway: started, paused })); return; }
  let flown = 0;
  for (const step of clock.take()) {
    elapsed += step;
    flown += step;
    const landed = systems.touchdown && !systems.airborne;
    // (headingDue: a controller's heading not read back and set yet; the vector point waits for it.)
    tickSystems(systems, step, { headingDue: runner.headingDue(), playerAway: runner.playerAway() });
    checklistCard.tick(systems); // a go-around: the landing checklist is no longer complete
    if (landingWatch.landed(landed, systems.touchdown && !systems.airborne)) noteLanding();
    // The wheels touch: the thump and the roll (src/audio.js, touchdown), and the ground spoilers
    // coming up if they were armed.
    if (!landed && systems.touchdown && !systems.airborne) {
      audio.touchdown(systems);
      // A height or a word of the approach still waiting to be heard is not said on the runway (the runner drops the
      // rest of the approach's talk the same way, src/runner.js dropToLanding).
      audio.dropWaitingSpeech();
      if (systems.spoilersOut) audio.play('spoilers');
    }
    runner.tick(step, systems);
  }
  // The flight ended on this tick (its FINISH among the steps): the gate rests, nothing after the steps runs.
  if (finished) return;
  // On final, back to ×1 by itself (src/clock.js, createFinalGate).
  if (finalGate.update(systems.onGlide) && clock.rate() > 1) { setRate(1); showTime(); }
  // And it stays at ×1 to the end of the landing roll, a flight joined on final too; the buttons say so.
  if (normalOnly(systems) !== slowOnly) { slowOnly = !slowOnly; if (slowOnly && clock.rate() > 1) setRate(1); showTime(); }
  view.phaseTime += flown;
  realElapsed += flown / clock.rate();
  boot.step(systems.powered, flown);
  audio.update(systems, flown, flown / clock.rate());
  music?.tick(flown / clock.rate(), systems);
  playlist.tick(flown / clock.rate(), { momentPlaying: Boolean(music?.playing()) });
  showMusic();
  listenFlaps();
  playFoley();
  playFlush();
  playGateLife();
  offerSkip(flown / clock.rate());
  noteSight(); // (stage 4: a sight passed in the cruise, to carry on from)
  if (realElapsed >= timelineDue) showTimeline();
  // In the cruise, the cockpit folds away after a minute without input,
  // but never while the captain is waiting for the player.
  if (cruiseViewAllowed() && performance.now() - lastInput > 60000) ui.cruiseView(true);
  sayOnce(onceLines.tick({ folded: ui.isCruiseView(), crewFlies, visible: !document.hidden, seconds: flown / clock.rate() }));
  // After the fold: a line owed is shown only where it is seen (src/slept.js).
  sayIfSlept(sleptNotice.tick({ lost: clock.threwAway(), underway: true, visible: sleptVisible(), seconds: flown / clock.rate() }));
}
let ticking = false;
// The flight's heartbeat, stopped at the gate (restAtGate): the worker's tick, or the plain timer.
let heartbeat = null;
const tickWithTimer = () => {
  if (ticking) return;
  ticking = true;
  const timer = setInterval(simTick, 100);
  heartbeat = { stop: () => clearInterval(timer) };
};
try {
  const worker = new Worker(new URL('tick-worker.js', import.meta.url));
  worker.onmessage = simTick;
  worker.onerror = () => { worker.terminate(); tickWithTimer(); }; // the worker file didn't load
  heartbeat = { stop: () => worker.terminate() };
} catch {
  tickWithTimer(); // no workers here (e.g. opened from a file): a plain timer
}

// The picture: drawn on animation frames, only when the page is visible. The smoothness monitor
// times each one. In front, every frame; visible but behind another window (the game in a corner
// while the player works), 30 a second (src/frame-pace.js says why), so it costs less. The focus
// is asked every frame, so it comes back to full rate on the very next one. drawFrame's dt runs
// from the last drawn frame, so a frame left out only makes the next step longer: nothing speeds
// up or jumps, and the flight and its sound tick in the worker whatever is drawn.
let lastFrame = 0;
const framePace = createFramePace();
function frame(nowMs) {
  if (finished) return; // at the gate: nothing more is drawn (src/gate-rest.js), the last picture stays behind the screen
  if (framePace.due(nowMs, document.hasFocus())) perf.frame(drawFrame, nowMs, view.phase, framePace.aim());
  requestAnimationFrame(frame);
}
function drawFrame(nowMs) {
  const dt = Math.min(1, ((nowMs - lastFrame) / 1000) * clock.rate()); // flight seconds, one at most per frame
  lastFrame = nowMs;
  if (started && !paused) {
    const kind = runner.waitingFor()?.kind;
    if (kind !== 'control' && kind !== 'sys' && kind !== 'pause') { hinted = null; ui.hint(null); }
    tablet.setNeeded(!crewFlies && (waitsForPlayer(kind) || hinted !== null || checklistCard.open())); // a tucked-away tablet comes back
    ui.render(systems, boot.state);
    const shown = screenHeading.step(systems, dt);
    // (clockRate: the picture's cadences, the city's lamps 20 a second and the cumulus 30, go by real time, dt ÷ it.)
    Object.assign(view, { heading: shown.heading, headingTurned: shown.turned, headingSnapped: shown.snapped, clockRate: clock.rate() });
    drawLight(windscreen.update(view, systems, dt));
    drawScreens(dt, shown.heading);
  }
}
// The cockpit's light follows the windscreen's daylight (its scenery's light; Nice–Orly's from the
// time of day, src/lighting.js daylight) and the light switches; the window itself is never dimmed
// (it is the outside). Its mood follows the scene outside: the horizon's colour, the aurora, the
// family's own cockpit colours (src/lighting.js cockpitMood).
// (The low sun near the nose darkens the panels a little: src/sky-details.js sunGlare.)
function drawLight(p) {
  noteTableaux(p.tableaux);
  eclipseCool = eclipseCoolOf(p.eclipse); // (the systems display's outside air, under the eclipse's shadow)
  const day = p.daylight ?? daylight(p.timeOfDay);
  const mood = cockpitMood(p, day, sceneryOf(systems).cockpit);
  const light = cockpitLight(systems, day * (1 - (p.skyDetails?.glare?.panels ?? 0)));
  if (p.eclipse) light.screens *= eclipseScreensOf(p.eclipse); // (turned down for totality: src/eclipse.js)
  ui.light(light, sunWash(p, day), systems.powered && systems.controls.annlt === 'dim', mood);
  drawGlint(p, day);
}
// The sun glint on the cockpit (src/sky-details.js sunGlint): now and then in a turn by day, a small
// streak of light sliding across a screen's bezel; one element, written only while it slides.
// A developer switch, scene1/?glint=1: one every GLINT_EVERY_SHOWN seconds whatever the light and the
// bank, so it can be watched on purpose (it fires in a turn by day, under 3 s, 2 to 6 times a flight:
// Remy, 13 Nov, "Did not see it"). Nothing in the normal game uses it.
const showGlint = new URLSearchParams(location.search).get('glint') === '1';
const GLINT_EVERY_SHOWN = 8;
let glint = null;
let glintNode = null;
let glintTrack = null;
let glintShown = '';
function drawGlint(p, day) {
  const shared = sceneryOf(systems).details?.sunGlint;
  if (!shared) return;
  const cfg = showGlint ? { ...shared, every: GLINT_EVERY_SHOWN, chance: 1 } : shared;
  const ok = showGlint || (systems.airborne && day > 0.6 && (p.sunVisible ?? 0) > 0.5 && Math.abs(Number(systems.bank) || 0) > cfg.minBank);
  glint = glintStep(glint, cfg, trafficSeed(systems), systems.t, ok);
  const g = glintLevel(glint, cfg, systems.t);
  if (g && !glintNode) {
    const screens = [...document.querySelectorAll('.display')];
    if (!screens.length) return;
    // (Along the chosen screen's top bezel: a thin track over it, in the screens' row, placed once.)
    const screen = screens[Math.floor(glint.at * screens.length) % screens.length];
    glintTrack = document.createElement('div');
    glintTrack.className = 'sun-glint-track';
    Object.assign(glintTrack.style, { left: `${screen.offsetLeft}px`, top: `${screen.offsetTop}px`, width: `${screen.offsetWidth}px` });
    glintNode = document.createElement('div');
    glintNode.className = 'sun-glint';
    glintTrack.append(glintNode);
    screen.offsetParent?.append(glintTrack);
  }
  // (Across the bezel in its own seconds: the streak is 26 % of the track wide (scene1/style.css) and
  // translateX is a share of its own width, so -100 % puts its right edge on the track's left end and
  // 360 % its left edge all but off the right. It already swept the whole bezel; it is small and faint,
  // which is why Remy never caught one - scene1/?glint=1 above is the way to watch it.)
  const style = g ? `translateX(${(-100 + 460 * g.u).toFixed(1)}%)|${g.opacity}` : '';
  if (style === glintShown) return;
  glintShown = style;
  if (!g) { glintTrack?.remove(); glintTrack = null; glintNode = null; return; }
  glintNode.style.transform = style.split('|')[0];
  glintNode.style.opacity = String(g.opacity);
}
function drawScreens(dt, track) {
  pfd.update(systems, { flight, track, bank: followBank(systems, dt), approach: followApproach(systems, dt) });
  nd.update(systems, { flight, route, dt, track });
  ewd.update(systems);
  sd.update(systems);
  for (const [name, cover] of Object.entries(bootCovers)) cover(boot.state(name));
}

// Arrow keys turn the standby knobs: up/down the inner (kHz), left/right the outer (MHz).
// In the stacked layout the page scrolls, so the arrows and space are only taken when they are
// wanted: the arrows while the captain is waiting for the radio, space while something waits on it.
const ARROWS = { ArrowUp: 'inner+', ArrowDown: 'inner-', ArrowLeft: 'outer-', ArrowRight: 'outer+' };
let hinted = null; // the control the captain is waiting for, if any
// The captain's card, pressed (a finger, a pen, the mouse), answers as Space does: one path for both (src/answer.js).
const answer = createAnswer({ ui, runner: () => runner, log: logEvent });
const promptBox = document.getElementById('prompt');
createCardPress(document.getElementById('radio'), {
  win: window, answer, menuClick,
  game: () => ({ started, finished, paused, noteOpen: Boolean(noteBox?.isOpen()), crewFlies, kind: runner?.waitingFor()?.kind, shown: !promptBox.hidden }),
});
document.addEventListener('visibilitychange', () => { if (document.hidden) answer.away(); });
addEventListener('keydown', (e) => {
  if (noteBox?.isOpen()) return; // the playtest note's box is open: the game hears no keys
  if (e.code !== 'Escape') wakeAudio();
  if (notTheGames(e)) return; // the browser's shortcuts, and Cmd or Shift alone (a screenshot of the cruise view)
  const letter = e.repeat ? null : letterOf(e); // once a press
  // F: the smoothness monitor. Not the player's input (the cruise view stays).
  if (letter === 'F') { perf.toggle(); return; }
  // N: a playtest note (developer mode only). Not the player's input either.
  if (noteBox && letter === 'N') { e.preventDefault(); noteBox.open(); return; }
  // M: the silent button. Not the player taking their seat back.
  if (letter === 'M') { toggleSilent(); return; }
  if (!flightKeysOn({ started, finished })) return;
  if (e.code === 'Escape' && e.repeat) return; // held: one pause, not on and off
  noteInput();
  if (e.code === 'Escape') {
    paused = !paused;
    ui.paused(paused);
    if (paused && answer.heldBy() === 'card') answer.away();
    if (paused) { setRate(1); showTime(); audio.suspend(); } // the pause screen puts the flight back to ×1
    else { audio.resume(); clock.reset(); }
    return;
  }
  if (letter === 'H') { ui.toggleHints(); return; }
  if (letter === 'T') { if (!stacked.matches) tablet.toggle(); return; } // wide layout only
  if (ARROWS[e.code] && !paused) {
    if (stacked.matches && hinted !== 'freq') return; // let the page scroll
    e.preventDefault();
    onRadio(ARROWS[e.code]);
    return;
  }
  if (e.code !== 'Space' || paused) return;
  if (stacked.matches && !ANSWER_WAITS.includes(runner.waitingFor()?.kind) && !crewFlies) return; // let the page scroll
  e.preventDefault();
  if (e.repeat) return;
  answer.down('space');
});

// The "on air" light goes with your finger, whatever is on screen: Space let go while paused or in the note's box, or in
// another window (its release never comes here). The call itself is as before: sent by a release heard in the flight.
addEventListener('blur', () => answer.away());
addEventListener('keyup', (e) => {
  if (e.code !== 'Space') return;
  const heard = !noteBox?.isOpen() && flightKeysOn({ started, finished }) && !paused;
  if (heard) e.preventDefault();
  answer.up('space', heard);
});

// Developer mode's playtest notes (src/playtest-notes.js, docs/playtest-notes.md): on this Mac's own
// server (?dev=off hides them). N or the Note button pauses the flight and opens a box; the note
// goes to playtest-notes/ (tools/serve.py) with the moment, the systems, the sounds and lines of the
// last 30 s of play, the mix and a picture of the cockpit. Off, none of this exists.
function noteContext() {
  return {
    savedAt: new Date().toISOString(),
    page: location.pathname,
    flags: Object.fromEntries(new URLSearchParams(location.search)),
    flight: {
      // Which flight (src/flights.js: nice-orly, orly-keflavik) and its route: the callsign is the same on both.
      id: choice.flight.id, route: `${flight.from} to ${flight.to}`,
      callsign: flight.callsign, started, pausedBefore: paused, speed: clock.rate(),
      flightSeconds: Math.round(elapsed * 10) / 10, flightTime: clockText(elapsed), playedSeconds: Math.round(realElapsed * 10) / 10,
      chapter: chapterNow, phase: view.phase, phaseSeconds: Math.round(view.phaseTime * 10) / 10,
      waitingFor: runner?.waitingFor() ?? null, lifePlaying: runner?.lifePlaying() ?? null,
      traffic, welcomeBy, crew: started ? { ...crew } : null,
    },
    systems: summariseSystems(systems),
    sound: audio ? { ...audio.state(), playerVolumes: { ...volumes } } : null,
    recent: collapseRepeats(eventLog.recent(realElapsed)),
    onScreen: pageText(document),
    mix,
    window: { width: innerWidth, height: innerHeight, browser: navigator.userAgent },
  };
}
let chapterNow = null;
const eventLog = devMode(location) ? createEventLog() : null;
// Each event stamped with the seconds of play (frozen while paused) and the flight's time.
function logEvent(event) {
  eventLog?.add({ at: Math.round(realElapsed * 10) / 10, flight: Math.round(elapsed * 10) / 10, ...event });
}
let noteBox = null;
if (eventLog) {
  let context = null;
  let picture = null;
  // The box pauses a flight under way and carries it on when closed; at the gate it pauses nothing (the sound's
  // fade and close go on: src/playtest-notes.js createNotePause).
  const notePause = createNotePause({
    game: () => ({ started, finished, paused }),
    pause: () => { paused = true; audio.suspend(); },
    resume: () => { paused = false; audio.resume(); clock.reset(); },
  });
  noteBox = createNoteBox(document, {
    onOpen() {
      ui.transmitting(false); // (its box hears the keys from here, a release of Space too)
      context = noteContext(); // the moment N was pressed, not the moment Save is
      picture = drawCockpit(document).catch((err) => { console.warn(`Note picture not drawn: ${err.message}`); return null; });
      notePause.opened();
      return started ? `${context.flight.flightTime} · ${chapterNow?.title ?? view.phase}` : '';
    },
    async onSave({ text, screenshot }) {
      const res = await fetch(NOTES_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: { text, ...context, recentSeconds: RECENT_SECONDS }, screenshot: screenshot ? await picture : null }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { name } = await res.json();
      console.info(`Playtest note saved: playtest-notes/${name}`);
      return name;
    },
    onClose() {
      notePause.closed();
    },
  });
}
