// The taxi light at night: the nose gear's lights (the overhead's TAXI switch, `taxilight`: off,
// taxi, to) lay one soft pool of warm light on the ground ahead of the nose. T.O also lights the
// take-off light: a little brighter, a little further. It shines on the ground only: gone once the
// wheels leave it, back on the landing roll. By day it is lost in the daylight (nothing drawn).
// Facts: docs/flight-facts.md ("The taxi light").
//
// The pool is fixed to the aircraft, so on the screen it is one fixed shape (an ellipse whose top
// half shows above the glareshield, a radial gradient brightest near the nose): nothing is worked
// out per frame but its strength and its reach, and those only move while the switch, the light of
// day or the ground changes.

// How strong each switch position is, and how far its pool reaches (the shape's height, 1 = TAXI's).
export const TAXI_LIGHT_LEVEL = { off: 0, taxi: 0.8, to: 1 };
export const TAXI_LIGHT_REACH = { taxi: 1, to: 1.2 };
// Switched on or off, it fades in or out over about half a second (no pop): at most this much a
// second of strength (and of reach).
export const TAXI_LIGHT_FADE_S = 0.5;
export const TAXI_LIGHT_MAX_STEP = 1 / TAXI_LIGHT_FADE_S;
// Full at night (the cockpit's daylight 0), gone by this much daylight (dawn, a bright dusk).
export const TAXI_LIGHT_DAY = 0.8;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

// What the pool is heading for: { strength 0 to 1, reach }, from the aircraft's state and the
// daylight of the frame (lightAt's daylight, 0 at night to 1 by day).
export function taxiLightTarget(state, daylight = 1) {
  const position = state?.controls?.taxilight;
  const level = TAXI_LIGHT_LEVEL[position] ?? 0;
  const reach = TAXI_LIGHT_REACH[position] ?? TAXI_LIGHT_REACH.taxi;
  // (A daylight that isn't a number counts as day: no pool rather than a full one.)
  const day = Number.isFinite(Number(daylight)) && daylight !== null ? Number(daylight) : 1;
  const night = 1 - smooth(day / TAXI_LIGHT_DAY);
  const onGround = state?.airborne ? 0 : 1;
  const powered = state?.powered === false ? 0 : 1;
  return { strength: level * night * onGround * powered, reach };
}

// The pool as drawn: it follows its target at no more than TAXI_LIGHT_MAX_STEP a second of dt, so it
// fades rather than pops (and a frame long after the last never jumps it). shown: the last one drawn
// (null at first: it starts where it is heading).
export function followTaxiLight(shown, target, dt) {
  if (!shown) return { ...target };
  const most = TAXI_LIGHT_MAX_STEP * Math.max(0, dt);
  const follow = (was, now) => was + Math.max(-most, Math.min(most, now - was));
  // (Off, the reach stays where it was: the pool fades out as it was, not shrinking.)
  return { strength: follow(shown.strength, target.strength), reach: target.strength > 0 ? follow(shown.reach, target.reach) : shown.reach };
}

// --- Drawing ----------------------------------------------------------------

export const TAXI_LIGHT_ID = 'taxi-light-pool';
// The ellipse on the screen (windscreen px: the ground meets the glareshield at y 424, the horizon
// is at 300): its centre under the glareshield, its top about 100 m ahead (TAXI's; the ground at
// distance d is 2,300 / d px below the horizon), about 12 m either side of the nose where it comes out
// from under the glareshield, wider further off.
export const TAXI_LIGHT_SHAPE = { cx: 800, cy: 446, rx: 300, ry: 124 };
// The light's colour (a warm white) and how opaque it is at full strength, near the nose.
export const TAXI_LIGHT_COLOUR = '#FFEBC2';
export const TAXI_LIGHT_PEAK = 0.55;

// Builds the pool (one ellipse) and its gradient; make: the art's element maker.
export function taxiLightArt(make, defs) {
  const g = make('radialGradient', { id: TAXI_LIGHT_ID, cx: 0.5, cy: 0.5, r: 0.5, fx: 0.5, fy: 0.62 }, defs);
  for (const [offset, opacity] of [[0, 1], [0.45, 0.8], [0.78, 0.32], [1, 0]]) {
    make('stop', { offset, 'stop-color': TAXI_LIGHT_COLOUR, 'stop-opacity': opacity }, g);
  }
  const { cx, cy, rx, ry } = TAXI_LIGHT_SHAPE;
  return make('ellipse', { cx, cy, rx, ry, fill: `url(#${TAXI_LIGHT_ID})`, display: 'none', opacity: 0 });
}

// The pool's transform for a reach: stretched up from its centre (further ahead), a touch wider.
export function taxiLightTransform(reach) {
  const { cx, cy } = TAXI_LIGHT_SHAPE;
  const k = Math.round(reach * 1000) / 1000;
  if (k === 1) return '';
  const wide = Math.round((1 + 0.25 * (k - 1)) * 1000) / 1000;
  return `translate(${cx} ${cy}) scale(${wide} ${k}) translate(${-cx} ${-cy})`;
}
