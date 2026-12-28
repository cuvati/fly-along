// The smoothness monitor's sums: how smoothly the picture is drawn and how steadily the flight ticks,
// from the timestamps the page hands it. No page, no DOM: src/perf-overlay.js shows it, and
// window.cockpitPerf.report() prints the record per chapter (phase).
//
// A frame's time is the gap between two requestAnimationFrame timestamps. Gaps longer than BREAK_MS
// are not frames (the tab was hidden, the window covered, the Mac asleep) and aren't counted; while
// the tab is hidden nothing is measured but the time hidden and the ticks.
//
// A frame can be paced (src/frame-pace.js: fewer frames on purpose, while the window is visible but
// not in front): it then carries its aim, the gap it is meant to have (33.3 ms at 30 a second). A
// paced frame is a stutter only past its aim plus the same two missed screen frames' margin, its
// FPS is graded against the rate aimed at, and its slowest against the aim, so drawing fewer frames
// on purpose never shows as stutters, late frames or a low frame rate.

export const RECENT_MS = 5000; // "the last few seconds" the overlay shows
export const MINUTE_MS = 60000;
export const STUTTER_MS = 34; // a stutter: a frame over 34 ms (two missed frames at 60 Hz; one missed, 33.3 ms, is only late)
export const BREAK_MS = 1000; // a longer gap is a break, not a frame
export const LATE_FACTOR = 1.5; // on time: at most 1.5 x the screen's own frame time
export const SCREEN_MS = 1000 / 60; // the frame time the thresholds below are set for
const BUCKET_MS = 0.25; // the per-chapter record keeps frame times in 0.25 ms buckets, 0 to 250 ms
const BUCKETS = 1000; // the last one holds every longer frame
const SPARK_FRAMES = 240;

// Green, amber, red. `higher`: more is better. Ticks are good near 10 a second.
export const THRESHOLDS = {
  fps: { higher: true, green: 55, amber: 30 }, // frames a second, over the last 5 s
  onTime: { higher: true, green: 0.95, amber: 0.8 }, // share of frames drawn on time, last 5 s
  stutters: { green: 1, amber: 9 }, // stutters in the last minute, at most
  slowest: { green: 34, amber: 100 }, // the slowest frame of the last 5 s, ms, at most
  script: { green: 4, amber: 8 }, // the game's own work per frame, ms, mean of the last 5 s, at most
  ticks: { target: 10, green: 1, amber: 3 }, // ticks a second, at most this far from 10
};
const RANK = { green: 0, amber: 1, red: 2 };

// One measure's colour, or null without a value.
export function grade(metric, value) {
  const t = THRESHOLDS[metric];
  if (!t) throw new Error(`No threshold for "${metric}"`);
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  if (t.target !== undefined) {
    const off = Math.abs(value - t.target);
    return off <= t.green ? 'green' : off <= t.amber ? 'amber' : 'red';
  }
  if (t.higher) return value >= t.green ? 'green' : value >= t.amber ? 'amber' : 'red';
  return value <= t.green ? 'green' : value <= t.amber ? 'amber' : 'red';
}

// The longest a frame may take before it is a stutter: STUTTER_MS, or for a paced frame its aim plus
// the same margin over one screen frame (50.7 ms at 30 a second: one missed screen frame is only late).
export const stutterLimit = (aimMs = 0) => (aimMs > 0 ? aimMs + STUTTER_MS - SCREEN_MS : STUTTER_MS);

// Every measure's colour, and the worst of them (`overall`). With paced frames in the window
// (recent.aimFps), the FPS is graded against the rate aimed at (30 of 30 is green) and the slowest
// frame against its aim (recent.slowestOver: how far past it).
export function grades(recent) {
  const g = {};
  let overall = null;
  const value = (metric) => {
    if (metric === 'fps' && recent.aimFps) return recent.fps === null || recent.fps === undefined ? null : recent.fps * (1000 / SCREEN_MS / recent.aimFps);
    if (metric === 'slowest' && recent.slowestOver !== undefined && recent.slowestOver !== null && recent.aimFps) return recent.slowestOver;
    return recent[metric];
  };
  for (const metric of Object.keys(THRESHOLDS)) {
    g[metric] = grade(metric, value(metric));
    if (g[metric] && (overall === null || RANK[g[metric]] > RANK[overall])) overall = g[metric];
  }
  g.overall = overall;
  return g;
}

// Nearest-rank percentile (p from 0 to 1) of numbers sorted from small to large; null when empty.
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

// The same from a histogram of BUCKET_MS buckets: the bucket's middle, or `max` in the last bucket.
export function histogramPercentile(hist, count, p, max) {
  if (!count) return null;
  const rank = Math.max(1, Math.ceil(p * count));
  let seen = 0;
  for (let i = 0; i < hist.length; i++) {
    seen += hist[i];
    if (seen >= rank) return i === hist.length - 1 ? max : (i + 0.5) * BUCKET_MS;
  }
  return max;
}

// How many of these times (ascending or not) are after `since`.
export function countAfter(times, n, since) {
  let c = 0;
  for (let i = 0; i < n; i++) if (times[i] > since) c++;
  return c;
}

// The session's record. frame() once per drawn frame (its rAF timestamp, the game's own work in ms,
// the chapter's phase); tick() once per heartbeat; visibility() when the tab hides or shows.
// Fixed-size buffers: nothing grows with the length of the flight but the list of phases.
export function createPerfRecord({ capacity = 2048 } = {}) {
  const gaps = new Float64Array(capacity); // frame times, ms
  const work = new Float64Array(capacity); // the game's own work in each, ms
  const aims = new Float64Array(capacity); // each one's aim (ms), 0 when not paced
  const at = new Float64Array(capacity); // the visible clock at each
  let count = 0;
  let head = 0;
  const stutterAt = new Float64Array(1024); // the visible clock at each stutter (a minute holds at most 1765)
  let stutterCount = 0;
  let stutterHead = 0;
  const tickAt = new Float64Array(256);
  let tickCount = 0;
  let tickHead = 0;
  let firstTick = null;
  const phases = new Map();
  const scratch = new Float64Array(capacity);
  let last = null; // the previous frame's timestamp
  let clock = 0; // ms of frames drawn while visible: "the last minute" is a minute of these
  let hidden = false;
  let hiddenSince = 0;
  let hiddenMs = 0;
  let hiddenTicks = 0;

  function frame(ts, workMs, phase = 'unknown', aimMs = 0) {
    const prev = last;
    last = ts;
    if (hidden || prev === null) return;
    const gap = ts - prev;
    if (!(gap > 0) || gap > BREAK_MS) return; // the same frame twice, or a break
    clock += gap;
    gaps[head] = gap;
    work[head] = workMs;
    aims[head] = aimMs;
    at[head] = clock;
    head = (head + 1) % capacity;
    if (count < capacity) count++;
    let p = phases.get(phase);
    if (!p) { p = { frames: 0, ms: 0, stutters: 0, max: 0, work: 0, hist: new Uint32Array(BUCKETS) }; phases.set(phase, p); }
    p.frames++;
    p.ms += gap;
    p.work += workMs;
    if (gap > p.max) p.max = gap;
    p.hist[Math.min(BUCKETS - 1, Math.floor(gap / BUCKET_MS))]++;
    if (gap > stutterLimit(aimMs)) {
      p.stutters++;
      stutterAt[stutterHead] = clock;
      stutterHead = (stutterHead + 1) % stutterAt.length;
      if (stutterCount < stutterAt.length) stutterCount++;
    }
  }

  function tick(t) {
    if (firstTick === null) firstTick = t;
    tickAt[tickHead] = t;
    tickHead = (tickHead + 1) % tickAt.length;
    if (tickCount < tickAt.length) tickCount++;
    if (hidden) hiddenTicks++;
  }

  function visibility(isHidden, t) {
    if (isHidden === hidden) return;
    hidden = isHidden;
    last = null; // the gap across it isn't a frame
    if (hidden) hiddenSince = t;
    else hiddenMs += t - hiddenSince;
  }

  // The last RECENT_MS of visible frames, and the ticks of the last RECENT_MS of real time.
  function recent(now) {
    let k = 0;
    let total = 0;
    let workTotal = 0;
    let slowest = 0;
    let slowestOver = 0; // the slowest past its own frame time: SCREEN_MS, or its aim when paced
    let aimTotal = 0; // what the frames were meant to take
    let paced = 0;
    let free = 0; // frames not paced: their gaps go into scratch, for the screen's own frame time
    let pacedLate = 0;
    for (let i = 0; i < count; i++) {
      const j = (head - 1 - i + capacity) % capacity;
      if (at[j] <= clock - RECENT_MS) break;
      k++;
      if (aims[j] > 0) { if (gaps[j] > aims[j] + (LATE_FACTOR - 1) * SCREEN_MS) pacedLate++; } else scratch[free++] = gaps[j];
      total += gaps[j];
      workTotal += work[j];
      if (gaps[j] > slowest) slowest = gaps[j];
      const aim = aims[j] > 0 ? aims[j] : SCREEN_MS;
      if (aims[j] > 0) paced++;
      aimTotal += aim;
      const over = gaps[j] - aim + SCREEN_MS;
      if (over > slowestOver) slowestOver = over;
    }
    let onTime = null;
    if (k) {
      // The screen's own frame time, from the frames drawn at every screen frame: most are at it.
      // A paced frame is late past its aim plus half a screen frame instead (one missed screen frame).
      const sorted = scratch.subarray(0, free).sort();
      const screen = percentile(sorted, 0.1);
      let late = pacedLate;
      for (let i = 0; i < free; i++) if (sorted[i] > screen * LATE_FACTOR) late++;
      onTime = 1 - late / k;
    }
    const spark = [];
    for (let i = Math.min(count, SPARK_FRAMES) - 1; i >= 0; i--) spark.push(gaps[(head - 1 - i + capacity) % capacity]);
    const span = firstTick === null ? 0 : Math.min(RECENT_MS, now - firstTick);
    return {
      hidden,
      frames: k,
      fps: k ? (k * 1000) / total : null,
      // The rate aimed at when any frame of the window was paced (a mix: the average of the aims),
      // else null; slowestOver: the slowest frame measured from its aim, as if it were a screen frame.
      aimFps: paced ? (k * 1000) / aimTotal : null,
      slowestOver: paced ? slowestOver : null,
      // Paced now: the newest frame was (the window unfocused at present), whatever the window holds.
      pacedNow: count > 0 && aims[(head - 1 + capacity) % capacity] > 0,
      onTime,
      stutters: k ? countAfter(stutterAt, stutterCount, clock - MINUTE_MS) : null,
      slowest: k ? slowest : null,
      script: k ? workTotal / k : null,
      ticks: span >= 1000 ? (countAfter(tickAt, tickCount, now - RECENT_MS) * 1000) / span : null,
      spark,
    };
  }

  // The session so far, one row per phase in the order first drawn, and the time hidden.
  function summary(now) {
    const rows = [...phases].map(([phase, p]) => {
      const median = histogramPercentile(p.hist, p.frames, 0.5, p.max);
      return {
        phase,
        minutes: p.ms / MINUTE_MS,
        frames: p.frames,
        medianFps: median ? 1000 / median : null,
        p95Ms: histogramPercentile(p.hist, p.frames, 0.95, p.max),
        slowestMs: p.max,
        stuttersPerMin: p.ms ? p.stutters / (p.ms / MINUTE_MS) : 0,
        scriptMs: p.frames ? p.work / p.frames : null,
      };
    });
    const hiddenNow = hiddenMs + (hidden ? now - hiddenSince : 0);
    return { rows, hiddenMinutes: hiddenNow / MINUTE_MS, hiddenTicksPerSec: hiddenNow >= 1000 ? (hiddenTicks * 1000) / hiddenNow : null };
  }

  return { frame, tick, visibility, recent, summary };
}

const clockText = (minutes) => {
  const s = Math.round(minutes * 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const num = (v, digits = 0) => (v === null || v === undefined ? '-' : v.toFixed(digits));

// The record as plain text, to paste to an agent.
export function formatSummary({ rows, hiddenMinutes, hiddenTicksPerSec }) {
  const head = ['phase', 'time', 'median fps', 'p95 ms', 'slowest ms', 'stutters/min', 'script ms'];
  const body = rows.map((r) => [r.phase, clockText(r.minutes), num(r.medianFps), num(r.p95Ms, 1), num(r.slowestMs), num(r.stuttersPerMin, 1), num(r.scriptMs, 2)]);
  const widths = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => cells.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join('  ');
  const out = [line(head), ...body.map(line)];
  if (!rows.length) out.push('(no frames drawn yet)');
  out.push(`hidden: ${clockText(hiddenMinutes)}${hiddenTicksPerSec === null ? '' : `, ticks ${hiddenTicksPerSec.toFixed(1)}/s`}`);
  return out.join('\n');
}
