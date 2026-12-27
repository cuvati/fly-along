// Who voices whom on this flight. Each role is either fixed to a voice the player
// picked, or random: a voice no other role is using, so two roles never sound alike.
export const RANDOM = 'random';

// The parts a voice can be cast in (Remy's roles casting, 11 Nov: cast.json's voices' `parts`, and
// `roleParts` for which part each role is). The controllers' part is shared: its voices play several
// controllers on one flight (the stations change, a voice may come back). The other parts are people
// on board, one voice each, heard as nobody else on the flight.
export const PARTS = Object.freeze(['captain', 'first-officer', 'controller', 'cabin']);
export const SHARED_PARTS = Object.freeze(['controller']);
// The pair who must sound clearly different (Remy, 11 Nov: "Always different"): the first officer
// and the captain. Never the same voice; preferably the other gender, else another accent or a
// clearly different pitch (PITCH_APART semitones or more).
export const PAIR = Object.freeze(['CAPTAIN', 'FO']);
export const PITCH_APART = 3;
// The player's own role: the first officer (Remy, 17 Nov: "it is supposed to be the player"). A voice
// the player picked for it is theirs alone on the flight: nobody else, controllers and other traffic
// included, is cast in it while any other voice is offered (rollCast, voiceFor, trafficVoice). With
// no pick, nothing is reserved and the casting is as before.
export const PLAYER = PAIR[1];

// How well a voice goes beside its partner: 0 the other gender, 1 the same gender but clearly
// different (another accent, or pitches PITCH_APART semitones apart), 2 merely another voice,
// 3 the same voice. Unknown gender counts as the same; an unknown pitch is no difference.
export function pairTier(a, b) {
  if (!a || !b) return 2;
  if (a.id === b.id) return 3;
  if (a.gender && b.gender && a.gender !== b.gender) return 0;
  if (a.accent && b.accent && a.accent !== b.accent) return 1;
  if (a.pitch > 0 && b.pitch > 0 && Math.abs(12 * Math.log2(a.pitch / b.pitch)) >= PITCH_APART) return 1;
  return 2;
}

// casting: { roleParts, voices } from cast.json (the voices with their parts, gender, accent and
// pitch). Without it, every voice can play every role (the order and rules below don't apply).
// With it: each role draws from its part's voices among voiceIds (none left there: any of them); the
// player's picks come first (one outside its part counts as Random, and the first officer never the
// captain's voice), then the captain, the first officer (or the captain, whichever comes second, the
// best pairing tier available), the cabin crew, and last the shared parts' roles (the controllers
// and the ground crew), from the voices nobody on board uses: each a voice no controller has yet
// (the part's own first, then any voice not otherwise used on the flight), then the least used,
// other than the station's just before (roles' order), where there is a choice.
// A random role keeps its previous voice when that voice still fits these rules.
export function rollCast(roles, voiceIds, choices = {}, rand = Math.random, previous = {}, casting = null) {
  if (casting) return rollCastByParts(roles, voiceIds, choices, rand, previous, casting);
  const cast = {};
  for (const role of roles) if (voiceIds.includes(choices[role])) cast[role] = choices[role];
  const used = new Set(Object.values(cast));
  for (const role of roles) {
    if (cast[role]) continue;
    const keep = previous[role];
    if (voiceIds.includes(keep) && !used.has(keep)) { cast[role] = keep; used.add(keep); continue; }
    const free = voiceIds.filter((v) => !used.has(v));
    const pool = free.length ? free : voiceIds;
    cast[role] = pool[Math.floor(rand() * pool.length)];
    used.add(cast[role]);
  }
  return cast;
}

// The casting's helpers over the voices offered (voiceIds).
function castingTools(roles, voiceIds, { roleParts = {}, voices = [] }) {
  const info = new Map(voices.map((v) => [v.id, v]));
  const partOf = (role) => roleParts[role] ?? null;
  const shared = (role) => SHARED_PARTS.includes(partOf(role));
  // A voice with no parts listed may play any part.
  const fits = (id, part) => !part || !info.get(id)?.parts || info.get(id).parts.includes(part);
  const poolFor = (role) => {
    const pool = voiceIds.filter((id) => fits(id, partOf(role)));
    return pool.length ? pool : voiceIds;
  };
  const partner = (role) => (PAIR.includes(role) ? PAIR.find((r) => r !== role) : null);
  const tier = (id, other) => pairTier(info.get(id) ?? { id }, info.get(other) ?? { id: other });
  // The people on board first (the pair first of all), in the roles' order within each rank.
  const rank = (role) => (role === PAIR[0] ? 0 : role === PAIR[1] ? 1 : shared(role) ? 3 : 2);
  const order = roles.map((role, i) => ({ role, i })).sort((x, y) => rank(x.role) - rank(y.role) || x.i - y.i).map((x) => x.role);
  return { info, partOf, shared, poolFor, partner, tier, order };
}

// The player's picks that keep the casting's rules, the others dropped (back to Random): a pick
// outside its role's part; a voice already picked for someone on board (the captain, the first
// officer, the cabin crew: one voice, one person; a controller can't take an on-board voice either);
// one of the pair that isn't as clearly different from the other's pick as the part allows (the
// other gender when there is one...). first: the role just picked, kept before the others (the
// latest pick wins); then the roles in the casting's order.
export function fitChoices(roles, voiceIds, choices = {}, casting, first = null) {
  const { shared, poolFor, partner, tier, order } = castingTools(roles, voiceIds, casting);
  const kept = {};
  const people = new Set();
  for (const role of first && roles.includes(first) ? [first, ...order.filter((r) => r !== first)] : order) {
    const id = choices[role];
    if (!poolFor(role).includes(id)) continue;
    if (people.has(id)) continue;
    const other = partner(role) && kept[partner(role)];
    if (other && id === other) continue;
    if (other && tier(id, other) > Math.min(...poolFor(role).filter((v) => !people.has(v) || v === id).map((v) => tier(v, other)))) continue;
    kept[role] = id;
    if (!shared(role)) people.add(id);
  }
  // A controller's pick of a voice someone on board was given above.
  for (const role of Object.keys(kept)) if (shared(role) && people.has(kept[role])) delete kept[role];
  return Object.fromEntries(roles.filter((r) => Object.hasOwn(kept, r)).map((r) => [r, kept[r]]));
}

// The player's pick for one role (value: a voice id, or RANDOM to clear it), kept within the
// casting's rules with this pick winning. The crew panel on the briefing and "Your voice" on the
// start page both pick through it, into the one saved choice (cockpit.crew-voices), so the two never
// disagree. The result is what rollCast casts: fitChoices keeps it as it is with no role first (an
// earlier pick that would make it drop this one at the next roll goes back to Random). The choices
// given are not changed.
export function pickChoice(roles, voiceIds, choices, casting, role, value) {
  const next = { ...choices };
  if (value === RANDOM) delete next[role]; else next[role] = value;
  let kept = fitChoices(roles, voiceIds, next, casting, role);
  if (!Object.hasOwn(kept, role)) return fitChoices(roles, voiceIds, kept, casting);
  const { order } = castingTools(roles, voiceIds, casting);
  for (const other of order) {
    const stable = fitChoices(roles, voiceIds, kept, casting);
    if (stable[role] === kept[role]) return stable;
    if (other !== role) delete kept[other];
  }
  return fitChoices(roles, voiceIds, kept, casting);
}

// The voice the player picked for their own role (PLAYER) that rollCast honours, or null (Random).
export function reservedVoice(roles, voiceIds, choices, casting) {
  if (!casting || !roles.includes(PLAYER)) return null;
  return fitChoices(roles, voiceIds, choices, casting)[PLAYER] ?? null;
}

// Without the reserved voice, when there is any other: first those of candidates, then the others
// offered (fallbacks: the first that has any; the last resort, every voice but the reserved one).
// With nothing reserved, candidates as they are.
function avoiding(reserved, candidates, voiceIds, ...fallbacks) {
  if (!reserved || !candidates.includes(reserved)) return candidates;
  const others = candidates.filter((id) => id !== reserved);
  if (others.length) return others;
  for (const list of [...fallbacks, voiceIds]) {
    const left = list.filter((id) => id !== reserved);
    if (left.length) return left;
  }
  return candidates; // the reserved voice is the only one offered
}

function rollCastByParts(roles, voiceIds, choices, rand, previous, casting) {
  const { info, shared, poolFor, partner, order } = castingTools(roles, voiceIds, casting);
  const pickFrom = (list) => list[Math.floor(rand() * list.length)];
  const cast = { ...fitChoices(roles, voiceIds, choices, casting) };
  const reserved = cast[PLAYER] ?? null;
  const onBoard = () => new Set(roles.filter((r) => !shared(r) && cast[r]).map((r) => cast[r]));
  const uses = {};
  for (const role of roles) if (shared(role) && cast[role]) uses[cast[role]] = (uses[cast[role]] ?? 0) + 1;

  for (const role of order) {
    if (cast[role]) continue;
    const pool = poolFor(role);
    const keep = previous[role];
    if (!shared(role)) {
      const taken = new Set(Object.values(cast));
      const free = pool.filter((id) => !taken.has(id));
      const busy = onBoard();
      let candidates = free.length ? free : pool.filter((id) => !busy.has(id));
      if (!candidates.length) candidates = pool;
      // The player's picked voice is theirs: another voice nobody uses, else one nobody on board uses.
      candidates = avoiding(reserved, candidates, voiceIds, voiceIds.filter((id) => !taken.has(id)), voiceIds.filter((id) => !busy.has(id)));
      const other = partner(role) && cast[partner(role)] ? info.get(cast[partner(role)]) ?? { id: cast[partner(role)] } : null;
      if (other) {
        const tier = (id) => pairTier(info.get(id) ?? { id }, other);
        // Never the partner's own voice: if the part has no other, any other voice.
        if (candidates.every((id) => tier(id) === 3)) candidates = voiceIds.filter((id) => tier(id) < 3);
        if (!candidates.length) candidates = [other.id];
        const best = Math.min(...candidates.map(tier));
        candidates = candidates.filter((id) => tier(id) === best);
      }
      cast[role] = candidates.includes(keep) ? keep : pickFrom(candidates);
      continue;
    }
    // A controller (or the ground crew): not a voice of anyone on board, if the part has others. The
    // part's own voices first, a new one for each station while there is one; then (Remy, 11 Nov: "You
    // can allow more, if needed") a voice nobody else uses on this flight (a captain or first officer
    // not flying today); only then the least used.
    const busy = onBoard();
    const theirs = pool.filter((id) => !busy.has(id));
    const spare = voiceIds.filter((id) => !busy.has(id) && !theirs.includes(id));
    let candidates = theirs.length ? theirs : pool;
    const fresh = candidates.filter((id) => !uses[id]);
    const freshSpare = spare.filter((id) => !uses[id]);
    if (fresh.length) candidates = fresh;
    else if (freshSpare.length) candidates = freshSpare;
    else {
      candidates = [...candidates, ...spare.filter((id) => uses[id])];
      const least = Math.min(...candidates.map((id) => uses[id]));
      candidates = candidates.filter((id) => uses[id] === least);
    }
    // The player's picked voice is theirs: another voice, nobody on board's first, the least used.
    candidates = avoiding(reserved, candidates, voiceIds, voiceIds.filter((id) => !busy.has(id)));
    const before = roles.slice(0, roles.indexOf(role)).reverse().find((r) => shared(r) && cast[r]);
    if (before && candidates.length > 1) candidates = candidates.filter((id) => id !== cast[before]);
    cast[role] = candidates.includes(keep) ? keep : pickFrom(candidates);
    uses[cast[role]] = (uses[cast[role]] ?? 0) + 1;
  }
  return Object.fromEntries(roles.map((role) => [role, cast[role]]));
}

// The voices of a role's own part only (no fallback to the others): "Your voice" on the start page
// offers these; none left (the player dropped them all), none offered.
export function ownPartVoices(role, voices, casting) {
  const part = casting?.roleParts?.[role];
  if (!part) return [];
  const info = new Map((casting.voices ?? []).map((v) => [v.id, v]));
  return voices.filter((v) => info.get(v.id)?.parts?.includes(part));
}

// The voices the crew picker offers for a role: those of its part (casting as for rollCast), or all
// of them if the part has none (or there is no casting).
export function partVoices(role, voices, casting = null) {
  const part = casting?.roleParts?.[role];
  if (!part) return voices;
  const info = new Map((casting.voices ?? []).map((v) => [v.id, v]));
  const mine = voices.filter((v) => { const parts = info.get(v.id)?.parts; return !parts || parts.includes(part); });
  return mine.length ? mine : voices;
}

// What is wrong with cast.json's roles casting, as sentences; empty if nothing: every role has a
// known part, every offered voice's parts are known ones, and every part has an offered voice.
export function castingProblems(castFile) {
  const problems = [];
  const roleParts = castFile?.roleParts ?? {};
  const offered = (castFile?.voices ?? []).filter((v) => !v.retired);
  for (const role of castFile?.roles ?? []) {
    if (!Object.hasOwn(roleParts, role)) problems.push(`cast.json: roleParts: role ${role} has no part`);
    else if (!PARTS.includes(roleParts[role])) problems.push(`cast.json: roleParts: ${role}: ${roleParts[role]} is not one of ${PARTS.join(', ')}`);
  }
  for (const role of Object.keys(roleParts)) if (!(castFile?.roles ?? []).includes(role)) problems.push(`cast.json: roleParts: ${role} is not one of the roles`);
  for (const v of offered) {
    for (const p of v.parts ?? []) if (!PARTS.includes(p)) problems.push(`cast.json: ${v.id}: part ${p} is not one of ${PARTS.join(', ')}`);
    if (v.gender !== undefined && !['man', 'woman'].includes(v.gender)) problems.push(`cast.json: ${v.id}: gender ${v.gender} is not man or woman`);
  }
  for (const part of new Set(Object.values(roleParts))) {
    if (!offered.some((v) => !v.parts || v.parts.includes(part))) problems.push(`cast.json: no offered voice plays the ${part} part`);
  }
  return problems;
}

// Speakers without a role of their own borrow one's voice: borrowed is { [speaker]: role }, from the
// speakers table (borrowedVoices in src/speakers.js; scene1/speakers.json's `voice`). Passenger
// announcements use the voice of the crew member behind them, and so does the cabin crew member
// visiting the cockpit; the second cabin crew member's announcements use the second cabin crew
// role. Other traffic on the frequency uses any voice not in the crew.

// A line that role really says in the scene, to audition a voice in its role: its own line, or
// failing that one it says with a borrowed voice (the second cabin crew member only makes announcements).
export function sampleLine(lines, role, borrowed = {}) {
  return (lines.find((l) => l.speaker === role) ?? lines.find((l) => Object.hasOwn(borrowed, l.speaker) && borrowed[l.speaker] === role))?.text ?? null;
}

// The voices other traffic may use: those not in the crew (or, if the crew uses them all, any but
// the player's reserved voice, if there is another).
function trafficPool(crew, voiceIds, reserved = null) {
  const busy = new Set(Object.values(crew));
  const free = voiceIds.filter((v) => !busy.has(v));
  return free.length ? free : avoiding(reserved, voiceIds, voiceIds);
}

// fixed: speakers that always use one voice, not cast and not in the crew picker (cast.json's
// fixedVoices: the aircraft's automatic callouts). made: the voices whose clips exist, offered or
// not: a fixed voice plays even if it was rated bad or retired from the crew, until cast.json names
// another. If it was not made, the first voice outside the crew stands in, the same one every time.
// borrowed: the speakers that use a crew role's voice (see above). reserved: the player's picked
// voice (reservedVoice), never other traffic's or a stand-in's while there is another; null: none.
export function voiceFor(speaker, crew, voiceIds, rand = Math.random, fixed = {}, made = voiceIds, borrowed = {}, reserved = null) {
  if (speaker in fixed) return made.includes(fixed[speaker]) ? fixed[speaker] : trafficPool(crew, voiceIds, reserved)[0];
  if (Object.hasOwn(borrowed, speaker)) return crew[borrowed[speaker]];
  if (speaker === 'TRAFFIC') {
    const pool = trafficPool(crew, voiceIds, reserved);
    return pool[Math.floor(rand() * pool.length)];
  }
  return crew[speaker];
}

// The other aircraft a traffic line is about, e.g. "meridian one eight", or null. A callsign is a
// phrase of its own: a name followed by spoken digits ("Bluefin six two four"). Pilots put it last
// in a readback ("Squawk seven three one two, Pinecrest three one"), so the last such phrase wins.
const DIGIT = '(?:zero|one|two|three|four|five|six|seven|eight|nine|niner)';
const CALLSIGN = new RegExp(`^[A-Z][a-z]+(?:\\s+${DIGIT})+$`);
export function trafficCallsign(text) {
  const phrases = String(text).split(/[,.?!;]/).map((p) => p.trim().replace(/\s+/g, ' '));
  const found = phrases.filter((p) => CALLSIGN.test(p)).at(-1);
  return found ? found.toLowerCase() : null;
}

// One voice per other aircraft: the same pilot sounds the same on the call and the readback.
// The callsign is hashed to one of the voices not in the crew; a line without a callsign gets
// a random one.
export function trafficVoice(text, crew, voiceIds, rand = Math.random, reserved = null) {
  const callsign = trafficCallsign(text);
  if (!callsign) return voiceFor('TRAFFIC', crew, voiceIds, rand, {}, voiceIds, {}, reserved);
  const pool = trafficPool(crew, voiceIds, reserved);
  let hash = 2166136261; // FNV-1a: a small, even spread of names over the voices
  for (const ch of callsign) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return pool[hash % pool.length];
}

// Voice ratings: the player keeps (good) or drops (bad) a voice as they hear it.
// { "<voiceId>": "good" | "bad" }. Anything else in the file is ignored.
export const RATINGS = ['good', 'bad'];
export const VOICE_ID = /^[a-z0-9-]{1,40}$/;
export function cleanRatings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, rating] of Object.entries(raw)) if (VOICE_ID.test(id) && RATINGS.includes(rating)) out[id] = rating;
  return out;
}

// Retired voices: in cast.json for the record ("retired": when and why), but no longer offered or
// made. A fixed voice (fixedVoices) still plays for its speaker, retired or not.
export function retiredVoices(castFile) {
  return castFile.voices.filter((v) => v.retired).map((v) => v.id);
}

// The voices whose clips make-voices makes: every voice not retired, and the fixed ones.
export function voicesToMake(castFile) {
  const fixed = new Set(Object.values(castFile.fixedVoices ?? {}));
  return castFile.voices.filter((v) => !v.retired || fixed.has(v.id));
}

// The voices still offered (to Random, the pickers and other traffic): all but the dropped and
// the retired ones.
export function keptVoices(voices, ratings = {}, retired = []) {
  return voices.filter((v) => ratings[v.id] !== 'bad' && !retired.includes(v.id));
}

// The player's picks without the voices they have since dropped, or that were retired (a pick
// saved on this computer before): those roles go back to Random.
export function keptChoices(choices, ratings = {}, retired = []) {
  return Object.fromEntries(Object.entries(choices).filter(([, id]) => ratings[id] !== 'bad' && !retired.includes(id)));
}

// Roles renamed from places to general roles (step 11b of docs/archive/2026-11-08-foundations-audit.md), so
// any route uses the same procedures and crew picker: { old id: new id }. The on-screen names come
// from the flight (scene1/speakers.json), so Nice–Orly still shows "Marseille Control", "Orly Tower"...
export const RENAMED_ROLES = Object.freeze({
  GROUND: 'DEPGROUND', TOWER: 'DEPTOWER', MARSEILLE: 'CENTRE', PARIS: 'CENTRE2', ORLYTOWER: 'ARRTOWER', ORLYGROUND: 'ARRGROUND',
});

// The player's saved picks ({ role: voice }, remembered on this computer) with the old role ids
// carried over to the new ones, so a pick made before the rename survives. A pick already saved
// under the new id wins over the old one. Anything that isn't a { role: voice } object gives {}.
export function renamedChoices(choices, renamed = RENAMED_ROLES) {
  if (!choices || typeof choices !== 'object' || Array.isArray(choices)) return {};
  const out = {};
  for (const [role, voice] of Object.entries(choices)) if (!Object.hasOwn(renamed, role)) out[role] = voice;
  for (const [role, voice] of Object.entries(choices)) {
    if (Object.hasOwn(renamed, role) && !Object.hasOwn(out, renamed[role])) out[renamed[role]] = voice;
  }
  return out;
}

// Every voice as loud as the others (Remy, 11 Nov: the captain sounded louder than the first
// officer, "so it makes me feel like we are the captain"). Piper's voices all peak near full scale
// but differ in loudness by up to 6 dB; make-voices measures each voice's loudness (integrated LUFS
// over a sample of its lines, scene1/generated/voices/index.json) and the game plays each clip at
// the gain that brings its voice to VOICE_LOUDNESS (about the middle of the voices, so the voices
// as a whole stay as loud as before): at most 3 dB up (a quiet voice's peaks then meet the limiter
// only lightly), 6 dB down. Unmeasured: as made.
export const VOICE_LOUDNESS = -17.5;
export function voiceLevel(lufs, target = VOICE_LOUDNESS) {
  if (!Number.isFinite(lufs)) return 1;
  const db = Math.min(3, Math.max(-6, target - lufs));
  return 10 ** (db / 20);
}
