import { describe, expect, it } from "vitest";
import { echoGuard } from "@/lib/echoGuard";
import type { LcuEvent } from "@/lib/lcu";

const event = (data: unknown): LcuEvent => ({ uri: "/x", eventType: "Update", data });

describe("echoGuard", () => {
  it("stops a read that causes its own event", () => {
    let clock = 0;
    const g = echoGuard(() => clock);
    let reads = 0;
    let again = true;
    while (again && reads < 20) {
      g.started();
      clock += 5;
      again = !g.isEcho(event({ status: "none" }));
      g.ended();
      reads++;
      clock += 250;
    }
    expect(reads).toBe(2);
  });

  it("lets through a change, and the same news later on", () => {
    let clock = 0;
    const g = echoGuard(() => clock);
    g.started();
    expect(g.isEcho(event(1))).toBe(false);
    g.ended();
    expect(g.isEcho(event(2))).toBe(false);
    expect(g.isEcho(event(2))).toBe(true);
    clock += 5000;
    expect(g.isEcho(event(2))).toBe(false);
  });
});
