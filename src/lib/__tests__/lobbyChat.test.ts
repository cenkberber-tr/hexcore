import { describe, expect, it } from "vitest";
import { chatLineKind } from "@/lib/lobbyChat";

describe("lines of the lobby chat", () => {
  it("shows messages, arrivals and departures, and the client's notices", () => {
    expect(chatLineKind({ type: "groupchat", body: "hi" })).toBe("chat");
    expect(chatLineKind({ type: "system", body: "joined_room" })).toBe("room");
    expect(chatLineKind({ type: "system", body: "left_room" })).toBe("room");
    expect(chatLineKind({ type: "information", body: "You can invite players." })).toBe("notice");
    expect(chatLineKind({ type: "celebration", body: "!" })).toBe("celebration");
  });

  it("leaves out codes it has no words for", () => {
    expect(chatLineKind({ type: "system", body: "some_new_code" })).toBeNull();
    expect(chatLineKind({ type: "system", body: "toString" })).toBeNull();
    expect(chatLineKind({ type: "information", body: " " })).toBeNull();
  });
});
