import { describe, expect, it, vi } from "vitest";
import { nextCheck } from "@/stores/update";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {}, Resource: class {} }));

describe("when Hexcore looks for a new version", () => {
  it("looks every hour, and sooner after a failed check", () => {
    const min = [0, 1, 2, 3, 4, 9].map((fails) => nextCheck(0, fails) / 60_000);
    expect(min).toEqual([60, 0.5, 2, 10, 60, 60]);
  });
});
