// The autopilot's turn, shared by the systems (src/systems.js) and the route's vector (src/route.js,
// which plans its arc as the autopilot flies it).
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => ((((d % 360) + 540) % 360) - 180);

// --- Turns ----------------------------------------------------------------
// In the air the aircraft turns at a steady rate rather than snapping to each new track: the
// autopilot banks up to 25° (less in small turns: two degrees of bank per degree still to turn),
// rolling in and out at 5° a second, and at 25° the heading turns 2.5° a second (the rate goes
// with the tangent of the bank). On the route it starts a turn a little before the waypoint, so it
// rolls out on the new leg (src/route.js cornerCurve; turnLead says roughly how far before). No
// turning below 1,500 ft above the departure field after take-off (floorFt: src/systems.js).
export const TURN = { maxBank: 25, rateAtMaxBank: 2.5, rollRate: 5, bankPerDeg: 1.6, floorFt: 1500, lead: 3 };
// That height is the default: a flight (flight.json turnFloorFt) or its departure kit (the kit's
// turnFloorFt, or its departure block's) may ask for another, the flight's winning; a valley or a
// noise-abatement departure turns earlier. Never below TURN_FLOOR_MIN_FT, about as early as any
// departure turns, so no flight turns straight off the runway (src/check-flight.js refuses less).
export const TURN_FLOOR_MIN_FT = 400;
export function turnFloorFt(...asked) {
  const v = asked.find(Number.isFinite);
  return v === undefined ? TURN.floorFt : Math.max(TURN_FLOOR_MIN_FT, v);
}
const RAD = Math.PI / 180;
export const rateForBank = (bank) => (TURN.rateAtMaxBank * Math.tan(bank * RAD)) / Math.tan(TURN.maxBank * RAD);
export const bankForRate = (rate) => Math.atan((rate / TURN.rateAtMaxBank) * Math.tan(TURN.maxBank * RAD)) / RAD;
// One step of the turn towards target = { heading, rate }: rate is a turn the target itself makes
// (a hold's steady turn, degrees a second), flown as a matching bank. turn: 'left' or 'right' to go
// the long way round if need be (a heading from ATC); otherwise the shortest way.
export function turnStep(heading, bank, target, dt, turn = null) {
  let error = wrap180(target.heading - heading);
  if (turn === 'left' && error > 1) error -= 360;
  if (turn === 'right' && error < -1) error += 360;
  const wanted = clamp(bankForRate(target.rate ?? 0) + TURN.bankPerDeg * error, -TURN.maxBank, TURN.maxBank);
  const roll = TURN.rollRate * dt;
  const next = bank + clamp(wanted - bank, -roll, roll);
  const rate = rateForBank(next);
  return { heading: wrap360(heading + rate * dt), bank: next, turnRate: rate };
}
// How far before a waypoint (NM) a turn of `change` degrees starts at this true airspeed: the turn's
// radius at the full rate times tan(half the turn), plus a few seconds for the roll in.
export function turnLead(change, tasKt) {
  const turn = Math.min(150, Math.abs(change));
  if (turn < 0.5) return 0;
  const nmPerSec = tasKt / 3600;
  const radius = nmPerSec / (TURN.rateAtMaxBank * RAD);
  return radius * Math.tan((turn / 2) * RAD) + nmPerSec * TURN.lead * Math.min(1, turn / 30);
}
