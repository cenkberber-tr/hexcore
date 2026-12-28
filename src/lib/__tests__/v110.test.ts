import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { useNav } from "@/stores/navigation";

describe("navigation history", () => {
  beforeEach(() => useNav.setState({ page: "patch-summary", view: {}, history: [] }));

  it("goes back across pages and sub-views", () => {
    const nav = useNav.getState();
    nav.go("player-lookup");
    useNav.getState().setView("player", "A#1");
    useNav.getState().setView("match", 42);
    useNav.getState().back();
    expect(useNav.getState().view).toEqual({ player: "A#1" });
    useNav.getState().back();
    expect(useNav.getState().view).toEqual({});
    useNav.getState().back();
    expect(useNav.getState().page).toBe("patch-summary");
  });

  it("closing what was just opened doesn't add a step", () => {
    useNav.getState().go("collection");
    useNav.getState().setView("champion", "Ahri");
    useNav.getState().setView("champion", null);
    expect(useNav.getState().history).toHaveLength(1);
  });
});
