// The flight's tally, kept with a flight left before its touchdown (src/progress.js carryOn's `tally`), so the debrief
// after "Where you left off" tells the whole flight, not only what was flown since the last reload. The runner's log and
// the page's clock live only in the open page; this is their sum, small, in numbers. Pure. tests/flight-tally.test.mjs.
//
// One tally (each field but s left out when it is nothing):
//   { s        flight seconds flown so far (never those while the game was closed)
//     tasks    your tasks done by you; covered: those the crew did; fo: how many of the crew's (calls too) the first
//              officer in your seat did
//     wrong    the captain's corrections; nudges: his nudges
//     calls    the callouts so far, [id, status, speed] each (their words are the screenplay's own, found by id)
//     gate     true: flown from the departure gate, nothing skipped
//     seat     true: the first officer took your seat (their voice was heard)
//     up       when the wheels left the ground, in the same seconds
//     chrono   true: the chrono was started at take-off }
// The record keeps two: { chapter, point }, as each stood at the chapter's start and at the last sight or restart point
// passed in it, the two places a flight is carried on from: what was flown after that place is flown again, so it is
// never counted twice. A tally that is missing (an older save) or does not hold together is not known: null, and the
// debrief then leaves out what it cannot say of the whole flight (src/debrief.js partial).
import { buildDebrief, addUp } from './debrief.js';

const MAX_SECONDS = 10 * 86400;
const MAX_COUNT = 9999;
const MAX_CALLS = 60;
const STATUSES = ['on-time', 'late', 'early', 'missed', 'crew', 'passed'];
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const COUNTS = ['tasks', 'covered', 'fo', 'wrong', 'nudges'];
const FLAGS = ['gate', 'seat', 'chrono'];
const tenth = (seconds) => Math.round(seconds * 10) / 10;

// One tally as read from a save, with only the fields above, or null when any of them does not hold together.
export function cleanTally(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const within = (n, max) => Number.isFinite(n) && n >= 0 && n <= max;
  if (!within(t.s, MAX_SECONDS)) return null;
  if (!COUNTS.every((k) => t[k] === undefined || (Number.isInteger(t[k]) && within(t[k], MAX_COUNT)))) return null;
  if (!FLAGS.every((k) => t[k] === undefined || t[k] === true)) return null;
  if (t.up !== undefined && !within(t.up, t.s)) return null;
  const calls = t.calls ?? [];
  if (!Array.isArray(calls) || calls.length > MAX_CALLS) return null;
  if (!calls.every((c) => Array.isArray(c) && c.length === 3 && typeof c[0] === 'string' && ID.test(c[0]) && STATUSES.includes(c[1]) && Number.isInteger(c[2]) && within(c[2], MAX_COUNT))) return null;
  if ((t.fo ?? 0) > (t.covered ?? 0) + calls.length) return null;
  return {
    s: t.s,
    ...Object.fromEntries(COUNTS.filter((k) => t[k]).map((k) => [k, t[k]])),
    ...(calls.length ? { calls: calls.map((c) => [...c]) } : {}),
    ...Object.fromEntries(FLAGS.filter((k) => t[k]).map((k) => [k, true])),
    ...(t.up !== undefined ? { up: t.up } : {}),
  };
}
// What the record keeps (src/progress.js cleanCarryOn): { tally: { chapter, point } }, each only when it holds together
// (point only with a sight or a restart point noted: inside), or {}.
export function tallyNote(tally, inside) {
  const chapter = cleanTally(tally?.chapter), point = inside ? cleanTally(tally?.point) : null;
  return chapter || point ? { tally: { ...(chapter ? { chapter } : {}), ...(point ? { point } : {}) } } : {};
}

// The tally of the flight on this page. steps: the screenplay's (the callouts' words); read(): the page now, { log (the
// runner's), seconds (flown on this page), systems, chrono (started at take-off, on this page) }.
export function createFlightTally({ steps = [], read }) {
  const words = new Map(steps.filter((s) => s.type === 'callout').map((s) => [s.id, s.text]));
  let before = null; // the flight before this page, null: none
  let known = true; // false: there was one, and it is not known
  let chapter = null; // the chapter the marks are of
  let marks = {}; // { chapter, point }: as saved

  function now() {
    const { log, seconds, systems, chrono } = read();
    const start = before?.seconds ?? 0;
    const up = before?.up ?? (systems.rotated && systems.rotateT >= 0 ? start + systems.rotateT : null);
    return { ...addUp(log, before), seconds: start + seconds, up, chrono: Boolean(before?.chrono || chrono), down: systems.touchdown ? start + systems.touchdownT : null };
  }
  const saved = (t) => cleanTally({
    s: tenth(t.seconds), tasks: t.tasks, covered: t.covered, fo: t.fo, wrong: t.corrections, nudges: t.nudges,
    calls: t.callouts.map((c) => [c.id, c.status, c.speed]),
    ...Object.fromEntries(FLAGS.filter((k) => t[k]).map((k) => [k, true])),
    ...(t.up === null ? {} : { up: tenth(t.up) }),
  });
  // A call the screenplay no longer has (the flight rewritten since): its words are not known, nor then the tally.
  const opened = (t) => (t && (t.calls ?? []).every(([id]) => words.has(id)) ? {
    seconds: t.s, up: t.up ?? null, tasks: t.tasks ?? 0, covered: t.covered ?? 0, fo: t.fo ?? 0, corrections: t.wrong ?? 0, nudges: t.nudges ?? 0,
    callouts: (t.calls ?? []).map(([id, status, speed]) => ({ id, text: words.get(id), status, speed })),
    gate: Boolean(t.gate), seat: Boolean(t.seat), chrono: Boolean(t.chrono),
  } : null);

  return {
    // Carrying on, before the runner starts: from: the chapter restarted; kept: what was saved ({ chapter, point }, or
    // undefined); inside: at its sight or restart point, not at its start.
    carry(from, kept = {}, inside = false) {
      before = opened(inside ? kept.point : kept.chapter);
      known = before !== null;
      chapter = inside ? from : null; // (its start is behind: that mark stays as it was saved)
      marks = inside ? { ...kept } : {};
    },
    // For the record, as a chapter begins, or a sight or a restart point is passed in it (inside).
    note(id, { inside = false } = {}) {
      const mark = known ? saved(now()) : null;
      if (inside) marks = { ...marks, point: mark };
      else if (id !== chapter) marks = { chapter: mark }; // (a skip ahead within a chapter begins it again: its start stays)
      chapter = id;
      return tallyNote(marks, true);
    },
    // The whole flight's debrief, at its end (src/debrief.js), with chrono.
    debrief() {
      const t = now();
      const airSeconds = t.up !== null && t.down !== null ? t.down - t.up - 3 : null; // (lift-off: 3 s after the rotation)
      return { ...buildDebrief(read().log, t.seconds, { airSeconds, before, partial: !known }), chrono: t.chrono };
    },
  };
}
