import { describe, expect, it } from "vitest";
import { joinRecent, onlyPlayer, RECENT } from "@/lib/recentGames";
import type { MatchDetail } from "@/lib/types";

const g = (gameId: number, from = "client") => ({ gameId, gameCreation: gameId * 10, from });

describe("the last games", () => {
  it("fills a short list from the client up, newest first and each game once", () => {
    const all = joinRecent([g(30), g(29)], Array.from({ length: 25 }, (_, i) => g(30 - i, "service")));
    expect(all).toHaveLength(RECENT);
    expect(all.map((x) => x.gameId)).toEqual(Array.from({ length: RECENT }, (_, i) => 30 - i));
    expect(all.slice(0, 3).map((x) => x.from)).toEqual(["client", "client", "service"]);
  });
  it("leaves only the asked player in a whole game", () => {
    const detail = { gameId: 1, endOfGameResult: "x", participants: [{ participantId: 1, championId: 5 }, { participantId: 2, championId: 6 }], participantIdentities: [{ participantId: 1, player: { puuid: "a" } }, { participantId: 2, player: { puuid: "b" } }] } as unknown as MatchDetail;
    expect(onlyPlayer(detail, "b")).toMatchObject({ gameId: 1, endOfGameResult: "x", participants: [{ championId: 6 }] });
    expect(onlyPlayer(detail, "c")).toBeNull();
    expect(onlyPlayer(null, "a")).toBeNull();
  });
});
