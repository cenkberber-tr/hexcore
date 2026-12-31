// The first weeks of a new season: outside sources are asked for the right one and their new ids get a name.
import { beforeEach, expect, it, vi } from "vitest";
import { normalizeUggProfile, displaySeasonLabel } from "@/lib/externalProfile";
import { currentSeasonYear } from "@/lib/season";

const who = { gameName: "A", tagLine: "B", platformId: "TR1" };
const ranks = (...seasons: number[]) => ({ profileInit: { playerInfo: { riotUserName: "A", riotTagLine: "B" } }, getHistoricRanks: seasons.map((season) => ({ season, queueId: 420, tier: "GOLD", rank: "II", lp: 10 })) });
beforeEach(() => void vi.unstubAllGlobals());

it("asks for the season that is played, not for one written into the code", () => {
  const at = (y: number, m: number, d: number) => currentSeasonYear(new Date(y, m, d, 12).getTime());
  expect([at(2026, 11, 31), at(2027, 0, 3), at(2027, 0, 9), at(2027, 5, 1)]).toEqual([2026, 2026, 2027, 2027]);
});

it("names U.GG's seasons after 2026 by their year, in order and under OP.GG's ids", () => {
  const seasons = normalizeUggProfile(ranks(27, 26, 25), who)!.previousSeasons!;
  expect(seasons.map((s) => displaySeasonLabel(s.label)).sort()).toEqual(["S15", "S16", "S17"]);
  expect(new Map(seasons.map((s) => [s.label, s.seasonId]))).toEqual(new Map([["S2027", 35], ["S2026", 33], ["S2025", 31]]));
});
