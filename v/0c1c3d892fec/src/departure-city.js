// Leaving New York in the blue hour (New York → Bermuda, stage 2 of docs/archive/2026-12-02-newyork-bermuda-build-plan.md;
// the dawn sheet's A1, docs/archive/2026-12-03-bermuda-dawn/; Remy's answer of 4 Dec on the towers, "As on the sheet").
// Climbing out of LaGuardia south-east, the city of lights below: the same generic city Montréal → New York's
// arrival draws (src/city-lights.js: districts with their own street grids, the avenues as chains of brighter
// lamps, the suburbs a sparse carpet, lit shores along the black water), here seen in true perspective from the
// height over the departure's field, over the real land and water (OpenStreetMap's, the arrival's own extract:
// src/arrival-map.js's rings) laid on the islands' open ocean; and the towers, a low broken ridge of generic
// blocks seen from above at the windscreen's right edge, brought forward of where the real ones stand.
//
// WHAT IT IS. A flight's scenery file may carry `departureCity` (as `city`: centre, dense, grid, edge, edgeNorth,
// clear; and `ridge`: { centre: [lat, lon] where the towers stand, forward: degrees they are drawn towards the
// nose }) with `departureMap` (as `arrivalMap`: origin, water, islands, credit). The land is the map's islands
// (the coastline's land), the lakes and bays inside it its water rings under LAKE_KM2; the box's open sea is the
// ocean's own, never drawn. Nothing named, nothing after a real building.
//
// House style: flat fills, no gradient, no blur, no filter. A leaf module: windscreen-art.js makes the group
// (departureCityArt), windscreen.js draws it (drawDepartureCity's pieces: departureMaps, ridgeDrawn).
import { cityArt } from './city-lights.js';
import { aheadOf } from './valley-towns.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const R1 = (v) => Math.round(v * 10) / 10;
const rad = (d) => (d * Math.PI) / 180;

// The departure's water rings drawn over the land: those under this (km²): the lakes, the rivers and the bays; the
// map's box of sea (and any open sea it adds) is the ocean's.
export const LAKE_KM2 = 2000;
// The city shows over the climb: whole until CITY_FT[0] ft, gone by CITY_FT[1] (by then it is far behind).
export const CITY_FT = Object.freeze([9000, 16000]);
// The ridge of towers: shows from RIDGE_FT[0] ft over the field (just after the lift-off), gone by RIDGE_FT[1] ft;
// whole within RIDGE_KM[0] km, gone by RIDGE_KM[1]; drawn RIDGE_RISE times its true height (as the arrival's far
// peak is drawn taller, so a ridge seen from above still reads).
export const RIDGE_FT = Object.freeze([150, 600, 7000, 10000]);
export const RIDGE_KM = Object.freeze([25, 40]);
export const RIDGE_RISE = 3;
// Its art is drawn as seen from RIDGE_REF_KM km off and RIDGE_REF_FT ft up (then scaled by its distance).
export const RIDGE_REF_KM = 15;
export const RIDGE_BELOW = 46;

const ringArea = (ring) => {
  const k = Math.cos(rad(ring[0][0]));
  const pts = ring.map(([la, lo]) => [lo * 111.32 * k, la * 111.13]);
  return Math.abs(pts.reduce((a, [x0, y0], i) => { const [x1, y1] = pts[(i + 1) % pts.length]; return a + x0 * y1 - x1 * y0; }, 0) / 2);
};
// The two maps the drawing projects (src/arrival-map.js mapPaths, each "water" its fill): the land, and the lakes
// over it. Made once a map.
const made = new WeakMap();
export function departureMaps(map) {
  let m = made.get(map);
  if (!m) {
    m = {
      land: { origin: map.origin, water: map.islands ?? [] },
      lakes: { origin: map.origin, water: (map.water ?? []).filter((r) => ringArea(r) < LAKE_KM2) },
    };
    made.set(map, m);
  }
  return m;
}

// How much of the city shows (0 to 1) at a height (ft) in the air: on take-off and in the climb.
export const departureCityAt = (airborne, phase, alt) => (airborne && (phase === 'takeoff' || phase === 'climb' || phase === 'cruise') ? 1 - smooth((alt - CITY_FT[0]) / (CITY_FT[1] - CITY_FT[0])) : 0);

// The towers: three clusters of about the same height (none standing above the rest), each block a dark body, its
// roof seen from above and a few lit windows, at unit scale round (0, 0): the ridge's middle at its foot.
export function ridgePaths(seed = 51) {
  let s = seed >>> 0;
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  let body = '';
  let roofs = '';
  let lit = '';
  const cluster = (x0, x1, base, hMax, n) => {
    for (let i = 0; i < n; i++) {
      const t = r();
      const x = x0 + t * (x1 - x0);
      const w = 4 + r() * 7;
      const yb = base + (r() - 0.5) * 5;
      const h = hMax * 0.7 * (0.45 + r() * 0.55) * (0.75 + 0.25 * Math.sin(t * Math.PI));
      const top = yb - h;
      body += `M${R1(x)} ${R1(yb)}V${R1(top)}h${R1(w)}V${R1(yb)}Z`;
      roofs += `M${R1(x)} ${R1(top)}l${R1(w * 0.35)} ${R1(-w * 0.32)}h${R1(w)}l${R1(-w * 0.35)} ${R1(w * 0.32)}Z`;
      for (let y = top + 2; y < yb - 1; y += 2 + r() * 2) if (r() < 0.5) lit += `M${R1(x + 1 + r() * (w - 2.5))} ${R1(y)}h1v0.8h-1Z`;
    }
  };
  // (Three clusters with gaps between, the middle one a little nearer: a broken ridge, not a skyline.)
  cluster(-150, -60, -4, 22, 12);
  cluster(-40, 55, 6, 25, 16);
  cluster(75, 165, -2, 23, 13);
  return { body, roofs, lit };
}

// The art: a group over the ocean with the land, the lakes, the city's lamps (src/city-lights.js cityArt) and the
// ridge of towers.
export function departureCityArt(make, parent, city, map) {
  const node = make('g', { display: 'none' }, parent);
  // (The land and its lakes in a group of their own, panned with our turns between their rebuilds.)
  const mapGroup = make('g', {}, node);
  const land = make('path', { d: 'M0 0' }, mapGroup);
  const lakes = make('path', { d: 'M0 0' }, mapGroup);
  const lamps = cityArt(make, node, city, map);
  let ridge = null;
  if (city.ridge) {
    const g = make('g', { display: 'none' }, node);
    const { body, roofs, lit } = ridgePaths();
    ridge = { g, roofs: make('path', { d: roofs }, g), body: make('path', { d: body }, g), lit: make('path', { d: lit }, g) };
  }
  return { node, mapGroup, land, lakes, lamps, ridge, maps: departureMaps(map), key: '', builtHeading: 0 };
}

// Where the ridge stands as drawn (view: { lat, lon, heading, cx, horizon, pan (px a radian across), pyRad (px a
// radian up), aboveKm (the height over the field, km) }; ridge: the scenery's): { transform, opacity }, or null
// when it doesn't show. Its true bearing brought `forward` degrees towards the nose, its foot at its true distance
// below the horizon, its size by the distance.
export function ridgeDrawn(ridge, view, aboveFt) {
  if (!ridge) return null;
  const [X, d] = aheadOf({ lat: view.lat, lon: view.lon }, view.heading, ridge.centre[0], ridge.centre[1]);
  const km = Math.hypot(X, d);
  const show = smooth((aboveFt - RIDGE_FT[0]) / (RIDGE_FT[1] - RIDGE_FT[0])) * (1 - smooth((aboveFt - RIDGE_FT[2]) / (RIDGE_FT[3] - RIDGE_FT[2]))) * (1 - smooth((km - RIDGE_KM[0]) / (RIDGE_KM[1] - RIDGE_KM[0])));
  if (!(show > 0.01)) return null;
  // (Its bearing from the nose, degrees, right positive; brought forward towards the nose by `forward`.)
  const rel = (Math.atan2(X, d) * 180) / Math.PI;
  const shown = Math.sign(rel) * Math.max(0, Math.abs(rel) - (ridge.forward ?? 0));
  const x = view.cx + view.pan * rad(shown);
  if (x < -300 || x > 2500) return null;
  const k = Math.max(0.3, Math.min(2.5, RIDGE_REF_KM / km));
  // (Seen from above, below the horizon, against the city's lights, never standing on the horizon against the sky
  // as a skyline across a river: its foot at least RIDGE_BELOW px under the horizon at its scale, as the sheet drew
  // it at 4,000 ft, lower than the true depression from just after the lift-off.)
  const y = view.horizon + Math.max((view.pyRad * view.aboveKm) / km, RIDGE_BELOW * k + 6);
  return { transform: `translate(${R1(x)} ${R1(y)}) scale(${k.toFixed(3)} ${(k * RIDGE_RISE / 3).toFixed(3)})`, opacity: Math.round(show * 50) / 50, km };
}
