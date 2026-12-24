import { afterEach, describe, expect, it, vi } from "vitest";
import type { MatchDetail } from "../types";
import { installFakeStorage } from "./fakeStorage";

function fakeMatch(gameId: number): MatchDetail {
  return {
    gameId,
    gameCreation: 1_700_000_000_000 + gameId,
    gameDuration: 1800,
    gameMode: "CLASSIC",
    platformId: "TR1",
    queueId: 420,
    participants: [],
    participantIdentities: [],
  };
}

describe("matchStore", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns null and writes without throwing when indexedDB is unavailable", async () => {
    vi.resetModules();
    vi.stubGlobal("indexedDB", undefined);
    const { readSeason, writeSeason } = await import("../matchStore");

    await expect(
      writeSeason("puuid-missing", {
        seasonStart: 1000,
        complete: true,
        details: [fakeMatch(1)],
        sources: ["client"],
      }),
    ).resolves.toBeUndefined();
    await expect(readSeason("puuid-missing", 1000)).resolves.toBeNull();
  });

  it("round-trips a stored season for the matching seasonStart", async () => {
    vi.resetModules();
    installFakeStorage();
    const { readSeason, writeSeason } = await import("../matchStore");

    const details = [fakeMatch(101), fakeMatch(102)];
    await writeSeason("puuid-1", {
      seasonStart: 5000,
      complete: true,
      details,
      sources: ["client", "opgg"],
      opggPuuid: "opgg-1",
    });

    const hit = await readSeason("puuid-1", 5000);
    expect(hit).not.toBeNull();
    expect(hit?.v).toBe(1);
    expect(hit?.seasonStart).toBe(5000);
    expect(hit?.complete).toBe(true);
    expect(hit?.details).toEqual(details);
    expect(hit?.sources).toEqual(["client", "opgg"]);
    expect(hit?.opggPuuid).toBe("opgg-1");
  });

  it("returns null when seasonStart does not match the stored entry", async () => {
    vi.resetModules();
    installFakeStorage();
    const { readSeason, writeSeason } = await import("../matchStore");

    await writeSeason("puuid-1", {
      seasonStart: 5000,
      complete: true,
      details: [fakeMatch(1)],
      sources: ["client"],
    });

    await expect(readSeason("puuid-1", 9999)).resolves.toBeNull();
  });

  it("keeps the players of kept profiles, and the last five others", async () => {
    vi.resetModules();
    const { storage } = installFakeStorage();
    let tick = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => ++tick);
    const { PROFILE_INDEX, readSeason, writeSeason } = await import("../matchStore");
    storage.set(PROFILE_INDEX, JSON.stringify({ "TR1:me#tr1": { at: 1, puuids: ["puuid-0"] } }));

    for (let i = 0; i < 7; i++) {
      await writeSeason(`puuid-${i}`, { seasonStart: 5000, complete: true, details: [fakeMatch(i + 1)], sources: ["client"] });
    }

    // The oldest of all, but its profile is kept.
    expect((await readSeason("puuid-0", 5000))?.details[0]?.gameId).toBe(1);
    await expect(readSeason("puuid-1", 5000)).resolves.toBeNull();
    expect((await readSeason("puuid-2", 5000))?.details[0]?.gameId).toBe(3);
  });
});
