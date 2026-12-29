// The PFD (primary flight display), the captain's and the PM's main instrument: the attitude
// (blue sky over brown ground), the speed tape on the left, the altitude tape and the vertical
// speed on the right, the heading strip at the bottom, and the FMA (flight mode annunciator) across the top.
// On the approach: the ILS deviation scales, the radio altitude, the minimum, VAPP and VLS.
// pfdParams() is pure: every number and string the display shows. createPfd() draws it.
import { fma, ILS_RANGE_NM } from '../fma.js';
import { tas } from '../route.js';
import { aircraftOf } from '../aircraft.js';
import { airPitch, approachWanted, goAroundPitch } from '../attitude.js';

// Drawn in a 400 x 300 box: the screens on this layout are a little wider than tall.
export const WIDTH = 400;
export const HEIGHT = 300;
export const PX_PER_DEG = 4; // attitude: the horizon moves 4 px per degree of pitch
export const PX_PER_KT = 4; // speed tape
export const PX_PER_FT = 0.1; // altitude tape
const PX_PER_HDG = 5; // heading strip
export const COLORS = {
  green: '#3ddc84', cyan: '#4fc3f7', amber: '#ffb000', magenta: '#ff4fd8', white: '#f5f7fa',
  yellow: '#ffe14d', sky: '#2f6fd0', ground: '#7a4a20', tape: '#363c44', scale: '#c9d1da',
};
export const FONT = "'SF Mono', ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

// Pitch, the windscreen's (src/attitude.js, shared): level on the ground; after rotation the nose
// comes up to about 10° in 3 s, then settles to the air's attitude by the climb or descent rate, the
// approach's eased in (approach: 0 to 1, createApproachFollower's, or at once without one); in the
// flare up to 2.5° more from 35 ft down; after touchdown 5° coming down over 4 s.
export const TOUCHDOWN_PITCH = 5;
const FLARE_FROM_FT = 35;
function pitchOf(s, approach = approachWanted(s)) {
  if (s.touchdown && !s.airborne) return TOUCHDOWN_PITCH * (1 - smooth((s.t - s.touchdownT) / 4));
  if (!s.rotated) return 0;
  const vs = s.vs ?? 0;
  let flying;
  if (s.airborne && s.flare) flying = 2.5 + 2.5 * smooth((FLARE_FROM_FT - s.radioAlt) / 25);
  else flying = airPitch(vs, approach) + goAroundPitch(s);
  const since = Math.max(0, s.t - s.rotateT);
  const rotation = 10 * smooth(since / 3);
  return rotation + (flying - rotation) * smooth((since - 8) / 12);
}

// The ILS: a dot is 18 px on the deviation scales, which run to 2 dots either side.
export const DOT_PX = 18;
// The radio altitude as shown: to 10 ft above 50 ft, to 5 ft above 10 ft, then to the foot.
export function radioAltText(ft) {
  const step = ft >= 50 ? 10 : ft >= 10 ? 5 : 1;
  return String(Math.round(ft / step) * step);
}
// VLS (the lowest selectable speed, the top of the amber strip) from VAPP and the flaps lever: the
// aircraft's table (flaps.vlsOverVapp, src/aircraft.js), shown only in the arrival. A position not
// in it counts as flaps up.

// On the approach: the scales, the minimum, VAPP and VLS. LOC or APPR pressed shows the localizer
// scale (in the air and on the roll-out), APPR the glide slope scale too (in the air); a diamond
// only within the ILS's range. The minimum ("BARO 490") while LOC or APPR is pressed, in the air.
// VAPP is the speed target with APPR pressed and the flaps in the landing position (the lever's
// last: FULL). VLS from the top of descent on.
function approachParams(s, flight) {
  const c = s.controls;
  const { flaps, vlsOverVapp } = aircraftOf(s);
  const vlsOver = vlsOverVapp[c.flaps] ?? vlsOverVapp[flaps[0]];
  const arrival = flight.arrival ?? {};
  const pressed = c.loc === 'on' || c.appr === 'on';
  const inRange = s.toGo <= ILS_RANGE_NM;
  const locShown = pressed && (s.airborne || s.touchdown);
  const gsShown = c.appr === 'on' && s.airborne;
  const da = arrival.decisionAltitude;
  const arriving = s.airborne && arrival.vapp && s.toGo <= (flight.todToGo ?? Infinity);
  return {
    ils: {
      loc: locShown, gs: gsShown,
      locDots: locShown && inRange ? clamp(s.locDev ?? 0, -2, 2) : null,
      gsDots: gsShown && inRange ? clamp(s.gsDev ?? 0, -2, 2) : null,
    },
    radioAlt: s.airborne && s.radioAlt < 2500 ? radioAltText(s.radioAlt) : null,
    minimum: pressed && s.airborne && da ? { label: 'BARO', value: String(da), reached: s.altitude < da } : null,
    vapp: s.airborne && c.appr === 'on' && flaps.length && c.flaps === flaps.at(-1) && arrival.vapp ? arrival.vapp : null,
    vls: arriving && vlsOver !== undefined ? arrival.vapp + vlsOver : null,
  };
}

// The V/S scale is squeezed like the real one: marks at 1, 2 and 6 thousand ft/min. Px up from the centre.
export function vsOffset(vs) {
  const a = Math.min(6000, Math.abs(vs));
  const y = a <= 1000 ? a * 0.026 : a <= 2000 ? 26 + (a - 1000) * 0.016 : 42 + (a - 2000) * 0.0055;
  return vs < 0 ? -y : y;
}

// Mach number, shown under the speed tape once above Mach .50 (true airspeed over the speed of sound).
function machOf(s) {
  const kelvin = Math.max(216.65, 288.15 - (1.98 * s.altitude) / 1000);
  const m = tas(s.speed, s.altitude) / (661.47 * Math.sqrt(kelvin / 288.15));
  return m >= 0.5 ? m.toFixed(2).replace(/^0/, '') : null;
}

// Turbulence: the attitude trembles by up to 1.2° in pitch and roll, and the speed tape by about
// 3 kt, scaled by how rough the air is (the systems' bumps, -1 to 1).
export const BUMP_DEG = 1.2;
export const BUMP_KT = 3;
function tremble(s) {
  const rough = Number(s.turbulence) || 0;
  if (rough <= 0) return { pitch: 0, roll: 0, speed: 0 };
  return { pitch: rough * (s.bump ?? 0) * BUMP_DEG, roll: rough * (s.bumpRoll ?? 0) * BUMP_DEG, speed: rough * (s.bump ?? 0) * BUMP_KT };
}

const bankOf = (s, view) => (Number.isFinite(view.bank) ? view.bank : Number(s.bank) || 0);
// The speed trend: a yellow arrow from the speed reference line to where the speed will be in 10 s,
// shown once that is more than 2 kt away (and the speed is on the tape, from 30 kt).
export const TREND_MIN_KT = 2;
const trendOf = (s) => {
  const trend = Number(s.speedTrend) || 0;
  return Math.abs(trend) > TREND_MIN_KT && s.speed >= 30 ? trend : null;
};
// The bank to draw, frame by frame: it follows the systems' (which moves in 0.1 s steps of up to
// 0.5°) at a little over their 5° a second roll rate, so the horizon rolls smoothly; a jump snaps.
export function createBankFollower(rate = 6.25) {
  let shown = null;
  return (state, dt) => {
    const target = Number(state.bank) || 0;
    if (shown === null || Math.abs(target - shown) > 3) return (shown = target);
    const step = rate * Math.max(0, dt);
    return (shown += Math.max(-step, Math.min(step, target - shown)));
  };
}

// The baro setting, as the FCU's window and the PFD under its tape show it: STD, or the QNH set. Where the arrival's altimeter is in inches
// (flight.json arrival.pressureUnit "inHg": Canada) it shows inches once it is the arrival's setting,
// past the top of descent (toGo at or under todToGo): 1009 hPa as 29.80 (Remy, 26 Nov 2026: "Yes,
// show 29.80"). Likewise a departure set in inches (flight.json departurePressureUnit "inHg": leaving
// Montreal for New York; Remy, 26 Nov 2026: "Yes, altimeter in inches"), short of the top of descent.
// Every other flight, and the other end of these, in hectopascals as before.
export const HPA_PER_INHG = 33.8639;
export function baroText(baro, s, flight) {
  if (baro === 'std') return 'STD';
  const known = Number.isFinite(s?.toGo) && Number.isFinite(Number(flight?.todToGo));
  const pastTod = known && s.toGo <= Number(flight.todToGo);
  const inches = known && (pastTod ? flight?.arrival?.pressureUnit === 'inHg' : flight?.departurePressureUnit === 'inHg');
  return inches ? `QNH ${(Number(flight.qnh) / HPA_PER_INHG).toFixed(2)}` : `QNH ${flight.qnh}`;
}

// view: { flight } for the V-speeds and the QNH; bank: the followed bank; approach: the approach's
// attitude eased in (createApproachFollower, src/attitude.js); track: the heading to show on the heading strip
// (followed frame by frame, the same as the ND's; the systems' heading if not given).
export function pfdParams(s, view = {}) {
  const flight = view.flight ?? {};
  const track = view.track ?? s.heading ?? s.track;
  const shake = tremble(s);
  // The air of the day's small corrections (systems bankWobble, pitchWobble) on top: 0 on the ground.
  const pitch = pitchOf(s, view.approach ?? approachWanted(s)) + shake.pitch + (Number(s.pitchWobble) || 0);
  const speed = s.speed + shake.speed;
  const f = fma(s);
  const appr = approachParams(s, flight);
  const landed = Boolean(s.touchdown && !s.airborne);
  return {
    dark: !s.powered,
    // The bank in a turn (right positive; view.bank: followed between the systems' steps), plus the bumps.
    pitch, roll: bankOf(s, view) + shake.roll + (Number(s.bankWobble) || 0), bank: bankOf(s, view),
    horizonOffset: pitch * PX_PER_DEG,
    speed: Math.round(speed),
    speedOffset: speed * PX_PER_KT,
    rawSpeed: speed,
    speedTrend: trendOf(s),
    // After touchdown: no speed target, and no V-speeds (they are for the take-off).
    targetSpeed: landed ? null : appr.vapp ?? (s.targetSpeed > 0 ? Math.round(s.targetSpeed) : null),
    vspeeds: !s.airborne && !landed && flight.v1 ? [flight.v1, flight.vr, flight.v2] : null,
    mach: machOf(s),
    altitude: Math.round(s.altitude / 10) * 10,
    altOffset: s.altitude * PX_PER_FT,
    rawAltitude: s.altitude,
    selectedAltitude: s.targetAltitude > 0 ? s.targetAltitude : null,
    baro: baroText(s.controls.baro, s, { ...flight, qnh: flight.qnh ?? 1013 }),
    vs: Math.round(s.vs),
    vsOffset: vsOffset(s.vs),
    heading: ((Math.round(track) % 360) + 360) % 360,
    track,
    fma: f,
    armed: f.armed, // the FMA's second row, in cyan: the modes armed to come next
    ...appr,
    athrArmed: s.controls.athr === 'on' && f.cols[0] === 'MAN FLX', // armed (cyan) until the thrust leaves FLX
    fd: s.controls.fd === 'on',
  };
}

// --- Browser drawing -------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const R = (x) => Math.round(x * 10) / 10;
const CX = 180; // attitude centre
const CY = 160;
const ATT = { x: 84, y: 68, w: 192, h: 184 }; // attitude window
const SPD = { x: 6, w: 66 }; // speed tape (left)
const ALT = { x: 290, w: 50 }; // altitude tape (right)
const TAPE_TOP = 68;
const TAPE_BOTTOM = 252;
const HDG = { x: 84, y: 262, w: 192, h: 34 }; // heading strip (bottom)
const VSI = { x: 374, w: 24 }; // vertical speed (right edge)
const FMA_COLS = [0, 94, 182, 270, 330, 400]; // thrust, vertical, lateral, approach, engagement
const ILS = { locY: 243, gsX: 266 }; // the localizer scale under the aircraft, the glide slope scale to its right
const RA_Y = 235; // the radio altitude, under the aircraft symbol
const LADDER_BOTTOM = RA_Y - 22; // the pitch ladder stops just above the radio altitude's digits
const FMA_ROWS = [21, 41, 61];

export function svgBuilder(doc) {
  return (parent, tag, attrs = {}, text) => {
    const node = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    parent?.append(node);
    return node;
  };
}

// Sets an attribute (or the text, with attr '#text') only when it changes.
export function attrCache() {
  const cache = new WeakMap();
  return (node, attr, value) => {
    let c = cache.get(node);
    if (!c) cache.set(node, (c = {}));
    const v = typeof value === 'number' ? String(R(value)) : String(value);
    if (c[attr] === v) return;
    c[attr] = v;
    if (attr === '#text') node.textContent = v;
    else node.setAttribute(attr, v);
  };
}

const arcPoint = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];

function buildAttitude(add, svg) {
  const defs = add(svg, 'defs');
  const clip = add(defs, 'clipPath', { id: 'pfd-att-clip' });
  add(clip, 'rect', { x: ATT.x, y: ATT.y, width: ATT.w, height: ATT.h, rx: 8 });
  const window = add(svg, 'g', { 'clip-path': 'url(#pfd-att-clip)' });
  const horizon = add(window, 'g');
  // The pitch ladder shows only in the middle of the window, clear of the roll scale above and of
  // the radio altitude and the localizer scale below (so the climbing height reads cleanly after
  // lift-off, nose up, with the ladder's lower bars underneath it).
  const ladderClip = add(defs, 'clipPath', { id: 'pfd-ladder-clip' });
  add(ladderClip, 'rect', { x: ATT.x, y: CY - 64, width: ATT.w, height: LADDER_BOTTOM - (CY - 64) });
  const ladderGroup = add(add(window, 'g', { 'clip-path': 'url(#pfd-ladder-clip)' }), 'g');
  add(horizon, 'rect', { x: -400, y: CY - 1000, width: 1200, height: 1000, fill: COLORS.sky });
  add(horizon, 'rect', { x: -400, y: CY, width: 1200, height: 1000, fill: COLORS.ground });
  add(horizon, 'line', { x1: -400, y1: CY, x2: 800, y2: CY, stroke: COLORS.white, 'stroke-width': 1.8 });
  // Pitch ladder: long bars every 10°, medium every 5°, short every 2.5°, numbers at 10 and 20.
  let ladder = '';
  for (let p = -30; p <= 30; p += 2.5) {
    if (p === 0) continue;
    const half = p % 10 === 0 ? 26 : p % 5 === 0 ? 14 : 7;
    ladder += `M${CX - half} ${R(CY - p * PX_PER_DEG)}H${CX + half}`;
    if (p % 10 === 0) {
      for (const [x, anchor] of [[CX - half - 5, 'end'], [CX + half + 5, 'start']]) {
        add(ladderGroup, 'text', { x, y: R(CY - p * PX_PER_DEG + 7), 'text-anchor': anchor, fill: COLORS.white, 'font-size': 20 }, String(Math.abs(p)));
      }
    }
  }
  add(ladderGroup, 'path', { d: ladder, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });

  // Roll scale at the top (fixed), with the yellow roll index and the sky pointer.
  const r = 80;
  const [ax, ay] = arcPoint(CX, CY, r, -45);
  const [bx, by] = arcPoint(CX, CY, r, 45);
  let scale = `M${R(ax)} ${R(ay)}A${r} ${r} 0 0 1 ${R(bx)} ${R(by)}`;
  for (const [deg, len] of [[-45, 6], [-30, 10], [-20, 6], [-10, 6], [10, 6], [20, 6], [30, 10], [45, 6]]) {
    const [x0, y0] = arcPoint(CX, CY, r, deg);
    const [x1, y1] = arcPoint(CX, CY, r + len, deg);
    scale += `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`;
  }
  // The scale turns with the horizon in a bank; the yellow index above it stays with the aircraft,
  // so the bank reads where the index meets the scale.
  const rollScale = add(window, 'path', { d: scale, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  add(svg, 'path', { d: `M${CX - 7} ${CY - r - 12}L${CX + 7} ${CY - r - 12}L${CX} ${CY - r - 2}Z`, fill: COLORS.yellow });
  const skyPointer = add(svg, 'path', { d: `M${CX} ${CY - r + 2}L${CX - 7} ${CY - r + 12}L${CX + 7} ${CY - r + 12}Z`, fill: 'none', stroke: COLORS.yellow, 'stroke-width': 1.8 });

  // Flight director bars (green, when the FDs are on), then the fixed aircraft symbol (yellow on black).
  const fd = add(svg, 'path', { d: `M${CX} ${CY - 56}V${CY + 56}M${CX - 56} ${CY}H${CX + 56}`, stroke: COLORS.green, 'stroke-width': 2.4, fill: 'none' });
  const wing = (s) => `M${CX + s * 74} ${CY - 3}H${CX + s * 30}V${CY + 13}H${CX + s * 36}V${CY + 3}H${CX + s * 74}Z`;
  const symbol = { fill: '#000', stroke: COLORS.yellow, 'stroke-width': 2, 'stroke-linejoin': 'round' };
  add(svg, 'path', { d: wing(-1) + wing(1), ...symbol });
  add(svg, 'rect', { x: CX - 4, y: CY - 4, width: 8, height: 8, ...symbol });
  // The outline of the attitude window, a thin grey frame.
  add(svg, 'rect', { x: ATT.x, y: ATT.y, width: ATT.w, height: ATT.h, rx: 8, fill: 'none', stroke: '#1d2228', 'stroke-width': 1 });
  return { horizon, ladderGroup, skyPointer, fd, rollScale };
}

function tape(add, svg, id, x, w) {
  const defs = add(svg, 'defs');
  const clip = add(defs, 'clipPath', { id });
  add(clip, 'rect', { x, y: TAPE_TOP, width: w, height: TAPE_BOTTOM - TAPE_TOP });
  add(svg, 'rect', { x, y: TAPE_TOP, width: w, height: TAPE_BOTTOM - TAPE_TOP, fill: COLORS.tape });
  const group = add(svg, 'g', { 'clip-path': `url(#${id})` });
  const marks = add(group, 'path', { stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  return { group, marks };
}

const pool = (add, parent, n, attrs) => Array.from({ length: n }, () => add(parent, 'text', attrs, ''));

function buildSpeed(add, svg) {
  const t = tape(add, svg, 'pfd-spd-clip', SPD.x, SPD.w);
  const labels = pool(add, t.group, 5, { x: SPD.x + SPD.w - 14, 'text-anchor': 'end', fill: COLORS.white, 'font-size': 20 });
  const v1 = add(t.group, 'text', { x: SPD.x + SPD.w - 1, fill: COLORS.cyan, 'font-size': 20, 'text-anchor': 'end' }, '1');
  // VLS: an amber strip down the tape's right edge, from VLS down 15 kt.
  const vls = add(t.group, 'rect', { x: SPD.x + SPD.w - 5, width: 5, height: 15 * PX_PER_KT, fill: COLORS.amber, display: 'none' });
  const vr = add(svg, 'circle', { cx: SPD.x + SPD.w + 6, r: 4, fill: 'none', stroke: COLORS.cyan, 'stroke-width': 1.8 });
  const target = add(svg, 'path', { fill: COLORS.magenta });
  const targetBack = add(svg, 'rect', { x: SPD.x, width: SPD.w, height: 28, fill: '#000' });
  const targetText = add(svg, 'text', { x: SPD.x + SPD.w / 2, 'text-anchor': 'middle', fill: COLORS.magenta, 'font-size': 20 }, '');
  // The current speed: a fixed yellow reference line into the attitude, and the speed in a box.
  add(svg, 'path', { d: `M${SPD.x + SPD.w - 6} ${CY}H${ATT.x + 2}M${SPD.x + SPD.w} ${CY}l8 -6v12Z`, stroke: COLORS.yellow, 'stroke-width': 2.4, fill: COLORS.yellow });
  add(svg, 'rect', { x: 2, y: CY - 14, width: 56, height: 28, fill: '#000', stroke: COLORS.yellow, 'stroke-width': 1.8 });
  const value = add(svg, 'text', { x: 52, y: CY + 8, 'text-anchor': 'end', fill: COLORS.white, 'font-size': 23 }, '');
  const mach = add(svg, 'text', { x: SPD.x + SPD.w / 2, y: 284, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 21 }, '');
  // The speed trend arrow (yellow), over the tape's marks, from the reference line up or down.
  const trend = add(svg, 'path', { stroke: COLORS.yellow, 'stroke-width': 2.4, fill: 'none', 'stroke-linejoin': 'round', display: 'none' });
  return { ...t, labels, v1, vr, vls, target, targetBack, targetText, value, mach, trend };
}

function buildAltitude(add, svg) {
  const t = tape(add, svg, 'pfd-alt-clip', ALT.x, ALT.w);
  const labels = pool(add, t.group, 5, { x: ALT.x + ALT.w - 3, 'text-anchor': 'end', fill: COLORS.white, 'font-size': 20 });
  // The cleared (selected) altitude: a cyan box on the tape when close, else its value at the top or bottom.
  const bracket = add(t.group, 'rect', { x: ALT.x + 1, width: ALT.w - 2, height: 30, fill: 'none', stroke: COLORS.cyan, 'stroke-width': 2 });
  const selectedBack = add(svg, 'rect', { x: ALT.x, width: ALT.w + 18, height: 28, fill: '#000' });
  const selected = add(svg, 'text', { x: ALT.x + 3, fill: COLORS.cyan, 'font-size': 20 }, '');
  add(svg, 'rect', { x: 286, y: CY - 15, width: 86, height: 30, fill: '#000', stroke: COLORS.yellow, 'stroke-width': 1.8 });
  const value = add(svg, 'text', { x: 366, y: CY + 8, 'text-anchor': 'end', fill: COLORS.green, 'font-size': 23 }, '');
  // Baro setting under the tape: STD in a box, or QNH and its value.
  const baroBox = add(svg, 'rect', { x: 312, y: 266, width: 46, height: 26, fill: 'none', stroke: COLORS.yellow, 'stroke-width': 1.6 });
  const baro = add(svg, 'text', { x: 335, y: 286, 'text-anchor': 'middle', fill: COLORS.cyan, 'font-size': 20 });
  const baroLabel = add(baro, 'tspan', { fill: COLORS.white, 'font-size': 17 }, '');
  const baroValue = add(baro, 'tspan', {}, '');
  return { ...t, labels, bracket, selectedBack, selected, value, baroBox, baroLabel, baroValue };
}

function buildVsi(add, svg) {
  const { x, w } = VSI;
  add(svg, 'path', { d: `M${x} ${CY - 70}H${x + w}V${CY + 70}H${x}Z`, fill: COLORS.tape });
  let marks = '';
  for (const v of [-6000, -2000, -1500, -1000, -500, 500, 1000, 1500, 2000, 6000]) {
    const y = R(CY - vsOffset(v));
    marks += `M${x} ${y}h${v % 1000 === 0 ? 7 : 4}`;
  }
  marks += `M${x} ${CY}h10`;
  add(svg, 'path', { d: marks, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  for (const v of [-6000, -2000, -1000, 1000, 2000, 6000]) {
    add(svg, 'text', { x: x + 16, y: R(CY - vsOffset(v) + 7), 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19 }, String(Math.abs(v / 1000)));
  }
  const needle = add(svg, 'line', { stroke: COLORS.green, 'stroke-width': 2.6, 'stroke-linecap': 'round' });
  const value = add(svg, 'text', { x: x + w / 2, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 20 }, '');
  return { needle, value };
}

function buildHeading(add, svg) {
  const defs = add(svg, 'defs');
  const clip = add(defs, 'clipPath', { id: 'pfd-hdg-clip' });
  add(clip, 'rect', { x: HDG.x, y: HDG.y, width: HDG.w, height: HDG.h });
  add(svg, 'rect', { x: HDG.x, y: HDG.y, width: HDG.w, height: HDG.h, fill: COLORS.tape });
  const group = add(svg, 'g', { 'clip-path': 'url(#pfd-hdg-clip)' });
  const marks = add(group, 'path', { stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  const labels = pool(add, group, 5, { y: HDG.y + HDG.h - 6, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 20 });
  add(svg, 'path', { d: `M${CX} ${HDG.y - 8}V${HDG.y + 16}`, stroke: COLORS.yellow, 'stroke-width': 2.6 });
  return { marks, labels };
}

function buildFma(add, svg) {
  const [, a, b, c, d] = FMA_COLS;
  const line = { stroke: '#9aa3ad', 'stroke-width': 1.4 };
  add(svg, 'path', { d: `M${a} 4V62M${c} 4V62M${d} 4V62`, ...line });
  // The line between the vertical and lateral columns goes when a mode spans both (LAND, FLARE, ROLL OUT).
  const split = add(svg, 'path', { d: `M${b} 4V62`, ...line });
  const mid = (i) => (FMA_COLS[i] + FMA_COLS[i + 1]) / 2;
  // Column 4 (CAT 1) is narrow: a smaller font.
  const at = (i, row, fill) => add(svg, 'text', { x: mid(i), y: FMA_ROWS[row], 'text-anchor': 'middle', fill, 'font-size': i === 3 ? 17 : 20 }, '');
  return {
    split, verticalX: mid(1), joinedX: (FMA_COLS[1] + FMA_COLS[3]) / 2,
    modes: [0, 1, 2, 3].map((i) => at(i, 0, i === 3 ? COLORS.white : COLORS.green)),
    armed: [0, 1, 2, 3].map((i) => at(i, 1, COLORS.cyan)),
    engage: [0, 1, 2].map((row) => at(4, row, COLORS.white)),
  };
}

// A small hollow circle (a scale dot) at (x, y), as path data.
const dot = (x, y) => `M${x - 3} ${y}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
const DIAMOND = 'M0 -7L6 0L0 7L-6 0Z';

// On the approach: the localizer scale under the aircraft symbol and the glide slope scale to its
// right, each with two dots either side and a magenta diamond; the radio altitude in green
// between the aircraft and the localizer scale; the minimum at the bottom right of the attitude.
function buildApproach(add, svg) {
  const loc = add(svg, 'g', { display: 'none' });
  let d = '';
  for (const k of [-2, -1, 1, 2]) d += dot(CX + k * DOT_PX, ILS.locY);
  add(loc, 'path', { d, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  add(loc, 'path', { d: `M${CX} ${ILS.locY - 8}V${ILS.locY + 8}`, stroke: COLORS.yellow, 'stroke-width': 2.4 });
  const locDiamond = add(loc, 'path', { d: DIAMOND, stroke: COLORS.magenta, 'stroke-width': 2.2, fill: 'none' });
  const gs = add(svg, 'g', { display: 'none' });
  d = '';
  for (const k of [-2, -1, 1, 2]) d += dot(ILS.gsX, CY + k * DOT_PX);
  add(gs, 'path', { d, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  add(gs, 'path', { d: `M${ILS.gsX - 8} ${CY}H${ILS.gsX + 8}`, stroke: COLORS.yellow, 'stroke-width': 2.4 });
  const gsDiamond = add(gs, 'path', { d: DIAMOND, stroke: COLORS.magenta, 'stroke-width': 2.2, fill: 'none' });
  const ra = add(svg, 'text', { x: CX, y: RA_Y, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 22, display: 'none' }, '');
  const minimum = add(svg, 'g', { display: 'none' });
  add(minimum, 'text', { x: ATT.x + ATT.w - 4, y: ILS.locY - 14, 'text-anchor': 'end', fill: COLORS.white, 'font-size': 15 }, 'BARO');
  const minValue = add(minimum, 'text', { x: ATT.x + ATT.w - 4, y: ILS.locY + 6, 'text-anchor': 'end', fill: COLORS.cyan, 'font-size': 19 }, '');
  return { loc, locDiamond, gs, gsDiamond, ra, minimum, minValue };
}

export function createPfd(container) {
  const doc = container.ownerDocument;
  const add = svgBuilder(doc);
  const svg = add(null, 'svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'glass', role: 'img', 'aria-label': 'Primary flight display',
    'font-family': FONT, 'text-rendering': 'geometricPrecision',
  });
  add(svg, 'rect', { width: WIDTH, height: HEIGHT, fill: '#000' });
  const root = add(svg, 'g');
  const n = {
    att: buildAttitude(add, root), spd: buildSpeed(add, root), alt: buildAltitude(add, root),
    vsi: buildVsi(add, root), hdg: buildHeading(add, root), fma: buildFma(add, root),
    appr: buildApproach(add, root),
  };
  container.replaceChildren(svg);
  const set = attrCache();

  function update(state, view) {
    const p = pfdParams(state, view);
    set(root, 'display', p.dark ? 'none' : 'inline');
    if (p.dark) return p;

    const attitude = `rotate(${R(-p.roll)} ${CX} ${CY}) translate(0 ${R(p.horizonOffset)})`;
    set(n.att.horizon, 'transform', attitude);
    set(n.att.ladderGroup, 'transform', attitude);
    set(n.att.rollScale, 'transform', `rotate(${R(-p.roll)} ${CX} ${CY})`);
    set(n.att.fd, 'display', p.fd ? 'inline' : 'none');
    drawSpeed(n.spd, p, set);
    drawAltitude(n.alt, p, set);
    drawVsi(n.vsi, p, set);
    drawHeading(n.hdg, p, set);

    drawApproach(n.appr, p, set);
    p.fma.cols.forEach((text, i) => set(n.fma.modes[i], '#text', text));
    set(n.fma.modes[1], 'x', p.fma.joined ? n.fma.joinedX : n.fma.verticalX);
    set(n.fma.split, 'display', p.fma.joined ? 'none' : 'inline');
    p.armed.forEach((text, i) => set(n.fma.armed[i], '#text', text));
    p.fma.engage.forEach((text, i) => set(n.fma.engage[i], '#text', text));
    set(n.fma.engage[2], 'fill', p.athrArmed ? COLORS.cyan : COLORS.white);
    set(svg, 'aria-label', `Primary flight display: ${p.speed} knots, ${p.altitude} feet, ${p.fma.cols.filter(Boolean).join(', ') || 'no modes'}`);
    return p;
  }
  return { update, svg };
}

// Fills a pool of text nodes with [text, x, y] items; the rest are hidden.
function fillLabels(nodes, items, set, axis = 'y') {
  nodes.forEach((node, i) => {
    const item = items[i];
    set(node, 'display', item ? 'inline' : 'none');
    if (!item) return;
    set(node, '#text', item[0]);
    set(node, axis, item[1]);
  });
}

// Speed tape: marks every 10 kt and numbers every 20, from 30 kt up (the real tape starts there).
function drawSpeed(n, p, set) {
  const v = p.rawSpeed;
  const yOf = (kt) => CY - (kt - v) * PX_PER_KT;
  let d = '';
  const labels = [];
  for (let kt = Math.ceil((v - 25) / 10) * 10; kt <= v + 25; kt += 10) {
    if (kt < 30) continue;
    d += `M${SPD.x + SPD.w - 9} ${R(yOf(kt))}H${SPD.x + SPD.w}`;
    if (kt % 20 === 0) labels.push([String(kt), R(yOf(kt) + 7)]);
  }
  set(n.marks, 'd', d || 'M0 0');
  fillLabels(n.labels, labels, set);

  // V1 (a cyan "1") and VR (a cyan circle) before lift-off; V2 is the magenta speed target then.
  const [v1, vr, v2] = p.vspeeds ?? [];
  set(n.v1, 'display', v1 ? 'inline' : 'none');
  const vrShown = vr && Math.abs(yOf(vr) - CY) < (TAPE_BOTTOM - TAPE_TOP) / 2 - 4; // beside the tape: hide it off the scale
  set(n.vr, 'display', vrShown ? 'inline' : 'none');
  if (v1) set(n.v1, 'y', R(yOf(v1) + 7));
  if (vr) set(n.vr, 'cy', R(yOf(vr)));
  set(n.vls, 'display', p.vls ? 'inline' : 'none');
  if (p.vls) set(n.vls, 'y', R(yOf(p.vls)));
  const target = p.targetSpeed ?? v2 ?? null;
  const ty = target === null ? 0 : yOf(target);
  const onScale = target !== null && ty > TAPE_TOP + 6 && ty < TAPE_BOTTOM - 6;
  set(n.target, 'display', onScale ? 'inline' : 'none');
  if (onScale) set(n.target, 'd', `M${SPD.x + SPD.w} ${R(ty)}l11 -7v14Z`);
  const offScale = target !== null && !onScale;
  set(n.targetText, 'display', offScale ? 'inline' : 'none');
  set(n.targetBack, 'display', offScale ? 'inline' : 'none');
  if (offScale) {
    const top = ty <= TAPE_TOP + 6;
    set(n.targetText, '#text', String(target));
    set(n.targetText, 'y', top ? TAPE_TOP + 20 : TAPE_BOTTOM - 6);
    set(n.targetBack, 'y', top ? TAPE_TOP : TAPE_BOTTOM - 28);
  }
  set(n.value, '#text', p.speed < 30 ? '' : String(p.speed));
  set(n.mach, '#text', p.mach ?? '');
  set(n.trend, 'display', p.speedTrend === null ? 'none' : 'inline');
  if (p.speedTrend !== null) set(n.trend, 'd', trendPath(p.speedTrend));
}
// The trend arrow's path: a stem from the reference line, kept on the tape, and a head at its tip.
const TREND_X = SPD.x + SPD.w - 6;
export function trendPath(trendKt) {
  const tip = Math.max(TAPE_TOP + 4, Math.min(TAPE_BOTTOM - 4, CY - trendKt * PX_PER_KT));
  const back = tip < CY ? 6 : -6; // the head points along the arrow
  return `M${TREND_X} ${CY}V${R(tip)}M${TREND_X - 5} ${R(tip + back)}L${TREND_X} ${R(tip)}L${TREND_X + 5} ${R(tip + back)}`;
}

// Altitude tape: marks every 100 ft, numbers every 500 ft in hundreds (150 = 15,000 ft).
function drawAltitude(n, p, set) {
  const a = p.rawAltitude;
  const yOf = (ft) => CY - (ft - a) * PX_PER_FT;
  let d = '';
  const labels = [];
  for (let ft = Math.ceil((a - 950) / 100) * 100; ft <= a + 950; ft += 100) {
    d += `M${ALT.x} ${R(yOf(ft))}h${ft % 500 === 0 ? 9 : 5}`;
    if (ft % 500 === 0 && ft >= 0) labels.push([String(ft / 100), R(yOf(ft) + 7)]);
  }
  set(n.marks, 'd', d);
  fillLabels(n.labels, labels, set);
  set(n.value, '#text', String(p.altitude));

  const sel = p.selectedAltitude;
  const sy = sel === null ? 0 : yOf(sel);
  const onScale = sel !== null && sy > TAPE_TOP + 12 && sy < TAPE_BOTTOM - 12;
  set(n.bracket, 'display', onScale ? 'inline' : 'none');
  if (onScale) set(n.bracket, 'y', R(sy - 15));
  const offScale = sel !== null && !onScale;
  set(n.selected, 'display', offScale ? 'inline' : 'none');
  set(n.selectedBack, 'display', offScale ? 'inline' : 'none');
  if (offScale) {
    const top = sy <= TAPE_TOP + 12;
    set(n.selected, '#text', String(sel));
    set(n.selected, 'y', top ? TAPE_TOP + 20 : TAPE_BOTTOM - 5);
    set(n.selectedBack, 'y', top ? TAPE_TOP : TAPE_BOTTOM - 28);
  }

  const std = p.baro === 'STD';
  set(n.baroBox, 'display', std ? 'inline' : 'none');
  set(n.baroLabel, '#text', std ? '' : 'QNH ');
  set(n.baroValue, '#text', std ? 'STD' : p.baro.slice(4));
}

// The ILS diamonds show where the beam is: aircraft right of the localizer (positive), the
// diamond moves left; above the glide (positive), it moves down.
function drawApproach(n, p, set) {
  const { ils } = p;
  set(n.loc, 'display', ils.loc ? 'inline' : 'none');
  set(n.locDiamond, 'display', ils.locDots === null ? 'none' : 'inline');
  if (ils.locDots !== null) set(n.locDiamond, 'transform', `translate(${R(CX - ils.locDots * DOT_PX)} ${ILS.locY})`);
  set(n.gs, 'display', ils.gs ? 'inline' : 'none');
  set(n.gsDiamond, 'display', ils.gsDots === null ? 'none' : 'inline');
  if (ils.gsDots !== null) set(n.gsDiamond, 'transform', `translate(${ILS.gsX} ${R(CY + ils.gsDots * DOT_PX)})`);
  set(n.ra, 'display', p.radioAlt === null ? 'none' : 'inline');
  if (p.radioAlt !== null) set(n.ra, '#text', p.radioAlt);
  set(n.minimum, 'display', p.minimum ? 'inline' : 'none');
  if (p.minimum) {
    set(n.minValue, '#text', p.minimum.value);
    set(n.minValue, 'fill', p.minimum.reached ? COLORS.amber : COLORS.cyan); // below the minimum: amber
  }
}

// V/S: a green needle from a pivot off the right edge; the rate in hundreds of ft/min beyond 200.
function drawVsi(n, p, set) {
  const [px, py] = [430, CY];
  const [tx, ty] = [VSI.x + 1, CY - p.vsOffset];
  const k = (VSI.x + VSI.w - px) / (tx - px);
  set(n.needle, 'x1', R(px + (tx - px) * k));
  set(n.needle, 'y1', R(py + (ty - py) * k));
  set(n.needle, 'x2', R(tx));
  set(n.needle, 'y2', R(ty));
  const shown = Math.abs(p.vs) >= 200;
  set(n.value, 'display', shown ? 'inline' : 'none');
  if (shown) {
    set(n.value, '#text', String(Math.round(Math.abs(p.vs) / 100)));
    set(n.value, 'y', p.vs > 0 ? CY - 75 : CY + 90);
  }
}

// Heading strip: marks every 5°, numbers every 10° in tens (4 = 040°), the track under the yellow line.
function drawHeading(n, p, set) {
  const h = p.track;
  const xOf = (deg) => CX + (deg - h) * PX_PER_HDG;
  let d = '';
  const labels = [];
  for (let deg = Math.ceil((h - 22) / 5) * 5; deg <= h + 22; deg += 5) {
    d += `M${R(xOf(deg))} ${HDG.y}v${deg % 10 === 0 ? 9 : 5}`;
    if (deg % 10 === 0) labels.push([String(((deg / 10) % 36 + 36) % 36), R(xOf(deg))]);
  }
  set(n.marks, 'd', d);
  fillLabels(n.labels, labels, set, 'x');
}
