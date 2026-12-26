// Your ban or pick begins while another page is open: a notice says so.
// On the champion select screen itself the light round the edge does (TurnLight).
import { useEffect } from "react";
import { isTauri, subscribe } from "@/lib/lcu";
import type { ChampSelectSession } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { useSettings } from "@/stores/settings";
import { t } from "@/i18n";

/** The action that is yours to do now, or null. */
export function myTurn(session: ChampSelectSession | null | undefined): { id: number; type: "ban" | "pick" } | null {
  if (session?.timer?.phase !== "BAN_PICK") return null;
  const mine = (session.actions ?? []).flat().find((a) => a.actorCellId === session.localPlayerCellId && a.isInProgress && !a.completed && (a.type === "ban" || a.type === "pick"));
  return mine ? { id: mine.id, type: mine.type as "ban" | "pick" } : null;
}

const SESSION = "/lol-champ-select/v1/session";

export function useTurnNotice() {
  useEffect(() => {
    if (isTauri()) void subscribe([SESSION]).catch(() => undefined);
    let said: number | null = null;
    return useConnection.getState().addListener((e) => {
      if (e.uri !== SESSION) return;
      const turn = e.eventType === "Delete" ? null : myTurn(e.data as ChampSelectSession);
      if (!turn) return void (said = null);
      if (turn.id === said) return;
      said = turn.id;
      if (useNav.getState().page === "champselect") return;
      notify.info(turn.type === "ban" ? t("Your turn to ban") : t("Your turn to pick"));
      // Brought there only by those who let champion select open by itself.
      if (useSettings.getState().followChampSelect) useNav.getState().go("champselect");
    });
  }, []);
}
