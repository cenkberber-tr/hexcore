import { expect, it } from "vitest";

const sources = import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true });
/** A picture that zooms by itself on hover. */
const zooms = (source: string) => [...source.matchAll(/<(?:img|GameImage)\b[\s\S]*?\/>/g)].some((tag) => tag[0].includes("hover:scale"));

// The client's browser draws such a picture in pieces (index.css, "Hover zooms").
it("zooms no picture itself on hover, only a box around it", () => {
  expect(Object.keys(sources).length).toBeGreaterThan(0);
  expect(zooms('<GameImage src={a} className="h-full group-hover:scale-[1.03]" />')).toBe(true);
  expect(Object.entries(sources).filter(([, source]) => zooms(source)).map(([path]) => path)).toEqual([]);
});
