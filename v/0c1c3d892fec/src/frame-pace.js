// How often the picture is drawn: every animation frame while the game's window is in front, fewer
// while it is visible but another window has the focus (the game in a corner while the player works).
// No page, no DOM: scene1/main.js asks it once per animation frame.
//
// Unfocused, the picture is drawn at UNFOCUSED_FPS = 30 frames a second. Why 30: it divides 60 Hz
// exactly (every other screen frame, so each picture stays up for the same time and the motion stays
// even, not a 3-2 judder as 24 or 40 would give), it is the rate films and many games run their
// backgrounds at, and the cockpit's slow motions (clouds, the horizon, the screens' tapes) read as
// smooth at it in a small window, while the frame work roughly halves. Lower (20, 15) would save a
// little more but starts to show as steps in a turn. In front nothing changes: every frame is drawn.
//
// The choice comes from elapsed time, not from counting frames, so it holds on any screen: a frame
// is drawn once at least the interval (33.3 ms) has passed since the last drawn one, less SLACK_MS
// for the timestamps' jitter. That is always a whole number of screen frames, the same each time, so
// the cadence stays even: 60 Hz and 120 Hz draw 30 a second, 90 Hz 30, 144 Hz about 29 (every 5th),
// 75 Hz 25 (every 3rd), 100 Hz 33 (every 3rd). (No leftover carried from frame to frame: that would
// alternate 2 and 3 screen frames, a judder.)
// The flight's own time is unaffected: main.js measures each drawn frame's dt from the last drawn
// one, so a skipped frame only makes the next one's step longer (the flight itself ticks in the
// worker, ten times a second, whatever is drawn).

export const UNFOCUSED_FPS = 30;
export const SLACK_MS = 4; // under half a frame at up to 120 Hz, well over the rAF timestamps' jitter

// due(ts, focused): draw this animation frame? `aim()` then says the gap that drawn frame was meant to
// have (ms), for the smoothness monitor: 0 while every frame is drawn; paced, the whole number of
// screen frames the pacer waits times the screen's frame time (measured from the timestamps), so
// what it can really reach on this screen (40 ms at 75 Hz: "25 of 25"). The first frame drawn after
// the focus comes back keeps the aim of the paced gap it closes.
export function createFramePace({ fps = UNFOCUSED_FPS, slackMs = SLACK_MS } = {}) {
  const interval = 1000 / fps;
  let lastDrawn = null;
  let lastTs = null;
  let screen = null; // the screen's frame time, ms, from the gaps between animation frames
  let aim = 0;
  const pacedAim = () => (screen ? Math.ceil((interval - slackMs) / screen - 1e-6) * screen : interval);
  return {
    due(ts, focused) {
      // The screen's frame time: follows the gaps (a quarter of the way each frame, so the timestamps'
      // jitter averages out), ignores missed frames (longer gaps), and takes a much shorter one at
      // once (the first gap was a missed frame, or a faster screen).
      if (lastTs !== null) {
        const d = ts - lastTs;
        if (d > 0 && d < 100) {
          if (screen === null || d < screen * 0.6) screen = d;
          else if (d < screen * 1.5) screen += (d - screen) * 0.25;
        }
      }
      lastTs = ts;
      if (focused || lastDrawn === null || ts < lastDrawn || ts - lastDrawn >= interval - slackMs) {
        const closesPaced = focused && aim > 0 && lastDrawn !== null && ts >= lastDrawn;
        lastDrawn = ts;
        aim = focused ? (closesPaced ? -aim : 0) : pacedAim();
        return true;
      }
      return false;
    },
    // (A negative aim marks the one focused frame closing a paced gap: it reports that gap's aim.)
    aim: () => Math.abs(aim),
    interval,
  };
}
