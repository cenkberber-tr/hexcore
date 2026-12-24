// What an account brings with it: its own theme and automation profile. Kept by puuid; `current` is
// the account signed in to last, so its theme is there from the start, before the client answers.
import { create } from "zustand";
import { persist } from "@/stores/persist";

export interface AccountSettings {
  /** A theme's id or a colour (lib/themes.ts); left out: the general one. */
  theme?: string;
  /** An automation profile's id; left out: none of its own. */
  automation?: string;
}

interface AccountSettingsStore {
  accounts: Record<string, AccountSettings>;
  current: string | null;
  set: (puuid: string, change: AccountSettings) => void;
  setCurrent: (puuid: string) => void;
}

export const useAccountSettings = create<AccountSettingsStore>()(
  persist(
    (set) => ({
      accounts: {},
      current: null,
      set: (puuid, change) =>
        set((s) => {
          const next = Object.fromEntries(Object.entries({ ...s.accounts[puuid], ...change }).filter(([, v]) => v !== undefined));
          const { [puuid]: _, ...rest } = s.accounts;
          return { accounts: Object.keys(next).length ? { ...rest, [puuid]: next } : rest };
        }),
      setCurrent: (current) => set((s) => (s.current === current ? s : { current })),
    }),
    { name: "hexcore.account-settings", version: 1 },
  ),
);
