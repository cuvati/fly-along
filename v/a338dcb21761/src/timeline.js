// The flight's timeline (docs/archive/2026-11-10-skip-ahead-and-timeline-design.md): a thin line from gate
// to gate with one soft dot for where you are. No marks, no numbers, no names: the moments keep
// their mystery.
//
// Where the dot is: the share of the flight flown, in time, measured on the robot's flight gate to
// gate (the flight's jumps.json `timeline`, written by tools/make-jumps.mjs: each chapter's start in
// seconds and its distance to go, and the flight's end). Inside a chapter that covers miles (the
// climb, the cruise, the descent, the approach) the dot goes by the distance flown, so ×4, a skip or
// a slow taxi never puts it wrong; in one that stays put (at the gate, the taxi, the take-off roll,
// the landing) by the chapter's clock, never past the chapter's end.

// A chapter covering fewer miles than this goes by its clock (the take-off: about one mile).
export const MILES_MIN = 5;
// The dot moves only by at least this share of the line (about a pixel), so it is written a few
// times a minute at most, never every frame.
export const DOT_STEP = 0.002;

const clamp01 = (x) => Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));

// timeline: { chapters: [{ id, at, toGo }], end }; now: { chapter (its id), phaseTime (seconds into
// it), toGo (the distance to go) }. Gives 0 (the gate) to 1 (parked), or null when the flight has no
// timeline or the chapter isn't in it (the line then stays hidden).
export function flightProgress(timeline, now = {}) {
  const at = flightSeconds(timeline, now);
  return at === null ? null : clamp01(at / Number(timeline.end));
}

// The same place in seconds of the robot's flight from the gate (0 to the timeline's end), or null:
// the light's clock (src/light-clock.js).
export function flightSeconds(timeline, { chapter, phaseTime = 0, toGo = 0 } = {}) {
  const list = timeline?.chapters;
  const end = Number(timeline?.end);
  if (!Array.isArray(list) || !list.length || !(end > 0)) return null;
  const i = list.findIndex((c) => c.id === chapter);
  if (i < 0) return null;
  const c = list[i];
  const n = list[i + 1] ?? { at: end, toGo: c.toGo };
  const span = Math.max(0, n.at - c.at);
  const miles = c.toGo - n.toGo;
  const done = miles > MILES_MIN ? clamp01((c.toGo - Number(toGo)) / miles) : span > 0 ? clamp01(Number(phaseTime) / span) : 1;
  return c.at + done * span;
}

// Whether the dot drawn at `shown` (null: not yet) should move to `now`: a new place at least
// DOT_STEP away, or the line appearing or going.
export function dotMoves(shown, now) {
  if (shown === null || now === null) return shown !== now;
  return Math.abs(now - shown) >= DOT_STEP;
}

// Hovering the line (or focusing it) shows the next phase in small words, "Descent in about 20 min"
// (the design's "Hovering it"). Phases only, never the moments: those keep their mystery.
// A phase starts with one of these chapters (the aircraft's chapter ids, the same on every flight);
// the chapters not named here (the before-start checks, the descent's own chapter after the top of
// descent) carry on the phase before them. The timeline's last chapter is the arrival at the gate.
export const PHASE_STARTS = {
  pushback: 'Pushback', start: 'Engine start', taxi: 'Taxi', takeoff: 'Take-off', climb: 'Climb',
  cruise: 'Cruise', tod: 'Descent', approach: 'Approach', landing: 'Landing', taxiin: 'Taxi in',
};
export const ARRIVAL = 'At the gate';

// The next phase from `progress` (0 to 1, flightProgress) in `chapter` (its id): { name, seconds }
// (seconds of flight to it, by the robot's flight at ×1, never below 0), or null when there is none
// ahead (or no timeline). Looked for after the chapter flown, not by the progress alone: a chapter
// that lasts longer for you than for the robot (a slow taxi, the captain waiting on you) holds the dot
// at its end, and the next phase is still the next one ("soon"), never the one after it.
export function nextPhase(timeline, progress, chapter) {
  const list = timeline?.chapters;
  const end = Number(timeline?.end);
  if (!Array.isArray(list) || !list.length || !(end > 0) || !Number.isFinite(progress)) return null;
  const now = progress * end;
  const here = list.findIndex((c) => c.id === chapter);
  for (let i = here + 1; i < list.length; i++) {
    const c = list[i];
    const name = i === list.length - 1 && i > 0 ? ARRIVAL : PHASE_STARTS[c.id];
    if (name && (here >= 0 || c.at > now + 0.5)) return { name, seconds: Math.max(0, c.at - now) };
  }
  return null;
}

// "about 20 min", in words that don't twitch: under a minute and a half "soon"; then whole minutes
// to 10, fives to an hour, tens of minutes above ("about 1 h 20", "about 2 h").
export function aboutTime(seconds) {
  const min = seconds / 60;
  if (!(min >= 1.5)) return 'soon';
  if (min < 10) return `in about ${Math.round(min)} min`;
  const fives = Math.round(min / 5) * 5;
  if (fives < 60) return `in about ${fives} min`;
  const tens = Math.round(min / 10) * 10;
  const h = Math.floor(tens / 60);
  const m = tens % 60;
  return `in about ${h} h${m ? ` ${m}` : ''}`;
}

// The hover's words in `chapter`: "Descent in about 20 min" at the flight's speed now (rate: 1, 2 or 4, so at ×4
// the minutes are the ones you'll wait); at the gate at the end, the arrival alone. '' with no line.
export function nextPhaseWords(timeline, progress, rate = 1, chapter) {
  if (progress === null || progress === undefined) return '';
  const next = nextPhase(timeline, progress, chapter);
  if (!next) return Number.isFinite(progress) && timeline?.chapters?.length ? ARRIVAL : '';
  return `${next.name} ${aboutTime(next.seconds / Math.max(1, Number(rate) || 1))}`;
}
