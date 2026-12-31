// The player's setting profiles (lib/gameProfiles.ts), and what was changed by itself for a game and has
// to be put back after it: kept, so it is put back even when Hexcore was closed in between.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import type { GameProfile, GameValues } from "@/lib/gameProfiles";

export const MAX_PROFILES = 20;

interface GameProfilesStore {
  profiles: GameProfile[];
  add: (p: Omit<GameProfile, "id">) => void;
  change: (id: string, p: Partial<Omit<GameProfile, "id">>) => void;
  remove: (id: string) => void;
}

export const useGameProfiles = create<GameProfilesStore>()(
  persist(
    (set) => ({
      profiles: [],
      add: (p) => set((s) => ({ profiles: [...s.profiles, { ...p, id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }].slice(0, MAX_PROFILES) })),
      change: (id, p) => set((s) => ({ profiles: s.profiles.map((x) => (x.id === id ? { ...x, ...p } : x)) })),
      remove: (id) => set((s) => ({ profiles: s.profiles.filter((x) => x.id !== id) })),
    }),
    { name: "hexcore.game-profiles", version: 1 },
  ),
);

export interface Swapped {
  /** The account it was done on. */
  puuid: string;
  profileId: string;
  before: GameValues;
  applied: GameValues;
}

/** Written only by the Engine in Hexcore's own window. */
export const useSwapped = create<{ swapped: Swapped | null }>()(persist(() => ({ swapped: null as Swapped | null }), { name: "hexcore.game-profile-swap", version: 1 }));
