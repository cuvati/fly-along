// The towns' lights at dusk and at night: clusters of street lamps and windows at the towns' real places,
// fixed to the ground (Montréal → New York, stage 2 of docs/archive/2026-11-26-montreal-newyork-build-plan.md: the
// Hudson valley's towns, D and E of Remy's night sheet, docs/archive/2026-11-26-newyork-night/, "the Hudson towns
// as clusters, their streets wandering, thinning from the centre, a farm's light here and there between
// them; the hills dark").
//
// WHAT IT IS. A flight's scenery file may carry `towns`: { "about": ..., "places": [[lat, lon, km], ...] },
// each a town's centre and how far across it is. Nothing is named, nothing stands up: points of light.
//
// THE ART, BUILT ONCE (townArt): each town's lights in hectometres east and north of its centre (seeded by
// its place: the same town is always the same town), a few streets wandering out from the middle with a
// lamp every 100 m or so, more of them near the middle, the houses' windows between, and a farm's light
// here and there round it. Each light has its own fixed rank (0 to 1) and colour (sodium, or a few whiter
// ones): the lights are dealt into RANK_BUCKETS paths by rank and colour, a light a zero-length stroke with
// a square cap, its width fixed on the glass (vector-effect: non-scaling-stroke), so a light far off is as
// big as one near, never a speck that shimmers.
//
// HOW IT IS SEEN (townsDrawn): each town is one transform, a matrix: its centre projected from where we
// are, and the ground round it squeezed as the projection squeezes it there (the projection's slope at its
// centre: a town is a few km across, seen from 10 km and more, so at 40 km its lights are within a px or so
// of their true places, its farthest farms a few px; the error changes only slowly as we fly, never jumps). Two
// projections, the picture's own two: the far ground's (true perspective, from the cruise: `far`) and the
// approach's (its squeezed depth, src/arrival-map.js's, so the lights lie on the same ground as the river
// and the fields: `low`). The windscreen draws one set in each ground (far-ground.js's group, the fields'
// group), and the heights they show at never overlap (by the arrival's cloud base: farTownsAt, lowTownsAt), so
// no light is seen twice.
//
// THINNING, NEVER POPPING. Far off fewer lights are drawn (keepAt: all within KEEP_NEAR km, KEEP_FAR's
// share at KEEP_FAR_KM): the buckets go by rank, each fading over its own stretch of distance (bucketOpacity),
// so the lights thin out a few at a time and come back the same ones. The share depends on the distance
// alone (never on the height or the time), so a light never blinks as we descend. No twinkle: a light's
// opacity changes only with its distance and the dark, in fiftieths.
//
// THE DARK: they come on as the light goes (townsOn: none at the sunset's daylight, all by the dusk's).
// A leaf module: pure functions and the art; the windscreen writes the transforms and opacities.

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const rad = (d) => (d * Math.PI) / 180;
const KM_LAT = 111.13;
const KM_LON = 111.32;

// The lights' buckets by rank (each a sodium path and a white one).
export const RANK_BUCKETS = 4;
// The share of the lights kept at a distance (km): all within KEEP_NEAR, KEEP_FAR at KEEP_FAR_KM and beyond.
export const KEEP_NEAR = 15;
export const KEEP_FAR_KM = 110;
export const KEEP_FAR = 0.3;
// A town comes in out of the haze from SEEN_KM, whole SEEN_FADE km nearer; it goes when it is nearer than
// NEAR_KM (under the glass long before, at any height they show at).
export const SEEN_KM = 160;
export const SEEN_FADE = 40;
export const NEAR_KM = 4;
// Past this many km across for each km ahead the town is out of the panorama's side.
export const SIDE = 2.2;
// The heights each set shows at on the arrival, from the arrival's cloud base (ft): the far set down to
// FAR_ABOVE over it (gone over its ALT_FADE), the low set from the base down (whole ALT_FADE under it): the
// change made in the cloud, never both at once.
export const FAR_ABOVE = 200;
export const ALT_FADE = 400;
// Their colours: the sodium lamps, and the whiter ones (LED, a few windows).
export const TOWN_LIGHT = Object.freeze({ sodium: '#FFB04A', white: '#FFE9C8' });
// The width of a light on the glass (px): far, a point; low, a little bigger.
export const LIGHT_PX = Object.freeze({ far: 1.3, low: 1.6 });

// How much of the towns' lights shows for the light's daylight (1 by day, 0.55 at the sunset, 0.15 at dusk).
export const townsOn = (daylight) => Math.round(smooth((0.5 - (Number.isFinite(daylight) ? daylight : 1)) / 0.32) * 50) / 50;
// The share of a town's lights kept at a distance (km).
export const keepAt = (km) => 1 - (1 - KEEP_FAR) * smooth((km - KEEP_NEAR) / (KEEP_FAR_KM - KEEP_NEAR));
// Bucket i's opacity for a share kept: the buckets below it whole, it in part (fading over its own quarter).
export const bucketOpacity = (keep, i) => Math.round(clamp01(keep * RANK_BUCKETS - i) * 50) / 50;

// --- The art: built once ------------------------------------------------------------------------------
function rnd(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const r1 = (v) => Math.round(v * 10) / 10;
// A town's lights: [{ x, y (hm east and north of its centre), rank, white }], seeded by its place.
export function townLights([lat, lon, km]) {
  const r = rnd(Math.round(Math.abs(lat) * 1000) * 7919 + Math.round(Math.abs(lon) * 1000));
  const out = [];
  const half = Math.max(0.5, km) * 5; // its radius, hm
  const add = (x, y, white) => out.push({ x: r1(x), y: r1(y), rank: r(), white });
  // The streets: wandering out from the middle, a lamp every 0.8-1.4 hm, fewer towards the edge.
  const streets = 5 + Math.round(km * 2.5);
  for (let s = 0; s < streets; s++) {
    let a = r() * 2 * Math.PI;
    let [x, y] = s < 3 ? [0, 0] : [(r() - 0.5) * half, (r() - 0.5) * half];
    const len = half * (0.6 + r() * 0.9);
    const bend = (r() - 0.5) * 0.25;
    const white = r() < 0.15;
    for (let d = 0; d < len; d += 0.8 + r() * 0.6) {
      a += bend + (r() - 0.5) * 0.12;
      x += Math.cos(a) * 1.0;
      y += Math.sin(a) * 1.0;
      // (Thinning from the middle: the edge's lamps further apart.)
      if (r() < Math.hypot(x, y) / (half * 1.6)) continue;
      add(x, y, white);
    }
  }
  // The windows between them: gathered round the middle.
  const homes = Math.round(30 + km * 40);
  for (let i = 0; i < homes; i++) {
    const a = r() * 2 * Math.PI;
    const q = half * Math.pow(r(), 1.6);
    add(Math.cos(a) * q, Math.sin(a) * q, r() < 0.08);
  }
  // A farm's light here and there round it.
  const farms = 4 + Math.round(km * 2);
  for (let i = 0; i < farms; i++) {
    const a = r() * 2 * Math.PI;
    const q = half * (1.2 + r() * 1.0);
    add(Math.cos(a) * q, Math.sin(a) * q, false);
  }
  return out;
}
// Its paths: [bucket][0 sodium, 1 white] as path data (a zero-length segment a light).
export function townPaths(place) {
  const paths = Array.from({ length: RANK_BUCKETS }, () => ['', '']);
  for (const l of townLights(place)) {
    const b = Math.min(RANK_BUCKETS - 1, Math.floor(l.rank * RANK_BUCKETS));
    paths[b][l.white ? 1 : 0] += `M${l.x} ${-l.y}h0`;
  }
  return paths;
}
// Where the water is (a lamp is never on it): a test (lat, lon) => true on water, from rings of [lat, lon]
// (the flight's far waters' pieces, the arrival map's water), each with its box to rule it out quickly, less the
// islands' rings (the arrival map's land cut out of its water: counted as the map fills them, non-zero).
export function wetTest(rings, islands = []) {
  const boxed = (list) => (list ?? []).filter((r) => r.length > 2).map((r) => {
    const la = r.map((p) => p[0]);
    const lo = r.map((p) => p[1]);
    return { r, box: [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)] };
  });
  const inside = (lat, lon, { r, box }) => {
    if (lat < box[0] || lat > box[1] || lon < box[2] || lon > box[3]) return false;
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i];
      const [yj, xj] = r[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  };
  const water = boxed(rings);
  const land = boxed(islands);
  return (lat, lon) => {
    let n = 0;
    for (const w of water) if (inside(lat, lon, w)) n++;
    if (n === 0) return false;
    for (const l of land) if (inside(lat, lon, l)) n--;
    return n > 0;
  };
}
// The pieces drawn, each by its own matrix: a whole town (tileKm Infinity: the far set, seen from far enough
// that one matrix holds it), or a town cut into tiles tileKm across (the low set: seen from a few km, one
// matrix a tile keeps every lamp within a few px of its place). Lamps on the water are left out.
// [{ lat, lon (the piece's middle), paths: [bucket][sodium, white] (hm east, -hm north of its middle) }].
export function townUnits(places, { tileKm = Infinity, wet = null, share = 1 } = {}) {
  const out = [];
  for (const place of places) {
    const [lat, lon] = place;
    const k = Math.cos(rad(lat));
    const tiles = new Map();
    for (const l of townLights(place)) {
      if (l.rank >= share) continue;
      const [la, lo] = [lat + l.y / 10 / KM_LAT, lon + l.x / 10 / (KM_LON * k)];
      if (wet && wet(la, lo)) continue;
      const key = Number.isFinite(tileKm) ? `${Math.floor(l.x / 10 / tileKm)},${Math.floor(l.y / 10 / tileKm)}` : '0';
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(l);
    }
    for (const lights of tiles.values()) {
      const [mx, my] = lights.reduce((a, l) => [a[0] + l.x / lights.length, a[1] + l.y / lights.length], [0, 0]);
      const [cx, cy] = Number.isFinite(tileKm) ? [r1(mx), r1(my)] : [0, 0];
      const paths = Array.from({ length: RANK_BUCKETS }, () => ['', '']);
      for (const l of lights) {
        const b = Math.min(RANK_BUCKETS - 1, Math.floor(l.rank * RANK_BUCKETS));
        paths[b][l.white ? 1 : 0] += `M${r1(l.x - cx)} ${r1(-(l.y - cy))}h0`;
      }
      out.push({ lat: lat + cy / 10 / KM_LAT, lon: lon + cx / 10 / (KM_LON * k), paths });
    }
  }
  return out;
}
// The low set's tiles (km across) and how near its pieces show (km ahead: gone at it, whole LOW_NEAR_FADE further).
export const LOW_TILE_KM = 1.2;
export const LOW_NEAR_KM = 6;
export const LOW_NEAR_FADE = 4;
// The art for one set (far or low): a group, and in it a group a piece with its buckets' paths (the art's y
// is south: the north's minus, so the matrix below maps it as the ground lies). wet: where no lamp stands.
// (The far set keeps only FAR_SHARE of each town's lamps, the lowest ranks, at every distance: its share kept
// is keepAt's times FAR_SHARE, so from the cruise a town has 35 % of the lamps the low set gives it, near and
// far alike. A choice made on cost (the top of descent at dusk measured about 10 points of one core and 4.6 of
// main thread for the towns at 50 %), for Remy to see. Each bucket's paths carry their own stroke-opacity,
// never a group's opacity: a group with an opacity is painted on its own layer.)
export const FAR_SHARE = 0.35;
// (A set's pieces are in the page only while the set is drawn, drawTowns. Hidden there, they were still measured again,
// every lamp of them, each time the picture banked: a browser lays out what is in a hidden <g>, and a stroke of fixed
// width has to be measured anew when the world turns. docs/2026-12-23-newyork-final-cost/.)
export function townArt(make, parent, places, kind, wet = null) {
  // (Square caps: a lamp 1.3 px across looks the same, and a square is cheaper to paint than a round cap.)
  const g = make('g', { display: 'none', 'stroke-linecap': 'square', fill: 'none' }, parent);
  const share = kind === 'low' ? 1 : FAR_SHARE;
  const units = townUnits(places, { tileKm: kind === 'low' ? LOW_TILE_KM : Infinity, wet, share });
  const towns = units.map((u) => {
    const t = make('g', { display: 'none' });
    const attrs = { 'vector-effect': 'non-scaling-stroke', 'stroke-width': LIGHT_PX[kind] };
    const buckets = u.paths.map(([sodium, white]) => [
      ...(sodium ? [make('path', { d: sodium, stroke: TOWN_LIGHT.sodium, ...attrs }, t)] : []),
      ...(white ? [make('path', { d: white, stroke: TOWN_LIGHT.white, ...attrs }, t)] : []),
    ]);
    return { node: t, buckets };
  });
  return { node: g, towns, inPage: false, units, share, near: kind === 'low' ? [LOW_NEAR_KM, LOW_NEAR_FADE] : [NEAR_KM, NEAR_KM] };
}

// --- Where they are seen --------------------------------------------------------------------------------
// [km right of the nose, km ahead] of a place from here, heading (degrees true).
export function aheadOf(here, heading, lat, lon) {
  const h = rad(heading);
  const k = Math.cos(rad(here.lat));
  const e = (lon - here.lon) * KM_LON * k;
  const n = (lat - here.lat) * KM_LAT;
  return [e * Math.cos(h) - n * Math.sin(h), e * Math.sin(h) + n * Math.cos(h)];
}
// Each town as drawn: { i, matrix: [a, b, c, d, e, f] (from hm east, -hm north to px), opacity, buckets:
// [opacity] }, only those showing. view: { lat, lon, heading, cx, horizon, pan (px a radian across), down
// (px·km: a point d km ahead is down / d px below the horizon) }; on: how much of the lights shows.
export function townsDrawn(places, view, on) {
  const out = [];
  if (!(on > 0) || !Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return out;
  const h = rad(view.heading);
  const [cosH, sinH] = [Math.cos(h), Math.sin(h)];
  // (How near a piece shows: gone at near[0] km ahead, whole near[1] further.)
  const [nearKm, nearFade] = view.near ?? [NEAR_KM, NEAR_KM];
  places.forEach((place, i) => {
    const [lat, lon] = Array.isArray(place) ? place : [place.lat, place.lon];
    const [X, d] = aheadOf(view, view.heading, lat, lon);
    const dist = Math.hypot(X, d);
    if (d < nearKm || Math.abs(X) / d > SIDE || dist > SEEN_KM) return;
    const opacity = Math.round(on * smooth((SEEN_KM - dist) / SEEN_FADE) * smooth((d - nearKm) / nearFade) * (1 - smooth((Math.abs(X) / d - SIDE * 0.8) / (SIDE * 0.2))) * 50) / 50;
    if (opacity <= 0) return;
    // The projection's slope at the centre: x = cx + pan X / d, y = horizon + down / d.
    const [dxdX, dxdd, dydd] = [view.pan / d, (-view.pan * X) / (d * d), -view.down / (d * d)];
    // (A hm east moves X by cosH and d by sinH /10 km; a hm north (the art's -y) X by -sinH, d by cosH.)
    const a = (dxdX * cosH + dxdd * sinH) / 10;
    const b = (dydd * sinH) / 10;
    const c = -(-dxdX * sinH + dxdd * cosH) / 10;
    const dd = -(dydd * cosH) / 10;
    const keep = keepAt(dist) * (view.share ?? 1);
    out.push({
      i, dist, opacity,
      matrix: [a, b, c, dd, view.cx + (view.pan * X) / d, view.horizon + view.down / d],
      buckets: Array.from({ length: RANK_BUCKETS }, (_, k) => bucketOpacity(keep, k)),
    });
  });
  return out;
}
// A matrix in steps (written only when one changes): the place to a fifth of a px, the rest to 3 figures (a
// town 50 px across grows by a quarter of a px a step: a few writes a second, not one a frame).
export const matrixText = (m) => `matrix(${m.slice(0, 4).map((v) => Number(v.toPrecision(3))).join(' ')} ${(Math.round(m[4] * 5) / 5).toFixed(1)} ${(Math.round(m[5] * 5) / 5).toFixed(1)})`;
// How much of each set shows by the height (ft) and the arrival's cloud base (ft) on the arrival (any height
// elsewhere: the far set).
export const farTownsAt = (alt, arriving, base) => (arriving ? smooth((alt - base - FAR_ABOVE) / ALT_FADE) : 1);
export const lowTownsAt = (alt, base) => 1 - smooth((alt - (base - ALT_FADE)) / ALT_FADE);

// Draw one set from where we are: each piece's matrix, opacity and buckets, worked out again only when the view
// has changed (a metre or so of place, a hundredth of a degree, the dark or the height's share in fiftieths).
// In flight that is every frame (the place always moves): what it saves is the DOM, since set() writes only
// what changed and the matrices are in steps (matrixText); still on the ground, or paused, it does nothing.
// view: as townsDrawn's (its near from the art); h: the windscreen's set and show.
export function drawTownsFrom(art, view, on, amount, h) {
  if (!art) return;
  const key = on > 0 && amount > 0 ? `${view.lat.toFixed(5)}|${view.lon.toFixed(5)}|${view.heading.toFixed(2)}|${view.down.toFixed(1)}|${on}|${amount}` : 'off';
  if (key === art.key) return;
  art.key = key;
  drawTowns(art, key === 'off' ? [] : townsDrawn(art.units, { ...view, near: art.near, share: art.share }, on), amount, h);
}
// Draw one set: show/hide (its pieces put in the page or taken out, all of them in their order), each piece's matrix,
// opacity and buckets. h: the windscreen's set and show.
export function drawTowns(art, drawn, amount, { set, show }) {
  if (!art) return;
  const shown = show(art.node, amount > 0 && drawn.length ? 1 : 0);
  if (shown !== art.inPage) {
    art.inPage = shown;
    art.node.replaceChildren(...(shown ? art.towns.map((t) => t.node) : []));
  }
  if (!shown) return;
  const on = new Set(drawn.map((t) => t.i));
  art.towns.forEach((t, i) => { if (!on.has(i)) set(t.node, 'display', 'none'); });
  for (const t of drawn) {
    const town = art.towns[t.i];
    set(town.node, 'display', 'inline');
    set(town.node, 'transform', matrixText(t.matrix));
    town.buckets.forEach((paths, k) => {
      const o = Math.round(t.opacity * amount * t.buckets[k] * 50) / 50;
      for (const path of paths) {
        set(path, 'display', o > 0 ? 'inline' : 'none');
        if (o > 0) set(path, 'stroke-opacity', o);
      }
    });
  }
}

// The checker's rules for a scenery file's towns (src/scenery.js sceneryProblems).
export function townsProblems(towns, at) {
  if (towns === undefined) return [];
  if (!towns || typeof towns !== 'object' || Array.isArray(towns) || !Array.isArray(towns.places)) return [`${at} should be { "places": [[lat, lon, km across], ...] }`];
  const out = [];
  towns.places.forEach((p, i) => {
    if (!(Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && p[2] > 0 && p[2] <= 20)) out.push(`${at}.places[${i}] should be [lat, lon, km across (to 20)]`);
  });
  if (!towns.places.length) out.push(`${at}.places is empty`);
  for (const k of Object.keys(towns)) if (k !== 'places' && k !== 'about') out.push(`${at}.${k} is not a towns setting (places)`);
  return out;
}

// --- The valley's hills (E: the Hudson Highlands) ---------------------------------------------------------
// A flight's scenery file may carry `hills`: { "rise": how many times taller than true, "places": [[lat, lon,
// top m, foot m, km across], ...] }: wooded hills standing on the arrival's own ground beside the river, as
// Remy's sheet drew them (docs/archive/2026-11-26-newyork-sketches/e-highlands.png: "the river bending into the
// Highlands' wooded hills, drawn twice as tall"). Each hill is one shape built once (a wooded mound, its
// shaded side, a few crowns along its top) and placed a frame by one transform, as the arrival's peak is
// (src/windscreen.js groundPeak): across by its true bearing, its foot in the approach's own depth, its
// width true there and its height `rise` times its true height. The farthest drawn first.
export const HILL_SEEN_KM = Object.freeze([45, 32]);
export const HILL_NEAR_KM = 3;
// The mound, from -1 to 1 across and 0 to -1 up (a wobbled bump), its shaded half, its crowns.
const mound = (seed) => {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const x = -1 + i / 12;
    const w = 1 + 0.08 * Math.sin(i * 1.7 + seed) + 0.05 * Math.sin(i * 3.1 + seed * 2);
    pts.push([x, -Math.pow(Math.cos((x * Math.PI) / 2), 1.6) * w]);
  }
  return pts;
};
export function hillPaths(seed) {
  const top = mound(seed);
  const body = `M-1 0L${top.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join('L')}L1 0Z`;
  const shade = `M0.05 0L${top.filter(([x]) => x >= 0.05).map(([x, y]) => `${x.toFixed(3)} ${(y * 0.96).toFixed(3)}`).join('L')}L1 0Z`;
  const r = rnd(seed * 31 + 7);
  let crowns = '';
  for (let i = 0; i < 9; i++) {
    const x = -0.8 + r() * 1.6;
    const y = -Math.pow(Math.cos((x * Math.PI) / 2), 1.6) * (0.55 + r() * 0.35);
    const s = 0.06 + r() * 0.05;
    crowns += `M${(x - s).toFixed(3)} ${y.toFixed(3)}a${s.toFixed(3)} ${(s * 1.6).toFixed(3)} 0 1 1 ${(2 * s).toFixed(3)} 0Z`;
  }
  return { body, shade, crowns };
}
export function hillArt(make, parent, hills) {
  const g = make('g', { display: 'none' }, parent);
  const order = hills.places.map((p, i) => [p, i]).sort((a, b) => a[0][0] - b[0][0]);
  const list = [];
  for (const [place, i] of order) {
    const t = make('g', { display: 'none' }, g);
    const { body, shade, crowns } = hillPaths(i + 1);
    list[i] = { node: t, body: make('path', { d: body }, t), shade: make('path', { d: shade }, t), crowns: make('path', { d: crowns }, t), place };
  }
  return { node: g, hills: list, rise: hills.rise ?? 1 };
}
// Each hill as drawn: { i, transform, opacity }. view: as townsDrawn's (pan, down: the approach's own depth), and
// optionally drop (px: an island's map over the sea, Bermuda → St Maarten's hills, as src/arrival-map.js draws it).
export function hillsDrawn(art, view) {
  const out = [];
  if (!Number.isFinite(view.lat) || !Number.isFinite(view.lon)) return out;
  art.hills.forEach(({ place: [lat, lon, top, foot, km] }, i) => {
    const [X, d] = aheadOf(view, view.heading, lat, lon);
    if (d < HILL_NEAR_KM || Math.abs(X) / d > SIDE) return;
    const dist = Math.hypot(X, d);
    // (Faded towards the panorama's side as the towns are, never cut while it shows.)
    const opacity = Math.round(smooth((HILL_SEEN_KM[0] - dist) / (HILL_SEEN_KM[0] - HILL_SEEN_KM[1])) * smooth((d - HILL_NEAR_KM) / HILL_NEAR_KM) * (1 - smooth((Math.abs(X) / d - SIDE * 0.8) / (SIDE * 0.2))) * 50) / 50;
    if (opacity <= 0) return;
    const w = (view.pan * km) / 2 / d;
    const h = ((view.pan * (top - foot)) / 1000 / d) * art.rise;
    // (Over an island's map, view.drop: its foot eased onto the sea's dipped horizon as the map's own points are,
    // src/arrival-map.js belowFor.)
    const below = view.drop > 0 ? Math.hypot(view.down / d, view.drop) : view.down / d;
    out.push({ i, opacity, transform: `translate(${(view.cx + (view.pan * X) / d).toFixed(1)} ${(view.horizon + below).toFixed(1)}) scale(${w.toFixed(2)} ${h.toFixed(2)})` });
  });
  return out;
}
// Draw them: their colours (body, shade, crowns) and each one's place, every frame while the fields show (a few
// hills, a small object each: set() writes only what changed). h: the windscreen's set and show.
export function drawHills(art, view, colours, amount, { set, show }) {
  if (!art) return;
  const drawn = amount > 0 ? hillsDrawn(art, view) : [];
  if (!show(art.node, drawn.length ? amount : 0)) return;
  const on = new Set(drawn.map((x) => x.i));
  art.hills.forEach((hill, i) => {
    if (!on.has(i)) { set(hill.node, 'display', 'none'); return; }
    set(hill.body, 'fill', colours.body);
    set(hill.shade, 'fill', colours.shade);
    set(hill.crowns, 'fill', colours.crowns);
  });
  for (const x of drawn) {
    const hill = art.hills[x.i];
    set(hill.node, 'display', 'inline');
    set(hill.node, 'transform', x.transform);
    set(hill.node, 'opacity', x.opacity);
  }
}
// The checker's rules for a scenery file's hills.
export function hillsProblems(hills, at) {
  if (hills === undefined) return [];
  if (!hills || typeof hills !== 'object' || Array.isArray(hills) || !Array.isArray(hills.places) || !hills.places.length) return [`${at} should be { "rise": n, "places": [[lat, lon, top m, foot m, km across], ...] }`];
  const out = [];
  if (hills.rise !== undefined && !(Number.isFinite(hills.rise) && hills.rise >= 1 && hills.rise <= 6)) out.push(`${at}.rise should be from 1 to 6`);
  hills.places.forEach((p, i) => {
    if (!(Array.isArray(p) && p.length === 5 && p.every(Number.isFinite) && p[2] > p[3] && p[4] > 0 && p[4] <= 20)) out.push(`${at}.places[${i}] should be [lat, lon, top m, foot m (under the top), km across (to 20)]`);
  });
  for (const k of Object.keys(hills)) if (!['places', 'rise', 'about'].includes(k)) out.push(`${at}.${k} is not a hills setting (places, rise)`);
  return out;
}
