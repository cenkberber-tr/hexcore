import { describe, expect, it } from "vitest";
import { compareRows, kdaOf, numbersOf, sharedChampions, weekOf } from "@/lib/playerCompare";
import type { MatchGame } from "@/lib/types";

let id = 1;
const game = (at: number, win: boolean, championId = 1, kda: [number, number, number] = [5, 5, 5], more: Partial<MatchGame> = {}): MatchGame =>
  ({
    gameId: id++, gameCreation: at, gameDuration: 1800, gameMode: "CLASSIC", queueId: 420, mapId: 11,
    participants: [{ championId, spell1Id: 4, spell2Id: 14, stats: { win, kills: kda[0], deaths: kda[1], assists: kda[2], totalDamageDealtToChampions: 18000, totalMinionsKilled: 200, neutralMinionsKilled: 10, visionScore: 30, teamId: 100 } }],
    ...more,
  }) as unknown as MatchGame;

describe("comparing players", () => {
  it("counts per minute, minions only on the Rift, and no remakes", () => {
    const n = numbersOf([game(2, true), game(1, false, 1, [5, 5, 5], { mapId: 12, queueId: 450 }), game(0, false, 1, [0, 0, 0], { gameDuration: 200 })]);
    expect(n.summary.totalGames).toBe(2);
    expect(n.damage).toBe(600);
    expect(n.cs).toBe(7);
    expect(n.vision).toBe(1);
    expect(numbersOf([])).toMatchObject({ damage: null, cs: null, vision: null });
  });
  it("says who is ahead: fewer deaths are better, games are nobody's lead", () => {
    const a = numbersOf([game(1, true, 1, [10, 2, 5])]);
    const b = numbersOf([game(1, false, 1, [4, 6, 5]), game(0, false, 1, [4, 6, 5])]);
    const ahead = Object.fromEntries(compareRows(a, b).map((r) => [r.id, r.ahead]));
    expect(ahead).toMatchObject({ games: null, wins: 0, kda: 0, kills: 0, deaths: 0, assists: null, damage: null });
    expect(compareRows(a, numbersOf([]))[1]).toMatchObject({ ahead: null, values: [100, null] });
  });
  it("has a KDA without deaths", () => {
    expect(kdaOf(numbersOf([game(1, true, 1, [3, 0, 4])]).summary)).toBe(7);
    expect(kdaOf(numbersOf([]).summary)).toBeNull();
  });
  it("finds the champions both play", () => {
    const a = numbersOf([game(1, true, 1), game(2, true, 1), game(3, true, 2)]).summary;
    const b = numbersOf([game(1, true, 2), game(2, true, 1), game(3, false, 1), game(4, true, 9)]).summary;
    expect(sharedChampions(a, b).map((c) => [c.championId, c.rows[0].games, c.rows[1].games])).toEqual([[1, 2, 2], [2, 1, 1]]);
  });
});

describe("the week", () => {
  const now = new Date(2026, 11, 23, 15).getTime();
  const at = (daysAgo: number, hour = 12) => new Date(2026, 11, 23 - daysAgo, hour).getTime();
  it("splits by the calendar's days", () => {
    const w = weekOf([game(at(0), true), game(at(0, 1), false), game(at(6, 0), true), game(at(7, 23), true), game(at(13), false), game(at(14, 23), true)], now);
    expect(w.now.summary.totalGames).toBe(3);
    expect(w.before.summary.totalGames).toBe(2);
    expect(w.days).toHaveLength(7);
    expect(w.days[0]).toMatchObject({ wins: 1, losses: 0 });
    expect(w.days[6]).toMatchObject({ wins: 1, losses: 1 });
    expect(w.hours).toEqual([1.5, 1]);
  });
});
