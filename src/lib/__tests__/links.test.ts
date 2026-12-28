import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { CHAMPION_CARD, openChampion, openMyMatchesWith, openSkin } from "@/lib/links";
import { useNav } from "@/stores/navigation";
import { getSessionValue, setSessionValue } from "@/stores/sessionState";

describe("your matches with a champion", () => {
  beforeEach(() => useNav.setState({ page: "collection", view: {}, history: [], lookupRiotId: null, lookupPuuid: null }));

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

describe("a champion's card", () => {
  beforeEach(() => useNav.setState({ page: "collection", view: { collectionTab: "skins" }, history: [] }));

  it("opens over the page that is open, and one Back closes it", () => {
    openChampion(222);
    expect(useNav.getState()).toMatchObject({ page: "collection", view: { collectionTab: "skins", [CHAMPION_CARD]: { id: 222 } } });
    openSkin(119003);
    expect(useNav.getState().view[CHAMPION_CARD]).toMatchObject({ id: 119, skin: 3 });
    useNav.getState().back();
    expect(useNav.getState()).toMatchObject({ page: "collection", view: { collectionTab: "skins" } });
    expect(useNav.getState().view[CHAMPION_CARD]).toBeUndefined();
  });
  it("closing it leaves no step behind, and another page has none", () => {
    openChampion(222);
    useNav.getState().setView(CHAMPION_CARD, null);
    expect(useNav.getState().history).toHaveLength(0);
    openChampion(222);
    useNav.getState().go("loot");
    expect(useNav.getState().view).toEqual({});
  });
});
