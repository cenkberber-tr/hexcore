// The card on top of the social panel while in a lobby, as in the client
// (rcp-fe-lol-parties lol-parties-status-card): the party (open or closed, the
// map, a pip for each place, the queue's name) and, while searching, the queue
// timer with the estimate and an X that stops the search. A click opens the lobby.

import { useClientBackgrounds } from "@/components/layout/ClientBackground";
import { useEffect, useLayoutEffect, useState } from "react";
import { X } from "lucide-react";
import { Collapse, useReduceMotion } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useGameflow } from "@/hooks/useGameflow";
import { errorMessage } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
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

/**
 * Seconds in queue: the client's own count, carried on between its updates. The count restarts
 * from the client's value whenever a search starts or the client reports a new one; before, it
 * ran on from the last report before the search (time spent in the lobby), so the timer could
 * start at 2:00.
 */
function useQueueSeconds(search: SearchState | undefined, searching: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  const [base, setBase] = useState({ value: 0, at: Date.now() });
  const reported = searching ? (search?.timeInQueue ?? 0) : 0;
  useLayoutEffect(() => {
    const at = Date.now();
    setBase({ value: reported, at });
    setNow(at);
  }, [reported, searching]);
  useEffect(() => {
    if (!searching) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [searching]);
  return searching ? Math.floor(base.value) + Math.max(0, Math.floor((now - base.at) / 1000)) : 0;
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
  const go = useNav((s) => s.go);
  const reduceMotion = useReduceMotion();
  const searching = search?.searchState === "Searching";
  const seconds = useQueueSeconds(search, searching);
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

  const places = lobby ? Math.min(8, Math.max(lobby.gameConfig.maxLobbySize, lobby.members.length)) : 0;
  const queueName = lobby ? (queueNames?.get(lobby.gameConfig.queueId)?.description ?? "") : "";
  // Blue while closed or searching, green while open (the client's two background loops).
  const green = open && !searching;
  const clientArt = useClientBackgrounds();
  const video = green ? `${PARTIES}/party-status-bg-loop.webm` : `${PARTIES}/social-panel-bg-loop.webm`;

  return (
    <Collapse open={shown}>
      {lobby && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => go("lobby")}
          onKeyDown={(e) => e.key === "Enter" && go("lobby")}
          className={`relative h-[88px] cursor-pointer overflow-hidden border-b border-[#1e2328] transition-colors duration-300 ${green ? "bg-[#143c14]" : "bg-[#0d2641]"}`}
        >
          {!reduceMotion && clientArt && <video key={video} src={video} autoPlay loop muted playsInline className="pointer-events-none absolute inset-0 h-full w-full object-cover object-top opacity-90" />}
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
                <div className="font-display text-[30px] font-bold leading-[32px] tabular-nums text-gold-1">{mmss(seconds)}</div>
                {search?.estimatedQueueTime !== undefined && (
                  <div className="truncate text-[12px] leading-[14px] text-teal-2">{t("Estimated {time}", { time: mmss(search.estimatedQueueTime) })}</div>
                )}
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
                </div>
                <div title={queueName} className="truncate text-[12px] leading-[16px] text-[#a09b8c]">{queueName}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </Collapse>
  );
}
