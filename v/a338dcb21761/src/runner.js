import { testCondition } from './screenplay.js';
import { NUDGE_LINES, COVER_LINES, HELD_LINE, correctionLine } from './lines.js';
import { CONTROLS } from './controls.js';
import { speakerKind, OTHER_TRAFFIC_EFFECT } from './speakers.js';
import { needsFor } from './systems.js';
import { aircraftOf } from './aircraft.js';

const randomPick = (lines) => lines[Math.floor(Math.random() * lines.length)];
// A callout made within this margin short of its threshold counts as on time: the speed
// display rounds, so "140" on screen can be 139.6 underneath (and "70" can be 70.4 when slowing).
const CALLOUT_TOLERANCE = 2;
// Air traffic controllers (speakers of kind atc in the speakers table, scene1/speakers.json, which
// the parsed scene hands on): after your call, one answers 2 to 5 s later, like a busy frequency.
const ATC_DELAY = [2, 5];
// Controls the player may touch freely during a wait (the radio's standby knobs).
const FREE = new Set(CONTROLS.filter((c) => c.free).map((c) => c.id));
// Controls that reset themselves (APU START): never held to the position the player set.
const MOMENTARY = new Set(CONTROLS.filter((c) => c.momentary).map((c) => c.id));
// "127.775" from a control and 127.775 from the screenplay are the same value.
const same = (a, b) => String(a) === String(b)
  || (a !== '' && b !== '' && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b)) && Number(a) === Number(b));

// What a SET says of the flight in the air (where to steer, the bumps, the go-around): nothing to do once the wheels are
// down (dropToLanding).
const IN_THE_AIR = new Set(['selectedHeading', 'selectedTurn', 'selectedVs', 'direct', 'holding', 'turbulence', 'gusty', 'gust', 'gustAtFt', 'goAroundFloorFt', 'goAround', 'ilsAgain']);

// The traffic setting stretches or shortens the gaps between life moments.
export const TRAFFIC = { calm: 2, normal: 1, busy: 0.5 };
// Two pools due together: the second waits this long, so moments don't come back to back.
const LIFE_SPACING = 20;
// A pool due while the player is busy tries again this much later.
const LIFE_RETRY = 30;
const LEAD_QUIET = 20; // s of quiet at least after a scene whose wait for its aircraft was taken off the pool's next gap

function checkTraffic(level) {
  if (!(level in TRAFFIC)) throw new Error(`Unknown traffic setting ${level}: calm, normal or busy`);
  return level;
}

// Real seconds you have for a callout once its cue shows: on time within `onTime`, then the
// captain calls it himself after `call`. A passing speed (V1, rotate, seventy knots) is a moment;
// a cue that stays on screen (positive climb, spoilers, reverse, decel) gives you longer.
const SPEED_CALLOUT = { onTime: 2, call: 3 };
const STEADY_CALLOUT = { onTime: 4, call: 5 };
export const calloutWindow = (step) => (step.cond?.key === 'speed' ? SPEED_CALLOUT : STEADY_CALLOUT);

// Speeding up (speed>=140), a little below counts; slowing down (speed<=70), a little above.
function nearlyMet(cond, state) {
  if (cond.op === '>=') return testCondition({ ...cond, value: cond.value - CALLOUT_TOLERANCE }, state);
  if (cond.op === '<=') return testCondition({ ...cond, value: cond.value + CALLOUT_TOLERANCE }, state);
  return false;
}

// The steps that wait on the player: a switch (WAIT), a YOU line, a radio call, a checklist
// challenge, the welcome announcement when it is yours.
const PLAYER_WAITS = new Set(['control', 'confirm', 'ptt']);

// "Let the crew fly": you move to the jump seat and another first officer takes your seat, with a
// voice of their own (a cast role, src/cast.js): they say your lines (radio calls, checklist
// challenges, callouts, your YOU lines, "I've got it" as they take over) in the cockpit, and your
// welcome on the PA if it was yours. Hands-on, the captain covers for you as before.
export const FO = 'FO';
export const FO_PA = 'FOPA';

// autoCover { min, max }: the captain never waits long for you. Every step that waits on you gets
// a cover, COVER line or not, after a random time between min and max seconds (never the same
// twice). A COVER longer than max is brought into that range; a shorter one stays. Off by default.
// lifePace (a flight's own, flight.json's life; none: the pools as written): spacing stretches every
// pool's gaps on this flight (as the traffic setting does), for a long cruise, and poolSpacing one
// pool's instead ({ break: 2 }); once: the pools that play at most once in the flight (["break"]: the
// captain steps out once, however long the stretch); repeatAfter (flight
// seconds) keeps an entry from playing again so soon: its pool picks another it hasn't played since,
// or, with none, stays quiet for that turn. Remembered by pool across LIFE lines (the descent's radio2
// knows what the cruise's played).
// crew: "let the crew fly" is on from the start (the player's remembered choice; setCrew below).
// skyTaken(): whether another aircraft is in the sky (src/passing-traffic.js): while one is, no life scene that points at
// one (SET sighting) starts, its pool plays another of its scenes first. Without it, never.
export function createRunner({ steps, chapters = [], checklists = {}, lifePools = {}, speakers = {}, emit, pick = (lines) => lines[0], nudgeAfter = 20, rand = Math.random, welcomeBy = 'captain', traffic = 'normal', autoCover = null, lifePace = null, crew = false, skyTaken = null }) {
  checkTraffic(traffic);
  if (autoCover && !(autoCover.min > 0 && autoCover.max >= autoCover.min)) throw new Error('autoCover needs 0 < min <= max');
  let index = 0;
  let pending = [];
  let wait = null;
  let t = 0;
  // The time control (×1, ×2, ×4) runs the flight faster, but not the player: what waits on a
  // human's reaction (the captain's takeover, nudges, reminders, the callout's window, the pace of
  // corrections) counts real seconds, rt. t is flight time: pauses, ATC's answer, life, the aircraft.
  let rt = 0;
  // With autoCover, the captain's takeover counts on its own clock, ct: real seconds while you're
  // there (as rt), flight seconds once you're away, so at ×2 or ×4 he keeps up with the aircraft as at
  // ×1 instead of letting it run ahead of the screenplay (Orly's approach call came at 0 NM at ×4).
  // You're away once he has covered AWAY_AFTER of your steps in a row with nothing from you (a
  // switch, the radio, a confirm) in between; anything from you and his takeovers count real seconds
  // again. Without autoCover, ct is rt.
  let ct = 0;
  let coveredInARow = 0; // the captain's takeovers since you last did anything
  // "Let the crew fly" (setCrew): the first officer in your seat (FO) does every task of yours, at
  // the crew's pace (CREW_BEAT flight seconds, so ×4 keeps up), saying your lines; they call the
  // callouts as their cue comes. Nothing nudges, reminds or calls you back. Anything from you (a control, a
  // confirm, the radio) hands the job back. The same takeover as above (coverFor), just sooner.
  let crewFlies = Boolean(crew);
  let phase = null; // the phase of the chapter playing (its CHAPTER step's)
  let rate = 1;
  let state = null;
  let speechId = 0;
  const CORRECTION_S = 4; // real seconds between two corrections said
  let lastCorrection = -Infinity;
  const log = [];
  // Control positions the player has set via completed WAIT steps, since the last chapter.
  let held = {};
  let lives = []; // the pools playing now, in LIFE order: { id, pool, bag, nextAt }
  // While a life entry plays: the wait it interrupted (to restore) and its pool.
  let interrupted = null; // { wait, life }
  // Held controls the player moved while a life entry played (the signs on in the chop, ahead
  // of the captain): when it ends, where they are now becomes where they are held.
  let touched = new Set();
  // True right after the captain covered a step: the next covered steps follow quickly.
  let lastCovered = false;
  // True right after a RADIO step was done (by you or the captain): an ATC answer waits a moment.
  let afterRadio = false;
  // Which of its ways the last line was said in (an ANSWER takes the same), or -1.
  let variant = -1;
  // The screenplay's own headings (a SET selectedHeading to a number, not back to NAV): while one is
  // still to come, headingDue() says so, and the arrival's vector point waits for it (src/systems.js).
  const headingSets = steps.flatMap((s, i) => (s.type === 'set' && s.key === 'selectedHeading' && s.value !== null && s.value !== '' && Number.isFinite(Number(s.value)) ? [i] : []));

  // A special flight's go-around: where the screenplay waits for it (go-around.txt's first step, WAITSYS
  // gustCame), or -1.
  const goAroundAt = steps.findIndex((s) => s.type === 'waitsys' && s.cond.key === 'gustCame');
  // And where he goes around (SET goAround): a call asked for before it is no longer yours to make once the
  // aircraft has gone around by itself.
  const goAroundSetAt = steps.findIndex((s) => s.type === 'set' && s.key === 'goAround');

  // The top of descent's hold (top-of-descent.txt's SET holding=true), and the distance to go the screenplay waits for
  // just before it, or null: holdAtTop.
  const topHoldAt = steps.findIndex((s) => s.type === 'set' && s.key === 'holding' && s.value === true);
  const topToGo = steps.slice(0, Math.max(0, topHoldAt)).findLast((s) => s.type === 'waitsys')?.cond ?? null;

  function hold(control, value) {
    if (!MOMENTARY.has(control)) held[control] = value;
  }

  // The landing's own steps begin where the screenplay waits for the wheels to touch (landing.txt's WAITSYS
  // touchdown; the last one: a go-around's second landing), or -1.
  const touchdownAt = steps.findLastIndex((s) => s.type === 'waitsys' && s.cond.key === 'touchdown');

  // effect: the line's own voice effect, only for a controller talking to other traffic (the
  // screenplay's otherTraffic, src/screenplay.js); every other line goes through its speaker's.
  function say(speaker, text, interject, effect = null) {
    const id = ++speechId;
    emit({ type: 'say', speaker, text, id, interject, ...(effect ? { effect } : {}) });
    return id;
  }

  // The aircraft's own voice (its height calls: "Fifty", "Forty"... "Retard") follows the aircraft,
  // not the conversation: the screenplay never waits for them to be said. Waiting held it back: at
  // ×2 or ×4 a line takes its real time, two or four times the flight time (the flare's six calls
  // took the aircraft from 50 ft to 34 kt on the runway before the landing roll's callouts were
  // armed); and even at ×1 a call ("Fifty." about 0.8 s, and the voices' gap) is longer than the
  // aircraft takes to the next height, so "Ten" was asked for at the touchdown. They are still said,
  // one after another in the voices' queue, each asked for at its height.
  const aircraftOutpaces = (step) => step.type === 'say' && speakerKind(speakers, step.speaker) === 'aircraft';

  // The aircraft's height calls: { i, on }, the call's step and the WAITSYS that gives it its moment. Behind a player slow
  // to answer, "One thousand" was heard at 300 ft and "Five hundred" at 65. So a height passed while the talk is
  // elsewhere (waiting for you, or between two lines) is called at once, before that talk, which goes on as it was
  // (callHeights); one passed while a line was on the air (the Tower's clearance takes 6 to 8 s) is called as that line
  // ends, within HEIGHT_S or down to half way to the next height. Later than that a call is not said at all. The
  // captain's word straight after a call ("Stable.", "Landing.") answers one that was said, and holds until the next
  // height. Someone who keeps up hears each at its own step, as written.
  const HEIGHT_S = 2;
  const heightCalls = [];
  const callOf = new Map(); // a height call's say step, or its reply's -> the call
  steps.forEach((s, i) => {
    if (s.type !== 'say') return;
    const before = steps[i - 1];
    const on = before?.type === 'waitsys' ? before : callOf.get(before)?.on;
    if (!on) return;
    if (aircraftOutpaces(s)) heightCalls.push({ i, on });
    else if (!callOf.has(before)) return;
    callOf.set(s, aircraftOutpaces(s) ? heightCalls.at(-1) : callOf.get(before));
  });
  let heights = new Map(); // a call's WAITSYS -> { met, since }: whether it holds, and when (t) the aircraft came to it, if seen
  let called = new Set(); // the calls said, ahead of the talk or at their own step
  // (A special flight comes down twice: the calls of its second approach wait for the go-around.)
  const heightsAhead = () => heightCalls.filter((c) => c.i >= index && (state.wentAround || index > goAroundSetAt || c.i < goAroundSetAt));
  function watchHeights() {
    for (const { on } of heightsAhead()) {
      const was = heights.get(on);
      const met = testCondition(on.cond, state);
      if (met !== was?.met) heights.set(on, { met, since: met && was ? t : null });
    }
  }
  const since = (call) => heights.get(call.on)?.since ?? null; // null: not there yet, or the flight began below it
  const feet = ({ on: { cond } }) => (cond.key === 'altitude' ? cond.value - (state.altitude - state.radioAlt) : cond.value); // above the ground
  function heightOver(call, reply = false) {
    if (since(call) === null) return false;
    const next = heightCalls.find((c) => c.i > call.i && feet(c) < feet(call));
    if (next && testCondition(next.on.cond, state)) return true;
    if (reply || t - since(call) <= HEIGHT_S) return false;
    return !(next && state.radioAlt > (feet(call) + feet(next)) / 2);
  }
  function callHeights() {
    if (!state) return;
    const own = wait ? wait.step : pending.length ? null : callOf.get(steps[index])?.on ?? steps[index]; // the talk is there itself: as written
    for (const call of heightsAhead()) {
      if (call.on === own || since(call) === null || called.has(call) || heightOver(call)) continue;
      called.add(call);
      say(steps[call.i].speaker, pick(steps[call.i].lines), wait !== null);
    }
  }
  // A line's turn, at its own step: whether it is not to be said (a call said already, or over; a reply to a call that was
  // not, or over). A call that is, is noted.
  function heightPast(step) {
    const call = callOf.get(step);
    if (!call || !state) return false;
    if (!aircraftOutpaces(step)) return !called.has(call) || heightOver(call, true);
    if (called.has(call) || heightOver(call)) return true;
    called.add(call);
    return false;
  }

  function next() {
    if (pending.length) return pending.shift();
    if (index < steps.length) return steps[index++];
    return { type: 'finish' };
  }

  // Once the captain has taken over, he carries on with the next covered steps sooner: after 2 s,
  // or with autoCover after its `next` range ([8, 12] s by default), so a player who is there still
  // has time to act. Lines said in between (his "Flaps three.", a controller's answer) don't end
  // the run; anything else that waits (you, a pause, the aircraft) does. With autoCover, once you're
  // away (above), every step he takes over after that same short beat, run or not, in flight seconds.
  // On the approach and the landing (the chapter's phase) he doesn't linger even then: the crew's beat
  // (as the first officer in your seat), so the approach's talk keeps up with the aircraft and its
  // height calls come at their heights (at 8 to 12 s a step, "One thousand" came at 140 to 520 ft).
  // At ×2 and ×4 the top of descent and the descent hurry the same way once you're away: each line
  // still takes its real seconds, two or four times the flight, so with 8 to 12 s between the steps
  // as well the talk fell behind the aircraft (at ×4, Paris's handover due at FL210 came at 13,300
  // to 13,800 ft, and on Nice–Orly the aircraft flew about 15 NM straight on at the vector point
  // waiting for the heading). At ×1 they keep their 8 to 12 s: the talk fits there as written.
  const QUICK_COVER = 2;
  const AWAY_AFTER = 2;
  const CREW_BEAT = [2, 4];
  const HURRY_PHASES = new Set(['approach', 'landing']);
  const HURRY_AT_SPEED = new Set(['top-of-descent', 'descent']);
  const away = () => crewFlies || (Boolean(autoCover) && coveredInARow >= AWAY_AFTER);
  const hurrying = () => HURRY_PHASES.has(phase) || (rate > 1 && away() && HURRY_AT_SPEED.has(phase));
  // autoCover.patient (a first flight: src/first-flight.js): he never drops to those 8 to 12 s; each step gets his
  // first patience, min to max, in real seconds, even with you away, so someone still reading the screen doesn't fall
  // behind and stay behind. It must never cost the flight, so not where he hurries (above), and not in the air at ×2 or
  // ×4: there each of his real seconds is two or four of the aircraft's, and on a short flight the climb's talk ran past
  // the top of descent (Nice–Innsbruck at ×4 touched down 70 to 105 km late). There he times it as on any other flight.
  const patient = () => Boolean(autoCover?.patient) && !crewFlies && !hurrying() && !(rate > 1 && state?.airborne);
  const quickCover = () => {
    if (!autoCover) return QUICK_COVER;
    if (patient()) return autoCoverTime();
    const [lo, hi] = hurrying() ? CREW_BEAT : autoCover.next ?? [8, 12];
    return lo + rand() * (hi - lo);
  };
  // At ×4 even that is not enough on a flight whose top of descent waits for the aircraft before the
  // further descent (Nice–Orly: FL330, its descent level and 12,000 ft; the others' cruise levels
  // already meet theirs): the talk after it (the clearance, the weather, the briefing, then the
  // descent's signs and checklist) takes longer in flight time than the aircraft takes from there
  // to the handover. Once you're away, that wait is not waited for and the talk goes on as the
  // descent begins, as on the other flights. At ×2 the talk fits after the wait, and it is kept;
  // a life scene's own waits (none in the top of descent today) are kept too.
  const talkFirst = () => rate >= 4 && away() && phase === 'top-of-descent' && !interrupted;

  const autoCoverTime = () => autoCover.min + rand() * (autoCover.max - autoCover.min);
  const crewBeat = () => CREW_BEAT[0] + rand() * (CREW_BEAT[1] - CREW_BEAT[0]);
  // How long this wait gives you before the captain takes over, or null: he waits.
  function coverTime(kind, step) {
    if (crewFlies && PLAYER_WAITS.has(kind)) return crewBeat();
    if (!autoCover || !PLAYER_WAITS.has(kind)) return step.cover || null;
    return step.cover && step.cover <= autoCover.max ? step.cover : autoCoverTime();
  }

  // since: flight time; sinceReal, remindAt: real time (rt); coverAt: the takeover's clock (ct).
  function block(kind, step, extra = {}) {
    const cover = coverTime(kind, step);
    if (!cover && kind !== 'speech' && kind !== 'reply') lastCovered = false;
    wait = {
      kind, step, since: t, sinceReal: rt, nudged: false,
      coverAt: cover ? ct + (!crewFlies && (lastCovered || away()) ? Math.min(cover, quickCover()) : cover) : null,
      quick: Boolean(cover && lastCovered),
      remindAt: step.remind ? rt + step.remind.every : null,
      ...extra,
    };
  }

  const repeatAfter = lifePace?.repeatAfter ?? null;
  const once = new Set(Array.isArray(lifePace?.once) ? lifePace.once : []);
  const playedOnce = new Set(); // the pools of once that have played
  // What of the flight's life plays once and has played, by name, for the saved journey (src/progress.js livedNote):
  // { once: [pools of lifePace.once], told: { story: how many of its parts } }; and given back at a start (at.lived), a
  // part counted as told then (the next one's own time runs from there), a name the flight does not have passed over.
  function lived() {
    const parts = {};
    for (const key of told.keys()) {
      const [id, k] = key.split(' ');
      const { story } = lifePools[id].marks[k];
      parts[story] = (parts[story] ?? 0) + 1;
    }
    const playing = interrupted?.life.id;
    return { once: [...new Set([...playedOnce, ...(once.has(playing) ? [playing] : [])])], told: parts };
  }
  function giveBack(was) {
    for (const id of was?.once ?? []) if (once.has(id)) playedOnce.add(id);
    for (const [id, pool] of Object.entries(lifePools)) {
      const heard = {};
      (pool.marks ?? []).forEach((m, k) => {
        if (!m?.story || !(Object.hasOwn(was?.told ?? {}, m.story))) return;
        heard[m.story] = (heard[m.story] ?? 0) + 1;
        if (heard[m.story] <= was.told[m.story]) told.set(`${id} ${k}`, t);
      });
    }
  }
  const playedAt = {}; // repeatAfter: when each pool's entries last played, { [pool]: { [entry]: t } }
  const poolIds = new Map(Object.entries(lifePools).map(([id, pool]) => [pool, id]));
  const spacingOf = (pool) => lifePace?.poolSpacing?.[poolIds.get(pool)] ?? lifePace?.spacing ?? 1;
  const lifeInterval = (pool) => (pool.min + rand() * (pool.max - pool.min)) * TRAFFIC[traffic] * spacingOf(pool);
  // A pool limited to some settings (LIFEPOOL atc 300 900 normal busy) stays quiet in the others.
  const playsNow = (pool) => !pool.settings || pool.settings.includes(traffic);

  // A life entry is a small scene: its steps run like any others, blocking on speech,
  // readbacks and switches, then a 'resume' step puts back the pause or sys wait it interrupted.
  const shuffled = (pool) => {
    const bag = pool.entries.map((_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    return bag;
  };
  const LATER = Symbol('later');
  const pointsUp = (entry) => entry.some((s) => s.type === 'set' && s.key === 'sighting');
  // A story's parts (STORY, src/screenplay.js), told in the file's order, each once a flight: what an entry's turn plays is
  // the story's next part not told yet, or null, all told. Any other entry plays itself. told: "<pool> <entry>" -> when.
  const told = new Map();
  function partOf(life, i) {
    const story = life.pool.marks?.[i]?.story;
    if (!story) return i;
    const next = life.pool.marks.findIndex((m, k) => m?.story === story && !told.has(`${life.id} ${k}`));
    return next < 0 ? null : next;
  }
  const untold = (life) => (i) => partOf(life, i) !== null;
  // Whether a scene's own wait is over: NEEDS, something of the aircraft's; a story's part, its time after the part before.
  function ready(life, i) {
    const { story, after, needs } = life.pool.marks?.[i] ?? {};
    if (needs && !(state && testCondition(needs, state))) return false;
    if (!story || !after) return true;
    const before = life.pool.marks.findLastIndex((m, k) => k < i && m?.story === story);
    return before < 0 || t - (told.get(`${life.id} ${before}`) ?? -Infinity) >= after;
  }
  // The pool's next entry: its shuffled bag in turn, a new shuffle once it is empty. With repeatAfter,
  // the next in the bag not played that recently (a new shuffle if the bag has none), or null: none.
  // Those left that point at an aircraft wait while another is in the sky (skyTaken); with nothing else left: LATER. A scene
  // not ready (NEEDS, a story's next part) keeps its turn too; with nothing else left, a new shuffle: the others play again.
  const clearOf = (life) => { const taken = Boolean(skyTaken?.()); return (i) => { const p = partOf(life, i); return (!taken || !pointsUp(life.pool.entries[p])) && ready(life, p); }; };
  function nextEntry(life) {
    const { pool } = life;
    const clear = clearOf(life);
    const played = (playedAt[life.id] ??= {});
    const fresh = (i) => { const p = partOf(life, i); return repeatAfter === null || !(p in played) || t - played[p] >= repeatAfter; };
    life.bag = life.bag.filter(untold(life)); // (a story all told has no turn left)
    const playable = (i) => fresh(i) && ready(life, partOf(life, i));
    if (!life.bag.some(playable)) life.bag = shuffled(pool).filter(untold(life));
    if (!life.bag.some(playable)) return null;
    const k = life.bag.findLastIndex((i) => fresh(i) && clear(i));
    if (k < 0) return LATER;
    const i = partOf(life, life.bag.splice(k, 1)[0]);
    played[i] = t;
    if (pool.marks?.[i]?.story) told.set(`${life.id} ${i}`, t);
    return i;
  }

  // An entry that opens by calling up the aircraft its line points at (SET sighting, then a PAUSE while it flies into
  // view): how long that takes. The line comes that much later; the pool's next turn is counted from when it would have
  // come, so its lines come about as often as before; but never sooner than LEAD_QUIET after it (or its own gap, if shorter).
  const sightLead = ([first, second]) => (first?.type === 'set' && first.key === 'sighting' && second?.type === 'pause' ? second.seconds : 0);

  function playLife(life, index) {
    const entry = life.pool.entries[index];
    life.lead = sightLead(entry);
    log.push({ t, type: 'life', pool: life.id, entry: index });
    life.nextAt = Infinity; // its next turn is planned when this entry ends
    interrupted = { wait, life };
    touched = new Set();
    pending = [...entry, { type: 'resume' }, ...pending];
    wait = null;
    run();
  }

  // A life entry's length at its worst, in flight seconds, at the flight's rate now: its pauses; each line
  // at about 80 ms a character (its longest way of saying it) and a beat after, in real time, so `rate` times
  // as long in flight time at x2 or x4; each wait on you (a radio call, a YOU line, a switch, a checklist) as
  // long as the captain may wait before covering it (its COVER, or the auto cover's longest; with neither, it
  // may never end), in real seconds too, and a controller's answer (up to ATC_DELAY's 5 s) after a radio call;
  // anything else that waits (WAITSYS), a few seconds.
  function entryLength(entry) {
    const said = (text) => (text.length * 0.08 + 1.5) * rate;
    const coverOf = (s) => {
      const c = autoCover ? (s.cover && s.cover <= autoCover.max ? s.cover : autoCover.max) : s.cover;
      return c ? c * rate : Infinity;
    };
    return entry.reduce((sum, s) => {
      if (s.type === 'pause') return sum + s.seconds;
      if (s.type === 'say') return sum + said(s.lines.reduce((a, l) => (l.length > a.length ? l : a), ''));
      if (s.type === 'radio') return sum + coverOf(s) + said(s.text) + ATC_DELAY[1];
      if (['you', 'wait', 'check'].includes(s.type)) return sum + coverOf(s) + (s.type === 'you' ? said(s.text) : 0);
      if (s.type === 'waitsys') return sum + 8;
      return sum;
    }, 0);
  }
  // The length of the entry a pool would play next, without drawing anything (a pool about to shuffle
  // again, or with none fresh: its longest entry; those that wait for a free sky left out, as nextEntry does: 0 with
  // nothing else left, as nothing is played).
  function nextLength(life) {
    const played = playedAt[life.id] ?? {};
    const fresh = (i) => { const p = partOf(life, i); return p !== null && (repeatAfter === null || !(p in played) || t - played[p] >= repeatAfter); };
    const clear = clearOf(life);
    if (life.bag.some((i) => fresh(i) && ready(life, partOf(life, i)))) {
      const k = life.bag.findLastIndex((i) => fresh(i) && clear(i));
      return k >= 0 ? entryLength(life.pool.entries[partOf(life, life.bag[k])]) : 0;
    }
    return Math.max(0, ...life.pool.entries.filter((_, i) => partOf(life, i) === i && clear(i)).map(entryLength));
  }
  // How long until a sys wait's condition comes (key<=n or key>=n), from how fast its value has been
  // moving towards it (seen tick by tick); Infinity while not known or not moving towards it.
  function secondsUntil(w) {
    const { key, op, value } = w.step.cond;
    const now = key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), state);
    if (typeof now !== 'number' || !['<=', '>='].includes(op)) return Infinity;
    const seen = w.seen;
    w.seen = { v: now, t };
    if (!seen || t <= seen.t) return Infinity;
    const change = (now - seen.v) / (t - seen.t);
    const gap = op === '<=' ? now - value : value - now;
    const closing = op === '<=' ? -change : change;
    return closing > 0 ? gap / closing : Infinity;
  }
  // Due pools play one at a time, and only in a quiet moment (a pause or waiting for the aircraft).
  // Waiting with WAITSYS … ontime=<pools>, a scene of those pools that could not be over before the
  // condition comes is not started: its pool tries again later (the other pools as ever).
  function lifeTick() {
    if (wait?.kind === 'sys' && wait.step.ontime) {
      const left = secondsUntil(wait);
      if (!interrupted) {
        for (const l of lives) {
          if (t >= l.nextAt && wait.step.ontime.includes(l.id) && playsNow(l.pool) && nextLength(l) > left) l.nextAt = t + LIFE_RETRY;
        }
      }
    }
    const due = lives.filter((l) => t >= l.nextAt);
    if (!due.length) return false;
    // A pool not playing in this traffic setting just plans its next turn.
    for (const l of due.filter((d) => !playsNow(d.pool))) l.nextAt = t + lifeInterval(l.pool);
    const playable = due.filter((d) => playsNow(d.pool));
    if (!playable.length) return false;
    // Due while the player is busy, or during another entry: try again in 30 s,
    // so it doesn't burst in the instant the next pause starts.
    if (interrupted || !['pause', 'sys'].includes(wait.kind)) {
      for (const l of playable) l.nextAt = t + LIFE_RETRY;
      return false;
    }
    const [first, ...others] = playable;
    const index = nextEntry(first);
    if (index === LATER) { first.nextAt = t + LIFE_RETRY; return false; }
    // Every entry played too recently (repeatAfter): quiet this turn.
    if (index === null) { first.nextAt = t + lifeInterval(first.pool); return false; }
    for (const l of others) l.nextAt = t + LIFE_SPACING;
    playLife(first, index);
    return true;
  }

  // The entry is over: back to the pause or sys wait it interrupted. A pause whose time
  // has passed ends now; waiting for the aircraft checks again. Returns that wait, or null.
  function resumeAfterLife() {
    const { wait: saved, life } = interrupted;
    interrupted = null;
    lastCovered = false; // back to the pause or the aircraft: a covered readback in the moment ends the run
    for (const id of touched) if (id in held && state) hold(id, state.controls[id]);
    touched = new Set();
    if (once.has(life.id)) playedOnce.add(life.id);
    const gap = playedOnce.has(life.id) ? Infinity : lifeInterval(life.pool);
    life.nextAt = t + Math.max(gap - (life.lead ?? 0), Math.min(gap, LEAD_QUIET));
    if (saved.kind === 'pause' && t >= saved.until) return null;
    if (saved.kind === 'sys' && state && testCondition(saved.step.cond, state)) return null;
    return saved;
  }

  // The captain takes over a task you didn't get to. Not a mistake: logged as "covered".
  // A YOU line (your "checklist complete", "no questions") he simply carries on from, saying nothing.
  // Your welcome announcement he makes himself, on the PA, and the flight goes on once it is over.
  function coverFor() {
    const step = wait.step;
    if (!wait.late) coveredInARow++; // (late: counted already, backFromAway)
    if (step.type === 'cl-item') { coverChecklist(step.list); return; }
    log.push({ t, type: 'covered', what: step.type === 'wait' ? step.control : step.text ?? '', ...byFo() });
    if (step.type === 'welcome') {
      lastCovered = true;
      block('speech', spoken(step), { id: say(crewFlies ? FO_PA : 'CAPTAINPA', step.text, false) });
      return;
    }
    // The first officer in your seat says your line, and the flight goes on once it is said (a
    // controller answers 2 to 5 s after the radio call ends). A switch they simply set.
    if (crewFlies && (step.type === 'radio' || step.type === 'you')) {
      if (step.type === 'radio') emit({ type: 'radio-sent' });
      lastCovered = true;
      block('speech', spoken(step), { id: say(FO, step.text, false) });
      return;
    }
    // "I've got it" once, when he takes over; the steps he carries on with he simply does. With the
    // crew flying, the first officer said it when taking your seat (setCrew).
    if (step.type !== 'you' && !wait.quick && !crewFlies) say('CAPTAIN', pick(COVER_LINES), true);
    if (step.type === 'wait') emit({ type: 'set', key: `controls.${step.control}`, value: step.value });
    lastCovered = true;
    // A readback he makes himself: the flight goes on once it is said, as with the first officer in
    // your seat (the heading a controller gave is set after it is read back, not as he starts it).
    if (step.type === 'radio') {
      emit({ type: 'radio-sent' });
      block('speech', spoken(step), { id: say('CAPTAIN', step.text, true) });
      return;
    }
    if (step.type === 'you') emit({ type: 'you-covered' }); // nothing is said, so the page is told to stop asking
    done();
  }

  // A step said aloud by the crew, waited on as speech: without its own cover or reminder, which
  // were for you.
  const spoken = (step) => ({ ...step, cover: 0, remind: null });
  // Marks a log entry done by the first officer in your seat (the crew flying), for the debrief.
  const byFo = () => (crewFlies ? { by: 'fo' } : {});

  const controlMatches = (step) => Boolean(state) && same(state.controls[step.control], step.value);

  // cover: from COVER before CHECK, how long each challenge waits for you before the captain
  // reads the rest of the checklist himself.
  function expandChecklist(id, cover) {
    const list = checklists[id];
    emit({ type: 'checklist-open', id, title: list.title, items: list.items });
    pending = [
      ...list.items.flatMap((item, i) => [
        { type: 'cl-item', list: id, index: i, challenge: item.challenge, ...(cover ? { cover } : {}) },
        { type: 'say', speaker: 'CAPTAIN', lines: [item.response] },
      ]),
      { type: 'cl-close', id },
      ...pending,
    ];
  }

  // You're away mid-checklist: the captain says he has it, then reads the rest himself, each item
  // ticked on the checklist and answered as usual. One "covered" in the log for the checklist.
  // The step after it, if covered too, follows quickly.
  function coverChecklist(id) {
    log.push({ t, type: 'covered', what: checklists[id].title, ...byFo() });
    if (!crewFlies) say('CAPTAIN', pick(COVER_LINES), true);
    // byCrew: the first officer's (the crew flying), handed back to you if you take your seat back.
    pending = pending.map((s) => {
      if (s.type === 'cl-item' && s.list === id) return { ...s, auto: true, byCrew: crewFlies };
      if (s.type === 'cl-close' && s.id === id) return { ...s, covered: true, byCrew: crewFlies };
      return s;
    });
    // The first officer in your seat reads the challenge waiting on you, then the rest as they come.
    if (crewFlies && wait?.step.type === 'cl-item') { readChallenge(wait.step); return; }
    done();
  }
  function readChallenge(step) {
    block('speech', spoken(step), { id: say(FO, step.challenge, false) });
  }

  function beginChapter(step) {
    held = {}; // the chapter's preset defines the state from here
    phase = step.phase ?? null;
    emit({ type: 'chapter', id: step.id, title: step.title, phase: step.phase ?? null });
    log.push({ t, type: 'chapter', id: step.id, phase: step.phase ?? null });
  }

  // A LIFE line: a pool already playing carries on (its shuffle and its next turn); a new one starts.
  function playPools(ids) {
    const playing = new Map(lives.map((l) => [l.id, l]));
    lives = ids.map((id) => playing.get(id) ?? { id, pool: lifePools[id], bag: [], nextAt: playedOnce.has(id) ? Infinity : t + lifeInterval(lifePools[id]) });
  }

  function run() {
    while (!wait) {
      callHeights(); // (between two lines: a height passed meanwhile first)
      const step = next();
      const answering = afterRadio;
      afterRadio = false;
      switch (step.type) {
        case 'chapter': beginChapter(step); break;
        case 'say':
          if ((step.unless && state && testCondition(step.unless, state)) || heightPast(step)) { variant = -1; break; } // late: not said (UNLESS, a height's call)
          if (answering && speakerKind(speakers, step.speaker) === 'atc') {
            // The controller answers after a pause: the line comes back once it is over.
            pending.unshift(step);
            block('reply', { type: 'reply' }, { until: t + ATC_DELAY[0] + rand() * (ATC_DELAY[1] - ATC_DELAY[0]) });
            break;
          }
          {
            const picked = pick(step.lines); // (asked for every line, an answer too: whoever picks sees each one)
            const text = step.answers && variant >= 0 ? step.lines[variant] : picked; // (ANSWER: the way that goes with the line before)
            variant = step.lines.indexOf(text);
            const others = step.otherTraffic?.[step.lines.indexOf(text)];
            const id = say(step.speaker, text, false, others ? OTHER_TRAFFIC_EFFECT : null);
            if (!aircraftOutpaces(step)) block('speech', step, { id });
          }
          break;
        case 'radio': {
          // A call with more than one way to say it (texts): one picked now, the prompt's, the readback's and the cover's.
          const call = step.texts ? { ...step, text: pick(step.texts) } : step;
          emit({ type: 'radio-prompt', text: call.text });
          block('ptt', call, { down: false });
          break;
        }
        case 'you': emit({ type: 'you-prompt', text: step.text }); block('confirm', step); break;
        case 'welcome':
          if (welcomeBy === 'me') { emit({ type: 'welcome-prompt', text: step.text }); block('confirm', step); }
          else block('speech', step, { id: say('CAPTAINPA', step.text, false) });
          break;
        case 'wait':
          if (!controlMatches(step)) { emit({ type: 'hint', control: step.control, value: step.value }); block('control', step); }
          else hold(step.control, step.value);
          break;
        case 'waitsys': if ((!state || !testCondition(step.cond, state)) && !talkFirst()) block('sys', step); break;
        case 'check': expandChecklist(step.id, step.cover); break;
        case 'cl-item':
          emit({ type: 'checklist-item', index: step.index, challenge: step.challenge });
          if (!step.auto) block('confirm', step);
          else if (crewFlies) readChallenge(step);
          break;
        case 'cl-close':
          emit({ type: 'checklist-close', id: step.id });
          if (step.covered) lastCovered = true;
          break;
        case 'sound': emit({ type: 'sound', name: step.name }); break;
        case 'loop': emit({ type: 'loop', name: step.name, on: step.on }); break;
        case 'set': emit({ type: 'set', key: step.key, value: step.value }); break;
        case 'pause': block('pause', step, { until: t + step.seconds }); break;
        case 'callout':
          if (state?.wentAround && index <= goAroundSetAt) break;
          emit({ type: 'callout-armed', id: step.id, text: step.text });
          block('callout', step, { metAt: null, metAtReal: null });
          break;
        case 'callback': if (!crewFlies) emit({ type: 'callback' }); break; // the crew flying: you're not needed
        // A cabin or captain announcement, on its own channel: the flight carries straight on.
        case 'announce': emit({ type: 'announce', id: step.id }); break;
        case 'life': playPools(step.pools); break;
        case 'resume': wait = resumeAfterLife(); break;
        case 'finish': block('finished', step); emit({ type: 'finish', log: [...log], text: step.text ?? null }); break;
        default: throw new Error(`Unknown step type ${step.type}`);
      }
    }
  }

  function done() {
    afterRadio = wait?.step.type === 'radio';
    if (wait?.kind === 'control') {
      hold(wait.step.control, wait.step.value);
      emit({ type: 'hint', control: null }); // the action is done: no more "your action"
    }
    wait = null;
    run();
  }

  function pressCallout() {
    const { step, metAt, metAtReal } = wait;
    if (wait.early) return; // already called (too soon): one entry in the log is enough
    let status;
    if (metAt === null) status = nearlyMet(step.cond, state) ? 'on-time' : 'early';
    else status = rt - metAtReal <= calloutWindow(step).onTime ? 'on-time' : 'late'; // real seconds: your reaction
    log.push({ t, type: 'callout', id: step.id, text: step.text, status, speed: Math.round(state?.speed ?? 0) });
    // An early call is noted, but the flight still waits for the real speed: the captain
    // won't rotate at 95 kt because someone said "rotate" too soon.
    if (status === 'early') { wait.early = true; return; }
    done();
  }

  function correct(control, got, line = correctionLine(control)) {
    if (rt - lastCorrection < CORRECTION_S) return;
    lastCorrection = rt;
    log.push({ t, type: 'correction', expected: control, got });
    say('CAPTAIN', line, true);
  }

  function onControl(ev) {
    if (FREE.has(ev.id)) return;
    if (interrupted) touched.add(ev.id);
    // Waiting for the aircraft or for time to pass: only undoing an earlier switch matters.
    if (wait.kind === 'sys' || wait.kind === 'pause') {
      if (!(ev.id in held)) return;
      if (same(ev.value, held[ev.id])) emit({ type: 'hint', control: null });
      // During a life moment the player may act ahead of the captain (the signs on in the chop):
      // not a mistake. Whatever they leave it at is held once the moment is over.
      else if (interrupted) return;
      else {
        correct(ev.id, ev.id, HELD_LINE);
        emit({ type: 'hint', control: ev.id, value: held[ev.id] });
      }
      return;
    }
    if (wait.kind !== 'control') return;
    const step = wait.step;
    if (ev.id === step.control && same(ev.value, step.value)) {
      lastCovered = false;
      log.push({ t, type: 'switch', control: ev.id }); // yours, for the debrief
      done();
      return;
    }
    // Turning the asked-for switch through its other positions on the way (OFF, DIM, BRT)
    // is not a mistake. Only a control with its own correction (the radio) is told off here.
    if (ev.id === step.control && !CONTROLS.find((c) => c.id === ev.id)?.correction) return;
    correct(step.control, ev.id);
  }

  // Anything from you: you're there. Back from away, the step waiting on you gets at least the
  // takeover's shortest time again (autoCover.min, or its own shorter COVER; no draw, so the
  // flight's random sequence stays as it was).
  // On a first flight an answer slower than his shortest patience counts as one he took: his usual 8 to 12 s would
  // have taken it, and without this someone at 26 to 29 s an answer, just ahead of him every time, reached the approach
  // without his hurry, and landed before the heights were called.
  function backFromAway() {
    if (autoCover?.patient && wait && PLAYER_WAITS.has(wait.kind) && rt - wait.sinceReal >= autoCover.min) {
      if (!wait.late) coveredInARow++;
      wait.late = true;
      return;
    }
    const wasAway = away();
    coveredInARow = 0;
    if (wasAway && wait?.coverAt != null) wait.coverAt = Math.max(wait.coverAt, ct + Math.min(wait.step.cover || autoCover.min, autoCover.min));
    if (wasAway && wait) wait.hurryAt = undefined; // (his hurry near the ground starts again too: hurried)
  }

  // "Let the crew fly", on or off. On: the step waiting on you now is his after the beat, and the
  // flight runs without you; during a flight he says one cover line (say: false, none). Off (you took
  // your seat back): you're there, and the step waiting on you gets its normal timing from now (its
  // own cover, or the auto cover's draw), its nudge afresh. Emits { type: 'crew', on } on a change.
  function setCrew(on, { say: speak = true } = {}) {
    on = Boolean(on);
    if (on === crewFlies) return;
    crewFlies = on;
    log.push({ t, type: 'crew', on });
    emit({ type: 'crew', on });
    const yours = wait && PLAYER_WAITS.has(wait.kind);
    if (on) {
      if (speak && wait && wait.kind !== 'finished') say(FO, pick(COVER_LINES), true); // the first officer taking your seat
      if (yours) { wait.coverAt = Math.min(wait.coverAt ?? Infinity, ct + crewBeat()); wait.quick = true; }
      if (wait?.kind === 'sys') wait.restoreAt = null; // a switch you undid: put back after the crew's beat
      return;
    }
    coveredInARow = 0;
    lastCovered = false;
    // The rest of a checklist the first officer was reading is yours again, challenge by challenge.
    pending = pending.map((s) => (['cl-item', 'cl-close'].includes(s.type) && s.byCrew ? { ...s, auto: false, covered: false, byCrew: false } : s));
    if (yours) {
      const cover = coverTime(wait.kind, wait.step);
      Object.assign(wait, { coverAt: cover ? ct + cover : null, quick: false, sinceReal: rt, nudged: false });
    }
    if (wait) askAgain();
  }
  // What the step waiting on you asks, said again (the game hides it while the crew flies).
  function askAgain() {
    const s = wait.step;
    if (wait.kind === 'control') emit({ type: 'hint', control: s.control, value: s.value });
    else if (wait.kind === 'ptt') emit({ type: 'radio-prompt', text: s.text });
    else if (wait.kind === 'confirm' && s.type === 'you') emit({ type: 'you-prompt', text: s.text });
    else if (wait.kind === 'confirm' && s.type === 'welcome') emit({ type: 'welcome-prompt', text: s.text });
    else if (wait.kind === 'confirm' && s.type === 'cl-item') emit({ type: 'checklist-item', index: s.index, challenge: s.challenge });
    else if (wait.kind === 'callout') emit({ type: 'callout-armed', id: s.id, text: s.text });
  }

  function handle(ev) {
    // Anything from you takes your seat back: a control (which then counts as usual), Space (a
    // confirm, or the radio's push-to-talk: only that, as nothing was asked of you on screen).
    if (crewFlies && ['control', 'confirm', 'ptt-down'].includes(ev.type)) {
      setCrew(false);
      if (ev.type !== 'control') return;
    }
    if (ev.type !== 'speech-done' && !crewFlies) backFromAway(); // the crew flying: nothing of yours to time
    if (!wait) return;
    switch (ev.type) {
      case 'speech-done': if (wait.kind === 'speech' && ev.id === wait.id) done(); break;
      case 'confirm':
        if (wait.kind === 'confirm') {
          lastCovered = false;
          log.push({ t, type: 'confirm', text: wait.step.text ?? wait.step.challenge, waited: rt - wait.sinceReal });
          done();
        } else if (wait.kind === 'callout') pressCallout();
        break;
      case 'ptt-down': if (wait.kind === 'ptt') wait.down = true; break;
      case 'ptt-up':
        if (wait.kind === 'ptt' && wait.down) {
          lastCovered = false;
          log.push({ t, type: 'radio', text: wait.step.text });
          emit({ type: 'radio-sent' });
          done();
        }
        break;
      case 'control':
        onControl(ev);
        if (state?.radioAlt <= LAST_FT) restoreLanding(); // (not a tick later: the wheels may touch in it)
        break;
      default: break;
    }
  }

  // The flight never goes past its top of descent without you: the screenplay holds it there until you're ready. With a
  // player slow to answer at ×2 or ×4, on a short flight, the climb's and the cruise's talk is still going TOP_PAST_NM
  // past that point (Nice to Innsbruck: 65 NM past it, still at the cruise level, and it landed 47 km too far): the
  // aircraft begins the same hold by itself, and the talk catches up. (A direct-to read back in the hold flies out of
  // it: it begins again.)
  const TOP_PAST_NM = 2;
  function holdAtTop() {
    if (topToGo?.key !== 'toGo' || index > topHoldAt || !state?.airborne || state.free?.kind === 'hold') return;
    if (state.toGo <= topToGo.value - TOP_PAST_NM) emit({ type: 'set', key: 'holding', value: true });
  }

  // Nearly down, with the gear or the full flaps still to come (the systems' lateConfig, src/athr.js tickLate) and a
  // player slow to answer: no longer time for the whole of the captain's patience. A step takes him his `next` range (8 to
  // 12 s, about HURRY_FT of height), so below that much for each step left up to the full flaps, plus HURRY_SPARE_FT, he
  // takes each one after it. (HURRY_FT alone was enough in every flight tried, but some were ready at 9 ft.)
  // Higher up every step stays yours, and low down too for most who would still make it (at 18 s an answer he may take the
  // full flaps from someone who would). Never while you hold the push-to-talk key.
  const HURRY_FT = 150;
  const HURRY_SPARE_FT = 100;
  function hurried() {
    if (!state?.lateConfig || !autoCover || crewFlies || !PLAYER_WAITS.has(wait.kind)) return false;
    if (state.controls.gear === 'down' && state.controls.flaps === 'full') return false;
    const full = steps.findIndex((s, i) => i >= index - 1 && s.type === 'wait' && s.control === 'flaps' && s.value === 'full');
    const left = 1 + steps.slice(index, full + 1).filter((s) => ['radio', 'you', 'wait'].includes(s.type)).length;
    if (state.radioAlt > HURRY_SPARE_FT + HURRY_FT * left) return false;
    const [lo, hi] = autoCover.next ?? [8, 12];
    wait.hurryAt ??= wait.coverAt > ct + hi ? ct + lo + rand() * (hi - lo) : wait.coverAt;
    return ct >= wait.hurryAt && !wait.down;
  }

  // autoCover, waiting for the aircraft: a switch you set earlier has been undone (and the aircraft
  // may wait on it). Left that way for the cover time, the captain puts every such switch back
  // himself. Not during a life moment: you may be ahead of him there (see onControl).
  // The same for a switch the aircraft can't do without for this wait (src/systems.js needsFor: the
  // APU's master, its START pressed again, the batteries, an engine's bleed, APPR...), held or not,
  // set by you or by him, in this chapter or an earlier one: whatever you did, the flight goes on.
  // On a callout too, what the aircraft needs to get there: an engine's master off in the take-off roll, and "One hundred
  // knots" never came, the aircraft standing on the runway for ever.
  // Returns true when he did.
  function restoreHeld() {
    const undone = interrupted ? [] : switchesUndone();
    if (!undone.length) { wait.restoreAt = null; return false; }
    wait.restoreAt ??= rt + (crewFlies ? crewBeat() / rate : autoCoverTime()); // the crew's beat is in flight seconds
    if (rt < wait.restoreAt) return false;
    wait.restoreAt = null;
    const start = wait.kind === 'callout' ? FOR_A_START : state.touchdown && !state.airborne ? FOR_A_START_IN : [];
    for (const [c, value] of undone) if (start.includes(c)) lent[c] ??= { was: state.controls[c], now: value };
    putBack(undone);
    return true;
  }
  // What he set only to start an engine again in the take-off roll (the mode selector, the APU and its bleed), put back
  // where it was once the engines run, unless you have moved it since: { [control]: { was, now } }. (In the chapters that
  // start and taxi, the screenplay's own WAITs hold these.)
  const FOR_A_START = ['engmode', 'apubleed', 'apumaster'];
  // The same on the way to the stand, both engines shut down too soon: but the APU stays on, the stand needs it.
  const FOR_A_START_IN = ['engmode', 'apubleed'];
  let lent = {};
  // (After the landing an engine shut down again, by you or on the stand, isn't waited for.)
  const started = (engine, master) => state[engine].stable || (state.touchdown && state.controls[master] !== 'on');
  function returnLent() {
    if (!Object.keys(lent).length || !(state.airborne || (started('eng1', 'master1') && started('eng2', 'master2')))) return;
    const back = Object.entries(lent).filter(([c, { now }]) => same(state.controls[c], now)).map(([c, { was }]) => [c, was]);
    lent = {};
    if (back.length) putBack(back, { quiet: true });
  }
  // Waiting for the aircraft: the switches you have undone, [[control, where it should be]]: those
  // held (set at a WAIT of this chapter), and those the aircraft needs for the wait to come, which
  // win where the two differ (an engine you shut down in the taxi needs the mode selector back at
  // START, which the taxi's WAIT had put to NORM).
  function switchesUndone() {
    const needs = needsFor(state, wait.step.cond, { all: true });
    const heldUndone = wait.kind === 'callout' ? [] : Object.keys(held).filter((c) => !same(state.controls[c], held[c]) && !needs.some(([n]) => n === c));
    return [...heldUndone.map((c) => [c, held[c]]), ...needs.filter(([c, value]) => !same(state.controls[c], value))];
  }

  // The landing's switches once set, undone again by you on the glide (the gear up for a look, the flaps back to 1):
  // restoreHeld alone never gets there, as it counts afresh at each wait and the final's are short ("Fifty", "Forty"),
  // and the landing's chapter holds nothing of the approach's; the wheels touched with the gear up. So, whatever the
  // flight waits on, the captain puts back what the screenplay has already asked for after the same cover time, and at
  // once below LAST_FT (and there he doesn't let the lever go at all: handle). Ahead of him (the gear down early, the
  // next flaps) is never undone; nor the switch he is asking for now, which is yours and has its own cover.
  // And the very last, NOW_FT: what the landing needs, whether the talk has got to it or not (someone long on the radio at
  // 1,000 ft, and "Flaps full" was asked for at 15 ft: the wheels touched with flaps 3).
  const LAST_FT = 200;
  const NOW_FT = 50;
  const landingSwitches = () => ({ gear: ['up', 'down'], flaps: aircraftOf(state).flaps, spoilers: ['retracted', 'armed'] }); // each up to the landing's
  let lastPutBack = -Infinity; // when he last said so (rt)
  let undoneAt = null; // when he puts them back (ct), or null: nothing undone
  // The screenplay's own steps for these, and the last of them taken (worked out once: they are asked every tick).
  const stepsOf = (which) => steps.flatMap((s, i) => (which(s) ? [i] : []));
  const lastTaken = (list) => steps[list.findLast((i) => i < index)];
  const askedAt = Object.fromEntries(['gear', 'flaps', 'spoilers'].map((control) => [control, stepsOf((s) => s.type === 'wait' && s.control === control)]));
  function landingUndone() {
    if (!autoCover || !state?.onGlide || !state.airborne || state.missed) return [];
    const now = state.radioAlt <= NOW_FT;
    const asking = wait?.kind === 'control' && !now ? wait.step.control : null;
    return Object.entries(landingSwitches()).flatMap(([control, order]) => {
      if (control === asking) return [];
      const value = now ? order.at(-1) : lastTaken(askedAt[control])?.value;
      return order.indexOf(String(state.controls[control])) < order.indexOf(String(value)) ? [[control, value]] : [];
    });
  }
  function restoreLanding() {
    const undone = landingUndone();
    if (!undone.length) { undoneAt = null; return; }
    undoneAt ??= ct + (crewFlies ? crewBeat() : autoCoverTime());
    if (ct < undoneAt && state.radioAlt > LAST_FT) return;
    undoneAt = null;
    // (Flicked again and again below LAST_FT: put back every time, said and logged once in CORRECTION_S.)
    const quiet = rt - lastPutBack < CORRECTION_S;
    if (!quiet) lastPutBack = rt;
    putBack(undone, { quiet });
  }
  // The captain's own APPR (the screenplay's SET controls.appr=on), switched off by you before the glide is called: with
  // it off the localiser is never caught, and the wait for it is where he would notice: at ×4 the aircraft was over the
  // runway, still at 3,000 ft. He arms it again after his `next` range, in flight seconds (the aircraft doesn't wait),
  // whatever is being asked. LOC alone will do; not on the missed approach before the second ILS is cleared.
  let apprAt = null; // when (t), or null
  const apprSets = stepsOf((s) => s.type === 'set' && ['controls.appr', 'goAround'].includes(s.key));
  function restoreApproach() {
    const off = autoCover && state?.airborne && !state.onGlide && (!state.missed || state.ilsAgain) && state.controls.appr !== 'on' && state.controls.loc !== 'on'
      && lastTaken(apprSets)?.key === 'controls.appr';
    if (!off) { apprAt = null; return; }
    const [lo, hi] = crewFlies ? CREW_BEAT : autoCover.next ?? [8, 12];
    apprAt ??= t + lo + rand() * (hi - lo);
    if (t < apprAt) return;
    apprAt = null;
    putBack([['appr', 'on']]);
  }
  // quiet: put back without a word (nor a line in the log).
  function putBack(undone, { quiet = false } = {}) {
    if (!quiet) log.push({ t, type: 'covered', what: undone.map(([c]) => c).join(', '), ...byFo() });
    if (!quiet && !crewFlies) say('CAPTAIN', pick(COVER_LINES), true);
    for (const [c, value] of undone) emit({ type: 'set', key: `controls.${c}`, value });
    if (wait?.kind !== 'control') emit({ type: 'hint', control: null });
  }

  // The aircraft went around by itself (its own net, src/systems.js tickGoAroundNet) while the talk, with a
  // player slow to answer, was still in the approach: what is left of that approach will never come (its
  // waits for 1,000, 700 and 500 ft), so it is dropped, with whatever it was asking and its checklist, and
  // the screenplay goes on with the go-around, as when it keeps up.
  function dropToGoAround() {
    if (wait.kind === 'control') emit({ type: 'hint', control: null });
    const list = pending.find((s) => s.type === 'cl-close');
    if (list) emit({ type: 'checklist-close', id: list.id });
    log.push({ t, type: 'went-around' });
    if (interrupted) interrupted.life.nextAt = t + LIFE_RETRY;
    interrupted = null;
    touched = new Set();
    pending = [];
    wait = null;
    lastCovered = false;
    afterRadio = false;
    index = goAroundAt;
    run();
  }

  // The wheels have touched while the talk, with a player slow to answer, was still in the approach (docs/
  // 2026-12-23-trial-strangers/, point 5: "One thousand" and "Fifty" were called on the runway). What is left of it is
  // not said: no line, no request, no height, no announcement. What the aircraft's state needs is done, at once and in
  // order, only each thing's last value (flaps straight to full): the switches still to come (the gear, the flaps, the
  // Tower's frequency: covered, as the captain does for you), the screenplay's own SETs, a checklist closed as read, a
  // chapter begun. Then the landing's own calls, as when the talk keeps up.
  function dropToLanding() {
    if (wait.kind === 'control') emit({ type: 'hint', control: null });
    const left = [...(wait.kind === 'control' ? [wait.step] : []), ...pending, ...steps.slice(index, touchdownAt)];
    const keyOf = (s) => (s.type === 'wait' ? `controls.${s.control}` : s.type === 'set' ? s.key : null);
    const last = new Map(left.map((s) => [keyOf(s), s]));
    log.push({ t, type: 'landed-behind' });
    interrupted = null;
    touched = new Set();
    pending = [];
    wait = null;
    lastCovered = false;
    afterRadio = false;
    for (const s of left) {
      if (s.type === 'chapter') beginChapter(s);
      else if (s.type === 'loop') emit({ type: 'loop', name: s.name, on: s.on });
      else if (s.type === 'life') playPools(s.pools);
      else if (s.type === 'check') {
        const list = checklists[s.id];
        log.push({ t, type: 'covered', what: list.title, ...byFo() });
        emit({ type: 'checklist-open', id: s.id, title: list.title, items: list.items });
        emit({ type: 'checklist-close', id: s.id });
      } else if (s.type === 'cl-close') {
        if (!s.covered) log.push({ t, type: 'covered', what: checklists[s.id].title, ...byFo() });
        emit({ type: 'checklist-close', id: s.id });
      } else if (s.type === 'set' && last.get(s.key) === s && !IN_THE_AIR.has(s.key)) emit({ type: 'set', key: s.key, value: s.value });
      else if (s.type === 'wait') {
        hold(s.control, s.value);
        if (last.get(keyOf(s)) !== s || controlMatches(s)) continue;
        log.push({ t, type: 'covered', what: s.control, ...byFo() });
        emit({ type: 'set', key: `controls.${s.control}`, value: s.value });
      }
    }
    index = touchdownAt + 1;
    run();
  }

  // dt: flight seconds (at ×4, four times the real seconds that passed).
  function tick(dt, snapshot) {
    t += dt;
    rt += dt / rate;
    ct += away() && !patient() ? dt : dt / rate;
    state = snapshot;
    if (!wait) return;
    if (state?.wentAround && index <= goAroundAt) { dropToGoAround(); return; }
    if (state?.touchdown && !state.airborne && index <= touchdownAt) { dropToLanding(); return; }
    watchHeights();
    if (wait.kind !== 'speech') callHeights(); // (a line being said: once it ends, run)
    if (lifeTick()) return;
    holdAtTop();
    restoreLanding();
    restoreApproach();
    returnLent();
    if (wait.coverAt !== null && (ct >= wait.coverAt || hurried())) { coverFor(); return; }
    if ((autoCover || crewFlies) && ['sys', 'callout'].includes(wait.kind) && restoreHeld()) return;
    if (wait.remindAt !== null && rt >= wait.remindAt && !crewFlies) {
      wait.remindAt = rt + wait.step.remind.every;
      log.push({ t, type: 'reminder' });
      emit({ type: 'callback' });
      say('CAPTAIN', wait.step.remind.text, true);
    }
    switch (wait.kind) {
      case 'sys': if (testCondition(wait.step.cond, state)) { done(); return; } break;
      case 'pause': if (t >= wait.until) done(); return;
      case 'speech': if (aircraftOutpaces(wait.step)) done(); return; // the time control went up during the line
      case 'reply': if (t >= wait.until) done(); return;
      case 'callout':
        // Its moment has passed: the condition never came in time (within=), or the flight is
        // already past it (until=, e.g. down to taxi speed). Missed, and nothing said: it's gone.
        if ((wait.step.until && testCondition(wait.step.until, state))
          || (wait.metAt === null && wait.step.within && t - wait.since >= wait.step.within)) {
          // With the crew flying it wasn't yours: 'passed' (the crew's, nothing said), not missed.
          if (!wait.early) log.push({ t, type: 'callout', id: wait.step.id, text: wait.step.text, status: crewFlies ? 'passed' : 'missed', speed: Math.round(state.speed ?? 0), ...byFo() });
          done();
          return;
        }
        if (wait.metAt === null && testCondition(wait.step.cond, state)) { wait.metAt = t; wait.metAtReal = rt; }
        if (wait.metAt !== null && wait.early) { done(); return; }
        // The crew flying: the first officer in your seat calls it as its cue comes.
        if (wait.metAt !== null && crewFlies) {
          log.push({ t, type: 'callout', id: wait.step.id, text: wait.step.text, status: 'crew', speed: Math.round(state.speed), by: 'fo' });
          say(FO, wait.step.text, true);
          done();
          return;
        }
        if (wait.metAt !== null && rt - wait.metAtReal > calloutWindow(wait.step).call) { // real seconds to make the call
          log.push({ t, type: 'callout', id: wait.step.id, text: wait.step.text, status: 'missed', speed: Math.round(state.speed) });
          say('CAPTAIN', wait.step.text, true);
          done();
        }
        return;
      case 'control': if (controlMatches(wait.step)) { done(); return; } break;
      default: break;
    }
    if (['control', 'confirm', 'ptt', 'sys'].includes(wait?.kind) && !crewFlies && !wait.nudged && !wait.step.remind && wait.coverAt === null && wait.step.type !== 'welcome' && rt - wait.sinceReal >= nudgeAfter) {
      // Waiting for the aircraft (an altitude, the APU...) is not the player's delay:
      // nudge then only if a switch the player set earlier has been undone.
      // Not during a life moment: the player may be ahead of the captain (see onControl).
      const bad = wait.kind === 'sys' && !interrupted ? switchesUndone()[0] : null;
      if (wait.kind !== 'sys' || bad) {
        wait.nudged = true;
        log.push({ t, type: 'nudge' });
        say('CAPTAIN', pick(NUDGE_LINES), true);
        if (bad) emit({ type: 'hint', control: bad[0], value: bad[1] });
      }
    }
  }

  // at (carrying on from a sight passed, src/progress.js carrySight): start inside the chapter instead, landing
  // there exactly as a skip ahead does (jumpTo's at), with no skip in the log (nothing was skipped this flight).
  // at.lived: what of its once-only life had played by then (lived), so it does not come again.
  function start(chapterId, snapshot, at = null) {
    const chapter = chapterId ? chapters.find((c) => c.id === chapterId) : null;
    if (chapterId && !chapter) throw new Error(`Unknown chapter ${chapterId}`);
    if (at && !chapter) throw new Error('A start inside a chapter needs its chapter');
    if (at) checkLanding(chapter, at);
    index = chapter ? chapter.stepIndex : 0;
    pending = [];
    wait = null;
    t = 0;
    rt = 0;
    ct = 0;
    coveredInARow = 0;
    undoneAt = null;
    lastPutBack = -Infinity;
    apprAt = null;
    lent = {};
    heights = new Map();
    called = new Set();
    log.length = 0;
    held = {};
    lives = [];
    interrupted = null;
    touched = new Set();
    lastCovered = false;
    afterRadio = false;
    variant = -1;
    phase = null;
    state = snapshot;
    if (at?.lived) giveBack(at.lived);
    if (at) land(chapter, at);
    else run();
  }

  // Skip ahead to a chapter, keeping the log and the clock (the "skip to descent" button).
  // at (a skip ahead, src/skip.js): land inside the chapter instead, at at.step (an index into the
  // steps, a quiet wait of the chapter: a PAUSE or a WAITSYS), at.elapsed flight seconds into it (a
  // pause partly gone). The chapter is announced as at its start, the life pools of its last LIFE
  // line before that step play, and the switches its earlier WAIT lines set are held, as if the
  // chapter had been flown to there; nothing else of it is said or done again.
  function jumpTo(chapterId, snapshot, at = null) {
    const chapter = chapters.find((c) => c.id === chapterId);
    if (!chapter) throw new Error(`Unknown chapter ${chapterId}`);
    if (at) checkLanding(chapter, at);
    index = chapter.stepIndex;
    pending = [];
    wait = null;
    held = {};
    lives = [];
    interrupted = null;
    touched = new Set();
    lastCovered = false;
    coveredInARow = 0; // you pressed the skip
    undoneAt = null;
    apprAt = null;
    lent = {};
    heights = new Map();
    called = new Set();
    afterRadio = false;
    variant = -1;
    state = snapshot;
    log.push({ t, type: 'skip', to: chapterId, ...(at ? { step: at.step } : {}) });
    if (!at) { run(); return; }
    land(chapter, at);
  }
  // A landing must be a quiet wait (a PAUSE or a WAITSYS) inside the chapter.
  function checkLanding(chapter, at) {
    const end = chapters.find((c) => c.stepIndex > chapter.stepIndex)?.stepIndex ?? steps.length;
    if (!(Number.isInteger(at.step) && at.step > chapter.stepIndex && at.step < end && ['pause', 'waitsys'].includes(steps[at.step].type))) {
      throw new Error(`Chapter ${chapter.id}: step ${at.step} is not a pause or a wait for the aircraft inside it`);
    }
  }
  // Into the chapter at at.step, as if it had been flown to there (jumpTo's at, start's at).
  function land(chapter, at) {
    emit({ type: 'chapter', id: chapter.id, title: chapter.title, phase: chapter.phase ?? null });
    log.push({ t, type: 'chapter', id: chapter.id, phase: chapter.phase ?? null });
    phase = chapter.phase ?? null;
    let pools = null;
    for (let i = chapter.stepIndex + 1; i < at.step; i++) {
      if (steps[i].type === 'life') pools = steps[i].pools;
      if (steps[i].type === 'wait') hold(steps[i].control, steps[i].value);
    }
    if (pools) lives = pools.map((id) => ({ id, pool: lifePools[id], bag: [], nextAt: playedOnce.has(id) ? Infinity : t + lifeInterval(lifePools[id]) }));
    index = at.step;
    const step = steps[index++];
    if (step.type === 'pause') block('pause', step, { until: t + Math.max(0, step.seconds - (Number(at.elapsed) || 0)) });
    else if (!state || !testCondition(step.cond, state)) block('sys', step);
    if (!wait) run();
  }

  // Where the screenplay is now: step, the index of the last step taken from the steps (the one
  // waited on, unless aside); wait, what it waits on (null between steps), and waited, the flight
  // seconds it has waited; while a life scene plays (life: true), the screenplay's own wait it
  // interrupted (a pause or the aircraft), and how long that has waited. aside: steps of its own are
  // going on (a checklist's, a controller's answer), not the screenplay's own.
  function position() {
    const own = interrupted ? interrupted.wait : wait;
    return { step: index - 1, wait: own?.kind ?? null, waited: own ? t - own.since : 0, life: Boolean(interrupted), aside: !interrupted && pending.length > 0 };
  }

  // What the flight waits on now, and for how many real seconds it has waited.
  function waitingFor() {
    if (!wait) return null;
    return { kind: wait.kind, ready: wait.kind === 'callout' ? wait.metAt !== null : undefined, waited: rt - wait.sinceReal };
  }

  // The time control: the flight runs `n` times as fast as real time from the next tick (×1, ×2, ×4).
  function setRate(n) {
    if (!(n > 0)) throw new Error(`The flight's speed must be above zero, not ${n}`);
    rate = n;
  }

  // Whether a heading the screenplay sets is still to come (not taken yet): the controller's vector
  // not read back yet, so the arrival's vector point keeps waiting for it (src/systems.js tickSystems).
  const headingDue = () => headingSets.some((i) => i >= index);

  // The pool whose life moment is playing now ('break' while the captain is out), or null.
  const lifePlaying = () => interrupted?.life.id ?? null;

  // The traffic setting changed (the pause screen): the next interval of every pool uses it.
  function setTraffic(level) {
    traffic = checkTraffic(level);
  }

  // The log so far (src/flight-tally.js: what a flight left now keeps of it).
  const logged = () => [...log];

  return { start, jumpTo, position, lived, logged, handle, tick, waitingFor, setTraffic, lifePlaying, setRate, setCrew, headingDue, playerAway: away, crewFlies: () => crewFlies };
}

export { randomPick };
