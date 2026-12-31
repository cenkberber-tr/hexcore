import { describe, expect, it, vi } from "vitest";
import { newestSince } from "@/features/collection/newItems";
import { tokensAreNew, unread } from "@/features/profile/identityNews";

vi.mock("@/lib/lcu", async (load) => ({ ...(await load<object>()), isTauri: () => false }));

describe("the lights on what is new", () => {
  it("count a challenge level reached after the tokens were last looked at", () => {
    expect([tokensAreNew(200, 300, undefined), tokensAreNew(200, undefined, 201), tokensAreNew(200, 100, 200)]).toEqual([true, true, false]);
    // Never looked at, or nothing told: no light, as in the client.
    expect([tokensAreNew(undefined, 300), tokensAreNew(200)]).toEqual([false, false]);
  });
  it("count only notices of something that came and wasn't seen", () => {
    const n = (type: string, acknowledged: boolean) => ({ id: 1, itemId: 1, type, acknowledged });
    expect(unread([n("CREATE", false), n("CREATE", true), n("DELETE", false)])).toHaveLength(1);
    expect(unread(null)).toEqual([]);
  });
  it("ask for the big skin list only when a date lies between the two visits", () => {
    expect([newestSince([50, 300], 200, 100), newestSince([150], 200, 100), newestSince([90], 200, 100)]).toEqual([true, "which", false]);
    expect([newestSince([], 200, 100), newestSince([300], 0, 100)]).toEqual([false, false]);
  });
});
