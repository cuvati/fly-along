// The speakers table: scene1/speakers.json, read once and handed to the pieces that need it. One
// row per speaker id (CAPTAIN, DEPTOWER, ...): its kind, its voice's effect, its display name and,
// for a speaker without a cast role of its own, the role whose voice it borrows. The screenplay
// parser knows a speaker only if it is here, the runner makes an atc speaker answer a radio call
// after a moment, the sound engine puts the voice through its effect, the subtitles and the crew
// picker show its name, and the voice picker follows its borrowing (src/cast.js).
//
// table: speakers.json's "speakers" object, { [id]: { kind, effect, name, voice? } }.

// What a speaker is. atc: a controller (answers a radio call after 2 to 5 s); atis: a recorded
// broadcast; traffic: other aircraft on the frequency; crew: the flight deck; cabin: the cabin crew
// on the interphone; visitor: the cabin crew in the cockpit; pa: someone talking to the cabin;
// groundcrew: the ground engineer on the headset; aircraft: the aircraft's own callouts.
export const SPEAKER_KINDS = Object.freeze(['crew', 'cabin', 'visitor', 'pa', 'groundcrew', 'atc', 'atis', 'traffic', 'aircraft']);
// The voice effect chains the sound engine has (src/audio.js).
export const VOICE_EFFECTS = Object.freeze(['dry', 'radio', 'traffic', 'intercom', 'interphone', 'pa', 'cockpit-speaker']);

const row = (table, id) => (table && Object.hasOwn(table, id) ? table[id] : null);
export const isSpeaker = (table, id) => row(table, id) !== null;
export const speakerKind = (table, id) => row(table, id)?.kind ?? null;
// The effect a voice goes through; dry (in the room) when the table doesn't say.
export const speakerEffect = (table, id) => row(table, id)?.effect ?? 'dry';

// A controller talking to someone else on the frequency (Remy's playtest, 10 Nov: "slightly lower,
// so we subtly know it's not for us") is heard as the other pilots are: the traffic effect, the
// radio's chain at the traffic level (src/audio.js).
export const OTHER_TRAFFIC_EFFECT = 'traffic';
// Whether a line, its {slots} filled, is a controller's to another aircraft: an atc speaker's line
// that doesn't say our callsign (the screenplay parser asks it only of life pools' lines: the
// cruise's chatter, scene1/life/cruise.txt). Without a callsign to look for, no line is.
export const toOtherTraffic = (table, id, text, callsign) =>
  speakerKind(table, id) === 'atc' && typeof callsign === 'string' && callsign !== '' && !String(text).includes(callsign);
// The effect a line is heard with: the line's own (a controller to other traffic, src/runner.js's
// say event) when it is one the sound engine has, else its speaker's.
export const lineEffect = (table, id, effect = null) => (VOICE_EFFECTS.includes(effect) ? effect : speakerEffect(table, id));

// A flight value by its dotted name (arrival.approachName); undefined if missing.
function lookup(vars, name) {
  return name.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), vars);
}
// The {slots} in a name that the flight doesn't have.
export const missingSlots = (name, flight) => [...String(name).matchAll(/\{([\w.]+)\}/g)].map((m) => m[1])
  .filter((slot) => { const v = lookup(flight, slot); return v === undefined || v === null || typeof v === 'object'; });

// Every speaker's display name, its {slots} filled from the flight. A name with a slot the flight
// lacks falls back to the speaker's id (the data checker reports it).
export function speakerNames(table, flight = {}) {
  const names = {};
  for (const [id, r] of Object.entries(table ?? {})) {
    const name = String(r.name ?? id);
    names[id] = missingSlots(name, flight).length ? id : name.replace(/\{([\w.]+)\}/g, (_, slot) => String(lookup(flight, slot)));
  }
  return names;
}

// The speakers that borrow a cast role's voice: { [id]: role }.
export function borrowedVoices(table) {
  const out = {};
  for (const [id, r] of Object.entries(table ?? {})) if (r.voice) out[id] = r.voice;
  return out;
}

// What is wrong with a speakers table (the data checker's rules), as sentences; empty if nothing.
// flight: the flight values the names' {slots} come from.
export function speakerProblems(file, flight = {}) {
  const where = 'speakers.json';
  const table = file?.speakers;
  if (table === null || typeof table !== 'object' || Array.isArray(table)) return [`${where}: there is no "speakers" object`];
  const problems = [];
  for (const [id, r] of Object.entries(table)) {
    const at = `${where}: ${id}`;
    if (!/^[A-Z][A-Z0-9]*$/.test(id)) problems.push(`${at}: a speaker id is capital letters (and digits)`);
    if (r === null || typeof r !== 'object') { problems.push(`${at}: not a speaker`); continue; }
    if (!SPEAKER_KINDS.includes(r.kind)) problems.push(`${at}: kind ${r.kind} is not one of ${SPEAKER_KINDS.join(', ')}`);
    if (!VOICE_EFFECTS.includes(r.effect)) problems.push(`${at}: effect ${r.effect} is not one of ${VOICE_EFFECTS.join(', ')}`);
    if (typeof r.name !== 'string' || r.name.trim() === '') problems.push(`${at}: it has no name`);
    else for (const slot of missingSlots(r.name, flight)) problems.push(`${at}: name: unknown variable {${slot}}`);
    if (r.voice !== undefined && !Object.hasOwn(table, r.voice)) problems.push(`${at}: voice ${r.voice} is not a speaker`);
  }
  return problems;
}
