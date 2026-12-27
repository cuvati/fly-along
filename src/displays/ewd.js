// The E/WD (engine and warning display, the upper ECAM screen): the two N1 dials with EGT, N2
// and fuel flow (REV over each when the reversers are open), the thrust limit, fuel on board,
// the slats and flaps, and the memo (with the landing memo on the approach).
// ewdParams() is pure: every number and string the display shows. createEwd() draws it.
import { WIDTH, HEIGHT, COLORS, FONT, svgBuilder, attrCache } from './pfd.js';
import { aircraftOf } from '../aircraft.js';

// N1 dial: a 210° arc from 0 to 110 %, needle angle in degrees clockwise from straight up.
export const n1Angle = (n1) => -105 + (Math.min(110, Math.max(0, n1)) / 110) * 210;

// The flaps lever to what the display writes, and how far the slats and flaps run (track
// positions): the aircraft's (flaps.shown, src/aircraft.js). On the ground a position can show as
// another (flaps.onGround: lever 1 is CONF 1+F, slats and a little flap, for take-off); in the air it is 1.
const NO_FLAPS = ['', 0, 0];
function flapsShown(s) {
  const a = aircraftOf(s);
  const lever = s.controls.flaps;
  const shown = (!s.airborne && a.flapsOnGround[lever]) || lever;
  return a.flapsShown[shown] ?? a.flapsShown[a.flaps[0]] ?? NO_FLAPS;
}

// The thrust limit, top right, as the PFD's thrust column (src/fma.js): FLX (take-off, flexible) on the ground and
// in the air until climb thrust is set; TOGA in a go-around until climb thrust; CLB otherwise in the air; after
// landing the flexible take-off is long gone: TOGA (the value approximate). N1 %, the aircraft's (engines.limits).
function limitOf(s) {
  const { limits } = aircraftOf(s);
  const toga = { mode: 'TOGA', value: limits.toga };
  const flx = { mode: 'FLX', value: limits.flx };
  if (!s.airborne) return s.touchdown ? toga : flx;
  if (s.thrust === 'toga') return toga;
  return s.thrust === 'flex' || s.thrust === 'stab' ? flx : { mode: 'CLB', value: limits.clb };
}

// The memo: green reminders of what is on, in the order the old cockpit listed them.
export function memoLines(s) {
  const c = s.controls;
  const memo = [];
  if (s.apu.avail) memo.push('APU AVAIL');
  if (c.seatbelts === 'on') memo.push('SEAT BELTS');
  if (c.nosmoking !== 'off') memo.push('NO SMOKING');
  if (s.parkbrake === 'set') memo.push('PARK BRK');
  if (c.spoilers === 'armed') memo.push('GND SPLRS ARMED');
  if (c.land === 'on') memo.push('LDG LT');
  return memo;
}

// The landing memo (LDG MEMO), on the approach (within 30 NM of the destination): below 2,000 ft
// radio altitude, or once the gear is down, until touchdown. Each item in cyan with its dots until done
// ("SIGNS ....ON"), then in green ("SIGNS ON"). The cabin's readiness is the screenplay's
// s.cabinReady (not set yet: not ready).
const LDG_RA_FT = 2000;
const LDG_NEAR_NM = 30;
export function ldgMemo(s) {
  const c = s.controls;
  // The landing flaps: the lever's last position (FULL), written as the display writes it.
  const a = aircraftOf(s);
  const landing = a.flaps.at(-1);
  const near = s.toGo <= LDG_NEAR_NM && ((s.radioAlt > 0 && s.radioAlt < LDG_RA_FT) || c.gear === 'down');
  if (!s.airborne || s.touchdown || !near) return null;
  return [
    ['LDG GEAR', 'DN', c.gear === 'down'],
    ['SIGNS', 'ON', c.seatbelts === 'on' && c.nosmoking !== 'off'],
    ['CABIN', 'READY', s.cabinReady === true],
    ['SPLRS', 'ARM', c.spoilers === 'armed'],
    ['FLAPS', a.flapsShown[landing]?.[0] ?? '', landing !== undefined && c.flaps === landing],
  ].map(([item, value, done]) => ({ done, text: done ? `${item} ${value}` : `${item} ${'.'.repeat(Math.max(2, 13 - item.length - value.length))}${value}` }));
}

export function ewdParams(s) {
  const [flaps, slatPos, flapPos] = flapsShown(s);
  const fob = Math.round(s.fob / 10) * 10;
  const limit = limitOf(s);
  return {
    dark: !s.powered,
    engines: [s.eng1, s.eng2].map((e) => ({
      n1: e.n1.toFixed(1),
      angle: n1Angle(e.n1),
      egt: String(Math.round(e.egt)),
      n2: e.n2.toFixed(1),
      ff: String(Math.round(e.ff / 10) * 10),
      rev: Boolean(s.rev), // the reversers open: REV in green over the dial
    })),
    limit: { mode: limit.mode, value: limit.value.toFixed(1), angle: n1Angle(limit.value) },
    fob,
    fobText: `FOB: ${fob} KG`,
    flaps, slatPos, flapPos,
    memo: s.powered ? memoLines(s) : [],
    ldg: s.powered ? ldgMemo(s) : null,
  };
}

// --- Browser drawing -------------------------------------------------------

const R = (x) => Math.round(x * 10) / 10;
const DIAL_R = 46;
const DIALS = [[72, 62], [222, 62]]; // N1 dial centres, ENG 1 and ENG 2
const LABEL_X = 147; // the centre column with the parameter names
const ROWS = { egt: 134, n2: 162, ff: 190 };
const SPLIT = 204; // the line above the memo
const MEMO = { x: [10, 210], y: [226, 249, 272, 295] };
const LDG = { x: [8, 48], y: [222, 240, 258, 276, 294] };
const FLAP = { x: 335, y: 92 }; // the slat/flap diagram's wing root
const SLAT_AT = (i) => [FLAP.x - 15 - i * 13, FLAP.y + 4 + i * 6];
const FLAP_AT = (i) => [FLAP.x + 15 + i * 11, FLAP.y + 4 + i * 6];

const polar = (cx, cy, r, deg) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)];
function arc(cx, cy, r, from, to) {
  const [ax, ay] = polar(cx, cy, r, from);
  const [bx, by] = polar(cx, cy, r, to);
  return `M${R(ax)} ${R(ay)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${R(bx)} ${R(by)}`;
}

function buildDial(add, svg, [cx, cy]) {
  let ticks = '';
  for (let n1 = 0; n1 <= 100; n1 += 10) {
    const a = n1Angle(n1);
    const [x0, y0] = polar(cx, cy, DIAL_R, a);
    const [x1, y1] = polar(cx, cy, DIAL_R - (n1 % 50 === 0 ? 8 : 4), a);
    ticks += `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`;
  }
  add(svg, 'path', { d: arc(cx, cy, DIAL_R, -105, n1Angle(104)) + ticks, stroke: COLORS.white, 'stroke-width': 1.8, fill: 'none' });
  // The red line beyond 104 %.
  add(svg, 'path', { d: arc(cx, cy, DIAL_R, n1Angle(104), 105), stroke: '#ff3b3b', 'stroke-width': 3.5, fill: 'none' });
  for (const [n1, text] of [[50, '5'], [100, '10']]) {
    const [x, y] = polar(cx, cy, DIAL_R - 20, n1Angle(n1));
    add(svg, 'text', { x: R(x), y: R(y + 7), 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 18 }, text);
  }
  const limit = add(svg, 'path', { stroke: COLORS.amber, 'stroke-width': 3, 'stroke-linecap': 'round' });
  const needle = add(svg, 'path', { stroke: COLORS.green, 'stroke-width': 3, 'stroke-linecap': 'round' });
  add(svg, 'circle', { cx, cy, r: 2.5, fill: COLORS.green });
  add(svg, 'rect', { x: cx - 32, y: cy + 18, width: 64, height: 28, fill: '#000', stroke: '#8a939d', 'stroke-width': 1.4 });
  const n1 = add(svg, 'text', { x: cx + 28, y: cy + 41, 'text-anchor': 'end', fill: COLORS.green, 'font-size': 23 }, '');
  // REV: in a small box over the dial's centre, when the reverser is open.
  const rev = add(svg, 'g', { display: 'none' });
  add(rev, 'rect', { x: cx - 22, y: cy - 30, width: 44, height: 24, fill: '#000', stroke: COLORS.white, 'stroke-width': 1.4 });
  add(rev, 'text', { x: cx, y: cy - 11, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 20 }, 'REV');
  const value = (row) => add(svg, 'text', { x: cx, y: ROWS[row], 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 22 }, '');
  return { cx, cy, limit, needle, n1, rev, egt: value('egt'), n2: value('n2'), ff: value('ff') };
}

// A label in the centre column: the name in white, the unit in cyan.
function centreLabel(add, svg, y, name, unit) {
  const t = add(svg, 'text', { x: LABEL_X, y, 'text-anchor': 'middle', 'font-size': 17 });
  add(t, 'tspan', { fill: COLORS.white }, name);
  add(t, 'tspan', { fill: COLORS.cyan }, unit);
}

function buildFlaps(add, svg) {
  // The wing root (fixed), the S and F letters, and small dots at each position the surfaces can reach.
  add(svg, 'path', { d: `M${FLAP.x - 13} ${FLAP.y - 6}L${FLAP.x + 13} ${FLAP.y - 6}L${FLAP.x + 13} ${FLAP.y + 2}L${FLAP.x - 13} ${FLAP.y + 4}Z`, fill: 'none', stroke: COLORS.white, 'stroke-width': 1.6 });
  let dots = '';
  for (let i = 1; i <= 3; i++) { const [x, y] = SLAT_AT(i); dots += `M${R(x)} ${R(y)}h0.1`; }
  for (let i = 1; i <= 4; i++) { const [x, y] = FLAP_AT(i); dots += `M${R(x)} ${R(y)}h0.1`; }
  add(svg, 'path', { d: dots, stroke: COLORS.white, 'stroke-width': 3, 'stroke-linecap': 'round' });
  add(svg, 'text', { x: FLAP.x - 50, y: FLAP.y - 4, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 17 }, 'S');
  add(svg, 'text', { x: FLAP.x + 50, y: FLAP.y - 4, 'text-anchor': 'middle', fill: COLORS.white, 'font-size': 17 }, 'F');
  const slat = add(svg, 'path', { fill: COLORS.green });
  const flap = add(svg, 'path', { fill: COLORS.green });
  const label = add(svg, 'text', { x: FLAP.x, y: FLAP.y + 46, 'text-anchor': 'middle', fill: COLORS.green, 'font-size': 22 }, '');
  return { slat, flap, label };
}

// A green wedge from the wing root to the surface's position (the slat forward-left, the flap aft-right).
function surface(root, [x, y], side) {
  return `M${R(root[0])} ${R(root[1] - 3)}L${R(x)} ${R(y - 3)}L${R(x - side * 2)} ${R(y + 4)}L${R(root[0])} ${R(root[1] + 4)}Z`;
}

export function createEwd(container) {
  const doc = container.ownerDocument;
  const add = svgBuilder(doc);
  const svg = add(null, 'svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'glass', role: 'img', 'aria-label': 'Engine and warning display',
    'font-family': FONT, 'text-rendering': 'geometricPrecision',
  });
  add(svg, 'rect', { width: WIDTH, height: HEIGHT, fill: '#000' });
  const root = add(svg, 'g');
  const dials = DIALS.map((c) => buildDial(add, root, c));
  centreLabel(add, root, DIALS[0][1] - 4, 'N1', '');
  centreLabel(add, root, DIALS[0][1] + 16, '', '%');
  centreLabel(add, root, ROWS.egt - 1, 'EGT ', '°C');
  centreLabel(add, root, ROWS.n2 - 1, 'N2 ', '%');
  centreLabel(add, root, ROWS.ff - 1, 'F.F ', 'KG/H');

  // Top right: the thrust limit, then FOB.
  const limitText = add(root, 'text', { x: 276, y: 24, 'font-size': 20 });
  const limitMode = add(limitText, 'tspan', { fill: COLORS.cyan, 'font-size': 18 }, '');
  const limitValue = add(limitText, 'tspan', { fill: COLORS.green, dx: 6 }, '');
  add(limitText, 'tspan', { fill: COLORS.cyan, 'font-size': 17, dx: 3 }, '%');
  const fobText = add(root, 'text', { x: 276, y: 54, 'font-size': 20 });
  add(fobText, 'tspan', { fill: COLORS.white, 'font-size': 17 }, 'FOB:');
  const fob = add(fobText, 'tspan', { fill: COLORS.green, dx: 6 }, '');
  add(fobText, 'tspan', { fill: COLORS.cyan, 'font-size': 16, dx: 5 }, 'KG');
  const flaps = buildFlaps(add, root);

  // The memo area under a white line, in two columns.
  add(root, 'path', { d: `M4 ${SPLIT}H396M200 ${SPLIT + 6}V296`, stroke: COLORS.white, 'stroke-width': 1.6, fill: 'none' });
  const memo = [];
  for (const x of MEMO.x) for (const y of MEMO.y) memo.push(add(root, 'text', { x, y, fill: COLORS.green, 'font-size': 20 }, ''));
  // The landing memo takes the left column: LDG in white, then its five items, a little smaller.
  const ldg = add(root, 'g', { display: 'none' });
  add(ldg, 'text', { x: LDG.x[0], y: LDG.y[0], fill: COLORS.white, 'font-size': 17, 'text-decoration': 'underline' }, 'LDG');
  const ldgLines = LDG.y.map((y) => add(ldg, 'text', { x: LDG.x[1], y, 'font-size': 17 }, ''));

  container.replaceChildren(svg);
  const set = attrCache();

  function update(state) {
    const p = ewdParams(state);
    set(root, 'display', p.dark ? 'none' : 'inline');
    if (p.dark) return p;
    p.engines.forEach((e, i) => {
      const d = dials[i];
      const [x0, y0] = polar(d.cx, d.cy, 6, e.angle);
      const [x1, y1] = polar(d.cx, d.cy, DIAL_R + 4, e.angle);
      set(d.needle, 'd', `M${R(x0)} ${R(y0)}L${R(x1)} ${R(y1)}`);
      const [l0x, l0y] = polar(d.cx, d.cy, DIAL_R + 2, p.limit.angle);
      const [l1x, l1y] = polar(d.cx, d.cy, DIAL_R + 9, p.limit.angle);
      set(d.limit, 'd', `M${R(l0x)} ${R(l0y)}L${R(l1x)} ${R(l1y)}`);
      set(d.n1, '#text', e.n1);
      set(d.egt, '#text', e.egt);
      set(d.n2, '#text', e.n2);
      set(d.ff, '#text', e.ff);
      set(d.rev, 'display', e.rev ? 'inline' : 'none');
    });
    set(limitMode, '#text', p.limit.mode);
    set(limitValue, '#text', p.limit.value);
    set(fob, '#text', String(p.fob));

    const rootL = [FLAP.x - 13, FLAP.y];
    const rootR = [FLAP.x + 13, FLAP.y];
    set(flaps.slat, 'display', p.slatPos ? 'inline' : 'none');
    set(flaps.flap, 'display', p.flapPos ? 'inline' : 'none');
    if (p.slatPos) set(flaps.slat, 'd', surface(rootL, SLAT_AT(p.slatPos), -1));
    if (p.flapPos) set(flaps.flap, 'd', surface(rootR, FLAP_AT(p.flapPos), 1));
    set(flaps.label, '#text', p.flaps);

    // With the landing memo on the left, the other memo lines move to the right column.
    const lines = p.ldg ? [...Array(MEMO.y.length).fill(''), ...p.memo] : p.memo;
    memo.forEach((node, i) => set(node, '#text', lines[i] ?? ''));
    set(ldg, 'display', p.ldg ? 'inline' : 'none');
    if (p.ldg) {
      p.ldg.forEach((item, i) => {
        set(ldgLines[i], '#text', item.text);
        set(ldgLines[i], 'fill', item.done ? COLORS.green : COLORS.cyan);
      });
    }
    set(svg, 'aria-label', `Engine display: N1 ${p.engines[0].n1} and ${p.engines[1].n1} %, ${p.fobText}${p.memo.length ? `, ${p.memo.join(', ')}` : ''}`);
    return p;
  }
  return { update, svg };
}
