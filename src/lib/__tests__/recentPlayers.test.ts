import { describe, expect, it } from "vitest";
import { recentPlayers, type RecentPlayer } from "@/lib/recentPlayers";

const p = (puuid: string, day: number, more: Partial<RecentPlayer> = {}): RecentPlayer => ({
  puuid,
  summonerId: day,
  gameName: puuid,
  tagLine: "TR1",
  championId: 1,
  gameId: day,
  gameCreationDate: `2026-12-${String(day).padStart(2, "0")}T18:00:00.000Z`,
  ...more,
});
const none = new Set<string>();
const ids = (list: RecentPlayer[]) => list.map((x) => x.puuid);

describe("recently played players", () => {
  it("lists the newest game first, whatever order the client gives", () => {
    expect(ids(recentPlayers([p("a", 7), p("b", 11), p("c", 8)], none, none).played)).toEqual(["b", "c", "a"]);
  });

  it("lists a player once, by their newest game", () => {
    const { played } = recentPlayers([p("a", 7, { championId: 5 }), p("b", 8), p("a", 11, { championId: 29 })], none, none);
    expect(ids(played)).toEqual(["a", "b"]);
    expect(played[0]!.championId).toBe(29);
  });

  it("leaves out hidden players and those without a name", () => {
    expect(ids(recentPlayers([p("friend", 7), p("b", 7), p("anon", 7, { gameName: "" })], new Set(["friend"]), none).played)).toEqual(["b"]);
  });

  it("puts honored players in their own group", () => {
    const r = recentPlayers([p("a", 7), p("b", 8)], none, new Set(["a", "gone"]));
    expect([ids(r.honored), ids(r.played)]).toEqual([["a"], ["b"]]);
  });

  it("has nothing to show without an answer", () => {
    expect(recentPlayers(undefined, none, none)).toEqual({ honored: [], played: [] });
  });
});
