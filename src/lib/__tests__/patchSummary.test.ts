import { describe, expect, it } from "vitest";
import { buildsOften, countPlay, inTab, modeTabs, myPlay, numberGroups, playMode, topChampions, verdictOf } from "@/lib/patchSummary";
import type { ChangeLine } from "@/lib/patchNotes";

const line = (label: string, from: string | null, to: string | null): ChangeLine => ({ label, from, to, text: "", tag: null, depth: 0 });
const verdict = (lines: ChangeLine[], lang: "tr" | "en" = "tr") => verdictOf({ details: [{ title: "", icon: null, lines }] }, lang);

describe("patch change direction", () => {
  it("reads numbers as each language writes them", () => {
    expect(numberGroups("20 / 27,5 / 35 + %20 YG", "tr")).toEqual([[20, 27.5, 35], [20]]);
    expect(numberGroups("1.150 - 3.500", "tr")).toEqual([[1150, 3500]]);
    expect(numberGroups("1,150 - 3,500 (+0.5)", "en")).toEqual([[1150, 3500], [0.5]]);
  });
  // Lines from patches 26.23 and 26.24.
  it("tells a buff from a nerf", () => {
    expect(verdict([line("ZIRH", "43", "38")])).toBe("nerf");
    expect(verdict([line("ZIRH BÜYÜME ORANI", "4,2", "4,6")])).toBe("buff");
    expect(verdict([line("MANA BEDELİ", "50", "60"), line("BEKLEME SÜRESİ", "15 sn.", "17 / 16,5 / 16 / 15,5 / 15 sn.")])).toBe("nerf");
    expect(verdict([line("COOLDOWN", "12 seconds", "10 seconds")], "en")).toBe("buff");
    expect(verdict([line("COOLDOWN REDUCTION", "10%", "20%")], "en")).toBe("buff");
    expect(verdict([line("MANA BEDELİ", "45 / 50 / 55", "45")])).toBe("buff");
  });
  it("calls both ways mixed, and what has no numbers only changed", () => {
    expect(verdict([line("KALKAN", "75 / 115 / 155 + %50 YG", "75 / 110 / 145 + %60 YG")])).toBe("mixed");
    expect(verdict([line("HASAR", "10", "12"), line("BEKLEME SÜRESİ", "8", "9")])).toBe("mixed");
    expect(verdict([line("", null, null)])).toBe("changed");
    expect(verdict([line("X", "[9% || 7%]", "[9% || 7%]")])).toBe("changed");
  });
  it("counts an added ratio as a buff", () => {
    expect(verdict([line("CAN", "1150 (+%50 YG)", "1150 (+%50 YG) (+%150 İlave Can)")])).toBe("buff");
  });
});

describe("what you play", () => {
  it("tells the modes apart, and an item built once from one you build", () => {
    expect([playMode("KIWI", 2400), playMode("ARAM", 450), playMode("CHERRY", 1740), playMode("SWIFTPLAY", 480), playMode("URF", 900), playMode("JADE", 4310), playMode("KIWI_JADE", 1)]).toEqual(["mayhem", "aram", "arena", "rift", "other", null, null]);
    expect([buildsOften(1, 719), buildsOften(3, 719), buildsOften(1, 8)]).toEqual([false, true, true]);
  });
  const stats = (win: boolean, ...items: number[]) => ({ win, item0: items[0] ?? 0, item1: items[1] ?? 0, item2: 0, item3: 0, item4: 0, item5: 0, item6: 0 });
  const detail = (gameId: number, championId: number, win: boolean, gameDuration = 1800) => ({
    gameId, gameDuration, gameMode: "CLASSIC", queueId: 420, gameCreation: gameId,
    participantIdentities: [{ participantId: 1, player: { puuid: "other" } }, { participantId: 2, player: { puuid: "me" } }],
    participants: [{ participantId: 1, championId: 9, stats: stats(true) }, { participantId: 2, championId, stats: stats(win, 3031, 3031) }],
  });
  it("gives a tab to the modes you play, the rest share one", () => {
    const list = [...Array(6).fill("rift"), ...Array(9).fill("mayhem"), "aram", "other"].map((mode) => ({ mode, championId: 1, at: 0, win: true, items: new Set<number>() }));
    const tabs = modeTabs(list);
    expect(tabs).toEqual([{ id: "mayhem", games: 9 }, { id: "rift", games: 6 }, { id: "other", games: 2 }]);
    expect(tabs.map((x) => inTab(list, x.id, tabs).length)).toEqual([9, 6, 2]);
  });
  it("counts each game once, without remakes", () => {
    const play = myPlay("me", [detail(1, 222, true), detail(2, 222, false), detail(3, 99, true, 100)] as never, [
      { gameId: 2, gameDuration: 1800, gameMode: "CLASSIC", queueId: 420, gameCreation: 2, participants: [{ championId: 222, stats: stats(false) }] },
      { gameId: 4, gameDuration: 1800, gameMode: "KIWI", queueId: 2400, gameCreation: 4, participants: [{ championId: 51, stats: stats(true, 3031) }] },
      { gameId: 5, gameDuration: 1800, gameMode: "PRACTICETOOL", queueId: 3140, gameCreation: 5, participants: [{ championId: 1, stats: stats(true, 3031) }] },
      { gameId: 6, gameDuration: 1800, gameMode: "CLASSIC", gameType: "CUSTOM_GAME", queueId: 0, gameCreation: 6, participants: [{ championId: 1, stats: stats(true, 3031) }] },
    ] as never);
    expect([...play.champions]).toEqual([[51, { games: 1, wins: 1 }], [222, { games: 2, wins: 1 }]]);
    expect([...play.items]).toEqual([[3031, 3]]);
    expect(play.list.map((g) => [g.mode, g.at])).toEqual([["mayhem", 4], ["rift", 2], ["rift", 1]]);
    expect([...countPlay(play.list.filter((g) => g.mode === "mayhem")).items]).toEqual([[3031, 1]]);
    expect(topChampions(play, [{ championId: 7, championPoints: 5 }, { championId: 8, championPoints: 9 }], [1, 222], 3)).toEqual([222, 51, 8, 1]);
  });
});
