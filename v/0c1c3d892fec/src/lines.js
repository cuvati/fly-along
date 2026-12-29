import { CONTROLS } from './controls.js';
import { announcementLines, parseAnnouncements } from './announcements.js';
import { parseScreenplay } from './screenplay.js';
import { parseScript } from './script.js';
import { flightVariants, callsignPronunciations, spokenDigits } from './airlines.js';

export const NUDGE_LINES = ["Whenever you're ready.", 'Take your time.', 'In your own time.'];

export function correctionLine(controlId) {
  const control = CONTROLS.find((c) => c.id === controlId);
  if (!control) throw new Error(`Unknown control ${controlId}`);
  return control.correction ?? `${control.say} first, please.`;
}

// What the captain says when you undo a switch set earlier while he waits for the aircraft or for time.
export const HELD_LINE = 'Leave that as it was, please.';

// What the captain says when taking over a task you didn't get to.
export const COVER_LINES = ["I've got it.", "Got it, I'll take that one.", "No problem, I'll do it."];

// Every (speaker, text) the scene can speak: screenplay lines, checklist responses,
// captain's callouts when you miss one, nudges, corrections, the held line, cover lines, reminders,
// readbacks the captain makes when covering for you, the life pools' entries (small scenes
// with the same kinds of steps), every line of yours the first officer says in your seat when the
// crew flies (FO: radio calls, YOU lines, callouts, checklist challenges, the cover lines; FOPA: the
// welcome), and every line of the announcements (src/announcements.js), last.
export function allSpokenLines({ steps, checklists, lifePools = {} }, announcements = {}) {
  const found = new Map();
  const add = (speaker, text) => found.set(`${speaker}|${text}`, { speaker, text });
  const lifeSteps = Object.values(lifePools).flatMap((pool) => pool.entries.flat());
  for (const s of [...steps, ...lifeSteps]) {
    if (s.type === 'say') s.lines.forEach((t) => add(s.speaker, t));
    if (s.type === 'welcome') { add('CAPTAINPA', s.text); add('FOPA', s.text); }
    if (s.type === 'callout') { add('CAPTAIN', s.text); add('FO', s.text); }
    // The captain covers every radio call of yours when you're away (autoCover), COVER or not.
    if (s.type === 'radio') for (const text of s.texts ?? [s.text]) { add('CAPTAIN', text); add('FO', text); }
    if (s.type === 'you') add('FO', s.text);
    if (s.remind) add('CAPTAIN', s.remind.text);
  }
  for (const list of Object.values(checklists)) list.items.forEach((item) => { add('CAPTAIN', item.response); add('FO', item.challenge); });
  NUDGE_LINES.forEach((t) => add('CAPTAIN', t));
  COVER_LINES.forEach((t) => { add('CAPTAIN', t); add('FO', t); });
  add('CAPTAIN', HELD_LINE);
  CONTROLS.filter((c) => !c.free).forEach((c) => add('CAPTAIN', correctionLine(c.id)));
  announcementLines(announcements).forEach((l) => add(l.speaker, l.text));
  return [...found.values()];
}

// Every (speaker, text) of every flight the game can fly: the flight as flown for each enabled
// airline under each of its numbers (src/airlines.js). Lines without the airline in them come once;
// lines with {callsign}, {airline} or {flightNumber} once per airline and number. A disabled airline
// adds nothing. The first airline's lines come first, in allSpokenLines' order. speakers: the
// speakers table (scene1/speakers.json's "speakers"), which the screenplay's speakers must be in.
// screenplay: the text, or the script as loadScript gives it (src/script.js), whose errors then name
// the file and its own line.
export function allFlightLines(screenplay, announcementsText, flight, airlines, speakers) {
  const found = new Map();
  const parse = (f) => (typeof screenplay === 'string' ? parseScreenplay(screenplay, f, { speakers }) : parseScript(screenplay, f, { speakers }));
  for (const f of flightVariants(flight, airlines)) {
    const lines = allSpokenLines(parse(f), parseAnnouncements(announcementsText, f));
    for (const l of lines) if (!found.has(`${l.speaker}|${l.text}`)) found.set(`${l.speaker}|${l.text}`, l);
  }
  return [...found.values()];
}

// The words the voices say differently from how they are written: the enabled airlines' own "say"
// lists (src/airlines.js, none for Corniche), then cast.json's list, which wins on the same word.
export function voiceDictionary(castPronounce, airlines) {
  return { ...callsignPronunciations(airlines), ...castPronounce };
}

// How slowly a voice says a whole line: cast.json's pace, { "<line as written>": length scale }
// (above 1 is slower), for the few short calls a voice garbles at its own pace. { pace } or {}.
export function linePace(paces, text) {
  const pace = paces?.[text];
  return Number.isFinite(pace) && pace >= 0.5 && pace <= 2 && pace !== 1 ? { pace } : {};
}

// A radio frequency as the lines write it, 108.000 to 137.975 ("126.750"; an ILS's too), and how it is
// said on every flight: digit by digit, the last zeros left out ("one two six decimal seven five",
// "one two one decimal zero").
const FREQUENCY = /(?<![\w.,])1(?:0[89]|[12]\d|3[0-7])\.\d{1,3}(?![\w]|[.,]\d)/g;
const sayFrequency = (freq) => {
  const [mhz, khz] = freq.split('.');
  return `${spokenDigits(mhz)} decimal ${spokenDigits(khz.replace(/(?<=\d)0+$/, ''))}`;
};

// The other numbers said digit by digit on every flight, each known by the words around it (the desk's pick of 25 Dec
// 2026, docs/2026-12-25-words-to-pick/): the pressure ("QNH 1012"), the landing minimum ("Minimum 295 feet", "Baro
// minimum 295"), their answers ("1012, set", "1012, preset", "295, set"), the three take-off speeds before FLEX, and
// the departure stand ("stand 12"; one with a letter is the list's, F20). A number of 1100 or more stays an ordinary
// one (Innsbruck's minimum, 2100), and so does every number not named here: the fuel, FLEX's temperature, a wind.
const DIGIT_BY_DIGIT = [
  /(?<=\b(?:QNH|[Mm]inimum) )(?:\d{3}|10\d\d)(?![\w]|[.,]\d)/g,
  /^(?:\d{3}|10\d\d)(?=, (?:pre)?set$)/g,
  /^\d{3}, \d{3}, \d{3}(?=, FLEX\b)/g,
  /(?<=\bstand )\d{2,}(?![\w]|[.,]\d)/g,
];

// The text a voice is given for a line: its frequencies first, so that a number of the list's inside one
// (150, 050) can't split it (one the list gives whole is said its way), then the numbers said digit by digit (the same),
// then the list's words, the longest first.
export function pronounce(text, dict) {
  let out = text.replace(FREQUENCY, (freq) => dict[freq] ?? sayFrequency(freq));
  for (const numbers of DIGIT_BY_DIGIT) out = out.replace(numbers, (found) => found.replace(/\d+/g, (n) => dict[n] ?? spokenDigits(n)));
  const words = Object.entries(dict).sort((a, b) => b[0].length - a[0].length);
  for (const [word, said] of words) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\w])${escaped}(?![\\w])`, 'g'), said);
  }
  return out;
}
