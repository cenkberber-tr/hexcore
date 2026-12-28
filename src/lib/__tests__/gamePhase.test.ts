import { describe, expect, it } from "vitest";
import { isPlaying } from "@/lib/gamePhase";

describe("isPlaying", () => {
  it("covers a draft and a game from its start to a reconnect", () => {
    for (const p of ["ChampSelect", "GameStart", "InProgress", "Reconnect"]) expect(isPlaying(p)).toBe(true);
    for (const p of ["None", "Lobby", "Matchmaking", "EndOfGame", null, undefined]) expect(isPlaying(p)).toBe(false);
  });
});
