import { describe, expect, it } from "vitest";
import { anonymity, GAME_PAGE_KEYS, gameDefaults, hidesEverything, hidesName, mergeGame, micRing, mouseSpeed, savedButton, savedKey, shownKey, UNBOUND } from "@/lib/clientSettings";

const press = (code: string, held: Partial<KeyboardEvent> = {}) => savedKey({ code, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...held });

describe("the game's settings", () => {
  it("shows the mouse speed over 0 to 100 as the client does", () => {
    expect([1, 10, 20].map(mouseSpeed.show)).toEqual([5, 50, 100]);
    expect([0, 50, 100].map(mouseSpeed.store)).toEqual([0, 10, 20]);
    // What is shown is saved back as it was.
    for (let v = 1; v <= 20; v++) expect(Math.abs(mouseSpeed.store(mouseSpeed.show(v)) - v)).toBeLessThanOrEqual(1);
  });
  it("restores a page's defaults and leaves out what the client doesn't know", () => {
    const change = gameDefaults({ HUD: { MinimapScale: { default: 1 }, ShowTimestamps: { default: false } }, General: {} }, GAME_PAGE_KEYS.interface);
    expect(change).toEqual({ HUD: { MinimapScale: 1, ShowTimestamps: false } });
  });
  it("changes one setting without losing its section", () => {
    expect(mergeGame({ HUD: { a: 1, b: 2 } }, { HUD: { b: 3 }, General: { c: 4 } })).toEqual({ HUD: { a: 1, b: 3 }, General: { c: 4 } });
  });
});

describe("streamer mode", () => {
  it("hides the name, or everything", () => {
    for (const [name, all] of [[false, false], [true, false], [true, true]] as const) {
      const kept = anonymity(name, all);
      expect([hidesName(kept), hidesEverything(kept)]).toEqual([name, all]);
    }
  });
});

describe("push to talk keys", () => {
  it("saves keys the way the client does", () => {
    expect(press("KeyQ")).toBe("[q]");
    expect(press("Digit0")).toBe("[0]");
    expect(press("F11", { ctrlKey: true, shiftKey: true })).toBe("[Shift][Ctrl][F11]");
    expect(press("Numpad4")).toBe("[Num4]");
    expect(press("BracketLeft")).toBe("[[]");
    expect(press("ShiftLeft", { shiftKey: true })).toBeNull();
  });
  it("takes mouse buttons, the left one only with something held", () => {
    const none = { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
    expect(savedButton({ ...none, button: 0 })).toBeNull();
    expect(savedButton({ ...none, altKey: true, button: 0 })).toBe("[Alt][Button 1]");
    expect(savedButton({ ...none, button: 3 })).toBe("[Button 4]");
  });
  it("shows a saved key", () => {
    expect(shownKey("[q]")).toEqual({ held: "", key: "Q" });
    expect(shownKey("[Shift][Ctrl][Up Arrow]")).toEqual({ held: "Shift + Ctrl", key: "↑" });
    expect(shownKey("[[]")).toEqual({ held: "", key: "[" });
    expect(shownKey("[]]")).toEqual({ held: "", key: "]" });
    expect(shownKey("[,]")).toEqual({ held: "", key: "," });
    expect(shownKey("[a],[b]")).toEqual({ held: "", key: "A" });
    expect(shownKey("[Button 4]")).toEqual({ held: "", key: "MB4" });
    expect(shownKey(UNBOUND)).toBeNull();
    expect(shownKey(undefined)).toBeNull();
  });
});

it("draws the microphone's ring inside the target only in the zone", () => {
  expect([micRing(0), micRing(40), micRing(58), micRing(70), micRing(100)]).toEqual([4, 4, 14, 32, 52]);
});
