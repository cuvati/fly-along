// Sounds we make ourselves: raw samples (Float32Array), so they are original and licence-free.
const TAU = Math.PI * 2;

function random(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; };
}

function normalise(a, target = 0.8) {
  const p = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  if (p > 0) for (let i = 0; i < a.length; i++) a[i] *= target / p;
  return a;
}

function fadeEdges(a, sr, seconds) {
  const n = Math.min(Math.floor(sr * seconds), Math.floor(a.length / 2));
  for (let i = 0; i < n; i++) { a[i] *= i / n; a[a.length - 1 - i] *= i / n; }
  return a;
}

function tone(sr, partials, seconds, decay) {
  const out = new Float32Array(Math.floor(sr * seconds));
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.005) * Math.exp(-t * decay);
    let v = 0;
    for (const [f, amp] of partials) v += amp * Math.sin(TAU * f * t);
    out[i] = v * env;
  }
  return out;
}

export function renderHiLoChime(sr) {
  const hi = tone(sr, [[1046, 1], [2093, 0.3]], 0.7, 3.5);
  const lo = tone(sr, [[784, 1], [1568, 0.3]], 1.2, 2.5);
  const out = new Float32Array(Math.floor(sr * 1.9));
  out.set(hi, 0);
  out.set(lo.subarray(0, out.length - hi.length), hi.length);
  return normalise(fadeEdges(out, sr, 0.01));
}

// The single high chime of a cabin call to the flight deck.
export function renderCabinCall(sr) {
  return normalise(fadeEdges(tone(sr, [[1175, 1], [2350, 0.25]], 1.4, 2.8), sr, 0.01));
}

// A passenger pressing a call button, heard faintly from the flight deck: one soft, short ding at
// about 800 Hz, gentler and lower than the cabin's call to the flight deck (renderCabinCall),
// so a random one in the background is never taken for a call to us.
export function renderPaxChime(sr) {
  const out = new Float32Array(Math.floor(sr * 0.8));
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const env = smooth(t / 0.02) * Math.exp(-t * 6);
    out[i] = (Math.sin(TAU * 800 * t) + 0.12 * Math.sin(TAU * 1600 * t)) * env;
  }
  return normalise(fadeTail(out, sr, 0.05), 0.4);
}

// A soft rising two-note chime that calls the player back. Original to this project, not an aircraft sound.
export function renderCallbackChime(sr) {
  const a = tone(sr, [[660, 1], [1320, 0.15]], 0.5, 4);
  const b = tone(sr, [[880, 1], [1760, 0.15]], 1.1, 2.5);
  const out = new Float32Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return normalise(fadeEdges(out, sr, 0.01), 0.6);
}

export function renderThump(sr) {
  // A centreline light under the nose wheel: a deep body (58 Hz, dropping a little as it lands),
  // its octave so laptop speakers carry it too, and a short, dull knock of the tyre on the fitting.
  const out = new Float32Array(Math.floor(sr * 0.16));
  const rnd = random(5);
  const aKnock = 1 - Math.exp(-TAU * 320 / sr);
  let knock = 0;
  let knock2 = 0;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    phase += (TAU * (58 + 14 * Math.exp(-t * 35))) / sr;
    knock += aKnock * (rnd() - knock);
    knock2 += aKnock * (knock - knock2);
    out[i] = Math.sin(phase) * Math.exp(-t * 26) + Math.sin(2 * phase) * 0.6 * Math.exp(-t * 30) + knock2 * 2.5 * Math.exp(-t * 90);
  }
  return normalise(fadeEdges(out, sr, 0.002), 0.8);
}

// A radio knob detent: a tiny filtered click, about 25 ms. Much softer than a switch.
export function renderKnobTick(sr) {
  const out = new Float32Array(Math.floor(sr * 0.025));
  const rnd = random(13);
  const aHi = 1 - Math.exp(-TAU * 5000 / sr);
  const aLo = 1 - Math.exp(-TAU * 1200 / sr);
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = rnd();
    hi += aHi * (w - hi);
    lo += aLo * (w - lo);
    // band-passed noise (difference of two low-passes) plus a faint plastic ping
    out[i] = ((hi - lo) * 1.6 + Math.sin(TAU * 2600 * t) * 0.35) * Math.exp(-t * 320);
  }
  const n = Math.floor(sr * 0.004); // fade the tail to silence
  for (let i = 0; i < n; i++) out[out.length - 1 - i] *= i / n;
  return normalise(out, 0.6);
}

export function renderNoise(sr, seconds, colour = 'white', seed = 7) {
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(seed);
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const w = rnd();
    if (colour === 'brown') { last = (last + 0.02 * w) / 1.02; out[i] = last; } else out[i] = w;
  }
  return normalise(fadeEdges(out, sr, 0.02), 0.7);
}

export function softClipCurve(amount, n = 1024) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(amount * x) / Math.tanh(amount);
  }
  return curve;
}

// A heavy mechanical clunk added into out at t0: a low body whose pitch drops a little, with a
// short metallic click on top (click: how much). The gear's locks and doors.
function gearClunk(out, sr, rnd, t0, freq, amp, decay, click) {
  for (let i = Math.floor(t0 * sr); i < out.length; i++) {
    const t = i / sr - t0;
    if (t > 0.6) break;
    const body = Math.sin(TAU * (freq + 25 * Math.exp(-t * 30)) * t) * Math.exp(-t * decay);
    const metal = (Math.sin(TAU * 1900 * t) * 0.5 + Math.sin(TAU * 3100 * t) * 0.3 + rnd() * 0.4) * Math.exp(-t * 90) * click;
    out[i] += amp * (body + metal);
  }
}

// Gear retraction, about 7 s: opening clunk, hydraulic whine with a rising band, uplock clunk, door-close thump.
export function renderGearUp(sr) {
  const out = new Float32Array(Math.floor(sr * 7));
  const rnd = random(11);
  let lp1 = 0;
  let lp2 = 0;
  let phase = 0;
  const clunk = (t0, freq, amp, decay, click) => gearClunk(out, sr, rnd, t0, freq, amp, decay, click);
  clunk(0, 52, 1.0, 11, 0.45);
  clunk(5.6, 58, 0.7, 14, 0.35);
  clunk(6.2, 45, 0.4, 16, 0.1);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    if (t < 0.15 || t > 5.6) continue;
    const env = Math.min(1, (t - 0.15) / 0.5) * Math.min(1, (5.6 - t) / 0.6);
    const u = (t - 0.15) / 5.45;
    // band-passed rush: difference of two low-passes whose cut-offs rise with time
    const a1 = 1 - Math.exp(-TAU * (300 + 1500 * u) / sr);
    const a2 = 1 - Math.exp(-TAU * (150 + 700 * u) / sr);
    const w = rnd();
    lp1 += a1 * (w - lp1);
    lp2 += a2 * (w - lp2);
    phase += (TAU * (240 + 260 * u)) / sr; // the motor whine
    out[i] += env * ((lp1 - lp2) * 0.8 + Math.sin(phase) * 0.06 + Math.sin(phase * 2) * 0.03);
  }
  return normalise(fadeEdges(out, sr, 0.003));
}

// ---- Quiet cockpit life: small sounds, all made here so they are original and licence-free. ----

// A struck resonance: rings the input through a two-pole filter at freq, dying away at `decay`
// per second (a small panel, a cup, a print head). A single impulse rings at about its own size,
// whatever the sample rate.
function resonate(input, sr, freq, decay) {
  const out = new Float32Array(input.length);
  const w = (TAU * freq) / sr;
  const r = Math.exp(-decay / sr);
  const c1 = 2 * r * Math.cos(w);
  const c2 = -r * r;
  const g = Math.sin(w);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const y = input[i] * g + c1 * y1 + c2 * y2;
    out[i] = y;
    y2 = y1;
    y1 = y;
  }
  return out;
}

// Adds b into a, starting at `seconds`, scaled by gain.
function mixIn(a, b, sr, seconds, gain = 1) {
  const start = Math.floor(sr * seconds);
  for (let i = 0; i < b.length && start + i < a.length; i++) a[start + i] += b[i] * gain;
  return a;
}

// Fades only the tail to silence (a click keeps its sharp start).
function fadeTail(a, sr, seconds) {
  const n = Math.min(Math.floor(sr * seconds), a.length);
  for (let i = 0; i < n; i++) a[a.length - 1 - i] *= i / n;
  return a;
}

// A small, short knock: a burst of noise ringing a resonance, the way a plastic or metal part sounds.
function tick(sr, rnd, freq, decay, seconds = 0.06) {
  const burst = new Float32Array(Math.floor(sr * seconds));
  const n = Math.max(2, Math.floor(sr * 0.0015));
  for (let i = 0; i < n; i++) burst[i] = rnd() * (1 - i / n);
  return resonate(burst, sr, freq, decay);
}

const smooth = (x) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };

// The flaps' hydraulic motors (power control unit), heard muffled through the cockpit floor and
// structure: a low hum that spins up, runs steady at about 230 Hz (with a soft second harmonic and a
// deeper rumble an octave under) and winds down. The high gear whine is gone and the fluid hiss is
// only a low, dull rush; the mix also puts a low-pass at about 600 Hz over it.
// seconds: how long the flaps travel (about 4 s per position).
export function renderFlapsMotor(sr, seconds = 5) {
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(17);
  const rise = Math.min(0.9, seconds / 3);
  const fall = Math.min(1.1, seconds / 3);
  const aRush = 1 - Math.exp(-TAU * 380 / sr);
  const aLo = 1 - Math.exp(-TAU * 90 / sr);
  let rush = 0;
  let rush2 = 0;
  let lo = 0;
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const spin = smooth(t / rise) * smooth((seconds - t) / fall);
    const f = 230 * (0.6 + 0.4 * spin) * (1 + 0.003 * Math.sin(TAU * 4.7 * t));
    phase += (TAU * f) / sr;
    const hum = Math.sin(phase) * 0.6 + Math.sin(2 * phase) * 0.14 + Math.sin(0.5 * phase) * 0.45;
    const w = rnd();
    rush += aRush * (w - rush);
    rush2 += aRush * (rush - rush2);
    lo += aLo * (w - lo);
    const dull = (rush2 - lo) * 2.2 + lo * 1.2; // fluid rushing, heard through the structure
    out[i] = spin ** 1.3 * (hum * 0.85 + dull * (0.4 + 0.3 * spin));
  }
  return normalise(fadeEdges(out, sr, 0.02), 0.7);
}

// Turbulence: a short burst of small clicks, a trim panel or a cup holder ticking in its mount.
export function renderRattle(sr, seed = 21) {
  const out = new Float32Array(Math.floor(sr * 0.45));
  const rnd = random(seed);
  const u = () => (rnd() + 1) / 2; // 0..1
  let t = 0.005 + u() * 0.02;
  const count = 6 + Math.floor(u() * 6);
  for (let k = 0; k < count && t < 0.36; k++) {
    const metal = u() < 0.25;
    const freq = metal ? 900 + u() * 400 : 1800 + u() * 2000;
    const amp = (0.4 + u() * 0.6) * (1 - (0.5 * k) / count);
    mixIn(out, tick(sr, rnd, freq, metal ? 140 : 260 + u() * 260), sr, t, amp);
    t += 0.008 + u() * 0.05;
  }
  return normalise(fadeTail(out, sr, 0.03), 0.6);
}

// Turbulence: the airframe and the panels flexing, a low groan that swells and fades.
export function renderCreak(sr, seed = 31) {
  const seconds = 1.2;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(seed);
  let low = 0;
  let band = 0;
  let brown = 0;
  let slip = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / seconds;
    const arc = Math.sin(Math.PI * u);
    const centre = 190 + 230 * arc - 60 * u; // the sweep up and back down
    // stick-slip: the parts grip and slip a few dozen times a second
    slip += (35 + 35 * arc) / sr;
    const pulse = slip >= 1 ? (slip -= 1, 1 + rnd() * 0.4) : 0;
    brown = (brown + 0.05 * rnd()) / 1.05;
    const x = brown * 6 + pulse * 0.8;
    const F = 2 * Math.sin((Math.PI * centre) / sr);
    const high = x - low - 0.25 * band; // a narrow (Q 4) state-variable band-pass
    band += F * high;
    low += F * band;
    out[i] = band * smooth(u / 0.25) * smooth((1 - u) / 0.35);
  }
  return normalise(fadeEdges(out, sr, 0.02), 0.6);
}

// A ballpoint pen clicked: the press, then the softer release.
export function renderPenClick(sr) {
  const out = new Float32Array(Math.floor(sr * 0.18));
  const rnd = random(37);
  mixIn(out, tick(sr, rnd, 3400, 700, 0.05), sr, 0.002, 1);
  mixIn(out, tick(sr, rnd, 4300, 900, 0.05), sr, 0.002, 0.4);
  mixIn(out, tick(sr, rnd, 3900, 800, 0.05), sr, 0.072, 0.55);
  return normalise(fadeTail(out, sr, 0.02), 0.5);
}

// A page of the flight folder turned: a soft swish of paper with a little crinkle.
export function renderPageTurn(sr, seed = 41) {
  const seconds = 0.7;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(seed);
  let lp1 = 0;
  let lp2 = 0;
  let soft = 0;
  const aSoft = 1 - Math.exp(-TAU * 4500 / sr);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / seconds;
    const centre = 1100 + 1500 * Math.sin(Math.PI * Math.min(1, u * 1.4));
    const a1 = 1 - Math.exp(-TAU * Math.min(centre * 1.6, sr * 0.4) / sr);
    const a2 = 1 - Math.exp(-TAU * (centre * 0.55) / sr);
    const w = rnd();
    lp1 += a1 * (w - lp1);
    lp2 += a2 * (w - lp2);
    const env = smooth(u / 0.35) * Math.exp(-Math.max(0, u - 0.35) * 6);
    const crinkle = rnd() > 0.996 ? 1 + 2 * Math.abs(rnd()) : 1; // grains of the paper's edge
    soft += aSoft * ((lp1 - lp2) * crinkle - soft);
    out[i] = soft * env;
  }
  return normalise(fadeEdges(out, sr, 0.01), 0.5);
}

// A coffee cup set down on its tray: two light ceramic taps, a high bell-like ring that dies fast.
export function renderCupClink(sr) {
  const out = new Float32Array(Math.floor(sr * 0.6));
  const first = tone(sr, [[2350, 1], [4280, 0.45], [6120, 0.2], [310, 0.15]], 0.5, 22);
  const second = tone(sr, [[2410, 1], [4400, 0.35], [6250, 0.15]], 0.45, 26);
  mixIn(out, first, sr, 0, 1);
  mixIn(out, second, sr, 0.085, 0.55);
  return normalise(fadeTail(out, sr, 0.04), 0.5);
}

// A seat moved or leaned on: the leather and the seat rails creaking briefly, with a fabric rustle.
export function renderSeatCreak(sr, seed = 51) {
  const seconds = 0.9;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(seed);
  const pulses = new Float32Array(out.length);
  let slip = 0;
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    slip += (55 + 85 * Math.sin(Math.PI * u) + 8 * rnd()) / sr;
    if (slip >= 1) { slip -= 1; pulses[i] = 0.6 + 0.4 * rnd(); }
  }
  const leather = resonate(pulses, sr, 720, 90);
  const rail = resonate(pulses, sr, 1450, 160);
  let lp1 = 0;
  let lp2 = 0;
  const a1 = 1 - Math.exp(-TAU * 2500 / sr);
  const a2 = 1 - Math.exp(-TAU * 600 / sr);
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    const w = rnd();
    lp1 += a1 * (w - lp1);
    lp2 += a2 * (w - lp2);
    const env = smooth(u / 0.2) * smooth((1 - u) / 0.4);
    out[i] = (leather[i] * 0.45 + rail[i] * 0.15 + (lp1 - lp2) * 0.5) * env;
  }
  return normalise(fadeEdges(out, sr, 0.01), 0.5);
}

// The cockpit door's buzzer when the cabin crew asks to come in: a square-ish 400 Hz buzz, softened.
export function renderDoorBuzzer(sr) {
  const seconds = 0.8;
  const out = new Float32Array(Math.floor(sr * seconds));
  const a = 1 - Math.exp(-TAU * 2800 / sr);
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const raw = Math.tanh(3.5 * Math.sin(TAU * 400 * t)) + 0.15 * Math.sin(TAU * 800 * t);
    lp += a * (raw - lp);
    out[i] = lp * Math.min(1, t / 0.008) * Math.min(1, (seconds - t) / 0.025);
  }
  return normalise(out, 0.6);
}

// The cockpit door unlocking: the latch's solenoid clicks, then the door's thunk as it opens.
export function renderDoorUnlock(sr) {
  const out = new Float32Array(Math.floor(sr * 0.6));
  const rnd = random(57);
  mixIn(out, tick(sr, rnd, 2800, 220, 0.1), sr, 0.002, 0.7);
  mixIn(out, tick(sr, rnd, 4100, 300, 0.1), sr, 0.002, 0.35);
  const thunk = new Float32Array(Math.floor(sr * 0.35));
  for (let i = 0; i < thunk.length; i++) {
    const t = i / sr;
    thunk[i] = Math.sin(TAU * (80 + 30 * Math.exp(-t * 40)) * t) * Math.exp(-t * 22)
      + Math.sin(TAU * 410 * t) * Math.exp(-t * 70) * 0.3 + (t < 0.004 ? rnd() * 0.3 : 0);
  }
  mixIn(out, thunk, sr, 0.19, 1);
  return normalise(fadeTail(out, sr, 0.04), 0.7);
}

// The ACARS printer: a dot-matrix head chattering across a few lines, the paper stepping between them.
export function renderAcarsPrinter(sr, seed = 61) {
  const seconds = 4;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(seed);
  const u = () => (rnd() + 1) / 2;
  const strikes = new Float32Array(out.length);
  const feed = new Float32Array(out.length);
  let t = 0.12;
  while (t < seconds - 0.4) {
    // One printed line: characters of about 12 ms, a column of pins struck every 1.4 ms, some blanks.
    const end = Math.min(seconds - 0.25, t + 0.22 + u() * 0.25);
    while (t < end) {
      const blank = u() < 0.15;
      const charEnd = t + 0.012;
      for (; t < charEnd; t += 0.0014 * (0.9 + 0.2 * u())) {
        if (!blank && u() > 0.2) strikes[Math.floor(t * sr)] += 0.4 + 0.6 * u();
      }
    }
    // The paper steps up a line: a short whirr of the feed motor.
    const feedEnd = Math.min(seconds - 0.2, t + 0.07);
    for (let i = Math.floor(t * sr); i < feedEnd * sr; i++) {
      const s = i / sr - t;
      feed[i] = Math.tanh(2 * Math.sin(TAU * 260 * s)) * Math.sin((Math.PI * s) / 0.07);
    }
    t = feedEnd + 0.03 + u() * 0.05;
  }
  const head = resonate(strikes, sr, 2600, 900);
  const body = resonate(strikes, sr, 1100, 400);
  for (let i = 0; i < out.length; i++) out[i] = head[i] * 0.5 + body[i] * 0.3 + feed[i] * 0.2;
  return normalise(fadeEdges(out, sr, 0.01), 0.55);
}

// ---- The approach and the landing ----

// One-pole low-pass coefficient for a cut-off frequency.
const onePole = (sr, f) => 1 - Math.exp(-TAU * Math.min(f, sr * 0.45) / sr);

// The autopilot disconnect warning, 1.5 s: the "cavalry charge" of the real alert, made from scratch.
// A bugle call climbing G4 C5 E5 G5, then the top note struck again and held. Each note is a blend of
// a sawtooth and a square wave (a stack of harmonics, the odd ones stronger) whose brightness flares on
// the quick attack, with a little vibrato once it is held; the whole is band-limited to about
// 350 Hz - 3.8 kHz like a cockpit loudspeaker, with a bump around 1.4 kHz, and pushed into light saturation.
export const AP_DISCONNECT_NOTES = [
  // [start s, length s, Hz]
  [0, 0.11, 392.0], [0.13, 0.11, 523.25], [0.26, 0.11, 659.26], [0.39, 0.16, 783.99], [0.6, 0.16, 783.99], [0.81, 0.6, 783.99],
];
export function renderApDisconnect(sr) {
  const seconds = 1.5;
  const out = new Float32Array(Math.floor(sr * seconds));
  for (const [start, length, f0] of AP_DISCONNECT_NOTES) {
    const first = Math.floor(start * sr);
    const n = Math.min(out.length - first, Math.floor(length * sr));
    const harmonics = Math.max(1, Math.floor(Math.min(6000, sr * 0.45) / f0));
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const vibrato = 1 + 0.006 * Math.sin(TAU * 5.5 * t) * smooth((t - 0.1) / 0.2);
      phase += (TAU * f0 * vibrato) / sr;
      const bright = 0.55 + 0.35 * Math.exp(-t / 0.05); // the blat of the attack
      let v = 0;
      let amp = 1;
      for (let k = 1; k <= harmonics; k++) {
        const saw = 1 / k;
        const square = k % 2 ? 1 / k : 0;
        v += (0.5 * saw + 0.5 * square) * amp * Math.sin(k * phase);
        amp *= bright ** 0.5;
      }
      const env = smooth(t / 0.008) * (0.8 + 0.2 * Math.exp(-t / 0.06)) * smooth((length - t) / 0.025);
      out[first + i] += v * env;
    }
  }
  // Cockpit-speaker band: high-pass 350 Hz, low-pass 3.8 kHz, a bump near 1.4 kHz.
  const aHp = onePole(sr, 350);
  const aLp = onePole(sr, 3800);
  const aMid = onePole(sr, 1700);
  const aMidLo = onePole(sr, 1100);
  let hp = 0;
  let lp1 = 0;
  let lp2 = 0;
  let m1 = 0;
  let m2 = 0;
  for (let i = 0; i < out.length; i++) {
    hp += aHp * (out[i] - hp);
    const x = out[i] - hp;
    lp1 += aLp * (x - lp1);
    lp2 += aLp * (lp1 - lp2);
    m1 += aMid * (lp2 - m1);
    m2 += aMidLo * (lp2 - m2);
    out[i] = lp2 + 1.2 * (m1 - m2);
  }
  normalise(out, 0.7);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(1.4 * out[i]);
  return normalise(fadeEdges(out, sr, 0.004), 0.8);
}

// Gear extension, about 7.5 s: the uplocks release with a clunk and the doors open, the gear runs
// down on its hydraulics (a rush whose band falls, and a falling whine, the reverse of gear-up)
// while the airflow over the wheels grows into a low rumble, then the heavy downlock thump and the
// lighter clunk of the doors closing. The rumble fades at the end, where audio's own gear-down
// airflow takes over.
const WIND_GAIN = 7; // the airflow rumble: 4 until 11 Nov
const WIND_CAP = 0.5;
export function renderGearDown(sr) {
  const seconds = 7.5;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(19);
  gearClunk(out, sr, rnd, 0, 60, 0.9, 12, 0.5); // uplocks release
  gearClunk(out, sr, rnd, 0.11, 72, 0.4, 18, 0.3); // the doors swing open
  gearClunk(out, sr, rnd, 5.0, 44, 0.85, 8, 0.3); // downlock
  gearClunk(out, sr, rnd, 6.3, 55, 0.4, 16, 0.15); // doors close
  let lp1 = 0;
  let lp2 = 0;
  let low1 = 0;
  let low2 = 0;
  let phase = 0;
  const aLow = onePole(sr, 140);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = rnd();
    // the airflow rumble: twice low-passed noise, growing as the gear comes down into the wind
    low1 += aLow * (w - low1);
    low2 += aLow * (low1 - low2);
    const grow = smooth((t - 0.6) / 4.4);
    const fade = smooth((seconds - t) / 1.2);
    // +3 dB (Remy, 11 Nov: "slightly louder"), its rare peaks rounded off so the clunks still set the level
    out[i] += WIND_CAP * Math.tanh((low2 * WIND_GAIN * grow) / WIND_CAP) * fade;
    if (t < 0.2 || t > 5.0) continue;
    const env = Math.min(1, (t - 0.2) / 0.4) * Math.min(1, (5.0 - t) / 0.4);
    const u = (t - 0.2) / 4.8;
    lp1 += onePole(sr, 1500 - 900 * u) * (w - lp1);
    lp2 += onePole(sr, 700 - 450 * u) * (w - lp2);
    phase += (TAU * (310 - 90 * u)) / sr; // the motor whine, falling as the weight helps it down
    out[i] += env * ((lp1 - lp2) * 0.7 + Math.sin(phase) * 0.05 + Math.sin(phase * 2) * 0.025);
  }
  return normalise(fadeEdges(out, sr, 0.003));
}

// A tyre's spin-up chirp: a short squeal that slides down in pitch, with the scrub's noise ringing
// at about the same pitch. f0 to f1 Hz in about 60 ms.
function tyreChirp(sr, rnd, f0, f1) {
  const out = new Float32Array(Math.floor(sr * 0.12));
  const scrub = new Float32Array(out.length);
  for (let i = 0; i < out.length; i++) scrub[i] = rnd() * Math.exp(-(i / sr) * 50);
  const ring = resonate(scrub, sr, (f0 + f1) / 2, 300);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    phase += (TAU * (f1 + (f0 - f1) * Math.exp(-t / 0.03))) / sr;
    const env = smooth(t / 0.004) * Math.exp(-t * 55);
    out[i] = (Math.sin(phase) + 0.3 * Math.sin(2 * phase)) * env * 0.8 + ring[i] * 0.6;
  }
  return out;
}

// The main gear touching down, about 1.2 s: a heavy thump from each main gear a moment apart, the
// struts settling with a low rumble, and a short tyre chirp from each side as the wheels spin up
// (two chirps, slightly apart and at slightly different pitches).
export function renderTouchdown(sr) {
  const seconds = 1.2;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(23);
  const thump = (t0, freq, amp, knock) => {
    const a = onePole(sr, 380);
    let k1 = 0;
    let k2 = 0;
    for (let i = Math.floor(t0 * sr); i < out.length; i++) {
      const t = i / sr - t0;
      if (t > 0.8) break;
      k1 += a * (rnd() - k1);
      k2 += a * (k1 - k2);
      const body = Math.sin(TAU * (freq + 30 * Math.exp(-t * 25)) * t) * Math.exp(-t * 7);
      out[i] += amp * (body + k2 * 6 * knock * Math.exp(-t * 35));
    }
  };
  thump(0, 48, 1, 1);
  thump(0.07, 53, 0.7, 0.4);
  // the struts compressing and the airframe settling: a low rumble dying away
  let r1 = 0;
  let r2 = 0;
  const aR = onePole(sr, 200);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    r1 += aR * (rnd() - r1);
    r2 += aR * (r1 - r2);
    out[i] += r2 * 4 * smooth(t / 0.01) * Math.exp(-t * 4);
  }
  mixIn(out, tyreChirp(sr, rnd, 2100, 1500), sr, 0.005, 0.35);
  mixIn(out, tyreChirp(sr, rnd, 1900, 1350), sr, 0.1, 0.3);
  return normalise(fadeTail(fadeEdges(out, sr, 0.002), sr, 0.15), 0.8);
}

// The ground spoilers (or the speed brakes) deploying, about 1 s: a hydraulic thunk as the panels
// unlock and the actuators push, a hiss of fluid, then a short whoosh of air spilling over the
// raised panels, rising and falling away.
export function renderSpoilers(sr) {
  const seconds = 1;
  const out = new Float32Array(Math.floor(sr * seconds));
  const rnd = random(29);
  gearClunk(out, sr, rnd, 0, 85, 1, 20, 0.35);
  let h1 = 0;
  let h2 = 0;
  let lp1 = 0;
  let lp2 = 0;
  const aH1 = onePole(sr, 3500);
  const aH2 = onePole(sr, 1200);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = rnd();
    h1 += aH1 * (w - h1);
    h2 += aH2 * (w - h2);
    const hiss = (h1 - h2) * 0.5 * smooth(t / 0.01) * Math.exp(-t * 12);
    const u = Math.max(0, (t - 0.08) / 0.82);
    const centre = 350 + 750 * Math.sin(Math.PI * Math.min(1, u * 1.3));
    lp1 += onePole(sr, centre * 1.7) * (w - lp1);
    lp2 += onePole(sr, centre * 0.5) * (w - lp2);
    const whoosh = (lp1 - lp2) * 1.1 * smooth(u / 0.3) * smooth((1 - u) / 0.5);
    out[i] += hiss + whoosh;
  }
  return normalise(fadeEdges(out, sr, 0.003), 0.7);
}
