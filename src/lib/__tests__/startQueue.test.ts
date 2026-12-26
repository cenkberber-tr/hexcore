import { describe, expect, it } from "vitest";
import { queueSeconds, setQueueClock } from "@/hooks/useQueueSearch";
import { startQueue, type QueueIo } from "@/lib/startQueue";
import { t } from "@/i18n";

const refusal = new Error("GATEKEEPER_RESTRICTED");
/** A client that refuses the queue. */
function refusing(second: string, errors: unknown[] = []): QueueIo {
  const me = { summonerId: 1, ready: true, isBot: false, allowedStartActivity: true, firstPositionPreference: "TOP", secondPositionPreference: second };
  return {
    post: () => Promise.reject(refusal),
    get: async <T,>(path: string) =>
      (path.endsWith("/search-state")
        ? { searchState: "Invalid", errors }
        : path.startsWith("/lol-summoner")
          ? { gameName: "Ben" }
          : { canStartActivity: true, localMember: me, members: [me], restrictions: [], gameConfig: { showPositionSelector: true, queueId: 420, maxTeamSize: 5 } }) as T,
  };
}

describe("starting the queue", () => {
  it("says which position is missing, not that there is a penalty", async () => {
    await expect(startQueue(refusing("UNSELECTED"))).rejects.toThrow(t("Choose your second position too."));
  });
  it("says a penalty and its time when there is one", async () => {
    await expect(startQueue(refusing("MIDDLE", [{ errorType: "QUEUE_DODGER", penalizedSummonerId: 1, penaltyTimeRemaining: 65 }]))).rejects.toThrow("1:05");
  });
  it("passes the client's own answer on when nothing explains it", async () => {
    await expect(startQueue(refusing("MIDDLE"))).rejects.toBe(refusal);
  });
});

describe("the queue's clock", () => {
  it("runs by itself and never jumps back for a late report", () => {
    const c = { value: 0, at: 1000 };
    expect(queueSeconds(c, 6400)).toBe(5);
    expect(setQueueClock(c, 4, 6400)).toBe(c);
  });
  it("is set when Hexcore comes in later", () => {
    expect(queueSeconds(setQueueClock({ value: 0, at: 1000 }, 90, 2000), 3000)).toBe(91);
  });
});
