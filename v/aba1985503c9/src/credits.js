// What the Credits screen says for each sound and song (src/ui.js puts it on the screen): one line each, as parts,
// a plain string or a link { text, href }. A sound's line is written only from the ledger's public columns
// (src/ledger.js PUBLIC_LEDGER_HEADER: the title, credit_author, the licence, the source and credit_changes), never
// from its working notes, so a published build's ledger, which carries only those, says the same.

// The licences' deeds, linked from their names.
export const LICENCE_DEEDS = {
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY-3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};
// The licences with no deed to link, in words a player reads (the ledger's short names are ours).
export const LICENCE_WORDS = {
  PD: 'public domain',
  Pixabay: 'Pixabay Content License',
  Permission: "used with the author's permission",
};

const licencePart = (licence) => (LICENCE_DEEDS[licence] ? { text: licence, href: LICENCE_DEEDS[licence] } : LICENCE_WORDS[licence] ?? licence);

// A ledger row's line: "<title> by <author> (<licence>) source. Changes: <what we changed>".
export function soundCredit(e) {
  const parts = [`${e.title} by ${e.credit_author} (`, licencePart(e.licence), ') '];
  if (e.source_url) parts.push({ text: 'source', href: e.source_url });
  if (e.credit_changes) parts.push(`. Changes: ${e.credit_changes}`);
  return parts;
}

// A song's line (scene1/songs.json), in its author's own credit format, then the licence's link, the source and
// what we changed.
export function songCredit(s) {
  const parts = [`Music: ${s.credit} (`];
  if (LICENCE_DEEDS[s.licence]) parts.push(licencePart(s.licence), ', ');
  parts.push({ text: 'source', href: s.page }, '). Changes: re-encoded to a smaller MP3 (128 kbps), otherwise unchanged.');
  return parts;
}

// The voices' line: every voice the game may use, by its working name (scene1/cast.json's label without its number),
// the retired ones left out (they are never heard). Under the credits their licences ask for (index.html
// #credits-voices), which it adds to and never replaces.
export function voicesCredit(voices) {
  const names = voices.filter((v) => !v.retired).map((v) => v.label.replace(/^\d+ · /, ''));
  return names.length ? `The voices you may hear, by the names we gave them: ${names.join(', ')}.` : '';
}

// The sounds the Credits screen lists: every ledger row but our own work and the songs (credited above them).
export function creditedSounds(ledger, songs = {}) {
  const songFiles = new Set(Object.values(songs).map((s) => String(s.file ?? '').split('/').pop()));
  return ledger.filter((x) => x.licence !== 'original' && !songFiles.has(x.file));
}

// A line's words as the screen shows them (the links' texts in place), for tests and checks.
export const creditText = (parts) => parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
