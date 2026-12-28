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
export function buildDebrief(log, seconds, { airSeconds = null, from = FIRST_PHASE, to = LAST_PHASE } = {}) {
  const callouts = log.filter((e) => e.type === 'callout')
    .map(({ id, text, status, speed }) => ({ id, text, status, speed }));
  // The callouts that were yours: not those the first officer in your seat made with the crew flying.
  // (passed: its moment went by while the crew flew, nothing said).
  const CREWS = ['crew', 'passed'];
  const yourCallouts = callouts.filter((c) => !CREWS.includes(c.status));
  const onTime = yourCallouts.filter((c) => c.status === 'on-time').length;
  // The callouts you made yourself (on time, early or late): the score is shown only when there is one.
  const made = yourCallouts.filter((c) => c.status !== 'missed').length;
  // Who flew it: your tasks done by you (a confirm, a radio call, a switch the flight waited for, a
  // callout you made) and by the captain (a takeover, a callout he made for you).
  const count = (types) => log.filter((e) => types.includes(e.type)).length;
  const yours = count(['confirm', 'radio', 'switch']) + yourCallouts.filter((c) => c.status !== 'missed').length;
  const covered = count(['covered']);
  const theirs = covered + callouts.filter((c) => c.status === 'missed' || CREWS.includes(c.status)).length;
  const chapters = log.filter((e) => e.type === 'chapter');
  const gateToGate = chapters[0]?.phase === from && chapters.at(-1)?.phase === to && !log.some((e) => e.type === 'skip');
  return {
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
    byFo: log.filter((e) => e.by === 'fo' && (e.type === 'covered' || e.type === 'callout')).length,
    // 'you', 'crew', 'both', or null (nothing to do: a short chapter of pauses).
    flownBy: yours && theirs ? 'both' : yours ? 'you' : theirs ? 'crew' : null,
    corrections: log.filter((e) => e.type === 'correction').length,
    nudges: log.filter((e) => e.type === 'nudge').length,
  };
}
