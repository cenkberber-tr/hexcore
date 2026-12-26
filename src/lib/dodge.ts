// Leave champion select ("dodge").
//  - The client's own POST /lol-lobby-team-builder/champ-select/v1/session/quit is used
//    (tested on patch 16.23). A custom game can also be left by closing the lobby.
//  - Some modes (e.g. ARAM, ARAM: Mayhem) hide the quit button (session.showQuitButton false)
//    and the server refuses that call there. Those are left by asking the client to quit
//    through its own API (POST /process-control/v1/process/quit), the same as closing it with
//    its X button: it signs out of League on the way, and that ends champion select for you
//    (seen in a real ARAM: Mayhem queue, Dec 2026: after reopening, the client was out of
//    champion select and could queue again). Killing the processes does NOT work: there is no
//    sign-out, the server waits for you to reconnect, and the game starts with you late or
//    AFK. So the client is never killed for this. It's reopened through the Riot Client.
// Each step is checked against the gameflow phase, since calls can answer
// with an error yet go through (or fail for a moment at phase changes).
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "./lcu";
import { t } from "@/i18n";
import type { ChampSelectSession } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const inChampSelect = async () => (await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null)) === "ChampSelect";

/** You only watch it: leaving costs nothing and needs no question. */
export const isWatching = (s: ChampSelectSession | null | undefined): boolean =>
  !!s && (!!s.isSpectating || (s.myTeam.length + s.theirTeam.length > 0 && !s.myTeam.some((p) => p.cellId === s.localPlayerCellId)));

/** How this champion select is left: the client's quit call, or closing the client ("hidden": no quit button). */
export type DodgeMethod = "quit" | "hidden";
export const dodgeMethod = (s: ChampSelectSession | null | undefined): DodgeMethod =>
  !s || s.showQuitButton !== false || s.isCustomGame || isWatching(s) ? "quit" : "hidden";

/** Runs one way of leaving; true once champion select is over. */
async function attempt(run: () => Promise<unknown>, tries = 5): Promise<{ left: boolean; error?: unknown }> {
  let error: unknown;
  try {
    await run();
  } catch (e) {
    error = e;
  }
  // Give the client a moment to move on before checking.
  for (let i = 0; i < tries; i++) {
    await sleep(300);
    if (!(await inChampSelect())) return { left: true };
  }
  return { left: false, error };
}

export interface DodgeResult {
  /** "close": the client was closed to leave, and is being reopened. */
  method: "quit" | "close";
  /** With "close": reopening the client failed (it has to be opened by hand). */
  reopenError?: unknown;
}

/** Closes the client the way its X button does (signing out of League), then reopens it. */
async function closeClient(): Promise<DodgeResult> {
  // The client may drop the connection while answering: that still means it's quitting.
  await lcu.post("/process-control/v1/process/quit").catch(() => undefined);
  try {
    await invoke("league_relaunch_after_quit");
    return { method: "close" };
  } catch (e) {
    const msg = String((e as { message?: unknown })?.message ?? e);
    if (msg.includes("LEAGUE_STILL_RUNNING")) throw new Error(t("The client didn't close."));
    return { method: "close", reopenError: e };
  }
}

export async function dodgeChampSelect(): Promise<DodgeResult> {
  if (!(await inChampSelect())) return { method: "quit" };
  const session = await lcu.get<ChampSelectSession>("/lol-champ-select/v1/session").catch(() => null);
  const hidden = dodgeMethod(session) === "hidden";

  const quit = () => lcu.post("/lol-lobby-team-builder/champ-select/v1/session/quit");
  const watching = isWatching(session);
  // Watching: the call of the client's own button there, then the one that ends watching a game.
  const steps: (() => Promise<unknown>)[] = watching
    ? [() => lcu.post("/lol-lobby/v1/lobby/custom/cancel-champ-select"), () => lcu.post("/lol-gameflow/v1/spectate/quit"), quit]
    : [quit];
  if (session?.isCustomGame && !watching) steps.push(() => lcu.del("/lol-lobby/v2/lobby"));

  let lastError: unknown = new Error(t("Champion select didn't end."));
  for (const step of steps) {
    // Where the quit button is hidden the call is expected to fail: don't wait long on it.
    const r = await attempt(step, hidden ? 2 : 5);
    if (r.left) return { method: "quit" };
    if (r.error) lastError = r.error;
  }
  if (hidden) return closeClient();
  throw lastError;
}
