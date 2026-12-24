// The colour you gave a friend's row in the social column. Kept by puuid on this computer; only
// you see it.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import { readHex } from "@/lib/rowColor";

interface FriendColorsStore {
  /** "#rrggbb" by friend puuid. */
  colors: Record<string, string>;
  /** The colour under the pointer while it is dragged in the picker: shown, not saved. */
  trying: { puuid: string; color: string } | null;
  set: (puuid: string, color: string | null) => void;
  attempt: (trying: { puuid: string; color: string } | null) => void;
}

export const useFriendColors = create<FriendColorsStore>()(
  persist(
    (set) => ({
      colors: {},
      trying: null,
      set: (puuid, color) =>
        set((s) => {
          const { [puuid]: _, ...rest } = s.colors;
          const hex = color && readHex(color);
          return { colors: hex ? { ...rest, [puuid]: hex } : rest, trying: null };
        }),
      attempt: (trying) => set({ trying }),
    }),
    { name: "hexcore.friend-colors", version: 1, partialize: (s) => ({ colors: s.colors }) as FriendColorsStore },
  ),
);

/** The colour a friend's row shows now. */
export const useFriendColor = (puuid: string | undefined) =>
  useFriendColors((s) => (!puuid ? undefined : s.trying?.puuid === puuid ? s.trying.color : s.colors[puuid]));
