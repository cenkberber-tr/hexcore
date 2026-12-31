import { expect, it } from "vitest";
import themeArt from "@/lib/themeArt.ts?raw";

const files = { ...import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }), ...import.meta.glob<string>("/src/**/*.css", { query: "?raw", import: "default", eager: true }) };

// The client's browser redraws only a part of what it blurs when something under it moves: a rectangle of
// the old picture stays (seen in the top bar on 2026-12-31). A still copy is blurred instead (BarBlur.tsx).
it("blurs nothing live", () => {
  expect(Object.entries(files).filter(([, s]) => /backdrop-blur|backdrop-filter:/.test(s)).map(([f]) => f)).toEqual([]);
});

// 0.4.0 gave the bar a GIF as it is: its blur was worked out anew for every frame.
it("blurs only the still picture of the player's own background", () => {
  expect(files["/src/components/layout/PageBackground.tsx"]).toContain("<BarBlur src={ownStillUrl(media)} />");
});

// An SVG filter over a playing film made parts of the client's window go black, again and again (0.4.0).
it("puts no SVG filter on films", () => {
  const rules = themeArt.split("\n").filter((l) => l.includes("filter: url("));
  expect(rules).toHaveLength(1);
  expect(rules[0]).not.toMatch(/img, video|\$\{films\}/);
});
