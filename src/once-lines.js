// Two small lines over the window, each said once and never again (docs/2026-12-23-trial-strangers/, point 4). In the
// cruise the cockpit folds away by itself and leaves the window: the strangers found it beautiful, and wondered what had
// happened and how to get back. And with the crew flying, one key pressed out of curiosity takes the seat back, with
// only a small switch changing. So the first time each happens, a line says so for a few seconds, then fades.
//
//   fold  the first time the cockpit is folded away (by itself or by a click on the window): how to come back. Gone at
//         once when the cockpit is back; said again at the next fold if that cut it short.
//   seat  the first time a control, an arrow or Space takes your seat back from the crew (not the switch itself,
//         pressed on purpose).
//
// Said once on this computer: remembered under a key of its own, in the same storage as the journey (src/progress.js
// progressStorage: the tab's own with saving off; with none, once a visit). "Start over" leaves it, as the settings.

// Drafts for Remy. touch: where touch is the way in (a tablet, a phone).
export const ONCE_LINES = Object.freeze({
  fold: Object.freeze({ words: 'Click to come back to the cockpit', touch: 'Tap to come back to the cockpit' }),
  seat: Object.freeze({ words: 'You have your seat back', touch: 'You have your seat back' }),
});
export const ONCE_KEY = 'cockpit.once-lines';
// How long a line stays, real seconds of it being in view, before it fades.
export const ONCE_SHOWN = 6;

// storage: where what was said is kept, or null; touch(): whether touch is the way in, asked as a line shows.
export function createOnceLines({ storage = null, shown = ONCE_SHOWN, touch = () => false } = {}) {
  const said = new Set();
  try { for (const id of JSON.parse(storage?.getItem(ONCE_KEY) ?? '[]')) if (Object.hasOwn(ONCE_LINES, id)) said.add(id); } catch { /* nothing kept */ }
  let seatOwed = false;
  let showing = null; // { id, seconds }
  const done = (id) => {
    if (id === 'seat') seatOwed = false;
    said.add(id);
    try { storage?.setItem(ONCE_KEY, JSON.stringify([...said])); } catch { /* not remembered */ }
  };
  return {
    // The seat taken back from the crew by a control, an arrow or Space.
    seatBack() { if (!said.has('seat')) seatOwed = true; },
    // tick({ folded, crewFlies, visible, seconds }), once a tick of the flight's heartbeat: folded, the cockpit is folded
    // away; crewFlies, the crew is flying; visible, the page is in front and not paused; seconds, real ones since the
    // last tick. Returns the words to show, '' to take them away, null when nothing changes. A line cut short (the page
    // out of view, a radio call unfolding the cockpit, you clicking back) is owed its full time again, the next time.
    tick({ folded = false, crewFlies = false, visible = true, seconds = 0 } = {}) {
      if (crewFlies) seatOwed = false; // (the crew has the seat again: nothing to say)
      const want = !visible ? null : seatOwed ? 'seat' : folded && !said.has('fold') ? 'fold' : null;
      if (showing && showing.id !== want) {
        showing = null;
        if (!want) return '';
      }
      if (!want) return null;
      if (!showing) {
        showing = { id: want, seconds: 0 };
        return touch() ? ONCE_LINES[want].touch : ONCE_LINES[want].words;
      }
      showing.seconds += seconds;
      if (showing.seconds < shown) return null;
      done(want);
      showing = null;
      return '';
    },
    // The flight's end: nothing owed, nothing showing, the line taken away.
    end() {
      seatOwed = false;
      showing = null;
      return '';
    },
  };
}
