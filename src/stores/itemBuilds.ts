// Item builds the user saved by name (Items page and Scenario builder).
import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SavedBuild {
  id: string;
  name: string;
  /** Up to six item ids ("" for an empty slot). */
  items: string[];
}

interface ItemBuildsStore {
  builds: SavedBuild[];
  /** Saves under this name; a build with the same name is replaced. */
  save: (name: string, items: string[]) => void;
  remove: (id: string) => void;
}

const MAX_BUILDS = 30;

export const useItemBuilds = create<ItemBuildsStore>()(
  persist(
    (set) => ({
      builds: [],
      save: (name, items) =>
        set((s) => {
          const same = s.builds.find((b) => b.name.toLowerCase() === name.toLowerCase());
          const build = { id: same?.id ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, items: [...items] };
          return { builds: same ? s.builds.map((b) => (b.id === build.id ? build : b)) : [...s.builds, build].slice(-MAX_BUILDS) };
        }),
      remove: (id) => set((s) => ({ builds: s.builds.filter((b) => b.id !== id) })),
    }),
    { name: "hexcore.item-builds", version: 1 },
  ),
);
