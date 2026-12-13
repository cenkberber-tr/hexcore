// The Play section of the menu: each former Client Tools tab is its own page now.
import { useEffect, useRef } from "react";
import { RequiresClient } from "@/components/league";
import { PageHeader } from "@/components/ui";
import { ChampSelectTab } from "./ChampSelectTab";
import { FriendsTab } from "./FriendsTab";
import { LobbyTab } from "./LobbyTab";
import { useGameflow } from "@/hooks/useGameflow";
import { useNav } from "@/stores/navigation";
import { usePlayScreen } from "@/stores/playScreen";
import { useSampleChampSelect } from "@/features/champselect/model";
import { startHonorSample } from "@/features/honor/sample";
import { startInGameSample } from "@/features/ingame/sample";
import { startPostGameSample } from "@/features/postgame/sample";
import { errorMessage } from "@/lib/format";
import { notify } from "@/stores/notifications";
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
      {/* The dev app can play a sample draft in the full-window champion select. */}
      {import.meta.env.DEV && (
        <button type="button" className="lol-btn-ghost lol-btn-sm mb-3" onClick={() => useSampleChampSelect.getState().start()}>
          {t("Sample champion select (dev app only)")}
        </button>
      )}
      {import.meta.env.DEV && (
        <button type="button" className="lol-btn-ghost lol-btn-sm mb-3 ml-2" onClick={() => useSampleChampSelect.getState().start("mayhem")}>
          {t("Sample ARAM: Mayhem (dev app only)")}
        </button>
      )}
      {import.meta.env.DEV && (
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm mb-3 ml-2"
          onClick={() => void startPostGameSample().catch((e) => notify.error(t("Couldn't load the sample"), errorMessage(e)))}
        >
          {t("Sample end of game (dev app only)")}
        </button>
      )}
      {import.meta.env.DEV && (
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm mb-3 ml-2"
          onClick={() => void startHonorSample()}
        >
          {t("Sample honor voting (dev app only)")}
        </button>
      )}
      {import.meta.env.DEV && (
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm mb-3 ml-2"
          onClick={() => startInGameSample()}
        >
          {t("Sample in-game screen (dev app only)")}
        </button>
      )}
      <RequiresClient>
        <ChampSelectTab />
      </RequiresClient>
    </>
  );
}

export function FriendsPage() {
  return (
    <>
      <PageHeader title={t("Friends")} subtitle={t("Your friend list, requests and lobby invites.")} />
      <RequiresClient>
        <FriendsTab />
      </RequiresClient>
    </>
  );
}
