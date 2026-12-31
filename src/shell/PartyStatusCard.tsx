// The card on top of the social panel while in a lobby, as in the client
// (rcp-fe-lol-parties lol-parties-status-card): the party (open or closed, the
// map, a pip for each place, the queue's name) and, while searching, the queue
// timer with the estimate and an X that stops the search. A click opens the lobby.

import { useEffect, useLayoutEffect, useState } from "react";
import { TriangleAlert, X } from "lucide-react";
import { Collapse, useReduceMotion } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useGameflow } from "@/hooks/useGameflow";
import { useLowPriority, useLowPriorityWindow } from "@/hooks/useLowPriority";
import { queueSeconds, setQueueClock, useQueueSearch, type QueueClock, type QueueSearch } from "@/hooks/useQueueSearch";
import { errorMessage } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import { penaltyClock } from "@/lib/lobbyRules";
import type { Lobby, SearchState } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const PARTIES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-parties/global/default";
const LOBBY_PHASES = new Set(["Lobby", "Matchmaking"]);

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** The client's map badges (a two-state sprite; the top half is the lit one). */
function mapBadge(mapId: number): string {
  if (mapId === 11) return `${PARTIES}/map_sr.png`;
  if (mapId === 12) return `${PARTIES}/map_ha.png`;
  return `${PARTIES}/map_rgm.png`;
}

/** Seconds in queue: counted here from the start of the search, set right by the client's own count. */
function useQueueSeconds(times: QueueSearch | undefined, searching: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const [clock, setClock] = useState<QueueClock>(() => ({ value: 0, at: Date.now() }));
  useLayoutEffect(() => {
    const at = Date.now();
    setClock({ value: 0, at });
    setNow(at);
  }, [searching]);
  const reported = searching ? times?.timeInQueue : undefined;
  useLayoutEffect(() => {
    const at = Date.now();
    setClock((c) => setQueueClock(c, reported, at));
    setNow(at);
  }, [reported]);
  useEffect(() => {
    if (!searching) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [searching]);
  return searching ? queueSeconds(clock, now) : 0;
}

export function PartyStatusCard() {
  const connected = useConnection((s) => s.status.state === "connected");
  const { phase } = useGameflow();
  const inLobby = connected && !!phase && LOBBY_PHASES.has(phase);
  const { data: lobby } = useLcuQuery<Lobby>(inLobby ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const { data: search } = useLcuQuery<SearchState>(inLobby ? "/lol-lobby/v2/lobby/matchmaking/search-state" : null, {
    retry: false,
    refetchOn: ["/lol-lobby/v2/lobby"],
  });
  const queueNames = useQueueNames();
  // The client's own short name of the queue ("SR Custom Draft").
  const { data: queue } = useLcuQuery<{ name?: string }>(lobby ? `/lol-game-queues/v1/queues/${lobby.gameConfig.queueId}` : null, { retry: false, keep: true });
  const go = useNav((s) => s.go);
  const reduceMotion = useReduceMotion();
  const searching = search?.searchState === "Searching";
  // Also while a match waits to be accepted: declined, the same search goes on, and so does its time.
  const times = useQueueSearch(searching || (connected && (phase === "Matchmaking" || phase === "ReadyCheck")));
  const seconds = useQueueSeconds(times, searching);
  const wait = useLowPriority();
  const [stopping, setStopping] = useState(false);
  const shown = inLobby && !!lobby;
  const open = (lobby?.partyType ?? "").toLowerCase() === "open";

  async function stop() {
    setStopping(true);
    try {
      await lcu.del("/lol-lobby/v2/lobby/matchmaking/search");
    } catch (e) {
      notify.error(t("Could not leave queue"), errorMessage(e));
    } finally {
      setStopping(false);
    }
  }

  // A custom lobby's size counts its spectators too; the client writes the players' places.
  const playerPlaces = lobby?.gameConfig.isCustom && lobby.gameConfig.maxTeamSize ? lobby.gameConfig.maxTeamSize * 2 : lobby?.gameConfig.maxLobbySize;
  const total = lobby ? Math.max(playerPlaces ?? 0, lobby.members.length) : 0;
  // More places than fit as figures (custom games, Arena): one figure and the count.
  const crowd = total > 8;
  const places = crowd ? 1 : total;
  const queueName = lobby ? (queue?.name || queueNames?.get(lobby.gameConfig.queueId)?.description || "") : "";
  // Blue while closed or searching, green while open (the client's two background loops). They are part
  // of the card, as a game invite's smoke is: "The client's own backgrounds" doesn't turn them off.
  const green = open && !searching;
  // `own-art`: the theme's filter over a film that never ends is worked out anew for each frame, and its colours mean something.
  const video = green ? `${PARTIES}/party-status-bg-loop.webm` : `${PARTIES}/social-panel-bg-loop.webm`;

  return (
    <Collapse open={shown}>
      {lobby && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => go("lobby")}
          onKeyDown={(e) => e.key === "Enter" && go("lobby")}
          className={`relative h-[88px] cursor-pointer overflow-hidden border-b border-grey-4 transition-colors duration-300 ${green ? "bg-[#143c14]" : "bg-[#0d2641]"}`}
        >
          {!reduceMotion && <video key={video} src={video} autoPlay loop muted playsInline className="own-art pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-90" />}
          <div className="relative flex h-[30px] items-center pl-[12px] pr-[6px]">
            {searching ? (
              <>
                <span className="flex-1 truncate font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-[#a3c9d9]">{t("Finding match")}</span>
                <button
                  type="button"
                  disabled={stopping}
                  onClick={(e) => {
                    e.stopPropagation();
                    void stop();
                  }}
                  title={t("Stop queue")}
                  aria-label={t("Stop queue")}
                  className="flex h-[22px] w-[22px] items-center justify-center text-gold-1 transition-colors duration-150 hover:text-white disabled:opacity-50"
                >
                  <X size={16} strokeWidth={2.6} />
                </button>
              </>
            ) : (
              <>
                <span aria-hidden className="mr-[6px] h-[18px] w-[18px] bg-contain bg-no-repeat" style={{ backgroundImage: `url(${PARTIES}/party_panel_header_icon.png)` }} />
                <span className="truncate font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-gold-1">{open ? t("Open party") : t("Closed party")}</span>
              </>
            )}
          </div>
          <div className="relative flex items-center gap-[10px] pl-[12px] pr-[8px]">
            <span aria-hidden className="h-[32px] w-[34px] shrink-0 bg-[length:auto_64px] bg-no-repeat" style={{ backgroundImage: `url(${mapBadge(lobby.gameConfig.mapId)})` }} />
            {searching ? (
              <div className="min-w-0">
                <div className="flex items-center gap-[5px]">
                  {wait && (
                    // The client's mark for the low priority queue; ours: for your own wait it opens its window again.
                    <button
                      type="button"
                      disabled={!wait.mine}
                      title={t("Low Priority Queue")}
                      aria-label={t("Low Priority Queue")}
                      onClick={(e) => {
                        e.stopPropagation();
                        useLowPriorityWindow.setState({ hidden: false });
                      }}
                      className="shrink-0 text-gold-2 transition-colors duration-150 enabled:hover:text-gold-1"
                    >
                      <TriangleAlert size={18} strokeWidth={2.4} />
                    </button>
                  )}
                  <span className="font-display text-[30px] font-bold leading-[32px] tabular-nums text-gold-1">{mmss(seconds)}</span>
                </div>
                {/* Its line is there from the start, so nothing moves when the estimate comes. */}
                <div className={`h-[14px] truncate text-[12px] leading-[14px] transition-opacity duration-200 ${wait ? "text-gold-2" : "text-teal-2"} ${wait || times?.estimatedQueueTime ? "opacity-100" : "opacity-0"}`}>
                  {wait ? `${t("Time remaining")} ${penaltyClock(wait.left)}` : !!times?.estimatedQueueTime && t("Estimated {time}", { time: mmss(times.estimatedQueueTime) })}
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                {/* The figure fills under half of its 128px picture: 40px boxes, overlapped, show it 16px wide. */}
                <div className="flex h-[24px] items-center">
                  {Array.from({ length: places }, (_, i) => (
                    <span
                      key={i}
                      aria-hidden
                      className="-mx-[10px] h-[40px] w-[40px] shrink-0 bg-contain bg-center bg-no-repeat"
                      style={{ backgroundImage: `url(${PARTIES}/${i < lobby.members.length ? "player_joined" : "player_empty"}.png)` }}
                    />
                  ))}
                  {crowd && <span className="ml-[6px] text-[13px] leading-[24px] tabular-nums text-gold-1">{lobby.members.length}/{total}</span>}
                </div>
                <div title={queueName} className="truncate text-[12px] leading-[16px] text-grey-1">{queueName}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </Collapse>
  );
}
