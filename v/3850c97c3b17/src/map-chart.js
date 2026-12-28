// The start page's chart (src/map-page.js draws it): the projection that puts a place on the 1440 x 900 stage, the
// flights' routes as flown (their own waypoints, each leg along the great circle), the places from the flights'
// airports, and where each place's name goes so it stays clear of the routes and of the other names. Pure: no
// page, so the tests (tests/map-chart.test.mjs) and tools/make-map-land.mjs use the same code.
// Each part of the world has its own chart (scene1/flights.json map.charts: chartOf, chartFlights below), its land in
// its own file (scene1/map/land.json, the North Atlantic's; scene1/map/land-caribbean.json...), projected once by
// tools/make-map-land.mjs with this projection.

const RAD = Math.PI / 180;
export const EARTH_NM = 3440.065; // the Earth's mean radius in nautical miles

// A Lambert conformal conic (the map sketches' look A): [lon, lat] in degrees to plane units (north up, y down).
// Far from its centre it is clamped (150° of longitude, and `floor`, 5° N unless the chart says: the Caribbean's
// reaches the equator), which only matters off the chart.
export function lambertConic({ lon0, lat0, parallels: [p1, p2], floor = 5 }) {
  const f1 = p1 * RAD, f2 = p2 * RAD;
  const n = Math.log(Math.cos(f1) / Math.cos(f2)) / Math.log(Math.tan(Math.PI / 4 + f2 / 2) / Math.tan(Math.PI / 4 + f1 / 2));
  const F = (Math.cos(f1) * Math.tan(Math.PI / 4 + f1 / 2) ** n) / n;
  const rho = (lat) => F / Math.tan(Math.PI / 4 + (Math.max(lat, floor) * RAD) / 2) ** n;
  const r0 = rho(lat0);
  return ([lon, lat]) => {
    let dl = lon - lon0;
    while (dl > 180) dl -= 360;
    while (dl < -180) dl += 360;
    dl = Math.max(-150, Math.min(150, dl));
    const r = rho(lat), th = n * dl * RAD;
    return [r * Math.sin(th), -(r0 - r * Math.cos(th))];
  };
}

// The scale and offset that fit points (lon/lat) into a box ({ x, y, w, h }), centred, keeping the shape.
export function frameOf(conic, box, lonLats) {
  const ps = lonLats.map(conic);
  const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min(box.w / (x1 - x0), box.h / (y1 - y0));
  return { scale, x: box.x + (box.w - scale * (x1 - x0)) / 2 - scale * x0, y: box.y + (box.h - scale * (y1 - y0)) / 2 - scale * y0 };
}

// [lon, lat] to the stage's pixels, by land.json's projection ({ kind: 'lambert-conic', lon0, lat0, parallels,
// scale, x, y }).
export function projector(projection) {
  if (projection?.kind !== 'lambert-conic') throw new Error(`The chart's projection should be a lambert-conic, not ${projection?.kind}`);
  const conic = lambertConic(projection);
  return (lonLat) => { const [x, y] = conic(lonLat); return [projection.x + projection.scale * x, projection.y + projection.scale * y]; };
}

// The distance between two points (degrees), in nautical miles, along the great circle.
export function distanceNm([lon1, lat1], [lon2, lat2]) {
  const a = Math.sin(((lat2 - lat1) * RAD) / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(((lon2 - lon1) * RAD) / 2) ** 2;
  return 2 * EARTH_NM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// The great circle from a to b (degrees), as points no more than stepNm apart, both ends included.
export function greatCircle(a, b, stepNm = 40) {
  const v = ([lon, lat]) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  const A = v(a), B = v(b);
  const d = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
  const n = Math.max(1, Math.ceil((d * EARTH_NM) / stepNm));
  if (d < 1e-9) return [a, b];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, s1 = Math.sin((1 - t) * d) / Math.sin(d), s2 = Math.sin(t * d) / Math.sin(d);
    const x = s1 * A[0] + s2 * B[0], y = s1 * A[1] + s2 * B[1], z = s1 * A[2] + s2 * B[2];
    out.push([Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD]);
  }
  out[0] = a;
  out[n] = b;
  return out;
}

// A flight's route as flown (flight.json's route: its waypoints, { name, lat, lon }), each leg along its great
// circle: [lon, lat] points, from the departure to the arrival.
export function routeLonLats(waypoints, stepNm = 40) {
  const pts = [];
  for (let i = 1; i < waypoints.length; i++) {
    const a = [waypoints[i - 1].lon, waypoints[i - 1].lat], b = [waypoints[i].lon, waypoints[i].lat];
    const leg = greatCircle(a, b, stepNm);
    pts.push(...(i === 1 ? leg : leg.slice(1)));
  }
  return pts;
}

// A route drawn smoothly through its turns (Remy's critic, round 1: sharp corners read as a broken line): the
// points thinned to one every `gap` px (the ends kept), then a centripetal Catmull-Rom curve through them (it never
// loops or overshoots between close points), sampled about every `step` px. It still passes through every point
// kept, and starts and ends where the route does.
export function smoothLine(points, { gap = 10, step = 3 } = {}) {
  if (points.length < 3) return points.map((p) => [...p]);
  const kept = [points[0]];
  for (let i = 1; i < points.length - 1; i++) if (Math.hypot(points[i][0] - kept.at(-1)[0], points[i][1] - kept.at(-1)[1]) >= gap) kept.push(points[i]);
  const last = points.at(-1);
  if (kept.length > 1 && Math.hypot(last[0] - kept.at(-1)[0], last[1] - kept.at(-1)[1]) < gap / 2) kept.pop();
  kept.push(last);
  if (kept.length < 3) return kept.map((p) => [...p]);
  const P = [[2 * kept[0][0] - kept[1][0], 2 * kept[0][1] - kept[1][1]], ...kept, [2 * last[0] - kept.at(-2)[0], 2 * last[1] - kept.at(-2)[1]]];
  const out = [[...kept[0]]];
  const tj = (a, b) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const t1 = tj(p0, p1), t2 = t1 + tj(p1, p2), t3 = t2 + tj(p2, p3);
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const lerp = (a, b, ta, tb) => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
      const A1 = lerp(p0, p1, 0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
      const B1 = lerp(A1, A2, 0, t2), B2 = lerp(A2, A3, t1, t3);
      out.push(k === n ? [...p2] : lerp(B1, B2, t1, t2));
    }
  }
  return out;
}

// Douglas–Peucker: the line with only the points that keep it within `tol` px of the full one.
export function simplifyLine(pts, tol) {
  if (pts.length < 3) return pts.map((p) => [...p]);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    let far = -1, at = -1;
    for (let k = i + 1; k < j; k++) {
      const d = len ? Math.abs(dy * pts[k][0] - dx * pts[k][1] + bx * ay - by * ax) / len : Math.hypot(pts[k][0] - ax, pts[k][1] - ay);
      if (d > far) { far = d; at = k; }
    }
    if (far > tol) { keep[at] = 1; stack.push([i, at], [at, j]); }
  }
  return pts.filter((_, k) => keep[k]).map((p) => [...p]);
}

// Near its airports a route's departure and arrival points (a runway's fix, a turn back over the field, the last
// fixes before the gate) are finer than the chart: on it, a route goes straight from its airport to its first point
// this far out, and from its last one in.
export const ROUTE_END_NM = 50;
// How far the drawn route may stray from the one flown before a point is kept: an eighth of the route's length on
// the chart, between 2.5 and 10 px. A short route's small turns are left out (Nice → Orly, about 76 px long, would
// otherwise read as an S: its turns down the Rhône valley, at this scale); a long one keeps its shape.
export const routeTolerance = (chordPx) => Math.max(2.5, Math.min(10, chordPx / 8));

// SVG path data through points ([x, y] on the stage), to a tenth of a pixel.
// The outline points of the small lakes in a lakes path (land.json's: "M x y" then relative "l" steps, "z"), those
// no bigger than `size` px across: drawn on the chart they read as a dash, so the names keep clear of them
// (src/map-page.js, placeLabels' points).
export function smallLakePoints(d, size = 16) {
  const out = [];
  for (const sub of String(d ?? '').split(/(?=M)/)) {
    const nums = (sub.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (nums.length < 2) continue;
    let [x, y] = nums;
    const pts = [[x, y]];
    for (let i = 2; i + 1 < nums.length; i += 2) { x += nums[i]; y += nums[i + 1]; pts.push([x, y]); }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    if (Math.max(...xs) - Math.min(...xs) <= size && Math.max(...ys) - Math.min(...ys) <= size) out.push(...pts);
  }
  return out;
}
export const pathData = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${+x.toFixed(1)} ${+y.toFixed(1)}`).join('');

// --- One chart per part of the world (Remy, 21 Dec 2026, the Panama form's Q26: "One chart per region") ----------
// The charts are data (scene1/flights.json map.charts): { id, title, land (its file under scene1/), places (the
// ICAO codes it shows), home (where you are when it is the one shown), frame (how tools/make-map-land.mjs draws its
// land) }. The chart the start page shows: the one that is home to where you are, else the first.
export function chartOf(charts, here) {
  return charts.find((c) => c.home?.includes(here)) ?? charts[0];
}
// The chart the page shows (map-page.js): the one home to where you are; on the open road (?road=open, or no storage
// at all: where you are is the road's start, whatever flight is loaded), when the flight loaded is not on that chart,
// the one home to its departure (else its arrival), so a Caribbean flight's ticket picked there shows its own chart.
export function chartFor(charts, here, flight = null, open = false) {
  const own = chartOf(charts, here);
  if (!open || !flight) return own;
  const on = (c) => c.places.includes(flight.departureAirport) && c.places.includes(flight.arrivalAirport);
  if (on(own)) return own;
  const home = (a) => charts.find((c) => c.home?.includes(a) && on(c));
  return home(flight.departureAirport) ?? home(flight.arrivalAirport) ?? charts.find(on) ?? own;
}
// The flights a chart draws: those between two of its places (in the catalogue's order).
export function chartFlights(chart, flights) {
  const on = new Set(chart.places);
  return flights.filter((f) => on.has(f.departureAirport) && on.has(f.arrivalAirport));
}

// The places on the chart: every airport a flight leaves from or lands at, in the catalogue's order (each flight's
// departure, then its arrival), placed by its flight.json route's first or last waypoint, named by the catalogue's
// places (scene1/flights.json: name, country, label). routes: flight id -> its waypoints.
export function chartPlaces(catalogue, routes) {
  const out = new Map();
  for (const f of catalogue.flights) {
    const wps = routes[f.id];
    if (!wps?.length) continue;
    for (const [icao, w] of [[f.departureAirport, wps[0]], [f.arrivalAirport, wps.at(-1)]]) {
      if (out.has(icao)) continue;
      const p = catalogue.places?.[icao] ?? {};
      out.set(icao, { icao, name: p.name ?? icao, country: p.country ?? null, label: p.label ?? null, lonLat: [w.lon, w.lat] });
    }
  }
  return [...out.values()];
}

// What the chart draws, on the stage: { places: [{ icao, name, country, label, x, y }], routes: [{ id, from, to,
// points: [[x, y]] }] }, one route per flight in the catalogue (its own waypoints, straight from each airport to the
// first point ROUTE_END_NM out, the rest kept within routeTolerance, drawn smoothly: smoothLine),
// every place its flights use.
// routes: flight id -> its flight.json route (waypoints); projection: land.json's.
// toGo (optional, stage 3): flight id -> { cruise, arrival }, how far from the arrival each way in joins it (NM,
// joinToGo): each route then has joins: { cruise, arrival } (splitAt: the point, the stretch before, the rest).
export function chartModel(catalogue, routes, projection, toGo = null) {
  const P = projector(projection);
  const places = chartPlaces(catalogue, routes).map((p) => { const [x, y] = P(p.lonLat); return { ...p, x, y }; });
  const at = (icao) => { const p = places.find((q) => q.icao === icao); return [p.x, p.y]; };
  const lines = catalogue.flights.filter((f) => routes[f.id]?.length > 1).map((f) => {
    // Each end on its place's dot (two flights may give an airport a slightly different point: a stand, a runway).
    const lls = routeLonLats(routes[f.id]);
    const [dep, arr] = [lls[0], lls.at(-1)];
    const out = lls.filter((p, i) => i === 0 || i === lls.length - 1 || (distanceNm(p, dep) >= ROUTE_END_NM && distanceNm(p, arr) >= ROUTE_END_NM));
    const flown = out.map(P);
    flown[0] = at(f.departureAirport);
    flown[flown.length - 1] = at(f.arrivalAirport);
    const chord = Math.hypot(flown.at(-1)[0] - flown[0][0], flown.at(-1)[1] - flown[0][1]);
    const points = smoothLine(simplifyLine(flown, routeTolerance(chord)));
    // Where its ways in join it (stage 3): at the distance still to go when each starts, along its own route.
    const joins = {};
    for (const [way, nm] of Object.entries(toGo?.[f.id] ?? {})) {
      if (!Number.isFinite(nm)) continue;
      joins[way] = splitAt(points, P(pointToGo(lls, nm)));
    }
    return { id: f.id, from: f.departureAirport, to: f.arrivalAirport, points, joins };
  });
  return { places, routes: lines };
}

// --- The ways in on the chart (stage 3) ---------------------------------------------------------------------
// How far from the arrival a way in joins its flight, in NM (rule 6; the build plan, "the join points"): where a
// chapter jump to the chapter of that phase puts the aircraft, its start's distance to go in jumps.json (a {slot}
// filled from flight.json, as the game fills it: {todToGo}), else that chapter's in the chapter timeline
// (jumps.json timeline, by flight.json's phases); null when the flight has neither. phase: 'cruise' or
// 'top-of-descent' (src/progress.js WAYS_IN).
export function joinToGo(flightFile, jumps, phase) {
  let v = jumps?.starts?.[phase]?.toGo;
  const slot = typeof v === 'string' ? /^\{(\w+)\}$/.exec(v) : null;
  if (slot) v = flightFile?.[slot[1]];
  if (Number.isFinite(v)) return v;
  const id = Object.entries(flightFile?.phases ?? {}).find(([, p]) => p === phase)?.[0];
  const ch = jumps?.timeline?.chapters?.find((c) => c.id === id);
  return Number.isFinite(ch?.toGo) ? ch.toGo : null;
}

// The point (lon, lat) `toGo` NM before the end of a route ([lon, lat] points, routeLonLats), along it; the start
// when the route is shorter.
export function pointToGo(lonLats, toGo) {
  let left = Math.max(0, toGo);
  for (let i = lonLats.length - 1; i > 0; i--) {
    const [b, a] = [lonLats[i], lonLats[i - 1]];
    const d = distanceNm(a, b);
    if (d >= left) { const t = d ? left / d : 0; return [b[0] + (a[0] - b[0]) * t, b[1] + (a[1] - b[1]) * t]; }
    left -= d;
  }
  return [...lonLats[0]];
}

// A drawn route ([x, y] points) split at the point of it nearest xy: { at: [x, y], before: the route up to it,
// after: the rest from it, angle: the route's direction there (radians, for a bar across it) }.
export function splitAt(points, [x, y]) {
  let best = { d: Infinity, i: 0, t: 0 };
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len2)) : 0;
    const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
    if (d < best.d) best = { d, i, t };
  }
  const [a, b] = [points[best.i - 1] ?? points[0], points[best.i] ?? points[0]];
  const at = [a[0] + (b[0] - a[0]) * best.t, a[1] + (b[1] - a[1]) * best.t];
  return { at, before: [...points.slice(0, best.i), at], after: [at, ...points.slice(best.i)], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// --- Stage 4: where a flight left before its touchdown carries on, on the chart ------------------------------------
// The distance along a line ([x, y] points) of the point on it nearest [x, y].
function along(points, [x, y]) {
  let best = { d: Infinity, s: 0 }, s0 = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const t = len ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (len * len))) : 0;
    const d = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y);
    if (d < best.d) best = { d, s: s0 + t * len };
    s0 += len;
  }
  return best.s;
}
// The part of a line from s0 to s1 along it (px), its ends cut where they fall.
export function sliceAlong(points, s0, s1) {
  const out = [];
  let s = 0;
  const at = (a, b, len, x) => [a[0] + ((b[0] - a[0]) * (x - s)) / len, a[1] + ((b[1] - a[1]) * (x - s)) / len];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len && s + len >= s0 && s <= s1) {
      if (!out.length) out.push(s0 > s ? at(a, b, len, s0) : a);
      out.push(s1 < s + len ? at(a, b, len, s1) : b);
    }
    s += len;
  }
  return out;
}
const lengthOf = (points) => points.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0), 0);
// How a flight to carry on is drawn along its route (points): carryAt, where its chapter restarts; joinAt, where it was
// first joined (null: from the gate). { mark, skipped, flown, ahead, join }: the navy dot ("carry on here") at the
// restart, but never nearer the route's ends than `start` and `end` px (a place's dot, the halo of where you are), so
// it always reads apart from them; the part still to fly (ahead) strong from the dot only; before it, every stretch as
// the key says (review round 2): the stretch skipped before the flight was joined, the stretch flown since; when the
// dot sits off the true restart, the stretch up to it is the one before (skipped when nothing was flown since the
// join, else flown; from the gate, flown). A stretch under `min` px is not drawn (it would be listed in the key and
// not seen): the one beside it takes its place. join: where it was joined, when that shows between a skipped and a
// flown stretch (for its red bar), else null. Each part null when there is none.
export function carryPlan(points, carryAt, joinAt = null, { start = 16, end = 16, min = 3 } = {}) {
  const L = lengthOf(points);
  const sCarry = along(points, carryAt);
  const sMark = start + end >= L ? L / 2 : Math.min(L - end, Math.max(start, sCarry));
  const sJoinTrue = joinAt ? along(points, joinAt) : 0;
  // Where the skipped stretch ends: none from the gate; the dot when nothing was flown since the join; else the join.
  let sJ = !joinAt ? 0 : sCarry - sJoinTrue <= 0.5 ? sMark : Math.min(sJoinTrue, sMark);
  if (joinAt && sJ < min) sJ = 0; // (too short to see: flown from the start)
  if (sMark - sJ < min) sJ = joinAt ? sMark : sJ; // (too short to see: skipped up to the dot)
  const part = (a, b) => (b - a >= min ? sliceAlong(points, a, b) : null);
  const skipped = part(0, sJ), flown = part(sJ, sMark);
  const join = skipped && flown && Math.abs(sJ - sJoinTrue) < 0.5 ? sliceAlong(points, sJ, sJ)[0] : null;
  return { mark: sliceAlong(points, sMark, sMark)[0] ?? points[0], skipped, flown, ahead: sliceAlong(points, sMark, L), join };
}

// A join point is marked (a bar across the route, its words) only this many px or more from both of its route's
// ends: nearer, a bar would sit on the place's dot and read as the place crossed out (Paris Orly between two red
// bars) or as boarding at the place (Montréal → New York's cruise, 52 NM out).
export const MIN_JOIN_PX = 20;
export function joinMarked(join, points) {
  if (!join || points.length < 2) return false;
  const [a, b] = [points[0], points.at(-1)];
  return Math.hypot(join.at[0] - a[0], join.at[1] - a[1]) >= MIN_JOIN_PX && Math.hypot(join.at[0] - b[0], join.at[1] - b[1]) >= MIN_JOIN_PX;
}

// A route drawn `off` px to one side (its left as flown, negative: its right): the pick beside a route flown before,
// so the history under it (the stretch skipped, the bar where you joined) still shows (1a).
export function besideLine(points, off) {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / l) * off, p[1] - ((b[0] - a[0]) / l) * off];
  });
}

// A short bar across a route at a point (where you joined, where you would join): SVG path data, `half` px each side.
export function crossBar([x, y], angle, half = 8) {
  const nx = -Math.sin(angle) * half, ny = Math.cos(angle) * half;
  return pathData([[x - nx, y - ny], [x + nx, y + ny]]);
}

// --- The postcards (stage 3) -----------------------------------------------------------------------------------
// Where each postcard goes on the chart: as near its place as the chart allows, never over the panels, the title,
// the key, a name, a dot, a route or another card, all of it on the stage, and its thin line to its place crossing
// no name and no other card. cards: [{ id, x, y (its place), w, h }], placed together (below); obstacles: { rects: [{ l, t, r, b }] (the panels, the names, the dots...), points: [[x, y]] (the
// routes, sampled), stage: { w, h } }. Each card is tried centred at rings round its place (CARD_RINGS px out, every
// 15°): anything crossed costs far more than being a ring further out; the place is never under its own card, and no
// card over another card's line. Returns { id: { l, t, r, b, cost } }.
// Where a card's pin sits on its top edge: above its place as near as it can (at least PIN_INSET px in from each
// corner), so its line runs from the pin to the place.
export const PIN_INSET = 24;
export const pinX = (box, x) => Math.min(box.r - PIN_INSET, Math.max(box.l + PIN_INSET, x));
export const CARD_RINGS = Object.freeze([110, 130, 150, 175, 200, 230, 265, 305, 350, 400]);
// inset: how far inside the stage's edge a card stays (px), so its slight tilt never takes a corner off it. Its pin
// rises PIN_RISE px above its top edge (style.css .mcard .pin: top -6px) and, at the card's corner on the side the
// tilt lifts, up to PIN_TILT px more (1.5° over about 85 px): a pin is off the stage only when the card's top is under
// PIN_RISE + PIN_TILT px from the stage's top.
export const PIN_RISE = 6;
export const PIN_TILT = 3;
const within = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
// The cards are placed together, not one by one (New York → Bermuda's six places, 3 Dec 2026: placed one by one, the
// first took the spot a later one needed, and the later ones' lines ran long, across another card or alongside a
// route): each card's CARD_CHOICES least costly spots against everything but the other cards, then the set of one spot
// a card that costs least in all, the cards against each other too (a card over another, a line across another card,
// two lines crossing). A line is kept short (LINE_FREE px, then LINE_PX a px) and never runs along a route (more than
// ALONG_POINTS of the route's points within ALONG_PX of it: a thin wedge that reads as a second route).
export const CARD_CHOICES = 10;
export const CHOICE_APART = 40;
// What a route point under a card (or its padding) costs: more than a ring or two further out.
export const ROUTE_UNDER = 1500;
export const NUDGE_PX = 16;
// The most a card pays for covering the pick's "join here, …" words when they give way, and what giving way must save
// (placeCards).
export const JOIN_GIVE = 1200;
export const JOIN_SAVES = 4000;
// How many steps the search for the cheapest set may take (a road of many places: the search stops there, keeping the
// best set found, its first the cards placed one by one; then the moves below). The same every time: no clock.
export const SEARCH_STEPS = 20000;
const NUDGES = [[0, 0], [0, -NUDGE_PX], [0, NUDGE_PX], [-NUDGE_PX, 0], [NUDGE_PX, 0]];
// (Since Innsbruck's name took the chart's top right, 12 Dec 2026: Reykjavík with Nice → Orly and Orly → Reykjavík
// flown.) SNUG_PX: the grid of spots between the rings, for a crowded corner's one gap. OWN_NAME_CUT: a line across
// its own place's name (more than across another's, 5e4: it pushes that name off its one clear side, into a route;
// the trade: a card may then sit over a route instead, where the cost of that is less). LINE_CLEAR: how far a line keeps
// off another card (drawn tilted). DOT_CLEAR, DOT_NEAR: a line passing within DOT_CLEAR px of another place's dot
// (beyond its 9 px) costs DOT_NEAR: it reads as that place's card. CELL_PX: pointCells' squares.
export const SNUG_PX = 16;
export const CELL_PX = 32;
export const OWN_NAME_CUT = 1.2e5;
export const LINE_CLEAR = 6;
export const DOT_CLEAR = 12;
export const DOT_NEAR = 3e4;
export const LINE_FREE = 100;
export const LINE_PX = 12;
export const ALONG_PX = 7;
export const ALONG_POINTS = 10;
// The route's points by CELL_PX squares, so a spot looks only at those near it: the same points, sooner. Returns
// eachNear(l, t, r, b, fn): fn(x, y) for every point in the squares the box touches (each point once; those inside the
// box among them).
export function pointCells(points, cell = CELL_PX) {
  const cells = new Map();
  const cellKey = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (const p of points) {
    const key = cellKey(Math.floor(p[0] / cell), Math.floor(p[1] / cell));
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  return (l, t, r, b, fn) => {
    for (let i = Math.floor(l / cell); i <= Math.floor(r / cell); i++) for (let j = Math.floor(t / cell); j <= Math.floor(b / cell); j++) {
      const list = cells.get(cellKey(i, j));
      if (list) for (const p of list) fn(p[0], p[1]);
    }
  };
}
// Whether a straight line (x1, y1, x2, y2) crosses a box grown by `margin` px (sampled every 4 px: the lines are short).
export function lineCrosses([x1, y1, x2, y2], box, margin = 0) {
  const r = { l: box.l - margin, t: box.t - margin, r: box.r + margin, b: box.b + margin };
  if (Math.max(x1, x2) <= r.l || Math.min(x1, x2) >= r.r || Math.max(y1, y2) <= r.t || Math.min(y1, y2) >= r.b) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
  for (let k = 0; k <= n; k++) { const x = x1 + ((x2 - x1) * k) / n, y = y1 + ((y2 - y1) * k) / n; if (x > r.l && x < r.r && y > r.t && y < r.b) return true; }
  return false;
}
export function placeCards(cards, opts = {}) {
  // First with the pick's "join here" words' room as dear as any name's; again with it giving way (JOIN_GIVE at most),
  // kept only when that saves more than JOIN_SAVES: when keeping the room clear cost another card a route under it or a
  // line across a card (New York → Bermuda's New York, 3 Dec 2026), not to bring a card a ring nearer.
  const kept = placeCardsWith(cards, { ...opts, joinGives: false });
  const given = placeCardsWith(cards, { ...opts, joinGives: true });
  const total = (set) => Object.values(set).reduce((sum, b) => sum + b.cost, 0);
  return total(kept) - total(given) > JOIN_SAVES ? given : kept;
}
function placeCardsWith(cards, { rects = [], points = [], stage = { w: 1440, h: 900 }, pad = 12, inset = 6, joinGives = false } = {}) {
  const cuts = (x1, y1, x2, y2, r) => lineCrosses([x1, y1, x2, y2], r);
  // How far a box runs over the stage's edge, `inset` px in (as before the slide: the rings' own rule).
  const offBy = (box) => Math.max(0, inset - box.l) + Math.max(0, box.r - stage.w + inset) + Math.max(0, inset - box.t) + Math.max(0, box.b - stage.h + inset);
  // Whether a card there would be cut off: over that edge, or its pin over the stage's top.
  const cutOff = (box) => offBy(box) > 0 || box.t - PIN_RISE - PIN_TILT < 0;
  const isJoin = (r) => typeof r.owner === 'string' && r.owner.startsWith('join-');
  const padOf = (box) => ({ l: box.l - pad, t: box.t - pad, r: box.r + pad, b: box.b + pad });
  // A card's line: from its pin (top middle, above its place as near as it can) to 9 px short of its place.
  const lineOf = (c, box) => {
    const px = pinX(box, c.x), py = box.t + 2;
    const len = Math.hypot(c.x - px, c.y - py) || 1;
    return [px, py, c.x - ((c.x - px) / len) * 9, c.y - ((c.y - py) / len) * 9];
  };
  const eachNear = pointCells(points);
  // How many of the route's points lie within ALONG_PX of a segment (not counting its last 20 px, at its place).
  const along = ([x1, y1, x2, y2]) => {
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1, len = Math.sqrt(len2);
    const until = Math.max(0, 1 - 20 / len);
    let n = 0;
    eachNear(Math.min(x1, x2) - ALONG_PX, Math.min(y1, y2) - ALONG_PX, Math.max(x1, x2) + ALONG_PX, Math.max(y1, y2) + ALONG_PX, (x, y) => {
      const t = ((x - x1) * dx + (y - y1) * dy) / len2;
      if (t >= 0 && t <= until && Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) < ALONG_PX) n++;
    });
    return n;
  };
  // A card's cost at a box, against everything but the other cards. The spots on its rings (slid wholly onto the
  // stage, its pin too, when none fits: then any spot clear of everything first).
  const ownCost = (c, box, ring, slide) => {
    const padded = padOf(box);
    let cost = ring * 8; // nearer is better
    if (c.x > padded.l && c.x < padded.r && c.y > padded.t && c.y < padded.b) cost += 1e6; // over its own place
    let covers = false;
    // (The room kept for the pick's "join here, …" words (owner join-…) costs a card as any name does; when it gives way
    // (placeCards' second go), up to JOIN_GIVE. Words given way are left out and the key says what the mark is,
    // map-page.js placePickMark.)
    for (const r of rects) {
      const o = overlap(padded, r);
      if (isJoin(r) && joinGives) { cost += Math.min(o * 40, JOIN_GIVE); continue; }
      cost += o * 40;
      if (o > 0 && !(r.dot && r.owner === c.id)) covers = true;
    }
    eachNear(padded.l, padded.t, padded.r, padded.b, (px, py) => { if (px > padded.l && px < padded.r && py > padded.t && py < padded.b) { cost += ROUTE_UNDER; covers = true; } });
    if (slide && covers) cost += 1e5; // (slid: one clear of everything first)
    cost += offBy(box) * 4000;
    // Its line: no name, no other place's dot on the way; short; not along a route.
    const line = lineOf(c, box);
    for (const r of rects) {
      if ((joinGives && isJoin(r)) || !(r.name || (r.dot && r.owner !== c.id))) continue;
      if (cuts(...line, r)) cost += r.name && r.owner === c.id ? OWN_NAME_CUT : 5e4;
      else if (r.dot && !r.name && lineCrosses(line, r, DOT_CLEAR)) cost += DOT_NEAR;
    }
    cost += LINE_PX * Math.max(0, Math.hypot(line[2] - line[0], line[3] - line[1]) - LINE_FREE);
    cost += 3000 * Math.max(0, along(line) - ALONG_POINTS);
    return cost;
  };
  const spotsOf = (c) => {
    // (nudged: each spot also NUDGE_PX up, down, left and right, for the last step below: a crowded corner's room is
    // often just off the rings; a nudged spot costs as if 3 NUDGE_PX further out, so the rings come first.)
    const spots = (slide, nudged = false) => CARD_RINGS.flatMap((ring) => Array.from({ length: 24 }, (_, k) => {
      const a = (k * Math.PI) / 12;
      return (nudged ? NUDGES.slice(1) : NUDGES.slice(0, 1)).map(([nx, ny]) => {
        let cx = c.x + Math.cos(a) * ring + nx, cy = c.y + Math.sin(a) * ring + ny;
        if (slide) { cx = within(cx, c.w / 2 + inset, stage.w - c.w / 2 - inset); cy = within(cy, c.h / 2 + inset + PIN_RISE, stage.h - c.h / 2 - inset); }
        const box = { l: cx - c.w / 2, t: cy - c.h / 2, r: cx + c.w / 2, b: cy + c.h / 2 };
        return { ...box, cost: ownCost(c, box, nudged ? ring + 3 * NUDGE_PX : ring, slide) };
      });
    }).flat());
    // The rings as they are; then, only when the best of them runs over the stage's edge (a small window: the text, and
    // so the cards, larger on the stage), each slid wholly onto it, its pin too: a card is never cut off.
    // (snug: a grid every SNUG_PX px out to the last ring, for the last step below too: a crowded corner's one clear
    // spot can lie between the rings and their nudges; costed by its own distance, as far again as a nudged spot.)
    const snug = () => {
      const out = [], far = CARD_RINGS.at(-1);
      for (let cy = c.y - far; cy <= c.y + far; cy += SNUG_PX) for (let cx = c.x - far; cx <= c.x + far; cx += SNUG_PX) {
        const d = Math.hypot(cx - c.x, cy - c.y);
        if (d < CARD_RINGS[0] || d > far) continue;
        const box = { l: cx - c.w / 2, t: cy - c.h / 2, r: cx + c.w / 2, b: cy + c.h / 2 };
        if (cutOff(box)) continue;
        out.push({ ...box, cost: ownCost(c, box, d + 3 * NUDGE_PX, false) });
      }
      return out;
    };
    let list = spots(false).sort((a, b) => a.cost - b.cost);
    let more = [];
    if (cutOff(list[0])) list = spots(true).sort((a, b) => a.cost - b.cost);
    else {
      list = list.filter((b) => !cutOff(b));
      more = [...spots(false, true).filter((b) => !cutOff(b)), ...snug()];
    }
    // (The least costly few, each at least CHOICE_APART px from the ones kept before it, so they are real choices; and
    // every spot, for the last step below.)
    const all = list.map((b) => ({ ...b, line: lineOf(c, b) }));
    const wide = [...all, ...more.map((b) => ({ ...b, line: lineOf(c, b) }))].sort((a, b) => a.cost - b.cost);
    const kept = [];
    for (const b of all) {
      if (kept.length >= CARD_CHOICES) break;
      if (kept.every((k) => Math.abs(k.l - b.l) + Math.abs(k.t - b.t) > CHOICE_APART)) kept.push(b);
    }
    return { kept, all: wide };
  };
  // Two cards against each other: one over the other, a line across the other card, the two lines crossing.
  const segmentsCross = ([a, b, c, d], [e, f, g, h]) => {
    const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    return o(a, b, c, d, e, f) !== o(a, b, c, d, g, h) && o(e, f, g, h, a, b) !== o(e, f, g, h, c, d);
  };
  // (A line kept LINE_CLEAR px off another card: a card is drawn tilted, its corners a few px off its box.)
  const between = (x, y) => {
    let cost = overlap(padOf(x), y) * 60;
    if (lineCrosses(x.line, y, LINE_CLEAR)) cost += 5e4;
    if (lineCrosses(y.line, x, LINE_CLEAR)) cost += 5e4;
    if (segmentsCross(x.line, y.line)) cost += 2e4;
    return cost;
  };
  const spotLists = cards.map(spotsOf);
  const choices = spotLists.map((x) => x.kept);
  // The set that costs least: depth first, the cards in their order, cut short where it can't beat the best so far.
  const floor = choices.map((list) => Math.min(...list.map((b) => b.cost)));
  const rest = floor.map((_, i) => floor.slice(i + 1).reduce((a, b) => a + b, 0));
  // (Each pair of spots worked out once.)
  const memo = new Map();
  const pair = (j, m, i, k) => {
    const key = ((j * CARD_CHOICES + m) * cards.length + i) * CARD_CHOICES + k;
    let v = memo.get(key);
    if (v === undefined) memo.set(key, (v = between(choices[j][m], choices[i][k])));
    return v;
  };
  const costOfPick = (p) => p.reduce((sum, k, i) => sum + choices[i][k].cost + p.slice(0, i).reduce((a, m, j) => a + pair(j, m, i, k), 0), 0);
  // (To start from: each card in turn on its best spot beside those before it, as the cards were placed before.)
  const greedy = [];
  choices.forEach((list, i) => {
    let bestK = 0, bestAdd = Infinity;
    list.forEach((b, k) => { const add = b.cost + greedy.reduce((a, m, j) => a + pair(j, m, i, k), 0); if (add < bestAdd) [bestK, bestAdd] = [k, add]; });
    greedy.push(bestK);
  });
  let best = { cost: costOfPick(greedy), pick: greedy };
  const pick = [];
  let steps = 0;
  const walk = (i, sum) => {
    if (++steps > SEARCH_STEPS) return;
    if (sum + (i ? rest[i - 1] : floor.reduce((a, b) => a + b, 0)) >= best.cost) return;
    if (i === cards.length) { best = { cost: sum, pick: [...pick] }; return; }
    choices[i].forEach((b, k) => {
      let add = b.cost;
      for (let j = 0; j < i; j++) add += pair(j, pick[j], i, k);
      pick.push(k);
      walk(i + 1, sum + add);
      pick.pop();
    });
  };
  walk(0, 0);
  // Then each card on any spot of its rings, the others where they are, while that costs less (a crowded corner: the
  // few choices of two neighbours may all be on each other).
  const placed = best.pick.map((k, i) => choices[i][k]);
  const against = (i, b) => b.cost + placed.reduce((sum, o, j) => sum + (j === i ? 0 : j < i ? between(o, b) : between(b, o)), 0);
  for (let round = 0; round < 3; round++) {
    let moved = false;
    placed.forEach((now, i) => {
      let top = now, topCost = against(i, now);
      for (const b of spotLists[i].all) {
        if (b.cost >= topCost) break; // (sorted by its own cost: none after it can do better)
        const v = against(i, b);
        if (v < topCost - 1) [top, topCost] = [b, v];
      }
      if (top !== now) { placed[i] = top; moved = true; }
    });
    if (!moved) break;
  }
  // Each card with its own cost and its share of what it costs against the others.
  return Object.fromEntries(cards.map((c, i) => {
    const b = placed[i];
    let cost = b.cost;
    placed.forEach((o, j) => { if (j !== i) cost += (j < i ? between(o, b) : between(b, o)) / 2; });
    return [c.id, { l: b.l, t: b.t, r: b.r, b: b.b, cost }];
  }));
}

// --- Where the names go --------------------------------------------------------------------------------------
// A place's name block (a few lines of text) sits on one side of its dot. Each side's box for a block w x h,
// `gap` px from the dot's centre; the anchor is how its lines are aligned.
export const SIDES = ['ne', 'se', 'sw', 'nw', 'e', 'w', 'n', 's'];
export function sideBox(side, x, y, w, h, gap) {
  const d = gap * 0.7; // a diagonal sits closer in each direction
  switch (side) {
    case 'ne': return { l: x + d, t: y - d - h, r: x + d + w, b: y - d, anchor: 'start' };
    case 'se': return { l: x + d, t: y + d, r: x + d + w, b: y + d + h, anchor: 'start' };
    case 'sw': return { l: x - d - w, t: y + d, r: x - d, b: y + d + h, anchor: 'end' };
    case 'nw': return { l: x - d - w, t: y - d - h, r: x - d, b: y - d, anchor: 'end' };
    case 'e': return { l: x + gap, t: y - h / 2, r: x + gap + w, b: y + h / 2, anchor: 'start' };
    case 'w': return { l: x - gap - w, t: y - h / 2, r: x - gap, b: y + h / 2, anchor: 'end' };
    case 'n': return { l: x - w / 2, t: y - gap - h, r: x + w / 2, b: y - gap, anchor: 'middle' };
    case 's': return { l: x - w / 2, t: y + gap, r: x + w / 2, b: y + gap + h, anchor: 'middle' };
    default: throw new Error(`No side "${side}" (${SIDES.join(', ')})`);
  }
}
const overlap = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

// Places each name block, in order, on the first side (its preferred side first, then SIDES; then the same a gap
// further out) that crosses nothing:
// no route point within `clear` px of it, no other name or panel (rects) under it, all of it on the stage; when
// every side crosses something, the side that crosses least. items: [{ id, x, y, w, h, gap, prefer }];
// obstacles: { rects: [{ l, t, r, b, owner }] (a rect with an owner, its own dot, is no obstacle to that item), points:
// [[x, y]], stage: { w, h } }. Returns { id: { side, l, t, r, b,
// anchor, cost } }; cost 0 means clear.
// dots (optional, stage 3): [{ id, x, y }], the places' dots: a label is never nearer another place's dot than its
// own point (it would read as that place's: "you are here" under Paris Orly's dot), unless nothing else is free.
// edge: how far inside the stage's edge a name stays (px), as a postcard does (placeCards' inset).
export const LABEL_EDGE = 6;
const boxDistance = (b, x, y) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));
export function placeLabels(items, { rects = [], points = [], stage = { w: 1440, h: 900 }, clear = 4, dots = [], edge = LABEL_EDGE } = {}) {
  const placed = {};
  const taken = [...rects];
  for (const it of items) {
    // Each side near the dot first, then each a little further out (a crowded corner, big text in a small window).
    const near = [...new Set([...(it.prefer ? [it.prefer] : []), ...SIDES])];
    const order = [1, 2, 3].flatMap((k) => near.map((side) => [side, it.gap * k]));
    let best = null;
    for (const [side, gap] of order) {
      const box = sideBox(side, it.x, it.y, it.w, it.h, gap);
      const pad = { l: box.l - clear, t: box.t - clear, r: box.r + clear, b: box.b + clear };
      let cost = 0;
      for (const [px, py] of points) if (px > pad.l && px < pad.r && py > pad.t && py < pad.b) cost += 40;
      for (const r of taken) if (r.owner !== it.id) cost += overlap(pad, r);
      const off = Math.max(0, edge - box.l) + Math.max(0, box.r - stage.w + edge) + Math.max(0, edge - box.t) + Math.max(0, box.b - stage.h + edge);
      cost += off * 100;
      const own = boxDistance(box, it.x, it.y);
      if (it.byDot !== false) for (const d of dots) if (d.id !== it.id && boxDistance(box, d.x, d.y) < own) cost += 3000;
      if (!best || cost < best.cost) best = { side, ...box, cost };
      if (cost === 0) break;
    }
    placed[it.id] = best;
    taken.push(best);
  }
  return placed;
}

// The names placed again once the cards are on the chart (map-page.js layout): each name kept where it went first
// when that is still clear (kept: { id: box }), the others placed again clear of the cards, the kept names and the
// routes, on the side they took first (sides: { id: side }). When one of those finds no clear spot (its cost above
// 0), every name is placed again, clear of the cards (a kept name may have to step aside for it: New York →
// Bermuda's refit, 3 Dec 2026, Reykjavík's name a pixel over Ilulissat's "not yet visited" in a 1024 x 640 window):
// in the usual order (where you are last), then with where you are first; whichever crosses least, if less than
// before. order: the name items (placeLabels'; the pick's "join here" words, ids join-…, are not names); place: how
// they are placed (placeLabels, or the page's own, shifted by its view). Returns { id: box }.
const placeOnStage = (items, rects, points) => placeLabels(items, { rects, points });
export function settleNames(order, { kept = {}, sides = {}, here = null, obstacles = [], points = [], place = placeOnStage } = {}) {
  const asName = ([id, b]) => ({ l: b.l, t: b.t, r: b.r, b: b.b, owner: id, name: true });
  const isName = ([id]) => !id.startsWith('join-');
  const crowded = (named) => Object.entries(named).filter(isName).reduce((sum, [, b]) => sum + b.cost, 0);
  const sided = (list) => list.map((it) => ({ ...it, prefer: sides[it.id] ?? it.prefer }));
  const again = place(sided(order.filter((it) => !kept[it.id])), [...obstacles, ...Object.entries(kept).map(asName)], points);
  let names = { ...kept, ...again };
  if (crowded(again) > 0) {
    for (const list of [order, [...order].sort((a, b) => (b.id === here) - (a.id === here))]) {
      const all = place(sided(list), obstacles, points);
      if (crowded(all) < crowded(names)) names = all;
    }
  }
  return names;
}
