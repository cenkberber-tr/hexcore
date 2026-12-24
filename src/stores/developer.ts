// The developer tools (the Debug window, opened from Hexcore Panel › Admin or Settings › Client and data):
// always there in the dev app, and in a release once its code word is given in Settings. Samples only:
// nothing in them reaches the client.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import { usePremium } from "@/stores/premium";

export const DEVELOPER_WORD = "hexgate";

interface Developer {
  on: boolean;
  set: (on: boolean) => void;
}

export const useDeveloper = create<Developer>()(persist((set) => ({ on: false, set: (on) => set({ on }) }), { name: "hexcore-developer" }));

export function useDeveloperTools() {
  const on = useDeveloper((s) => s.on);
  // The maintainer always has them (Hexcore Panel › Admin).
  return usePremium((s) => s.admin) || on || import.meta.env.DEV;
}
