// The cruise playlist (music step 2, docs/archive/2026-11-25-cruise-playlist/README.md): the player's own music files,
// chosen on this computer for each flight (nothing uploaded, nothing downloaded, nothing shipped with the game),
// started by themselves softly at cruise, taking turns in a shuffled order with a breath of hum between
// them, played through the same music path as the moment songs (src/music.js, src/audio.js's music): so
// they dip under our crew, the silent button (M) silences them and the player's Music volume scales them.
// No DOM and no sound here: what the playlist does and when, so the game (scene1/main.js) and the robot
// (tests/playlist.test.mjs) follow the same rules. The files themselves: src/playlist-store.js.
//
// - Cruise: the flight's 'cruise' phase (src/phases.js), from its chapter's start to the next chapter's
//   (the top of descent: the descent preparation, when the captain needs you).
// - The Music setting (src/music.js) rules it: Off, it never plays; Ask, the play button fades in at
//   cruise (the moment songs' button) and the playlist starts when pressed; Auto, it starts by itself.
// - A moment song wins: the playlist fades away for it, and comes back after it (from the next track)
//   if the cruise is still going on. The player's stop ends it for the cruise.

import { savedMusic } from './music.js';

// Its timings, in seconds, when mix.json's music says nothing (it says nothing today: mix.json's
// music.playlist, if Remy adds one, wins key by key). after: seconds into the cruise before it starts
// (or the button fades in); breath: [shortest, longest] seconds of hum between two tracks, and before
// it comes back after a moment song; waits: seconds the play button stays (Ask) before fading away.
// Its loudness, fades and dips are the moment songs' (mix.json's music): no level of its own.
export const PLAYLIST_DEFAULTS = Object.freeze({ after: 30, breath: Object.freeze([8, 20]), waits: 180 });
export function playlistMix(mix) {
  const p = mix?.music?.playlist ?? {};
  return { ...PLAYLIST_DEFAULTS, ...p, breath: Array.isArray(p.breath) && p.breath.length === 2 ? [...p.breath] : [...PLAYLIST_DEFAULTS.breath] };
}

// The tracks' order for a flight: 0 to n-1, shuffled (rand: Math.random in the game, a seeded one in tests).
export function shuffledOrder(n, rand = Math.random) {
  const order = Array.from({ length: Math.max(0, n) }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}
// The order starting from position `from` in it (and round again).
export const turnFrom = (order, from) => (order.length ? order.map((_, k) => order[(from + k) % order.length]) : []);

// Whether a chosen file is music the browser may play: an audio type, or (a folder's file often has no
// type) a music file's ending. Never a playlist file (.m3u, .pls: a list, not a song), MIDI (notes, no
// sound of its own) or Windows Media (no browser plays it), whatever type the system gives them.
const AUDIO_ENDINGS = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;
const NOT_SONGS = /\.(m3u8?|pls|xspf|asx|wpl|mid|midi|kar|rmi|wma)$/i;
const NOT_SONG_TYPES = /^audio\/(x-)?(mpegurl|scpls|midi|mid|ms-wma|ms-asx)$|mpegurl/i;
export const isAudioFile = (file) => {
  if (!file) return false;
  const name = String(file.name ?? '');
  const type = String(file.type ?? '');
  if (NOT_SONGS.test(name) || NOT_SONG_TYPES.test(type)) return false;
  return type.startsWith('audio/') || AUDIO_ENDINGS.test(name);
};
// The most tracks kept from one choice (a whole music library chosen by mistake stays light).
export const MAX_TRACKS = 500;

// What the control under the Music setting says, in plain words. tracks: chosen and ready now; lost:
// of those chosen or remembered, how many couldn't be read (moved, deleted, or the browser said no);
// missing: 'folder' or 'files', last time's can't be found at all; waiting: remembered from last time
// but the browser must be asked again (Chromium: one click); folder: what waits is a folder (its tracks
// counted only once allowed); count: how many there were last time (other browsers: choose them again).
export function playlistStatus({ tracks = 0, lost = 0, missing = null, waiting = 0, folder = false, count = 0, remembers = false } = {}) {
  const n = (k) => `${k} track${k === 1 ? '' : 's'}`;
  if (tracks > 0) {
    const some = lost > 0 ? `${tracks} of ${n(tracks + lost)} (the others can't be read)` : n(tracks);
    return `${some}, at cruise${remembers ? ' · remembered on this computer' : ' · until you close this page'}`;
  }
  if (missing === 'folder') return 'Your folder from last time can\'t be found: choose it again';
  if (missing) return 'Your tracks from last time can\'t be found: choose them again';
  if (waiting > 0 && folder) return 'Your folder from last time: allow the browser to read it again';
  if (waiting > 0) return `${n(waiting)} from last time: allow the browser to read them again`;
  if (count > 0) return `Last time: ${n(count)}. This browser can't keep your files: choose them again`;
  return 'None chosen';
}

// What the playlist does through the flight. The game drives it:
//   chapter(phase)        each chapter as it starts (a jump's too)
//   tick(realSeconds, { momentPlaying })  once per tick (momentPlaying: a moment song plays now)
//   press()               the play button (Ask): true if it was the playlist's
//   stop()                the player's stop control (the playlist stays quiet for the rest of the cruise)
//   yieldTo(at)           a moment song is starting: at, where the playlist is (audio.music.at());
//                         true if the playlist was playing (the moment song takes over from its fade)
//   ended(round)          none of its tracks would play (the sound engine's word; round: the play it speaks of,
//                         as its action said, so a word about an earlier one, stopped since, is ignored)
//   setMode(mode)         the Music setting changed
//   setTracks(n)          the tracks chosen changed (n of them)
// emit(action):
//   { type: 'offer' } / { type: 'withdraw' }   the play button for the playlist (Ask)
//   { type: 'play', order, breath: { min, max }, auto, handover, round }   it starts: the tracks (indices into
//                         the chosen ones) in turn from the first, round again; music still heard (its own, stopped a
//                         moment ago: Off then Auto again) fades away first, in handover seconds, as before a moment song
//   { type: 'fade-out', length }   the cruise is over: it fades out
//   { type: 'stop', length }       the player stopped it, or the setting turned Off
export function createPlaylistDirector({ tracks = 0, mode = 'ask', mix = null, rand = Math.random, emit = () => {} } = {}) {
  const p = playlistMix(mix);
  const stopLength = mix?.music?.stop ?? 4;
  const fadeOutLength = mix?.music?.fadeOut ?? 25;
  let setting = savedMusic(mode);
  let order = shuffledOrder(tracks, rand);
  let cruise = false;
  let since = 0; // real seconds into the cruise
  let wanted = false; // started this cruise (Auto, or the player pressed): comes back after a moment song
  let hushed = false; // the player stopped it, or none of its tracks would play: quiet to the cruise's end
  let sounding = false;
  let offer = 'none'; // 'none' | 'open' | 'gone'
  let offerSince = 0;
  let held = false; // a moment song plays
  let back = 0; // seconds of hum left before it comes back after a moment song
  let next = 0; // the position in `order` it starts from next
  let round = 0; // its starts, counted
  let started = 0; // the position the playing round started from

  const breath = () => p.breath[0] + rand() * (p.breath[1] - p.breath[0]);
  function setOffer(to) {
    const was = offer === 'open';
    offer = to;
    if (to === 'open') offerSince = 0;
    if (was && to !== 'open') emit({ type: 'withdraw' });
    if (!was && to === 'open') emit({ type: 'offer' });
  }
  function start(auto) {
    if (sounding || !order.length) return;
    if (offer === 'open') setOffer('gone');
    sounding = true;
    wanted = true;
    started = next;
    round += 1;
    emit({ type: 'play', order: turnFrom(order, next), breath: { min: p.breath[0], max: p.breath[1] }, auto, handover: stopLength, round });
  }
  function quiet(type, length) {
    if (offer === 'open') setOffer('gone');
    if (!sounding) return false;
    sounding = false;
    emit({ type, length });
    return true;
  }

  return {
    chapter(phase) {
      const now = phase === 'cruise';
      if (now === cruise) return;
      cruise = now;
      if (now) { since = 0; wanted = false; hushed = false; back = 0; offer = 'none'; return; }
      quiet('fade-out', fadeOutLength);
      offer = 'none';
      wanted = false;
    },
    tick(dt, { momentPlaying = false } = {}) {
      if (momentPlaying && !held) {
        held = true;
        if (sounding) { sounding = false; next = (started + 1) % Math.max(1, order.length); } // cut without a word: the next track after
        if (offer === 'open') setOffer('gone');
      }
      if (!momentPlaying && held) { held = false; back = breath(); }
      if (!cruise || held || hushed || setting === 'off' || !order.length) return;
      since += dt;
      if (back > 0) { back -= dt; if (back > 0) return; }
      if (wanted) { if (!sounding) start(true); return; }
      if (since < p.after - 1e-9) return;
      if (setting === 'auto') { start(true); return; }
      if (offer === 'none') setOffer('open');
      else if (offer === 'open') { offerSince += dt; if (offerSince >= p.waits - 1e-9) setOffer('gone'); }
    },
    press() {
      if (offer !== 'open' || held || setting !== 'ask') return false;
      start(false);
      return true;
    },
    stop() {
      const was = sounding;
      hushed = cruise;
      quiet('stop', stopLength);
      return was;
    },
    yieldTo(at) {
      held = true;
      if (offer === 'open') setOffer('gone');
      if (!sounding) return false;
      sounding = false;
      const n = Math.max(1, order.length);
      next = at && Number.isInteger(at.index) ? (started + at.index + 1) % n : started;
      return true;
    },
    ended(which = round) {
      if (!sounding || which !== round) return false;
      sounding = false;
      hushed = true;
      return true;
    },
    setMode(mode) {
      setting = savedMusic(mode);
      if (setting === 'off') { quiet('stop', stopLength); wanted = false; offer = offer === 'open' ? 'gone' : offer; return; }
      if (setting === 'auto' && offer === 'open') { setOffer('gone'); wanted = true; }
    },
    setTracks(n) {
      if (sounding) quiet('stop', stopLength);
      order = shuffledOrder(n, rand);
      next = 0;
    },
    playing: () => sounding,
    offered: () => offer === 'open',
    mode: () => setting,
  };
}
