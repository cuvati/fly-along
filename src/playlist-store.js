// The cruise playlist's files (src/playlist.js), in the browser: the player's own music on this computer,
// chosen for each flight. Nothing is uploaded or copied: the game plays each file where it is, through
// an object URL (a link to the file that only this page can open, gone when the page closes).
//
// What a browser lets a page remember about local files (the README's Music section says it plainly):
// - Chrome, Edge and other Chromium browsers (the File System Access API): the files or folder chosen
//   are remembered on this computer (the browser's links to them, which carry their names, kept in this
//   site's storage, IndexedDB). On a later visit the browser may ask again before the game reads them
//   (one click, "Allow"), unless the player told it to allow this site on every visit.
// - Safari and Firefox (a plain file chooser): a page can't keep a file between visits. Only how many
//   tracks there were is remembered (no names), so the control can say to choose them again.
// Nothing here ever throws at the page: a file or folder moved or deleted since is skipped, and the
// control says so (lost(), missing()).

import { isAudioFile, MAX_TRACKS } from './playlist.js';

const DB_NAME = 'cockpit-playlists';
const STORE = 'playlists';
const COUNT_KEY = (flightId) => `cockpit.playlist.${flightId}`;

// Whether this browser can remember the chosen files themselves (Chromium's pickers and IndexedDB). A browser that
// refuses the page its database (blocked site data: asking for it throws) cannot: its playlist is chosen each visit,
// as in Safari and Firefox, and the page carries on (nothing here may stop Board from becoming ready).
export const canRemember = (win = globalThis) => {
  try {
    return typeof win.showOpenFilePicker === 'function' && typeof win.showDirectoryPicker === 'function' && Boolean(win.indexedDB);
  } catch { return false; }
};

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function dbDo(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

// A folder's music files, its sub-folders too (at most MAX_TRACKS), sorted by their path. A file or a
// sub-folder that can't be read is skipped; a folder that can't be read at all throws (it is gone).
async function folderFiles(dir, path = '', out = [], top = true) {
  try {
    for await (const entry of dir.values()) {
      if (out.length >= MAX_TRACKS) break;
      if (entry.kind === 'directory') await folderFiles(entry, `${path}${entry.name}/`, out, false);
      else {
        let file = null;
        try { file = await entry.getFile(); } catch { /* unreadable: skipped */ }
        if (file && isAudioFile(file)) out.push({ path: `${path}${file.name}`, file });
      }
    }
  } catch (err) { if (top) throw err; }
  return out;
}
const sortedFiles = (list) => list.sort((a, b) => a.path.localeCompare(b.path)).map((x) => x.file);

// The playlist of one flight. onChange(): what it holds changed (the control redraws).
//   tracks()      the music files ready now (File objects)
//   urls()        their object URLs, in the same order
//   lost()        how many of the files remembered or chosen couldn't be read (moved, deleted, refused)
//   missing()     'folder' or 'files': last time's could not be found at all (choose again), or null
//   waiting()     how many are remembered from last time but need the browser's yes (Chromium)
//   count()       how many were chosen last time (other browsers: they must be chosen again)
//   remembers     whether this browser keeps the files themselves
//   chooseFiles(), chooseFolder()   the browser's pickers (Chromium), remembered; resolve 'chosen',
//                 'closed' (the player closed the picker) or 'unavailable' (the picker refused, e.g. in an
//                 embedded frame: use the plain file chooser)
//   useFiles(fileList)   files from a plain file chooser (any browser), the count remembered
//   allow()       asks the browser again for last time's files (Chromium; needs the player's click)
//   clear()       forgets them
export function createPlaylistStore(flightId, { onChange = () => {}, win = globalThis } = {}) {
  const remembers = canRemember(win);
  let files = [];
  let urls = [];
  let saved = null; // Chromium: { kind: 'files' | 'folder', handles: [...] } remembered, not yet allowed
  let lastCount = 0;
  let lostCount = 0;
  let missingKind = null;
  // Reading a folder can take a while (a disk asleep, hundreds of files): what is read counts only if nothing newer was
  // chosen, and nothing cleared, meanwhile. Each choice and each clear is a new turn; a read from an older one is dropped.
  let turn = 0;

  function set(list, lost = 0) {
    for (const u of urls) URL.revokeObjectURL(u);
    files = list.filter(isAudioFile).slice(0, MAX_TRACKS);
    urls = files.map((f) => URL.createObjectURL(f));
    lostCount = lost;
    missingKind = null;
    onChange();
  }
  function rememberCount() {
    try {
      if (files.length) localStorage.setItem(COUNT_KEY(flightId), String(files.length));
      else localStorage.removeItem(COUNT_KEY(flightId));
    } catch { /* a private window: not remembered */ }
  }
  // The files behind a remembered record: { files, lost }. A folder that is gone: missing.
  async function readSaved(record) {
    if (record.kind === 'folder') {
      try { return { files: sortedFiles(await folderFiles(record.handles[0])), lost: 0 }; } catch { return { files: [], lost: 0, missing: 'folder' }; }
    }
    const out = [];
    let lost = 0;
    for (const h of record.handles) { try { out.push(await h.getFile()); } catch { lost += 1; } }
    return { files: out, lost, missing: out.length ? null : 'files' };
  }
  function show({ files: list, lost, missing = null }) {
    set(list, lost);
    if (missing) { missingKind = missing; onChange(); }
  }
  const permission = async (handle, ask) => {
    const opts = { mode: 'read' };
    try {
      if ((await handle.queryPermission?.(opts)) === 'granted') return true;
      return ask ? (await handle.requestPermission?.(opts)) === 'granted' : false;
    } catch { return false; } // the browser refused to ask (no click to answer, the handle gone)
  };
  async function keep(record) {
    try { await dbDo('readwrite', (s) => s.put(record, flightId)); } catch (err) { console.warn(`Playlist not remembered: ${err.message}`); }
  }
  const unavailable = (err) => err?.name !== 'AbortError';

  // What was remembered: Chromium, the browser's links (read at once if it still allows it); other
  // browsers, the count.
  async function load() {
    const mine = turn;
    await null; // after the page has its store in hand (onChange may use it)
    try { const n = Number.parseInt(localStorage.getItem(COUNT_KEY(flightId)), 10); lastCount = Number.isFinite(n) && n > 0 ? n : 0; } catch { lastCount = 0; }
    if (!remembers) { onChange(); return; }
    try {
      const record = await dbDo('readonly', (s) => s.get(flightId));
      if (!record?.handles?.length) { onChange(); return; }
      const read = (await permission(record.handles[0], false)) ? await readSaved(record) : null;
      if (mine !== turn) return;
      if (read) show(read); else { saved = record; onChange(); }
    } catch (err) { console.warn(`Playlist not read back: ${err.message}`); onChange(); }
  }

  return {
    ready: load(),
    remembers,
    tracks: () => files,
    urls: () => urls,
    lost: () => lostCount,
    missing: () => missingKind,
    waiting: () => (saved ? (saved.kind === 'folder' ? 1 : saved.handles.length) : 0),
    waitingIsFolder: () => saved?.kind === 'folder',
    count: () => (files.length || saved || missingKind ? 0 : lastCount),
    async chooseFiles() {
      let handles;
      try {
        handles = await win.showOpenFilePicker({ multiple: true, types: [{ description: 'Music', accept: { 'audio/*': ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac', '.webm'] } }] });
      } catch (err) { return unavailable(err) ? 'unavailable' : 'closed'; }
      const mine = ++turn;
      const pairs = [];
      let lost = 0;
      for (const h of handles) { try { const f = await h.getFile(); if (isAudioFile(f)) pairs.push([h, f]); } catch { lost += 1; } }
      if (mine !== turn) return 'chosen';
      saved = null;
      set(pairs.map(([, f]) => f), lost);
      rememberCount();
      await keep({ kind: 'files', handles: pairs.slice(0, MAX_TRACKS).map(([h]) => h) });
      return 'chosen';
    },
    async chooseFolder() {
      let dir;
      try { dir = await win.showDirectoryPicker({ mode: 'read' }); } catch (err) { return unavailable(err) ? 'unavailable' : 'closed'; }
      const mine = ++turn;
      saved = null;
      const read = await readSaved({ kind: 'folder', handles: [dir] });
      if (mine !== turn) return 'chosen';
      show(read);
      rememberCount();
      await keep({ kind: 'folder', handles: [dir] });
      return 'chosen';
    },
    useFiles(fileList) {
      turn += 1;
      saved = null;
      set([...(fileList ?? [])]);
      rememberCount();
    },
    // Each file chosen by itself has its own permission (a folder has one for all of it); one the
    // browser won't ask about (its click used up by the first question) is counted as not back.
    async allow() {
      if (!saved) return;
      const mine = turn;
      const record = saved;
      const ok = [];
      for (const h of record.handles) if (await permission(h, true)) ok.push(h);
      if (!ok.length || mine !== turn) return;
      saved = null;
      const read = await readSaved({ kind: record.kind, handles: ok });
      if (mine !== turn) return;
      show({ ...read, lost: read.lost + record.handles.length - ok.length });
    },
    async clear() {
      turn += 1;
      saved = null;
      lastCount = 0;
      set([]);
      rememberCount();
      if (remembers) { try { await dbDo('readwrite', (s) => s.delete(flightId)); } catch { /* nothing kept */ } }
    },
  };
}
