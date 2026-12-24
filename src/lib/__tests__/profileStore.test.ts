import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeStorage } from "./fakeStorage";

const limit = vi.hoisted(() => ({ savedProfiles: 2 }));
vi.mock("@/stores/settings", () => ({ useSettings: { getState: () => limit } }));

async function open() {
  vi.resetModules();
  return { ...(await import("../profileStore")), ...(await import("../matchStore")) };
}
const settle = () => vi.advanceTimersByTimeAsync(1000);

describe("profileStore", () => {
  beforeEach(() => {
    limit.savedProfiles = 2;
    vi.useFakeTimers({ now: 1000 });
    installFakeStorage();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives a kept profile's parts back after a restart", async () => {
    const a = await open();
    a.keepProfile("TR1:a#1", "pa");
    await a.saveProfilePart("TR1:a#1", "found", { name: "A" }, 5);
    await a.saveProfilePart("TR1:a#1", "enrichment", { rank: 1 }, 6);
    await settle();
    const b = await open();
    expect(await b.readProfile("TR1:a#1")).toEqual({ found: { at: 5, data: { name: "A" } }, enrichment: { at: 6, data: { rank: 1 } } });
  });

  it("does not keep a part of a profile nobody opened", async () => {
    const a = await open();
    await a.saveProfilePart("TR1:x#1", "enrichment", {});
    await settle();
    expect(await a.readProfile("TR1:x#1")).toBeNull();
    expect(a.savedProfileCount()).toBe(0);
  });

  it("drops the one looked at longest ago with its season, and more when the limit is lowered", async () => {
    const a = await open();
    const look = async (n: string) => {
      vi.advanceTimersByTime(10);
      a.keepProfile(n, `p-${n}`);
      await a.saveProfilePart(n, "found", n);
      await a.writeSeason(`p-${n}`, { seasonStart: 1, complete: true, details: [], sources: [] });
    };
    await look("a");
    await look("b");
    await look("a");
    await look("c");
    await settle();
    expect(await a.readProfile("b")).toBeNull();
    expect(await a.readSeason("p-b", 1)).toBeNull();
    expect(await a.readProfile("a")).not.toBeNull();
    expect(await a.readSeason("p-a", 1)).not.toBeNull();

    limit.savedProfiles = 1;
    a.pruneProfiles();
    await settle();
    expect(await a.readProfile("a")).toBeNull();
    expect(await a.readProfile("c")).not.toBeNull();
  });
});
