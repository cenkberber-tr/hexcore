import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dodgeChampSelect, dodgeMethod, isWatching } from "@/lib/dodge";
import { lcu } from "@/lib/lcu";
import type { ChampSelectSession } from "@/lib/types";

const session = (more: Partial<ChampSelectSession>) => ({ localPlayerCellId: 0, myTeam: [{ cellId: 0 }], theirTeam: [{ cellId: 5 }], ...more }) as ChampSelectSession;
const watched = session({ localPlayerCellId: -1, isCustomGame: true, isSpectating: true });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("tells watching from playing", () => {
  expect([isWatching(watched), isWatching(session({ localPlayerCellId: -1 })), isWatching(session({})), isWatching(null)]).toEqual([true, true, false, false]);
  // Never the way out that closes the client.
  expect(dodgeMethod(session({ isSpectating: true, showQuitButton: false }))).toBe("quit");
});

async function leave(s: ChampSelectSession, works: string) {
  let phase = "ChampSelect";
  const sent: string[] = [];
  vi.spyOn(lcu, "get").mockImplementation((async (path: string) => (path.endsWith("phase") ? phase : s)) as never);
  const send = (async (path: string) => {
    sent.push(path);
    if (path !== works) throw new Error("404");
    phase = "None";
  }) as never;
  vi.spyOn(lcu, "post").mockImplementation(send);
  vi.spyOn(lcu, "del").mockImplementation(send);
  const done = dodgeChampSelect();
  await vi.runAllTimersAsync();
  await done;
  return sent;
}

it("stops watching with the client's own call, and asks for no lobby", async () => {
  const own = "/lol-lobby/v1/lobby/custom/cancel-champ-select";
  expect(await leave(watched, own)).toEqual([own]);
  expect(await leave(watched, "/lol-gameflow/v1/spectate/quit")).toEqual([own, "/lol-gameflow/v1/spectate/quit"]);
  const quit = "/lol-lobby-team-builder/champ-select/v1/session/quit";
  expect(await leave(session({}), quit)).toEqual([quit]);
});

it("closes the client where it has no way out, and leaves it closed", async () => {
  const quit = "/lol-lobby-team-builder/champ-select/v1/session/quit";
  const close = "/process-control/v1/process/quit";
  expect(dodgeMethod(session({ showQuitButton: false }))).toBe("hidden");
  expect(await leave(session({ showQuitButton: false }), close)).toEqual([quit, close]);
});
