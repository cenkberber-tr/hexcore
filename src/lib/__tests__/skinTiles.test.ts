import { describe, expect, it } from "vitest";
import { carouselOffsets, carouselStep, tilePlace, wrapAt } from "@/lib/skinTiles";

describe("the skin carousel", () => {
  it("keeps the shown skin in the middle, however few there are", () => {
    expect([1, 2, 3, 4, 5, 12].map((n) => carouselOffsets(0, n))).toEqual([[0], [0, 1], [-1, 0, 1], [-2, -1, 0, 1, 2], [-2, -1, 0, 1, 2], [-2, -1, 0, 1, 2]]);
    expect(carouselOffsets(1, 2)).toEqual([-1, 0]);
    expect(carouselOffsets(0, 0)).toEqual([]);
    for (const n of [1, 2, 3, 4, 9]) for (let at = 0; at < n; at++) expect(carouselOffsets(at, n)).toContain(0);
  });
  it("turns the shorter way round", () => {
    expect(carouselStep(0, 11, 12)).toBe(-1);
    expect(carouselStep(11, 0, 12)).toBe(1);
    expect(carouselStep(2, 5, 12)).toBe(3);
    expect([carouselStep(0, 1, 2), carouselStep(1, 0, 2), carouselStep(2, 0, 3)]).toEqual([1, -1, 1]);
    for (let n = 1; n < 9; n++) for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) expect(wrapAt(a + carouselStep(a, b, n), n)).toBe(b);
  });
  it("lays the row out evenly round the middle", () => {
    const row = [-2, -1, 0, 1, 2].map(tilePlace);
    expect(row[0]!.left).toBe(0);
    expect(row[4]!.left + row[4]!.width).toBe(460);
    expect(row[2]!.left + row[2]!.width / 2).toBe(230);
    for (let i = 1; i < 5; i++) expect(row[i]!.left - row[i - 1]!.left - row[i - 1]!.width).toBe(14);
  });
});
