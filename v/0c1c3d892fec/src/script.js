// The script: the screenplay a flight plays (the format of src/screenplay.js), kept in smaller files
// so procedures can later be shared between flights. flight.json's `script` lists the files in the
// order they play, paths relative to the flight's folder (scene1/): today the aircraft's procedures,
// one file per chapter (aircraft/a320/procedures/), the cruise life pools all flights share
// (life/cruise.txt) and the aircraft's checklists (aircraft/a320/checklists.txt).
//
// The files are joined as they are, one after the other (a file without a last newline gets one),
// so the parser reads one text, as it read the single screenplay.txt before. The joined text's line
// numbers map back to each file and its own line (where, label), for the parser's errors and the
// data checker's problems.
//
// The route's own moments (step 13): lines only one route says (Nice–Orly's Alps, its "Orly likes
// us low and early") live in that flight's moments file (flight.json's `moments`, e.g. moments.txt),
// not in the shared files. A shared file (a procedure, a life pool) marks where a route may add
// lines with `MOMENT <name>` on a line of its own; the moments file gives them, each in a block
// `MOMENT <name>` ... `END`, written as in the screenplay. Joining puts a moment's lines in place
// of its mark, as they are written; a route without that moment says nothing there, or, if the mark
// has lines `ELSE ...` right under it, those lines (without the ELSE). So for Nice–Orly the joined
// text is the text from before the lines moved, line for line; a line of a moment maps back to the
// moments file and its own line.
import { parseScreenplay } from './screenplay.js';

// A moment's name: lowercase words joined by dashes (cruise-sights).
export const MOMENT_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MOMENT_LINE = /^MOMENT(?:\s+(.*))?$/;
const ELSE_LINE = /^(\s*)ELSE(?:\s|$)/;
// A WHEN line: its condition, then the rest of the line (none: a block opens).
const WHEN_OPEN = /^WHEN\s+\S+(?:\s+(.*))?$/;
const nameProblem = (name) => (!name ? 'MOMENT needs a name' : !MOMENT_NAME.test(name) ? `MOMENT ${name}: a name is lowercase words joined by dashes, like cruise-sights` : null);

// A script path as the page, the tools and the tests all resolve it the same way: relative to the
// flight's folder, written one way only (so "listed twice" can compare the text). Not "/x" (the page
// would fetch it from the server's root), no "\\", and no empty, "." or ".." part ("./x", "a//b", "../x").
export function isScriptPath(file) {
  return typeof file === 'string' && file.trim() === file && file !== '' && !file.includes('\\')
    && file.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

// What is wrong with flight.json's script list, as sentences ("script: ..."); empty if nothing.
export function scriptListProblems(list) {
  if (!Array.isArray(list) || !list.length) return ['script: should list the screenplay\'s files, in the order they play'];
  const problems = [];
  const seen = new Set();
  list.forEach((file, i) => {
    if (typeof file !== 'string' || file.trim() === '') problems.push(`script: entry ${i + 1} is not a file path`);
    else if (!isScriptPath(file)) problems.push(`script: ${file} should be a path inside the flight's folder, like life/cruise.txt (no leading / or ./, no .., \\ or //)`);
    else if (seen.has(file)) problems.push(`script: ${file} is listed twice`);
    else seen.add(file);
  });
  return problems;
}

// What is wrong with flight.json's moments (the route's own moments file; none is fine), as
// sentences ("moments: ..."); empty if nothing.
export function momentsListProblems(moments, script) {
  if (moments === undefined || moments === null) return [];
  if (typeof moments !== 'string' || !isScriptPath(moments)) return [`moments: ${JSON.stringify(moments)} should be a path inside the flight's folder, like moments.txt (no leading / or ./, no .., \\ or //)`];
  if (Array.isArray(script) && script.includes(moments)) return [`moments: ${moments} is listed in script too; the moments file is not played in order, its lines go where the shared files mark them`];
  return [];
}

// The moments file: its blocks MOMENT <name> ... END, by name, each { at (the MOMENT line), lines:
// [{ text, line }] as written }. Outside the blocks only blank lines and # comments.
function readMoments({ file, text }, problems) {
  const moments = new Map();
  let open = null;
  const close = () => {
    if (!open) return;
    if (moments.has(open.name)) problems.push(`${file} line ${open.at}: MOMENT ${open.name} is there twice (first at line ${moments.get(open.name).at})`);
    else moments.set(open.name, open);
    open = null;
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const mark = MOMENT_LINE.exec(line);
    if (open && line === 'END') { close(); return; }
    if (open && !mark) { open.lines.push({ text: raw, line: i + 1 }); return; }
    if (open) { problems.push(`${file} line ${open.at}: MOMENT ${open.name} is missing END`); close(); }
    if (!line || line.startsWith('#')) return;
    if (mark) {
      const name = (mark[1] ?? '').trim();
      const bad = nameProblem(name);
      if (bad) problems.push(`${file} line ${i + 1}: ${bad}`);
      open = { name, at: i + 1, lines: [] };
      return;
    }
    problems.push(`${file} line ${i + 1}: ${line === 'END' ? 'END without a MOMENT' : 'only MOMENT blocks belong here (MOMENT <name>, its lines, END)'}`);
  });
  if (open) { problems.push(`${file} line ${open.at}: MOMENT ${open.name} is missing END`); close(); }
  return moments;
}

// parts: [{ file, text }] in order (a part whose text isn't a string, an unreadable file, is left
// out), and the flight's moments file as a part { file, text, moments: true } (loadScript adds it
// last). Gives { text, files: [{ file, first, lines }], where(line), label(line), problems,
// moments }: where(line) is { file, line } for a line of the joined text (null past the end; a
// moment's line names the moments file, and the moment: { file, line, moment }), label(line) "<file> line <n>". files: the shared files,
// each from its first line in the joined text, its lines there (its marks filled). problems: the
// marks and the moments file's mistakes, as sentences naming the file and its line (empty: none).
// moments: the moments file's name, or null. unsaid: the ELSE lines left out because the flight has
// the moment, [{ file, line, text }] (what a route without it would say: the data checker checks them).
export function joinScript(parts) {
  const problems = [];
  const own = parts.find((p) => p.moments && typeof p.text === 'string') ?? null;
  const moments = own ? readMoments(own, problems) : new Map();
  const out = []; // the joined lines
  const origin = []; // where each comes from: { file, line }
  const files = [];
  const marked = new Map(); // name: where it is marked
  const unsaid = []; // ELSE lines a moment replaces
  for (const { file, text: body, moments: isMoments } of parts) {
    if (isMoments || typeof body !== 'string') continue;
    const lines = (body === '' || body.endsWith('\n') ? body : `${body}\n`).split('\n').slice(0, -1);
    const first = out.length + 1;
    let whenAt = 0; // the line of an open WHEN block in this file
    for (let i = 0; i < lines.length; i += 1) {
      const at = `${file} line ${i + 1}`;
      const mark = MOMENT_LINE.exec(lines[i].trim());
      // A WHEN (src/screenplay.js applyWhen) is read after the marks: it can't hold a mark or an ELSE.
      const when = WHEN_OPEN.exec(lines[i].trim());
      if (when && when[1] === undefined && !whenAt) whenAt = i + 1; // (one inside another: applyWhen reports it)
      if (lines[i].trim() === 'END WHEN') whenAt = 0;
      if (when?.[1] && /^(MOMENT|ELSE)(\s|$)/.test(when[1])) problems.push(`${at}: WHEN can't come before ${when[1].split(/\s/)[0]}: marks and ELSE lines are read first (write ELSE WHEN <condition> <line>, or put the WHEN in the moment's lines)`);
      if (mark && whenAt) problems.push(`${at}: MOMENT ${(mark[1] ?? '').trim()} inside a WHEN block (line ${whenAt}): marks are read first; put the WHEN in the moment's lines, or on the ELSE line (ELSE WHEN <condition> <line>)`);
      if (!mark) {
        if (ELSE_LINE.test(lines[i])) { problems.push(`${at}: ELSE belongs right under a MOMENT line (or another ELSE)`); continue; }
        out.push(lines[i]);
        origin.push({ file, line: i + 1 });
        continue;
      }
      const name = (mark[1] ?? '').trim();
      const bad = nameProblem(name);
      if (bad) problems.push(`${at}: ${bad}`);
      else if (marked.has(name)) problems.push(`${at}: MOMENT ${name} is marked twice (first at ${marked.get(name)})`);
      else marked.set(name, at);
      // The lines for a route without this moment: ELSE lines right under the mark.
      const otherwise = [];
      while (i + 1 < lines.length && ELSE_LINE.test(lines[i + 1])) {
        i += 1;
        otherwise.push({ text: lines[i].replace(/^(\s*)ELSE\s?/, '$1'), file, line: i + 1 });
      }
      const moment = moments.get(name);
      if (moment) unsaid.push(...otherwise);
      const put = moment ? moment.lines.map((l) => ({ ...l, file: own.file, moment: name })) : otherwise;
      for (const l of put) { out.push(l.text); origin.push({ file: l.file, line: l.line, ...(l.moment ? { moment: l.moment } : {}) }); }
    }
    files.push({ file, first, lines: out.length - first + 1 });
  }
  for (const [name, m] of moments) {
    if (!marked.has(name)) problems.push(`${own.file} line ${m.at}: MOMENT ${name}: no shared file marks it (MOMENT ${name}), so it is never said`);
  }
  const text = out.length ? `${out.join('\n')}\n` : '';
  const where = (line) => (Number.isInteger(line) && line >= 1 && line <= origin.length ? { ...origin[line - 1] } : null);
  const label = (line) => {
    const w = where(line);
    return w ? `${w.file} line ${w.line}` : `script line ${line}`;
  };
  return { text, files, where, label, problems, moments: own ? own.file : null, unsaid };
}

// A parser message "Line 12: ..." with its line named by file: "aircraft/a320/procedures/taxi-out.txt line 3: ...".
// A message without a line is given as it is.
export function scriptMessage(script, message) {
  const m = /^line (\d+):\s*/i.exec(message);
  return m ? `${script.label(Number(m[1]))}: ${message.slice(m[0].length)}` : message;
}

// parseScreenplay on the joined script; its errors name the file and the line. A mistake in the
// moments or their marks (joinScript's problems) throws first.
export function parseScript(script, vars, opts) {
  if (script.problems?.length) throw new Error(script.problems[0]);
  try {
    return parseScreenplay(script.text, vars, opts);
  } catch (e) {
    throw new Error(scriptMessage(script, e.message));
  }
}

// read(path): the text of a file under the flight's folder (scene1/), sync or async, as for
// loadFlight (src/airports.js). readFlight: how to read the flight's own moments file (flight.json's
// `moments`), when its folder isn't the shared files' (a test flight; read by default). strict
// (default true): a broken list, a missing file or a mistake in the moments throws; false: a
// missing file is a part with text null and its error, and the moments' mistakes are in problems
// (the data checker reports them). Gives joinScript's result plus parts: [{ file, text, error?,
// moments? }], the moments file last.
export async function loadScript(read, flight, { strict = true, readFlight = read } = {}) {
  const list = flight?.script;
  const problems = [...scriptListProblems(list), ...momentsListProblems(flight?.moments, list)];
  if (problems.length && strict) throw new Error(`flight.json: ${problems[0]}`);
  // Read all at once (the page fetches them side by side), kept in the list's order. A path that
  // isn't one (above) is not read: the data checker reports it.
  const files = (Array.isArray(list) ? list : []).filter(isScriptPath).map((file) => ({ file, reader: read }));
  const own = flight?.moments;
  if (!momentsListProblems(own, list).length && typeof own === 'string') files.push({ file: own, reader: readFlight, moments: true });
  const parts = await Promise.all(files.map(async ({ file, reader, moments }) => {
    const part = moments ? { moments: true } : {};
    try {
      const text = await reader(file);
      return typeof text === 'string' ? { file, text, ...part } : { file, text: null, error: 'not a text file', ...part };
    } catch (e) {
      return { file, text: null, error: e.message, ...part };
    }
  }));
  const failed = parts.find((p) => typeof p.text !== 'string');
  if (failed && strict) throw new Error(`${failed.moments ? 'Moments' : 'Script'} file ${failed.file}: ${failed.error}`);
  const script = joinScript(parts);
  if (script.problems.length && strict) throw new Error(script.problems[0]);
  return { ...script, parts };
}
