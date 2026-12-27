// The weather along the route: a flight's one authored weather journey (Remy, 20 Nov 2026,
// docs/archive/2026-11-20-weather-brainstorm.md and docs/archive/2026-11-20-weather-journeys-build-plan.md). Its sea of
// clouds changes slowly along the route, as its light and its ground already do, built only from the four
// cloud states Remy kept on the contact sheet (docs/archive/2026-11-20-weather-sheet/):
//
//   dense      small, closely-packed lumps, the gaps closed (the old deck, the tag old-cloud-deck)
//   broad      today's deck: broad tops with open gaps between them
//   scattered  today's gaps about three times wider: far fewer tops, each its own shape and size
//   clear      no deck: the scenery's clear sky (windscreen.js sceneParams, the clouds.clear path)
//
// During a change only the cover moves (Remy, 20 Nov: "Cover only"): tops appear or go, each fading over
// a few seconds, and keep their shapes and size. So the tops' own kind (`tops`: small, the old deck's
// lumps, or broad, today's) changes only through a clear stretch, where no top is drawn at all (Remy's
// "Rug over the ice", 23 Nov: Reykjavík → Ilulissat's broad tops leave at the ice cap's coast and the old
// rug comes in after them); each state is how much of the deck is kept:
//
//   keep    the share of the deck's tops drawn (every row's tops are dealt into DECK_BUCKETS buckets
//           when the art is built, windscreen-art.js; a bucket is drawn while keep reaches it)
//   closed  how closed the deck's floor is between them: 1, its flat under-colour stays under the gaps
//           at any height (the old deck: never the ground between its lumps); 0, the ground far below
//           shows between them from well above the tops (src/far-ground.js deckOpen)
//
// The journey is data, in the flight's own scenery file beside its light and its ground:
//
//   "weather": {
//     "tops": "small",                       (optional: "broad", today's, if left out)
//     "card": "Dense cloud, opening over France",   (the start page's line for it; optional: none, no line)
//     "journey": [{ "state": "dense" }, { "state": "broad", "toGo": 255 }, { "state": "dense", "toGo": 160 }]
//   }
//
// the first state from the departure, each next one with the distance to go (NM) it is reached at, as the
// ground's `below` (src/far-ground.js). A change is mixed over BLEND_NM of the route before that point, so
// the state named is whole at its toGo. A state may name its own `tops` (left out: the one before's; the
// first's, weather.tops): a new kind only right after a clear state, from where its change begins
// (weatherProblems refuses any other), e.g. [{ "state": "broad" }, { "state": "clear", "toGo": 365 },
// { "state": "dense", "toGo": 345, "tops": "small" }]. The scene model draws the new kind only once every
// top of the old one has faded out (followDeck), so no top is ever seen to change its size. A state may
// also say how many NM its change takes (`blend`, WEATHER_BLEND_MIN to WEATHER_BLEND_NM; left out, the
// usual WEATHER_BLEND_NM): shorter, the clear moment between two kinds is shorter too. Repeatable: the same flight always has the same weather (nothing
// random, at draw time or anywhere).

import { distanceNm } from './route.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

export const WEATHER_STATES = Object.freeze(['dense', 'broad', 'scattered', 'clear']);
export const TOPS_KINDS = Object.freeze(['small', 'broad']);
// How many buckets each row's tops are dealt into (windscreen-art.js): the cover moves a bucket at a time.
export const DECK_BUCKETS = 8;
// Each state as a share of the tops kept and how closed the deck's floor is, by the tops' kind. Measured
// on the glass (tests/weather.test.mjs, tools/measure-deck.mjs): small tops at `broad` leave about as much
// of the deck open as today's broad deck does; `scattered` about as much as the contact sheet's
// (12d7196: today's gaps × 3). A bucket's share: 1 / DECK_BUCKETS.
export const COVER = Object.freeze({
  small: Object.freeze({ dense: [1, 1], broad: [3 / 8, 0], scattered: [2 / 8, 0], clear: [0, 0] }),
  broad: Object.freeze({ dense: [1, 1], broad: [1, 0], scattered: [5 / 8, 0], clear: [0, 0] }),
});
// A change of state is mixed over this many NM of the route (about 4 minutes at cruise), ending where the
// journey puts the new state: at least as long as the ground's own changes (far-ground.js BLEND_NM).
export const WEATHER_BLEND_NM = 30;
// The shortest a state's own `blend` may make its change: its buckets still come or go one at a time
// (a bucket every 2½ NM at 20, about 20 s at cruise, each fading over DECK_FADE_S).
export const WEATHER_BLEND_MIN = 20;
const blendOf = (j) => (Number.isFinite(j?.blend) ? j.blend : WEATHER_BLEND_NM);
// A bucket of tops fades in or out over this many flight seconds (the place along the route only says
// which buckets are drawn): slow and even, so a big near top thins away rather than blinks (the picture
// critic, 21 Nov: 4 s read as a blink); at ×4 a quarter of it.
export const DECK_FADE_S = 12;

// The resolved weather (scenery.js), or null: no journey (today's broad deck all the way).
export function resolveWeather(w) {
  if (!w || typeof w !== 'object' || !Array.isArray(w.journey) || !w.journey.length) return null;
  const first = TOPS_KINDS.includes(w.tops) ? w.tops : 'broad';
  let kind = first;
  const journey = w.journey.map((j, i) => {
    if (TOPS_KINDS.includes(j.tops)) kind = j.tops;
    return Object.freeze({ state: j.state, toGo: i === 0 ? Infinity : j.toGo, tops: kind, blend: blendOf(j) });
  });
  return Object.freeze({
    // (The departure's kind; kinds: every kind the journey draws, the departure's first.)
    tops: journey[0].tops,
    kinds: Object.freeze([...new Set(journey.map((j) => j.tops))]),
    card: typeof w.card === 'string' ? w.card : null,
    journey: Object.freeze(journey),
    // (The developer's ?weather=fading only: each bucket held at this opacity.)
    hold: Array.isArray(w.hold) && w.hold.length === DECK_BUCKETS ? Object.freeze([...w.hold]) : null,
  });
}

// The same for the scenery's weather as it is written (the systems' state keeps the file's own), resolved once.
const resolvedOnce = new WeakMap();
export function weatherOf(w) {
  if (!w || typeof w !== 'object') return null;
  if (!resolvedOnce.has(w)) resolvedOnce.set(w, resolveWeather(w));
  return resolvedOnce.get(w);
}

// The deck's cover at toGo NM to go: { keep, closed, clear } (clear: 1 where the journey has no deck at
// all). Without a journey: today's deck, all of it, open to the ground from well above it.
export function coverAt(weather, toGo) {
  if (!weather) return { keep: 1, closed: 0, clear: 0 };
  const list = weather.journey;
  // (Each state's share by its own kind of tops: a change of kind starts from clear, nothing kept.)
  const cover = (j) => COVER[j.tops ?? weather.tops][j.state];
  let [keep, closed] = cover(list[0]);
  for (const j of list.slice(1)) {
    const blend = blendOf(j);
    const k = Number.isFinite(toGo) ? smooth((j.toGo + blend - toGo) / blend) : 0;
    if (k <= 0) continue;
    const [k2, c2] = cover(j);
    keep += (k2 - keep) * k;
    // (The floor opens in the first third of an opening, while the gaps are still few and small, and
    // closes in the last third of a closing: its pale under-colour half gone over the land reads as dirty
    // haze, the picture critic, 21 Nov, so that stretch is kept short.)
    const kc = c2 < closed ? smooth(k / 0.35) : smooth((k - 0.65) / 0.35);
    closed += (c2 - closed) * kc;
  }
  // (The clear sky comes in only as the last bucket's tops go - their own fade, bucket by bucket, comes
  // first - and goes the same way: a gentle ramp over the last bucket's share, by the distance alone.)
  return { keep, closed, clear: clearAmount(keep) };
}

// The kind of tops the journey draws at toGo NM to go: the one of the latest state whose change has begun
// (a new kind's change begins from a clear state, nothing kept: the kind turns over there, unseen).
export function topsAt(weather, toGo) {
  if (!weather) return 'broad';
  let kind = weather.journey[0].tops ?? weather.tops;
  if (!Number.isFinite(toGo)) return kind;
  for (const j of weather.journey.slice(1)) if (toGo < j.toGo + blendOf(j)) kind = j.tops ?? kind;
  return kind;
}

// A new plan (a direct-to) steps the distance to go by miles at once while we fly on smoothly. The journey
// is then read at its own distance (the scene model's weatherToGo): it carries on by the distance really
// flown, `off` NM from the real distance to go, and catches up with it (weatherCatchUp), never changing the
// cover faster than the journey's own steepest change does as flown: the deck's floor and its tops move no
// more in a tick of catching up than in the steepest tick of an ordinary change.
// The journey's steepest change per NM flown, of the tops kept and of the floor's closing ({ keep, closed }):
// sampled every STEEP_STEP NM along the journey's changes, once per journey.
const STEEP_STEP = 0.05;
const steepCache = new WeakMap();
export function journeySteepest(weather) {
  if (!weather) return { keep: 0, closed: 0 };
  if (steepCache.has(weather)) return steepCache.get(weather);
  const at = weather.journey.slice(1).flatMap((j) => [j.toGo, j.toGo + blendOf(j)]);
  const out = { keep: 0, closed: 0 };
  if (at.length) {
    const [lo, hi] = [Math.min(...at) - 1, Math.max(...at) + 1];
    let was = coverAt(weather, hi);
    for (let x = hi - STEEP_STEP; x >= lo; x -= STEEP_STEP) {
      const c = coverAt(weather, x);
      out.keep = Math.max(out.keep, Math.abs(c.keep - was.keep) / STEEP_STEP);
      out.closed = Math.max(out.closed, Math.abs(c.closed - was.closed) / STEEP_STEP);
      was = c;
    }
  }
  steepCache.set(weather, Object.freeze(out));
  return out;
}
// At most this many NM caught up a NM flown (the journey runs at most twice as fast as we fly while catching up,
// so a step of the plan's 13 NM is made up in about 13 NM flown where the journey is flat, under two minutes at cruise).
export const WEATHER_CATCH_UP = 1;
// The new offset (the journey's own distance less the real distance to go) after a tick in which we flew `moved`
// NM, the journey read at `was` NM the tick before and now at `toGo` + off: off brought towards 0 by at most
// WEATHER_CATCH_UP × moved, and only as far as the cover (tops kept, floor closed) changes since `was` by no more
// than the journey's steepest change over `moved` NM (journeySteepest). Without a journey, nothing to follow: 0.
export function weatherCatchUp(weather, was, toGo, off, moved) {
  if (!weather || !Number.isFinite(off) || off === 0) return 0;
  const flown = Math.max(0, Number(moved) || 0);
  const most = Math.min(Math.abs(off), WEATHER_CATCH_UP * flown);
  if (!(most > 0)) return off;
  const steep = journeySteepest(weather);
  const from = coverAt(weather, was);
  const dir = -Math.sign(off);
  const ok = (by) => {
    const c = coverAt(weather, toGo + off + dir * by);
    return Math.abs(c.keep - from.keep) <= steep.keep * flown + 1e-12 && Math.abs(c.closed - from.closed) <= steep.closed * flown + 1e-12;
  };
  if (ok(most)) return most >= Math.abs(off) ? 0 : off + dir * most;
  let [lo, hi] = [0, most];
  for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
  return off + dir * lo;
}

// Whether the ground shows between the tops: the deck's floor open under them, and few enough of the small, closely-packed
// ones left (OPEN_SMALL, a little over what `broad` keeps); the broad tops have their open gaps at any share.
const OPEN_FLOOR = 0.05;
const OPEN_SMALL = 0.45;
export function groundSeenAt(weather, toGo) {
  const { keep, closed } = coverAt(weather, toGo);
  return closed <= OPEN_FLOOR && (topsAt(weather, toGo) === 'broad' || keep <= OPEN_SMALL);
}
// The journey's own distance as the scene model keeps it (windscreen.js weatherToGo), kept in the systems' state for what the
// crew say of the ground below (groundSeen, src/systems.js): the page draws no windscreen in a hidden tab. was: the last
// tick's { toGo, now, off, route, lat, lon }, changed in place, or null (the start, a chapter jump).
export function followJourney(was, weather, { now, route, lat, lon }) {
  if (!was) return { toGo: now, now, off: 0, route, lat, lon };
  const replanned = route !== was.route;
  const moved = replanned ? distanceNm(was, { lat, lon }) : Math.abs(now - was.now);
  let off = replanned ? was.toGo - moved - now : was.off;
  if (off !== 0) off = weatherCatchUp(weather, was.toGo, now, off, moved);
  return Object.assign(was, { toGo: now + off, now, off, route, lat, lon });
}

// How clear the sky is for a share of the tops kept: 1 with none left, 0 from the last bucket's middle on.
export const clearAmount = (keep, count = DECK_BUCKETS) => 1 - smooth(keep / (0.5 / count));
// Which buckets are drawn for a share kept: bucket b while keep reaches past its middle (the last
// bucket goes first, so a share of k keeps the k × DECK_BUCKETS first ones).
export const bucketTargets = (keep, count = DECK_BUCKETS) => Array.from({ length: count }, (_, b) => (keep * count > b + 0.5 ? 1 : 0));
// The buckets as drawn, followed towards their targets at no more than a whole fade in DECK_FADE_S
// seconds; at once on a jump (a chapter's start, a skip) or the first frame.
export function followBuckets(shown, target, dt, jumped = false) {
  if (!shown || jumped || shown.length !== target.length) return target.slice();
  const most = Math.max(0, dt) / DECK_FADE_S;
  return target.map((v, b) => shown[b] + Math.max(-most, Math.min(most, v - shown[b])));
}
// The deck as drawn: its kind of tops and its buckets ({ tops, buckets }), followed towards the kind and
// the buckets the route asks for. A new kind is drawn only once every bucket of the one drawn has faded
// out (until then the old kind's tops fade out, whatever the route asks), so no top is ever seen to change
// its size or shape; at once on a jump or the first frame.
export function followDeck(shown, tops, target, dt, jumped = false) {
  if (!shown || jumped) return { tops, buckets: target.slice() };
  if (shown.tops === tops) return { tops, buckets: followBuckets(shown.buckets, target, dt) };
  // (The tick the last old top goes, the new kind turns over with nothing drawn: its tops start the tick after.)
  const out = followBuckets(shown.buckets, target.map(() => 0), dt);
  return { tops: out.every((v) => v === 0) ? tops : shown.tops, buckets: out };
}

// The developer switch ?weather=<state> (scene1/main.js): the scenery (as loadFlight gives it) with its
// deck held at that one state the whole way, its tops' kind kept (the kind the journey draws that state
// with, where it has it: Reykjavík → Ilulissat's dense, the old rug's small lumps); anything else, the scenery as it is.
// ?weather=fading holds the deck mid-change the whole way, as a flight draws it while a bucket fades: half
// its buckets kept, one of them half faded (a flight fades one bucket at a time: each fade takes
// DECK_FADE_S, the next bucket's turn comes several times that later along the route). ?weather=fading-all
// holds every bucket half faded, never so in a flight: the dearest a fade could draw. Both to measure
// what a fade costs (tools/measure-cpu.mjs --query).
export const FADING = 'fading';
export const FADING_ALL = 'fading-all';
const HOLDS = { [FADING]: [1, 1, 1, 0.5, 0, 0, 0, 0], [FADING_ALL]: Array(DECK_BUCKETS).fill(0.5) };
export function holdWeather(scenery, state) {
  if (!scenery || !(WEATHER_STATES.includes(state) || HOLDS[state])) return scenery;
  if (HOLDS[state]) return { ...scenery, weather: { ...(scenery.weather ?? {}), journey: [{ state: 'dense' }], hold: HOLDS[state] } };
  const own = resolveWeather(scenery.weather)?.journey.findLast((j) => j.state === state);
  return { ...scenery, weather: { ...(scenery.weather ?? {}), ...(own ? { tops: own.tops } : {}), journey: [{ state }] } };
}

// The start page's line for it (the flight card): the author's own words, or null.
export const weatherCard = (weather) => weather?.card ?? null;

// The scenery file's `weather` (scenery.js sceneryProblems): its tops' kind, its card line, its journey.
export function weatherProblems(w, at) {
  if (w === undefined) return [];
  if (!w || typeof w !== 'object' || Array.isArray(w)) return [`${at} should be { "tops": ..., "card": ..., "journey": [...] }`];
  const out = [];
  if (w.tops !== undefined && !TOPS_KINDS.includes(w.tops)) out.push(`${at}.tops should be one of ${TOPS_KINDS.join(', ')} (it is ${JSON.stringify(w.tops)})`);
  // (The card may be left out: the start page then shows no weather line for it, as for a flight with no
  // journey. New York → Bermuda's stage 1 has the old rug and no words for it yet: those are Remy's.)
  if (w.card !== undefined && (typeof w.card !== 'string' || !w.card.trim())) out.push(`${at}.card should be the start page's short line for it (e.g. "Dense cloud, opening over France"), or left out`);
  else if (w.card !== undefined && w.card.length > 70) out.push(`${at}.card should be short: ${w.card.length} characters (70 at most)`);
  const list = w.journey;
  if (!Array.isArray(list) || list.length === 0) return [...out, `${at}.journey should be a list of states: [{ "state": "broad" }, { "state": "scattered", "toGo": 600 }...]`];
  // (Each state's kind of tops, as resolveWeather reads them.)
  const kinds = [];
  list.forEach((j, i) => kinds.push(TOPS_KINDS.includes(j?.tops) ? j.tops : i === 0 ? (TOPS_KINDS.includes(w.tops) ? w.tops : 'broad') : kinds[i - 1]));
  list.forEach((j, i) => {
    if (!j || typeof j !== 'object') { out.push(`${at}.journey[${i}] should be { "state": ..., "toGo": NM }`); return; }
    if (!WEATHER_STATES.includes(j.state)) out.push(`${at}.journey[${i}].state should be one of ${WEATHER_STATES.join(', ')} (it is ${JSON.stringify(j.state)})`);
    if (i === 0 && j.toGo !== undefined) out.push(`${at}.journey[0] is the departure's state: it takes no toGo`);
    if (i > 0 && !(Number.isFinite(j.toGo) && j.toGo > 0)) out.push(`${at}.journey[${i}].toGo should be the NM to go where it is reached`);
    if (j.blend !== undefined && (i === 0 || !(Number.isFinite(j.blend) && j.blend >= WEATHER_BLEND_MIN && j.blend <= WEATHER_BLEND_NM))) out.push(i === 0 ? `${at}.journey[0] is the departure's state: it takes no blend` : `${at}.journey[${i}].blend should be the NM its change takes, ${WEATHER_BLEND_MIN} to ${WEATHER_BLEND_NM} (it is ${JSON.stringify(j.blend)})`);
    const takes = blendOf(j);
    if (i > 1 && Number.isFinite(j.toGo) && Number.isFinite(list[i - 1]?.toGo) && !(j.toGo <= list[i - 1].toGo - takes)) out.push(`${at}.journey[${i}].toGo should be at least ${takes} NM nearer the arrival than the one before (${list[i - 1].toGo}): a change takes ${takes} NM`);
    if (i > 0 && j.state === list[i - 1]?.state && (j.tops === undefined || j.tops === kinds[i - 1])) out.push(`${at}.journey[${i}] is the same state as the one before (${j.state})`);
    // A new kind of tops only right after a clear state, nothing drawn (Remy, "Cover only"): no top is
    // ever seen to change its size.
    if (j.tops !== undefined && !TOPS_KINDS.includes(j.tops)) out.push(`${at}.journey[${i}].tops should be one of ${TOPS_KINDS.join(', ')} (it is ${JSON.stringify(j.tops)})`);
    else if (i > 0 && kinds[i] !== kinds[i - 1] && list[i - 1]?.state !== 'clear') out.push(`${at}.journey[${i}] changes the tops from ${kinds[i - 1]} to ${kinds[i]} straight from ${list[i - 1]?.state}: a new kind of tops comes only after a clear state, so no top is seen to change its size (Remy: "Cover only")`);
    if (i > 0 && j.state === 'clear' && j.tops !== undefined && j.tops !== kinds[i - 1]) out.push(`${at}.journey[${i}] is clear: its tops' kind goes on the state after it`);
  });
  // The climb and the descent go through the flight's own cloud layers: the journey starts and ends with
  // a deck (a flight with no cloud at all is the scenery's clouds.clear, the whole way).
  if (list[0]?.state === 'clear') out.push(`${at}.journey[0]: the departure climbs through its cloud, so it starts with a deck (no cloud at all is clouds.clear)`);
  if (list.length > 1 && list.at(-1)?.state === 'clear') out.push(`${at}.journey: the descent goes down through the arrival's cloud, so it ends with a deck`);
  return out;
}
