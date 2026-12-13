// Friends you want to hear about: when one of them comes online or leaves a
// game/queue, the app tells you (see useFriendAlerts). Saved, like favorites.
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface FriendAlertsStore {
  /** Friend puuids. */
  watched: string[];
  toggle: (puuid: string) => void;
}

export const useFriendAlerts = create<FriendAlertsStore>()(
  persist(
    (set) => ({
      watched: [],
      toggle: (puuid) => set((s) => ({ watched: s.watched.includes(puuid) ? s.watched.filter((p) => p !== puuid) : [...s.watched, puuid] })),
    }),
    { name: "hexcore.friend-alerts", version: 1 },
  ),
);
