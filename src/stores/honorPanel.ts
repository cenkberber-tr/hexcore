// Whether the Behavior Standing drawer is open. The Debug window opens it with a sample, which the
// penalties' box over the friends list shows too; the same action again takes the sample away.
import { create } from "zustand";
import type { HonorView, Restriction } from "@/lib/behaviorStanding";

interface HonorPanelState {
  open: boolean;
  sample: { honor: HonorView; restrictions: Restriction[] } | null;
  hide: () => void;
}

export const useHonorPanel = create<HonorPanelState>((set) => ({
  open: false,
  sample: null,
  hide: () => set({ open: false }),
}));

export const openHonorPanel = () => useHonorPanel.setState({ open: true, sample: null });

export function openHonorPanelSample() {
  if (useHonorPanel.getState().sample) return useHonorPanel.setState({ open: false, sample: null });
  const hour = 3_600_000;
  useHonorPanel.setState({
    open: true,
    sample: {
      honor: { honorLevel: 1, checkpoint: 1 },
      restrictions: [
        { restrictionType: "REPUTATION_LIMIT", expirationData: { redemptions: [{ redemptionCountRemaining: 5 }] } },
        { restrictionType: "RANKED_RESTRICTION" },
        { restrictionType: "QUEUE_DELAY", restrictionsMillis: hour / 4, expirationData: { redemptions: [{ redemptionCountRemaining: 3 }] } },
        { restrictionType: "TEXT_CHAT_RESTRICTION", expirationData: { expirationMillis: Date.now() + 51 * hour + 90_000 } },
      ],
    },
  });
}
