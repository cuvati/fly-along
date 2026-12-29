// The ground far below, seen from the air: the land, the sea or the ice cap under us from the middle of
// the climb, all the cruise and down the descent until the arrival's own ground takes over. Remy, 19 Nov,
// lost in Reykjavík → Ilulissat's climb at FL226: "we dont see the ground, any horizon, so i am a bit
// lost". His call: "Show the horizon and the ground."
//
// Drawn as the islands' ocean is (src/islands.js oceanArt): flat bands, no texture, no blur, no gradient.
// Its near colour all over, then bands paler and hazier towards its horizon, and a thin pale line on the
// horizon itself, so the horizon reads clearly even where the far ground and the sky are close in value
// (at night). Its horizon is where the sea of clouds' far edge has always met the sky (the deck's flat
// under-colour's top, floorDrop + 4 px: 50 px under the eye's level at FL360), whatever the weather, deck or
// no deck, so it moves only with the height and the nose. (It was the real dip, 3.35° at FL360, about 30 px
// higher. Remy, 22 Nov: "The horizon should be lower, at the previous same cloud level of the previous
// 'clouds rug'. The new ground is partially hiding the sun too and it is strange." The picture wins over the
// true dip: the deck's far edge and the ground's horizon are one line, and the sun sets behind it as it
// did behind the old deck.) Nothing on it is drawn: from FL360 a town or a coast 200 NM away is far below a
// pixel, and nearer the deck hides most of it.
//
// It lies under everything else of the world below the sky (the mountains, the departure's ground and
// sea, the climb's land, the sea of clouds), so the Alps and a far peak stand on it, the climb's own
// ground covers it until it fades, and the sea of clouds' tops lie over it: the deck's flat under-colour
// (windscreen.js floorBase) gives way to it as we climb well above the tops (deckOpen), so it shows
// through the gaps between them; under a clear sky (clouds.clear) it fills the view to the bottom of the
// glass.
//
// What lies below along the route is the flight's own (its scenery file's `below`): the kind from the
// departure, then each change with the distance to go (NM) where it happens, mixed over BLEND_NM.
// A leaf module: windscreen-art.js and windscreen.js hand it the frame's geometry and helpers.
import { ARRIVAL, EN_ROUTE } from './phases.js';
import { createFramePace } from './frame-pace.js';
import { FOREST_KINDS, FOREST_COLOUR_KEYS, FOREST_SLOTS, PATCH_ROWS, patchRowsDrawn, patchAltitude, patchRowPaths, ringPath, hazeAt, waterPaths, waterRebuild, waterMove, WATER_MOTION, eyeOf, aheadOf } from './far-patches.js';
import { townArt, townsOn, farTownsAt, drawTownsFrom } from './valley-towns.js';
import { alpsParams, alpsArt, drawAlps } from './alps-beside.js';
import { WOODS_KIND, RIVER_STROKE, RIVER_MOTION, RIVER_REACH, riverHaze, woodsParams, woodsArt, drawWoods, riverColour } from './far-woods.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

// The kinds of ground (a scenery's below[].kind): the land, the sea, the ice cap, the forests whose
// patches lie on the ground (src/far-patches.js: a family with shapes.forest only), and France's woods and
// towns (src/far-woods.js: any family; their ground is the land's own colour).
export const GROUND_KINDS = Object.freeze(['land', 'sea', 'ice', ...FOREST_KINDS, WOODS_KIND]);
// A change of ground is mixed over this many NM of the route (about 7 minutes at cruise), centred on
// where the scenery puts it.
export const BLEND_NM = 30;
// The horizon's dip below the eye's level for a height (ft): 1.06' × √ft (the standard formula: 3.35° at
// FL360), px at pxPerDeg a degree. The same as the islands' ocean (src/islands.js seaDip).
export const groundDip = (alt, pxPerDeg = 6) => (pxPerDeg * 1.06 * Math.sqrt(Math.max(0, Number(alt) || 0))) / 60;

// The bands towards the horizon, as the ocean's: [px tall from the horizon, how far towards the far colour].
export const FAR_BANDS = Object.freeze([[80, 0.3], [34, 0.6], [12, 0.85]]);
// The pale line on the horizon (px tall, its opacity).
export const HORIZON_LINE = Object.freeze({ height: 1.6, opacity: 0.85 });

// Each kind's colours from the light's own (c: the colour set of the moment, with the family's fixed
// colours): its near colour and its far colour (the haze of 200 NM of air at its horizon). Nothing new is
// invented: every colour is mixed from the family's, so each family and each light keeps its own palette.
// day: the light's daylight (0 at night, 1 by day): the land's green comes up with it.
// haze: how much of the climb's haze is still over the land (1 up to FL300, gone by FL360: landHazeAt), so
// the climb's hazed hills hand over to it without a change of colour, and it greens as we go higher.
// forest: the family's shapes.forest (src/far-patches.js): a forest kind's ground is its base colour (a
// colour of the light's set, so the light tints it), seen as the land is from afar.
export function kindColours(c, kind, mix, day = 1, haze = 0, forest = null) {
  const air = mix(c.sky1, c.sky3, 0.25);
  // The sea: the light's own sea, more than half of it the sky's blue, with a touch of the hills' shade
  // (under a low sun the family's sea is plum: with the blue it reads as water; Remy's pick of 1 Dec 2026,
  // "S2 · Blue sea, glitter", docs/2026-11-21-ice-sketches/).
  if (kind === 'sea') { const near = mix(mix(c.sea, c.sky1, 0.6), c.hills, 0.1); return { near, far: mix(near, air, 0.5) }; }
  // The ice cap: white snow with a touch of the sky's blue, none of the hills' lilac (so it stands apart from the
  // clouds' shade, which is lilac) and never the sunlit cloud tops' cream, paling towards its horizon into a bright
  // rim of the low sky's own colour (snow seen edge-on in a low sun). Remy's pick of 15 Dec, "Ice: 4, white ice"
  // (docs/2026-12-14-ice-and-glare/; before it, snow in the hills' shadow read as a lower floor of cloud).
  if (kind === 'ice') {
    const near = mix(c.snow, c.sky1, 0.22);
    return { near, far: mix(c.snow, c.sky3, 0.2) };
  }
  // The land (and the woods' ground, src/far-woods.js): the family's fields and woods (sage, woods) seen from afar, in the light's own land colour
  // (more of it the darker it is); lower down, the climb's hills under their haze (windscreen.js landBase
  // and landHaze at its thickest). Darker than the cloud tops, so they stand out over it.
  const base = FOREST_KINDS.includes(kind) ? c[forest?.kinds?.[kind]?.base] : undefined;
  const green = base ?? mix(mix(c.sage1, c.woods, 0.4), c.land, 0.3 + 0.5 * (1 - clamp01(day)));
  const hazed = mix(mix(mix(c.sage0, c.land, 0.3), c.sky3, 0.35), mix(c.sky1, c.sky0, 0.3), 0.6);
  // (A forest kind may say how much of that haze lies over it, kinds[kind].haze: New York's, seen from
  // FL300 where the climb's haze is still whole, keep their own colours under a little of it.)
  const over = FOREST_KINDS.includes(kind) && Number.isFinite(forest?.kinds?.[kind]?.haze) ? forest.kinds[kind].haze : 1;
  const near = mix(green, hazed, clamp01(haze) * over);
  return { near, far: mix(near, air, 0.5) };
}
// The climb's haze over the land, by the height: whole up to FL300, gone by FL360.
export const landHazeAt = (alt) => 1 - smooth((alt - 30000) / 6000);
// The bands and the horizon line (the lowest sky paled by the snow) from a near and a far colour.
export function groundColours(c, { near, far }, mix) {
  return { near, far, bands: FAR_BANDS.map(([, k]) => mix(near, far, k)), line: mix(c.sky3, c.snow, 0.35) };
}

// The flight's ground along the route (a resolved scenery's `below`: [{ kind, toGo }...], the first from
// the departure with toGo Infinity) at toGo NM to go: [{ kind, weight }] whose weights add up to 1, each
// change mixed in over BLEND_NM around its toGo.
export function belowAt(below, toGo) {
  const list = below?.length ? below : [{ kind: 'land', toGo: Infinity }];
  let parts = [{ kind: list[0].kind, weight: 1 }];
  for (const b of list.slice(1)) {
    const k = Number.isFinite(toGo) ? smooth((b.toGo + BLEND_NM / 2 - toGo) / BLEND_NM) : 0;
    if (k <= 0) continue;
    parts = [...parts.map((q) => ({ ...q, weight: q.weight * (1 - k) })), { kind: b.kind, weight: k }].filter((q) => q.weight > 1e-6);
  }
  return parts;
}
// The ground's near and far colours at toGo, the kinds mixed by their weights.
export function coloursAt(c, parts, mix, day = 1, haze = 0, forest = null) {
  let { near, far } = kindColours(c, parts[0].kind, mix, day, haze, forest);
  let sum = parts[0].weight;
  for (const q of parts.slice(1)) {
    sum += q.weight;
    const k = kindColours(c, q.kind, mix, day, haze, forest);
    [near, far] = [mix(near, k.near, q.weight / sum), mix(far, k.far, q.weight / sum)];
  }
  return { near, far };
}

// How much of it shows: from the climb's first few thousand feet (under the departure's own ground,
// which fades over it), all the cruise, and on the way down until the arrival's ground has taken over
// (its fields are whole by the arrival's cloud base: gone 600 ft under it); never on the ground. By the
// altitude alone, so it never pops.
export function farGroundVisible(phase, airborne, alt, arrivalBase) {
  if (!airborne) return 0;
  if (phase === 'climb' || phase === 'takeoff') return smooth((alt - 3000) / 2500);
  if (EN_ROUTE.includes(phase)) return 1;
  if (ARRIVAL.includes(phase)) return smooth((alt - (arrivalBase - 600)) / 400);
  return 0;
}
// How open the sea of clouds is to the ground below it: its flat under-colour gives way to the ground
// between 6,000 and 14,000 ft above its tops (by the height alone, both ways), so from well above it
// the gaps between its tops show the ground; close above it, as it was, the deck reads as solid cloud.
export const deckOpen = (alt, tops) => smooth((alt - tops - 6000) / 8000);

// The frame's settings (sceneParams): how much shows, where its horizon is, how open the deck is to it,
// and what lies below now. A family with its own ocean (the islands) has that instead: none of this.
// floor, floorDrop: how much of the sea of clouds shows and how far below the eye's level its rows are
// dropped (px: windscreen.js floorDrop, by the height over the tops). The deck's far edge, where it meets
// the sky, is its under-colour's top, 4 px under that; the ground's horizon line (HORIZON_LINE, centred
// DECK_TUCK under floorDrop) lies along it, its top a fifth of a pixel under the edge, so a closed deck still
// meets the sky itself and an open one or none at all shows the ground's horizon at the same height: the
// weather never moves the horizon. Above the deck's tops it is that edge, deck or no deck (from 2,000 ft over
// them: HORIZON_OVER_TOPS, by the height alone); below them (the arrival under its cloud, the first
// thousands of feet of a climb) the real dip, as before, mixed by how much of the deck shows.
export const DECK_TUCK = 5;
export const HORIZON_OVER_TOPS = 2000;
// The ground's horizon (px under the eye's level) for a height: the deck's far edge over the tops, the dip
// for the height under them.
// (over: how far it is the deck's edge, 0 to 1.)
export function horizonOver({ alt, tops, floor = 0 }) {
  return Math.max(clamp01(floor), smooth((alt - tops) / HORIZON_OVER_TOPS));
}
export function horizonDrop({ alt, tops, pxPerDeg, floor = 0, floorDrop = 0 }) {
  const dip = groundDip(alt, pxPerDeg);
  const edge = Math.max(dip, floorDrop + DECK_TUCK);
  return dip + horizonOver({ alt, tops, floor }) * (edge - dip);
}
// fields: how much of the arrival's own ground shows (its horizon FIELDS_HORIZON px below the eye's
// level): as it comes in, this ground's horizon comes up to meet it, so the two never show one above the
// other with sky between them.
export const FIELDS_HORIZON = 1;
// closed: how closed the deck's own floor is (src/weather.js: 1 for the old dense deck, whose gaps never
// show the ground at any height; 0 for today's).
// lat, lon, heading (the nose's, degrees true), panPerRad: for the forests' patches and the ring lake
// (src/far-patches.js), a family with shapes.forest only. rowsToGo: the distance France's woods' rows stream
// by (src/far-woods.js; the scene model's, windscreen.js woodsToGo), the distance to go without one.
export function farGroundParams(sc, { phase, airborne, alt, toGo, tops, pxPerDeg, floor = 0, floorDrop = 0, fields = 0, closed = 0, lat = NaN, lon = NaN, heading = 0, panPerRad = 460, rowsToGo = toGo }) {
  const on = sc.ocean ? 0 : farGroundVisible(phase, airborne, alt, sc.clouds.arrival.base);
  const open = deckOpen(alt, tops) * (1 - clamp01(closed));
  // (A family with its own ocean (the islands) draws none of this ground: its mountains stand on that
  // ocean's dip, so this horizon is the dip there, as it always was.)
  const drop = sc.ocean ? groundDip(alt, pxPerDeg) : horizonDrop({ alt, tops, pxPerDeg, floor, floorDrop });
  return {
    farGroundVisible: on,
    // (Up to it by the time the fields are a third in, so the sky between the two never shows through them.)
    farGroundDrop: drop + (FIELDS_HORIZON - drop) * smooth(3 * fields),
    // How far its horizon is the deck's edge (by the height: things standing on the far horizon follow it
    // where the deck is gone, windscreen.js belowDrop).
    farGroundOver: sc.ocean ? 0 : horizonOver({ alt, tops, floor }),
    deckOpen: on * open,
    farGroundBelow: belowAt(sc.below, toGo),
    farGroundHaze: landHazeAt(alt),
    ...(sc.forest ? forestParams(sc, { alt, toGo, lat, lon, heading, pxPerDeg, panPerRad }) : {}),
    // France's woods and towns (src/far-woods.js), on a route whose below names them only: their share by
    // the distance to go, their rows by the distance they stream by (so a direct-to never moves them).
    ...(hasWoods(sc.below) ? woodsParams(woodsShare(sc.below, toGo), { alt, toGo: Number.isFinite(rowsToGo) ? rowsToGo : toGo, lat, lon, heading, pxPerDeg, panPerRad }) : {}),
    // The Alps beside the route and the plain they stand on (src/alps-beside.js), a scenery that has them only.
    ...(sc.alpsBeside ? alpsParams({ alt, toGo, lat, lon, heading, pxPerDeg, panPerRad }) : {}),
    // The towns' lights far below (src/valley-towns.js), where we are and how much of them this ground's
    // set shows by the height (on the arrival, none in or under its cloud: the fields' own set takes over).
    ...(sc.towns ? { townsFarHere: { lat, lon, heading, alt, pxPerDeg, panPerRad }, townsFarAmount: farTownsAt(alt, ARRIVAL.includes(phase), sc.clouds.arrival.base) } : {}),
    // The boats' lights on the sea at night (drawNightSea), a route whose scenery places some only: where we are.
    ...(sc.boats ? { boatsHere: { lat, lon, heading, alt, pxPerDeg, panPerRad } } : {}),
  };
}
// Whether a route's below names the woods, and their share of the ground at toGo.
// Whether a route's below names the sea (the clear night sea is built only then).
export const hasSea = (below) => Array.isArray(below) && below.some((b) => b?.kind === 'sea');
export const hasWoods = (below) => Array.isArray(below) && below.some((b) => b?.kind === WOODS_KIND);
export const woodsShare = (below, toGo) => belowAt(below, toGo).filter((q) => q.kind === WOODS_KIND).reduce((a, q) => a + q.weight, 0);
// The forests' patches (src/far-patches.js): how much of them shows (the share of the ground below that
// is forest, by the height), their rows as drawn, and where we are for the ring lake. The rows only while
// they show.
export function forestParams(sc, { alt, toGo, lat, lon, heading, pxPerDeg, panPerRad }) {
  const forest = belowAt(sc.below, toGo).filter((q) => FOREST_KINDS.includes(q.kind)).reduce((a, q) => a + q.weight, 0);
  const amount = Math.round(forest * patchAltitude(alt) * 50) / 50;
  return {
    forestVisible: amount,
    forestRows: amount > 0 ? patchRowsDrawn(toGo, alt, { pxPerDeg, panPerRad }) : [],
    forestHere: { lat, lon, heading, alt, toGo, pxPerDeg, panPerRad },
  };
}

// The art: a group of flat rects under the world's mountains (windscreen-art.js buildArt), the horizon at
// geo.horizon (the group is moved down by farGroundDrop). Wide and deep enough for a 30° bank and the side window.
// geo.forest: the family's shapes.forest: its patches' rows (src/far-patches.js), over the ground's own
// colours and its bands, under the horizon line, and the ring lake over them.
export function farGroundArt(make, n, parent, geo) {
  n.farGround = make('g', { display: 'none' }, parent);
  n.farGroundNear = make('rect', { x: -9000, y: geo.horizon, width: 18000, height: 3000 }, n.farGround);
  n.farGroundBands = FAR_BANDS.map(([h]) => make('rect', { x: -9000, y: geo.horizon, width: 18000, height: h }, n.farGround));
  // France's woods and towns (src/far-woods.js), over the ground's colours and its bands, under the horizon
  // line; the flight's own river with them when no forest draws it (over the woods, an outline in its own
  // colour keeping it a thin line where it lies across our track far off).
  if (geo.woods) woodsArt(make, n, n.farGround, geo);
  n.farGroundLine = make('rect', { x: -9000, y: geo.horizon - HORIZON_LINE.height / 2, width: 18000, height: HORIZON_LINE.height, 'fill-opacity': HORIZON_LINE.opacity }, n.farGround);
  // The Alps beside the route, on their plain (src/alps-beside.js), over the ground's colours and its horizon line.
  if (geo.alpsBeside) alpsArt(make, n, n.farGround, { cx: geo.cx ?? 800, horizon: geo.horizon });
  // The sun's path on the sea (a sea under it only): short glints under the sun, dense and wide at the
  // horizon, sparse towards us (sunGlintPaths), moved with the sun (sunShift).
  n.farGroundSunPath = make('g', { display: 'none' }, n.farGround);
  n.farGroundGlintList = sunGlints(geo.sunX, geo.horizon);
  n.farGroundGlintsHidden = '';
  n.farGroundGlints = sunGlintPaths(geo.sunX, geo.horizon, null, n.farGroundGlintList).map((d, i) => make('path', { d, 'fill-opacity': SUN_GLINT_SHARE[i] }, n.farGroundSunPath));
  if (geo.forest) {
    n.forest = make('g', { display: 'none' }, n.farGround);
    n.farGround.insertBefore(n.forest, n.farGroundLine);
    n.forestGeo = { cx: geo.cx ?? 800, horizon: geo.horizon };
    n.forestSpec = geo.forest;
    n.forestRows = [];
    for (let i = 0; i < PATCH_ROWS; i++) {
      const row = make('g', { display: 'none' }, n.forest);
      n.forestRows.push({ row, slots: patchRowPaths(i + 1).map((d) => make('path', { d }, row)) });
    }
    n.forestRing = make('path', { 'fill-rule': 'evenodd', d: 'M0 0' }, n.forest);
    // A flight's own lakes and river at their real places (far-patches.js waterPaths): a path a band of haze.
    if (geo.waters) n.forestWaters = WATER_MOTION.slice(1).map(() => make('path', { d: 'M0 0' }, n.forest));
    n.forestWatersSpec = geo.waters ?? null;
  }
  if (geo.woods && geo.waters && !geo.forest) {
    n.woodsWaters = RIVER_MOTION.slice(1).map(() => make('path', { d: 'M0 0', 'stroke-width': RIVER_STROKE, 'stroke-linejoin': 'round' }, n.woods));
    n.woodsWatersSpec = geo.waters;
  }
  // The towns' lights at dusk and night (src/valley-towns.js), over the ground and its horizon line.
  if (geo.towns) n.townsFar = townArt(make, n.farGround, geo.towns.places, 'far', geo.townsWet ?? null);
  n.townsGeo = { cx: geo.cx ?? 800, horizon: geo.horizon };
  // The clear night sea (its glow, the aurora's sheen, the moon's path, the boats' lights), under the line: on a
  // route with a sea below only (geo.sea).
  if (geo.sea) nightSeaArt(make, n, geo);
}
// The sun's path on the sea as glitter (Remy's pick of 1 Dec 2026, "S2 · Blue sea, glitter"): SUN_GLINTS
// short, thin glints in a column under the sun, most of them near the horizon (px below it: a draw to the
// power SUN_GLINT_POW, out to SUN_GLINT_DEPTH), spread widest there and narrowing gently towards us, thinning
// out as they come (no knot at the fan's tip), a px tall far off (never under, or they grey). Built once (seeded), at the sun's
// place with no turn (geo.sunX), in two paths: the far ones (under SUN_GLINT_FAR px below the horizon), the
// brightest, and the near ones (SUN_GLINT_SHARE: each path's opacity). Their colour: the sun's, whitened by
// the snow, more so the higher the sun (sunGlintColour: gold-white low, near white high). How strongly they
// show: the sea's share × (how much of the sun shows × the daylight × SUN_GLINT_GAIN, at most 1): the low
// polar sun of Reykjavík → Ilulissat, daylight 0.4, already shows them whole, as the sketch drew them at
// 650 NM to go; over a change of ground they fade with the sea.
export const SUN_GLINTS = 120;
export const SUN_GLINT_DEPTH = 85;
export const SUN_GLINT_POW = 2.2;
export const SUN_GLINT_FAR = 12;
export const SUN_GLINT_SHARE = Object.freeze([1, 0.9]);
export const SUN_GLINT_GAIN = 2.5;
// The glints themselves: { x (the middle), y (the top), w, h, far (0: the far path, 1: the near one) }, in the
// far ground's own px (before its drop and the sun's slide).
export function sunGlints(sunX, horizon) {
  let s = 21;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  for (let i = 0; i < SUN_GLINTS; i++) {
    const y = r() ** SUN_GLINT_POW * SUN_GLINT_DEPTH;
    const spread = Math.max(14, 170 - y * 1.2);
    const x = sunX + (r() - 0.5) * 2 * spread * (0.35 + 0.65 * r());
    const w = 3 + r() * 16 * (1 - y / 110);
    const h = 1.1 + y / 50;
    out.push({ x, y: horizon + y, w, h, far: y < SUN_GLINT_FAR ? 0 : 1 });
  }
  return out;
}
// The two paths, without the glints whose numbers are in `hidden` (glintsUnder).
export function sunGlintPaths(sunX, horizon, hidden = null, glints = sunGlints(sunX, horizon)) {
  const q = (v) => Math.round(v * 10) / 10;
  const out = ['', ''];
  glints.forEach((g, i) => {
    if (hidden?.includes(i)) return;
    out[g.far] += `M${q(g.x - g.w / 2)} ${q(g.y)}h${q(g.w)}v${q(g.h)}h${q(-g.w)}Z`;
  });
  return out;
}
// The glints lie on the sea, under the sea of clouds: a top drawn whole hides them. One only partly drawn (fading in
// or out: the deck's rows at their ends, the weather's tops) let them show through it, and they read as sparkle on
// the cloud, not on the water (the picture critic, 6 Dec, Reykjavík → Ilulissat's cruise). So a glint is left out
// wherever such a top is seen over it at all, GLINT_UNDER there or more (a top at a hundredth is drawn, but no eye
// sees it; at 0.3 until fix round 1, the faintest grey domes still had glitter on them, the picture critic, 14 Dec):
// cover(x, y), how much of the tops only partly drawn lies over a
// point (world px, windscreen.js glintCover); a glint by its middle and its two ends, moved by dx, dy (the sun's slide,
// the far ground's drop). Returns the hidden glints' numbers, in order.
export const GLINT_UNDER = 0.02;
export const GLINT_CHECKS = 10;
// (Checked at once, between those, when the picture has jumped: the systems' jumps (a chapter's start, a skip), or the
// glints moved by more than this many px since the frame before (the sun's slide, the far ground's drop). A turn slides
// the sun at most about 85 px a second, under 2 px a frame, and the deck with it: no check more for that.)
export const GLINT_MOVED_PX = 20;
export function glintsUnder(glints, cover, dx = 0, dy = 0) {
  const hidden = [];
  if (!cover) return hidden;
  glints.forEach((g, i) => {
    const x = g.x + dx;
    const y = g.y + dy + g.h / 2;
    if ([x, x - g.w / 2, x + g.w / 2].some((u) => cover(u, y) >= GLINT_UNDER)) hidden.push(i);
  });
  return hidden;
}
// The glints' colour: the sun's, whitened by the snow (nearly half under a low sun, most of it under a high one:
// its elevation in px over the horizon, SUN_GLINT_HIGH px for a high sun).
export const SUN_GLINT_HIGH = 80;
export const sunGlintColour = (c, mix, elevation) => mix(c.sun, c.snow ?? c.sun, 0.45 + 0.4 * smooth((Number(elevation) || 0) / SUN_GLINT_HIGH));
// Drawn while it shows: moved down to its horizon (farGroundDrop), its colours from the light (set() writes only what changed).
// Returns its colours (null while hidden): the climb's land hazes its far edge with them.
// (Its colours are worked out again only when what they come from has changed: the light's colours, the
// daylight, what lies below, to a 200th of a mix. Kept on the windscreen's own nodes, n.)
const KEYS = ['sky0', 'sky1', 'sky2', 'sky3', 'snow', 'hills', 'sea', 'land', 'sage0', 'sage1', 'woods', ...FOREST_COLOUR_KEYS];
export function drawFarGround(n, p, c, amount, h) {
  const { set, show, mix, R } = h;
  if (!n.farGround || !show(n.farGround, amount.farGround)) return null;
  set(n.farGround, 'transform', `translate(0 ${R(p.farGroundDrop ?? 0)})`);
  const parts = p.farGroundBelow ?? [{ kind: 'land', weight: 1 }];
  const day = Math.round(clamp01(p.daylight ?? 1) * 200);
  const haze = Math.round(clamp01(p.farGroundHaze ?? 0) * 200);
  const key = `${KEYS.map((k) => c[k]).join()}|${day}|${haze}|${parts.map((q) => `${q.kind}${Math.round(q.weight * 200)}`).join()}`;
  if (key !== n.farGroundKey) [n.farGroundKey, n.farGroundColours] = [key, groundColours(c, coloursAt(c, parts, mix, day / 200, haze / 200, n.forestSpec), mix)];
  const g = n.farGroundColours;
  if (n.forest) drawForest(n, p, c, parts, g, h);
  // (The woods' river: its own bands far off, fading band by band into the haze; outlined in its own colour.)
  if (n.woods && drawWoods(n, p, c, g, h) && n.woodsWaters && p.woodsHere) {
    drawWaters(n.woodsWaters, n, 'woods', p.woodsHere, n.woodsWatersSpec, riverColour(c, mix), g, h, { motion: RIVER_MOTION, reach: RIVER_REACH, hazeOf: riverHaze, stroke: true });
  }
  if (n.townsFar) {
    const here = p.townsFarHere;
    const on = here ? townsOn(p.daylight) : 0;
    if (here) drawTownsFrom(n.townsFar, { lat: here.lat, lon: here.lon, heading: here.heading, cx: n.townsGeo.cx, horizon: n.townsGeo.horizon, pan: here.panPerRad, down: eyeOf(here.alt, here.pxPerDeg) }, on, p.townsFarAmount ?? 0, h);
  }
  set(n.farGroundNear, 'fill', g.near);
  g.bands.forEach((colour, i) => set(n.farGroundBands[i], 'fill', colour));
  if (!(n.alps && p.alpsSunk > 0 && p.alpsPlain > 0)) set(n.farGroundLine, 'fill', g.line);
  if (n.alps) {
    // (The line's upper edge stands over the Alps' plain: it goes into the sky with the plain's far edge, by the same haze.)
    const lost = clamp01(p.alpsSunk ?? 0) * clamp01(p.alpsPlain ?? 0);
    if (lost > 0) set(n.farGroundLine, 'fill', mix(g.line, c.sky3, lost));
    drawAlps(n, p, c, h, R(p.farGroundDrop ?? 0));
  }
  // The sun's path, by how much of the ground is sea and how much of the sun shows (to a 50th).
  const sea = parts.filter((q) => q.kind === 'sea').reduce((a, q) => a + q.weight, 0);
  const glint = sunGlintAmount(sea, p.sunVisible, p.daylight);
  if (n.farGroundSunPath && show(n.farGroundSunPath, glint)) {
    set(n.farGroundSunPath, 'transform', `translate(${R(p.sunShift ?? 0)} 0)`);
    set(n.farGroundSunPath, 'fill', sunGlintColour(c, mix, Math.round((p.sunElevation ?? 0) / 4) * 4));
    // (Not through a top only partly drawn: glintsUnder, GLINT_CHECKS times a second by the picture's own clock (every
    // frame it cost a tenth more of the cruise view's script); at once when they show again, have moved or jumped
    // (GLINT_MOVED_PX), or without the clock.
    // The paths written again only when what is left out changes.)
    const at = n.farGroundGlintsAt;
    const [dx, dy] = [p.sunShift ?? 0, p.farGroundDrop ?? 0];
    n.farGroundGlintsAt = { dx, dy, jumps: h.jumps };
    const moved = !n.farGroundGlintsChecked || !at || at.jumps !== h.jumps || Math.abs(dx - at.dx) > GLINT_MOVED_PX || Math.abs(dy - at.dy) > GLINT_MOVED_PX;
    const paced = (n.farGroundGlintPace ??= createFramePace({ fps: GLINT_CHECKS }));
    const due = !Number.isFinite(p.drawClock) || paced.due(p.drawClock * 1000, false);
    if (moved || due) {
      n.farGroundGlintsChecked = { clock: p.drawClock };
      const hidden = glintsUnder(n.farGroundGlintList, h.glintCover?.() ?? null, p.sunShift ?? 0, p.farGroundDrop ?? 0);
      const key = hidden.join();
      if (key !== n.farGroundGlintsHidden) {
        n.farGroundGlintsHidden = key;
        sunGlintPaths(0, 0, hidden, n.farGroundGlintList).forEach((d, i) => set(n.farGroundGlints[i], 'd', d || 'M0 0'));
      }
    }
  } else if (n.farGroundSunPath) n.farGroundGlintsChecked = null;
  drawNightSea(n, p, c, g, h);
  return g;
}
// How strongly the sun's glints show (in fiftieths): the sea's share × (the sun showing × the daylight × the gain).
export const sunGlintAmount = (sea, sunVisible, daylight) => Math.round(clamp01(sea) * clamp01(clamp01(sunVisible ?? 0) * clamp01(daylight ?? 0) * SUN_GLINT_GAIN) * 50) / 50;
// Each slot's colour for what lies below (parts): a forest kind's own slot colours, any other kind's own
// near colour (the patches melt into it), mixed by their weights.
export function slotColours(c, parts, forest, mix, nearOf) {
  return Array.from({ length: FOREST_SLOTS }, (_, i) => {
    let out = null;
    let sum = 0;
    for (const q of parts) {
      const own = FOREST_KINDS.includes(q.kind) && forest?.kinds?.[q.kind] ? c[forest.kinds[q.kind].slots[i]] : nearOf(q.kind);
      sum += q.weight;
      out = out === null ? own : mix(out, own, q.weight / sum);
    }
    return out;
  });
}
// The forests' patches and the ring lake (src/far-patches.js), while they show: each row moved to its
// place (transform) at its opacity, the slots' colours when the light or the ground changes, the ring
// lake when we have moved enough to shift it.
const FOREST_KEYS = ['sky0', 'sky1', 'sky3', 'sea', 'land', 'sage0', 'sage1', 'woods', 'snow', 'hills', ...FOREST_COLOUR_KEYS];
function drawForest(n, p, c, parts, g, h) {
  const { set, show, mix, R } = h;
  if (!show(n.forest, p.forestVisible ?? 0)) return;
  const forest = n.forestSpec;
  const day = Math.round(clamp01(p.daylight ?? 1) * 200);
  const haze = Math.round(clamp01(p.farGroundHaze ?? 0) * 200);
  const key = `${FOREST_KEYS.map((k) => c[k]).join()}|${day}|${haze}|${parts.map((q) => `${q.kind}${Math.round(q.weight * 200)}`).join()}`;
  if (key !== n.forestKey) {
    n.forestKey = key;
    n.forestColours = slotColours(c, parts, forest, mix, (kind) => kindColours(c, kind, mix, day / 200, haze / 200, forest).near);
  }
  const rows = p.forestRows ?? [];
  const on = new Set(rows.map((r) => r.row));
  n.forestRows.forEach(({ row }, i) => { if (!on.has(i)) set(row, 'display', 'none'); });
  const { cx, horizon } = n.forestGeo;
  for (const r of rows) {
    const art = n.forestRows[r.row];
    const node = art.row;
    // (Its slots recoloured only while it shows, when the colours have changed since it was last coloured.)
    if (art.key !== n.forestKey) { art.key = n.forestKey; art.slots.forEach((path, i) => set(path, 'fill', n.forestColours[i])); }
    const x = p.forestPlaces?.[r.row]?.x ?? 0;
    set(node, 'display', 'inline');
    set(node, 'opacity', r.opacity);
    set(node, 'transform', `translate(${R(cx + x)} ${(horizon + r.y).toFixed(1)}) scale(${r.sx.toPrecision(4)} ${r.sy.toPrecision(4)})`);
  }
  // The ring lake: again when we have moved a twentieth of a NM, turned a fifth of a degree or climbed
  // or come down 100 ft (a fraction of a pixel at its distance).
  const here = p.forestHere;
  if (here) {
    const where = `${Math.round(here.toGo * 20)}|${Math.round(here.lat * 1000)}|${Math.round(here.lon * 1000)}|${Math.round(here.heading * 5)}|${Math.round(here.alt / 100)}`;
    if (where !== n.forestRingAt) {
      n.forestRingAt = where;
      n.forestRingShape = ringPath(here, here.heading, here.alt, { pxPerDeg: here.pxPerDeg, panPerRad: here.panPerRad, cx, horizon });
    }
    const ring = n.forestRingShape;
    if (show(n.forestRing, ring ? ring.fade : 0)) {
      set(n.forestRing, 'd', ring.d || 'M0 0');
      // (The lake's water: the forest's lake colour hazed by its distance into the ground's far colour, a
      // little less than the patches round it: a lake 10 km wide still reads 150 km off, as in the sketch.)
      const k = Math.round(0.75 * hazeAt(ring.dist) * 20) / 20;
      set(n.forestRing, 'fill', mix(c.lake ?? mix(c.sky1, c.sky3, 0.4), g.far, k));
    }
    // The flight's own waters: built again every quarter of a NM or so, carried by a transform a band between.
    if (n.forestWaters) drawWaters(n.forestWaters, n, 'forest', here, n.forestWatersSpec, c.lake ?? mix(c.sky1, c.sky3, 0.4), g, h);
  }
}
// A flight's own waters (far-patches.js waterPaths), drawn into paths (one a band of distance): built again
// every quarter of a NM or so (kept on n under the name's own keys), carried by a transform a band between,
// each band's water hazed into the ground's far colour by its distance. The paths' fills are returned.
// (motion, reach: the bands and how far off they go, waterPaths' own by default; hazeOf: a band's share of the
// far colour; stroke: outlined in its own colour too.)
function drawWaters(paths, n, name, here, spec, water, g, h, { motion = WATER_MOTION, reach, hazeOf = (b) => b.hazeK, stroke = false } = {}) {
  const { set, mix } = h;
  const { cx, horizon } = n.forestGeo ?? n.woodsGeo;
  const [atKey, drawnKey] = [`${name}WatersAt`, `${name}WatersDrawn`];
  if (waterRebuild(n[atKey], here)) {
    n[atKey] = { lat: here.lat, lon: here.lon, heading: here.heading, alt: here.alt };
    n[drawnKey] = waterPaths(here, here.heading, here.alt, spec, { pxPerDeg: here.pxPerDeg, panPerRad: here.panPerRad, cx, horizon, motion, ...(reach === undefined ? {} : { reach }) });
    n[drawnKey].forEach((b, i) => set(paths[i], 'd', b.d || 'M0 0'));
  }
  n[drawnKey].forEach((b, i) => {
    if (!b.d) return;
    set(paths[i], 'transform', waterMove(n[atKey], here, b.mid, { panPerRad: here.panPerRad, cx, horizon }));
    const fill = mix(water, g.far, Math.round(hazeOf(b) * 20) / 20);
    set(paths[i], 'fill', fill);
    if (stroke) set(paths[i], 'stroke', fill);
  });
}

// The developer switch ?below=<kind> (scene1/main.js): the scenery (as loadFlight gives it) with one kind
// below the whole way; anything not a kind, the scenery as it is.
export function holdBelow(scenery, kind) {
  if (!scenery || !GROUND_KINDS.includes(kind)) return scenery;
  return { ...scenery, below: [{ kind }] };
}

// The scenery file's `below` (scenery.js sceneryProblems): a list, the first the departure's kind alone,
// each next one a kind and the distance to go (NM) it starts at, each nearer the arrival than the last.
export function belowProblems(below, at) {
  if (below === undefined) return [];
  if (!Array.isArray(below) || below.length === 0) return [`${at} should be a list of what lies below: [{ "kind": "land" }, { "kind": "sea", "toGo": 640 }...]`];
  const out = [];
  below.forEach((b, i) => {
    if (!b || typeof b !== 'object') { out.push(`${at}[${i}] should be { "kind": ..., "toGo": NM }`); return; }
    if (!GROUND_KINDS.includes(b.kind)) out.push(`${at}[${i}].kind should be one of ${GROUND_KINDS.join(', ')} (it is ${JSON.stringify(b.kind)})`);
    if (i === 0 && b.toGo !== undefined) out.push(`${at}[0] is the departure's ground: it takes no toGo`);
    if (i > 0 && !(Number.isFinite(b.toGo) && b.toGo > 0)) out.push(`${at}[${i}].toGo should be the NM to go where it starts`);
    if (i > 1 && Number.isFinite(b.toGo) && !(b.toGo < below[i - 1].toGo - BLEND_NM)) out.push(`${at}[${i}].toGo should be more than ${BLEND_NM} NM nearer the arrival than the one before (${below[i - 1].toGo})`);
  });
  return out;
}
// Resolved: the departure's with toGo Infinity, the rest as given.
export const resolveBelow = (below) => (Array.isArray(below) && below.length ? Object.freeze(below.map((b, i) => Object.freeze({ kind: b.kind, toGo: i === 0 ? Infinity : b.toGo }))) : null);

// ---------------------------------------------------------------------------------------------------------
// The clear night sea (Remy's pick of 6 Dec 2026, "Mix B": the sky's glow on the water, the aurora's sheen, the
// moon's path and the boats' lights; docs/2026-12-07-keflavik-stage2/, from the look round
// docs/2026-12-04-keflavik-clear-sea/). Wherever a sea lies far below at night under a clear or open sky (the
// sea of clouds' tops lie over this ground, so between them it shows), nothing by day or over land. Built once
// and moved by transform and opacity only, as the sun's glints are; nothing random at draw time (each glint's
// place is drawn once, at the build, from its own seeded generator). Quiet over busy: the aurora is the subject.
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const q1 = (v) => Math.round(v * 10) / 10;
// How much of the ground below is sea (its parts' weights).
export const seaShare = (parts) => (parts ?? []).filter((q) => q.kind === 'sea').reduce((a, q) => a + q.weight, 0);
// How dark it is for the night sea: none by day, whole once the light's daylight is down to 0 (eased from
// NIGHT_SEA_DAY: the blue hour's 0.1 already shows a third of it).
export const NIGHT_SEA_DAY = 0.25;
export const nightOf = (daylight) => 1 - smooth(clamp01(Number.isFinite(daylight) ? daylight : 1) / NIGHT_SEA_DAY);
// The night sea's share of the picture: the sea below × the night.
export const nightSeaShare = (p) => clamp01(seaShare(p.farGroundBelow) * nightOf(p.daylight));
// How much of the glow, the moon's path and the boats shows (to a 50th): the night sea's share under a night sky
// showing (stars: the light's starsVisible, not the stars layer: inside a cloud the white-out covers the outside
// anyway, and tying the glow to the cloud would make it come and go with every wisp), the moon's path fainter
// (MOON_PATH_GAIN). (Drawn, the moon's path and the sheen are also faded by the sky's clearness, as the crescent and
// the ribbons they mirror are: drawNightSea's clear.)
export function nightSeaAmounts(p, stars) {
  const base = nightSeaShare(p) * clamp01(stars ?? 0);
  const q = (x) => Math.round(x * 50) / 50;
  return { glow: q(base), moon: q(base * MOON_PATH_GAIN), boats: q(base) };
}

// 1. The sky's glow on the water: from SEA_GLOW_DEPTH px under the horizon (the ground's near colour, which
// carries on under it to the bottom of the glass: no edge) up to the horizon (the far colour, SEA_GLOW_TOP of the
// way to the sky's own horizon colour: paler, still parted from the sky by the line), in SEA_GLOW_BANDS flat bands
// (each a step too small to see: a gradient instead changed how Chrome drew the whole cockpit view's sky by a
// level here and there), most of the change near the horizon (SEA_GLOW_POW). A rect a band, side by
// side. Over the ground's flat bands: at night over the sea they no
// longer show.
export const SEA_GLOW_DEPTH = 190;
export const SEA_GLOW_TOP = 0.55;
export const SEA_GLOW_BANDS = 24;
export const SEA_GLOW_POW = 1.35;
// The glow's top colour from the light's colours (c) and the ground's (g: groundColours').
export const seaGlowTop = (c, g, mix) => mix(g.far, c.sky3, SEA_GLOW_TOP);
// Its colour u of the way down (0 the horizon, 1 SEA_GLOW_DEPTH).
export const seaGlowAt = (top, near, mix, u) => mix(near, top, (1 - clamp01(u)) ** SEA_GLOW_POW);
// Its bands' bottoms (px from the horizon), and the bands from the horizon down: [that depth, its colour (the
// glow's at the band's middle)].
export const seaGlowDepths = () => Array.from({ length: SEA_GLOW_BANDS }, (_, i) => Number((((i + 1) / SEA_GLOW_BANDS) * SEA_GLOW_DEPTH).toFixed(2)));
export function seaGlowBands(top, near, mix) {
  return seaGlowDepths().map((depth, i) => [depth, seaGlowAt(top, near, mix, (i + 0.5) / SEA_GLOW_BANDS)]);
}

// 2. The aurora's sheen: under each ribbon (the family's shapes.aurora), short thin glints in its palest colour
// mixed into the sea (SHEEN_MIX: low strength; towards its photograph's palest as the aurora's own colours go,
// sheenLight), most of them far off, thinned and dimmed towards the ribbon's ends (SHEEN_END_FADE of its span) and
// towards us, each shorter the nearer it is. At each end a long tail dies away, fewer, dimmer and shorter glints
// carried SHEEN_TAIL of the span past the ribbon's end (the ribbon itself fades there too), so no edge shows. Its lower edge ragged: how deep the sheen goes changes slowly along
// the ribbon (sheenDepthAt, between SHEEN_DEPTH_LOW and 1 of SHEEN_DEPTH), so it never ends on a level line, and
// none alone near us. Under the horizon: none within SHEEN_GAP px of the line, and few in the next SHEEN_HORIZON px
// (sheenKeep: a dense even row reads as a dashed second line, and crawls). In SHEEN_TIERS paths a ribbon, each at
// its own opacity. Each ribbon's sheen is a fixed pattern moved with its ribbon (its drift, x) and faded with it
// (windscreen.js: its opacity × the night sea's share, following no faster than AURORA_MAX_STEP), and by the sky's
// clearness as the ribbon is: nothing in it twinkles.
export const SHEEN_GLINTS = 170;
export const SHEEN_DEPTH = 62;
export const SHEEN_DEPTH_LOW = 0.4;
export const SHEEN_POW = 1.55;
export const SHEEN_GAP = 3;
export const SHEEN_HORIZON = 14;
export const SHEEN_END_FADE = 0.45;
export const SHEEN_TAIL = 0.12;
export const SHEEN_TIERS = Object.freeze([1, 0.62, 0.36, 0.18]);
export const SHEEN_MIX = 0.36;
// How deep the sheen goes at u across its ribbon (0 to 1), as a share of SHEEN_DEPTH: two slow waves of its own.
export const sheenDepthAt = (u, seed = 1) => SHEEN_DEPTH_LOW + (1 - SHEEN_DEPTH_LOW) * (0.5 + 0.32 * Math.sin(u * 9.1 + seed * 2.1) + 0.18 * Math.sin(u * 23.7 + seed * 5.3));
// The share of the glints kept y px under the horizon: none in the gap, one in seven just under it, all by SHEEN_HORIZON.
export const sheenKeep = (y) => (y < SHEEN_GAP ? 0 : 0.15 + 0.85 * smooth((y - SHEEN_GAP) / SHEEN_HORIZON));
// How much of the sheen shows at u across its ribbon (0 to 1 its span; down to -SHEEN_TAIL and up to 1 + SHEEN_TAIL
// in its tails): 0 at the tails' far ends, whole SHEEN_END_FADE in from the ribbon's own.
export const sheenEnds = (u) => smooth((Math.min(u, 1 - u) + SHEEN_TAIL) / (SHEEN_END_FADE + SHEEN_TAIL)) ** 1.2;
// How strongly a glint shows, 0 to 1, by where it lies across its ribbon (u), how far under the horizon (y px) and
// how deep the sheen goes there (depth px): its ends' fade times its fade towards us (from near the top: the
// sheen sinks into the glow rather than ending on a strip).
export const sheenStrength = (u, y, depth = SHEEN_DEPTH) => sheenEnds(u) * (1 - smooth((y - depth * 0.1) / (depth * 0.9))) ** 1.15;
// The tier a glint of that strength is drawn in (the nearest tier's opacity), or -1: too faint to draw.
export const sheenTier = (o) => (o < SHEEN_TIERS.at(-1) * 0.5 ? -1 : SHEEN_TIERS.reduce((best, t, i) => (Math.abs(t - o) < Math.abs(SHEEN_TIERS[best] - o) ? i : best), 0));
export function sheenGlints(ribbon) {
  const seed = Number(ribbon.seed) || 1;
  const r = seeded(7919 * seed + 101);
  const count = Math.round(SHEEN_GLINTS * (0.45 + 0.55 * clamp01(ribbon.strength ?? 1)));
  const out = [];
  for (let k = 0; k < count; k++) {
    const u = ((r() + r()) / 2) * (1 + 2 * SHEEN_TAIL) - SHEEN_TAIL;
    const depth = SHEEN_DEPTH * sheenDepthAt(clamp01(u), seed);
    const y = SHEEN_GAP + 0.5 + r() ** SHEEN_POW * (depth - SHEEN_GAP);
    const keep = r();
    const len = r();
    const sparse = r();
    if (keep >= sheenKeep(y) || sparse >= 0.25 + 0.75 * sheenEnds(u)) continue;
    const tier = sheenTier(sheenStrength(u, y, depth));
    if (tier < 0) continue;
    const w = (6 + 34 * len) * (1 - 0.7 * (y / depth)) * (0.35 + 0.65 * sheenEnds(u));
    out.push({ x: ribbon.x0 + (ribbon.x1 - ribbon.x0) * u - w / 2, y, w, tier });
  }
  return out;
}
export function sheenPaths(ribbon, horizon) {
  const out = SHEEN_TIERS.map(() => '');
  for (const s of sheenGlints(ribbon)) out[s.tier] += `M${q1(s.x)} ${q1(horizon + s.y)}h${q1(s.w)}v1h${q1(-s.w)}Z`;
  return out;
}
// What each ribbon's sheen follows (windscreen.js holds it back to AURORA_MAX_STEP a second): its ribbon's
// opacity × the night sea's share.
export const seaSheenTargets = (ribbons, share) => (ribbons ?? []).map((r) => clamp01((r.opacity ?? 0) * clamp01(share)));
// The sheen's light: the aurora's palest band colour, towards its photograph's by photo (light.auroraPhoto, as the
// windscreen steps it for the aurora's own colours from the top of descent: AURORA_PHOTO_STEPS, src/windscreen.js).
export const sheenLight = (aurora, photo, mix) => {
  const own = aurora?.bands?.at(-1)?.[1] ?? '#C4FFDC';
  const vivid = aurora?.photo?.bands?.at(-1)?.[0];
  const k = clamp01(photo ?? 0);
  return vivid && k > 0 ? mix(own, vivid, k) : own;
};

// 3. The moon's path: under the crescent (windscreen-art.js MOON_X, its lit edge MOON_PATH_AT px left of it),
// short faint warm glints in a wedge, narrow at the horizon and wide towards us (MOON_PATH_HALF px either side,
// far and near), as many a px all the way down (each glint in its own slice of the depth: no clumps, no gaps),
// fading out by MOON_PATH_DEPTH (never cut off square). Built a turn apart (as the
// moon) and slid with the stars, at MOON_PATH_GAIN of the night sea. Still: no twinkle at all.
export const MOON_PATH_AT = -16;
export const MOON_PATH_GLINTS = 72;
export const MOON_PATH_DEPTH = 105;
export const MOON_PATH_HALF = Object.freeze([6, 46]);
export const MOON_PATH_TIERS = Object.freeze([1, 0.55, 0.28]);
export const MOON_PATH_GAIN = 0.5;
export const MOON_PATH_MIX = 0.55;
export const moonPathStrength = (across, y) => (1 - 0.6 * clamp01(across)) * (1 - smooth((y - MOON_PATH_DEPTH * 0.25) / (MOON_PATH_DEPTH * 0.75)));
export function moonPathGlints(moonX) {
  const r = seeded(4243);
  const out = [];
  for (let k = 0; k < MOON_PATH_GLINTS; k++) {
    const v = (k + r()) / MOON_PATH_GLINTS;
    const y = 2 + v * MOON_PATH_DEPTH;
    const half = MOON_PATH_HALF[0] + (MOON_PATH_HALF[1] - MOON_PATH_HALF[0]) * (y / MOON_PATH_DEPTH);
    const across = (r() - 0.5) * 2;
    const w = (3 + 9 * r()) * (1 - 0.35 * v);
    const o = moonPathStrength(Math.abs(across), y);
    const tier = o < MOON_PATH_TIERS.at(-1) * 0.5 ? -1 : MOON_PATH_TIERS.reduce((best, t, i) => (Math.abs(t - o) < Math.abs(MOON_PATH_TIERS[best] - o) ? i : best), 0);
    if (tier < 0) continue;
    out.push({ x: moonX + MOON_PATH_AT + across * half - w / 2, y, w, tier });
  }
  return out;
}
export function moonPathPaths(moonX, horizon, turn) {
  const out = MOON_PATH_TIERS.map(() => '');
  const copies = turn ? [-turn, 0, turn] : [0];
  for (const s of moonPathGlints(moonX)) for (const dx of copies) out[s.tier] += `M${q1(s.x + dx)} ${q1(horizon + s.y)}h${q1(s.w)}v1h${q1(-s.w)}Z`;
  return out;
}

// 4. The boats' lights: a flight's own fixed places on the sea (its scenery file's boats.places, [lat, lon]),
// each a single warm point with its faint reflection under it, placed from where we are as the towns' lights
// are (src/valley-towns.js): BOAT_SEEN_KM off they come in out of the haze (whole BOAT_SEEN_FADE nearer), gone
// under the glass by BOAT_NEAR_KM, and faded towards the panorama's side (BOAT_SIDE km across a km ahead). So
// each passes at the true ground speed, as France's woods do, and drifts down the sea towards us.
export const BOAT_SEEN_KM = 180;
export const BOAT_SEEN_FADE = 60;
export const BOAT_NEAR_KM = 12;
export const BOAT_NEAR_FADE = 10;
export const BOAT_SIDE = 1.4;
// A warm lamp's colour (deep enough that a point a pixel and a half wide, blended into the dark sea by its edges,
// still reads warm), its faint soft halo (px across, opacity: two discs), the point (px wide, tall) and its
// reflection: a short streak under a gap, broken in two dashes as a light on water is (px wide; each dash [px tall,
// its opacity], [px between]).
export const BOAT_LIGHT = '#FFC070';
export const BOAT_HALO = Object.freeze([[5, 0.07], [3, 0.12]]);
export const BOAT_POINT = Object.freeze([1.6, 1.4]);
export const BOAT_REFLECTION = Object.freeze({ gap: 0.7, width: 1.1, dashes: Object.freeze([[2.4, 0.62], [0.7], [1.8, 0.36]]) });
// Behind the sea of clouds (Orly → Keflavík's rug, opening over the ocean): a boat under a lump is hidden by
// it, as the sea is. But the deck's rows fade in and out (far off, and where its far rows hand over to its near
// rows under us, in a bank and the full view), and a bright point under a lump half there shows through it,
// drawn on the cloud. So each part of a boat, its light (the point and its halo) and its reflection (the streak a
// few px under it), goes with what of the deck lies over it (h.cover: 0 open, 1 a lump wholly there,
// src/windscreen.js deckCoverAt; the light at its point, the streak at its middle, BOAT_STREAK px under the
// point): wholly hidden from BOAT_HIDDEN of a lump up, dimmed smoothly below that (a lump fading in takes it out
// before it is half there), only ever dimmer behind more cloud. Each part by its own place: at a lump's edge the
// light can be behind the lump while its streak still lies on the open water past it. The glow, the sheen and the
// moon's path show through a fading lump as the sea's own colours do: faint, spread, never a bright point.
export const BOAT_HIDDEN = 0.3;
export const BOAT_STREAK = Number((BOAT_POINT[1] / 2 + BOAT_REFLECTION.gap + BOAT_REFLECTION.dashes.reduce((t, [tall]) => t + tall, 0) / 2).toFixed(2));
export const boatShows = (cover) => 1 - smooth(clamp01(cover) / BOAT_HIDDEN);
// How much of a boat's light and of its streak shows from behind the deck: cover(x, y) at each (world px: the
// ground's drop added), as boatShows says. [light, streak]; [1, 1] with nothing over the sea.
export const boatUncovered = (cover, b, drop = 0) => (cover ? [boatShows(cover(b.x, b.y + drop)), boatShows(cover(b.x, b.y + drop + BOAT_STREAK))] : [1, 1]);
// Each boat as drawn: { i, x, y (px, the point's middle on the ground's horizon at `horizon`), opacity, dist (km) },
// only those showing. view: { lat, lon, heading (degrees true), cx, horizon, pan (px a radian across), down (px·km:
// a point d km ahead is down / d px under the horizon) }.
export function boatsDrawn(places, view) {
  const out = [];
  if (!Array.isArray(places) || !Number.isFinite(view?.lat) || !Number.isFinite(view?.lon)) return out;
  places.forEach(([lat, lon], i) => {
    const [X, d] = aheadOf(view, view.heading, { lat, lon });
    if (!(d > BOAT_NEAR_KM)) return;
    const dist = Math.hypot(X, d);
    const side = Math.abs(X) / d;
    const opacity = Math.round(smooth((BOAT_SEEN_KM - dist) / BOAT_SEEN_FADE) * smooth((d - BOAT_NEAR_KM) / BOAT_NEAR_FADE) * (1 - smooth((side - BOAT_SIDE * 0.75) / (BOAT_SIDE * 0.25))) * 50) / 50;
    if (opacity <= 0) return;
    out.push({ i, x: view.cx + (view.pan * X) / d, y: view.horizon + view.down / d, opacity, dist });
  });
  return out;
}
// Each boat from the frame's settings (p.boatsHere: where we are), as drawBoats places it.
export function boatsSeen(p, places, { cx, horizon }) {
  const here = p.boatsHere;
  if (!here) return [];
  return boatsDrawn(places, { lat: here.lat, lon: here.lon, heading: here.heading, cx, horizon, pan: here.panPerRad, down: eyeOf(here.alt, here.pxPerDeg) });
}
// Two boats nearer than this (km) are one boat twice: refused (never twins).
export const BOAT_APART_KM = 5;
// The checker's rules for a scenery file's boats (src/scenery.js sceneryProblems).
export function boatsProblems(boats, at) {
  if (boats === undefined) return [];
  if (!boats || typeof boats !== 'object' || Array.isArray(boats) || !Array.isArray(boats.places)) return [`${at} should be { "places": [[lat, lon], ...] }`];
  const out = [];
  boats.places.forEach((p, i) => {
    if (!(Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)) out.push(`${at}.places[${i}] should be [lat, lon]`);
  });
  if (!boats.places.length) out.push(`${at}.places is empty`);
  const ok = boats.places.filter((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite));
  ok.forEach((a, i) => ok.slice(i + 1).forEach((b) => {
    const [x, d] = aheadOf({ lat: a[0], lon: a[1] }, 0, { lat: b[0], lon: b[1] });
    if (Math.hypot(x, d) < BOAT_APART_KM) out.push(`${at}.places: [${a}] and [${b}] are under ${BOAT_APART_KM} km apart (one boat twice)`);
  }));
  for (const k of Object.keys(boats)) if (k !== 'places' && k !== 'about') out.push(`${at}.${k} is not a boats setting (places)`);
  return out;
}

// The art, built once into the far ground's group, under its horizon line: n.nightSea (hidden while none of it
// shows), the glow's rect and gradient, the sheen (a ribbon's group each, drawn three times a turn apart as the
// aurora), the moon's path, the boats. geo: the far ground's, with turn (TURN_PX), moonX (the crescent's, when
// the family draws it), aurora (shapes.aurora) and boats (the scenery's places).
let nightSeaCount = 0;
function nightSeaArt(make, n, geo) {
  const H = geo.horizon;
  const turn = geo.turn ?? 0;
  n.nightSea = make('g', { display: 'none' }, n.farGround);
  // (Over the ground's own colours and bands, under anything that lies on them: France's woods, the forests'
  // patches, the horizon line.)
  n.farGround.insertBefore(n.nightSea, [n.woods, n.forest, n.farGroundLine].find((x) => x?.parentNode === n.farGround));
  const id = `night-sea-${++nightSeaCount}`;
  n.nightSeaGlow = make('g', { display: 'none' }, n.nightSea);
  // (Each band its own strip, a px over the next so no seam shows between them: none painted over
  // another, so the glow costs about one layer of fill, not two dozen.)
  const depths = seaGlowDepths();
  n.nightSeaGlowBands = depths.map((depth, i) => {
    const top = i ? depths[i - 1] : 0;
    return make('rect', { x: -9000, y: q1(H + top), width: 18000, height: Number((depth - top + (i < depths.length - 1 ? 1 : 0)).toFixed(2)) }, n.nightSeaGlow);
  });
  if (geo.aurora?.ribbons?.length) {
    n.nightSeaSheenTurn = make('g', { display: 'none' }, n.nightSea);
    const art = make('g', { id: `${id}-sheen` }, n.nightSeaSheenTurn);
    n.nightSeaAurora = geo.aurora;
    n.nightSeaSheen = geo.aurora.ribbons.map((rb) => {
      const g = make('g', { display: 'none' }, art);
      sheenPaths(rb, H).forEach((d, i) => make('path', { d: d || 'M0 0', 'fill-opacity': SHEEN_TIERS[i] }, g));
      return g;
    });
    if (turn) for (const dx of [-turn, turn]) make('use', { href: `#${id}-sheen`, x: q1(dx) }, n.nightSeaSheenTurn);
    n.nightSeaSheenArt = art;
  }
  if (Number.isFinite(geo.moonX)) {
    n.nightSeaMoon = make('g', { display: 'none' }, n.nightSea);
    moonPathPaths(geo.moonX, H, turn).forEach((d, i) => make('path', { d: d || 'M0 0', 'fill-opacity': MOON_PATH_TIERS[i] }, n.nightSeaMoon));
  }
  if (geo.boats?.places?.length) {
    n.nightSeaBoats = make('g', { display: 'none', fill: BOAT_LIGHT }, n.nightSea);
    const [w, h] = BOAT_POINT;
    const { gap, width, dashes } = BOAT_REFLECTION;
    n.nightSeaBoatPlaces = geo.boats.places;
    // (Each boat a group of two: its light, the halo and the point (n.nightSeaBoatLights), and its streak
    // (n.nightSeaBoatStreaks), each hidden behind the deck on its own: boatUncovered.)
    n.nightSeaBoatLights = [];
    n.nightSeaBoatStreaks = [];
    n.nightSeaBoatNodes = geo.boats.places.map(() => {
      const g = make('g', { display: 'none' }, n.nightSeaBoats);
      const light = make('g', {}, g);
      const streak = make('g', {}, g);
      n.nightSeaBoatLights.push(light);
      n.nightSeaBoatStreaks.push(streak);
      for (const [r, o] of BOAT_HALO) make('circle', { cx: 0, cy: 0, r, 'fill-opacity': o }, light);
      make('rect', { x: -w / 2, y: -h / 2, width: w, height: h }, light);
      let y = h / 2 + gap;
      for (const [tall, o] of dashes) {
        if (o !== undefined) make('rect', { x: -width / 2, y: q1(y), width, height: tall, 'fill-opacity': o }, streak);
        y += tall;
      }
      return g;
    });
    n.nightSeaBoatsGeo = { cx: geo.cx ?? 800, horizon: H };
  }
}
// Drawn while it shows, from the frame's settings (p: daylight, starsVisible, farGroundBelow, auroraRibbons,
// seaSheen (each ribbon's sheen as followed), auroraShift, auroraPhoto, starShift, boatsHere), the light's colours
// and the ground's (g). h: the windscreen's set, show, mix, R, wrapTurn (a shift to within half a turn) and clear
// (how clear the sky is: the sheen and the moon's path fade with what they mirror, the ribbons and the crescent),
// and cover (what of the sea of clouds lies over a point, world px: the boats behind it, boatUncovered; null:
// nothing over them). set() writes only what changed.
function drawNightSea(n, p, c, g, h) {
  if (!n.nightSea) return;
  const { set, show, mix, R, wrapTurn } = h;
  const clear = clamp01(h.clear ?? 1);
  const a = nightSeaAmounts(p, p.starsVisible ?? 0);
  const sheen = n.nightSeaSheen ? (p.seaSheen ?? []).map((o) => Math.round(clamp01(o) * clear * 200) / 200) : [];
  if (!show(n.nightSea, a.glow > 0 || a.boats > 0 || sheen.some((o) => o > 0) ? 1 : 0)) return;
  if (show(n.nightSeaGlow, a.glow)) {
    const top = seaGlowTop(c, g, mix);
    const key = `${top}|${g.near}`;
    if (key !== n.nightSeaGlowKey) {
      n.nightSeaGlowKey = key;
      seaGlowBands(top, g.near, mix).forEach(([, colour], i) => set(n.nightSeaGlowBands[i], 'fill', colour));
    }
  }
  if (n.nightSeaSheen && show(n.nightSeaSheenTurn, sheen.some((o) => o > 0) ? 1 : 0)) {
    const at = Number.isFinite(p.auroraShift) ? p.auroraShift : (p.starShift ?? 0);
    set(n.nightSeaSheenTurn, 'transform', `translate(${R(wrapTurn(at))} 0)`);
    set(n.nightSeaSheenArt, 'fill', mix(g.near, sheenLight(n.nightSeaAurora, h.auroraPhoto ?? 0, mix), SHEEN_MIX));
    n.nightSeaSheen.forEach((node, i) => {
      const r = p.auroraRibbons?.[i];
      if (!show(node, r ? sheen[i] ?? 0 : 0)) return;
      set(node, 'transform', `translate(${R(r.x)} 0)`);
    });
  }
  if (n.nightSeaMoon && show(n.nightSeaMoon, Math.round(a.moon * clear * 50) / 50)) {
    set(n.nightSeaMoon, 'transform', `translate(${R(wrapTurn(p.starShift ?? 0))} 0)`);
    set(n.nightSeaMoon, 'fill', mix(g.near, c.moon ?? '#F4E3B5', MOON_PATH_MIX));
  }
  if (n.nightSeaBoats) {
    const drawn = a.boats > 0 ? boatsSeen(p, n.nightSeaBoatPlaces, n.nightSeaBoatsGeo) : [];
    if (show(n.nightSeaBoats, drawn.length ? a.boats : 0)) {
      const on = new Set(drawn.map((b) => b.i));
      n.nightSeaBoatNodes.forEach((node, i) => { if (!on.has(i)) set(node, 'display', 'none'); });
      for (const b of drawn) {
        const node = n.nightSeaBoatNodes[b.i];
        show(node, b.opacity);
        // (Its light and its streak behind the deck's lumps: hidden, or dimmed while a lump fades in; in fiftieths.)
        const [light, streak] = boatUncovered(h.cover, b, p.farGroundDrop ?? 0);
        set(n.nightSeaBoatLights[b.i], 'opacity', Math.round(light * 50) / 50);
        set(n.nightSeaBoatStreaks[b.i], 'opacity', Math.round(streak * 50) / 50);
        set(node, 'transform', `translate(${R(b.x)} ${R(b.y)})`);
      }
    }
  }
}
