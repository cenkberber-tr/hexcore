// When champion select starts in the client, switch to the app's Champion Select page from
// whatever page is open, so the draft is followed without looking for it (Hexcore Settings › Champion select
// › Open Champion Select when it starts). Only on the change into champion select: leaving the
// page during the draft is respected.
import { useEffect, useRef } from "react";
import { bringForwardSoon } from "@/lib/bringForward";
import type { GameflowPhase } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { useLcuQuery } from "./useLcuQuery";

export function useFollowChampSelect() {
  const { data: phase } = useLcuQuery<GameflowPhase>("/lol-gameflow/v1/gameflow-phase", {
    refetchOn: ["/lol-gameflow/v1/gameflow-phase"],
  });
  const last = useRef<GameflowPhase | undefined>(undefined);
  useEffect(() => {
    const before = last.current;
    last.current = phase;
    if (phase !== "ChampSelect" || before === "ChampSelect") return;
    const settings = useSettings.getState();
    if (settings.followChampSelect) {
      const nav = useNav.getState();
      if (nav.page !== "champselect") nav.go("champselect");
    }
    return bringForwardSoon();
  }, [phase]);
}
