// The wait of the low priority queue while the party searches, for its window
// (features/client-tools/LowPriorityDialog.tsx) and the mark on the queue's card.
import { useEffect } from "react";
import { create } from "zustand";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useQueueSearch } from "@/hooks/useQueueSearch";
import { lowPriority } from "@/lib/lowPriority";
import type { CurrentSummoner } from "@/lib/types";
import { useIsConnected } from "@/stores/connection";

interface Store {
  /** The window was put away; the card's mark brings it back. */
  hidden: boolean;
  /** The Debug window's sample: the time it ends. */
  sampleUntil: number | null;
}
export const useLowPriorityWindow = create<Store>(() => ({ hidden: false, sampleUntil: null }));

export function useLowPriority(): { left: number; mine: boolean } | null {
  const connected = useIsConnected();
  const { phase } = useGameflow();
  const active = connected && phase === "Matchmaking";
  const { data: me } = useLcuQuery<CurrentSummoner>(active ? "/lol-summoner/v1/current-summoner" : null, { retry: false, keep: true });
  const search = useQueueSearch(active);
  return active ? lowPriority(search?.lowPriorityData, me?.summonerId) : null;
}

/** Another wait opens the window again. */
export function useFreshWindow(waiting: boolean) {
  useEffect(() => {
    if (!waiting) useLowPriorityWindow.setState({ hidden: false });
  }, [waiting]);
}
