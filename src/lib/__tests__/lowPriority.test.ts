import { describe, expect, it } from "vitest";
import { lowPriority } from "@/lib/lowPriority";

describe("the low priority queue", () => {
  it("is there only while something is left to wait", () => {
    // As the client sent it after the wait (2026-12-30).
    expect(lowPriority({ penalizedSummonerIds: [], penaltyTime: 0, penaltyTimeRemaining: 0, reason: "" }, 7)).toBeNull();
    expect(lowPriority({ penalizedSummonerIds: [7], penaltyTime: 60, penaltyTimeRemaining: 0, reason: "LEAVER_BUSTED" }, 7)).toBeNull();
    expect(lowPriority(undefined, 7)).toBeNull();
  });
  it("knows yours from a party member's", () => {
    const data = { penalizedSummonerIds: [7], penaltyTime: 60, penaltyTimeRemaining: 43, reason: "LEAVER_BUSTED" };
    expect(lowPriority(data, 7)).toEqual({ left: 43, mine: true });
    expect(lowPriority(data, 8)).toEqual({ left: 43, mine: false });
    expect(lowPriority({ penaltyTimeRemaining: 30, reason: "QUEUE_DELAY" }, 7)).toEqual({ left: 30, mine: false });
  });
});
