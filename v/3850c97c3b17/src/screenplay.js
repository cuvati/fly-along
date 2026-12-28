// The screenplay's speakers are those of the speakers table (scene1/speakers.json, src/speakers.js),
// handed in as opts.speakers: a line by anyone else is an error. The parsed scene passes the table
// on (scene.speakers), so the runner knows each speaker's kind (an atc speaker answers a radio call
// after a moment, src/runner.js).
// The chapters' phases come from the flight (vars.phases, flight.json's `phases` map, src/phases.js):
// each chapter, and its CHAPTER step, carries its phase (null if the flight gives none).
// Each chapter's start (chapter.preset, what a chapter jump or a skip applies, applyPreset in
// src/systems.js) comes from the flight's chapter starts (opts.jumps: the file flight.json's `jumps`
// names, src/airports.js loadFlight; its `starts` keyed by phase, made by tools/make-jumps.mjs).
// A start's value that is a word is read like a PRESET value: {slots} filled from the flight, then a
// number or true/false if it is one. A screenplay may still give a chapter's start itself on a
// PRESET line (the 2026-11-08 screenplay frozen for the refactor's identity tests does), but not both.
import { isSpeaker, toOtherTraffic } from './speakers.js';

export function parseValue(raw) {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
}

// A flight value by name; a dotted name reaches inside (arrival.towerFreq). undefined if missing.
function lookup(vars, name) {
  return name.split('.').reduce((o, k) => (o !== null && typeof o === 'object' && k in o ? o[k] : undefined), vars);
}

// A {slot}: {name}, or {^name} for the value with its first letter capitalised, at the start of a
// sentence ("{^arrival.vector.turn} heading" is "Left heading"). SLOT finds them (the data checker too).
export const SLOT = /\{(\^?)([\w.]+)\}/g;

// at: where the text is, for the error (a screenplay line by default).
function fill(text, vars, lineNo, at = `Line ${lineNo}`) {
  return text.replace(SLOT, (_, cap, name) => {
    const value = lookup(vars, name);
    if (value === undefined) throw new Error(`${at}: unknown variable {${cap}${name}}`);
    const s = String(value);
    return cap ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  });
}

// A condition's value: a number or a word as written, or @name, a flight value, which can be offset by
// a number: @cruiseFeet-500 (500 ft below the cruise level), @todToGo+15, @arrival.taxiIn.length-1
// (the last leg of the taxi in). AT_VALUE finds them (the data checker too): the name, then the offset.
export const AT_VALUE = /@([\w.]+)([+-]\d+(?:\.\d+)?)?/g;

export function parseCondition(src, vars, lineNo) {
  const m = src.match(/^([\w.]+)\s*(?:(>=|<=|=)\s*(@[\w.]+(?:[+-]\d+(?:\.\d+)?)?|[\w.-]+))?$/);
  if (!m) throw new Error(`Line ${lineNo}: bad condition "${src}"`);
  const [, key, op, raw] = m;
  if (!op) return { key, op: 'truthy' };
  let value;
  if (raw.startsWith('@')) {
    const [, name, offset] = raw.match(/^@([\w.]+)([+-]\d+(?:\.\d+)?)?$/);
    value = lookup(vars, name);
    if (value === undefined) throw new Error(`Line ${lineNo}: unknown variable @${name}`);
    if (offset !== undefined) {
      if (typeof value !== 'number') throw new Error(`Line ${lineNo}: @${name}${offset}: @${name} is not a number`);
      value += Number(offset);
    }
  } else {
    value = parseValue(raw);
  }
  return { key, op, value };
}

export function testCondition(cond, state) {
  const actual = cond.key.split('.').reduce((o, k) => (o == null ? undefined : o[k]), state);
  if (cond.op === 'truthy') return Boolean(actual);
  if (cond.op === '>=') return actual >= cond.value;
  if (cond.op === '<=') return actual <= cond.value;
  return String(actual) === String(cond.value);
}

// --- WHEN: lines only some flights say -------------------------------------------------------
// A shared line (a procedure, a life pool, a checklist) that should be said one way on some flights
// and another way, or not at all, on others, chosen by the flight's own values (flight.json and the
// airline: the names a {slot} takes), so no chapter is copied:
//   WHEN arrival.transitionLevelFeet>10000 CAPTAIN: ...      one line, said only when it holds
//   WHEN arrival.pressureUnit=inHg                           a block of lines, said only when it holds,
//   ...                                                      up to END WHEN (blocks don't nest)
//   END WHEN
//   CAPTAIN: Lights on. | WHEN gateLight=dark Dark in here.  one alternative of a spoken line, offered
//                                                            only when it holds (none left: no line)
// A condition is one word: name (the value is there and not empty, 0 or false), name=value,
// name!=value, name>=n, name<=n, name>n or name<n. A name the flight doesn't have is simply not
// there: name=value doesn't hold, name!=value does. So a flight without the value says what it said
// before, and a new value in one flight.json changes that flight only.
// applyWhen gives the text with each line that isn't said blanked (WHEN and END WHEN lines too) and
// the WHEN words taken off the others, so every line keeps its number (the parser's errors, the
// files' mapping, the golden flights). A text without WHEN comes back as it is. parseScreenplay runs
// it first; the data checker too, collecting the mistakes in problems instead of throwing.
const WHEN_CONDITION = /^([\w.]+)(?:(!=|>=|<=|=|>|<)([^\s=<>!]+))?$/;
const WHEN_LINE = /^WHEN(?:\s+(\S+))?(?:\s+(.*))?$/; // a line, or one alternative
const COMPARE = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b };

// A WHEN's condition, { key, op, value }, or null (reported).
export function parseWhen(src, lineNo, report = (m) => { throw new Error(m); }) {
  const m = WHEN_CONDITION.exec(src ?? '');
  if (!m) { report(`Line ${lineNo}: WHEN ${src ?? ''}: a condition is one word, like arrival.pressureUnit=inHg or arrival.transitionLevelFeet>10000`); return null; }
  const [, key, op, raw] = m;
  if (!op) return { key, op: 'truthy' };
  // = and != keep the words as written (runway 06 is not 6); a comparison takes a number.
  const value = COMPARE[op] ? parseValue(raw) : raw;
  if (COMPARE[op] && typeof value !== 'number') { report(`Line ${lineNo}: WHEN ${src}: ${op} compares with a number`); return null; }
  return { key, op, value };
}

// Whether a WHEN's condition holds for this flight. A name the flight lacks is not there (above);
// a comparison with a value that is there but isn't a number is reported, and doesn't hold.
export function whenHolds(cond, vars, lineNo = 0, report = (m) => { throw new Error(m); }) {
  const actual = lookup(vars, cond.key);
  const there = actual !== undefined && actual !== null;
  if (there && typeof actual === 'object') { report(`Line ${lineNo}: WHEN ${cond.key}: is a group of flight values, not one word or number`); return false; }
  if (cond.op === 'truthy') return there && actual !== '' && actual !== false && actual !== 0;
  // Equal: the same words, or, for a value that is a number in flight.json, the same number (1013.0).
  const same = there && (String(actual) === String(cond.value)
    || (typeof actual === 'number' && /^-?\d+(\.\d+)?$/.test(String(cond.value)) && Number(cond.value) === actual));
  if (cond.op === '=') return same;
  if (cond.op === '!=') return !same;
  if (!there) return false;
  if (typeof actual !== 'number') { report(`Line ${lineNo}: WHEN ${cond.key}${cond.op}${cond.value}: ${cond.key} is ${JSON.stringify(actual)}, not a number`); return false; }
  return COMPARE[cond.op](actual, cond.value);
}

// problems: an array to collect the mistakes in (the data checker); without it the first one throws.
export function applyWhen(text, vars = {}, problems = null) {
  if (!/\bWHEN\b/.test(text)) return text;
  const report = (m) => { if (problems) problems.push(m); else throw new Error(m); };
  const holds = (src, lineNo) => {
    const cond = parseWhen(src, lineNo, report);
    return cond ? whenHolds(cond, vars, lineNo, report) : false;
  };
  // One alternative of a spoken line: "CAPTAIN: a | WHEN x b": the line with the alternatives kept.
  const alternatives = (raw, lineNo) => {
    const speech = /^(\s*([A-Z][A-Z0-9]*):\s*)(.+)$/.exec(raw);
    if (!speech || !/(^|\|)\s*WHEN(\s|$)/.test(speech[3])) return raw;
    if (speech[2] === 'RADIO' || speech[2] === 'YOU') { report(`Line ${lineNo}: WHEN on one alternative is for a speaker's line; ${speech[2]} has none (put WHEN before the whole line)`); return raw; }
    const kept = speech[3].split('|').map((s) => s.trim()).filter(Boolean).flatMap((alt) => {
      const w = WHEN_LINE.exec(alt);
      if (!w) return [alt];
      if (!w[1] || !w[2]) { report(`Line ${lineNo}: WHEN on an alternative needs a condition, then the words: | WHEN gateLight=dark Dark in here.`); return []; }
      return holds(w[1], lineNo) ? [w[2]] : [];
    });
    return kept.length ? `${speech[1]}${kept.join(' | ')}` : '';
  };
  let block = null; // an open WHEN block: { at, holds }
  const out = text.split('\n').map((raw, i) => {
    const lineNo = i + 1;
    const line = raw.trim();
    if (line === 'END WHEN') {
      if (!block) report(`Line ${lineNo}: END WHEN without a WHEN`);
      block = null;
      return '';
    }
    const w = WHEN_LINE.exec(line);
    if (block && w?.[1] && w[2] === undefined) report(`Line ${lineNo}: a WHEN block inside another (line ${block.at}): close that one with END WHEN first`);
    if (block && !block.holds) return '';
    if (!line || line.startsWith('#')) return raw;
    if (!w) return alternatives(raw, lineNo);
    if (!w[1]) { report(`Line ${lineNo}: WHEN needs a condition, like WHEN arrival.pressureUnit=inHg`); return ''; }
    const said = holds(w[1], lineNo);
    if (w[2] === undefined) {
      block = { at: lineNo, holds: said };
      return '';
    }
    return said ? alternatives(`${raw.slice(0, raw.indexOf('WHEN'))}${w[2]}`, lineNo) : '';
  });
  if (block) report(`Line ${block.at}: WHEN block is missing END WHEN`);
  return out.join('\n');
}

function splitPair(src, lineNo) {
  const eq = src.indexOf('=');
  if (eq < 1) throw new Error(`Line ${lineNo}: expected key=value, got "${src}"`);
  return [src.slice(0, eq).trim(), src.slice(eq + 1).trim()];
}

// The chapter starts' file, as flight.json names it (jumps.json), for messages.
export const jumpsLabel = (vars) => (typeof vars?.jumps === 'string' && vars.jumps ? vars.jumps : 'jumps.json');

// Traffic settings a life pool can be limited to (LIFEPOOL atc 300 900 normal busy).
export const TRAFFIC_LEVELS = ['calm', 'normal', 'busy'];
// Lines that shape the whole flight: not allowed inside a life entry, which is a small
// scene dropped into a quiet moment.
const SCENE_ONLY = new Set(['CHAPTER', 'PRESET', 'CHECKLIST', 'CHECK', 'CALLOUT', 'WELCOME', 'LIFE', 'LIFEPOOL', 'FINISH']);

// A chapter's start from the flight's chapter starts (one entry of jumps.json's starts), as a PRESET
// line would give it: a word is filled ({slots}) and read as a value; a number or true/false is kept.
// at: where it is, for the errors ("jumps.json: cruise").
export function startValues(entry, vars = {}, at = 'jumps') {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`${at}: should be a group of key: value`);
  const preset = {};
  for (const [key, value] of Object.entries(entry)) {
    preset[key] = typeof value === 'string' ? parseValue(fill(value, vars, 0, `${at} ${key}`)) : value;
  }
  return preset;
}

export function parseScreenplay(text, vars = {}, { speakers = {}, jumps = null } = {}) {
  text = applyWhen(text, vars); // the lines this flight doesn't say, blanked (WHEN, above)
  const steps = [];
  const chapters = [];
  const checklists = {};
  const lifePools = {};
  let open = null; // an open CHECKLIST
  let pool = null; // an open LIFEPOOL
  let target = steps; // where steps go: the screenplay, or the life entry being read
  let pendingCover = null;
  let pendingRemind = null;
  // Where the open CHECKLIST, the open LIFEPOOL, the pending COVER or REMIND and each pool started,
  // so an error found only at the end still names its line (kept apart: the parsed result is unchanged).
  let openAt = 0;
  let poolAt = 0;
  let pendingAt = 0;
  const poolLines = {};
  const marked = new Map(); // a life scene's own marks (STORY, NEEDS): scene (its steps) -> { story, after, needs, line }
  // COVER can also come before CHECK: the captain reads the checklist himself if you're away.
  const WAITING = ['wait', 'radio', 'you', 'check'];
  const push = (step, lineNo) => {
    if ((pendingCover || pendingRemind) && !WAITING.includes(step.type)) {
      throw new Error(`Line ${lineNo}: COVER or REMIND must come right before RADIO, YOU, WAIT or CHECK`);
    }
    if (pendingRemind && step.type === 'check') throw new Error(`Line ${lineNo}: REMIND can't come before CHECK`);
    if (pendingCover) { step.cover = pendingCover; pendingCover = null; }
    if (pendingRemind) { step.remind = pendingRemind; pendingRemind = null; }
    target.push(step);
  };
  // A COVER or REMIND can't reach past the end of a life entry (or into one).
  const nothingPending = (lineNo) => {
    if (pendingCover || pendingRemind) throw new Error(`Line ${lineNo}: COVER or REMIND must come right before RADIO, YOU, WAIT or CHECK`);
  };

  text.split('\n').forEach((raw, i) => {
    const lineNo = i + 1;
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;

    if (pool) {
      if (line === 'END') { nothingPending(lineNo); pool = null; target = steps; return; }
      if (line === '---') { nothingPending(lineNo); target = []; pool.entries.push(target); return; }
      const first = line.split(/\s+/)[0];
      if (SCENE_ONLY.has(first)) throw new Error(`Line ${lineNo}: ${first} can't be used inside a life pool`);
      // STORY alpine-climb 600: the pool's scenes of that story are its parts, in the file's order: whichever of them comes up,
      // the next part not heard yet is played, and each only once in the flight; with a number, no sooner than that many
      // seconds after the part before it.
      // NEEDS groundSeen: the scene waits until the aircraft's condition holds; the pool plays another meanwhile.
      if (first === 'STORY' || first === 'NEEDS') {
        if (target.length) throw new Error(`Line ${lineNo}: ${first} comes at the top of its scene`);
        const [, said, secs] = line.match(first === 'STORY' ? /^STORY\s+([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+(\d+))?$/ : /^NEEDS\s+(\S+)$/) ?? [];
        if (!said) throw new Error(`Line ${lineNo}: ${first === 'STORY' ? 'STORY needs a name, lowercase words joined by dashes, then at most a number of seconds' : 'NEEDS takes one condition, like groundSeen or toGo<=220'}`);
        const own = marked.get(target) ?? {};
        if (own[first.toLowerCase()]) throw new Error(`Line ${lineNo}: a second ${first} in one scene`);
        marked.set(target, { ...own, ...(first === 'STORY' ? { story: said, after: Number(secs ?? 0) } : { needs: parseCondition(said, vars, lineNo) }), line: own.line ?? lineNo });
        return;
      }
    }

    if (open) {
      if (line === 'END') { open = null; return; }
      const [challenge, response] = splitPair(line, lineNo);
      open.items.push({ challenge, response: fill(response, vars, lineNo) });
      return;
    }

    // UNLESS toGo<=7.5 CAPTAIN: ...: a speaker's line left out if, when its turn comes, the condition already
    // holds: a route's word that is late (Nice–Innsbruck's town on the final) is not said, so it never holds
    // back what follows. Its words are a line of the flight's as any other (voiced, checked).
    const unless = line.match(/^UNLESS\s+(\S+)\s+(.+)$/);
    // ANSWER CAPTAIN: a | b: the reply to the line just before, its ways of saying it paired with that line's, one for one:
    // the second question gets the second answer.
    const answer = line.match(/^ANSWER\s+(.+)$/);
    const speech = (unless ? unless[2] : answer ? answer[1] : line).match(/^([A-Z][A-Z0-9]*):\s*(.+)$/); // a speaker id: capitals, then digits too (CENTRE2)
    if (unless && (!speech || ['RADIO', 'YOU'].includes(speech[1]) || !isSpeaker(speakers, speech[1]))) {
      throw new Error(`Line ${lineNo}: UNLESS is for a speaker's line: UNLESS toGo<=7.5 CAPTAIN: ...`);
    }
    if (answer) {
      const asked = target.at(-1);
      const ways = (speech?.[2] ?? '').split('|').filter((w) => w.trim()).length;
      if (!speech || ['RADIO', 'YOU'].includes(speech[1]) || !isSpeaker(speakers, speech[1])) throw new Error(`Line ${lineNo}: ANSWER is for a speaker's line: ANSWER CAPTAIN: ...`);
      if (/(^|\|)\s*WHEN(\s|$)/.test(speech[2])) throw new Error(`Line ${lineNo}: ANSWER can't have a WHEN on one of its ways: they are paired with the line before`);
      if (asked?.type !== 'say' || asked.lines.length !== ways) throw new Error(`Line ${lineNo}: ANSWER needs a speaker's line just before it with as many ways to say it (${asked?.type === 'say' ? asked.lines.length : 'none'} there, ${ways} here)`);
    }
    if (speech) {
      const [, who, rest] = speech;
      const body = fill(rest, vars, lineNo);
      if (who === 'RADIO') {
        // Your call; with | between them, two or more ways to say it, one picked as it comes (texts).
        const texts = body.split('|').map((s) => s.trim()).filter(Boolean);
        push({ type: 'radio', text: texts[0] ?? body, ...(texts.length > 1 ? { texts } : {}), line: lineNo }, lineNo);
      }
      else if (who === 'YOU') push({ type: 'you', text: body, line: lineNo }, lineNo);
      else if (isSpeaker(speakers, who)) {
        const lines = body.split('|').map((s) => s.trim()).filter(Boolean);
        // In a life pool, a controller's variants to another aircraft (src/speakers.js toOtherTraffic):
        // otherTraffic[i] for lines[i], so the runner has them heard with the traffic effect.
        const others = pool ? lines.map((l) => toOtherTraffic(speakers, who, l, vars.callsign)) : [];
        push({ type: 'say', speaker: who, lines, ...(others.some(Boolean) ? { otherTraffic: others } : {}), ...(unless ? { unless: parseCondition(unless[1], vars, lineNo) } : {}), ...(answer ? { answers: true } : {}), line: lineNo }, lineNo);
      }
      else throw new Error(`Line ${lineNo}: unknown speaker ${who}`);
      return;
    }

    const verb = line.split(/\s+/)[0];
    const rest = line.slice(verb.length).trim();
    const words = rest.split(/\s+/);
    switch (verb) {
      case 'CHAPTER': {
        const [id, ...title] = words;
        const phase = vars.phases && Object.hasOwn(vars.phases, id) ? vars.phases[id] : null;
        chapters.push({ id, title: title.join(' '), phase, stepIndex: steps.length, preset: {} });
        steps.push({ type: 'chapter', id, title: title.join(' '), phase, line: lineNo });
        break;
      }
      case 'PRESET': {
        const chapter = chapters.at(-1);
        if (!chapter) throw new Error(`Line ${lineNo}: PRESET before any CHAPTER`);
        for (const pair of words) {
          const [key, value] = splitPair(pair, lineNo);
          chapter.preset[key] = parseValue(fill(value, vars, lineNo));
        }
        break;
      }
      case 'WAIT': {
        const [control, value] = splitPair(rest, lineNo);
        push({ type: 'wait', control, value: parseValue(fill(value, vars, lineNo)), line: lineNo }, lineNo);
        break;
      }
      case 'WAITSYS': {
        // WAITSYS toGo<=470 ontime=cruise,atc,radio: while waiting, a scene of those life pools starts only
        // if it can be over before the condition comes (the runner's estimate), so none holds back what follows.
        const opt = /\s+ontime=([\w-]+(?:,[\w-]+)*)$/.exec(rest);
        const cond = parseCondition(opt ? rest.slice(0, opt.index) : rest, vars, lineNo);
        push({ type: 'waitsys', cond, ...(opt ? { ontime: opt[1].split(',') } : {}), line: lineNo }, lineNo);
        break;
      }
      case 'CHECK':
        push({ type: 'check', id: words[0], line: lineNo }, lineNo);
        break;
      case 'SOUND':
        push({ type: 'sound', name: words[0], line: lineNo }, lineNo);
        break;
      case 'LOOP': {
        const [name, state] = words;
        if (state !== 'on' && state !== 'off') throw new Error(`Line ${lineNo}: LOOP needs on or off`);
        push({ type: 'loop', name, on: state === 'on', line: lineNo }, lineNo);
        break;
      }
      case 'SET': {
        const [key, value] = splitPair(rest, lineNo);
        push({ type: 'set', key, value: parseValue(fill(value, vars, lineNo)), line: lineNo }, lineNo);
        break;
      }
      case 'CALLOUT': {
        // CALLOUT id cond [within=seconds] [until=cond] text. Its moment passes (missed, nothing
        // said) if the condition hasn't come within that long, or once the until condition holds.
        const [id, condSrc, ...said] = words;
        const step = { type: 'callout', id, cond: parseCondition(condSrc, vars, lineNo) };
        while (/^(within|until)=/.test(said[0] ?? '')) {
          const [key, value] = splitPair(said.shift(), lineNo);
          if (key === 'within') {
            step.within = Number(value);
            if (!(step.within > 0)) throw new Error(`Line ${lineNo}: within= needs seconds`);
          } else step.until = parseCondition(value, vars, lineNo);
        }
        push({ ...step, text: said.join(' '), line: lineNo }, lineNo);
        break;
      }
      case 'PAUSE': {
        const seconds = Number(words[0]);
        if (!(seconds > 0)) throw new Error(`Line ${lineNo}: PAUSE needs seconds`);
        push({ type: 'pause', seconds, line: lineNo }, lineNo);
        break;
      }
      case 'CHECKLIST': {
        const [id, ...title] = words;
        open = { id, title: title.join(' '), items: [] };
        checklists[id] = open;
        openAt = lineNo;
        break;
      }
      case 'COVER': {
        const seconds = Number(words[0]);
        if (!(seconds > 0)) throw new Error(`Line ${lineNo}: COVER needs seconds`);
        pendingCover = seconds;
        pendingAt = lineNo;
        break;
      }
      case 'REMIND': {
        const [first, ...text] = words;
        const every = Number(first);
        if (!(every > 0) || !text.length) throw new Error(`Line ${lineNo}: REMIND needs seconds and a line`);
        pendingRemind = { every, text: fill(text.join(' '), vars, lineNo) };
        pendingAt = lineNo;
        break;
      }
      case 'WELCOME':
        push({ type: 'welcome', text: fill(rest, vars, lineNo), line: lineNo }, lineNo);
        break;
      case 'CALLBACK':
        push({ type: 'callback', line: lineNo }, lineNo);
        break;
      case 'ANNOUNCE':
        // ANNOUNCE safety-demo: a set from announcements.txt plays in the background; nothing waits.
        if (words.length !== 1 || !/^[a-z0-9-]+$/.test(words[0])) throw new Error(`Line ${lineNo}: ANNOUNCE needs one announcement id`);
        push({ type: 'announce', id: words[0], line: lineNo }, lineNo);
        break;
      case 'LIFE':
        // LIFE cruise radio atc: those pools play from here on; LIFE off: none.
        if (!rest || (words.includes('off') && words.length > 1)) throw new Error(`Line ${lineNo}: LIFE needs pool names, or off`);
        push({ type: 'life', pools: words[0] === 'off' ? [] : words, line: lineNo }, lineNo);
        break;
      case 'LIFEPOOL': {
        const [id, min, max, ...settings] = words;
        if (!(Number(min) > 0) || !(Number(max) >= Number(min))) throw new Error(`Line ${lineNo}: LIFEPOOL needs an id, min and max seconds`);
        const bad = settings.find((w) => !TRAFFIC_LEVELS.includes(w));
        if (bad) throw new Error(`Line ${lineNo}: LIFEPOOL setting "${bad}" should be calm, normal or busy`);
        nothingPending(lineNo);
        target = [];
        pool = { id, min: Number(min), max: Number(max), settings: settings.length ? settings : null, entries: [target] };
        lifePools[id] = pool;
        poolAt = lineNo;
        poolLines[id] = lineNo;
        break;
      }
      case 'FINISH':
        push({ type: 'finish', text: rest ? fill(rest, vars, lineNo) : null, line: lineNo }, lineNo);
        break;
      case 'STORY':
      case 'NEEDS':
        throw new Error(`Line ${lineNo}: ${verb} is for a scene of a life pool`);
      default:
        throw new Error(`Line ${lineNo}: unknown instruction "${verb}"`);
    }
  });

  if (open) throw new Error(`Line ${openAt}: Checklist ${open.id} is missing END`);
  if (pool) throw new Error(`Line ${poolAt}: Life pool ${pool.id} is missing END`);
  if (pendingCover || pendingRemind) throw new Error(`Line ${pendingAt}: COVER or REMIND at the end of the screenplay`);
  for (const s of steps) {
    if (s.type !== 'life') continue;
    const unknown = s.pools.find((id) => !lifePools[id]);
    if (unknown) throw new Error(`Line ${s.line}: unknown life pool ${unknown}`);
  }
  for (const p of Object.values(lifePools)) {
    p.entries = p.entries.filter((e) => e.length);
    if (p.entries.some((e) => marked.has(e))) p.marks = p.entries.map((e) => marked.get(e) ?? null); // (entry by entry; none: no marks)
    if (!p.entries.length) throw new Error(`Line ${poolLines[p.id]}: Life pool ${p.id} has no entries`);
  }
  for (const s of steps) {
    if (s.type === 'check' && !checklists[s.id]) throw new Error(`Line ${s.line}: unknown checklist ${s.id}`);
  }
  // The chapters' starts from the flight's file, by phase (a chapter without a phase has none there).
  const starts = jumps?.starts;
  if (jumps && (starts === null || typeof starts !== 'object' || Array.isArray(starts))) throw new Error(`${jumpsLabel(vars)}: starts should map each phase to its chapter's start`);
  for (const c of jumps ? chapters : []) {
    if (c.phase === null || !Object.hasOwn(starts, c.phase)) continue;
    if (Object.keys(c.preset).length) throw new Error(`Chapter ${c.id}: a PRESET in the script and a start in ${jumpsLabel(vars)}: keep one`);
    c.preset = startValues(starts[c.phase], vars, `${jumpsLabel(vars)}: ${c.phase}`);
  }
  const sights = jumps ? sightLandings(jumps.sights, steps, chapters, vars) : [];
  const restarts = jumps ? restartLandings(jumps.restarts, steps, chapters, vars) : [];
  // The flight's pace for its life (flight.json's life, for a long cruise: Orly–Keflavík): the
  // runner's lifePace (src/runner.js). A flight without one keeps the pools' own gaps.
  const pace = vars?.life;
  return { steps, chapters, checklists, lifePools, speakers, sights, restarts, ...(pace && typeof pace === 'object' ? { lifePace: { ...pace } } : {}) };
}

// A landing's place, a sight's or a restart point's: { chapter, stepIndex }, a pause or a wait for the aircraft inside
// its chapter, its seconds (the keys given) numbers; else refused.
function landingPlace(entry, where, steps, chapters, seconds) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) throw new Error(`${where}: should be a group of key: value`);
  const chapter = chapters.find((c) => c.id === entry.chapter);
  if (!chapter) throw new Error(`${where}: no chapter ${entry.chapter}`);
  const end = chapters.find((c) => c.stepIndex > chapter.stepIndex)?.stepIndex ?? steps.length;
  const stepIndex = chapter.stepIndex + entry.step;
  if (!Number.isInteger(entry.step) || entry.step < 1 || stepIndex >= end || !['pause', 'waitsys'].includes(steps[stepIndex].type)) {
    throw new Error(`${where}: step ${entry.step} of chapter ${chapter.id} is not a pause or a wait for the aircraft (run node tools/make-jumps.mjs)`);
  }
  for (const key of seconds) {
    if (!(Number.isFinite(entry[key]) && entry[key] >= 0)) throw new Error(`${where}: ${key} should be a number of seconds, 0 or more`);
  }
  return { chapter, stepIndex };
}

// The cruise's restart points (jumps.json's restarts, made by tools/make-jumps.mjs), used only to carry on a flight left
// in the cruise (src/progress.js carryStart), never by a skip: in the order flown, each { chapter, step, elapsed,
// phaseTime, start } as a sight's landing has them, but its start only what it changes of its chapter's own (toGo
// always), and shape, the steps up to it as they were when it was made (stepsShape). Gives [{ chapter, stepIndex, elapsed,
// phaseTime, preset (the whole start), toGo }]; none listed, none.
// One that no longer fits the screenplay (a step added or taken out before it) is left out, never a flight that will not
// load: carrying on then restarts at the one before, or the chapter's start. problems (a list, the flight check's): what
// was wrong with each.
export const RESTART_EVERY = 1200; // seconds of cruise between two at most
export function restartLandings(list, steps, chapters, vars = {}, problems = []) {
  if (list === undefined) return [];
  const at = `${jumpsLabel(vars)}: restarts`;
  if (!Array.isArray(list)) { problems.push(`${at} should be a list`); return []; }
  return list.flatMap((entry, i) => {
    const where = `${at} ${i + 1}`;
    try {
      const { chapter, stepIndex } = landingPlace(entry, where, steps, chapters, ['elapsed', 'phaseTime']);
      if (entry.shape !== stepsShape(steps, chapter.stepIndex, stepIndex)) throw new Error(`${where}: the steps of chapter ${chapter.id} before it have changed since it was made`);
      const own = startValues(entry.start, vars, `${where} start`);
      if (!Number.isFinite(own.toGo)) throw new Error(`${where} start: toGo (the distance to go there) is missing`);
      return [{ chapter: chapter.id, stepIndex, elapsed: entry.elapsed, phaseTime: entry.phaseTime, preset: { ...chapter.preset, ...own }, toGo: own.toGo }];
    } catch (e) { problems.push(e.message); return []; }
  });
}
// The steps of a chapter from its CHAPTER line (from) to step `to` and the one after it, as a few letters: their kinds,
// who speaks, what is waited for, set or paused, in order. The words themselves are left out, so a line said another way
// keeps it, while a step added, taken out, moved or timed otherwise changes it. (The numbers of a wait or a SET too: most
// are the flight's own figures, @todToGo; tests/restart-points.test.mjs flies to every point and sees when those matter.)
const WORDS = new Set(['line', 'lines', 'text', 'texts', 'otherTraffic', 'title']);
export function stepsShape(steps, from, to) {
  const text = JSON.stringify(steps.slice(from, to + 2), (key, value) => (WORDS.has(key) || (key === 'value' && typeof value === 'number') ? undefined : value));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}

// Where a skip ahead lands before each of the flight's sights (its moments worth seeing, flight.json's
// sights; src/skip.js): jumps.json's sights, made by tools/make-jumps.mjs, one per sight in order, each
// { chapter, step (counted from its CHAPTER line), elapsed (flight seconds into that step, a pause
// partly gone), phaseTime (seconds into the chapter's phase, for the windscreen's light), lead (the
// seconds from there to the sight, as the robot flew it), start (the aircraft's state there, as a
// chapter's start), sight (where the sight itself comes: { chapter, step, toGo }) }. Gives [{ chapter,
// stepIndex, elapsed, phaseTime, lead, preset, toGo, sightStep, sightToGo }]; none listed, none. A
// landing that isn't a pause or a wait for the aircraft inside its chapter is refused.
export function sightLandings(list, steps, chapters, vars = {}) {
  if (list === undefined) return [];
  const at = `${jumpsLabel(vars)}: sights`;
  if (!Array.isArray(list)) throw new Error(`${at} should be a list`);
  return list.map((entry, i) => {
    const where = `${at} ${i + 1}`;
    const { chapter, stepIndex } = landingPlace(entry, where, steps, chapters, ['elapsed', 'phaseTime', 'lead']);
    const preset = startValues(entry.start, vars, `${where} start`);
    if (!Number.isFinite(preset.toGo)) throw new Error(`${where} start: toGo (the distance to go there) is missing`);
    // Where the sight itself comes: its chapter, its step there, and the distance to go then.
    const seen = entry.sight;
    const sightChapter = chapters.find((c) => c.id === seen?.chapter);
    if (!sightChapter) throw new Error(`${where}: sight should say where it comes ({ chapter, step, toGo })`);
    const sightStep = sightChapter.stepIndex + seen.step;
    const sightEnd = chapters.find((c) => c.stepIndex > sightChapter.stepIndex)?.stepIndex ?? steps.length;
    if (!Number.isInteger(seen.step) || seen.step < 1 || sightStep >= sightEnd || !Number.isFinite(seen.toGo)) throw new Error(`${where}: sight: step ${seen.step} of chapter ${sightChapter.id} and its toGo don't fit (run node tools/make-jumps.mjs)`);
    if (sightStep < stepIndex) throw new Error(`${where}: the landing comes after its sight (run node tools/make-jumps.mjs)`);
    return { chapter: chapter.id, stepIndex, elapsed: entry.elapsed, phaseTime: entry.phaseTime, lead: entry.lead, preset, toGo: preset.toGo, sightStep, sightToGo: seen.toGo };
  });
}
