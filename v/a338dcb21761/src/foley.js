// When the cockpit's own small sounds play, and which ones. Pure: randomness comes from rand.

// The traffic setting stretches or shortens the time between the life sounds.
export const TRAFFIC_SCALE = { calm: 2, normal: 1, busy: 0.5 };

// The quiet life of the flight deck. pan: where it comes from (negative is the captain's side,
// on the left); 'near' sounds are the player's own or the captain's, slightly to either side.
// power: needs the aircraft powered (the printer, the cabin's call system).
const FOLEY = [
  { name: 'pen-click', weight: 3, pan: 'near' },
  { name: 'page-turn', weight: 3, pan: 'near' },
  { name: 'cup-clink', weight: 2, pan: 'near' },
  { name: 'seat-creak', weight: 2, pan: 'near' },
  { name: 'captain-shift', weight: 2, pan: -0.4 }, // the captain shifting in his seat
  { name: 'pax-chime', weight: 1.5, pan: 0.1, power: true }, // a passenger's call button, behind the door
  { name: 'acars-printer', weight: 0.6, pan: 0.05, power: true }, // on the pedestal, behind the thrust levers
];

const weighted = (list, rand) => {
  const total = list.reduce((s, f) => s + f.weight, 0);
  let r = rand() * total;
  for (const f of list) { r -= f.weight; if (r < 0) return f; }
  return list.at(-1);
};

// The next quiet sound: `in` seconds from now, every 60–180 s at Normal traffic. level multiplies
// the sound's mix gain (Calm is quieter too); rate varies it a little, so no two are the same.
export function nextFoley(rand = Math.random, traffic = 'normal', { powered = true } = {}) {
  const scale = TRAFFIC_SCALE[traffic] ?? 1;
  const delay = (60 + rand() * 120) * scale;
  const f = weighted(FOLEY.filter((x) => powered || !x.power), rand);
  const side = rand() < 0.5 ? -1 : 1;
  const pan = f.pan === 'near' ? side * (0.15 + rand() * 0.25) : f.pan;
  const level = (0.7 + rand() * 0.3) * (traffic === 'calm' ? 0.75 : 1);
  const rate = f.pan === 'near' ? 0.94 + rand() * 0.12 : 1;
  return { in: delay, name: f.name, pan, level, rate };
}

// The forward lavatory behind the flight deck: now and then a flush, heard faintly through the
// door. Rare: 12-25 min apart at Normal traffic, twice that when Calm, and never closer than that
// when Busy (a flush every few minutes would be a joke, not life). main.js plays it only in the air
// with the seatbelt signs off (nobody gets up otherwise), and keeps it waiting until then.
export const FLUSH_GAP = [720, 1500];
export function nextFlush(rand = Math.random, traffic = 'normal') {
  const scale = Math.max(1, TRAFFIC_SCALE[traffic] ?? 1);
  const [lo, hi] = FLUSH_GAP;
  return { in: (lo + rand() * (hi - lo)) * scale, level: 0.75 + rand() * 0.25, rate: 0.97 + rand() * 0.06 };
}
// While it has to wait (signs on, on the ground, the take-off), it is looked at again this often, so
// it comes a little while after the signs go off, not on the same second.
export const FLUSH_RETRY = [60, 150];
export const flushRetry = (rand = Math.random) => FLUSH_RETRY[0] + rand() * (FLUSH_RETRY[1] - FLUSH_RETRY[0]);
// Whether the flush can be heard now: s, the systems' state; phase, the flight's phase (src/phases.js).
export const flushAllowed = (s, phase) => Boolean(s.airborne && s.controls?.seatbelts === 'off' && phase !== 'takeoff');

// The airport's life at the gate (sound pass 1): now and then one of the kit's gate events (a baggage
// tractor passing, a vehicle reversing, gulls at Nice: src/airports.js gateSounds), every 50–150 s at
// Normal traffic, from somewhere outside (pan), a little louder or softer and higher or lower each time.
export const GATE_EVENT_GAP = [50, 150];
export function nextGateEvent(rand = Math.random, events = [], traffic = 'normal') {
  if (!events.length) return null;
  const scale = TRAFFIC_SCALE[traffic] ?? 1;
  const [lo, hi] = GATE_EVENT_GAP;
  return { name: events[Math.floor(rand() * events.length)], in: (lo + rand() * (hi - lo)) * scale,
    level: 0.7 + rand() * 0.3, rate: 0.96 + rand() * 0.08, pan: -0.7 + rand() * 1.4 };
}
// Turbulence: the next rattle or creak, sooner and louder the rougher the air (turbulence 0–1).
// At full turbulence one every 1–5 s; light chop only every 10–30 s or so.
export const RATTLE_BUFFERS = { rattle: ['rattle', 'rattle-2', 'rattle-3'], creak: ['creak', 'creak-2'] };
export function nextRattle(rand = Math.random, turbulence = 0) {
  const rough = Math.max(0.1, Math.min(1, turbulence));
  const delay = (1.2 + rand() * 3.5) / rough;
  const name = rand() < 0.7 ? 'rattle' : 'creak';
  const variants = RATTLE_BUFFERS[name];
  const buffer = variants[Math.min(variants.length - 1, Math.floor(rand() * variants.length))];
  const level = (0.35 + 0.65 * rough) * (0.7 + rand() * 0.3);
  const pan = (rand() * 2 - 1) * 0.6;
  const rate = 0.9 + rand() * 0.2;
  return { in: delay, name, buffer, level, pan, rate };
}

// Turbulence, the recorded part (Remy, 10 Nov: medium to severe only, subtle, louder only when it's
// rough): from MEDIUM_TURBULENCE up, a cup rattling now and then; from STRONG_TURBULENCE up, sometimes a
// box shaking instead (loud, so rare). Sparse: every 15–60 s at medium, about every 6–25 s at full.
// level 0–1 grows with the roughness above medium; null below it (light chop keeps the coded ticks only).
export const MEDIUM_TURBULENCE = 0.3;
export const STRONG_TURBULENCE = 0.6;
export const LOOSE_THINGS = { cup: ['rattle-cup-1', 'rattle-cup-2'], box: ['rattle-box-1', 'rattle-box-2'] };
export function nextLooseThing(rand = Math.random, turbulence = 0) {
  if (!(turbulence >= MEDIUM_TURBULENCE)) return null;
  const rough = Math.min(1, (turbulence - MEDIUM_TURBULENCE) / (1 - MEDIUM_TURBULENCE)); // 0 at medium, 1 at full
  const kind = turbulence >= STRONG_TURBULENCE && rand() < 0.3 ? 'box' : 'cup';
  const names = LOOSE_THINGS[kind];
  return {
    in: (15 + rand() * 45) / (1 + 1.5 * rough),
    name: names[Math.min(names.length - 1, Math.floor(rand() * names.length))],
    level: (0.45 + 0.55 * rough) * (0.75 + rand() * 0.25),
    pan: (rand() * 2 - 1) * 0.5,
    rate: 0.95 + rand() * 0.1,
  };
}
// The bus's rattling bed under the cockpit: silent below medium turbulence, then rising with it (0–1).
export const rattleBedLevel = (turbulence = 0) =>
  (turbulence >= MEDIUM_TURBULENCE ? 0.35 + 0.65 * Math.min(1, (turbulence - MEDIUM_TURBULENCE) / (1 - MEDIUM_TURBULENCE)) : 0);

// How long the flaps' motors run: about 4 s per position travelled, at most 14 s. 0 if they didn't move.
// positions: the flaps lever's, in order (the aircraft's flaps, src/aircraft.js).
export const FLAPS_SECONDS_PER_STEP = 4;
export function flapsMotorSeconds(from, to, positions) {
  const a = positions.indexOf(String(from));
  const b = positions.indexOf(String(to));
  if (a < 0 || b < 0 || a === b) return 0;
  return Math.min(14, Math.abs(b - a) * FLAPS_SECONDS_PER_STEP);
}
