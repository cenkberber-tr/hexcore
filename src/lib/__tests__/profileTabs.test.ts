import { describe, expect, it } from "vitest";
import type { ClientItem } from "../itemSets";
import { itemKind, loadoutsOf } from "../loadouts";
import { sittingsOf, spans, timesOf } from "../playTimes";
import { bestMate, teamsOf } from "../teammates";
import type { MatchDetail, MatchGame, MatchParticipantStats } from "../types";

const HOUR = 3_600_000;
const stats = (win: boolean, over: Partial<MatchParticipantStats> = {}) => ({ win, kills: 5, deaths: 2, assists: 5, ...over }) as MatchParticipantStats;
const game = (at: number, win: boolean, over: Partial<MatchParticipantStats> = {}, minutes = 30): MatchGame => ({
  gameId: at, gameCreation: at, gameDuration: minutes * 60, gameMode: "CLASSIC", queueId: 420, mapId: 11, participants: [{ championId: 1, spell1Id: 14, spell2Id: 4, stats: stats(win, over) }],
});
const person = (n: number, puuid: string, gameName = puuid) => ({ participantId: n, player: { gameName, tagLine: "TR1", puuid, profileIcon: 1, platformId: "TR1" } });
const detail = (id: number, win: boolean, mates: [puuid: string, champion: number, name?: string][], over: Partial<MatchDetail> = {}): MatchDetail => ({
  gameId: id, gameDuration: 1800, gameCreation: id * HOUR, queueId: 420, gameMode: "CLASSIC", platformId: "TR1",
  participants: [{ participantId: 1, teamId: 100, championId: 10, stats: stats(win) }, ...mates.map(([, c], i) => ({ participantId: i + 2, teamId: 100, championId: c, stats: stats(win) })), { participantId: 9, teamId: 200, championId: 99, stats: stats(!win) }],
  participantIdentities: [person(1, "me"), ...mates.map(([p, , n], i) => person(i + 2, p, n)), person(9, "foe")],
  ...over,
});

describe("teammates", () => {
  const list = [detail(1, true, [["ali", 20]]), detail(2, true, [["ext:ali#tr1", 20, "ali"]]), detail(3, true, [["ali", 21]]), detail(4, false, [["x", 5]]), detail(5, false, []), detail(6, false, [["foe", 7]], { queueId: 0 })];
  const teams = teamsOf(list, { puuid: "me" });
  it("counts one person once, by id or by name, and leaves strangers and custom games out", () => {
    expect(teams.mates.map((m) => [m.key, m.games, m.winRate, m.without])).toEqual([["ali", 3, 100, 0]]);
    expect(teams.mates[0]!.pairs[0]).toEqual({ mine: 10, theirs: 20, games: 2, wins: 2 });
  });
  it("tells games with a teammate from those without", () => {
    expect([teams.together, teams.alone, teams.total]).toEqual([{ games: 3, wins: 3 }, { games: 2, wins: 0 }, { games: 5, wins: 3 }]);
    // Three games are too few to call somebody the best.
    expect(bestMate(teams)).toBeNull();
  });
});

describe("hours", () => {
  it("puts games on the clock, Monday first", () => {
    const monday = new Date(2026, 11, 28, 21, 15).getTime();
    const t = timesOf([game(monday, true), game(monday + 60_000, false), game(monday, true, {}, 3)]);
    expect([t.grid[0]![21], t.days[0], t.games]).toEqual([{ games: 2, wins: 1 }, { games: 2, wins: 1 }, 2]);
  });
  it("names the best and the worst hours only when they differ", () => {
    const at = (h: number, i: number) => new Date(2026, 11, 1 + i, h).getTime();
    const good = Array.from({ length: 12 }, (_, i) => game(at(20, i), i < 9));
    const bad = Array.from({ length: 12 }, (_, i) => game(at(3, i), i < 3));
    const s = spans(timesOf([...good, ...bad]));
    expect([s.best!.wins, s.worst!.wins]).toEqual([9, 3]);
    expect(spans(timesOf([]))).toEqual({ best: null, worst: null });
  });
  it("splits games into sittings and follows a run of defeats", () => {
    const at = (min: number) => 1e12 + min * 60_000;
    const s = sittingsOf([game(at(0), false), game(at(40), false), game(at(80), true), game(at(600), true)]);
    expect([s.count, s.longest, s.average]).toEqual([2, 3, 2]);
    expect([s.nth[0], s.nth[2], s.afterLoss, s.afterTwo, s.afterWin]).toEqual([{ games: 2, wins: 1 }, { games: 1, wins: 1 }, { games: 2, wins: 1 }, { games: 1, wins: 1 }, { games: 0, wins: 0 }]);
  });
});

describe("items and runes", () => {
  const item = (id: number, over: Partial<ClientItem>): ClientItem => ({ id, name: `${id}`, description: "", active: false, inStore: true, from: [1], to: [], categories: [], maxStacks: 1, requiredChampion: "", requiredAlly: "", priceTotal: 3000, displayInItemSets: true, iconPath: "", ...over });
  const byId = new Map([item(1, { from: [], to: [3], priceTotal: 1100 }), item(3, {}), item(4, { categories: ["Boots"], priceTotal: 1100 }), item(5, { categories: ["Consumable"] }), item(6, { to: [7], priceTotal: 3000 }), item(7, { inStore: false, priceTotal: 5500 }), item(103, { name: "3" })].map((i) => [i.id, i]));
  it("knows a finished item from a part, a potion and boots", () => {
    expect([1, 3, 4, 5, 6].map((id) => itemKind(byId.get(id), byId))).toEqual([null, "full", "boots", null, "full"]);
    expect(itemKind(undefined, byId)).toBeNull();
  });
  it("counts each once a game and leaves games without items out", () => {
    const l = loadoutsOf([game(1, true, { item0: 3, item1: 3, item2: 4, item3: 1, perk0: 8005, perkSubStyle: 8100 }), game(2, false, { item0: 103, perk0: 8005, perkSubStyle: 8100 }), game(3, true)], byId);
    expect([l.withItems, l.withRunes]).toEqual([2, 2]);
    expect(l.items).toEqual([{ id: 3, other: 0, games: 2, wins: 1, winRate: 50 }]);
    expect(l.boots[0]).toMatchObject({ id: 4, games: 1 });
    expect(l.runes[0]).toMatchObject({ id: 8005, other: 8100, games: 2, winRate: 50 });
    expect(l.spells[0]).toMatchObject({ id: 4, other: 14, games: 3 });
  });
});
