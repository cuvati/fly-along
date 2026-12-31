// The heading the screens draw: the ND's map, the PFD's heading strip and the windscreen's view, one
// for all, so they turn together and with the aircraft (docs/archive/2026-11-11-heading-diagnosis.md).
// The systems move the heading in 0.1 s steps (a tick of the flight, four at once at ×4) and the
// frames come sixty times a second, so between the systems' steps the drawn heading is moved on at
// the turn rate since their last step and glides to their value: never back against the turn, and
// never by more in a frame than the turn and a little. It takes the systems' value at once on the
// first frame, after a gap with no frames (a hidden tab: the systems flew on without being drawn),
// after any jump of the systems (a chapter jump or a skip, on the ground too: state.jumps) and after
// a jump along the route.
//
// step(state, dt): dt in flight seconds since the last frame. Returns { heading, turned, snapped }:
// the heading to draw, how far it turned since the last frame (0 on a snap), and whether it snapped.
const wrap360 = (d) => (d >= 0 && d < 360 ? d : ((d % 360) + 360) % 360);
const wrap180 = (d) => ((((d % 360) + 540) % 360) - 180);

// Flight seconds the systems may run on without a frame before the next frame takes their heading
// at once (frames come every few hundredths of a second, ×4 included: a frame's dt is at most 1 s).
export const GAP_S = 2;
// How quickly the drawn heading glides onto where the systems' is by now (s): slowly, so the worker's
// irregular ticks (a few hundredths of a second either way) never make the drawn turn speed up or slow down.
const GLIDE_S = 1;
// How far ahead of the systems' last step it is moved on, at most (s): a tick at ×4 is 0.4 s.
const AHEAD_S = 0.5;
// The most it turns in a frame, beyond the aircraft's own turn (degrees a second).
export const SPARE_RATE = 3;
// Close enough to the systems' heading, flying straight, to be it (degrees).
const SETTLED_DEG = 0.01;
// A jump along the route this long (NM): a skip, a chapter's start.
const JUMP_NM = 5;

export function createScreenHeading() {
  let shown = null;
  let lastT = null;
  let jumps = null;
  let route = null;
  let flown = null;
  let since = 0; // flight seconds since the systems' last step, as the frames count them
  const step = (state, dt = 0) => {
    const d = Math.max(0, Number(dt) || 0);
    const sys = wrap360(Number.isFinite(state.heading) ? state.heading : Number(state.track) || 0);
    const t = Number(state.t) || 0;
    const along = Number(state.flown) || 0;
    const snapped = shown === null || t - lastT > GAP_S || t < lastT || state.jumps !== jumps
      || (state.route === route && Math.abs(along - flown) > JUMP_NM);
    // How far the frames are ahead of the systems' last step: on by each frame, back by each step's
    // flight time (not restarted at the frame that first sees a step: the worker's ticks come a little
    // early or late, and the drawn turn would speed up and slow down with them).
    since = Math.max(0, Math.min(AHEAD_S, since + d - (t > lastT ? t - lastT : 0)));
    [lastT, jumps, route, flown] = [t, state.jumps, state.route, along];
    if (snapped) {
      shown = sys;
      return { heading: shown, turned: 0, snapped };
    }
    const rate = Number(state.turnRate) || 0;
    // Where the systems' heading is by now, and the drawn one moved on at the rate and glided to it.
    const target = sys + rate * Math.min(since, AHEAD_S);
    const moved = shown + rate * d;
    let change = rate * d + wrap180(target - moved) * (1 - Math.exp(-d / GLIDE_S));
    if (rate > 0.05) change = Math.max(0, change);
    if (rate < -0.05) change = Math.min(0, change);
    const most = (Math.abs(rate) + SPARE_RATE) * d;
    change = Math.max(-most, Math.min(most, change));
    // Flying straight and there (to a hundredth of a degree): the systems' own, and nothing moves.
    if (Math.abs(rate) <= 0.05 && Math.abs(wrap180(target - (shown + change))) < SETTLED_DEG) change = wrap180(target - shown);
    shown = wrap360(shown + change);
    return { heading: shown, turned: change, snapped };
  };
  return { step };
}
