// Requests the client never answered: it was busy, stuck or closing (error.rs, `Http`). What the Rust
// side says about them is for a log, with an address in it; the UI has a text of its own (lib/format).

export const NO_ANSWER = "The client did not answer";
/** How a request that got no answer at all begins, the client's or a website's. */
export const UNSENT = "Request to the client failed";

export const wentUnanswered = (e: unknown): boolean => (e instanceof Error ? e.message : String(e)).startsWith(UNSENT);

/** The path without the query and without ids (they name other players). */
export const plainPath = (path: string): string =>
  path
    .split("?")[0]!
    .split("/")
    .map((s) => (/\d{4,}|[0-9a-f]{8}-|%40|@/i.test(s) || s.length > 40 ? "*" : s))
    .join("/");

/** A stuck client leaves dozens unanswered: one line in this time, the rest are counted. */
const EVERY_MS = 5000;
let loggedAt = -Infinity;
let unlogged = 0;

export function noAnswerLog(method: string, path: string, ms: number, log: (s: string) => void, now = performance.now()) {
  if (now - loggedAt < EVERY_MS) {
    unlogged++;
    return;
  }
  log(`no answer from the client: ${method} ${plainPath(path)} after ${Math.round(ms)} ms${unlogged ? ` (and ${unlogged} more before it)` : ""}`);
  loggedAt = now;
  unlogged = 0;
}
