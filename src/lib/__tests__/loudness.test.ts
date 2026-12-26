import { expect, it } from "vitest";
import { gainOf, youtubeVolume } from "../loudness";

const db = (gain: number) => 20 * Math.log10(gain);

it("is really quiet at the slider's low end, and rises all the way", () => {
  expect(gainOf(0)).toBe(0);
  expect(db(gainOf(5))).toBeLessThan(-50);
  expect(db(gainOf(40))).toBeCloseTo(-20.4, 0);
  expect(gainOf(100)).toBeCloseTo(0.6);
  for (let v = 5; v <= 100; v += 5) expect(gainOf(v)).toBeGreaterThan(gainOf(v - 5));
  expect(gainOf(400)).toBe(gainOf(100));
});

it("never rounds a quiet YouTube video to silence", () => {
  expect([0, 0.15, 1.4, 9.6, 60].map(youtubeVolume)).toEqual([0, 1, 1, 10, 60]);
});
