// A match's details, as the client opens them from Profile › Match History: a window over the page
// column under the top bar, with the result and the match in its header and five tabs (Overview,
// Scoreboard, Stats, Graphs, Runes). It opens on the Scoreboard. Escape, Back and × close it.
// Ours besides the client's: the button that opens the game in Profile Analysis for the deeper look.
//
// Motion: the window fades in over the page, the tab line slides, and a tab's content fades.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { useQueueName } from "@/components/league";
import { DURATION, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import { XButton } from "@/components/XButton";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { historyResult, readOverview, terminatedLabel, type Timeline } from "@/lib/matchOverview";
import { fromHistory, type HistoryGame } from "@/lib/postGame";
import type { ReplayConfiguration } from "@/lib/replays";
import { t } from "@/i18n";
import { GraphsTab, StatsTab } from "../../postgame/AdvancedDetails";
import { CopyId, Dot, PLACES } from "../../postgame/HeaderParts";
import { ReplayRound, RoundButton } from "../../postgame/RoundButton";
import { hasRunes, RunesTab } from "../../postgame/RunesTab";
import { DetailsBoard, playerKey, type RawTeam } from "./DetailsBoard";
import { OverviewTab } from "./OverviewTab";
import { dateText, durationText, MH, RESULT_LOOK, useMaps, type Game, type Stats } from "./parts";

type Detail = HistoryGame & { mapId: number; queueId: number; teams?: RawTeam[] };
type TabId = "overview" | "board" | "stats" | "graphs" | "runes";

/** The client's result emblem: its short clip plays once, over the still one. */
function ResultIcon({ image, video }: { image: string | null; video: string | null }) {
  const still = useReduceMotion();
  const [moving, setMoving] = useState(false);
  return (
    <span className="relative block h-[50px] w-[50px] shrink-0">
      {image && <GameImage src={image} alt="" className={`h-full w-full object-contain transition-opacity duration-150 ${moving ? "opacity-0" : ""}`} />}
      {video && !still && <video src={video} autoPlay muted playsInline onPlaying={() => setMoving(true)} onError={() => setMoving(false)} className="absolute left-[-7px] top-[-8px] h-[65px] w-[65px] max-w-none" />}
    </span>
  );
}

function Tabs({ tabs, tab, onTab }: { tabs: { id: TabId; label: string }[]; tab: TabId; onTab: (id: TabId) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const slide = useTransition(DURATION.size);
  const [rail, setRail] = useState<{ x: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const on = list.current?.querySelector<HTMLElement>("[aria-selected=true]");
    if (on) setRail({ x: on.offsetLeft, width: on.offsetWidth });
  }, [tab, tabs.length]);
  return (
    <div ref={list} role="tablist" className="absolute left-[23px] top-[86px] z-10 flex h-[32px]">
      {tabs.map((x) => (
        <button
          key={x.id}
          type="button"
          role="tab"
          data-sound="textClick"
          aria-selected={tab === x.id}
          onClick={() => onTab(x.id)}
          className={`flex h-full items-center whitespace-nowrap px-[12px] font-display text-[12px] font-medium uppercase tracking-[0.1em] transition-colors duration-150 hover:text-gold-1 ${tab === x.id ? "text-gold-1" : "text-gold-soft"}`}
        >
          {x.label}
        </button>
      ))}
      {rail && <motion.span aria-hidden initial={false} animate={rail} transition={slide} className="absolute bottom-[4px] left-0 h-px bg-[linear-gradient(90deg,transparent,rgb(var(--gold-soft)),transparent)]" />}
    </div>
  );
}

/** Rendered inside a PageCover (and an AnimatePresence, for its way out). */
export function MatchDetails({ game: row, onClose, onAnalyse, replays }: { game: Game; onClose: () => void; onAnalyse: () => void; replays?: ReplayConfiguration }) {
  const { data: detail, error, loading } = useLcuQuery<Detail>(`/lol-match-history/v1/games/${row.gameId}`, { retry: false });
  const timeline = useLcuQuery<Timeline>(`/lol-match-history/v1/game-timelines/${row.gameId}`, { retry: false });
  const [tab, setTab] = useState<TabId>("board");
  const fade = useTransition(DURATION.fade);
  const maps = useMaps();
  const queueName = useQueueName();

  const me = row.participants[0]!;
  const ownerId = me.participantId ?? detail?.participants.find((p) => p.championId === me.championId)?.participantId ?? 1;
  const read = useMemo(() => {
    if (!detail) return null;
    const who = new Map(detail.participantIdentities.map((i) => [i.participantId, i.player]));
    const key = (p: Detail["participants"][number]) => playerKey({ puuid: who.get(p.participantId)?.puuid ?? "", championId: p.championId });
    return {
      game: fromHistory(detail, who.get(ownerId)?.puuid ?? ""),
      ids: new Map(detail.participants.map((p) => [key(p), p.participantId])),
      transgressors: new Set(detail.participants.filter((p) => (p.stats as Stats).wasSevereTransgressor).map(key)),
    };
  }, [detail, ownerId]);
  const overview = useMemo(() => (detail ? readOverview(detail.participants, ownerId, timeline.data) : null), [detail, ownerId, timeline.data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open dialog or menu takes its own Escape first.
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("[role=dialog],[role=menu],[role=listbox]")) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const result = historyResult(me.stats, row.endOfGameResult);
  const game = read?.game;
  const placed = game?.result === "place" && (result === "victory" || result === "defeat");
  const title = placed ? t(PLACES[(game.place ?? 1) - 1] ?? PLACES[0]!) : t(result === "terminated" ? terminatedLabel(row.endOfGameResult) : RESULT_LOOK[result].label);
  const icons = maps.icons(row, me.stats.win);
  const queue = row.gameType === "CUSTOM_GAME" ? t("Custom") : queueName(row.queueId, row.gameMode, row.gameType);
  const facts = [maps.name(row), queue, durationText(row.gameDuration), dateText(row.gameCreation)].filter(Boolean);
  const tabs: { id: TabId; label: string }[] = [
    { id: "overview", label: t("Overview") },
    { id: "board", label: t("Scoreboard") },
    { id: "stats", label: t("Stats") },
    { id: "graphs", label: t("Graphs") },
    ...(game && hasRunes(game) ? [{ id: "runes" as const, label: t("Runes") }] : []),
  ];

  return (
    <motion.div role="region" aria-label={t("Match details")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="pointer-events-auto absolute inset-0">
      {/* The client's frame: a 5px gold-edged bar over the top, with the × in a notch at its right end. */}
      <span aria-hidden className="absolute left-0 right-[54px] top-[-5px] h-[5px] border-b border-r-2 border-t-2 border-gold-5 bg-hex-black" />
      <span aria-hidden className="absolute right-0 top-[-1px] w-[10px] border-t border-gold-5" />
      <div className="absolute inset-0 isolate overflow-clip bg-hex-black">
        <div aria-hidden className="absolute inset-0 -z-10">
          <ClientBackground covering>
            <div className="h-full w-full bg-[length:100%_100%] bg-no-repeat" style={{ backgroundImage: `url(${MH}/background.jpg)` }} />
          </ClientBackground>
        </div>
        <header className="absolute left-[30px] right-[34px] top-0 flex h-[80px] items-center border-b border-[#3c3732]">
          <ResultIcon key={row.gameId} image={icons.image} video={icons.video} />
          <div className="ml-[15px] min-w-0 flex-1">
            <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{title}</h2>
            <p className="mt-[3px] flex items-center gap-[10px] whitespace-nowrap text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
              {facts.map((x, i) => (
                <span key={i} className="flex items-center gap-[10px]">
                  {i > 0 && <Dot />}
                  {x}
                </span>
              ))}
              <Dot />
              <CopyId id={row.gameId} />
            </p>
          </div>
          <div className="mr-[50px] flex shrink-0 items-center gap-[12px]">
            <RoundButton plain label={t("Analyse in Profile Analysis")} size={32} onClick={onAnalyse}>
              <Search size={14} />
            </RoundButton>
            {replays?.isReplaysEnabled && <ReplayRound plain game={row} config={replays} />}
          </div>
        </header>
        <Tabs tabs={tabs} tab={tab} onTab={setTab} />
        {/* Clipped: a tab's short rise never makes a scrollbar. */}
        <div className="absolute inset-x-0 bottom-0 top-[124px] overflow-clip">
          {game && detail && read ? (
            <FadeSwitch id={tab} className="h-full">
              {tab === "overview" ? (
                <OverviewTab data={overview} loading={timeline.loading && !timeline.data} mapId={detail.mapId} />
              ) : tab === "board" ? (
                <DetailsBoard game={game} raw={detail.teams ?? []} mapId={detail.mapId} startedAt={row.gameCreation} timeline={timeline.data} ids={read.ids} transgressors={read.transgressors} />
              ) : tab === "stats" ? (
                <StatsTab game={game} />
              ) : tab === "graphs" ? (
                <GraphsTab game={game} />
              ) : (
                <RunesTab game={game} />
              )}
            </FadeSwitch>
          ) : (
            <div className="flex h-full items-center justify-center">
              {error && !loading ? (
                <p className="max-w-[560px] text-center text-[14px] leading-[20px] text-[#a09b8c]">{t("Couldn't reach the match history service. Wait a moment and open the match again.")}</p>
              ) : (
                <Spinner size={28} />
              )}
            </div>
          )}
        </div>
      </div>
      <div className="absolute right-[10px] top-[-1px] h-[19px] w-[42px] rounded-b-[50%_100%] border-x-2 border-b-2 border-t border-gold-5 bg-hex-black">
        <span aria-hidden className="mx-auto mt-[-1px] block h-[16px] w-[34px] rounded-b-[50%_100%] border-x border-b border-gold-5" />
        <span className="absolute left-[3px] top-[-17px]">
          <XButton label={t("Close")} onClick={onClose} />
        </span>
      </div>
    </motion.div>
  );
}
