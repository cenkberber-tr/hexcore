import { describe, expect, it } from "vitest";
import { partyOf } from "@/shell/PlayerHoverCard";

const pty = JSON.stringify({ partyId: "a-1", queueId: 480, maxPlayers: 5, summoners: [1, 2, 3] });

describe("a friend's lobby", () => {
  it("is open for its owner and for the others in it", () => {
    expect(partyOf({ gameStatus: "hosting_SWIFTPLAY", ptyType: "open", pty })).toMatchObject({ open: true, size: 3, partyId: "a-1" });
    expect(partyOf({ gameStatus: "outOfGame", ptyType: "open", pty })).toMatchObject({ open: true, partyId: "a-1" });
  });
  it("shows closed, without a way in, for its owner only", () => {
    expect(partyOf({ gameStatus: "hosting_SWIFTPLAY", ptyType: "closed", pty })).toMatchObject({ open: false, size: 3 });
    expect(partyOf({ gameStatus: "outOfGame", ptyType: "closed", pty })).toBeNull();
  });
  it("is over once the game starts", () => {
    expect(partyOf({ gameStatus: "inGame", ptyType: "open", pty })).toBeNull();
    expect(partyOf({ gameStatus: "championSelect", ptyType: "open", pty })).toBeNull();
  });
});
