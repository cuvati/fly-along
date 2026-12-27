// The ledger's columns. file to changes are the working record, for us: where a sound came from, under what licence,
// and every step taken with it (who approved it, the tool and the cut). The last two are what the player reads on the
// Credits screen, written for them: credit_author, the author's name as credited (usually the author column as it
// is; without our own notes about them), and credit_changes, a short plain statement of what we changed (CC-BY and
// CC-BY-SA ask for one), with none of the working notes. Every row has both (checkLedger).
export const LEDGER_HEADER = ['file', 'title', 'author', 'source_url', 'licence', 'downloaded', 'changes', 'credit_author', 'credit_changes'];
// The public ledger: the columns a published build's assets/LEDGER.csv carries (publicLedger), the only ones the
// game reads (the Credits screen, src/credits.js). Nothing of the working record but the facts a credit needs.
export const PUBLIC_LEDGER_HEADER = ['file', 'title', 'credit_author', 'source_url', 'licence', 'credit_changes'];
// Words of the working record that never belong in what a player reads: names of the people behind the game, the
// tools we used and their settings (LUFS), approvals, picks and listening tests, our sound passes, and the dates of
// our decisions (an ISO date). A credit carrying one is refused (publicCreditProblems).
export const PRIVATE_WORDS = /\bremy\b|yt-dlp|tools\/|\.sh\b|\blisten|\bfriend|\bpick\b|'s yes\b|permission held|\bLUFS\b|\bsound pass|\bhis #|\bapproved\b|\b\d{4}-\d{2}-\d{2}\b/i;
export const GREEN_LICENCES = ['CC0', 'PD', 'CC-BY-3.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'original'];
// Licences allowed only file by file, with Remy's yes written in the row's changes column
// ("Remy's yes YYYY-MM-DD"). Pixabay Content License: free, commercial use, no credit, but not a
// Creative Commons licence and the uploaders' sources aren't checked by Pixabay.
// Permission: the author's own recording, used with their permission to use it freely, the game for sale included;
// the written permission is held by Remy (Remy's yes 2026-11-09, for his friend's recordings published as MusicTube).
export const APPROVED_LICENCES = ['Pixabay', 'Permission'];
const remysYes = (entry) => /Remy's yes \d{4}-\d{2}-\d{2}/.test(entry.changes ?? '');

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

export function parseLedger(text) {
  const [header, ...rows] = parseCsv(text.trim() + '\n');
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

export function toCsv(entries, header = LEDGER_HEADER) {
  const esc = (v) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return [header, ...entries.map((e) => header.map((h) => String(e[h] ?? '')))]
    .map((r) => r.map(esc).join(',')).join('\n') + '\n';
}

export function checkLedger(entries, files) {
  const problems = [...publicCreditProblems(entries)];
  const byFile = new Map(entries.map((e) => [e.file, e]));
  for (const file of files) {
    const entry = byFile.get(file);
    if (!entry) problems.push(`${file}: no ledger row`);
    else if (APPROVED_LICENCES.includes(entry.licence)) {
      if (!remysYes(entry)) problems.push(`${file}: licence ${entry.licence} needs "Remy's yes <date>" in its row`);
    } else if (!GREEN_LICENCES.includes(entry.licence)) problems.push(`${file}: licence ${entry.licence} is not on the green list`);
  }
  for (const e of entries) {
    if (e.licence !== 'original' && !files.includes(e.file)) problems.push(`${e.file}: in the ledger but the file is missing`);
  }
  return problems;
}

// The credit columns of every row: both written, and neither (nor the title, the link or the licence a player reads
// beside them) carrying a word of the working record.
export function publicCreditProblems(entries) {
  const problems = [];
  for (const e of entries) {
    for (const col of ['credit_author', 'credit_changes']) {
      if (!String(e[col] ?? '').trim()) problems.push(`${e.file}: no ${col} (what the Credits screen shows; write it for the player, from the row's facts)`);
    }
    for (const col of ['title', 'credit_author', 'source_url', 'licence', 'credit_changes']) {
      const hit = PRIVATE_WORDS.exec(String(e[col] ?? ''));
      if (hit) problems.push(`${e.file}: ${col} says ${JSON.stringify(hit[0])}, a working note, not for the Credits screen`);
    }
  }
  return problems;
}

// The ledger as a published build carries it (assets/LEDGER.csv in the build): every row, only the public columns.
export const publicLedger = (entries) => toCsv(entries, PUBLIC_LEDGER_HEADER);
