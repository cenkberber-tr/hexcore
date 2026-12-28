import { describe, expect, it } from "vitest";
import { countedUnread, freshChats, newestFirst, type ChatState } from "@/lib/chatNews";

const chat = (id: string, minute: number | null, over: Partial<ChatState> = {}, from = "friend"): ChatState => ({
  id,
  unreadMessageCount: 1,
  lastMessage: minute === null ? null : { id: `${id}-${minute}`, body: "hi", fromId: from, timestamp: new Date(minute * 60_000).toISOString(), type: "chat" },
  ...over,
});

describe("chats", () => {
  it("stand by their last message, a new empty one first", () => {
    expect(newestFirst([chat("a", 1), chat("b", 3), chat("c", null), chat("d", 2)]).map((c) => c.id)).toEqual(["c", "b", "d", "a"]);
  });

  it("don't count while muted", () => {
    expect([countedUnread(chat("a", 1)), countedUnread(chat("a", 1, { isMuted: true }))]).toEqual([1, 0]);
  });

  it("tell only of a friend's new, unread message in a chat that isn't muted", () => {
    const seen = new Map<string, string>();
    expect(freshChats(seen, [chat("a", 1)], "me", true)).toEqual([]);
    expect(freshChats(seen, [chat("a", 1)], "me", false)).toEqual([]);
    expect(freshChats(seen, [chat("a", 2), chat("b", 2)], "me", false).map((c) => c.id)).toEqual(["a", "b"]);
    expect(freshChats(seen, [chat("a", 2)], "me", false)).toEqual([]);
    const quiet = [chat("a", 3, {}, "me"), chat("b", 3, { isMuted: true }), chat("c", 3, { unreadMessageCount: 0 })];
    expect(freshChats(seen, quiet, "me", false)).toEqual([]);
  });
});
