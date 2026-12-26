// Whose numbers an outside source's answer holds: the player's own, this season's, or nobody's.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { buildSeasonLpSeries, fetchExternalSeasonSummary, normalizeOpggV3Games, normalizeUggProfile, opggPlayer } from "@/lib/externalProfile";
import type { MatchGame } from "@/lib/types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), isTauri: () => false }));
const answer = vi.mocked(invoke);
beforeEach(() => void answer.mockReset());
afterEach(() => void vi.useRealTimers());

it("takes OP.GG's answer only for the Riot ID that was asked for", async () => {
  answer.mockResolvedValue({ puuid: "p", game_name: "Hide on bush", tagline: "KR1" });
  expect(await opggPlayer("KR", "hideonbush", "kr1")).toMatchObject({ puuid: "p" });
  expect(await opggPlayer("KR", "Hide on bush", "KR2")).toBeNull();
  expect(await opggPlayer("KR", "Hide on bushes", "KR1")).toBeNull();
  answer.mockResolvedValue({ puuid: "t", game_name: "IŞIK", tagline: "TR1" });
  expect(await opggPlayer("TR", "ışık", "tr1")).toMatchObject({ puuid: "t" });
});

it("never shows U.GG's last-season rank as today's", () => {
  const rank = { queueType: "ranked_solo_5x5", tier: "DIAMOND", rank: "I", lp: 40, wins: 9, losses: 8 };
  const raw = { profileInit: { playerInfo: { riotUserName: "A", riotTagLine: "B" } }, ranksCurrent: { rankScores: [] }, ranksPrev: { rankScores: [rank] } };
  expect(normalizeUggProfile(raw, { gameName: "A", tagLine: "B", platformId: "TR1" })?.soloQueue).toBeUndefined();
});

it("skips a match the player isn't found in", () => {
  const row = (puuid: string, champion_id: number) => ({ champion_id, team_key: "BLUE", summoner: { puuid, game_name: puuid, tagline: "X" } });
  const game = (id: string, ...rows: unknown[]) => ({ id, created_at: "2026-11-01T10:00:00Z", game_length_second: 1800, participants: rows });
  const focus = { puuid: "me", gameName: "me", tagLine: "X", platformId: "TR1" };
  const { items } = normalizeOpggV3Games([game("a", row("x", 1), row("me", 2)), game("b", row("x", 1), row("y", 3)), game("c", row("alone", 4))], focus);
  expect(items.map((i) => i.game.participants[0]!.championId)).toEqual([2, 4]);
});

it("keeps this season's LP curve in the first days of January", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2027, 0, 4, 12));
  const game = (at: number, win: boolean) => ({ gameId: at, queueId: 420, gameCreation: at, gameDuration: 1800, participants: [{ championId: 1, stats: { win } }] }) as unknown as MatchGame;
  const games = [game(new Date(2026, 11, 20).getTime(), true), game(new Date(2026, 11, 28).getTime(), false), game(new Date(2027, 0, 3).getTime(), true)];
  const rank = { queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", leaguePoints: 50, wins: 2, losses: 1, isProvisional: false };
  const { points } = buildSeasonLpSeries({ selectedSeasonKey: "current", games, currentRank: rank });
  expect(points.filter((p) => p.win !== undefined)).toHaveLength(3);
});

it("reads a season summary again after a while, and at once when asked to", async () => {
  vi.useFakeTimers();
  let play = 10;
  answer.mockImplementation(async () => ({ most_champions: { play, win: 5, lose: 5, champion_stats: [{ id: 1, play, win: 5, lose: 5 }] } }));
  const total = async (fresh?: boolean) => (await fetchExternalSeasonSummary("someone", "TR1", undefined, fresh))?.totalGames;
  expect(await total()).toBe(10);
  play = 11;
  expect(await total()).toBe(10);
  expect(await total(true)).toBe(11);
  play = 12;
  vi.advanceTimersByTime(6 * 60_000);
  expect(await total()).toBe(12);
});
