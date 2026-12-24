import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeStorage } from "./fakeStorage";

const me = { puuid: "p1" };
vi.mock("../lcu", () => ({ lcu: { get: vi.fn(async (path: string) => (path.includes("region") ? { locale: "tr_TR" } : { ...me })) } }));

const start = async () => {
  vi.resetModules();
  return import("../answerStore");
};

describe("answerStore", () => {
  beforeEach(() => {
    me.puuid = "p1";
    vi.useFakeTimers({ now: 1_000_000 });
    installFakeStorage();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives an account's own answer back after a restart, and no one else's", async () => {
    const a = await start();
    a.writeAnswer("/list", 1, "[1,2]");
    await vi.advanceTimersByTimeAsync(100);
    const b = await start();
    expect(await b.readAnswer("/list", 1)).toMatchObject({ json: "[1,2]" });
    me.puuid = "p2";
    expect(await b.readAnswer("/list", 2)).toBeUndefined();
  });

  it("leaves out answers over a week old", async () => {
    const a = await start();
    a.writeAnswer("/list", 1, "[1]");
    await vi.advanceTimersByTimeAsync(100);
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    expect(await a.readAnswer("/list", 1)).toBeUndefined();
  });
});
