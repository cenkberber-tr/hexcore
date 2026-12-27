import { expect, it } from "vitest";
import { coverOf } from "@/components/WholePicture";

it("fills the box from the middle of the picture", () => {
  // A wide splash in a tall honor card: whole height, the sides cut alike.
  const part = coverOf({ w: 1280, h: 720 }, { w: 254, h: 356 });
  expect(part.h).toBeCloseTo(720);
  expect(part.y).toBeCloseTo(0);
  expect(part.w / part.h).toBeCloseTo(254 / 356);
  expect(part.x * 2 + part.w).toBeCloseTo(1280);
  expect(coverOf({ w: 100, h: 400 }, { w: 200, h: 200 })).toEqual({ x: 0, y: 150, w: 100, h: 100 });
});
