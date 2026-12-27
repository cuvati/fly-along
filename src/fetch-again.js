// A file of the game asked for again when the host stumbles: a busy server (HTTP 503: seen on the public trial's own
// page on its first evening, 27 Dec 2026, one sound missing for a whole flight), too many asked at once (429), or a
// connection dropped, before the answer or half-way through the file. After AGAIN_AFTER_MS, twice more. A file that
// is not there (404) or refused is given back at once, as fetch gives it, and so is the last answer: the caller says
// what is missing, as before.
export const AGAIN_AFTER_MS = [400, 1500];
const stumbled = (status) => status === 408 || status === 429 || status >= 500;
const later = (ms) => new Promise((r) => { setTimeout(r, ms); });
export async function fetchAgain(url, init = {}, { read = null, after = AGAIN_AFTER_MS, pause = later } = {}) {
  for (let n = 0; ; n++) {
    const last = n >= after.length;
    try {
      const res = await fetch(url, init);
      if (last || !stumbled(res.status)) return read ? await read(res) : res;
      res.body?.cancel?.().catch?.(() => {}); // (the refused answer's page is not read)
    } catch (err) {
      if (last || err?.final || init.signal?.aborted) throw err;
    }
    await pause(after[n]);
    if (init.signal?.aborted) throw init.signal.reason;
  }
}
// The whole file, as `as` ('arrayBuffer', 'text' or 'json'): cut off half-way, it is asked for again. One that is not
// there throws, with the answer's `status`. (`final`: not worth asking again.)
export function fetchFile(url, as, options = {}) {
  return fetchAgain(url, {}, { ...options, read: (res) => {
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status, final: true });
    return res[as]();
  } });
}
