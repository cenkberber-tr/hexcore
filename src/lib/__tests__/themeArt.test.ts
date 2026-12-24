import { describe, expect, it } from "vitest";
import { artFilter, recolour } from "@/lib/themeArt";
import { accentHex, movedTones, THEMES, toRgb, type Rgb } from "@/lib/themes";

const unit = (hex: string) => toRgb(hex).map((v) => v / 255) as Rgb;
const by = (m: [Rgb, Rgb, Rgb], c: Rgb) => m.map((row) => row.reduce((s, v, i) => s + v * c[i]!, 0));

describe("themeArt", () => {
  it("leaves the original's pictures alone", () => {
    expect(artFilter("hextech")).toBeNull();
    expect(artFilter("gone")).toBeNull();
    expect(accentHex("hextech")).toBe("#c8aa6e");
  });
  it("turns the client's gold into every theme's accent and keeps greys grey", () => {
    for (const { id } of THEMES.slice(1)) {
      const { gold } = movedTones(id);
      const to = gold.to.map((v) => v / 255);
      const m = recolour(gold.from.map((v) => v / 255) as Rgb, to as Rgb);
      by(m, unit("#c8aa6e")).forEach((v, i) => expect(v, id).toBeCloseTo(to[i]!, 5));
      for (const grey of [0, 0.4, 1]) by(m, [grey, grey, grey]).forEach((v) => expect(v, id).toBeCloseTo(grey, 5));
    }
  });
  it("writes numbers only, for a grey own colour too", () => {
    for (const choice of ["#808080", "#000000", "#ffffff", "#ff0000", "silver"]) expect(artFilter(choice)).not.toMatch(/NaN|Infinity|undefined/);
  });
});
