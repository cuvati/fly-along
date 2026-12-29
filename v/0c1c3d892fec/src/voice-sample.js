// The start page's voice sample (scene1/main.js playSample): before the flight the game's sound isn't running yet, so
// a voice's sample plays through a small player of its own, at the voices' volume and the voice's level, one at a
// time. The silent key (M) reaches it too (the review of 16 Dec, point 19; docs/2026-12-17-after-trial-fixes-build-plan.md,
// task D): silent pauses a sample playing, and no sample starts while silent is on.
// makeAudio(url): an <audio> element for the clip (new Audio(url) in the page).
export function createSamplePlayer({ makeAudio = (url) => new Audio(url) } = {}) {
  let sample = null;
  let silent = false;
  return {
    // Plays the clip at `volume` (0 to 1), stopping the one before; false when silent (nothing plays).
    play(url, volume = 1) {
      if (silent) return false;
      sample?.pause();
      sample = makeAudio(url);
      sample.volume = Math.min(1, Math.max(0, volume));
      // Another sample pressed before this one started (AbortError): nothing to say.
      sample.play()?.catch?.((err) => { if (err.name !== 'AbortError') console.warn(`Voice sample not played (${err.message})`); });
      return true;
    },
    setSilent(on) {
      silent = Boolean(on);
      if (silent) sample?.pause();
    },
    // The flight starting: a sample still playing stops.
    stop() { sample?.pause(); },
  };
}
