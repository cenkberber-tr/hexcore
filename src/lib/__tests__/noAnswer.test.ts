import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorMessage } from "../format";
import { NO_ANSWER, noAnswerLog, plainPath, wentUnanswered } from "../noAnswer";
import { t } from "@/i18n";
import { notify, useNotifications } from "@/stores/notifications";

const RAW = "Request to the client failed: error sending request for url (https://127.0.0.1:53655/lol-lobby/v2/lobby/members/localMember/position-preferences)";

describe("requests without an answer", () => {
  it("never shows an address", () => {
    expect(wentUnanswered(RAW)).toBe(true);
    expect(wentUnanswered(new Error(RAW))).toBe(true);
    expect(errorMessage(NO_ANSWER)).toBe(t("The client didn't answer. It may be busy or closing."));
    expect(errorMessage(RAW)).not.toContain("http");
    expect(errorMessage("The client is not connected")).toBe(t("The client isn't connected."));
  });

  it("keeps players out of the log", () => {
    expect(plainPath("/lol-chat/v1/conversations/45b7af53-a3d6-5aa4-9266-0aeac1ab8074%40la1.pvp.net/messages?x=1")).toBe("/lol-chat/v1/conversations/*/messages");
    expect(plainPath("/lol-lobby/v2/lobby/members/2799720600004512/kick")).toBe("/lol-lobby/v2/lobby/members/*/kick");
  });

  it("writes one line for a burst and counts the rest", () => {
    const lines: string[] = [];
    for (const now of [0, 100, 200, 6000]) noAnswerLog("PUT", "/a", 10_004, (s) => lines.push(s), now);
    expect(lines).toEqual(["no answer from the client: PUT /a after 10004 ms", "no answer from the client: PUT /a after 10004 ms (and 2 more before it)"]);
  });
});

describe("the same notice again", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useNotifications.setState({ items: [], toasts: [] });
  });
  afterEach(() => vi.useRealTimers());

  it("replaces the one still shown, and is a new one later", () => {
    for (let i = 0; i < 4; i++) notify.error("Could not change your positions", "x");
    notify.error("Another", "x");
    expect(useNotifications.getState().toasts.map((n) => n.title)).toEqual(["Could not change your positions", "Another"]);
    expect(useNotifications.getState().items).toHaveLength(2);
    vi.advanceTimersByTime(5000);
    notify.error("Another", "x");
    expect(useNotifications.getState().items).toHaveLength(3);
  });
});
