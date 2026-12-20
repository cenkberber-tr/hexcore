import { describe, expect, it } from "vitest";
import { aliasFitsLane, planBotsByLane, type LaneBotCandidate } from "../laneMeta";

describe("laneMeta bot helpers", () => {
  it("matches champion aliases case-insensitively and falls back to roles for unknown champions", () => {
    expect(aliasFitsLane("Ahri", "middle")).toBe(true);
    expect(aliasFitsLane("ahri", "middle")).toBe(true);
    expect(aliasFitsLane("Ahri", "top")).toBe(false);
    expect(aliasFitsLane("fiddlesticks", "jungle")).toBe(true);
    expect(aliasFitsLane("FutureChamp", "bottom", ["marksman"])).toBe(true);
    expect(aliasFitsLane("FutureChamp", "utility", ["support"])).toBe(true);
    expect(aliasFitsLane("FutureChamp", "top", ["mage"])).toBe(false);
  });

  it("plans unique lane-matched bots across all 5 roles and prefers marksmen in bottom", () => {
    const candidates: LaneBotCandidate[] = [
      { id: 1, alias: "Darius", roles: ["fighter", "tank"] },
      { id: 2, alias: "Amumu", roles: ["tank", "support"] },
      { id: 3, alias: "Ahri", roles: ["mage", "assassin"] },
      { id: 4, alias: "Lux", roles: ["mage", "support"] },
      { id: 5, alias: "Ashe", roles: ["marksman", "support"] },
      { id: 6, alias: "Leona", roles: ["tank", "support"] },
      // Flex pick that matches multiple lanes including jungle/top/support
      { id: 7, alias: "Maokai", roles: ["tank", "support"] },
    ];

    const lanes = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
    const planned = planBotsByLane(lanes, candidates, new Set(), () => 0);

    expect(planned.map((p) => p.position)).toEqual(lanes);
    expect(new Set(planned.map((p) => p.bot.id)).size).toBe(5);

    const byPos = new Map(planned.map((p) => [p.position, p.bot]));
    expect(aliasFitsLane(byPos.get("TOP")?.alias, "top", byPos.get("TOP")?.roles)).toBe(true);
    expect(aliasFitsLane(byPos.get("JUNGLE")?.alias, "jungle", byPos.get("JUNGLE")?.roles)).toBe(true);
    expect(aliasFitsLane(byPos.get("MIDDLE")?.alias, "middle", byPos.get("MIDDLE")?.roles)).toBe(true);
    expect(byPos.get("BOTTOM")?.alias).toBe("Ashe");
    expect(aliasFitsLane(byPos.get("UTILITY")?.alias, "utility", byPos.get("UTILITY")?.roles)).toBe(true);
  });
});
