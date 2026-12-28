// Passing traffic: the far-off airliner that crosses the sky now and then in the cruise, its contrail
// behind it (Remy's playtest, 10 Nov: it should stay longer, reach the other side, and not always go
// the same way). One crossing in each TRAFFIC_EVERY seconds of the cruise; each one's draw (when in its
// stretch it comes, which kind it is, how high, how fast) is hashed from the flight's own variation
// (state.vary) and its number, so it takes no new random draws and every flight has its own. Kinds:
// - 'right': a crossing track, far off and higher, left to right, out behind the right-hand pillar
//   (on into the side window, in the wide layout);
// - 'left': the same, right to left, in from the side window and out behind the captain's pane;
// - 'opposite': traffic coming the other way on a track near ours, 1,000 or 2,000 ft above (never at
//   our level: docs/flight-facts.md), first a speck in the haze ahead, closing (about 900 kt together)
//   and passing overhead, out of the top of the windscreen; its contrail runs back from it towards
//   where it came from, and lingers a little after it has gone.
// At night the traffic is its lights only (src/sky-details.js nightTraffic), and the 'opposite' kind
// then barely seems to move, so the two crossing kinds are much the likelier (OPPOSITE_SHARE).
// Besides these, the ones the crew point at (sighting, below): when a line says it sees an aircraft, the
// screenplay calls one up first (SET sighting=crossing or opposite, scene1/life/cruise.txt), so it is there
// to see when the line comes, and the only one: the regular ones keep their own clock, but none comes in meanwhile.
// Pure numbers: windscreen.js places one plane and four short trail lines by them, and draws nothing
// while none is in view. Positions are in the world's px (windscreen-art.js).
import { CX, HORIZON, PITCH_PX } from './windscreen-art.js';

export const TRAFFIC_EVERY = 420; // s of cruise for each crossing (as before)
export const CROSSING_SECONDS = [140, 180]; // a side crossing, edge to edge
export const APPROACH_SECONDS = [80, 100]; // the opposite kind: from a speck to overhead
export const LINGER_SECONDS = 16; // its trail, once it has gone overhead
const LEAD_S = 20; // none in the first seconds of a stretch
const TAIL_S = 10; // ... nor in its last
// The side crossings run from behind the left of the captain's pane to beyond the side window.
export const CROSS_FROM_X = -120;
export const CROSS_TO_X = 2320;
// The opposite kind: px above the vanishing point when it first shows (as far as it is drawn), and
// where it leaves (y, above the top of the world: out of every layout's view).
export const OPPOSITE_START_PX = 26;
export const OPPOSITE_EXIT_Y = -50;
// The plane itself (not its trail) fades out over its last PLANE_FADE_S seconds before the world's
// top (y = 0), so a view that shows more sky above the windscreen never sees it vanish.
export const PLANE_FADE_S = 4;
export const OPPOSITE_LEAN_DEG = [8, 30]; // its path leans off to one side of straight up
export const OPPOSITE_SIDE_PX = 60; // and starts a little off the nose
const SIDE_GAP_PX = 15; // the trail starts just behind the plane
const SIDE_SEGMENT_PX = 195; // four segments, the whole trail about 800 px (as before)
const OPP_GAP = 0.008; // the same for the opposite kind, in its distance (1 at first sight)
const OPP_SEGMENT = 0.11;
export const SEGMENTS = 4;
export const KINDS = Object.freeze(['right', 'left', 'opposite']);

// The flight's own number for its traffic, from its variation (0 without one).
export function trafficSeed(state) {
  const v = state?.vary;
  if (!v) return 0;
  let h = 2166136261;
  for (const x of [v.apuSeconds, v.descent, v.flareFt, v.sink, v.decel, v.taxiKt, v.liftoffVs, v.speedbrake]) {
    h = Math.imul(h ^ (Math.round((Number(x) || 0) * 1e4) >>> 0), 16777619) >>> 0;
  }
  return h;
}
// A number in [0, 1) for crossing k's j-th choice.
function draw(seed, k, j) {
  let a = (seed ^ Math.imul(k + 1, 0x9E3779B1) ^ Math.imul(j + 1, 0x85EBCA77)) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x7FEB352D) >>> 0;
  a = Math.imul(a ^ (a >>> 15), 0x846CA68B) >>> 0;
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}
const between = ([lo, hi], r) => lo + (hi - lo) * r;

// The share of crossings that come the other way on a track near ours, by day and at night. At night
// the traffic is its lights only, and the one coming at us creeps out of the vanishing point: a few
// pixels a minute at first, so it reads as standing still (Remy, 13 Nov: "It was immobile in the
// middle. I was expecting something slowly moving from left to right"). A side crossing really
// travels - CROSS_FROM_X to CROSS_TO_X in CROSSING_SECONDS, about 15 px a second, so it takes under
// two minutes to cross the windscreen - so at night it is much the likelier of the two. By day the
// share is as it was, and the two side crossings always share what is left, evenly.
export const OPPOSITE_SHARE = Object.freeze({ day: 0.28, night: 0.08 });
// A side crossing's height: far off on a crossing airway, 2,000 to 6,000 ft above (the higher, the higher it is drawn).
function sideHeight(r) {
  const aboveFt = 1000 * (2 + Math.floor(r(1) * 5));
  return { aboveFt, height: 70 + 18 * (aboveFt / 1000) + 8 * (2 * r(2) - 1), rise: 70 * (r(3) - 0.5) };
}
// Crossing k (the k-th TRAFFIC_EVERY seconds of the cruise): { k, kind, aboveFt, start, seconds, ... }.
// By day: left to right 36 %, right to left 36 %, the opposite direction 28 %; at night 46/46/8
// (OPPOSITE_SHARE). night (0 to 1) follows the light while no crossing is in sight and is held while
// one is (src/windscreen.js), so no crossing in sight ever changes kind as the light changes.
export function crossing(seed, k, night = 0) {
  const r = (j) => draw(seed, k, j);
  const pick = r(0);
  const opposite = OPPOSITE_SHARE.day + (OPPOSITE_SHARE.night - OPPOSITE_SHARE.day) * Math.min(1, Math.max(0, Number(night) || 0));
  const side = (1 - opposite) / 2;
  const kind = pick < side ? 'right' : pick < 2 * side ? 'left' : 'opposite';
  const c = { k, kind };
  if (kind === 'opposite') {
    c.aboveFt = r(1) < 0.6 ? 1000 : 2000;
    c.approach = between(APPROACH_SECONDS, r(2));
    c.seconds = c.approach + LINGER_SECONDS;
    c.lean = (r(3) < 0.5 ? -1 : 1) * between(OPPOSITE_LEAN_DEG, r(4));
    c.side = (2 * r(5) - 1) * OPPOSITE_SIDE_PX;
  } else {
    Object.assign(c, sideHeight(r));
    c.seconds = between(CROSSING_SECONDS, r(4));
  }
  c.start = k * TRAFFIC_EVERY + LEAD_S + r(6) * (TRAFFIC_EVERY - LEAD_S - TAIL_S - c.seconds);
  return c;
}

// Whether the crossing of s's stretch has come in already, by day's kind or by night's (they start at slightly different
// times): from then to the stretch's end its kind must not change, or one could stand half way across at once.
export function crossingSettled(seed, s) {
  return s >= 0 && [0, 1].some((night) => s >= crossing(seed, Math.floor(s / TRAFFIC_EVERY), night).start);
}

// The crossing going on at s seconds of cruise ({ ...crossing, u }, u its part done, 0 to 1), or null.
// endedAt: the cruise's end (s), after which none starts (one going on then finishes).
export function crossingAt(seed, s, endedAt = Infinity, night = 0) {
  if (!(s >= 0)) return null;
  const c = crossing(seed, Math.floor(s / TRAFFIC_EVERY), night);
  const u = (s - c.start) / c.seconds;
  if (u < 0 || u >= 1 || c.start > endedAt) return null;
  return { ...c, u };
}

// --- The ones the crew point at -----------------------------------------------------------------------------
// The kinds a SET sighting=... calls up, and how many seconds before its line each is called (the PAUSE after the SET
// in scene1/life/cruise.txt; tests/seen-traffic.test.mjs flies them all):
// - 'crossing' ("Contrail crossing above us"): a side crossing like the regular ones, in from behind the frame, well
//   inside the windscreen by its line: from the left, past the post between the panes, at different places up to the
//   middle; from the right (a longer way in, through the side window, so always quicker), well past the right-hand
//   frame with its trail behind it, still coming;
// - 'opposite' ("There he is. Just left of the nose", 1,000 ft above): already closer than the regular ones when it
//   comes out of the haze (from), a little left of the nose, a small plane well above the horizon by its line, passing
//   overhead 17 to 25 s after it.
export const SIGHTING_LEAD = Object.freeze({ crossing: 40, opposite: 15 });
const SIGHTING_SECONDS = [112, 150]; // edge to edge: up to a fifth quicker than the regular ones, so the wait before the line stays short
const SIGHTING_FROM_RIGHT_SECONDS = [100, 108]; // (kind 'left', in from the right: a little quicker again, well past the frame in time, its trail showing)
const SIGHTING_WAIT = [0, 10]; // s after the call that one in from the left (kind 'right') starts
const SIGHTING_APPROACH = [32, 40]; // s from first sight to overhead
const SIGHTING_FROM = [0.6, 0.72]; // of the regular kind's first distance
const SIGHTING_SIDE_PX = [15, 60];
const SIGHTING_LEAN_DEG = [8, 24];
// The n-th aircraft called up in the flight, as crossing() gives a regular one (its start in seconds after the call).
export function sighting(seed, n, kind) {
  const r = (j) => draw(seed ^ 0x5EE4, n, j);
  if (kind === 'opposite') {
    const approach = between(SIGHTING_APPROACH, r(2));
    return { kind, aboveFt: 1000, approach, seconds: approach + LINGER_SECONDS, start: 0, from: between(SIGHTING_FROM, r(5)), lean: -between(SIGHTING_LEAN_DEG, r(3)), side: -between(SIGHTING_SIDE_PX, r(4)) };
  }
  const c = { kind: r(0) < 0.5 ? 'right' : 'left', ...sideHeight(r) };
  c.seconds = between(c.kind === 'left' ? SIGHTING_FROM_RIGHT_SECONDS : SIGHTING_SECONDS, r(4));
  c.start = c.kind === 'left' ? 0 : between(SIGHTING_WAIT, r(6));
  return c;
}
// Those in the sky at the systems' time t, of the ones called ([{ kind, n, at }], state.sightings): [{ ...sighting, n, u }].
export function sightingsAt(seed, called, t) {
  const out = [];
  for (const { kind, n, at } of called ?? []) {
    if (kind === 'soon') continue;
    const c = sighting(seed, n, kind);
    const u = (t - at - c.start) / c.seconds;
    if (u >= 0 && u < 1) out.push({ ...c, n, u });
  }
  return out;
}
// One more called up at t: the list with it, without those already gone.
// One more at `at`: the list with it, without those long gone (a regular one held back by them has gone too). 'soon': a
// scene that will point at one has begun (its controller speaks first): nothing is drawn, but from then on no regular
// one comes in (heldBack). The next call takes its place, from: when it was said.
const KEPT_S = SIGHTING_SECONDS[1] + SIGHTING_WAIT[1] + CROSSING_SECONDS[1];
export const SIGHTING_CALLS = Object.freeze(['soon', ...Object.keys(SIGHTING_LEAD)]);
export function callSighting(called, kind, n, at) {
  const soon = called.find((c) => c.kind === 'soon');
  return [...called.filter((c) => c !== soon && at - c.at < KEPT_S), { kind, n, at, ...(soon ? { from: soon.from ?? soon.at } : {}) }];
}
// --- Only one at a time ---------------------------------------------------------------------------------------
// When the crew say they see an aircraft, there is one in the sky, not two. A scene that points at one never starts
// while another is in the sky or about to be (skyTaken; src/runner.js plays another of the pool's scenes first), and a
// regular one that would come in from then on, until the called one has gone, does not come at all (heldBack).
const NEARLY_S = 3; // the two clocks (the cruise's seconds, the systems') may be a little apart
const goneAt = (seed, { kind, n, at }) => { const s = sighting(seed, n, kind); return at + s.start + s.seconds; };
// c: a regular one as crossingAt gives it; t: the systems' time.
export function heldBack(seed, called, t, c) {
  const start = t - c.u * c.seconds;
  return (called ?? []).some((x) => start >= (x.from ?? x.at) - NEARLY_S / 2 && (x.kind === 'soon' || start < goneAt(seed, x)));
}
// cruiseT: the seconds of cruise; t: the systems' time. (Its kind hangs on how dark it was as it came: either will do.)
export function skyTaken(seed, cruiseT, called, t) {
  if ((called ?? []).some((x) => x.kind === 'soon' || t < goneAt(seed, x))) return true;
  return [0, 1].some((night) => [cruiseT, cruiseT + NEARLY_S].some((s) => {
    const c = crossingAt(seed, s, Infinity, night);
    return c && !heldBack(seed, called, t + s - cruiseT, c);
  }));
}

const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
// How much of it shows (0 to 1): fading in behind the frame (or out of the haze, far ahead) and out
// beyond the far frame (or, the opposite kind, its trail once it has gone overhead).
export function trafficAmount(c) {
  if (!c) return 0;
  if (c.kind === 'opposite') {
    const a = c.approach / c.seconds;
    return smooth(c.u / (0.18 * a)) * (1 - smooth((c.u - a) / (1 - a)));
  }
  return smooth(c.u / 0.1) * (1 - smooth((c.u - 0.86) / 0.14));
}

// Where it is drawn at u: { x, y, angle (deg), mirror, scale, trail: four [x0, y0, x1, y1], art, plane }.
// plane: how much of the plane shows (0 to 1, times trafficAmount), its trail staying.
// art: 'side' (the plane seen side on, nose to +x), 'below' (seen from below) or 'front' (coming at us, windscreen-art.js).
export function trafficPose(c, u = c.u) {
  if (c.kind === 'opposite') {
    // Straight towards us from the vanishing point (a little off the nose), leaning off to one side;
    // its height above the vanishing point goes as 1 / its distance, which falls steadily (d: 1 at
    // first sight, or its own `from`, `last` as it leaves the top).
    const th = (c.lean * Math.PI) / 180;
    const [sx, sy] = [Math.sin(th), -Math.cos(th)];
    const exitR = (HORIZON - OPPOSITE_EXIT_Y) / Math.cos(th);
    const last = OPPOSITE_START_PX / exitR;
    const v = Math.min(1, u / (c.approach / c.seconds));
    const from = c.from ?? 1;
    const d = from - (from - last) * v;
    const at = (dist) => { const r = OPPOSITE_START_PX / dist; return [CX + c.side + r * sx, HORIZON + r * sy]; };
    const [x, y] = at(d);
    const trail = [];
    for (let i = 0; i < SEGMENTS; i++) trail.push([...at(d + OPP_GAP + i * OPP_SEGMENT), ...at(d + OPP_GAP + (i + 1) * OPP_SEGMENT)]);
    // (It grows as it comes, the nearer one, 1,000 ft above, more.)
    const grow = c.aboveFt <= 1000 ? 0.75 : 0.65;
    // (Seconds until it reaches the world's top, y = 0: the plane gone by then.)
    const topV = (from - (OPPOSITE_START_PX * Math.cos(th)) / HORIZON) / (from - last);
    const plane = smooth(((topV - v) * c.approach) / PLANE_FADE_S);
    // One the crew point at is seen as it is: level and head-on, its wings flat across, more of its underside (deep: how
    // much of its length shows) the higher it stands over us. slant: which way that length runs on the glass.
    if (c.from !== undefined) return { x, y, angle: 0, mirror: false, scale: 0.5 * (1 / d) ** 0.7, trail, art: 'front', plane, deep: Math.sin((HORIZON - y) / PITCH_PX / 57.3), slant: [sx, sy] };
    return { x, y, angle: (Math.atan2(sy, sx) * 180) / Math.PI, mirror: false, scale: 0.35 * (1 / d) ** grow, trail, art: 'below', plane };
  }
  const dir = c.kind === 'right' ? 1 : -1;
  const span = CROSS_TO_X - CROSS_FROM_X;
  const from = dir > 0 ? CROSS_FROM_X : CROSS_TO_X;
  const at = (v) => [from + dir * span * v, HORIZON - c.height - c.rise * v];
  const [x, y] = at(u);
  const gap = SIDE_GAP_PX / span;
  const seg = SIDE_SEGMENT_PX / span;
  const trail = [];
  for (let i = 0; i < SEGMENTS; i++) trail.push([...at(u - gap - i * seg), ...at(u - gap - (i + 1) * seg)]);
  const slope = (Math.atan2(-c.rise, span) * 180) / Math.PI;
  return { x, y, angle: dir * slope, mirror: dir < 0, scale: 1.25, trail, art: 'side', plane: 1 };
}
