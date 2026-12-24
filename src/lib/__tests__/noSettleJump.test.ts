// A box that grows from almost its full size jumps onto the pixel grid when the growth ends
// (CLAUDE.md, invariant 15): menus and dialogs fade in where they stand instead.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

describe("entrances", () => {
  it("never grow a box from almost its full size", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const found = Object.entries(sources).flatMap(([file, text]) =>
      text.split("\n").flatMap((line, i) => (/initial=.*scale: 0\.9[1-9]/.test(line) && !line.includes("motion.img") ? [`${file}:${i + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});
