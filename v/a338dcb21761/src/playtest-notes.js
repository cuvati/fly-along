// Developer mode's playtest notes (docs/playtest-notes.md): while playing, N (or the Note button)
// pauses the flight and opens a small box; the note is saved by the local server (tools/serve.py,
// POST /api/notes) into playtest-notes/, with what was happening: the moment, the systems, the
// sounds and lines of the last 30 s, the mix and a picture of the cockpit. Agents read them to find
// the exact moment a problem was heard or seen.
//
// The pure parts (developer mode, the event log, the note's summaries) are tested in Node; the box
// and the picture need a page.

export const NOTES_URL = '/api/notes';
export const RECENT_SECONDS = 30;
const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]', '::1'];

// Developer mode: on whenever the game is played from this Mac's own server (tools/serve.py);
// ?dev=off in the address hides it. A copy of the game served anywhere else never has it.
export function devMode(loc) {
  if (!LOCAL_HOSTS.includes(loc.hostname)) return false;
  const flag = new URLSearchParams(loc.search).get('dev');
  return flag !== 'off' && flag !== '0';
}

// What happened lately, each event stamped with `at` (seconds of play, frozen while paused).
// Keeps the last `seconds` of play, and never more than `max` events.
export function createEventLog({ seconds = RECENT_SECONDS, max = 3000 } = {}) {
  let events = [];
  return {
    add(event) {
      events.push(event);
      if (events.length > max) events = events.slice(-max);
    },
    // The events of the last `seconds` before `now`, each with how long ago it was.
    recent(now) {
      events = events.filter((e) => e.at >= now - seconds - 5); // a little slack, then forgotten
      return events.filter((e) => e.at >= now - seconds).map((e) => ({ ago: round1(now - e.at), ...e }));
    },
  };
}

const round1 = (x) => Math.round(x * 10) / 10;

// Repeats in a row (the runway's thumps, a knob spun) folded into one entry with a count and the
// span they covered; anything that differs (another name, file or text) starts a new entry.
export function collapseRepeats(events) {
  const out = [];
  const key = (e) => JSON.stringify({ ...e, ago: 0, at: 0, flight: 0 });
  for (const e of events) {
    const last = out.at(-1);
    if (last && last.key === key(e)) {
      last.event.count = (last.event.count ?? 1) + 1;
      last.event.lastAgo = e.ago;
    } else {
      out.push({ key: key(e), event: { ...e } });
    }
  }
  return out.map((x) => x.event);
}

// The systems' state in a note: every plain value at the top (altitude, speed, vs, airborne,
// taxiing, gearUp, doors, thrust...) and the plain values of the controls (flaps, gear, the switches),
// the engines and the APU. The route, the airports and the like are left out: they never change.
export function summariseSystems(s) {
  if (!s) return null;
  const plain = (o) => Object.fromEntries(Object.entries(o ?? {})
    .filter(([, v]) => v === null || ['number', 'string', 'boolean'].includes(typeof v))
    .map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 : v]));
  return {
    onGround: !s.airborne,
    ...plain(s),
    controls: plain(s.controls),
    eng1: plain(s.eng1),
    eng2: plain(s.eng2),
    apu: plain(s.apu),
  };
}

// 754.3 -> "12:34" (flight time, minutes and seconds; hours when it has them).
export function clockText(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

// A scene event as the log keeps it: its plain values only (a debrief's whole log, a checklist's
// items stay out; the checklist's title is kept).
export function sceneEvent(ev) {
  const out = { kind: 'scene' };
  for (const [k, v] of Object.entries(ev)) {
    if (v === null || ['number', 'string', 'boolean'].includes(typeof v)) out[k === 'kind' ? 'sceneKind' : k] = v;
  }
  return out;
}

// What the page shows in words: the screen, the chapter, the subtitle, the prompt, the action card,
// the checklist, the pause screen.
export function pageText(doc) {
  const text = (id) => {
    const el = doc.getElementById(id);
    return el && !el.closest('[hidden]') ? el.textContent.trim() : '';
  };
  const screen = [...doc.querySelectorAll('section.screen')].find((s) => !s.hidden)?.id ?? null;
  const items = [...doc.querySelectorAll('#checklist-items li')].map((li) => li.textContent.trim());
  return {
    screen,
    chapter: text('chapter-title'),
    subtitle: { speaker: text('speaker'), line: text('line') },
    prompt: { kind: text('prompt-kind'), text: text('prompt-text') },
    action: text('action-text'),
    checklist: text('checklist-title') ? { title: text('checklist-title'), items } : null,
    pauseScreen: !!doc.getElementById('pause') && !doc.getElementById('pause').hidden,
  };
}

// A picture of the cockpit as a PNG data URL: every drawing on the page (the windscreen, the side
// window, the four screens: all SVG) at its place and size, over the page's background. The panels
// themselves (HTML) aren't drawn: the note says what they show in words.
export async function drawCockpit(doc, win = doc.defaultView) {
  const scale = Math.min(2, win.devicePixelRatio || 1);
  const width = doc.documentElement.clientWidth;
  const height = doc.documentElement.clientHeight;
  const canvas = doc.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const g = canvas.getContext('2d');
  g.scale(scale, scale);
  g.fillStyle = win.getComputedStyle(doc.body).backgroundColor || '#111';
  g.fillRect(0, 0, width, height);
  const svgs = [...doc.querySelectorAll('svg')].filter((svg) => {
    if (svg.parentElement?.closest('svg')) return false; // drawn with the one it sits in
    const r = svg.getBoundingClientRect();
    return r.width * r.height > 400 && r.bottom > 0 && r.right > 0 && r.top < height && r.left < width
      && win.getComputedStyle(svg).visibility !== 'hidden' && svg.closest('[hidden]') === null;
  });
  for (const svg of svgs) {
    const r = svg.getBoundingClientRect();
    const copy = svg.cloneNode(true);
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    // Drawn as an image, the copy has none of the page's styles: what style.css sets on a part (by
    // its class: the side window's night veil, its fill and opacity) is written on it, or the veil came
    // out solid black, a hard edge against the page (Remy's note of 19 Nov). And a <use> of a shape in
    // another drawing (the side window shows the windscreen's world) gets a copy of that shape.
    // (The drawing's own opacity is not written: it is applied once, when the copy is drawn, below.)
    const parts = [...svg.querySelectorAll('*')];
    const copies = [...copy.querySelectorAll('*')];
    parts.forEach((part, i) => {
      if (!part.getAttribute('class')) return;
      const cs = win.getComputedStyle(part);
      copies[i].setAttribute('style', `${copies[i].getAttribute('style') ?? ''};fill:${cs.fill};opacity:${cs.opacity}`);
    });
    const defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs');
    for (const use of copy.querySelectorAll('use')) {
      const id = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').replace(/^#/, '');
      if (id && !copy.querySelector(`[id="${id}"]`) && doc.getElementById(id)) defs.append(doc.getElementById(id).cloneNode(true));
    }
    if (defs.childNodes.length) copy.prepend(defs);
    copy.setAttribute('width', r.width);
    copy.setAttribute('height', r.height);
    const opacity = Number(win.getComputedStyle(svg).opacity);
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new win.XMLSerializer().serializeToString(copy))}`;
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new win.Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('not drawn'));
        i.src = url;
      });
      g.globalAlpha = Number.isFinite(opacity) ? opacity : 1;
      g.drawImage(img, r.left, r.top, r.width, r.height);
      g.globalAlpha = 1;
    } catch { /* one drawing that won't render: the others still go in */ }
  }
  return canvas.toDataURL('image/png');
}

// The note box's pause: opening it pauses a flight under way (pause(): the page's paused flag, the sound engine
// suspended), and closing it (saved or cancelled) carries on what it paused, nothing else. game(): { started,
// finished, paused } now. Once the flight is finished there is nothing left to pause: the gate's rest
// (src/gate-rest.js) fades the sound on the sound's own clock and closes the engine on a timer of real time, so a
// suspend there froze the fade part-way; the engine then closed under the note (the fade never finished), or the
// note closed first and the sound came back at the level it froze at, cut off by the close instead of fading.
export function createNotePause({ game, pause, resume }) {
  let resumeAfter = false;
  return {
    opened() {
      const { started, finished, paused } = game();
      resumeAfter = Boolean(started) && !finished && !paused;
      if (resumeAfter) pause();
    },
    closed() {
      if (resumeAfter && game().paused) resume();
      resumeAfter = false;
    },
  };
}

// The Note button and the box. open(context) shows the box; the player's Save calls
// onSave({ text, screenshot }) (a promise: rejected, the box says so and keeps the text);
// Save or Cancel then calls onClose(). Keys typed in the box stay in the box.
export function createNoteBox(doc, { onOpen, onSave, onClose }) {
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'dev-note-button';
  button.textContent = 'Note';
  button.title = 'Note something wrong (N)';
  const shade = doc.createElement('div');
  shade.className = 'dev-note-shade';
  shade.hidden = true;
  shade.innerHTML = `
    <form class="dev-note" role="dialog" aria-label="Playtest note">
      <div class="dev-note-title">What's wrong? <span class="dev-note-when"></span></div>
      <textarea rows="4" placeholder="What you hear or see, in a few words (French or English)"></textarea>
      <label class="dev-note-shot"><input type="checkbox" checked> Take a picture of the cockpit</label>
      <div class="dev-note-status" aria-live="polite"></div>
      <div class="dev-note-buttons">
        <button type="button" class="dev-note-cancel">Cancel</button>
        <button type="submit" class="primary">Save</button>
      </div>
    </form>`;
  doc.body.append(button, shade);
  const form = shade.querySelector('form');
  const textarea = shade.querySelector('textarea');
  const shot = shade.querySelector('input[type=checkbox]');
  const status = shade.querySelector('.dev-note-status');
  const when = shade.querySelector('.dev-note-when');
  let saving = false;

  function close() {
    if (!shade.hidden) { shade.hidden = true; onClose(); }
  }
  function open() {
    if (!shade.hidden) return;
    const label = onOpen();
    when.textContent = label ? `· ${label}` : '';
    textarea.value = '';
    status.textContent = '';
    shade.hidden = false;
    textarea.focus();
  }
  button.addEventListener('click', (e) => { e.stopPropagation(); open(); });
  button.addEventListener('pointerdown', (e) => e.stopPropagation());
  shade.addEventListener('pointerdown', (e) => e.stopPropagation()); // never the game's click
  shade.querySelector('.dev-note-cancel').addEventListener('click', () => { if (!saving) close(); });
  shade.addEventListener('keydown', (e) => {
    e.stopPropagation(); // typing never reaches the game
    if (e.key === 'Escape' && !saving) close();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) form.requestSubmit();
  });
  shade.addEventListener('keyup', (e) => e.stopPropagation());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!textarea.value.trim()) { status.textContent = 'Write a few words first.'; textarea.focus(); return; }
    saving = true;
    status.textContent = 'Saving…';
    try {
      const saved = await onSave({ text: textarea.value.trim(), screenshot: shot.checked });
      status.textContent = `Saved: ${saved}`;
      saving = false;
      close();
    } catch (err) {
      saving = false;
      status.textContent = `Not saved (${err.message}). Is the game served by tools/serve.py?`;
    }
  });
  return { open, isOpen: () => !shade.hidden };
}
