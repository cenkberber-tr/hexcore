import { describe, expect, it } from "vitest";
import { partyLock } from "@/shell/partyLock";

describe("partyLock", () => {
  it("leaves both open in a lobby", () => expect(partyLock("Lobby", false, "p")).toEqual({ join: false, accept: false, partyId: "p" }));
  it("locks both in champion select and in a game", () => {
    for (const phase of ["ChampSelect", "InProgress", "Reconnect"]) expect(partyLock(phase, false, null)).toMatchObject({ join: true, accept: true });
    expect(partyLock("Lobby", true, null)).toMatchObject({ join: true, accept: true });
  });
  it("holds invites while searching", () => expect(partyLock("Matchmaking", false, null)).toMatchObject({ join: false, accept: true }));
});
