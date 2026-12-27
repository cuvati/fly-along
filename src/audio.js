import { createSoundSwitch } from './sound-switch.js';
import * as synth from './synth.js';
import { nextRattle, nextLooseThing, rattleBedLevel, MEDIUM_TURBULENCE, STRONG_TURBULENCE } from './foley.js';
import { aircraftOf, aircraftFacts } from './aircraft.js';
import { runAnnouncement, createPaChannel, CABIN_PA_SPEAKERS } from './announcements.js';
import { lineEffect, VOICE_EFFECTS } from './speakers.js';
import { musicMix, musicDips } from './music.js';

const BANDS = { radio: [450, 2600], traffic: [450, 2600], intercom: [400, 2600], interphone: [500, 3400], pa: [350, 3500], 'cockpit-speaker': [300, 3500] };
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// An engine's roar (combustion and fan) as a gain: with its master on, it follows N1 once lit
// (from the aircraft's light-up, 22 % N2), quieter in the air; with the master off it doesn't stop
// dead but dies away with the fan as it winds down below idle N1 (the whine follows N2 on its own).
// aircraft: the aircraft's facts (aircraftOf(state), src/aircraft.js); without one, never lit.
export function engineRoar(e, { airborne = false, master = 'on', aircraft = aircraftFacts(null) } = {}) {
  const level = (0.2 + (e.n1 / 100) * 1.2) * (airborne ? 0.45 : 1);
  if (master === 'on') return e.n2 >= aircraft.start.lightUpN2 ? level : 0;
  return aircraft.idleN1 > 0 ? level * Math.min(1, e.n1 / aircraft.idleN1) ** 2 : 0;
}

// How loud the approach and landing's continuous sounds are, 0..1, from the systems' state:
// rev, the reverse thrust roar (idle reverse murmurs, full reverse roars, by N1); gearWind, the
// gear down in the airflow (above about 140 kt); braking, the brakes on the ground after touchdown
// while the aircraft slows (full at 4 kt/s); brakePitch, Hz, falling as the wheels slow.
// memory: { speed, decel } from the previous call (decel smoothed over about half a second).
// Missing fields count as off, so it works with any state.
export function landingLevels(s, memory = {}, dt = 0) {
  const speed = s.speed ?? 0;
  const n1 = ((s.eng1?.n1 ?? 0) + (s.eng2?.n1 ?? 0)) / 2;
  const rev = s.rev ? 0.3 + 0.7 * clamp01((n1 - 25) / 45) : 0;
  const gearWind = s.airborne && s.controls?.gear === 'down' ? clamp01((speed - 135) / 45) : 0;
  let decel = memory.decel ?? 0;
  if (dt > 0 && memory.speed != null) {
    const rate = Math.min(8, Math.max(0, (memory.speed - speed) / dt)); // a preset's jump counts as 8 at most
    decel += (rate - decel) * Math.min(1, dt / 0.5);
  }
  const braking = s.touchdown && !s.airborne && speed > 3 ? clamp01(decel / 4) * Math.min(1, speed / 30) : 0;
  return { rev, gearWind, braking, brakePitch: 60 + Math.min(150, speed) * 0.55, memory: { speed, decel } };
}
// The radio effect's output gain (after its compressor and distortion, so it scales the whole
// result). traffic: other aircraft's chatter, × mix.trafficLevel; radio: calls to our aircraft,
// × mix.radioLevel (unset: 1). The volume rule (docs/volume-rule.md, tests/audio.test.mjs) keeps
// our calls a little above the chatter, never far (Remy, 11 Nov: the chatter "perfect... soothing",
// the controllers to us "too loud" six times).
// 0.265 and 0.151 until 11 Nov: +1.9 dB with the softer top (the ceiling, less drive and nasal
// bump made it that much quieter; 20 clips rendered in Chrome), so the chatter stays exactly as
// loud as Remy liked it.
export const RADIO_OUT = { radio: 0.329, traffic: 0.1875 };
// The radio's ceiling after its distortion: [Hz, Q in dB] low-passes in a row, flat (no bump) below.
// Measured on 20 clips in Chrome: the energy above 3 kHz from 32 % to 3 %.
export const CEILING = [[3000, -3], [3000, -3], [3600, -3]];
export const radioOutGain = (effect, mix = {}) =>
  RADIO_OUT[effect] * ((effect === 'traffic' ? mix.trafficLevel : mix.radioLevel) ?? 1);

// The rolling on the ground, 0..1 a layer, from the speed (kt) while rolling: a deep rumble (under
// 220 Hz), a body that headphones and laptops both carry (a band around 130 Hz) and a faint surface
// texture (around 380 Hz), so the taxi is heard at background volume, not only felt. The take-off
// run grows from there.
// Standing still (at a stand, holding short, lined up waiting: still "taxiing"), silent; it comes in
// as the wheels start to turn, full by 6 kt.
export function rollLevels(speed, rolling = true) {
  const moving = rolling ? clamp01((speed - 0.5) / 5.5) : 0;
  const fast = Math.min(1, Math.max(0, speed) / 150);
  return { rumble: moving * (0.42 + fast * 0.38), body: moving * (0.32 + fast * 0.1), surface: moving * (0.07 + fast * 0.03) };
}
// The touchdown (Remy's pick, 12 Nov 2026): a recording of the main gear's thump and the high-speed
// roll after it (assets/sounds/touchdown-roll.mp3, tools/trim-sounds.sh touchdown). The file starts
// PREROLL s before the thump; the game starts it LEAD s before the thump, so the thump lands on the
// wheels touching. Remy: "It should be louder at touch down and for a few second, and then slowly come
// back to normal noise as the plane is slowing down" (docs/volume-rule.md, the touchdown's exception).
// lengthS, fadeOutS: the file's (tools/trim-sounds.sh): long enough that at x1 the speed reaches quietKt
// (18 to 21 s after the touch) before the file's own fade begins.
export const TOUCHDOWN_ROLL = { preroll: 0.4, lead: 0.02, holdKt: 12, quietKt: 50, lengthS: 26, fadeOutS: 4 };
// The roll's level, 0..1, from the ground speed (kt) and the speed the wheels touched at: full for the
// first holdKt of slowing (a few seconds: the spoilers and brakes take a second to bite, then about
// 4.4 kt/s), then easing smoothly down to nothing at quietKt, where the reverse is at idle and the
// ordinary rolling rumble (rollLevels) is all that's left.
export function touchdownRollLevel(speed, fromKt, { holdKt, quietKt } = TOUCHDOWN_ROLL) {
  const top = Math.max(quietKt + 1, fromKt - holdKt);
  const x = clamp01(((speed ?? 0) - quietKt) / (top - quietKt));
  return x * x * (3 - 2 * x);
}
// A centreline light's bump under the nose wheel: its gain factor at `speed` kt (× the mix's gain),
// clear already at taxi speed, a little more as it speeds up. rand varies each one a little.
export const thumpLevel = (speed, rand = Math.random) => (0.85 + 0.25 * Math.min(1, Math.max(0, speed) / 150)) * (0.85 + rand() * 0.3);

// Light rattles on the take-off run, on some flights only (Remy, 11 Nov): picked once a flight.
// TAKEOFF_RATTLE_SHARE of flights; on those, the rattle bed and a loose cup or box now and then, light,
// growing with speed from TAKEOFF_RATTLE_FROM kt, until lift-off. Never on the landing roll.
export const TAKEOFF_RATTLE_SHARE = 0.4;
export const TAKEOFF_RATTLE_FROM = 40;
export function takeoffRattle(s) {
  if (s.airborne || s.touchdown) return 0; // the run only: never the landing roll (no taxi is that fast)
  const speed = s.speed ?? 0;
  return speed > TAKEOFF_RATTLE_FROM ? Math.min(1, (speed - TAKEOFF_RATTLE_FROM) / 80) : 0;
}

// The cockpit's own voices (the dry effect: the captain, the first officer when the crew flies), a
// little quieter than the radio's loudness would put them (Remy, 11 Nov: "Ok to make the captain
// voice a little bit quieter"), more so with the engines off, where the cockpit is quiet and they
// stood up to 22 dB over it (docs/volume-rule.md). mix.cockpitVoice: { running, parked } gains; unset, 1.
export const ENGINE_RUNNING_N2 = 50;
export function cockpitVoiceLevel(s, mix = {}) {
  const { running = 1, parked = running } = mix.cockpitVoice ?? {};
  const engines = (s.eng1?.n2 ?? 0) > ENGINE_RUNNING_N2 || (s.eng2?.n2 ?? 0) > ENGINE_RUNNING_N2;
  return engines ? running : parked;
}

// The voices' own waits (a line's clip arriving, its chime, its length, its safety timer, the breath after
// it), held by the player's pause (the review of 16 Dec, point 19): hold() freezes them where they are,
// release() lets them carry on with what was left. They count ordinary time otherwise, not the sound's
// clock, so a line still ends if the browser itself stops the sound (the safety timer's reason).
// sleep(ms, signal): resolves true after ms of unpaused time, false if the signal cut it short.
// until(signal): resolves once not held (at once when not), or when the signal aborts.
export function createHold() {
  let held = false;
  const sleepers = new Set();
  const waiters = new Set();
  function sleep(ms, signal) {
    return new Promise((resolve) => {
      let left = ms;
      let from = 0;
      let timer = null;
      const sleeper = {
        run() { from = Date.now(); timer = setTimeout(() => end(true), Math.max(0, left)); },
        stop() { clearTimeout(timer); timer = null; left -= Date.now() - from; },
      };
      const cut = () => end(false);
      function end(full) {
        clearTimeout(timer);
        sleepers.delete(sleeper);
        signal?.removeEventListener('abort', cut);
        resolve(full);
      }
      if (signal?.aborted) { resolve(false); return; }
      sleepers.add(sleeper);
      signal?.addEventListener('abort', cut, { once: true });
      if (!held) sleeper.run();
    });
  }
  function until(signal) {
    if (!held || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => { waiters.delete(done); signal?.removeEventListener('abort', done); resolve(); };
      waiters.add(done);
      signal?.addEventListener('abort', done, { once: true });
    });
  }
  return {
    sleep,
    until,
    held: () => held,
    hold() {
      if (held) return;
      held = true;
      for (const s of sleepers) s.stop();
    },
    release() {
      if (!held) return;
      held = false;
      for (const s of sleepers) s.run();
      for (const w of [...waiters]) w();
    },
  };
}

// The voice clips kept decoded once heard (the review of 16 Dec, point 13): decoded speech takes about 170 KB a
// second, and a flight says hundreds of different lines (276 clips on Orly → Keflavík: about 200 MB in Chrome when
// every one was kept, tools/measure-voice-memory.mjs). At most `limit` are kept: those asked for more than once (a
// callout, a checklist's reply: likely to be said again) before the rest, then the most recently heard. A clip let
// go is fetched again when its line comes back (the browser's own cache usually has the file).
// get(url): the clip if kept (and counts the line as asked for once more); peek(url): the same, counting nothing.
export const VOICE_CLIPS_KEPT = 40;
export function createClipStore(limit = VOICE_CLIPS_KEPT) {
  const kept = new Map(); // url -> decoded clip, the least recently heard first
  const asked = new Map(); // url -> times its line was asked for (a few hundred short names at most)
  // Never the clip just come (`newest`): its line is about to be said.
  function letOneGo(newest) {
    let victim = null;
    let oldestRegular = null;
    for (const url of kept.keys()) {
      if (url === newest) continue;
      if ((asked.get(url) ?? 0) <= 1) { victim = url; break; }
      oldestRegular ??= url;
    }
    kept.delete(victim ?? oldestRegular); // only regulars left: the least recently heard of them
  }
  return {
    get(url) {
      asked.set(url, (asked.get(url) ?? 0) + 1);
      const buffer = kept.get(url);
      if (!buffer) return null;
      kept.delete(url);
      kept.set(url, buffer); // the most recently heard now
      return buffer;
    },
    peek: (url) => kept.get(url) ?? null,
    set(url, buffer) {
      kept.delete(url);
      kept.set(url, buffer);
      while (kept.size > Math.max(1, limit)) letOneGo(url);
    },
    size: () => kept.size,
    buffers: () => kept.values(),
  };
}

// Lines queued so they never overlap. perform(signal, ...args) speaks one line; flush() drops
// everything queued: those jobs resolve at once, unheard and without their onStart, so whoever
// waits for them (the runner's "speech done") never hangs. The line being heard is cut off (its
// signal aborts), and lines queued after the flush start straight away. dropWaiting() drops only those not begun yet,
// the same way: the line being heard is heard to its end. idle(): nothing is being
// said or waiting to be (the captain's PA announcements only start then).
export function createSpeechQueue(perform) {
  let queue = Promise.resolve();
  let generation = new AbortController();
  let waiting = new AbortController(); // the lines not begun yet (dropWaiting)
  let pending = 0;
  function speak(...args) {
    const { signal } = generation;
    const { signal: dropped } = waiting;
    let begun = false;
    let unlisten = null; // the line over, its listener goes (the review of 16 Dec, point 13: they piled up until a flush)
    const flushed = new Promise((r) => {
      const drop = () => { if (!begun) r(); };
      signal.addEventListener('abort', r, { once: true });
      dropped.addEventListener('abort', drop, { once: true });
      unlisten = () => { signal.removeEventListener('abort', r); dropped.removeEventListener('abort', drop); };
    });
    const job = queue.then(() => {
      if (signal.aborted || dropped.aborted) return undefined;
      begun = true;
      return perform(signal, ...args);
    });
    queue = job.catch(() => {});
    pending++;
    // Resolves however the line went: a line that failed (its clip, the browser's audio) is over all
    // the same, and whoever waits on it (the runner's "speech done") carries on.
    const result = Promise.race([job, flushed]).catch((err) => { console.warn(`A line was not said: ${err?.message ?? err}`); });
    const settled = () => { pending--; unlisten(); };
    result.then(settled, settled);
    return result;
  }
  function flush() {
    generation.abort();
    generation = new AbortController();
    queue = Promise.resolve();
  }
  function dropWaiting() {
    waiting.abort();
    waiting = new AbortController();
  }
  return { speak, flush, dropWaiting, idle: () => pending === 0 };
}

// rand: the natural variation (turbulence rattles, the flaps motor), injectable like everywhere else.
// Where a mix entry's file comes from: its private version (assets/private/, on Remy's Mac only,
// never committed or shipped) when this machine has it, else its normal file.
export function soundUrl(entry, privateSounds = []) {
  if (entry.private && privateSounds.includes(entry.private)) return `../assets/private/${entry.private}`;
  return entry.file;
}

// A sound with several recorded versions ("variants": [{ "file", "weight" }]): one is picked per
// flight (the same aircraft all flight long), weighted, with the injected rand. Returns the entry
// to load, with its file set; an entry without variants comes back as it is.
export function pickVariant(entry, rand = Math.random) {
  const variants = entry.variants;
  if (!Array.isArray(variants) || !variants.length) return entry;
  const total = variants.reduce((sum, v) => sum + (v.weight ?? 1), 0);
  let r = rand() * total;
  const chosen = variants.find((v) => (r -= v.weight ?? 1) < 0) ?? variants.at(-1);
  return { ...entry, file: chosen.file };
}

// speakers: the speakers table (scene1/speakers.json's "speakers"): each voice goes through its
// speaker's effect (dry when the table doesn't say), or the line's own when speak is given one (a
// controller talking to other traffic: the traffic effect, src/speakers.js lineEffect).
// onEvent: told of each sound as it starts (developer mode's playtest notes, src/playtest-notes.js):
// { kind: 'sound', name, file } for a sound, { kind: 'loop', name, on, file } for a loop going on or off,
// { kind: 'line', speaker, text, clip, effect } when a cockpit line is heard, { kind: 'pa', speaker, text, clip }
// for an announcement's line, and { kind: 'pa-chime' }. Nothing it does changes the sound.
// The music's handover (src/playlist.js: a moment song winning over the cruise playlist): how many seconds
// the music sounding now (m: { playing, heard }) takes to fade away before the next starts. Any music
// still heard hands over, even one already fading (the top of descent's fade, the player's stop): the
// rest of it fades in at most `handover` seconds instead of stopping dead. Nothing heard: 0, at once.
export const handoverSeconds = (m, handover) => (handover > 0 && m?.playing && m.heard ? handover : 0);
// The first of `count` tracks that will play, trying each once from `start` in turn (tryTrack(index):
// resolves true once it plays). still(): false once a newer play or a fade has taken over (stop trying).
// Resolves its index, or -1 when none will (never a loop: each is tried once).
export async function firstPlayable(count, tryTrack, still = () => true, start = 0) {
  for (let k = 0; k < count; k++) {
    const i = (start + k) % count;
    if (await tryTrack(i)) return i;
    if (!still()) return -1;
  }
  return -1;
}

// Boarding (the review of 16 Dec, finding 4): the recordings a flight hears only minutes in are fetched once it has
// started, not before its first picture. LATER_SOUNDS: never needed in a flight's first minutes, whichever way it is
// joined (the engines starting, the take-off, the landing, the air getting rough, the gate's now-and-then life, a
// flush; the APU's hum, silent until the APU runs). GATE_SOUNDS: the gate's own beds, needed at once from the gate,
// later otherwise (a flight joined at cruise or for the arrival meets them at the arrival's gate). The rest (the
// cockpit's clicks and chimes, all small) come first. A loop asked for before its recording has come starts, faded
// in, when it comes; a one-off sound asked for before then is not heard (soundsLater: by the mix's names).
export const LATER_SOUNDS = Object.freeze(['engine-start', 'takeoff', 'touchdown-roll', 'other-jet-takeoff', 'ptu-bark', 'descent-chime', 'ap-disconnect', 'apu-hum',
  'rattle-bus', 'rattle-cup-1', 'rattle-cup-2', 'rattle-box-1', 'rattle-box-2', 'toilet-flush',
  'seagulls-1', 'seagulls-2', 'seagulls-3', 'baggage-tractor-1', 'baggage-tractor-2', 'baggage-tractor-3', 'reversing-beeper-1', 'reversing-beeper-2']);
export const GATE_SOUNDS = Object.freeze(['apron-ambience', 'gpu', 'boarding', 'rain-gate']);
// The names (of the mix's sounds) whose recordings wait until the flight has started. atGate: the flight starts at
// the gate (its first chapter, or a chapter jump before the push).
export function soundsLater(names, { atGate = true } = {}) {
  const later = new Set([...LATER_SOUNDS, ...(atGate ? [] : GATE_SOUNDS)]);
  return new Set(names.filter((n) => later.has(n)));
}
// How long the first recordings may hold the cockpit back (a slow connection): past it the flight starts, and each
// bed fades in as its recording comes. How long the browser has to start its sound once asked (from the player's
// click): past it, or refused, createAudio throws, and the page asks the player to try again.
export const FIRST_SOUNDS_WAIT_MS = 6000;
export const SOUND_START_WAIT_MS = 5000;
// The browser's sound started, or an error: resume() may never settle when the browser will not allow it.
export async function startSound(ctx, waitMs = SOUND_START_WAIT_MS) {
  if (ctx.state !== 'running') {
    let timer = null;
    await Promise.race([Promise.resolve().then(() => ctx.resume()).catch(() => {}), new Promise((r) => { timer = setTimeout(r, waitMs); })]);
    clearTimeout(timer);
  }
  if (ctx.state !== 'running') throw new Error(`the browser's sound did not start (${ctx.state})`);
}

// clipWait: the most seconds a line waits for its voice clip to load (fetched and decoded the first
// time it is heard, SPEECH_CLIP_WAIT); a clip that takes longer, or never comes (a stalled download, a
// decoding that never ends), is let go: the line is said without it, in the subtitle's own time, so
// no download can hold up the voices' queue, nor the screenplay waiting on it.
export const SPEECH_CLIP_WAIT = 5;
// The most seconds a song's download may bring nothing at all before it is given up (fetchSong). It counts from the
// last piece that came, never the whole download: a song slow on a poor connection still comes. 30 s because a
// connection that loses its packets tries again after about 1, 2, 4, 8 and 16 s: five tries, then it is gone.
export const SONG_STALL_WAIT = 30;
// How long after the browser is asked to start its sound again (resume) the sounds asked for meanwhile are kept (a
// knob's tick on the very key that woke it): it takes a moment. Past it, they are missed like the rest.
export const WAKE_WAIT_MS = 1000;
// The flight's clock ticks about every 0.1 s; a tick with more real time than this behind it is a late one (update).
export const LATE_TICK = 0.25;
// ctx: the browser's audio context, made (and asked to start) in the player's own click (main.js begin); one is made
// here when none is given. later: the names whose recordings come after the flight has started (soundsLater); the
// rest come first. The returned audio's ready: settles once the first have come, or after firstWaitMs, whichever is
// sooner; loaded: once every recording has come (or failed). waitFirst (default): createAudio itself waits for ready;
// false: it returns as soon as the sound has started (the briefing shows meanwhile: main.js).
export async function createAudio(mix, { rand = Math.random, privateSounds = [], speakers = {}, onEvent = null, ctx: given = null, later = new Set(), firstWaitMs = FIRST_SOUNDS_WAIT_MS, startWaitMs = SOUND_START_WAIT_MS, waitFirst = true, clipWait = SPEECH_CLIP_WAIT, songStall = SONG_STALL_WAIT } = {}) {
  const tell = (event) => { try { onEvent?.(event); } catch { /* a listener's fault never stops the sound */ } };
  const ctx = given ?? new AudioContext();
  await startSound(ctx, startWaitMs);
  const now = () => ctx.currentTime;
  const power = createSoundSwitch(ctx); // (its pause and resume, never two at once)

  // Buses: outside, cabin (behind a door filter), systems, engines, cockpit, voice.
  const master = ctx.createGain();
  // A safety limiter on the way out: the landing (reversers, callouts, the thump) peaked above
  // full scale and clipped. It only acts on the loudest peaks, above -6 dBFS.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.0005;
  limiter.release.value = 0.15;
  // The silent button (setSilent): every sound off at once and back, after the master (so the
  // end-of-flight fade keeps its own ramp) and the listener volumes (which keep their values).
  const silence = ctx.createGain();
  master.connect(silence).connect(limiter).connect(ctx.destination);
  // Two listener volumes: ambience (everything but voices) and voices.
  const ambienceVolume = ctx.createGain();
  const voiceVolume = ctx.createGain();
  // The moment's music eases the ambience and the voices down under it (src/music.js): each after the
  // player's own volume, so it multiplies it, never replaces it.
  const ambienceEase = ctx.createGain();
  ambienceVolume.connect(ambienceEase).connect(master);
  const voiceEase = ctx.createGain();
  voiceVolume.connect(voiceEase).connect(master);
  const doorFilter = ctx.createBiquadFilter();
  doorFilter.type = 'lowpass';
  doorFilter.frequency.value = 16000;
  doorFilter.connect(ambienceVolume);
  const buses = {};
  for (const name of ['outside', 'cabin', 'systems', 'engines', 'cockpit', 'voice']) {
    const g = ctx.createGain();
    g.gain.value = mix.buses[name] ?? 1;
    g.connect(name === 'cabin' ? doorFilter : name === 'voice' ? voiceVolume : ambienceVolume);
    buses[name] = g;
  }

  // Synthesised buffers, then recorded files.
  const sr = ctx.sampleRate;
  const toBuffer = (data) => { const b = ctx.createBuffer(1, data.length, sr); b.copyToChannel(data, 0); return b; };
  const buffers = {
    'hilo-chime': toBuffer(synth.renderHiLoChime(sr)),
    thump: toBuffer(synth.renderThump(sr)),
    'cabin-call': toBuffer(synth.renderCabinCall(sr)),
    'callback-chime': toBuffer(synth.renderCallbackChime(sr)),
    'gear-up': toBuffer(synth.renderGearUp(sr)),
    'knob-tick': toBuffer(synth.renderKnobTick(sr)),
    brown: toBuffer(synth.renderNoise(sr, 8, 'brown')),
    white: toBuffer(synth.renderNoise(sr, 8, 'white')),
    // The cockpit's quiet life, turbulence (a few of each, so they never repeat exactly), the door,
    // and the printer.
    'flaps-motor': toBuffer(synth.renderFlapsMotor(sr)),
    rattle: toBuffer(synth.renderRattle(sr, 21)),
    'rattle-2': toBuffer(synth.renderRattle(sr, 22)),
    'rattle-3': toBuffer(synth.renderRattle(sr, 23)),
    creak: toBuffer(synth.renderCreak(sr, 31)),
    'creak-2': toBuffer(synth.renderCreak(sr, 32)),
    'pen-click': toBuffer(synth.renderPenClick(sr)),
    'page-turn': toBuffer(synth.renderPageTurn(sr)),
    'cup-clink': toBuffer(synth.renderCupClink(sr)),
    'seat-creak': toBuffer(synth.renderSeatCreak(sr)),
    'door-buzzer': toBuffer(synth.renderDoorBuzzer(sr)),
    'door-unlock': toBuffer(synth.renderDoorUnlock(sr)),
    'acars-printer': toBuffer(synth.renderAcarsPrinter(sr)),
    'pax-chime': toBuffer(synth.renderPaxChime(sr)),
    // The approach and the landing.
    'ap-disconnect': toBuffer(synth.renderApDisconnect(sr)),
    'gear-down': toBuffer(synth.renderGearDown(sr)),
    touchdown: toBuffer(synth.renderTouchdown(sr)),
    spoilers: toBuffer(synth.renderSpoilers(sr)),
  };
  const coming = new Set(); // the recordings still on their way
  const waiting = {}; // the loops asked for before their recording came: name -> { fade, silent }
  async function loadFile(key, url) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      buffers[key] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch (err) {
      console.warn(`Sound "${key}" not loaded from ${url}: ${err.message}`);
    } finally {
      coming.delete(key);
      arrived(key);
    }
  }
  const chosen = Object.entries(mix.sounds).map(([name, s]) => [name, pickVariant(s, rand)]);
  // A sound made in code (no file) with a private recording on this Mac plays the recording instead.
  const recorded = chosen.filter(([, s]) => soundUrl(s, privateSounds));
  for (const [name] of recorded) coming.add(name);
  const firstLoad = Promise.all(recorded.filter(([name]) => !later.has(name)).map(([name, s]) => loadFile(name, soundUrl(s, privateSounds))));
  // The rest once the first have come (they never slow the first down), in the background.
  const loaded = firstLoad.then(() => Promise.all(recorded.filter(([name]) => later.has(name)).map(([name, s]) => loadFile(name, soundUrl(s, privateSounds)))));
  let firstTimer = null;
  const ready = Promise.race([firstLoad, new Promise((r) => { firstTimer = setTimeout(r, firstWaitMs); })]).then(() => clearTimeout(firstTimer));
  if (waitFirst) await ready;
  const settings = (name) => mix.sounds[name] ?? {};
  // The file each sound plays this flight (its variant, or its private version); 'code' when made in code.
  const files = Object.fromEntries(chosen.map(([name, s]) => [name, soundUrl(s, privateSounds) ?? 'code']));
  const fileOf = (name, s) => files[s.buffer && s.buffer !== name ? s.buffer : name] ?? (buffers[s.buffer ?? name] ? 'code' : null);

  function source(name, s, loop) {
    const buffer = buffers[s.buffer ?? name];
    if (!buffer) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    src.playbackRate.value = s.rate ?? 1;
    let tail = src;
    if (s.filter) {
      const f = ctx.createBiquadFilter();
      f.type = s.filter.type;
      f.frequency.value = s.filter.frequency;
      tail.connect(f);
      tail = f;
    }
    if (s.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = s.pan;
      tail.connect(p);
      tail = p;
    }
    const gain = ctx.createGain();
    tail.connect(gain);
    gain.connect(buses[s.bus ?? 'cockpit']);
    return { src, gain, buffer };
  }

  // The browser may stop the sound by itself (a phone call, another app, the tab long away) while the flight goes on.
  // The sound's clock then stands still, and everything started on it would be heard at once when it comes back: so a
  // one-off sound due meanwhile is missed, for good. What lasts carries on by itself (the loops, the engines, the air:
  // update() keeps their levels), and the crew's words keep their time (speakNow's safety timer). `waking`: the
  // browser was asked for its sound again less than WAKE_WAIT_MS ago; a sound started then has as long to be heard,
  // from its own start, or it is dropped.
  let waking = null; // the timer that ends the wait, from the last time it was asked
  const heardNow = () => ctx.state === 'running' || waking !== null;
  function begin(src, ...when) {
    src.start(...when);
    if (waking === null) return;
    setTimeout(() => {
      if (ctx.state === 'running' || hold.held()) return; // (paused again by the player: it finishes on resume)
      try { src.stop(); } catch { /* already over */ }
    }, WAKE_WAIT_MS);
  }
  function wake() {
    clearTimeout(waking);
    waking = setTimeout(() => { waking = null; }, WAKE_WAIT_MS);
  }

  // Returns the sound's node, or null when it is not heard (no recording, or the browser's sound stopped).
  function play(name, opts = {}) {
    if (!heardNow()) return null;
    const s = { ...settings(name), ...opts };
    const node = source(name, s, false);
    tell({ kind: 'sound', name, file: fileOf(name, s), ...(node ? {} : { missing: true }) });
    if (!node) return null;
    node.gain.gain.value = s.gain ?? 1;
    begin(node.src, 0, s.offset ?? 0);
    if (s.duration) {
      node.gain.gain.setTargetAtTime(0, now() + s.duration, 0.3);
      node.src.stop(now() + s.duration + 2);
    }
    return node;
  }

  // The flaps' motors run as long as the flaps travel (4 s a position, up to 14 s): one buffer
  // per length, each with its own spin-up and wind-down. Rendered ahead in the background, one at
  // a time, so moving the lever never waits for them. The mix's rate (a deeper motor below 1) plays
  // the buffer slower, so it is rendered that much shorter: heard, it lasts as long as the travel.
  const flapsRate = settings('flaps-motor').rate ?? 1;
  const flapsBuffer = (seconds) => {
    const length = Math.round(seconds * flapsRate * 10) / 10;
    const key = `flaps-motor-${length}`;
    buffers[key] ??= toBuffer(synth.renderFlapsMotor(sr, length));
    return key;
  };
  [4, 8, 12, 14].forEach((seconds, k) => setTimeout(() => flapsBuffer(seconds), 3000 + k * 700));
  function flaps(seconds) {
    // Varied a little each time around the mix's rate.
    if (seconds > 0) play('flaps-motor', { buffer: flapsBuffer(seconds), rate: flapsRate * (0.97 + rand() * 0.06) });
  }

  const loops = {};
  function loop(name, on, fade = 1.5, silent = false) {
    if (on && !loops[name]) {
      const s = settings(name);
      const node = source(name, s, true);
      // Its recording still on its way: it starts when it comes (arrived), unless turned off before.
      if (!node && coming.has(s.buffer ?? name)) { waiting[name] = { fade, silent }; return; }
      tell({ kind: 'loop', name, on: true, file: fileOf(name, s), ...(node ? {} : { missing: true }), ...(silent ? { silent } : {}) });
      if (!node) return;
      node.gain.gain.value = 0;
      node.src.start(0, Math.random() * node.buffer.duration);
      if (!silent) node.gain.gain.setTargetAtTime(s.gain ?? 1, now(), fade / 3);
      loops[name] = { ...node, base: s.gain ?? 1 };
    } else if (!on && waiting[name]) {
      delete waiting[name];
    } else if (!on && loops[name]) {
      const l = loops[name];
      delete loops[name];
      tell({ kind: 'loop', name, on: false });
      l.gain.gain.cancelScheduledValues(now());
      l.gain.gain.setTargetAtTime(0, now(), fade / 3);
      l.src.stop(now() + fade * 3);
    }
  }
  // A recording come (or given up on): the loops waiting for it start now, faded in as any.
  function arrived(key) {
    for (const [name, w] of Object.entries(waiting)) {
      if ((settings(name).buffer ?? name) !== key) continue;
      delete waiting[name];
      loop(name, true, w.fade, w.silent);
    }
  }
  function level(name, value, seconds = 0.15) {
    const l = loops[name];
    if (l) l.gain.gain.setTargetAtTime(l.base * value, now(), seconds);
  }

  // Engines: a whine that follows N2, plus a roar that follows N1. Engine 1 left, engine 2 right.
  function engineVoice(pan) {
    const out = ctx.createStereoPanner();
    out.pan.value = pan;
    out.connect(buses.engines);
    const whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    const whineFilter = ctx.createBiquadFilter();
    whineFilter.type = 'bandpass';
    whineFilter.Q.value = 4;
    const whineGain = ctx.createGain();
    whineGain.gain.value = 0;
    whine.connect(whineFilter).connect(whineGain).connect(out);
    whine.start();
    const roar = ctx.createBufferSource();
    roar.buffer = buffers.brown;
    roar.loop = true;
    const roarFilter = ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 400;
    const roarGain = ctx.createGain();
    roarGain.gain.value = 0;
    roar.connect(roarFilter).connect(roarGain).connect(out);
    roar.start(0, Math.random() * 8);
    return { whine, whineFilter, whineGain, roarFilter, roarGain };
  }
  const engines = { eng1: engineVoice(-0.6), eng2: engineVoice(0.6) };

  const apuWhine = ctx.createOscillator();
  apuWhine.type = 'triangle';
  const apuGain = ctx.createGain();
  apuGain.gain.value = 0;
  apuWhine.connect(apuGain).connect(buses.systems);
  apuWhine.start();
  loop('apu-hum', true, 1.5, true); // silent until update() follows the APU
  if (mix.sounds['rattle-bus']) loop('rattle-bus', true, 1.5, true); // silent until the air gets rough

  const rumble = ctx.createBufferSource();
  rumble.buffer = buffers.brown;
  rumble.loop = true;
  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.value = 220;
  const rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0;
  rumble.connect(rumbleFilter).connect(rumbleGain).connect(buses.engines);
  rumble.start();
  // Airflow over the cockpit once flying: a broad hiss that grows with speed.
  const airflow = ctx.createBufferSource();
  airflow.buffer = buffers.brown;
  airflow.loop = true;
  const airflowBand = ctx.createBiquadFilter();
  airflowBand.type = 'bandpass';
  airflowBand.frequency.value = 700;
  airflowBand.Q.value = 0.4;
  const airflowGain = ctx.createGain();
  airflowGain.gain.value = 0;
  airflow.connect(airflowBand).connect(airflowGain).connect(buses.engines);
  airflow.start(0, Math.random() * 8);
  // A looped noise through a filter into a bus, silent until update() raises its gain.
  function noiseLayer(buffer, type, frequency, q, bus, rate = 1, pan = 0) {
    const src = ctx.createBufferSource();
    src.buffer = buffers[buffer];
    src.loop = true;
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    if (q) filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    src.connect(filter).connect(gain).connect(panner).connect(buses[bus]);
    src.start(0, Math.random() * 8);
    return { filter, gain };
  }
  // Reverse thrust: a broad roar over the engines, a deep body on each side and a rushing top.
  const revBody = [noiseLayer('brown', 'lowpass', 900, 0, 'engines', 1, -0.7), noiseLayer('brown', 'lowpass', 900, 0, 'engines', 0.97, 0.7)];
  const revRush = noiseLayer('white', 'bandpass', 1100, 0.6, 'engines');
  // The gear down in flight: the wheels and doors in the airflow, a low rumble.
  const gearWind = noiseLayer('brown', 'lowpass', 280, 0, 'engines', 0.85);
  // The brakes on the landing roll: a low moan whose pitch falls as the wheels slow, over a grind.
  const brakeMoan = ctx.createOscillator();
  brakeMoan.type = 'triangle';
  brakeMoan.frequency.value = 120;
  const brakeMoanGain = ctx.createGain();
  brakeMoanGain.gain.value = 0;
  brakeMoan.connect(brakeMoanGain).connect(buses.engines);
  brakeMoan.start();
  const brakeGrind = noiseLayer('brown', 'bandpass', 160, 2, 'engines', 1.6);
  // The rolling's body and surface (rollLevels), a little apart in time from the rumble.
  const rollBody = noiseLayer('brown', 'bandpass', 130, 1.1, 'engines', 0.9);
  const rollSurface = noiseLayer('brown', 'bandpass', 380, 1.4, 'engines', 1.3);
  let roughness = 1; // the taxiway's surface, slowly uneven: drifts to a new target every few seconds
  let roughTarget = 1;
  let roughIn = 0;
  let landing = {};
  let thumpPhase = 0;
  // Turbulence: rattles and creaks at random moments, the rougher the air the more often.
  let rattleIn = 0;
  let looseIn = 0;
  const takeoffRattles = rand() < TAKEOFF_RATTLE_SHARE; // this flight's take-off run rattles, or not
  let rollLooseIn = 0;
  let shookFor = 0; // seconds the take-off rattles' quick fade still holds after the run's last shake

  // The wheels touching (main.js, on the step they do): the recording, its thump on this instant, its
  // roll then following the ground speed in update(). The synth touchdown (renderTouchdown) is not
  // layered under it: the recording has its own thump, a second one a few ms off blurs it, and the
  // synth's tyre chirps (about 2 kHz) are the sharp sound the volume rule keeps out. It stays as the
  // fallback when the recording isn't loaded.
  let touchdownRoll = null; // { node, fromKt, base, from }
  function touchdown(s) {
    if (touchdownRoll) { touchdownRoll.node.gain.gain.setTargetAtTime(0, now(), 0.1); touchdownRoll.node.src.stop(now() + 1); }
    touchdownRoll = null;
    if (!buffers['touchdown-roll']) { play('touchdown'); return; }
    const node = play('touchdown-roll', { offset: TOUCHDOWN_ROLL.preroll - TOUCHDOWN_ROLL.lead });
    if (!node) return; // missed: the browser's sound is stopped
    // Started mid-file (its own fade-in skipped): a 10 ms ramp from silence, so the start never clicks.
    const base = settings('touchdown-roll').gain ?? 1;
    const t = now();
    node.gain.gain.setValueAtTime(0, t);
    node.gain.gain.linearRampToValueAtTime(base, t + 0.01);
    touchdownRoll = { node, fromKt: s.speed ?? 0, base, from: t + 0.01 };
    node.src.onended = () => { if (touchdownRoll?.node === node) touchdownRoll = null; };
  }
  function followTouchdown(s, t) {
    if (!touchdownRoll) return;
    const { node, fromKt, base, from } = touchdownRoll;
    if (!s.touchdown || s.airborne) {
      // Taken back into the air (a chapter jump): gone quickly, never cut.
      node.gain.gain.setTargetAtTime(0, t, 0.15);
      node.src.stop(t + 1.5);
      touchdownRoll = null;
      return;
    }
    node.gain.gain.setTargetAtTime(base * touchdownRollLevel(s.speed, fromKt), Math.max(t, from), 0.5); // after the start's ramp
  }

  // real: the real seconds behind dt (at ×2 and ×4 fewer than flown); not given, as at ×4.
  function update(s, dt, real = dt / 4) {
    const t = now();
    followTouchdown(s, t);
    const aircraft = aircraftOf(s);
    for (const id of ['eng1', 'eng2']) {
      const e = s[id];
      const v = engines[id];
      const f = 120 + e.n2 * 40;
      v.whine.frequency.setTargetAtTime(f, t, 0.1);
      v.whineFilter.frequency.setTargetAtTime(f, t, 0.1);
      v.whineGain.gain.setTargetAtTime(Math.min(1, e.n2 / 25) * 0.06, t, 0.2);
      v.roarFilter.frequency.setTargetAtTime(300 + e.n1 * 30, t, 0.3);
      const master = s.controls?.[id === 'eng1' ? 'master1' : 'master2'] ?? 'on';
      v.roarGain.gain.setTargetAtTime(engineRoar(e, { airborne: s.airborne, master, aircraft }), t, 0.4);
    }
    // The first tick sets it outright (a chapter starting with the engines running), then it follows slowly.
    if (voiceLevelSet) cockpitVoice.gain.setTargetAtTime(cockpitVoiceLevel(s, mix), t, 2);
    else { cockpitVoice.gain.setValueAtTime(cockpitVoiceLevel(s, mix), t); voiceLevelSet = true; }
    apuWhine.frequency.setTargetAtTime(150 + s.apu.n * 22, t, 0.2);
    apuGain.gain.setTargetAtTime((s.apu.n / 100) * 0.015, t, 0.3);
    level('apu-hum', s.apu.n / 100);
    // Rough air: the airflow rises by up to half again, in uneven gusts.
    const turbulence = s.turbulence ?? 0;
    const gust = 1 + 0.5 * turbulence * (0.6 + 0.4 * rand());
    airflowGain.gain.setTargetAtTime(s.airborne ? Math.min(1, s.speed / 300) * 0.35 * gust : 0, t, 1.5);
    if (turbulence > 0) {
      rattleIn -= dt;
      if (rattleIn <= 0) {
        const r = nextRattle(rand, turbulence);
        play(r.name, { buffer: r.buffer, gain: (settings(r.name).gain ?? 1) * r.level, pan: r.pan, rate: r.rate });
        rattleIn = r.in;
      }
    } else {
      rattleIn = 0.5 + rand() * 1.5; // the first rattle comes soon after the air gets rough
    }
    // Medium turbulence and up (recordings): loose things now and then, and the bus's rattling bed
    // fading in and out slowly. Only in the air; on the ground, and in calm or light air, silent.
    const rough = s.airborne ? turbulence : 0;
    // ...or, on a rattly flight's take-off run, lightly (takeoffRattle).
    const shake = takeoffRattles ? takeoffRattle(s) : 0;
    // Quick in and, at lift-off, quick out (1 s); turbulence's own bed keeps its slow 2 s.
    shookFor = shake > 0 ? 3 : Math.max(0, shookFor - dt);
    level('rattle-bus', Math.max(rattleBedLevel(rough), 0.45 * shake), shookFor > 0 ? 0.8 : 2);
    if (rough >= MEDIUM_TURBULENCE) {
      looseIn -= dt;
      if (looseIn <= 0) {
        const r = nextLooseThing(rand, rough);
        if (mix.sounds[r.name]) play(r.name, { gain: (settings(r.name).gain ?? 1) * r.level, pan: r.pan, rate: r.rate });
        looseIn = r.in;
      }
    } else {
      looseIn = 4 + rand() * 8; // the first loose thing a few seconds after the air gets rough
    }
    // Reverse thrust, the gear in the airflow, the brakes on the landing roll.
    const l = landingLevels(s, landing, dt);
    landing = l.memory;
    const revFade = s.rev ? 0.25 : 0.6; // spools up quickly, dies away slower as the reversers stow
    for (const body of revBody) {
      body.gain.gain.setTargetAtTime(l.rev * 0.6, t, revFade);
      body.filter.frequency.setTargetAtTime(500 + 600 * l.rev, t, 0.4);
    }
    revRush.gain.gain.setTargetAtTime(l.rev * 0.12, t, revFade);
    gearWind.gain.gain.setTargetAtTime(l.gearWind * 0.6 * gust, t, 1.2); // its deep rumble +2.5 dB (Remy, 11 Nov)
    brakeMoan.frequency.setTargetAtTime(l.brakePitch, t, 0.3);
    brakeMoanGain.gain.setTargetAtTime(l.braking * 0.05, t, 0.3);
    brakeGrind.gain.gain.setTargetAtTime(l.braking * 0.35, t, 0.3);
    // On the ground, rolling (the take-off run, the landing roll, taxiing): the runway's rumble,
    // body and surface, a little uneven as the surface changes.
    const rolling = !s.airborne && (s.taxiing || s.speed > 1);
    roughIn -= dt;
    if (roughIn <= 0) { roughTarget = 0.75 + rand() * 0.5; roughIn = 1.5 + rand() * 3; }
    roughness += (roughTarget - roughness) * Math.min(1, dt / 1.2);
    const roll = rollLevels(s.speed, rolling);
    rumbleGain.gain.setTargetAtTime(roll.rumble, t, 0.3);
    rollBody.gain.gain.setTargetAtTime(roll.body * roughness, t, 0.4);
    rollSurface.gain.gain.setTargetAtTime(roll.surface * roughness, t, 0.4);
    if (rolling && s.speed > 3) {
      thumpPhase += (dt * s.speed * 0.514) / 15; // a centreline light every 15 m
      while (thumpPhase >= 1) {
        thumpPhase -= 1;
        if (real > LATE_TICK && thumpPhase >= 1) continue; // a late tick: the lights already passed are missed, never all heard at once
        // Clear already taxiing (Remy, 11 Nov: the bumps unheard in the background), each a little
        // different; the mix's gain sets the level.
        play('thump', { gain: (settings('thump').gain ?? 0.3) * thumpLevel(s.speed, rand), rate: 0.94 + rand() * 0.12 });
      }
    }
    // The take-off run on a rattly flight: the bus's bed (above) and, now and then, a cup or, faster,
    // the box: Remy's recordings, light (the coded ticks are too bright for it).
    if (shake > 0) {
      rollLooseIn -= dt;
      if (rollLooseIn <= 0) {
        const r = nextLooseThing(rand, shake > 0.7 ? STRONG_TURBULENCE : MEDIUM_TURBULENCE);
        if (r && mix.sounds[r.name]) play(r.name, { gain: (settings(r.name).gain ?? 1) * r.level * (0.3 + 0.3 * shake), pan: r.pan, rate: r.rate });
        rollLooseIn = 2.5 + rand() * 4.5;
      }
    } else {
      rollLooseIn = 1 + rand() * 3;
    }
  }

  // The cockpit voices' own level (cockpitVoiceLevel), followed slowly (as the engines start or stop).
  const cockpitVoice = ctx.createGain();
  cockpitVoice.gain.value = cockpitVoiceLevel({}, mix);
  let voiceLevelSet = false;

  // Voices: one effect chain per kind of speaker, and lines queued so they never overlap.
  // dest: where the chain ends, the voice bus (the captain's announcements: the PA channel).
  function voiceChain(effect, dest = buses.voice) {
    const input = ctx.createGain();
    if (effect === 'dry') { input.connect(cockpitVoice).connect(buses.voice); return input; }
    const [lo, hi] = BANDS[effect];
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = lo;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = hi;
    input.connect(hp).connect(lp);
    if (effect === 'radio' || effect === 'traffic') {
      // VHF airband: a steep, thin band with a nasal bump, squashed flat by the
      // radio's automatic gain control, then pushed into distortion.
      const hp2 = ctx.createBiquadFilter();
      hp2.type = 'highpass';
      hp2.frequency.value = lo;
      const lp2 = ctx.createBiquadFilter();
      lp2.type = 'lowpass';
      lp2.frequency.value = hi;
      const nasal = ctx.createBiquadFilter();
      nasal.type = 'peaking';
      nasal.frequency.value = 1800;
      nasal.Q.value = 1.2;
      nasal.gain.value = 4; // was +7: the hard, nasal top (Remy, 11 Nov: "un peu aigus")
      const agc = ctx.createDynamicsCompressor();
      agc.threshold.value = -38;
      agc.knee.value = 6;
      agc.ratio.value = 14;
      agc.attack.value = 0.002;
      agc.release.value = 0.12;
      const drive = ctx.createGain();
      drive.gain.value = 2.4; // was 3.5: less crunch
      const shaper = ctx.createWaveShaper();
      shaper.curve = synth.softClipCurve(7);
      // A soft ceiling after the distortion, three gentle low-passes: its harmonics above the band no
      // longer pass. Their Q is in dB (the Web Audio API's low-pass): -3 dB is flat, no bump below.
      const ceiling = CEILING.map(([frequency, q]) => {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = frequency;
        f.Q.value = q;
        return f;
      });
      const out = ctx.createGain();
      out.gain.value = radioOutGain(effect, mix);
      lp.connect(hp2).connect(lp2).connect(nasal).connect(agc).connect(drive).connect(shaper)
        .connect(ceiling[0]).connect(ceiling[1]).connect(ceiling[2]).connect(out).connect(buses.voice);
    } else if (effect === 'cockpit-speaker') {
      // The aircraft's own voice from the cockpit loudspeakers: flat and a little boxy, a bump in the
      // middle so it cuts through, held level by a light compressor, and loud.
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1400;
      mid.Q.value = 1;
      mid.gain.value = 5;
      const box = ctx.createBiquadFilter();
      box.type = 'peaking';
      box.frequency.value = 600;
      box.Q.value = 2.5;
      box.gain.value = 3;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -24;
      comp.knee.value = 10;
      comp.ratio.value = 3;
      comp.attack.value = 0.005;
      comp.release.value = 0.15;
      const out = ctx.createGain();
      out.gain.value = 1.1;
      lp.connect(mid).connect(box).connect(comp).connect(out).connect(buses.voice);
    } else if (effect === 'pa') {
      // Cabin loudspeakers heard from the flight deck: boxy, a little muffled, a short echo.
      const box = ctx.createBiquadFilter();
      box.type = 'peaking';
      box.frequency.value = 2400;
      box.gain.value = 5;
      const muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = 2200;
      const echo = ctx.createDelay(0.5);
      echo.delayTime.value = 0.07;
      const echoGain = ctx.createGain();
      echoGain.gain.value = 0.25;
      const out = ctx.createGain();
      out.gain.value = 0.7;
      lp.connect(box).connect(muffle).connect(out).connect(dest);
      muffle.connect(echo).connect(echoGain).connect(out);
    } else {
      lp.connect(buses.voice);
    }
    return input;
  }
  const chains = Object.fromEntries(VOICE_EFFECTS.map((e) => [e, voiceChain(e)]));

  // The PA chime (the tri-tone) into `dest`, the same loudspeaker chain as the announcement it opens.
  // Returns how long to wait before the first words: the chime, then a breath. 0 if it didn't load.
  // missable: over a cockpit line, whose time goes on without the sound: missed if the browser's is stopped. (An
  // announcement waits on the sound's own clock, so its chime waits with it.)
  function paChime(dest, missable = false) {
    const buffer = buffers['pa-chime'];
    if (buffer && missable && !heardNow()) return buffer.duration + 0.3 + rand() * 0.5;
    tell({ kind: 'pa-chime', file: files['pa-chime'] ?? null, ...(buffer ? {} : { missing: true }) });
    if (!buffer) return 0;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = settings('pa-chime').gain ?? 1;
    src.connect(gain).connect(dest);
    src.onended = () => gain.disconnect();
    if (missable) begin(src); else src.start();
    return buffer.duration + 0.3 + rand() * 0.5;
  }

  // onStart: called the moment the line is actually heard (for the subtitle). signal: aborted by a
  // flush (skip to descent), which drops the line if not yet heard, or cuts it off. chime: the cabin
  // crew on the PA, so the PA chime rings first (paChime).
  // level: the voice's own gain (voiceLevel in src/cast.js: every voice as loud as the others).
  const clipLoads = new Map(); // url: its download under way (speakNow)
  const clips = createClipStore(); // the voice clips kept decoded (the crew's and the announcements')
  // A voice clip fetched and decoded into the store; one download a clip at a time (a line said again while its
  // clip is still loading waits on the same one). Resolves with the clip itself, so the line that waited plays it
  // even if the store has let it go meanwhile (another clip come at the same moment); null when it failed (the line
  // is said without it).
  function loadClip(url) {
    if (!clipLoads.has(url)) {
      clipLoads.set(url, (async () => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          clips.set(url, buffer);
          return buffer;
        } catch (err) {
          console.warn(`Voice clip not loaded from ${url}: ${err.message}`);
          return null;
        }
      })().finally(() => clipLoads.delete(url)));
    }
    return clipLoads.get(url);
  }
  // The player's pause (suspend) holds every wait here: a line paused mid-way finishes on resume, and the
  // next one waits for it (createHold). A line due while paused is not started (no subtitle) until resume.
  const hold = createHold();
  let closed = false; // close(): the engine let go, every call a quiet no-op (closeQuietly)
  // Until not paused: again after each release, in case a pause came straight back (a resume and a pause in one turn).
  const stillHeld = async (signal) => { while (hold.held() && !signal.aborted) await hold.until(signal); };
  async function speakNow(signal, effect, text, url, onStart, chime = false, level = 1) {
    if (closed) return; // the engine let go (the gate): a line still queued is over, unheard
    let buffer = url ? clips.get(url) : null;
    if (url && !buffer) {
      // The wait for it ends with the line's signal, or as soon as the clip has come (its timer and listener go).
      const enough = new AbortController();
      const cut = () => enough.abort();
      signal.addEventListener('abort', cut, { once: true });
      buffer = await Promise.race([loadClip(url), hold.sleep(clipWait * 1000, enough.signal).then(() => null)]);
      enough.abort();
      signal.removeEventListener('abort', cut);
    }
    await stillHeld(signal);
    if (signal.aborted) return;
    if (chime) {
      const seconds = paChime(chains[effect], true);
      await hold.sleep(seconds * 1000, signal);
      await stillHeld(signal);
      if (signal.aborted) return;
    }
    // No hiss under radio voices and no squelch clicks around them: Remy, 11 Nov 2026, off completely.
    onStart?.(Boolean(buffer));
    duckCabinPa(true);
    // The moment's music dips a few seconds under our crew, our radio calls and the cabin (src/music.js).
    const dips = Boolean(buffer) && musicDips(effect);
    if (dips) musicDip(true);
    if (buffer) {
      await new Promise((resolve) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        if (level === 1) src.connect(chains[effect]);
        else {
          const g = ctx.createGain();
          g.gain.value = level;
          src.connect(g).connect(chains[effect]);
          src.addEventListener('ended', () => g.disconnect());
        }
        const over = new AbortController(); // the line over: its safety timer goes
        const finish = () => { over.abort(); signal.removeEventListener('abort', stop); resolve(); };
        src.onended = finish;
        src.start();
        const stop = () => { try { src.stop(); } catch { /* already over */ } finish(); };
        signal.addEventListener('abort', stop, { once: true });
        // If the sound never ends (the browser stopped the audio), the line still finishes; the player's
        // pause holds this timer, as it holds the sound.
        hold.sleep((buffer.duration + 2) * 1000, over.signal).then((full) => { if (full) stop(); });
      });
    } else {
      await hold.sleep(Math.max(1200, text.length * 70), signal);
    }
    if (dips) musicDip(false);
    duckCabinPa(false);
    await hold.sleep(300, signal);
  }
  const speech = createSpeechQueue(speakNow);
  // effect: the line's own (a controller to other traffic: the say event's effect, src/runner.js);
  // without it, the speaker's.
  // level: the voice's own gain (src/cast.js voiceLevel).
  const speak = (speaker, text, url, onStart, lineFx = null, level = 1) => {
    const effect = lineEffect(speakers, speaker, lineFx);
    const heard = (withClip) => { tell({ kind: 'line', speaker, text, clip: withClip ? url : null, effect }); onStart?.(); };
    return speech.speak(effect, text, url, heard, CABIN_PA_SPEAKERS.includes(speaker), level);
  };

  // The PA channel (src/announcements.js): beside the cockpit's speech, never waited on, ducked a
  // few dB while anyone in the cockpit speaks. The cabin crew come through the closed cockpit door:
  // muffled, quieter than the cockpit, a little of the cabin's echo. The captain's own PA lines are
  // his voice in the cockpit, with the usual captain-PA sound (not muffled); he only starts one
  // while nobody in the cockpit is speaking.
  const PA_DUCK = 0.5; // -6 dB while cockpit speech plays
  const PA_UNDER = 0.4; // -8 dB: a cabin announcement carrying on under the captain's own
  const paBus = ctx.createGain();
  paBus.connect(buses.voice);
  let ducks = 0;
  function duckCabinPa(on) {
    ducks = Math.max(0, ducks + (on ? 1 : -1));
    paBus.gain.setTargetAtTime(ducks ? PA_DUCK : 1, now(), ducks ? 0.08 : 0.5);
  }
  // mix.cabinPa may set how muffled and how echoing it is: door ([first, second] low-pass, Hz), room
  // (the reflections' level), feedback, roomDelay ([first, second] reflection, s); unset, today's.
  const CABIN_PA = { door: [1050, 1400], room: 0.28, feedback: 0.22, roomDelay: [0.045, 0.11], ...mix.cabinPa };
  {
    const input = ctx.createGain();
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 220; // the small cabin loudspeakers: no low end
    const horn = ctx.createBiquadFilter();
    horn.type = 'peaking'; // their honk, before the door takes the top off
    horn.frequency.value = 800;
    horn.Q.value = 1.4;
    horn.gain.value = 4;
    const door1 = ctx.createBiquadFilter();
    door1.type = 'lowpass';
    door1.frequency.value = CABIN_PA.door[0];
    door1.Q.value = 0.6;
    const door2 = ctx.createBiquadFilter();
    door2.type = 'lowpass'; // two in a row: a steep, closed-door muffle
    door2.frequency.value = CABIN_PA.door[1];
    door2.Q.value = 0.5;
    // The cabin's length: two short, soft reflections off the bulkheads, a little fed back.
    const roomA = ctx.createDelay(0.5);
    roomA.delayTime.value = CABIN_PA.roomDelay[0];
    const roomB = ctx.createDelay(0.5);
    roomB.delayTime.value = CABIN_PA.roomDelay[1];
    const roomGain = ctx.createGain();
    roomGain.gain.value = CABIN_PA.room;
    const feedback = ctx.createGain();
    feedback.gain.value = CABIN_PA.feedback;
    const out = ctx.createGain();
    out.gain.value = 0.42; // ambience: well under the cockpit's voices
    input.connect(hp).connect(horn).connect(door1).connect(door2).connect(out).connect(paBus);
    door2.connect(roomA).connect(roomGain).connect(out);
    door2.connect(roomB).connect(roomGain);
    roomB.connect(feedback).connect(roomB);
    chains['cabin-pa'] = input;
  }

  // Waits `seconds` of the audio clock: frozen while the game is paused (the context suspended),
  // never sped up by ×2 or ×4. Cut short by `signal`.
  function audioWait(seconds, signal) {
    return new Promise((resolve) => {
      if (signal.aborted) { resolve(); return; }
      const tick = ctx.createConstantSource();
      const silent = ctx.createGain();
      silent.gain.value = 0;
      tick.connect(silent).connect(ctx.destination);
      const end = () => {
        signal.removeEventListener('abort', end);
        try { tick.stop(); } catch { /* over */ }
        tick.disconnect();
        silent.disconnect();
        resolve();
      };
      tick.onended = end;
      signal.addEventListener('abort', end, { once: true });
      tick.start();
      tick.stop(now() + seconds);
    });
  }

  // One announcement line into `gain` (this announcement's, for its fade). onStart as it is heard
  // (main.js gives one to the captain's lines only, for their subtitle). No clip: a cabin line
  // passes unheard; a captain's line shows its subtitle for as long as it would take to say.
  async function paLine(line, gain, signal) {
    let buffer = line.url ? clips.get(line.url) : null;
    if (line.url && !buffer) buffer = await loadClip(line.url);
    // A clip come while paused waits for the resume, as the crew's lines do (stillHeld): nothing shown or heard meanwhile.
    await stillHeld(signal);
    if (signal.aborted || closed) return;
    tell({ kind: 'pa', speaker: line.speaker, text: line.text, clip: buffer ? line.url : null });
    if (!buffer) {
      if (line.speaker === 'CAPTAINPA') { line.onStart?.(); await audioWait(Math.max(1.2, line.text.length * 0.07), signal); }
      return;
    }
    line.onStart?.();
    musicDip(true); // the cabin and the captain on the PA: the moment's music dips under them too
    await new Promise((resolve) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      // line.level: the voice's own gain (src/cast.js voiceLevel).
      if ((line.level ?? 1) === 1) src.connect(gain);
      else {
        const g = ctx.createGain();
        g.gain.value = line.level;
        src.connect(g).connect(gain);
        src.addEventListener('ended', () => g.disconnect());
      }
      const stop = () => { try { src.stop(now() + 2); } catch { /* over */ } resolve(); };
      src.onended = () => { signal.removeEventListener('abort', stop); resolve(); };
      signal.addEventListener('abort', stop, { once: true });
      src.start();
    });
    musicDip(false);
  }
  const captainPa = voiceChain('pa', paBus);

  // Plays a whole announcement, [{ speaker, text, url, gap, onStart }] (gap: seconds before the
  // line; onStart: a captain's line is heard, for its subtitle), in the background. One at a time
  // (createPaChannel): a new one waits for the one still playing to end, up to ANNOUNCE_WAIT
  // seconds, then fades it out. Resolves when it is over or stopped.
  const pa = createPaChannel({
    wait: audioWait,
    // A newer announcement came while this one waited its turn: it is never heard (the event log only).
    onReplaced: (lines) => tell({ kind: 'pa-replaced', text: lines[0]?.text ?? null }),
    start(lines, signal) {
      const cabin = ctx.createGain();
      cabin.connect(chains['cabin-pa']);
      const captain = ctx.createGain();
      captain.connect(captainPa);
      const gains = [cabin, captain];
      const done = runAnnouncement(lines, {
        wait: (seconds) => audioWait(seconds, signal),
        speechIdle: speech.idle,
        play: (line) => paLine(line, line.speaker === 'CAPTAINPA' ? captain : cabin, signal),
        chime: () => audioWait(paChime(cabin), signal), // into this announcement's gain: it fades with it
      }, signal).then(() => {
        if (!signal.aborted) setTimeout(() => { cabin.disconnect(); captain.disconnect(); }, 2000);
      });
      // The captain's announcement over this one (src/announcements.js): ducked behind him, then back.
      const duck = (on) => {
        for (const gain of gains) {
          gain.gain.cancelScheduledValues(now());
          gain.gain.setTargetAtTime(on ? PA_UNDER : 1, now(), on ? 0.15 : 0.6);
        }
      };
      const fade = (seconds) => {
        for (const gain of gains) {
          gain.gain.cancelScheduledValues(now());
          gain.gain.setTargetAtTime(0, now(), seconds / 3);
          setTimeout(() => gain.disconnect(), (seconds + 1) * 1000);
        }
      };
      return { done, fade, duck };
    },
  });
  // Moment music (src/music.js, scene1/main.js): the moment's songs taking turns, a breath of hum between
  // them, each streamed from its file by an <audio> element (a song is minutes long: never decoded
  // whole), through the moment's fade (in, the roll-out's, the player's stop), its dip under our voices
  // (musicDip) and its level (mix.json's music), into the master: so the silent button (M) silences it
  // like every other sound and the end-of-flight fade takes it too; the pause screen holds it (suspend).
  // While it plays, the cockpit's own sound (the ambience: everything but the voices and the music) and
  // the voices ease down to the moment's levels, times the player's own Ambience and Voices settings,
  // slowly, along a gentle S-curve (Remy, 12 Nov: "should not be rushed, make it feel smooth, building
  // the moment"). The player's Music volume scales the music's level.
  const MUSIC = musicMix(mix);
  const musicOut = ctx.createGain();
  musicOut.gain.value = MUSIC.level;
  const musicDipGain = ctx.createGain();
  musicDipGain.connect(musicOut).connect(master);
  const musicFade = ctx.createGain();
  musicFade.gain.value = 0;
  musicFade.connect(musicDipGain);
  let dipDepth = MUSIC.dip.depth;
  let dipping = 0;
  function musicDip(on) {
    dipping = Math.max(0, dipping + (on ? 1 : -1));
    const g = musicDipGain.gain;
    g.cancelScheduledValues(now());
    g.setValueAtTime(g.value, now());
    if (dipping) g.setTargetAtTime(dipDepth, now(), MUSIC.dip.down / 3);
    else g.setTargetAtTime(1, now() + MUSIC.dip.hold, MUSIC.dip.up / 3);
  }
  // A param to `to` over `seconds` from `at` (audio clock), along a raised-cosine S-curve (slow to leave,
  // slow to arrive: no audible step), from `from` (its level now when not given). Drawn as short linear
  // ramps, so a newer ease can always take over from wherever this one is.
  function sCurve(param, to, seconds, at = now(), from = null) {
    const start = from ?? param.value;
    param.cancelScheduledValues(now());
    param.setValueAtTime(start, now());
    const t0 = Math.max(now(), at);
    if (t0 > now()) param.setValueAtTime(start, t0);
    const steps = 48;
    const length = Math.max(0.05, seconds);
    for (let i = 1; i <= steps; i++) param.linearRampToValueAtTime(start + ((to - start) * (1 - Math.cos((Math.PI * i) / steps))) / 2, t0 + (length * i) / steps);
  }
  // The cockpit's sound and the voices under the music: to { ambience, voices } over `seconds` from `at`;
  // from: { ambience, voices } to start from (their levels now when not given).
  function easeUnder(levels, seconds, at = now(), from = null) {
    sCurve(ambienceEase.gain, levels.ambience, seconds, at, from?.ambience ?? null);
    sCurve(voiceEase.gain, levels.voices, seconds, at, from?.voices ?? null);
  }
  const FULL = { ambience: 1, voices: 1 };
  let musicVolume = 1; // the player's Music volume (setVolumes)
  const underTarget = (m) => (musicVolume > 0 ? m.under : FULL);
  // Calls fn once the audio clock reaches `at` (frozen while paused, like the fades themselves).
  function atAudioTime(at, fn) {
    const tick = ctx.createConstantSource();
    const quiet = ctx.createGain();
    quiet.gain.value = 0;
    tick.connect(quiet).connect(ctx.destination);
    tick.onended = () => { tick.disconnect(); quiet.disconnect(); fn(); };
    tick.start();
    tick.stop(Math.max(now(), at));
  }
  // Each song fetched whole once, when it is about to be needed, and played from memory (so it can start
  // anywhere in it, on any server: a plain one can't send part of a file). url: its object URL, or null.
  // The player's own tracks (the cruise playlist, src/playlist.js) are object URLs of files on this
  // computer already: played as they are, never copied into memory.
  const fetched = new Map();
  // A song's bytes, as they come. One whose download brings nothing for songStall seconds is given up (an error, as a
  // song that is not there); the player's pause holds the count.
  async function downloadSong(url) {
    const gone = new AbortController();
    async function soon(promise) {
      const came = new AbortController();
      const stalled = hold.sleep(songStall * 1000, came.signal).then((full) => { if (full) throw new Error(`nothing came for ${songStall} s`); });
      try { return await Promise.race([promise, stalled.then(() => promise)]); } finally { came.abort(); }
    }
    try {
      const res = await soon(fetch(url, { signal: gone.signal }));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const reader = res.body?.getReader?.();
      if (!reader) return await soon(res.blob());
      const pieces = [];
      for (;;) {
        const { done, value } = await soon(reader.read());
        if (done) return new Blob(pieces, { type: res.headers?.get('content-type') ?? '' });
        pieces.push(value);
      }
    } catch (err) {
      gone.abort(); // the browser lets the download go
      throw err;
    }
  }
  function fetchSong(url) {
    if (String(url).startsWith('blob:')) return Promise.resolve(url);
    if (!fetched.has(url)) {
      fetched.set(url, downloadSong(url)
        .then((blob) => URL.createObjectURL(blob))
        .catch((err) => { console.warn(`Music "${url}" not loaded: ${err.message}`); fetched.delete(url); return null; }));
    }
    return fetched.get(url);
  }
  // The music playing now: { songs: [{ url }], breath: { min, max }, index, el, src, heard, playing,
  // breathing, ending } (ending: the fade-out that will let it go; a newer play or fade takes over).
  let music = null;
  function letTrackGo(m) {
    if (!m?.el) return;
    const { el, src } = m;
    m.el = null;
    m.src = null;
    el.onended = null;
    el.onerror = null;
    el.pause();
    src.disconnect();
    el.removeAttribute('src');
    el.load();
  }
  function musicRelease() {
    if (!music) return;
    letTrackGo(music);
    music.playing = false;
    music = null;
  }
  // Plays song `index` of the moment from `from` seconds into it; resolves true once it is heard. The
  // next song is fetched meanwhile; when this one ends, a breath of hum, then the next.
  async function playTrack(m, index, from) {
    const song = m.songs[index];
    const objectUrl = await fetchSong(song.url);
    if (!objectUrl || music !== m || !m.playing) return false;
    letTrackGo(m);
    const el = new Audio();
    el.preload = 'auto';
    el.src = objectUrl;
    const src = ctx.createMediaElementSource(el);
    src.connect(musicFade);
    Object.assign(m, { el, src, index, breathing: false, loaded: false });
    const ok = await (el.readyState >= 1 || new Promise((resolve) => {
      el.addEventListener('loadedmetadata', () => resolve(true), { once: true });
      el.addEventListener('error', () => resolve(false), { once: true });
    }));
    if (!ok || music !== m || m.el !== el) return false;
    m.loaded = true;
    try { el.currentTime = Math.min(from, Math.max(0, (el.duration || Infinity) - 1)); } catch { /* from the start */ }
    el.onended = () => { if (music === m && m.el === el) breathe(m, index); };
    el.onerror = el.onended; // a song that breaks while playing: its breath, then the next
    // Paused meanwhile (the pause screen), or the browser still starting its sound again: resume() starts it.
    if (ctx.state === 'running') startSong(m, el);
    tell({ kind: 'music', action: 'song', url: song.url, from });
    if (m.songs.length > 1) fetchSong(m.songs[(index + 1) % m.songs.length].url); // ready for its turn
    return true;
  }
  // Asks the browser to play the song's element. It may refuse (the promise rejects: a tab long in the
  // background, no click yet): then nothing is heard, and the music is let go as if it had never started
  // (refused below). Started: `sounded`, the moment's music has been heard.
  function startSong(m, el) {
    el.play().then(() => { if (music === m && m.el === el) m.sounded = true; }, (err) => {
      if (err?.name === 'AbortError' || music !== m || m.el !== el) return; // a newer song or a stop came first
      if (!m.loaded) return; // asked by a click while it still loads (resume): playTrack starts it once it has, or tries the next
      console.warn(`Music not started: ${err?.message ?? err}`);
      refused(m);
    });
  }
  // A song that waits for the sound (paused, or arrived before the browser's sound was back) starts.
  function startWaitingSong() {
    if (!hold.held() && music?.playing && music.el?.paused && !music.el.ended) startSong(music, music.el);
  }
  // The browser refused to start a song (the plan of 17 Dec, task I; Remy, 18 Dec: "hum back, song kept"): the
  // hum and the voices come back to their levels with no music, as when the music ends, and the game is told.
  // Not one note heard yet: onRefused (the moment's song is kept for next time, src/music.js refused()), or onEnd
  // when the caller has none. Some already heard (a later song refused): over, as when none of them will (onEnd).
  function refused(m) {
    tell({ kind: 'music', action: 'refused' });
    const heard = Boolean(m.sounded);
    m.heard = false;
    musicRelease();
    easeUnder(FULL, MUSIC.under.up);
    if (!heard && m.onRefused) m.onRefused(); else m.onEnd?.();
  }
  // A song over: a breath of hum, then the next one. Never once a fade-out has begun (the roll-out, the
  // player's Stop): the moment is ending. A song that won't load is skipped (after its own breath); when
  // none of them will, the music is let go and the hum comes back.
  function breathe(m, index) {
    letTrackGo(m);
    const next = (index + 1) % m.songs.length;
    if (m.once && next === 0) { musicOver(m); return; }
    m.breathing = true;
    const breath = m.breath.min + rand() * (m.breath.max - m.breath.min);
    tell({ kind: 'music', action: 'breath', seconds: Math.round(breath * 10) / 10 });
    atAudioTime(now() + breath, async () => {
      if (music !== m || !m.playing || !m.breathing || m.ending) return;
      if (await playTrack(m, next, 0)) { m.failed = 0; return; }
      if (music !== m || !m.playing || m.ending) return;
      m.failed = (m.failed ?? 0) + 1;
      if (m.failed < m.songs.length) breathe(m, next);
      else { musicRelease(); easeUnder(FULL, MUSIC.under.up); m.onEnd?.(); } // none will: over
    });
  }
  // Once through its songs (plays: 'once'): the music is over, and the cockpit's sound and the voices come
  // back as slowly as they went down; onEnd tells the game (src/music.js ended()).
  function musicOver(m) {
    if (music !== m || m.ending) return;
    tell({ kind: 'music', action: 'over' });
    musicRelease();
    easeUnder(FULL, m.ease);
    m.onEnd?.();
  }
  // Starts the moment's music: songs ([{ url }], or one url) in turn, the first `from` seconds into it,
  // fading in over `fadeIn` seconds to `level` (1: full; a tuning page starting inside a fade gives less)
  // from when it is heard, a breath of breath.min to breath.max seconds between two; dip: its level under
  // our voices; ambience, voices: the cockpit's sound and the voices under it, reached over `ease` seconds.
  // plays: 'once' (each song once, then it is over: onEnd) or 'loop' (round again, until a fade-out).
  // onRefused: the browser refused to start it before a note was heard (refused above; onEnd if not given).
  // fadeOut: { after, length }, a fade-out to come,
  // counted from when it is heard (a fade-out asked for separately while it loads cancels it, as the
  // player's stop should). Resolves true once it is heard, false if it never is.
  // handover: seconds the music playing now (the cruise playlist) takes to fade away before this starts
  // (a moment song winning over it, src/playlist.js); 0, the step-1 way: it starts at once. A stop or a
  // newer play meanwhile: this one never starts.
  let playToken = 0;
  let fadeToken = 0; // the fades asked for (a stop, the roll-out): one during a handover ends that play
  async function musicPlay({ url = null, songs = null, from = 0, fadeIn = MUSIC.fadeIn, dip = MUSIC.dip.depth, level = 1, fadeOut = null, breath = { min: 25, max: 25 }, ambience = MUSIC.under.ambience, voices = MUSIC.under.voices, ease = MUSIC.under.down, plays = 'loop', onEnd = null, onRefused = null, underFrom = null, easeLeft = null, handover = 0 }) {
    const mine = ++playToken;
    const handing = handoverSeconds(music, handover);
    const fadesBefore = fadeToken;
    if (handing > 0) {
      // The hum and the voices stay under the music through the handover (no swell between the two).
      fadeAway(0, handing, true);
      await new Promise((resolve) => atAudioTime(now() + handing, resolve));
      if (mine !== playToken) {
        // A stop or a fade came meanwhile: this one never starts, and says so (its director lets it go),
        // and the hum and the voices come back. A newer play: that one carries on from here.
        if (fadeToken !== fadesBefore) { easeUnder(FULL, MUSIC.under.up); onEnd?.(); }
        return false;
      }
    }
    musicRelease();
    musicFade.gain.cancelScheduledValues(now());
    musicFade.gain.setValueAtTime(0, now()); // silent until it is heard, then its fade-in
    const m = { once: plays === 'once', onEnd, onRefused, sounded: false, ease, songs: songs ?? [{ url }], breath, index: 0, el: null, src: null, heard: false, playing: true, breathing: false, ending: 0 };
    music = m;
    dipDepth = dip;
    tell({ kind: 'music', action: 'play', url: m.songs[0].url, from });
    // A first song that won't load: the next one in turn (its start from the beginning), each tried once.
    const still = () => music === m && m.playing && !m.ending;
    const first = await firstPlayable(m.songs.length, (i) => playTrack(m, i, i === 0 ? from : 0), still);
    if (first < 0 || !still()) {
      // None will: the music is over before it began (the stop control goes; the hum comes back).
      if (music === m && !m.ending) { musicRelease(); if (handing > 0) easeUnder(FULL, MUSIC.under.up); m.onEnd?.(); }
      return false;
    }
    m.heard = true;
    const g = musicFade.gain;
    const up = Math.max(0.05, fadeIn);
    g.cancelScheduledValues(now());
    g.setValueAtTime(0, now());
    g.linearRampToValueAtTime(level, now() + up);
    m.under = { ambience, voices };
    // easeLeft (a tuning page's sample from partway in): what is left of the ease down; the way back up at
    // the end still takes the whole ease.
    if (!fadeOut) easeUnder(underTarget(m), easeLeft ?? ease, now(), underFrom);
    // Already inside its fade (a tuning page's sample): the hum as eased, coming back with the fade.
    else scheduleFadeOut(m, Math.max(now() + up, now() + fadeOut.after), fadeOut.length, level, underFrom ?? { ambience, voices });
    return true;
  }
  // The fade to silence from `start` (audio clock) over `length` seconds, from `from` (the level then);
  // the ambience and the voices come back with it (over `length`, or MUSIC.under.up if longer); then the music is
  // let go, unless a newer play has taken over meanwhile.
  // underFrom (a tuning page's sample): { ambience, voices } to start from, as they would be at that
  // point of the moment (their levels now when not given).
  // With the player's Music volume at 0 nothing is heard, so nothing eases (underTarget).
  // underFrom: { ambience, voices } to come back from (their levels now when not given).
  // The sound comes back from when the fade starts (until then, the ease down carries on).
  // keepUnder: a handover to the next music, which keeps them under (they don't come back between the two).
  function scheduleFadeOut(m, start, length, from, underFrom = null, keepUnder = false) {
    const g = musicFade.gain;
    g.setValueAtTime(from, start);
    g.linearRampToValueAtTime(0, start + Math.max(0.05, length));
    const mine = ++m.ending;
    const back = () => easeUnder(FULL, Math.max(length, MUSIC.under.up), now(), underFrom);
    if (keepUnder) { /* the next music eases them */ } else if (start <= now() + 0.02) back();
    else atAudioTime(start, () => { if (music === m && m.ending === mine) back(); });
    atAudioTime(start + length + 0.2, () => { if (music === m && m.ending === mine) musicRelease(); });
  }
  // Fades the music out over `length` seconds, starting `after` seconds from now (the roll-out, or at
  // once when the player stops it), then lets it go. Not heard yet (still loading): it never starts.
  function musicFadeOut(after = 0, length = MUSIC.stop) {
    playToken += 1; // a moment song waiting for the playlist's fade (handover) never starts
    fadeToken += 1;
    fadeAway(after, length);
  }
  function fadeAway(after, length, keepUnder = false) {
    const m = music;
    if (!m?.playing) return;
    tell({ kind: 'music', action: 'fade-out', after, length });
    if (!m.heard) { m.ending += 1; musicRelease(); easeUnder(FULL, MUSIC.under.up); return; }
    const g = musicFade.gain;
    const level = g.value;
    g.cancelScheduledValues(now());
    g.setValueAtTime(level, now());
    scheduleFadeOut(m, now() + Math.max(0, after), length, level, null, keepUnder);
  }

  // A skip or a chapter jump: fades the one playing, and the one waiting its turn never starts.
  const stopAnnouncement = (fade = 1.2) => pa.stop(fade);
  const announce = (lines) => pa.announce(lines);

  const api = {
    // The first recordings come (or firstWaitMs gone by); every recording come (or given up on), the later too.
    ready,
    loaded: loaded.then(() => {}),
    play,
    touchdown,
    loop,
    flaps,
    update,
    speak,
    flushSpeech: speech.flush,
    dropWaitingSpeech: speech.dropWaiting,
    announce,
    stopAnnouncement,
    // Moment music (src/music.js): ready a song, start it, fade it out (the roll-out, or the player's stop).
    music: {
      play: musicPlay, fadeOut: musicFadeOut, dip: musicDip,
      playing: () => Boolean(music?.playing),
      // Where it is: the song playing (its index in the moment's songs) and how far into it, or in a breath.
      at: () => (music ? { index: music.index, songT: music.el ? music.el.currentTime : null, breathing: music.breathing } : null),
    },
    // The player's volumes (0 to 1): the ambience, the voices and the music (its level times mix.json's).
    setVolumes: ({ ambience, voices, music: volume = 1 }) => {
      ambienceVolume.gain.setTargetAtTime(ambience, now(), 0.1);
      voiceVolume.gain.setTargetAtTime(voices, now(), 0.1);
      musicOut.gain.setTargetAtTime(MUSIC.level * volume, now(), 0.1);
      // The Music volume to or from 0 while the music plays: the sound under it follows (nothing to hear, nothing eased).
      const was = musicVolume;
      musicVolume = volume;
      if ((was > 0) !== (musicVolume > 0) && music?.heard && music.playing && !music.ending) easeUnder(underTarget(music), MUSIC.under.up);
    },
    // true: all sound off (a short fade, no click), the flight carrying on; false: back.
    setSilent: (on) => silence.gain.setTargetAtTime(on ? 0 : 1, now(), 0.03),
    setDoorsClosed: (closed) => doorFilter.frequency.setTargetAtTime(closed ? 700 : 16000, now(), 0.4),
    // What is sounding now, for developer mode's playtest notes: read only. The loops on (their file
    // and level now), the layers made in code (their level now), the bus levels and the file each sound uses.
    state: () => {
      const g = (param) => Math.round(param.value * 1000) / 1000;
      return {
        context: ctx.state,
        clock: ctx.currentTime, // (its own seconds: standing still while it says 'running', the sound is lost)
        loops: Object.entries(loops).map(([name, l]) => ({ name, file: files[name] ?? 'code', level: g(l.gain.gain) })),
        layers: {
          'eng1-roar': g(engines.eng1.roarGain.gain), 'eng1-whine': g(engines.eng1.whineGain.gain),
          'eng2-roar': g(engines.eng2.roarGain.gain), 'eng2-whine': g(engines.eng2.whineGain.gain),
          'apu-whine': g(apuGain.gain), 'ground-rumble': g(rumbleGain.gain), airflow: g(airflowGain.gain),
          'reverse-body': g(revBody[0].gain.gain), 'reverse-rush': g(revRush.gain.gain), 'gear-wind': g(gearWind.gain.gain),
          'brake-moan': g(brakeMoanGain.gain), 'brake-grind': g(brakeGrind.gain.gain),
          'roll-body': g(rollBody.gain.gain), 'roll-surface': g(rollSurface.gain.gain),
          'touchdown-roll': touchdownRoll ? g(touchdownRoll.node.gain.gain) : 0,
        },
        buses: Object.fromEntries(Object.entries(buses).map(([name, b]) => [name, g(b.gain)])),
        volumes: { ambience: g(ambienceVolume.gain), ambienceUnderMusic: g(ambienceEase.gain), voices: g(voiceVolume.gain), voicesUnderMusic: g(voiceEase.gain), master: g(master.gain), silent: g(silence.gain) === 0 },
        doorFilterHz: Math.round(doorFilter.frequency.value),
        cabinPaDuck: g(paBus.gain),
        music: music ? { url: music.songs[music.index]?.url ?? null, playing: music.playing, breathing: music.breathing, at: music.el ? Math.round(music.el.currentTime * 10) / 10 : null, fade: g(musicFade.gain), dip: g(musicDipGain.gain), level: g(musicOut.gain), ambience: g(ambienceEase.gain), voices: g(voiceEase.gain) } : null,
        voiceClips: clips.size(), // the voice clips kept decoded (createClipStore)
        announcing: pa.playing(),
        announcementWaiting: pa.waiting(),
        files,
      };
    },
    // The pause screen: the song holds its place too (an <audio> element runs on its own clock).
    // The crew's words hold too: a line paused mid-way finishes on resume, and nothing else is said meanwhile.
    suspend: () => { hold.hold(); music?.el?.pause(); return power.suspend(); },
    // A song starts within the player's click, and again once the sound is back (it may have arrived in between).
    resume: () => {
      if (hold.held() || ctx.state !== 'running') wake();
      hold.release();
      const r = power.resume();
      startWaitingSong();
      r.then(() => { if (ctx.state === 'running' && music?.loaded) startWaitingSong(); }, () => {});
      return r;
    },
    // An engine no longer needed (the gate, once its fade is over; a dev page's spare one): frees its audio. Once
    // closed, every call is a quiet no-op (the pause key, the note box, the tab coming back: closeQuietly).
    close: () => {
      if (closed) return Promise.resolve();
      closed = true;
      // Every line in progress is over at once, unheard and unshown (waiting for its clip, held by the pause, or
      // playing under the gate's fade): whoever waits on it (the runner's "speech done") carries on. The
      // announcement too. Then the pause's hold lets go of whatever still waits on it.
      speech.flush();
      pa.stop(0.03);
      hold.release();
      musicRelease();
      for (const p of fetched.values()) p.then((u) => u && URL.revokeObjectURL(u));
      return ctx.close().catch(() => {});
    },
    closed: () => closed,
    fadeOut: (seconds = 3) => {
      master.gain.cancelScheduledValues(now());
      master.gain.setValueAtTime(master.gain.value, now());
      master.gain.linearRampToValueAtTime(0, now() + seconds);
    },
  };
  closeQuietly(api, () => closed);
  return api;
}

// After close(), the sound engine's calls do nothing and never throw (a closed context refuses suspend and resume):
// what would start a sound resolves as if over at once. isClosed: whether it is closed now.
const AFTER_CLOSE = {
  speak: () => Promise.resolve(), announce: () => Promise.resolve(), suspend: () => Promise.resolve(), resume: () => Promise.resolve(),
  play: () => null, touchdown: () => {}, loop: () => {}, flaps: () => {}, update: () => {}, stopAnnouncement: () => {},
  setVolumes: () => {}, setSilent: () => {}, setDoorsClosed: () => {}, fadeOut: () => {},
};
const MUSIC_AFTER_CLOSE = { play: () => Promise.resolve(false), fadeOut: () => {}, dip: () => {} };
function closeQuietly(api, isClosed) {
  for (const [name, after] of Object.entries(AFTER_CLOSE)) {
    const live = api[name];
    api[name] = (...args) => (isClosed() ? after() : live(...args));
  }
  for (const [name, after] of Object.entries(MUSIC_AFTER_CLOSE)) {
    const live = api.music[name];
    api.music[name] = (...args) => (isClosed() ? after() : live(...args));
  }
}
