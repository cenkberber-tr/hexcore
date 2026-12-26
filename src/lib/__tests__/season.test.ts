import { afterEach, expect, it, vi } from "vitest";
import { rememberSeasonEnd, seasonStartMs, seasonYear } from "@/lib/season";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
afterEach(() => void vi.unstubAllGlobals());

it("keeps the old season until the client's end of it", () => {
  const end = day(2027, 1, 6);
  expect([day(2026, 12, 31), day(2027, 1, 1), day(2027, 1, 5), day(2027, 1, 7), day(2027, 3, 1)].map((n) => seasonYear(n, end))).toEqual([2026, 2026, 2026, 2027, 2027]);
  // The new season is told already, with an end of its own.
  expect(seasonYear(day(2027, 1, 7), day(2027, 4, 28))).toBe(2027);
});

it("goes by the usual start when the client hasn't said", () => {
  expect([seasonYear(day(2027, 1, 3), 0), seasonYear(day(2027, 1, 9), 0), seasonYear(day(2028, 1, 3), day(2027, 1, 6))]).toEqual([2026, 2027, 2027]);
});

it("remembers the client's word", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  rememberSeasonEnd(day(2027, 1, 12));
  expect(seasonStartMs(day(2027, 1, 10))).toBe(Date.UTC(2026, 0, 1));
});
