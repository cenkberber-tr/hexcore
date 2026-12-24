// The theme that shows: the colour being tried in the picker, else the signed-in account's own, else the
// general one of the settings. Without the feature it is always the original.
import { create } from "zustand";
import { DEFAULT_THEME } from "@/lib/themes";
import { useAccountSettings } from "@/stores/accountSettings";
import { useFeature } from "@/stores/premium";
import { useSettings } from "@/stores/settings";

export const useThemeTry = create<{ colour: string | null; attempt: (colour: string | null) => void }>((set) => ({ colour: null, attempt: (colour) => set({ colour }) }));

/** The signed-in account's own theme, while accounts may have one. */
export function useAccountTheme(): string | undefined {
  const own = useAccountSettings((s) => (s.current ? s.accounts[s.current]?.theme : undefined));
  return useFeature("accountSettings") ? own : undefined;
}

/** The general theme as the pickers mark it: without the feature it is the original, whatever is saved. */
export function useGeneralTheme(): string {
  const general = useSettings((s) => s.theme);
  return useFeature("themes") ? general : DEFAULT_THEME;
}

export function useShownTheme(): string {
  const open = useFeature("themes");
  const general = useSettings((s) => s.theme);
  const account = useAccountTheme();
  const tried = useThemeTry((s) => s.colour);
  return open ? (tried ?? account ?? general) : DEFAULT_THEME;
}
