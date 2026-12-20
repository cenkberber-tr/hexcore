// Which LoL home pages have been opened, so the menu can mark the new ones
// with a dot like the client does, and whether that menu is folded away. Kept on this computer.
import { create } from "zustand";
import { persist } from "@/stores/persist";

interface HomeSeenStore {
  seen: string[];
  markSeen: (id: string) => void;
  /** The menu is slid off to the left, the page using its room. */
  menuHidden: boolean;
  toggleMenu: () => void;
}

export const useHomeSeen = create<HomeSeenStore>()(
  persist(
    (set) => ({
      seen: [],
      // The newest 200 are enough: pages come and go every patch.
      markSeen: (id) => set((s) => (s.seen.includes(id) ? s : { seen: [...s.seen, id].slice(-200) })),
      menuHidden: false,
      toggleMenu: () => set((s) => ({ menuHidden: !s.menuHidden })),
    }),
    { name: "hexcore.home-seen", version: 1 },
  ),
);
