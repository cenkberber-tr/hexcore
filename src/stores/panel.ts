// The Hexcore Panel (page "panel"): which of its sections is open, and the setting a search led to.
import { create } from "zustand";
import { useNav } from "@/stores/navigation";
import { useSettingsDialog } from "@/stores/settingsDialog";

export type PanelSection = "overview" | "look" | "automation" | "champselect" | "rose" | "social" | "trolls" | "accounts" | "backup";

interface PanelStore {
  section: PanelSection;
  found: { id: string } | null;
  setSection: (section: PanelSection) => void;
}

export const usePanel = create<PanelStore>((set) => ({
  section: "overview",
  found: null,
  setSection: (section) => set({ section, found: null }),
}));

/** Opens the panel on a section, with Settings closed on the way; `id`: the row to light up. */
export function openPanel(section?: PanelSection, id?: string) {
  useSettingsDialog.getState().hide();
  usePanel.setState((s) => ({ section: section ?? s.section, found: id ? { id } : null }));
  useNav.getState().go("panel");
}
