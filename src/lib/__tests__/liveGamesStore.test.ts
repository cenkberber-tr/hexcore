import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { lcu } from "@/lib/lcu";
import type { GameflowSession } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { followMine, forgetMine, useLiveGames } from "@/stores/liveGames";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@/lib/lcu", () => ({ lcu: { get: vi.fn() }, isTauri: () => true }));
vi.mock("@/lib/externalProfile", async (original) => ({ ...(await original<object>()), resolveOpggPuuid: vi.fn(async () => "opgg-me") }));

/** Players p<from>… on champions from+1…; `known`: how many champions the client tells so far. */
const session = (gameId: number, queueId: number, gameMode: string, size: number, from = 0, known = size): GameflowSession => {
  const all = Array.from({ length: size }, (_, i) => ({ puuid: `p${from + i}`, championId: i < known ? from + i + 1 : 0, teamParticipantId: i + 1 }));
  return {
    phase: "InProgress",
    map: { id: gameMode === "CHERRY" ? 30 : 12 },
    gameData: { gameId, queue: { id: queueId, description: "", gameMode }, teamOne: all.slice(0, size / 2), teamTwo: all.slice(size / 2), playerChampionSelections: all.map((p) => ({ puuid: p.puuid, championId: p.championId, spell1Id: 4, spell2Id: 32 })) },
  } as unknown as GameflowSession;
};
const spectated = (size: number, from = 0, hidden: number[] = []) => ({
  queue_id: 2400,
  game_map: "HOWLING_ABYSS",
  participants: Array.from({ length: size }, (_, i) => i)
    .filter((i) => !hidden.includes(i))
    .map((i) => ({ team_key: i < size / 2 ? "BLUE" : "RED", champion_id: from + i + 1, summoner: { game_name: `n${from + i}`, tagline: "T" } })),
});

const failing = new Set<string>();
const asked = (puuid: string) => vi.mocked(lcu.get).mock.calls.filter(([path]) => path === `/lol-ranked/v1/ranked-stats/${puuid}`).length;
const names = () => useLiveGames.getState().mine?.players.map((p) => p.gameName);
let opgg: () => unknown = () => null;

describe("your own game", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    failing.clear();
    opgg = () => null;
    forgetMine();
    useConnection.setState({ status: { state: "connected" } as never });
    vi.mocked(invoke).mockImplementation(async (cmd) => (cmd === "opgg_live_game" ? opgg() : undefined));
    vi.mocked(lcu.get).mockImplementation(async (path: string) => {
      if (failing.delete(path)) throw new Error("busy");
      const puuid = path.split("/").pop()!;
      if (path.endsWith("current-summoner")) return { puuid: "p0", gameName: "n0", tagLine: "T" };
      if (path.endsWith("authorization")) return { currentPlatformId: "TR1" };
      if (path.includes("/summoners/puuid/")) return { gameName: `n${puuid.slice(1)}`, tagLine: "T", profileIconId: 1, summonerLevel: 30 };
      if (path.includes("/ranked-stats/")) return { queues: [] };
      throw new Error(`not asked for here: ${path}`);
    });
  });
  afterEach(() => {
    forgetMine();
    vi.useRealTimers();
  });

  it.each([
    ["ARAM: Mayhem", 2400, "KIWI", 10],
    ["Arena", 1750, "CHERRY", 18],
  ])("fills everyone in %s from the client alone", async (_, queueId, mode, size) => {
    void followMine(session(1, queueId, mode, size));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(names()).toEqual(Array.from({ length: size }, (_, i) => `n${i}`));
    expect(useLiveGames.getState()).toMatchObject({ filling: false });
    expect(useLiveGames.getState().mine!.players[0]!.me).toBe(true);
  });

  it("asks a busy client again", async () => {
    failing.add("/lol-summoner/v2/summoners/puuid/p3").add("/lol-ranked/v1/ranked-stats/p4");
    void followMine(session(1, 2400, "KIWI", 10));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(names()![3]).toBe("");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(names()![3]).toBe("n3");
    expect(useLiveGames.getState().mine!.players[4]!.ranks).toEqual({ solo: null, flex: null });
  });

  it("doesn't take OP.GG's last game for this one, and asks again", async () => {
    opgg = () => spectated(10, 50);
    void followMine(session(1, 2400, "KIWI", 10));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(names()).toEqual(Array.from({ length: 10 }, (_, i) => `n${i}`));
    opgg = () => spectated(10, 0, [7]);
    await vi.advanceTimersByTimeAsync(45_000);
    // Player 7 turns out to hide their name.
    expect(useLiveGames.getState().mine!.players[7]).toMatchObject({ gameName: "", championId: 8 });
    expect(useLiveGames.getState().mine!.players[7]!.puuid).toBeUndefined();
    expect(names()!.filter(Boolean)).toHaveLength(9);
  });

  it("never asks the client about who hides their name", async () => {
    opgg = () => spectated(10, 0, [7]);
    void followMine(session(1, 2400, "KIWI", 10));
    await vi.advanceTimersByTimeAsync(1_000);
    expect([asked("p6"), asked("p7")]).toEqual([1, 0]);
  });

  it("begins anew when the client tells more champions, not when it repeats itself", async () => {
    void followMine(session(1, 1750, "CHERRY", 18, 0, 5));
    await vi.advanceTimersByTimeAsync(1_000);
    void followMine(session(1, 1750, "CHERRY", 18));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useLiveGames.getState().mine!.players.map((p) => p.championId)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    const calls = vi.mocked(lcu.get).mock.calls.length;
    void followMine(session(1, 1750, "CHERRY", 18));
    void followMine(session(1, 1750, "CHERRY", 18, 0, 5));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vi.mocked(lcu.get).mock.calls.length).toBe(calls);
  });

  it("doesn't show the last game's players while the next one loads", async () => {
    const last = session(1, 2400, "KIWI", 10);
    void followMine(last);
    await vi.advanceTimersByTimeAsync(1_000);
    forgetMine(last);
    void followMine(last);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useLiveGames.getState().mine).toBeNull();
    void followMine(session(2, 1750, "CHERRY", 18, 20));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(useLiveGames.getState().mine).toMatchObject({ id: "2" });
  });

  it("logs what came without names or ids", async () => {
    void followMine(session(1, 1750, "CHERRY", 18));
    await vi.advanceTimersByTimeAsync(1_000);
    const lines = vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "plugin:log|log").map(([, a]) => (a as { message: string }).message);
    expect(lines.some((l) => l.includes("queue 1750 CHERRY") && l.includes("9 players"))).toBe(true);
    expect(lines.join(" ")).not.toMatch(/\bp\d|\bn\d/);
  });
});
