import { expect, it } from "vitest";
import { chooseSkin, SkinMemory, type OwnedSkin } from "@/lib/ownSkin";

const skin = (id: number, more: Partial<OwnedSkin> = {}): OwnedSkin => ({ id, unlocked: true, isBase: id % 1000 === 0, championId: Math.floor(id / 1000), ...more });
const AHRI = [skin(103000), skin(103001), skin(103002), skin(103003, { unlocked: false }), skin(103004, { disabled: true })];

it("takes only skins you own, never the base one", () => {
  const got = new Set(Array.from({ length: 20 }, (_, i) => chooseSkin(AHRI, 103, "random", [], () => i / 20)));
  expect(got).toEqual(new Set([103001, 103002]));
  expect(chooseSkin(AHRI, 103, "random", [], () => 1)).toBe(103002);
});

it("takes a starred one, and leaves the client's choice without one", () => {
  expect(chooseSkin(AHRI, 103, "favorites", [103002, 103003, 1001])).toBe(103002);
  expect(chooseSkin(AHRI, 103, "favorites", [103003])).toBeNull();
  expect(chooseSkin([skin(103000)], 103, "random", [])).toBeNull();
  // The carousel still shows the champion before.
  expect(chooseSkin(AHRI, 1, "random", [])).toBeNull();
});

it("chooses once per champion and keeps what you chose by hand, also after the bench", () => {
  const m = new SkinMemory();
  expect(m.wants(0, 0)).toBe(false);
  expect(m.wants(103, 103000)).toBe(true);
  // Taken before the next answers, which still tell the client's own skin.
  const had = m.take(103);
  expect(m.wants(103, 103000)).toBe(false);
  expect(had).toBeUndefined();
  expect(m.wants(103, 103001)).toBe(false);
  expect(m.wants(103, 103002)).toBe(false);
  // The old champion's skin is told for a moment after a swap.
  expect(m.wants(1, 103002)).toBe(true);
  expect(m.take(1)).toBeUndefined();
  expect(m.wants(1, 103002)).toBe(false);
  expect(m.wants(103, 1000)).toBe(true);
  expect(m.take(103)).toBe(103002);
  m.clear();
  expect(m.wants(1, 1000)).toBe(true);
  expect(m.take(103)).toBeUndefined();
});
