import { expect, it } from "vitest";
import { isTaken, shortcutOf } from "@/lib/shortcut";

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
  expect([isTaken("Ctrl+C"), isTaken("F5"), isTaken("Ctrl+H")]).toEqual([true, true, false]);
});
