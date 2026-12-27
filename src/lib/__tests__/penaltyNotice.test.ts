import { expect, it } from "vitest";
import { newPenalty } from "@/lib/penaltyNotice";

it("tells each penalty once, and again after it was over", () => {
  const p = (penalizedSummonerId: number, penaltyTimeRemaining = 200) => ({ id: 0, errorType: "QUEUE_DODGER", penalizedSummonerId, penaltyTimeRemaining });
  expect([newPenalty(null), newPenalty(p(1)), newPenalty(p(1, 150)), newPenalty(p(2)), newPenalty(null), newPenalty(p(2))]).toEqual([false, true, false, true, false, true]);
});
