import { describe, expect, it, vi } from "vitest";
import { isBot, isCustomMatch } from "../countedGames";
import { computeFrequentTeammates } from "../matchAnalytics";
import type { MatchDetail } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const detail = (gameId: number, extra: Partial<MatchDetail> = {}): MatchDetail => ({
  gameId,
  gameCreation: gameId,
  gameDuration: 1800,
  queueId: 420,
  gameMode: "CLASSIC",
  platformId: "TR1",
  participants: [1, 2, 3].map((participantId) => ({ participantId, teamId: 100, championId: 1, stats: { win: true } }) as MatchDetail["participants"][number]),
  participantIdentities: [
    ["me", "Me", "TR1"],
    ["friend", "Friend", "TR1"],
    ["bot-1", "Malphite", "BOT"],
  ].map(([puuid, gameName, tagLine], i) => ({ participantId: i + 1, player: { puuid: puuid!, gameName: gameName!, tagLine: tagLine!, profileIcon: 1, platformId: "TR1" } })),
  ...extra,
});

describe("matches that count", () => {
  it("knows custom games and the Practice Tool", () => {
    expect(isCustomMatch({ queueId: 420, gameMode: "CLASSIC", gameType: "MATCHED_GAME" })).toBe(false);
    expect(isCustomMatch({ queueId: 420, gameMode: "CLASSIC", gameType: "CUSTOM_GAME" })).toBe(true);
    expect(isCustomMatch({ queueId: 3140, gameMode: "PRACTICETOOL" })).toBe(true);
    expect(isCustomMatch({ queueId: 3270, gameMode: "KIWI" })).toBe(true);
    expect(isCustomMatch({ queueId: 2400, gameMode: "KIWI" })).toBe(false);
  });
  it("knows a bot", () => {
    expect(isBot({ puuid: "x", tagLine: "BOT" })).toBe(true);
    expect(isBot({ puuid: "00000000-0000-0000-0000-000000000000", tagLine: "" })).toBe(true);
    expect(isBot({ puuid: "abc", tagLine: "TR1" })).toBe(false);
    expect(isBot({})).toBe(false);
  });
  it("counts neither bots nor custom games among the players played with", () => {
    const list = computeFrequentTeammates([detail(1), detail(2), detail(3, { queueId: 3140 }), detail(4, { gameType: "CUSTOM_GAME" })], "me");
    expect(list.map((p) => [p.puuid, p.games])).toEqual([["friend", 2]]);
  });
});
