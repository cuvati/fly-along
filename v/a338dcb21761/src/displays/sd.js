// The SD (system display, the lower ECAM screen): one system page at a time (APU before the
// engines run, F/CTL for the flight control check and the take-off, CRUISE in the air, WHEEL on
// the approach, the landing and the taxi in), and on every page a bottom strip with the air
// temperatures, the UTC time and the gross weight.
// sdParams() is pure: every number and string the display shows. createSd() draws it.
import { WIDTH, HEIGHT, COLORS, FONT, svgBuilder, attrCache } from './pfd.js';
import { n1Angle } from './ewd.js';
import { tas } from '../route.js';
import { departureOf, arrivalOf } from '../airports.js';

const TITLES = { apu: 'APU', fctl: 'F/CTL', cruise: 'CRUISE', wheel: 'WHEEL' };
// The page names, for the chapters' choice of page (main.js LOWER_PAGE).
export const SD_PAGES = Object.keys(TITLES);

// The flight control check (systems.fctl) as stick and rudder positions: roll, pitch, rudder,
// each -1 to 1 (stick left, stick forward, rudder left are negative).
const FCTL = {
  neutral: [0, 0, 0], up: [0, 1, 0], down: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0],
  'rudder-left': [0, 0, -1], 'rudder-right': [0, 0, 1],
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = (x) => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };
const signed = (n) => (n > 0 ? `+${n}` : String(n));
const round = (x, step) => Math.round(x / step) * step;
// Air pressure in the standard atmosphere (hPa) at an altitude in feet, below 36,000 ft.
const pressure = (ft) => 1013.25 * (1 - 6.8756e-6 * Math.min(36089, ft)) ** 5.2559;

// Outside air: SAT (static, the air itself) cools 2 °C per 1,000 ft down to -56 °C. TAT (total,
// what a probe in the airflow feels) is warmer at speed: the air heats as it is brought to rest,
// by the true airspeed in m/s squared over 2,010 (about 26 °C at Mach .78). groundTemp is the
// departure field's, arrivalTemp the arrival field's (flight.json's arrival.temperature; the
// departure's without one): the air cools from each field's height up (its kit's elevation). On the
// way out the air is the departure's; it becomes the arrival's along the route (AIR_CHANGES: from a
// quarter of the way to six tenths, gently), so from well before the top of descent, down to the
// arrival's gate, the SD shows the arrival's air (Keflavík on a -2 °C night, not Orly's +7).
export const AIR_CHANGES = [0.25, 0.6];
// A flight's two temperatures for the SD (createSd's opts), °C: the departure's from its weather
// ("... 18 °C ..."), the arrival's from arrival.temperature (src/check-flight.js checks it agrees with
// the words); 15 and the departure's without them.
export function flightTemps(flight) {
  const groundTemp = Number(/(-?\d+) °C/.exec(flight?.weather ?? '')?.[1] ?? 15);
  const t = flight?.arrival?.temperature;
  return { groundTemp, arrivalTemp: typeof t === 'number' && Number.isFinite(t) ? t : groundTemp };
}
// How far along the route, by the distance to go against the planned route's length (planNm, as
// src/systems.js groundUnder: a direct to a fix starts a new route from where we are, flown back at
// 0, but the way already come stays behind us), never by the distance flown alone.
export function airOf(s) {
  const toGo = Number(s.toGo);
  if (!s.route || !Number.isFinite(toGo)) return 0;
  const plan = Math.max(Number(s.planNm) || 0, toGo + (Number(s.flown) || 0));
  if (plan <= 0) return 0;
  return smooth((Math.max(0, plan - toGo) / plan - AIR_CHANGES[0]) / (AIR_CHANGES[1] - AIR_CHANGES[0]));
}
// cool: °C taken off the air now (the eclipse's shadow, src/eclipse.js eclipseCool: a game choice, docs/2026-12-20-eclipse-design.md).
function temperatures(s, groundTemp, arrivalTemp = groundTemp, cool = 0) {
  const lapse = (temp, elevation) => temp - (2 * Math.max(0, s.altitude - elevation)) / 1000;
  const k = airOf(s);
  const air = (1 - k) * lapse(groundTemp, departureOf(s).elevation) + k * lapse(arrivalTemp, arrivalOf(s).elevation);
  const sat = Math.max(-56, air) - (Number.isFinite(cool) ? Math.max(0, cool) : 0);
  const mps = tas(s.speed, s.altitude) * 0.5144;
  return { sat: Math.round(sat), tat: Math.round(sat + (mps * mps) / 2010) };
}

function apuPage(s) {
  const bleedOpen = s.apu.avail && s.controls.apubleed === 'on';
  return {
    n: String(Math.round(s.apu.n)),
    angle: n1Angle(s.apu.n),
    avail: s.apu.avail,
    bleedOpen,
    psi: s.apu.avail ? (bleedOpen ? '35' : '38') : '',
  };
}

function fctlPage(s) {
  const [roll, pitch, rudder] = FCTL[s.fctl] ?? FCTL.neutral;
  // Stick left: the left aileron goes up and the right one down, and the left spoilers rise.
  // (0 - x keeps a plain 0 rather than -0.)
  return { ailL: 0 - roll, ailR: roll, elev: pitch, rud: rudder, splL: roll < 0, splR: roll > 0 };
}

// The check's deflections shown as a sweep, not a jump: each time the target changes, the stick and
// rudder ease (smoothstep) from where they were to the new target over `ms`. clock() gives ms.
export const FCTL_SWEEP_MS = 1300;
export function fctlEaser(clock, ms = FCTL_SWEEP_MS) {
  let from = FCTL.neutral;
  let to = FCTL.neutral;
  let key = 'neutral';
  let t0 = 0;
  const at = (now) => {
    const u = smooth((now - t0) / ms);
    return to.map((x, i) => from[i] + (x - from[i]) * u);
  };
  return (name) => {
    const now = clock();
    if (name !== key) {
      from = at(now);
      to = FCTL[name] ?? FCTL.neutral;
      key = name;
      t0 = now;
    }
    const [roll, pitch, rudder] = at(now).map((x) => (Math.abs(x) < 1e-6 ? 0 : x));
    return { ailL: 0 - roll, ailR: roll, elev: pitch, rud: rudder, splL: roll < -0.05, splR: roll > 0.05 };
  };
}

// The CRUISE page. Oil and vibrations are steady, believable figures that drift a hair, so the
// page looks alive. The cabin climbs at 0.18 of the aircraft's rate, up to 8,000 ft at most.
function cruisePage(s) {
  const engines = [s.eng1, s.eng2].map((e, i) => {
    const running = e.n2 > 50;
    const drift = (period) => Math.sin(s.t / period + i * 1.7);
    return {
      oil: (15.4 - i * 0.4 + 0.1 * drift(41)).toFixed(1),
      vib1: running ? (0.8 + i * 0.1 + 0.05 * drift(23)).toFixed(1) : '0.0',
      vib2: running ? (1.2 + i * 0.1 + 0.05 * drift(31)).toFixed(1) : '0.0',
    };
  });
  // The cabin altitude starts at the departure field's (pressurised from there: a fifth or so of the climb above it).
  const field = departureOf(s).elevation;
  const cabin = Math.min(8000, field + Math.max(0, s.altitude - field) * 0.18);
  const deltaP = Math.max(0, (pressure(cabin) - pressure(s.altitude)) / 68.948);
  return {
    engines,
    cabAlt: round(cabin, 50),
    cabVs: cabin < 8000 ? round((s.vs ?? 0) * 0.18, 50) + 0 : 0,
    deltaP: deltaP.toFixed(1),
    cabTemp: 22,
  };
}

// The WHEEL page: the gear (two green triangles each when down and locked) under their doors
// (closed, in green), the ground spoilers, the autobrake, and the four brake temperatures.
// The autobrake shows MED (armed) in the air with the gear down, and while it brakes after
// touchdown (ground spoilers out, down to 60 kt, when the captain takes over).
// Brakes: cool on the approach (about 40 °C), then after touchdown they warm up over about 40 s by
// 150 °C or so (this flight's braking, a little more without the autobrake), and soak a little more
// over the next few minutes. Each wheel a little different, from the flight's own variation.
// Shown to 5 °C, like the real page; the hottest wheel gets an arc.
const BRAKE_COLD = 40;
const BRAKE_RISE = 150;
const BRAKE_SOAK = 30;
const WHEEL_SPREAD = [0.96, 1.04, 1.0, 0.92];
function wheelPage(s) {
  const c = s.controls;
  const since = s.touchdown && !s.airborne ? s.t - s.touchdownT : null;
  const vary = s.vary ?? {};
  const peak = BRAKE_RISE * (vary.decel ?? 1) * (s.spoilersOut || since === null ? 1 : 1.15);
  const egt = vary.egtPeak ?? [0, 0];
  const temps = WHEEL_SPREAD.map((k, i) => {
    const own = k + egt[i % 2] / 300 * (i < 2 ? 1 : -1); // ±10 % more from the flight's draw
    const rise = since === null ? 0 : peak * own * smooth(since / 40) + BRAKE_SOAK * smooth((since - 40) / 180);
    return round(BRAKE_COLD + 5 * (own - 1) * 10 + rise, 5);
  });
  const hottest = temps.indexOf(Math.max(...temps));
  return {
    gearDown: c.gear === 'down',
    autobrake: (s.airborne && c.gear === 'down') || (since !== null && s.spoilersOut && s.speed > 60) ? 'MED' : '',
    spoilers: Boolean(s.spoilersOut),
    temps: temps.map(String),
    hottest: since !== null && temps[hottest] >= 100 ? hottest : -1,
  };
}

// page: 'apu', 'fctl', 'cruise' or 'wheel'. opts: { now (a clock, ms), groundTemp (°C at the
// departure), arrivalTemp (°C at the arrival; the departure's without one), cool (a function giving °C taken
// off the outside air now: the eclipse's, src/eclipse.js; none without) }.
export function sdParams(s, page, opts = {}) {
  const now = opts.now ?? Date.now;
  const name = TITLES[page] ? page : 'apu';
  const groundTemp = opts.groundTemp ?? 15;
  const { sat, tat } = temperatures(s, groundTemp, Number.isFinite(opts.arrivalTemp) ? opts.arrivalTemp : groundTemp, opts.cool ? opts.cool() : 0);
  return {
    dark: !s.powered,
    page: name,
    title: TITLES[name],
    apu: apuPage(s),
    fctl: fctlPage(s),
    cruise: cruisePage(s),
    wheel: wheelPage(s),
    sat: signed(sat),
    tat: signed(tat),
    utc: new Date(now()).toISOString().slice(11, 16),
    gw: round(s.gw, 100),
  };
}

// --- Browser drawing -------------------------------------------------------

const R = (x) => Math.round(x * 10) / 10;
const STRIP = 250; // the line above the bottom strip
const DIAL = { cx: 100, cy: 150, r: 46 }; // APU N
const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];

// A text made of parts: [text, colour, size] each; returns the nodes so values can change.
function parts(add, parent, attrs, list) {
  const t = add(parent, 'text', { 'font-size': 20, ...attrs });
  return list.map(([text, fill, size, dx]) => add(t, 'tspan', { fill, ...(size ? { 'font-size': size } : {}), ...(dx ? { dx } : {}) }, text));
}
const title = (add, g, text) => add(g, 'text', { x: 8, y: 24, fill: COLORS.white, 'font-size': 21, 'text-decoration': 'underline' }, text);

function buildApu(add, root) {
  const g = add(root, 'g');
  title(add, g, 'APU');
  const avail = add(g, 'text', { x: 200, y: 50, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 23 }, 'AVAIL');
  // N: a dial like the engines', 0 to 110 %, and the value under it.
  const { cx, cy, r } = DIAL;
  const [ax, ay] = polar(cx, cy, r, -105);
  const [bx, by] = polar(cx, cy, r, n1Angle(100));
  let ticks = '';
  for (const n of [0, 50, 100]) {
    const [x0, y0] = polar(cx, cy, r, n1Angle(n));
    const [x1, y1] = polar(cx, cy, r - 7, n1Angle(n));
    ticks += `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`;
  }
  add(g, 'path', { d: `M${R(ax)} ${R(ay)}A${r} ${r} 0 1 1 ${R(bx)} ${R(by)}${ticks}`, stroke: COLORS.white, 'stroke-width': 1.8, fill: 'none' });
  const needle = add(g, 'path', { stroke: COLORS.green, 'stroke-width': 3, 'stroke-linecap': 'round' });
  add(g, 'circle', { cx, cy, r: 2.5, fill: COLORS.green });
  const [n] = parts(add, g, { x: cx + 30, y: cy + 44, 'text-anchor': 'end' }, [['', COLORS.green, 22]]);
  parts(add, g, { x: cx + 36, y: cy + 44 }, [['%', COLORS.cyan, 17]]);
  add(g, 'text', { x: cx, y: cy + 70, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19 }, 'N');
  // The APU bleed: a box with the pressure, and the valve under it (a bar in line with the duct when open).
  add(g, 'rect', { x: 245, y: 74, width: 130, height: 58, fill: 'none', stroke: COLORS.white, 'stroke-width': 1.6 });
  add(g, 'text', { x: 310, y: 98, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19 }, 'BLEED');
  const [psi] = parts(add, g, { x: 322, y: 124, 'text-anchor': 'end' }, [['', COLORS.green, 22]]);
  parts(add, g, { x: 328, y: 124 }, [['PSI', COLORS.cyan, 17]]);
  add(g, 'path', { d: 'M310 132V164M310 192V228', stroke: COLORS.green, 'stroke-width': 2, fill: 'none' });
  add(g, 'circle', { cx: 310, cy: 178, r: 14, fill: 'none', stroke: COLORS.green, 'stroke-width': 2 });
  const valve = add(g, 'path', { stroke: COLORS.green, 'stroke-width': 2.4 });
  return { g, avail, needle, n, psi, valve };
}

// One control surface scale: a vertical white line with a green index that slides up and down.
function vScale(add, g, x, y0, y1, label, labelAt) {
  add(g, 'path', { d: `M${x} ${y0}V${y1}M${x - 5} ${y0}h10M${x - 5} ${y1}h10M${x - 4} ${(y0 + y1) / 2}h8`, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  add(g, 'text', { x: labelAt, y: (y0 + y1) / 2 + 6, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 17 }, label);
  return { index: add(g, 'path', { fill: COLORS.green }), x, mid: (y0 + y1) / 2, half: (y1 - y0) / 2 };
}

function buildFctl(add, root) {
  const g = add(root, 'g');
  title(add, g, 'F/CTL');
  // Spoilers: five panels a wing, a green dash each, and a green arrow up when raised.
  const spoilers = [];
  for (const [side, x0, step] of [['L', 150, -24], ['R', 250, 24]]) {
    for (let i = 0; i < 5; i++) {
      const x = x0 + i * step;
      add(g, 'path', { d: `M${x - 7} 62H${x + 7}`, stroke: COLORS.green, 'stroke-width': 2.4 });
      spoilers.push({ side, node: add(g, 'path', { d: `M${x} 58V40M${x - 5} 46L${x} 40L${x + 5} 46`, stroke: COLORS.green, 'stroke-width': 2.2, fill: 'none', display: 'none' }) });
    }
  }
  add(g, 'text', { x: 200, y: 54, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 17 }, 'SPD BRK');
  const ail = [vScale(add, g, 30, 84, 164, 'L AIL', 80), vScale(add, g, 370, 84, 164, 'R AIL', 320)];
  const elev = [vScale(add, g, 110, 140, 232, 'L ELEV', 60), vScale(add, g, 290, 140, 232, 'R ELEV', 340)];
  // The rudder: an arc at the centre, its index swinging left and right.
  add(g, 'text', { x: 200, y: 224, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19 }, 'RUD');
  const [ax, ay] = polar(200, 120, 70, 150);
  const [bx, by] = polar(200, 120, 70, 210);
  add(g, 'path', { d: `M${R(ax)} ${R(ay)}A70 70 0 0 1 ${R(bx)} ${R(by)}`, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  const rudder = add(g, 'path', { stroke: COLORS.green, 'stroke-width': 4, 'stroke-linecap': 'round' });
  return { g, spoilers, ail, elev, rudder };
}

function buildCruise(add, root) {
  const g = add(root, 'g');
  title(add, g, 'CRUISE');
  add(g, 'text', { x: 200, y: 26, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19, 'text-decoration': 'underline' }, 'ENG');
  const rows = [['OIL', 'QT', 56], ['VIB N1', '', 82], ['VIB N2', '', 108]];
  const cells = [];
  for (const [label, unit, y] of rows) {
    parts(add, g, { x: 200, y, 'text-anchor': 'middle' }, [[label, COLORS.white, 17], [unit ? ` ${unit}` : '', COLORS.cyan, 16]]);
    cells.push([95, 305].map((x) => parts(add, g, { x, y, 'text-anchor': 'middle' }, [['', COLORS.green, 21]])[0]));
  }
  add(g, 'path', { d: 'M8 124H392', stroke: '#5a636d', 'stroke-width': 1.2 });
  add(g, 'text', { x: 200, y: 148, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19, 'text-decoration': 'underline' }, 'AIR');
  const row = (x, y, label, unit) => parts(add, g, { x, y }, [[label, COLORS.white, 17], ['', COLORS.green, 21, 7], [unit, COLORS.cyan, 16, 5]])[1];
  return {
    g, cells,
    deltaP: row(10, 180, 'ΔP', 'PSI'),
    cabVs: row(200, 180, 'CAB V/S', 'FT/MIN'),
    temp: row(10, 214, 'CAB TEMP', '°C'),
    cabAlt: row(200, 214, 'CAB ALT', 'FT'),
  };
}

// The ground spoilers, five panels a wing: a green dash each, and an arrow up when out (as on F/CTL).
function spoilerRow(add, g, y) {
  const arrows = [];
  for (const [x0, step] of [[150, -24], [250, 24]]) {
    for (let i = 0; i < 5; i++) {
      const x = x0 + i * step;
      add(g, 'path', { d: `M${x - 7} ${y}H${x + 7}`, stroke: COLORS.green, 'stroke-width': 2.4 });
      arrows.push(`M${x} ${y - 4}V${y - 20}M${x - 5} ${y - 14}L${x} ${y - 20}L${x + 5} ${y - 14}`);
    }
  }
  return add(g, 'path', { d: arrows.join(''), stroke: COLORS.green, 'stroke-width': 2.2, fill: 'none', display: 'none' });
}

const WHEELS_X = [62, 126, 274, 338]; // brakes 1 and 2 (left gear), 3 and 4 (right gear)
const GEAR_AT = [[200, 78], [94, 120], [306, 120]]; // nose, left, right: each indicator's centre

function buildWheel(add, root) {
  const g = add(root, 'g');
  title(add, g, 'WHEEL');
  const spoilers = spoilerRow(add, g, 48);
  // The gear: the door above (closed: a green line), two triangles below when down and locked.
  const triangles = [];
  for (const [x, y] of GEAR_AT) {
    add(g, 'path', { d: `M${x - 26} ${y - 16}H${x + 26}`, stroke: COLORS.green, 'stroke-width': 2.4 });
    triangles.push(`M${x - 22} ${y - 8}h18l-9 16Z M${x + 4} ${y - 8}h18l-9 16Z`);
  }
  const gear = add(g, 'path', { d: triangles.join(''), fill: COLORS.green });
  add(g, 'text', { x: 200, y: 114, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 17 }, 'AUTO BRK');
  const autobrake = add(g, 'text', { x: 200, y: 138, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 21 }, '');
  // The brakes: a temperature over each wheel's box, °C in the middle, the hottest under an arc.
  parts(add, g, { x: 200, y: 190, 'text-anchor': 'middle' }, [['°C', COLORS.cyan, 17]]);
  const temps = [];
  const arcs = [];
  WHEELS_X.forEach((x, i) => {
    temps.push(add(g, 'text', { x, y: 190, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 21 }, ''));
    arcs.push(add(g, 'path', { d: `M${x - 22} 172Q${x} 158 ${x + 22} 172`, stroke: COLORS.green, 'stroke-width': 2, fill: 'none', display: 'none' }));
    add(g, 'rect', { x: x - 24, y: 200, width: 48, height: 40, rx: 4, fill: 'none', stroke: COLORS.white, 'stroke-width': 1.6 });
    add(g, 'text', { x, y: 228, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 19 }, String(i + 1));
  });
  return { g, spoilers, gear, autobrake, temps, arcs };
}

function buildStrip(add, root) {
  add(root, 'path', { d: `M4 ${STRIP}H396M136 ${STRIP + 6}V296M262 ${STRIP + 6}V296`, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  const temp = (y, label) => parts(add, root, { x: 8, y }, [[label, COLORS.white, 17], ['', COLORS.green, 20, 6], ['°C', COLORS.cyan, 16, 4]])[1];
  const [hh, , mm] = parts(add, root, { x: 199, y: 284, 'text-anchor': 'middle', 'font-size': 23 }, [['', COLORS.green], ['H', COLORS.cyan, 17, 4], ['', COLORS.green, 23, 4]]);
  const gwLine = parts(add, root, { x: 392, y: 284, 'text-anchor': 'end' }, [['GW', COLORS.white, 17], ['', COLORS.green, 21, 6], ['KG', COLORS.cyan, 16, 4]]);
  return { tat: temp(272, 'TAT'), sat: temp(294, 'SAT'), hh, mm, gw: gwLine[1] };
}

export function createSd(container, opts = {}) {
  const doc = container.ownerDocument;
  const add = svgBuilder(doc);
  const svg = add(null, 'svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'glass', role: 'img', 'aria-label': 'System display',
    'font-family': FONT, 'text-rendering': 'geometricPrecision',
  });
  add(svg, 'rect', { width: WIDTH, height: HEIGHT, fill: '#000' });
  const root = add(svg, 'g');
  const pages = { apu: buildApu(add, root), fctl: buildFctl(add, root), cruise: buildCruise(add, root), wheel: buildWheel(add, root) };
  const strip = buildStrip(add, root);
  container.replaceChildren(svg);
  const set = attrCache();
  let current = 'apu';
  const easeFctl = fctlEaser(opts.now ?? Date.now);

  function update(state) {
    const p = sdParams(state, current, opts);
    p.fctl = easeFctl(FCTL[state.fctl] ? state.fctl : 'neutral');
    set(root, 'display', p.dark ? 'none' : 'inline');
    if (p.dark) return p;
    for (const [name, n] of Object.entries(pages)) set(n.g, 'display', name === p.page ? 'inline' : 'none');
    ({ apu: drawApu, fctl: drawFctl, cruise: drawCruise, wheel: drawWheel })[p.page](pages[p.page], p, set);
    set(strip.tat, '#text', p.tat);
    set(strip.sat, '#text', p.sat);
    set(strip.hh, '#text', p.utc.slice(0, 2));
    set(strip.mm, '#text', p.utc.slice(3, 5));
    set(strip.gw, '#text', String(p.gw));
    set(svg, 'aria-label', `System display, ${p.title} page: TAT ${p.tat}, SAT ${p.sat} °C, ${p.utc} UTC, GW ${p.gw} kg`);
    return p;
  }
  // Which page shows: 'apu', 'fctl', 'cruise' or 'wheel' (SD_PAGES).
  const page = (name) => { current = TITLES[name] ? name : 'apu'; };
  return { update, page, svg };
}

function drawApu(n, p, set) {
  const a = p.apu;
  set(n.avail, 'display', a.avail ? 'inline' : 'none');
  const [x0, y0] = polar(DIAL.cx, DIAL.cy, 6, a.angle);
  const [x1, y1] = polar(DIAL.cx, DIAL.cy, DIAL.r + 4, a.angle);
  set(n.needle, 'd', `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`);
  set(n.n, '#text', a.n);
  set(n.psi, '#text', a.psi);
  // Open: the bar in line with the duct; closed: across it.
  set(n.valve, 'd', a.bleedOpen ? 'M310 164V192' : 'M296 178H324');
}

function drawFctl(n, p, set) {
  const f = p.fctl;
  for (const s of n.spoilers) set(s.node, 'display', (s.side === 'L' ? f.splL : f.splR) ? 'inline' : 'none');
  const index = (sc, v) => {
    const y = sc.mid - clamp(v, -1, 1) * sc.half * 0.85;
    const dir = sc.x < 200 ? 1 : -1; // the index points in from the outside
    set(sc.index, 'd', `M${sc.x + dir * 3} ${R(y)}l${dir * 12} -7v14Z`);
  };
  index(n.ail[0], f.ailL);
  index(n.ail[1], f.ailR);
  index(n.elev[0], f.elev);
  index(n.elev[1], f.elev);
  const deg = 180 - f.rud * 25; // rudder right: the trailing edge swings right
  const [x0, y0] = polar(200, 120, 62, deg);
  const [x1, y1] = polar(200, 120, 78, deg);
  set(n.rudder, 'd', `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`);
}

function drawCruise(n, p, set) {
  const c = p.cruise;
  c.engines.forEach((e, i) => {
    set(n.cells[0][i], '#text', e.oil);
    set(n.cells[1][i], '#text', e.vib1);
    set(n.cells[2][i], '#text', e.vib2);
  });
  set(n.deltaP, '#text', c.deltaP);
  set(n.cabVs, '#text', String(c.cabVs));
  set(n.temp, '#text', String(c.cabTemp));
  set(n.cabAlt, '#text', String(c.cabAlt));
}

function drawWheel(n, p, set) {
  const w = p.wheel;
  set(n.spoilers, 'display', w.spoilers ? 'inline' : 'none');
  set(n.gear, 'display', w.gearDown ? 'inline' : 'none');
  set(n.autobrake, '#text', w.autobrake);
  w.temps.forEach((temp, i) => {
    set(n.temps[i], '#text', temp);
    set(n.arcs[i], 'display', i === w.hottest ? 'inline' : 'none');
  });
}
