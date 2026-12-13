// The newest patch whose notes were opened, so the menu can say when a newer one is out.
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PatchSeenStore {
  /** The newest patch shown in Patch Notes ("25.24"); null before the first check. */
  seen: string | null;
  /** The newest patch Riot lists, from this session's check. */
  latest: string | null;
  setLatest: (patch: string) => void;
  markSeen: (patch: string) => void;
}

export const usePatchSeen = create<PatchSeenStore>()(
  persist(
    (set, get) => ({
      seen: null,
      latest: null,
      // The first check only records where things are: no "New" badge right after installing.
      setLatest: (patch) => set({ latest: patch, ...(get().seen === null ? { seen: patch } : {}) }),
      markSeen: (patch) => set({ seen: patch }),
    }),
    { name: "hexcore.patch-seen", version: 1, partialize: (s) => ({ seen: s.seen }) },
  ),
);

/** A newer patch than the last one read is out. */
export const hasUnreadPatch = (s: Pick<PatchSeenStore, "seen" | "latest">) => !!s.latest && !!s.seen && s.latest !== s.seen;
