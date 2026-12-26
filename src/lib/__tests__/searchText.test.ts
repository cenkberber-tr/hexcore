import { expect, it } from "vitest";
import { filterItems, type GroupItem } from "@/lib/collectionGroups";
import { changeTag } from "@/lib/patchNotes";
import { fold } from "@/lib/searchText";

it("finds names whichever way their i and accents are typed", () => {
  for (const [name, typed] of [["Irelia", "irelia"], ["Illaoi", "ILLAOI"], ["Infinity Edge", "infinity"], ["Jarvan IV", "jarvan iv"], ["İblis", "iblis"], ["Kızıl Şimşek", "kizil simsek"]])
    expect(fold(name!)).toContain(fold(typed!));
  const item = { id: 1, name: "Irelia", owned: true } as unknown as GroupItem;
  expect(filterItems([item], "irelia", false, false)).toHaveLength(1);
});

it("leaves no search box with plain Turkish lowercase", () => {
  const sources = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/__tests__/**"], { query: "?raw", import: "default", eager: true });
  expect(Object.keys(sources).length).toBeGreaterThan(100);
  expect(Object.entries(sources).filter(([, text]) => /toLocaleLowerCase\([^)]*\)\.includes\(/.test(text)).map(([file]) => file)).toEqual([]);
});

it("reads the patch notes' marks in both languages", () => {
  expect(changeTag(["YENİ", "MERMİLER"], "YENİ MERMİLER: isabet")).toEqual({ tag: "new", rest: "MERMİLER: isabet" });
  expect(changeTag(["NEW"], "NEW - Effect: haste")).toEqual({ tag: "new", rest: "Effect: haste" });
  expect(changeTag(["KALDIRILDI"], "KALDIRILDI Etki")).toEqual({ tag: "removed", rest: "Etki" });
  expect(changeTag(["Yenilenme"], "Yenilenme: 5")).toEqual({ tag: null, rest: "Yenilenme: 5" });
});
