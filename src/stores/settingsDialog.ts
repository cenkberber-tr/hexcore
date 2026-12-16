// Settings open as a dialog over the page, like the client's (the gear in the
// top-right corner), not as a page of their own.
import { create } from "zustand";

export type SettingsSection = "general" | "hexcore" | "privacy" | "client" | "champselect" | "social" | "voice" | "about";

interface SettingsDialog {
  open: boolean;
  section: SettingsSection;
  show: (section?: SettingsSection) => void;
  hide: () => void;
  setSection: (section: SettingsSection) => void;
}

export const useSettingsDialog = create<SettingsDialog>((set) => ({
  open: false,
  section: "general",
  show: (section) => set((s) => ({ open: true, section: section ?? s.section })),
  hide: () => set({ open: false }),
  setSection: (section) => set({ section }),
}));

export const openSettings = (section?: SettingsSection) => useSettingsDialog.getState().show(section);
