import { create } from "zustand";
import { persist } from "@/stores/persist";

interface FavoritesStore {
  champions: string[]; // Data Dragon aliases
  icons: number[]; // profile icon ids
  backgrounds: number[]; // skin ids
  skins: number[]; // skin ids, starred on the champion's card
  toggleChampion: (alias: string) => void;
  toggleSkin: (id: number) => void;
  toggleIcon: (id: number) => void;
  toggleBackground: (id: number) => void;
}

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export const useFavorites = create<FavoritesStore>()(
  persist(
    (set) => ({
      champions: [],
      icons: [],
      backgrounds: [],
      skins: [],
      toggleChampion: (alias) => set((s) => ({ champions: toggle(s.champions, alias) })),
      toggleSkin: (id) => set((s) => ({ skins: toggle(s.skins, id) })),
      toggleIcon: (id) => set((s) => ({ icons: toggle(s.icons, id) })),
      toggleBackground: (id) => set((s) => ({ backgrounds: toggle(s.backgrounds, id) })),
    }),
    {
      name: "hexcore.favorites",
      version: 3,
      // v1 only stored champions; v2 had no skins.
      migrate: (old) => ({ icons: [], backgrounds: [], skins: [], ...(old as object) }) as unknown as FavoritesStore,
    },
  ),
);
