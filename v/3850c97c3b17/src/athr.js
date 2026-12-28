// The auto-thrust holding a speed (A/THR in SPEED mode) and the speed it holds: a small balance of
// thrust against drag and the slope, not an aerodynamic model. Everything is counted as the speed it
// gains or loses in a second (kt/s; one g is about 19 kt/s): the engines' thrust from their N1, the
// drag of the flaps, gear and speedbrake at this speed, and the slope (going down helps, going up
// costs). The numbers are the aircraft's (aircraft.json's speedHold, src/aircraft.js).
//
// What it gives (docs/flight-facts.md): a lower speed selected, the auto-thrust pulls the engines back
// to idle and the aircraft slows down at the rate its drag gives (about 1 kt/s level and clean, more
// with flaps, gear and speedbrake, less going down the glide); a few knots before the target the thrust
// comes back up, the slowing eases off, and the engines settle where they hold the speed (higher with
// more drag). The air of the day's gusts move the speed a knot or few and the auto-thrust answers them,
// so N1 hunts as the speed wanders, and the two move together.
//
// When: A/THR on with approach thrust (speed), or on idle thrust once the descent is levelling off at
// its cleared altitude (ALT*, ALT: the FMA's thrust column then reads SPEED, not IDLE). And level on the
// go-around's circuit, still on the climb's thrust. On the way down
// (DES, V/S), the climb, the cruise and the take-off, systems.js keeps its own simpler model (the
// elevator holds the speed); approach thrust selected while still well above the cleared altitude
// keeps the engines at idle on that model until the descent levels off (speedMode 'pitch').
// systems.js keeps two values in the state for it: dragNow (the drag as the flaps and gear run out,
// kt/s; null to take the configuration as it is at once, after a jump) and gustKt (the air of the
// day's share of the speed, so each step adds only its change).
import { tas } from './route.js';
import { aircraftOf } from './aircraft.js';

const G_KT = 19.06; // one g, in kt/s
const FPM_PER_KT = 101.27; // ft/min in a knot
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// The auto-thrust's law. The acceleration it asks for, kt/s, grows with the knots off the target:
// gain per knot plus firm per knot squared, so near the target it answers gently (a knot off, a few %
// N1) and the thrust comes up off idle only about 5 kt before a new, lower target (where it asks for
// less slowing than idle gives, about 1 kt/s). trend: how much of a gust's push it answers at once
// (thrust up as the speed falls away); accelMax: the most it asks for when speeding up (kt/s); spool:
// the fastest the engines follow, % N1 a second (idle to approach thrust in about 5 s); lag: how
// quickly they close the gap (per second).
export const ATHR = Object.freeze({ gain: 0.1, firm: 0.02, trend: 0.08, accelMax: 0.8, spool: 5.5, lag: 0.6 });
// The flaps and gear take a few seconds to run: their drag comes in over about this long.
const CONFIG_SECONDS = 4;
// Within this many feet of the cleared altitude (ALT*, as on the FMA) the descent's idle thrust gives
// way to the auto-thrust holding the speed.
export const CAPTURE_FT = 1000;

const holdOf = (s) => aircraftOf(s).speedHold;

// Coming down to a cleared altitude more than CAPTURE_FT below, on no V/S and no glide (DES): the
// descent's own path, where the elevator holds the speed and the thrust stays at idle. Or diving more
// steeply than STEEP_FPM (high on the glide, catching it from above): more than the drag at idle can
// hold, so the captain takes the speedbrake and the gear, the engines stay at idle and the speed is
// held as on the way down, so the approach never runs away.
export const STEEP_FPM = -1200;
const descending = (s) => s.selectedVs === null
  && ((!s.onGlide && s.targetAltitude > 0 && s.altitude - s.targetAltitude > CAPTURE_FT) || s.vs < STEEP_FPM);
const levelling = (s) => s.selectedVs === null && !s.onGlide && s.targetAltitude > 0
  && ((s.altHeld && s.altHeldAt === s.targetAltitude) || Math.abs(s.targetAltitude - s.altitude) < CAPTURE_FT);

// How the speed is held now, with the aircraft's speed hold and A/THR on, in the air with a target:
// 'thrust', the auto-thrust holds it with thrust (approach thrust, or idle once the descent levels off
// at its cleared altitude: ALT*, ALT); 'pitch', approach thrust still coming down to a lower cleared
// altitude, or diving steeply, so the engines sit at idle and the elevator holds the speed (systems.js's
// simple model);
// null otherwise (the steady values, as before).
export function speedMode(s) {
  if (!holdOf(s) || !s.airborne || s.controls?.athr !== 'on' || !(s.targetSpeed > 0)) return null;
  if (s.thrust === 'speed') return descending(s) ? 'pitch' : 'thrust';
  if (s.thrust === 'idle' && levelling(s)) return 'thrust';
  // Round the go-around's circuit, level at the altitude given: climb thrust has done its work (ALT, SPEED on the FMA).
  if (s.thrust === 'climb' && s.missed && s.altHeld && s.altHeldAt === s.targetAltitude) return 'thrust';
  return null;
}
// Whether the auto-thrust holds the speed with thrust now (SPEED mode): see the top of the file.
export const holdsSpeed = (s) => speedMode(s) === 'thrust';

// The drag at this speed in this configuration, kt/s: the flaps position's at its reference speed,
// more above it (the air's push grows with the speed) and a little more well below it (the wing
// working harder), plus the gear's and the speedbrake's.
export function dragAt(s, speed = s.speed) {
  const h = holdOf(s);
  if (!h) return 0;
  const [d, ref] = h.drag[s.controls.flaps] ?? h.drag['0'] ?? Object.values(h.drag)[0];
  const r = Math.max(60, speed) / ref;
  return d * (0.6 * r * r + 0.4 / (r * r)) + (s.controls.gear === 'down' ? h.gearDrag : 0) + (s.speedbrake ? h.speedbrakeDrag : 0);
}

// The slope's share, kt/s: positive climbing (it costs speed), negative going down (it gives some).
export const slopeAt = (s) => (G_KT * s.vs) / (tas(Math.max(60, s.speed), s.altitude) * FPM_PER_KT);

// The engines' push at this N1 and altitude, kt/s; and the N1 that gives a push.
const climbN1 = (a) => a.thrust.climb?.[0] ?? a.limits.clb;
const lapse = (h, altitude) => Math.max(0.3, 1 - (h.lapsePer10000ft * Math.max(0, altitude)) / 10000);
export function thrustAt(s, n1, altitude = s.altitude) {
  const a = aircraftOf(s);
  const h = a.speedHold;
  const x = clamp((n1 - a.idleN1) / (climbN1(a) - a.idleN1), 0, 1.2);
  return lapse(h, altitude) * (h.idleThrust + (h.climbThrust - h.idleThrust) * x ** h.thrustCurve);
}
export function n1For(s, thrust, altitude = s.altitude) {
  const a = aircraftOf(s);
  const h = a.speedHold;
  const y = thrust / lapse(h, altitude) - h.idleThrust;
  if (y <= 0) return a.idleN1;
  return a.idleN1 + (y / (h.climbThrust - h.idleThrust)) ** (1 / h.thrustCurve) * (climbN1(a) - a.idleN1);
}

// The drag follows the flaps and gear as they run (null: at once).
export function tickDrag(s, dt) {
  const target = dragAt(s);
  s.dragNow = s.dragNow === null || s.dragNow === undefined ? target : s.dragNow + (target - s.dragNow) * Math.min(1, dt / CONFIG_SECONDS);
}

// The N1 the auto-thrust asks for: the push that holds this speed (the drag and the slope), plus the
// acceleration it wants towards the target, less the gust's push it answers. Between idle and the
// climb limit. gustRate: how fast the air of the day is moving the speed now, kt/s.
export function athrN1(s, gustRate = 0) {
  const a = aircraftOf(s);
  const need = (s.dragNow ?? dragAt(s)) + slopeAt(s);
  const off = s.targetSpeed - s.speed;
  const want = clamp((ATHR.gain + ATHR.firm * Math.abs(off)) * off - ATHR.trend * gustRate, -3, ATHR.accelMax);
  return clamp(n1For(s, need + want), a.idleN1, a.limits.clb || climbN1(a));
}

// An engine following the auto-thrust: closing the gap, no faster than it can spool.
export const spoolTo = (n1, target, dt) => n1 + clamp((target - n1) * Math.min(1, dt * ATHR.lag), -ATHR.spool * dt, ATHR.spool * dt);

// A late approach: passing LATE.ft above the runway on the glide not yet in the landing configuration
// (gear down, flaps full), as when the captain is covering for you and the gear and flaps come one
// after another down low. The drag alone can't make it stable by 1,000 ft then (it sheds 10 to 20 kt
// a mile on the glide), so the captain does what a real one would: the speedbrake until the landing
// flaps, everything out early, and from there to the touchdown the speed comes back towards the target
// at up to LATE.rate kt/s whenever it is more than LATE.over kt above it. A game rule rather than the
// drag, so the approach is always stable by 1,000 ft; an approach configured in time never meets it.
// systems.js keeps the flag in the state (lateConfig), latched until the next chapter start.
export const LATE = Object.freeze({ ft: 1500, over: 1, rate: 2.5 });
export function tickLate(s) {
  if (!s.airborne) { s.lateConfig = false; return; }
  if (s.onGlide && s.radioAlt <= LATE.ft && !(s.controls.flaps === 'full' && s.controls.gear === 'down')) s.lateConfig = true;
}

// Far too slow (an engine's master switched off on the approach): the speed is never let more than SLOW.under kt below
// the target, whatever the engines give. Without it the balance above ran away: the slower the aircraft, the more its
// drag, until it hung in the air at 0 kt, for ever, both engines back at climb thrust. (A game rule, as LATE above. The
// gusty day's big gust takes 16 kt and the air a few more: an ordinary flight never meets it.)
export const SLOW = Object.freeze({ under: 30, rate: 1 });

// The speed's change this second (kt/s): the engines' push as they are, less the drag and the slope;
// on a late approach, no slower than the captain's catching up (above); far too slow, back up (above).
export function accelAt(s) {
  const n1 = (s.eng1.n1 + s.eng2.n1) / 2;
  const accel = thrustAt(s, n1) - (s.dragNow ?? dragAt(s)) - slopeAt(s);
  if (s.targetSpeed - s.speed > SLOW.under) return Math.max(accel, SLOW.rate);
  const over = s.speed - s.targetSpeed - LATE.over;
  if (!s.lateConfig || over <= 0) return accel;
  return Math.min(accel, -Math.min(LATE.rate, 0.5 * over));
}

// An engine's N2, EGT and fuel flow at this N1, between the aircraft's steady rows for idle, approach
// (speed) and climb thrust, so they rise and fall with it.
export function engineAt(s, n1) {
  const a = aircraftOf(s);
  const rows = ['idle', 'speed', 'climb'].map((k) => a.thrust[k]).filter(Boolean).sort((p, q) => p[0] - q[0]);
  let i = 0;
  while (i < rows.length - 2 && n1 > rows[i + 1][0]) i++;
  const [lo, hi] = [rows[i], rows[i + 1] ?? rows[i]];
  const u = hi[0] > lo[0] ? clamp((n1 - lo[0]) / (hi[0] - lo[0]), 0, 1) : 0;
  return [1, 2, 3].map((k) => lo[k] + (hi[k] - lo[k]) * u);
}
