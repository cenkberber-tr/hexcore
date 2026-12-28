import { describe, expect, it, vi } from "vitest";
import { lcu } from "@/lib/lcu";
import { changePrefs, defaultPrefs, readPrefs, useCollectionPrefs, withFavorites, writePrefs } from "@/stores/collectionPrefs";
import { useConnection } from "@/stores/connection";

describe("collection preferences", () => {
  it("reads the client's own entry", () => {
    expect(readPrefs("skins", { schemaVersion: 2, data: { groupingDropdownKey: "myCollection", sortingDropdownKey: "acquisitionDate", unownedFilter: false } })).toEqual({ by: "mine", sort: "acquired", unowned: false, unavailable: false });
    expect(readPrefs("champions", { schemaVersion: 1, data: { groupingDropdownKey: "role", sortingDropdownKey: "recentlyPlayed", unownedFilter: "owned" } })).toMatchObject({ by: "role", sort: "recentlyPlayed", unowned: true });
  });

  it("falls back to the default on nothing, another version or an unknown group", () => {
    expect(readPrefs("icons", { schemaVersion: 0, data: null })).toEqual(defaultPrefs("icons"));
    expect(readPrefs("icons", { schemaVersion: 1, data: { groupingDropdownKey: "tier" } })).toEqual(defaultPrefs("icons"));
    expect(readPrefs("wards", { schemaVersion: 3, data: { groupingDropdownKey: "nope" } })).toEqual(defaultPrefs("wards"));
  });

  it("writes what it read, in the client's words", () => {
    const p = { by: "set", sort: "complete", unowned: true, unavailable: true };
    const w = writePrefs("icons", p, 7);
    expect(w).toEqual({ schemaVersion: 2, data: { groupingDropdownKey: "set", sortingDropdownKey: "mostComplete", lastVisitTime: 7, unownedFilter: true, unavailableFilter: true } });
    expect(readPrefs("icons", w)).toEqual(p);
    expect(writePrefs("champions", { ...p, by: "role", sort: "purchase" }, 7).data).toMatchObject({ sortingDropdownKey: "firstLetterAscending", unownedFilter: "owned" });
  });

  it("keeps the grouping by favorites here, and tells the client its plain one", () => {
    const w = writePrefs("skins", { by: "favorites", sort: "alpha", unowned: false, unavailable: false }, 7);
    expect(w.data).toMatchObject({ groupingDropdownKey: "all", sortingDropdownKey: "alphabetical" });
    const kept = new Map([["hexcore.collection.skins.favorites", "1"]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null });
    expect(withFavorites("skins", readPrefs("skins", w)).by).toBe("favorites");
    // Another one chosen in the client since.
    expect(withFavorites("skins", { ...readPrefs("skins", w), by: "tier" }).by).toBe("tier");
    kept.clear();
    expect(withFavorites("skins", readPrefs("skins", w)).by).toBe("all");
    vi.unstubAllGlobals();
  });

  it("saves a choice at once and keeps the last visit, but never to another account", () => {
    const put = vi.spyOn(lcu, "put").mockResolvedValue(undefined as never);
    const status = useConnection.getState().status;
    useConnection.setState({ epoch: 3, status: { ...status, state: "connected" } });
    useCollectionPrefs.setState({ epoch: 3, tabs: { skins: { ...defaultPrefs("skins"), lastVisit: 42 } } });
    changePrefs("skins", { by: "set", sort: "universe" });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]?.[1]).toMatchObject({ data: { groupingDropdownKey: "set", sortingDropdownKey: "universe", lastVisitTime: 42 } });
    useConnection.setState({ epoch: 4 });
    changePrefs("skins", { by: "tier" });
    expect(put).toHaveBeenCalledTimes(1);
    put.mockRestore();
  });
});
