// The crew of the flight you are in, so that carrying it on after a reload finds the same captain, not another voice
// drawn afresh. Noted with the chapter to carry on from (scene1/main.js noteChapter), beside the player's own picks
// (cockpit.crew-voices), on this computer only. Handed to rollCast as the voices to keep: the player's picks, a voice
// dropped or retired since and the casting's rules still come first (src/cast.js).
export const KEPT_CREW_KEY = 'cockpit.flight-crew';

// storage: a function giving localStorage (it may throw: a private window); flight: the flight's id; cast: { role: voice }.
export function keepCrew(storage, flight, cast) {
  try { storage().setItem(KEPT_CREW_KEY, JSON.stringify({ flight, cast })); } catch {
    try { storage().removeItem(KEPT_CREW_KEY); } catch { /* not remembered: a crew drawn afresh */ } // (never an older flight's)
  }
}
// The voices noted on that flight, or {} (none noted, another flight's, a damaged note).
export function keptCrew(storage, flight) {
  try {
    const note = JSON.parse(storage().getItem(KEPT_CREW_KEY));
    if (note?.flight !== flight) return {};
    return Object.fromEntries(Object.entries(note.cast ?? {}).filter(([, voice]) => typeof voice === 'string'));
  } catch { return {}; }
}
