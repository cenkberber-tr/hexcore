// Profile Analysis › Matches: who the player was on a team with more than once.
import { useEffect, useRef, useState } from "react";
import { playerMenu } from "@/components/PlayerMenu";
import { SummonerIcon } from "@/components/league";
import { Panel, Spinner } from "@/components/ui";
import { lcu } from "@/lib/lcu";
import { computeFrequentTeammates, getCachedMatchDetail, getMatchDetail, type FrequentTeammate } from "@/lib/matchAnalytics";
import { resolveExternalIdentities } from "@/lib/externalProfile";
import { formatPercent } from "@/lib/statNames";
import type { MatchDetail, MatchGame } from "@/lib/types";
import { useIsConnected } from "@/stores/connection";
import { AnimatePresence, motion } from "framer-motion";
import { AutoHeight, EASE, useReduceMotion } from "@/components/motion";
import { t } from "@/i18n";

export function FrequentTeammates({
  games,
  focusPuuid,
  altPuuid,
  gameName,
  tagLine,
  platform,
  preloadedDetails,
  loadingExternal = false,
  onSelect,
  onMore,
}: {
  games: MatchGame[];
  focusPuuid: string;
  altPuuid?: string;
  gameName?: string;
  tagLine?: string;
  platform?: string;
  preloadedDetails?: MatchDetail[];
  loadingExternal?: boolean;
  onSelect: (riotId: string, puuid?: string) => void;
  /** Opens the whole list. */
  onMore?: () => void;
}) {
  const connected = useIsConnected();
  const reduceMotion = useReduceMotion();
  const [list, setList] = useState<FrequentTeammate[] | null>(null);
  const computedOnce = useRef(false);
  const limit = 7;
  const [loading, setLoading] = useState(false);

  const normalizeFocusDetails = (rawDetails: MatchDetail[]): MatchDetail[] => {
    const targetName = (gameName ?? "").trim().toLowerCase();
    const targetTag = (tagLine ?? "").trim().toLowerCase();
    return rawDetails.map((d) => {
      if (d.participantIdentities.some((x) => x.player.puuid === focusPuuid)) return d;
      const idx = d.participantIdentities.findIndex((x) => {
        if (altPuuid && x.player.puuid === altPuuid) return true;
        if (!targetName) return false;
        const pName = (x.player.gameName ?? "").trim().toLowerCase();
        if (pName !== targetName) return false;
        const pTag = (x.player.tagLine ?? "").trim().toLowerCase();
        return !targetTag || !pTag || pTag === targetTag;
      });
      if (idx < 0) return d;
      return {
        ...d,
        participantIdentities: d.participantIdentities.map((x, i) =>
          i === idx ? { ...x, player: { ...x.player, puuid: focusPuuid } } : x,
        ),
      };
    });
  };

  useEffect(() => {
    let alive = true;

    const enrichTop = async (base: FrequentTeammate[]) => {
      const top = base.slice(0, limit);
      if (!top.length) return;
      if (connected) {
        const realPuuids = top.map((x) => x.puuid).filter((p) => p && !p.startsWith("ext:"));
        if (!realPuuids.length) return;
        // Names already looked up this session are reused; the rest go in small batches, since the
        // client rejects long lists (400) and rate-limits (429) repeated ones.
        const missing = realPuuids.filter((p) => !liveSummonerCache.has(p));
        for (let i = 0; i < missing.length; i += 8) {
          const fresh = await lcu
            .post<LiveSummoner[]>("/lol-summoner/v2/summoners/puuid", missing.slice(i, i + 8))
            .catch(() => null);
          if (!alive) return;
          if (Array.isArray(fresh)) for (const s of fresh) if (s?.puuid) liveSummonerCache.set(s.puuid, s);
        }
        const byP = new Map(realPuuids.flatMap((p) => (liveSummonerCache.has(p) ? [[p, liveSummonerCache.get(p)!] as const] : [])));
        if (byP.size === 0) return;
        setList((cur) =>
          cur
            ? cur.map((tm) => {
                const live = byP.get(tm.puuid);
                return live
                  ? {
                      ...tm,
                      gameName: live.gameName || tm.gameName,
                      tagLine: live.tagLine || tm.tagLine,
                      profileIcon: live.profileIconId || tm.profileIcon,
                    }
                  : tm;
              })
            : cur,
        );
      } else {
        const resolved = await resolveExternalIdentities(top, platform || games[0]?.platformId || "TR1");
        if (!alive || resolved.size === 0) return;
        setList((cur) =>
          cur
            ? cur.map((tm) => {
                const live = resolved.get(tm.puuid);
                return live
                  ? {
                      ...tm,
                      gameName: live.gameName || tm.gameName,
                      tagLine: live.tagLine || tm.tagLine,
                      profileIcon: live.profileIcon || tm.profileIcon,
                    }
                  : tm;
              })
            : cur,
        );
      }
    };

    if (preloadedDetails !== undefined) {
      if (preloadedDetails.length === 0) {
        setList(loadingExternal ? null : []);
        setLoading(loadingExternal);
        return () => {
          alive = false;
        };
      }
      // Counting teammates over a whole season is heavy: after the first time, wait until the
      // filter's animations have played so the work doesn't stutter them.
      const run = () => {
        if (!alive) return;
        const normalized = normalizeFocusDetails(preloadedDetails);
        const base = computeFrequentTeammates(normalized, focusPuuid);
        setList(base);
        setLoading(false);
        void enrichTop(base);
      };
      const timer = window.setTimeout(run, computedOnce.current ? 340 : 0);
      computedOnce.current = true;
      return () => {
        alive = false;
        window.clearTimeout(timer);
      };
    }

    if (!games.length) {
      setList([]);
      setLoading(false);
      return;
    }

    setList(null);
    setLoading(true);
    const ids = games.slice(0, 200).map((g) => g.gameId);
    const details: MatchDetail[] = [];
    let idx = 0;

    async function worker() {
      while (idx < ids.length && alive) {
        const gid = ids[idx++]!;
        const d = getCachedMatchDetail(gid) ?? (connected ? await getMatchDetail(gid) : null);
        if (d) details.push(d);
      }
    }

    void Promise.all(Array.from({ length: 4 }, worker)).then(async () => {
      if (!alive) return;
      const base = computeFrequentTeammates(normalizeFocusDetails(details), focusPuuid);
      setList(base);
      setLoading(false);
      await enrichTop(base);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preloadedDetails, loadingExternal, games, focusPuuid, altPuuid, gameName, tagLine, platform, connected]);

  const showSkeleton = (loading || loadingExternal) && !list;
  const scannedMatchesCount = preloadedDetails !== undefined ? preloadedDetails.length : Math.min(200, games.length);

  return (
    <Panel title={t("Played with")} actions={
        <span className="flex items-center gap-2.5">
          {loadingExternal && <Spinner size={12} />}
          {onMore && !!list && list.length > limit && (
            <button type="button" className="text-[12px] text-gold-3 transition-colors hover:text-gold-1" onClick={onMore}>
              {t("See all")}
            </button>
          )}
        </span>
      } bodyClassName="p-0">
      {showSkeleton && (
        <div className="divide-y divide-hex-line">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5 px-3 py-2">
              <div className={`h-[30px] w-[30px] shrink-0 rounded-full border border-hex-line bg-hex-raised ${reduceMotion ? "" : "animate-pulse"}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className={`h-3 w-24 bg-hex-line/70 ${reduceMotion ? "" : "animate-pulse"}`} />
                <div className={`h-2.5 w-16 bg-hex-line/45 ${reduceMotion ? "" : "animate-pulse"}`} />
              </div>
              <div className={`h-3 w-8 bg-hex-line/55 ${reduceMotion ? "" : "animate-pulse"}`} />
            </div>
          ))}
        </div>
      )}
      {!showSkeleton && list && list.length === 0 && (
        <p className="p-4 text-[12px] text-grey-faint">{t("No repeat teammates in the last {n} games.", { n: scannedMatchesCount })}</p>
      )}
      {list && list.length > 0 && (
        <AutoHeight>
          {/* Players who stay in the list slide to their new place when the filter changes. */}
          <div>
            <AnimatePresence initial={false}>
            {list.slice(0, limit).map((tm, idx) => {
              const wr = Math.round((tm.wins / tm.games) * 100);
              const riotId = tm.tagLine ? `${tm.gameName}#${tm.tagLine}` : tm.gameName;
              return (
                <motion.div
                  key={tm.puuid}
                  layout={reduceMotion ? false : "position"}
                  initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduceMotion ? { height: 0, opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, transition: { duration: 0.24, ease: EASE } }}
                  transition={{ duration: 0.3, delay: reduceMotion ? 0 : Math.min(idx, 10) * 0.015, ease: EASE, layout: { duration: 0.34, ease: EASE } }}
                  className="overflow-hidden border-b border-hex-line/60 last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => (tm.tagLine || (tm.puuid && !tm.puuid.startsWith("ext:"))) && onSelect(riotId, tm.puuid)}
                    disabled={!tm.tagLine && (!tm.puuid || tm.puuid.startsWith("ext:"))}
                    title={tm.tagLine ? riotId : undefined}
                    onContextMenu={playerMenu({ gameName: tm.gameName, tagLine: tm.tagLine, puuid: tm.puuid, open: () => onSelect(riotId, tm.puuid) })}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-left transition-colors enabled:hover:bg-hex-raised disabled:cursor-default"
                  >
                    <SummonerIcon id={tm.profileIcon > 0 ? tm.profileIcon : 29} size={30} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium text-gold-1">
                        {tm.gameName}
                        {tm.tagLine && <span className="text-grey-faint"> #{tm.tagLine}</span>}
                      </div>
                      <div className="text-[11px] text-grey-faint">
                        {t("{n} games", { n: tm.games })} · {t("{w}W {l}L", { w: tm.wins, l: tm.games - tm.wins })}
                      </div>
                    </div>
                    <span className={`shrink-0 text-[12px] font-semibold tabular-nums ${wr >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(wr)}</span>
                  </button>
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>
        </AutoHeight>
      )}
    </Panel>
  );
}

interface LiveSummoner {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIconId: number;
}
/** Current names and icons of teammates, looked up through the client once per session. */
const liveSummonerCache = new Map<string, LiveSummoner>();
