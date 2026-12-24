import { describe, expect, it } from "vitest";
import { chromasOf } from "@/features/champselect/ChromaPicker";
import { disconnectAfter } from "@/features/champselect/Disconnected";
import { nextTile, startsSearch } from "@/features/champselect/gridKeys";
import { spellsFor } from "@/features/champselect/RuneWindow";
import { reportCategories } from "@/features/champselect/reports";

describe("moving through the champion grid", () => {
  it("follows the arrows over six columns and stops at the edges", () => {
    expect(nextTile(0, "ArrowRight", 20, 6)).toBe(1);
    expect(nextTile(7, "ArrowUp", 20, 6)).toBe(1);
    expect(nextTile(2, "ArrowUp", 20, 6)).toBeNull();
    expect(nextTile(0, "ArrowLeft", 20, 6)).toBeNull();
    expect(nextTile(19, "ArrowRight", 20, 6)).toBeNull();
  });
  it("lands on the last tile of a short last row", () => {
    expect(nextTile(17, "ArrowDown", 20, 6)).toBe(19);
    expect(nextTile(18, "ArrowDown", 20, 6)).toBeNull();
  });
  it("starts a search with a letter, never with a shortcut or Enter", () => {
    const key = (k: string, ctrlKey = false) => startsSearch({ key: k, ctrlKey, altKey: false, metaKey: false, isComposing: false });
    expect(key("ş")).toBe(true);
    expect(key("a", true)).toBe(false);
    expect(key("Enter")).toBe(false);
    expect(key(" ")).toBe(false);
  });
});

describe("chroma list", () => {
  it("puts the skin first, then owned chromas, and is empty for a skin without any", () => {
    const c = (id: number, unlocked: boolean) => ({ id, name: String(id), unlocked });
    expect(chromasOf({ ...c(1, true), childSkins: [c(3, false), c(4, true), c(2, true)] }).map((x) => x.id)).toEqual([1, 2, 4, 3]);
    expect(chromasOf(c(1, true))).toEqual([]);
  });
});

describe("lost connection", () => {
  it("waits past the end of the phase, and never while the game starts or time stands still", () => {
    expect(disconnectAfter({ phase: "BAN_PICK", adjustedTimeLeftInPhase: 10_000, totalTimeInPhase: 30_000 })).toEqual({ note: 16_000, question: 50_000 });
    expect(disconnectAfter({ phase: "GAME_STARTING", adjustedTimeLeftInPhase: 0, totalTimeInPhase: 1000 })).toBeNull();
    expect(disconnectAfter({ phase: "BAN_PICK", isInfinite: true, totalTimeInPhase: 1000 })).toBeNull();
    expect(disconnectAfter(undefined)).toBeNull();
  });
});

describe("report reasons", () => {
  it("leaves out names in Solo/Duo and voice without team voice", () => {
    expect(reportCategories(420, false)).toEqual(["COMMS_ABUSE_TEXT", "DISRESPECTFUL_BEHAVIOR"]);
    expect(reportCategories(400, true)).toHaveLength(4);
  });
});

describe("spells that come with a rune page", () => {
  const any = () => true;
  it("puts Smite in for the jungle, keeping Flash", () => {
    expect(spellsFor([4, 14], "jungle", any, false)).toEqual([4, 11]);
    expect(spellsFor([14, 4], "jungle", any, false)).toEqual([11, 4]);
    expect(spellsFor([11, 4], "jungle", any, false)).toEqual([11, 4]);
  });
  it("swaps them, and gives none that the mode doesn't have", () => {
    expect(spellsFor([4, 14], "middle", any, true)).toEqual([14, 4]);
    expect(spellsFor([4, 14], "middle", (id) => id !== 14, false)).toBeNull();
    expect(spellsFor(undefined, "middle", any, false)).toBeNull();
  });
});
