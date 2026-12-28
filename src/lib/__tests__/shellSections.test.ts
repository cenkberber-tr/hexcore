import { describe, expect, it } from "vitest";
import { placedPages, sectionOf, SECTIONS } from "@/shell/sections";
import { PAGE_IDS, type PageId } from "@/stores/navigation";

describe("client shell sections", () => {
  it("places every page exactly once", () => {
    const all = [...PAGE_IDS].sort();
    const placed = Object.values(SECTIONS).flatMap((s) => s.pages.map((p) => p.id));
    expect([...placed].sort()).toEqual(all);
    expect(new Set(placed).size).toBe(placed.length);
    expect(placedPages().sort()).toEqual(all);
  });

  it("finds the top tab of a page", () => {
    expect(sectionOf("profile-matches" as PageId)).toBe("profile");
    expect(sectionOf("player-lookup" as PageId)).toBe("tools");
    expect(sectionOf("runes" as PageId)).toBe("collection");
    expect(sectionOf("home-event" as PageId)).toBe("home");
    expect(sectionOf("champselect" as PageId)).toBe("play");
    expect(sectionOf("automation" as PageId)).toBe("tools");
  });
});
