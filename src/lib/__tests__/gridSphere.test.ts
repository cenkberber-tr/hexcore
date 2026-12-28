import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useClientSettings", () => ({ usePrefs: () => ({ values: {} }) }));
import { onSphere } from "@/features/champselect/gridSphere";

const turnOf = (s: ReturnType<typeof onSphere>) => Number(s?.transform.match(/rotateX\((-?[\d.]+)rad\)/)?.[1] ?? 0);

describe("the champion grid's ball", () => {
  it("is flat in the middle and bends the other way above and below", () => {
    expect(onSphere(100, 40, 500, 500)).toBeNull();
    expect(turnOf(onSphere(0, -180, 500, 500))).toBeGreaterThan(0);
    expect(turnOf(onSphere(0, 180, 500, 500))).toBeLessThan(0);
    expect(Math.abs(turnOf(onSphere(0, 200, 500, 500)))).toBeGreaterThan(Math.abs(turnOf(onSphere(0, 120, 500, 500))));
  });

  it("leaves the first rows straight at the top and the last ones at the bottom", () => {
    expect(onSphere(0, -180, 0, 900)).toBeNull();
    expect(onSphere(0, 180, 0, 900)).not.toBeNull();
    expect(onSphere(0, 180, 900, 0)).toBeNull();
  });

  it("never lets a row pass the one before it", () => {
    const place = (y: number) => y + Number(onSphere(0, y, 500, 500)?.transform.match(/translate\([^,]+, (-?[\d.]+)px\)/)?.[1] ?? 0);
    for (let y = 60; y < 320; y += 10) expect(place(y + 10)).toBeGreaterThan(place(y) - 0.5);
  });

  it("leans the middle too while it turns, and only then", () => {
    expect(turnOf(onSphere(0, 0, 500, 500, 0.1))).toBeCloseTo(0.1);
    expect(onSphere(0, 0, 500, 500, 0)).toBeNull();
    // Far out of the box nothing is drawn, however fast it turns.
    expect(onSphere(0, 900, 500, 500, 0.1)).toBeNull();
  });
});
