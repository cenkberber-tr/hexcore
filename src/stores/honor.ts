import { create } from "zustand";
import type { HonorBallot } from "@/lib/honor";

interface HonorStore {
  /** True while HonorOverlay is mounted and showing a ballot (so InGameOverlay yields). */
  showing: boolean;
  setShowing: (showing: boolean) => void;
  /** Dev app only: sample ballot to preview the honor ceremony. */
  sample: HonorBallot | null;
  setSample: (sample: HonorBallot | null) => void;
}

export const useHonor = create<HonorStore>((set) => ({
  showing: false,
  setShowing: (showing) => set({ showing }),
  sample: null,
  setSample: (sample) => set({ sample }),
}));
