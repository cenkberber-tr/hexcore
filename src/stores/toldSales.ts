// The sales of starred skins that were already told (lib/skinSales), so each is told once.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import { stillTold } from "@/lib/skinSales";

export const useToldSales = create<{ told: string[]; add: (keys: string[]) => void }>()(
  persist(
    (set) => ({
      told: [],
      add: (keys) => set((s) => ({ told: [...new Set([...stillTold(s.told, Date.now()), ...keys])] })),
    }),
    { name: "hexcore.told-sales", version: 1 },
  ),
);
