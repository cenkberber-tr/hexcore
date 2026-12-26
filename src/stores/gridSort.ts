// How champion select's grid is sorted: the player's choice, kept for every draft from then on.
import { create } from "zustand";
import { persist } from "@/stores/persist";

export const GRID_SORTS = ["recommended", "name", "favorite", "mastery"] as const;
export type GridSort = (typeof GRID_SORTS)[number];

interface GridSortStore {
  sort: GridSort;
  setSort: (sort: GridSort) => void;
}

/** A saved choice this version doesn't know counts as none. */
export const knownSort = (v: unknown): GridSort => GRID_SORTS.find((s) => s === v) ?? "recommended";

export const useGridSort = create<GridSortStore>()(
  persist(
    (set) => ({
      sort: "recommended",
      setSort: (sort) => set({ sort }),
    }),
    {
      name: "hexcore.grid-sort",
      version: 1,
      partialize: (s) => ({ sort: s.sort }) as GridSortStore,
      merge: (saved, now) => ({ ...now, sort: knownSort((saved as Partial<GridSortStore> | undefined)?.sort) }),
    },
  ),
);
