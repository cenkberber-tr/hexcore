import { describe, expect, it } from "vitest";
import { FRIEND_REQUESTS, sendFriendRequest, type RequestIo } from "@/lib/friendRequest";
import { LcuError } from "@/lib/lcu";

const ID = "d7cb70d4-6bd1-59a0-8438-dabd819e6d1f";
/** A client where `names` lead to players; a request to an id is listed under the player's name now. */
function client(names: Record<string, string>, now: string, lists = true) {
  const sent: unknown[] = [];
  const io: RequestIo = {
    post: async (_path, body) => void sent.push(body),
    get: async <T,>(path: string) => {
      if (path === FRIEND_REQUESTS) return (lists && sent.length ? [{ puuid: ID, gameName: now, tagLine: "TR1", direction: "out" }] : []) as T;
      if (path.includes("/friends")) return [] as T;
      const name = new URLSearchParams(path.split("?")[1]).get("gameName")!;
      if (!names[name]) throw new LcuError("404", 404, {});
      return { puuid: names[name] } as T;
    },
  };
  return { io, sent };
}
const none = async () => undefined;

describe("friend requests", () => {
  it("go to the player's id, though the name shown is an old one", async () => {
    const c = client({}, "Yeni");
    expect(await sendFriendRequest({ puuid: ID, gameName: "Eski", tagLine: "TR1" }, c.io, none)).toEqual({ name: "Yeni#TR1", listed: true });
    expect(c.sent).toEqual([{ puuid: ID }]);
  });
  it("look a typed name up, and say when nobody has it", async () => {
    const c = client({ Yeni: ID }, "Yeni");
    await sendFriendRequest({ gameName: "Yeni", tagLine: "TR1" }, c.io, none);
    expect(c.sent).toEqual([{ puuid: ID }]);
    await expect(sendFriendRequest({ gameName: "Eski", tagLine: "TR1" }, c.io, none)).rejects.toThrow();
    expect(c.sent).toHaveLength(1);
  });
  it("don't take another site's id for the client's", async () => {
    const c = client({ Yeni: ID }, "Yeni");
    await sendFriendRequest({ puuid: "opgg_x-1", gameName: "Yeni", tagLine: "TR1" }, c.io, none);
    expect(c.sent).toEqual([{ puuid: ID }]);
  });
  it("tell when the client never lists it", async () => {
    expect(await sendFriendRequest({ puuid: ID, gameName: "A", tagLine: "TR1" }, client({}, "A", false).io, none)).toEqual({ name: "A#TR1", listed: false });
  });
});
