// When the browser held the flight (plan F, docs/2026-12-17-after-trial-fixes-build-plan.md; Remy's pick, 18 Dec:
// "Sleeping browser: A, say so calmly"). The flight's clock throws away any gap over MAX_GAP (src/clock.js: the
// computer slept, a browser put the tab to sleep): that time is not flown, the flight waited. When it happens during
// a flight, one quiet line says so once the player is back and can see it (the page visible, the tablet on screen), then goes away
// by itself. Nothing
// else changes: no catching up, no sound, nothing the crew says.
//
// Only a gap the clock really threw away counts: a hidden tab whose ticks kept coming (the worker, scene1/tick-worker.js)
// lost nothing and shows nothing; the player's pause resets the clock and is never a gap; nor is a skip or a speed
// change. Several gaps before the player is back are one line.

// Remy's words (18 Dec). The only words this adds.
export const SLEPT_WORDS = 'The flight waited while your browser slept.';
// How long the line stays, seconds of the flight going on (real time, at any speed), before it goes away.
export const SLEPT_SHOWN = 30;

// Where the line is: on the tablet. It counts as seen only while the page is in front of the player and the tablet is
// on screen: in the wide layout the cruise view folds the tablet away with the panels, and the player may tuck it
// away (T); the stacked layout always shows the tablet's panel (style.css). All of it from the page's own state
// (a class, the tablet's toggle, a media query's answer), never a layout read.
export function sleptSeen({ visible = true, stacked = false, cruiseView = false, tabletShown = true } = {}) {
  return Boolean(visible) && (Boolean(stacked) || (!cruiseView && Boolean(tabletShown)));
}

// tick({ lost, underway, paused, visible, seconds }), once a tick of the flight's heartbeat:
//   lost      the clock threw a gap away at this tick (src/clock.js createClock threwAway)
//   underway  a flight is going on: started, not over at the gate (paused or not)
//   paused    the player paused it (Esc, the developer's note box): the line hides, but what is owed stays owed
//   visible   the line can be seen now (sleptSeen above: the page in front, the tablet on screen)
//   seconds   real seconds flown at this tick (the line's own time)
// Returns SLEPT_WORDS when the line is to show, '' when it is to go, null when nothing changes.
// The line is owed from the lost gap until it is really seen; its 30 s start then. If it stops being seen before
// they are up (the cockpit folds into the cruise view, the tablet is tucked away, the tab hidden, the pause), it
// goes and is owed again: shown for its full time once it can be seen. After the flight's end, nothing.
export function createSleptNotice({ shown = SLEPT_SHOWN } = {}) {
  let owed = false; // a gap lost, the line not (fully) seen yet
  let showing = null; // seconds the line has shown, or null
  const hide = () => {
    if (showing === null) return null;
    showing = null;
    return '';
  };
  return {
    tick({ lost = false, underway = false, paused = false, visible = true, seconds = 0 } = {}) {
      if (!underway) {
        owed = false;
        return hide();
      }
      if (lost) owed = true;
      if (paused || !visible) {
        if (showing !== null) owed = true; // part-shown: still owed
        return hide();
      }
      if (owed) {
        owed = false;
        const fresh = showing === null;
        showing = 0;
        return fresh ? SLEPT_WORDS : null; // already showing: it stays its full time again
      }
      if (showing === null) return null;
      showing += seconds;
      if (showing < shown) return null;
      return hide();
    },
    // The flight's end (the FINISH, scene1/main.js): nothing owed, nothing showing, for good. Returns '' (the line
    // taken away), for the page to write.
    end() {
      owed = false;
      showing = null;
      return '';
    },
    showing: () => showing !== null,
    owed: () => owed,
  };
}
