// The tablet (EFB) can be tucked away (wide layout): its small hide button, the T key, and a small
// "Tablet" tab in the stage's corner to bring it back. The choice is remembered per viewer (a
// convenience only: with no storage it still works, just not remembered). While the captain waits
// for the player (an action card, a radio or say prompt, a callout, a checklist), a tucked-away
// tablet comes back on its own, so the player can always see what to do; once that is done it tucks
// itself away again (the player's choice stands).

export const EFB_HIDDEN_KEY = 'cockpit.efb-hidden';

// What the flight waits on (the runner's waitingFor().kind): true when it is the player it waits
// for: a control to set, a prompt to confirm, the radio's push-to-talk, a callout to make. Anything
// else (nothing, a pause, the aircraft, a line, the controller's reply, the flight's end) is not.
const THE_PLAYER = new Set(['control', 'confirm', 'ptt', 'callout']);
export function waitsForPlayer(kind) {
  return THE_PLAYER.has(kind);
}

// Whether the tablet is on screen: the player's choice, unless the player is needed.
export function tabletShown({ hidden, needed }) {
  return !hidden || Boolean(needed);
}

// storage: localStorage (or null); apply({ shown, hidden, needed }): puts it on the page, called at
// once and whenever what is shown changes.
export function createTabletToggle({ storage = null, apply }) {
  let hidden = false;
  try { hidden = storage?.getItem(EFB_HIDDEN_KEY) === '1'; } catch { /* not remembered */ }
  let needed = false;
  let last = null;
  const update = () => {
    const state = { shown: tabletShown({ hidden, needed }), hidden, needed };
    const key = `${state.shown}|${hidden}|${needed}`;
    if (key === last) return;
    last = key;
    apply(state);
  };
  const choose = (on) => {
    hidden = on;
    try {
      if (hidden) storage?.setItem(EFB_HIDDEN_KEY, '1');
      else storage?.removeItem(EFB_HIDDEN_KEY);
    } catch { /* private window: not remembered */ }
    update();
  };
  update();
  return {
    hide: () => choose(true),
    show: () => choose(false),
    toggle: () => choose(!hidden),
    // true while the captain waits for the player (cheap: applies only on a change).
    setNeeded: (on) => { needed = Boolean(on); update(); },
    hidden: () => hidden,
    shown: () => tabletShown({ hidden, needed }),
  };
}

// The keyboard's focus on the tablet's two buttons (its hide button and the "Tablet" tab that brings it back): each
// one goes off screen as it is used, so a press would leave the focus on nothing. It moves to the one on screen now
// instead. The hide button shows while the tablet is up by the player's choice; the tab while it is tucked away;
// neither while a tucked-away tablet is back because the player is needed (its hide button kept from view): then
// the focus is noted as lost, and goes to the tab once it shows (the tablet tucked away again), unless the player
// has put it somewhere since.
//   focused: 'hide' or 'show' (on one of them), 'none' (on nothing: the page itself), or 'other' (anything else).
//   shown, hidden: the tablet's state now (createTabletToggle's apply); lost: as this returned last time.
// Returns { focus: 'hide', 'show' or null (leave it), lost }. Only the keyboard's focus is handed over: what the
// focus is on is read by focusedToggle below.
export function tabletFocus({ focused, shown, hidden, lost = false }) {
  const onScreen = !shown ? 'show' : (hidden ? null : 'hide');
  const fromToggle = focused === 'hide' || focused === 'show';
  if (!fromToggle && !(focused === 'none' && lost)) return { focus: null, lost: false };
  if (focused === onScreen) return { focus: null, lost: false };
  return onScreen ? { focus: onScreen, lost: false } : { focus: null, lost: true };
}

// What the focus is on, for tabletFocus: 'hide' or 'show' only when the keyboard put it there (the button shows
// its focus, :focus-visible: reached by Tab, or handed over before). A button clicked with the mouse holds the
// focus too, but unseen: that one counts as 'other', so playing with the mouse the focus never moves (else Enter,
// or Space on the pause screen, would later toggle the tablet unasked). 'none' when on nothing (the page itself).
//   active: document.activeElement; toggles: { hide, show } (the two buttons); body: document.body.
export function focusedToggle(active, toggles, body) {
  if (!active || active === body) return 'none';
  const which = active === toggles.hide ? 'hide' : active === toggles.show ? 'show' : null;
  if (!which) return 'other';
  let byKeys = false;
  try { byKeys = active.matches(':focus-visible'); } catch { /* a browser without it: never moved */ }
  return byKeys ? which : 'other';
}

// The two together, as the page wires them (scene1/main.js, the tablet's apply): called with the tablet's state each
// time it changes. before() reads the focus before the page's classes change (a button going off screen lets its
// focus go at once), after(state) hands it over. active(): document.activeElement; wide(): the wide layout (the
// stacked one has neither button).
export function createTabletFocus({ toggles, body, active, wide = () => true }) {
  let lost = false;
  let focused = 'other';
  return {
    before: () => { focused = focusedToggle(active(), toggles, body); },
    after: ({ shown, hidden }) => {
      if (!wide()) return;
      const next = tabletFocus({ focused, shown, hidden, lost });
      lost = next.lost;
      if (next.focus) toggles[next.focus].focus({ preventScroll: true });
    },
  };
}
