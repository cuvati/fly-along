// How bright each part of the cockpit is, from the outside light and the cockpit's own lights.
// daylight: 0 (night) to 1 (full day). Every level is 0 to 1.
const LEVEL = { off: 0, dim: 0.5, med: 0.75, brt: 1 };
const clamp01 = (x) => Math.min(1, Math.max(0, x));

// From the windscreen's time of day: first light at 1, full day at 3.
export const daylight = (timeOfDay) => clamp01((timeOfDay - 1) / 2);

// How much light from outside reaches the panels in the dark (the apron, the moon, the sky): little,
// so at night the cockpit is dark and the window and the cockpit's own lights are what shine.
export const NIGHT_FLOOR = 0.06;

export function cockpitLight(s, day, floor = NIGHT_FLOOR) {
  const c = s.controls;
  const dome = LEVEL[c.dome] ?? 0; // hot battery bus: works unpowered
  const integ = s.powered ? LEVEL[c.integlt] ?? 0 : 0;
  const flood = s.powered ? LEVEL[c.flood] ?? 0 : 0;
  const outside = floor + (1 - floor) * day;
  return {
    overhead: clamp01(outside + 0.7 * dome),
    glare: clamp01(outside + 0.6 * dome),
    lower: clamp01(outside + 0.6 * dome + 0.5 * flood),
    labels: integ,
    screens: s.powered ? LEVEL[c.dispbrt] ?? 1 : 0,
    flood: flood * (1 - day),
    annTest: Boolean(s.powered && c.annlt === 'test'),
  };
}

// --- The cockpit's mood: the scene outside, taken into the cockpit ----------------------------------
// A few colours the page is drawn with (src/ui.js lightVars, scene1/style.css), from what the
// windscreen already worked out for its frame: its horizon colour, the daylight, the aurora's
// strength; and the family's own wishes (src/scenery.js: cockpit). Cheap: a few sums a frame, and the
// page is only told when a colour has really moved.
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * clamp01(t));
// How bright a colour looks, 0 to 1.
const luma = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

// The lettering's backlight (INTEG LT): a warm white by day, amber in the dark.
export const GLOW_DAY = '#FFEED2';
export const GLOW_NIGHT = '#FFA040';
// How dark the night veil's colour is: the cast, at this much of its brightness.
const SHADE = 0.14;
// How much of the outside's light spills on the glareshield in the dark, by its brightness.
const SPILL = 0.9;

// p: the windscreen's frame (colors.sky3, auroraVisible); day: 0 to 1; cockpit: the family's
// ({ night, glow, aurora }, each a colour or null). Returns:
//   cast: the colour of the light outside ([r, g, b], 0 to 255), the horizon's, towards the
//     family's night colour in the dark and the aurora's under the aurora;
//   shade: the panels' veil in the dark, the cast very darkened (by day the veil is clear);
//   spill: how much of the cast falls on the glareshield, 0 by day;
//   glow: the lettering's backlight colour.
export function cockpitMood(p, day, cockpit = {}) {
  const dark = 1 - clamp01(day);
  const horizon = hex(p?.colors?.sky3 ?? '#000000');
  let cast = cockpit.night ? mix(horizon, hex(cockpit.night), dark) : horizon;
  const aurora = clamp01(p?.auroraVisible ?? 0);
  if (cockpit.aurora && aurora > 0) cast = mix(cast, hex(cockpit.aurora), 0.75 * aurora);
  const glow = cockpit.glow ? hex(cockpit.glow) : mix(hex(GLOW_DAY), hex(GLOW_NIGHT), dark);
  return {
    cast,
    shade: cast.map((v) => v * SHADE),
    spill: clamp01(SPILL * dark * luma(cast)),
    glow,
  };
}

// The mood as the CSS variables the page is drawn with: colours as [r, g, b], the spill a number.
export function moodVars(m) {
  return { '--mood-cast': m.cast, '--mood-shade': m.shade, '--mood-glow': m.glow, '--lt-spill': m.spill };
}
// The mood's variables worth writing: a colour that moved by MOOD_STEP or more in any channel since it
// was last written (written: what was), a number by more than 0.01. A slow dawn writes a colour every
// few seconds, a steady cruise never; each write restyles the cockpit once, nothing is redrawn per frame.
export const MOOD_STEP = 3;
export function changedMood(written, next) {
  const out = {};
  for (const [k, v] of Object.entries(next)) {
    const was = written[k];
    const moved = Array.isArray(v)
      ? !Array.isArray(was) || v.some((x, i) => Math.abs(x - was[i]) >= MOOD_STEP)
      : !(Math.abs(v - (was ?? Infinity)) <= 0.01);
    if (moved) out[k] = v;
  }
  return out;
}
// A colour as CSS writes it inside rgb(): 'r g b', each rounded to 0..255.
export const rgbText = (c) => c.map((v) => Math.round(Math.min(255, Math.max(0, v)))).join(' ');
