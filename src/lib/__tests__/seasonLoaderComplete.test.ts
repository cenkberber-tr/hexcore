// When the season loader saves a player's matches as "complete" (so the next visit only fetches
// newer games): only when this load really reached its end, never after a page failed halfway.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MatchDetail, MatchGame } from "../types";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 8);

function detail(gameId: number, ageDays: number): MatchDetail {
  return {
    gameId,
    gameCreation: NOW - ageDays * DAY,
    gameDuration: 1800,
    gameMode: "CLASSIC",
    platformId: "TR1",
    queueId: 420,
    participants: [
      { participantId: 1, teamId: 100, championId: 1, spell1Id: 4, spell2Id: 14, stats: { win: true } },
      { participantId: 2, teamId: 200, championId: 2, spell1Id: 4, spell2Id: 14, stats: { win: false } },
    ],
    participantIdentities: [
      { participantId: 1, player: { puuid: "me", gameName: "Me", tagLine: "TR1" } },
      { participantId: 2, player: { puuid: "x", gameName: "X", tagLine: "TR1" } },
    ],
  } as unknown as MatchDetail;
}
const game = (d: MatchDetail): MatchGame => ({ gameId: d.gameId, gameCreation: d.gameCreation, gameDuration: d.gameDuration }) as MatchGame;

const cache = new Map<number, MatchDetail>();
const sgpPages: ({ games: MatchGame[]; rawCount: number } | Error)[] = [];
let fallback: { games: MatchGame[]; source: string; whole: boolean } = { games: [], source: "lcu", whole: false };
const writes: { complete: boolean; count: number }[] = [];
let stored: { complete: boolean; clientComplete?: boolean; details: MatchDetail[] } | null = null;

vi.mock("../matchAnalytics", () => ({
  fetchSgpPage: vi.fn(async () => {
    const next = sgpPages.shift() ?? { games: [], rawCount: 0 };
    if (next instanceof Error) throw next;
    return next;
  }),
  fetchSeasonGamesDetailed: vi.fn(async () => fallback),
  getCachedMatchDetail: (id: number) => cache.get(id) ?? null,
  getMatchDetail: async (id: number) => cache.get(id) ?? null,
  seedMatchDetails: (list: MatchDetail[]) => list.forEach((d) => cache.set(d.gameId, d)),
}));
vi.mock("../externalProfile", () => ({
  // No Riot ID in these tests' identity: the OP.GG / U.GG side is skipped.
  fetchExternalMatchesFirstPage: vi.fn(),
  fetchExternalMatchesNextPage: vi.fn(),
  fetchProfileEnrichment: vi.fn(async () => ({})),
  sameExternalMatch: (a: { gameId: number }, b: { gameId: number }) => a.gameId === b.gameId,
}));
vi.mock("../matchStore", () => ({
  readSeason: vi.fn(async () => (stored ? { v: 1, at: 0, seasonStart: Date.UTC(2026, 0, 1), sources: ["client"], ...stored } : null)),
  writeSeason: vi.fn(async (_puuid: string, data: { complete: boolean; details: MatchDetail[] }) => {
    writes.push({ complete: data.complete, count: data.details.length });
  }),
}));

const { loadPlayerSeasonDetails, clearSeasonDetailsCache } = await import("../seasonMatchLoader");

function page(details: MatchDetail[]) {
  for (const d of details) cache.set(d.gameId, d);
  return { games: details.map(game), rawCount: details.length };
}

describe("season loader: complete flag", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    cache.clear();
    sgpPages.length = 0;
    writes.length = 0;
    stored = null;
    clearSeasonDetailsCache();
  });

  it("saves complete when the pages ran out on their own", async () => {
    sgpPages.push(page([detail(3, 1), detail(2, 2), detail(1, 3)]), { games: [], rawCount: 0 });
    await loadPlayerSeasonDetails({ puuid: "me" });
    expect(writes).toEqual([{ complete: true, count: 3 }]);
  });

  it("does not save complete when a page failed halfway, even if the earlier save was complete", async () => {
    stored = { complete: true, clientComplete: true, details: [detail(1, 30)] };
    // First page: new games, none saved yet; then the next page fails.
    sgpPages.push(page([detail(5, 1), detail(4, 2)]), new Error("network"));
    await loadPlayerSeasonDetails({ puuid: "me" });
    expect(writes).toHaveLength(1);
    expect(writes[0]!.complete).toBe(false);
  });

  it("stops at a saved game and saves complete", async () => {
    stored = { complete: true, clientComplete: true, details: [detail(2, 10), detail(1, 20)] };
    sgpPages.push(page([detail(3, 1), detail(2, 10)]), page([detail(99, 15)]));
    await loadPlayerSeasonDetails({ puuid: "me" });
    expect(writes).toEqual([{ complete: true, count: 3 }]);
    // The second page (older than the saved game) was never asked for.
    expect(sgpPages).toHaveLength(1);
  });

  it("does not take the client's short list for the season", async () => {
    sgpPages.push(new Error("no token yet"));
    fallback = { ...page([detail(5, 1), detail(4, 2)]), source: "lcu", whole: false };
    await loadPlayerSeasonDetails({ puuid: "me" });
    fallback = { games: [], source: "lcu", whole: false };
    expect(writes).toEqual([{ complete: false, count: 2 }]);
  });

  it("goes on past a saved game when only OP.GG or U.GG got to the end before", async () => {
    stored = { complete: true, details: [detail(2, 10), detail(1, 20)] };
    // Between them a game of a mode they don't have.
    sgpPages.push(page([detail(3, 1), detail(2, 10)]), page([detail(9, 15), detail(1, 20)]), { games: [], rawCount: 0 });
    await loadPlayerSeasonDetails({ puuid: "me" });
    expect(writes).toEqual([{ complete: true, count: 4 }]);
  });

  it("refreshes from the saved games too, and asks for a small page first", async () => {
    stored = { complete: true, clientComplete: true, details: [detail(2, 10), detail(1, 20)] };
    sgpPages.push(page([detail(3, 1), detail(2, 10)]), page([detail(99, 15)]));
    const { fetchSgpPage } = await import("../matchAnalytics");
    vi.mocked(fetchSgpPage).mockClear();
    await loadPlayerSeasonDetails({ puuid: "me" }, { force: true });
    expect(vi.mocked(fetchSgpPage).mock.calls).toEqual([["me", 0, 20]]);
    expect(writes).toEqual([{ complete: true, count: 3 }]);
  });

  it("does not write the season again when nothing is new", async () => {
    const d = detail(2, 10);
    stored = { complete: true, clientComplete: true, details: [d] };
    sgpPages.push({ games: [game(d)], rawCount: 1 });
    const snap = await loadPlayerSeasonDetails({ puuid: "me" }, { force: true });
    expect(snap.details).toHaveLength(1);
    expect(writes).toEqual([]);
  });

  it("refreshes the full history from what this session has", async () => {
    sgpPages.push(page([detail(2, 10), detail(1, 500)]), { games: [], rawCount: 0 });
    await loadPlayerSeasonDetails({ puuid: "me" }, { sinceMs: 0 });
    sgpPages.push(page([detail(3, 1), detail(2, 10)]), page([detail(98, 600)]));
    const snap = await loadPlayerSeasonDetails({ puuid: "me" }, { sinceMs: 0, force: true });
    expect(snap.details.map((d) => d.gameId)).toEqual([3, 2, 1]);
    expect(sgpPages).toHaveLength(1);
  });
});

describe("merging one match from two sources", () => {
  it("takes the one with every player's numbers over a roster of names, whichever came first", async () => {
    const { mergeSeasonMatchDetails } = await import("../seasonMatchLoader");
    const names = detail(1, 1);
    const full = { ...detail(1, 1), participants: names.participants.map((p) => ({ ...p, stats: { ...p.stats, champLevel: 18, goldEarned: 9000 } })) } as MatchDetail;
    expect(mergeSeasonMatchDetails([names], [full], { puuid: "me" })).toEqual([full]);
    expect(mergeSeasonMatchDetails([full], [names], { puuid: "me" })).toEqual([full]);
  });
});
