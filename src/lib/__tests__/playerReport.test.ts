import { describe, expect, it } from "vitest";
import { canReport, chatReportState, MAX_COMMENT, reasonGroups, reasonsInGame, reportBody, reportPath, REPORT_WINDOW_MS, toggleReason, type ReportGame } from "@/lib/playerReport";

const NOW = 2_000_000_000_000;
const them = { puuid: "them", local: false };
const history: ReportGame = { gameId: 7, from: "history", championId: 1, played: true, startedAt: NOW - 1000 };
const postgame: ReportGame = { gameId: 7, from: "postgame", championId: 1, played: true };

describe("who can be reported", () => {
  it("lets you report others in a game you played", () => {
    expect(canReport(history, them, [], NOW)).toBe(true);
    expect(canReport(postgame, them, undefined, NOW)).toBe(true);
  });
  it("refuses yourself, a player without an id, and no game", () => {
    expect(canReport(history, { puuid: "me", local: true }, [], NOW)).toBe(false);
    expect(canReport(history, { puuid: "", local: false }, [], NOW)).toBe(false);
    expect(canReport(undefined, them, [], NOW)).toBe(false);
  });
  it("refuses games you weren't in and players you already reported", () => {
    expect(canReport({ ...history, played: false }, them, [], NOW)).toBe(false);
    expect(canReport(history, them, ["them"], NOW)).toBe(false);
    expect(canReport(history, them, ["someone"], NOW)).toBe(true);
  });
  it("closes five days after the game, in match history only", () => {
    expect(canReport({ ...history, startedAt: NOW - REPORT_WINDOW_MS }, them, [], NOW)).toBe(true);
    expect(canReport({ ...history, startedAt: NOW - REPORT_WINDOW_MS - 1 }, them, [], NOW)).toBe(false);
    expect(canReport({ ...history, startedAt: undefined }, them, [], NOW)).toBe(false);
  });
  it("refuses custom games on the end-of-game screen", () => {
    expect(canReport({ ...postgame, custom: true }, them, [], NOW)).toBe(false);
  });
});

describe("reasons", () => {
  it("offers voice only with team voice", () => {
    const all = (voice: boolean) => reasonGroups(voice).flatMap((g) => g.reasons);
    expect(all(false)).toHaveLength(7);
    expect(all(true)).toHaveLength(8);
    expect(all(true).slice(-3)).toEqual(["VERBAL_ABUSE", "COMMS_ABUSE_VOICE", "INAPPROPRIATE_NAME"]);
  });
  it("takes three at most, and lets one go", () => {
    const three = toggleReason(toggleReason(toggleReason([], "BOTTING"), "VERBAL_ABUSE"), "LEAVING_AFK");
    expect(three).toEqual(["BOTTING", "VERBAL_ABUSE", "LEAVING_AFK"]);
    expect(toggleReason(three, "INAPPROPRIATE_NAME")).toEqual(three);
    expect(toggleReason(three, "VERBAL_ABUSE")).toEqual(["BOTTING", "LEAVING_AFK"]);
  });
  it("starts from what was reported in the game, known reasons only", () => {
    const given = [{ offenderPuuid: "them", categories: ["VERBAL_ABUSE", "SOMETHING_ELSE", "COMMS_ABUSE_VOICE"] }];
    expect(reasonsInGame(given, "them", false)).toEqual(["VERBAL_ABUSE"]);
    expect(reasonsInGame(given, "them", true)).toEqual(["VERBAL_ABUSE", "COMMS_ABUSE_VOICE"]);
    expect(reasonsInGame(given, "other", true)).toEqual([]);
    expect(reasonsInGame(undefined, "them", true)).toEqual([]);
  });
});

describe("what is sent", () => {
  it("uses the client's call for each place", () => {
    expect(reportPath(postgame)).toBe("/lol-player-report-sender/v1/end-of-game-reports");
    expect(reportPath(history)).toBe("/lol-player-report-sender/v1/match-history-reports");
  });
  it("sends a comment only when there is one, cut to the client's length", () => {
    expect(reportBody(history, "them", ["BOTTING"], "  ")).toEqual({ offenderPuuid: "them", gameId: 7, categories: ["BOTTING"] });
    expect(reportBody(history, "them", ["BOTTING"], "x".repeat(400)).comment).toHaveLength(MAX_COMMENT);
  });
});

describe("chat reports", () => {
  const line = (fromId: string, type = "chat") => ({ fromId, type });
  it("needs a message from the other player", () => {
    expect(chatReportState("them", [], undefined)).toBe("no-messages");
    expect(chatReportState("them", [], [line("me@eu1"), line("them@eu1", "system")])).toBe("no-messages");
    expect(chatReportState("them", [], [line("me@eu1"), line("them@eu1")])).toBe("ready");
  });
  it("works once per player", () => {
    expect(chatReportState("them", ["them"], [line("them@eu1")])).toBe("reported");
  });
});
