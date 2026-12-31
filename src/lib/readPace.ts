// The client sometimes stops answering for a while and then goes on by itself. Reads sent to it
// meanwhile only pile up, and hold the few places the Rust side has (client.rs, MAX_CONNECTIONS),
// so that a click waits behind them. So reads leave some places free, and while the client is
// silent only one more goes at a time: its answer lets the rest go on.

/** Reads on their way at once; the Rust side's other places are for what the player does. */
export const MAX_READS = 8;
/** With something asked and nothing answered for this long, the client counts as stuck. */
export const SILENT_MS = 3000;

export function readPace(now: () => number = () => performance.now()) {
  const waiting: (() => void)[] = [];
  const asked = new Set<{ at: number }>();
  let reads = 0;
  let probing = false;
  let stuck = false;
  let heardAt = -Infinity;

  const silent = () => {
    if (stuck) return true;
    let oldest = Infinity;
    for (const a of asked) oldest = Math.min(oldest, a.at);
    return now() - Math.max(oldest, heardAt) > SILENT_MS;
  };
  const mayGo = () => (silent() ? !probing : reads < MAX_READS);
  const pump = () => {
    while (waiting.length && mayGo()) waiting.shift()!();
  };

  /** Sends it when it may go. `unanswered` tells a missing answer from any other error. */
  return async function paced<T>(read: boolean, send: () => Promise<T>, unanswered: (e: unknown) => boolean): Promise<T> {
    let probe = false;
    if (read) {
      // Its place is taken as it is let go, before the next one is looked at.
      const take = () => {
        reads++;
        probe = silent();
        if (probe) probing = true;
      };
      if (!waiting.length && mayGo()) take();
      else
        await new Promise<void>((go) => {
          waiting.push(() => {
            take();
            go();
          });
          pump();
        });
    }
    const mine = { at: now() };
    asked.add(mine);
    const heard = () => {
      stuck = false;
      heardAt = now();
    };
    try {
      const answer = await send();
      heard();
      return answer;
    } catch (e) {
      if (!unanswered(e)) heard();
      // One slow request among others that were answered says nothing about the client.
      else if (heardAt < mine.at) stuck = true;
      throw e;
    } finally {
      asked.delete(mine);
      if (read) reads--;
      if (probe) probing = false;
      pump();
    }
  };
}
