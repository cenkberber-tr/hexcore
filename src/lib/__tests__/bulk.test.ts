import { describe, expect, it } from "vitest";
import { runBulk } from "@/lib/bulk";

describe("runBulk", () => {
  it("does every item once, never more than the width at a time", async () => {
    let now = 0;
    let most = 0;
    const seen: number[] = [];
    const p = await runBulk([1, 2, 3, 4, 5, 6, 7], async (n) => {
      most = Math.max(most, ++now);
      await new Promise((r) => setTimeout(r, 2));
      now--;
      seen.push(n);
    }, { width: 3 });
    expect(p).toEqual({ done: 7, failed: 0 });
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(most).toBe(3);
  });

  it("tries a failed item again, then counts it as failed", async () => {
    const tries = new Map<string, number>();
    const p = await runBulk(["once", "never"], async (k) => {
      tries.set(k, (tries.get(k) ?? 0) + 1);
      if (k === "never" || tries.get(k) === 1) throw new Error("busy");
    }, { waits: [1, 1] });
    expect(p).toEqual({ done: 1, failed: 1 });
    expect(tries.get("once")).toBe(2);
    expect(tries.get("never")).toBe(3);
  });

  it("starts nothing more once stopped", async () => {
    let n = 0;
    const p = await runBulk([1, 2, 3, 4], async () => void n++, { width: 1, stopped: () => n >= 2 });
    expect(p).toEqual({ done: 2, failed: 0 });
  });
});
