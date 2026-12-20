import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { cutoffPlatform, parseCutoffData } from "../apexCutoffs";

describe("apex cutoffs", () => {
  it("reads replays.lol's cutoff list and skips broken or placeholder rows", () => {
    const m = parseCutoffData([
      { region: "TR1", challenger: 1385, grandmaster: 836, timeFetched: 1796608259380 },
      { region: "EUW1", challenger: 2481, grandmaster: 1869, timeFetched: 1796608259062 },
      { region: "KR", challenger: "1890", grandmaster: 1380 },
      { region: "XX1", challenger: 0, grandmaster: 0 },
      null,
    ]);
    expect([...m.keys()]).toEqual(["TR1", "EUW1"]);
    expect(m.get("TR1")).toEqual({ challenger: 1385, grandmaster: 836, fetchedAt: 1796608259380 });
    expect(parseCutoffData(null).size).toBe(0);
  });

  it("maps the app's region names and platform ids to replays.lol's", () => {
    expect(cutoffPlatform("TR")).toBe("TR1");
    expect(cutoffPlatform("tr1")).toBe("TR1");
    expect(cutoffPlatform("EUNE")).toBe("EUN1");
    expect(cutoffPlatform("LAS")).toBe("LA2");
    expect(cutoffPlatform("KR")).toBe("KR");
    expect(cutoffPlatform("PBE")).toBeUndefined();
    expect(cutoffPlatform(undefined)).toBeUndefined();
  });
});
