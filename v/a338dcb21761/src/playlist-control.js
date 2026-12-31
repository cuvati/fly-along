// The cruise playlist's control on the start page, under the Music setting (scene1/index.html #playlist):
// choose tracks or a folder, see how many are chosen, allow last time's again (Chromium), clear them.
// store: src/playlist-store.js. Chromium uses its own pickers (remembered); other browsers, and a page
// where the pickers are refused (an embedded frame), the plain file chooser (a folder too where the
// browser can pick one: never on an iPhone or iPad, where folders can't be chosen).
import { playlistStatus } from './playlist.js';

// iPhone and iPad (an iPad says it is a Mac, but with a touch screen): no folder picking.
const onIos = (nav) => /iPad|iPhone|iPod/.test(nav?.userAgent ?? '') || (nav?.platform === 'MacIntel' && nav?.maxTouchPoints > 1);

export function createPlaylistControl(doc, store, { nav = globalThis.navigator } = {}) {
  const $ = (id) => doc.getElementById(id);
  const input = $('playlist-input');
  const folderInput = $('playlist-folder-input');
  let pickers = store.remembers; // the browser's own pickers, until it refuses them
  const plainFolders = 'webkitdirectory' in folderInput && !onIos(nav);
  // Every click's work, caught: a failure is a warning, never an error on the page.
  const act = (fn) => () => {
    doc.activeElement?.blur?.();
    Promise.resolve().then(fn).catch((err) => console.warn(`Playlist: ${err?.message ?? err}`)).finally(draw);
  };
  $('playlist-files').addEventListener('click', act(async () => {
    if (pickers && (await store.chooseFiles()) !== 'unavailable') return;
    pickers = false;
    input.click();
  }));
  $('playlist-folder').addEventListener('click', act(async () => {
    if (pickers && (await store.chooseFolder()) !== 'unavailable') return;
    pickers = false;
    if (plainFolders) folderInput.click();
  }));
  for (const el of [input, folderInput]) {
    el.addEventListener('change', () => { if (el.files?.length) store.useFiles(el.files); el.value = ''; });
  }
  $('playlist-allow').addEventListener('click', act(() => store.allow()));
  $('playlist-clear').addEventListener('click', act(() => store.clear()));

  function draw() {
    const tracks = store.tracks().length;
    const waiting = store.waiting();
    const missing = store.missing();
    $('playlist-state').textContent = playlistStatus({ tracks, lost: store.lost(), missing, waiting, folder: store.waitingIsFolder(), count: store.count(), remembers: pickers && store.remembers });
    $('playlist-folder').hidden = !(pickers || plainFolders);
    $('playlist-allow').hidden = !waiting;
    $('playlist-clear').hidden = !(tracks || waiting || missing || store.count());
    $('playlist-files').textContent = tracks ? 'Choose others' : 'Choose tracks';
  }
  draw();
  return { draw };
}
