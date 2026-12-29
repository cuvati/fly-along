// The everyday sky (details batch 1, docs/archive/2026-11-13-details-batch1-build-plan.md): small touches every
// flight gets where they fit, all subtle (Remy, 13 Nov: "keep everything subtle, not too much"). Their
// values are engine data (scene1/sky-details.json, read by src/airports.js loadFlight; a family or a
// flight's scenery file may override a detail with its own `details`). This module holds the sums
// (pure, by the systems' clock and the flight's own seed: never the same twice, never a fixed timer),
// the art built once (windscreen-art.js hands it the frame's geometry) and the drawing, which writes
// only while a detail shows. A leaf module: it imports only the phases and src/islands.js (another
// leaf), which draws the two details that lie on the water and so owns their rules.
//
// - twinkle: a few stars low over the horizon breathe slowly; the others stay still.
// - shootingStar: now and then on a clear night, one short faint streak.
// - lightning: on some night flights, a cloud far off on the horizon lit from inside for a moment,
//   in soft pulses held to FLASH_SAFE (never a flash across the screen).
// - nightTraffic: the passing traffic at night drawn as its lights only.
// - moon: the full moon and its streak on the sea (src/islands.js draws it) as a shared layer.
// - sunSea: the sun's glitter path on the sea by day, the daytime twin of that streak (src/islands.js
//   draws it too); it fades in as the sun comes down and is not drawn at all at a high midday sun.
// - sunGlare: the low sun near the nose: a soft glow and a faint lens flare; the panels a little darker.
// - sunGlint: in a turn by day, rarely, a small streak of light sliding across a screen's bezel.
// - sunbeams: faint wedges of light under the cloud layer by day.
// - glory: a small ring of soft colour round our shadow on the cloud deck below, the sun behind us.

import { PHASES } from './phases.js';
import { sunSeaProblems } from './islands.js';

export const DETAILS = Object.freeze(['twinkle', 'shootingStar', 'lightning', 'nightTraffic', 'moon', 'sunSea', 'sunGlare', 'sunGlint', 'sunbeams', 'glory']);
// The far-off lightning's limits, safe for people sensitive to flashing light: a glow never brighter
// than peak (opacity, over a small far patch of the sky), rising over rise seconds at least, at most
// pulses pulses a burst, each starting rise + gap after the last (at least 0.55 s: three pulses always
// span more than a second), fading over fall s. Held to by the data checker and by the drawing itself.
export const FLASH_SAFE = Object.freeze({ peak: 0.45, rise: 0.1, fall: 0.25, pulses: 3, gap: 0.45 });
// The twinkle's and the glow's levels are written in steps of this (a write only when a step is crossed).
export const LEVEL_STEP = 0.05;

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const frac = (x) => x - Math.floor(x);
const step = (v) => Math.round(v / LEVEL_STEP) * LEVEL_STEP;
const R2 = (v) => Math.round(v * 100) / 100;

// The details as a scenery uses them: the shared values, then the family's, then the flight's own,
// detail by detail. A detail switched off (on: false), or missing from the shared file, is null.
export function resolveDetails(shared, family = null, flight = null) {
  const out = {};
  for (const k of DETAILS) {
    const d = { ...(shared?.[k] ?? {}), ...(family?.[k] ?? {}), ...(flight?.[k] ?? {}) };
    out[k] = shared?.[k] && d.on !== false ? Object.freeze(d) : null;
  }
  return Object.freeze(out);
}

// A number in [0, 1) for a detail's (salt) k-th event's j-th choice, from the flight's seed.
export function hash(seed, salt, k, j = 0) {
  let a = ((seed >>> 0) ^ Math.imul(salt + 1, 0x27D4EB2F) ^ Math.imul(k + 1, 0x9E3779B1) ^ Math.imul(j + 1, 0x85EBCA77)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x7FEB352D) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 0x846CA68B) >>> 0;
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}
// The latest event at or before t (s): events every [min, max] seconds apart (each gap drawn from the
// seed), each happening with chance. { k, since } of the latest, or null (none yet, or it didn't happen).
export function lastEvent(seed, salt, t, [min, max], chance = 1) {
  const time = Number(t) || 0;
  if (!(max > 0) || time < 0) return null;
  let at = min * hash(seed, salt, -1);
  if (time < at) return null;
  let k = 0;
  for (;;) {
    const next = at + min + (max - min) * hash(seed, salt, k);
    if (next > time) break;
    at = next;
    k++;
  }
  // (Event k starts at `at`; event 0 a little after the start.)
  return hash(seed, salt, k, 9) < chance ? { k, since: time - at } : null;
}

// --- The lights' own clock -------------------------------------------------------------------------------
// **What blinks goes by seconds of real time, never the flight's.** At ×4 the flight's seconds go by four to a real
// one, and the limits above are about what an eye sees: on the flight's time our own strobes flashed eight times in a
// real second at ×4. So the picture's flashes (our strobes and beacon, the tug's light, the flasher that runs in before
// a runway, the far-off lightning) keep this small clock, moved on by the frames' real time (src/windscreen.js,
// createSceneModel); at ×1 it goes as the flight's does. Only the pulse is on it: where a light is, and when lightning
// comes, stay the flight's. It stands still while no frame is drawn (a pause, a hidden tab), and no frame moves it more
// than `most`, so there is never anything to catch up on.
// Left on the flight's time, so quicker at ×2 and ×4, and why:
// - the other aircraft's strobes: points of light a few px wide, as drawn never more than three in a real second at ×4;
// - the stars' twinkle: a few points breathing softly, about one breath a second at ×4;
// - the glints on the water: thin flecks in six groups out of step, under two breaths a second at ×4;
// - the shooting star: one thin streak, once in ten to twenty minutes, nothing that repeats.
// t: its seconds (from the flight's at its first frame); tick: the same, moved on by the systems' steps (what they flew
// over the rate, two frames' most at once), for the lights drawn ten times a second, not at every frame; fresh: no frame
// before this one; burst: the lightning's burst going on (lightningGlow).
export const LIGHT_FRAME_S = 0.1;
export const createLightClock = () => ({ t: null, tick: null, flightT: null, fresh: true, burst: { k: null, began: null } });
export function stepLightClock(clock, flightT, realSeconds, { rate = 1, most = LIGHT_FRAME_S } = {}) {
  clock.fresh = clock.t === null;
  if (clock.fresh) clock.t = clock.tick = flightT;
  else {
    clock.t += Math.min(most, Math.max(0, Number(realSeconds) || 0));
    clock.tick += Math.min(2 * most, Math.max(0, flightT - clock.flightT) / rate);
  }
  clock.flightT = flightT;
  return clock;
}

// --- Twinkling stars -------------------------------------------------------------------------------
// Which of the star field's stars twinkle: the count lowest (nearest the horizon), as indexes.
export function twinkleStars(stars, cfg) {
  if (!cfg) return [];
  return stars.map(([, y], i) => [y, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, cfg.count).map(([, i]) => i);
}
// Each group's opacity at t: between low and 1, breathing over its period, the flight's own offsets.
export function twinkleLevels(cfg, seed, t) {
  if (!cfg) return null;
  return Array.from({ length: cfg.groups }, (_, i) => {
    const s = cfg.periods[i % cfg.periods.length];
    return step(cfg.low + (1 - cfg.low) * (0.5 - 0.5 * Math.cos(2 * Math.PI * ((Number(t) || 0) / s + hash(seed, 1, i)))));
  });
}

// --- A shooting star ---------------------------------------------------------------------------------
// How far from flat it may fall (degrees below the horizontal). Remy, 13 Nov, on the first version
// (18 to 46 degrees): "it looks 'too' vertical, should it move more horizontally, so its more
// aesthetic" - so it streaks across the sky now, barely falling.
export const METEOR_ANGLE = Object.freeze([5, 19]);
// The streak at t, or null: where its head is (px), its angle (deg), and its opacity (times how much of
// the stars shows: none in daylight or a cloud).
export function shootingStar(cfg, seed, t, stars) {
  if (!cfg || stars < 0.5) return null;
  const ev = lastEvent(seed, 11, t, cfg.every, cfg.chance);
  if (!ev || ev.since > cfg.seconds) return null;
  const u = ev.since / cfg.seconds;
  const dir = hash(seed, 12, ev.k, 0) < 0.5 ? -1 : 1;
  const angle = METEOR_ANGLE[0] + (METEOR_ANGLE[1] - METEOR_ANGLE[0]) * hash(seed, 12, ev.k, 1);
  const x0 = 220 + 1160 * hash(seed, 12, ev.k, 2);
  const y0 = 40 + 110 * hash(seed, 12, ev.k, 3);
  const travel = 1.8 * cfg.length * u;
  const a = (angle * Math.PI) / 180;
  return { x: x0 + dir * travel * Math.cos(a), y: y0 + travel * Math.sin(a), angle: dir > 0 ? angle : 180 - angle,
    opacity: cfg.opacity * Math.sin(Math.PI * u) * smooth((stars - 0.5) / 0.3) };
}

// --- Far-off lightning ----------------------------------------------------------------------------------
// One soft pulse's level d seconds after it starts (0 to 1): up over rise, down over fall.
export const pulseLevel = (d, rise, fall) => (d < 0 ? 0 : d < rise ? smooth(d / rise) : Math.max(0, 1 - (d - rise) / fall) ** 2);
const BURST_LATE_S = 2;
// Whether this flight has storms far off (a share of night flights), and where they stand (px, along the
// star field's turn) and at t the glow's level (0 to peak, in steps), or null.
// clock: the lights' own (createLightClock): a burst comes by the flight's time (t) and pulses by the clock's, from its
// start when it is first seen; one first seen BURST_LATE_S of flight after its time (a hidden tab) is not made up for.
// Without a clock, all of it by t.
export function lightningGlow(cfg, seed, t, night, phase, clock = null) {
  if (!cfg || night < 0.5 || !cfg.phases.includes(phase) || hash(seed, 21, 0) >= cfg.flights) return null;
  const ev = lastEvent(seed, 22, t, cfg.every, cfg.chance);
  if (!ev) return null;
  // (Within the flash-safe limits whatever the data says: a look's own values are not always checked.)
  const rise = Math.max(FLASH_SAFE.rise, cfg.rise);
  const fall = Math.max(FLASH_SAFE.fall, cfg.fall);
  const n = 1 + Math.floor(hash(seed, 23, ev.k) * Math.min(FLASH_SAFE.pulses, cfg.pulses));
  const each = rise + Math.max(FLASH_SAFE.gap, cfg.gap);
  let since = ev.since;
  if (clock) {
    const b = clock.burst;
    // (The first frame of all is a picture of the moment: a burst going on then is where it is.)
    if (b.k !== ev.k) Object.assign(b, { k: ev.k, began: clock.fresh ? clock.t - since : since < BURST_LATE_S ? clock.t : -Infinity });
    since = clock.t - b.began;
  }
  let level = 0;
  for (let i = 0; i < n; i++) level = Math.max(level, pulseLevel(since - i * each, rise, fall));
  const v = step(Math.min(FLASH_SAFE.peak, cfg.peak) * level * smooth((night - 0.5) / 0.3));
  if (v <= 0) return null;
  return { x: 260 + 1080 * hash(seed, 21, 1) + 90 * (hash(seed, 24, ev.k) - 0.5), level: v, wide: 0.8 + 0.4 * hash(seed, 24, ev.k, 1) };
}

// --- Night traffic, lights only ---------------------------------------------------------------------------
// How dark it is for the traffic (1: lights only; 0: by day, the plane and its trail), its strobe at t
// (a soft blink, 0 to 1) and its navigation lights by the way it goes: crossing to the right we see its
// right wingtip (green), to the left its left (red); coming at us, both (its left, red, on our right).
export const NAV_RED = '#FF5A48';
export const NAV_GREEN = '#6CF08A';
// dark (0 to 1): lit at least that much, however light the sky still is.
export const trafficNight = (cfg, daylight) => (cfg ? 1 - smooth(clamp01(daylight) / cfg.night) : 0);
export function trafficLights(cfg, daylight, t, kind, dark = 0) {
  if (!cfg) return null;
  const night = Math.max(dark, trafficNight(cfg, daylight));
  if (night <= 0) return null;
  const s = frac((Number(t) || 0) / cfg.strobeEvery);
  const blink = s < 0.08 ? Math.sin((Math.PI * s) / 0.08) : 0;
  const nav = kind === 'opposite' ? [[NAV_GREEN, -1], [NAV_RED, 1]] : [[kind === 'right' ? NAV_GREEN : NAV_RED, 0]];
  return { night, strobe: Math.round(blink * cfg.strobe * 20) / 20, nav };
}

// --- The sun in your eyes ---------------------------------------------------------------------------------
// How much (0 to 1): the sun showing, low and near the nose. sunX: where it is drawn (px), elevation px
// above the horizon; amount: the sun layer's (its showing, the sky clear) times the daylight.
export function sunGlare(cfg, sunX, elevation, amount, cx) {
  if (!cfg) return 0;
  const near = 1 - smooth(Math.abs(sunX - cx) / cfg.nearPx);
  const low = 1 - smooth(elevation / cfg.lowPx);
  return step(clamp01(amount) * near * low);
}
// The flare's discs, from the sun (sx, sy) through the middle (cx, cy): [x, y, r, opacity] each.
export const flareDiscs = (cfg, sx, sy, cx, cy) => cfg.flares.map(([a, r, o]) => [sx + (cx - sx) * 2 * a, sy + (cy - sy) * 2 * a, r, o]);

// --- The sun glint on the cockpit ---------------------------------------------------------------------------
// One step of the glint: by day in a turn (ok), a chance in each window of `every` seconds; it runs for
// `seconds`, then is done until the next window. Gives the glint (its start, window and where) or null.
export function glintStep(shown, cfg, seed, t, ok) {
  if (!cfg) return null;
  const time = Number(t) || 0;
  if (shown && time - shown.start >= 0 && time - shown.start < cfg.seconds) return shown;
  const k = Math.floor(time / cfg.every);
  // (Once in a window, and never two back to back: the next no sooner than `every` after this one began.)
  if (shown && (shown.k === k || time - shown.start < cfg.every)) return { ...shown, done: true };
  if (!ok || hash(seed, 41, k) >= cfg.chance) return null;
  return { start: time, k, at: hash(seed, 42, k), done: false };
}
// How far through (0 to 1) and how bright the glint is at t (0 once done).
export function glintLevel(g, cfg, t) {
  if (!g || g.done || !cfg) return null;
  const u = clamp01(((Number(t) || 0) - g.start) / cfg.seconds);
  return { u, opacity: Math.round(cfg.opacity * Math.sin(Math.PI * u) * 100) / 100 };
}

// --- Sunbeams -------------------------------------------------------------------------------------------
// How much (0 to 1): under the cloud layer seen overhead (the climb, the approach), by day, the sun up.
export const sunbeamsAmount = (cfg, ceiling, whiteout, daylight, sun) => (cfg ? step(clamp01(ceiling) * (1 - clamp01(whiteout)) * smooth((daylight - 0.4) / 0.4) * clamp01(sun)) : 0);
// How far the longest beam reaches below the gap when the fan is drawn at its full size (px), and how
// much room below the gap that full size wants. There is only the air between the deck's edge and the
// horizon to fall through - a sliver high up, more of it as the deck comes down on the way in - so the
// whole fan is scaled to the room it has (beamsSize): the beams fade out in the haze rather than
// running on over the ground.
export const BEAM_REACH = 210;
export const BEAM_ROOM = 170;
export const beamsSize = (room) => Math.round(100 * Math.min(1.3, Math.max(0.2, (Number(room) || 0) / BEAM_ROOM))) / 100;

// --- The glory --------------------------------------------------------------------------------------------
// How much (0 to 1) at cruiseT (s of cruise): on a share of day flights, once, for `seconds`, fading in
// and out over 8 s; ok: how much the moment allows it (the deck below, the day, the sun behind us).
export function gloryAmount(cfg, seed, cruiseT, ok) {
  if (!cfg || hash(seed, 51, 0) >= cfg.flights) return 0;
  const start = cfg.at[0] + (cfg.at[1] - cfg.at[0]) * hash(seed, 51, 1);
  const d = (Number(cruiseT) || 0) - start;
  return step(smooth(d / 8) * (1 - smooth((d - cfg.seconds + 8) / 8)) * clamp01(ok));
}
// (A little to one side or the other, the flight's own: px.)
export const gloryX = (seed) => 160 * (hash(seed, 51, 2) - 0.5);

// --- The art, built once -------------------------------------------------------------------------------
// An aircraft's lights at night: its group, its navigation lights and its strobe; steady: a steady white light too (the
// ones the crew point at: with it the lights read as one aircraft).
export function trafficLightsArt(make, place, steady = false) {
  const group = make('g', { display: 'none' }, place);
  return {
    group,
    white: steady ? make('circle', { r: 1.5, cx: 0, cy: 0, fill: '#FFFFFF', opacity: 0.9 }, group) : null,
    nav: [0, 1].map(() => make('circle', { r: 1.7, cx: 0, cy: 0 }, group)),
    strobe: make('circle', { r: steady ? 2.6 : 1.6, cx: 0, cy: 0, fill: '#FFFFFF' }, group),
  };
}
// The lightning's glow, the shooting star, the traffic's lights, the sunbeams, the glory and the glare,
// each hidden until it shows. defs: for the gradients; places: the groups each goes in.
export function detailsArt(make, n, d, defs, places, geo) {
  const { horizon } = geo;
  const grad = (id, kind, stops, attrs = {}) => {
    const g = make(kind, { id, ...attrs }, defs);
    for (const [offset, colour, opacity] of stops) make('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, g);
    return `url(#${id})`;
  };
  if (d.shootingStar) {
    const fill = grad('sky-meteor', 'linearGradient', [[0, '#FFFFFF', 0], [0.75, '#F4EBD0', 0.6], [1, '#FFFFFF', 1]]);
    n.meteor = make('path', { d: `M${-d.shootingStar.length} -0.6L0 -1.1L0 1.1L${-d.shootingStar.length} 0.6Z`, fill, display: 'none' }, places.stars);
  }
  if (d.lightning) {
    const fill = grad('sky-storm', 'radialGradient', [[0, '#E8E4FF', 1], [0.45, '#B9B4E8', 0.55], [1, '#8C88C8', 0]], { cx: 0.5, cy: 0.6, r: 0.5 });
    n.storm = make('g', { display: 'none' }, places.storm);
    make('ellipse', { cx: 0, cy: horizon - 10, rx: 70, ry: 26, fill }, n.storm);
  }
  if (d.nightTraffic) {
    ({ group: n.trafficLights, nav: n.trafficNav, strobe: n.trafficStrobe } = trafficLightsArt(make, places.traffic));
  }
  if (d.sunbeams) {
    // Light breaking through a gap in the cloud deck (Remy's target, 13 Nov: the beams fan out of the
    // deck itself, warm and faint, the deck the main shape; his first version fanned down from the top
    // of the picture "like a spotlight"). The group's origin is the gap, which windscreen.js puts on
    // the deck's far edge under the sun: one soft cone behind, a few wedges in it, and the warm break
    // in the cloud at its heart. All built once; only the group's place is written while it shows.
    const fill = grad('sky-beam', 'linearGradient', [[0, '#FFF6DC', 0.95], [0.5, '#FFF1CC', 0.5], [1, '#FFEFC6', 0]], { x1: 0, y1: 0, x2: 0, y2: 1 });
    const glow = grad('sky-beam-gap', 'radialGradient', [[0, '#FFF6DC', 0.9], [0.45, '#FFE9BA', 0.45], [1, '#FFE2AC', 0]]);
    n.beams = make('g', { display: 'none' }, places.beams);
    const { count, spread, opacity } = d.sunbeams;
    // (A wedge from the gap, half-width w radians about the angle a, reaching len px: its gradient
    // fades it out before the end, so no beam ever shows an edge where it stops.)
    const wedge = (a, w, len) => {
      const at = (b) => [Math.round(len * Math.sin(b)), Math.round(len * Math.cos(b))];
      const [x0, y0] = at(a - w);
      const [x1, y1] = at(a + w);
      return `M0 0L${x0} ${y0}L${x1} ${y1}Z`;
    };
    const half = ((spread / 2) * Math.PI) / 180;
    // The soft cone the beams sit in: the whole fan, very faint, so their sides never read as hard edges.
    make('path', { d: wedge(0, half * 1.05, BEAM_REACH * 0.92), fill, opacity: R2(opacity * 0.5) }, n.beams);
    for (let i = 0; i < count; i++) {
      const u = count < 2 ? 0.5 : (i + 0.5) / count;
      const a = -half + 2 * half * u;
      // (Wider and longer near the middle of the fan, as the light's heart; narrow and short at its edges.)
      const mid = 1 - Math.abs(2 * u - 1);
      const w = 0.016 + 0.03 * mid + 0.01 * (i % 2);
      make('path', { d: wedge(a, w, Math.round(BEAM_REACH * (0.6 + 0.4 * mid - 0.1 * (i % 3)))), fill, opacity }, n.beams);
    }
    // The break in the deck itself: a warm glow lying along its edge, half in the cloud, brightest at
    // the gap the beams come out of.
    make('ellipse', { cx: 0, cy: -10, rx: 96, ry: 30, fill: glow, opacity: R2(Math.min(0.75, opacity * 4.5)) }, n.beams);
  }
  if (d.glory) {
    n.glory = make('g', { display: 'none' }, places.glory);
    for (const [r, colour, w] of [[1, '#F5D27A', 3.2], [1.35, '#E07F86', 2.6], [1.7, '#6F9BDB', 2.8]]) {
      make('circle', { cx: 0, cy: 0, r: d.glory.radius * r, fill: 'none', stroke: colour, 'stroke-width': w, opacity: d.glory.opacity }, n.glory);
    }
    // Our own shadow at its heart, seen from above: a small dark cross of a plane.
    make('path', { d: 'M-1 -7L1 -7L1 -1L7 1L7 2.5L1 1.5L1 5L3 6.5L3 7.5L-3 7.5L-3 6.5L-1 5L-1 1.5L-7 2.5L-7 1L-1 -1Z', fill: '#5E6A80', opacity: Math.min(1, 1.6 * d.glory.opacity) }, n.glory);
  }
  if (d.sunGlare) {
    n.glare = make('g', { display: 'none' }, places.glare);
    const fill = grad('sky-glare', 'radialGradient', [[0, '#FFF4D6', 1], [0.35, '#FFE7B0', 0.45], [1, '#FFE0A0', 0]]);
    // The glow is drawn in the sky only, where the page gives it a place behind the ground, the clouds and the hills
    // (places.glareSky), so the ground under the low sun stays plain, no soft round smudge on it; the lens flare's
    // discs stay over everything (Remy's pick of 15 Dec, "Glare: 1, sky only": docs/2026-12-14-ice-and-glare/).
    if (places.glareSky) n.glareSky = make('g', { display: 'none' }, places.glareSky);
    n.glareGlow = make('circle', { cx: 0, cy: 0, r: 360, fill, opacity: d.sunGlare.glow }, n.glareSky ?? n.glare);
    n.glareDiscs = d.sunGlare.flares.map(([, r, o]) => make('circle', { cx: 0, cy: 0, r, fill: '#FFF0D0', 'fill-opacity': o }, n.glare));
  }
}

// An aircraft's lights at night (trafficLightsArt's nodes; lights: skyDetailsParams', or null: hidden).
export function drawTrafficLights(node, lights, { set, show, R }) {
  if (!show(node.group, lights ? lights.amount : 0)) return;
  const { x, y, scale, nav, strobe } = lights;
  const off = 9 * scale;
  node.nav.forEach((circle, i) => {
    const l = nav[i];
    set(circle, 'display', l ? 'inline' : 'none');
    if (l) { set(circle, 'fill', l[0]); set(circle, 'cx', R(x + l[1] * off)); set(circle, 'cy', R(y)); }
  });
  // (white: how far from the coloured light the steady one is: between the two of the one coming at us, else behind it.)
  if (node.white) { set(node.white, 'cx', R(x + (lights.white ?? 0))); set(node.white, 'cy', R(y)); }
  set(node.strobe, 'cx', R(x - 0.5 * off));
  set(node.strobe, 'cy', R(y));
  set(node.strobe, 'opacity', strobe);
}

const snap = (v, px) => Math.round(v / px) * px;
// --- The drawing ------------------------------------------------------------------------------------------
// From the frame's settings (p.sky: sceneParams' sky details), with the windscreen's set/show/R.
export function drawDetails(n, p, h) {
  const { set, show, R } = h;
  const s = p.skyDetails;
  if (!s) return;
  if (n.starsTwinkle) set(n.starsTwinkle, 'style', s.twinkle ? s.twinkle.map((v, i) => `--tw${i}:${v}`).join(';') : '');
  if (n.meteor && show(n.meteor, s.meteor ? s.meteor.opacity : 0)) {
    set(n.meteor, 'transform', `translate(${R(s.meteor.x)} ${R(s.meteor.y)}) rotate(${R(s.meteor.angle)})`);
  }
  if (n.storm && show(n.storm, s.storm ? s.storm.level : 0)) {
    set(n.storm, 'transform', `translate(${R(s.storm.x)} ${R(s.stormDrop)}) scale(${s.storm.wide.toFixed(2)} 1)`);
  }
  if (n.trafficLights) drawTrafficLights({ group: n.trafficLights, nav: n.trafficNav, strobe: n.trafficStrobe }, s.lights, h);
  // (The soft, faint ones move in small steps of a few pixels: a turn writes them a few times a second,
  // not every frame; at their softness a step can't be seen.)
  if (n.beams && show(n.beams, s.beams ? s.beams.amount : 0)) set(n.beams, 'transform', `translate(${snap(s.beams.x, 4)} ${snap(s.beams.y, 4)}) scale(${s.beams.size})`);
  if (n.glory && show(n.glory, s.glory ? s.glory.amount : 0)) set(n.glory, 'transform', `translate(${R(s.glory.x)} ${R(s.glory.y)}) scale(1 0.55)`);
  // (The glow's place in the sky, shown and faded with the glare; the glow is moved with the discs below.)
  if (n.glareSky) show(n.glareSky, s.glare ? s.glare.amount : 0);
  if (n.glare && show(n.glare, s.glare ? s.glare.amount : 0)) {
    set(n.glareGlow, 'transform', `translate(${snap(s.glare.x, 3)} ${snap(s.glare.y, 3)})`);
    s.glare.discs.forEach(([x, y], i) => set(n.glareDiscs[i], 'transform', `translate(${snap(x, 5)} ${snap(y, 5)})`));
  }
}

// --- The rules (the data checker) ----------------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;
const range = (v) => Array.isArray(v) && v.length === 2 && v.every(isNum) && v[0] > 0 && v[1] >= v[0];
// What each detail's values must be (merged: the shared file's, a family's and a flight's own).
export function skyDetailsProblems(shared, name, overrides = []) {
  if (shared === null || shared === undefined) return [];
  if (!isObj(shared)) return [`${name}: should be an object of details`];
  const out = [];
  for (const k of Object.keys(shared)) if (k !== 'about' && !DETAILS.includes(k)) out.push(`${name}: ${k} is not a detail (${DETAILS.join(', ')})`);
  for (const [o, at] of overrides) {
    if (o === undefined) continue;
    if (!isObj(o)) { out.push(`${at}: details should be an object`); continue; }
    for (const k of Object.keys(o)) if (!DETAILS.includes(k)) out.push(`${at}: details.${k} is not a detail`);
  }
  const all = [[shared, name], ...overrides.filter(([o]) => isObj(o))];
  const d = resolveDetails(shared, ...all.slice(1).map(([o]) => o));
  const where = all.map(([, at]) => at).join(' + ');
  const need = (ok, what) => { if (!ok) out.push(`${where}: ${what}`); };
  if (d.twinkle) {
    const c = d.twinkle;
    need(Number.isInteger(c.count) && c.count >= 0 && c.count <= 12, 'twinkle.count should be 0 to 12 stars (a handful: Remy, not every star)');
    need(Number.isInteger(c.groups) && c.groups >= 1 && c.groups <= 4, 'twinkle.groups should be 1 to 4');
    need(inRange(c.low, 0.2, 1), 'twinkle.low should be 0.2 to 1');
    need(Array.isArray(c.periods) && c.periods.length > 0 && c.periods.every((s) => inRange(s, 2, 60)), 'twinkle.periods should be seconds, 2 to 60 (slow)');
  }
  if (d.shootingStar) {
    const c = d.shootingStar;
    need(range(c.every) && c.every[0] >= 120, 'shootingStar.every should be [min, max] seconds, at least 120 (rare)');
    need(inRange(c.chance, 0, 1) && inRange(c.seconds, 0.2, 1.5) && inRange(c.length, 10, 200) && inRange(c.opacity, 0, 0.8), 'shootingStar: chance 0 to 1, seconds 0.2 to 1.5, length 10 to 200 px, opacity 0 to 0.8');
    need(Array.isArray(c.phases) && c.phases.every((p) => PHASES.includes(p)), 'shootingStar.phases should list phases of src/phases.js');
  }
  if (d.lightning) {
    const c = d.lightning;
    need(range(c.every) && c.every[0] >= 60, 'lightning.every should be [min, max] seconds, at least 60 (rare)');
    need(inRange(c.flights, 0, 1) && inRange(c.chance, 0, 1), 'lightning: flights and chance 0 to 1');
    need(inRange(c.peak, 0, FLASH_SAFE.peak), `lightning.peak should be at most ${FLASH_SAFE.peak} (flash-safe)`);
    need(isNum(c.rise) && c.rise >= FLASH_SAFE.rise, `lightning.rise should be at least ${FLASH_SAFE.rise} s (flash-safe: never a hard flash)`);
    need(isNum(c.fall) && c.fall >= FLASH_SAFE.fall, `lightning.fall should be at least ${FLASH_SAFE.fall} s`);
    need(Number.isInteger(c.pulses) && c.pulses >= 1 && c.pulses <= FLASH_SAFE.pulses, `lightning.pulses should be 1 to ${FLASH_SAFE.pulses} (flash-safe)`);
    need(isNum(c.gap) && c.gap >= FLASH_SAFE.gap, `lightning.gap should be at least ${FLASH_SAFE.gap} s (flash-safe: never three in a second)`);
    need(Array.isArray(c.phases) && c.phases.every((p) => PHASES.includes(p)), 'lightning.phases should list phases of src/phases.js');
  }
  if (d.nightTraffic) {
    const c = d.nightTraffic;
    need(inRange(c.night, 0.01, 1) && inRange(c.strobeEvery, 0.8, 3) && inRange(c.strobe, 0, 1) && inRange(c.nav, 0, 1), 'nightTraffic: night 0.01 to 1, strobeEvery 0.8 to 3 s, strobe and nav 0 to 1');
  }
  if (d.moon) {
    const c = d.moon;
    need(isNum(c.x) && inRange(c.height, 0, 300) && inRange(c.radius, 5, 80) && isObj(c.streak), 'moon: x, height 0 to 300 px, radius 5 to 80 px and its streak');
    need(isObj(c.colours) && ['moon', 'moonStreak'].every((k) => /^#[0-9A-Fa-f]{6}$/.test(c.colours?.[k] ?? '')), 'moon.colours should give moon and moonStreak as #RRGGBB');
  }
  if (d.sunSea) out.push(...sunSeaProblems(d.sunSea, `${where}: sunSea`));
  if (d.sunGlare) {
    const c = d.sunGlare;
    need(inRange(c.nearPx, 50, 1600) && inRange(c.lowPx, 10, 200) && inRange(c.glow, 0, 0.5) && inRange(c.panels, 0, 0.3), 'sunGlare: nearPx 50 to 1600, lowPx 10 to 200, glow 0 to 0.5 (gentle), panels 0 to 0.3');
    need(Array.isArray(c.flares) && c.flares.length <= 4 && c.flares.every((f) => Array.isArray(f) && f.length === 3 && inRange(f[0], 0, 2) && inRange(f[1], 1, 60) && inRange(f[2], 0, 0.2)), 'sunGlare.flares should be up to 4 [along 0 to 2, radius 1 to 60, opacity 0 to 0.2]');
  }
  if (d.sunGlint) {
    const c = d.sunGlint;
    need(inRange(c.every, 20, 3600) && inRange(c.chance, 0, 1) && inRange(c.minBank, 0, 30) && inRange(c.seconds, 0.5, 6) && inRange(c.opacity, 0, 0.8), 'sunGlint: every 20 to 3600 s, chance 0 to 1, minBank 0 to 30, seconds 0.5 to 6, opacity 0 to 0.8');
  }
  if (d.sunbeams) {
    const c = d.sunbeams;
    need(Number.isInteger(c.count) && c.count >= 1 && c.count <= 6 && inRange(c.spread, 5, 90) && inRange(c.opacity, 0, 0.25), 'sunbeams: count 1 to 6, spread 5 to 90 degrees, opacity 0 to 0.25 (faint)');
  }
  if (d.glory) {
    const c = d.glory;
    need(typeof (c.sunAhead ?? false) === 'boolean', 'glory.sunAhead should be true or false');
    need(inRange(c.flights, 0, 1) && range(c.at) && inRange(c.seconds, 16, 600) && inRange(c.opacity, 0, 0.5) && inRange(c.radius, 4, 40), 'glory: flights 0 to 1, at [min, max] s of cruise, seconds 16 to 600, opacity 0 to 0.5, radius 4 to 40 px');
  }
  return out;
}
