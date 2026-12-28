import { describe, expect, it } from "vitest";
import { merged, shared, type Box } from "@/features/pass/floats";

describe("what lies over the client's page", () => {
  it("counts only for the part over the opening", () => {
    expect(shared([50, 50, 300, 90], [100, 0, 200, 80])).toEqual([100, 50, 200, 80]);
    expect(shared([0, 0, 100, 80], [100, 0, 200, 80])).toBeNull();
  });
  it("becomes one box where boxes touch, or the cut would open again between them", () => {
    const boxes: Box[] = [[0, 0, 10, 10], [30, 0, 40, 10], [8, 5, 32, 8], [100, 100, 110, 110]];
    expect(merged(boxes)).toEqual([[0, 0, 40, 10], [100, 100, 110, 110]]);
  });
  it("leaves boxes apart alone", () => {
    const boxes: Box[] = [[0, 0, 10, 10], [20, 20, 30, 30]];
    expect(merged(boxes)).toEqual(boxes);
  });
});
