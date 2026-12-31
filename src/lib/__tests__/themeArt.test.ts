import { describe, expect, it } from "vitest";
import { artFilter, filmTint, recolour, tinted } from "@/lib/themeArt";
import { accentHex, movedTones, THEMES, toHsl, toRgb, type Rgb } from "@/lib/themes";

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
  // The client's browser flickers with an SVG filter over a playing film (0.4.0).
  it("gives films the theme's colour with CSS's own filters alone", () => {
    for (const choice of [...THEMES.slice(1).map((x) => x.id), "#ff0000", "#30ff30", "#2040ff"]) {
      const to = movedTones(choice).teal.to;
      const css = filmTint(to);
      const [, hue, strength] = /^grayscale\(1\) sepia\(1\) hue-rotate\((\d+)deg\) saturate\(([\d.]+)\)$/.exec(css)!;
      const got = tinted(0.35, Number(hue), Number(strength)).map((v) => v * 255) as Rgb;
      const off = Math.abs(((toHsl(got)[0] - toHsl(to)[0] + 540) % 360) - 180);
      expect(off, choice).toBeLessThan(15);
    }
  });
  it("writes numbers only, for a grey own colour too", () => {
    for (const choice of ["#808080", "#000000", "#ffffff", "#ff0000", "silver"]) expect(artFilter(choice)).not.toMatch(/NaN|Infinity|undefined/);
  });
});
