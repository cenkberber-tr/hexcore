import { describe, expect, it } from "vitest";
import { backdropPool, lastShown, namesSkin, ownBackdrop, pickBackdrop, searchBackdrops, stayFor } from "../loginBackdrop";
import { stillSize } from "../ownMedia";
import { useSettings } from "@/stores/settings";
import { OLD_LOGINS, oldLoginName } from "../oldLogins";
import { barShare, sideShare, zoomFor } from "@/shell/useBarZoom";

describe("lastShown", () => {
  it("lists the last ones first, without the one on show and those that are gone", () => {
    const all = ["a", "b", "c", "d"].map((key) => ({ key }));
    expect(lastShown(all, ["d", "a", "gone", "b", "c"], "c", 2).map((b) => b.key)).toEqual(["b", "a"]);
  });
});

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
    expect(oldLoginName("High Noon Lucian", titles, "Vahşi Batılı Lucian")).toBe("Vahşi Batılı Lucian");
  });
  it("finds a title however the English one is written, for two champions, and for Nunu", () => {
    const tr = new Map([["Zyra", "Dikenli Cazibe"], ["Xayah", "Asi"], ["Rakan", "Gönülçelen"], ["Nunu ve Willump", "Yeti Süvarisi"]]);
    expect(oldLoginName("Zyra, Rise of the Thorns", tr)).toBe("Zyra, Dikenli Cazibe");
    expect(oldLoginName("Xayah & Rakan, the Rebel & the Charmer", tr)).toBe("Xayah, Asi & Rakan, Gönülçelen");
    expect(oldLoginName("Nunu & Willump, the Boy and his Yeti", tr)).toBe("Nunu ve Willump, Yeti Süvarisi");
  });
  it("names events in the app's language and keeps their year", () => {
    useSettings.setState({ language: "tr" });
    expect(["Snowdown 2013", "Lunar Revel 2014", "PROJECT: Reckoning", "K/DA: POP/STARS", "MSI 2016"].map((n) => oldLoginName(n, new Map()))).toEqual(["Kartopu Savaşı 2013", "Ay Festivali 2014", "KOD ADI: Hesaplaşma", "K/DA: POP/STARS", "MSI 2016"]);
    useSettings.setState({ language: "en" });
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
  it("crops bars on both sides, not a scene that is dark on one", () => {
    const columns = (left: number, right: number) => Array.from({ length: 320 }, (_, x) => (x < left || x >= 320 - right ? 0 : 90));
    expect(sideShare(columns(28, 28))).toBeCloseTo(0.0875);
    expect(sideShare(columns(28, 30))).toBeCloseTo(0.0875);
    expect(sideShare(columns(100, 28))).toBe(0);
    expect(sideShare(Array(320).fill(0))).toBe(0);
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

describe("the player's own", () => {
  const file = { id: "a".repeat(32), name: "Holiday", ext: "mp4", video: true, still: true };
  it("a video has its still picture, a moving picture stands still when nothing should move", () => {
    const own = "http://127.0.0.1:47311/own/";
    expect(ownBackdrop(file, true)).toMatchObject({ key: `own:${file.id}`, kind: "own", image: `${own}${file.id}/still`, video: `${own}${file.id}` });
    const gif = { ...file, ext: "gif", video: false };
    expect(ownBackdrop(gif, true)).toMatchObject({ image: `${own}${file.id}`, video: null });
    expect(ownBackdrop(gif, false).image).toBe(`${own}${file.id}/still`);
  });
  it("can be the only kind, and with none left everything plays again", () => {
    const all = [{ kind: "own" as const }, { kind: "skins" as const }];
    expect(backdropPool(all, ["skins"])).toEqual([all[0]]);
    expect(backdropPool([all[1]!], ["skins"])).toEqual([all[1]]);
  });
  it("draws the still no larger than it is", () => {
    expect(stillSize(3840, 2160)).toEqual({ width: 1920, height: 1080 });
    expect(stillSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
