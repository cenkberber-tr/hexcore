import { describe, expect, it } from "vitest";
import { accountNotices, lockoutLength, noticesWait } from "@/lib/accountNotices";

describe("account notices", () => {
  it("has nothing to say for the answers of a clean account", () => {
    expect(accountNotices({ leaver: [], feedback: [], remedies: [], penaltyCards: {}, warnings: "" as never })).toEqual([]);
  });

  it("asks for the typed agreement where the client does, and tells the client once it is read", () => {
    const [warning, queue, unknown] = accountNotices({ leaver: [{ id: 1, type: "TaintedWarning" }, { id: 2, type: "PunishmentIncurred", punishedGamesRemaining: 5 }, { id: 3, type: "Reforming" }] });
    expect(warning!.agree).toBeTruthy();
    expect(warning!.ack).toEqual({ method: "del", path: "/lol-leaver-buster/v1/notifications/1" });
    expect(queue!.agree).toBeUndefined();
    expect(queue!.body[0]).toContain("5");
    expect(unknown).toBeUndefined();
  });

  it("leaves penalty cards and warnings to the client and never marks them as read", () => {
    const all = accountNotices({ penaltyCards: { a: { isUnread: true }, b: { isUnread: false } }, warnings: [{ mailId: "w", message: '{"alert_type":"WARNING"}' }, { mailId: "x", message: "broken" }] });
    expect(all.map((n) => n.key)).toEqual(["card-a", "warning-w"]);
    expect(all.every((n) => n.inClient && !n.ack)).toBe(true);
  });

  it("puts your own penalties before feedback on your reports", () => {
    const keys = accountNotices({ remedies: [{ mailId: "m", message: '{"transgressionType":"INAPPROPRIATE_TEXT","offenderPuuid":"p"}' }, { mailId: "n", message: "broken" }], leaver: [{ id: 1, type: "TaintedWarning" }] }).map((n) => n.key);
    expect(keys).toEqual(["leaver-1", "remedy-m"]);
  });

  it("tells a chat restriction only where the client does", () => {
    const chatRestriction = { id: 4, source: "Login", gamesRemaining: 10 };
    expect(accountNotices({ chatRestriction, tellChatRestriction: false })).toEqual([]);
    expect(accountNotices({ chatRestriction, tellChatRestriction: true })).toHaveLength(1);
  });

  it("rounds a lockout up to 5 minutes and waits out champion select and games", () => {
    const digits = (ms: number) => lockoutLength(ms).match(/\d+/g);
    expect(digits(5_400_000 - 1000)).toEqual(["1", "30"]);
    expect(digits(86_400_000 + 60_000)).toEqual(["1", "5"]);
    expect(["ChampSelect", "InProgress", "ReadyCheck", undefined].every(noticesWait)).toBe(true);
    expect(["None", "Lobby", "EndOfGame"].some(noticesWait)).toBe(false);
  });
});
