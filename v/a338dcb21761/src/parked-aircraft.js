// The aircraft parked on the arrival's stands (the arrival kit's look.airfield.stands), as the
// windscreen draws them in its flat poster style (src/windscreen.js airfieldPaths and its anchors).
//
// Each one is a small model of an airliner, an A320's size, standing where it is parked and facing
// the way it is parked (nose in to the nearest terminal: standPoses): a fuselage with an upswept
// tail, two swept wings, the tail fin in one of TAILS colours and, up close, its engines, its
// tailplane and a line of windows (and the cockpit's). Seen in perspective like the buildings, so it
// shows its side, three quarters or its nose, as we see it from where we are.
//
// A level of detail by its size on the screen: far off (most of them) the plain model, a few short
// outlines each (the fuselage, the wings, the fin); the AF_NEAR_MAX biggest past AF_NEAR_PX[0] get the
// detail, which grows in from nothing over AF_NEAR_PX (the engines from a point, the tailplane from
// its root, the windows from a hairline), so nothing pops in. Which few is worked out smoothly too
// (nearWeights): one losing its place to a nearer one fades out as the other grows in.
import { TAXI_FOCAL } from './windscreen-art.js';

export const AIRCRAFT_M = { length: 37.6, body: 4, belly: 1.6, fin: 11.8, wing: 34 }; // an A320-sized poster aircraft
export const AF_PLANE_PX = 6; // the smallest aircraft drawn, px long (4 until 9 Nov 2026)
// The detail grows in between these sizes (px long: the aircraft's length at its distance, whichever
// way it faces), on the AF_NEAR_MAX biggest at most.
export const AF_NEAR_PX = [40, 90];
export const AF_NEAR_MAX = 4;
export const TAILS = 5; // (windscreen-art's TAIL_COLOURS)
// Its detail is counted as if it were never nearer than this (m): one passing close beside us doesn't
// take the detail from the others any more than one this near.
export const AF_PLANE_NEAREST = 30;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const R = (x) => Math.round(x * 10) / 10;

// About one stand in two has an aircraft on it, the same ones each time.
export const standTaken = (i) => ((i * 7919 + 13) % 97) / 97 < 0.5;

// Where each stand's aircraft stands and which way it faces (the kit's frame: a, l in m; a unit
// heading ha, hl): nose in to the nearest terminal within NOSE_IN_M (its middle moved back, if need
// be, so the nose stops NOSE_GAP_M short of the wall); elsewhere a heading of its own, the same each
// time. Worked out once per kit.
const NOSE_IN_M = 160;
const NOSE_GAP_M = 8;
const poses = new WeakMap();
export function standPoses(af) {
  let list = poses.get(af);
  if (list) return list;
  const walls = (af.buildings ?? []).filter((b) => b.kind === 'terminal').flatMap((b) => b.outline.map((p, i) => [p, b.outline[(i + 1) % b.outline.length]]));
  const nearestWall = (a, l) => {
    let best = null;
    for (const [[a1, l1], [a2, l2]] of walls) {
      const [da, dl] = [a2 - a1, l2 - l1];
      const u = clamp01(((a - a1) * da + (l - l1) * dl) / (da * da + dl * dl || 1));
      const [pa, pl] = [a1 + da * u, l1 + dl * u];
      const d = Math.hypot(pa - a, pl - l);
      if (!best || d < best.d) best = { d, pa, pl };
    }
    return best;
  };
  list = af.stands.map(([a, l], i) => {
    const w = nearestWall(a, l);
    if (w && w.d > 0.5 && w.d < NOSE_IN_M) {
      const [ha, hl] = [(w.pa - a) / w.d, (w.pl - l) / w.d];
      const back = Math.max(0, AIRCRAFT_M.length / 2 + NOSE_GAP_M - w.d);
      return { a: a - ha * back, l: l - hl * back, ha, hl };
    }
    const turn = (((i * 2654435761) >>> 0) % 360) * (Math.PI / 180);
    return { a, l, ha: Math.cos(turn), hl: Math.sin(turn) };
  });
  poses.set(af, list);
  return list;
}

// Its plan outline on the ground (the kit's frame: [a, l] m), parked as pose s: the convex outline
// of the nose, the wing tips' leading and trailing edges, the tailplane's tips and the tail.
const FOOT = [[AIRCRAFT_M.length / 2, 0], [-5.5, 17], [-8, 17], [-17.2, 6.3], [-AIRCRAFT_M.length / 2, 0], [-17.2, -6.3], [-8, -17], [-5.5, -17]];
export const footprint = (s) => FOOT.map(([u, v]) => [s.a + u * s.ha - v * s.hl, s.l + u * s.hl + v * s.ha]);
// How far a point [a, l] is from a convex outline (0 inside it).
export function distanceToOutline([a, l], outline) {
  let best = Infinity;
  let inside = true;
  let turn = 0;
  for (let i = 0; i < outline.length; i++) {
    const [a1, l1] = outline[i];
    const [a2, l2] = outline[(i + 1) % outline.length];
    const [da, dl] = [a2 - a1, l2 - l1];
    const u = clamp01(((a - a1) * da + (l - l1) * dl) / (da * da + dl * dl || 1));
    best = Math.min(best, Math.hypot(a1 + da * u - a, l1 + dl * u - l));
    const cross = Math.sign(da * (l - l1) - dl * (a - a1));
    if (cross && turn && cross !== turn) inside = false;
    if (cross) turn ||= cross;
  }
  return inside ? 0 : best;
}
// We taxi with our own wings: a stand whose aircraft would come nearer than this to the line we taxi
// along (half our span, 17 m, and a wingtip clearance of 7.5 m) is left empty, the stand we park on
// first of all.
export const PARKED_CLEAR_M = 24.5;
// The stands left empty for a taxi in (path: the line we taxi along, points [a, l] in the kit's frame,
// close together): those whose aircraft would stand within `clear` of it.
export function standsInTheWay(af, path, clear = PARKED_CLEAR_M) {
  const out = new Set();
  if (!af || !path?.length) return out;
  // (Only the stands near the path's box: the aircraft is within SPAN of its middle.)
  const reach = clear + SPAN;
  const box = path.reduce((b, [a, l]) => [Math.min(b[0], a), Math.max(b[1], a), Math.min(b[2], l), Math.max(b[3], l)], [Infinity, -Infinity, Infinity, -Infinity]);
  standPoses(af).forEach((s, i) => {
    if (!standTaken(i) || s.a < box[0] - reach || s.a > box[1] + reach || s.l < box[2] - reach || s.l > box[3] + reach) return;
    const foot = footprint(s);
    if (path.some((q) => Math.hypot(q[0] - s.a, q[1] - s.l) < reach && distanceToOutline(q, foot) < clear)) out.add(i);
  });
  return out;
}

// The model, in the aircraft's own frame: [u m forward of its middle, v m to its left, h m up].
// The fuselage: round sections [u, size, height of its axis] (eight points round, 4 m across at size
// 1) and the nose's tip; far off, two sections, the nose and the tail's tip in one outline (its belly
// sweeping up to the tail); up close the nose rounded and the tail cone an outline of its own.
const HALF = AIRCRAFT_M.length / 2;
const NOSE = [HALF, 0, 3.25];
const TAIL_TIP = [-HALF, 0, 4.95];
const BODY_FAR = [[15.5, 0.85, 3.5], [-11, 1, 3.6]];
const BODY_NEAR = [[17.1, 0.6, 3.35], [15.4, 0.88, 3.5], [12.5, 1, 3.6], [-10, 1, 3.6]];
const TAIL_NEAR = [[-10, 1, 3.6], [-14.5, 0.62, 4.3]];
const ROUND = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
const section = ([u, s, hc]) => ROUND.map(([c, sn]) => [u, 2 * s * c, hc + 2 * s * sn]);
// A wing (side 1 left, -1 right): its root's leading and trailing edges, its tip raised by the dihedral.
const WING_TIP = [-8, 17, 3.3];
const wing = (side) => [[4.5, side * 1.8, 2.0], [-5.5, side * 17, 3.3], [WING_TIP[0], side * WING_TIP[1], WING_TIP[2]], [-5, side * 1.8, 2.0]];
// The fin, a little thick so it shows from in front too.
const FIN = [[-11.6, 5.3], [-16.2, AIRCRAFT_M.fin], [-19.3, AIRCRAFT_M.fin], [-18.8, 4.8]];
const FIN_POINTS = FIN.flatMap(([u, h]) => [[u, 0.25, h], [u, -0.25, h]]);
// Up close, w the detail (0..1): the tailplane's span, an engine's size, the windows' height.
const tailplane = (side, w) => [[-13.4, side, 5.0], [-17.2, side * (1 + 5.3 * w), 5.3], [-19.0, side * (1 + 5.3 * w), 5.3], [-18.2, side, 5.0]];
const ENGINE = { front: 6.3, back: 1.9, v: 5.7, h: 1.55, r: 1.05 };
const engine = (side, w) => [[ENGINE.front, ENGINE.r * w], [ENGINE.back, 0.8 * ENGINE.r * w]]
  .flatMap(([u, r]) => ROUND.map(([c, sn]) => [u, side * ENGINE.v + r * c, ENGINE.h + r * sn]));
// The windows along a side (side 1 left) on the fuselage's upper flank, and the cockpit's, each
// listed anticlockwise as seen from that side.
const windows = (side, w) => {
  const t = 0.42 * w;
  return [
    [[12.2, side * 1.79, 4.12], [-10.5, side * 1.79, 4.12], [-10.5, side * (1.79 - 0.4 * t), 4.12 + t], [12.2, side * (1.79 - 0.4 * t), 4.12 + t]],
    [[16.6, side * 1.18, 3.98], [15.1, side * 1.66, 4.02], [15.1, side * (1.66 - 0.5 * t), 4.02 + 1.2 * t], [16.6, side * (1.18 - 0.5 * t), 3.98 + 1.1 * t]],
  ];
};

// The model's point [u, v, h] as seen ([right, ahead, up] m from the eye): pt(a, l, h) the point h m
// up at [a, l] in the kit's frame.
const placer = (s, pt) => ([u, v, h]) => pt(s.a + u * s.ha - v * s.hl, s.l + u * s.hl + v * s.ha, h);

// Whether a wing (with its engine and its half of the tailplane) is in front of the fuselage: its
// middle nearer than the aircraft's.
const wingInFront = (p, at, side) => wing(side).reduce((sum, m) => sum + at(m)[1], 0) / 4 < p.q[1];

// The convex outline of some points on the screen, as a path ('' for none).
function hull(pts) {
  const p = pts.map((q) => [R(q[0]), R(q[1])]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  if (p.length < 2) return '';
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const chain = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), q) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  const ring = [...chain(p), ...chain([...p].reverse())];
  // (Seen edge on, a line from end to end: nothing to see, but the part is there, so it doesn't seem
  // to come and go from one frame to the next as it turns.)
  const ends = ring.length >= 3 ? ring : [p[0], p.at(-1)];
  return `M${ends.map((q) => `${q[0]} ${q[1]}`).join('L')}Z`;
}
// Points as seen ([right, ahead, up] m) cut at `near` ahead: those in front of it, and where the lines
// from each of those to each one behind cross it (the cut outline of their convex hull).
function clipAhead(pts, near) {
  const ins = pts.filter((m) => m[1] > near);
  if (ins.length === pts.length || !ins.length) return ins;
  const cut = [];
  for (const a of ins) {
    for (const b of pts) {
      if (b[1] > near) continue;
      const u = (a[1] - near) / (a[1] - b[1]);
      cut.push(a.map((v, k) => v + (b[k] - v) * u));
    }
  }
  return [...ins, ...cut];
}
// A flat face (its corners in order) cut at `near` ahead, in order.
function clipFace(pts, near) {
  const out = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (a[1] > near) out.push(a);
    if ((a[1] > near) !== (b[1] > near)) {
      const u = (a[1] - near) / (a[1] - b[1]);
      out.push(a.map((v, k) => v + (b[k] - v) * u));
    }
  });
  return out;
}
// A flat face as drawn, and whether it turns towards us (listed anticlockwise from the side it
// faces: on the screen, y down, its signed area negative).
const face = (pts) => `M${pts.map((q) => `${R(q[0])} ${R(q[1])}`).join('L')}Z`;
const facing = (pts) => pts.reduce((sum, q, i) => { const r = pts[(i + 1) % pts.length]; return sum + q[0] * r[1] - r[0] * q[1]; }, 0) < 0;

// The aircraft to draw this frame, far first: each taken stand at least AF_PLANE_PX long (at its
// distance), some of it in front of us (`near` m ahead: the rest is cut away there) and in view
// (seen: [from, to] px across); each { i, s (standPoses'), q (its middle as seen), near, w (its
// detail: nearWeights) }. One passing close beside us is drawn until it has gone out of view: it
// never disappears while some of it shows.
const SPAN = 26; // m: no point of the model is further than this from its middle
let lastPlan = null;
export function planePlan(af, pt, proj, near, seen, f = TAXI_FOCAL) {
  // (Asked twice a frame with the same view, for the anchors and for the paths: worked out once.)
  if (lastPlan && lastPlan.af === af && lastPlan.pt === pt && lastPlan.proj === proj && lastPlan.near === near && lastPlan.seen === seen) return lastPlan.plan;
  const all = [];
  const list = standPoses(af);
  for (let i = 0; i < list.length; i++) {
    // (A stand in our way is empty: af.vacant, the windscreen's parkedClear.)
    if (!standTaken(i) || af.vacant?.has(i)) continue;
    const s = list[i];
    const q = pt(s.a, s.l, 0);
    const dist = Math.hypot(q[0], q[1]);
    if ((f * AIRCRAFT_M.length) / Math.max(dist, 1) < AF_PLANE_PX) continue;
    let [x0, x1] = [NaN, NaN];
    if (q[1] > near + 2 * SPAN) {
      // (Well ahead: all of it within SPAN of its middle on the screen, as seen from there.)
      const x = proj(q)[0];
      const r = (f * SPAN) / (q[1] - SPAN);
      if (x + r < seen[0] || x - r > seen[1]) continue;
      if (x - r >= seen[0] && x + r <= seen[1]) [x0, x1] = [x - r, x + r];
    }
    if (Number.isNaN(x0)) {
      // (In view: the outline of its body and its anchors, cut at `near`, reaching into seen.)
      const xs = clipAhead(VIEW_POINTS.map(placer(s, pt)), near).map((m) => proj(m)[0]);
      if (!xs.length) continue;
      [x0, x1] = [Math.min(...xs), Math.max(...xs)];
      if (x1 < seen[0] || x0 > seen[1]) continue;
    }
    // (How much of it is in view, across: 0 as it leaves.)
    const shown = Math.max(0, Math.min(x1, seen[1]) - Math.max(x0, seen[0])) / Math.max(x1 - x0, 1e-6);
    all.push({ i, s, q, dist, near, shown, x0, x1 });
  }
  nearWeights(all, f);
  if (af) keepDetail(af, all, seen, f, pt);
  const plan = all.sort((x, y) => y.q[1] - x.q[1]);
  lastPlan = { af, pt, proj, near, seen, plan };
  return plan;
}
// Each one's detail (w, 0..1) from its size: as long as it is at its distance from us (but never
// nearer than AF_PLANE_NEAREST), counted as it comes into view (shown, planePlan's: from nothing as
// the last of it leaves the view to all of it once half of it, across, is in view);
// from AF_NEAR_PX[0] or the (AF_NEAR_MAX + 1)th biggest, whichever is bigger, growing over
// AF_NEAR_PX's span. So at most AF_NEAR_MAX have any. The list is those drawn (planePlan): one only
// leaves it once out of view, when it counts for nothing already, so none drops out of the count at
// once (a step for the others); one passing out of view hands its detail on to the next over about
// half a second at taxi speed (and keeps its own as it goes: keepDetail).
export function nearWeights(list, f = TAXI_FOCAL) {
  for (const p of list) {
    p.size = ((f * AIRCRAFT_M.length) / Math.max(Math.hypot(p.q[0], p.q[1]), AF_PLANE_NEAREST)) * smooth(2 * (p.shown ?? 1));
  }
  const sizes = list.map((p) => p.size).sort((x, y) => y - x);
  const from = Math.max(AF_NEAR_PX[0], sizes[AF_NEAR_MAX] ?? 0);
  for (const p of list) p.w = smooth((p.size - from) / (AF_NEAR_PX[1] - AF_NEAR_PX[0]));
  return list;
}

// One leaving the view keeps the detail it had in plain view (Remy's polish list, 6 Dec: a neighbour's
// nose leaving the glass as a plain white point, its detail handed on before it had gone). Remembered
// per airfield and stand, from one plan to the next. In plain view (half of it across or more) its
// detail is nearWeights' and remembered (held). Part out of view, one that had some is a candidate to
// keep it, on the side of the view that cuts it most (worked out each plan: one that turns and leaves
// by the other side keeps nothing on the first): on each side the biggest candidate keeps what it held;
// the others let theirs go by KEEP_EASE a plan, never below nearWeights'. One coming in has held
// nothing, so it grows its detail as nearWeights has it, never more; one kept that comes back into plain
// view eases down to nearWeights' the same way. So at most AF_NEAR_MAX by nearWeights, one keeping at
// each side, and those easing out (about 50 plans each). What is remembered is forgotten when the eye
// has moved more than KEEP_JUMP m on the airfield between two plans (a stall, a hitch, a hidden tab
// coming back; taxiing at x4 moves it under 1 m a frame), or the view has turned more than KEEP_TURN
// (a turn caught up in one frame): nothing kept then, as on main. On the first plan of an airfield, or the first after
// parkedJumped (a chapter started or jumped to), there is no past: one part in view is taken to be
// leaving, with the detail its whole size would give it in plain view (Bermuda's arrival gate chapter
// starts as the neighbour's nose leaves the glass).
// (By the plan, not by the second: planePlan has no clock; at 60 frames a second about 0.8 s.)
const KEEP_EASE = 0.02;
const KEEP_JUMP = 5;
const KEEP_TURN = (3 * Math.PI) / 180; // (3° in one plan: swinging onto a stand turns up to 2° between the robot's ticks, 0.3° a frame at 60 frames a second)
const turnOf = (x, y) => Math.abs(((x - y + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
const keeps = new WeakMap();
let jumps = 0;
export function parkedJumped() { jumps++; }
// Where the eye stands on the airfield ([a, l] m): the point pt puts at [0, 0] (pt is a turn, a shift and
// at most a scale, so worked out from three points).
function eyeOn(pt) {
  const o = pt(0, 0, 0);
  const ea = pt(1, 0, 0);
  const el = pt(0, 1, 0);
  const [a1, a2, b1, b2] = [ea[0] - o[0], ea[1] - o[1], el[0] - o[0], el[1] - o[1]];
  const det = a1 * b2 - a2 * b1;
  if (!det) return null;
  return [(-o[0] * b2 + o[1] * b1) / det, (-a1 * o[1] + a2 * o[0]) / det, Math.atan2(a1, a2)];
}
function keepDetail(af, plan, seen, f, pt) {
  let k = keeps.get(af);
  const eye = eyeOn(pt);
  const fresh = !k || k.jumps !== jumps;
  if (fresh) keeps.set(af, (k = { stands: new Map(), jumps, eye }));
  else if (!eye || !k.eye || Math.hypot(eye[0] - k.eye[0], eye[1] - k.eye[1]) > KEEP_JUMP || turnOf(eye[2], k.eye[2]) > KEEP_TURN) k.stands.clear();
  k.eye = eye;
  const sizes = plan.map((p) => p.size).sort((x, y) => y - x);
  const from = Math.max(AF_NEAR_PX[0], sizes[AF_NEAR_MAX] ?? 0);
  const whole = (p) => (f * AIRCRAFT_M.length) / Math.max(Math.hypot(p.q[0], p.q[1]), AF_PLANE_NEAREST);
  const now = new Set();
  const sides = [[], []];
  for (const p of plan) {
    now.add(p.i);
    let m = k.stands.get(p.i);
    if (!m) k.stands.set(p.i, (m = { held: fresh ? smooth((whole(p) - from) / (AF_NEAR_PX[1] - AF_NEAR_PX[0])) : 0, back: false }));
    if (p.shown >= 0.5) {
      // (In plain view: nearWeights', or easing down to it after keeping more.)
      if (m.back && m.held - KEEP_EASE > p.w) { m.held -= KEEP_EASE; p.w = m.held; p.kept = true; } else { m.held = p.w; m.back = false; }
      continue;
    }
    if (m.held > 0) sides[seen[0] - p.x0 >= p.x1 - seen[1] ? 0 : 1].push([p, m]);
  }
  for (const list of sides) {
    let best = null;
    for (const [p] of list) if (!best || whole(p) > whole(best)) best = p;
    for (const [p, m] of list) {
      if (p !== best) m.held = Math.max(0, m.held - KEEP_EASE);
      m.back = true;
      if (m.held > p.w) { p.w = m.held; p.kept = true; if (p === best) p.keeping = true; }
    }
  }
  for (const i of k.stands.keys()) if (!now.has(i)) k.stands.delete(i);
  return plan;
}

// One layer of aircraft, in drawing order: the wings and engines behind the fuselages, the fuselages
// (white), the wings and engines in front of them, the windows, the fins by colour.
export const PLANE_LAYERS = ['wingsBack', 'planes', 'wingsFront', 'windows'];
export const emptyPlanes = () => ({ wingsBack: '', planes: '', wingsFront: '', windows: '', tails: Array(TAILS).fill('') });
// The plan's aircraft into a layer (emptyPlanes()): `out`, or `fore` for those standing in front of
// the arrival's terminal (inFront(a, l), drawn over it).
export function planePaths(plan, pt, proj, out, fore = null, inFront = null) {
  for (const p of plan) {
    const o = fore && inFront?.(p.s.a, p.s.l) ? fore : out;
    const at = placer(p.s, pt);
    // (A part's outline, cut where it passes under us.)
    const outline = (pts) => hull(clipAhead(pts.map(at), p.near).map(proj));
    const { w } = p;
    // (A wing, its engine and its half of the tailplane in front of the fuselage when nearer than its middle.)
    const put = (pts, front) => { const d = outline(pts); if (front) o.wingsFront += d; else o.wingsBack += d; };
    for (const side of [1, -1]) {
      const front = wingInFront(p, at, side);
      put(wing(side), front);
      if (w > 0) {
        put(tailplane(side, w), front);
        put(engine(side, w), front);
      }
    }
    if (w > 0) {
      o.planes += outline([NOSE, ...BODY_NEAR.flatMap(section)]) + outline([...TAIL_NEAR.flatMap(section), TAIL_TIP]);
      for (const side of [1, -1]) {
        for (const pane of windows(side, w)) {
          const s = clipFace(pane.map(at), p.near).map(proj);
          if (s.length >= 3 && facing(side > 0 ? s : [...s].reverse())) o.windows += face(s);
        }
      }
    } else o.planes += outline([NOSE, ...BODY_FAR.flatMap(section), TAIL_TIP]);
    o.tails[p.i % TAILS] += outline(FIN_POINTS);
  }
}

// The points that say where each aircraft is on the screen (airfieldAnchors, for the scheduler): its
// nose, its tail, its wing tips and roots, its fin's top, and up close (w > 0) the foot of an engine
// and a tip of the tailplane, which grow; PLANE_ANCHORS of them a stand ([x, y] pairs from
// 2 * PLANE_ANCHORS * i), left as they are (NaN) for one not drawn or a point behind us.
export const PLANE_ANCHORS = 9;
const ANCHORS = [NOSE, TAIL_TIP, WING_TIP, [WING_TIP[0], -WING_TIP[1], WING_TIP[2]], [4.5, 1.8, 2.0], [4.5, -1.8, 2.0], [-19.3, 0, AIRCRAFT_M.fin]];
// (What says whether one is in view: those, and its fuselage's outline.)
const VIEW_POINTS = [...ANCHORS, ...BODY_FAR.flatMap(section)];
// Which layers each one is drawn in (out.sig: its wings in front of the fuselage or behind it, and
// over the terminal or under it, inFront as planePaths has it), and where one cut at `near` is: one
// changing means drawing them again.
export function planeAnchorPoints(plan, pt, proj, out, inFront = null) {
  let sig = '';
  for (const p of plan) {
    const at = placer(p.s, pt);
    const pts = ANCHORS.map(at);
    if (p.w > 0) pts.push(at([ENGINE.front, ENGINE.v, ENGINE.h - ENGINE.r * p.w]), at(tailplane(1, p.w)[2]));
    pts.forEach((m, k) => {
      if (!(m[1] > p.near)) return;
      const [x, y] = proj(m);
      out[2 * (PLANE_ANCHORS * p.i + k)] = x;
      out[2 * (PLANE_ANCHORS * p.i + k) + 1] = y;
    });
    // (One cut where it passes under us: its outline there moves with no point of it to follow, so
    // where it is, to a decimetre, says when to draw it again: every frame we move.)
    const cut = VIEW_POINTS.some((m) => !(at(m)[1] > p.near)) ? `@${Math.round(p.q[0] * 10)},${Math.round(p.q[1] * 10)}` : '';
    sig += `${p.i}${wingInFront(p, at, 1) ? 'L' : ''}${wingInFront(p, at, -1) ? 'R' : ''}${inFront?.(p.s.a, p.s.l) ? 'F' : ''}${cut}|`;
  }
  out.sig = sig;
  return out;
}
