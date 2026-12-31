// The cabin and captain announcements (scene1/announcements.txt): sets by id, each with a few
// variants, each variant a few lines, each line with one or more alternative sentences.
//   ANNOUNCEMENT <id> <variant>
//   SPEAKER: sentence | alternative sentence
//   END
// {name} values come from flight.json ({^name}: with a capital first letter). The screenplay's ANNOUNCE <id> plays one set, in the
// background, on its own channel: one variant per flight, one alternative per line.

// CABINPA: the purser on the cabin PA. CABINPA2: a second member of the cabin crew.
// CAPTAINPA: the captain on the PA, from the flight deck.
export const ANNOUNCE_SPEAKERS = ['CABINPA', 'CABINPA2', 'CAPTAINPA'];
// The cabin crew's own PA speakers: their announcements open with the PA chime (the captain's don't).
export const CABIN_PA_SPEAKERS = ['CABINPA', 'CABINPA2'];

// {name}, or {^name} for the value with a capital first letter, at the start of a sentence
// ("{^cabinHello}, ladies and gentlemen"), as in the screenplay (src/screenplay.js SLOT).
function fill(text, vars, lineNo) {
  return text.replace(/\{(\^?)([\w.]+)\}/g, (_, cap, name) => {
    const value = name.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && k in o ? o[k] : undefined), vars);
    if (value === undefined) throw new Error(`Announcements line ${lineNo}: unknown variable {${cap}${name}}`);
    const s = String(value);
    return cap ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  });
}

// { [id]: [{ variant, lines: [{ speaker, alternatives: [text, ...] }] }] }, variants in file order.
export function parseAnnouncements(text, vars = {}) {
  const sets = {};
  let open = null;
  let openAt = 0;
  text.split('\n').forEach((raw, i) => {
    const lineNo = i + 1;
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    if (!open) {
      const m = line.match(/^ANNOUNCEMENT\s+([a-z0-9-]+)\s+(\S+)$/);
      if (!m) throw new Error(`Announcements line ${lineNo}: expected "ANNOUNCEMENT <id> <variant>", got "${line}"`);
      const [, id, variant] = m;
      sets[id] ??= [];
      if (sets[id].some((v) => v.variant === variant)) throw new Error(`Announcements line ${lineNo}: ${id} ${variant} is there twice`);
      open = { variant, lines: [] };
      openAt = lineNo;
      sets[id].push(open);
      return;
    }
    if (line === 'END') {
      if (!open.lines.length) throw new Error(`Announcements line ${lineNo}: an announcement with no lines`);
      open = null;
      return;
    }
    const m = line.match(/^([A-Z0-9]+):\s*(.+)$/);
    if (!m) throw new Error(`Announcements line ${lineNo}: expected "SPEAKER: sentence", got "${line}"`);
    const [, speaker, rest] = m;
    if (!ANNOUNCE_SPEAKERS.includes(speaker)) throw new Error(`Announcements line ${lineNo}: unknown speaker ${speaker}`);
    const alternatives = fill(rest, vars, lineNo).split('|').map((s) => s.trim()).filter(Boolean);
    open.lines.push({ speaker, alternatives });
  });
  if (open) throw new Error(`Announcements line ${openAt}: missing END`);
  leaveOut(sets, vars?.announcementsLeftOut);
  return sets;
}

// A flight may leave some variants out (flight.json "announcementsLeftOut": ["landing 3"], each "<id> <variant>"):
// Nice–Innsbruck's "about ten minutes from landing", said twenty minutes out (Remy's pick of 11 Dec 2026; the line says
// "twenty" since 25 Dec 2026, and Innsbruck still leaves it out). Each must
// name a variant that is there, and leave its set at least one. A flight without the word keeps every variant.
function leaveOut(sets, names) {
  if (names === undefined) return;
  const form = '"<id> <variant>", like "landing 3"';
  if (!Array.isArray(names) || names.some((n) => typeof n !== 'string')) throw new Error(`flight.json announcementsLeftOut should be a list of ${form}`);
  for (const name of names) {
    const [id, variant, ...more] = name.trim().split(/\s+/);
    const at = more.length ? -1 : (sets[id] ?? []).findIndex((v) => v.variant === variant);
    if (at < 0) throw new Error(`flight.json announcementsLeftOut: "${name}" is not an announcement (${form})`);
    sets[id].splice(at, 1);
    if (!sets[id].length) throw new Error(`flight.json announcementsLeftOut: every ${id} is left out; keep one`);
  }
}

// Every (speaker, text) an announcement can say: what make-voices turns into clips.
export function announcementLines(sets) {
  const found = new Map();
  for (const variants of Object.values(sets)) {
    for (const { lines } of variants) {
      for (const { speaker, alternatives } of lines) for (const text of alternatives) found.set(`${speaker}|${text}`, { speaker, text });
    }
  }
  return [...found.values()];
}

// One variant for this flight, at random, but not the one heard last time when there's another.
export function pickVariant(variants, last = null, rand = Math.random) {
  const fresh = variants.filter((v) => v.variant !== last);
  const pool = fresh.length ? fresh : variants;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

// The pause before each line, in seconds: the handset picked up before the first, a breath
// between sentences, a little longer when the handset changes hands.
export const GAPS = { first: [0.8, 2.5], same: [0.45, 1.1], change: [1.2, 2.2] };
const gapRange = (previous, speaker) => (previous === null ? GAPS.first : previous === speaker ? GAPS.same : GAPS.change);
export function lineGap(previous, speaker, rand = Math.random) {
  const [lo, hi] = gapRange(previous, speaker);
  return lo + rand() * (hi - lo);
}

// How long a variant takes to say, in seconds, roughly: the words at the generated clips' pace
// (about 0.066 s a character, measured on 441 clips; docs/archive/2026-11-09-cut-list.md), the middle
// of each line's pause, and the PA chime with the breath after it when the cabin crew open it.
export const SECONDS_PER_CHARACTER = 0.066;
export const PA_CHIME_SECONDS = 3.5;
export function announcementSeconds(variant) {
  let previous = null;
  let total = CABIN_PA_SPEAKERS.includes(variant.lines[0]?.speaker) ? PA_CHIME_SECONDS : 0;
  for (const { speaker, alternatives } of variant.lines) {
    const [lo, hi] = gapRange(previous, speaker);
    const characters = alternatives.reduce((n, text) => n + text.length, 0) / alternatives.length;
    total += (lo + hi) / 2 + characters * SECONDS_PER_CHARACTER;
    previous = speaker;
  }
  return total;
}

// At ×4 the flight runs four times faster while the announcements play in real time: the cabin
// crew keep it short, the shortest variant (of those within a second of it, not the one heard last
// time when there's another). At ×1 and ×2, pickVariant as always.
const SHORT_TIE = 1;
export function chooseVariant(variants, last = null, rate = 1, rand = Math.random) {
  if (rate < 4) return pickVariant(variants, last, rand);
  const shortest = Math.min(...variants.map(announcementSeconds));
  const short = variants.filter((v) => announcementSeconds(v) <= shortest + SHORT_TIE);
  return short.find((v) => v.variant !== last) ?? short[0];
}

// What is said this time: one alternative per line, and the pause before it.
// [{ speaker, text, gap }]
export function performAnnouncement(variant, rand = Math.random) {
  let previous = null;
  return variant.lines.map(({ speaker, alternatives }) => {
    const text = alternatives[Math.min(alternatives.length - 1, Math.floor(rand() * alternatives.length))];
    const gap = lineGap(previous, speaker, rand);
    previous = speaker;
    return { speaker, text, gap };
  });
}

// The captain makes his PA only while nobody in the cockpit is speaking: he waits up to this
// long for a quiet moment, then leaves that line out (he can't talk to the cabin and to you at once).
export const CAPTAIN_WAIT = 8;
const CAPTAIN_POLL = 0.25;

// Plays an announcement's lines in order, [{ speaker, text, gap }], on its own channel: nothing
// here ever goes through the cockpit's speech queue, so it never delays the flight's own lines.
// io: wait(seconds) on the audio clock; speechIdle() true while the cockpit is quiet; play(line)
// resolves when the line is over; chime(), optional, the PA chime, resolving once it has rung (and
// the breath after it): before the first line, when the cabin crew open the announcement. Stops as
// soon as `signal` aborts (a skip, the next announcement).
export async function runAnnouncement(lines, { wait, speechIdle, play, chime }, signal) {
  for (const [i, line] of lines.entries()) {
    await wait(line.gap ?? 0.6);
    if (signal.aborted) return;
    if (i === 0 && chime && CABIN_PA_SPEAKERS.includes(line.speaker)) {
      await chime();
      if (signal.aborted) return;
    }
    if (line.speaker === 'CAPTAINPA') {
      let waited = 0;
      while (!speechIdle() && waited < CAPTAIN_WAIT) {
        await wait(CAPTAIN_POLL);
        if (signal.aborted) return;
        waited += CAPTAIN_POLL;
      }
      if (!speechIdle()) continue; // still talking to you: that line goes unsaid
    }
    await play(line);
    if (signal.aborted) return;
  }
}

// The PA channel, one announcement at a time. A new one waits for the one still playing to end,
// at most ANNOUNCE_WAIT seconds (real time: the audio clock), and only then fades it out; a newer
// one still replaces one waiting its turn. stop(fade) (a skip, a chapter jump) fades the one
// playing and cancels the one waiting, so nothing starts after it.
// The captain's own announcement (every line CAPTAINPA) arriving while the cabin crew's plays
// doesn't wait or cut it: he speaks at once, and theirs carries on behind him, ducked, coming back up
// when he is done (Remy, 11 Nov: "seats for take-off" had cut the safety demonstration off).
// wait(seconds, signal): on the audio clock, cut short by signal. start(lines, signal): starts one
// announcement, returns { done (resolves when it is over or stopped), fade(seconds), duck(on) }.
// onReplaced(lines), optional: one waiting its turn was replaced by a newer one, unheard.
// playing() and waiting(): whether one is playing (on top or behind), whether one is waiting its turn.
export const ANNOUNCE_WAIT = 12;
const TURN_POLL = 0.25;
export function createPaChannel({ wait, start, onReplaced }) {
  let playing = null; // { controller, fade, duck, cabin }: the one heard on top
  let behind = null; // the cabin crew's, carrying on ducked under the captain's
  let waiting = null; // the AbortController of the one waiting its turn
  let waitingLines = null; // and its lines
  function cut(fade) {
    for (const one of [playing, behind]) {
      if (!one) continue;
      one.fade(fade);
      one.controller.abort();
    }
    playing = null;
    behind = null;
  }
  function stop(fade = 1.2) {
    waiting?.abort();
    waiting = null;
    waitingLines = null;
    cut(fade);
  }
  function begin(lines) {
    const controller = new AbortController();
    const { done, fade, duck } = start(lines, controller.signal);
    // cabin: the cabin crew's alone (no captain line of its own), so nobody ends up talking over himself.
    const one = { controller, fade, duck: duck ?? (() => {}), cabin: lines.every((l) => CABIN_PA_SPEAKERS.includes(l.speaker)), over: false };
    one.done = done.then(() => { one.over = true; }); // over, before anyone waiting on it hears so
    return one;
  }
  // Only the captain alone (every line his: seats for take-off) goes over the cabin crew's; one with
  // cabin lines of its own would have the crew talk over themselves, so it waits its turn as before.
  const overCabin = (lines) => lines.length > 0 && lines.every((l) => l.speaker === 'CAPTAINPA') && Boolean(playing?.cabin) && !behind;
  async function overlay(lines) {
    const under = playing;
    behind = under;
    under.duck(true);
    under.done.then(() => { if (behind === under) behind = null; }); // it ends while he speaks
    const me = begin(lines);
    playing = me;
    await me.done;
    if (playing === me) {
      playing = null;
      if (behind === under && !under.over && !under.controller.signal.aborted) { behind = null; under.duck(false); playing = under; }
    }
  }
  async function announce(lines) {
    if (waiting) {
      waiting.abort();
      onReplaced?.(waitingLines);
      waiting = null;
      waitingLines = null;
    }
    // The captain over the cabin crew: theirs goes behind, ducked, and his starts now.
    if (overCabin(lines)) { await overlay(lines); return; }
    waitingLines = lines;
    const turn = new AbortController();
    waiting = turn;
    // (A captain's waiting behind another captain's may still go over the cabin crew's once that
    // comes back up.)
    for (let waited = 0; playing && !overCabin(lines) && waited < ANNOUNCE_WAIT; waited += TURN_POLL) {
      await wait(TURN_POLL, turn.signal);
      if (turn.signal.aborted) return;
    }
    if (turn.signal.aborted) return;
    waiting = null;
    waitingLines = null;
    if (overCabin(lines)) { await overlay(lines); return; }
    cut(1.2);
    const me = begin(lines);
    playing = me;
    await me.done;
    if (playing === me) playing = null;
  }
  return { announce, stop, playing: () => playing !== null || behind !== null, waiting: () => waiting !== null };
}
