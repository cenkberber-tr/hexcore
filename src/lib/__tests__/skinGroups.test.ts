import { describe, expect, it } from "vitest";
import { firstOf, groupSkins, type GroupInfo } from "../skinGroups";

const info: GroupInfo = {
  skins: {
    "1000": { rarity: "kNoRarity" },
    "1001": { rarity: "kEpic", skinLines: [{ id: 5 }] },
    "2001": { rarity: "kLegendary", skinLines: [{ id: 9 }, { id: 6 }] },
    "2002": { rarity: "kEpic", skinLines: [{ id: 7 }] },
  },
  lines: new Map([[5, "Star"], [6, "Arcade"], [7, "Star"], [9, "Wide"]]),
  champions: new Map([[1, { name: "Zed" }], [2, { name: "Ahri" }]]),
};
const items = [1000, 1001, 2001, 2002].map((id) => ({ id, owned: id === 1001 }));
const shape = (by: "tier" | "set" | "champion") => groupSkins(items, by, info, "en").map((g) => [g.items.map((i) => i.id), g.owned]);

describe("skins under headings", () => {
  it("runs tiers from the rarest down", () => {
    expect(shape("tier")).toEqual([[[2001], 0], [[1001, 2002], 1], [[1000], 0]]);
  });
  it("puts sets in alphabetical order, joins those with one name, and leaves the rest last", () => {
    expect(shape("set")).toEqual([[[2001], 0], [[1001, 2002], 1], [[1000], 0]]);
    expect(groupSkins(items, "set", info, "en").map((g) => g.title).slice(0, 2)).toEqual(["Arcade", "Star"]);
  });
  it("puts champions in alphabetical order", () => {
    expect(groupSkins(items, "champion", info, "en").map((g) => g.title)).toEqual(["Ahri", "Zed"]);
  });
  it("puts an animated stage with the skin it belongs to", () => {
    expect(groupSkins([{ id: 99999, skinId: 2001, owned: false }], "champion", info, "en")[0]!.title).toBe("Ahri");
  });
  it("draws only the first ones but counts the whole group", () => {
    const g = firstOf(groupSkins(items, "tier", info, "en"), 2);
    expect(g.map((x) => [x.items.length, x.total])).toEqual([[1, 1], [1, 2]]);
  });
});
