// At the gate, the game rests (the review of 16 Dec, point 12; docs/2026-12-17-after-trial-fixes-build-plan.md, task A).
// Once the after-landing screen is up nothing is left to fly or to see behind it: the sound fades over GATE_FADE_S
// seconds as before, the flight's heartbeat (the worker's tick, or the plain timer) stops, the page stops drawing
// (scene1/main.js: frame and simTick return once the flight is finished), and the sound engine is closed a second
// after its fade, which frees it. Everything on the screen still works: fly again and back to the map reload the page,
// the form is a link, the note box needs no sound.
export const GATE_FADE_S = 3;

// audio: the sound engine (src/audio.js createAudio); heartbeat: { stop() } for the flight's tick; later: setTimeout.
export function restAtGate({ audio, heartbeat = null, fade = GATE_FADE_S, later = setTimeout }) {
  audio.fadeOut(fade);
  heartbeat?.stop();
  later(() => audio.close(), (fade + 1) * 1000);
}

// The tab coming back, or a click (scene1/main.js wakeAudio): the browser may have stopped the sound while the tab was
// away, so it is woken; but only during a flight under way. Never on the start page, while paused, nor once the flight
// has ended: at the gate the sound fades and closes, and waking it would bring the fade's sound back.
export function wakesSound({ started, paused, finished }) {
  return Boolean(started) && !paused && !finished;
}
