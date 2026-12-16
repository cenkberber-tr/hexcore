// The Play section of the menu: each former Client Tools tab is its own page now.
import { useEffect, useRef } from "react";
import { RequiresClient } from "@/components/league";
import { PageHeader } from "@/components/ui";
import { ChampSelectTab } from "./ChampSelectTab";
import { LobbyTab } from "./LobbyTab";
import { useGameflow } from "@/hooks/useGameflow";
import { useNav } from "@/stores/navigation";
import { usePlayScreen } from "@/stores/playScreen";
import { t } from "@/i18n";

export function LobbyPage() {
  // The game select fills the page like the client's; a lobby gets the usual header and padding.
  const play = usePlayScreen((s) => s.shown);
  return (
    <div className={play ? "h-full" : "px-6 py-5"}>
      {!play && <PageHeader title={t("Create Lobby")} subtitle={t("Create a lobby, invite friends and start the queue.")} />}
      <RequiresClient>
        <LobbyTab />
      </RequiresClient>
    </div>
  );
}

const IN_GAME = new Set(["GameStart", "InProgress", "Reconnect"]);

/**
 * Back to Create Lobby when champion select ends without a game (a dodge, or
 * leaving it) or when the game you went into from here ends. Only on the
 * change, so opening this page between games doesn't move you.
 */
function useReturnToLobby() {
  const { phase } = useGameflow();
  const last = useRef(phase);
  useEffect(() => {
    const before = last.current;
    last.current = phase;
    if (!before || !phase || before === phase) return;
    const leftChampSelect = before === "ChampSelect" && phase !== "ChampSelect" && !IN_GAME.has(phase);
    const gameEnded = IN_GAME.has(before) && !IN_GAME.has(phase);
    if (leftChampSelect || gameEnded) useNav.getState().go("lobby");
  }, [phase]);
}

export function ChampSelectPage() {
  useReturnToLobby();
  return (
    <>
      <PageHeader title={t("Champion Select")} subtitle={t("Live picks, bans and timer, plus optional automation.")} />
      <RequiresClient>
        <ChampSelectTab />
      </RequiresClient>
    </>
  );
}
