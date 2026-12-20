import { describe, expect, it } from "vitest";
import { CELL, makeCells, openness, openPath, spreadAt } from "@/shell/splash/cells";
import { CLOSE, momentAt, OPEN, OPENED, SPREAD, VANISH } from "@/shell/splash/timing";

describe("the cells that turn the client into Hexcore", () => {
  it.each([
    [1024, 576],
    [1280, 720],
    [1600, 900],
  ])("cover a %ix%i window", (width, height) => {
    const cells = makeCells(width, height);
    for (let x = 0; x <= width; x += 16) {
      for (let y = 0; y <= height; y += 16) {
        expect(cells.some((c) => Math.hypot(c.x - x, c.y - y) <= CELL)).toBe(true);
      }
    }
  });

  it("are all shut before and all open after", () => {
    const cells = makeCells(1280, 720);
    expect(cells.every((c) => openness(c, 0) === 0)).toBe(true);
    expect(cells.every((c) => openness(c, 1) === 1)).toBe(true);
    expect(openPath(cells, 0)).toBe("M0 0z");
  });

  it("start whole and end shut when Hexcore leaves", () => {
    expect(spreadAt(momentAt("leave", 0).t)).toBe(1);
    expect(momentAt("leave", 0).t).toBe(OPENED);
    expect(spreadAt(momentAt("leave", CLOSE).t)).toBeCloseTo(0);
    expect(momentAt("leave", CLOSE + VANISH).gone).toBeCloseTo(1);
    expect(spreadAt(momentAt("enter", OPEN + SPREAD).t)).toBeCloseTo(1);
  });
});
