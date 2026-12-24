import { create } from "zustand";
import { persist } from "@/stores/persist";

/** Season news said once: the season id it was said for. */
interface SeasonNews {
  ending: number;
  challenges: number;
  set: (p: Partial<Pick<SeasonNews, "ending" | "challenges">>) => void;
}

export const useSeasonNews = create<SeasonNews>()(
  persist((set) => ({ ending: 0, challenges: 0, set: (p) => set(p) }), { name: "hexcore.season-news", version: 1 }),
);
