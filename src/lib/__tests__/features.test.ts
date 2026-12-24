import { describe, expect, it } from "vitest";
import { FEATURES, isOpen, isPremium, today, type Access } from "@/lib/features";

const nobody: Access = { license: null, admin: false, viewAs: "premium", tiers: {} };
const until = (lastDay: number | null): Access => ({ ...nobody, license: { id: "1", name: "x", lastDay } });

describe("premium", () => {
  it("counts through the code's last day", () => {
    expect(isPremium(nobody)).toBe(false);
    expect(isPremium(until(null))).toBe(true);
    expect(isPremium(until(today()))).toBe(true);
    expect(isPremium(until(today() - 1))).toBe(false);
  });
  it("opens premium features with a code, and the free ones always", () => {
    expect(isOpen(nobody, "themes")).toBe(false);
    expect(isOpen(until(null), "themes")).toBe(true);
    expect(isOpen(nobody, "autoAccept")).toBe(true);
  });
  it("takes admin's choices only from an admin", () => {
    const tried = { viewAs: "free", tiers: { themes: "free", autoAccept: "off" } } as const;
    expect(isOpen({ ...nobody, ...tried }, "themes")).toBe(false);
    expect(isOpen({ ...nobody, ...tried }, "autoAccept")).toBe(true);
    const admin = { ...nobody, ...tried, admin: true };
    expect(isOpen(admin, "themes")).toBe(true);
    expect(isOpen(admin, "autoAccept")).toBe(false);
    expect(isOpen(admin, "compare")).toBe(false);
    expect(isOpen({ ...admin, viewAs: "premium" }, "compare")).toBe(true);
  });
  it("never sells what leans on Riot's rules", () => {
    const sold: string[] = FEATURES.filter((f) => f.tier === "premium").map((f) => f.id);
    for (const id of ["revealTeamNames", "autoMultiSearch", "benchQueue", "autoPick", "autoBan"]) expect(sold).not.toContain(id);
  });
  it("says what every premium feature does", () => {
    expect(FEATURES.filter((f) => f.tier === "premium" && !("detail" in f))).toEqual([]);
  });
});
