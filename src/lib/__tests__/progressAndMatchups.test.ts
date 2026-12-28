import { describe, expect, it, vi } from "vitest";
import { extremes, laneGames, matchupsOf } from "../matchups";
import { progressOf, trendOf } from "../progress";
import type { MatchDetail, MatchGame } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const at = (month: number, day: number, year = 2026) => new Date(year, month - 1, day, 12).getTime();
const game = (when: number, win: boolean, stats: object = {}, more: Partial<MatchGame> = {}): MatchGame =>
  ({ gameId: when, gameCreation: when, gameDuration: 1800, gameMode: "CLASSIC", queueId: 420, mapId: 11, participants: [{ championId: 1, stats: { win, kills: 4, deaths: 4, assists: 4, totalMinionsKilled: 180, neutralMinionsKilled: 0, visionScore: 30, totalDamageDealtToChampions: 18000, ...stats } }], ...more }) as unknown as MatchGame;

describe("progress from week to week", () => {
  it("groups by weeks from Monday and keeps the ones without a game", () => {
    // Monday 2 and Sunday 8 November 2026 are one week; the next game is two weeks on.
    const p = progressOf([game(at(11, 23), true), game(at(11, 2), true), game(at(11, 8), false)], "wins");
    expect(p.by).toBe("week");
    expect(p.steps.map((s) => [s.games, s.wins, s.own])).toEqual([[2, 1, 50], [0, 0, null], [0, 0, null], [1, 1, 100]]);
    expect(p.steps[1]!.line).toBe(50);
    expect(p.now).toBeCloseTo(66.67, 1);
  });
  it("goes by months past a year", () => {
    const p = progressOf([game(at(1, 5, 2025), true), game(at(11, 2), true)], "kda");
    expect([p.by, p.steps.length, p.now]).toEqual(["month", 23, 2]);
  });
  it("counts minions on the Rift only, and no remakes", () => {
    const p = progressOf([game(at(11, 2), true), game(at(11, 3), true, { totalMinionsKilled: 10 }, { mapId: 12 }), game(at(11, 4), true, { totalMinionsKilled: 0 }, { gameDuration: 100 })], "cs");
    expect([p.now, p.steps[0]!.games]).toEqual([6, 2]);
  });
  it("calls fewer deaths better", () => {
    const p = progressOf([game(at(9, 1), true, { deaths: 9 }), game(at(11, 23), true, { deaths: 3 })], "deaths");
    expect(trendOf(p, "deaths")).toBe(1);
    expect(trendOf(progressOf([], "deaths"), "deaths")).toBe(0);
  });
});

const met = (id: number, enemy: number, win: boolean, more: Partial<MatchDetail> = {}, enemyLane = "TOP"): MatchDetail => {
  const p = (participantId: number, teamId: number, championId: number, teamPosition: string, goldEarned: number, w: boolean) => ({ participantId, teamId, championId, stats: { win: w, kills: 3, deaths: 2, assists: 1, goldEarned, totalMinionsKilled: goldEarned / 100, neutralMinionsKilled: 0, teamPosition } });
  return {
    gameId: id, gameCreation: id, gameDuration: 1800, queueId: 420, gameMode: "CLASSIC", platformId: "TR1",
    participants: [p(1, 100, 10, "TOP", 12000, win), p(2, 200, enemy, enemyLane, 9000, !win), p(3, 200, 99, "JUNGLE", 9000, !win)],
    participantIdentities: [{ participantId: 1, player: { puuid: "me", gameName: "Me", tagLine: "TR1", profileIcon: 1, platformId: "TR1" } }],
    ...more,
  } as unknown as MatchDetail;
};

describe("matchups", () => {
  const me = { puuid: "me" };
  it("finds who stood opposite, with the gold and minion lead", () => {
    const [m] = matchupsOf(laneGames([met(1, 50, true), met(2, 50, false)], me).games);
    expect(m).toMatchObject({ enemy: 50, games: 2, wins: 1, winRate: 50, kda: 2, gold: 3000, cs: 1 });
    expect(m!.list.map((g) => g.game.gameId)).toEqual([2, 1]);
  });
  it("leaves out custom games, other maps and games where nobody or two stood opposite", () => {
    const list = [met(1, 50, true, { queueId: 3140 }), met(2, 50, true, { gameMode: "ARAM", queueId: 450 }), met(3, 50, true, {}, ""), met(4, 50, true, { gameDuration: 200 })];
    const two = met(5, 50, true);
    two.participants[2]!.stats.teamPosition = "TOP";
    expect(laneGames([...list, two], me)).toEqual({ games: [], unknown: 2 });
  });
  it("doesn't let three lucky games beat a long record, and names nobody for two", () => {
    const run = (enemy: number, wins: number, losses: number, from: number) => Array.from({ length: wins + losses }, (_, i) => met(from + i, enemy, i < wins));
    const { best, worst } = extremes(matchupsOf(laneGames([...run(1, 14, 2, 0), ...run(2, 3, 0, 100), ...run(3, 0, 5, 200), ...run(4, 0, 2, 300), ...run(5, 2, 8, 400)], me).games));
    expect(best.map((m) => m.enemy)).toEqual([1, 2]);
    expect(worst.map((m) => m.enemy).sort()).toEqual([3, 5]);
  });
});
