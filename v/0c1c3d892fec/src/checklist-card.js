// The tablet's checklist card, as the page keeps it (scene1/main.js): the runner's checklist events go to the
// page's ui (src/ui.js checklistOpen, checklistItem, checklistClose), and a checklist read through stays on the
// card with "· complete" until the next one opens. One thing takes a completed checklist off the card: a
// go-around (a special flight's, src/systems.js startGoAround). The landing checklist was for the landing that
// did not happen; the second approach reads it again (docs/flight-facts.md, "A go-around on a gusty day"), so
// the card is cleared as the go-around starts and stays empty until the checklist opens again. On a flight
// that never goes around, nothing here differs from calling the ui directly.
//
// ui: { checklistOpen(title, items), checklistItem(index, { ask }), checklistClose(), checklistClear() }.
export function createChecklistCard(ui) {
  let open = false; // a checklist is being read (the page's "a checklist is showing": skips wait, the tablet comes back)
  let complete = false; // the card shows a checklist read through
  let wasMissed = false;
  let overtaken = false; // the checklist being read was begun before a go-around that has started since
  return {
    open: () => open,
    // The runner's event; ask: the item's challenge is asked of the player (false while the crew flies).
    // True when the event was a checklist's.
    event(ev, { ask = true } = {}) {
      if (ev.type === 'checklist-open') { open = true; complete = false; overtaken = false; ui.checklistOpen(ev.title, ev.items); return true; }
      if (ev.type === 'checklist-item') { ui.checklistItem(ev.index, { ask }); return true; }
      if (ev.type === 'checklist-close') {
        open = false;
        ui.checklistClose();
        // (Read to its end in the go-around that overtook it: it was the first approach's, off the card it goes.)
        if (overtaken) ui.checklistClear();
        complete = !overtaken;
        overtaken = false;
        return true;
      }
      return false;
    },
    // A chapter jump: a checklist left half-read closes (one already closed keeps its single "· complete").
    jump() {
      if (open) { ui.checklistClose(); complete = true; }
      open = false;
      overtaken = false;
    },
    // Every tick, with the aircraft (missed: on the missed approach, from the go-around to the glide slope caught
    // again). As the go-around starts, a completed checklist leaves the card; one being read is left to be
    // read, and leaves the card at its end.
    tick(systems) {
      const missed = !!systems.missed;
      if (missed && !wasMissed) {
        if (open) overtaken = true;
        else if (complete) { complete = false; ui.checklistClear(); }
      }
      wasMissed = missed;
    },
  };
}
