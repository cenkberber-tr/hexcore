import { describe, expect, it, vi } from "vitest";
import { firstPageOf, type MatchHistorySnapshot } from "@/features/matches/MatchList";
import type { MatchGame } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {}, Resource: class {} }));

const snap = (n: number): MatchHistorySnapshot => ({ at: 1, games: Array.from({ length: n }, (_, i) => ({ gameId: i, gameCreation: 1000 - i }) as MatchGame), source: "sgp", sources: ["client"], hasMore: false, nextIndex: n, sgpOldest: 1000 - n, extPage: 9, opggCursor: "x" });

describe("a kept profile's first page of matches", () => {
  it("starts paging over when it was cut, so no game in between is skipped", () => {
    expect(firstPageOf(snap(340))).toMatchObject({ hasMore: true, nextIndex: 0, sgpOldest: Number.POSITIVE_INFINITY, extPage: 1, opggCursor: undefined });
    expect(firstPageOf(snap(340)).games).toHaveLength(40);
  });
  it("mends one that was cut and saved before", () => {
    expect(firstPageOf({ ...snap(40), nextIndex: 340 })).toMatchObject({ hasMore: true, nextIndex: 0, sgpOldest: Number.POSITIVE_INFINITY });
  });
  it("stays as it is when it fits", () => {
    const short = snap(20);
    expect(firstPageOf(short)).toBe(short);
  });
});
