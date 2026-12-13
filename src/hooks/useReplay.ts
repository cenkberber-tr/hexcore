// A match's replay in the client: what the client knows about it, and downloading and watching
// it. Shared by match history's rows and the end-of-game screen.
import { useEffect, useState, type MouseEvent } from "react";
import { errorMessage } from "@/lib/format";
import { downloadReplay, prepareReplay, readReplay, watchReplay, type ReplayConfiguration, type ReplayMetadata } from "@/lib/replays";
import type { MatchGame } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const POLL_MS = 1000;

export type ReplayGame = Pick<MatchGame, "gameId" | "gameVersion" | "gameType" | "queueId" | "gameCreation" | "gameDuration">;

/** `active`: the client is asked only once this is true (a row scrolled into view). */
export function useReplay(game: ReplayGame, config: ReplayConfiguration, active: boolean) {
  const [meta, setMeta] = useState<ReplayMetadata | null>(null);
  const [busy, setBusy] = useState(false);

  // What the client already knows (a replay downloaded earlier shows "Watch" at once).
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void readReplay(game.gameId)
      .then((m) => alive && m && setMeta(m))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active, game.gameId]);

  // Follow the client while it checks or downloads.
  const state = meta?.state;
  useEffect(() => {
    if (state !== "checking" && state !== "downloading") return;
    const id = setInterval(() => {
      void readReplay(game.gameId)
        .then((m) => m && setMeta(m))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [state, game.gameId]);

  const blockedReason = config.isPlayingGame
    ? t("Not available while a game is running")
    : config.isPlayingReplay
      ? t("A replay is already playing")
      : config.isPatching
        ? t("The client is updating")
        : config.isInTournament
          ? t("Not available during a tournament")
          : null;

  const onDownload = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy || blockedReason) return;
    setBusy(true);
    try {
      const prepared = await prepareReplay(game);
      setMeta(prepared);
      if (prepared.state === "download") {
        await downloadReplay(game.gameId);
        setMeta({ ...prepared, state: "checking" });
      }
    } catch (err) {
      notify.error(t("Could not download the replay"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onWatch = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy || blockedReason) return;
    setBusy(true);
    try {
      await watchReplay(game.gameId);
      notify.info(t("Starting the replay"), t("The client opens the replay in its own viewer."));
    } catch (err) {
      notify.error(t("Could not start the replay"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return { state, progress: meta?.downloadProgress ?? 0, busy, blockedReason, onDownload, onWatch };
}
