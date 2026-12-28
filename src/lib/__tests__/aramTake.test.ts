import { describe, expect, it } from "vitest";
import { aramWishes, benchToTake, byMostPlayed, cardToTake, leftByHand } from "@/lib/aramTake";

const s = { aramTake: true, aramChampions: [22, 99], aramMost: true, aramMostCount: 15 };
const any = () => true;

describe("champions taken in ARAM", () => {
  it("wants your own list first, then those you play most, each once", () => {
    expect(aramWishes(s, [99, 51, 145])).toEqual([22, 99, 51, 145]);
    expect(aramWishes({ ...s, aramTake: false }, [99, 51])).toEqual([99, 51]);
    expect(aramWishes({ ...s, aramMost: false }, [99, 51])).toEqual([22, 99]);
    expect(aramWishes({ ...s, aramTake: false }, Array.from({ length: 40 }, (_, i) => i + 1))).toHaveLength(15);
  });
  it("orders by mastery points", () => {
    expect(byMostPlayed([{ championId: 1, championPoints: 5 }, { championId: 2, championPoints: 900 }])).toEqual([2, 1]);
  });
  it("chooses the most wanted card, and none when none is wanted (Bravery neither)", () => {
    expect(cardToTake([22, 99, 51], [51, 99, 7])).toBe(99);
    expect(cardToTake([22], [7, -3])).toBeUndefined();
  });
  it("takes from the bench only what is wanted more than what you have, and can be had", () => {
    expect(benchToTake([22, 99], 7, [99, 22], any)).toBe(22);
    expect(benchToTake([22, 99], 22, [99], any)).toBeUndefined();
    expect(benchToTake([22, 99], 99, [22], any)).toBe(22);
    expect(benchToTake([22, 99], 7, [22, 99], (id) => id === 99)).toBe(99);
    expect(benchToTake([22, 99], 7, [8, 9], any)).toBeUndefined();
  });
  it("sees that you left a wanted champion yourself", () => {
    expect(leftByHand([22, 99], 22, 7)).toBe(true);
    expect(leftByHand([22, 99], 22, 99)).toBe(true);
    expect(leftByHand([22, 99], 7, 8)).toBe(false);
    expect(leftByHand([22, 99], 99, 22)).toBe(false);
    expect(leftByHand([22, 99], 0, 7)).toBe(false);
  });
});
