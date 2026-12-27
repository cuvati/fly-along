// The smoothness monitor on the page: measures every frame and heartbeat into the record
// (src/perf.js), and shows it in a small box over the windscreen's top-left corner when it is on
// (the F key, or ?perf in the address). Off, the box is hidden and never touched; on, it is redrawn
// at most four times a second, from the game's own frame (no loop of its own).
// window.cockpitPerf.report() prints the session's record per phase, to paste to an agent.
// While the window is visible but not in front the picture is drawn at fewer frames a second on
// purpose (src/frame-pace.js): the box then says "unfocused" (while the newest frames are paced), the
// FPS reads e.g. "30 of 30" (drawn, of the rate aimed at, for as long as paced frames are in the 5 s) and is graded against that aim, and the record keeps those frames in their
// own rows ("cruise, unfocused"), so a slower picture by design is never counted as a stutter.
import { createPerfRecord, grades, formatSummary, STUTTER_MS } from './perf.js';

const PAINT_MS = 250; // at most 4 redraws a second
const TABLE_MS = 1000; // the per-phase table, once a second while it is open
const SPARK_W = 150;
const SPARK_H = 28;
const SPARK_TOP_MS = 50; // the sparkline's top: longer frames are drawn at the top
const ROWS = [
  ['fps', 'FPS', (v, r) => (r.aimFps ? `${v.toFixed(0)} of ${r.aimFps.toFixed(0)}` : v.toFixed(0))],
  ['onTime', 'ON TIME', (v) => `${(v * 100).toFixed(0)} %`],
  ['stutters', 'STUTTERS', (v) => `${v} /min`],
  ['slowest', 'SLOWEST', (v) => `${v.toFixed(0)} ms`],
  ['script', 'SCRIPT', (v) => `${v.toFixed(1)} ms`],
  ['ticks', 'TICKS', (v) => `${v.toFixed(1)} /s`],
];
const y = (ms) => (SPARK_H - (Math.min(ms, SPARK_TOP_MS) / SPARK_TOP_MS) * SPARK_H).toFixed(1);

export function createPerfMonitor({ parent, on = false, doc = document, win = window, now = () => performance.now() }) {
  const record = createPerfRecord();
  let box = null; // built the first time it is shown
  let cells = null;
  let lastPaint = -Infinity;
  let lastTable = -Infinity;
  let tableOpen = false;

  function build() {
    box = doc.createElement('div');
    box.className = 'perf';
    box.setAttribute('aria-label', 'Smoothness monitor');
    box.innerHTML = `<div class="perf-head"><span class="perf-dot"></span><span class="perf-title">SMOOTHNESS</span><span class="perf-note">last 5 s</span></div>
<div class="perf-rows">${ROWS.map(([id, label]) => `<span class="perf-label">${label}</span><span class="perf-value" data-id="${id}">-</span>`).join('')}</div>
<svg class="perf-spark" width="${SPARK_W}" height="${SPARK_H}" viewBox="0 0 ${SPARK_W} ${SPARK_H}" aria-hidden="true">
<line class="perf-guide" x1="0" x2="${SPARK_W}" y1="${y(1000 / 60)}" y2="${y(1000 / 60)}"/><line class="perf-guide stutter" x1="0" x2="${SPARK_W}" y1="${y(STUTTER_MS)}" y2="${y(STUTTER_MS)}"/><path class="perf-line" d=""/></svg>
<button type="button" class="perf-more" aria-expanded="false">By chapter</button>
<pre class="perf-table" hidden></pre>`;
    cells = {
      dot: box.querySelector('.perf-dot'),
      note: box.querySelector('.perf-note'),
      line: box.querySelector('.perf-line'),
      more: box.querySelector('.perf-more'),
      table: box.querySelector('.perf-table'),
      values: Object.fromEntries(ROWS.map(([id]) => [id, box.querySelector(`[data-id="${id}"]`)])),
    };
    // Clicks on the monitor are not the player's input: they don't fold the cruise view.
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    cells.more.addEventListener('click', () => {
      tableOpen = !tableOpen;
      cells.table.hidden = !tableOpen;
      cells.more.setAttribute('aria-expanded', String(tableOpen));
      lastTable = -Infinity;
      paint(now());
    });
    parent.append(box);
  }

  function paint(t) {
    const r = record.recent(t);
    const g = grades(r);
    // (Each value written only when it changes: the box adds nothing the page didn't need.)
    const put = (node, key, v) => { if (key === '#text' ? node.textContent !== v : node.dataset[key] !== v) { if (key === '#text') node.textContent = v; else node.dataset[key] = v; } };
    put(cells.dot, 'grade', g.overall ?? '');
    put(cells.note, '#text', r.hidden ? 'hidden' : r.frames ? (r.pacedNow ? 'last 5 s, unfocused' : 'last 5 s') : 'waiting');
    for (const [id, , format] of ROWS) {
      const cell = cells.values[id];
      put(cell, '#text', r[id] === null ? '-' : format(r[id], r));
      put(cell, 'grade', g[id] ?? '');
    }
    const step = SPARK_W / Math.max(1, r.spark.length - 1);
    cells.line.setAttribute('d', r.spark.map((ms, i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)} ${y(ms)}`).join(''));
    if (tableOpen && t - lastTable >= TABLE_MS) {
      lastTable = t;
      cells.table.textContent = formatSummary(record.summary(t));
    }
  }

  function show(yes) {
    on = yes;
    if (on && !box) build();
    if (box) box.hidden = !on;
    lastPaint = -Infinity;
  }
  show(on);

  doc.addEventListener('visibilitychange', () => record.visibility(doc.visibilityState === 'hidden', now()));
  record.visibility(doc.visibilityState === 'hidden', now());

  // The page's report, for the console: the session per phase, and what it was drawn on.
  win.cockpitPerf = {
    report() {
      const t = now();
      const screen = `${win.innerWidth}x${win.innerHeight} at x${win.devicePixelRatio}`;
      const text = `Cockpit smoothness, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}, window ${screen}\n${formatSummary(record.summary(t))}`;
      console.log(text);
      return text;
    },
    recent: () => record.recent(now()),
    summary: () => record.summary(now()),
    show: () => show(true),
    hide: () => show(false),
  };

  return {
    // One heartbeat of the flight (simTick).
    tick() { record.tick(now()); },
    // One frame: runs the game's frame `draw(ts)`, timing its work, and redraws the box if due.
    // aimMs: the gap this frame is meant to have when the picture is paced (src/frame-pace.js), else 0.
    frame(draw, ts, phase, aimMs = 0) {
      const t0 = now();
      draw(ts);
      record.frame(ts, now() - t0, aimMs > 0 ? `${phase}, unfocused` : phase, aimMs);
      if (on && ts - lastPaint >= PAINT_MS) {
        lastPaint = ts;
        paint(ts);
      }
    },
    toggle() { show(!on); },
    isOn: () => on,
  };
}
