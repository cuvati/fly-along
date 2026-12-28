// The two fighters: the third tableau (src/tableaux.js; docs/2026-12-23-fighters-tableau/README.md), and the first
// that moves. Two jets overtake us on the right trailing smoke, settle side by side ahead of us, fly a slow barrel
// roll round each other, and peel off to the left. The movement and the shape are Remy's: "Choice C", its fourth
// version, of the sketch in docs/2026-12-09-fighters-moving/ ("ok im happy with the result", 9 Dec 2026), carried
// across number for number (moving-c.js, shape-tomcat.js). **This is not the place to redesign the flying**:
// tests/fighters.test.mjs holds it to the sketch's own numbers.
//
// What a build changes is how it is drawn. The sketch wrote the whole picture again every frame; here it is built once
// and moved: a jet is one group placed by a transform, its outline rewritten only when the angle we see it from has
// really turned (SEEN_STEP: every frame in the barrel roll, about one frame in five while they sit beside each other), and
// the smoke is soft puffs, each moved by one transform.
//
// A leaf module: it imports nothing. `t` everywhere is the scene's own time, seconds from its start, worked out from the
// flight's own clock by src/tableaux.js, so everything here is the same at the same t, however we got there.
//
// Places are metres round our cockpit: x right, y up, z ahead, we ourselves flying at V0. The picture is the
// windscreen's own (1600 x 500 and what lies beyond it: the side window looks on past x 1600).

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, t) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const lerp = (a, b, k) => a + (b - a) * k;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / Math.hypot(...a));
const to = (v, step) => Math.round(v / step) * step;
const R1 = (v) => Math.round(v * 10) / 10;
const R2 = (v) => Math.round(v * 100) / 100;
const R3 = (v) => Math.round(v * 1000) / 1000;
// Smooth noise in -1..1, the same for the same (t, seed): the wingman's unevenness, the flicker, the smoke's lumps.
const hash = (i, seed) => { const s = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const noise = (t, seed) => { const i = Math.floor(t), k = t - i; return lerp(hash(i, seed), hash(i + 1, seed), k * k * (3 - 2 * k)); };

// --- The flying ----------------------------------------------------------------------------------------------------
// The whole scene, seconds (its first five and its last thirteen are the empty sky: the roar alone, once it has one).
export const FIGHTERS_SECONDS = 54;
// When anything of it can be on a glass: from their coming alongside the side window to their going behind the left
// pillar for good. Outside these nothing is worked out, drawn or noted as seen.
export const FIGHTERS_SEEN = Object.freeze([4.6, 41]);
// Where a sound would go, seconds, for when Remy has chosen it (docs/2026-12-23-fighters-tableau/README.md: there is
// none now): the roar from 0, the afterburners' thump at 6.5, loudest at 8.2, a swell in the roll from 17 to 29, fading
// from 30.5 to nothing at 54.

// Our windscreen as a camera: where straight ahead falls on the picture, and how many px one metre makes at one metre.
const EYE_X = 820, EYE_Y = 150, FOCAL = 1100;
const V0 = 225, G = 9.81; // our speed through the air (m/s, a cruising airliner), gravity
const NEAR = 25;          // nothing nearer than this is drawn
const project = (p) => [EYE_X + (FOCAL * p[0]) / p[2], EYE_Y - (FOCAL * p[1]) / p[2]];

// The pair's middle, as a few smooth easings rather than points to join, so the turns (and the banks, which follow them)
// grow and die away gently. S5: an easing; IS5, IIS5: how far an easing speed, an easing pull, has carried you.
const S5 = (k) => { k = clamp(k); return k * k * k * (k * (6 * k - 15) + 10); };
const IS5 = (u) => (u <= 0 ? 0 : u >= 1 ? u - 0.5 : u ** 6 - 3 * u ** 5 + 2.5 * u ** 4);
const IIS5 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 / 7 + (u * (u - 1)) / 2 : u ** 7 / 7 - u ** 6 / 2 + u ** 5 / 2);
// Sliding in from the right as a real join-up does: a straight converging line, then a roll-out to stop there; rising
// a touch; overtaking at some fifty metres a second, easing to a near-stop ahead of us.
const IN = { t0: 0, d: 5, out: 12, dOut: 5, v: 17, x1: 32 };
const UP = { t0: -4, t1: 17, y0: -44, y1: -33 };
const CLOSE = { t0: 0, d: 17, v: 54.5, drift: 0.5 };
// The turn away to the left (Remy, 9 Dec: "a bit sharper (at least 45 degree)"): into a 55° bank in three seconds,
// and held. TURN: the sideways pull that bank gives.
const OUT = { t0: 30.5, roll: 3, bank: 55, dz: 10, vz: 4, rise: 8 };
const TURN = G * Math.tan(rad(OUT.bank));
const SETTLE = 17, Z_SETTLE = 338;
const slide = (t) => IN.d * IS5((t - IN.t0) / IN.d) - IN.dOut * IS5((t - IN.out) / IN.dOut);
const along = (t) => CLOSE.drift * t + CLOSE.v * (t - CLOSE.d * IS5((t - CLOSE.t0) / CLOSE.d)) + OUT.vz * OUT.dz * IS5((t - OUT.t0) / OUT.dz);
const SLID = slide(SETTLE), ALONG = along(SETTLE);
const middle = (t) => [
  IN.x1 + IN.v * (SLID - slide(t)) - TURN * OUT.roll * OUT.roll * IIS5((t - OUT.t0) / OUT.roll),
  UP.y1 + (UP.y0 - UP.y1) * (1 - S5((t - UP.t0) / (UP.t1 - UP.t0))) + OUT.rise * S5((t - OUT.t0) / 26),
  Z_SETTLE + along(t) - ALONG,
];
// The barrel roll: how far round to the left the pair has gone (°), twelve seconds, slow at both ends.
const ROLL = [17, 29];
const rolled = (t) => { const k = clamp((t - ROLL[0]) / (ROLL[1] - ROLL[0])); return 360 * (k - Math.sin(2 * Math.PI * k) / (2 * Math.PI)); };
// The formation: side by side, the wingman to the right, a little behind and higher. For the roll he steps down and
// out, and both turn round one axis above the lead: the lead on a circle of 13 m, the wingman on one of 34, a beat
// behind and not quite even (Remy: "It does not need to be always perfectly symetric").
const R_LEAD = 13, R_WING = 34, PHI = rad(38);
const LEAD = [-9, 0, 0], WING = [9, 3, -6];
const STEPPED = add(LEAD, [R_WING * Math.sin(PHI), R_LEAD - R_WING * Math.cos(PHI), 0]);
function place(t, wing) {
  if (!wing) return add(middle(t), LEAD);
  const kx = smooth(15.6, 17.4, t) * (1 - smooth(29, 30.8, t)), ky = smooth(15.2, 17, t) * (1 - smooth(30, 31.8, t));
  return add(middle(t), [lerp(WING[0], STEPPED[0], kx), lerp(WING[1], STEPPED[1], ky), WING[2]]);
}
function flown(t, wing) {
  const uneven = wing ? 5 * noise(t * 0.45, 21) * smooth(ROLL[0] - 1, ROLL[0] + 1, t) * (1 - smooth(ROLL[1], ROLL[1] + 2, t)) : 0;
  const roll = rolled(t - (wing ? 0.3 : 0)) + uneven, th = rad(roll), c = Math.cos(th), s = Math.sin(th);
  const axis = add(place(t, false), [0, R_LEAD, 0]), r = sub(place(t, wing), axis);
  return { p: add(axis, [r[0] * c - r[1] * s, r[0] * s + r[1] * c, r[2] + (wing ? 4 * s : 0)]), roll };
}
// A jet's whole state at t: its place, which way its nose (F), its right wing (R) and its top (U) point, its roll
// (°, left positive) and its wings' sweep. It points along its way through the air (our speed plus its own),
// and banks as its path curves: a jet banks to turn (the wingman a beat behind).
export function fighterAt(t, wing = false) {
  const { p, roll } = flown(t, wing);
  const h = 0.08, hb = 0.4, tb = wing ? t - 0.35 : t;
  const v = mul(sub(flown(t + h, wing).p, flown(t - h, wing).p), 1 / (2 * h));
  const b0 = middle(tb - hb), b1 = middle(tb), b2 = middle(tb + hb);
  const acc = mul(add(sub(b2, b1), sub(b0, b1)), 1 / (hb * hb));
  const bank = deg(Math.atan2(-acc[0], G + acc[1])) + roll;
  const path = norm(add(v, [0, 0, V0]));
  const level = norm(cross([0, 1, 0], path)), up = cross(path, level);
  const b = rad(bank), nose = rad(2.5);
  const U0 = sub(mul(up, Math.cos(b)), mul(level, Math.sin(b))), R = add(mul(level, Math.cos(b)), mul(up, Math.sin(b)));
  const F = add(mul(path, Math.cos(nose)), mul(U0, Math.sin(nose))), U = sub(mul(U0, Math.cos(nose)), mul(path, Math.sin(nose)));
  const vm = mul(sub(b2, b0), 1 / (2 * hb));
  return { p, F, U, R, roll: bank, sweep: sweepFor(Math.hypot(vm[1], vm[2] + V0)) };
}
// Where it is on the picture, and how many px a metre of it is.
export function fighterOnGlass(t, wing = false) {
  const st = fighterAt(t, wing), [x, y] = project(st.p);
  return { x, y, z: st.p[2], scale: FOCAL / st.p[2], roll: st.roll, sweep: st.sweep };
}
// The afterburners: lit as they overtake us, out once they have settled.
export const burnerAt = (t) => smooth(6.1, 6.8, t) * (1 - smooth(10.5, 12.5, t));
// How thick the smoke is as it is laid (0 to 1): on as they come alongside, off as they roll into the turn away.
// (Left on in the steep turn it ran out ahead of them on the glass, as if they flew backwards.)
const smokeLaid = (t) => (t < 30.5 ? smooth(6, 8, t) : t < 31.5 ? lerp(1, 0.6, t - 30.5) : lerp(0.6, 0, clamp((t - 31.5) / 1.5)));

// --- The shape -------------------------------------------------------------------------------------------------------
// A generic twin-tail, swing-wing jet: a few flat panels in its own frame (metres; x right, y up, z forward), each a
// plain polygon. Our own numbers, drawn from the outline of a real one, the F-14, that Remy asked for ("I would prefer
// to shape of the planes to look like the F14 tomcat, just to see"). No name, marking or nationality is ever shown.
const mirror = (pts) => pts.map(([x, y, z]) => [-x, y, z]).reverse();
const both = (pts) => [pts, mirror(pts)];
// The body from above (the right half; the left is its mirror), from the side, from behind; the two-seat canopy.
const HALF_PLAN = [[0, 0, 10], [0.5, 0, 8.6], [0.85, 0, 6.6], [1.15, 0, 5.2], [3.35, 0, 0.5], [3.3, 0, -0.9], [2.35, 0, -1.8],
  [2.35, 0, -8.4], [2.1, 0, -9.1], [0.95, 0, -9.1], [0.6, 0, -10.9]];
const PLAN = [...HALF_PLAN, ...mirror(HALF_PLAN).slice(0, -1)];
const SIDE = [[0, 0, 10], [0, 0.45, 8.4], [0, 1.0, 6.6], [0, 1.65, 4.6], [0, 1.5, 2.2], [0, 0.95, 0.4], [0, 0.85, -8.5],
  [0, 0.35, -10.9], [0, 0.05, -10.9], [0, -0.85, -9], [0, -1.05, 1], [0, -0.55, 7.2]];
const BACK = [[-2.35, 0.45, -8], [-2.0, 0.8, -8], [-0.9, 0.9, -8], [-0.55, 1.25, -2], [0.55, 1.25, -2], [0.9, 0.9, -8],
  [2.0, 0.8, -8], [2.35, 0.45, -8], [2.35, -0.45, -8], [2.05, -0.95, -8], [1.05, -0.95, -8], [0.8, -0.45, -8],
  [-0.8, -0.45, -8], [-1.05, -0.95, -8], [-2.05, -0.95, -8], [-2.35, -0.45, -8]];
const CANOPY = [[-0.7, 0.9, 3], [-0.5, 1.5, 3], [0, 1.72, 3], [0.5, 1.5, 3], [0.7, 0.9, 3]];
// One wing swung forward, from above and its thickness from behind; both turn about the pivot.
const PIVOT = [2.75, -0.6], FORWARD = 20;
const WING_TOP = [[2.8, 0.3, -0.1], [9.75, 0.12, -2.63], [9.75, 0.08, -4.0], [2.45, 0.2, -3.4]];
const WING_BACK = [[2.45, 0.6, -3.4], [5.5, 0.38, -3.6], [9.75, 0.15, -4.0], [9.75, -0.02, -4.0], [5.5, -0.08, -3.6], [2.45, -0.25, -3.4]];
const TAIL = [[2.25, -0.1, -6.1], [5.05, -0.25, -9.0], [5.05, -0.25, -10.2], [2.25, -0.1, -9.7]];
const TAIL_BACK = [[2.25, 0.2, -9.7], [5.05, -0.15, -10.2], [5.05, -0.38, -10.2], [2.25, -0.45, -9.7]];
const FIN = [[1.5, 0.85, -3.6], [1.55, 0.85, -8.9], [1.85, 4.1, -9.9], [1.8, 4.1, -8.0]];
const FIN_BACK = [[1.3, 0.85, -8.9], [1.85, 0.85, -8.9], [2.08, 4.1, -9.9], [1.68, 4.1, -9.9]];
const FIXED = [PLAN, SIDE, BACK, CANOPY, ...both(TAIL), ...both(TAIL_BACK), ...both(FIN), ...both(FIN_BACK)];
const NOZZLES = [[-1.55, -0.1, -9.2], [1.55, -0.1, -9.2]];
const TAIL_END = 9.5; // where the smoke is laid, metres behind its middle: between the exhausts
function swing(pts, sweep) {
  const a = rad(sweep - FORWARD), c = Math.cos(a), s = Math.sin(a);
  return pts.map(([x, y, z]) => { const dx = x - PIVOT[0], dz = z - PIVOT[1]; return [PIVOT[0] + dx * c + dz * s, y, PIVOT[1] + dz * c - dx * s]; });
}
// Seen close and well to one side, as they pass the side window (how much: closeBeside, 0 at the windscreen's edge and
// ahead of us), flat cards are not enough: the sides of the engines' boxes and the back behind the canopy are missing, and
// it reads as a goose. So there, and only there, it has them (growing out of the body as it comes into that view)...
const BOX_SIDE = [[2.35, 0.75, 2.9], [2.35, 0.85, -8.6], [2.35, -0.95, -8.6], [2.35, -0.95, 3.6]];
const BOX_TOP = [[0.6, 1.0, 3.2], [2.35, 0.75, 2.9], [2.35, 0.85, -8.6], [0.6, 0.95, -8.6]];
const SPINE = [[0, 1.65, 4.6], [0, 1.55, 1.5], [0, 1.25, -3], [0, 0.9, -8], [0, 0, -8], [0, 0, 4.6]];
const NECK = [[0.95, 0.75, 5.8], [1.15, 0.8, 2], [1.15, -0.8, 2], [0.95, -0.5, 6.4]];
const closeBeside = (st) => smooth(0.66, 0.85, st.p[0] / st.p[2]);
const besidePanels = (k) => [...both(BOX_SIDE), ...both(BOX_TOP), SPINE, ...both(NECK)].map((pts) => pts.map(([x, y, z]) => [x * k, y * k, z]));
// ...and its wings, tailplane and the engines' end face a tone lighter, so they stand out from the body.
// (The near ones only, its left: the body stands before the others.)
const facetsAt = (sweep) => [mirror(swing(WING_TOP, sweep)), mirror(TAIL)];
const panelsAt = (sweep) => [...FIXED, ...both(swing(WING_TOP, sweep)), ...both(swing(WING_BACK, sweep))];
// Its wings swing by themselves with its speed (m/s): forward below about three-quarters of the speed of sound, back to
// about 60° near it. So they are swept as they overtake us and swing out as they slow to fly beside us.
const SOUND = 295;
function sweepFor(speed) {
  const k = clamp((speed / SOUND - 0.74) / (0.95 - 0.74));
  return FORWARD + 42 * k * k * (3 - 2 * k);
}

// --- What is seen ----------------------------------------------------------------------------------------------------
// The angle we see a jet from, in steps too small to see (a wingtip moves by about a tenth of a px a step), so its outline
// is worked out again only when it has really turned: its axes, the way it lies from our eye, its distance, its sweep.
const SEEN_STEP = Object.freeze({ axis: 1 / 256, way: 1 / 128, far: 4, sweep: 0.5 });
function seen(st) {
  const axis = (a) => a.map((v) => to(v, SEEN_STEP.axis));
  const R = axis(st.R), U = axis(st.U), F = axis(st.F);
  const u = to(st.p[0] / st.p[2], SEEN_STEP.way), v = to(st.p[1] / st.p[2], SEEN_STEP.way), far = to(st.p[2], SEEN_STEP.far), sweep = to(st.sweep, SEEN_STEP.sweep);
  // A point of the jet on the glass, in metres at the jet's own distance, from its middle (y down): in perspective.
  const at = ([x, y, z]) => {
    const d = [R[0] * x + U[0] * y + F[0] * z, R[1] * x + U[1] * y + F[1] * z, R[2] * x + U[2] * y + F[2] * z];
    const k = 1 / (1 + d[2] / far);
    return [(d[0] - d[2] * u) * k, -(d[1] - d[2] * v) * k];
  };
  const beside = to(closeBeside(st), 1 / 32);
  return { beside, key: [...R, ...U, u, v, far, sweep, beside].map((n) => Math.round(n * 256)).join(), at, sweep };
}
// Its outline: every panel as one path, all wound the same way, so where they overlap nothing is cut out.
function outline({ at }, panels) {
  let d = '';
  for (const panel of panels) {
    let pts = panel.map(at);
    if (pts.reduce((a, [x, y], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return a + x * y2 - x2 * y; }, 0) < 0) pts = pts.reverse();
    d += `M${pts.map(([x, y]) => `${R2(x)} ${R2(y)}`).join('L')}Z`;
  }
  return d;
}
// The hot air: three thin, faint, wavering lines behind the exhausts, back along the way it flies, uneven in length, where
// the smoke has not formed yet (and all there is once it is off). [metres off its middle, how far back they reach].
const HOT_AIR = Object.freeze([[-1.55, 24], [0.2, 17], [1.55, 21]]);
const HOT_AIR_FROM = 11.5;
function hotAir({ at }, t, seed) {
  let d = '';
  HOT_AIR.forEach(([x, reach], i) => {
    for (let j = 0; j <= 7; j++) {
      const back = (reach * j) / 7, sway = (0.05 + 0.014 * back) * Math.sin(back * 0.26 - t * 5 + i * 2.1 + noise(t * 0.8 + i, seed));
      const [u, v] = at([x + sway, -0.1 + sway * 0.6, -HOT_AIR_FROM - back]);
      d += `${j ? 'L' : 'M'}${R2(u)} ${R2(v)}`;
    }
  });
  return d;
}

// The smoke: laid in the air behind each tail and left there, so, as we fly on into it, it streams back towards us and
// past, widening and thinning. We meet it about a second and a half after it is laid.
//
// It is drawn as soft puffs along the way it lies, each a round fade stretched to reach its neighbours, so it is soft right
// across and along, however wide (the sketch's nested outlines, four, then six here, showed as streaks with stepped edges
// where it is widest, and began a length behind the jet). A puff is one transform and one opacity, never an outline.
const HELD = 0.4;
const PUFFS = 18, AGE_MAX = 1.45;
const LONG = 1.35, ACROSS = 1.35; // half as long as from one puff to the next but one, times this; half as wide as its width, times this
// Where the picture shows any of it, with room for a bank, the side window and the full view.
const SEEN_BOX = Object.freeze({ x0: -700, x1: 2700, y0: -900, y1: 1150 });
export function smokeAt(t, wing = false) {
  if (t < 6 || t > 33 + AGE_MAX) return null;
  const pts = [], seed = wing ? 2 : 1;
  for (let i = 0; i <= PUFFS; i++) {
    const a = AGE_MAX * (i / PUFFS) ** 1.6, tau = t - a, laid = smokeLaid(tau), st = fighterAt(tau, wing);
    // (Laid between the exhausts, it sinks, spreads and wanders a touch while we come up to it.)
    const p = add(sub(st.p, mul(st.F, TAIL_END)), [noise(tau * 0.7 + a, seed) * 1.5 * a, -1.2 * a + noise(tau * 0.6, seed + 3) * a, -V0 * a]);
    if (p[2] < NEAR) break;
    const [x, y] = project(p);
    // (A little lumpy, as smoke is: the lumps are laid with it, so they travel with it.)
    const w = (FOCAL * (1 + 1.3 * a) * (1 + 0.28 * noise(tau * 1.7, seed + 9))) / p[2];
    // (op: how thick it is. held: the same, thinning later towards its far end, for where the sky behind is as bright as it is
    // and its last third would be lost.)
    const thick = laid * lerp(0.45, 1, smooth(0, 0.08, a)), thin = Math.min(1, (18 / w) ** 0.7) * (1 - smooth(1.1, AGE_MAX, a)) * smooth(NEAR + 15, 120, p[2]);
    pts.push({ x, y, w, op: thick * thin, held: thick * thin ** HELD });
  }
  return pts.length < 3 || Math.max(...pts.map((q) => q.op)) < 0.01 ? null : pts;
}
// The i-th puff (of every `step`-th): its middle, half its length along the way the smoke lies there, and half its width square to that.
export function puffAt(pts, i, step = 1) {
  const q = pts[i], a = pts[Math.max(0, i - step)], b = pts[Math.min(pts.length - 1, i + step)];
  const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, wide = q.w * ACROSS, long = Math.max(wide, (l / (a === q || b === q ? 1 : 2)) * LONG);
  return { x: q.x, y: q.y, ax: (dx / l) * long, ay: (dy / l) * long, bx: (-dy / l) * wide, by: (dx / l) * wide };
}
// How strong: the pale puffs, a little less over what is dark (the sea, the high sky), where pale stands out most; and the
// dusky ones under them, on the shaded side below, only where the sky behind is as bright as the smoke and would hide it.
const PALE = 0.32, SEA = 1.2, SHADE = 0.42, SHADE_EVERY = 2, SHADE_DOWN = 0.38;
// The sky's four colours, top to horizon, stand at these heights over the horizon (windscreen-art.js SKY_STOPS).
const SKY_AT = Object.freeze([240, 152, 78, 24]);
const lum = (c) => { const [r, g, b] = hex(c); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
export function brightBehind(y, horizon, sky) {
  const h = horizon - y;
  if (h <= -6) return 0;
  let i = 0;
  while (i < 3 && h < SKY_AT[i + 1]) i++;
  const v = i === 3 || h >= SKY_AT[0] ? sky[i] : lerp(sky[i + 1], sky[i], (h - SKY_AT[i + 1]) / (SKY_AT[i] - SKY_AT[i + 1]));
  return smooth(0.4, 0.72, v) * smooth(-6, 6, h);
}

// --- The art, built once, and the drawing ----------------------------------------------------------------------------
// Colours: the sketch's (scene1/tableaux.json, fighters.colours), but the two that belong to the air: the thin haze round
// each jet is half the sky behind it, and the smoke is lit as the family's own clouds are.
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => { const [x, y] = [hex(a), hex(b)]; return `#${x.map((v, i) => Math.round(lerp(v, y[i], k)).toString(16).padStart(2, '0')).join('')}`; };
let built = 0; // (each windscreen's fades have their own names: a page may show several)
export function fightersArt(make, n, cfg, defs, parent) {
  const k = cfg.colours, id = `tab-fighters-${++built}`;
  n.tabFighters = make('g', { display: 'none' }, parent);
  // The smoke, under both jets.
  // (A puff's fade: a cosine squared, so puffs that overlap add up to an even band.)
  const soft = (name) => {
    const fade = make('radialGradient', { id: `${id}-${name}` }, defs);
    return [0, 1, 2, 3, 4, 5, 6].map((i) => make('stop', { offset: R3(i / 6), 'stop-color': k.smoke, 'stop-opacity': R3(Math.cos((Math.PI * i) / 12) ** 2) }, fade));
  };
  n.tabFightersFades = { pale: soft('pale'), shade: soft('shade') };
  const puffs = (name, count, parentNode) => Array.from({ length: count }, () => make('ellipse', { cx: 0, cy: 0, rx: 1, ry: 1, fill: `url(#${id}-${name})`, display: 'none' }, parentNode));
  n.tabFightersSmoke = [0, 1].map(() => {
    const node = make('g', { display: 'none' }, n.tabFighters);
    return { node, shade: puffs('shade', Math.floor(PUFFS / SHADE_EVERY) + 1, node), pale: puffs('pale', PUFFS + 1, node) };
  });
  // The jets, in a group of their own: whichever is further away is drawn first.
  n.tabFightersPair = make('g', {}, n.tabFighters);
  n.tabFightersJets = [0, 1].map(() => {
    const node = make('g', { display: 'none' }, n.tabFightersPair);
    const haze = make('path', { d: '', 'fill-opacity': 0.45, 'stroke-opacity': 0.45, 'stroke-width': 0.55, 'stroke-linejoin': 'round' }, node);
    const body = make('path', { d: '', fill: k.body, stroke: k.body, 'stroke-width': 0.12, 'stroke-linejoin': 'round' }, node);
    const facets = make('path', { d: '', display: 'none' }, node), endFace = make('path', { d: '', display: 'none' }, node);
    const hotAirLines = make('path', { d: '', fill: 'none', 'stroke-width': 0.26, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, node);
    // Each exhaust, one nozzle wide: its glow, the afterburner's flame (a unit long, pointing along x), its ring and fire.
    const nozzles = NOZZLES.map(() => {
      const g = make('g', {}, node);
      const oval = (r, attrs) => make('ellipse', { cx: 0, cy: 0, rx: r, ry: R3(r * 0.84), ...attrs }, g);
      for (const r of [1.4, 1.18]) oval(r, { fill: k.glow, 'fill-opacity': 0.11 });
      const flame = make('g', { display: 'none' }, g);
      make('path', { d: 'M0 -0.82L1 0L0 0.82Z', fill: k.flame, 'fill-opacity': 0.8 }, flame);
      make('path', { d: 'M0 -0.55L0.62 0L0 0.55Z', fill: k.burn, 'fill-opacity': 0.95 }, flame);
      oval(0.86, { fill: k.body });
      return { g, flame, core: oval(0.79, { fill: k.core }), hot: oval(0.4, { fill: k.hot }) };
    });
    return { node, haze, body, facets, endFace, hotAirLines, nozzles, key: null };
  });
  n.tabFightersShimmer = cfg.shimmer ?? 0;
  n.tabFightersOrder = null;
  n.tabFightersDrawn = null;
}
// The moment that is drawn at t. As they rush in and sweep out, every frame; between (SLOW), where they move at most a few
// px a step, thirty times a second of flight: half the redrawing, and the frames in which the quiet cruise writes nothing
// stay free (measured: docs/performance-measurements.md, 23 Dec 2026).
const SLOW = Object.freeze([10, 34]), SLOW_RATE = 30;
export const drawnAt = (t) => (t > SLOW[0] && t < SLOW[1] ? Math.floor(t * SLOW_RATE + 1e-6) / SLOW_RATE : t);
// The frame: s is src/tableaux.js's (amount, t, colours), c the light's colours, h the windscreen's set and show. Only
// what has changed is written.
export function drawFighters(n, s, c, { set, show }) {
  if (!show(n.tabFighters, s ? s.amount : 0)) return;
  const t = drawnAt(s.t), k = s.colours, key = `${t} ${s.horizon} ${c.sky1} ${c.sky2} ${c.sky3} ${c.cloud}`;
  if (key === n.tabFightersDrawn) return;
  n.tabFightersDrawn = key;
  const hazeFill = mix(k.body, mix(c.sky2 ?? k.smoke, c.sky3 ?? k.smoke, 0.5), 0.54);
  const warmAir = mix(c.sky3 ?? k.smoke, '#FFFFFF', 0.5);
  const smokeFill = mix(k.smoke, c.cloud ?? k.smoke, 0.5), shadeFill = mix(mix(c.sky1 ?? k.smoke, c.sky2 ?? k.smoke, 0.35), k.body, 0.15);
  for (const stop of n.tabFightersFades.pale) set(stop, 'stop-color', smokeFill);
  for (const stop of n.tabFightersFades.shade) set(stop, 'stop-color', shadeFill);
  const horizon = s.horizon ?? 300, sky = [c.sky0, c.sky1, c.sky2, c.sky3].map((v) => lum(v ?? k.smoke));
  const states = [fighterAt(t, false), fighterAt(t, true)];
  const inView = states.map((st) => { const x = st.p[2] > NEAR ? project(st.p)[0] : Infinity; return x > SEEN_BOX.x0 && x < SEEN_BOX.x1; });
  n.tabFightersSmoke.forEach((m, i) => {
    const pts = inView[i] ? smokeAt(t, i === 1) : null;
    set(m.node, 'display', pts ? 'inline' : 'none');
    if (!pts) return;
    const puff = (node, j, op, down, step) => {
      const q = pts[j], on = op > 0.004 && q.x > SEEN_BOX.x0 && q.x < SEEN_BOX.x1 && q.y > SEEN_BOX.y0 && q.y < SEEN_BOX.y1;
      set(node, 'display', on ? 'inline' : 'none');
      if (!on) return;
      const e = puffAt(pts, j, step);
      set(node, 'transform', `matrix(${R1(e.ax)} ${R1(e.ay)} ${R1(e.bx)} ${R1(e.by)} ${R1(e.x)} ${R1(e.y + down * q.w)})`);
      set(node, 'opacity', R3(op));
    };
    const bright = pts.map((q) => brightBehind(q.y, horizon, sky));
    // (Going off in the last turn, what lies over the sea goes first: pale shafts left there alone would look like light.)
    const overDark = SEA * (1 - smooth(32, 33, t));
    m.pale.forEach((node, j) => puff(node, j, pts[j] ? PALE * lerp(pts[j].op * overDark, pts[j].held, bright[j]) : 0, 0, 1));
    m.shade.forEach((node, j) => { const at = j * SHADE_EVERY; puff(node, at, pts[at] ? SHADE * pts[at].held * bright[at] : 0, SHADE_DOWN, SHADE_EVERY); });
  });
  n.tabFightersJets.forEach((jet, i) => {
    const st = states[i];
    set(jet.node, 'display', inView[i] ? 'inline' : 'none');
    if (!inView[i]) return;
    const [x, y] = project(st.p), scale = FOCAL / st.p[2];
    set(jet.node, 'transform', `translate(${R2(x)} ${R2(y)}) scale(${R3(scale)})`);
    const view = seen(st);
    if (jet.key !== view.key) {
      jet.key = view.key;
      const d = outline(view, [...panelsAt(view.sweep), ...(view.beside > 0 ? besidePanels(view.beside) : [])]);
      set(jet.haze, 'd', d);
      set(jet.body, 'd', d);
      if (view.beside > 0) {
        set(jet.facets, 'd', outline(view, facetsAt(view.sweep)));
        set(jet.endFace, 'd', outline(view, [BACK]));
      }
      set(jet.facets, 'display', view.beside > 0 ? 'inline' : 'none');
      set(jet.endFace, 'display', view.beside > 0 ? 'inline' : 'none');
      set(jet.facets, 'opacity', R2(0.3 * view.beside));
      set(jet.endFace, 'opacity', R2(0.14 * view.beside));
    }
    set(jet.haze, 'fill', hazeFill);
    set(jet.haze, 'stroke', hazeFill);
    set(jet.facets, 'fill', hazeFill);
    set(jet.endFace, 'fill', k.glow);
    // (Only from further off: close by, in the side window, thin lines read as scratches on the glass.)
    const warm = R2(n.tabFightersShimmer * (1 - smooth(3.5, 4.5, scale)));
    set(jet.hotAirLines, 'display', warm > 0 ? 'inline' : 'none'); // (off as the file ships: fighters.shimmer)
    if (warm > 0) {
      set(jet.hotAirLines, 'd', hotAir(view, t, i ? 7 : 3));
      set(jet.hotAirLines, 'stroke', warmAir);
      set(jet.hotAirLines, 'stroke-opacity', warm);
    }
    // The exhausts: brighter seen square from behind and the right way up; a slow flicker, a little more when lit.
    const seed = i ? 7 : 3, lit = burnerAt(i ? t - 0.12 : t);
    const facing = Math.max(0.6, dot(st.F, norm(st.p))), upright = 0.5 + 0.5 * Math.max(0, Math.cos(rad(st.roll)));
    const hot = to(Math.max(lit, 0.45 * upright), 0.05), size = Math.max(0.8 / scale, 0.41 * Math.sqrt(facing) * (0.55 + 0.45 * upright));
    jet.nozzles.forEach((z, j) => {
      const [zx, zy] = view.at(NOZZLES[j]);
      const r = size * (1 + noise(t * 9 + j * 3.1, seed * 10 + j) * (0.05 + 0.08 * lit));
      set(z.g, 'transform', `translate(${R2(zx)} ${R2(zy)}) scale(${R2(r)})`);
      set(z.core, 'fill', mix(k.core, k.burn, hot));
      set(z.hot, 'fill', mix(k.hot, '#FFF6DC', hot));
      set(z.flame, 'display', lit > 0.02 ? 'inline' : 'none');
      if (lit > 0.02) {
        // (Back along the way it flies, at least two and a half nozzle widths long on the glass.)
        const [ex, ey] = view.at(add(NOZZLES[j], [0, 0, -8])), dx = ex - zx, dy = ey - zy, l = Math.hypot(dx, dy) || 1;
        const long = Math.max(l * (1 + 0.25 * noise(t * 14 + j, seed + 5)), 5.2 * r) * lit / r;
        set(z.flame, 'transform', `matrix(${R2((dx / l) * long)} ${R2((dy / l) * long)} ${R2(-dy / l)} ${R2(dx / l)} 0 0)`);
        set(z.flame, 'opacity', R2(lit));
      }
    });
  });
  // The further jet first, so in the roll the nearer one passes in front.
  const order = states[1].p[2] >= states[0].p[2] ? '1,0' : '0,1';
  if (order !== n.tabFightersOrder) {
    n.tabFightersOrder = order;
    for (const i of order.split(',')) n.tabFightersPair.append(n.tabFightersJets[i].node);
  }
}
