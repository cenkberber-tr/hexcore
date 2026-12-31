import { expect, it } from "vitest";

const files = { ...import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }), ...import.meta.glob<string>("/src/**/*.css", { query: "?raw", import: "default", eager: true }) };

// The client's browser redraws only a part of what it blurs when something under it moves: a rectangle of
// the old picture stays (seen in the top bar on 2026-12-31). A still copy is blurred instead (BarBlur.tsx).
it("blurs nothing live", () => {
  expect(Object.entries(files).filter(([, s]) => /backdrop-blur|backdrop-filter:/.test(s)).map(([f]) => f)).toEqual([]);
});
