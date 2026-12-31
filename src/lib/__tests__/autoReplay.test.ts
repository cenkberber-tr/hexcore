import { describe, expect, it } from "vitest";
import { isS, wantsReplay } from "@/lib/autoReplay";

const game = { gameType: "MATCHED_GAME", queueId: 2400, remake: false };
describe("replays downloaded by themselves", () => {
  it("follow the choice", () => {
    expect(wantsReplay("off", game)).toBe("no");
    expect(wantsReplay("all", game)).toBe("yes");
    expect(wantsReplay("ranked", game)).toBe("no");
    expect(wantsReplay("ranked", { ...game, queueId: 440 })).toBe("yes");
    expect(wantsReplay("s", game)).toBe("grade");
  });
  it("leave custom games and remakes out", () => {
    expect(wantsReplay("all", { ...game, gameType: "CUSTOM_GAME" })).toBe("no");
    expect(wantsReplay("all", { ...game, remake: true })).toBe("no");
  });
  it("know an S", () => {
    expect(["S-", "S", "S+", "A+", undefined].map(isS)).toEqual([true, true, true, false, false]);
  });
});
