import { describe, expect, it, vi } from "vitest";
import { patchOf, replayEligible } from "../replays";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

describe("replays", () => {
  it("reads the patch from client and U.GG versions", () => {
    expect(patchOf("16.23.841.8428")).toBe("16.23");
    expect(patchOf("16_23")).toBe("16.23");
    expect(patchOf("16.3.1")).toBe("16.3");
    expect(patchOf(undefined)).toBeNull();
    expect(patchOf("garbage")).toBeNull();
  });

  it("offers a replay only for real game ids of the client's patch", () => {
    const client = "16.23.841.8428";
    expect(replayEligible({ gameId: 1762518748, gameVersion: "16.23.840.6595" }, client)).toBe(true);
    expect(replayEligible({ gameId: 1762518748, gameVersion: "16_23" }, client)).toBe(true);
    expect(replayEligible({ gameId: 1751574544, gameVersion: "16.20.824.8524" }, client)).toBe(false);
    expect(replayEligible({ gameId: 1762518748 }, client)).toBe(false);
    // OP.GG's hashed ids are not numbers the client knows.
    expect(replayEligible({ gameId: Number.NaN, gameVersion: client }, client)).toBe(false);
    expect(replayEligible({ gameId: 1762518748, gameVersion: client }, undefined)).toBe(false);
  });
});
