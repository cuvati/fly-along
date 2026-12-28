// The flight plan as great-circle legs, and where the aircraft is along it.
// Distances in nautical miles, angles in degrees (0 = north, clockwise).
import { turnStep, rateForBank } from './turn.js';

const R_NM = 3440.065;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

export function distanceNm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_NM * Math.asin(Math.sqrt(h));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

// The plan: its points and the straight legs between them (the ND's line). The aircraft flies the
// path (pathAt): these legs, with the turns that join them (cornerCurve: the autopilot's own turn,
// cutting inside each corner) and a route's own turns (curves: { from, to, pts }, the turn that
// starts a route planned again from where the aircraft is, or the plan's vector: flown through the
// points from..to as their dense pts, the turn as the autopilot flies it, turnPath).
export function buildRoute(points, { curves = [] } = {}) {
  const legs = [];
  let start = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const length = distanceNm(from, to);
    // A point may carry the course its leg is flown on (the localizer course into the runway).
    legs.push({ from, to, start, length, track: to.course ?? bearing(from, to) });
    start += length;
  }
  const route = { points, legs, length: start };
  route.curves = curves.map((c) => finishCurve(c.pts, legs[c.from].start, legs[c.to - 1].start + legs[c.to - 1].length));
  return route;
}

// The intermediate fix, where the arrival joins the extended centreline: 11.1 NM from the threshold
// (the real IF for ILS 25 at Orly; the name NEVRA is invented). Used when flight.arrival has no
// `intermediate` of its own; one with a name and no position is put there under its own name.
const IF_NAME = 'NEVRA';
const IF_NM = 11.1;
// The threshold crossing height on the glide path, in feet.
export const TCH_FT = 50;

// The controller's vector (flight.arrival.vector: "turn left heading 280, vectors for the ILS")
// is a leg of the plan, so the aircraft's heading and the green line on the ND agree. In the plan
// (fullRoute), the vector point (kind 'vector', no symbol on the ND, carrying the heading and the
// way round) is just after where the approach chapter's controller gives the heading
// (VECTOR_CALL_NM: its WAITSYS toGo<=33, procedures/approach.txt); from it the turn onto the
// heading, as the autopilot flies it (its arc: points of kind 'arc'), then the vector's heading into
// the intermediate fix. The turn waits for the crew (src/systems.js): the aircraft carries on
// straight past the point until the heading is set, then the rest is planned again from where it
// turns (vectoredRoute), however late its readback; with no heading still due from the screenplay,
// VECTOR_WAIT_S, then it turns anyway, as a published arrival would. A heading set before the point plans it again from there at once.
export const VECTOR_CALL_NM = 33;
// The point is a tenth of a mile (a second or two) past the call, so the call always comes first.
export const VECTOR_POINT_NM = VECTOR_CALL_NM - 0.1;
// The arc is planned at about the true airspeed there: 250 kt at 5,000 to 6,000 ft.
export const VECTOR_TAS_KT = 275;
const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;

const ARC_STEP_S = 0.1;
const ARC_EVERY_DEG = 8;
// Rolled out: within a twentieth of a degree of the heading, wings level to a tenth (so the straight
// after it carries on from it with no step in the heading).
const ROLLED_OUT = { deg: 0.05, bank: 0.1 };
// Homing on a fix: heading for it within this, and the straight from there takes it the rest of the
// way (the autopilot's capture of a moving bearing never quite ends, and near a fix it never would).
const HOMED_DEG = 0.5;
// Homing on a fix: passed this close, it is reached (flown over: the caller goes on to the next).
export const REACHED_NM = 0.2;
// The turn as the autopilot flies it (src/turn.js turnStep), from `from` with this heading and bank,
// at this true airspeed: onto a heading (target { heading }, the way given or the shortest), or
// homing on a fix (target { fix }: turning towards it until it flies straight at it). Returns its
// points every tenth of a second (pts, in a flat frame round `from`: plenty for a turn), the first
// `from` itself, the last where it rolls out; the ND's corners on it (marks: every few degrees, and
// the roll-out); where it ends (end: { heading, bank }); and, homing, whether the fix was reached
// (flown over on the way, within REACHED_NM: the turn ends there) or missed (inside the turn's own
// circle, rolling in included: only circling would reach it; no turn at all). No turn (none to make: ROLLED_OUT already): pts is `from` alone, marks
// empty.
export function turnPath(from, { heading, bank = 0, tasKt }, target, way = null) {
  const nmPerSec = tasKt / 3600;
  const k = Math.cos(rad(from.lat));
  const at = (x, y) => ({ lat: from.lat + y / 60, lon: from.lon + x / (60 * k) });
  const fx = target.fix ? (target.fix.lon - from.lon) * 60 * k : 0;
  const fy = target.fix ? (target.fix.lat - from.lat) * 60 : 0;
  const aim = (x, y) => (target.fix ? (deg(Math.atan2(fx - x, fy - y)) + 360) % 360 : target.heading);
  let [h, b, x, y, last] = [heading, bank, 0, 0, heading];
  // (Each point with how fast the turn goes there, degrees a NM: the bank's rate at this speed.)
  const perNm = (bank) => (nmPerSec > 0 ? rateForBank(bank) / nmPerSec : 0);
  const pts = [{ lat: from.lat, lon: from.lon, perNm: perNm(bank) }];
  const marks = [];
  const result = (extra = {}) => {
    if (pts.length > 1 && marks.at(-1) !== pts.at(-1)) marks.push(pts.at(-1));
    return { pts, marks, end: { heading: h, bank: b }, missed: false, reached: false, ...extra };
  };
  // Homing: rolled out as on a heading, or once heading for the fix within HOMED_DEG while that stops
  // getting any smaller (near a fix its bearing moves as fast as the nose comes round: then straight
  // at it).
  let lastOff = Infinity;
  const done = (wanted, h, b) => {
    const off = Math.abs(wrap180(wanted - h));
    const rolledOut = off < ROLLED_OUT.deg && Math.abs(b) < ROLLED_OUT.bank;
    const homed = Boolean(target.fix) && off < HOMED_DEG && off >= lastOff;
    lastOff = off;
    return rolledOut || homed;
  };
  if (done(aim(0, 0), heading, bank)) return result();
  lastOff = Infinity; // (homed: once the turn has begun)
  // Inside the turn's own circle (rolling in included), the fix is never passed nor headed for: it
  // comes round more than half a turn past where it was. Out of reach: missed, no turn at all.
  const offAtFirst = Math.abs(wrap180(aim(0, 0) - heading));
  let turned = 0;
  for (let i = 0; i < 300 / ARC_STEP_S; i++) {
    const wanted = aim(x, y);
    if (done(wanted, h, b)) break;
    if (target.fix && turned > offAtFirst + 180) return { ...result(), pts: pts.slice(0, 1), marks: [], missed: true };
    const step = turnStep(h, b, { heading: wanted, rate: 0 }, ARC_STEP_S, way);
    const mid = rad(h + wrap180(step.heading - h) / 2);
    x += Math.sin(mid) * nmPerSec * ARC_STEP_S;
    y += Math.cos(mid) * nmPerSec * ARC_STEP_S;
    turned += Math.abs(wrap180(step.heading - h));
    [h, b] = [step.heading, step.bank];
    pts.push({ ...at(x, y), perNm: perNm(b) });
    if (Math.abs(wrap180(h - last)) >= ARC_EVERY_DEG) { marks.push(pts.at(-1)); last = h; }
    if (target.fix && Math.hypot(fx - x, fy - y) < REACHED_NM) return result({ reached: true });
  }
  return result();
}
const pathNm = (from, points) => points.reduce((sum, p, i) => sum + distanceNm(i ? points[i - 1] : from, p), 0);

// --- The path the aircraft flies ---------------------------------------------------------------
// A turn ready to be flown: its dense points with, at each, the distance from its start (d, NM),
// the direction it moves there (heading: from its neighbours, so the nose is where it goes) and how
// fast that turns (perNm: degrees a NM; the bank comes from it at the speed flown). u0, u1: the
// stretch of the plan it is flown instead of (its distances along the plan's legs).
function finishCurve(pts, u0, u1) {
  const n = pts.length;
  const d = [0];
  for (let i = 1; i < n; i++) d.push(d[i - 1] + distanceNm(pts[i - 1], pts[i]));
  // Each chord's direction; at a point, between the chords either side (at the ends, carried on).
  const chord = pts.slice(1).map((p, i) => bearing(pts[i], p));
  const between = (a, b) => (a + wrap180(b - a) / 2 + 360) % 360;
  const heading = pts.map((p, i) => {
    if (n < 2) return 0;
    if (n < 3) return chord[0];
    if (i === 0) return between(chord[0], chord[0] - wrap180(chord[1] - chord[0]));
    if (i === n - 1) return between(chord[n - 2], chord[n - 2] + wrap180(chord[n - 2] - chord[n - 3]));
    return between(chord[i - 1], chord[i]);
  });
  // How fast it turns: the autopilot's turn as planned (turnPath's), or from the points themselves.
  const perNm = heading.map((h, i) => {
    if (Number.isFinite(pts[i].perNm)) return pts[i].perNm;
    const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    return d[b] > d[a] ? wrap180(heading[b] - heading[a]) / (d[b] - d[a]) : 0;
  });
  return { u0, u1, length: d[n - 1], pts: pts.map((p, i) => ({ lat: p.lat, lon: p.lon, d: d[i], heading: heading[i], perNm: perNm[i] })) };
}
// Where a turn has the aircraft `dist` NM along it: { lat, lon, heading, perNm }.
function curveAt(curve, dist) {
  const p = curve.pts;
  const f = Math.max(0, Math.min(curve.length, dist));
  let [lo, hi] = [0, p.length - 1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].d <= f) lo = m; else hi = m; }
  const [a, b] = [p[lo], p[hi]];
  const t = b.d > a.d ? (f - a.d) / (b.d - a.d) : 0;
  return {
    lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t,
    heading: (a.heading + wrap180(b.heading - a.heading) * t + 360) % 360, perNm: a.perNm + (b.perNm - a.perNm) * t,
  };
}
// The direction a straight leg runs `along` NM from its start: a leg is a straight blend of latitude
// and longitude (positionAt), so it runs a little differently along a long one, up north.
function legHeading(leg, along) {
  if (!(leg.length > 0)) return leg.track;
  const t = Math.max(0, Math.min(1, along / leg.length));
  const lat = leg.from.lat + (leg.to.lat - leg.from.lat) * t;
  return (deg(Math.atan2((leg.to.lon - leg.from.lon) * Math.cos(rad(lat)), leg.to.lat - leg.from.lat)) + 360) % 360;
}

// The fly-by turn at the route's point i (between legs i - 1 and i) at this true airspeed: the
// autopilot's turn (turnPath) placed so it starts on the leg in and rolls out on the leg out,
// cutting inside the corner, with where it starts and ends along the plan (u0 before the point,
// u1 after it). Planned once, as the aircraft comes to it (src/systems.js), so the distance to go
// never jumps: it only runs a little faster while the turn cuts the corner. earliest: the plan
// distance it may start at at the soonest (where the aircraft already is, if it comes to the turn
// late: the turn starts there and is pulled onto the leg out). null for a change of a tenth of a
// degree or less (no turn to see) or a point that is no corner.
const CORNER_MIN_DEG = 0.1;
// A corner sharper than this is no fly-by (the turn would swing miles off to the side to roll out on
// the leg back): flown over, then direct to the next point, like the departure's first (src/systems.js).
export const SHARP_DEG = 150;
const isSharp = (change) => Math.abs(change) > SHARP_DEG;
export const sharpCorner = (route, i) => Boolean(route.legs[i - 1] && route.legs[i]) && isSharp(wrap180(legHeading(route.legs[i], 0) - legHeading(route.legs[i - 1], route.legs[i - 1].length)));
export function cornerCurve(route, i, tasKt, earliest = 0) {
  const [A, B] = [route.legs[i - 1], route.legs[i]];
  if (!A || !B) return null;
  const a = legHeading(A, A.length);
  const b = legHeading(B, 0);
  const change = wrap180(b - a);
  if (Math.abs(change) <= CORNER_MIN_DEG || isSharp(change)) return null;
  const k = Math.cos(rad(B.from.lat));
  const xy = (p) => [(p.lon - B.from.lon) * 60 * k, (p.lat - B.from.lat) * 60];
  const c = B.start;
  // Onto the way the plan runs where the turn rolls out (the leg out, or one after it in line, when
  // the turn is longer than the leg): planned again once if that is a little different.
  let [sim, u0, u1, out] = [null, 0, 0, b];
  for (let pass = 0; pass < 2; pass++) {
    sim = turnPath(B.from, { heading: a, tasKt }, { heading: out });
    const [dx, dy] = xy(sim.pts.at(-1));
    // Along the leg in (L1, before the point) and the leg out (L2, after it): L1 ua + L2 ub = the turn's span.
    const ua = [Math.sin(rad(a)), Math.cos(rad(a))];
    const ub = [Math.sin(rad(out)), Math.cos(rad(out))];
    const cross = ua[0] * ub[1] - ua[1] * ub[0];
    const L1 = (dx * ub[1] - dy * ub[0]) / cross;
    const L2 = (ua[0] * dy - ua[1] * dx) / cross;
    u0 = Math.min(c, Math.max(c - L1, earliest, 0));
    const late = u0 - (c - L1);
    u1 = Math.min(route.length, c + L2 + late * Math.cos(rad(change)));
    const end = positionAt(route, u1);
    const there = legHeading(route.legs[end.leg], u1 - route.legs[end.leg].start);
    if (Math.abs(wrap180(there - out)) < ROLLED_OUT.deg) break;
    out = there;
  }
  // From where it starts on the plan, its end pulled onto the plan where it rolls out (by nothing,
  // unless late, or the legs either side are shorter than the turn and turn again).
  const S = positionAt(route, u0);
  const E = positionAt(route, u1);
  const [sx, sy] = xy(S);
  const [ex, ey] = xy(E);
  const [dx, dy] = xy(sim.pts.at(-1));
  const [ox, oy] = [ex - (sx + dx), ey - (sy + dy)];
  const along = [0];
  const raw = sim.pts.map(xy);
  for (let j = 1; j < raw.length; j++) along.push(along[j - 1] + Math.hypot(raw[j][0] - raw[j - 1][0], raw[j][1] - raw[j - 1][1]));
  const total = along.at(-1) || 1;
  const ll = ([x, y]) => ({ lat: B.from.lat + y / 60, lon: B.from.lon + x / (60 * k) });
  // (Pulled smoothly, so it still leaves the leg in and joins the leg out along them.)
  const pull = (j) => { const f = along[j] / total; return f * f * (3 - 2 * f); };
  const pts = raw.map(([x, y], j) => ({ ...ll([sx + x + ox * pull(j), sy + y + oy * pull(j)]), perNm: sim.pts[j].perNm }));
  return { ...finishCurve(pts, u0, u1), corner: i };
}

// Where the aircraft is on the route's path after `flown` NM along the plan: on a turn (`curve`, a
// fly-by turn being flown, or one of the route's own) at its share of the turn, otherwise on the leg;
// with the heading it moves along there (so the nose is where it goes) and perNm, how fast that
// turns (degrees a NM), as well as positionAt's leg, next point and distances.
export function pathAt(route, flown, curve = null) {
  const at = positionAt(route, flown);
  const f = Math.max(0, Math.min(route.length, flown));
  const c = curve && f >= curve.u0 && f <= curve.u1 ? curve : route.curves?.find((r) => f >= r.u0 && f < r.u1);
  if (c) {
    const on = curveAt(c, c.u1 > c.u0 ? ((f - c.u0) / (c.u1 - c.u0)) * c.length : 0);
    return { ...at, ...on };
  }
  const leg = route.legs[at.leg];
  return { ...at, heading: legHeading(leg, f - leg.start), perNm: 0 };
}

// The point `nm` along a true course from p, on the sphere.
export function destination(p, course, nm) {
  const d = nm / R_NM;
  const b = rad(course);
  const lat1 = rad(p.lat);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = rad(p.lon) + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

// The vector's place in the plan: the point where the turn starts and the turn's arc, so that the
// arc rolls out on the line into the intermediate fix on the vector's heading, `nm` along the path
// from the point to the fix (found in a few goes: the turn depends on the track into the point,
// which depends on where it is). null when it does not fit (at least 4 NM of the heading's leg, no
// turn of more than VECTOR_MAX_TURN at the entry or onto the vector, a leg to the point of 2 NM or
// more): then straight from the entry to the fix, as without a vector (src/check-flight.js notes it).
// before: the point before the entry, if any.
const VECTOR_MAX_TURN = 120;
export function vectorTurn(before, entry, fix, heading, nm) {
  if (!(nm >= 4)) return null;
  // Back from the fix along the heading (so the fix bears the heading from there: one correction).
  const back = (d) => {
    const c = heading + 180;
    return destination(fix, c - wrap180(bearing(destination(fix, c, d), fix) - heading), d);
  };
  let point = back(nm);
  let arc = [];
  let pts = [];
  for (let i = 0; i < 4; i++) {
    const inbound = bearing(entry, point);
    const rel = turnPath({ lat: 0, lon: 0 }, { heading: inbound, tasKt: VECTOR_TAS_KT }, { heading });
    const end = rel.pts.at(-1);
    const straight = nm - pathNm({ lat: 0, lon: 0 }, rel.marks);
    if (!(straight >= 4)) return null;
    const rollOut = back(straight);
    const k = Math.cos(rad(rollOut.lat));
    point = { lat: rollOut.lat - end.lat, lon: rollOut.lon - end.lon / k };
    const place = (p) => ({ lat: point.lat + p.lat, lon: point.lon + p.lon / k });
    arc = rel.marks.map(place);
    pts = rel.pts.map((p) => ({ ...place(p), perNm: p.perNm }));
  }
  const leg = bearing(entry, point);
  const atEntry = before ? Math.abs(wrap180(leg - bearing(before, entry))) : 0;
  const fits = distanceNm(entry, point) >= 2 && atEntry <= VECTOR_MAX_TURN && Math.abs(wrap180(heading - leg)) <= VECTOR_MAX_TURN;
  return fits ? { point, arc, pts } : null;
}

// The whole flight plan: the en-route points up to the arrival's entry, then the arrival from
// flight.arrival: the entry (SENSO), the vector point when the arrival has a vector, the
// intermediate fix (NEVRA), the final approach fix (LIMAK) and the runway threshold (RW25), so the
// distance to go counts down to the runway. The vectored leg is flown on the vector's heading, the
// two final legs on the localizer course (the runway heading); the threshold point carries the
// field elevation and the glide slope for the flight model. Without an arrival: flight.route as it is.
export function fullRoute(flight) {
  const a = flight.arrival;
  const en = markDirect(flyOverFirst(flight.route), flight.departureDirect);
  if (!a) return buildRoute(en);
  const cut = en.findIndex((p) => p.name === a.entry.name);
  // The en-route points before the entry (or all but the destination airport).
  const head = cut >= 0 ? en.slice(0, cut) : en.slice(0, -1);
  const th = a.threshold;
  const faf = a.faf;
  // On the extended centreline, through the threshold and the FAF (a straight line is plenty at 11 NM).
  const k = IF_NM / distanceNm(th, faf);
  const given = a.intermediate;
  const intermediate = given && given.lat !== undefined ? given
    : { name: given?.name ?? IF_NAME, lat: th.lat + (faf.lat - th.lat) * k, lon: th.lon + (faf.lon - th.lon) * k };
  const heading = Number(a.vector?.heading);
  // The vector's path, from the point to the intermediate fix: VECTOR_POINT_NM to go less the fix's.
  const ifToGo = distanceNm(intermediate, faf) + distanceNm(faf, th);
  const turn = a.vector && Number.isFinite(heading) ? vectorTurn(head.at(-1), a.entry, intermediate, heading, VECTOR_POINT_NM - ifToGo) : null;
  // The vector point carries the controller's heading and way round (the plan's own turn, flown when
  // nobody sets it: src/systems.js).
  const vectored = turn ? [
    { name: `HDG${String(Math.round(heading) % 360).padStart(3, '0')}`, ...turn.point, kind: 'vector', heading, turn: a.vector.turn ?? null },
    ...turn.arc.map((p) => ({ name: 'TURN', ...p, kind: 'arc' })),
  ] : [];
  // The localiser's course, true (as every course the aircraft flies): the line from the final
  // approach fix to the threshold.
  const final = bearing(faf, th);
  const at = head.length + 1; // the vector point's place in the plan
  return buildRoute([
    ...head,
    { name: a.entry.name, lat: a.entry.lat, lon: a.entry.lon, kind: 'fix' },
    ...vectored,
    // From the vector point, flown on the heading ATC gave (the leg's track).
    { name: intermediate.name, lat: intermediate.lat, lon: intermediate.lon, kind: 'fix', ...(vectored.length ? { course: heading } : {}) },
    // loc: the legs into these points are on the localiser (src/fma.js's LOC*).
    { name: faf.name, lat: faf.lat, lon: faf.lon, kind: 'fix', course: final, altitude: faf.altitude, loc: true },
    {
      name: `RW${a.runway}`, lat: th.lat, lon: th.lon, kind: 'runway', course: final, loc: true,
      elevation: a.elevation, glideSlope: a.glideSlope ?? 3, trueCourse: final,
      // The managed descent's path, where the arrival has one (flight.arrival.descentPath): the final
      // approach fix's altitude levelNm to go, rising ftPerNm a NM back from there (src/systems.js).
      ...(a.descentPath ? { descentPath: { ...a.descentPath, altitude: faf.altitude } } : {}),
      // The controller's vector, carried to the runway (whatever routes are planned again on the way):
      // its heading is the vector's even where the plan has no room for it (src/systems.js).
      ...(Number.isFinite(heading) ? { vector: { heading, turn: a.vector.turn ?? null } } : {}),
    },
  ], { curves: turn?.arc.length ? [{ from: at, to: at + turn.arc.length, pts: turn.pts }] : [] });
}

// The fix the climb's direct-to names (flight.departureDirect), marked departureDirect: the end of
// the climb's vector on the ND (climbVectorRoute).
function markDirect(points, name) {
  const i = name ? points.findIndex((p) => p.name === name) : -1;
  return i < 0 ? points : points.map((p, j) => (j === i ? { ...p, departureDirect: true } : p));
}

// The departure's first waypoint after the airport is flown over (straight out on the runway's line
// to it, the turn there: src/systems.js), not cut like the others.
function flyOverFirst(points) {
  if (points[0]?.kind !== 'airport' || points.length < 3) return points;
  return [points[0], { ...points[1], flyOver: true }, ...points.slice(2)];
}

// Where we are after `flown` NM: a straight-line blend along the current leg (legs are short
// enough that this is invisible on the map), its track, the next point and distances.
export function positionAt(route, flown) {
  const f = Math.max(0, Math.min(route.length, flown));
  const leg = route.legs.find((l) => f <= l.start + l.length) ?? route.legs.at(-1);
  const t = leg.length > 0 ? Math.min(1, (f - leg.start) / leg.length) : 1;
  return {
    lat: leg.from.lat + (leg.to.lat - leg.from.lat) * t,
    lon: leg.from.lon + (leg.to.lon - leg.from.lon) * t,
    track: leg.track,
    leg: route.legs.indexOf(leg),
    next: leg.to.name,
    nextDist: leg.start + leg.length - f,
    toGo: route.length - f,
  };
}

// "Proceed direct DIJOO" (and back onto the plan after a heading or a hold, or on from the
// departure's fly-over): a new route from where the aircraft is (`at`: lat, lon and the plan's leg
// it is on), flown from its heading and bank at this true airspeed (state: { heading, bank, tasKt }):
// the turn as the autopilot flies it until it heads straight for the waypoint (turnPath, homing; the
// ND's line through where it rolls out, a point named TURN), then straight to it and the rest of
// the plan. A waypoint too close to reach without circling round it is passed by: on to the next. The distance to go is the new route's: the corner cut, less the turn's own. A waypoint
// behind us (or one we don't know) gives null: nothing changes. target: a name or the point's index.
export function directRoute(route, at, target, state) {
  const i = typeof target === 'number' ? target : route.points.findIndex((p) => p.name === target);
  if (!(i > at.leg) || i >= route.points.length) return null; // -1 (unknown), or the leg's start or earlier
  const rest = route.points.slice(i);
  // The points it may go on to past one out of reach: never the vector's or a turn's own points
  // (gone past with it), never past the localiser's fixes (the intermediate fix, the final approach
  // fix) or onto the runway.
  const keep = (p, j) => p.loc || p.kind === 'runway' || rest[j + 1]?.loc;
  const next = (j) => { let n = j + 1; while (n < rest.length - 1 && TURN_KINDS.has(rest[n].kind)) n += 1; return n; };
  const points = [{ name: 'PPOS', lat: at.lat, lon: at.lon, kind: 'ppos' }];
  // (After a localiser's fix flown over, the next is on the localiser as planned.)
  const goTo = (p) => (points.at(-1).passed && p.loc ? p : landed(p));
  const curves = [];
  let [from, st, j] = [points[0], state, 0];
  for (let legs = 0; legs < 6; legs++) {
    let turn = turnPath(from, st, { fix: rest[j] });
    // Out of reach without circling: on to the next waypoint, where there is one it may go on to.
    while (turn.missed && !keep(rest[j], j) && next(j) < rest.length && !keep(rest[next(j)], next(j))) {
      j = next(j);
      turn = turnPath(from, st, { fix: rest[j] });
    }
    // Out of reach and no other to go on to: straight on until it can be turned to, then the turn.
    if (turn.missed) {
      let ahead = from;
      for (let n = 1; n <= 12 && turn.missed; n++) {
        ahead = destination(from, st.heading, n * 0.5);
        turn = turnPath(ahead, { ...st, bank: 0 }, { fix: rest[j] });
      }
      points.push({ name: 'TURN', lat: ahead.lat, lon: ahead.lon, kind: 'arc' });
      [from, st] = [points.at(-1), { ...st, bank: 0 }];
      continue;
    }
    // Flown over on the way: the turn ends there, and from there direct to the next.
    if (turn.reached && j < rest.length - 1) {
      curves.push({ from: points.length - 1, to: points.length, pts: turn.pts });
      const end = turn.pts.at(-1);
      points.push({ ...goTo(rest[j]), passed: true });
      [from, st, j] = [{ ...end, name: rest[j].name }, { heading: turn.end.heading, bank: turn.end.bank, tasKt: st.tasKt }, next(j)];
      continue;
    }
    if (turn.marks.length) {
      curves.push({ from: points.length - 1, to: points.length, pts: turn.pts });
      points.push({ name: 'TURN', ...turn.marks.at(-1), kind: 'arc' });
    }
    break;
  }
  return buildRoute([...points, goTo(rest[j]), ...rest.slice(j + 1)], { curves });
}
// The point a route planned again from here goes straight to: the leg into it no longer the plan's,
// so not its course (the controller's heading, the localiser's) nor on the localiser, nor flown over
// again (the runway kept as it is: the leg into it is the final's).
const TURN_KINDS = new Set(['vector', 'arc', 'ppos']);
function landed(p) {
  if (p.kind === 'runway') return p;
  const { course, flyOver, loc, ...fix } = p;
  return fix;
}

// The climb's vector (flight.departureVector: the climb chapter's "turn left heading 270", then
// later "direct GRESI"). The aircraft flies the heading off the route (src/systems.js: free, kind
// 'heading'), and the ND draws this plan instead of the route it left (only the ND: the flight, the
// distance to go and the rest keep the route): from where the turn starts (`from`), the turn as the
// autopilot flies it (turn: turnPath's marks, its roll-out last), out on the heading as the aircraft
// flies it (points every CLIMB_STEP_NM: a long leg drawn as one chord would bow away from it at high
// latitude), then to the fix the direct-to will name (fix: its index on the route, marked
// departureDirect by fullRoute) and the rest of the plan. The heading's leg runs CLIMB_LEG_NM, or to
// where the fix is abeam if that comes first (src/systems.js draws it again before the aircraft
// gets to the end of a leg cut short). null when the fix is not ahead on the heading (abeam within CLIMB_MIN_NM).
export const CLIMB_LEG_NM = 40;
const CLIMB_STEP_NM = 10;
const CLIMB_MIN_NM = 1;
export function climbVectorRoute(route, from, turn, heading, fix) {
  const target = route.points[fix];
  if (!target) return null;
  const rollOut = turn.at(-1) ?? from;
  const k = Math.cos(rad(rollOut.lat));
  const abeam = wrap180(target.lon - rollOut.lon) * 60 * k * Math.sin(rad(heading)) + (target.lat - rollOut.lat) * 60 * Math.cos(rad(heading));
  if (abeam < CLIMB_MIN_NM) return null;
  const length = Math.min(abeam, CLIMB_LEG_NM);
  // Along the heading as src/systems.js flies it (flyFree: a mile at a time, the longitude's mile at
  // the latitude reached).
  const onHeading = [];
  let { lat, lon } = rollOut;
  for (let d = 1; d <= Math.ceil(length); d++) {
    const nm = Math.min(1, length - (d - 1));
    lat += (nm * Math.cos(rad(heading))) / 60;
    lon += (nm * Math.sin(rad(heading))) / (60 * Math.cos(rad(lat)));
    if (d % CLIMB_STEP_NM === 0 || d === Math.ceil(length)) onHeading.push({ lat, lon: wrap180(lon) });
  }
  const name = `HDG${String(Math.round(heading) % 360).padStart(3, '0')}`;
  return buildRoute([
    { name: 'PPOS', lat: from.lat, lon: from.lon, kind: 'vector', heading },
    ...turn.map((p) => ({ name: 'TURN', lat: p.lat, lon: p.lon, kind: 'arc' })),
    // (Its end: shortCut when the leg stops short of the abeam point.)
    ...onHeading.map((p, i) => (i === onHeading.length - 1 ? { name, ...p, kind: 'intercept', shortCut: length < abeam } : { name, ...p, kind: 'arc' })),
    landed(target),
    ...route.points.slice(fix + 1),
  ]);
}

// True airspeed from indicated: about 2 % more per 1000 ft (a pilot's rule of thumb, no wind).
export const tas = (ias, altitude) => ias * (1 + (0.02 * Math.max(0, altitude)) / 1000);

// The vector as flown: when the heading is set, the leg is planned again from where the aircraft
// turns. from: where the turn starts; turn: the points the turn passes through (its arc, from the
// aircraft's turn model: turnPath's marks), the last one where it rolls out on `heading`, and pts
// its dense points (turnPath's: the turn the aircraft flies through them); route: the plan with its
// localiser legs (loc) and runway. Out on `heading` to where it meets the localiser's line (the
// intercept, kind 'intercept', no symbol on the ND; the intermediate fix itself when within half a
// mile of it), then on the final course through the
// localiser's points still ahead of it, to the runway. null when the heading never meets the
// localiser outside the final approach fix (1 NM of room), or meets it at more than 90°
// (src/systems.js then plans straight to the intermediate fix).
const INTERCEPT_ROOM_NM = 1;
const INTERCEPT_AT_FIX_NM = 0.5;
export function vectoredRoute(route, from, turn, heading, pts = null) {
  const rwy = route.points.at(-1);
  if (rwy?.kind !== 'runway' || !Number.isFinite(rwy.trueCourse)) return null;
  const final = rwy.trueCourse;
  if (Math.abs(wrap180(heading - final)) > 90) return null;
  // A flat frame round the threshold, in NM (plenty for the last 40 NM).
  const k = Math.cos(rad(rwy.lat));
  const xy = (p) => [(p.lon - rwy.lon) * 60 * k, (p.lat - rwy.lat) * 60];
  const ll = ([x, y]) => ({ lat: rwy.lat + y / 60, lon: rwy.lon + x / (60 * k) });
  // The final approach fix: the point before the runway (on the localiser).
  const faf = route.points.at(-2)?.loc ? route.points.at(-2) : rwy;
  // Along the centreline, away from the runway: the line through the final approach fix (the legs'
  // own straight line), or the final course without one.
  const [fx, fy] = xy(faf);
  const out = faf === rwy ? [Math.sin(rad(final + 180)), Math.cos(rad(final + 180))] : [fx / Math.hypot(fx, fy), fy / Math.hypot(fx, fy)];
  const along = (p) => { const [x, y] = xy(p); return x * out[0] + y * out[1]; };
  const rollOut = turn.at(-1) ?? from;
  const [ex, ey] = xy(rollOut);
  // On the heading from where the turn rolls out, as the leg from there runs (a straight line in
  // latitude and longitude, its course as at the roll-out: src/route.js pathAt).
  const d = [(Math.sin(rad(heading)) * k) / Math.cos(rad(rollOut.lat)), Math.cos(rad(heading))];
  const det = -d[0] * out[1] + out[0] * d[1];
  if (Math.abs(det) < 1e-9) return null;
  const t = (ex * out[1] - out[0] * ey) / det;
  const u = (-d[0] * ey + d[1] * ex) / det;
  // The localiser's points still ahead of the intercept (nearer the runway).
  const locs = route.points.filter((p, i) => p.loc || (route.points[i + 1]?.loc && p.kind === 'fix'));
  if (t < 0 || u < along(faf) + INTERCEPT_ROOM_NM) return null;
  const ahead = locs.filter((p) => along(p) < u - INTERCEPT_AT_FIX_NM)
    .map((p) => ({ ...p, course: p.kind === 'runway' || p.loc ? p.course : rwy.course, loc: true }));
  // Meeting it at (or within half a mile of) the intermediate fix: the intercept is that fix.
  const fix = locs.find((p) => !p.loc && Math.abs(along(p) - u) <= INTERCEPT_AT_FIX_NM);
  return buildRoute([
    { name: 'PPOS', lat: from.lat, lon: from.lon, kind: 'vector', heading },
    ...turn.map((p) => ({ name: 'TURN', lat: p.lat, lon: p.lon, kind: 'arc' })),
    { name: fix?.name ?? 'INTCPT', ...ll([u * out[0], u * out[1]]), kind: fix ? 'fix' : 'intercept', course: heading },
    ...ahead,
  ], { curves: pts && turn.length ? [{ from: 0, to: turn.length, pts }] : [] });
}
