import { parseCondition } from './screenplay.js';
import { chapterOfPhase } from './phases.js';

// Skips: offered in the long, quiet stretches of the flight, each naming where it goes (and, while a
// moment worth seeing is still to come, Skip ahead instead: below). Keyed by
// phase (src/phases.js), the target a phase too: a skip jumps to the flight's chapter of that phase
// (chapterOfPhase), with its preset. Never in the approach or the landing.
// onward: offered only while the chapter it goes to starts at least ONWARD_MIN_NM further along the
// route, so the skip always moves the flight on: with the talk running late the aircraft passes that
// start with the chapter before it still going (the climb's by up to 150 NM at ×4, the descent's last
// quiet stretch on most flights), and a skip there would put the aircraft back and refill its fuel.
export const SKIPS = {
  'taxi-out': { to: 'takeoff', label: 'Skip to the holding point' },
  climb: { to: 'cruise', label: 'Skip to cruise', onward: true },
  cruise: { to: 'top-of-descent', label: 'Skip to descent', onward: true },
  descent: { to: 'approach', label: 'Skip to approach', onward: true },
  'taxi-in': { to: 'arrival-gate', label: 'Skip to the stand' },
};
export const ONWARD_MIN_NM = 5;

// Skip ahead (docs/archive/2026-11-10-skip-ahead-and-timeline-design.md): while one of the flight's sights
// (its moments worth seeing: flight.json's sights) is still to come, the skip offered from the cruise
// on goes to about a minute before it instead, never saying what it is (the landings: jumps.json's
// sights, src/screenplay.js sightLandings). After the last one, the named skips above. Never in the
// approach or the landing (those phases have no skip).
export const AHEAD_LABEL = 'Skip ahead';
const AHEAD_PHASES = new Set(['cruise', 'descent', 'taxi-in']);
// A landing counts as ahead only this many NM further along the route (in the air), so a skip
// never puts the aircraft back, even a little (the robot's flight and yours differ by a few miles).
export const AHEAD_MIN_NM = 1;
// (On the ground, where the distance to go doesn't move: this many seconds further into the same wait.)
export const AHEAD_MIN_SECONDS = 5;

// The first of the flight's sights still to come, or null once all have come. sights: the scene's
// (src/screenplay.js sightLandings: each its landing and the sight's own place, sightStep and
// sightToGo); step: the screenplay's step now (position().step, src/runner.js); toGo: the distance
// to go now. A sight is still to come while the screenplay hasn't reached its step, or is on it
// (a wait for the aircraft) short of where it comes.
export function nextSight(sights = [], { step = -1, toGo = Infinity } = {}) {
  return sights.find((s) => s.sightStep > step || (s.sightStep === step && Number(toGo) > s.sightToGo)) ?? null;
}

// Whether a sight's landing is ahead of where the flight is: later in the screenplay, or on the very
// wait the screenplay is on (Nice–Orly's Alps land 90 s into the cruise's long pause, its only quiet
// stretch before them) further into it; and, before the arrival, further along the route. waited:
// the seconds the screenplay has waited on its step (position().waited). (A chapter jump may start
// past it: the sight is then only a moment away, and no skip is offered until it has come.)
export function landingAhead(sight, { step = -1, toGo = Infinity, waited = 0 } = {}) {
  if (!sight || sight.stepIndex < step) return false;
  const arrived = !(Number(toGo) > 0);
  if (sight.stepIndex === step && arrived && !(Number(waited) < sight.elapsed - AHEAD_MIN_SECONDS)) return false;
  return arrived || sight.toGo < Number(toGo) - AHEAD_MIN_NM;
}

// The last of a chapter's sight landings the flight has passed now (flown past, or landed on by a skip ahead), as
// an index into sights (the scene's, as nextSight), or -1 when none: what "Where you left off" restarts at inside
// the cruise (src/progress.js carrySight). chapter: the chapter flying (its id; only its own landings count);
// step, toGo, waited: as landingAhead. A landing is passed once the screenplay is past its step, or on it and the
// landing no longer ahead (landingAhead): never while a line before it is still to come, so restarting there says
// nothing twice that was never said and leaves nothing out.
export function lastLandingPassed(sights = [], { chapter, step = -1, toGo = Infinity, waited = 0 } = {}) {
  let last = -1;
  sights.forEach((s, i) => {
    if (s.chapter !== chapter) return;
    if (s.stepIndex < step || (s.stepIndex === step && !landingAhead(s, { step, toGo, waited }))) last = i;
  });
  return last;
}

// The last of the cruise's restart points (the scene's restarts, src/screenplay.js restartLandings) the flight is past
// now, as an index, or -1: what "Where you left off" restarts at (src/progress.js), never a skip. The arguments as
// lastLandingPassed's. Past, strictly (the screenplay past its step, or on it as long; the aircraft at its place or
// beyond), so carrying on never starts ahead of where you were, in the talk or on the route.
export function lastRestartPassed(restarts = [], { chapter, step = -1, toGo = Infinity, waited = 0 } = {}) {
  return restarts.findLastIndex((r) => r.chapter === chapter && Number(toGo) <= r.toGo
    && (r.stepIndex < step || (r.stepIndex === step && waited >= r.elapsed)));
}

// The waits where the flight waits on the player: a switch, a YOU line (or a checklist response,
// the welcome), a radio call, a callout.
const PLAYER_WAITS = new Set(['control', 'confirm', 'ptt', 'callout']);
// The waits that make a stretch quiet: for the aircraft (an altitude, the taxi...) or a pause.
// Someone talking, or ATC about to answer, neither starts nor ends a quiet stretch: a radio call
// may follow, so a long line alone never brings the button up.
const QUIET_WAITS = new Set(['sys', 'pause']);

// The skip offered now, or null: { from, to (phases), label, quiet }, or for a skip ahead { from,
// ahead (the sight's landing), label, quiet }. phase: the phase flying;
// waiting: the runner's waitingFor() (null between steps); checklist: a checklist is open (its challenges are read between your
// responses, so it is never quiet while one is open); toGo: the distance to go now (NM), for the
// skips that must move the flight on (onward); chapters: the flight's (scene.chapters), whose starts say
// where each skip lands (a start with no distance to go of its own: no such rule). ahead: the next sight still to come
// (nextSight), or null; step, waited: the screenplay's step now and how long it has waited on it. From the cruise on, while a sight is still
// to come, the skip is Skip ahead when its landing is ahead, and none when it isn't (the sight is a
// moment away): a named skip never jumps over a sight. quiet: this moment counts towards
// the quiet stretch the button waits for (createSkipGate).
export function skipOffer({ phase, waiting = null, checklist = false, toGo = Infinity, chapters = [], step = -1, waited = 0, ahead = null }) {
  const skip = Object.hasOwn(SKIPS, phase) ? SKIPS[phase] : null;
  if (!skip || checklist || PLAYER_WAITS.has(waiting?.kind)) return null;
  if (ahead && AHEAD_PHASES.has(phase)) {
    return landingAhead(ahead, { step, toGo, waited }) ? { from: phase, ahead, label: AHEAD_LABEL, quiet: QUIET_WAITS.has(waiting?.kind) } : null;
  }
  const { onward, ...shown } = skip;
  if (onward) {
    const lands = Number(chapters.find((c) => c.id === chapterOfPhase(chapters, skip.to))?.preset?.toGo ?? NaN);
    if (Number.isFinite(lands) && !(Number(toGo) >= lands + ONWARD_MIN_NM)) return null;
  }
  return { from: phase, ...shown, quiet: QUIET_WAITS.has(waiting?.kind) };
}

// The button shows only once a stretch has been quiet for `settle` seconds, so it doesn't flicker
// between one switch and the next; it goes at once when something is asked of the player.
// update(offer, dt): the offer now (skipOffer) and the seconds since the last update; returns the
// offer to show, or null. The quiet is counted from the first update that sees the offer, and only
// while the offer is quiet (someone talking pauses the count, it doesn't reset it).
// reset(): start afresh (a new chapter, a skip, a new flight).
// Where an offer goes: the phase, or the skip ahead's landing.
const target = (offer) => (offer?.ahead ? `ahead@${offer.ahead.stepIndex}` : offer?.to);
export function createSkipGate(settle = 4) {
  let candidate = null;
  let quiet = 0;
  return {
    update(offer, dt) {
      if (!offer || target(offer) !== target(candidate)) { candidate = offer; quiet = 0; return null; }
      if (offer.quiet) quiet += Math.max(0, dt);
      return quiet >= settle - 1e-9 ? candidate : null;
    },
    reset() { candidate = null; quiet = 0; },
  };
}

// Whether this runner event is a line of the route moment `moment` said by the screenplay itself (not
// a life scene's, not an aside): how a sight with a moment comes (tools/lib/jumps.mjs) and a music cue
// (src/music.js). pos: the runner's position() at the event; steps: the scene's steps; where: the
// script's where (src/script.js), which names the moment a line comes from.
export function momentSaid(moment, e, pos, steps, where) {
  if (!moment || e?.type !== 'say' || e.interject || !pos || pos.aside || pos.life) return false;
  const step = steps?.[pos.step];
  return step?.type === 'say' && where?.(step.line)?.moment === moment;
}

// The flight's sights, its moments worth seeing (flight.json's sights), as hooks: each { about,
// moment, when }: moment, a route moment's name (the sight comes with its first line the screenplay
// itself says), when, a condition on the aircraft (toGo<=32), or both (that moment's first line once
// the condition holds). Never shown on screen; tools/make-jumps.mjs finds where a skip ahead lands
// before each. Gives [{ about, moment, cond }]; a broken one throws.
export function sightHooks(flight) {
  const list = flight?.sights;
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new Error('flight.json: sights should be a list');
  return list.map((h, i) => {
    const at = `flight.json: sights ${i + 1}`;
    if (h === null || typeof h !== 'object' || Array.isArray(h)) throw new Error(`${at}: should be { about, moment, when }`);
    if (h.moment === undefined && h.when === undefined) throw new Error(`${at}: needs a moment, a when, or both`);
    if (h.moment !== undefined && typeof h.moment !== 'string') throw new Error(`${at}: moment should be a route moment's name`);
    let cond = null;
    if (h.when !== undefined) {
      try { cond = parseCondition(String(h.when), flight, 0); } catch (e) { throw new Error(`${at}: when: ${e.message.replace(/^Line 0: /, '')}`); }
    }
    return { about: typeof h.about === 'string' ? h.about : '', moment: h.moment ?? null, cond };
  });
}
