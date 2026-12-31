import { CONTROLS, controlsFor, nextValue, positionLabel } from './controls.js';
import { formatFreq } from './radio.js';
import { attrCache, baroText } from './displays/pfd.js';
import { TRAFFIC } from './runner.js';
import { SPEEDS } from './clock.js';
import { buildKnob, buildSwitch, buildLever, buildClock, buildThrustLevers, buildParkBrake } from './widgets.js';
import { speakerNames } from './speakers.js';
import { moodVars, changedMood, rgbText } from './lighting.js';
import { songCredit, soundCredit, creditedSounds, voicesCredit } from './credits.js';
import { GAME_TITLE } from './build-flags.js';

const PROMPTS = {
  say: 'Say it aloud, then press space', radio: 'Hold space, say it, release', callout: 'Call it at the right moment (space)',
  welcome: 'Your announcement · read it aloud, then press space',
};
const STATUS = { 'on-time': 'on time', early: 'early', late: 'late', missed: 'missed, the captain called it', crew: 'the first officer in your seat called it', passed: 'its moment passed while the crew flew' };
// The crew picker's name for a role, where it says more than the subtitles' name.
const ROLE_LABELS = { FO: 'First officer, when the crew flies' };
// The debrief's word on who flew (src/debrief.js flownBy), plainly, without a judgement. byFo: the
// tasks the first officer in your seat did (the crew flying); the rest of theirs, the captain's.
// (partial: some of the flight is not known, src/debrief.js: nobody is said to have flown it.)
export function flownByText(d) {
  if (d.partial) return null;
  const fo = d.byFo ?? 0;
  const captain = d.theirs - fo;
  const tasks = (n) => `${n} of your tasks`;
  if (d.flownBy === 'crew') {
    if (fo && captain) return `Flown by the crew: the first officer in your seat took ${tasks(fo)}, the captain the other ${captain}.`;
    if (fo) return 'Flown by the crew: the first officer in your seat did every one of your tasks.';
    return 'Flown by the crew: the captain did every one of your tasks.';
  }
  if (d.flownBy === 'you') return 'Flown by you: you did every one of your tasks.';
  if (d.flownBy === 'both') {
    // The count of theirs only when you did most of your tasks yourself: to someone still learning, "the captain took
    // 50 of your tasks" read as a scolding (docs/2026-12-23-first-flight-eyes/, point 1).
    if (d.yours <= d.theirs) return null;
    if (fo && captain) return `Flown by you and the crew: the first officer in your seat took ${tasks(fo)}, the captain ${captain}, you did the rest.`;
    if (fo) return `Flown by you and the crew: the first officer in your seat took ${tasks(fo)}, you did the rest.`;
    return `Flown by you and the crew: the captain took ${tasks(d.theirs)}, you did the rest.`;
  }
  return null;
}
// The debrief's one calm line when none of the callouts was yours (src/debrief.js callsBy): the captain called them
// for you (you left them), or the crew did (the first officer in your seat, the crew flying). No score then, and no
// list of calls "missed" in red: a hands-off flight is a way to fly, not a failure (Remy, 16 Dec). Drafts for Remy.
// (A flight the crew flew all of says so already, "Flown by the crew: …" (flownByText): no second line then.)
const CALLS_BY = { captain: 'The captain handled the calls today.', crew: 'The crew handled the calls today.' };
export const callsByText = (d) => (d.partial || d.flownBy === 'crew' ? null : CALLS_BY[d.callsBy] ?? null);
// The flight in one line, at the head of the briefing ("Corniche 412, Nice to Paris Orly"): the places as the ticket the
// player picked names them (scene1/flights.json's places: "Reykjavík", where the crew say Keflavík), else the flight's own.
export const flightLine = (f, places = {}) => `${f.callsign}, ${places[f.departureAirport]?.name ?? f.from} to ${places[f.arrivalAirport]?.name ?? f.to}`;
// The briefing's seat choice (Remy, 16 Dec): "Let the crew fly" or "Help as first officer", the one chosen last time
// (the crew switch as remembered) lit and focused, so Enter or Space starts the flight as last time.
export const seatButtons = (crewFlies) => (crewFlies ? { lit: 'briefing-crew-fly', other: 'briefing-ready' } : { lit: 'briefing-ready', other: 'briefing-crew-fly' });

// The overhead panel's groups, in their order on the panel, and the pedestal's. The pedestal's
// levers (speed brake, thrust levers, flaps) sit together on an untitled quadrant; the aft row
// holds the transponder, the flood light knob and the parking brake.
const OVERHEAD_GROUPS = [['elec', 'ELEC'], ['fuel', 'FUEL'], ['apu', 'APU'], ['signs', 'SIGNS'], ['extlt', 'EXT LT'], ['intlt', 'INT LT']];
const PEDESTAL_GROUPS = [['radio', 'RADIO'], ['xpdr', 'XPDR'], ['eng', 'ENG'], ['levers', '']];
const PEDESTAL_GROUP_OF = { freq: 'radio', master1: 'eng', master2: 'eng', engmode: 'eng', flaps: 'levers', spoilers: 'levers', xpdr: 'xpdr', flood: 'aft' };
// What the panel itself prints, where it is shorter than the control's name: the ENG box already says ENG.
const PRINTED_LABEL = { master1: 'MASTER 1', master2: 'MASTER 2', engmode: 'MODE' };

// The FCU windows, as the real autopilot panel shows them. A dash row with a dot means
// "managed": the flight plan, not a number dialled in, sets the target. HDG shows a heading from
// ATC while one is selected (three digits, 001 to 360); V/S a selected vertical speed in ft/min
// with its sign (-2000), dashes otherwise.
export function fcuWindows(s) {
  const hdg = s.selectedHeading;
  const vs = s.selectedVs;
  const selectedHdg = hdg !== null && hdg !== undefined && Number.isFinite(Number(hdg));
  const selectedVs = vs !== null && vs !== undefined && Number.isFinite(Number(vs));
  const degrees = selectedHdg ? ((Math.round(Number(hdg)) % 360) + 360) % 360 || 360 : 0;
  const rate = selectedVs ? Math.round(Math.abs(Number(vs)) / 100) * 100 : 0;
  return {
    spd: s.targetSpeed > 0 ? String(Math.round(s.targetSpeed)).padStart(3, '0') : '---•',
    hdg: selectedHdg ? String(degrees).padStart(3, '0') : '---•',
    alt: String(Math.max(0, Math.round(s.targetAltitude))).padStart(5, '0'),
    vs: selectedVs ? `${Number(vs) < 0 ? '-' : '+'}${String(rate).padStart(4, '0')}` : '-----',
  };
}

// The cockpit's light, as the CSS variables the page is drawn with (each 0 to 1). light: from
// cockpitLight; sun: the warm wash of a low sun on the glareshield (sunWash).
export function lightVars(light, sun) {
  return {
    '--lt-overhead': light.overhead, '--lt-glare': light.glare, '--lt-lower': light.lower,
    '--lt-labels': light.labels, '--lt-screens': light.screens, '--lt-flood': light.flood, '--lt-sun': sun,
  };
}

// How much low sunlight falls on the glareshield, 0 to 1, from the windscreen's scene: the sun
// showing, in daylight, and low (fading as it climbs to about 90 px above the horizon).
export function sunWash(p, day) {
  const low = 1 - Math.min(1, Math.max(0, p.sunElevation / 90));
  return Math.min(1, Math.max(0, p.sunVisible * day * low));
}

// The variables worth writing: those that moved by more than eps since they were last written.
// The scroll that keeps a list item in view: unchanged if it is already shown with margin to spare
// above and below, otherwise the least move that shows it so. scrollTop, view: the list's scroll
// and visible height; top, bottom: the item's place in the list. All in the list's own pixels. The
// margin shrinks when the window has little room round the item, so the item itself always shows.
export function keepInView(scrollTop, view, top, bottom, margin = 0) {
  margin = Math.min(margin, Math.max(0, (view - (bottom - top)) / 2));
  if (top - margin < scrollTop) return Math.max(0, top - margin);
  if (bottom + margin > scrollTop + view) return Math.min(top - margin, bottom + margin - view);
  return scrollTop;
}

export function changedVars(written, next, eps = 0.01) {
  const out = {};
  for (const [k, v] of Object.entries(next)) if (!(Math.abs(v - (written[k] ?? Infinity)) <= eps)) out[k] = v;
  return out;
}

// The debrief's notes on good habits. chronoStarts: when the player started the chrono during the
// take-off chapter; thrustSetAt: when the take-off thrust was set (seconds of the flight, or null).
// kept: it was, before the flight was left and carried on (src/flight-tally.js).
export function debriefNotes({ thrustSetAt = null, chronoStarts = [], kept = false } = {}) {
  const notes = [];
  if (kept || thrustSetAt !== null && chronoStarts.some((t) => Math.abs(t - thrustSetAt) <= 20)) notes.push('Chrono started at take-off. Nice habit.');
  return notes;
}

// A switch's positions top to bottom, as printed beside it on the panel: OFF at the bottom
// (ON / AUTO / OFF, T.O. / TAXI / OFF), otherwise in their own order (TEST / BRT / DIM).
// What a click on a switch's body sets: the position the captain asked for when a hint is active
// for this control (one click, no hunting in the list), otherwise the next position.
export function clickTarget(control, now, hinted, hintedValue) {
  if (hinted === control.id && hintedValue != null) {
    const asked = control.values.find((v) => String(v) === hintedValue);
    if (asked !== undefined) return asked;
  }
  return nextValue(control, now);
}

export const pickerOrder = (values) => (values[0] === 'off' ? [...values].reverse() : [...values]);

// The traffic setting remembered on this computer: 'calm', 'normal' or 'busy'; anything else is normal.
export const savedTraffic = (raw) => (typeof raw === 'string' && Object.hasOwn(TRAFFIC, raw) ? raw : 'normal');
// The window setting remembered on this computer: 'straight', or else the gentle slant ('slanted', the
// default: src/windscreen-art.js COCKPIT_FRAMES).
export const savedWindow = (raw) => (raw === 'straight' ? 'straight' : 'slanted');
// The player's volumes from what this computer remembers (JSON text, or null): each a number from 0 to 1, full for
// one that is missing or anything else (a damaged value would stop the sound engine, and Board with it).
export function savedVolumes(raw) {
  const volumes = { ambience: 1, voices: 1, music: 1 };
  let kept = null;
  try { kept = JSON.parse(raw); } catch { /* damaged: full */ }
  for (const k of Object.keys(volumes)) if (Number.isFinite(kept?.[k]) && kept[k] >= 0 && kept[k] <= 1) volumes[k] = kept[k];
  return volumes;
}

// The keyboard after a rating button is pressed. Beside the subtitle, in the flight, the button lets the focus go
// (Space stays the flight's key: with the focus on the button it could drop the voice of the line on screen). On
// the debrief, where the flight's keys are over, it keeps the focus, so a keyboard carries on from there.
export const rateKeepsFocus = (where) => where === 'debrief';

// The flight's own keys (Space, the arrows, Esc's pause, T, H): from the flight's start until its end. On the
// debrief after landing they are over, so Space and Enter press its buttons and Esc pauses nothing unseen.
export const flightKeysOn = ({ started, finished }) => Boolean(started) && !finished;

// The letter a key prints ('M'), or null: M is M on a French keyboard too, where it sits elsewhere. A keyboard that
// prints no Latin letters there (Cyrillic, Greek, a Japanese input method) goes by the key's place, as marked on most.
export function letterOf({ key, code }) {
  if (/^[a-z]$/i.test(key ?? '')) return key.toUpperCase();
  const elsewhere = !key || key === 'Process' || key === 'Unidentified' || (key.length === 1 && key > '\x7f');
  return elsewhere ? /^Key([A-Z])$/.exec(code ?? '')?.[1] ?? null : null;
}
// A click that opens the browser's menu: the right button, or Ctrl and a click on a Mac (elsewhere an ordinary click).
export const menuClick = ({ button, ctrlKey }, platform = globalThis.navigator?.platform ?? '') => button !== 0 || Boolean(ctrlKey && /^Mac/.test(platform));
// A key that is the browser's or the computer's, not the game's: a shortcut (Cmd+H, Alt+Left), or Cmd, Ctrl, Alt or
// Shift pressed alone (Shift with another key is still the game's).
export const notTheGames = ({ key, metaKey, ctrlKey, altKey }) => Boolean(metaKey || ctrlKey || altKey)
  || ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(key);

// Calling the player back while the tab is hidden (scene1/main.js callBack, on the screenplay's
// CALLBACK): the tab's title first, which always works, then a notification if they allowed them.
// A browser may still refuse the notification (constructing one can throw: some only allow them
// from a service worker, or after the permission was taken back): the title has called them all
// the same, and the flight carries on. Nothing here ever throws into the screenplay.
// win: the page's window (its Notification); title(on): the tab's title (src/ui.js callback).
// Returns true when a notification was shown.
export function callBackAway(win, title) {
  try { title(true); } catch (err) { console.warn(`The tab's title was not changed: ${err?.message ?? err}`); }
  try {
    if (!win || !('Notification' in win) || win.Notification.permission !== 'granted') return false;
    new win.Notification(GAME_TITLE, { body: 'The captain needs you.', silent: true });
    return true;
  } catch (err) {
    console.warn(`The notification was refused: ${err?.message ?? err}`);
    return false;
  }
}

// The cockpit is designed at 1440 x 900 and scaled to fit the window, whole and undistorted.
// The time control's look: which speed button is lit, and the skip's text (hidden when none is offered).
// normalOnly: on final and the landing roll (src/clock.js normalOnly), ×2 and ×4 can't be pressed.
export function timeControlView(speed, offer, normalOnly = false) {
  return {
    pressed: Object.fromEntries(SPEEDS.map((n) => [n, n === speed])),
    disabled: Object.fromEntries(SPEEDS.map((n) => [n, normalOnly && n > 1])),
    skipText: offer?.label ?? '',
    skipHidden: !offer,
  };
}

export const STAGE = { width: 1440, height: 900 };
export const fitScale = (width, height) => Math.min(width / STAGE.width, height / STAGE.height);
// The window as it is now, fitted: size() reads its visible area, apply(scale) draws the page at that scale. Looked at
// once more a frame later (later: requestAnimationFrame): in a window made smaller, the page still at its old size had
// put up scrollbars, counted in the first look; the browser lets go of them only once the new size is drawn, and the
// cockpit stayed a little too small until the next resize. Once, never a loop.
export function fitWindow(size, apply, later) {
  const wanted = () => { const { width, height } = size(); return Math.floor(fitScale(width, height) * 10000) / 10000; }; // never a hair too big
  const first = wanted();
  apply(first);
  later(() => { const settled = wanted(); if (settled !== first) apply(settled); });
}

// A push-button's two legends: the upper one green (AVAIL), the lower one blue (ON). APU START
// shows AVAIL once the APU runs; EXT PWR shows AVAIL while ground power is plugged in and not
// selected, then ON once selected.
export function pushLegends(id, value, s) {
  const avail = (id === 'apustart' && s.apu.avail) || (id === 'extpwr' && s.groundPower && value !== 'on');
  return { upper: avail ? 'AVAIL' : '', lower: value === 'on' ? 'ON' : '' };
}

// The "Your action" card's text: the control's name and the position it should go to, written the
// way the switch itself shows it (e.g. "TAXI: T.O.", "VHF 1: 128.300").
export function actionText(controlId, value) {
  const control = CONTROLS.find((c) => c.id === controlId);
  const shown = control.kind === 'radio' ? formatFreq(value) : positionLabel(value);
  return `${control.label}: ${shown}`;
}

// aircraft: the aircraft file (loadFlight): the flaps lever's positions.
// voiceRatings: the 👍 / 👎 buttons beside the subtitle and on the debrief (false in the public trial: there a rating
// stays on the player's own computer, so it never reaches Remy; src/build-flags.js).
export function createUi(doc, { flight, places = {}, speakers = {}, aircraft = null, chapters, ledger, onControl, onStart, onRadio, onSkip, onSpeed = () => {}, onVolume, onNotify, onRate = () => {}, onCrew = () => {}, onSilent = () => {}, songs = {}, castVoices = [], onMusicPlay = () => {}, onMusicStop = () => {}, voiceRatings = true }) {
  // The speakers' names (scene1/speakers.json, {slots} from the flight): subtitles, the crew picker.
  const SPEAKER_NAMES = speakerNames(speakers, flight);
  const $ = (id) => doc.getElementById(id);
  const el = (tag, text, className) => {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  let current = {};
  let hintsOn = true;
  let hinted = null;
  let hintedValue = null;
  let checklistItems = [];
  const widgets = {};
  let onceTimer = null;
  const baseTitle = doc.title;

  // Where each control sits. Overhead and pedestal controls go into titled group boxes,
  // like the outlined, labelled sections of the real panels; the glareshield has a slot for the
  // baro knob (left) and one for the autopilot push-buttons (right).
  const boxes = {};
  for (const [zone, groups, className] of [['overhead', OVERHEAD_GROUPS, 'ovh'], ['pedestal', PEDESTAL_GROUPS, 'ped']]) {
    for (const [key, title] of groups) {
      const box = el('div', undefined, `${className}-group ${className}-${key}`);
      if (title) box.append(el('div', title, `${className}-title`));
      $(zone).append(box);
      boxes[`${zone}.${key}`] = box;
    }
  }
  const aft = el('div', undefined, 'ped-aft');
  aft.append(boxes['pedestal.xpdr']);
  $('pedestal').append(aft);
  boxes['pedestal.aft'] = aft;
  function placeFor(c) {
    if (c.zone === 'overhead') return boxes[`overhead.${c.group}`] ?? $('overhead');
    if (c.zone === 'pedestal') return boxes[`pedestal.${PEDESTAL_GROUP_OF[c.id]}`] ?? $('pedestal');
    if (c.zone === 'glareshield') return c.kind === 'ap' ? $('gs-ap') : $('gs-knobs');
    if (c.zone === 'main') return c.kind === 'chrono' ? $('main-clock') : $('main-gear');
    return $(c.zone);
  }

  // Text and attributes go through a cache, so nothing is written to the page unless it changed.
  const set = attrCache();

  // Controls. Push-buttons, overhead toggles, FCU buttons and the radio are drawn here; knobs,
  // switches, levers and the clock are drawings from widgets.js over one real button per position.
  const DRAWN_AS = { chrono: 'clock' };
  const BUILD = { knob: buildKnob, switch: buildSwitch, lever: buildLever, chrono: buildClock };
  for (const c of controlsFor(aircraft)) {
    if (c.zone === null) continue; // not drawn as a button
    const drawn = DRAWN_AS[c.kind] ?? c.kind;
    const wrap = el('div', undefined, `control ${drawn}`);
    wrap.dataset.id = c.id;
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', c.label);
    // An autopilot button carries its name on the button itself, like the real FCU; so does the CHR button.
    if (c.kind !== 'ap' && c.kind !== 'chrono') wrap.append(el('div', PRINTED_LABEL[c.id] ?? c.label, 'label'));
    const buttons = {};
    let lcd = null;
    let drawing = null;
    if (BUILD[c.kind]) {
      const pick = (v) => { if (current[c.id] !== v) onControl(c.id, v); };
      drawing = BUILD[c.kind]({ el, set, control: c, pick, current: () => current[c.id] });
      wrap.append(...drawing.nodes);
      // The baro knob's window: QNH 1018, or STD above the transition altitude.
      if (c.id === 'baro') { lcd = el('div', '', 'lcd baro-window'); wrap.append(lcd); }
    } else if (drawn === 'push' || drawn === 'toggle' || drawn === 'ap') {
      const b = el('button');
      b.type = 'button';
      b.setAttribute('aria-label', c.label);
      b.addEventListener('click', () => {
        b.blur();
        const next = clickTarget(c, current[c.id], hinted, hintedValue);
        if (next !== current[c.id]) onControl(c.id, next);
      });
      if (drawn === 'push') {
        // An Airbus push-button: a black square face with an upper legend (AVAIL, green)
        // and a lower one (ON, blue).
        buttons.upper = el('span', '', 'legend upper');
        buttons.lower = el('span', '', 'legend lower');
        b.append(buttons.upper, buttons.lower);
      } else if (drawn === 'toggle') {
        // A small switch: a lever on a track with one notch per position, the position written below.
        const track = el('span', undefined, 'track');
        track.style.setProperty('--positions', c.values.length);
        buttons.lever = el('span', undefined, 'lever');
        track.append(buttons.lever);
        buttons.pos = el('span', '', 'pos');
        b.append(track, buttons.pos);
        // Three positions or more: hovering or focusing the switch shows its positions beside it,
        // one click on a position sets it (a click on the switch itself still steps to the next).
        if (c.values.length >= 3) {
          const body = el('span', undefined, 'toggle-body');
          const picker = el('span', undefined, 'picker');
          picker.setAttribute('role', 'group');
          picker.setAttribute('aria-label', `${c.label} positions`);
          buttons.picks = {};
          for (const v of pickerOrder(c.values)) {
            const p = el('button', positionLabel(v), 'pick');
            p.type = 'button';
            p.setAttribute('aria-label', `${c.label} ${positionLabel(v)}`);
            p.addEventListener('click', () => { p.blur(); if (current[c.id] !== v) onControl(c.id, v); });
            picker.append(p);
            buttons.picks[v] = p;
          }
          body.append(b, picker);
          buttons.body = body;
        }
      } else {
        // FCU push-button: a green bar above the name, lit when engaged.
        b.append(el('span', undefined, 'bar'), el('span', c.label, 'name'));
      }
      wrap.append(buttons.body ?? b);
      buttons.main = b;
    } else if (c.kind === 'radio') {
      const freqs = el('div', undefined, 'freqs');
      const active = el('span', '', 'active');
      const stby = el('span', '', 'stby');
      freqs.append(active, stby);
      const knobs = el('div', undefined, 'knobs');
      for (const [label, action] of [['MHz −', 'outer-'], ['MHz +', 'outer+'], ['kHz −', 'inner-'], ['kHz +', 'inner+'], ['⇄', 'swap']]) {
        const b = el('button', label);
        b.type = 'button';
        b.setAttribute('aria-label', action === 'swap' ? 'Swap active and standby' : `Standby ${label}`);
        b.addEventListener('click', () => { b.blur(); onRadio(action); });
        knobs.append(b);
      }
      wrap.append(freqs, knobs);
      buttons.radio = { active, stby };
    }
    placeFor(c).append(wrap);
    widgets[c.id] = { control: c, drawn, wrap, buttons, lcd, drawing };
  }
  // Display only, moved by the captain: the thrust levers (between the speed brake and the flaps)
  // and the parking brake.
  const thrustLevers = buildThrustLevers({ el, set });
  boxes['pedestal.levers'].append(thrustLevers.node);
  const parkBrake = buildParkBrake({ el, set });
  aft.append(parkBrake.node);

  // The start page's chapter starts (in its settings, scene1/index.html #chapter-list), the briefing, the credits.
  // (The start page is the map, src/map-page.js: its Board button starts a flight from the gate.)
  for (const ch of chapters) {
    const b = el('button', ch.title);
    b.type = 'button';
    b.addEventListener('click', () => onStart(ch.id));
    $('chapter-list').append(b);
  }
  $('show-credits').addEventListener('click', () => { show('credits'); $('credits-back').focus({ preventScroll: true }); }); // (Esc: src/map-page.js)
  $('credits-back').addEventListener('click', () => { show('start'); $('show-credits').focus(); }); // back where you were
  $('replay').addEventListener('click', () => location.reload());
  // The pause screen's way out (1 Dec, Remy's yes): the page again, exactly as a reload, so the map opens as a reload
  // at that moment would open it: the flight under "Where you left off" when stage 4 noted its chapter, else the map's
  // own pick (the journey is written only as chapters begin and at the touchdown, never on the way out).
  $('back-to-map').addEventListener('click', () => location.reload());
  for (const [id, key] of [['vol-ambience', 'ambience'], ['vol-voices', 'voices'], ['vol-music', 'music'], ['vol-ambience-2', 'ambience'], ['vol-voices-2', 'voices'], ['vol-music-2', 'music']]) {
    $(id).addEventListener('input', () => onVolume(key, Number($(id).value)));
  }
  $('skip').addEventListener('click', () => { $('skip').blur(); onSkip(); });
  const speedButtons = [...$('time-control').querySelectorAll('[data-speed]')];
  for (const b of speedButtons) b.addEventListener('click', () => { b.blur(); onSpeed(Number(b.dataset.speed)); });
  $('allow-notify').addEventListener('click', () => onNotify());
  $('crew-fly').addEventListener('click', () => { $('crew-fly').blur(); onCrew(); });
  $('silent').addEventListener('click', () => { $('silent').blur(); onSilent(); });
  // Moment music (src/music.js): the play button that fades in at a moment with a song, and the small
  // stop control by the silent button while it plays.
  $('music-play').addEventListener('click', () => { $('music-play').blur(); onMusicPlay(); });
  $('music-stop').addEventListener('click', () => { $('music-stop').blur(); onMusicStop(); });
  showFlight(flight);
  for (const [k, v] of [
    ['Stand', flight.stand], ['Runway', flight.runway], ['Weather', flight.weather],
    ['Take-off', `Flaps 1, FLEX ${flight.flex} °C`],
    ['Speeds', `V1 ${flight.v1} · VR ${flight.vr} · V2 ${flight.v2}`],
    ['Fuel', `${flight.fuel} kg`],
  ]) $('briefing-body').append(el('dt', k), el('dd', String(v)));
  // The songs (scene1/songs.json), then every sound of the ledger but our own and the songs: one line each, written
  // from the ledger's public columns only (src/credits.js), never its working notes.
  const creditLine = (parts) => {
    const li = el('li');
    for (const p of parts) {
      if (typeof p === 'string') { li.append(p); continue; }
      const a = el('a', p.text);
      a.href = p.href;
      a.target = '_blank';
      a.rel = 'noopener';
      li.append(a);
    }
    $('credits-list').append(li);
  };
  for (const s of Object.values(songs)) creditLine(songCredit(s));
  for (const e of creditedSounds(ledger, songs)) creditLine(soundCredit(e));
  $('credits-voice-names').textContent = voicesCredit(castVoices);

  // Nodes render() touches on every frame, found once.
  // What lights with the power: the screens, and the FCU and radio windows (which also wait for
  // their own short boot, see src/displays/boot.js).
  const lit = [
    ...[...doc.querySelectorAll('.display')].map((node) => [node, null]),
    ...[...doc.querySelectorAll('.lcd')].map((node) => [node, 'fcu']),
    ...[...doc.querySelectorAll('.control.radio .freqs')].map((node) => [node, 'radio']),
  ];
  const fcuNodes = Object.fromEntries(['spd', 'hdg', 'alt', 'vs'].map((k) => [k, $(`fcu-${k}`)]));
  const gearLights = $('gear-lights');

  // The cockpit's light: CSS variables on #cockpit, written only when they change, and the
  // annunciator light test (every legend, bar and light lit) and dimming as classes.
  const cockpitNode = $('cockpit');
  const writtenLight = {};
  const writtenMood = {};
  // mood: the scene outside in the cockpit (src/lighting.js cockpitMood), its colours written only
  // when they have really moved (changedMood).
  function light(levels, sun, annDim = false, mood = null) {
    for (const [k, v] of Object.entries(changedVars(writtenLight, lightVars(levels, sun)))) {
      writtenLight[k] = v;
      cockpitNode.style.setProperty(k, v.toFixed(3));
    }
    if (mood) for (const [k, v] of Object.entries(changedMood(writtenMood, moodVars(mood)))) {
      writtenMood[k] = v;
      cockpitNode.style.setProperty(k, Array.isArray(v) ? rgbText(v) : v.toFixed(3));
    }
    cockpitNode.classList.toggle('ann-test', levels.annTest);
    cockpitNode.classList.toggle('ann-dim', annDim && !levels.annTest);
  }

  function show(name) {
    for (const s of doc.querySelectorAll('.screen')) s.hidden = s.id !== name;
  }

  // Who makes the welcome announcement ('captain' or 'me'), chosen on the briefing.
  function welcomeChoice(value, onPick) {
    for (const input of doc.querySelectorAll('input[name=welcome-by]')) {
      input.checked = input.value === value;
      input.onchange = () => { if (input.checked) onPick(input.value); };
    }
  }

  // How lively the flight is ('calm', 'normal' or 'busy'): chosen on the briefing, changeable on
  // the pause screen. Both rows always show the same choice.
  const trafficInputs = () => doc.querySelectorAll('input[name=traffic], input[name=traffic-pause]');
  function trafficChoice(value, onPick) {
    for (const input of trafficInputs()) {
      input.checked = input.value === value;
      input.onchange = () => {
        if (!input.checked) return;
        input.blur(); // so space and the arrows go back to the cockpit
        for (const other of trafficInputs()) other.checked = other.value === input.value;
        onPick(input.value);
      };
    }
  }

  // The Music setting (src/music.js: 'off', 'ask', 'auto'), on the start page and the pause screen,
  // both rows showing the same choice.
  const musicInputs = () => doc.querySelectorAll('input[name=music], input[name=music-pause]');
  function musicChoice(value, onPick) {
    for (const input of musicInputs()) {
      input.checked = input.value === value;
      input.onchange = () => {
        if (!input.checked) return;
        input.blur(); // so space and the arrows go back to the cockpit
        for (const other of musicInputs()) other.checked = other.value === input.value;
        onPick(input.value);
      };
    }
  }

  // The window's shape ('slanted' or 'straight'), on the start page and the pause screen. Both rows
  // always show the same choice; none is checked for another frame (?frame=slanted-strong).
  const windowInputs = () => doc.querySelectorAll('input[name=window], input[name=window-pause]');
  function windowChoice(value, onPick) {
    for (const input of windowInputs()) {
      input.checked = input.value === value;
      input.onchange = () => {
        if (!input.checked) return;
        input.blur(); // so space and the arrows go back to the cockpit
        for (const other of windowInputs()) other.checked = other.value === input.value;
        onPick(input.value);
      };
    }
  }

  // Your voice on the start page, the first officer's: Random (with who Random gave today) or one of
  // the voices offered, the one chosen checked; each with a play button for its sample. Hidden with
  // no voice to offer (no clips made yet). onListen(id): the voice's sample (RANDOM: today's voice).
  function foVoiceChoice({ voices, choice, today, onPick, onListen }) {
    $('fo-voice').hidden = !voices.length;
    const row = $('fo-voice-choice');
    // A pick made from the keyboard (arrow keys move through the radio buttons) redraws the row: the
    // focus goes back to the voice checked, so the next arrow carries on. Never taken on a first draw.
    const hadFocus = row.contains(doc.activeElement);
    row.querySelectorAll('label').forEach((l) => l.remove());
    if (!voices.length) return;
    const chosen = voices.some((v) => v.id === choice) ? choice : 'random';
    const name = (v) => v.label.replace(/^\d+ · /, '');
    for (const { id, text, sample } of [
      { id: 'random', text: 'Random', sample: today && chosen === 'random' ? `today: ${name(voices.find((v) => v.id === today) ?? { label: today })}` : '' },
      ...voices.map((v) => ({ id: v.id, text: name(v) })),
    ]) {
      const input = el('input');
      Object.assign(input, { type: 'radio', name: 'fo-voice', value: id, checked: id === chosen });
      input.onchange = () => { if (input.checked) onPick(id); };
      const listen = el('button', '▶', 'fo-listen');
      listen.type = 'button';
      listen.setAttribute('aria-label', id === 'random' ? 'Listen to today\'s voice' : `Listen to ${text}`);
      listen.onclick = (e) => { e.preventDefault(); listen.blur(); onListen(id); };
      const label = el('label');
      label.append(input, ` ${text}`);
      if (sample) label.append(el('span', sample, 'today'));
      label.append(listen);
      row.append(label);
      if (hadFocus && input.checked) input.focus();
    }
  }

  // Today's flight (src/airlines.js): its callsign and route, the briefing's first line, over the seat choice and
  // never folded. (Today's weather is on the start page's flight ticket: src/map-page.js.)
  function showFlight(f) {
    $('briefing-flight').textContent = flightLine(f, places);
  }

  // The airline on the briefing: Random or one of the enabled airlines, and who Random gave today.
  // Hidden while only one airline is enabled (nothing to choose).
  function airlineChoice({ airlines, choice, today, onPick }) {
    $('airline-choice').hidden = airlines.length < 2;
    const select = $('airline-pick');
    select.replaceChildren(new Option('Random', 'random'), ...airlines.map((a) => new Option(a.name, a.id)));
    select.value = airlines.some((a) => a.id === choice) ? choice : 'random';
    $('airline-today').textContent = select.value === 'random' ? `today: ${today}` : '';
    select.onchange = () => onPick(select.value);
  }

  // The briefing, then the seat chosen there: true to let the crew fly, false to help as first officer. Either button
  // starts the flight; crewFlies, the choice remembered, is lit and focused (Enter or Space: as last time; Board's
  // focus left with the map).
  function waitBriefing(crewFlies = false) {
    show('briefing');
    const { lit, other } = seatButtons(crewFlies);
    $(lit).classList.add('primary');
    $(other).classList.remove('primary');
    $(lit).focus({ preventScroll: true });
    return new Promise((resolve) => {
      const pick = (on) => () => { $('briefing-crew-fly').onclick = null; $('briefing-ready').onclick = null; resolve(on); };
      $('briefing-crew-fly').onclick = pick(true);
      $('briefing-ready').onclick = pick(false);
    });
  }

  // Crew voices on the briefing: a picker per role (Random or a named voice),
  // who Random gave today, and a button to hear that voice in its role.
  // voicesFor(role): the voices offered for that role (its part in Remy's casting); all by default.
  function crew({ roles, voices, choices, cast, onPick, onListen, onShuffle, dropped = 0, onResetRatings, voicesFor = () => voices }) {
    const box = $('crew');
    box.replaceChildren();
    for (const role of roles) {
      const mine = voicesFor(role);
      const select = el('select');
      select.setAttribute('aria-label', `${SPEAKER_NAMES[role]} voice`);
      select.append(new Option('Random', 'random'), ...mine.map((v) => new Option(v.label, v.id)));
      select.value = mine.some((v) => v.id === choices[role]) ? choices[role] : 'random';
      select.addEventListener('change', () => onPick(role, select.value));
      const listen = el('button', 'Listen');
      listen.type = 'button';
      listen.addEventListener('click', () => onListen(role));
      box.append(el('span', ROLE_LABELS[role] ?? SPEAKER_NAMES[role]), select, el('span', select.value === 'random' ? crewToday(cast[role], voices) : '', 'today'), listen);
    }
    if (!voices.length) box.append(el('p', 'No voice clips yet: run "node tools/make-voices.mjs". Subtitles only for now.', 'note'));
    let shuffle = box.parentElement.querySelector('.crew-shuffle');
    if (!shuffle) {
      shuffle = el('button', 'Shuffle the random voices', 'crew-shuffle');
      shuffle.type = 'button';
      box.after(shuffle);
    }
    shuffle.onclick = onShuffle;
    // Voices the player dropped by rating them, and a way to bring them all back.
    const note = $('dropped-voices');
    note.hidden = !dropped;
    $('dropped-count').textContent = `${dropped} voice${dropped === 1 ? '' : 's'} dropped by your ratings`;
    $('reset-ratings').onclick = () => { $('reset-ratings').blur(); onResetRatings?.(); };
  }

  // 👍 / 👎 buttons rating one voice, with a brief "Saved" after a press.
  // current: the rating already given ('good', 'bad' or undefined), shown as pressed.
  function rateButtons(box, voice, current, saved, where = 'line') {
    const buttons = {};
    let timer = null;
    for (const [rating, face, label] of [['good', '👍', 'Keep this voice'], ['bad', '👎', 'Drop this voice']]) {
      const b = el('button', face, 'rate-button');
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(current === rating));
      b.addEventListener('click', () => {
        if (!rateKeepsFocus(where)) b.blur();
        onRate(voice(), rating);
        for (const [r, other] of Object.entries(buttons)) other.setAttribute('aria-pressed', String(r === rating));
        saved.hidden = false;
        clearTimeout(timer);
        timer = setTimeout(() => { saved.hidden = true; }, 1500);
      });
      buttons[rating] = b;
      box.append(b);
    }
    box.append(saved);
    return buttons;
  }

  // The rating buttons next to the subtitle rate the voice of the line on screen.
  let lineVoice = null;
  const lineSaved = el('span', 'Saved', 'rate-saved');
  lineSaved.hidden = true;
  lineSaved.setAttribute('role', 'status');
  const lineRate = rateButtons($('line-rate'), () => lineVoice, undefined, lineSaved);
  function subtitle(speaker, text, voice = null) {
    $('speaker').textContent = SPEAKER_NAMES[speaker] ?? speaker;
    $('line').textContent = text;
    if (voice !== lineVoice) {
      lineVoice = voice;
      for (const b of Object.values(lineRate)) b.setAttribute('aria-pressed', 'false');
      lineSaved.hidden = true;
    }
    $('line-rate').hidden = !voice || !voiceRatings;
  }

  // booted(name): a window's boot state ('on' once it is lit); without it, windows light with the power.
  function render(s, booted = null) {
    current = s.controls;
    for (const { control, drawn, buttons, wrap, lcd, drawing } of Object.values(widgets)) {
      const v = s.controls[control.id];
      if (drawing) {
        drawing.update(v, s);
        if (lcd) set(lcd, '#text', baroText(v, s, flight));
      } else if (buttons.radio) {
        set(buttons.radio.active, '#text', formatFreq(s.controls.freq));
        set(buttons.radio.stby, '#text', formatFreq(s.controls.stby));
      } else if (drawn === 'push') {
        const legends = pushLegends(control.id, v, s);
        set(buttons.upper, '#text', legends.upper);
        set(buttons.lower, '#text', legends.lower);
        buttons.main.classList.toggle('on', v === 'on');
        set(buttons.main, 'aria-pressed', String(v === 'on'));
      } else if (drawn === 'toggle') {
        set(buttons.lever, 'style', `--at: ${control.values.indexOf(v)}`);
        const label = positionLabel(v);
        set(buttons.pos, '#text', label);
        buttons.main.classList.toggle('on', v !== 'off');
        set(buttons.main, 'aria-label', `${control.label}: ${label}`);
        for (const [pv, p] of Object.entries(buttons.picks ?? {})) {
          p.classList.toggle('active', pv === v);
          set(p, 'aria-pressed', String(pv === v));
          p.classList.toggle('target', hintsOn && hinted === control.id && pv === hintedValue);
        }
      } else if (drawn === 'ap') {
        buttons.main.classList.toggle('on', v === 'on');
        set(buttons.main, 'aria-pressed', String(v === 'on'));
      }
      wrap.classList.toggle('hint', hintsOn && hinted === control.id);
    }
    thrustLevers.update(s);
    parkBrake.update(s);
    for (const [node, name] of lit) node.classList.toggle('dark', !s.powered || Boolean(name && booted && booted(name) !== 'on'));
    const fcu = fcuWindows(s);
    for (const [k, node] of Object.entries(fcuNodes)) set(node, '#text', fcu[k]);
    // Three green triangles while the gear is down and locked (and there is power to light them).
    gearLights.classList.toggle('down', s.powered && s.controls.gear === 'down');
  }

  // A flight's (or a chapter's) first picture: every switch and lever already where it is, none seen sliding there
  // from where the page was made with it (scene1/style.css .placing: no transition while it is placed).
  function place(s, booted = null) {
    cockpitNode.classList.add('placing');
    render(s, booted);
    void cockpitNode.offsetWidth; // (the places taken now, before the transitions come back)
    cockpitNode.classList.remove('placing');
  }

  // The switch the captain is waiting for, highlighted, and a "Your action" card that stays
  // until it is done (e.g. "VHF 1: 128.300"), so a forgotten action is never lost.
  // first: the quiet line under it, on a first flight's first tuning (src/first-flight.js), or ''.
  function hint(controlId, value, first = '') {
    hinted = controlId;
    hintedValue = controlId ? String(value) : null;
    const control = controlId ? CONTROLS.find((c) => c.id === controlId) : null;
    $('action').hidden = !control;
    if (!control) return;
    $('action-text').textContent = actionText(controlId, value);
    firstLine('action-first', first);
  }

  const firstLine = (id, words) => { $(id).textContent = words; $(id).hidden = !words; };

  // first: the quiet line under it, on a first flight's first radio call (src/first-flight.js), or ''.
  function prompt(kind, text, first = '') {
    $('prompt').hidden = !kind;
    $('radio').classList.toggle('asks', Boolean(kind)); // the card can be pressed (src/answer.js)
    if (!kind) return;
    $('prompt-kind').textContent = PROMPTS[kind];
    $('prompt-text').textContent = `“${text}”`;
    firstLine('prompt-first', first);
    $('prompt-text').classList.toggle('long', kind === 'welcome'); // a whole announcement, not one line
  }

  function checklistOpen(title, items) {
    checklistItems = items;
    $('checklist').hidden = false;
    $('checklist-title').textContent = title;
    $('checklist-items').replaceChildren(...items.map((i) => el('li', `${i.challenge} …… ${i.response}`)));
    $('checklist-items').scrollTop = 0;
  }

  // ask: false while the crew flies (the item marked, nothing asked of you).
  function checklistItem(index, { ask = true } = {}) {
    const list = $('checklist-items');
    [...list.children].forEach((li, k) => {
      li.classList.toggle('done', k < index);
      li.classList.toggle('current', k === index);
    });
    if (ask) prompt('say', checklistItems[index].challenge);
    keepCurrentItem();
  }
  // On the tablet the checklist's list may be shorter than the checklist: the current item stays in
  // view, with a little of the next one showing, as items advance and whenever the list's height
  // changes (a longer line, a prompt). There the list is the items' positioned parent.
  function keepCurrentItem() {
    const list = $('checklist-items');
    const li = list.querySelector('li.current');
    if (li && list.scrollHeight > list.clientHeight) {
      list.scrollTop = keepInView(list.scrollTop, list.clientHeight, li.offsetTop, li.offsetTop + li.offsetHeight, li.offsetHeight * 0.6);
    }
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(keepCurrentItem).observe($('checklist-items'));

  function checklistClose() {
    for (const li of $('checklist-items').children) { li.classList.remove('current'); li.classList.add('done'); }
    $('checklist-title').textContent += ' · complete';
    prompt(null);
  }

  // The card as before the flight's first checklist: nothing on it (a go-around: src/checklist-card.js).
  function checklistClear() {
    checklistItems = [];
    $('checklist').hidden = true;
    $('checklist-title').textContent = '';
    $('checklist-items').replaceChildren();
  }

  // rate: { crew: [{ role, voice, label }], ratings } for the "Rate today's voices" section.
  // notes: good habits worth a word (debriefNotes).
  function debrief(d, endText, rate = null, notes = []) {
    const body = $('debrief-body');
    const air = d.airTime ? ` · In the air ${d.airTime}` : '';
    const score = d.scored === false ? '' : ` · Callouts on time ${d.score}`;
    body.replaceChildren(...(d.partial ? [] : [el('p', `${d.durationLabel ?? 'Time'} ${d.duration}${air}${score}`, 'big')]));
    if (endText) body.append(el('p', endText, 'big'));
    if (d.callsBy) { // none of the calls yours: one calm line (or the "Flown by the crew" line below), no score, no list
      const calm = callsByText(d);
      if (calm) body.append(el('p', calm));
    } else {
      const ul = el('ul');
      for (const c of d.callouts) ul.append(el('li', `${c.text}: ${STATUS[c.status]}, at ${c.speed} kt`, c.status));
      body.append(ul);
    }
    const who = flownByText(d);
    if (who) body.append(el('p', who));
    if (d.flownBy !== 'crew' && !d.partial) body.append(el('p', d.corrections ? `The captain corrected you ${d.corrections} time${d.corrections > 1 ? 's' : ''}.` : 'No corrections from the captain.'));
    if (d.nudges && !d.partial) body.append(el('p', `The captain nudged you ${d.nudges} time${d.nudges > 1 ? 's' : ''}.`));
    for (const note of notes) body.append(el('p', note));
    if (voiceRatings && rate?.crew.length) {
      body.append(el('h3', 'Rate today\'s voices'));
      const list = el('div', undefined, 'rate-crew');
      for (const { role, voice, label } of rate.crew) {
        const row = el('div', undefined, 'rate-row');
        row.append(el('span', SPEAKER_NAMES[role] ?? role), el('span', label, 'rate-label'));
        const saved = el('span', 'Saved', 'rate-saved');
        saved.hidden = true;
        saved.setAttribute('role', 'status');
        rateButtons(row, () => voice, rate.ratings[voice], saved, 'debrief');
        list.append(row);
      }
      body.append(list, el('p', 'A dropped voice is no longer used from your next flight.', 'note'));
    }
  }

  return {
    show,
    waitBriefing,
    welcomeChoice,
    trafficChoice,
    windowChoice,
    musicChoice,
    airlineChoice,
    foVoiceChoice,
    showFlight,
    crew,
    render,
    place,
    light,
    prompt,
    checklistOpen,
    checklistItem,
    checklistClose,
    checklistClear,
    debrief,
    chapter: (title) => { $('chapter-title').textContent = title; },
    subtitle,
    hint,
    toggleHints: () => { hintsOn = !hintsOn; $('hint-state').textContent = hintsOn ? 'Hints on · H to hide' : 'Hints off · H to show'; },
    transmitting: (on) => $('radio').classList.toggle('tx', on),
    // While paused the cockpit behind the pause screen is inert: Tab goes straight to the pause screen's own controls
    // (its sliders, choices and "Back to the map"), not through every switch hidden behind it.
    paused: (on) => { $('pause').hidden = !on; $('stage').inert = on; },
    volumes: ({ ambience, voices, music = 1 }) => {
      for (const id of ['vol-ambience', 'vol-ambience-2']) $(id).value = ambience;
      for (const id of ['vol-voices', 'vol-voices-2']) $(id).value = voices;
      for (const id of ['vol-music', 'vol-music-2']) $(id).value = music; // the moment's music (src/music.js)
    },
    // speed: 1, 2 or 4; offer: the skip offered now ({ label }) or null.
    timeControl: (speed, offer, normalOnly = false) => {
      const v = timeControlView(speed, offer, normalOnly);
      for (const b of speedButtons) {
        b.setAttribute('aria-pressed', String(v.pressed[b.dataset.speed]));
        b.disabled = v.disabled[b.dataset.speed];
      }
      if ($('skip').textContent !== v.skipText) $('skip').textContent = v.skipText;
      $('skip').hidden = v.skipHidden;
    },
    // The timeline's dot: progress 0 (the gate) to 1 (parked), or null to hide the line (src/timeline.js).
    timeline: (progress) => {
      const line = $('timeline');
      line.hidden = progress === null;
      if (progress === null) return;
      line.style.setProperty('--progress', progress.toFixed(4));
      line.setAttribute('aria-valuenow', String(Math.round(progress * 100)));
    },
    // The hover's words under the line ("Descent in about 20 min", src/timeline.js nextPhaseWords),
    // also read out by a screen reader with the line. main.js writes them only when they change.
    timelineWords: (words) => {
      $('tl-next').textContent = words;
      if (words) $('timeline').setAttribute('aria-valuetext', words);
      else $('timeline').removeAttribute('aria-valuetext');
    },
    // "Let the crew fly" on or off: the switch, its words, and the tablet's line. (Not `crew`: that is
    // the briefing's crew picker, above; one name for both hid the picker.)
    crewFlying: (on) => {
      $('crew-fly').setAttribute('aria-pressed', String(on));
      $('crew-fly-text').textContent = on ? 'The crew is flying' : 'Let the crew fly';
      $('crew-state').hidden = !on;
    },
    // When the browser held the flight (src/slept.js): its quiet line on the tablet, or '' to take it away. A live
    // region always there, only filled in (empty, it takes no space: style.css #slept:empty), so screen readers hear it.
    slept: (words) => { $('slept').textContent = words; },
    // The small line over the window (src/once-lines.js): the words shown, or '' to fade it away (its words go once it
    // has faded, so a screen reader finds nothing stale there).
    onceLine: (words) => {
      const line = $('once-line');
      line.classList.toggle('shown', Boolean(words));
      clearTimeout(onceTimer);
      if (words) line.textContent = words;
      else onceTimer = setTimeout(() => { line.textContent = ''; }, 1000);
    },
    silent: (on) => {
      $('silent').setAttribute('aria-pressed', String(on));
      $('silent').setAttribute('aria-label', on ? 'Sound off · M for sound' : 'Silent (M)');
      $('silent').title = on ? 'Sound off · M for sound' : 'Silent (M)';
    },
    // The play button: fading in (on) or away, over `seconds` (mix.json's music.button); it never
    // says what is coming. Out of the way while faded: not clickable, not in the tab order.
    musicOffer: (on, seconds = 3) => {
      const b = $('music-play');
      b.style.setProperty('--music-fade', `${seconds}s`);
      b.classList.toggle('shown', on);
      b.tabIndex = on ? 0 : -1;
      b.setAttribute('aria-hidden', String(!on));
    },
    // The music playing: the small stop control by the silent button.
    musicPlaying: (on) => { $('music-stop').hidden = !on; },
    cruiseView: (on) => doc.body.classList.toggle('cruise-view', on),
    isCruiseView: () => doc.body.classList.contains('cruise-view'),
    callback: (on) => { doc.title = on ? '✈ Captain needs you' : baseTitle; },
    notifyState: (text) => { $('allow-notify').textContent = text; },
  };
}

// Who Random gave a crew role today, for the briefing's picker; no voice (no clips yet) is subtitles only.
export function crewToday(id, voices) {
  if (!id) return 'today: subtitles only';
  return `today: ${voices.find((v) => v.id === id)?.label ?? id}`;
}
