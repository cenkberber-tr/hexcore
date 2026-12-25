import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { openMyMatchesWith } from "@/lib/links";
import { useNav } from "@/stores/navigation";
import { getSessionValue, setSessionValue } from "@/stores/sessionState";

describe("your matches with a champion", () => {
  beforeEach(() => useNav.setState({ page: "champions", view: {}, history: [], lookupRiotId: null, lookupPuuid: null }));

  it("asks for you by name, so another player's profile doesn't stay open", () => {
    openMyMatchesWith({ puuid: "me-1", gameName: "Ben", tagLine: "TR1" }, 238);
    expect(useNav.getState()).toMatchObject({ page: "player-lookup", lookupRiotId: "Ben#TR1", lookupPuuid: "me-1" });
    expect(getSessionValue("matches.me-1.champ")).toBe(238);
  });

  it("clears the filters that could hide them", () => {
    setSessionValue("matches.me-1.result", "win");
    setSessionValue("matches.me-1.from", 5);
    openMyMatchesWith({ puuid: "me-1", gameName: "Ben", tagLine: "TR1" }, 238);
    expect(getSessionValue("matches.me-1.result")).toBe("all");
    expect(getSessionValue("matches.me-1.from")).toBe(null);
  });
});
