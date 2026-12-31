// The light that follows the clock (docs/archive/2026-11-10-light-by-clock-plan.md): a flight's scenery file
// may give its light as a timeline, light.clock: [[minutes, where between the colour sets], ...],
// the minutes counted from the start of the flight at the gate. The light eases from one point to
// the next (a monotone curve: never past either point, no stop at a point the light goes on
// through). Before the first point it holds the first; after the last, the last.
//
// The minutes are the robot's flight's (tools/make-jumps.mjs's timeline in jumps.json: each chapter's
// start in seconds, gate to gate), and the place in it is where the flight is now: by the distance
// flown in a chapter that covers miles, by the chapter's own clock in one that stays put
// (src/timeline.js flightSeconds, the timeline dot's measure). So ×2 and ×4 go through the light
// faster, a skip or a chapter jump lands on the light of its moment at once, a long cruise keeps
// moving, and a moment of the screenplay always has the same light, however long the player took to
// get there. tools/make-light.mjs writes a first timeline from the real sun along the route.
//
// Nothing drawn here. The windscreen (src/windscreen.js createSceneModel) reads
// it; a flight without a light.clock keeps its light table by phase, unchanged.

import { flightSeconds, MILES_MIN } from './timeline.js';

// Where the flight is in the robot's flight (seconds from the gate; timeline: jumps.json's, { chapters:
// [{ id, at, toGo }], end }; now: { chapter (its id), phaseTime (seconds into it), toGo }), or null
// without a timeline or with a chapter it doesn't have. In a chapter that stays put (at the gate, the
// taxi, the take-off roll, the landing), by the chapter's clock, never past its end (as the timeline
// dot, src/timeline.js flightSeconds). In the air (the run of chapters that cover miles: the climb to
// the approach), by the distance to go alone, whichever of them the screenplay is in: a chapter that
// starts sooner or later for the player than for the robot (×4, the captain waiting on the player)
// neither holds the light nor steps it on.
export function lightPlace(timeline, now = {}) {
  const list = timeline?.chapters;
  const end = Number(timeline?.end);
  if (!Array.isArray(list) || !list.length || !(end > 0)) return null;
  const i = list.findIndex((c) => c.id === now.chapter);
  if (i < 0) return null;
  const next = (k) => list[k + 1] ?? { at: end, toGo: list[k].toGo };
  const miles = (k) => list[k].toGo - next(k).toGo > MILES_MIN;
  if (!miles(i)) return flightSeconds(timeline, now);
  let a = i;
  while (a > 0 && miles(a - 1)) a--;
  let b = i;
  while (b < list.length - 1 && miles(b + 1)) b++;
  const x = Number(now.toGo);
  if (!(x < list[a].toGo)) return list[a].at;
  for (let k = a; k <= b; k++) {
    const [c, n] = [list[k], next(k)];
    if (x >= n.toGo) return c.at + ((c.toGo - x) / (c.toGo - n.toGo)) * (n.at - c.at);
  }
  return next(b).at;
}

// Where the sky stands at a place in the robot's flight (seconds from the gate): { sun, stars }, each the heading it is
// drawn straight ahead for (degrees), the sun null where the flight has hidden it, either left out where it is not
// seen. From jumps.json's timeline.sky ([{ at, sun, stars }], a row where either changes: tools/lib/sky-places.mjs),
// for a flight without the real sun: flown from the gate its sun and stars keep one bearing from the take-off on,
// whatever each phase's own picture heading, so a flight started at a chapter or skipped to one takes them from
// here. null before the first row or without the list. (A second's grace: a chapter's start is rounded to a second.)
export function skyPlace(timeline, seconds) {
  if (!Array.isArray(timeline?.sky) || !Number.isFinite(seconds)) return null;
  return timeline.sky.findLast((row) => row.at <= seconds + 1) ?? null;
}

// The fastest the light drawn moves to follow the timeline, in colour sets a second of flight: the
// place in the robot's flight can step a little where a chapter starts at another distance than the
// robot's (a player's own pace), and the light glides over that instead of stepping. A jump (a skip,
// a chapter's start) lands at once.
export const LIGHT_MAX_STEP = 0.05;
// A timeline may not ask for faster than this (colour sets a second, between two points), so the
// light drawn keeps up with it: the curve can be up to three times its points' slope, and in the air
// the place can run a little faster than the flight's seconds (the distance flown against the
// robot's chapter's average speed: about 1.35 times early in a descent), hence a quarter.
export const CLOCK_MAX_RATE = LIGHT_MAX_STEP / 4;

const isPair = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'number' && Number.isFinite(x));

// The slopes of a monotone cubic through the points (Fritsch–Carlson): flat at a point where the
// light turns or holds, so it never overshoots.
function slopes(pts) {
  const n = pts.length;
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  const m = new Array(n).fill(0);
  if (n < 2) return m;
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  // (The ends: a timeline starts and ends at rest.)
  m[0] = 0;
  m[n - 1] = 0;
  return m;
}
const made = new WeakMap();
const slopesOf = (pts) => {
  let m = made.get(pts);
  if (!m) made.set(pts, (m = slopes(pts)));
  return m;
};

// Where between the colour sets the timeline puts the light at `minutes` (null without a timeline).
export function clockTimeOfDay(points, minutes) {
  if (!Array.isArray(points) || points.length === 0) return null;
  const x = Number.isFinite(minutes) ? minutes : 0;
  if (points.length === 1 || x <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (x >= last[0]) return last[1];
  let i = 0;
  while (i < points.length - 2 && x >= points[i + 1][0]) i++;
  const [x0, y0] = points[i];
  const [x1, y1] = points[i + 1];
  const h = x1 - x0;
  const t = (x - x0) / h;
  const m = slopesOf(points);
  const t2 = t * t;
  const t3 = t2 * t;
  const y = (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m[i + 1];
  // The curve is monotone, so it belongs between its two points; held there because the sum above
  // can land a last bit outside them, and a light a hair past a colour set mixes in a trace of the
  // next one (Orly–Keflavík's cruise showed 4e-16 of the photo aurora, tests/orly-keflavik.test.mjs).
  return Math.min(Math.max(y, Math.min(y0, y1)), Math.max(y0, y1));
}

// The light drawn, following the timeline's: at once on a jump (or the first time), else no more
// than LIGHT_MAX_STEP a second of flight (dt) towards it.
export function followLight(shown, target, dt, jumped = false) {
  if (shown === null || !Number.isFinite(shown) || jumped) return target;
  const most = LIGHT_MAX_STEP * Math.max(0, dt);
  return shown + Math.max(-most, Math.min(most, target - shown));
}

// The problems with a light.clock (name: where it is; top: the family's last colour set).
export function clockProblems(points, name, top = Infinity) {
  if (!Array.isArray(points) || points.length < 2) return [`${name} should be a list of at least two [minutes, where between the colour sets] points`];
  const out = [];
  points.forEach((p, i) => {
    if (!isPair(p)) { out.push(`${name}[${i}] should be [minutes, where between the colour sets]`); return; }
    if (p[0] < 0) out.push(`${name}[${i}]: the minutes should be 0 or more`);
    if (p[1] < 0 || p[1] > top) out.push(`${name}[${i}]: ${p[1]} is outside the family's colour sets (0 to ${top})`);
    const q = points[i - 1];
    if (i > 0 && isPair(q)) {
      if (!(p[0] > q[0])) out.push(`${name}[${i}]: the minutes should go up (${q[0]}, then ${p[0]})`);
      else if (Math.abs(p[1] - q[1]) / ((p[0] - q[0]) * 60) > CLOCK_MAX_RATE + 1e-12) {
        out.push(`${name}[${i}]: from ${q[1]} to ${p[1]} in ${p[0] - q[0]} min is faster than the light follows (${Math.ceil(Math.abs(p[1] - q[1]) / CLOCK_MAX_RATE / 60 * 10) / 10} min at least)`);
      }
    }
  });
  return out;
}

// --- The sun on its real side (a scenery with sun: "real", Bermuda stage 2) -----------------------------
// Such a flight's light also carries the sun's bearing through the flight, light.sunBearing: [[minutes,
// degrees true], ...] (tools/make-light.mjs drafts it from the NOAA sums along the robot's flight, thinned
// as the light is). Unwrapped: past 360 (or below 0) where it crosses north, so two points ease the short
// way. The page draws the sun at that bearing seen from the aircraft's heading (src/windscreen.js
// realSunShift), so it no longer sits at one place right of each phase's picture heading. A flight without
// it keeps today's sun.

// The sun's bearing (degrees true, 0 to 360) at `minutes` from the gate: straight between two points, held
// beyond the ends; null without a list.
export function clockBearing(points, minutes) {
  if (!Array.isArray(points) || points.length === 0) return null;
  const x = Number.isFinite(minutes) ? minutes : 0;
  let b;
  if (points.length === 1 || x <= points[0][0]) b = points[0][1];
  else if (x >= points.at(-1)[0]) b = points.at(-1)[1];
  else {
    let i = 0;
    while (i < points.length - 2 && x >= points[i + 1][0]) i++;
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    b = y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return ((b % 360) + 360) % 360;
}
// The fastest the sun's bearing drawn moves to follow it (degrees a second of flight): the place in the
// robot's flight can step a little where a chapter starts at another distance than the robot's, and the sun
// glides over that, as the light does (LIGHT_MAX_STEP). The real sun moves about a fifth of a degree a minute.
export const BEARING_MAX_STEP = 0.05;
// The bearing drawn, following the timeline's: at once on a jump (or the first time), else no more than
// BEARING_MAX_STEP a second of flight (dt) towards it, the short way round.
export function followBearing(shown, target, dt, jumped = false) {
  if (target === null || !Number.isFinite(target)) return null;
  if (shown === null || !Number.isFinite(shown) || jumped) return target;
  const most = BEARING_MAX_STEP * Math.max(0, dt);
  const gap = ((((target - shown) % 360) + 540) % 360) - 180;
  return (((shown + Math.max(-most, Math.min(most, gap))) % 360) + 360) % 360;
}
// The problems with a light.sunBearing (name: where it is): at least two [minutes, degrees] points, the
// minutes going up, no step between two points over 90° (unwrapped: a bearing crossing north goes on past
// 360), and a light.clock to go with it.
export function bearingProblems(points, name) {
  if (!Array.isArray(points) || points.length < 2) return [`${name} should be a list of at least two [minutes, degrees true] points`];
  const out = [];
  points.forEach((p, i) => {
    if (!isPair(p)) { out.push(`${name}[${i}] should be [minutes, degrees true]`); return; }
    if (p[0] < 0) out.push(`${name}[${i}]: the minutes should be 0 or more`);
    if (p[1] < -720 || p[1] > 1080) out.push(`${name}[${i}]: ${p[1]} is not a bearing (degrees true, unwrapped: -720 to 1080)`);
    const q = points[i - 1];
    if (i > 0 && isPair(q)) {
      if (!(p[0] > q[0])) out.push(`${name}[${i}]: the minutes should go up (${q[0]}, then ${p[0]})`);
      else if (Math.abs(p[1] - q[1]) > 90) out.push(`${name}[${i}]: from ${q[1]}° to ${p[1]}° is a jump (unwrapped, a bearing crossing north goes on past 360)`);
    }
  });
  return out;
}

// --- The sun's own height (a scenery with sun: "real" whose light is the author's, light.bends) -------------------
// Where the light is the real sun's draft, the sun's height is the light read back through the family's sunScale
// (src/windscreen.js sunSeenAt). Where the author's bends give the light instead (Bermuda → St Maarten: the islands'
// day set all afternoon, its sunScale made for a morning), the light no longer says how high the sun is, so the
// light carries that too, light.sunHeight: [[minutes, degrees above the true horizon], ...] (tools/make-light.mjs
// drafts it from the NOAA sums along the robot's flight, thinned as the bearing is). The page draws the sun at that
// height (src/windscreen.js realSunHeight); a flight without it keeps the read-back.

// (And where the family's scale runs an evening's way, its light going up as the sun goes down (green and gold land's:
// day first, night last; Nice → Innsbruck), it cannot be read back that way either: it put that afternoon's sun 20 to
// 34° too low. Such a flight carries the height too.)
export const scaleReadsBack = (scale) => Array.isArray(scale) && scale.every((p, i) => i === 0 || p[1] >= scale[i - 1][1]);

// The sun's height (degrees above the true horizon) at `minutes` from the gate: straight between two points, held
// beyond the ends; null without a list.
export function clockHeight(points, minutes) {
  if (!Array.isArray(points) || points.length === 0) return null;
  const x = Number.isFinite(minutes) ? minutes : 0;
  if (points.length === 1 || x <= points[0][0]) return points[0][1];
  if (x >= points.at(-1)[0]) return points.at(-1)[1];
  let i = 0;
  while (i < points.length - 2 && x >= points[i + 1][0]) i++;
  const [x0, y0] = points[i];
  const [x1, y1] = points[i + 1];
  return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
}
// The fastest the sun's height drawn moves to follow it (degrees a second of flight): it glides over the small step
// where a chapter starts at another distance than the robot's, as the bearing does (the real sun moves about a
// quarter of a degree a minute).
export const HEIGHT_MAX_STEP = 0.05;
// The height drawn, following the timeline's: at once on a jump (or the first time), else no more than
// HEIGHT_MAX_STEP a second of flight (dt) towards it.
export function followHeight(shown, target, dt, jumped = false) {
  if (target === null || !Number.isFinite(target)) return null;
  if (shown === null || !Number.isFinite(shown) || jumped) return target;
  const most = HEIGHT_MAX_STEP * Math.max(0, dt);
  return shown + Math.max(-most, Math.min(most, target - shown));
}
// The problems with a light.sunHeight (name: where it is): at least two [minutes, degrees] points, the minutes
// going up, the degrees from -90 to 90.
export function heightProblems(points, name) {
  if (!Array.isArray(points) || points.length < 2) return [`${name} should be a list of at least two [minutes, degrees above the horizon] points`];
  const out = [];
  points.forEach((p, i) => {
    if (!isPair(p)) { out.push(`${name}[${i}] should be [minutes, degrees above the horizon]`); return; }
    if (p[0] < 0) out.push(`${name}[${i}]: the minutes should be 0 or more`);
    if (p[1] < -90 || p[1] > 90) out.push(`${name}[${i}]: ${p[1]} is not a height (degrees, -90 to 90)`);
    const q = points[i - 1];
    if (i > 0 && isPair(q) && !(p[0] > q[0])) out.push(`${name}[${i}]: the minutes should go up (${q[0]}, then ${p[0]})`);
  });
  return out;
}
