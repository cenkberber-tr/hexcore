// Items across every patch: versions, fingerprints, change points and removed items.
import { describe, expect, it } from "vitest";
import { archivedItems, archivedKey, changePoints, indexPatch, lastSightings, patchVersions, soldOnRegularMap, type PatchIndex } from "../itemArchive";
import { bodyText, type DDItem } from "../items";

const item = (name: string, extra: Partial<DDItem> = {}): DDItem =>
  ({ name, description: "<mainText>x</mainText>", tags: [], maps: { "11": true }, gold: { base: 0, total: 1000, sell: 700, purchasable: true }, stats: {}, ...extra }) as DDItem;

describe("patchVersions", () => {
  it("keeps the newest build of each patch and drops lolpatch entries", () => {
    expect(patchVersions(["15.24.1", "lolpatch_7.20", "15.23.2", "15.23.1", "0.151.101", "0.151.2"])).toEqual(["15.24.1", "15.23.2", "0.151.101"]);
  });
});

describe("soldOnRegularMap", () => {
  it("leaves out champion items, hidden ones, event maps and Arena", () => {
    expect(soldOnRegularMap(item("Duskblade of Draktharr"))).toBe(true);
    expect(soldOnRegularMap(item("Gangplank upgrade", { requiredChampion: "Gangplank" }))).toBe(false);
    expect(soldOnRegularMap(item("Hidden", { hideFromAll: true }))).toBe(false);
    expect(soldOnRegularMap(item("Event", { maps: { "21": true } }))).toBe(false);
    expect(soldOnRegularMap(item("Arena", { maps: { "30": true } }))).toBe(false);
    expect(soldOnRegularMap(item("Free", { gold: { base: 0, total: 0, sell: 0, purchasable: true } }))).toBe(false);
  });
});

describe("changePoints", () => {
  it("lists the patches where the fingerprint changed", () => {
    const a = indexPatch({ "1": item("A") });
    const b = indexPatch({ "1": item("A", { gold: { base: 0, total: 1100, sell: 770, purchasable: true } }) });
    const index = new Map<string, PatchIndex>([
      ["3.0.1", b],
      ["2.0.1", b],
      ["1.0.1", a],
    ]);
    expect(changePoints("1", ["3.0.1", "2.0.1", "1.0.1"], index)).toEqual([{ newer: "2.0.1", older: "1.0.1" }]);
    // A patch missing from the index is skipped over.
    expect(changePoints("1", ["3.0.1", "2.5.1", "1.0.1"], index)).toEqual([{ newer: "3.0.1", older: "1.0.1" }]);
  });
});

describe("lastSightings", () => {
  it("finds removed items by name, from the last patch they were sold in", () => {
    // What the regular shops sell now (an unbuyable Duskblade copy and Arena's copy don't count).
    const sold = ["Youmuu's Ghostblade"];
    const index = new Map<string, PatchIndex>([
      ["13.9.1", indexPatch({ "6691": item("Duskblade of Draktharr"), "3142": item("Youmuu's Ghostblade"), "447000": item("Arena Only", { maps: { "30": true } }) })],
      ["12.1.1", indexPatch({ "6691": item("Duskblade of Draktharr"), "3147": item("Duskblade of Draktharr") })],
      ["8.1.1", indexPatch({ "3147": item("Duskblade of Draktharr"), "3042": item("Muramana", { requiredChampion: "X" }) })],
    ]);
    const last = lastSightings(["13.9.1", "12.1.1", "8.1.1"], index, sold);
    expect([...last.entries()]).toEqual([["duskblade of draktharr", { id: "6691", version: "13.9.1" }]]);
  });
});

describe("archivedItems", () => {
  it("keys old items by patch and keeps their recipe from that patch", () => {
    const { shop, byId } = archivedItems([
      { id: "6691", version: "13.9.1", item: item("Duskblade of Draktharr", { from: ["3134", "1036"], into: ["7002"] }), parts: { "3134": item("Serrated Dirk", { from: ["1036"] }), "1036": item("Long Sword") } },
    ]);
    expect(shop.map((i) => [i.id, i.raw, i.version])).toEqual([[archivedKey("13.9.1", "6691"), "6691", "13.9.1"]]);
    expect(shop[0]!.from).toEqual(["3134@13.9.1", "1036@13.9.1"]);
    expect(shop[0]!.into).toEqual([]);
    expect(byId.get("3134@13.9.1")?.from).toEqual(["1036@13.9.1"]);
    expect(byId.get("1036@13.9.1")?.name).toBe("Long Sword");
  });
});

describe("bodyText", () => {
  it("marks numbers the game fills in at runtime instead of showing 0", () => {
    expect(bodyText("<mainText>4 saniyeliğine 0 Büyü Hasarı (0 sn.)</mainText>")).toContain("4 saniyeliğine ? Büyü Hasarı (? sn.)");
    expect(bodyText("<mainText>0,5 sn. %0 +0 10 0.25</mainText>")).toContain("0,5 sn. %0 +0 10 0.25");
  });
});
