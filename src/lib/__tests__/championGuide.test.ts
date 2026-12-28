import { describe, expect, it, vi } from "vitest";
import { forms, maxOrder, playedLanes, rivals, type LaneTables } from "../championGuide";
import type { LaneMetaEntry } from "../draftMeta";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const entry = (roleRate: number, winRate: number) => ({ championId: 1, roleRate, winRate }) as LaneMetaEntry;
const tables: LaneTables = new Map([
  ["top", new Map([[1, entry(0.02, 0.4)], [2, entry(0.03, 0.45)]])],
  ["middle", new Map([[1, entry(0.7, 0.52)]])],
  ["utility", new Map([[1, entry(0.28, 0.49)]])],
]);

describe("a champion's guide", () => {
  it("names the lanes it is really played in, most played first", () => {
    expect(playedLanes(tables, 1).map((x) => x.lane)).toEqual(["middle", "utility"]);
    expect(playedLanes(tables, 2).map((x) => x.lane)).toEqual(["top"]);
    expect(playedLanes(tables, 3)).toEqual([]);
  });
  it("reads which ability is maxed first, also from an order that stops early", () => {
    expect(maxOrder("Q W E Q Q R Q W Q W R W W E E R E E".split(" "))).toEqual(["Q", "W", "E"]);
    expect(maxOrder("E Q E W E R E Q E Q R".split(" "))).toEqual(["E", "Q", "W"]);
  });
  it("says both sides from the champion's own view", () => {
    const r = rivals({ beats: [{ championId: 5, winRate: 0.55, games: 9 }], beatenBy: [{ championId: 6, winRate: 0.54, games: 9 }, { championId: 7, winRate: 0.6, games: 9 }] });
    expect(r.good[0]).toMatchObject({ championId: 5, winRate: 0.55 });
    expect(r.bad.map((x) => [x.championId, Math.round(x.winRate * 100)])).toEqual([[7, 40], [6, 46]]);
  });
  it("keeps two forms of one key apart, by the game's own names", () => {
    const a = (name: string, n = 1) => ({ name, effects: [{ description: "", leveling: Array.from({ length: n }, () => ({ attribute: "Magic Damage", modifiers: [{ values: [1], units: [""] }] })) }] });
    expect(forms([a("Javelin Toss"), a("Takedown")], "Mızrak Atışı / Yere Ser").map((f) => f.name)).toEqual(["Mızrak Atışı", "Yere Ser"]);
    expect(forms([a("To the Skies!"), a("Thundering Blow")], "Göklere!").map((f) => f.name)).toEqual(["To the Skies!", "Thundering Blow"]);
    expect(forms([a("Zap!")], "Cızzt!").map((f) => f.name)).toEqual([null]);
    expect(forms(undefined, "x")).toEqual([]);
  });
});
