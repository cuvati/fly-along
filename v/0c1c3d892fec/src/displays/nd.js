// The ND (navigation display), the moving map in ARC mode, track up: the aircraft fixed near the
// bottom, the compass rose on the 80 NM arc, the flight plan as a green line through its waypoints,
// the airports along the way in magenta, the top-of-descent symbol, the destination runway (a
// white runway symbol at its threshold, along its course), and in the top corners the ground
// speed, true airspeed, and the next waypoint with its distance and time.
// ndParams() is pure: every point and string the display shows. createNd() draws it.
import { WIDTH, HEIGHT, COLORS, FONT, svgBuilder, attrCache } from './pfd.js';
import { positionAt, tas, distanceNm } from '../route.js';
import { arrivalOf } from '../airports.js';
import { createScreenHeading } from '../screen-heading.js';

// Geometry in the 400 x 300 box: the aircraft at (200, 255), the 80 NM arc 210 px above it.
export const ND = { cx: 200, cy: 255, radius: 210, range: 80 };
// On the arrival the range comes down with the distance to go, as the crew turns the range knob:
// 40 NM from 60 NM out, 20 from 25 NM, 10 from 10 NM, so the approach and the runway can be read.
export function ndRange(toGo, arrival) {
  if (!arrival) return ND.range;
  return toGo > 60 ? 80 : toGo > 25 ? 40 : toGo > 10 ? 20 : 10;
}
// The landing runway (its length from the arrival kit, metres): drawn to scale, but never shorter
// than 16 px.
const RUNWAY_MIN_PX = 16;
const TOD_GONE_NM = 3; // the T/D symbol goes once the aircraft is this far past it
const AIRPORT_AT_RUNWAY_NM = 3; // the destination's airport symbol gives way to its runway symbol

// Points with no symbol of their own on the map: the airports are drawn apart, the present
// position (a direct-to's start) and the vector's points (where the controller's heading starts,
// the turn onto it, where it meets the localiser) are only corners of the line, and the runway has
// its own symbol.
// The vector's corners (src/route.js): the plan's vector point, the turn's arc and the intercept.
const CORNER = new Set(['vector', 'arc', 'intercept']);
const NO_SYMBOL = new Set(['airport', 'ppos', 'runway', ...CORNER]);
// The labels: a waypoint's, an airport's and the T/D's to the right and above the symbol, the
// runway's to the left and below its threshold. A label that would sit on the aircraft symbol (the
// box round it below) or on a label already written moves to the symbol's other corners in turn,
// and is left out while none is free (the symbol stays), so nothing is written over the aircraft
// and no two names run into each other. None reaches the compass's numbers either (inReach), nor so
// the arc that cuts the map: a point that far out is a symbol only, named as it comes in; the runway,
// always named once it is on the map, has its name wait inside the numbers (labelAt). Placed in
// turn: the runway's (the destination), the next waypoint's, then the others, the nearest first, so of
// two that run into each other the farther one goes. Once placed they stay (createLabels).
// Each place: the offset of the label's baseline from the symbol, and which end it is anchored by.
export const LABEL_PLACES = [
  { dx: 11, dy: -7, anchor: 'start' }, { dx: 11, dy: 21, anchor: 'start' },
  { dx: -11, dy: -7, anchor: 'end' }, { dx: -11, dy: 21, anchor: 'end' },
];
export const RUNWAY_LABEL_PLACES = [
  { dx: -9, dy: 16, anchor: 'end' }, { dx: 9, dy: 16, anchor: 'start' },
  { dx: -9, dy: -6, anchor: 'end' }, { dx: 9, dy: -6, anchor: 'start' },
];
export const LABEL = LABEL_PLACES[0];
export const RUNWAY_LABEL = RUNWAY_LABEL_PLACES[0];
const CHAR_PX = 11.5; // about a character's width at 19 px
const LABEL_PX = 15; // a label's height above its baseline
const AIRCRAFT_BOX = { left: ND.cx - 22, right: ND.cx + 22, top: ND.cy - 12, bottom: ND.cy + 25 }; // round the aircraft symbol
// How far from the aircraft a label's corner may reach (px), in the corner's own direction: inside the compass's numbers
// (drawRose: centred at most 26 px in from the arc, at most 24 px wide and 16 high).
const NUMBER = { in: 26, across: 12, up: 8 };
const inReach = (b) => [b.left, b.right].every((x) => [b.top, b.bottom].every((y) => {
  const d = Math.hypot(x - ND.cx, y - ND.cy);
  return d * (d + NUMBER.in - ND.radius + 1) <= -NUMBER.across * Math.abs(x - ND.cx) - NUMBER.up * Math.abs(y - ND.cy);
}));
// The box a label written at (x, y) takes (its baseline; anchored at its start or its end).
export function labelBox(x, y, text, anchor) {
  const w = CHAR_PX * String(text).length;
  const left = anchor === 'end' ? x - w : x;
  return { left, right: left + w, top: y - LABEL_PX, bottom: y + 3 };
}
export const boxesOverlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
// Whether a label written at (x, y) stays off the aircraft.
export const labelClear = (x, y, text, anchor) => !boxesOverlap(labelBox(x, y, text, anchor), AIRCRAFT_BOX);
// The half range's number on the dashed arc (buildRose): no name over it either, but the
// runway's, which it makes way for (halfShown).
const HALF_RANGE_AT = [ND.cx - (ND.radius / 2) * Math.sin((62 * Math.PI) / 180) - 6, ND.cy - (ND.radius / 2) * Math.cos((62 * Math.PI) / 180) + 2];
const HALF_RANGE_BOX = labelBox(...HALF_RANGE_AT, '40', 'end');
// The labels, remembered from frame to frame (createNd keeps one of these; a fresh one places them as if for the first
// time), so a name does not hop about while the map turns and closes in under it. On each frame, in the items' order:
// - a name keeps its place as long as that is still free and in reach;
// - the next waypoint is the one the crew reads: without a place, it takes any that is free, the one that stays free the
//   longest, off the others' names if it can, else over them (they make way); a hidden one waits SETTLE_S at most;
// - another without a place takes one that is clear by CLEAR_PX and, as things move now, stays clear for a while
//   (LOOKS_S), or waits: a name written for a few seconds is a blink. Once behind us its name does not come back;
// - of the places, one off the route's line if there is one; a name on the line moves off it when it can, once a range
//   (not the runway's, nor just before the runway's name comes in: it might have to move back);
// - nothing changes within SETTLE_S of its last change: a name may touch another for a few seconds rather than blink.
// The range turned to another (or a jump) redraws the whole map: every name is placed afresh.
export const SETTLE_S = 10;
const CLEAR_PX = 4;
const LOOKS_S = [0, 8, 16, 30, 45, 60]; // when a new place has to be clear, seconds from now
const SOON = 1.6; // the runway this many ranges off: the others leave room for its name, about to come in
const LINE_PX = 3; // a name this near the route's line is on it
const JUMP_PX = 25; // a symbol moved further than this between two frames: a jump
const STILL = [0, 0];
const moved = (b, v, s, m = 0) => ({ left: b.left + v[0] * s - m, right: b.right + v[0] * s + m, top: b.top + v[1] * s - m, bottom: b.bottom + v[1] * s + m });
// The label of an item at one of its places. The runway's (`hold`) is drawn in towards the aircraft by just as much as
// keeps it in reach, so it comes in along the compass's numbers and settles by its symbol without a hop.
function labelAt(it, q, hold) {
  const box = (k) => moved(labelBox(it.x + q.dx, it.y + q.dy, it.name, q.anchor), [ND.cx - it.x, ND.cy - it.y], k);
  if (!hold || inReach(box(0))) return { q, label: q, box: box(0), by: 0 };
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 12; i++) { const k = (lo + hi) / 2; if (inReach(box(k))) hi = k; else lo = k; }
  return { q, label: { ...q, dx: q.dx + (ND.cx - it.x) * hi, dy: q.dy + (ND.cy - it.y) * hi }, box: box(hi), by: hi * Math.hypot(ND.cx - it.x, ND.cy - it.y) };
}
export function createLabels() {
  let range = null;
  let names = new Map(); // name: { q (its place; null: hidden; undefined: new), since (s, its last change), x, y, v (px/s), eased (moved off the line) }
  return {
    // items: [{ it: { x, y, name, dist, next }, places, hold, soon }]. hold: its name held in reach (the runway's); soon: about to be. line: the route's points. dt: seconds since the last frame.
    // Gives each its label's place (`label`: { dx, dy, anchor }, or null when none is free) and `labelled`. Items off
    // the map (beyond the range, a little past the arc) take no room and are forgotten.
    place(items, mapRange, line, dt = 0) {
      const on = items.filter(({ it }) => it && it.dist <= mapRange * 1.125);
      const coming = items.filter(({ it, soon }) => it && soon && it.dist > mapRange * 1.125);
      const jumped = mapRange !== range || on.some(({ it }) => names.has(it.name) && Math.hypot(it.x - names.get(it.name).x, it.y - names.get(it.name).y) > JUMP_PX);
      const zoom = jumped && range ? range / mapRange : 1;
      range = mapRange;
      const kept = new Map();
      for (const { it } of [...on, ...coming]) {
        const was = names.get(it.name);
        const n = was && !jumped ? was : { q: undefined, since: Infinity, x: it.x, y: it.y, v: was ? was.v.map((q) => q * zoom) : STILL };
        if (dt > 0 && was && !jumped) {
          const w = Math.min(1, dt / 0.5);
          n.v = [n.v[0] + ((it.x - n.x) / dt - n.v[0]) * w, n.v[1] + ((it.y - n.y) / dt - n.v[1]) * w];
          n.since += dt;
        }
        [n.x, n.y] = [it.x, it.y];
        kept.set(it.name, n);
      }
      names = kept;
      const taken = [];
      // How a label moves: with its symbol, or, held in, along the compass's numbers.
      const speed = (it, n, l) => {
        if (!l.by) return n.v;
        const d = Math.hypot(ND.cx - it.x, ND.cy - it.y);
        const u = [(ND.cx - it.x) / d, (ND.cy - it.y) / d];
        const in_ = n.v[0] * u[0] + n.v[1] * u[1];
        return [n.v[0] - in_ * u[0], n.v[1] - in_ * u[1]];
      };
      // The names about to come in, and (`claims`) the places the names not yet written this frame still have.
      const ahead = coming.map(({ it, places }) => { const l = labelAt(it, places[0], true); return { box: l.box, v: speed(it, names.get(it.name), l) }; });
      const claims = (item) => on.filter((o) => o !== item && !o.hold && names.get(o.it.name).q && !o.done)
        .map((o) => ({ box: labelAt(o.it, names.get(o.it.name).q, false).box, v: names.get(o.it.name).v }));
      // Whether a label is free s seconds from now, by m px: in reach, off the aircraft and the names written (and `also`).
      const free = (l, v, hold, m, s, also = []) => {
        const b = moved(l.box, v, s, m);
        const hit = (t) => boxesOverlap(b, moved(t.box, t.v, s));
        return (hold || inReach(b)) && !boxesOverlap(b, AIRCRAFT_BOX) && (hold || !boxesOverlap(b, HALF_RANGE_BOX))
          && !taken.some(hit) && !also.some(hit) && !(s > 0 && !hold && ahead.some(hit));
      };
      const put = (item, n, l) => {
        const { it } = item;
        const q = l?.q ?? null;
        if (n.q !== undefined && q !== n.q) n.since = 0;
        if (q || n.q !== undefined) n.q = q; // (never written yet: still new)
        it.label = l?.label ?? null;
        it.labelled = Boolean(l);
        item.done = true;
        if (l) taken.push({ box: l.box, v: speed(it, n, l) });
      };
      // Of an item's places that are clear by m px and stay so (or, `any`, of those free now), the one that stays free
      // the longest, drawn in the least. Off the route's line, even for less long, if one is.
      const best = ({ it, places, hold }, n, any, also) => {
        const m = it.next || hold ? 0 : CLEAR_PX;
        const all = places.map((q) => labelAt(it, q, hold)).map((l) => {
          const v = speed(it, n, l);
          const until = (px) => { const i = LOOKS_S.findIndex((s) => !free(l, v, hold, px, s, also)); return i < 0 ? LOOKS_S.length : i; };
          return { l, last: until(0), stays: any || until(m) === LOOKS_S.length, off: !onLine(l.box, line) };
        }).filter((c) => c.last && c.stays);
        const among = all.some((c) => c.off && c.last > 1) ? all.filter((c) => c.off) : all;
        const most = Math.max(...among.map((c) => c.last));
        return among.filter((c) => c.last === most).sort((a, b) => Math.round((a.l.by - b.l.by) / 10))[0]?.l ?? null;
      };
      const keep = (item, n) => {
        const l = n.q && labelAt(item.it, n.q, item.hold);
        if (!l || (n.since >= SETTLE_S && !free(l, n.v, item.hold, 0, 0))) return null;
        if (item.hold || n.since < SETTLE_S || n.eased || ahead.length || !onLine(l.box, line)) return l;
        const better = best(item, n, false, claims(item));
        if (!better || onLine(better.box, line)) return l;
        n.eased = true;
        return better;
      };
      const choose = (item, n) => {
        const { it, hold } = item;
        if (n.q === null && (n.since < SETTLE_S || (it.y > ND.cy && !it.next && !hold))) return null;
        if (it.next) return best(item, n, true, claims(item)) ?? best(item, n, true);
        return best(item, n, hold || !dt);
      };
      // The runway's first, whatever the others hold, and the next waypoint's; then those that keep their places, then the
      // others.
      const open = [];
      for (const item of on) {
        const n = names.get(item.it.name);
        const l = keep(item, n);
        if (l || item.hold || item.it.next) put(item, n, l ?? choose(item, n));
        else open.push(item);
      }
      for (const item of open) put(item, names.get(item.it.name), choose(item, names.get(item.it.name)));
    },
  };
}
// Whether a box lies on the line through the points ([{ x, y }]).
function onLine(box, line) {
  const b = moved(box, STILL, 0, LINE_PX);
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    let [t0, t1] = [0, 1];
    for (const [a, d, lo, hi] of [[p.x, q.x - p.x, b.left, b.right], [p.y, q.y - p.y, b.top, b.bottom]]) {
      if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) t1 = -1; continue; }
      const [u, v] = [(lo - a) / d, (hi - a) / d];
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    if (t0 <= t1) return true;
  }
  return false;
}

const rad = (d) => (d * Math.PI) / 180;
const wrap360 = (d) => ((d % 360) + 360) % 360;
const pad3 = (d) => String(Math.round(wrap360(d)) % 360).padStart(3, '0');

// Where a point sits on the map, seen from the aircraft. A flat earth around the aircraft is
// plenty at 80 NM: east-west miles shrink with the cosine of the latitude. Then turn the picture
// so the track points up, and scale to pixels.
export function project(origin, track, point, range = ND.range) {
  const pxPerNm = ND.radius / range;
  const east = (point.lon - origin.lon) * 60 * Math.cos(rad(origin.lat));
  const north = (point.lat - origin.lat) * 60;
  const t = rad(track);
  const right = east * Math.cos(t) - north * Math.sin(t);
  const ahead = east * Math.sin(t) + north * Math.cos(t);
  const dist = Math.hypot(east, north);
  return { x: ND.cx + right * pxPerNm, y: ND.cy - ahead * pxPerNm, dist, inside: dist <= range };
}

// The bearing to a point as the map draws it: the direction of its symbol and of the green line to
// it. (The legs are straight in latitude and longitude, src/route.js positionAt, so over a long
// northern leg the great circle's bearing would read up to 8° beside the track flown.)
export function mapBearing(from, to) {
  return wrap360((Math.atan2((to.lon - from.lon) * Math.cos(rad(from.lat)), to.lat - from.lat) * 180) / Math.PI);
}

// "14:32" in UTC, to the nearest minute.
const utcText = (ms) => new Date(Math.round(ms / 60000) * 60000).toISOString().slice(11, 16);

// flight: { airports, todToGo }; route: from buildRoute, used when the state has none (the state's
// own route wins: a direct-to replaces it). opts: { now (a clock, ms), track (the
// track to draw, eased by the display while turning; the systems' track if not given) }.
// The aircraft where the systems have it (src/systems.js: on its path in the air, down the runway
// and along the taxi in after the landing), on the plan's leg they say; a state without them (an
// older caller) on the plan by the distance flown.
// On the climb's vector the ND draws its own plan (src/systems.js followClimbVector: s.free.plan,
// the route and the leg the aircraft is on), not the route the aircraft left.
export function ndParams(s, flight, planned, opts = {}) {
  const vector = s.free?.plan ?? null;
  const route = vector?.route ?? s.route ?? planned;
  const now = opts.now ?? Date.now;
  const plan = positionAt(route, s.flown);
  const placed = s.route && Number.isFinite(s.lat) && Number.isFinite(s.lon) && Number.isInteger(s.leg);
  const pos = placed ? { ...plan, leg: vector?.leg ?? s.leg } : plan;
  const end = route.points.at(-1);
  const rwy = end?.kind === 'runway' ? end : null;
  const rwyCourse = rwy ? rwy.trueCourse ?? rwy.course : 0;
  const here = placed ? { lat: s.lat, lon: s.lon } : { lat: plan.lat, lon: plan.lon };
  const track = wrap360(opts.track ?? s.heading ?? s.track);
  const range = ndRange(s.toGo, Boolean(rwy));
  const at = (p) => ({ name: p.name, ...project(here, track, p, range) });

  // The flight plan from the start of the current leg (the FROM waypoint) to the destination.
  const ahead = route.points.slice(pos.leg);
  // The next waypoint the crew reads: the leg's end, or past the vector's corners the fix after
  // them, its distance along the line.
  let nextIndex = pos.leg + 1;
  while (CORNER.has(route.points[nextIndex]?.kind) && nextIndex < route.points.length - 1) nextIndex += 1;
  const nextPoint = route.points[nextIndex];
  // (Off the route, on a heading or in the hold, straight to it.)
  const nextDist = placed && s.free ? distanceNm(here, nextPoint) : pos.nextDist + route.legs.slice(pos.leg + 1, nextIndex).reduce((sum, l) => sum + l.length, 0);
  const waypoints = ahead.filter((p) => !NO_SYMBOL.has(p.kind)).map((p) => ({ ...at(p), next: p.name === nextPoint.name }));
  // The runway: at its threshold, turned to its course on the map (relative to the track up).
  const runway = rwy ? {
    ...at(rwy), angle: wrap360(rwyCourse - track), next: rwy.name === nextPoint.name,
    length: Math.max(RUNWAY_MIN_PX, ((arrivalOf(s).length / 1852) * ND.radius) / range),
  } : null;
  // Airports: the route's own (departure, destination) and the ones along the way, once each;
  // not the destination airport once its runway is drawn.
  const seen = new Set();
  const airports = [...route.points.filter((p) => p.kind === 'airport'), ...(flight.airports ?? [])]
    .filter((p) => !seen.has(p.name) && seen.add(p.name))
    .filter((p) => !rwy || distanceNm(p, rwy) > AIRPORT_AT_RUNWAY_NM)
    .map(at);

  // Top of descent: where the distance to go reaches todToGo.
  // (Along the route the aircraft keeps, on the climb's vector too: s.flown is its.)
  const flown = s.route ?? planned;
  const todAt = flown.length - (flight.todToGo ?? 0);
  const tod = flight.todToGo && s.flown <= todAt + TOD_GONE_NM ? { ...project(here, track, positionAt(flown, todAt), range), name: 'T/D' } : null;
  const point = (it) => ({ it, places: LABEL_PLACES });
  // (The runway's name is held in once its symbol is on the map; close in, the range turned down, from a little before that.)
  const held = Boolean(runway) && (runway.inside || (range <= 20 && runway.dist <= range * 1.125));
  const line = ahead.map((p) => project(here, track, p, range));
  (opts.labels ?? createLabels()).place([
    { it: runway, places: RUNWAY_LABEL_PLACES, hold: held, soon: Boolean(runway) && !held && range <= 20 && runway.dist <= range * SOON },
    ...waypoints.filter((w) => w.next).map(point),
    ...[...waypoints.filter((w) => !w.next), ...(tod ? [tod] : []), ...airports].sort((a, b) => a.dist - b.dist).map(point),
  ], range, line, opts.dt);

  // No wind in this flight: the ground speed is the true airspeed.
  const gs = tas(s.speed, s.altitude);
  // At (or past) the last point, its bearing is the leg's own track.
  const nextBearing = nextDist < 0.01 ? pos.track : mapBearing(here, nextPoint);
  return {
    dark: !s.powered,
    aircraft: here,
    track,
    trackText: pad3(track),
    range,
    route: line,
    halfShown: !(runway?.label && boxesOverlap(labelBox(runway.x + runway.label.dx, runway.y + runway.label.dy, runway.name, runway.label.anchor), moved(HALF_RANGE_BOX, STILL, 0, 3))),
    waypoints,
    airports,
    tod,
    runway,
    corners: {
      gs: String(Math.round(gs)),
      tas: String(Math.round(gs)),
      next: nextPoint.name,
      bearing: `${pad3(nextBearing)}°`,
      dist: nextDist < 20 ? nextDist.toFixed(1) : String(Math.round(nextDist)),
      eta: gs >= 30 ? utcText(now() + (nextDist / gs) * 3600000) : '--:--',
    },
  };
}

// --- Browser drawing -------------------------------------------------------

const R = (x) => Math.round(x * 10) / 10;
const ROSE_SPAN = 76; // degrees either side of the track: the arc runs off the screen's sides beyond
const polar = (r, deg) => [ND.cx + r * Math.sin(rad(deg)), ND.cy - r * Math.cos(rad(deg))];
function arc(r, from, to) {
  const [ax, ay] = polar(r, from);
  const [bx, by] = polar(r, to);
  return `M${R(ax)} ${R(ay)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${R(bx)} ${R(by)}`;
}

// Symbols, drawn around (0, 0) and moved with a translate.
const STAR = 'M0 -8L2.2 -2.2L8 0L2.2 2.2L0 8L-2.2 2.2L-8 0L-2.2 -2.2Z'; // a waypoint
const AIRPORT = 'M0 -10V-4M0 4V10M-10 0H-4M4 0H10M-4 0A4 4 0 1 0 4 0A4 4 0 1 0 -4 0'; // a ring with four spokes
const TOD = 'M-16 -8H-2L10 4M10 4H3M10 4V-3'; // level, then down: the top-of-descent arrow
// The runway: two long sides from the threshold (0, 0) up the runway, drawn pointing up and turned
// to the runway's course; `length` px long.
const runwayPath = (length) => `M-2.5 0V${-R(length)}M2.5 0V${-R(length)}M-2.5 0H2.5M-2.5 ${-R(length)}H2.5`;

function symbolPool(add, parent, n, path, color, size) {
  return Array.from({ length: n }, () => {
    const g = add(parent, 'g', { display: 'none' });
    const mark = add(g, 'path', { d: path, fill: 'none', stroke: color, 'stroke-width': 1.8 });
    const label = add(g, 'text', { x: LABEL.dx, y: LABEL.dy, fill: color, 'font-size': size }, '');
    return { g, mark, label };
  });
}

function buildRose(add, svg) {
  add(svg, 'path', { d: arc(ND.radius, -ROSE_SPAN, ROSE_SPAN), stroke: COLORS.white, 'stroke-width': 1.8, fill: 'none' });
  // The 40 NM arc, dashed, with its range in cyan.
  add(svg, 'path', { d: arc(ND.radius / 2, -90, 90), stroke: COLORS.white, 'stroke-width': 1.2, 'stroke-dasharray': '6 6', fill: 'none' });
  const half = add(svg, 'text', { x: R(HALF_RANGE_AT[0]), y: R(HALF_RANGE_AT[1]), 'text-anchor': 'end', fill: COLORS.cyan, 'font-size': 19 }, String(ND.range / 2));
  const ticks = add(svg, 'path', { stroke: COLORS.white, 'stroke-width': 1.8, fill: 'none' });
  const labels = Array.from({ length: 17 }, () => add(svg, 'text', { 'text-anchor': 'middle', fill: COLORS.white }, ''));
  // The lubber line (the track, fixed at the top) and the track in a box above it.
  add(svg, 'path', { d: `M${ND.cx} ${ND.cy - ND.radius - 12}V${ND.cy - ND.radius + 16}`, stroke: COLORS.yellow, 'stroke-width': 3 });
  add(svg, 'rect', { x: ND.cx - 28, y: 4, width: 56, height: 26, fill: '#000', stroke: COLORS.white, 'stroke-width': 1.4 });
  const track = add(svg, 'text', { x: ND.cx, y: 25, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 21 }, '');
  return { ticks, labels, track, half };
}

function buildCorners(add, svg) {
  // Top left: GS and TAS.
  const speeds = add(svg, 'text', { x: 4, y: 22, 'font-size': 21 });
  add(speeds, 'tspan', { fill: COLORS.white, 'font-size': 17 }, 'GS');
  const gs = add(speeds, 'tspan', { fill: COLORS.green, dx: 5 }, '');
  add(speeds, 'tspan', { fill: COLORS.white, 'font-size': 17, dx: 9 }, 'TAS');
  const tasNode = add(speeds, 'tspan', { fill: COLORS.green, dx: 5 }, '');
  // Top right: the next waypoint and its bearing, the distance, the time over it (UTC).
  const line1 = add(svg, 'text', { x: 396, y: 22, 'text-anchor': 'end', 'font-size': 21 });
  const next = add(line1, 'tspan', { fill: COLORS.white }, '');
  const brg = add(line1, 'tspan', { fill: COLORS.green, dx: 8 }, '');
  const line2 = add(svg, 'text', { x: 396, y: 46, 'text-anchor': 'end', 'font-size': 21 });
  const dist = add(line2, 'tspan', { fill: COLORS.green }, '');
  add(line2, 'tspan', { fill: COLORS.cyan, 'font-size': 17, dx: 5 }, 'NM');
  const eta = add(svg, 'text', { x: 396, y: 70, 'text-anchor': 'end', fill: COLORS.green, 'font-size': 21 }, '');
  return { gs, tas: tasNode, next, brg, dist, eta };
}

// The aircraft symbol, fixed: fuselage, wings and tail in yellow.
function buildAircraft(add, svg) {
  const { cx, cy } = ND;
  add(svg, 'path', {
    d: `M${cx} ${cy - 9}V${cy + 22}M${cx - 18} ${cy}H${cx + 18}M${cx - 7} ${cy + 17}H${cx + 7}`,
    stroke: COLORS.yellow, 'stroke-width': 3.2, 'stroke-linecap': 'round', fill: 'none',
  });
}

export function createNd(container) {
  const doc = container.ownerDocument;
  const add = svgBuilder(doc);
  const svg = add(null, 'svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'glass', role: 'img', 'aria-label': 'Navigation display',
    'font-family': FONT, 'text-rendering': 'geometricPrecision',
  });
  add(svg, 'rect', { width: WIDTH, height: HEIGHT, fill: '#000' });
  const root = add(svg, 'g');
  // The map shows only inside the 80 NM circle.
  const clip = add(add(root, 'defs'), 'clipPath', { id: 'nd-map-clip' });
  add(clip, 'circle', { cx: ND.cx, cy: ND.cy, r: ND.radius });
  const map = add(root, 'g', { 'clip-path': 'url(#nd-map-clip)' });
  const line = add(map, 'polyline', { fill: 'none', stroke: COLORS.green, 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
  const airports = symbolPool(add, map, 8, AIRPORT, COLORS.magenta, 19);
  const waypoints = symbolPool(add, map, 10, STAR, COLORS.green, 19);
  const [tod] = symbolPool(add, map, 1, TOD, COLORS.white, 19);
  tod.label.textContent = 'T/D';
  const runway = add(map, 'g', { display: 'none' });
  const runwayMark = add(runway, 'path', { fill: 'none', stroke: COLORS.white, 'stroke-width': 1.8 });
  // The label to the left and below: the waypoints' labels are to the right and above.
  const runwayLabel = add(runway, 'text', { x: RUNWAY_LABEL.dx, y: RUNWAY_LABEL.dy, 'text-anchor': 'end', fill: COLORS.white, 'font-size': 19 }, '');
  const rose = buildRose(add, root);
  const corners = buildCorners(add, root);
  buildAircraft(add, root);
  container.replaceChildren(svg);
  const set = attrCache();

  const screenHeading = createScreenHeading();
  const labels = createLabels();

  // view: { flight, route, dt (seconds since the last frame), track (the screens' heading, shared
  // with the PFD and the windscreen: src/screen-heading.js; followed here if not given), now (a
  // clock, for tests) }.
  function update(state, view = {}) {
    const route = state.route ?? view.route;
    const track = view.track ?? screenHeading.step(state, view.dt).heading;
    const p = ndParams(state, view.flight ?? {}, route, { track, now: view.now, labels, dt: view.dt });
    set(root, 'display', p.dark ? 'none' : 'inline');
    if (p.dark) return p;

    drawRose(rose, p.track, set);
    set(rose.track, '#text', p.trackText);
    set(line, 'points', p.route.map((q) => `${R(q.x)},${R(q.y)}`).join(' '));
    set(rose.half, '#text', p.halfShown ? String(p.range / 2) : ''); // the dashed arc's range: half the outer one
    place(waypoints, p.waypoints, set, p.range, (w, node) => {
      const color = w.next ? COLORS.white : COLORS.green;
      set(node.mark, 'stroke', color);
      set(node.label, 'fill', color);
    });
    place(airports, p.airports, set, p.range);
    place([tod], p.tod ? [p.tod] : [], set, p.range);
    const rw = p.runway;
    const rwShown = rw && rw.dist <= p.range * 1.125;
    set(runway, 'display', rwShown ? 'inline' : 'none');
    if (rwShown) {
      set(runway, 'transform', `translate(${R(rw.x)} ${R(rw.y)})`);
      set(runwayMark, 'transform', `rotate(${R(rw.angle)})`);
      set(runwayMark, 'd', runwayPath(rw.length));
      setLabel(runwayLabel, rw, set, RUNWAY_LABEL);
    }

    const c = p.corners;
    set(corners.gs, '#text', c.gs);
    set(corners.tas, '#text', c.tas);
    set(corners.next, '#text', c.next);
    set(corners.brg, '#text', c.bearing);
    set(corners.dist, '#text', c.dist);
    set(corners.eta, '#text', c.eta);
    set(svg, 'aria-label', `Navigation display: track ${p.trackText}, next ${c.next} ${c.dist} NM at ${c.eta} UTC, GS ${c.gs}`);
    return p;
  }
  return { update, svg };
}

// A symbol's label: its name at its place (declutter), or nothing when it has none.
function setLabel(node, it, set, first = LABEL) {
  const q = it.label === undefined ? first : it.label;
  set(node, '#text', q ? it.name : '');
  if (!q) return;
  set(node, 'x', R(q.dx));
  set(node, 'y', R(q.dy));
  set(node, 'text-anchor', q.anchor);
}

// Moves a pool of symbols onto the projected points (those within range); hides the rest.
function place(pool, items, set, range, style) {
  const shown = items.filter((it) => it.dist <= range * 1.125); // a little beyond the arc: the symbols go off the edge
  pool.forEach((node, i) => {
    const it = shown[i];
    set(node.g, 'display', it ? 'inline' : 'none');
    if (!it) return;
    set(node.g, 'transform', `translate(${R(it.x)} ${R(it.y)})`);
    setLabel(node.label, it, set);
    style?.(it, node);
  });
}

// The compass rose turns under the fixed lubber line: ticks every 5°, longer every 10°,
// the heading in tens of degrees every 10° (larger every 30°).
function drawRose(n, track, set) {
  let d = '';
  const labels = [];
  for (let deg = Math.ceil((track - ROSE_SPAN) / 5) * 5; deg <= track + ROSE_SPAN; deg += 5) {
    const rel = deg - track;
    const long = deg % 10 === 0;
    const [x0, y0] = polar(ND.radius, rel);
    const [x1, y1] = polar(ND.radius - (long ? 11 : 6), rel);
    d += `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`;
    if (long) {
      const big = deg % 30 === 0;
      const [lx, ly] = polar(ND.radius - (big ? 26 : 24), rel);
      labels.push([String(wrap360(deg) / 10), lx, ly + (big ? 8 : 7), big ? 22 : 19]);
    }
  }
  set(n.ticks, 'd', d);
  n.labels.forEach((node, i) => {
    const l = labels[i];
    set(node, 'display', l ? 'inline' : 'none');
    if (!l) return;
    set(node, '#text', l[0]);
    set(node, 'x', R(l[1]));
    set(node, 'y', R(l[2]));
    set(node, 'font-size', l[3]);
  });
}
