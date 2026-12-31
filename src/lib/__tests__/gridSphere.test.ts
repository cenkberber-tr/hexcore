import { describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useClientSettings", () => ({ usePrefs: () => ({ values: {} }) }));
import { nextTile } from "@/features/champselect/gridKeys";
import { COLUMNS, firstPlace, glide, LOOP_FROM, onSphere, placeOf } from "@/features/champselect/gridSphere";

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

describe("the grid without an end", () => {
  const PITCH = 97;
  it("fills every place the ball shows, each tile once, at any height and for any number of tiles", () => {
    for (const count of [LOOP_FROM, 43, 65, 173, 174]) {
      for (let mid = -900; mid < count * PITCH; mid += 31) {
        const from = firstPlace(mid, PITCH, count);
        const places = new Set(Array.from({ length: count }, (_, i) => placeOf(i, from, count)));
        expect(places.size).toBe(count);
        for (let row = Math.floor(mid / PITCH) - 5; row <= mid / PITCH + 5; row++) {
          if (Math.abs(row * PITCH - mid) > 306) continue;
          for (let c = 0; c < COLUMNS; c++) expect(places.has(row * COLUMNS + c), `${count} tiles, ${mid}, row ${row}`).toBe(true);
        }
      }
    }
  });
  it("puts the first champion right after the last", () => {
    expect(placeOf(0, 100, 173)).toBe(placeOf(172, 100, 173) + 1);
  });
  it("lets the arrows go round, too", () => {
    expect(nextTile(173, "ArrowRight", 174, COLUMNS, true)).toBe(0);
    expect(nextTile(2, "ArrowUp", 174, COLUMNS, true)).toBe(170);
    expect(nextTile(172, "ArrowDown", 174, COLUMNS, true)).toBe(4);
    expect(nextTile(2, "ArrowUp", 174, COLUMNS)).toBeNull();
  });
});

describe("the wheel's glide", () => {
  it("sets off softly, comes to rest without passing the goal, and takes as long at any frame rate", () => {
    const ends = [4, 16].map((dt) => {
      let now = { off: -100, speed: 0 };
      let top = 0;
      for (let t = 0; t < 400; t += dt) {
        now = glide(now.off, now.speed, dt);
        expect(now.off).toBeLessThanOrEqual(0);
        if (t === 0) expect(now.off).toBeLessThan(-95);
        top = Math.max(top, now.speed);
      }
      expect(top).toBeLessThan(0.6);
      return now.off;
    });
    expect(ends[0]).toBeGreaterThan(-3);
    expect(ends[0]).toBeCloseTo(ends[1]!, 3);
  });
});
