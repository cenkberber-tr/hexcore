import { expect, it } from "vitest";
import { nextOf } from "@/host/tabKey";

it("goes to the next text box and round again", () => {
  expect(nextOf(0, 2, false)).toBe(1);
  expect(nextOf(1, 2, false)).toBe(0);
  expect(nextOf(0, 2, true)).toBe(1);
  expect(nextOf(0, 1, false)).toBe(0);
});
