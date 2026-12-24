// Whether premium is on here, and the maintainer's admin choices. The code itself is kept and checked by the
// app (src-tauri/src/premium.rs): whether this is the maintainer's computer and which code is in come from it
// at every start (refresh), never from localStorage, so an edited store can't unlock anything. The rules are
// in lib/features.ts.
import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import { persist } from "@/stores/persist";
import { isOpen, isPremium, type Access, type FeatureId, type License, type Tier } from "@/lib/features";
import { isTauri } from "@/lib/lcu";
import { useSettings } from "@/stores/settings";

/** A code made on the admin page, to find it again. */
export interface IssuedCode {
  code: string;
  name: string;
  /** How long it counts, in days; null: for good. */
  days: number | null;
  at: number;
}

interface PremiumStore extends Access {
  issued: IssuedCode[];
  refresh: () => Promise<void>;
  redeem: (code: string) => Promise<License>;
  remove: () => Promise<void>;
  setViewAs: (viewAs: Access["viewAs"]) => void;
  /** null: back to the table's. */
  setTier: (id: FeatureId, tier: Tier | null) => void;
  resetTiers: () => void;
  create: (name: string, days: number | null) => Promise<string>;
  forget: (code: string) => void;
}

const license = (l: { id: string; name: string; lastDay?: number | null } | null | undefined): License | null => (l ? { id: l.id, name: l.name, lastDay: l.lastDay ?? null } : null);

export const usePremium = create<PremiumStore>()(
  persist(
    (set) => ({
      license: null,
      admin: false,
      viewAs: "premium",
      tiers: {},
      issued: [],
      refresh: async () => {
        if (!isTauri()) return;
        const now = await invoke<{ license: License | null; admin: boolean }>("premium_status").catch(() => null);
        if (now) set({ license: license(now.license), admin: now.admin });
      },
      redeem: async (code) => {
        const got = license(await invoke<License>("premium_redeem", { code }))!;
        set({ license: got });
        return got;
      },
      remove: async () => {
        await invoke("premium_remove");
        set({ license: null });
      },
      setViewAs: (viewAs) => set({ viewAs }),
      setTier: (id, tier) =>
        set((s) => {
          const { [id]: _, ...rest } = s.tiers;
          return { tiers: tier ? { ...rest, [id]: tier } : rest };
        }),
      resetTiers: () => set({ tiers: {} }),
      create: async (name, days) => {
        const code = await invoke<string>("premium_create", { name, days });
        set((s) => ({ issued: [{ code, name: name.trim(), days, at: Date.now() }, ...s.issued] }));
        return code;
      },
      forget: (code) => set((s) => ({ issued: s.issued.filter((i) => i.code !== code) })),
    }),
    {
      name: "hexcore.premium",
      version: 1,
      // Whether this is the maintainer's computer (admin), and which code is in (license), are the
      // Rust side's to say each start (refresh, src-tauri/src/premium.rs). They are never read back
      // from localStorage, which a user can edit: only the admin's own working state is kept, and a
      // tampered store can no longer open premium, the Admin section or the trolls. What Rust said
      // stays as it is: the store is read again whenever the UI inside the client saves it
      // (lib/clientBridge.ts), and that must not close a valid code in the app, which runs the automation.
      partialize: (s) => ({ viewAs: s.viewAs, tiers: s.tiers, issued: s.issued }),
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<PremiumStore>), admin: current.admin, license: current.license }),
    },
  ),
);

export const hasFeature = (id: FeatureId) => isOpen(usePremium.getState(), id);
export const useFeature = (id: FeatureId) => usePremium((s) => isOpen(s, id));
/** A setting named after its feature, as it counts: on, and the feature open. */
export function useSettingOn(id: "hdSplash" | "benchQueue" | "revealTeamNames" | "autoMultiSearch" | "discordRpc") {
  return useSettings((s) => s[id]) && usePremium((s) => isOpen(s, id));
}
export const useIsPremium = () => usePremium((s) => isPremium(s));
