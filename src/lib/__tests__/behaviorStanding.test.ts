import { describe, expect, it } from "vitest";
import { penaltyPills, restrictionRows, rewardsAt, spanParts, spanUnit } from "@/lib/behaviorStanding";

const MIN = 60_000;
const keys = (rows: { kind: { key: string } }[]) => rows.map((r) => r.kind.key);

describe("behavior standing", () => {
  it("lists a level's own rewards, and ranked rewards from level 3 up", () => {
    expect(rewardsAt(5).map((r) => r.key)).toEqual(["ultra_pass_xp_drops", "honor_skins_unlocked", "honor_recall", "ranked_rewards"]);
    expect(rewardsAt(3).map((r) => r.key)).toEqual(["pass_xp_drops", "ranked_rewards"]);
    expect(rewardsAt(2)).toEqual([]);
  });

  it("locks chat and voice at low honor, and nothing while the level is unknown", () => {
    expect(keys(restrictionRows(1, [], 0))).toEqual(["gameflow_chat_locked", "voice_chat_muted"]);
    expect(keys(restrictionRows(2, [], 0))).toEqual(["voice_chat_muted"]);
    expect(restrictionRows(0, [], 0)).toEqual([]);
  });

  it("says what lifts a penalty, and drops the ones that are over", () => {
    const rows = restrictionRows(
      4,
      [
        { restrictionType: "TEXT_CHAT_RESTRICTION", expirationData: { expirationMillis: 90 * MIN } },
        { restrictionType: "ALL_PINGS_RESTRICTION", expirationData: { expirationMillis: 10 * MIN } },
        { restrictionType: "QUEUE_DELAY", restrictionsMillis: 5 * MIN, expirationData: { redemptions: [{ redemptionCountRemaining: 0 }, { redemptionCountRemaining: 3 }] } },
        { restrictionType: "REPUTATION_LIMIT", expirationData: { redemptions: [{ redemptionCountRemaining: 0 }] } },
        { restrictionType: "RANKED_RESTRICTION" },
        { restrictionType: "SOMETHING_NEW" },
      ],
      30 * MIN,
    );
    expect(rows.map((r) => [r.kind.key, r.source, r.games, r.left, r.needs])).toEqual([
      ["ranked_suspension", "honor", 0, 0, 5],
      ["queue_delay", "game", 3, 0, 0],
      ["chat_restriction", "event", 0, 60 * MIN, 0],
    ]);
  });

  it("has one pill for each kind of penalty, in the client's order", () => {
    const pills = penaltyPills(
      [
        { restrictionType: "HONOR_GAMEFLOW_CHAT_LOCKED" },
        { restrictionType: "TEXT_CHAT_RESTRICTION", expirationData: { expirationMillis: 90 * MIN } },
        { restrictionType: "HONOR_VOICE_CHAT_MUTED" },
        { restrictionType: "RANKED_RESTRICTION", expirationData: { redemptions: [{ redemptionCountRemaining: 5 }] } },
        { restrictionType: "QUEUE_DELAY", expirationData: { redemptions: [{ redemptionCountRemaining: 0 }] } },
        { restrictionType: "QUEUE_LOCKOUT", expirationData: { expirationMillis: 10 * MIN } },
        { restrictionType: "SOMETHING_NEW" },
      ],
      30 * MIN,
    );
    expect(pills.map((p) => [p.icon, p.left, p.games, p.needs])).toEqual([
      ["ranked-suspension", 0, 5, 0],
      ["chat-restriction", 60 * MIN, 0, 0],
      ["voice-restriction", 0, 0, 3],
    ]);
    expect([spanUnit(1), spanUnit(61 * MIN), spanUnit(1441 * MIN)]).toEqual([{ unit: "m", n: 1 }, { unit: "h", n: 2 }, { unit: "d", n: 2 }]);
  });

  it("counts a span as the client does", () => {
    expect(spanParts(1)).toEqual([{ unit: "m", n: 1 }]);
    expect(spanParts(60 * MIN)).toEqual([{ unit: "h", n: 1 }]);
    expect(spanParts((1440 + 61) * MIN)).toEqual([{ unit: "d", n: 1 }, { unit: "h", n: 1 }]);
    expect(spanParts((1440 + 61) * MIN, 3)).toHaveLength(3);
  });
});
