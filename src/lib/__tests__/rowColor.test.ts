import { describe, expect, it } from "vitest";
import { hexToHsv, hsvToHex, readHex, ROW_COLORS, rowTint } from "@/lib/rowColor";
import { useFriendColors } from "@/stores/friendColors";

const alpha = (c: string) => Number(c.match(/([\d.]+)\)$/)![1]);

describe("row colours", () => {
  it("reads typed colours", () => {
    expect(readHex(" #FF00aa ")).toBe("#ff00aa");
    expect(readHex("f0A")).toBe("#ff00aa");
    expect(readHex("#ff00a")).toBeNull();
    expect(readHex("red")).toBeNull();
  });
  it("goes to HSV and back unchanged", () => {
    for (const c of [...ROW_COLORS, "#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff"]) expect(hsvToHex(hexToHsv(c))).toBe(c);
  });
  it("tints less with light colours and offline friends", () => {
    expect(alpha(rowTint("#ffffff", false))).toBeLessThan(alpha(rowTint("#2f7fd6", false)));
    expect(alpha(rowTint("#2f7fd6", true))).toBeLessThan(alpha(rowTint("#2f7fd6", false)));
  });
  it("keeps, replaces and removes a friend's colour, and ignores what isn't one", () => {
    const s = useFriendColors.getState();
    s.set("a", "#C8374A");
    s.set("b", "#fff");
    expect(useFriendColors.getState().colors).toEqual({ a: "#c8374a", b: "#ffffff" });
    s.attempt({ puuid: "a", color: "#000000" });
    expect(useFriendColors.getState().colors.a).toBe("#c8374a");
    s.set("a", null);
    s.set("b", "nope");
    expect(useFriendColors.getState()).toMatchObject({ colors: {}, trying: null });
  });
});
