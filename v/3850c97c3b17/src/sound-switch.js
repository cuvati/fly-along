// The browser's sound stopped (the pause) and started again, one request at a time. Chrome can lose its way when a stop
// and a start overlap (Esc three times in quick succession, 25 Dec 2026: 9 of 51 tries in the real page): the context
// says 'running' but its clock never moves again, so the whole flight falls silent and a line being said never ends;
// asking it to run again changes nothing. So a request the other way waits until the one on its way has answered, and
// only the latest wish is then asked for.
//
// A request that never answers (a start the browser refuses until the player clicks) holds up the next for waitMs at most.
export const SWITCH_WAIT_MS = 1000;

// ctx: the AudioContext. suspend() and resume() ask at once when nothing the other way is on its way, and give the
// browser's own promise; else a promise that settles once the wish is asked for, or overtaken by a later one.
export function createSoundSwitch(ctx, { waitMs = SWITCH_WAIT_MS } = {}) {
  let going = null; // the latest request on its way: { to, over }
  let next = null; // the wish waiting for it, the other way: { to, asked, tell }

  function ask(to) {
    const answer = to === 'running' ? ctx.resume() : ctx.suspend();
    let timer = null;
    const mine = { to };
    mine.over = Promise.race([
      Promise.resolve(answer).catch(() => {}),
      new Promise((r) => { timer = setTimeout(r, waitMs); }),
    ]).then(() => {
      clearTimeout(timer);
      if (going !== mine) return;
      going = null;
      const wish = next;
      next = null;
      if (wish) wish.tell(ctx.state === 'closed' ? undefined : ask(wish.to));
    });
    going = mine;
    return answer;
  }

  function want(to) {
    if (!going) return ask(to);
    if (going.to === to) {
      // Back to what is on its way: the wish in between is dropped. Asked again all the same (this click may be what
      // the browser was waiting for): the same way twice does no harm.
      next?.tell();
      next = null;
      return ask(to);
    }
    if (!next) {
      let tell;
      const asked = new Promise((r) => { tell = r; });
      next = { to, asked, tell };
    }
    return next.asked;
  }

  return { suspend: () => want('suspended'), resume: () => want('running') };
}
