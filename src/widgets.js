// Drawn cockpit controls: levers, rotary knobs, toggle switches, the clock, and the display-only
// thrust levers and parking brake. Each drawing sits on top of real buttons, one per position,
// so a click, the keyboard and a screen reader all work; the drawing itself is decoration that
// also answers the mouse (a click on a knob turns it on, a lever handle can be dragged and snaps).
import { positionLabel, nextValue } from './controls.js';

// ---- Pure helpers (tested) ----

// A rotary knob's pointer angle in degrees (0 = straight up), its positions spread over ±60°.
export function knobAngle(values, value) {
  const n = values.length;
  if (n < 2) return 0;
  return -60 + (120 * Math.max(0, values.indexOf(value))) / (n - 1);
}

// How far along its travel a lever sits, from the first position (0) to the last (length).
// values are listed in the order they sit along the travel (top to bottom on screen).
export function leverOffset(values, value, length) {
  const n = values.length;
  if (n < 2) return 0;
  return (length * Math.max(0, values.indexOf(value))) / (n - 1);
}

// The lever position nearest to a point along the travel: where a dragged handle snaps.
export function leverValueAt(values, offset, length) {
  const n = values.length;
  if (n < 2 || length <= 0) return values[0];
  const i = Math.round((offset / length) * (n - 1));
  return values[Math.min(n - 1, Math.max(0, i))];
}

// The thrust lever quadrant, top to bottom: each detent and where it sits along the travel
// (0 = TOGA at the top, 1 = IDLE at the bottom; the A/THR range between CL and IDLE is long).
export const THRUST_DETENTS = [['toga', 'TOGA', 0], ['flx', 'FLX/MCT', 0.17], ['cl', 'CL', 0.34], ['idle', 'IDLE', 1]];
const REVERSE_THRUST = ['rev', 'revidle'];
const THRUST_STOPS = Object.fromEntries(THRUST_DETENTS.map(([id, , at]) => [id, at]));

// The detent the captain puts the thrust levers in for each thrust setting: take-off at FLX/MCT,
// climb and cruise at CL (the auto-thrust does the rest), anything else at IDLE. On the real
// aircraft the levers do not follow the auto-thrust: in the air with A/THR on they stay in CL
// (whatever thrust it commands) until RETARD, when the captain brings them to IDLE and A/THR goes off.
// air: { airborne, athr } (athr: the controls.athr value).
export function thrustDetent(thrust, air = {}) {
  if (thrust === 'toga') return 'toga';
  if (thrust === 'flex') return 'flx';
  if (air.airborne && air.athr === 'on' && !REVERSE_THRUST.includes(thrust)) return 'cl';
  if (thrust === 'climb' || thrust === 'cruise') return 'cl';
  return 'idle';
}

// Where the thrust levers sit along the quadrant (0 = TOGA … 1 = IDLE). Stabilising at about
// 50 % N1 before take-off, the captain holds them part-way up from IDLE, between detents.
export function thrustLeverAt(thrust, air = {}) {
  if (thrust === 'stab') return 0.72;
  return THRUST_STOPS[thrustDetent(thrust, air)];
}

const pad2 = (n) => String(n).padStart(2, '0');

// The chrono's window: mm:ss, then hh:mm from 100 minutes on (like the real clock).
export function formatChrono(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 6000) return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor((s % 3600) / 60))}`;
}

// The clock's UTC window, hh:mm.
export const formatUtc = (date) => `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;

// ---- Drawings ----

// The words printed next to a position, where the panel shortens them.
const SHORT = { retracted: 'RET' };
const printed = (v) => SHORT[v] ?? positionLabel(v);

// One real button per position. pick(value) moves the control there.
function positionButton(el, control, value, pick) {
  const b = el('button', printed(value), 'stop');
  b.type = 'button';
  b.setAttribute('aria-label', `${control.label} ${positionLabel(value)}`);
  b.addEventListener('click', () => { b.blur(); pick(value); });
  return b;
}
function markActive(buttons, set, value) {
  for (const [v, b] of Object.entries(buttons)) {
    b.classList.toggle('active', v === value);
    set(b, 'aria-pressed', String(v === value));
  }
}

// Rotary selector: a black knob with a white pointer line, its positions printed around it.
// Click a position to turn there, or click the knob for the next one.
const KNOB_CY = 35; // the knob's centre, from the top of its box (matches .knob-face in style.css)
const KNOB_LABEL_R = 27;
export function buildKnob({ el, set, control, pick, current }) {
  const body = el('div', undefined, 'knob-body');
  const buttons = {};
  for (const v of control.values) {
    const a = (knobAngle(control.values, v) * Math.PI) / 180;
    const b = positionButton(el, control, v, pick);
    b.style.left = `calc(50% + ${(KNOB_LABEL_R * Math.sin(a)).toFixed(1)}px)`;
    b.style.top = `${(KNOB_CY - KNOB_LABEL_R * Math.cos(a)).toFixed(1)}px`;
    const tick = el('span', undefined, 'knob-tick');
    tick.style.transform = `rotate(${knobAngle(control.values, v)}deg)`;
    body.append(tick, b);
    buttons[v] = b;
  }
  const face = el('span', undefined, 'knob-face');
  face.setAttribute('aria-hidden', 'true');
  face.append(el('span', undefined, 'knob-pointer'));
  face.addEventListener('click', () => pick(nextValue(control, current())));
  body.prepend(face);
  return {
    nodes: [body],
    update(v) {
      set(face, 'style', `transform: translate(-50%, -50%) rotate(${knobAngle(control.values, v)}deg)`);
      markActive(buttons, set, v);
    },
  };
}

// Toggle switch (ENG MASTER): a short bat handle, up for ON and down for OFF, between two guard bars.
// ON and OFF are printed above and below; click either, or the switch itself to flip it.
export function buildSwitch({ el, set, control, pick, current }) {
  const body = el('div', undefined, 'switch-body');
  const buttons = {};
  const on = control.values.includes('on') ? 'on' : control.values.at(-1);
  const off = control.values.find((v) => v !== on);
  const plate = el('span', undefined, 'switch-plate');
  plate.setAttribute('aria-hidden', 'true');
  const bat = el('span', undefined, 'switch-bat');
  plate.append(el('span', undefined, 'switch-guard left'), el('span', undefined, 'switch-guard right'), el('span', undefined, 'switch-nut'), bat);
  plate.addEventListener('click', () => pick(nextValue(control, current())));
  buttons[on] = positionButton(el, control, on, pick);
  buttons[off] = positionButton(el, control, off, pick);
  body.append(buttons[on], plate, buttons[off]);
  return {
    nodes: [body],
    update(v) {
      plate.classList.toggle('up', v === on);
      markActive(buttons, set, v);
    },
  };
}

// Levers on the pedestal and main panel, top to bottom on screen. look: how the handle is drawn.
// tap: what a click on the handle (without dragging) does.
const LEVERS = {
  gear: { order: ['up', 'down'], travel: 56, look: 'wheel', tap: 'next' },
  flaps: { order: null, travel: 96, look: 'tee', tap: null },
  spoilers: { order: ['armed', 'retracted'], travel: 18, look: 'spdbrk', tap: 'next' },
};
const LEVER_PAD = 16; // room above the first position and below the last for the handle

// How many screen pixels one of the node's own CSS pixels takes (the cockpit's fit-to-window scale).
function screenScale(node) {
  const shown = node.getBoundingClientRect().height;
  return node.offsetHeight > 0 && shown > 0 ? shown / node.offsetHeight : 1;
}

// A lever in its slot: the handle slides between positions (250 ms) and can be dragged; it snaps
// to the nearest position on release. Position buttons sit beside the slot at each stop.
export function buildLever({ el, set, control, pick, current }) {
  const spec = LEVERS[control.id] ?? { order: null, travel: 24 * (control.values.length - 1), look: 'tee', tap: null };
  const order = spec.order ?? control.values;
  const { travel } = spec;
  const body = el('div', undefined, `lever-body look-${spec.look}`);
  body.style.setProperty('--travel', `${travel}px`);
  const track = el('div', undefined, 'lever-track');
  track.append(el('span', undefined, 'lever-slot'));
  const stops = el('div', undefined, 'lever-stops');
  // The labels are placed absolutely at their stops, so the column is sized for the longest one.
  stops.style.minWidth = `calc(${Math.max(...order.map((v) => printed(v).length)) * 0.8}em + 8px)`;
  const buttons = {};
  for (const v of order) {
    const y = LEVER_PAD + leverOffset(order, v, travel);
    if (spec.look === 'tee') {
      const tick = el('span', undefined, 'lever-tick');
      tick.style.top = `${y}px`;
      track.append(tick);
    }
    const b = positionButton(el, control, v, pick);
    b.style.top = `${y}px`;
    stops.append(b);
    buttons[v] = b;
  }
  const handle = el('span', undefined, 'lever-handle');
  handle.setAttribute('aria-hidden', 'true');
  if (spec.look === 'wheel') handle.append(el('span', undefined, 'lever-shaft'), el('span', undefined, 'lever-wheel'));
  else if (spec.look === 'spdbrk') handle.append(el('span', undefined, 'lever-grip'));
  else handle.append(el('span', undefined, 'lever-stem'), el('span', undefined, 'lever-grip'));
  track.append(handle);
  body.append(track, stops);

  // Dragging: the handle follows the pointer along the slot, then snaps. The cockpit may be scaled
  // to fit the window, so the pointer's movement on screen is divided by the track's scale.
  let dragging = null;
  let shown = null;
  const place = (offset) => handle.style.setProperty('--y', `${LEVER_PAD + offset}px`);
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture?.(e.pointerId);
    const start = leverOffset(order, current(), travel);
    dragging = { y0: e.clientY, scale: screenScale(track), start, offset: start, moved: false };
    handle.classList.add('dragging');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dy = (e.clientY - dragging.y0) / dragging.scale;
    if (Math.abs(dy) > 3) dragging.moved = true;
    dragging.offset = Math.min(travel, Math.max(0, dragging.start + dy));
    place(dragging.offset);
  });
  const release = (cancelled) => {
    if (!dragging) return;
    const { moved, offset } = dragging;
    dragging = null;
    shown = null; // put the handle back where the control is
    handle.classList.remove('dragging');
    if (cancelled) return;
    const target = moved ? leverValueAt(order, offset, travel) : spec.tap === 'next' ? nextValue(control, current()) : null;
    if (target !== null && target !== current()) pick(target);
  };
  handle.addEventListener('pointerup', () => release(false));
  handle.addEventListener('pointercancel', () => release(true));

  return {
    nodes: [body],
    update(v) {
      if (!dragging && shown !== v) {
        shown = v;
        place(leverOffset(order, v, travel));
      }
      handle.classList.toggle('armed', v === 'armed');
      markActive(buttons, set, v);
    },
  };
}

// The clock: a round black face with the UTC time (the computer's real clock) in amber, the chrono
// below it (blank when reset), and the CHR button that cycles run, stop, reset.
export function buildClock({ el, set, control, pick, current }) {
  const face = el('div', undefined, 'clock-face');
  const utc = el('span', '', 'clock-lcd utc');
  const chr = el('span', '', 'clock-lcd chr');
  face.append(el('span', 'UTC', 'clock-cap'), utc, el('span', 'CHR', 'clock-cap'), chr);
  const button = el('button', undefined, 'chr-button');
  button.type = 'button';
  button.append(el('span', control.label, 'chr-name'));
  button.addEventListener('click', () => { button.blur(); pick(nextValue(control, current())); });
  return {
    nodes: [face, button],
    update(v, s) {
      set(utc, '#text', formatUtc(new Date()));
      set(chr, '#text', v === 'reset' ? '' : formatChrono(s.chronoT));
      set(button, 'aria-label', `${control.label}: ${positionLabel(v)}`);
      button.classList.toggle('on', v === 'run');
    },
  };
}

// Display only: the two thrust levers on their quadrant, moved by the captain.
export function buildThrustLevers({ el, set }) {
  const wrap = el('div', undefined, 'control thrust');
  wrap.setAttribute('role', 'img');
  wrap.append(el('div', 'THR LVR', 'label'));
  const body = el('div', undefined, 'thr-body');
  for (const [id, text, at] of THRUST_DETENTS) {
    const mark = el('span', undefined, `thr-mark ${id}`);
    mark.style.setProperty('--at', at);
    mark.append(el('span', text, 'thr-text'));
    body.append(mark);
  }
  const handles = ['left', 'right'].map((side) => {
    body.append(el('span', undefined, `thr-slot ${side}`));
    const h = el('span', undefined, `thr-handle ${side}`);
    h.append(el('span', undefined, 'thr-disc'));
    body.append(h);
    return h;
  });
  wrap.append(body);
  return {
    node: wrap,
    update(s) {
      const air = { airborne: Boolean(s.airborne), athr: s.controls?.athr };
      const at = thrustLeverAt(s.thrust, air);
      for (const h of handles) set(h, 'style', `--at: ${at}`);
      const detent = THRUST_DETENTS.find(([id]) => id === thrustDetent(s.thrust, air))[1];
      set(wrap, 'aria-label', `Thrust levers: ${s.thrust === 'stab' ? 'part-way up, stabilising' : detent}`);
    },
  };
}

// Display only: the parking brake handle, turned to ON or back to OFF.
export function buildParkBrake({ el, set }) {
  const wrap = el('div', undefined, 'control parkbrk');
  wrap.setAttribute('role', 'img');
  wrap.append(el('div', 'PARK BRK', 'label'));
  const body = el('div', undefined, 'pb-body');
  const handle = el('span', undefined, 'pb-handle');
  handle.append(el('span', undefined, 'pb-bar'));
  body.append(el('span', 'OFF', 'pb-off'), el('span', 'ON', 'pb-on'), handle);
  wrap.append(body);
  return {
    node: wrap,
    update(s) {
      const on = s.parkbrake === 'set';
      body.classList.toggle('on', on);
      set(wrap, 'aria-label', `Parking brake: ${on ? 'ON' : 'OFF'}`);
    },
  };
}
