import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOpening } from "@/shell/splash/opening";
import { showNotesAfterUpdate, useVersionNotes } from "@/stores/versionNotes";

describe("the notes after an update", () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
    useVersionNotes.setState({ open: false, version: null });
    useOpening.setState({ arrived: false });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("wait for the opening to end, then open once", () => {
    saved.set("hexcore.lastSeenVersion", "0.4.1");
    showNotesAfterUpdate("0.4.2");
    expect(useVersionNotes.getState().open).toBe(false);
    useOpening.setState({ over: true, arrived: true });
    expect(useVersionNotes.getState()).toMatchObject({ open: true, version: "0.4.2" });
    useVersionNotes.getState().hide();
    showNotesAfterUpdate("0.4.2");
    expect(useVersionNotes.getState().open).toBe(false);
  });
  it("open at once where there is no opening", () => {
    saved.set("hexcore.lastSeenVersion", "0.4.1");
    useOpening.setState({ arrived: true });
    showNotesAfterUpdate("0.4.2");
    expect(useVersionNotes.getState().open).toBe(true);
  });
  it("stay closed on a fresh install", () => {
    showNotesAfterUpdate("0.4.2");
    useOpening.setState({ arrived: true });
    expect(useVersionNotes.getState().open).toBe(false);
  });
});
