// The developer tools (the Debug window behind the bug icon in the top left corner): always there
// in the dev app, and in a release once its code word is given in Settings › About. Samples only:
// nothing in them reaches the client.
import { create } from "zustand";
import { persist } from "@/stores/persist";

export const DEVELOPER_WORD = "hexgate";

interface Developer {
  on: boolean;
  set: (on: boolean) => void;
}

export const useDeveloper = create<Developer>()(persist((set) => ({ on: false, set: (on) => set({ on }) }), { name: "hexcore-developer" }));

export const useDeveloperTools = () => useDeveloper((s) => s.on) || import.meta.env.DEV;
