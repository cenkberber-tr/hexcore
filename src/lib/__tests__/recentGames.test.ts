import { describe, expect, it } from "vitest";
import { joinRecent, onlyPlayer, recentChampions, RECENT } from "@/lib/recentGames";
import type { MatchDetail, MatchGame } from "@/lib/types";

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
  it("counts champions over the games the client's short list leaves out, each game once", async () => {
    const own = [{ gameId: 9, gameCreation: 90, participants: [{ championId: 1 }] }] as unknown as MatchGame[];
    const row = (id: number, championId: number) => ({ id, at: id * 10, championId, queueId: 420, seconds: 1800, win: true, kills: 0, deaths: 0, assists: 0 });
    const more = async () => ({ rows: [row(9, 1), row(8, 2), row(7, 2)], raw: 3 });
    expect((await recentChampions(own, "me", more)).map((g) => g.championId)).toEqual([1, 2, 2]);
    // The service not answering leaves the client's own.
    expect(await recentChampions(own, "me", () => Promise.reject(new Error("no")))).toHaveLength(1);
  });
});
