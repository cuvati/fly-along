// The Alps beside us (docs/2026-12-24-alps-cruise/; the idea, "A4", from the sketches of the same day): Nice →
// Innsbruck's cruise crosses the Po plain with the whole southern side of the Alps along its left. A scenery file with
// `alpsBeside: true` has them, and the plain they stand on; no other flight draws a shape of it.
//
// THE PLAIN lies over the ground far below (src/far-ground.js) while the chain is there: one soft green, paling
// into the haze towards the horizon, so the ground reads as land and not as sea.
//
// THE CHAIN is real summits (RIDGES: latitude, longitude, height; docs/flight-facts.md). Each is put on the glass from
// where we are: across by its bearing off the nose (as the sun and the hills are, panPerRad); its foot where the ground
// at its distance lies under the horizon, with the earth's curve in it (footDrop); its top RISE times its true height
// above that foot. That is the one liberty, the same for every summit, so near ones pass far ones and each stands as
// tall beside its neighbours as it really does. A mountain's own outline is made up (SHAPES).
//
// A mountain is drawn once, in km, and then only moved and scaled (one transform each, when we have flown MOVE_KM);
// its path data is never written again. Each fades out towards its foot into the plain: no edge, no shore.
//
// THE HANDOVER to the valley (src/valley.js) is haze thickening, never glass: the mountains stay whole and their colours
// go to the sky's at the horizon and the plain's under it (SINK), the plain's far edge to that same sky, so there is no
// horizon line left behind them to show through; the valley comes in over them meanwhile.
//
// A leaf module: src/far-ground.js calls it and hands it the frame's helpers.
import { hazeAt } from './far-patches.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const RAD = Math.PI / 180;
const EARTH_KM = 6371;
const KM_PER_FT = 0.0003048;

// How many times taller than life every summit is drawn, and the height (km) above which the ground is white.
export const RISE = 8;
export const SNOW_LINE = 2.5;
// They come in with the last of the climb (ft), as its haze and the coast's ground go. As the valley comes in (NM to go:
// src/valley.js SEEN_NM 170 to FROM_NM 160) they sink into the haze, wholly so by SINK's end; what is then left of them,
// the haze's own colour, is taken away (CHAIN_OUT), and last the plain, under a valley nearly whole (PLAIN_OUT).
export const ALT_IN = Object.freeze([28500, 32000]);
export const SINK = Object.freeze([174.5, 166]);
export const CHAIN_OUT = Object.freeze([166.5, 164.5]);
export const PLAIN_OUT = Object.freeze([164, 160.5]);
// Written again only when we have flown this far (km: at 50 km off, a quarter of a px; seven or eight times a second) or climbed this much (ft).
export const MOVE_KM = 0.03;
export const MOVE_FT = 60;
// Not drawn further than this off the nose (degrees: the full view shows about a hundred each side).
export const SEEN_DEG = 125;

// Far to near: the order they are painted in. kind: snow (rock with a white top), or hills (the wooded ones in front, no
// snow). Each top [lat, lon, km, name, shape].
export const RIDGES = Object.freeze([
  { name: 'Tauern', kind: 'snow', tops: [[47.074, 12.695, 3.798, 'Grossglockner', 0], [47.109, 12.346, 3.666, 'Grossvenediger', 3], [46.972, 11.728, 3.51, 'Hochfeiler', 1]] },
  { name: 'Ötztal', kind: 'snow', tops: [[46.962, 11.154, 3.505, 'Zuckerhütl', 1], [46.885, 10.867, 3.768, 'Wildspitze', 2], [46.798, 10.727, 3.739, 'Weisskugel', 0]] },
  { name: 'Bernese Alps', kind: 'snow', tops: [[46.537, 8.126, 4.274, 'Finsteraarhorn', 0]] },
  { name: 'Western Alps', kind: 'snow', tops: [[45.833, 6.865, 4.81, 'Mont Blanc', 3], [45.204, 7.077, 3.538, 'Rocciamelone', 0], [44.667, 7.092, 3.841, 'Monte Viso', 0], [45.517, 7.267, 4.061, 'Gran Paradiso', 1], [45.938, 7.299, 4.309, 'Grand Combin', 2], [45.976, 7.659, 4.478, 'Matterhorn', 0], [45.937, 7.867, 4.634, 'Monte Rosa', 3]] },
  { name: 'Lepontine Alps', kind: 'snow', tops: [[46.25, 8.11, 3.553, 'Monte Leone', 1], [46.128, 8.012, 4.013, 'Weissmies', 2], [46.412, 8.469, 3.273, 'Basodino', 0], [46.494, 9.04, 3.402, 'Rheinwaldhorn', 3], [46.497, 9.283, 3.279, 'Pizzo Tambo', 0]] },
  { name: 'Dolomites', kind: 'snow', tops: [[46.452, 12.261, 3.264, 'Antelao', 0], [46.435, 11.851, 3.343, 'Marmolada', 3]] },
  { name: 'Ortler', kind: 'snow', tops: [[46.509, 10.545, 3.905, 'Ortler', 2], [46.417, 10.285, 3.439, 'Cima Piazzi', 1]] },
  { name: 'Bernina', kind: 'snow', tops: [[46.38, 9.42, 3.163, 'Pizzo Stella', 0], [46.382, 9.908, 4.048, 'Piz Bernina', 1], [46.269, 9.749, 3.678, 'Monte Disgrazia', 0]] },
  { name: 'Adamello and Brenta', kind: 'snow', tops: [[46.22, 10.664, 3.558, 'Presanella', 0], [46.179, 10.9, 3.151, 'Cima Brenta', 1], [46.156, 10.496, 3.539, 'Adamello', 3]] },
  // (The hills each on their own: near, each stands at a height of its own on the glass, and takes the plain's colour there.)
  { name: 'The Veneto foothills', kind: 'hills', tops: [[45.873, 11.799, 1.775, 'Monte Grappa', 1]] },
  { name: 'The Lugano foothills', kind: 'hills', tops: [[45.931, 9.02, 1.704, 'Monte Generoso', 0]] },
  { name: 'The Lake Maggiore foothills', kind: 'hills', tops: [[45.88, 8.451, 1.492, 'Mottarone', 1]] },
  { name: 'The Bergamo foothills', kind: 'hills', tops: [[45.735, 9.819, 1.16, 'Monte Misma', 1]] },
]);

// --- Where things stand ---------------------------------------------------------------------------------
// The bearing (degrees true) and distance (km) of a point from another, on the sphere.
export function fromHere(here, [lat, lon]) {
  const east = (lon - here.lon) * RAD;
  const [a, b] = [here.lat * RAD, lat * RAD];
  const h = Math.sin((b - a) / 2) ** 2 + Math.cos(a) * Math.cos(b) * Math.sin(east / 2) ** 2;
  const bearing = Math.atan2(Math.sin(east) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(east)) / RAD;
  return { bearing: (bearing + 360) % 360, km: 2 * EARTH_KM * Math.asin(Math.sqrt(h)) };
}
// How far under the horizon (radians) the ground km away lies, seen from alt ft (none past the horizon).
export function footDrop(km, alt) {
  const up = Math.max(0.1, alt * KM_PER_FT);
  const eye = EARTH_KM + up;
  const horizon = Math.acos(EARTH_KM / eye);
  const a = km / EARTH_KM;
  if (a >= horizon) return 0;
  return Math.atan2(eye - EARTH_KM * Math.cos(a), EARTH_KM * Math.sin(a)) - horizon;
}
// The chain is drawn round one bearing, the middle of its spread, and slid by the nose's own.
export const MIDDLE = 340;
const turnTo = (bearing, from) => ((((bearing - from) % 360) + 540) % 360) - 180;
// A point on the glass: x (px right of MIDDLE's), foot (px under the horizon), wide (px a km across), tall (px a km of
// height), km, bearing.
export function stand(here, point, { pxPerDeg, panPerRad }) {
  const { bearing, km } = fromHere(here, point);
  const perRad = pxPerDeg / RAD;
  return { x: turnTo(bearing, MIDDLE) * RAD * panPerRad, foot: footDrop(km, here.alt) * perRad, wide: panPerRad / km, tall: (perRad * RISE) / km, km, bearing };
}

// --- A mountain's shape ----------------------------------------------------------------------------------
// Outlines, left foot to right foot: [across (-1 to 1 of its half width), up (0 to 1 of its height)]; the top at [0, 1].
export const SHAPES = Object.freeze({
  snow: [
    [[-1, 0], [-0.6, 0.3], [-0.42, 0.4], [-0.2, 0.74], [0, 1], [0.17, 0.72], [0.34, 0.56], [0.58, 0.28], [1, 0]],
    [[-1, 0], [-0.55, 0.36], [-0.28, 0.6], [0, 1], [0.15, 0.78], [0.3, 0.84], [0.56, 0.42], [1, 0]],
    [[-1, 0], [-0.58, 0.42], [-0.36, 0.8], [-0.2, 0.7], [0, 1], [0.24, 0.62], [0.5, 0.36], [1, 0]],
    [[-1, 0], [-0.62, 0.42], [-0.32, 0.86], [-0.17, 0.79], [0, 1], [0.2, 0.84], [0.42, 0.62], [0.64, 0.3], [1, 0]],
  ],
  hills: [
    [[-1, 0], [-0.6, 0.2], [-0.34, 0.8], [0, 1.1], [0.28, 0.8], [0.55, 0.3], [1, 0]],
    [[-1, 0], [-0.7, 0.35], [-0.46, 0.74], [-0.24, 0.6], [0, 1.2], [0.3, 0.62], [0.62, 0.34], [1, 0]],
  ],
});
// The crest that comes down the face from the top: its left side in the sun, its right in shade; the shade stops
// SHADE_TO of the way up.
const CREST = [[0, 1], [0.06, 0.82], [-0.02, 0.66], [0.09, 0.48], [0.03, 0.3]];
const SHADE_TO = 0.3;
// Half as wide as this many times its height (true km across for true km up; the height is then drawn RISE times).
export const WIDE = Object.freeze({ snow: 7.5, hills: 20 });
// Where a line of points, from the top down, crosses a height.
function across(line, v) {
  for (let i = 1; i < line.length; i++) {
    const [[x0, y0], [x1, y1]] = [line[i - 1], line[i]];
    if ((y0 - v) * (y1 - v) <= 0 && y0 !== y1) return x0 + ((x1 - x0) * (v - y0)) / (y1 - y0);
  }
  return line.at(-1)[0];
}
// A mountain's paths in km, its foot's middle at 0 0: { body, shade, snow, snowShade } ('' where it has none), and span: how far
// down from the top each reaches (shares of its height).
export function mountain([, , high, , shape = 0], kind) {
  const outline = SHAPES[kind][shape];
  const w = high * WIDE[kind];
  const poly = (pts) => `M${pts.map(([x, y]) => `${+(x * w).toFixed(2)} ${+(-y * high).toFixed(3)}`).join('L')}Z`;
  const topAt = outline.findIndex(([x]) => x === 0);
  const left = outline.slice(0, topAt + 1).reverse(); // (from the top down)
  const right = outline.slice(topAt);
  const cut = (side, v) => { const under = side.findIndex(([, y]) => y <= v); return [...side.slice(0, under < 0 ? side.length : under), [across(side, v), v]]; };
  // (A wooded hill is one flat colour, its outline round.)
  if (kind === 'hills') {
    const at = outline.map(([x, y]) => [x * w, -y * high]);
    const pt = ([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(3)}`;
    const half = at.map((q, i) => (i ? [(q[0] + at[i - 1][0]) / 2, (q[1] + at[i - 1][1]) / 2] : q));
    return { body: `M${pt(at[0])}${at.slice(1, -1).map((q, i) => `Q${pt(q)} ${pt(i === at.length - 3 ? at.at(-1) : half[i + 2])}`).join('')}Z`, shade: '', snow: '', snowShade: '', span: { body: 1 } };
  }
  const out = { body: poly(outline), shade: poly([...cut(right, SHADE_TO), ...[...CREST].reverse()]), snow: '', snowShade: '', span: { body: 1, shade: 1 - SHADE_TO } };
  const s = SNOW_LINE / high;
  if (s > 0.94) return out;
  // The snow: from the top to the snow line, its lower edge in a few big teeth.
  const tooth = Math.min(0.09, (1 - s) * 0.3);
  const crest = cut(CREST, s - tooth * 0.4);
  const mid = crest.at(-1);
  const up = [...crest].reverse();
  const edge = (from, teeth) => teeth.map(([t, u]) => [from[0] + (mid[0] - from[0]) * t, s + tooth * u]);
  const [l, r] = [cut(left, s), cut(right, s)];
  out.snow = poly([...l, ...edge(l.at(-1), [[0.22, -0.8], [0.45, 0.9], [0.72, -0.9]]), ...up]);
  out.snowShade = poly([...r, ...edge(r.at(-1), [[0.3, -0.7], [0.62, 0.9]]), ...up]);
  Object.assign(out.span, { snow: 1 - (s - 0.9 * tooth), snowShade: 1 - (s - 0.7 * tooth) });
  return out;
}

// --- The frame ------------------------------------------------------------------------------------------
// How much of the chain and of the plain shows, by the height and the distance to go alone, and where we are.
export function alpsParams({ alt, toGo, lat, lon, heading, pxPerDeg, panPerRad }) {
  const came = smooth((alt - ALT_IN[0]) / (ALT_IN[1] - ALT_IN[0]));
  const until = ([from, gone]) => (Number.isFinite(toGo) ? smooth((toGo - gone) / (from - gone)) : 0);
  const q = (v) => Math.round(v * 100) / 100;
  const placed = Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(heading);
  return { alpsChain: placed ? q(came * until(CHAIN_OUT)) : 0, alpsSunk: q(1 - until(SINK)), alpsPlain: q(came * until(PLAIN_OUT)), alpsHere: { lat, lon, heading, alt, pxPerDeg, panPerRad } };
}

let count = 0;
// The plain's colours down the glass: [px under the horizon as a share of PLAIN_DEPTH, how far towards the haze].
export const PLAIN_DEPTH = 150;
export const PLAIN_STOPS = Object.freeze([[0, 1], [0.05, 0.8], [0.16, 0.5], [0.42, 0.2], [1, 0]]);
// How far towards the haze the plain is, px under the horizon.
export function plainHaze(px) {
  const at = clamp01(px / PLAIN_DEPTH);
  const i = Math.max(1, PLAIN_STOPS.findIndex(([o]) => o >= at));
  const [[o0, k0], [o1, k1]] = [PLAIN_STOPS[i - 1], PLAIN_STOPS[i]];
  return k0 + ((k1 - k0) * (at - o0)) / (o1 - o0);
}
// Each part's colours down its own height: [share of it from the top, share of the plain's colour, opacity]. A hill, its
// foot near and low on the plain, melts sooner: its long ends are never seen. The snow has one colour, but takes the sky's own
// fade behind it as it sinks into the haze.
const SNOW_DOWN = [[0, 0, 1], [0.5, 0, 1], [1, 0, 1]];
const DOWN = Object.freeze({
  snow: { body: [[0, 0, 1], [0.22, 0.05, 1], [0.45, 0.1, 1], [0.78, 0.6, 1], [1, 1, 0]], shade: [[0, 0, 1], [0.5, 0.05, 0.9], [1, 0.4, 0]], snow: SNOW_DOWN, snowShade: SNOW_DOWN },
  hills: { body: [[0, 0, 1], [0.3, 0.08, 1], [0.62, 0.6, 0.85], [0.88, 1, 0]] },
});
const PARTS = Object.freeze(['body', 'shade', 'snow', 'snowShade']);
export function alpsArt(make, n, parent, { cx, horizon }) {
  const id = `alps-${++count}`;
  const defs = make('defs', {}, parent);
  const fade = (key, stops, box) => {
    const g = make('linearGradient', { id: `${id}-${key}`, x1: 0, x2: 0, ...box }, defs);
    return { fill: `url(#${id}-${key})`, stops: stops.map(([o, a]) => make('stop', { offset: o, ...(a < 1 ? { 'stop-opacity': a } : {}) }, g)) };
  };
  const plain = fade('plain', PLAIN_STOPS.map(([o]) => [o, 1]), { gradientUnits: 'userSpaceOnUse', y1: horizon, y2: horizon + PLAIN_DEPTH });
  const a = { cx, horizon, plain: make('rect', { x: -9000, y: horizon, width: 18000, height: 3000, fill: plain.fill, display: 'none' }, parent), plainStops: plain.stops };
  a.g = make('g', { display: 'none' }, parent);
  // (A gradient runs down each part's own height, whatever its size: its box is the shape's.)
  a.tops = RIDGES.flatMap(({ kind, tops }) => tops.map((top) => {
    const node = make('g', { display: 'none' }, a.g);
    const d = mountain(top, kind);
    const parts = PARTS.filter((k) => d[k]).map((k) => {
      const f = fade(`${k}-${top[3].replace(/[^a-z]/gi, '')}`, DOWN[kind][k].map(([o, , v]) => [o, v]), { y1: 0, y2: 1 });
      make('path', { d: d[k], fill: f.fill }, node);
      return { k, stops: f.stops, down: DOWN[kind][k], span: d.span[k] };
    });
    return { kind, top, node, parts, km: Infinity, foot: 0, tall: 0 };
  }));
  n.alps = a;
}
// The plain's near and far colours from the light's: green pasture with a little gold stubble in it, bluer and paler with the
// air between, wholly the sky's own at its far edge as the haze thickens (sunk).
export const plainColours = (c, mix, sunk = 0) => {
  const near = mix(mix(mix(c.grass, c.stubble ?? c.sage0, 0.14), c.sky1, 0.13), c.sky3, 0.14);
  return { near, far: mix(mix(near, mix(c.sky3, c.sky1, 0.1), 0.78), c.sky3, sunk) };
};
const COLOURS = ['sky0', 'sky1', 'sky2', 'sky3', 'snow', 'sun', 'hills', 'woods', 'grass', 'stubble', 'sage0'];
const airAt = (km) => Math.round(hazeAt(km) * 40) / 40;
// (h.skyAt: the sky's own colour at a height of the glass, windscreen.js; drop: px this ground stands under its own level.)
export function drawAlps(n, p, c, h, drop = 0) {
  const a = n.alps;
  const { set, show, mix } = h;
  const plain = show(a.plain, p.alpsPlain ?? 0);
  const chain = show(a.g, p.alpsChain ?? 0);
  if (!plain && !chain) return;
  const sunk = Math.round((p.alpsSunk ?? 0) * 50) / 50;
  const light = `${COLOURS.map((k) => c[k]).join()}|${sunk}`;
  const land = light === a.light ? a.land : plainColours(c, mix, sunk);
  const due = light !== a.light;
  if (due) PLAIN_STOPS.forEach(([, k], i) => set(a.plainStops[i], 'stop-color', mix(land.near, land.far, k)));
  [a.light, a.land] = [light, land];
  if (due) a.stale = true;
  if (!chain) return;
  const here = p.alpsHere;
  set(a.g, 'transform', `translate(${(a.cx - turnTo(here.heading, MIDDLE) * RAD * here.panPerRad).toFixed(1)} ${a.horizon})`);
  const was = a.at;
  const moved = was ? Math.hypot((here.lat - was.lat) * 111.2, (here.lon - was.lon) * 78) : Infinity;
  if (moved > MOVE_KM || Math.abs(here.alt - was.alt) > MOVE_FT) {
    a.at = here;
    for (const t of a.tops) {
      const q = stand(here, t.top, here);
      const seen = Math.abs(turnTo(q.bearing, here.heading)) < SEEN_DEG;
      set(t.node, 'display', seen ? 'inline' : 'none');
      if (seen) set(t.node, 'transform', `translate(${q.x.toFixed(1)} ${q.foot.toFixed(1)}) scale(${q.wide.toPrecision(4)} ${q.tall.toPrecision(4)})`);
      const [air, foot] = [airAt(q.km), Math.round(q.foot)];
      if (air !== t.air || foot !== t.foot) a.stale = true;
      Object.assign(t, { air, foot, tall: Math.round(q.tall * t.top[2]) });
    }
  }
  // (Their colours, worked out again only when the light, the haze or the air between has changed.)
  if (!a.stale) return;
  a.stale = false;
  const air = mix(c.sky1, c.sky3, 0.45);
  // What stands behind, px under the horizon (over it, less than 0): the plain, or the sky's own fade.
  const skyAt = h.skyAt ?? (() => c.sky3);
  const behind = (px) => (px <= 0 ? skyAt(a.horizon + drop + px) : mix(land.near, land.far, plainHaze(px)));
  const rocks = { hills: mix(c.woods, c.grass, 0.45), snow: mix(c.hills, c.sky0, 0.5) };
  const dark = mix(rocks.snow, c.sky0, 0.55);
  const white = mix(c.snow, c.sun ?? c.snow, 0.05);
  const blue = mix(c.snow, c.sky1, 0.55);
  for (const t of a.tops) {
    const plainFoot = behind(Math.max(0.01, t.foot));
    const tone = { body: mix(rocks[t.kind], air, t.air * 0.55), shade: mix(dark, air, t.air * 0.5), snow: white, snowShade: mix(blue, air, t.air * 0.3) };
    for (const { k, stops, down, span } of t.parts) down.forEach(([at, share], i) => {
      const own = share > 0 ? mix(tone[k], plainFoot, share) : tone[k];
      set(stops[i], 'stop-color', sunk > 0 ? mix(own, behind(t.foot - (1 - at * span) * t.tall), sunk) : own);
    });
  }
}
