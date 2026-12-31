import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSgpRows } from "@/lib/matchAnalytics";
import { readHistory, writeHistory, type SavedHistory } from "@/lib/liveHistoryStore";
import { forgetHistories, heldHistory, lastGames, loadHistory, loadHistoryPatiently, numbersOf, sameMode, scopeStart, type HistoryRow, type LiveHistory } from "@/lib/liveHistory";

vi.mock("@/lib/matchAnalytics", () => ({ fetchSgpRows: vi.fn() }));
const disk = new Map<string, SavedHistory>();
vi.mock("@/lib/liveHistoryStore", () => ({ readHistory: vi.fn(async (id: string) => disk.get(id) ?? null), writeHistory: vi.fn(async (id: string, h: SavedHistory) => void disk.set(id, h)) }));
const DAY = 86_400_000;
const now = Date.UTC(2026, 5, 15);
const row = (id: number, daysAgo: number, more: Partial<HistoryRow> = {}): HistoryRow => ({ id, at: now - daysAgo * DAY, queueId: 420, championId: 1, seconds: 1800, win: true, kills: 4, deaths: 2, assists: 6, ...more });

describe("the live game panel's numbers", () => {
  const h: LiveHistory = {
    since: 0,
    rows: [row(1, 1), row(2, 2, { queueId: 2400, win: false }), row(3, 3, { championId: 9 }), row(4, 4, { seconds: 100 }), row(5, 5, { queueId: 0 }), row(6, 60, { win: false }), row(7, 400)],
  };
  const of = (mode: "all" | "this", period: "month" | "season") => {
    const n = numbersOf(h, 1, 420, { mode, period }, now);
    return [n.champion.games, n.champion.wins, n.all.games];
  };
  it("count the chosen modes and period, without remakes, customs and last year", () => {
    expect(of("all", "month")).toEqual([2, 1, 3]);
    expect(of("this", "month")).toEqual([1, 1, 2]);
    expect(of("all", "season")).toEqual([3, 1, 4]);
    expect(of("this", "season")).toEqual([2, 1, 3]);
  });
  it("say while games are still missing", () => {
    const part = { rows: h.rows, since: now - 40 * DAY };
    expect(numbersOf(part, 1, 420, { mode: "all", period: "month" }, now).whole).toBe(true);
    expect(numbersOf(part, 1, 420, { mode: "all", period: "season" }, now).whole).toBe(false);
  });
  it("take normal games as one mode and the last games from every mode", () => {
    expect([sameMode(400, 490), sameMode(420, 440), sameMode(450, 2400)]).toEqual([true, false, false]);
    expect([sameMode(1700, 1750), sameMode(2400, 3270), sameMode(1750, 2400)]).toEqual([true, true, false]);
    expect(lastGames(h, 1)).toMatchObject({ games: 5, results: [true, false, true, false, true], onChampion: 4 });
  });
});

describe("loading a player's games", () => {
  const page = vi.mocked(fetchSgpRows);
  beforeEach(() => {
    forgetHistories();
    disk.clear();
    page.mockReset();
    // A game a day, 120 of them.
    const today = Date.now();
    page.mockImplementation(async (_, start, count) => {
      const rows = Array.from({ length: Math.max(0, Math.min(count, 120 - start)) }, (_, i) => ({ ...row(start + i + 1, 0), at: today - (start + i) * DAY }));
      return { rows, raw: rows.length };
    });
  });
  it("reads as far back as is asked, then goes on from there", async () => {
    const seen: number[] = [];
    await loadHistory("a", scopeStart("month", Date.now()), (h) => seen.push(h.rows.length), () => true);
    expect(seen).toEqual([50]);
    await loadHistory("a", 0, (h) => seen.push(h.rows.length), () => true);
    expect(seen).toEqual([50, 100, 120]);
    expect(page.mock.calls.map((c) => c[1])).toEqual([0, 50, 100]);
    expect(heldHistory("a")).toMatchObject({ since: 0 });
    await loadHistory("a", 0, () => seen.push(-1), () => true);
    expect(page).toHaveBeenCalledTimes(3);
  });
  it("asks for no more than two players at once, and for a page once", async () => {
    let now = 0;
    let most = 0;
    page.mockImplementation(async () => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 5));
      now--;
      return { rows: [row(1, 1)], raw: 1 };
    });
    await Promise.all(["a", "b", "c", "d", "a"].map((id) => loadHistory(id, 0, () => undefined, () => true)));
    expect(most).toBe(2);
    expect(page).toHaveBeenCalledTimes(4);
  });
  it("asks only for the new games of a player it knows, and older ones after the kept ones", async () => {
    const today = Date.now();
    // Kept two days ago: the 60 games before the last 3.
    const kept = Array.from({ length: 60 }, (_, i) => ({ ...row(i + 4, 0), at: today - (i + 3) * DAY }));
    disk.set("a", { rows: kept, since: kept[59]!.at, raw: 60 });
    const seen: number[] = [];
    await loadHistory("a", scopeStart("month", today), (h) => seen.push(h.rows.length), () => true);
    expect(page.mock.calls.map((c) => [c[1], c[2]])).toEqual([[0, 20]]);
    expect(seen).toEqual([60, 63]);
    await loadHistory("a", 0, () => undefined, () => true);
    expect(page.mock.calls[1]!.slice(1)).toEqual([58, 50]);
    expect(heldHistory("a")!.rows.map((r) => r.id)).toEqual(Array.from({ length: 120 }, (_, i) => i + 1));
    expect(disk.get("a")).toMatchObject({ since: 0, raw: 120 });
  });
  it("leaves no hole between the new games and kept ones they don't reach", async () => {
    disk.set("a", { rows: [{ ...row(110, 0), at: Date.now() - 109 * DAY }], since: Date.now() - 109 * DAY, raw: 1 });
    await loadHistory("a", Date.now() - 15 * DAY, () => undefined, () => true);
    expect(disk.get("a")!.rows).toHaveLength(20);
    expect(heldHistory("a")!.rows.some((r) => r.id === 110)).toBe(false);
    expect([vi.mocked(readHistory).mock.calls.length > 0, vi.mocked(writeHistory).mock.calls.length > 0]).toEqual([true, true]);
  });
  it("ends when the panel is gone, and doesn't hold the others up after an error", async () => {
    await loadHistory("a", 0, () => undefined, () => false);
    expect(page).not.toHaveBeenCalled();
    page.mockRejectedValueOnce(new Error("no"));
    await expect(loadHistory("a", 0, () => undefined, () => true)).rejects.toThrow("no");
    await loadHistory("a", 0, () => undefined, () => true);
    expect(heldHistory("a")?.rows).toHaveLength(120);
  });
  it("asks again when a page can't be had, and gives up in the end", async () => {
    vi.useFakeTimers();
    try {
      page.mockRejectedValueOnce(new Error("busy"));
      const done = loadHistoryPatiently("a", scopeStart("month", Date.now()), () => undefined, () => true);
      await vi.advanceTimersByTimeAsync(10_000);
      await done;
      expect(heldHistory("a")?.rows).toHaveLength(50);
      page.mockReset();
      page.mockRejectedValue(new Error("down"));
      const never = expect(loadHistoryPatiently("b", 0, () => undefined, () => true)).rejects.toThrow("down");
      await vi.advanceTimersByTimeAsync(60_000);
      await never;
      expect(page).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
