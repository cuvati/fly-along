// The flight's clock. Browsers stop animation frames in hidden tabs, so the flight is
// driven by a timer (scene1/tick-worker.js: worker timers keep running in hidden tabs)
// and the real time elapsed between ticks. A long gap means the computer slept: a pause,
// never as time flown.
//
// Time control: at ×2 or ×4 the flight runs faster. The gap check is on real time; the flight
// time (real × rate) is split into the same 0.1 s steps, just more of them per tick, so the
// flight model behaves exactly as at ×1.
export const MAX_GAP = 10; // seconds, real
export const STEP = 0.1; // seconds per simulation step
export const SPEEDS = [1, 2, 4];

// Splits real elapsed seconds into simulation steps of at most `step`, `rate` times as much flight time.
export function stepsFor(elapsed, { maxGap = MAX_GAP, step = STEP, rate = 1 } = {}) {
  if (!(elapsed > 0) || elapsed > maxGap) return [];
  const steps = [];
  let left = elapsed * rate;
  while (left > 1e-9) {
    const s = Math.min(step, left);
    steps.push(s);
    left -= s;
  }
  return steps;
}

// now() returns seconds. take() returns the steps to simulate since the last take.
// setRate(n): ×1, ×2 or ×4 from now on; rate() says which.
// threwAway(): whether the last take threw a gap away (over maxGap: time not flown, src/slept.js says so).
export function createClock(now = () => performance.now() / 1000, opts = {}) {
  let last = null;
  let rate = 1;
  let thrown = false;
  const maxGap = opts.maxGap ?? MAX_GAP;
  return {
    take() {
      const t = now();
      const steps = last === null ? [] : stepsFor(t - last, { ...opts, rate });
      thrown = last !== null && t - last > maxGap;
      last = t;
      return steps;
    },
    reset() { last = now(); thrown = false; },
    threwAway: () => thrown,
    setRate(n) {
      if (!SPEEDS.includes(n)) throw new Error(`Unknown speed ×${n}: ${SPEEDS.map((s) => `×${s}`).join(', ')}`);
      // From the next take (at most a tick, 0.1 s, away) the flight runs at the new rate.
      rate = n;
    },
    rate: () => rate,
  };
}

// And it stays there: from the glide slope captured (or a flight joined already on it) to the end of
// the landing roll (down to taxi speed, or taxiing in), ×2 and ×4 can't be chosen, or the approach's
// talk falls behind again ("One thousand" came after the touchdown with ×4 pressed again on final).
// The other speeds come back once the roll is over. s: the aircraft's state (src/systems.js).
export const ROLL_OVER_KT = 25;
// A special flight's go-around (src/systems.js startGoAround) is as busy: from it until the thrust
// comes back to climb (the go-around's first minute: flaps, gear, the Tower, the turn), ×1 too.
// And with the talk running behind the aircraft on the arrival (talkBehind: a player there but slow to answer at
// ×2 or ×4, or nobody there and the tab held back, src/systems.js tickTalkBehind), from there on, before the
// glide slope is called.
export const normalOnly = (s) => (Boolean(s?.onGlide) || Boolean(s?.talkBehind) || (Boolean(s?.missed) && s.thrust === 'toga')) && !(s.touchdown && !s.airborne && (s.speed <= ROLL_OVER_KT || s.taxiing));

// On final, the flight goes back to ×1 by itself (Remy, 11 Nov), as flight simulators do near the
// ground: at ×2 or ×4 the approach's talk (the tower, gear and flaps, the landing checklist, the
// height calls) takes its real time and can't fit before touchdown, so the aircraft landed before
// the screenplay got there. Final is the glide slope captured (onGlide, set by the screenplay's
// "Glide slope"); from there everything is said at its moment, as at ×1, and until the landing
// roll is over ×2 and ×4 can't be chosen again (normalOnly, above).
// update(onGlide), once a tick: true at the tick the glide slope is captured, when to drop to ×1.
// The first update (and the first after reset(), at a new flight or a jump) only learns where we
// are: a flight started or a jump landed on the glide doesn't count.
export function createFinalGate() {
  let was = null;
  return {
    update(onGlide) {
      const now = Boolean(onGlide);
      const captured = was === false && now;
      was = now;
      return captured;
    },
    // A new flight or a jump: the next update learns where we are again.
    reset() { was = null; },
  };
}
