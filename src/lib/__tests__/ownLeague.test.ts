import { describe, expect, it } from "vitest";
import { cutoffs, leagueRows, type LadderEntry } from "@/lib/leaderboards";

const row = (next?: "up" | "down"): LadderEntry => ({ position: 1, puuid: "p", riotId: null, leaguePoints: 0, wins: 0, losses: 0, next });

describe("own league", () => {
  const league = { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", divisions: [{ division: "II", tier: "DIAMOND", standings: [{ puuid: "b", position: 2, leaguePoints: 40, wins: 9, positionDelta: -1 }, { puuid: "a", position: 1, leaguePoints: 90, wins: 5 }, { position: 3 }] }] };
  it("lists your division in order, without rows nobody can be found for", () => {
    expect(leagueRows(league, "II").map((r) => [r.position, r.puuid, r.leaguePoints, r.moved])).toEqual([
      [1, "a", 90, undefined],
      [2, "b", 40, -1],
    ]);
  });
  it("has nothing for a division that isn't yours, or without a league", () => {
    expect(leagueRows(league, "IV")).toEqual([]);
    expect(leagueRows(undefined, "II")).toEqual([]);
  });
});

describe("cutoffs", () => {
  it("draws no lines when nobody moves", () => expect(cutoffs([row(), row()])).toEqual({ up: null, down: null }));
  it("puts them after the last to go up and before the first to go down", () => {
    expect(cutoffs([row("up"), row("up"), row(), row("down")])).toEqual({ up: 1, down: 3 });
  });
});
