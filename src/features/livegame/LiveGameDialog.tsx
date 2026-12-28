// Another player's running game, opened from their profile in Profile Analysis; the button there lights up
// while they are in one.
import { useCallback, useEffect, useState } from "react";
import { Radio, RefreshCw, X } from "lucide-react";
import { useQueueName } from "@/components/league";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { InlineError, Spinner } from "@/components/ui";
import { useClock } from "@/hooks/useClock";
import { errorMessage } from "@/lib/format";
import { formatElapsed } from "@/lib/inGame";
import { isArena, type LiveGame, type LivePlayer } from "@/lib/liveGame";
import { fillOther, liveGameOf, type LiveTarget } from "@/stores/liveGames";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";
import { LiveGameBoard } from "./LiveGameBoard";
import { LiveScopeBar } from "./liveScope";

type Answer = { state: "asking" } | { state: "none" } | { state: "error"; message: string } | { state: "game"; game: LiveGame };

function Clock({ since }: { since: number }) {
  const now = useClock(true);
  return <span className="font-display text-[15px] font-bold tabular-nums text-gold-1">{formatElapsed((now - since) / 1000)}</span>;
}

export function LiveGameButton({ player }: { player: LiveTarget }) {
  const { gameName, tagLine, platformId, puuid } = player;
  const [answer, setAnswer] = useState<Answer>({ state: "asking" });
  const [open, setOpen] = useState(false);
  const queueName = useQueueName();
  const riotId = `${gameName}#${tagLine}`;

  const ask = useCallback(
    async (fresh: boolean, alive: () => boolean) => {
      if (fresh) setAnswer({ state: "asking" });
      try {
        const game = await liveGameOf({ gameName, tagLine, platformId, puuid }, fresh);
        if (alive()) setAnswer(game ? { state: "game", game } : { state: "none" });
      } catch (e) {
        if (alive()) setAnswer({ state: "error", message: errorMessage(e) });
      }
    },
    [gameName, tagLine, platformId, puuid],
  );
  // Once as the profile opens: whether they are in a game.
  useEffect(() => {
    let alive = true;
    setAnswer({ state: "asking" });
    void ask(false, () => alive);
    return () => void (alive = false);
  }, [ask]);

  // The rest is only fetched for a window that is open.
  const game = answer.state === "game" ? answer.game : null;
  const id = game?.id;
  useEffect(() => {
    if (!open || !game) return;
    let alive = true;
    void fillOther(game, platformId, (change) => {
      if (alive) setAnswer((a) => (a.state === "game" && a.game.id === game.id ? { state: "game", game: change(a.game) } : a));
    });
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, id, platformId]);

  const close = () => setOpen(false);
  const show = () => {
    setOpen(true);
    // "Not in a game" may be old news by now.
    if (!game && answer.state !== "asking") void ask(true, () => true);
  };
  const openPlayer = (p: LivePlayer) => {
    close();
    useNav.getState().go("player-lookup", { lookupRiotId: `${p.gameName}#${p.tagLine}`, lookupPuuid: p.puuid, lookupPlatformId: platformId });
  };

  return (
    <>
      <button type="button" className={`lol-btn-ghost lol-btn-sm !gap-1.5 !px-2 ${game ? "!border-[#0a96aa] !text-win" : ""}`} onClick={show}>
        <Radio size={12} className={game ? "animate-pulse" : ""} /> {game ? t("In game now") : t("Live game")}
      </button>
      <Modal open={open} onClose={close} label={t("Live game")} className="w-[1120px]">
        <div className="px-[20px] pb-[18px] pt-[14px]">
          <header className="flex h-[40px] items-start justify-between gap-[16px]">
            <div className="flex min-w-0 items-baseline gap-[12px]">
              <h2 className="truncate font-display text-[20px] font-bold leading-[28px] text-gold-1">{gameName}</h2>
              {game && (
                <>
                  <span className="shrink-0 text-[13px] text-grey-1">{queueName(game.queueId, game.gameMode)}</span>
                  {game.startedAt && <Clock since={game.startedAt} />}
                </>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-[14px] pt-[1px]">
              {game && <LiveScopeBar game={game} />}
              <button type="button" className="text-grey-1 transition-colors hover:text-gold-1 disabled:opacity-40" disabled={answer.state === "asking"} onClick={() => void ask(true, () => true)} title={t("Refresh")} aria-label={t("Refresh")}>
                <RefreshCw size={16} />
              </button>
              <button type="button" className="text-grey-1 transition-colors hover:text-gold-1" onClick={close} title={t("Close")} aria-label={t("Close")}>
                <X size={19} />
              </button>
            </div>
          </header>
          {/* One height for every answer, so the window stays where it is. */}
          <FadeSwitch id={answer.state} className={`h-[596px] overflow-y-auto overflow-x-hidden ${game && isArena(game) ? "mr-[-12px] pr-[4px] [scrollbar-gutter:stable]" : "[scrollbar-width:none]"}`}>
            {game ? (
              <LiveGameBoard game={game} focus={riotId} onOpen={openPlayer} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-[10px] text-center">
                {answer.state === "asking" && <Spinner size={30} />}
                {answer.state === "error" && <InlineError message={answer.message} />}
                {answer.state === "none" && (
                  <>
                    <Radio size={30} className="text-gold-4" />
                    <p className="text-[15px] font-bold text-gold-1">{t("{name} isn't in a game now", { name: gameName })}</p>
                    <p className="max-w-[420px] text-[12px] leading-[17px] text-grey-1">{t("A game shows here a little after it starts. Custom games, and players who can't be spectated, don't.")}</p>
                  </>
                )}
              </div>
            )}
          </FadeSwitch>
        </div>
      </Modal>
    </>
  );
}
