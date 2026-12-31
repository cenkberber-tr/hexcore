import { describe, expect, it } from "vitest";
import { GAME_SETTINGS, PLACES, plain, searchSettings, SETTINGS } from "@/features/settings/settingsIndex";

const files = { ...import.meta.glob<string>("/src/features/settings/*.tsx", { query: "?raw", import: "default", eager: true }), ...import.meta.glob<string>(["/src/features/panel/*.tsx", "/src/features/discord/*.tsx"], { query: "?raw", import: "default", eager: true }), ...import.meta.glob<string>("/src/features/voice/VoiceSettingsTab.tsx", { query: "?raw", import: "default", eager: true }) };
const rows = Object.values(files).join("\n");

describe("the settings index", () => {
  it("has a row for every setting, and every row is in it", () => {
    // A row names itself with id="…", the folders of Replays with folder("…").
    const shown = [...rows.matchAll(/<(?:Item|Line|Check|Drop|Slide|LongText)\s[^<>]*?\bid="(\w+)"|\bfolder\("(\w+)"/g)].map((m) => m[1] ?? m[2]!).sort();
    // The in-game rows are drawn from the same lists as their entries.
    const drawn = new Set(GAME_SETTINGS);
    expect(shown).toEqual(SETTINGS.filter((s) => !drawn.has(s)).map((s) => s.id).sort());
  });
  it("names every setting once", () => {
    const ids = SETTINGS.map((s) => s.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
  it("puts every setting in a section that exists", () => {
    const sections = new Set(PLACES.map((p) => p.id));
    expect(SETTINGS.filter((s) => !sections.has(s.section))).toEqual([]);
  });
});

describe("searching settings", () => {
  const ids = (q: string) => searchSettings(q).map((s) => s.id);
  it("finds by name, section and other words", () => {
    expect(ids("tray")).toEqual(["tray"]);
    expect(ids("mayhem")).toEqual(["stillMayhemCards", "benchQueue"]);
    expect(ids("window size")).toEqual(["clientWindow", "windowSize"]);
    expect(ids("minimap scale")).toEqual(["HUD.MinimapScale"]);
    expect(ids("")).toEqual([]);
    expect(ids("zzz")).toEqual([]);
  });
  it("forgives case and accents", () => {
    expect(plain("İSTEMCİ Görünüm ışık")).toBe("istemci gorunum isik");
  });
});
