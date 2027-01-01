import { expect, it } from "vitest";
import { nextSize, sizeStep } from "@/lib/windowStep";

const sizes = (large = true) => [
  { size: "1024x576" as const, fits: true },
  { size: "1280x720" as const, fits: true },
  { size: "1600x900" as const, fits: large },
];

it("goes one size up or down and stops at the ends", () => {
  expect([nextSize(sizes(), 0.8, 1), nextSize(sizes(), 1, 1), nextSize(sizes(), 1.25, 1)]).toEqual(["1280x720", "1600x900", null]);
  expect([nextSize(sizes(), 1.25, -1), nextSize(sizes(), 1, -1), nextSize(sizes(), 0.8, -1)]).toEqual(["1280x720", "1024x576", null]);
});

it("leaves out what doesn't fit the screen, and finds its way from a size that isn't ours", () => {
  expect(nextSize(sizes(false), 1, 1)).toBeNull();
  expect([nextSize(sizes(), 1.5, -1), nextSize(sizes(), 1.5, 1), nextSize(sizes(), 1.1, 1)]).toEqual(["1600x900", null, "1600x900"]);
});

it("is Ctrl with an arrow and nothing else", () => {
  const press = (key: string, held = {}) => sizeStep({ key, ctrlKey: true, altKey: false, shiftKey: false, metaKey: false, ...held });
  expect([press("ArrowUp"), press("ArrowDown"), press("ArrowLeft")]).toEqual([1, -1, null]);
  expect([press("ArrowUp", { ctrlKey: false }), press("ArrowUp", { shiftKey: true }), press("ArrowUp", { altKey: true })]).toEqual([null, null, null]);
});
