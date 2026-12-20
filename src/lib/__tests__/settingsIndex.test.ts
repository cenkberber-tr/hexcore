import { describe, expect, it } from "vitest";
import { NAV, plain, searchSettings, SETTINGS } from "@/features/settings/settingsIndex";

const rows = Object.values(import.meta.glob<string>("/src/features/settings/*.tsx", { query: "?raw", import: "default", eager: true })).join("\n");

describe("the settings index", () => {
  it("has a row for every setting, and every row is in it", () => {
    const shown = [...rows.matchAll(/<Item id="(\w+)"/g)].map((m) => m[1]!).sort();
    expect(shown).toEqual(SETTINGS.map((s) => s.id).sort());
  });
  it("puts every setting in a section that exists", () => {
    const sections = new Set(NAV.flatMap((g) => g.items.map((i) => i.id)));
    expect(SETTINGS.filter((s) => !sections.has(s.section))).toEqual([]);
  });
});

describe("searching settings", () => {
  const ids = (q: string) => searchSettings(q).map((s) => s.id);
  it("finds by name, section and other words", () => {
    expect(ids("tray")).toEqual(["tray"]);
    expect(ids("mayhem")).toEqual(["benchQueue"]);
    expect(ids("window size")[0]).toBe("windowSize");
    expect(ids("")).toEqual([]);
    expect(ids("zzz")).toEqual([]);
  });
  it("forgives case and accents", () => {
    expect(plain("İSTEMCİ Görünüm ışık")).toBe("istemci gorunum isik");
  });
});
