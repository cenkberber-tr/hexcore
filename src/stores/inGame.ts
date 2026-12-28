import { create } from "zustand";
import type { InGameMode } from "@/lib/inGame";

export interface InGameSample {
  mode: InGameMode;
  mapName?: string;
  mapBg?: string;
  mapIcon?: string;
  queueName?: string;
  /** Its players are those of an Arena game. */
  arena?: boolean;
}

interface InGameStore {
  /** The screen is visible: the top bar keeps only the player card. */
  open: boolean;
  setOpen: (open: boolean) => void;
  /** User tucked the in-game screen away with "Back to Hexcore"; Play button restores it. */
  dismissed: boolean;
  setDismissed: (dismissed: boolean) => void;
  /** Dev app only: preview of the in-game / reconnect / waiting screen. */
  sample: InGameSample | null;
  setSample: (sample: InGameSample | null) => void;
}

export const useInGame = create<InGameStore>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  dismissed: false,
  setDismissed: (dismissed) => set({ dismissed }),
  sample: null,
  setSample: (sample) => set({ sample }),
}));
