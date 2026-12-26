// The client's browser (Chromium 108) knows masks only with the prefix. Stylesheets get it at
// build time; what is written in a style prop has to name both.
import { expect, it } from "vitest";

const files = import.meta.glob("/src/**/*.tsx", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

it("names the prefixed mask wherever a style names the plain one", () => {
  const bare = Object.entries(files).flatMap(([file, text]) => {
    const count = (re: RegExp) => text.match(re)?.length ?? 0;
    return count(/\bmaskImage:/g) > count(/\bWebkitMaskImage:/g) ? [file] : [];
  });
  expect(bare).toEqual([]);
});
