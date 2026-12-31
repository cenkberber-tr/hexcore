import { expect, it } from "vitest";
import { isBrowserKey, isTaken, shortcutOf } from "@/lib/shortcut";
import { ATTACH_KEYS, freeKeys, migrateSettings, PEEK_KEYS } from "@/stores/settings";

const press = (key: string, held: Partial<Record<"ctrlKey" | "altKey" | "shiftKey", boolean>> = {}, code = "") => shortcutOf({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held });

it("writes a press the same way each time", () => {
  expect([press("h", { ctrlKey: true }), press("H", { ctrlKey: true })]).toEqual(["Ctrl+H", "Ctrl+H"]);
  expect(press("H", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+H");
  expect(press("!", { ctrlKey: true, shiftKey: true }, "Digit1")).toBe("Ctrl+Shift+1");
  expect([press("i", { ctrlKey: true }), press("İ", { ctrlKey: true }), press("ı", { ctrlKey: true })]).toEqual(["Ctrl+I", "Ctrl+I", "Ctrl+I"]);
  expect([press("F8"), press("F10", { shiftKey: true })]).toEqual(["F8", "Shift+F10"]);
});

it("refuses what is typed, AltGr and keys on their own", () => {
  expect([press("h"), press("H", { shiftKey: true }), press("q", { ctrlKey: true, altKey: true }), press("Control", { ctrlKey: true }), press("Escape"), press("F4", { altKey: true })]).toEqual([null, null, null, null, null, null]);
});

it("knows the ones in use", () => {
  expect([isTaken("Ctrl+C"), isTaken("F5"), isTaken("Ctrl+E")]).toEqual([true, true, false]);
});

it("keeps off the browser's own keys, and moves old choices away from them", () => {
  expect([isBrowserKey("Ctrl+J"), isBrowserKey("Ctrl+C"), isBrowserKey(null)]).toEqual([true, false, false]);
  expect([isTaken("Ctrl+H"), isTaken(ATTACH_KEYS), isTaken(PEEK_KEYS)]).toEqual([true, false, false]);
  expect(freeKeys({ attachKeys: "Ctrl+H", peekKeys: "Ctrl+J" })).toEqual({ attachKeys: ATTACH_KEYS, peekKeys: PEEK_KEYS });
  expect(freeKeys({ attachKeys: "Ctrl+E", peekKeys: "Ctrl+J" })).toEqual({ attachKeys: "Ctrl+E", peekKeys: PEEK_KEYS });
  expect(freeKeys({ attachKeys: PEEK_KEYS, peekKeys: "Ctrl+J" })).toEqual({ attachKeys: ATTACH_KEYS, peekKeys: PEEK_KEYS });
  expect(migrateSettings({ attachKeys: "Ctrl+H" }, 4).attachKeys).toBe(ATTACH_KEYS);
  expect(migrateSettings({ attachKeys: "F9", peekKeys: "F2" }, 5)).toMatchObject({ attachKeys: ATTACH_KEYS, peekKeys: PEEK_KEYS });
});
