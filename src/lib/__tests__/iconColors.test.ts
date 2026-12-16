import { describe, expect, it } from "vitest";
import { colorSortKey, dominantColor, familyOf } from "../iconColors";

const fill = (rgb: [number, number, number][], n = 100) => {
  const out = new Uint8ClampedArray(n * rgb.length * 4);
  let o = 0;
  for (const c of rgb) for (let i = 0; i < n; i++) (out[o++] = c[0]), (out[o++] = c[1]), (out[o++] = c[2]), (out[o++] = 255);
  return out;
};

describe("icon colours", () => {
  it("finds the main colour", () => {
    expect(familyOf(dominantColor(fill([[200, 30, 30]])))).toBe("red");
    expect(familyOf(dominantColor(fill([[30, 60, 210]])))).toBe("blue");
    expect(familyOf(dominantColor(fill([[40, 170, 60], [20, 20, 20]])))).toBe("green");
  });
  it("calls grey icons white, grey or black", () => {
    expect(familyOf(dominantColor(fill([[240, 240, 235]])))).toBe("white");
    expect(familyOf(dominantColor(fill([[128, 128, 130]])))).toBe("grey");
    expect(familyOf(dominantColor(fill([[12, 12, 14]])))).toBe("black");
  });
  it("sorts in rainbow order", () => {
    expect(colorSortKey([0, 80, 80])).toBeLessThan(colorSortKey([220, 80, 80]));
    expect(colorSortKey([220, 80, 80])).toBeLessThan(colorSortKey([0, 5, 90]));
  });
});
