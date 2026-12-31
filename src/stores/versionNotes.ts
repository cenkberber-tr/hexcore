// The version notes dialog (shell/VersionNotes.tsx): opened from the version at the bottom of
// the social column, and by itself on the first start after an update, on the new version.
import { create } from "zustand";
import { onceArrived } from "@/shell/splash/opening";

interface VersionNotesStore {
  open: boolean;
  /** The release shown on the right; null shows the newest. */
  version: string | null;
  show: (version?: string | null) => void;
  select: (version: string) => void;
  hide: () => void;
}

export const useVersionNotes = create<VersionNotesStore>((set) => ({
  open: false,
  version: null,
  show: (version = null) => set({ open: true, version }),
  select: (version) => set({ version }),
  hide: () => set({ open: false }),
}));

const SEEN_KEY = "hexcore.lastSeenVersion";

/**
 * After an update the notes open on the new version, once, when the opening is over. The first start of a fresh
 * install only remembers the version.
 */
export function showNotesAfterUpdate(current: string) {
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(SEEN_KEY);
    localStorage.setItem(SEEN_KEY, current);
  } catch {
    return;
  }
  if (seen && seen !== current) onceArrived(() => useVersionNotes.getState().show(current));
}
