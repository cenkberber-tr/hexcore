// A match of a past Clash run, opened from the hub's history: the same window as Profile › Match History.
import { useCallback, useEffect, useMemo } from "react";
import { AnimatePresence } from "framer-motion";
import { PageCover } from "@/components/PageCover";
import { MatchDetails } from "@/features/profile/match-details/MatchDetails";
import type { Game } from "@/features/profile/match-details/parts";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import type { ReplayConfiguration } from "@/lib/replays";
import type { MatchDetail } from "@/lib/types";
import { useNav, usePageView } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** In the page's view, so Back closes it. */
interface Open { gameId: number; championId: number }
export const openClashMatch = (m: Open) => useNav.getState().setView("clashMatch", m);

/** The match being fetched, for its row's mark. */
export function useClashMatch(): Open | undefined {
  return usePageView<Open>("clashMatch");
}

export function ClashMatch() {
  const open = useClashMatch();
  const { data, error } = useLcuQuery<MatchDetail>(open ? `/lol-match-history/v1/games/${open.gameId}` : null, { retry: false });
  const { data: replays } = useLcuQuery<ReplayConfiguration>(open ? "/lol-replays/v1/configuration" : null, { retry: false });
  const close = useCallback(() => useNav.getState().setView("clashMatch", undefined), []);
  useEffect(() => {
    if (!open || !error) return;
    notify.error(t("The client no longer has this match."));
    close();
  }, [open, error, close]);
  // The window wants a row of the match list: the match with your own line first.
  const game = useMemo(() => {
    if (!open || !data || data.gameId !== open.gameId) return null;
    const mine = data.participants.find((p) => p.championId === open.championId) ?? data.participants[0];
    return mine ? ({ ...data, participants: [mine] } as unknown as Game) : null;
  }, [open, data]);
  return (
    <PageCover>
      <AnimatePresence>
        {game && <MatchDetails key={game.gameId} game={game} onClose={close} onAnalyse={() => useNav.getState().go("player-lookup", { focusGameId: game.gameId })} replays={replays} />}
      </AnimatePresence>
    </PageCover>
  );
}
