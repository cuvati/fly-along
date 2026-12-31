// The player's answer to the captain: a line said, a callout made, a radio call held and let go. One path for the
// Space key and for a press on the card with your line (a finger, a pen, the mouse); scene1/main.js wires both.
import { flightKeysOn } from './ui.js';

// What waits for an answer (src/runner.js waitingFor).
export const ANSWER_WAITS = ['confirm', 'callout', 'ptt'];

// The flight hears an answer: under way, not on the pause screen nor in the playtest note's box.
const heard = (s) => flightKeysOn(s) && !s.paused && !s.noteOpen;
// A press on the card answers: a line of yours on it, waiting. (With the crew flying, Space takes your seat back; the
// card never does.)
const cardAnswers = (s) => heard(s) && !s.crewFlies && s.shown && ANSWER_WAITS.includes(s.kind);

// ui: transmitting(on), prompt(null); runner(): the flight's runner; log(event): the playtest notes' log.
// by: 'space' or 'card'. While one is down the other does nothing, so a line is never answered twice.
export function createAnswer({ ui, runner, log = () => {} }) {
  let holder = null; // whose press is down
  return {
    heldBy: () => holder,
    down(by) {
      if (holder && holder !== by) return;
      holder = by;
      const kind = runner().waitingFor()?.kind ?? null;
      log({ kind: 'input', id: by, value: kind });
      if (kind === 'ptt') {
        ui.transmitting(true);
        runner().handle({ type: 'ptt-down' });
      } else {
        ui.prompt(null);
        runner().handle({ type: 'confirm' });
      }
    },
    // send: whether the flight hears the release; the "on air" light goes off all the same.
    up(by, send) {
      if (holder && holder !== by) return;
      holder = null;
      ui.transmitting(false);
      if (send) runner().handle({ type: 'ptt-up' });
    },
    // The release may never come here (another window, the tab hidden): off the air, nothing sent.
    away() { holder = null; ui.transmitting(false); },
  };
}

// The card (index.html #radio) pressed: down as the finger lands, up as it is lifted, wherever it has slid to, or as
// the browser takes it away. game(): { started, finished, paused, noteOpen, crewFlies, kind, shown }.
export function createCardPress(card, { win, answer, game, menuClick }) {
  let finger = null; // the pointer that is down; any other is not listened to
  card.addEventListener('pointerdown', (e) => {
    if (answer.heldBy()) return;
    finger = null; // (one whose release never came)
    if (menuClick(e) || e.target.closest?.('button, a, input, label') || !cardAnswers(game())) return;
    e.preventDefault();
    finger = e.pointerId;
    try { card.setPointerCapture(finger); } catch { /* already lifted */ }
    answer.down('card');
  });
  const up = (e) => {
    if (finger === null || e.pointerId !== finger) return;
    finger = null;
    answer.up('card', heard(game()));
  };
  win.addEventListener('pointerup', up);
  win.addEventListener('pointercancel', up);
  // While it is down the browser does nothing of its own with it: no scroll, no zoom, no long-press menu, and no click
  // afterwards on whatever has moved under the finger as the card emptied.
  const ours = (e) => { if (finger !== null) e.preventDefault(); };
  card.addEventListener('touchstart', ours, { passive: false });
  card.addEventListener('contextmenu', ours);
}
