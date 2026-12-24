// Settings open as a dialog over the page, like the client's (the gear in the
// top-right corner), not as a page of their own.
import { create } from "zustand";

/** The client's own sections, in its order, then Hexcore's. */
export type SettingsSection =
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
  | "hexcore"
  | "data";

interface SettingsDialog {
  open: boolean;
  section: SettingsSection;
  /** The setting chosen in the search, for its row to light up; a new object each time. */
  found: { id: string } | null;
  show: (section?: SettingsSection) => void;
  hide: () => void;
  setSection: (section: SettingsSection) => void;
  find: (section: SettingsSection, id: string) => void;
}

export const useSettingsDialog = create<SettingsDialog>((set) => ({
  open: false,
  section: "general",
  found: null,
  show: (section) => set((s) => ({ open: true, found: null, section: section ?? s.section })),
  hide: () => set({ open: false, found: null }),
  setSection: (section) => set({ section, found: null }),
  find: (section, id) => set({ section, found: { id } }),
}));

export const openSettings = (section?: SettingsSection) => useSettingsDialog.getState().show(section);
