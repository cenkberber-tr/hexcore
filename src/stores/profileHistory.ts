import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface ProfileSnapshot {
  iconId: number;
  backgroundSkinId: number;
  statusMessage: string;
  availability: string;
}

export interface HistoryEntry extends ProfileSnapshot {
  at: number;
  label: string;
}

interface ProfileHistoryStore {
  entries: HistoryEntry[];
  record: (snap: ProfileSnapshot, label: string) => void;
  remove: (at: number) => void;
  clear: () => void;
}

function sameSnapshot(a: ProfileSnapshot, b: ProfileSnapshot) {
  return (
    a.iconId === b.iconId &&
    a.backgroundSkinId === b.backgroundSkinId &&
    a.statusMessage === b.statusMessage &&
    a.availability === b.availability
  );
}

/** Profile states the user had before each Apply, so they can roll back. */
export const useProfileHistory = create<ProfileHistoryStore>()(
  persist(
    (set) => ({
      entries: [],
      record: (snap, label) =>
        set((s) => ({
          entries: [{ ...snap, at: Date.now(), label }, ...s.entries.filter((e) => !sameSnapshot(e, snap))].slice(0, 15),
        })),
      remove: (at) => set((s) => ({ entries: s.entries.filter((e) => e.at !== at) })),
      clear: () => set({ entries: [] }),
    }),
    { name: "hexcore.profile-history", version: 1 },
  ),
);
