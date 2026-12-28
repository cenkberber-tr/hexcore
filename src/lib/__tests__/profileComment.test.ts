import { describe, expect, it, vi } from "vitest";
import { profileComment } from "../profileComment";
import type { MatchGame } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

let at = 1000;
const game = (win: boolean, championId = 1, stats: Record<string, unknown> = {}, more: Partial<MatchGame> = {}): MatchGame =>
  ({
    gameId: at, gameCreation: at--, gameDuration: 1500, gameMode: "CLASSIC", queueId: 420, mapId: 11,
    participants: [{ championId, spell1Id: 4, spell2Id: 14, stats: { win, kills: 5, deaths: 6, assists: 5, totalMinionsKilled: 150, neutralMinionsKilled: 0, visionScore: 20, teamPosition: "TOP", teamId: 100, ...stats } }],
    ...more,
  }) as unknown as MatchGame;
/** Wins and losses by turns, newest first. */
const mixed = (n: number, champion = 1, stats = {}, more = {}) => Array.from({ length: n }, (_, i) => game(i % 2 === 0, champion, stats, more));

describe("the short comment on a profile", () => {
  it("says nothing on too few games, remakes left out", () => {
    expect(profileComment([...mixed(9), game(true, 1, {}, { gameDuration: 200 })])).toEqual({ games: 9, strong: null, weak: null, trend: null });
  });
  it("finds nothing special in an even player", () => {
    const c = profileComment(mixed(20));
    expect([c.strong, c.weak, c.trend?.id]).toEqual([null, null, "steady"]);
  });
  it("names the champion that goes best and the one that goes worst", () => {
    const c = profileComment([...mixed(20), ...Array.from({ length: 10 }, (_, i) => game(i > 0, 7)), ...Array.from({ length: 10 }, (_, i) => game(i === 0, 8))]);
    expect(c.strong).toMatchObject({ id: "champion", championId: 7, n: 10, value: 90 });
    expect(c.weak).toMatchObject({ id: "champion", championId: 8, n: 10, value: 10 });
  });
  it("sees many deaths and weak farming, but not in ARAM", () => {
    expect(profileComment(mixed(20, 1, { deaths: 9 })).weak).toMatchObject({ id: "deaths", value: 9 });
    expect(profileComment(mixed(20, 1, { totalMinionsKilled: 80 })).weak?.id).toBe("cs");
    expect(profileComment(mixed(20, 1, { deaths: 12, totalMinionsKilled: 20 }, { mapId: 12, queueId: 450, gameMode: "ARAM" })).weak).toBeNull();
  });
  it("follows the last games, whatever order they come in", () => {
    const list = [...Array.from({ length: 12 }, (_, i) => game(i % 4 !== 3)), ...Array.from({ length: 12 }, (_, i) => game(i % 4 === 3))];
    expect(profileComment([...list].reverse()).trend).toMatchObject({ id: "up", n: 12, value: 75, other: 25 });
    expect(profileComment([...Array.from({ length: 5 }, () => game(false)), ...mixed(10)].map((g, i) => ({ ...g, gameCreation: 500 - i }))).trend).toMatchObject({ id: "loss-streak", n: 5 });
  });
  it("keeps short and long games to one of the two sentences", () => {
    const c = profileComment([...Array.from({ length: 12 }, (_, i) => game(i % 6 !== 0, 1, { totalMinionsKilled: 220 }, { gameDuration: 2200 })), ...Array.from({ length: 12 }, (_, i) => game(i % 6 === 0))]);
    expect(c.strong?.id).toBe("long");
    expect(c.weak).toBeNull();
  });
});
