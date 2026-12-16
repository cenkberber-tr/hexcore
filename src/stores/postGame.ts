import { create } from "zustand";
import type { LpNotification } from "@/lib/lpChange";
import type { PostGame } from "@/lib/postGame";

/** What a sample needs beyond the game itself (live games read it from the client's session). */
export interface PostGamePlace {
  mapName?: string;
  mapIcon?: string;
  queueId?: number;
  queueName?: string;
}

interface PostGameStore {
  /** The finished game whose screen was left for another page; the Play button brings it back. */
  leftGameId: number | null;
  setLeft: (id: number | null) => void;
  /** The screen is up: the top bar keeps only the player card. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The dev app's sample: your last match, as the end-of-game screen would show it. */
  sample: { game: PostGame; place: PostGamePlace; lp?: LpNotification } | null;
  setSample: (s: PostGameStore["sample"]) => void;
}

export const usePostGame = create<PostGameStore>((set) => ({
  leftGameId: null,
  setLeft: (leftGameId) => set({ leftGameId }),
  open: false,
  setOpen: (open) => set({ open }),
  sample: null,
  setSample: (sample) => set({ sample }),
}));
