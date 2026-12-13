import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Unowned icons can only be set on the chat presence, which the client resets
 * on every login. With `keepChatIcon` on, the app re-applies `chatIconId`
 * whenever it connects or the client puts a different icon back.
 */
interface ProfileKeepStore {
  keepChatIcon: boolean;
  chatIconId: number | null;
  set: (p: Partial<Pick<ProfileKeepStore, "keepChatIcon" | "chatIconId">>) => void;
}

export const useProfileKeep = create<ProfileKeepStore>()(
  persist(
    (set) => ({
      keepChatIcon: false,
      chatIconId: null,
      set: (p) => set(p),
    }),
    { name: "hexcore.profile-keep", version: 1 },
  ),
);
