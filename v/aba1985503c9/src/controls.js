import { aircraftFacts } from './aircraft.js';

// The working controls. zone = where they sit on screen (null = not drawn as a button).
// kind radio: the VHF panel (active frequency); standby: its standby window, set only by the panel's knobs.
// kinds: push, toggle, knob, switch, lever, ap, radio, standby, chrono.
// push/toggle/chrono cycle on click; knob/switch/lever are drawn with one button per position
// (src/widgets.js).
// kind ap: an autopilot-panel push-button (cycles off/on like push).
// zone overhead controls also have a group (elec, fuel, apu, signs, extlt, intlt) for the panel boxes.
// The flaps lever's positions are the aircraft's (its file, src/aircraft.js): controlsFor(aircraft)
// is this list with them filled in, the first one initial.
export const CONTROLS = [
  { id: 'bat1', label: 'BAT 1', say: 'Battery one', zone: 'overhead', group: 'elec', kind: 'push', values: ['off', 'on'], initial: 'off' },
  { id: 'bat2', label: 'BAT 2', say: 'Battery two', zone: 'overhead', group: 'elec', kind: 'push', values: ['off', 'on'], initial: 'off' },
  // EXT PWR: AVAIL (green) while ground power is plugged in and not in use, ON (blue) once selected.
  // Without ground power it does nothing (see canSelect in src/systems.js).
  { id: 'extpwr', label: 'EXT PWR', say: 'External power', zone: 'overhead', group: 'elec', kind: 'push', values: ['off', 'on'], initial: 'off' },
  // One switch standing for all the tank pumps (a simplification).
  { id: 'fuelpumps', label: 'FUEL PUMPS', say: 'Fuel pumps', zone: 'overhead', group: 'fuel', kind: 'push', values: ['off', 'on'], initial: 'off' },
  { id: 'apumaster', label: 'APU MASTER', say: 'APU master', zone: 'overhead', group: 'apu', kind: 'push', values: ['off', 'on'], initial: 'off' },
  // momentary: resets itself (the START light goes out at AVAIL), so the captain never holds you to it.
  { id: 'apustart', label: 'APU START', say: 'APU start', zone: 'overhead', group: 'apu', kind: 'push', values: ['off', 'on'], initial: 'off', momentary: true },
  { id: 'apubleed', label: 'APU BLEED', say: 'APU bleed', zone: 'overhead', group: 'apu', kind: 'push', values: ['off', 'on'], initial: 'off' },
  { id: 'seatbelts', label: 'SEAT BELTS', say: 'Seatbelts', zone: 'overhead', group: 'signs', kind: 'toggle', values: ['off', 'on'], initial: 'off' },
  { id: 'nosmoking', label: 'NO SMOKING', say: 'No smoking signs', zone: 'overhead', group: 'signs', kind: 'toggle', values: ['off', 'auto', 'on'], initial: 'off' },
  { id: 'emerexit', label: 'EMER EXIT LT', say: 'Emergency exit lights', zone: 'overhead', group: 'signs', kind: 'toggle', values: ['off', 'arm', 'on'], initial: 'off' },
  { id: 'beacon', label: 'BEACON', say: 'Beacon', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'on'], initial: 'off' },
  { id: 'strobe', label: 'STROBE', say: 'Strobes', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'auto', 'on'], initial: 'auto' },
  { id: 'land', label: 'LAND', say: 'Landing lights', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'on'], initial: 'off' },
  { id: 'navlogo', label: 'NAV & LOGO', say: 'Nav and logo lights', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'on'], initial: 'off' },
  { id: 'taxilight', label: 'TAXI', say: 'Taxi light', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'taxi', 'to'], initial: 'off' },
  { id: 'rwyturnoff', label: 'RWY TURN OFF', say: 'Runway turn-off lights', zone: 'overhead', group: 'extlt', kind: 'toggle', values: ['off', 'on'], initial: 'off' },
  // Interior lights. The dome light runs off the hot battery bus, so it works with the batteries off.
  { id: 'dome', label: 'DOME', say: 'Dome light', zone: 'overhead', group: 'intlt', kind: 'toggle', values: ['off', 'dim', 'brt'], initial: 'off' },
  { id: 'annlt', label: 'ANN LT', say: 'Annunciator lights', zone: 'overhead', group: 'intlt', kind: 'toggle', values: ['test', 'brt', 'dim'], initial: 'brt' },
  { id: 'integlt', label: 'INTEG LT', say: 'Panel lighting', zone: 'glareshield', kind: 'knob', values: ['off', 'dim', 'brt'], initial: 'off' },
  { id: 'dispbrt', label: 'DISPLAYS', say: 'Display brightness', zone: 'glareshield', kind: 'knob', values: ['dim', 'med', 'brt'], initial: 'brt', free: true }, // comfort: never corrected
  { id: 'flood', label: 'FLOOD LT', say: 'Flood lights', zone: 'pedestal', kind: 'knob', values: ['off', 'dim', 'brt'], initial: 'off', free: true }, // comfort: never corrected
  // The clock's chrono: the player's own (starting it at take-off is good practice, never required).
  { id: 'chrono', label: 'CHR', say: 'Chrono', zone: 'main', kind: 'chrono', values: ['reset', 'run', 'stop'], initial: 'reset', free: true },
  { id: 'engmode', label: 'ENG MODE', say: 'Mode selector', zone: 'pedestal', kind: 'knob', values: ['crank', 'norm', 'start'], initial: 'norm' },
  { id: 'master1', label: 'ENG MASTER 1', say: 'Master one', zone: 'pedestal', kind: 'switch', values: ['off', 'on'], initial: 'off' },
  { id: 'master2', label: 'ENG MASTER 2', say: 'Master two', zone: 'pedestal', kind: 'switch', values: ['off', 'on'], initial: 'off' },
  { id: 'flaps', label: 'FLAPS', say: 'Flaps', zone: 'pedestal', kind: 'lever', values: [], initial: null, positions: 'aircraft' },
  { id: 'spoilers', label: 'SPEED BRAKE', say: 'Ground spoilers', zone: 'pedestal', kind: 'lever', values: ['retracted', 'armed'], initial: 'retracted' },
  { id: 'gear', label: 'GEAR', say: 'Gear', zone: 'main', kind: 'lever', values: ['down', 'up'], initial: 'down' },
  { id: 'baro', label: 'BARO', say: 'Baro reference', zone: 'glareshield', kind: 'knob', values: ['qnh', 'std'], initial: 'qnh' },
  { id: 'xpdr', label: 'XPDR', say: 'Transponder', zone: 'pedestal', kind: 'knob', values: ['stby', 'tara'], initial: 'stby' },
  // Autopilot panel (FCU) push-buttons: a green bar lights when engaged. Usually the captain's.
  { id: 'ap1', label: 'AP1', say: 'Autopilot one', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  { id: 'ap2', label: 'AP2', say: 'Autopilot two', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  { id: 'athr', label: 'A/THR', say: 'Auto-thrust', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  { id: 'fd', label: 'FD', say: 'Flight directors', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  { id: 'loc', label: 'LOC', say: 'Localiser', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  { id: 'appr', label: 'APPR', say: 'Approach mode', zone: 'glareshield', kind: 'ap', values: ['off', 'on'], initial: 'off' },
  // VHF 1. A wrong frequency gets its own correction; turning the standby knobs is never a mistake.
  { id: 'freq', label: 'VHF 1', say: 'Frequency', zone: 'pedestal', kind: 'radio', values: [], initial: '118.700', correction: 'Check the frequency, please.' },
  { id: 'stby', label: 'STBY', say: 'Standby frequency', zone: null, kind: 'standby', values: [], initial: '118.700', free: true },
];

// The controls of one aircraft (its file, or none): the list above with the flaps lever's positions
// from the aircraft, the first one initial (none without an aircraft). The same list each time.
const made = new WeakMap();
export function controlsFor(aircraft) {
  const facts = aircraftFacts(aircraft);
  if (!made.has(facts)) {
    made.set(facts, Object.freeze(CONTROLS.map((c) => (c.positions === 'aircraft'
      ? Object.freeze({ ...c, values: facts.flaps, initial: facts.flaps[0] ?? null })
      : c))));
  }
  return made.get(facts);
}

// A switch position as the panel writes it: T.O., TA/RA, otherwise in capitals (STBY, ARM...).
const POSITION_LABELS = { to: 'T.O.', tara: 'TA/RA' };
export const positionLabel = (value) => POSITION_LABELS[value] ?? String(value).toUpperCase();

export function nextValue(control, current) {
  const i = control.values.indexOf(current);
  return control.values[(i + 1) % control.values.length];
}

// Click sounds: a lever gets the heavier toggle clack, a knob the soft tick of a detent, the VHF's
// transfer button a push. The autopilot buttons make no click (the autopilot going off sounds the
// cavalry charge, below).
const CLICK = { push: 'push', toggle: 'toggle', knob: 'knob-tick', switch: 'toggle', chrono: 'push', lever: 'toggle', radio: 'push' };

// The sounds a control makes when it moves from `before` to `after`, whoever moves it: the player's
// click or the captain doing it for them. Its click, then what it sets off: the seatbelt chime (on or
// off, the cabin hears it), the gear, an engine starting (panned to its side). Nothing if it doesn't
// move. Each: { name, pan? }. airborne: the gear going down in the air is heard, not on the ground.
// descending (isDescending): the signs going on in the descent give the cabin's double chime, the
// cue that the descent has begun; every other change of the signs, the single chime.
// controls (the cockpit's controls): an autopilot going off in the air is the autopilot disengaging,
// the cavalry charge (`ap-disconnect`), unless the other autopilot is still engaged and flying
// (docs/flight-facts.md, "The autopilot disconnect"). On the ground it never engaged: nothing.
// (The flaps' motors are worked out separately: they run as long as the flaps travel.)
export function controlSounds(id, before, after, { airborne = false, descending = false, controls = {} } = {}) {
  const control = CONTROLS.find((c) => c.id === id);
  if (!control || String(before) === String(after)) return [];
  const sounds = [];
  if (CLICK[control.kind]) sounds.push({ name: CLICK[control.kind] });
  if (id === 'seatbelts') sounds.push({ name: descending && after === 'on' ? 'descent-chime' : 'seatbelt-chime' });
  if (id === 'gear' && after === 'up') sounds.push({ name: 'gear' });
  if (id === 'gear' && after === 'down' && airborne) sounds.push({ name: 'gear-down' });
  if ((id === 'master1' || id === 'master2') && after === 'on') sounds.push({ name: 'engine-start', pan: id === 'master1' ? -0.6 : 0.6 });
  if (AP[id] && before === 'on' && after === 'off' && airborne && controls[AP[id]] !== 'on') sounds.push({ name: 'ap-disconnect' });
  return sounds;
}
const AP = { ap1: 'ap2', ap2: 'ap1' }; // each autopilot, and the other one

// The cavalry charge once per disconnection, whoever disconnects. The control's own sounds bring it
// (controlSounds: the player's AP button, or the captain's `SET controls.ap1=off`); the screenplay's
// `SOUND ap-disconnect` (the approach, right after that SET) is the same charge, so it plays only if
// this disconnection hasn't sounded yet: never twice for one, and none for the autopilot the player
// already took out. An autopilot engaging starts a new one.
export function createApCharge() {
  let sounded = false;
  return {
    // A control moved, with the sounds it made (controlSounds).
    moved(id, after, sounds) {
      if (AP[id] && after === 'on') sounded = false;
      if (sounds.some((s) => s.name === 'ap-disconnect')) sounded = true;
    },
    // A screenplay SOUND: whether to play it.
    scripted(name) {
      if (name !== 'ap-disconnect') return true;
      if (sounded) return false;
      sounded = true;
      return true;
    },
    reset() { sounded = false; },
  };
}

// In the air and coming down: the descent, as far as the cabin's chime goes. Coming down at more
// than 500 ft/min, or just begun: on idle thrust, sinking, cleared to a level at least 1,000 ft
// below (DESCENT_CLEARED_FT), the rate still building (a short flight's top of descent, whose
// first clearance is already met at its cruise level, can reach the signs within seconds).
export const DESCENT_VS = -500;
export const DESCENT_CLEARED_FT = 1000;
export const isDescending = (s) => Boolean(s.airborne && (s.vs <= DESCENT_VS
  || (s.thrust === 'idle' && s.vs < 0 && s.altitude - s.targetAltitude >= DESCENT_CLEARED_FT)));

// The click alone (EXT PWR pressed without ground power: the button clicks, nothing lights).
export const clickSound = (id) => CLICK[CONTROLS.find((c) => c.id === id)?.kind] ?? null;

