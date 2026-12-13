import { afterEach, describe, expect, it, vi } from "vitest";
import type { MatchDetail } from "../types";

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

function installFakeStorage() {
  const stores = new Map<string, Map<string, unknown>>();
  const storage = new Map<string, string>();
  let initialized = false;

  const db = {
    createObjectStore(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    transaction(name: string) {
      const map = stores.get(name) ?? new Map<string, unknown>();
      stores.set(name, map);
      return {
        objectStore() {
          return {
            get(key: string) {
              const req: { result?: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null } = {
                onsuccess: null,
                onerror: null,
              };
              queueMicrotask(() => {
                req.result = map.get(key);
                req.onsuccess?.();
              });
              return req;
            },
            put(value: unknown, key: string) {
              map.set(key, value);
            },
            delete(key: string) {
              map.delete(key);
            },
          };
        },
      };
    },
  };

  const fakeIndexedDB = {
    open() {
      const req: {
        result: typeof db;
        onupgradeneeded: (() => void) | null;
        onsuccess: (() => void) | null;
        onerror: (() => void) | null;
      } = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      queueMicrotask(() => {
        if (!initialized) {
          initialized = true;
          req.onupgradeneeded?.();
        }
        req.onsuccess?.();
      });
      return req;
    },
  };

  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
    },
  };

  vi.stubGlobal("indexedDB", fakeIndexedDB);
  vi.stubGlobal("window", fakeWindow);

  return { stores };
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

  it("prunes the least recently used players beyond 40 entries", async () => {
    vi.resetModules();
    installFakeStorage();
    let tick = 10_000;
    vi.spyOn(Date, "now").mockImplementation(() => ++tick);
    const { readSeason, writeSeason } = await import("../matchStore");

    for (let i = 0; i < 41; i++) {
      await writeSeason(`puuid-${i}`, {
        seasonStart: 5000,
        complete: true,
        details: [fakeMatch(i + 1)],
        sources: ["client"],
      });
    }

    await expect(readSeason("puuid-0", 5000)).resolves.toBeNull();
    const newest = await readSeason("puuid-40", 5000);
    expect(newest?.details[0]?.gameId).toBe(41);
  });
});
