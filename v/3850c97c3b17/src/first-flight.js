// A first flight (docs/2026-12-23-trial-strangers/, point 3): the radio explained once, and a captain who stays patient.
// Four strangers met the radio with nobody to ask: is it listening, which number do I change? So on a first flight only,
// one quiet line under the first radio call and one under the first tuning, each the first time it comes up, never
// again; and the captain keeps his first patience all the way (src/runner.js autoCover.patient), but where he hurries
// on purpose so the talk keeps up with the aircraft (the approach and the landing).
import { roadOpenQuery } from './progress.js';

// Drafts for Remy.
export const FIRST_LINES = Object.freeze({
  call: 'Nobody is listening: say it, or just hold.',
  tune: 'Set the number on the right with MHz and kHz, then ⇄ swaps the two.',
});

// Whether this is a first flight: the journey (src/progress.js) has no flight flown to its touchdown yet. With saving
// off the journey is the tab's own, so a new visit is a first flight again (nothing is known of an earlier one); with no
// storage at all every visit is. ?road=open, the developer's switch, reads no journey: never a first flight.
export const isFirstFlight = (journey, query = '') => !roadOpenQuery(query) && !journey?.flown?.length;

// The line to show with a request, or '': words(kind, request), kind 'call' or 'tune', request what is asked (the call's
// text, the frequency). Only with the first request of its kind; that same one asked again before anything else is (you
// took your seat back, a wrong switch put right) shows it again; the next ones never, the same words or not.
export function createFirstLines(first) {
  const begun = new Set(); // the kinds asked already
  let last = null; // the latest request, and whether it is its kind's first
  let isFirst = false;
  return {
    words(kind, request) {
      if (!first || !Object.hasOwn(FIRST_LINES, kind)) return '';
      const now = `${kind} ${request}`;
      if (now !== last) isFirst = !begun.has(kind);
      last = now;
      begun.add(kind);
      return isFirst ? FIRST_LINES[kind] : '';
    },
  };
}
