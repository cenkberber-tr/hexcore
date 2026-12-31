// Settings open as a dialog over the page, like the client's (the gear in the top-right corner), not
// as a page of their own. Everything that can be set is in it: Hexcore's own, the client's, the game's.
import { create } from "zustand";

export type HexcoreSection = "look" | "automation" | "champselect" | "social" | "accounts" | "rose" | "app" | "updates" | "report";

/** Hexcore's own sections, then the client's and the game's in the client's order. */
export type SettingsSection =
  | HexcoreSection
  | "general"
  | "notifications"
  | "chat"
  | "sound"
  | "voice"
  | "blocked"
  | "hotkeys"
  | "gameSound"
  | "interface"
  | "gameplay"
  | "replays"
  | "gameProfiles";

interface SettingsDialog {
  open: boolean;
  /** The last one looked at, while Hexcore runs. */
  section: SettingsSection;
  /** The setting chosen in the search, for its row to light up; a new object each time. */
  found: { id: string } | null;
  show: (section?: SettingsSection, id?: string) => void;
  hide: () => void;
  setSection: (section: SettingsSection) => void;
  find: (section: SettingsSection, id: string) => void;
}

export const useSettingsDialog = create<SettingsDialog>((set) => ({
  open: false,
  section: "look",
  found: null,
  show: (section, id) => set((s) => ({ open: true, found: id ? { id } : null, section: section ?? s.section })),
  hide: () => set({ open: false, found: null }),
  setSection: (section) => set({ section, found: null }),
  find: (section, id) => set({ section, found: { id } }),
}));

/** `id`: the row to light up. */
export const openSettings = (section?: SettingsSection, id?: string) => useSettingsDialog.getState().show(section, id);
