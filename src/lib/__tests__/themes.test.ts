import { describe, expect, it } from "vitest";
import css from "@/index.css?raw";
import tailwind from "../../../tailwind.config.js?raw";
import { brightness, fromHsl, smokeTint, themeOf, THEMES, themeVars, toHsl, TONES, toRgb } from "@/lib/themes";

describe("themes", () => {
  it("turns colours to and fro", () => {
    for (const hex of ["#c8aa6e", "#0ac8b9", "#010a13", "#ff0000", "#808080"]) expect(fromHsl(toHsl(toRgb(hex)))).toEqual(toRgb(hex));
  });
  it("has every tone in the stylesheet and in Tailwind, as it was", () => {
    for (const [name, hex] of [...Object.entries(TONES.gold), ...Object.entries(TONES.glow)]) {
      expect(css).toContain(`--${name}: ${toRgb(hex).join(" ")};`);
      expect(tailwind).toContain(`"${name}"`);
    }
  });
  it("has the details' tones in the stylesheet", () => {
    for (const [name, hex] of [...Object.entries(TONES.detail), ...Object.entries(TONES.cool)]) expect(css).toContain(`--${name}: ${toRgb(hex).join(" ")};`);
  });
  it("leaves the original alone, and an unknown choice is the original", () => {
    expect(themeVars("hextech")).toEqual({});
    expect(themeVars("gone")).toEqual({});
    expect(themeOf("gone").id).toBe("hextech");
    expect(smokeTint("hextech")).toBeNull();
  });
  it("keeps every tone as light as it was, in every theme and any own colour", () => {
    for (const choice of [...THEMES.slice(1).map((x) => x.id), "#000000", "#ffffff", "#ff0000", "#0000ff", "#1a1a1a"]) {
      const vars = themeVars(choice);
      for (const [name, tone] of [...Object.entries(TONES.gold), ...Object.entries(TONES.glow)])
        expect(Math.abs(brightness(vars[name]!.split(" ").map(Number) as [number, number, number]) - brightness(toRgb(tone))), `${choice} ${name}`).toBeLessThan(0.012);
    }
  });
});
