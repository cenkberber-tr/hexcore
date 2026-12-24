// The theme that shows: the colour being tried in the picker, else the signed-in account's own, else the
// general one of the settings.
import { create } from "zustand";
import { useAccountSettings } from "@/stores/accountSettings";
import { useSettings } from "@/stores/settings";

export const useThemeTry = create<{ colour: string | null; attempt: (colour: string | null) => void }>((set) => ({ colour: null, attempt: (colour) => set({ colour }) }));

/** The signed-in account's own theme. */
export const useAccountTheme = (): string | undefined => useAccountSettings((s) => (s.current ? s.accounts[s.current]?.theme : undefined));

/** The general theme, as the pickers mark it. */
export const useGeneralTheme = (): string => useSettings((s) => s.theme);

export function useShownTheme(): string {
  const general = useGeneralTheme();
  const account = useAccountTheme();
  const tried = useThemeTry((s) => s.colour);
  return tried ?? account ?? general;
}
