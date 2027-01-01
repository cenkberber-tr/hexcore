import { describe, expect, it } from "vitest";
import { showcasePlace, showcaseSkin } from "@/features/champselect/skinShowcase";

const player = (championId: number, selectedSkinId?: number) => ({ cellId: 0, championId, selectedSkinId });
const parents = new Map([[99010, 99007]]);

describe("the skin behind a teammate's row", () => {
  it("is the skin they wear", () => expect(showcaseSkin(player(99, 99007), false, parents)).toBe(99007));
  it("is the champion's own look without one", () => {
    expect(showcaseSkin(player(99, 0), false, parents)).toBe(99000);
    expect(showcaseSkin(player(99), false, parents)).toBe(99000);
  });
  it("is the chroma's skin", () => expect(showcaseSkin(player(99, 99010), false, parents)).toBe(99007));
  it("never keeps the skin of the champion before a swap", () => expect(showcaseSkin(player(103, 99007), false, parents)).toBe(103000));
  it("waits until the champion is theirs", () => {
    expect(showcaseSkin(player(99, 99007), true, parents)).toBe(0);
    expect(showcaseSkin(player(0), false, parents)).toBe(0);
    expect(showcaseSkin(player(-3), false, parents)).toBe(0);
  });
  it("is moved by the client's own amounts", () => {
    expect(showcasePlace(1000)).toEqual({ left: 0, top: -45 });
    expect(showcasePlace(33007)).toEqual({ left: 20, top: -55 });
    expect(showcasePlace(2)).toEqual({ left: 0, top: -35 });
  });
});
