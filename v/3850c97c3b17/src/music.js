// Moment music (music step 1, docs/archive/2026-11-12-music-step1-build-plan.md): music for a beautiful moment
// of a flight (its songs taking turns, a breath of hum between them), as data, not code. No DOM and no sound here: what the music does and when, so the
// game (scene1/main.js, src/audio.js), the robot (tests/music.test.mjs) and the tuning page
// (tools/music.html) all follow the same rules.
//
// - The songs: scene1/songs.json, each { file, title, author, licence, page, credit, seconds, loudness }
//   (loudness: the song's loudness picture, { every (seconds), db: [...] }, made by
//   node tools/make-song-loudness.mjs, so the desk can see where a song is quiet and where it swells).
// - A music cue, one per moment, in the flight's flight.json "music" list (MUSIC_CUE_KEYS below).
// - The music's general levels: scene1/mix.json "music" (Remy's: the level, the dip, the fades); a
//   cue's own fadeIn, dip, ambience, voices, ease and fadeOut.length win over them for its moment.
// - The player's Music setting: Off (no music, no button), Ask (the default: a play button), Auto (the
//   song starts by itself, softly). Remembered on this computer.

export const MUSIC_MODES = Object.freeze(['off', 'ask', 'auto']);
export const MUSIC_KEY = 'cockpit.music';
// The setting remembered on this computer; anything else is Ask.
export const savedMusic = (raw) => (MUSIC_MODES.includes(raw) ? raw : 'ask');

// The general levels when mix.json says nothing (it does: these only keep an old mix playable).
// level: the music's loudness against the cockpit (0 to 1); dip: { depth (the music's level under a
// voice, 0 to 1), down (seconds to dip), up (seconds to come back), hold (seconds after the voice
// before it comes back) }; fadeIn and fadeOut: seconds; stop: the fade when the player stops it or turns
// the music off; button: { fadeIn, fadeOut } the play button's own fades, seconds; under: what eases
// down under the music while it plays, { ambience (the cockpit's sound: everything but the voices and
// the music, times the player's own Ambience setting), voices (times the player's Voices setting), down
// (seconds they take to ease down as the music starts, along a gentle S-curve), up (seconds they take to
// come back at least: with the roll-out's fade, or after the player's stop) } (Remy, 12 Nov: "too much
// noise with the humming and the music"; "decrease the voices and ambiance during the music"; "should
// not be rushed, make it feel smooth, building the moment").
export const MUSIC_DEFAULTS = Object.freeze({
  level: 0.5, dip: { depth: 0.5, down: 0.8, up: 3, hold: 1.5 }, fadeIn: 12, fadeOut: 25, stop: 4, button: { fadeIn: 3, fadeOut: 4 },
  under: { ambience: 1, voices: 1, down: 40, up: 8 },
});
export function musicMix(mix) {
  const m = mix?.music ?? {};
  return {
    ...MUSIC_DEFAULTS, ...m, dip: { ...MUSIC_DEFAULTS.dip, ...m.dip }, button: { ...MUSIC_DEFAULTS.button, ...m.button }, under: { ...MUSIC_DEFAULTS.under, ...m.under },
  };
}

// Which voices dip the music (Remy, 12 Nov: "only for our crew, our radio calls and the cabin, not
// other traffic's chatter"): every line but the other traffic's (the traffic effect: other pilots,
// a controller talking to someone else, the ATIS) and the aircraft's own callouts (the cockpit
// loudspeaker: "Fifty", "Retard"; they are not people talking). effect: the line's voice effect
// (src/speakers.js lineEffect); a cabin or captain announcement (the PA channel) dips too.
const NO_DIP = new Set(['traffic', 'cockpit-speaker']);
export const musicDips = (effect) => !NO_DIP.has(effect);

// A music cue in flight.json's "music" list. Times are seconds.
// - songs: the songs' ids in scene1/songs.json, in the order they take turns.
// - plays: 'once' (each song once, in turn, then the music is over and the cockpit's sound comes back:
//   the aurora, Remy's call on 12 Nov) or 'loop' (the first again after the last, to the roll-out;
//   the default). Either way the roll-out's fade ends it if the landing comes first.
// - breath: [shortest, longest] seconds of hum between two songs, drawn afresh each time.
// - moment, when: where the moment comes, as a sight does (flight.json's sights, src/skip.js): the
//   first line of that route moment the screenplay itself says, once `when` holds (a condition on the
//   aircraft, toGo<=560); `when` alone: the first tick it holds, seen while flying on (never right
//   after a jump or a skip, which may land past it).
// - button: { after: seconds from the moment to the play button fading in, waits: seconds it stays
//   before fading away if not pressed }. Auto starts the song where the button would come.
// - start: where in the first song it starts the first time (seconds into it); the songs after
//   start at their beginning.
// - fadeIn: how long it fades in; dip: its level under our voices (0 to 1); ambience, voices: the
//   cockpit's sound and the voices under the music (0.2 to 1, times the player's own settings); ease:
//   the seconds they take to get there (5 to 120); all optional (mix.json's).
// - fadeOut: { after: seconds from the touchdown to the fade's start (the roll-out), length: how long
//   it fades }; length optional (mix.json's).
// - about: what the cue is, for people.
export const MUSIC_CUE_KEYS = Object.freeze(['about', 'songs', 'plays', 'moment', 'when', 'button', 'start', 'breath', 'fadeIn', 'dip', 'ambience', 'voices', 'ease', 'fadeOut']);
export const MUSIC_PLAYS = Object.freeze(['once', 'loop']);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const inRange = (v, lo, hi) => num(v) && v >= lo && v <= hi;

// What is wrong with a flight's music cues, as sentences (the data checker, src/check-flight.js);
// empty if nothing. songs: scene1/songs.json's "songs"; parse(when): throws on a bad condition.
export function musicCueProblems(flight, songs = {}, parse = () => {}) {
  const list = flight?.music;
  if (list === undefined) return [];
  const FJ = 'flight.json';
  if (!Array.isArray(list)) return [`${FJ}: music should be a list of music cues`];
  const problems = [];
  list.forEach((c, i) => {
    const at = `${FJ}: music ${i + 1}`;
    if (c === null || typeof c !== 'object' || Array.isArray(c)) { problems.push(`${at}: should be a music cue { songs, moment, when, button, start, breath, fadeOut, ... }`); return; }
    for (const k of Object.keys(c)) if (!MUSIC_CUE_KEYS.includes(k)) problems.push(`${at}: unknown key "${k}" (a cue has ${MUSIC_CUE_KEYS.join(', ')})`);
    const list = Array.isArray(c.songs) ? c.songs : [];
    if (!list.length || list.length > 12) problems.push(`${at}: songs should be a list of 1 to 12 song ids (scene1/songs.json)`);
    for (const id of list) if (typeof id !== 'string' || !Object.hasOwn(songs, id)) problems.push(`${at}: song ${JSON.stringify(id)} is not in scene1/songs.json`);
    const song = typeof list[0] === 'string' && Object.hasOwn(songs, list[0]) ? songs[list[0]] : null;
    const br = c.breath;
    if (!Array.isArray(br) || br.length !== 2 || !inRange(br[0], 0, 180) || !inRange(br[1], 0, 180) || br[0] > br[1]) problems.push(`${at}: breath should be [shortest, longest] seconds of hum between two songs, 0 to 180`);
    if (c.ambience !== undefined && !inRange(c.ambience, 0.2, 1)) problems.push(`${at}: ambience should be the cockpit's sound under the music, 0.2 to 1`);
    if (c.plays !== undefined && !MUSIC_PLAYS.includes(c.plays)) problems.push(`${at}: plays should be ${MUSIC_PLAYS.map((p) => `"${p}"`).join(' or ')}`);
    if (c.voices !== undefined && !inRange(c.voices, 0.2, 1)) problems.push(`${at}: voices should be the voices' level under the music, 0.2 to 1`);
    if (c.ease !== undefined && !inRange(c.ease, 5, 120)) problems.push(`${at}: ease should be the seconds the sound takes to ease down under the music, 5 to 120`);
    if (c.moment === undefined && c.when === undefined) problems.push(`${at}: needs a moment, a when, or both (where its moment comes)`);
    if (c.moment !== undefined && typeof c.moment !== 'string') problems.push(`${at}: moment should be a route moment's name`);
    if (c.when !== undefined) { try { parse(String(c.when)); } catch (e) { problems.push(`${at}: when: ${String(e.message).replace(/^Line \d+: /, '')}`); } }
    const b = c.button;
    if (b === null || typeof b !== 'object' || !inRange(b.after, 0, 600) || !inRange(b.waits, 10, 1800)) problems.push(`${at}: button should be { after: 0 to 600 s, waits: 10 to 1800 s }`);
    const length = num(song?.seconds) ? song.seconds : Infinity;
    if (!inRange(c.start, 0, Math.max(0, length - 5))) problems.push(`${at}: start ${JSON.stringify(c.start)} should be seconds into the first song, from 0 to ${num(song?.seconds) ? Math.floor(length - 5) : 'its length'}`);
    if (c.fadeIn !== undefined && !inRange(c.fadeIn, 0.5, 120)) problems.push(`${at}: fadeIn should be 0.5 to 120 s`);
    if (c.dip !== undefined && !inRange(c.dip, 0, 1)) problems.push(`${at}: dip should be the music's level under our voices, 0 to 1`);
    const f = c.fadeOut;
    if (f === null || typeof f !== 'object' || !inRange(f.after, 0, 180) || (f.length !== undefined && !inRange(f.length, 1, 180))) problems.push(`${at}: fadeOut should be { after: 0 to 180 s from the touchdown, length: 1 to 180 s }`);
  });
  return problems;
}

// What is wrong with the songs file's songs (scene1/songs.json), as sentences; empty if nothing.
export function songProblems(songs) {
  const problems = [];
  for (const [id, s] of Object.entries(songs ?? {})) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problems.push(`${id}: a song's id is lowercase words joined by dashes`);
    if (s === null || typeof s !== 'object') { problems.push(`${id}: not a song`); continue; }
    if (typeof s.file !== 'string' || !/^\.\.\/assets\/sounds\/[\w.-]+\.mp3$/.test(s.file)) problems.push(`${id}: file should be ../assets/sounds/<name>.mp3 (with its row in assets/LEDGER.csv)`);
    for (const k of ['title', 'author', 'licence', 'page', 'credit']) if (typeof s[k] !== 'string' || !s[k].trim()) problems.push(`${id}: no ${k}`);
    if (!(num(s.seconds) && s.seconds > 0)) problems.push(`${id}: seconds (its length) is missing: run node tools/make-song-loudness.mjs`);
    const l = s.loudness;
    if (!l || !(num(l.every) && l.every > 0) || !Array.isArray(l.db) || !l.db.every(num) || (num(s.seconds) && Math.abs(l.db.length * l.every - s.seconds) > l.every * 2)) {
      problems.push(`${id}: loudness (its loudness picture) is missing or out of date: run node tools/make-song-loudness.mjs`);
    }
  }
  return problems;
}

// A flight's cues, ready for the director: each with its condition parsed (parse(when) gives one, as
// the screenplay's: src/screenplay.js parseCondition) and its fades and dip filled in from the mix.
// A broken list throws (the data checker says what is wrong).
export function musicCues(flight, songs = {}, mix = null, parse = () => null) {
  const problems = musicCueProblems(flight, songs, parse);
  if (problems.length) throw new Error(problems[0]);
  const m = musicMix(mix);
  return (flight?.music ?? []).map((c, i) => ({
    index: i,
    about: typeof c.about === 'string' ? c.about : '',
    songs: c.songs.map((id) => ({ id, file: songs[id].file, seconds: songs[id].seconds })),
    plays: c.plays ?? 'loop',
    breath: { min: c.breath[0], max: c.breath[1] },
    ambience: c.ambience ?? m.under.ambience,
    voices: c.voices ?? m.under.voices,
    ease: c.ease ?? m.under.down,
    moment: c.moment ?? null,
    cond: c.when === undefined ? null : parse(String(c.when)),
    button: { after: c.button.after, waits: c.button.waits },
    start: c.start,
    fadeIn: c.fadeIn ?? m.fadeIn,
    dip: c.dip ?? m.dip.depth,
    fadeOut: { after: c.fadeOut.after, length: c.fadeOut.length ?? m.fadeOut },
  }));
}

// What the music does through the flight, cue by cue. The game, the robot and the tuning page drive it
// the same way:
//   event(e, sys, pos)  every runner event, as it is emitted (pos: runner.position() then)
//   tick(realSeconds, sys)  once per tick, after the flight's steps (real seconds: the button's wait,
//                       the roll-out's delay; the song itself plays in real time)
//   press() / stop()    the player's play button, the player's stop control
//   ended()             the sound engine has played the songs once through (plays: 'once')
//   refused()           the browser refused to start the song: not one note heard, so the moment is not spent
//   setMode(mode)       the Music setting changed (the pause screen)
//   jumped(sys)         a chapter jump or a skip has just landed (past the touchdown: the roll-out's fade)
// test(cond, sys): whether a condition holds (src/screenplay.js testCondition); steps, where: the
// scene's steps and the script's where (for a cue's moment, src/skip.js momentSaid). emit(action):
//   { type: 'moment', cue }       the cue's moment has come (nothing to hear yet: the button follows)
//   { type: 'offer', cue }        the play button fades in (Ask)
//   { type: 'withdraw', cue }     it fades away (not pressed, the setting turned Off, the touchdown)
//   { type: 'play', cue, songs, plays, from, breath, fadeIn, dip, ambience, voices, ease, auto }  the music
//                                 starts: the first song `from` seconds into it, then the songs in turn, a
//                                 breath between (once through them, or round again: plays)
//   { type: 'ended', cue }        once through its songs, the music is over (the sound engine says so:
//                                 ended()); the cockpit's sound comes back
//   { type: 'refused', cue }      the browser refused to start it: the cue is as before its moment came
//                                 (its song kept for the next time that moment comes; the sound engine
//                                 has brought the cockpit's sound back)
//   { type: 'fade-out', cue, after, length }  the roll-out: it fades out `after` seconds from now
//   { type: 'stop', cue, length }  the player stopped it (or turned the music Off): it fades out
// It never touches the flight: nothing waits on it.
export function createMusicDirector({ cues = [], mode = 'ask', mix = null, test, steps = [], where = () => null, momentSaid, emit = () => {} } = {}) {
  const m = musicMix(mix);
  let setting = savedMusic(mode);
  // Per cue: came (the moment came: real seconds since), window: 'waiting' | 'delay' | 'open' | 'gone';
  // music: 'silent' | 'playing' | 'fading' | 'over'.
  const state = cues.map((cue) => ({ cue, window: 'waiting', since: 0, music: 'silent', heldBefore: true, rollout: null }));
  let landed = null; // the wheels on the runway after the flight (the systems' touchdown, not airborne)
  const offered = (s) => s.window === 'open' && s.music === 'silent' && setting === 'ask';
  let shown = new Set(); // the cues whose button is showing

  function show() {
    for (const s of state) {
      const on = offered(s);
      if (on && !shown.has(s)) { shown.add(s); emit({ type: 'offer', cue: s.cue }); }
      if (!on && shown.has(s)) { shown.delete(s); emit({ type: 'withdraw', cue: s.cue }); }
    }
  }
  function play(s, auto) {
    if (s.music !== 'silent') return;
    s.music = 'playing';
    s.window = 'gone';
    show();
    const { songs, plays, start: from, breath, fadeIn, dip, ambience, voices, ease } = s.cue;
    emit({ type: 'play', cue: s.cue, songs, plays, from, breath, fadeIn, dip, ambience, voices, ease, auto });
    // Pressed (or started) after the touchdown: the roll-out's fade from now.
    if (landed) rollout(s, 0);
  }
  function rollout(s, already) {
    if (s.music !== 'playing' || s.rollout) return;
    s.rollout = { left: Math.max(0, s.cue.fadeOut.after - already) };
    s.music = 'fading';
    emit({ type: 'fade-out', cue: s.cue, after: s.rollout.left, length: s.cue.fadeOut.length });
  }
  function open(s) {
    s.window = 'open';
    s.since = 0;
    if (setting === 'auto') play(s, true);
    show();
  }
  function came(s) {
    if (s.window !== 'waiting') return;
    s.window = 'delay';
    s.since = 0;
    emit({ type: 'moment', cue: s.cue });
    if (s.cue.button.after <= 0) open(s);
  }

  return {
    event(e, sys, pos) {
      for (const s of state) {
        if (s.window !== 'waiting' || !s.cue.moment) continue;
        if (momentSaid?.(s.cue.moment, e, pos, steps, where) && (!s.cue.cond || test(s.cue.cond, sys))) came(s);
      }
    },
    tick(dt, sys) {
      const nowLanded = Boolean(sys?.touchdown && !sys.airborne);
      const touchedDown = nowLanded && landed === false;
      if (landed === null || !nowLanded) landed = nowLanded;
      if (touchedDown) landed = true;
      for (const s of state) {
        // A condition alone: the first tick it holds, after a tick it didn't (so never on a jump's landing).
        if (s.window === 'waiting' && !s.cue.moment && s.cue.cond) {
          const holds = test(s.cue.cond, sys);
          if (holds && !s.heldBefore) came(s);
          s.heldBefore = holds;
        }
        if (s.window === 'delay') { s.since += dt; if (s.since >= s.cue.button.after - 1e-9) open(s); }
        else if (s.window === 'open') { s.since += dt; if (s.since >= s.cue.button.waits - 1e-9) { s.window = 'gone'; show(); } }
        if (touchedDown) {
          if (s.window === 'delay' || s.window === 'open') { s.window = 'gone'; show(); }
          rollout(s, 0);
        }
        if (s.music === 'fading' && s.rollout) {
          s.rollout.left -= dt;
          if (s.rollout.left <= -s.cue.fadeOut.length) { s.music = 'over'; s.rollout = null; }
        }
      }
    },
    press() {
      const s = state.find(offered);
      if (s) play(s, false);
      return Boolean(s);
    },
    stop() {
      const s = state.find((x) => x.music === 'playing' || (x.music === 'fading' && x.rollout));
      if (!s) return false;
      s.music = 'over';
      s.rollout = null;
      emit({ type: 'stop', cue: s.cue, length: m.stop });
      return true;
    },
    setMode(mode) {
      setting = savedMusic(mode);
      if (setting === 'off') this.stop();
      else if (setting === 'auto') for (const s of state) if (s.window === 'open') play(s, true);
      show();
    },
    // A jump or a skip: a condition alone looks afresh from where it landed (it must be seen to come).
    // Landed past the touchdown (a jump to the taxi in or the stand): the button goes, the music fades as
    // on the roll-out, from now.
    jumped(sys) {
      for (const s of state) if (s.window === 'waiting' && !s.cue.moment && s.cue.cond) s.heldBefore = test(s.cue.cond, sys);
      landed = Boolean(sys?.touchdown && !sys.airborne);
      if (!landed) return;
      for (const s of state) {
        if (s.window === 'delay' || s.window === 'open') s.window = 'gone';
        rollout(s, 0);
      }
      show();
    },
    // The music has played once through its songs (the sound engine's word): over, no roll-out fade.
    ended() {
      const s = state.find((x) => x.music === 'playing');
      if (!s) return false;
      s.music = 'over';
      emit({ type: 'ended', cue: s.cue });
      return true;
    },
    // The browser refused to start the music (the sound engine's word, before a note was heard: the plan of
    // 17 Dec, task I): its moment is not spent. The cue waits for its moment again, as one that never came
    // (a condition alone must be seen to come afresh); no button now, and no retry while this moment lasts.
    refused() {
      const s = state.find((x) => x.music === 'playing' || (x.music === 'fading' && x.rollout));
      if (!s) return false;
      Object.assign(s, { music: 'silent', window: 'waiting', since: 0, rollout: null, heldBefore: true });
      emit({ type: 'refused', cue: s.cue });
      return true;
    },
    mode: () => setting,
    // The play button showing now (its cue), and the music playing now (its cue), or null.
    offer: () => state.find(offered)?.cue ?? null,
    playing: () => state.find((s) => s.music === 'playing' || s.music === 'fading')?.cue ?? null,
  };
}

// The music's level over time for one play, without the dips: what the tuning page draws and the robot
// listens to. t: seconds since the song started; fadeOutAt: seconds since the start when the roll-out's
// fade begins (null: not yet). Gives 0 to 1 (times the mix's level in the game).
export function musicLevel(t, { fadeIn, fadeOutAt = null, fadeOutLength = 1 }) {
  if (t < 0) return 0;
  const up = fadeIn > 0 ? Math.min(1, t / fadeIn) : 1;
  if (fadeOutAt === null || t < fadeOutAt) return up;
  return up * Math.max(0, 1 - (t - fadeOutAt) / fadeOutLength);
}

// How long the songs last played once through (the first from `from`), a breath between two.
export const playlistLength = ({ songs, from = 0, breath = 0 }) => songs.reduce((sum, s, i) => sum + Math.max(0.1, s.seconds - (i === 0 ? from : 0)), 0) + breath * (songs.length - 1);

// Where in the song a moment `t` seconds after the start is heard (the song repeats from its beginning
// when it ends, so the moment carries on to the roll-out).
export const songPosition = (t, { from = 0, seconds }) => (num(seconds) && seconds > 0 ? (from + Math.max(0, t)) % seconds : from + Math.max(0, t));

// What is heard `t` seconds after the music starts: { index (the song in `songs`), songT (seconds into
// it) }, or { breath: true, index (the song that comes next) } in the hum between two songs, or { over:
// true } once through them all (once). songs: [{ seconds }]; from: where the first starts; breath: the
// hum between two, seconds (the tuning page and the robot draw it with one length, its middle; the game
// draws each one afresh).
export function playlistAt(t, { songs, from = 0, breath = 0, once = false }) {
  if (!songs?.length) return null;
  if (once && t >= playlistLength({ songs, from, breath })) return { over: true };
  let left = Math.max(0, t);
  let i = 0;
  let start = from;
  for (let k = 0; k < 100000; k++) {
    const length = Math.max(0.1, songs[i].seconds - start);
    if (left < length) return { index: i, songT: start + left };
    left -= length;
    i = (i + 1) % songs.length;
    if (left < breath) return { breath: true, index: i };
    left -= breath;
    start = 0;
  }
  return null;
}
