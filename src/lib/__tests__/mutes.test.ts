import { describe, expect, it } from "vitest";
import { samePlayer, senderIds, withNotices } from "@/features/champselect/mutes";

describe("muting in champion select", () => {
  it("never takes two players with empty ids for the same one", () => {
    expect(samePlayer({ puuid: "", summonerId: 0, obfuscatedPuuid: "", obfuscatedSummonerId: 0 }, { puuid: "", summonerId: 0, obfuscatedPuuid: "", obfuscatedSummonerId: 0 })).toBe(false);
    expect(samePlayer({ summonerId: 0, obfuscatedSummonerId: 7 }, { summonerId: 0, obfuscatedSummonerId: 8 })).toBe(false);
  });

  it("finds a player by whichever id both sides have, hidden ones included", () => {
    expect(samePlayer({ puuid: "a" }, { puuid: "a", summonerId: 3 })).toBe(true);
    expect(samePlayer(senderIds({ fromSummonerId: 0, fromObfuscatedPuuid: "x" }), { puuid: "", obfuscatedPuuid: "x" })).toBe(true);
  });

  it("puts a notice between the messages sent before and after it", () => {
    const at = (s: number) => new Date(s * 1000).toISOString();
    const lines = withNotices([{ id: 1, timestamp: at(1) }, { id: 2, timestamp: at(3) }], [{ key: "n", body: "", at: 2000 }, { key: "o", body: "", at: 9000 }]);
    expect(lines.map((l) => ("key" in l ? l.key : l.id))).toEqual([1, "n", 2, "o"]);
  });
});
