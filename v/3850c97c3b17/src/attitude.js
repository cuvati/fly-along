// The nose's attitude in the air, the same numbers for the PFD (src/displays/pfd.js) and the
// windscreen (src/windscreen.js), so the horizon on the PFD and the one outside always agree.
// Climbing or level: 2° plus 2° per 1,000 ft/min (between 1.5° and 9°). Descending: 1.2° less per
// 1,000 ft/min, from the 2° of level flight (eased over the first 300 ft/min so the nose doesn't hop),
// between -1.5° and 3.5°. On the approach (on the glide, or the flaps out near the field: approachWanted)
// about 2.5°, 1.5° more per 1,000 ft/min less sink; the change between the two eased over
// APPROACH_EASE_S seconds (createApproachFollower) rather than at once.
import { aircraftOf } from './aircraft.js';
import { ILS_RANGE_NM } from './fma.js';

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };
export const flyingPitch = (vs) => clamp(2 + (vs / 1000) * 2, 1.5, 9);
export const descentPitch = (vs) => clamp(2 - 0.5 * smooth(-vs / 300) + (vs / 1000) * 1.2, -1.5, 3.5);
export const approachPitch = (vs) => clamp(2.5 + ((vs + 800) / 1000) * 1.5, -1, 5);
// Clean (no flaps, not on the glide): by the climb or descent rate.
export const cleanPitch = (vs) => (vs < 0 ? descentPitch(vs) : flyingPitch(vs));
// 1 on the approach (on the glide, or the flaps out of the aircraft's clean position, not climbing,
// near the field), else 0.
export function approachWanted(s) {
  const flapsOut = s.controls?.flaps !== undefined && s.controls.flaps !== aircraftOf(s).flaps[0];
  return s.onGlide || (flapsOut && (s.vs ?? 0) <= 300 && s.toGo <= ILS_RANGE_NM) ? 1 : 0;
}
// The nose in the air (not the flare): approach, 0 to 1 (eased, or approachWanted at once).
export const airPitch = (vs, approach = 0) => (1 - approach) * cleanPitch(vs) + approach * approachPitch(vs);
export const APPROACH_EASE_S = 2.5;
// A go-around (a special flight's: src/systems.js startGoAround): the nose up to about 15°, the
// SRS's pitch, GO_AROUND_DEG over what the climb rate gives, by the systems' own eased share
// (s.gaPitch: up over a couple of seconds as the thrust comes up, down again over several once
// it is back to climb), so the PFD and the windscreen agree and nothing steps. 0 on every other flight.
export const GO_AROUND_DEG = 7;
export const goAroundPitch = (s) => GO_AROUND_DEG * (Number(s?.gaPitch) || 0);
// approach eased frame by frame towards approachWanted; a jump (a chapter preset) snaps.
export function easeApproach(shown, s, dt, snap = false) {
  const wanted = approachWanted(s);
  if (shown === null || snap) return wanted;
  const v = shown + (wanted - shown) * (1 - Math.exp(-Math.max(0, dt) / APPROACH_EASE_S));
  return Math.abs(wanted - v) < 1e-4 ? wanted : v;
}
export function createApproachFollower() {
  let shown = null;
  return (s, dt) => (shown = easeApproach(shown, s, dt));
}
