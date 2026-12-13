import { describe, expect, it } from "vitest";
import { loginSkinPool } from "../loginBackdrop";

const DAY = 24 * 60 * 60 * 1000;
const skins = [
  { id: 1, name: "Old Ultimate", rarity: "kUltimate", splashVideoPath: "/a.webm" },
  { id: 2, name: "Exalted", rarity: "kExalted", splashVideoPath: "/b.webm" },
  { id: 3, name: "Still only", rarity: "kEpic" },
];

describe("loginSkinPool", () => {
  it("prefers the newest tiers before anything was seen", () => {
    expect(loginSkinPool(skins, null, 100 * DAY).map((s) => s.id)).toEqual([2]);
  });

  it("prefers a skin first seen in the last 60 days", () => {
    const now = 100 * DAY;
    const fresh = [...skins, { id: 4, name: "New", rarity: "kUltimate", splashVideoPath: "/c.webm" }];
    expect(loginSkinPool(fresh, { 1: 0, 2: 0, 4: now - 10 * DAY }, now).map((s) => s.id)).toEqual([4]);
    // Not yet recorded but the record exists: it arrived just now.
    expect(loginSkinPool(fresh, { 1: 0, 2: 0 }, now).map((s) => s.id)).toEqual([4]);
    // Old news after 60 days.
    expect(loginSkinPool(fresh, { 1: 0, 2: 0, 4: now - 61 * DAY }, now).map((s) => s.id)).toEqual([2]);
  });

  it("falls back to every animated skin", () => {
    expect(loginSkinPool([skins[0]!, skins[2]!], null, 0).map((s) => s.id)).toEqual([1]);
  });
});
