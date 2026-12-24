// Reading some client paths makes the client send an event for them (GET /lol-yourshop/v1/status
// does), so a query that asks again on that event would never stop. An event that comes with the
// query's own read and says the same as the one before it is such an echo, and is passed over.
import type { LcuEvent } from "@/lib/lcu";

/** How long after an answer its echo can still arrive (ms). */
const ECHO_MS = 1000;

export function echoGuard(now: () => number = () => performance.now()) {
  let reading = 0;
  let endedAt = -Infinity;
  const last = new Map<string, string>();
  return {
    started: () => void reading++,
    ended: () => {
      reading = Math.max(0, reading - 1);
      endedAt = now();
    },
    isEcho(e: LcuEvent): boolean {
      if (reading === 0 && now() - endedAt > ECHO_MS) {
        last.delete(e.uri);
        return false;
      }
      const said = `${e.eventType}${JSON.stringify(e.data)}`;
      const same = last.get(e.uri) === said;
      last.set(e.uri, said);
      return same;
    },
  };
}
