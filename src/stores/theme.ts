// The theme that shows: the colour being tried in the picker, else the one of the settings.
import { create } from "zustand";
import { useSettings } from "@/stores/settings";

export const useThemeTry = create<{ colour: string | null; attempt: (colour: string | null) => void }>((set) => ({ colour: null, attempt: (colour) => set({ colour }) }));

/** The chosen theme, as the pickers mark it. */
export const useGeneralTheme = (): string => useSettings((s) => s.theme);

export function useShownTheme(): string {
  const general = useGeneralTheme();
  const tried = useThemeTry((s) => s.colour);
  return tried ?? general;
}
