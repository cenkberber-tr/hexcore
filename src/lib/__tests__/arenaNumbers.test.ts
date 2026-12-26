import { expect, it } from "vitest";
import { computeGameInsights } from "@/lib/playerProfileAnalytics";
import { matchDetailToSummary } from "@/lib/seasonMatchLoader";
import type { MatchDetail } from "@/lib/types";

const match = (gameMode: string, queueId: number): MatchDetail =>
  ({
    gameId: queueId, gameCreation: 1, gameDuration: 1200, gameMode, queueId, platformId: "TR1",
    participants: [1, 2, 3].map((n) => ({ participantId: n, teamId: 100, championId: n, stats: { win: true, kills: 4, deaths: 1, assists: 2, totalDamageDealtToChampions: 1000 * n } })),
    participantIdentities: [1, 2, 3].map((n) => ({ participantId: n, player: { puuid: `p${n}`, gameName: `P${n}`, tagLine: "T" } })),
  }) as unknown as MatchDetail;

it("knows the map of every mode", () => {
  const map = (mode: string, queue: number) => matchDetailToSummary(match(mode, queue), { puuid: "p1" })?.mapId;
  expect([map("CLASSIC", 420), map("ARURF", 900), map("KIWI", 3270), map("ARAM", 720), map("CHERRY", 1750), map("BRAWL", 2300), map("", 450)]).toEqual([11, 11, 12, 12, 30, 35, 12]);
});

it("shows no kill participation in Arena, where the halves of the lobby are no team", () => {
  const kp = (mode: string, queue: number) => {
    const d = match(mode, queue);
    return computeGameInsights(matchDetailToSummary(d, { puuid: "p1" })!, d, "p1").killParticipation;
  };
  expect([kp("CLASSIC", 420), kp("CHERRY", 1750)]).toEqual([50, null]);
});
