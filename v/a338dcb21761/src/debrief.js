import { FIRST_PHASE, LAST_PHASE } from './phases.js';

// "16 min 40 s"; from an hour, "1 h 18 min".
export function formatDuration(seconds) {
  const total = Math.round(seconds);
  if (total >= 3600) return `${Math.floor(total / 3600)} h ${String(Math.floor((total % 3600) / 60)).padStart(2, '0')} min`;
  return `${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
}

// log: the runner's log (its chapter entries carry their phase); seconds: the time since the start.
// score: your callouts on time, of those that were yours (scored: you made at least one of them yourself; none made,
// the captain called every one for you, or the crew flew, there is no score: callsBy says who made them, 'captain'
// or 'crew', for the debrief's calm line, src/ui.js callsByText); flownBy: who did
// your tasks, 'you', 'crew' (the captain by himself, or the first officer who takes your seat with
// "let the crew fly"), 'both' or null; byFo: how many of theirs that first officer did.
// opts: { airSeconds (take-off to touchdown, if known), from and to (the phases a whole flight starts
// and ends in: the first and last of src/phases.js) }. A flight flown from the departure gate to the
// arrival gate without a skip is "gate to gate", with its time in the air.
// A flight carried on ("Where you left off", src/flight-tally.js): before, what was flown before this log (addUp's sums;
// seconds and airSeconds are then the whole flight's); partial: there was something before, and it is not known, so
// what is only true of a whole flight is not said (src/ui.js: the time, the score, who flew, the corrections, the nudges).
export function buildDebrief(log, seconds, { airSeconds = null, from = FIRST_PHASE, to = LAST_PHASE, before = null, partial = false } = {}) {
  const sums = addUp(log, before, from);
  const { callouts, covered } = sums;
  // The callouts that were yours: not those the first officer in your seat made with the crew flying.
  // (passed: its moment went by while the crew flew, nothing said).
  const CREWS = ['crew', 'passed'];
  const yourCallouts = callouts.filter((c) => !CREWS.includes(c.status));
  const onTime = yourCallouts.filter((c) => c.status === 'on-time').length;
  // The callouts you made yourself (on time, early or late): the score is shown only when there is one.
  const made = yourCallouts.filter((c) => c.status !== 'missed').length;
  // Who flew it: your tasks done by you (a confirm, a radio call, a switch the flight waited for, a
  // callout you made) and by the captain (a takeover, a callout he made for you).
  const yours = sums.tasks + made;
  const theirs = covered + callouts.filter((c) => c.status === 'missed' || CREWS.includes(c.status)).length;
  const gateToGate = !partial && sums.gate && log.findLast((e) => e.type === 'chapter')?.phase === to;
  return {
    partial,
    duration: formatDuration(seconds),
    durationLabel: gateToGate ? 'Gate to gate' : 'Time',
    gateToGate,
    airTime: gateToGate && airSeconds > 0 ? formatDuration(airSeconds) : null,
    score: `${onTime}/${yourCallouts.length}`,
    scored: made > 0, // you made a callout yourself
    // Nothing made by you: who made the calls, 'captain' (every one called for you) or 'crew' (the first officer in
    // your seat too, the crew flying); null when you made some, or there were none.
    callsBy: callouts.length > 0 && !made ? (callouts.every((c) => c.status === 'missed') ? 'captain' : 'crew') : null,
    callouts,
    covered,
    yours, // your tasks you did yourself
    theirs, // your tasks the crew did (a checklist taken over counts once)
    byFo: sums.fo,
    foHeard: sums.seat, // the first officer took your seat: a voice heard
    // 'you', 'crew', 'both', or null (nothing to do: a short chapter of pauses).
    flownBy: yours && theirs ? 'both' : yours ? 'you' : theirs ? 'crew' : null,
    corrections: sums.corrections,
    nudges: sums.nudges,
  };
}

// The log's sums, on top of those before it (the same shape, or null): your tasks done by you but the callouts, those
// covered, how many of the crew's the first officer in your seat did, the callouts, the corrections and the nudges, and
// whether it was flown from the first gate (phase from) with nothing skipped, and with the first officer in your seat.
export function addUp(log, before = null, from = FIRST_PHASE) {
  const count = (...types) => log.filter((e) => types.includes(e.type)).length;
  return {
    tasks: (before?.tasks ?? 0) + count('confirm', 'radio', 'switch'),
    covered: (before?.covered ?? 0) + count('covered'),
    fo: (before?.fo ?? 0) + log.filter((e) => e.by === 'fo' && (e.type === 'covered' || e.type === 'callout')).length,
    corrections: (before?.corrections ?? 0) + count('correction'),
    nudges: (before?.nudges ?? 0) + count('nudge'),
    callouts: [...(before?.callouts ?? []), ...log.filter((e) => e.type === 'callout').map(({ id, text, status, speed }) => ({ id, text, status, speed }))],
    gate: (before ? before.gate : log.find((e) => e.type === 'chapter')?.phase === from) && !count('skip'),
    seat: Boolean(before?.seat) || log.some((e) => e.by === 'fo' || (e.type === 'crew' && e.on)),
  };
}
