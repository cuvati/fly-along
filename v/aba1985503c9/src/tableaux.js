// The tableaux (docs/tableaux.md): the third layer of Cockpit's scenery, after the families and the
// everyday scenery. A tableau is a composed moment worth looking up from your work for, made mostly
// from the families' pieces plus at most one new drawing of its own. It arrives unannounced, by
// chance, where the light and the family fit, and it must never pull the eye of someone working:
// Remy's standing rule, "keep everything subtle, not too much... it's also a good way to keep smooth
// performance" (13 Nov). A tableau may be big; it stays cheap to draw.
//
// This module is the engine side of the first two (docs/archive/2026-11-14-epic-clouds-build-plan.md): the
// sums (pure, by the systems' clock and the flight's own seed, so no two flights are alike and
// nothing runs on a fixed timer), the art built once, and the drawing, which writes only while a
// tableau shows. Every strength, size, colour, bearing, how long and how often is engine data
// (scene1/tableaux.json; a family or a flight's scenery file may override any of it with its own
// `tableaux`, and `on: false` switches one off).
//
// - anvil: the tall cloud over the sea. One huge storm cloud standing to one side, much taller than
//   anything else, its flat anvil top spreading sideways with thin wisps of ice above, and a small
//   cap of soft rainbow colours (cloud iridescence) sitting on its crown. By day, in the cruise.
// - storm: the night storm over a city. A thunderhead towering over a thin ribbon of city lights,
//   its light in two openings inside it, thin forked bolts. At night, from the cruise down through
//   the approach. **Flash safety is not negotiable:** the bolts are thin lines that fade within about a
//   second and the glow is a small patch of the sky, never a flash across the screen. Held to the
//   everyday sky's FLASH_SAFE limits by the data checker and by the sums themselves.
// - fighters: two jets that overtake us, roll round each other and peel off to the left. The first that
//   moves: a scene of its own length, played once by the cruise's clock. Here is only when it plays
//   (fightersShown); its flying, its shapes and its drawing are src/fighters.js. By day, in the cruise.
//
// It imports only the phases, the everyday sky's seeded helpers and flash limits (src/sky-details.js), so
// there is one set of flash limits in the game, not two, and the fighters (a leaf of its own).

import { PHASES } from './phases.js';
import { FLASH_SAFE, hash, lastEvent, pulseLevel } from './sky-details.js';
import { FIGHTERS_SECONDS, FIGHTERS_SEEN, fightersArt, drawFighters } from './fighters.js';

export const TABLEAUX = Object.freeze(['anvil', 'storm', 'fighters']);
// What each tableau must keep off the nose, in its own design units, [leftmost, rightmost]: the
// data checker refuses an `off` that would put it across the middle of the picture at the biggest
// the tableau ever grows, because a storm or a towering cloud is something a crew gives a wide
// berth. For the tall cloud that is its tower (its anvil's shelf reaches far beyond it, which is
// the point of it). For the storm it is its **lit heart**, the part the bolts fall out of: the
// formation itself is most of the sky at the size Remy chose, and asking it to stand entirely
// outside the window would throw away his picture, which has the cell ahead and to one side —
// exactly where it is when you are being vectored round it on the way down.
export const MASS = Object.freeze({ anvil: Object.freeze([-187, 187]), storm: Object.freeze([-34, 116]) });
// The levels written for a tableau are rounded to this (a write only when a step is crossed), as the
// everyday sky's are: the fades and the storm's glow move in small steps, never every frame by a hair.
export const LEVEL_STEP = 0.02;
// How many tones the storm is painted from (its `colours.tones` ramp), darkest first.
export const STORM_TONES = 11;
// The seeds' salts, apart from the everyday sky's (1 to 51 there): one block of SALT_BLOCK per
// tableau, so a tableau may take as many salts as it needs from its own block without ever sharing
// an event stream with another (a tableau added at 91 is the next free block).
export const SALT_BLOCK = 10;
const SALT = Object.freeze({ anvil: 61, storm: 71, fighters: 81 });

const clamp01 = (x) => Math.min(1, Math.max(0, Number(x) || 0));
// How wide the storm's night gate is, in daylight: narrow, because it is a gate and not a dimmer.
// Every family's settled night set must come out at a full 1 and every blue hour at 0. A storm left
// at 0.93 by its own gate is see-through for the whole of the seven minutes it shows, and a
// half-see-through storm cloud reads as a stain on the sky rather than a thing in front of it —
// which was the first thing Remy said about the very first build. With `night` 0.09 this puts the
// islands' moonlit set (daylight 0.04) and every night set at 1, and both blue hours at 0.
const NIGHT_BAND = 0.04;
// The tall cloud's own daylight gate, and narrow for exactly the same reason. It used to be 0.12,
// and that put the islands' sunset (daylight 0.45, just above the cloud's own 0.4) at a little over
// a third: the sky's bands and the sea's horizon ran straight through the cloud for the whole seven
// minutes it showed, and a blind picture critic said so — "coloured gauze rather than something
// solid". A gate, not a dimmer: the cloud is either standing there or it is not.
const DAY_BAND = 0.04;
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const step = (v) => Math.round(v / LEVEL_STEP) * LEVEL_STEP;
const R1 = (v) => Math.round(v * 10) / 10;

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// One level deeper than a spread: a group inside a tableau (glow, bolt, cap, colours) keeps the
// values the override leaves out, instead of being replaced whole. So `{ storm: { glow: { peak: 0.2 } } }`
// changes the peak and keeps the rest; without this the sums would meet a glow with no `every` and
// throw mid-cruise, and the game must never crash (Remy's rule).
function mergeOne(into, over) {
  const out = { ...into };
  for (const [k, v] of Object.entries(over ?? {})) out[k] = isPlain(v) && isPlain(into?.[k]) ? { ...into[k], ...v } : v;
  return out;
}
// The tableaux as a scenery uses them: the shared file's, then the family's, then the flight's own,
// tableau by tableau. One switched off (on: false), or missing from the shared file, is null.
export function resolveTableaux(shared, family = null, flight = null) {
  const out = {};
  for (const k of TABLEAUX) {
    const t = mergeOne(mergeOne(shared?.[k] ?? {}, family?.[k]), flight?.[k]);
    out[k] = shared?.[k] && t.on !== false ? Object.freeze(t) : null;
  }
  return Object.freeze(out);
}

// The developer switch (scene1/?tableau=anvil): that one forced on, on every flight, already fully
// faded in and for as long as the flight lasts, so Remy and the desk can look at it without waiting
// for the chance — and so a chapter started in the middle of the flight, where the cruise's own
// clock is still at zero, shows it at once rather than 30 s later. The others are left as they are.
// An unknown name changes nothing.
export function forceTableau(resolved, name) {
  if (!name || !TABLEAUX.includes(name) || !resolved?.[name]) return resolved;
  const began = -2 * Math.max(1, resolved[name].fade);
  // Forced on, the showing lasts the whole flight — which would leave the storm's arc (stormActivity)
  // stuck near its floor for ever, so the preview would never show it awake. `cycle` runs the arc
  // round again every `seconds`, so the switch shows a whole life of the storm every few minutes.
  return Object.freeze({ ...resolved, [name]: Object.freeze({ ...resolved[name], flights: 1, at: [began, began], seconds: 36000, cycle: resolved[name].seconds }) });
}

// --- When a tableau shows -------------------------------------------------------------------------
// How much of it shows (0 to 1) at cruiseT (s of cruise): on a share of flights (the flight's own
// seed), once, starting somewhere in `at`, for `seconds`, fading in and out over `fade` s. ok: how
// much the moment allows it (the light, the sky clear, the deck below).
export function tableauAmount(cfg, seed, salt, cruiseT, ok) {
  if (!cfg || hash(seed, salt, 0) >= cfg.flights) return 0;
  const start = cfg.at[0] + (cfg.at[1] - cfg.at[0]) * hash(seed, salt, 1);
  const d = (Number(cruiseT) || 0) - start;
  const f = Math.max(1, cfg.fade);
  return step(smooth(d / f) * (1 - smooth((d - cfg.seconds + f) / f)) * clamp01(ok));
}
// Where it stands and how big, the flight's own: `side` left or right of the nose, `x` px from the
// middle of the picture (within the tableau's `off` range, so it is always to one side, never
// ahead on our track), and `scale`, between the tableau's `size` range, growing by `grow` of itself
// across the showing (u: 0 at the start, 1 at the end) as we close on it.
export function tableauPlace(cfg, seed, salt, u = 0) {
  if (!cfg) return null;
  const side = hash(seed, salt, 2) < 0.5 ? -1 : 1;
  const [lo, hi] = cfg.off;
  const [sLo, sHi] = cfg.size;
  const grow = 1 + (cfg.grow ?? 0) * clamp01(u);
  return { side, x: side * (lo + (hi - lo) * hash(seed, salt, 3)), scale: (sLo + (sHi - sLo) * hash(seed, salt, 4)) * grow };
}
// How far through the showing we are (0 to 1), for the growing above.
export function tableauThrough(cfg, seed, salt, cruiseT) {
  if (!cfg) return 0;
  const start = cfg.at[0] + (cfg.at[1] - cfg.at[0]) * hash(seed, salt, 1);
  return clamp01(((Number(cruiseT) || 0) - start) / Math.max(1, cfg.seconds));
}

// --- The tall cloud over the sea -----------------------------------------------------------------
// Everything the frame needs, or null: how much shows, where it stands, how big, and whether this
// flight's cloud wears its rainbow cap (a share of them: cap.chance).
export function anvilShown(cfg, seed, cruiseT, ok) {
  const amount = tableauAmount(cfg, seed, SALT.anvil, cruiseT, ok);
  if (amount <= 0) return null;
  const place = tableauPlace(cfg, seed, SALT.anvil, tableauThrough(cfg, seed, SALT.anvil, cruiseT));
  const cap = cfg.cap && cfg.cap.on !== false && hash(seed, SALT.anvil, 5) < cfg.cap.chance ? cfg.cap.opacity : 0;
  return { amount, ...place, cap };
}

// --- The near lightning storm ---------------------------------------------------------------------
// The storm's own flash limits, never looser than the everyday sky's (src/sky-details.js FLASH_SAFE):
// whatever a look's data says, the sums clamp to these. STORM_MIN_EVERY also keeps whole bursts
// apart, so the sky is never a stutter of light: at most one burst of up to three pulses every
// STORM_MIN_EVERY seconds.
//
// **On how often, and why this floor is 8 and not higher.** The limits that exist for people
// sensitive to flashing light are about *rate* and *area*: three or more flashes a second, over
// more than about a quarter of what the eye takes in. The storm's openings cover a few percent of
// the glass and the data ships at one event every 10 to 20 seconds — between thirty and sixty times
// slower than the rate those limits are drawn at, and a fraction of the area. A floor of 15 s was
// here before and it was mine, for calm rather than for safety: Remy has now made that call himself
// (16 Nov, "every 10-20 seconds", the liveliest of three he was offered), and `glow.every` is his
// number to turn. The safety floor stays where it was.
export const STORM_MIN_EVERY = 8;
// An event may carry up to this many pulses, and no two of them may start closer than
// STORM_MIN_PULSE_GAP apart. Four pulses therefore span at least 1.8 s, which puts at most two of
// them inside any one second — stricter than the three a second the flashing-light standards draw
// the line at, and stricter than FLASH_SAFE's own three at 0.45 s.
export const STORM_MAX_PULSES = 4;
export const STORM_MIN_PULSE_GAP = 0.6;
// The bolt's own limits: a thin line, gone within BOLT_MAX_SECONDS, never brighter than BOLT_MAX.
export const BOLT_MAX = 0.9;
export const BOLT_MAX_SECONDS = 1.1;
// The glow inside the cloud at t (s of the systems' clock), 0 to the capped peak, in steps; and the
// bolt that goes with this burst: which of the art's forks, and how bright it is (it fades out on
// its own within about a second, whatever the glow does). null when nothing is happening.
// How awake the storm is, 0 to 1, where `u` is how far through its showing we are. It arrives quiet
// and dark, grows more active over its life and eases off before it goes (Remy, 18 Nov: "maybe it
// should be dark first, and then the more it become active the more it is lighter at the center" —
// the same arc he asked for with the fireworks). At its peak it reaches 1 and no further: the peak
// is today's peak, and every limit above is measured there.
export function stormActivity(cfg, u) {
  const a = cfg?.arc;
  if (!a) return 1;
  const x = clamp01(u);
  const up = smooth(x / Math.max(0.01, a.rise ?? 0.3));
  const down = 1 - smooth((x - (1 - (a.fall ?? 0.25))) / Math.max(0.01, a.fall ?? 0.25));
  return clamp01((a.floor ?? 0.35) + (1 - (a.floor ?? 0.35)) * Math.min(up, down));
}

// `through`: how far through its showing the storm is, for the arc. Left out, there is no arc at
// all — which is what a tool or a test wants when it is looking at the storm at its liveliest.
export function stormFlash(cfg, seed, t, through = null) {
  if (!cfg) return null;
  const g = cfg.glow;
  // (Within the flash-safe limits whatever the data says: a look's own values are not always checked.)
  const rise = Math.max(FLASH_SAFE.rise, g.rise);
  const fall = Math.max(FLASH_SAFE.fall, g.fall);
  const every = [Math.max(STORM_MIN_EVERY, g.every[0]), Math.max(STORM_MIN_EVERY, g.every[1])];
  // (The bursts take SALT.storm + 4, not SALT.storm itself: that one is already spent on whether
  // this flight gets the storm and on where and how big it stands, hash k 0 to 4. Sharing it made
  // the rhythm a function of the placement — every flight that got the storm drew its first gap
  // from the bottom half of `every`, and the side it stood on decided the gaps after that.)
  const ev = lastEvent(seed, SALT.storm + 4, t, every, g.chance);
  if (!ev) return null;
  // The arc, read where this event began rather than where we are now, so an event never changes
  // its mind half way through: early and late in the showing fewer of them fire, and the ones that
  // do are dimmer. `cfg.seconds` is how long the whole showing lasts.
  const active = through == null ? 1 : stormActivity(cfg, clamp01(through - ev.since / Math.max(1, cfg.seconds)));
  if (hash(seed, SALT.storm + 5, ev.k) > active) return null;
  // Real lightning flickers, and Remy asked for it (18 Nov: "usually it flashes multiple times once
  // it happens. Make it visually cinematic"). So an event is two to four pulses of UNEQUAL strength
  // and UNEQUAL spacing, the strongest usually the last or the one before it, never the first.
  //
  // The pattern that is dangerous for a photosensitive player is a fast, regular, high-contrast
  // stutter; the safe one is few, dim and irregular. What binds is flashes per SECOND, not pulses
  // per burst — which is what FLASH_SAFE.pulses is really for ("three pulses always span more than
  // a second", its own comment). STORM_MIN_PULSE_GAP keeps every gap at 0.6 s or more, so four
  // pulses span at least 1.8 s and **at most two of them ever fall inside the same second**:
  // stricter than the three a second the standards draw the line at, and stricter than the everyday
  // sky's own three-at-0.45 s. A test walks a long run and checks it.
  const pulses = Math.max(1, Math.min(STORM_MAX_PULSES, Math.round(g.pulses)));
  const n = pulses <= 1 ? 1 : 2 + Math.floor(hash(seed, SALT.storm + 1, ev.k) * (pulses - 1));
  const gapBase = Math.max(FLASH_SAFE.gap, g.gap);
  // The strongest is the last, or now and then the one before: a late strong one reads best, and a
  // burst that starts at full and dies away reads as one flash rather than a flicker.
  const strong = n - 1 - (n > 2 && hash(seed, SALT.storm + 7, ev.k) < 0.35 ? 1 : 0);
  let level = 0;
  let at = 0;
  for (let i = 0; i < n; i++) {
    const amp = i === strong ? 1 : 0.4 + 0.35 * hash(seed, SALT.storm + 6, ev.k * 8 + i);
    level = Math.max(level, amp * pulseLevel(ev.since - at, rise, fall));
    at += Math.max(STORM_MIN_PULSE_GAP, gapBase * (0.9 + 0.6 * hash(seed, SALT.storm + 8, ev.k * 8 + i)));
  }
  // How far the openings are up, 0 at the ember and 1 at the light Remy approved. This is a crossfade
  // between two drawings he has both seen and judged, not a brightness laid over the sky, so it is
  // not held to FLASH_SAFE.peak — what holds it is the area it covers (a few percent of the glass,
  // tested), the rise and the fade, and one event at a time. See the note by STORM_MIN_EVERY.
  const open = step(level * active);
  // (The cap after the rounding too: LEVEL_STEP does not divide FLASH_SAFE.peak, so step(0.45) is 0.46.)
  const glow = Math.min(FLASH_SAFE.peak, step(Math.min(FLASH_SAFE.peak, g.peak) * level * active));
  // The bolt: one of the art's forks, down from the cloud's base, fading out within a second of the
  // burst starting. Not on every burst (bolt.chance): most are the cloud lighting up from inside.
  const b = cfg.bolt;
  const seconds = Math.min(BOLT_MAX_SECONDS, b.seconds);
  const lit = hash(seed, SALT.storm + 2, ev.k) < b.chance && ev.since >= 0 && ev.since < seconds;
  // It comes up over FLASH_SAFE.rise like the glow and then fades: a bolt that stepped from nothing
  // to full in one frame is the hard onset those limits exist to smooth away, however thin it is.
  const up = Math.min(1, ev.since / Math.max(FLASH_SAFE.rise, 0.01));
  const bolt = lit ? { fork: Math.floor(hash(seed, SALT.storm + 3, ev.k) * BOLT_FORKS), opacity: step(Math.min(BOLT_MAX, b.opacity) * up * (1 - ev.since / seconds) ** 1.6) } : null;
  if (open <= 0 && glow <= 0 && !bolt) return null;
  return { open, glow, bolt };
}
// Everything the frame needs for the storm, or null.
export function stormShown(cfg, seed, t, cruiseT, ok) {
  const amount = tableauAmount(cfg, seed, SALT.storm, cruiseT, ok);
  if (amount <= 0) return null;
  const place = tableauPlace(cfg, seed, SALT.storm, tableauThrough(cfg, seed, SALT.storm, cruiseT));
  // How far through its life it is, for the arc. Under the developer switch that life runs round
  // again every `cycle` seconds, so the preview shows the storm waking and easing off repeatedly.
  const through = cfg.cycle ? ((Number(cruiseT) || 0) % cfg.cycle) / cfg.cycle : tableauThrough(cfg, seed, SALT.storm, cruiseT);
  return { amount, ...place, ...(stormFlash(cfg, seed, t, through) ?? { open: 0, glow: 0, bolt: null }) };
}

// --- The two fighters -----------------------------------------------------------------------------
// The scene's own time (s, 0 at its start) and how much of it shows, or null while nothing of it can be
// on a glass (its empty first and last seconds): so nothing is worked out, drawn or noted as seen then.
// It stands at no bearing and does not pan with our turns, as the others do: they fly with us, so their
// places are round our own nose (and roll and pitch with the world outside, as everything there does).
// Under the developer switch (cycle) it plays again as soon as it is over.
export function fightersShown(cfg, seed, cruiseT, ok) {
  const amount = tableauAmount(cfg, seed, SALT.fighters, cruiseT, ok);
  if (amount <= 0) return null;
  const now = Number(cruiseT) || 0;
  const t = cfg.cycle ? now % cfg.cycle : now - (cfg.at[0] + (cfg.at[1] - cfg.at[0]) * hash(seed, SALT.fighters, 1));
  return t < FIGHTERS_SEEN[0] || t > FIGHTERS_SEEN[1] ? null : { amount, t };
}

// --- The frame's settings -----------------------------------------------------------------------
// What the drawing needs this frame, or null: both tableaux worked out from the picture as drawn.
// The windscreen hands in what it alone knows (src/windscreen.js skyDetailsFor): the phase and the
// clocks, how clear the sky is (1 outside a cloud, 0 inside), the daylight (both tableaux' gates),
// the tableau layer's pan in px already wrapped to the turn, how far the deck below pushes the
// horizon down, how much of a floor (a sea of clouds, the ocean) lies below us, and the picture's
// middle and horizon in its own px.
export function tableauxParams(t, seed, { ch, t: now = 0, cruiseT = 0, cruiseEndT = null, airborne = false, clear = 1, day = 0, shift = 0, drop = 0, floor = 0, cx = 800, horizon = 300 }) {
  if (!t || !airborne) return null;
  const out = {};
  if (t.anvil && t.anvil.phases.includes(ch)) {
    // A daytime cloud: it needs the light (a gate, not a dimmer: a half-see-through cloud would
    // look wrong), and nothing of the sky shows inside a cloud.
    const a = anvilShown(t.anvil, seed, cruiseT, clear * smooth((day - t.anvil.daylight) / DAY_BAND));
    if (a) out.anvil = { ...a, at: cx + a.x + shift, y: horizon + drop, fit: t.anvil.fit ?? null };
  }
  if (t.storm && t.storm.phases.includes(ch)) {
    // A night storm: it shows where the daylight is below `night`, and the sky is clear. (Not by the
    // starlight, which was the first measure and the wrong one here: over a city the stars are dim
    // by design — the skylines family's night sky has them at 0.4 — and this storm's home is a city
    // at night. Both tableaux are multiplied by `clear` once outside their gate, so they fade into a
    // cloud alike. The gate is sharp on purpose: a half-see-through storm cloud would look wrong.)
    const st = stormShown(t.storm, seed, now, cruiseT, clear * smooth((t.storm.night - day) / NIGHT_BAND));
    if (st) {
      const at = cx + st.x + shift;
      // The city ribbon below it is the scale ruler, so it belongs over ground, not over a sea of
      // clouds: `floor` (how much of a deck or an ocean lies below us) takes it away. The storm
      // keeps its own picture without it — the same cell seen from above the weather.
      // It also goes with the storm when a turn carries the storm out of the window. The tableau
      // layer is one copy, not three, so its pan jumps when it wraps at half a turn; the storm's
      // own shapes are far off the glass by then, but the ribbon is 1500 units wide and would not
      // be, and would hop across the picture. CITY_REACH fades it out well before that.
      const away = smooth((Math.abs(at - cx) - CITY_REACH[0]) / (CITY_REACH[1] - CITY_REACH[0]));
      const city = t.storm.city?.on === false ? 0
        : step(clamp01(t.storm.city?.opacity ?? 1) * (1 - clamp01(floor)) * (1 - away));
      out.storm = { ...st, at, y: horizon + drop, city, colours: t.storm.colours, fit: t.storm.fit ?? null };
    }
  }
  if (t.fighters) {
    // Dark shapes against a bright sky: they need the light (a gate, not a dimmer), and a clear view. (As the
    // passing airliner does: one flying when the cruise ends finishes, by the cruise's own seconds, which go on
    // into the descent; no new one starts, and a skip along the route, cruiseEndT null, leaves it behind.)
    const f = fightersShown(t.fighters, seed, cruiseT, clear * smooth((day - t.fighters.daylight) / DAY_BAND));
    const began = f && t.fighters.phases.includes(ch) ? true : f && cruiseEndT !== null && cruiseT - f.t <= cruiseEndT;
    if (began) out.fighters = { ...f, horizon: horizon + drop, colours: t.fighters.colours };
  }
  return Object.keys(out).length ? out : null;
}
// How much of the tableau layer shows (0 to 1): the windscreen keeps its pan sliding with our turns
// while anything of it is on screen, as it does for the stars and the aurora.
export const tableauxVisible = (s) => Math.max(s?.anvil?.amount ?? 0, s?.storm?.amount ?? 0, s?.fighters?.amount ?? 0);

// --- The art, built once ----------------------------------------------------------------------------
// The two clouds are drawn at a fixed design size in a group of their own and placed, scaled and
// mirrored by one transform a frame; nothing of their outlines is ever rewritten. (The fighters turn in
// the air, so theirs are, as seldom as can be: src/fighters.js.)

// --- The tall cloud over the sea ---------------------------------------------------------------------
// The picture is round three's **sketch 5, "the tower, repaired"** (docs/archive/2026-11-18-cloud-sketches-3/
// tall-cloud-5.png on claude/distracted-stonebraker-cc3e55; the write-up of it is
// docs/archive/2026-11-19-tall-cloud/README.md). Round one drew about fifteen billows all the same size,
// each with a highlight of its own, and Remy called it "a bunch of ice cream balls"; round two
// flattened the whole thing in the name of realism and both reviewers retracted that advice. So
// roundness is not the problem here and never was — **repetition** was — and this is round one's
// big round billows on round two's better stage, with the three fixes the two reviewers agreed on:
//
//   - MARKEDLY UNEQUAL LOBES. The largest principal lobe is four times the smallest and
//     much of each one is hidden behind its neighbours. Never a row of equal balls (a test holds it).
//   - ONE SHARED LIGHT DIRECTION. The sun is at infinity, low and inboard (ANVIL_SUN), so every
//     lobe's bands step lighter towards the same flank and stay inside their own lobe. Never a
//     highlight per lobe (a test reads the built outlines and holds it).
//   - A LOPSIDED SILHOUETTE. The tallest mass is off centre, a long shoulder steps down one side, a
//     short steep taper falls the other, the top is irregular, and a smaller cell stands apart.
//
// And two more the sketch rests on:
//
//   - THE ANVIL STAYS IN THE CLOUD'S OWN MID TONES and drifts off one side of the glass, its
//     underside lumpy rather than ruled, only a short stretch of it catching any light. It is never
//     the pale band striping the whole screen that round one drew.
//   - THE BODY IS BANDED, not one flat fill. That single tone is most of why round one's tower read
//     as thin; the storm earns its depth from a ramp of tones and so does this.
//
// **It carries no colours of its own.** As the storm's are rebuilt from the sky it stands in
// (stormRamp), the tall cloud's are rebuilt from the FAMILY'S OWN CLOUD colours — the deck below,
// the puffs, the things made of the same water (anvilRamp). So it is right over a blue cruise, right
// over a warm dusk and right over the islands, in any family and any new look, with nothing added to
// any family's colour set. The rainbow cap is the one exception and keeps its own fixed pastels:
// iridescence is a physical thing, not a mood.
//
// Design units. **The origin x = 0 is the middle of the tower**, so `off` really is how far the
// cloud stands from the nose, and y = 0 is the horizon. +x is OUTBOARD (away from the middle of the
// picture, towards the window's edge) and -x is inboard, across the glass: the anvil spreads inboard,
// which is what gives it room to reach. The transform mirrors the whole drawing for the other side.
// Measured: the whole drawing is 1178 units wide (x -734 to 444) and 303 tall (y -262, the cap's
// apex, to 41), the tower alone 314 wide (x -156 to 158) and 240 tall. MASS.anvil, which the data
// checker uses to keep the cloud off the nose, is that TOWER and nothing else: the anvil's shelf,
// the shoulder, the taper and the far cell all reach past it, which is the point of them.
const ANVIL_TONES = 7;
// The sun: at infinity, HIGH and a little inboard. Every band in every lobe is pushed this one way,
// and that is the whole difference between one cloud lit from one place and fifteen balls each
// wearing a highlight of its own.
//
// **Why from straight above, and not low on one side, which is what the sketch draws.** The sketch
// is one fixed frame with its sun composed into it. In the game this drawing is mirrored by its own
// transform — the side it stands on is the flight's — and the whole tableau layer pans across the
// window with every turn, while the sky's sun disc pans separately. So any sideways light faces
// away from the drawn sun on half the flights and half the turns. Two blind critics, shown nothing
// but stills, caught it in a row: "the sunward flank of the cloud is its dull side", and then, when
// the light had been tilted most of the way up and still leaned a little, "the sun is clearly
// visible low on the right... the cloud on the far left is lit from the upper LEFT". Straight down
// is the one direction that can never disagree with a sun in the sky, and it is already what every
// other cloud in the game is drawn with (lit tops, shaded undersides: windscreen-art.js cumulusRow).
// **This is a departure from the picture Remy judged, and it is written up for him, with a still of
// the sketch's own light beside it, in docs/archive/2026-11-19-tall-cloud/README.md.**
const ANVIL_SUN = Object.freeze([0, -1]);
// How far a band's centre is slid towards the sun, as a share of the room it has. Under 1, so a
// band's ELLIPSE always lies inside its lobe's own ellipse and the light can never systematically
// widen the silhouette — the outline of the cloud is the body's, not the light's. (Both are then
// jittered into cauliflower by lobe(), which can still carry a band's edge a few units past the
// body's at one bump; what this rules out is the whole band standing proud of its lobe, which is
// what a highlight pushed outside its dome looks like.)
const ANVIL_BAND_PUSH = 0.88;
// [cx, cy, r, squash, tone, bands], in drawing order within each group (far first, near last).
// `tone` is where the lobe's body sits on the ramp and each band adds a step, up to the group's own
// ceiling. `bands` is that lobe's own count, left out where the whole group shares one: not every
// lobe wears the same number, because equal TREATMENT is what made round one a row of ice-cream
// balls just as surely as equal size did.
// The largest principal lobe is 90 and the smallest 22: four times over, markedly unequal.
//
// The main tower: it leans, its top is irregular, and the biggest lobe of the whole cloud is low in
// it rather than on top, so the mass gathers at the base the way a real one does.
const ANVIL_TOWER = Object.freeze([
  [-76, -150, 40, 0.9, 0, 1], [6, -154, 88, 0.98, 1, 2], [90, -166, 44, 0.9, 2, 1],
  [-56, -88, 60, 0.9, 1, 1], [48, -96, 76, 0.94, 3, 2],
  [-104, -36, 52, 0.84, 2, 1], [2, -40, 90, 0.9, 2, 2], [100, -46, 58, 0.86, 3, 1]]);
// The long shoulder stepping down outboard: four lobes falling away to the window's edge.
const ANVIL_SHOULDER = Object.freeze([[348, -10, 26, 0.7, 2, 0], [296, -20, 66, 0.76, 2, 1], [242, -44, 34, 0.9, 3, 0], [182, -26, 82, 0.8, 2, 2]]);
// The short steep taper inboard, under the anvil's shelf: real masses stepping back into the sky.
// Drawn flat, in one tone with no bands at all — distant cloud loses its modelling long before its
// shape, and three small lobes each wearing their own crescent read as a row of balls (they did).
const ANVIL_TAPER = Object.freeze([[-302, -14, 22, 0.6, 1], [-248, -28, 44, 0.72, 1], [-190, -48, 62, 0.8, 1]]);
// A younger cell standing apart, well inboard and low: the thing that says how big the tower is.
// (The sketch puts it on the far side of the tower from the anvil. The game's framing will not take
// it there — the tower stands 350 to 510 px from the middle of the picture and the glass runs out
// a few hundred px outboard of it — so it stands on the anvil's side instead, beyond the shelf's tip
// where it is always in the window. Everything else is the sketch's own arrangement.)
const ANVIL_CELL = Object.freeze([[-556, -36, 48, 0.9, 3], [-506, -14, 28, 0.76, 3]]);
// The shaded base under the tower, so the mass has a bottom and does not float: wide, flat and low,
// one step up from the darkest tone rather than on it. At the darkest tone and rounder they read as
// a dark sticker pasted on the front (the blind picture critic: "a dark sticker or a separate blob
// pasted on"), which is the same thing Remy disliked about the storm's foreground lumps.
// `front: false` in the data takes them away, as the storm's were taken away.
const ANVIL_FRONT = Object.freeze([[34, 2, 86, 0.3], [-118, 2, 62, 0.26]]);
// The crown bumps, drawn AFTER the rainbow cap so they hide its foot, and markedly unequal so the
// top of the tower never reads as a dome with a lid on it — two matching ones side by side read as
// two scoops with the cap sitting in the notch between them, which is what the picture critic saw.
// Between them and the tower's own crown lobe they have to cover the cap's foot right across (a
// test holds it at the width the data ships): a cap whose flat bottom edge shows is a sticker on
// the cloud rather than a hood over it.
const ANVIL_CROWN = Object.freeze([[-46, -216, 56, 0.56, 2], [26, -222, 30, 0.52, 3], [70, -210, 52, 0.54, 2]]);
// Where the cap sits: the crown's own apex, in design units. The cap's size is the data's.
const ANVIL_CAP_AT = Object.freeze([10, -228]);
// The tower's own body under the lobes, so no sky shows through where two of them meet. Inside the
// lobes everywhere, in the body's own lowest tone.
const ANVIL_TRUNK = 'M-60 -200L70 -200L150 2L-150 2Z';
// A few small puffs out over the sea, for the scale of the tower against them. Flat lenses, well
// apart, and nothing like a deck: the floor below belongs to the flight's own scenery.
const ANVIL_FOOT = Object.freeze([[-704, -8, 30, 0.3], [-404, -5, 16, 0.3], [424, -6, 20, 0.34]]);
// The highest tone each group may reach, bands included: the main tower alone is allowed the lit
// flank, and everything that stands behind or beside it stays subdued, so the eye goes to the tower.
// (A test checks that every tone of the ramp is really used, top one included: a ceiling nothing
// reaches is a tone the family paid for and the picture never spends.)
const ANVIL_CAPS = Object.freeze({ tower: 6, shoulder: 5, taper: 3, cell: 4, crown: 4, foot: 5 });
// The anvil's shelf: how many steps its scalloped underside is drawn in.
const ANVIL_SHELF_STEPS = 11;
// The shelf's own tones: the body in the cloud's mid tone and one short lit stretch under its thick
// end, beside the tower's lit flank — never a pale blade across the glass.
const ANVIL_SHELF_TONE = 2;
const ANVIL_LIT_TONE = 4;

// One lobe of the cloud, lit by a sun at infinity. Its bands are CRESCENTS pushed hard against the
// lit flank — each one is the lobe shrunk a little and slid the whole way over, so its sunward edge
// sits on the lobe's own edge and its far edge cuts across the body. That is the difference between
// one cloud lit from one place and fifteen ice-cream balls each wearing a highlight in its middle:
// bands centred on their lobe read as nested discs, and three rounds of sketches died of it.
// (The storm's stormDome does the same towards a heart inside the formation; here the light comes
// from infinitely far away, so the direction is the same for every lobe rather than a place.)
// `lobe` and `band` ride along on each piece so a test can group the built outlines back into the
// dome they belong to and measure where the light really ended up; paintRuns ignores them.
function anvilDome([cx, cy, r, sq, tone, own], { seed = 1, steps = 2, cap = ANVIL_TONES - 1, id = 0 } = {}) {
  const n = own ?? steps;
  const ring = (k, i) => lobe(cx + ANVIL_SUN[0] * r * (1 - k) * ANVIL_BAND_PUSH, cy + ANVIL_SUN[1] * r * sq * (1 - k) * ANVIL_BAND_PUSH,
    r * k, r * sq * k, { count: 7 + (i % 4), bulge: i === 0 ? 1.5 : 1.34, jitter: i === 0 ? 0.14 : 0.08, seed: seed + i * 29, start: i * 0.7 });
  const out = [{ d: ring(1, 0), tone: Math.min(cap, tone), part: 'body', lobe: id, band: 0 }];
  for (let i = 1; i <= n; i++) out.push({ d: ring(1 - i * 0.2, i), tone: Math.min(cap, tone + i + (i === n ? 1 : 0)), part: 'body', lobe: id, band: i });
  return out;
}
const anvilDomes = (list, seed, o = {}) => list.flatMap((d, i) => anvilDome(d, { ...o, seed: seed + i * 37, id: `${seed}:${i}` }));

// The anvil: a long shelf leaving the tower's crown and drifting inboard across the glass. Its
// underside is scalloped like cloud rather than ruled like a blade, its top rolls rather than runs
// straight, and it thins to a blunt end. It is painted in three tones, not one — a shaded underside,
// the body, and a lit stretch along the top where the sun catches it — because one flat tone across
// a shape this size reads as cardboard laid over the cloud (the blind picture critic said exactly
// that, and round one's single flat fill is what this replaces).
function anvilShelf() {
  // (Its own seeded wobble, so no two scallops are the same size and neither edge is ever a ruled
  // line. It starts INSIDE the tower's crown, so the straight edge where the shape closes is always
  // behind cloud and the shelf reads as boiling out of the tower rather than stuck on to it.
  // The game's framing never carries the tip off the glass — the tower stands 350 to 510 px from the
  // middle of the picture and the whole drawing is about 1180 wide — so the shelf closes in a soft
  // rounded end instead, which is how the far end of a real one reads from across the sky anyway.
  // Not a square corner and not a knife point: a picture critic who could see nothing but the stills
  // called the first of those "a sawn plank" and the second "a quill", and both were fair.)
  let s = 2027;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const top = [];
  const under = [];
  const bulges = [];
  for (let i = 0; i <= ANVIL_SHELF_STEPS; i++) {
    const u = i / ANVIL_SHELF_STEPS;
    const edge = i === 0 || i === ANVIL_SHELF_STEPS;
    // Markedly unequal steps, so the scallops underneath are never a row of matching semicircles.
    const x = 80 - 660 * u + (edge ? 0 : 44 * (rand() - 0.5));
    // Thick where it is still boiling out of the tower, thinning away to nothing at the very end.
    const thick = 44 * (1 - 0.97 * Math.max(0, (u - 0.16) / 0.84) ** 1.6);
    // The top rolls: its own slow swell on top of the droop, so it is not a ruled line either. This
    // wobble has to survive into the path — drawing the top edge as two smooth curves through three
    // of these points, which is what the first version did, irons it flat again.
    top.push([x, -220 + 30 * u ** 1.5 + 5 * Math.sin(i * 1.9) + 2 * rand()]);
    under.push([x, top[i][1] + thick * (0.66 + 0.68 * rand())]);
    // And each scallop bows by its own amount: one shared bulge is what makes them all match, and
    // too big a bulge cuts them into saw teeth with sky showing between.
    bulges.push(1.5 + 0.9 * rand());
  }
  // A run of arcs along a line of points, and the same with its `M` in front. A big bulge is a FLAT
  // arc (the radius is half the chord times it), so the top edge keeps its own wobble instead of
  // turning into bumps, and the underside's scallops each bow by their own amount.
  const arcs = (pts, bulge) => pts.slice(1).map((q, i) => arcTo(pts[i], q, typeof bulge === 'function' ? bulge(i) : bulge)).join('');
  const from = (pts, bulge) => `M${R1(pts[0][0])} ${R1(pts[0][1])}${arcs(pts, bulge)}`;
  const back = [...top].reverse();
  // The underside is scalloped like cloud; the top rolls back to the tower in long shallow arcs.
  // The two meet at the far end without a straight edge between them, so there is no sawn corner.
  const body = `${from(under, (i) => bulges[i])}${arcs([under.at(-1), ...back], 7)}Z`;
  // The underside's own shade: the same scalloped edge with a shallow line above it, so the shelf
  // has a lip of shadow under it instead of ending in one flat tone against the sky.
  const half = under.map(([x, y], i) => [x, y - 6 - 5 * (1 - i / ANVIL_SHELF_STEPS)]);
  const shade = `${from(under, (i) => bulges[i])}${arcs([under.at(-1), ...[...half].reverse()], 9)}Z`;
  // The stretch the sun catches: a band along the top where the shelf is thickest, the sun being
  // straight overhead. Lit cloud, not a bright blade — it stays well below the tower's own flank.
  const lit = top.slice(0, 8);
  const drop = lit.map(([x, y], k) => [x, y + 7 + 5 * (1 - k / 7)]);
  const litD = `${from(lit, 7)}${arcs([lit.at(-1), ...[...drop].reverse()], 9)}Z`;
  return { body, shade, lit: litD };
}
// Thin wisps of ice drifting above the anvil: long flat lenses, as the high cirrus is drawn.
function anvilWisps() {
  let d = '';
  for (const [x, y, len, t] of [[-470, -254, 320, 4.5], [-212, -268, 240, 4], [-566, -282, 200, 3]]) {
    d += `M${R1(x)} ${R1(y)}Q${R1(x + len * 0.3)} ${R1(y - t)} ${R1(x + len)} ${R1(y - t * 0.6)}Q${R1(x + len * 0.45)} ${R1(y + t * 0.35)} ${R1(x)} ${R1(y)}Z`;
  }
  return d;
}
// The whole cloud, in order, as pieces carrying the tone each is painted in and what part of the
// picture it is. The z-order IS the picture: the shelf behind everything, then the masses stepping
// back into the sky, then the tower in front of them, then the cap and the crown that hides its
// foot, then the shaded base, and last the far cell and the puffs over the sea.
//
// (The cap is not a piece: it is a group of its own with its own fixed pastels, built between the
// tower and the crown by tableauxArt.)
export function anvilLayers({ front = true } = {}) {
  const shelf = anvilShelf();
  return {
    behind: [
      { d: anvilWisps(), tone: ANVIL_CAPS.foot, opacity: 0.45, part: 'wisp' },
      { d: shelf.body, tone: ANVIL_SHELF_TONE, part: 'shelf' },
      { d: shelf.shade, tone: ANVIL_SHELF_TONE - 1, part: 'shelf' },
      { d: shelf.lit, tone: ANVIL_LIT_TONE, part: 'shelf' },
      ...anvilDomes(ANVIL_TAPER, 401, { steps: 0, cap: ANVIL_CAPS.taper }),
      ...anvilDomes(ANVIL_SHOULDER, 441, { steps: 2, cap: ANVIL_CAPS.shoulder }),
      { d: ANVIL_TRUNK, tone: 0, part: 'body' },
      ...anvilDomes(ANVIL_TOWER, 481, { steps: 2, cap: ANVIL_CAPS.tower }),
    ],
    front: [
      ...anvilDomes(ANVIL_CROWN, 521, { steps: 1, cap: ANVIL_CAPS.crown }),
      ...(front ? ANVIL_FRONT.map(([x, y, r, sq], i) =>
        ({ d: lobe(x, y, r, r * sq, { count: 9 + (i % 3), bulge: 1.5, jitter: 0.2, seed: 561 + i * 31 }), tone: 1, part: 'front' })) : []),
      ...anvilDomes(ANVIL_CELL, 601, { steps: 1, cap: ANVIL_CAPS.cell }),
      // Opaque, like everything else made of water here: a see-through piece lets the sky's bands
      // and the sun's halo run straight through the cloud, and a critic reads that as glass.
      ...ANVIL_FOOT.map(([x, y, r, sq], i) =>
        ({ d: lobe(x, y, r, r * sq, { count: 7, bulge: 1.5, jitter: 0.22, seed: 641 + i * 17 }), tone: ANVIL_CAPS.foot, part: 'foot' })),
    ],
  };
}
// The tall cloud's design, gathered for the tests and the tools: the rules above are the picture,
// and tests hold them, because three rounds of sketches were lost to quietly breaking one of them.
export const ANVIL_SHAPE = Object.freeze({
  tones: ANVIL_TONES, sun: ANVIL_SUN, push: ANVIL_BAND_PUSH, caps: ANVIL_CAPS, capAt: ANVIL_CAP_AT,
  lobes: Object.freeze([ANVIL_TOWER, ANVIL_SHOULDER, ANVIL_TAPER, ANVIL_CELL, ANVIL_CROWN]),
  front: ANVIL_FRONT, foot: ANVIL_FOOT, shelfTone: ANVIL_SHELF_TONE, litTone: ANVIL_LIT_TONE,
  hoodTone: ANVIL_CAPS.tower - 1,
});
// --- The rainbow cap: iridescence, not a rainbow ----------------------------------------------
// The cap on the crown, built from Remy's own reference — his pilot friend's photograph in
// assets/references/iridescent-cloud/ (git-ignored: look at it, never copy it into the game, never
// ship it). Until 20 Nov this was drawn as a RAINBOW: six colours in spectrum order, laid out as
// filled half-ellipses nested one inside the next. Both round-two reviewers said that is the wrong
// drawing for the phenomenon, and the photograph agrees with them. Measured off its pixels:
//
//   - THE HUES DO NOT RANK. Walking down through the hood at one place the photograph goes peach,
//     red, magenta, magenta, magenta, pink, pink, pink, red, peach: out and back, the same families
//     coming round again. A rainbow runs one way from red to violet and stops. Iridescence is
//     ordered by how much cloud the ray went through, and that goes up and down across a hood, so
//     its hues cycle. **This is the whole difference, and the band colours below carry it.**
//   - IT HUGS THE RIM. The colour is a band lying along the cloud's own edge, strongest where the
//     hood meets the cloud and fading away from there — out into the sky where the hood thins to
//     nothing, and to nothing at both tips. It never arcs over the top like a bow.
//   - IT IS PATCHY. Across the hood the band is fat in one place and nearly gone a little further
//     along, and a colour comes back at a second place that does not touch the first.
//   - IT IS PALE. Every pixel of it in the photograph sits at lightness 0.74 to 0.88. Nothing in it
//     is dark and nothing in it is a full colour. 46 % of it is magenta-pink and 37 % red-peach,
//     with lilac, periwinkle and cream the minority notes. There is no green and no cyan in it at
//     all, and no violet end of a spectrum: those three were half of the old CAP_COLOURS.
//
// These are the cap's own colours and not the family's light. Nothing else in this drawing has a
// colour of its own (anvilRamp rebuilds every tone of the cloud from the family's own cloud
// colours) and a test holds that; the cap is the one exception, because iridescence is a physical
// thing and not a mood. In the order the bands take them, OUTERMOST FIRST — so the sequence read
// down the page is the sequence read from the silhouette in towards the cloud:
//
//   peach -> magenta -> rose -> lilac -> magenta -> hot peach  (-> periwinkle -> peach)
//
// Out to magenta, back towards red, out again, and home to peach: the peach family returns and so
// does the magenta family, which is the signature a bow cannot have. Six is what the data ships;
// the last two are there for a family that asks for more bands. Each value is read off the
// photograph itself.
export const CAP_COLOURS = Object.freeze([
  '#F6D7C5', // pale peach   — the faint outer fringe, against the sky
  '#EDACDC', // magenta
  '#F1B5C7', // rose
  '#DFB9D5', // lilac        — the washed-out note: the least coloured of the eight, not the lightest
  '#F0ACD6', // magenta      — the magenta family, come round again
  '#FCCAB6', // hot peach    — the peach family, come round again: the strongest, at the rim
  '#C9CDE4', // periwinkle   — the one cool note the photograph has
  '#F2C4AA', // peach
]);
// Where each band's runs lie along the rim, as a share of it from one tip (0) to the other (1), and
// how many runs it is drawn in. Hand-set, not random, because the point is exact: no two bands start
// or end together, none of them reaches either tip, and two of them come back at a second place
// further along. Bands that all ran the full rim together would be a bow however they were coloured.
// The runs GROW as they go in, which is the other way round from a bow: a bow's outermost arc is its
// longest and the picture ends in a clean ranked stack. Here the top of the hood is nearly clean
// cloud with one or two short faint smears on it, and the colour gathers down where the hood meets
// the crown, which is where the photograph's is.
const CAP_RUNS = Object.freeze([
  Object.freeze([[0.34, 0.56]]),
  Object.freeze([[0.17, 0.44]]),
  Object.freeze([[0.46, 0.78], [0.22, 0.31]]),
  Object.freeze([[0.14, 0.52], [0.63, 0.80]]),
  Object.freeze([[0.30, 0.86]]),
  Object.freeze([[0.12, 0.66]]),
  Object.freeze([[0.27, 0.75]]),
  Object.freeze([[0.37, 0.66]]),
]);
// How deep into the cap the shimmer reaches from its rim, and how much of its strength it has lost
// by the time it gets there. The data may override both; these are what the shipped numbers mean if
// a family leaves them out.
const CAP_REACH = 0.55;
const CAP_FADE = 0.62;
// The pale fringe of the hood itself: the shimmer starts this far inside the hood's own edge, so the
// edge against the sky is plain pale cloud and never a coloured arc. The photograph's hood does the
// same — the colour begins a little inside the rim and the rim itself is cream-white.
const CAP_FRINGE = 0.08;
// How far the hood's edge pulls in from the cap's ellipse at its deepest, and the shape of that
// pull. It dies away at both ends, so the hood's foot is still the flat full-width line the crown
// has to cover.
//
// **The fringe above is measured from THIS edge, not from the ellipse behind it.** Measured from
// the ellipse it was eaten away wherever the hood pinched: 0.0157 of the cap at its narrowest, half
// a design unit, and at the smallest cap the checker allows, nothing at all. Measured from the hood
// itself the pale margin is CAP_FRINGE everywhere, at every size a family may ask for, and the two
// constants are tied in the code rather than by coincidence. It also makes the shimmer follow the
// hood's own wobble instead of a smooth curve behind it, which is what the picture wanted anyway.
const CAP_HOOD_WOBBLE = 0.07;
const hoodEdge = (t) => 1 - CAP_HOOD_WOBBLE * Math.sin(Math.PI * t) * (1 + Math.sin(2.1 + t * 9.4)) / 2;
// The hood the shimmer sits on: a smooth flattened lens of CLOUD over the crown, which is what the
// photograph shows and what the old cap had nothing of. Without it the bands were tinted glass over
// blue sky, they went muddy, and they read as a set of nested hoops — a bow by another route.
// It is the one shape of the cap that has no colour of its own: it is painted from the family's own
// cloud colours like the rest of the drawing, at the tower's own lightest tone, because a hood this
// high is thin and catches the most light there is.
// Its edge carries a slow wobble that dies away at both ends, so the hood is never the compass-drawn
// half-ellipse the old cap was and its foot is still the flat full-width line the crown has to
// cover. The wobble only ever pulls the edge INWARDS, so nothing of the cap is drawn outside the
// ellipse the data's width and height give.
function capHood(rx, ry) {
  const N = 16, pts = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = Math.PI * u, k = hoodEdge(u);
    pts.push([-k * rx * Math.cos(a), -k * ry * Math.sin(a)]);
  }
  return `M${R1(pts[0][0])} 0L${pts.slice(1).map(([x, y]) => `${R1(x)} ${R1(y)}`).join(' ')}Z`;
}
// One run of one band: a thin crescent lying ALONG the rim between two ellipses, tapering to nothing
// at both of its ends and markedly uneven in between. Never a closed dome — a filled dome drawn over
// a smaller filled dome is exactly what made the old cap a ranked bow, because every band then shows
// as a clean arc of even width all the way round.
// `kOut` is the outer edge's share of the cap and `step` the band's nominal thickness; the outer
// edge is pulled INWARDS by its own wobble and never pushed out, so nothing is ever drawn outside
// the ellipse the data's width and height give and the cap's silhouette stays the data's (a test
// holds it, and the crown-covers-the-foot rule rests on it).
// `depth` is how far in from the HOOD'S OWN EDGE this band's outer edge lies, so the pale fringe
// above it is the same width wherever the hood has wobbled to.
function capRun(rx, ry, depth, step, [u0, u1], seed) {
  const N = 11;
  const wob = (u, p) => 1 + 0.46 * Math.sin(seed * 1.7 + p + u * 8.1) + 0.3 * Math.sin(seed * 0.9 + p * 2.3 + u * 15.3);
  // Nothing at both ends, so a run finishes in a point and never in a cut edge.
  const taper = (u) => Math.sin(Math.PI * u) ** 0.45;
  const at = (u, k) => { const a = Math.PI * (u0 + (u1 - u0) * u); return [k * rx * Math.cos(a), -k * ry * Math.sin(a)]; };
  const out = [], inn = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const ko = hoodEdge(u0 + (u1 - u0) * u) - depth - step * 0.34 * Math.max(0, wob(u, 2.1) - 1);
    const thick = step * taper(u) * Math.min(2.1, Math.max(0.18, wob(u, 0)));
    out.push(at(u, ko));
    inn.push(at(u, Math.max(0.06, ko - thick)));
  }
  const pts = [...out, ...inn.slice(1, -1).reverse()];
  return `M${R1(pts[0][0])} ${R1(pts[0][1])}L${pts.slice(1).map(([x, y]) => `${R1(x)} ${R1(y)}`).join(' ')}Z`;
}
// The whole shimmer: one path a band, outermost first, each carrying the colour it is painted in and
// how strong it is. The STRENGTH IS THE OTHER HALF of the difference from a bow — it is greatest at
// the band nearest the crown, where the photograph's colour is hottest, and least at the silhouette,
// so there is never a crisp coloured arc drawn against the sky.
export function capBands(width, height, bands, reach = CAP_REACH, fade = CAP_FADE) {
  const step = reach / bands;
  const out = [];
  for (let i = 0; i < bands; i++) {
    const deep = bands === 1 ? 1 : i / (bands - 1);   // 0 at the hood's edge, 1 at the crown
    // ONE PATH A BAND, however many places along the rim it comes back at: a band's runs share its
    // colour and its strength exactly, so they are subpaths of one shape, the way paintRuns puts a
    // run of one tone in one <path>. Everything here winds the same way, so disjoint subpaths in
    // one path cannot cancel each other out.
    out.push({
      d: CAP_RUNS[i % CAP_RUNS.length].map((run) => capRun(width, height, CAP_FRINGE + i * step, step, run, 3 + i * 7)).join(''),
      fill: CAP_COLOURS[i % CAP_COLOURS.length],
      strength: Math.round((1 - fade * (1 - deep)) * 100) / 100,
      band: i,
    });
  }
  return out;
}

// --- The night storm over a city -------------------------------------------------------------------
// The picture Remy chose at the director's desk on 16 Nov ("Storm 1"), after three rounds of sketches
// and two independent reviews that could not see each other's work (the notes and both reviews in
// docs/archive/2026-11-14-epic-clouds-round2.md; the sheet he chose from in docs/archive/2026-11-18-cloud-sketches-3/).
// The shapes below are carried across from that sketch as they stood. **This is not the place to
// improve the composition**: three earlier rounds were lost to exactly that.
//
// What the picture rests on, each of which an earlier round got wrong:
//   - the DARKEST cloud sits in front of and beside the lit pockets, never behind them (STORM_FRONT,
//     in the two `deep` colours, drawn outside the base's clip so it hangs below the base line);
//   - the LIGHTEST tones live only in small, partly concealed openings: STORM_BODY_CAP forbids the
//     cloud body the top four tones, so the brightness can never climb onto the outer rim;
//   - TWO UNEQUAL pockets (STORM_POCKET_LOW, big and low; STORM_POCKET_HIGH, smaller and mostly
//     hidden behind the tower), each built of irregular overlapping blobs, their edges interrupted by
//     dark cloud drawn after them (STORM_CUT_IN) and crossed by thin dark bars (STORM_BARS): no
//     concentric rings anywhere, and never a complete bright outline;
//   - MARKEDLY UNEQUAL billows, the largest about three and a half times the smallest, much of each
//     one hidden behind its neighbours;
//   - every band in every dome steps lighter towards THE SAME heart (STORM_HEART), so the formation
//     reads as one cloud lit from one place rather than a dozen balls each with its own highlight;
//   - a CONTINUOUS narrow city ribbon running on well past the storm: the scale ruler that says how
//     big it is. The navy sky behind it is the family's own, not the tableau's.
//
// Design units. The origin x = 0 is the middle of the lit base and y = 0 the horizon, so `off` is
// how far the storm's lit heart stands from the nose. **Nothing is drawn below y = 0**: the tableau
// layer sits under the arrival's ground, so the bolt ends on the city ribbon at the horizon instead
// of reaching down past it as the sketch could, which drew a ground of its own.
const STORM_HEART = Object.freeze([0, -76]);
const STORM_BASE_Y = -48;        // the flat base: the formation is cut off along this line
const STORM_BODY_CAP = 6;        // the body stops here; tones 7..10 are the light inside, nowhere else
const STORM_CITY_Y = -3;         // the city ribbon, just above the horizon
// [x, y, radius, squash, tone]. Tone falls as a dome climbs away from the heart and as it recedes
// sideways, so the outer silhouette stays subdued and the brightness is kept inside.
const STORM_BACK = Object.freeze([   // the long taper right: real masses stepping down into the sky
  [644, -54, 36, 0.54, 0], [544, -58, 54, 0.62, 0], [426, -66, 70, 0.7, 1], [304, -80, 86, 0.78, 1]]);
const STORM_CROWN = Object.freeze([  // the bubbles that make the top irregular
  [-18, -228, 48, 0.94, 2], [78, -204, 40, 0.86, 1], [-100, -196, 36, 0.9, 2], [136, -176, 28, 0.84, 1]]);
const STORM_TOWER = Object.freeze([[34, -154, 118, 0.98, 2], [-80, -162, 60, 0.9, 2], [130, -144, 50, 0.84, 1]]);
const STORM_SHOULDER = Object.freeze([[198, -94, 84, 0.84, 2], [-130, -98, 86, 0.86, 3], [-204, -76, 54, 0.8, 3]]);
// The deepest purple, in front of and BESIDE the lit base: at its two ends and hanging below the base
// line, never across the middle, so the opening stays open.
const STORM_FRONT = Object.freeze([[-206, -44, 82, 0.56], [254, -46, 72, 0.48], [-254, -38, 50, 0.44], [368, -42, 44, 0.42]]);
// The domes that gather round the opening, a shade lighter than the body around them.
const STORM_GLOWSIDE = Object.freeze([[-40, -94, 60, 0.8, 4], [108, -92, 54, 0.78, 4], [36, -100, 46, 0.8, 5]]);
// The lit base: a wide shallow opening, not a disc. Eight irregular overlapping pieces, the small
// bright ones well inside, every edge waiting to be cut by the dark cloud drawn after them.
const STORM_POCKET_LOW = Object.freeze([[40, -76, 150, 0.22, 7], [-14, -84, 112, 0.28, 8], [136, -76, 70, 0.24, 8],
  [-78, -70, 60, 0.28, 8], [16, -82, 50, 0.32, 9], [80, -70, 36, 0.3, 9], [-2, -79, 22, 0.36, 10], [60, -84, 15, 0.4, 10]]);
const STORM_POCKET_HIGH = Object.freeze([[112, -132, 58, 0.3, 6], [132, -136, 36, 0.32, 7], [100, -129, 20, 0.34, 8]]);
// Drawn AFTER the opening, at the cloud's own tones: these are what interrupt its edges.
const STORM_CUT_IN = Object.freeze([[-114, -62, 52, 0.64, 2], [196, -70, 54, 0.58, 2], [76, -100, 44, 0.76, 3], [-48, -94, 30, 0.8, 3]]);
// Thin dark bars across the lit base. Flat against round: these are what make the domes read as round.
const STORM_BARS = Object.freeze([[28, -91, 112, 0.021, 3], [-22, -72, 74, 0.03, 2], [106, -68, 62, 0.032, 3]]);
// The innermost band, and the ONLY part of the cloud that ever changes: the brightest pieces of the
// low pocket, drawn again a little larger in the flash colour, at 0 opacity until a burst. Pale
// lilac, never white, and about 1 % of the glass at the biggest the storm grows (the blobs bow out
// past their ellipses, so a little more than the 0.95 % those ellipses measure). Everything else in
// the drawing is permanent and steady.
const STORM_FLASH = Object.freeze([[16, -82, 50, 0.32], [80, -70, 36, 0.3], [-2, -79, 22, 0.36], [60, -84, 15, 0.4]]);
// The lit haze hanging under the base, carrying the glow down towards the city: three broad shallow
// lumps, each narrower and dimmer than the one above. Flat fills with an opacity, no blur, no gradient.
const STORM_HAZE = Object.freeze([[0.14, 1, 7, 0.5], [0.4, 0.8, 6, 0.4], [0.66, 0.56, 5, 0.32], [0.9, 0.34, 4, 0.24]]);
const [HAZE_CX, HAZE_TOP, HAZE_BOT, HAZE_TOP_HALF, HAZE_BOT_HALF] = [6, -58, -10, 112, 44];
// The city: ONE continuous narrow ribbon of small warm dashes, brighter under the storm and thinning
// away on both sides but never stopping. It runs well past the formation on purpose.
const CITY_SPAN = 1500;   // far enough that the ribbon crosses the whole glass wherever the storm stands
const CITY_HOT = Object.freeze([-160, 230]);
// How far from the middle of the picture the storm may stand before its ribbon fades away, in
// picture px: full while the storm is anywhere near the window, gone well before the tableau
// layer's pan wraps round at half a turn (TURN_PX / 2, about 1445 px).
const CITY_REACH = Object.freeze([900, 1250]);

// (The lit heart's own reach, x -34 to 116, is MASS.storm above: what the data checker keeps off
// the nose. The formation around it is far wider and is allowed to stand ahead of us.)

// The storm's design, gathered for the tests and the tools: the rules above are the picture, and a
// test holds them, because three rounds of sketches were lost to quietly breaking one of them.
export const STORM_SHAPE = Object.freeze({
  bodyCap: STORM_BODY_CAP, hazeCap: STORM_BODY_CAP + 1, heart: STORM_HEART, baseY: STORM_BASE_Y, cityY: STORM_CITY_Y,
  billows: Object.freeze([STORM_BACK, STORM_CROWN, STORM_TOWER, STORM_SHOULDER, STORM_GLOWSIDE]),
  pockets: Object.freeze([STORM_POCKET_LOW, STORM_POCKET_HIGH]),
  front: STORM_FRONT, cutIn: STORM_CUT_IN, bars: STORM_BARS, flash: STORM_FLASH, citySpan: CITY_SPAN,
});

const clampTone = (v) => Math.max(0, Math.min(STORM_TONES - 1, Math.round(v)));

// One cauliflower lobe: a ring of bumps round an ellipse. An arc whose radius is half the chord times
// `bulge` bows out by about a third of the chord at bulge 1.5, which is what makes the edge billow.
// Going round clockwise on screen (y down) with sweep 1, every arc bows outwards — and every shape
// here winds the same way, so overlapping ones may share a single <path> without cancelling.
function arcTo(a, b, bulge) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const r = Math.max(0.2, (len / 2) * bulge);
  return `A${R1(r)} ${R1(r)} 0 0 1 ${R1(b[0])} ${R1(b[1])}`;
}
function lobe(cx, cy, rx, ry, { count = 9, bulge = 1.5, jitter = 0.15, seed = 1, start = 0 } = {}) {
  let s = (seed >>> 0) || 1;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = start + (i / count) * Math.PI * 2;
    const k = 1 + (rand() - 0.5) * 2 * jitter;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  let d = `M${R1(pts[0][0])} ${R1(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) d += arcTo(pts[i - 1], pts[i], bulge);
  return `${d}${arcTo(pts.at(-1), pts[0], bulge)}Z`;
}
// A flat blob: wide, low, irregular — what a light pocket is made of, and the thin dark bars that
// cross the lit base. Deliberately NOT an ellipse, so nothing in the opening reads as a ring. A
// bigger bulge means a FLATTER arc, so a long thin bar needs a big one or every chord balloons into
// a semicircle and the bar becomes a row of beads.
function blob(cx, cy, rx, ry, seed = 1) {
  const flat = Math.min(1, (ry / rx) * 3);
  return lobe(cx, cy, rx, ry, { count: 7 + Math.round(flat * 3), bulge: Math.min(11, 1.45 / Math.max(0.14, flat)), jitter: 0.06 + 0.24 * flat, seed, start: 0.4 });
}

// One dome of the formation. Its lightening bands are offset TOWARDS the heart, never concentric, so
// every dome leans its light the same way. `lift` shifts the whole cloud up or down the ramp (the
// data's `lift`: -2 is the quiet giant). The ceiling falls as a dome climbs above the heart, so the
// cloud darkens steadily upwards and the crowns stay near the sky's own value.
function stormDome([cx, cy, r, sq, tone], { seed = 1, steps = 2, lift = 0 } = {}) {
  const t = Math.max(0, tone + lift);
  const [hx, hy] = STORM_HEART;
  const len = Math.hypot(hx - cx, hy - cy) || 1;
  const [ux, uy] = [(hx - cx) / len, (hy - cy) / len];
  const ring = (k, i) => lobe(cx + ux * r * (1 - k) * 0.95, cy + uy * r * sq * (1 - k) * 0.95, r * k, r * sq * k,
    { count: 7 + (i % 4), bulge: i === 0 ? 1.5 : 1.34, jitter: i === 0 ? 0.14 : 0.1, seed: seed + i * 29, start: i * 0.7 });
  const cap = STORM_BODY_CAP - Math.max(0, Math.min(3, Math.round((hy - cy) / 34)));
  const out = [{ d: ring(1, 0), tone: Math.min(cap, t), part: 'body' }];
  const n = t >= 2 ? steps : Math.max(0, steps - 1);
  for (let i = 1; i <= n; i++) out.push({ d: ring(1 - i * 0.3, i), tone: Math.min(cap, t + i + (i === n ? 1 : 0)), part: 'body' });
  return out;
}
const stormDomes = (list, seed, o = {}) => list.flatMap((d, i) => stormDome(d, { ...o, seed: seed + i * 37 }));
// A light pocket: irregular overlapping shapes, biggest and dullest first, the small bright ones last
// and well inside. `light` shifts the openings alone up or down the ramp (the data's `light`).
const stormPocket = (parts, light = 0, salt = 7) => parts.map(([x, y, rx, sq, tone], i) =>
  ({ d: blob(x, y, rx, rx * sq, salt + i * 23), tone: clampTone(tone + light), part: 'pocket' }));

// Everything inside the base's clip, in order, then what hangs below it. Each piece is a path's worth
// of outline and the tone it is painted in; runs of the same tone share one <path>, which keeps the
// node count down without moving anything in front of or behind anything else.
//
// **The storm is dark, and its light is an event** (Remy, 16 Nov: "the light/white part in the
// centre of the clouds should only be there when a lightning strike... other than that the cloud
// should just be dark", and between strikes "a faint ember"). So each opening is drawn **twice**:
// once at its ember tone, in the body's own order, which is what the picture looks like at rest;
// and once at the tone he approved, in a group of its own held at zero opacity until an event
// lifts it. Both copies sit at the same place in the order, so the dark bars and the cut-in cloud
// still interrupt the opening whether it is at its ember or at its brightest.
function stormLayers({ lift = 0, light = 0, ember = 0 } = {}) {
  return [
    { pieces: stormDomes(STORM_BACK, 101, { lift }) },
    { pieces: stormDomes(STORM_CROWN, 151, { lift }) },
    { ember: stormPocket(STORM_POCKET_HIGH, light + ember, 61), pieces: stormPocket(STORM_POCKET_HIGH, light, 61) },
    { pieces: stormDomes(STORM_TOWER, 201, { lift }) },
    { pieces: stormDomes(STORM_SHOULDER, 251, { lift }) },
    { pieces: stormDomes(STORM_GLOWSIDE, 281, { lift }) },
    { ember: stormPocket(STORM_POCKET_LOW, light + ember, 7), pieces: stormPocket(STORM_POCKET_LOW, light, 7) },
  ];
}
// Everything an event brightens, for the test that measures how much of the glass that is: the two
// openings and the lit haze that hangs below them.
export const stormOpenings = (o = {}) => [...stormLayers(o).filter((l) => l.ember).flatMap((l) => l.pieces), ...stormHazeD({ ...o, ember: 0 })];
// Drawn after the flash, so the bars and the cut-in cloud interrupt the lit base whether it is
// flashing or not: the opening is never a complete bright outline.
const stormAfter = ({ lift = 0 } = {}) => [
  ...STORM_BARS.map(([x, y, rx, sq, tone], i) => ({ d: blob(x, y, rx, rx * sq, 51 + i * 17), tone: clampTone(tone + lift), part: 'bar' })),
  ...stormDomes(STORM_CUT_IN, 331, { lift, steps: 1 }),
];
const stormFrontD = () => STORM_FRONT.map(([x, y, r, sq], i) =>
  ({ d: lobe(x, y, r, r * sq, { count: 8 + (i % 3), bulge: 1.48, jitter: 0.16, seed: 301 + i * 31 }), deep: i % 2, part: 'deep' }));
// The haze is the opening's light spilling below the base, not cloud, so it is allowed one tone
// above the body's cap — but no more, whatever `light` says: the top four tones stay the openings'.
const HAZE_CAP = STORM_BODY_CAP + 1;
const stormHazeD = ({ light = 0, ember = 0 } = {}) => STORM_HAZE.map(([u, k, tone, o], i) => {
  const y = HAZE_TOP + (HAZE_BOT - HAZE_TOP) * u;
  const half = HAZE_TOP_HALF + (HAZE_BOT_HALF - HAZE_TOP_HALF) * u;
  return { d: blob(HAZE_CX + i * 5, y, half * k, 9 + (1 - u) * 7, 71 + i * 23), tone: Math.min(HAZE_CAP, clampTone(tone + light + ember)), opacity: o, part: 'haze' };
});
const stormFlashD = () => STORM_FLASH.map(([x, y, rx, sq], i) => blob(x, y, rx * 1.2, rx * sq * 1.2, 91 + i * 13)).join('');
// The city ribbon, by colour and brightness: small warm dashes, denser and brighter under the storm,
// thinning towards both ends without ever stopping. Four colours and three brightnesses, so it is a
// dozen paths built once, never a dash a node.
const CITY_STEPS = Object.freeze([0.3, 0.55, 0.85]);
function cityRibbon(colours) {
  let s = 11;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const bins = new Map();
  for (let x = -CITY_SPAN; x < CITY_SPAN; x += 3 + rand() * 11) {
    const hot = x > CITY_HOT[0] && x < CITY_HOT[1];
    const edge = Math.min(1, (CITY_SPAN - Math.abs(x)) / 420);
    const w = 1.4 + rand() * (hot ? 5 : 3.6);
    const h = 1.2 + rand() * (hot ? 1.6 : 1);   // (short enough that no dash reaches y = 0)
    const o = ((hot ? 0.5 : 0.22) + rand() * 0.34) * edge;
    const ci = Math.floor(rand() * colours.length);
    const found = CITY_STEPS.findIndex((v) => o <= v);
    const oi = found === -1 ? CITY_STEPS.length - 1 : found;
    const y = STORM_CITY_Y - 1.4 + rand() * 2.2;
    const key = `${ci}:${oi}`;
    bins.set(key, (bins.get(key) ?? '') + `M${R1(x)} ${R1(y)}h${R1(w)}v${R1(h)}h${R1(-w)}Z`);
  }
  return [...bins].map(([key, d]) => {
    const [ci, oi] = key.split(':').map(Number);
    return { d, colour: colours[ci], opacity: CITY_STEPS[oi] };
  });
}

// The bolts: a slender trunk of a few bends with branches of unequal length, pre-drawn so a burst
// picks one at no cost. Two stroke widths, both thin, with a wider faint line under the trunk alone
// so it still reads in a small window without any blur — the branches are the thinnest thing in the
// drawing, and a test holds them to a width that survives a small window. Each fork starts inside
// the lit base and ends on the city ribbon.
export const BOLT_FORKS = 4;
const BOLT_PLANS = Object.freeze([
  { x0: 30, y0: -96, x1: -26, bends: 7, seed: 94, spread: 17, branches: 5 },
  { x0: -4, y0: -88, x1: 44, bends: 6, seed: 23, spread: 14, branches: 3 },
  { x0: 58, y0: -92, x1: 96, bends: 7, seed: 58, spread: 16, branches: 4 },
  { x0: -34, y0: -84, x1: -92, bends: 6, seed: 131, spread: 15, branches: 2 },
]);
function boltFork(i) {
  const { x0, y0, x1, bends, seed, spread, branches } = BOLT_PLANS[i % BOLT_PLANS.length];
  const y1 = STORM_CITY_Y - 1;
  let s = (seed >>> 0) || 1;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts = [[x0, y0]];
  for (let k = 1; k <= bends; k++) {
    const t = k / bends;
    pts.push([x0 + (x1 - x0) * t + (rand() - 0.5) * spread * (1 - t * 0.4), y0 + (y1 - y0) * t]);
  }
  pts[pts.length - 1] = [x1, y1];
  const trunk = `M${pts.map(([x, y]) => `${R1(x)} ${R1(y)}`).join('L')}`;
  let branch = '';
  for (let k = 1, made = 0; k < pts.length && made < branches; k++) {
    const [bx, by] = pts[k];
    const dir = rand() < 0.45 ? -1 : 1;
    const len = 7 + rand() * 26;                      // unequal on purpose
    branch += `M${R1(bx)} ${R1(by)}L${R1(bx + dir * len * 0.45)} ${R1(by + len * 0.55)}L${R1(bx + dir * len)} ${R1(by + len * 1.05)}`;
    made++;
  }
  return { trunk, branch };
}

// --- Fitting the storm to the sky it stands in -----------------------------------------------------
// Everything else in the scenery takes its colours from the family's colour set and the light of the
// moment. The storm used to carry its own eleven, which is why it sat in Remy's dusk screenshot as a
// saturated violet mass pasted on a pale sky (16 Nov: "make sure the colors of the cloud suits the
// surrounding atmosphere"). The tones were tuned against a deep night sky, where the mass melts into
// its background; at dusk that same background is thirteen points lighter and the storm does not move
// with it.
//
// So `colours.tones` is no longer what the storm is painted in. It is the **shape of the picture**,
// written as the colours it takes in a deep night sky: what the ramp's hue, saturation and lightness
// do from the mass that melts into the sky to the light hidden inside it. Every tone it really paints
// is rebuilt from the scene the storm is standing in:
//
//   - **the mass** takes the hue and the lightness of the sky behind it, a little above it, so it is
//     dark under a night sky and pale under a dusk one, exactly as its background is;
//   - **the light inside** keeps the ramp's own rotation away from that hue (about 70 degrees towards
//     magenta), bent further when the horizon band is warm: cool lilac under a deep blue night, pink
//     under a dusk like his screenshot, and it follows any family or any new look with no one
//     choosing a colour;
//   - **the lightness curve between them and the saturation are the approved picture's** and do not
//     move. Darkest in front of and beside the light, the lightest colour hidden in small openings,
//     six to eight steps, the outer silhouette subdued: only the hues and the two ends follow the sky.
//
// The bolt and the flash are the lightning's own light, not cloud, so they keep the shape's own
// saturation and lightness and take only their hue from the scene; they stay pale and never white.
const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
function toHsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function toHex(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const [S, L] = [clamp01(s), clamp01(l)];
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = L - c / 2;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x]
    : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return `#${hex2((r + m) * 255)}${hex2((g + m) * 255)}${hex2((b + m) * 255)}`;
}
const turn = (a) => ((a % 360) + 360) % 360;
// The shortest way round from a to b, signed: +70 is seventy degrees towards magenta.
const spin = (a, b) => { const d = turn(b - a); return d > 180 ? d - 360 : d; };
const mixHex = (a, b, k) => {
  const [p, q] = [a, b].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return `#${p.map((v, i) => hex2(v + (q[i] - v) * clamp01(k))).join('')}`;
};
const HEX = /^#[0-9A-Fa-f]{6}$/;
const colourOr = (v, fallback) => (typeof v === 'string' && HEX.test(v) ? v : fallback);
// The ramp is rebuilt only when the scene has really moved, not every frame of a light's crossfade:
// the anchors are rounded to these steps first, as the fades are rounded to LEVEL_STEP.
const FIT_STEP = Object.freeze({ hue: 3, light: 0.015 });
const toStep = (v, step) => Math.round(v / step) * step;

// Where the storm's colours come from in this scene: the hue and lightness of the sky behind it, and
// the hue its light takes. Rounded, so it is also the key that says whether the ramp must be redone.
export function stormAnchors(c, fit = {}, spread = 70) {
  const sky1 = colourOr(c?.sky1, colourOr(c?.sky0, '#101830'));
  const sky = mixHex(sky1, colourOr(c?.sky2, sky1), fit.mass ?? 0.6);
  const [, , lSky] = toHsl(sky);
  // **The body is cloud, so it takes its hue and its saturation from the family's own cloud** — the
  // deck below, the puffs, the things made of the same water — and not from the sky (Remy, 18 Nov:
  // "for this cruising scene, the cloud color should more be grey/dark grey like the cloud rug
  // below"). Over the night city, where the family's cloud is purple-ish, it stays purple, which is
  // the version he likes; over the blue-grey cruise deck it comes out grey, beside the deck it is
  // standing on. Its LIGHTNESS still comes from the sky behind it, so it melts into its background.
  const body = mixHex(colourOr(c?.cloudShade, sky), colourOr(c?.cloud, sky), fit.body ?? 0.5);
  const [hBody, sBody] = toHsl(body);
  const [hBand] = toHsl(colourOr(c?.sky3, sky));
  // How far the horizon band is turned towards the warm side. A band turned the cool way instead
  // (the ice family's green-blue horizon) does not warm the storm at all.
  const forward = turn(hBand - hBody);
  const warm = forward <= 200 ? forward : 0;
  const bend = Math.min(fit.warmMax ?? 110, warm) * (fit.warm ?? 0.35);
  return {
    hue: toStep(hBody, FIT_STEP.hue),
    sat: Math.round(sBody * 100) / 100,
    light: toStep(clamp01(lSky + (fit.above ?? 0.04)), FIT_STEP.light),
    litHue: toStep(hBody + spread + bend, FIT_STEP.hue),
  };
}
// The tones the storm is really painted in, in this scene.
export function stormRamp(colours, c, fit = {}) {
  const shape = colours.tones.map(toHsl);
  const [h0, , l0] = shape[0];
  const [hTop, , lTop] = shape.at(-1);
  const spread = spin(h0, hTop) || 70;
  const a = stormAnchors(c, fit, spread);
  // The light keeps its distance from the mass, however pale the sky behind it has become.
  const litLight = Math.max(a.light + (fit.span ?? 0.3), lTop);
  const scale = (a.litHue - a.hue) / spread;
  // The rotation towards the light, and the shape's own saturation, are saved for the openings: the
  // dark body stays the family's cloud, in its hue and at its saturation, and only the light inside
  // turns. `turnAt` puts almost all of the move into the top of the ramp (its exponent is fit.turn).
  const turnAt = (u) => clamp01(u) ** (fit.turn ?? 2.2);
  const at = (h, s, l) => {
    const u = (l - l0) / (lTop - l0);
    const k = turnAt(u);
    return toHex(a.hue + spin(h0, h) * scale * k, a.sat + (s - a.sat) * k, a.light + u * (litLight - a.light));
  };
  return {
    key: `${a.hue}|${a.sat}|${a.light.toFixed(3)}|${a.litHue}`,
    tones: shape.map(([h, s, l]) => at(h, s, l)),
    // The foreground shoulders keep their share of the mass's own darkness, so they stay the darkest
    // thing in the picture whether the sky behind is night or dusk.
    deep: colours.deep.map(toHsl).map(([h, s, l]) => toHex(a.hue + spin(h0, h) * scale, s, a.light * (l / l0))),
    flash: lit(colours.flash, hTop, a, scale, h0),
    bolt: lit(colours.bolt, hTop, a, scale, h0),
  };
}
// The lightning's own light: its hue follows the scene with the rest, its paleness is the shape's.
const lit = (hex, hTop, a, scale, h0) => {
  const [h, s, l] = toHsl(hex);
  return toHex(a.hue + (spin(h0, hTop) + spin(hTop, h)) * scale, s, l);
};

// --- Fitting the tall cloud to the family it stands in ---------------------------------------------
// The tall cloud has no colours of its own either, and it needs none: it is made of the same water as
// the deck below it and the puffs beside it, so it is painted in a ramp built from the **family's own
// cloud colours** — `cloudShade` at the dark end, `cloud` at the lit end — and those two already move
// with the light of the moment in every family. So the cloud is pale and blue-shadowed over a day
// cruise, pink over a warm dusk, and right over the islands or over any look nobody has drawn yet,
// with nothing added to any family's colour set.
//
// `fit` says how far the ramp reaches past those two colours: `deep` how much darker than the
// family's shade its darkest tone is (a tower is denser than a puff), `lift` how much lighter than
// the family's cloud its lit flank is, and `span` the least lightness it keeps from end to end, so
// the banding still reads in a family whose cloud and shade sit close together.
//
// The anchors are rounded first, like the storm's: a light's slow crossfade then rebuilds the ramp a
// handful of times instead of sixty times a second, and nothing is rewritten in between.
const ANVIL_FIT_STEP = Object.freeze({ hue: 6, light: 0.02, sat: 0.03 });
// The two ends of the ramp, rounded — and the key that says whether the ramp has to be built again
// at all. Cheap on purpose: the drawing works this out every frame it shows and builds the seven
// colours only when this has really changed.
export function anvilAnchors(c, fit = {}) {
  const shade = colourOr(c?.cloudShade, colourOr(c?.cloud, '#9FB2C8'));
  const cloud = colourOr(c?.cloud, shade);
  const [hShade, sShade, lShade] = toHsl(shade);
  const [hCloud, sCloud, lCloud] = toHsl(cloud);
  // A colour with no saturation has no hue to speak of (white cloud over the islands by day), so the
  // ramp keeps the other end's hue rather than rotating the mid tones through it and coming out green.
  const h0 = toStep(sShade < 0.03 && sCloud >= 0.03 ? hCloud : hShade, ANVIL_FIT_STEP.hue);
  const h1 = toStep(sCloud < 0.03 && sShade >= 0.03 ? hShade : hCloud, ANVIL_FIT_STEP.hue);
  const s0 = toStep(sShade, ANVIL_FIT_STEP.sat);
  const s1 = toStep(sCloud, ANVIL_FIT_STEP.sat);
  const span = fit.span ?? 0.2;
  let top = clamp01(lCloud + (fit.lift ?? 0.03));
  let bottom = Math.min(lShade - (fit.deep ?? 0.04), top - span);
  // A family whose cloud colours sit against the bottom of the scale (nothing in the game today, but
  // the data allows it) would have the whole ramp collapse into one near-black: clamping the dark end
  // alone throws the span away. So where there is no room below, the ramp takes it above instead, and
  // where there is no room either way it spreads over everything there is. Seven tones, always.
  if (bottom < 0) { bottom = 0; top = Math.min(1, Math.max(top, span)); }
  if (top - bottom < span) bottom = Math.max(0, top - span);
  return { h0, h1, s0, s1, top: toStep(top, ANVIL_FIT_STEP.light), bottom: toStep(bottom, ANVIL_FIT_STEP.light) };
}
export const anvilRampKey = (a) => `${a.h0}|${a.s0}|${a.bottom.toFixed(3)}|${a.h1}|${a.s1}|${a.top.toFixed(3)}`;
// The seven tones themselves, from anchors: darkest first. Takes the anchors, never a colour set, so
// there is nothing to guess about what it was handed.
export function anvilTones(a) {
  const tones = [];
  for (let i = 0; i < ANVIL_TONES; i++) {
    const u = i / (ANVIL_TONES - 1);
    tones.push(toHex(a.h0 + spin(a.h0, a.h1) * u, a.s0 + (a.s1 - a.s0) * u, a.bottom + (a.top - a.bottom) * u));
  }
  return tones;
}
// The whole thing from a scene's colours, for the tests and the tools.
export function anvilRamp(c, fit = {}) {
  const a = anvilAnchors(c, fit);
  return { key: anvilRampKey(a), tones: anvilTones(a) };
}

// Builds one <path> per run of pieces that share a tone (and an opacity), in the order given: the
// z-order IS this picture — the darkest cloud in front of the light — so nothing is ever merged
// across a change of tone. Gives the nodes back with the tone each is painted in, for the drawing.
function paintRuns(make, parent, pieces) {
  const runs = [];
  for (const piece of pieces) {
    const key = `${piece.part}|${piece.deep ?? ''}|${piece.tone ?? ''}|${piece.opacity ?? ''}`;
    const last = runs.at(-1);
    if (last && last.key === key) last.d += piece.d;
    else runs.push({ key, d: piece.d, tone: piece.tone, deep: piece.deep, opacity: piece.opacity, part: piece.part });
  }
  return runs.map((r) => ({
    node: make('path', r.opacity === undefined ? { d: r.d } : { d: r.d, opacity: R1(r.opacity) }, parent),
    tone: r.tone, deep: r.deep, part: r.part,
  }));
}

// Builds the tableaux, hidden until they show. make/n as windscreen-art.js's; defs for the
// gradients; places.tableau: the group they go in (over the sea of clouds and the cirrus).
// **Every node this module keeps is named tabAnvil…, tabStorm… or tabFighters…**: `n` is one bag shared with the
// everyday sky, which already keeps its far-off lightning glow as `n.storm` (src/sky-details.js),
// and tableauxArt runs after detailsArt. A plain `n.storm` here silently took that glow's group
// away from it on every flight and then let drawDetails write the lightning's level and transform
// on to the tableau.
export function tableauxArt(make, n, t, defs, places) {
  if (!t) return;
  // Nothing is built for a tableau no flight can get (`flights` 0): the shared file ships both that
  // way until a flight claims them, and the developer switch (?tableau=) raises it before the art
  // is built, so the preview still works.
  if (t.anvil && (t.anvil.flights ?? 0) > 0) {
    n.tabAnvil = make('g', { display: 'none' }, places.tableau);
    // Every piece in order, runs of one tone sharing a <path>: the z-order is what makes this
    // picture (the shelf behind, the masses stepping back into the sky, the tower in front of them,
    // the shaded base and the far cell last), so nothing is ever merged across a change of tone.
    // The rainbow cap goes in between the tower and the crown that hides its foot.
    const layers = anvilLayers({ front: t.anvil.front !== false });
    n.tabAnvilTones = paintRuns(make, n.tabAnvil, layers.behind);
    // The shimmer, under the crown lobes so its foot is hidden by them: thin crescents lying along
    // the cap's rim, outermost first, each fainter than the one inside it. Its own group: one
    // opacity switches the whole thing on, and `cap: 0` takes it away. Its colours are its own and
    // nothing else in the drawing has a fixed colour at all (capBands above says why).
    // Nothing of the cap is built at all for a family that has switched it off: seven paths that can
    // never show are seven paths the browser keeps for nothing. (`chance` is the flight's own and
    // cannot be known here, so a cap that is merely rare is still built.)
    const capOn = t.anvil.cap && t.anvil.cap.on !== false;
    if (capOn) {
    n.tabAnvilCap = make('g', { transform: `translate(${ANVIL_CAP_AT[0]} ${ANVIL_CAP_AT[1]})`, display: 'none' }, n.tabAnvil);
    const { width = 84, height = 34, bands = 6, reach, fade, opacity = 0.6 } = t.anvil.cap ?? {};
    // The hood first, as cloud: no colour of its own, painted from the family's own cloud colours
    // with the rest of the drawing, one step below the tower's lit flank. It has to be LIGHTER than
    // the crown it sits on, because a hood this high is thin and catches the most light there is —
    // but at the lit flank itself it comes out pure white over a day cruise and reads as a separate
    // pale lens laid on the top, so it takes the step below. It rides in tabAnvilTones with
    // everything else but lives inside the cap's group, so `cap: 0` takes the hood away with the
    // shimmer and the tower stands bare.
    //
    // **It is OPAQUE, like everything else here made of water.** `cap.opacity` belongs to the
    // shimmer and to nothing else, so it goes on a group of its own inside this one. Hung on the
    // whole cap it drew the hood at six tenths over the sky, which came out paler and bluer than
    // the cloud the hood sits on — and this drawing has learnt twice what a half-see-through piece
    // reads as: the sky's bands run straight through it and a critic calls it glass or a stain.
    n.tabAnvilTones.push({ node: make('path', { d: capHood(width, height) }, n.tabAnvilCap), tone: ANVIL_CAPS.tower - 1, part: 'cap' });
    const shimmer = make('g', { opacity: R1(opacity) }, n.tabAnvilCap);
    for (const band of capBands(width, height, bands, reach, fade)) {
      make('path', { d: band.d, fill: band.fill, 'fill-opacity': band.strength }, shimmer);
    }
    }
    n.tabAnvilTones.push(...paintRuns(make, n.tabAnvil, layers.front));
  }
  if (t.storm && (t.storm.flights ?? 0) > 0) {
    const cfg = t.storm;
    n.tabStorm = make('g', { display: 'none' }, places.tableau);
    // The formation is cut off along a straight line, as a storm's base is. The deep foreground
    // shoulders are drawn AFTER the clip so they hang below it and break that line.
    make('rect', { x: -1600, y: -600, width: 3200, height: 600 + STORM_BASE_Y }, make('clipPath', { id: 'tab-storm-base' }, defs));
    const body = make('g', { 'clip-path': 'url(#tab-storm-base)' }, n.tabStorm);
    const opts = { lift: Math.round(cfg.lift ?? 0), light: Math.round(cfg.light ?? 0), ember: Math.round(cfg.ember ?? -3) };
    // Every piece in order, runs of one tone sharing a <path>: the z-order is what makes this
    // picture (dark in front of light), so nothing is ever merged across a change of tone. The
    // openings go down twice, an ember and the light over it; `tabStormOpen` are the groups an
    // event lifts, and nothing else in the cloud ever moves.
    n.tabStormTones = [];
    n.tabStormOpen = [];
    for (const layer of stormLayers(opts)) {
      n.tabStormTones.push(...paintRuns(make, body, layer.ember ?? layer.pieces));
      if (!layer.ember) continue;
      const up = make('g', { opacity: 0 }, body);
      n.tabStormOpen.push(up);
      n.tabStormTones.push(...paintRuns(make, up, layer.pieces));
    }
    // The innermost band, a small extra kick at the heart of the low opening, held to FLASH_SAFE's
    // own cap. The bars and the cut-in cloud come after it, so the opening keeps its broken edges.
    n.tabStormFlash = make('path', { d: stormFlashD(), opacity: 0 }, body);
    n.tabStormTones.push(...paintRuns(make, body, stormAfter(opts)));
    // The near-black lumps that hung in front of the base are off (Remy, 18 Nov: "i dont like the 3
    // small dark clouds in the front, i dont think they are necessary"). There were four; he counted
    // the three he could see. They are data rather than gone, so he can have them back with a number.
    n.tabStormDeep = cfg.front === true ? paintRuns(make, n.tabStorm, stormFrontD()) : [];
    // The lit haze under the base is the opening's own light spilling downwards, so it goes down
    // with the openings and comes up with them: an ember below, the full wash over it.
    n.tabStormHaze = paintRuns(make, n.tabStorm, stormHazeD(opts));
    const hazeUp = make('g', { opacity: 0 }, n.tabStorm);
    n.tabStormOpen.push(hazeUp);
    n.tabStormHaze.push(...paintRuns(make, hazeUp, stormHazeD({ ...opts, ember: 0 })));
    // The bolts: a thin trunk with a wider faint line under it, and thinner branches.
    const width = cfg.bolt?.width ?? 2.4;
    n.tabStormBolts = [];
    for (let i = 0; i < BOLT_FORKS; i++) {
      const { trunk, branch } = boltFork(i);
      const node = make('g', { display: 'none' }, n.tabStorm);
      const line = (d, w, o) => make('path', { d, fill: 'none', 'stroke-width': R1(w), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': o }, node);
      n.tabStormBolts.push({ node, lines: [line(trunk, width * 2.6, 0.26), line(trunk, width, 1), line(branch, width * 0.62, 0.85)] });
    }
    // The city ribbon on top, so its lights show through the lit haze. Its own group: one opacity
    // takes it away where the floor below is a sea of clouds instead of the ground.
    n.tabStormCity = make('g', {}, n.tabStorm);
    n.tabStormCityParts = cityRibbon(cfg.colours?.city ?? ['#E9A85E']).map(({ d, colour, opacity }) =>
      make('path', { d, fill: colour, opacity: R1(opacity) }, n.tabStormCity));
  }
  if (t.fighters && (t.fighters.flights ?? 0) > 0) fightersArt(make, n, t.fighters, defs, places.near ?? places.tableau);
}

// --- The drawing --------------------------------------------------------------------------------------
// From the frame's settings (p.tableaux) with the windscreen's set/show/R and the light's colours.
// Only what shows is written; no group costs anything while it is off.
export function drawTableaux(n, p, c, h) {
  const { set, show, R } = h;
  const s = p.tableaux;
  if (n.tabAnvil) {
    const a = s?.anvil;
    if (show(n.tabAnvil, a ? a.amount : 0)) {
      set(n.tabAnvil, 'transform', `translate(${R(a.at)} ${R(a.y)}) scale(${(a.side * a.scale).toFixed(3)} ${a.scale.toFixed(3)})`);
      // Every tone is rebuilt from the FAMILY'S OWN CLOUD colours (anvilRamp above), so the same
      // cloud belongs over a blue cruise, over a warm dusk and over the islands without anyone
      // choosing a colour and without a single colour of its own. Worked out only when those two
      // colours have really moved: they are rounded first, so a light's slow crossfade redoes this
      // a handful of times, not sixty times a second.
      const anchors = anvilAnchors(c, a.fit ?? undefined);
      const key = anvilRampKey(anchors);
      if (n.tabAnvilRamp !== key) {
        n.tabAnvilRamp = key;
        const tones = anvilTones(anchors);
        for (const part of n.tabAnvilTones) set(part.node, 'fill', tones[part.tone]);
      }
      // On or off, never in between: `cap.opacity` is already on the shimmer's own group inside
      // this one, and the hood under it is cloud and stays opaque. There may be no cap group at
      // all, for a family that switched it off before the art was built.
      if (n.tabAnvilCap) show(n.tabAnvilCap, a.cap > 0 ? 1 : 0);
    }
  }
  if (n.tabStorm) {
    const t = s?.storm;
    if (show(n.tabStorm, t ? t.amount : 0)) {
      set(n.tabStorm, 'transform', `translate(${R(t.at)} ${R(t.y)}) scale(${(t.side * t.scale).toFixed(3)} ${t.scale.toFixed(3)})`);
      // Every tone is rebuilt from the sky the storm is standing in (stormRamp above), so the same
      // storm belongs under a deep night, under a dusk and under any family without anyone choosing
      // a colour. Worked out only when the scene has really moved: the anchors are rounded first, so
      // a light's slow crossfade redoes this a handful of times, not sixty times a second.
      const ramp = stormRamp(t.colours, c, t.fit ?? undefined);
      if (n.tabStormRamp !== ramp.key) {
        n.tabStormRamp = ramp.key;
        for (const part of n.tabStormTones) set(part.node, 'fill', ramp.tones[part.tone]);
        for (const part of n.tabStormHaze) set(part.node, 'fill', ramp.tones[part.tone]);
        for (const part of n.tabStormDeep) set(part.node, 'fill', ramp.deep[part.deep]);
        set(n.tabStormFlash, 'fill', ramp.flash);
        for (const b of n.tabStormBolts) for (const line of b.lines) set(line, 'stroke', ramp.bolt);
      }
      // The light inside, and the only thing in the cloud that moves: the openings come up from
      // their ember to the light Remy approved and fade back, with a small extra kick at the heart
      // held to FLASH_SAFE's cap. In their own steps, not R's tenths: a tenth at a time would be
      // the hard onset FLASH_SAFE.rise exists to smooth away.
      for (const up of n.tabStormOpen) set(up, 'opacity', t.open);
      set(n.tabStormFlash, 'opacity', t.glow);
      // The city ribbon: gone where the floor below is a sea of clouds rather than the ground.
      set(n.tabStormCity, 'opacity', t.city ?? 1);
      // One pre-drawn fork at a time, fading out on its own within about a second.
      n.tabStormBolts.forEach((b, i) => {
        const on = t.bolt && t.bolt.fork === i ? t.bolt.opacity : 0;
        set(b.node, 'display', on > 0 ? 'inline' : 'none');
        if (on > 0) set(b.node, 'opacity', on);
      });
    }
  }
  if (n.tabFighters) drawFighters(n, s?.fighters ?? null, c, h);
}

// --- The rules (the data checker) -----------------------------------------------------------------------
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const inRange = (v, lo, hi) => isNum(v) && v >= lo && v <= hi;
const pair = (v, lo = -Infinity) => Array.isArray(v) && v.length === 2 && v.every(isNum) && v[0] >= lo && v[1] >= v[0];
const isColour = (v) => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
// The colours the fighters are painted in (their haze and half their smoke's are the sky's own).
const FIGHTER_COLOURS = ['body', 'glow', 'core', 'hot', 'burn', 'flame', 'smoke'];
// Pale lilac, never white: it must still have a colour of its own (one channel clearly below the
// brightest) and must not be at the very top of the scale. #F2D6F3 passes, #FFFFFF does not.
function isPale(v) {
  if (!isColour(v)) return false;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(v.slice(at, at + 2), 16));
  return Math.min(r, g, b) <= 0xEE && Math.max(r, g, b) - Math.min(r, g, b) >= 8;
}
// What every tableau shares: when it may show and on how many flights.
function whenProblems(c, at, need) {
  need(inRange(c.flights, 0, 1), `${at}.flights should be 0 to 1 (the share of flights that get it)`);
  need(Array.isArray(c.phases) && c.phases.length > 0 && c.phases.every((p) => PHASES.includes(p)), `${at}.phases should list phases of src/phases.js`);
  need(pair(c.at, 0), `${at}.at should be [earliest, latest] seconds of cruise`);
  need(inRange(c.seconds, 20, 3600), `${at}.seconds should be 20 to 3600 (how long it shows)`);
  need(inRange(c.fade, 2, 120), `${at}.fade should be 2 to 120 s (it must never pop)`);
}
// And what one that stands somewhere (the two clouds) adds: where, and how big.
function commonProblems(c, at, need) {
  whenProblems(c, at, need);
  need(pair(c.off, 120) && c.off[1] <= 900, `${at}.off should be [nearest, furthest] px from the middle, 120 to 900 (to one side, never ahead)`);
  need(pair(c.size, 0.05) && c.size[1] <= 3, `${at}.size should be [smallest, biggest], 0.05 to 3`);
  need(inRange(c.grow ?? 0, 0, 1), `${at}.grow should be 0 to 1 (how much bigger it gets while it shows)`);
  // Its mass must stay off the nose, at the biggest it ever grows, whichever side it stands.
  if (pair(c.off, 120) && pair(c.size, 0.05) && inRange(c.grow ?? 0, 0, 1) && MASS[at]) {
    const reach = Math.max(-MASS[at][0], MASS[at][1]) * c.size[1] * (1 + (c.grow ?? 0));
    need(c.off[0] >= reach, `${at}.off should start at ${Math.ceil(reach)} px or more: nearer than that its ${at === 'storm' ? 'lit heart, where the bolts fall,' : 'tower'} would sit across the nose at the biggest it grows (a crew gives a storm a wide berth)`);
  }
}
// The rules for scene1/tableaux.json (merged: the shared file's, a family's and a flight's own).
export function tableauxProblems(shared, name, overrides = []) {
  if (shared === null || shared === undefined) return [];
  if (!isObj(shared)) return [`${name}: should be an object of tableaux`];
  const out = [];
  for (const k of Object.keys(shared)) if (k !== 'about' && !TABLEAUX.includes(k)) out.push(`${name}: ${k} is not a tableau (${TABLEAUX.join(', ')})`);
  for (const [o, at] of overrides) {
    if (o === undefined) continue;
    if (!isObj(o)) { out.push(`${at}: tableaux should be an object`); continue; }
    for (const k of Object.keys(o)) if (!TABLEAUX.includes(k)) out.push(`${at}: tableaux.${k} is not a tableau`);
  }
  const all = [[shared, name], ...overrides.filter(([o]) => isObj(o))];
  const t = resolveTableaux(shared, ...all.slice(1).map(([o]) => o));
  const where = all.map(([, at]) => at).join(' + ');
  const need = (ok, what) => { if (!ok) out.push(`${where}: ${what}`); };
  if (t.anvil) {
    const c = t.anvil;
    commonProblems(c, 'anvil', need);
    need(inRange(c.daylight, 0, 1), 'anvil.daylight should be 0 to 1 (how much daylight it needs: it is a daytime cloud)');
    need(isObj(c.cap), 'anvil.cap should give the rainbow cap');
    if (isObj(c.cap)) {
      need(inRange(c.cap.chance, 0, 1), 'anvil.cap.chance should be 0 to 1 (not every tall cloud wears one)');
      need(inRange(c.cap.opacity, 0, 0.8), 'anvil.cap.opacity should be 0 to 0.8 (soft: iridescence is pastel, not neon)');
      // The cap's foot is a flat line 2 x width long and the crown has to cover it end to end, or its
      // bottom edge shows and the cap reads as a sticker rather than a hood. The crown is a narrow
      // dome since the 19 Nov redraw, so the ceiling here is what that crown can carry, not what the
      // old wide flat one could. A test walks the foot at the width the file ships; this is what
      // stops a family or a flight overriding it past the crown.
      need(inRange(c.cap.width, 30, 95) && inRange(c.cap.height, 10, 120), 'anvil.cap: width 30 to 95, height 10 to 120 (design units; wider than 95 and the crown no longer hides the cap\u2019s flat foot)');
      // Five is the FLOOR, not a taste: under it the colours no longer come round again and the cap
      // is a short one-way ramp, which is the bow the redraw was for (a test walks every allowed
      // value and holds it). Eight is where CAP_COLOURS runs out.
      need(Number.isInteger(c.cap.bands) && c.cap.bands >= 5 && c.cap.bands <= 8, 'anvil.cap.bands should be 5 to 8 (under 5 the colours stop coming round again and it is a one-way ramp)');
      // How deep in from the rim the shimmer reaches, and how much strength it has lost by then.
      // `reach` past 0.8 and the bands run all the way to the middle of the cap, which is a filled
      // dome again; `fade` of 0 and every band is as strong as the one at the rim, which is the
      // ranked arc the redraw was for.
      // 0.7 is where the innermost band, once its own thickness wobble is counted, still stops well
      // short of the middle of the cap. Past it the band reaches the clamp at the centre and the
      // cap is a filled dome again — which the checker used to allow at its own ceiling, and no
      // test caught, because the tests only ever drew the shipped 0.6.
      if (c.cap.reach !== undefined) need(inRange(c.cap.reach, 0.15, 0.65), 'anvil.cap.reach should be 0.15 to 0.65 (how far in from the rim the shimmer reaches; past 0.65 the innermost band reaches the middle and it is a filled dome again)');
      // 0.3, not 0.2. The drawing's own rule is that the band at the hood's edge is clearly fainter
      // than the one at the crown — by more than a fifth — so there is never a crisp coloured arc
      // against the sky. At exactly 0.2 the two are a fifth apart and no more, which is the rule
      // failing: the checker said yes and the test said no. A corners test now walks both ends.
      if (c.cap.fade !== undefined) need(inRange(c.cap.fade, 0.3, 0.95), 'anvil.cap.fade should be 0.3 to 0.95 (how much strength is lost from the rim outwards; under 0.3 the hood\u2019s edge carries a coloured arc nearly as strong as the crown\u2019s)');
    }
    need(typeof (c.front ?? true) === 'boolean', 'anvil.front should be true or false (the shaded lobes at the foot of the tower)');
    // How its ramp reaches past the family's own cloud colours. It has no colours of its own at all,
    // so there is nothing here to pick a colour with: only how far the banding spreads.
    need(c.fit === undefined || isObj(c.fit), 'anvil.fit should say how its tones reach past the family’s own cloud colours');
    if (isObj(c.fit)) {
      need(inRange(c.fit.deep ?? 0.04, 0, 0.3), 'anvil.fit.deep should be 0 to 0.3 (how much darker than the family’s cloud shade its darkest tone is)');
      need(inRange(c.fit.lift ?? 0.03, 0, 0.15), 'anvil.fit.lift should be 0 to 0.15 (how much lighter than the family’s cloud its lit flank is)');
      need(inRange(c.fit.span ?? 0.2, 0.1, 0.6), 'anvil.fit.span should be 0.1 to 0.6 (the least lightness it keeps from end to end, so the banding still reads)');
    }
  }
  if (t.storm) {
    const c = t.storm;
    commonProblems(c, 'storm', need);
    need(inRange(c.night, 0, 1), 'storm.night should be 0 to 1: the most daylight it will show in (it is a night storm)');
    need(isObj(c.glow), 'storm.glow should give the light inside the cloud');
    if (isObj(c.glow)) {
      const g = c.glow;
      need(inRange(g.peak, 0, FLASH_SAFE.peak), `storm.glow.peak should be at most ${FLASH_SAFE.peak} (flash-safe)`);
      need(isNum(g.rise) && g.rise >= FLASH_SAFE.rise, `storm.glow.rise should be at least ${FLASH_SAFE.rise} s (flash-safe: never a hard flash)`);
      need(isNum(g.fall) && g.fall >= FLASH_SAFE.fall, `storm.glow.fall should be at least ${FLASH_SAFE.fall} s`);
      // Up to STORM_MAX_PULSES, not FLASH_SAFE.pulses: what binds is flashes a second, and
      // STORM_MIN_PULSE_GAP spreads four of them over at least 1.8 s (see the note by it).
      need(Number.isInteger(g.pulses) && g.pulses >= 1 && g.pulses <= STORM_MAX_PULSES, `storm.glow.pulses should be 1 to ${STORM_MAX_PULSES} (the pulses an event flickers with)`);
      need(isNum(g.gap) && g.gap >= FLASH_SAFE.gap, `storm.glow.gap should be at least ${FLASH_SAFE.gap} s (the sums hold it to ${STORM_MIN_PULSE_GAP} s anyway: never more than two pulses in a second)`);
      need(pair(g.every, STORM_MIN_EVERY), `storm.glow.every should be [min, max] seconds between bursts, at least ${STORM_MIN_EVERY} (flash-safe)`);
      need(inRange(g.chance, 0, 1), 'storm.glow.chance should be 0 to 1');
    }
    need(isObj(c.bolt), 'storm.bolt should give the forked bolts');
    if (isObj(c.bolt)) {
      need(inRange(c.bolt.opacity, 0, BOLT_MAX), `storm.bolt.opacity should be 0 to ${BOLT_MAX}`);
      need(inRange(c.bolt.seconds, 0.2, BOLT_MAX_SECONDS), `storm.bolt.seconds should be 0.2 to ${BOLT_MAX_SECONDS} (gone within about a second)`);
      need(inRange(c.bolt.chance, 0, 1), 'storm.bolt.chance should be 0 to 1 (most bursts are the cloud lighting up, no bolt)');
      need(inRange(c.bolt.width, 0.5, 4), 'storm.bolt.width should be 0.5 to 4 px (a thin line, never a sheet of light)');
    }
    need(isObj(c.city), 'storm.city should give the city ribbon below it');
    if (isObj(c.city)) need(inRange(c.city.opacity, 0, 1), 'storm.city.opacity should be 0 to 1 (and city.on false takes the ribbon away)');
    // Six to eight tones in play, never one flat mauve: the ramp is eleven, from "melts into the
    // sky" to the pale lilac of the openings. `lift` moves the cloud body along it and `light` the
    // openings, so -2 and -2 is the quiet giant without a line of code.
    need(Array.isArray(c.colours?.tones) && c.colours.tones.length === STORM_TONES && c.colours.tones.every(isColour),
      `storm.colours.tones should be ${STORM_TONES} colours #RRGGBB, darkest first: the shape of the picture, as it looks in a deep night sky (what it is really painted in is rebuilt from the scene)`);
    need(Array.isArray(c.colours?.deep) && c.colours.deep.length === 2 && c.colours.deep.every(isColour),
      'storm.colours.deep should be 2 colours #RRGGBB: the foreground shoulders, deeper than the sky');
    need(Array.isArray(c.colours?.city) && c.colours.city.length >= 1 && c.colours.city.every(isColour),
      'storm.colours.city should be the ribbon\u2019s warm colours as #RRGGBB');
    need(isPale(c.colours?.flash) && isPale(c.colours?.bolt), 'storm.colours.flash and .bolt should be a pale colour of their own as #RRGGBB, never white or near-white (the moving light)');
    need(Number.isInteger(c.lift ?? 0) && inRange(c.lift ?? 0, -4, 2), 'storm.lift should be a whole number -4 to 2 (the cloud body along the ramp)');
    // How far down the ramp the openings sit between events: the storm is dark at rest and its light
    // is an event (Remy, 16 Nov). Not so far down that the openings stop being the lightest thing,
    // or there is no ember left to see and the shape goes unreadable in a still.
    need(Number.isInteger(c.ember ?? -3) && inRange(c.ember ?? -3, -5, 0), 'storm.ember should be a whole number -5 to 0 (how far the openings fall back between events: 0 is lit the whole time, -5 puts them out altogether)');
    // (-3, not -4: at -4 the openings' lightest tone falls to the cloud body's own cap and the
    // picture stops being dark outside and bright inside, which is the whole of it.)
    need(Number.isInteger(c.light ?? 0) && inRange(c.light ?? 0, -3, 1), 'storm.light should be a whole number -3 to 1 (the lit openings along the ramp; below that they stop being the lightest thing in the picture)');
    // How closely its colours follow the sky it stands in (stormRamp): it has none of its own.
    need(c.fit === undefined || isObj(c.fit), 'storm.fit should say how its colours follow the sky it stands in');
    if (isObj(c.fit)) {
      need(inRange(c.fit.mass ?? 0.6, 0, 1), 'storm.fit.mass should be 0 to 1 (where in the sky its mass takes its colour: 0 the band above it, 1 the band at the horizon)');
      need(inRange(c.fit.above ?? 0.04, 0, 0.25), 'storm.fit.above should be 0 to 0.25 (how much lighter than that sky its darkest tone is)');
      need(inRange(c.fit.span ?? 0.3, 0.15, 0.9), 'storm.fit.span should be 0.15 to 0.9 (the least lightness it keeps between the mass and its light, so the light always reads)');
      need(inRange(c.fit.warm ?? 0.35, 0, 1), 'storm.fit.warm should be 0 to 1 (how far a warm horizon band bends its light towards pink)');
      need(inRange(c.fit.warmMax ?? 110, 0, 180), 'storm.fit.warmMax should be 0 to 180 degrees');
      need(inRange(c.fit.body ?? 0.5, 0, 1), 'storm.fit.body should be 0 to 1 (how much of the body\u2019s hue comes from the family\u2019s cloud rather than its shade)');
      need(inRange(c.fit.turn ?? 2.2, 1, 5), 'storm.fit.turn should be 1 to 5 (how much of the turn towards the light is saved for the openings; 1 spreads it over the whole body)');
    }
    need(typeof (c.front ?? false) === 'boolean', 'storm.front should be true or false (the near-black lumps in front of the base)');
    need(c.arc === undefined || isObj(c.arc), 'storm.arc should say how the storm wakes up over its showing');
    if (isObj(c.arc)) {
      need(inRange(c.arc.rise ?? 0.3, 0.05, 0.6) && inRange(c.arc.fall ?? 0.25, 0.05, 0.6), 'storm.arc.rise and .fall should be 0.05 to 0.6 of the showing');
      need(inRange(c.arc.floor ?? 0.35, 0, 1), 'storm.arc.floor should be 0 to 1 (how awake it is when it arrives and when it goes)');
    }
  }
  if (t.fighters) {
    const c = t.fighters;
    whenProblems(c, 'fighters', need);
    need(c.seconds === FIGHTERS_SECONDS, `fighters.seconds should be ${FIGHTERS_SECONDS} (the scene plays once, whole: its flying is src/fighters.js)`);
    need(inRange(c.daylight, 0.2, 1), 'fighters.daylight should be 0.2 to 1 (the least daylight they show in: dark shapes need a bright sky behind them)');
    need(inRange(c.shimmer ?? 0, 0, 0.6), 'fighters.shimmer should be 0 to 0.6 (the hot air behind the exhausts: faint)');
    for (const k of FIGHTER_COLOURS) need(isColour(c.colours?.[k]), `fighters.colours.${k} should be a colour #RRGGBB`);
  }
  return out;
}
