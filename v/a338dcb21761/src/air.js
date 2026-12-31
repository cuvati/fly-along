// The air of the day: the gentle background movement of a real flight, not the turbulence events
// (systems.js tickTurbulence). Each flight draws its own air when the systems are made: from calm
// to gusty, most flights mild, and the cruise usually smoother than down low. Out of it come small,
// slow corrections: the speed wandering a knot or three around the target while the auto-thrust
// answers with N1, the altitude holding within a few tens of feet, the V/S flickering, the glide
// path tracked with small deviations, and the wings and nose never quite still.
//
// Everything here is smooth noise on the flight's own clock (s.t): each channel is a few summed slow
// sines whose periods and phases are drawn per flight, so the movement is irregular, never repeats
// the same way twice, carries straight on across ×1/×2/×4, and has no jitter at the 0.1 s step. A
// chapter start gives the time the air is read at there (airClock, the flight time the robot that wrote
// the starts had: airTime), so a jump flies the same air as the whole flight. airAt(s) gives this
// moment's offsets; systems.js applies them.
//
// High up the air is often smooth for long stretches, and then an airliner on autopilot is very
// steady: the calm stretches (calmWindow, drawn per flight with the rest) shrink the wanders to
// almost nothing for several minutes at a time, level in the cruise only (stepCalm, s.calm).

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

// Each channel: three sines, [shortest, longest] period in seconds and their weights (the slow one
// leads, the quicker ones add the irregularity). The altitude's quicker parts are kept small, so the
// V/S in level flight stays a flicker rather than a climb.
const CHANNELS = {
  speed: { periods: [[18, 30], [7, 11], [3.5, 5.5]], weights: [1, 0.45, 0.18] },
  alt: { periods: [[40, 70], [17, 27], [8, 12]], weights: [1, 0.3, 0.08] },
  vs: { periods: [[20, 35], [8, 13], [4, 6]], weights: [1, 0.5, 0.25] },
  glide: { periods: [[25, 40], [11, 17], [6, 9]], weights: [1, 0.4, 0.15] },
  bank: { periods: [[11, 19], [5, 8], [2.5, 4]], weights: [1, 0.5, 0.25] },
  pitch: { periods: [[9, 15], [4, 6.5], [2.2, 3.2]], weights: [1, 0.5, 0.25] },
};

// How big each movement is, at most (the waves stay within ±1): [calm, added at gust 1], so
// size = calm + added x gust. In knots of speed, feet of altitude in level flight, ft/min of V/S in a climb or descent, feet off
// the glide path, degrees of bank and pitch, and the auto-thrust's N1 swing (% N1) in the cruise
// and on the approach (more on short final, see airAt).
export const AIR_SIZE = {
  speedKt: [0.6, 2.4],
  altFt: [12, 15],
  vsFpm: [80, 180],
  glideFt: [6, 14],
  bankDeg: [1.2, 1.6],
  pitchDeg: [0.15, 0.35],
  cruiseN1: [0.3, 1.5],
  approachN1: [3.5, 7],
};
const size = (key, g) => AIR_SIZE[key][0] + AIR_SIZE[key][1] * g;

// No movement at all: for tests that pin the flight model's own numbers.
export const STILL_AIR = Object.freeze({ gust: 0, cruise: 0, still: true, waves: null });

// This flight's air. gust: 0 (calm) to 1 (gusty) down low, rand squared so most flights are mild;
// cruise: the air up high, a fifth to two thirds as lively. waves: each channel's periods and phases.
// rand: 0 to 1, like Math.random (seeded in tests).
export function drawAir(rand = Math.random) {
  const r = rand();
  const gust = r * r;
  const cruise = gust * (0.2 + 0.45 * rand());
  const waves = {};
  for (const [name, ch] of Object.entries(CHANNELS)) {
    waves[name] = ch.periods.map(([lo, hi], i) => ({ period: lo + (hi - lo) * rand(), phase: TAU * rand(), weight: ch.weights[i] }));
  }
  const air = { gust, cruise, still: false, waves };
  air.calm = drawCalm(air);
  return air;
}

// The calm stretches. In smooth air an airliner on autopilot hardly moves (docs/flight-facts.md,
// "Smooth air and light chop"); the cruise has long stretches of it between times of the small,
// ever-present movement. Seconds of the flight's clock:
// first: the lively time before the first calm stretch; lively: between two; calm: a calm stretch,
// its fade in and out included; ramp: how long the calm takes to come (and to go); depth: what is left
// of the wanders in full calm; maxRate: the most the calm changes in a second, so it never steps
// (it also eases in and out as the aircraft levels off in the cruise or leaves it); floorFt, fullFt:
// none below the first altitude, all of it above the second, and only level at the cleared altitude.
// until: how far ahead the stretches are drawn (longer than any flight).
export const CALM = {
  first: [120, 600],
  lively: [150, 720],
  calm: [240, 900],
  ramp: [45, 100],
  depth: 0.08,
  maxRate: 1 / 40,
  floorFt: 15000,
  fullFt: 21000,
  until: 12 * 3600,
};

// A small generator of its own (mulberry32), seeded from the flight's own waves, so the calm
// stretches differ with every flight without taking draws from the flight's generator (which the
// turbulence's bumps go on using).
function calmRand(air) {
  let h = 0x9e3779b9;
  for (const parts of Object.values(air.waves)) {
    for (const { period, phase } of parts) h = Math.imul(h ^ Math.floor((phase * 1e6 + period * 1e3) % 4294967296), 0x85ebca6b) ^ (h >>> 13);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// This flight's calm stretches, [{ start, end, rampIn, rampOut }] in order. Each flight leans its own
// way (some days calmer, some livelier), and a choppier cruise has shorter calm stretches.
export function drawCalm(air) {
  const rand = calmRand(air);
  const span = ([lo, hi]) => lo + (hi - lo) * rand();
  const lean = rand(); // 0 a lively day, 1 a calm one
  const choppy = clamp(air.cruise / 0.5, 0, 1);
  const calmScale = (0.7 + 0.6 * lean) * (1 - 0.4 * choppy);
  const livelyScale = 1.3 - 0.6 * lean;
  const out = [];
  let t = span(CALM.first);
  while (t < CALM.until) {
    const length = span(CALM.calm) * calmScale;
    const rampIn = Math.min(span(CALM.ramp), length / 3);
    const rampOut = Math.min(span(CALM.ramp), length / 3);
    out.push({ start: t, end: t + length, rampIn, rampOut });
    t += length + span(CALM.lively) * livelyScale;
  }
  return out;
}

// How calm the air is at time t by the flight's stretches alone: 0 (lively) to 1 (calm), smooth.
export function calmWindow(air, t) {
  const ws = air?.calm;
  if (!ws?.length || t < ws[0].start) return 0;
  let lo = 0;
  let hi = ws.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ws[mid].start <= t) lo = mid; else hi = mid - 1; }
  const w = ws[lo];
  if (t >= w.end) return 0;
  return smooth((t - w.start) / w.rampIn) * smooth((w.end - t) / w.rampOut);
}

// The time the air is read at: the flight's clock, plus the air's own offset after a chapter start
// (s.airClock, set by applySet: the robot's flight time there, so a jump flies the same air).
export const airTime = (s) => s.t + (Number(s.airClock) || 0);

// Where the calm is heading for the aircraft s: the stretch's, level at the cleared altitude (the
// FMA's ALT) high up; nothing climbing, descending, down low or on the ground.
export function calmTarget(s) {
  const air = s.air;
  if (!air || air.still || !s.airborne || !s.altHeld) return 0;
  return calmWindow(air, airTime(s)) * smooth((s.altitude - CALM.floorFt) / (CALM.fullFt - CALM.floorFt));
}

// Moves s.calm towards its target, at most CALM.maxRate a second. systems.js calls it each step.
export function stepCalm(s, dt) {
  const now = Number(s.calm) || 0;
  const step = CALM.maxRate * Math.max(0, dt);
  s.calm = now + clamp(calmTarget(s) - now, -step, step);
  return s.calm;
}

// A channel's value at time t, -1 to 1, and its rate of change (per second).
export function wave(air, name, t) {
  const parts = air?.waves?.[name];
  if (!parts) return { v: 0, rate: 0 };
  let v = 0;
  let rate = 0;
  let total = 0;
  for (const { period, phase, weight } of parts) {
    const w = TAU / period;
    v += weight * Math.sin(w * t + phase);
    rate += weight * w * Math.cos(w * t + phase);
    total += weight;
  }
  return { v: v / total, rate: rate / total };
}

// How lively the air is at this altitude: the low-level air below 8,000 ft, the cruise's above
// 20,000 ft, blended between.
export function gustAt(air, altitude) {
  if (!air || air.still) return 0;
  const u = smooth((altitude - 8000) / 12000);
  return air.gust + (air.cruise - air.gust) * u;
}

// A gusty day down low: how many times larger every wander is near the ground at s.gusty 1 (airAt).
export const GUSTY_LOW = 1.2;

const NONE = Object.freeze({ speed: 0, alt: 0, altRate: 0, vs: 0, glide: 0, glideRate: 0, bank: 0, pitch: 0, n1Approach: 0, n1Cruise: 0 });

// This moment's offsets for the aircraft s (s.air, s.t, s.altitude, s.radioAlt...):
// speed (kt, added to the speed target), alt (ft, added to the cleared altitude) and altRate (how
// fast that moves, ft/min, so the autopilot follows it), vs (ft/min, added to a climb or descent,
// scaled there by how fast it climbs), glide and glideRate (the same for the glide path),
// bank and pitch (degrees, drawn on top of the autopilot's), n1Approach and n1Cruise (% N1, the
// auto-thrust's answer in SPEED mode with approach or cruise thrust; systems.js uses them only with
// A/THR on).
// In a calm stretch (s.calm, stepCalm) the speed, altitude, V/S, bank, pitch and the cruise's N1
// hunt shrink to CALM.depth of their size; the approach's are never calm.
// All nothing on the ground; the attitude's eases in over the first 80 ft after lift-off and out over
// the last before touchdown, the speed's over the first 150 ft, the glide's is gone below 100 ft (so
// the touchdown point is the flight model's own).
export function airAt(s) {
  const air = s.air;
  if (!air || air.still || !s.airborne) return NONE;
  const t = airTime(s);
  const ra = s.radioAlt ?? s.altitude;
  // A special flight's gusty day (s.gusty, 0 to 1, set by its screenplay; 0 on every other flight,
  // and then nothing here changes): the low-level air at its liveliest below 9,000 ft, and down low
  // (from 4,000 ft above the ground to 1,000 ft) every wander up to GUSTY_LOW times larger still.
  const gusty = clamp(Number(s.gusty) || 0, 0, 1);
  const g = gusty > 0 ? Math.max(gustAt(air, s.altitude), gusty * smooth((9000 - s.altitude) / 3000)) : gustAt(air, s.altitude);
  const low = gusty > 0 ? 1 + GUSTY_LOW * gusty * smooth((4000 - ra) / 3000) : 1;
  const lowFinal = smooth((1500 - ra) / 1000); // 0 above 1,500 ft, 1 below 500 ft
  const sp = wave(air, 'speed', t);
  // The auto-thrust answers the speed: thrust up as the speed falls away (it reacts to the trend
  // as well as the error), a lively hunt on short final, a small one in the cruise.
  const answer = clamp(-(0.6 * sp.v + 1.2 * sp.rate), -1.2, 1.2) / 1.2;
  const attitude = smooth((ra - 5) / 80);
  const alt = wave(air, 'alt', t);
  const glide = wave(air, 'glide', t);
  const glideSize = size('glideFt', g) * smooth((ra - 100) / 400);
  const q = 1 - (1 - CALM.depth) * clamp(Number(s.calm) || 0, 0, 1); // 1 lively, CALM.depth calm
  return {
    speed: low * q * size('speedKt', g) * (1 + 0.15 * lowFinal) * sp.v * smooth(ra / 150),
    alt: low * q * size('altFt', g) * alt.v,
    altRate: low * q * size('altFt', g) * alt.rate * 60,
    vs: low * q * size('vsFpm', g) * wave(air, 'vs', t).v,
    glide: low * glideSize * glide.v,
    glideRate: low * glideSize * glide.rate * 60,
    bank: low * q * size('bankDeg', g) * wave(air, 'bank', t).v * attitude,
    pitch: low * q * size('pitchDeg', g) * wave(air, 'pitch', t).v * attitude,
    n1Approach: low * size('approachN1', g) * (1 + 0.5 * lowFinal) * answer,
    n1Cruise: q * size('cruiseN1', g) * answer,
  };
}
