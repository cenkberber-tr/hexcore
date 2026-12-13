// Which items each mode's shop sells, from the item lists in the map files.
import { describe, expect, it } from "vitest";
import { modeItemsFromBin, shopFilter } from "../modeItems";
import type { DDItem } from "../items";

// Shape as in CommunityDragon's map12.bin.json (patch 26.23), trimmed.
const bin = {
  "Maps/Shipping/Map12/Modes/ARAM": { __type: "GameModeMapData", mModeName: "ARAM", itemLists: ["{base}", "{guardian}"] },
  "Maps/Shipping/Map12/Modes/KIWI": { __type: "GameModeMapData", mModeName: "Kiwi", itemLists: ["{base}", "{guardian}", "{mayhem}"] },
  "Maps/Shipping/Map12/Modes/KIWI_JADE": { __type: "GameModeMapData", mModeName: "{ad33a648}", itemLists: ["{legacy}"] },
  "{base}": { __type: "GameModeItemList", mItems: ["Items/3157", "Items/3026"] },
  "{guardian}": { __type: "GameModeItemList", mItems: ["Items/2051"] },
  "{mayhem}": { __type: "GameModeItemList", mItems: ["Items/994403"] },
  "{legacy}": { __type: "GameModeItemList", mItems: ["Items/773516", "Items/773026"] },
};

const item = (name: string, maps: Record<string, boolean>, extra: Partial<DDItem> = {}): DDItem =>
  ({ name, description: "", tags: [], maps, gold: { base: 0, total: 1000, sell: 700, purchasable: true }, stats: {}, ...extra }) as DDItem;

const data: Record<string, DDItem> = {
  "3157": item("Zhonya", { "11": true, "12": true }),
  "3026": item("Guardian Angel", { "11": true, "12": true }),
  "2051": item("Guardian's Horn", { "11": true, "12": true }),
  "994403": item("Golden Spatula", { "12": true }),
  "773516": item("Perfect Hex Core", { "12": true }),
  "773026": item("Guardian Angel", { "12": true }),
  "9174": item("Statikk Sword", {}),
};

describe("mode shops", () => {
  const lists = { ...modeItemsFromBin(bin, [{ id: "aram", mode: "ARAM" }, { id: "mayhem", mode: "Kiwi" }]), sr: ["3157", "3026"] };
  const shop = (id: Parameters<typeof shopFilter>[0]) => Object.keys(data).filter((k) => shopFilter(id, data, lists)(k, data[k]!)).sort();

  it("joins a mode's item lists", () => {
    expect(lists.aram!.sort()).toEqual(["2051", "3026", "3157"]);
    expect(lists.mayhem).toContain("994403");
  });
  it("shows only what the mode sells", () => {
    expect(shop("sr")).toEqual(["3026", "3157"]);
    expect(shop("aram")).toEqual(["2051", "3026", "3157"]);
    expect(shop("mayhem")).toEqual(["2051", "3026", "3157", "994403"]);
  });
  it("puts items no mode sells under removed, without old copies of current items", () => {
    expect(shop("removed")).toEqual(["773516"]);
  });
  it("falls back to Data Dragon's map flags without the lists", () => {
    expect(Object.keys(data).filter((k) => shopFilter("aram", data, null)(k, data[k]!)).length).toBe(6);
    expect(Object.keys(data).filter((k) => shopFilter("removed", data, null)(k, data[k]!))).toEqual([]);
  });
});
