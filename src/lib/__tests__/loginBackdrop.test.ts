import { describe, expect, it } from "vitest";
import { namesSkin, pickBackdrop, searchBackdrops, stayFor } from "../loginBackdrop";
import { OLD_LOGINS, oldLoginName } from "../oldLogins";
import { barShare, zoomFor } from "@/shell/useBarZoom";

describe("pickBackdrop", () => {
  const pool = ["a", "b", "c", "d"].map((key) => ({ key }));
  it("draws each alike", () => {
    expect([0, 0.3, 0.6, 0.9].map((r) => pickBackdrop(pool, [], () => r)?.key)).toEqual(["a", "b", "c", "d"]);
  });
  it("leaves out those shown lately, until the others had their turn", () => {
    expect([0, 0.99].map((r) => pickBackdrop(pool, ["a", "b", "c"], () => r)?.key)).toEqual(["d", "d"]);
    expect([0, 0.99].map((r) => pickBackdrop(pool, ["a", "b", "c", "d"], () => r)?.key)).toEqual(["a", "a"]);
    // Others not in the pool (a kind switched off) don't count.
    expect(pickBackdrop(pool, ["a", "x", "y", "z"], () => 0)?.key).toBe("b");
  });
  it("repeats only a single one", () => {
    expect(pickBackdrop([pool[3]!], ["d"])?.key).toBe("d");
    expect(pickBackdrop([], [])).toBeNull();
  });
});

describe("namesSkin", () => {
  it("knows a skin's trailer from a champion's", () => {
    const data = { "234000": { id: 234000, name: "Viego" }, "234037": { id: 234037, name: "Yeraltı Kralı Viego" } };
    expect(namesSkin("Yeraltı Kralı Viego | Çıkış Tanıtımı", data)).toBe(true);
    expect(namesSkin("Viego, Mahvolmuş Kral", data)).toBe(false);
  });
});

describe("stayFor", () => {
  it("is whole rounds of the video, about half a minute", () => {
    expect(stayFor(10)).toBe(30_000);
    expect(stayFor(13)).toBe(26_000);
    expect(stayFor(38)).toBe(38_000);
    expect(stayFor(NaN)).toBe(30_000);
  });
});

describe("old login screens", () => {
  it("are each there once, oldest first", () => {
    expect(new Set(OLD_LOGINS.map((o) => o.id)).size).toBe(OLD_LOGINS.length);
    expect(OLD_LOGINS.map((o) => o.year)).toEqual(OLD_LOGINS.map((o) => o.year).sort((a, b) => a - b));
  });
  it("take a champion's title in the app's language", () => {
    const titles = new Map([["Lucian", "Arındırıcı"]]);
    expect(oldLoginName("Lucian, the Purifier", titles)).toBe("Lucian, Arındırıcı");
    expect(oldLoginName("High Noon Lucian", titles)).toBe("High Noon Lucian");
  });
  it("stay a minute, not for the whole song", () => {
    expect(stayFor(170)).toBe(60_000);
  });
});

describe("black bars", () => {
  it("are cropped only where two frames have them", () => {
    const frame = (bar: number) => Array.from({ length: 100 }, (_, y) => (y < bar || y >= 100 - bar ? 2 : 90));
    expect(barShare(frame(12))).toBeCloseTo(0.12);
    expect(barShare(frame(0))).toBe(0);
    expect(barShare(Array(100).fill(0))).toBe(0);
    expect(zoomFor([0, 0.12, 0.12])).toBeCloseTo(1.326, 2);
    expect(zoomFor([0, 0.12, 0])).toBe(1);
    expect(zoomFor([0.3, 0.3, 0.12])).toBe(1);
  });
});

describe("searchBackdrops", () => {
  const all = [{ name: "2014 Dünya Şampiyonası", words: "World Championship 2014" }, { name: "Lucian, Arındırıcı (2013)", words: "Lucian, the Purifier" }];
  const found = (typed: string) => searchBackdrops(all, typed).map((b) => b.name[0]);
  it("finds by either language, the year, in any order and without accents", () => {
    expect(found("dunya 2014")).toEqual(["2"]);
    expect(found("purifier")).toEqual(["L"]);
    expect(found("2013 LUCİAN")).toEqual(["L"]);
    expect(found(" ")).toEqual(["2", "L"]);
    expect(found("teemo")).toEqual([]);
  });
});
