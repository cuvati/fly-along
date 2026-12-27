// The total solar eclipse (a scenery's `eclipse`; the second special flight, Reykjavík to Ilulissat on 12 August
// 2026: docs/2026-12-20-eclipse-design.md). A leaf module, built as the tableaux are: pure sums from the flight's
// place (the light's clock, minutes from the gate), the art built once and hidden, and a drawing that writes only
// while the eclipse shows.
//
// Remy's arc (docs/tableaux.md, 13 Nov): "a sunny day (maybe orange sky) then turning slowly full black during the
// eclipse, then full day again… Gold/Orange sky to black". The numbers are the real eclipse's, seen from the
// aircraft where the robot flies it (node tools/make-eclipse.mjs, from NASA's Besselian elements: tools/lib/eclipse.mjs):
// the moon's disc against the sun's minute by minute (clock: [minutes, how far apart in the sun's radii, which way
// the moon lies]), the sun's real height, and the planets' and bright stars' places from the sun. What the page adds
// is the picture: the light warming to gold as the sun thins to a crescent (a game choice: a real eclipse's light
// goes flat and steely), the sky darkening from the top, the 360° sunset ring on the horizon, the shadow's edge on
// the sea of clouds below, then totality's black disc and its pearl crown, a few planets, and all of it in reverse.
// Never a flash: everything that brightens or darkens moves no faster than ECLIPSE_MAX_STEP a second.

// --- The sums -------------------------------------------------------------------------------------------------------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const t = clamp01(x); return t * t * (3 - 2 * t); };

// How fast the eclipse's light may move, per second of flight (dim, gold, totality, the bead), as the light by the
// clock's LIGHT_MAX_STEP (src/light-clock.js): it glides over a step where a chapter starts at another distance than
// the robot's; a jump lands at once. At ×4 the eclipse's own pace stays gentle: tests/eclipse.test.mjs measures it per
// second of real time.
export const ECLIPSE_MAX_STEP = 0.2;
// The partial eclipse's own darkening at its deepest (the rest is totality's): the light holds most of its strength
// until the sun is a thin crescent, as a real one does.
export const PARTIAL_DIM = 0.55;
// The cover (the share of the sun's disc hidden) from which the light starts to fall, and to warm.
export const DIM_FROM = 0.72;
export const GOLD_FROM = 0.45;
// Totality's light comes in over the last of the crescent: from this far (in the sun's radii) outside the
// umbra's edge (sep = ratio - 1) to the edge itself. (Its own easing; ECLIPSE_MAX_STEP still holds it.)
export const TOTALITY_LEAD = 0.012;

// The share of a disc of radius 1 hidden by a disc of radius r whose centre is sep away.
export function covered(sep, r) {
  if (sep >= 1 + r) return 0;
  if (sep <= r - 1) return 1;
  if (sep <= 1 - r) return r * r;
  const a = Math.acos((sep * sep + 1 - r * r) / (2 * sep));
  const b = Math.acos((sep * sep + r * r - 1) / (2 * sep * r));
  const k = Math.sqrt(Math.max(0, (-sep + 1 + r) * (sep + 1 - r) * (sep - 1 + r) * (sep + 1 + r)));
  return Math.min(1, (a + r * r * b - 0.5 * k) / Math.PI);
}

// A clock's value at a minute: straight between its points, held before the first and after the last. points:
// [[minute, ...values]]; k: which value.
export function clockValue(points, minute, k = 1) {
  if (!points?.length) return null;
  if (minute <= points[0][0]) return points[0][k];
  for (let i = 1; i < points.length; i++) {
    if (minute <= points[i][0]) {
      const [a, b] = [points[i - 1], points[i]];
      const u = (minute - a[0]) / (b[0] - a[0] || 1);
      return a[k] + (b[k] - a[k]) * u;
    }
  }
  return points.at(-1)[k];
}

// --- The quick bite and the bigger sun (Remy, 22 Dec 2026: docs/2026-12-22-eclipse-bite/) ----------------------------
// A scenery's eclipse.bite: { size, quick }, a game choice, not the real sky. size: the sun, and so the moon and the
// crown, drawn that many times the game's real-sun size. quick: the moon's crossing told faster than real (it really
// takes about an hour each way): the sun whole until `quick` minutes before totality and whole again `quick` minutes
// after it, while the last BITE_CORE minutes before, totality itself and the first BITE_CORE minutes after keep their
// real pace, so the crew's lines, the bead and totality's length are the real eclipse's. All of it a sum of the
// flight's clock: a skip, a join or a saved journey lands on the picture flying there shows.
export const BITE_CORE = 3;
const BITE_EASE = 1.3; // the pace eases from the real one, at the core's edge, to its fastest at the sun's first touch
// The minute after the middle at which the discs are sep apart (the clock's last point if they never are).
function minuteOfSep(ec, sep) {
  const c = ec.clock;
  for (let i = 1; i < c.length; i++) {
    if (c[i][0] > ec.mid && c[i][1] >= sep) return c[i - 1][0] + clamp01((sep - c[i - 1][1]) / ((c[i][1] - c[i - 1][1]) || 1)) * (c[i][0] - c[i - 1][0]);
  }
  return c.at(-1)[0];
}
// The clock's marks, worked out once: `from` and `to`, totality's ends (the middle, if there is none); `back`, how
// much faster the way out goes than the way in, for the part of the way in before the clock's first point (the moon
// touched the sun before the gate: read from the way out, mirrored about the middle, the two sides being near alike);
// `first` and `last`, the real minutes of the moon's first and last touch.
const marks = new WeakMap();
function marksOf(ec) {
  const known = marks.get(ec);
  if (known) return known;
  const c = ec.clock;
  const edge = ec.ratio - 1;
  let from = ec.mid;
  for (let i = 1; i < c.length && c[i - 1][0] < ec.mid; i++) {
    if (c[i - 1][1] > edge && c[i][1] <= edge) { from = c[i - 1][0] + ((c[i - 1][1] - edge) / (c[i - 1][1] - c[i][1])) * (c[i][0] - c[i - 1][0]); break; }
  }
  const to = from < ec.mid ? minuteOfSep(ec, edge) : ec.mid;
  const back = (minuteOfSep(ec, c[0][1]) - ec.mid) / Math.max(1e-6, ec.mid - c[0][0]);
  const last = minuteOfSep(ec, 1 + ec.ratio);
  const m = { from, to, back, last, first: ec.mid - (last - ec.mid) / Math.max(1e-6, back) };
  marks.set(ec, m);
  return m;
}
// The distance between the discs at a real minute, the clock's own from its first point on.
function sepAtReal(ec, m) {
  if (m >= ec.clock[0][0]) return clockValue(ec.clock, m, 1);
  return clockValue(ec.clock, ec.mid + (ec.mid - m) * marksOf(ec).back, 1);
}
// The real minute the picture shows at a minute of the flight: the same one, unless the bite is told quick.
export function biteMinute(ec, minute) {
  const quick = ec?.bite?.quick;
  if (!(quick > BITE_CORE)) return minute;
  const { from, to, first, last } = marksOf(ec);
  const after = minute > ec.mid;
  const x = after ? minute - to : from - minute; // the minutes from totality's nearer end
  if (x <= BITE_CORE) return minute;
  const whole = after ? last - to : from - first; // how long the moon really takes on this side
  if (whole <= quick) return minute;
  const r = x + (whole - quick) * Math.min(1, (x - BITE_CORE) / (quick - BITE_CORE)) ** BITE_EASE;
  return after ? to + r : from - r;
}

// The eclipse as seen at a place of the flight (minutes from the gate, the light's clock): how far apart the discs
// are and which way (sep, angle), the share of the sun hidden (cover), and the picture's own amounts, each 0 to 1:
// dim (how dark the day has gone), gold (how warm the thinning light is), totality, bead (the last bright point of
// the sun at the moon's edge: the diamond ring, just before and just after). null for a scenery without one.
export function eclipseAt(ec, minute) {
  if (!ec?.clock?.length) return null;
  const real = biteMinute(ec, minute); // (where the moon is; the sun's height stays the flight's own minute's)
  const sep = sepAtReal(ec, real);
  const angle = clockValue(ec.clock, real, 2);
  const ratio = ec.ratio;
  const cover = covered(sep, ratio);
  const edge = ratio - 1; // the umbra: the moon covers the whole sun inside it
  const totality = smooth((edge + TOTALITY_LEAD - sep) / TOTALITY_LEAD);
  const partial = PARTIAL_DIM * smooth((cover - DIM_FROM) / (1 - DIM_FROM)) ** 1.5;
  const dim = partial + (1 - partial) * totality;
  const gold = smooth((cover - GOLD_FROM) / (1 - GOLD_FROM)) * (1 - totality);
  // (The bead: the sun's last sliver, bright while it is very thin and the umbra close, gone inside it.)
  const bead = sep > edge ? smooth((edge + 0.05 - sep) / 0.05) * (1 - smooth((edge + 0.003 - sep) / 0.003)) : 0;
  const sunHeight = ec.sunHeight ? clockValue(ec.sunHeight, minute, 1) : null;
  // (After the greatest eclipse, ec.mid: the light coming back; the shadow's trailing edge.)
  const after = Number.isFinite(ec.mid) ? minute > ec.mid : false;
  return { sep, angle, ratio, cover, dim, gold, totality, bead, sunHeight, after };
}

// The eclipse's amounts drawn, following the place's: each moves at most ECLIPSE_MAX_STEP a second (d: seconds
// since the last frame); a jump (or the first frame) takes them at once. The discs' own geometry (sep, angle, cover)
// is the place's as is: it is where the moon is, not a brightness.
export const EASED = Object.freeze(['dim', 'gold', 'totality', 'bead']);
export function followEclipse(shown, target, d, jumped) {
  if (!target) return null;
  if (!shown || jumped) return { ...target };
  const most = ECLIPSE_MAX_STEP * Math.max(0, d);
  const out = { ...target };
  for (const k of EASED) out[k] = shown[k] + Math.max(-most, Math.min(most, target[k] - shown[k]));
  return out;
}

// The outside air under the shadow, °C taken off it (the systems display's SAT and TAT, src/displays/sd.js): up to
// ECLIPSE_COOL at totality, with the light. A game choice: on the ground the air can cool by a few degrees, while at
// the cruise's height a real eclipse changes it by less than the display shows; stretched so the crew can see it.
export const ECLIPSE_COOL = 2;
export const eclipseCoolOf = (e) => (e ? Math.round(ECLIPSE_COOL * e.dim * 10) / 10 : 0);

// The screens turned down for totality (the captain's word, "I'll turn the screens down"), by the picture's own
// totality: a factor on the screens' brightness (src/lighting.js cockpitLight's screens), 1 outside it. Not the
// player's DISPLAYS knob, which is theirs and stays as they set it; and like the picture, right after any jump.
export const ECLIPSE_SCREENS = 0.6;

// The sun's glow (its two halos' opacity, 0 to 1) under the eclipse: a thin crescent still dazzles, so it holds until
// the last few thousandths are covered; the bead brings some back.
export const eclipseGlow = (e) => (e ? Math.round(Math.max(clamp01((0.999 - e.cover) / 0.25) ** 0.35, 0.6 * e.bead) * 100) / 100 : 1);
// The crown (0 to 1): it eases in over the last two and a half minutes or so before totality, up to CROWN_EARLY at
// the umbra's edge, then the rest with totality itself; the same way out. By the discs' own distance, which only ever
// creeps, so it never comes at once.
export const CROWN_LEAD = 0.1; // from this far (in the sun's radii) outside the umbra's edge
export const CROWN_EARLY = 0.5;
const nearing = (e) => smooth(1 - (e.sep - (e.ratio - 1)) / CROWN_LEAD); // 0 before those minutes, 1 at the umbra's edge
export const eclipseCrownOf = (e) => {
  if (!e) return 0;
  const early = CROWN_EARLY * nearing(e);
  return early + (1 - early) * e.totality;
};
// The moon's own dark disc over the bite (0 to 1): the bite stays the sky's as long as there is day, its shade only
// creeping in with the crown (MOON_EARLY at the umbra's edge), and goes black with totality itself, as the sky does; so it
// is never a dark disc on a bright sky (the review and the critic, 23 Dec: it was all there 1½ minutes too soon).
export const MOON_EARLY = 0.4;
export const eclipseMoonOf = (e) => {
  if (!e) return 0;
  const early = MOON_EARLY * nearing(e) ** 1.5;
  return early + (1 - early) * e.totality;
};
export const eclipseScreensOf = (e) => (e ? Math.round((1 - (1 - ECLIPSE_SCREENS) * e.totality) * 50) / 50 : 1);

// --- The colours --------------------------------------------------------------------------------------------------
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (c) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
export const mixHex = (a, b, t) => { const [x, y] = [hexRgb(a), hexRgb(b)]; return rgbHex(x.map((v, i) => v + (y[i] - v) * clamp01(t))); };

// The eclipse's own colours (a scenery's eclipse.colours replaces any of them; drafts for Remy): the thinning
// light's gold (Remy's "Gold/Orange sky"), the sky going dark from the top (zenith, high), the bronze between, the
// ring of sunset all round the horizon, the shadow on the sea of clouds below, the far lit edge of it, the moon's
// disc in totality and the crown's pearl.
export const ECLIPSE_COLOURS = Object.freeze({
  gold: '#F4B860', goldHigh: '#6F78A8', zenith: '#070B22', high: '#141B44', bronze: '#5E3F57',
  ring: '#E9874A', shadow: '#10162E', farLit: '#E8A56A', moon: '#05070F', corona: '#F4F1E6', planet: '#FFF4DC',
});
export const ECLIPSE_COLOUR_KEYS = Object.freeze(Object.keys(ECLIPSE_COLOURS));
export const eclipseColours = (ec) => ({ ...ECLIPSE_COLOURS, ...(ec?.colours ?? {}) });

// The frame's colours under the eclipse (colors: the light's own, sky0 at the top to sky3 on the horizon, then the
// world's; e: eclipseAt's or followEclipse's): the sky warms towards gold as the crescent thins, then darkens from
// the top, the horizon keeping a sunset's glow (the ring: the edge of the shadow is far beyond it all round); every
// other colour (the land, the sea, the clouds…) takes the gold and then the dark. The sun's own colour is left.
export function eclipseFrameColours(colors, e, pal = ECLIPSE_COLOURS) {
  if (!e || (e.dim <= 0 && e.gold <= 0)) return colors;
  const out = { ...colors };
  const { gold, dim, totality } = e;
  const sky = {
    sky0: [pal.goldHigh, 0.25, pal.zenith, 1],
    sky1: [pal.goldHigh, 0.35, pal.high, 0.97],
    sky2: [pal.gold, 0.45, pal.bronze, 0.9],
    sky3: [pal.gold, 0.6, pal.ring, 0.75],
  };
  for (const [k, [warm, w, dark, most]] of Object.entries(sky)) {
    if (!out[k]) continue;
    // (The horizon goes to the ring in totality rather than to dark: its share is the totality's.)
    out[k] = mixHex(mixHex(out[k], warm, gold * w), dark, k === 'sky3' ? Math.max(dim * 0.45, totality) * most : dim * most);
  }
  for (const [k, v] of Object.entries(colors)) {
    if (k.startsWith('sky') || k === 'sun' || typeof v !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(v)) continue;
    out[k] = mixHex(mixHex(v, pal.gold, gold * 0.22), pal.shadow, dim * 0.8);
  }
  return out;
}

// --- The data checker ---------------------------------------------------------------------------------------------
const HEX = /^#[0-9A-F]{6}$/;
const num = (v) => typeof v === 'number' && Number.isFinite(v);
// The eclipse's data (a scenery's `eclipse`), as tools/make-eclipse.mjs writes it: ratio (the moon's radius over
// the sun's, about 1.04), clock ([[minutes, sep, angle], ...], the minutes going up), sunHeight ([[minutes,
// degrees], ...]), mid (the minute of the greatest eclipse), side (where the shadow comes from: 1 the right, -1
// the left), sky ([{ name, off: [degrees right of the sun, degrees above it], bright: 0 to 1 }]), colours (any of
// ECLIPSE_COLOURS); and, written by hand (the tool keeps it), bite ({ size, quick }: above, "The quick bite").
export function eclipseProblems(ec, at = 'eclipse') {
  const problems = [];
  if (!ec || typeof ec !== 'object' || Array.isArray(ec)) return [`${at} should be an object (node tools/make-eclipse.mjs writes it)`];
  if (!num(ec.ratio) || ec.ratio < 0.9 || ec.ratio > 1.1) problems.push(`${at}.ratio should be the moon's radius over the sun's, about 1.04`);
  const rows = (v, name, width, check) => {
    if (!Array.isArray(v) || v.length < 2) { problems.push(`${at}.${name} should be at least two points [minutes, ...]`); return; }
    v.forEach((p, i) => {
      if (!Array.isArray(p) || p.length !== width || !p.every(num)) problems.push(`${at}.${name}, point ${i + 1}: should be ${width} numbers`);
      else if (i && Array.isArray(v[i - 1]) && num(v[i - 1][0]) && p[0] <= v[i - 1][0]) problems.push(`${at}.${name}, point ${i + 1}: its minutes should come after the point before's`);
      else if (check) { const why = check(p); if (why) problems.push(`${at}.${name}, point ${i + 1}: ${why}`); }
    });
  };
  rows(ec.clock, 'clock', 3, ([, sep]) => (sep < 0 ? 'its distance between the discs should be 0 or more' : null));
  if (ec.sunHeight !== undefined) rows(ec.sunHeight, 'sunHeight', 2, ([, h]) => (h < -10 || h > 90 ? 'the sun\'s height should be -10 to 90 degrees' : null));
  if (!num(ec.mid)) problems.push(`${at}.mid should be the minute of the greatest eclipse`);
  if (ec.side !== undefined && ec.side !== 1 && ec.side !== -1) problems.push(`${at}.side should be 1 (the shadow comes from the right) or -1 (from the left)`);
  if (ec.sky !== undefined) {
    if (!Array.isArray(ec.sky)) problems.push(`${at}.sky should be a list of { name, off: [right, up], bright }`);
    else ec.sky.forEach((s, i) => {
      if (!s || typeof s.name !== 'string' || !Array.isArray(s.off) || s.off.length !== 2 || !s.off.every(num) || !num(s.bright) || s.bright < 0 || s.bright > 1) problems.push(`${at}.sky, ${i + 1}: should be { "name": ..., "off": [degrees right of the sun, degrees above it], "bright": 0 to 1 }`);
    });
  }
  if (ec.bite !== undefined) {
    const b = ec.bite;
    if (!b || typeof b !== 'object' || Array.isArray(b)) problems.push(`${at}.bite should be { "size": times the real-sun size, "quick": minutes each way }`);
    else {
      for (const k of Object.keys(b)) if (k !== 'size' && k !== 'quick') problems.push(`${at}.bite.${k}: not one of the bite's numbers (size, quick)`);
      if (b.size !== undefined && (!num(b.size) || b.size < 1 || b.size > 4)) problems.push(`${at}.bite.size should be 1 to 4, how many times bigger the sun is drawn`);
      if (b.quick !== undefined && (!num(b.quick) || b.quick <= BITE_CORE || b.quick > 60)) problems.push(`${at}.bite.quick should be minutes, over ${BITE_CORE} and up to 60`);
    }
  }
  if (ec.colours !== undefined && (!ec.colours || typeof ec.colours !== 'object' || Array.isArray(ec.colours))) problems.push(`${at}.colours should be an object of colours, like { "ring": "#E88A4A" }`);
  else if (ec.colours !== undefined) {
    for (const [k, v] of Object.entries(ec.colours)) {
      if (!ECLIPSE_COLOUR_KEYS.includes(k)) problems.push(`${at}.colours.${k}: not one of the eclipse's colours (${ECLIPSE_COLOUR_KEYS.join(', ')})`);
      else if (typeof v !== 'string' || !HEX.test(v)) problems.push(`${at}.colours.${k} should be '#RRGGBB'`);
    }
  }
  return problems;
}

// --- The art ------------------------------------------------------------------------------------------------------
// Built once (windscreen-art.js buildArt, a scenery with an eclipse), every piece hidden until it shows, in three
// places of the world:
//   eclipseSkyArt (just after the stars):   n.eclipseSky, the planets and bright stars, a group placed at the sun
//                                           (their places from it fixed);
//   eclipseSunArt (in the sun's group):     n.eclipseHalo, the sun's glow, one soft fall-off; n.eclipseSun, at the
//                                           sun: the crown, what is left of the sun's disc (a path), the moon's dark
//                                           disc by totality, and the bead;
//   eclipseBelowArt (last in the world):    n.eclipseShade, the shadow on the sea of clouds below, its soft edge
//                                           sliding across; n.eclipseRing, the far lit edge of it, a band of warm
//                                           light along the horizon all the way round.
export const SHADE_EDGE_PX = 900; // how wide the shadow's soft edge is drawn
export function eclipseSkyArt(make, n, parent, { sky = [], pxPerDeg = [8, 6], pal = ECLIPSE_COLOURS }) {
  n.eclipseSky = make('g', { display: 'none' }, parent);
  for (const s of sky) {
    const x = Math.round(s.off[0] * pxPerDeg[0] * 10) / 10;
    const y = Math.round(-s.off[1] * pxPerDeg[1] * 10) / 10;
    if (s.bright > 0.7) make('circle', { cx: x, cy: y, r: 6, fill: pal.planet, 'fill-opacity': 0.18 }, n.eclipseSky);
    make('circle', { cx: x, cy: y, r: (1.2 + 1.6 * s.bright).toFixed(1), fill: pal.planet }, n.eclipseSky);
  }
}
// The crown's reach, in the sun's radii: inside the window's top edge and clear of its pillar even with the sun drawn
// three times bigger (the picture critic, 22 Dec: the first one's rays reached both).
export const CROWN_REACH = 2.2;
const CROWN_BOX = 2.5; // (the box its clip is cut from, wider than its reach)
export function eclipseSunArt(make, n, sunGroup, { size, halo, defs, id, pal = ECLIPSE_COLOURS }) {
  // (The sun's glow, this flight's own: one soft fall-off to nothing, no ring's edge, and none of it where the moon is
  // on the sun. Its colour is the sun's of the moment, the gradient's `color`.)
  const glow = `${id}-glow`;
  n.eclipseGlowColour = make('radialGradient', { id: glow }, defs);
  const limb = size / halo;
  for (const [o, a] of [[0, 0.62], [limb, 0.4], [limb + (1 - limb) * 0.15, 0.27], [limb + (1 - limb) * 0.35, 0.15], [limb + (1 - limb) * 0.6, 0.06], [limb + (1 - limb) * 0.8, 0.018], [1, 0]]) make('stop', { offset: o.toFixed(3), 'stop-color': 'currentColor', 'stop-opacity': a }, n.eclipseGlowColour);
  n.eclipseHalo = make('path', { d: '', fill: `url(#${glow})`, 'fill-rule': 'evenodd' });
  n.eclipseHaloSize = halo;
  sunGroup.insertBefore(n.eclipseHalo, sunGroup.firstChild);
  n.eclipseSun = make('g', { display: 'none' }, sunGroup);
  // (The crown: a soft round glow of pearl light and three long soft ones across it, longest along the sun's equator
  // as at a quiet sun. Each fades to nothing within CROWN_REACH: no ray ends in a point, nothing in it has an edge.)
  const [crown, plume] = [`${id}-crown`, `${id}-plume`];
  const rg = make('radialGradient', { id: crown }, defs);
  for (const [r, a] of [[0, 0.95], [1, 0.95], [1.08, 0.7], [1.2, 0.4], [1.4, 0.16], [1.65, 0.05], [1.9, 0]]) make('stop', { offset: (r / 1.9).toFixed(3), 'stop-color': pal.corona, 'stop-opacity': a }, rg);
  const pg = make('radialGradient', { id: plume }, defs);
  for (const [o, a] of [[0, 0.5], [0.45, 0.42], [0.65, 0.22], [0.85, 0.06], [1, 0]]) make('stop', { offset: o, 'stop-color': pal.corona, 'stop-opacity': a }, pg);
  const cut = `${id}-crown-cut`;
  n.eclipseCrownCut = make('path', { d: '', 'clip-rule': 'evenodd' }, make('clipPath', { id: cut }, defs));
  n.eclipseCrown = make('g', { opacity: 0, 'clip-path': `url(#${cut})` }, n.eclipseSun);
  for (const [turn, long, wide] of [[18, CROWN_REACH, 1.15], [62, 1.75, 1.05], [-28, 1.85, 1.05]]) make('ellipse', { rx: (size * long).toFixed(1), ry: (size * wide).toFixed(1), transform: `rotate(${turn})`, fill: `url(#${plume})` }, n.eclipseCrown);
  make('circle', { r: (size * 1.9).toFixed(1), fill: `url(#${crown})` }, n.eclipseCrown);
  // (What is left of the sun, the crescent itself: where the moon is, nothing is drawn, no glow either, so the bite is
  // a missing piece with the very sky behind it, never a disc of its own colour.)
  n.eclipseDisc = make('path', { d: '', fill: '#FFF6E0', 'fill-rule': 'evenodd' }, n.eclipseSun);
  // (The moon's own dark disc, black only in totality: eclipseMoonOf.)
  n.eclipseMoon = make('circle', { r: size * 1.04, fill: pal.moon, opacity: 0 }, n.eclipseSun);
  // (The bead: a small hot point on the moon's edge, its warm glow spilling over the edge, soft all the way out.)
  const bead = `${id}-bead`;
  const bg = make('radialGradient', { id: bead }, defs);
  for (const [o, col, a] of [[0, '#FFFFFF', 1], [0.24, '#FFFFFF', 1], [0.36, '#FFF6E0', 0.7], [0.6, '#FFF6E0', 0.22], [1, '#FFF6E0', 0]]) make('stop', { offset: o, 'stop-color': col, 'stop-opacity': a }, bg);
  n.eclipseBead = make('circle', { r: (size * 0.7).toFixed(1), fill: `url(#${bead})`, opacity: 0 }, n.eclipseSun);
  n.eclipseSize = size;
}
// The sun's disc (radius size, its middle at 0 0) cut by the moon's edge, as two paths: `lit`, what is left of the sun
// (its edge away from the moon, then the moon's edge back), and `bite`, the piece the moon has taken. dir: the way the
// moon lies (its middle at -sin, -cos of it, as drawn).
export function crescentPath(sep, ratio, dir, size) {
  const p = (v) => (v * size).toFixed(2);
  const ring = (x, y, r) => `M${p(x - r)} ${p(y)}A${p(r)} ${p(r)} 0 1 1 ${p(x + r)} ${p(y)}A${p(r)} ${p(r)} 0 1 1 ${p(x - r)} ${p(y)}Z`;
  const whole = ring(0, 0, 1);
  if (sep >= 1 + ratio) return { lit: whole, bite: '' };
  if (sep <= ratio - 1) return { lit: '', bite: whole };
  const [ux, uy] = [-Math.sin(dir), -Math.cos(dir)];
  if (sep <= 1 - ratio) { const moon = ring(ux * sep, uy * sep, ratio); return { lit: whole + moon, bite: moon }; } // (a small moon wholly on the sun: a ring of light)
  const along = (sep * sep + 1 - ratio * ratio) / (2 * sep); // where the two edges cross, towards the moon
  const across = Math.sqrt(Math.max(0, 1 - along * along));
  const [ax, ay] = [ux * along - uy * across, uy * along + ux * across];
  const [bx, by] = [ux * along + uy * across, uy * along - ux * across];
  const moonEdge = `${p(bx)} ${p(by)}A${p(ratio)} ${p(ratio)} 0 ${along > sep ? 1 : 0} 0 ${p(ax)} ${p(ay)}`;
  return {
    lit: `M${p(ax)} ${p(ay)}A${p(1)} ${p(1)} 0 ${along > 0 ? 1 : 0} 1 ${moonEdge}Z`,
    bite: `M${p(ax)} ${p(ay)}A${p(1)} ${p(1)} 0 ${along > 0 ? 0 : 1} 0 ${moonEdge}Z`,
  };
}
export function eclipseBelowArt(make, n, world, { horizon, defs, id, pal = ECLIPSE_COLOURS }) {
  // (The shade's gradient: dark left of the edge, clear right of it; drawn mirrored for a dark side on the right.)
  const shade = `${id}-shade`;
  const lg = make('linearGradient', { id: shade, gradientUnits: 'userSpaceOnUse', x1: -SHADE_EDGE_PX / 2, y1: 0, x2: SHADE_EDGE_PX / 2, y2: 0 }, defs);
  make('stop', { offset: 0, 'stop-color': pal.shadow, 'stop-opacity': 1 }, lg);
  make('stop', { offset: 1, 'stop-color': pal.shadow, 'stop-opacity': 0 }, lg);
  n.eclipseShade = make('rect', { x: -6000, y: horizon, width: 12000, height: 2400, fill: `url(#${shade})`, display: 'none', opacity: 0 }, world);
  const ring = `${id}-ring`;
  const vg = make('linearGradient', { id: ring, gradientUnits: 'userSpaceOnUse', x1: 0, y1: horizon - 70, x2: 0, y2: horizon + 40 }, defs);
  for (const [o, a] of [[0, 0], [0.55, 0.5], [0.66, 0.85], [0.76, 0.22], [1, 0]]) make('stop', { offset: o, 'stop-color': pal.farLit, 'stop-opacity': a }, vg);
  n.eclipseRing = make('rect', { x: -1500, y: horizon - 70, width: 4600, height: 110, fill: `url(#${ring})`, display: 'none', opacity: 0 }, world);
}

// Where the shadow's soft edge is drawn (px across the picture) and which side of it is dark (1: the right), from
// the eclipse: before totality the shadow comes in from the side it comes from (side: 1 the right, -1 the left)
// and covers all by totality; after it, its trailing edge crosses the same way and the light comes back behind it.
export function shadeEdge(e, side = 1, cx = 800, reach = 1500) {
  const into = e.totality > 0.999 ? 1 : smooth((e.dim - PARTIAL_DIM * 0.4) / (1 - PARTIAL_DIM * 0.4));
  if (!e.after) return { x: cx + side * reach * (1 - 2 * into), darkSide: side };
  return { x: cx + side * reach * (2 * into - 1), darkSide: -side };
}

// The drawing, each frame (windscreen.js): p.eclipse (followEclipse's), p.sunShift and p.sunElevation (the sun's
// place), c (the frame's colours, already eclipsed), the windscreen's helpers; sunX: where the sun's group draws
// the sun before its shift; drop: how far below the eye's level
// the sea of clouds' edge is drawn, px (windscreen.js belowDrop), where the shadow and the lit ring lie.
export function drawEclipse(n, p, c, { set, show, R, cx, horizon, sunX, drop = 0 }) {
  if (!n.eclipseSun) return;
  const e = p.eclipse;
  const sunY = horizon - (p.sunElevation ?? 0);
  const dir = ((e?.angle ?? 0) * Math.PI) / 180;
  const size = n.eclipseSize;
  // (The glow comes from what is left of the sun: its middle goes with the crescent's, half way from the sun's far edge
  // to the moon's.)
  const off = e ? size * Math.max(-1, Math.min(0, (e.sep - e.ratio - 1) / 2)) : 0;
  const cut = crescentPath(e?.sep ?? 9, e?.ratio ?? 1, dir, size);
  set(n.eclipseGlowColour, 'color', c.sun ?? '#FFF6E0');
  const [gx, gy, gr] = [-Math.sin(dir) * off, -Math.cos(dir) * off, n.eclipseHaloSize];
  set(n.eclipseHalo, 'd', `M${R(gx - gr)} ${R(gy)}a${gr} ${gr} 0 1 1 ${2 * gr} 0a${gr} ${gr} 0 1 1 ${-2 * gr} 0Z${cut.bite}`);
  set(n.eclipseHalo, 'transform', `translate(${sunX} ${R(sunY)})`);
  set(n.eclipseHalo, 'opacity', eclipseGlow(e));
  if (show(n.eclipseSun, e && e.cover > 0 ? 1 : 0)) {
    set(n.eclipseSun, 'transform', `translate(${sunX} ${R(sunY)})`);
    // (The moon's angle is from the sun's top round towards the left: up is -y, left is -x.)
    const dx = -Math.sin(dir) * e.sep * size;
    const dy = -Math.cos(dir) * e.sep * size;
    set(n.eclipseDisc, 'd', cut.lit);
    // (What is left of the sun still dazzles: whiter than the evening sun's own colour, as more of it is covered;
    // its own colour again by the last contact, where the sun's own disc takes over.)
    set(n.eclipseDisc, 'fill', mixHex(c.sun ?? '#FFF6E0', '#FFFFFF', 0.55 * smooth(e.cover / 0.3)));
    // (Gone in totality, so no rim of it shows round the moon's edge.)
    set(n.eclipseDisc, 'opacity', Math.round((1 - e.totality) * 1000) / 1000);
    const crown = eclipseCrownOf(e);
    set(n.eclipseCrown, 'opacity', Math.round(crown * 1000) / 1000);
    // (The crown only round the moon, never through it, so its light never pales the bite.)
    const mr = R(size * e.ratio);
    set(n.eclipseCrownCut, 'd', `M${-CROWN_BOX * size} ${-CROWN_BOX * size}h${2 * CROWN_BOX * size}v${2 * CROWN_BOX * size}h${-2 * CROWN_BOX * size}ZM${R(dx - mr)} ${R(dy)}a${mr} ${mr} 0 1 0 ${R(2 * mr)} 0a${mr} ${mr} 0 1 0 ${R(-2 * mr)} 0Z`);
    set(n.eclipseMoon, 'cx', R(dx));
    set(n.eclipseMoon, 'cy', R(dy));
    set(n.eclipseMoon, 'r', mr);
    set(n.eclipseMoon, 'opacity', Math.round(eclipseMoonOf(e) * 1000) / 1000);
    set(n.eclipseBead, 'opacity', Math.round(e.bead * 1000) / 1000);
    // (The bead: on the moon's edge away from its centre, where the last of the sun is.)
    const br = size * e.ratio;
    set(n.eclipseBead, 'transform', `translate(${R(dx + Math.sin(dir) * br)} ${R(dy + Math.cos(dir) * br)})`);
  }
  // The planets and bright stars: as the day goes (Venus first), at their places from the sun.
  const skyShown = e ? smooth((e.dim - 0.35) / 0.55) : 0;
  if (show(n.eclipseSky, skyShown > 0.004 ? 1 : 0)) {
    set(n.eclipseSky, 'transform', `translate(${R(sunX + (p.sunShift ?? 0))} ${R(sunY)})`);
    set(n.eclipseSky, 'opacity', Math.round(skyShown * 1000) / 1000);
  }
  // The shadow on the sea of clouds below: its edge in from one side, then all of it, then away.
  const dark = e ? e.dim * 0.55 : 0;
  if (show(n.eclipseShade, dark > 0.004 ? 1 : 0)) {
    const { x, darkSide } = shadeEdge(e, p.eclipseSide ?? 1, cx);
    // (The gradient is dark on its left: mirrored when the dark side is the right.)
    set(n.eclipseShade, 'transform', `translate(${R(x)} ${R(drop)}) scale(${-darkSide} 1)`);
    set(n.eclipseShade, 'opacity', Math.round(dark * 1000) / 1000);
  }
  // The far lit edge of the shadow all round: the sea of clouds beyond it in the evening light.
  const ring = e ? smooth((e.dim - 0.3) / 0.6) * 0.9 : 0;
  if (show(n.eclipseRing, ring > 0.004 ? 1 : 0)) {
    set(n.eclipseRing, 'transform', `translate(0 ${R(drop)})`);
    set(n.eclipseRing, 'opacity', Math.round(ring * 1000) / 1000);
  }
}
