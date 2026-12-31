import { expect, it } from "vitest";
import { pathSound, runeSound, SOUND_NAMES } from "@/lib/sounds";

const files = import.meta.glob<string>("/src/**/*.tsx", { query: "?raw", import: "default", eager: true });

it("names only sounds there are", () => {
  // data-sound="…", and the parts that hand it on: sound="…".
  const named = Object.values(files).flatMap((s) => [...s.matchAll(/\b(?:data-)?sound=(?:"(\w+)"|\{[^{}]*\})/g)].flatMap((m) => (m[1] ? [m[1]] : [...m[0].matchAll(/"(\w+)"/g)].map((x) => x[1]!))));
  expect(named.length).toBeGreaterThan(60);
  expect([...new Set(named)].filter((n) => n !== "none" && !SOUND_NAMES.has(n))).toEqual([]);
});

it("gives a rune its own sound, the others the shared one", () => {
  expect(runeSound(8021)).toMatch(/prec-keystone-ff\.ogg$/);
  expect(runeSound(9111)).toMatch(/runes-default\.ogg$/);
  expect([pathSound(8000, true), pathSound(8400, false)].map((x) => x.split("/").pop())).toEqual(["sfx-perks-prec-primary-intro.ogg", "sfx-perks-res-secondary-intro.ogg"]);
});
