// The tray menu's shortcuts (src-tauri/src/tray.rs): find match / leave queue,
// set up the last lobby made in the app again, and open Accounts. This keeps
// their labels and enabled state in step with the client and runs them.
import { openAccounts } from "@/stores/accountsDialog";
import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu } from "@/lib/lcu";
import { canStartQueue } from "@/lib/lobbyRules";
import { startQueue } from "@/lib/startQueue";
import type { Lobby } from "@/lib/types";
import { useLobbySetup } from "@/stores/lobbySetup";
import { notify } from "@/stores/notifications";
import { desktopNotify } from "./useFriendAlertWatcher";
import { t } from "@/i18n";

/** Where making a new lobby is fine: idle, or the end-of-game screen. */
const CAN_MAKE_LOBBY = new Set(["None", "Lobby", "WaitingForStats", "PreEndOfGame", "EndOfGame"]);

export function useTrayShortcuts() {
  const { phase } = useGameflow();
  const lastLobby = useLobbySetup((s) => s.lastLobby);
  const inLobby = phase === "Lobby" || phase === "Matchmaking";
  const { data: lobby } = useLcuQuery<Lobby>(inLobby ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const searching = phase === "Matchmaking";
  // Only a matchmade lobby has a queue to join; customs start from the lobby page.
  const canQueue = searching || (phase === "Lobby" && !!lobby && !lobby.gameConfig.isCustom && canStartQueue(lobby));
  const canLobby = !!lastLobby && !!phase && CAN_MAKE_LOBBY.has(phase);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke("tray_update", {
      queueLabel: searching ? t("Leave queue") : t("Find match"),
      queueEnabled: canQueue,
      lobbyLabel: lastLobby ? t("Set up again: {name}", { name: lastLobby.label }) : t("Set up the last lobby again"),
      lobbyEnabled: canLobby,
    }).catch(() => {});
  }, [searching, canQueue, canLobby, lastLobby]);

  useEffect(() => {
    if (!isTauri()) return;
    // Results go to a Windows notification too: the window is usually hidden.
    const fail = (title: string, e: unknown) => {
      notify.error(title, errorMessage(e));
      if (!document.hasFocus()) desktopNotify(title, errorMessage(e));
    };
    const un = listen<string>("tray-action", async ({ payload }) => {
      if (payload === "accounts") {
        openAccounts();
      } else if (payload === "queue") {
        const searchingNow = (await lcu.get<string>("/lol-gameflow/v1/gameflow-phase").catch(() => null)) === "Matchmaking";
        try {
          if (searchingNow) await lcu.del("/lol-lobby/v2/lobby/matchmaking/search");
          else await startQueue();
          if (!document.hasFocus()) desktopNotify(searchingNow ? t("Left the queue") : t("Looking for a match"));
        } catch (e) {
          fail(searchingNow ? t("Could not leave queue") : t("Could not start queue"), e);
        }
      } else if (payload === "lobby") {
        const last = useLobbySetup.getState().lastLobby;
        if (!last) return;
        try {
          await lcu.post("/lol-lobby/v2/lobby", last.body);
          notify.success(t("Lobby created"), last.label);
          if (!document.hasFocus()) desktopNotify(t("Lobby created"), last.label);
        } catch (e) {
          fail(t("Could not create lobby"), e);
        }
      }
    });
    return () => void un.then((f) => f());
  }, []);
}
