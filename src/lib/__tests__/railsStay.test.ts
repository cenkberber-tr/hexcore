import { expect, it } from "vitest";

const files = import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true });

// A marker without it is measured while its page is hidden, and flies in from the top left (motion.tsx).
it("gives every sliding marker layoutDependency", () => {
  const bad = Object.entries(files).flatMap(([f, s]) => [...s.matchAll(/<motion\.span\b[^>]*?layoutId=/g)].filter((m) => !m[0].includes("layoutDependency=")).map(() => f));
  expect(bad).toEqual([]);
});
