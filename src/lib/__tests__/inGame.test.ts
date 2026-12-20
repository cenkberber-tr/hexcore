import { describe, expect, it } from "vitest";
import { formatElapsed, inGameModeOf, skipDelayMs, skipLabelKey } from "../inGame";

describe("in-game mode & waiting helpers", () => {
  it("maps gameflow phases to screen modes and yields during honor voting", () => {
    expect(inGameModeOf(undefined)).toBeNull();
    expect(inGameModeOf("None")).toBeNull();
    expect(inGameModeOf("Lobby")).toBeNull();
    expect(inGameModeOf("ChampSelect")).toBeNull();
    expect(inGameModeOf("EndOfGame")).toBeNull();
    expect(inGameModeOf("GameStart")).toBe("loading");
    expect(inGameModeOf("InProgress")).toBe("in-progress");
    expect(inGameModeOf("Reconnect")).toBe("reconnect");
    expect(inGameModeOf("FailedToLaunch")).toBe("failed-to-launch");
    expect(inGameModeOf("WaitingForStats")).toBe("waiting-stats");
    expect(inGameModeOf("PreEndOfGame", { honorShowing: false })).toBe("waiting-pre-eog");
    expect(inGameModeOf("PreEndOfGame", { honorShowing: true })).toBeNull();
  });

  it("picks skip delays and labels per waiting step", () => {
    expect(skipDelayMs("in-progress")).toBe(0);
    expect(skipDelayMs("waiting-stats")).toBe(5000);
    expect(skipDelayMs("waiting-pre-eog", "honor-vote")).toBe(5000);
    expect(skipDelayMs("waiting-pre-eog", "challenge-level-up-celebration")).toBe(2000);
    expect(skipDelayMs("waiting-pre-eog", "missions-celebration")).toBe(2000);
    expect(skipDelayMs("waiting-pre-eog", "ranked-celebration")).toBe(2000);

    expect(skipLabelKey("waiting-stats")).toBe("Skip waiting for stats");
    expect(skipLabelKey("waiting-pre-eog", "honor-vote")).toBe("Skip waiting for honor");
    expect(skipLabelKey("waiting-pre-eog", "challenge-level-up-celebration")).toBe("Skip waiting for challenges");
    expect(skipLabelKey("waiting-pre-eog", "missions-celebration")).toBe("Skip waiting for missions");
    expect(skipLabelKey("waiting-pre-eog", "ranked-celebration")).toBe("Skip waiting for ranked update");
  });

  it("formats elapsed game time", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(754)).toBe("12:34");
    expect(formatElapsed(-5)).toBe("00:00");
  });
});
