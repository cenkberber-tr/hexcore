// Several players side by side.
import { useEffect, useState } from "react";
import { WhileShown } from "@/components/PageActive";
import { RefreshCw, X } from "lucide-react";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { playerMenu } from "@/components/PlayerMenu";
import { GameImage, Panel, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { rankMiniCrestUrl } from "@/lib/assets";
import { findSeenPuuid } from "@/lib/seenPlayers";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { computePlayerSummary, type ChampRowStat } from "@/lib/playerProfileAnalytics";
import { fetchSgpPage } from "@/lib/matchAnalytics";
import { formatDecimal, formatRank, isRanked } from "@/lib/format";
import { formatPercent } from "@/lib/statNames";
import { canonicalPlatform, fetchExternalMatchesFirstPage, fetchExternalProfile, fetchExternalSeasonSummary, fetchProfileEnrichment, mergeRankedQueue } from "@/lib/externalProfile";
import type { RankedQueue } from "@/lib/types";
import { t } from "@/i18n";
import { EXT_RESULT_CACHE_TTL_MS, isConnectedNow, lookup, parseRiotId, teamOverviewCache } from "@/features/lookup/page/lookupData";

export interface TeamMemberCardData {
  riotId: string;
  gameName: string;
  tagLine: string;
  puuid?: string;
  platformId: string;
  profileIconId: number;
  summonerLevel: number;
  solo?: RankedQueue;
  flex?: RankedQueue;
  mainRoleLabelKey?: string;
  topChamps: ChampRowStat[];
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  totalGames: number;
  loading: boolean;
  error?: string;
}
/** One queue on two lines: rank and LP, then its games and win rate. */
function QueueLine({ label, queue }: { label: string; queue?: RankedQueue }) {
  const ranked = !!queue && isRanked(queue.tier);
  const wins = queue?.wins ?? 0;
  const losses = queue?.losses ?? 0;
  const rate = wins + losses > 0 ? Math.round((wins / (wins + losses)) * 100) : null;
  return (
    <div className="flex h-[34px] items-center gap-[10px]" title={rate === null ? undefined : `${label}: ${t("{w}W {l}L", { w: wins, l: losses })}`}>
      <span className="flex h-[28px] w-[28px] shrink-0 items-center justify-center">
        {ranked ? <GameImage src={rankMiniCrestUrl(queue.tier)} alt="" className="h-[28px] w-[28px] object-contain" /> : <span className="block h-[10px] w-[10px] rotate-45 border border-grey-3" />}
      </span>
      <div className="min-w-0 flex-1 leading-[16px] tabular-nums">
        <div className="flex justify-between gap-2 text-[12px]">
          <span className={`truncate font-semibold ${ranked ? "text-gold-1" : "text-grey-1"}`}>{ranked ? formatRank(queue.tier, queue.division) : t("Unranked")}</span>
          {ranked && <span className="shrink-0 text-grey-1">{queue.leaguePoints} LP</span>}
        </div>
        <div className="flex justify-between gap-2 text-[11px] text-grey-faint">
          <span className="truncate">{label}</span>
          {rate !== null && (
            <span className="shrink-0">
              {t("{n} games", { n: wins + losses })} <b className={`font-semibold ${rate >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(rate)}</b>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export function TeamOverview({
  riotIds,
  platformId,
  connectedPlatform,
  refreshKey = 0,
  onSelectPlayer,
  onClose,
}: {
  riotIds: string[];
  platformId: string;
  connectedPlatform: string | null;
  refreshKey?: number;
  onSelectPlayer: (riotId: string, puuid?: string, platform?: string) => void;
  onClose: () => void;
}) {
  const champs = useChampions();
  const [localReloadKey, setLocalReloadKey] = useState(0);
  const effReload = refreshKey + localReloadKey;
  const effPlatformInit = canonicalPlatform(platformId);
  const idsKey = riotIds.join("|");
  const cacheKey = `${effPlatformInit}:${idsKey}`;
  const [cards, setCards] = useState<TeamMemberCardData[]>(() => {
    const hit = effReload === 0 ? teamOverviewCache.get(cacheKey) : undefined;
    if (hit && Date.now() - hit.at < EXT_RESULT_CACHE_TTL_MS) return hit.cards;
    return [];
  });

  useEffect(() => {
    let alive = true;
    const effPlatform = canonicalPlatform(platformId);
    const key = `${effPlatform}:${idsKey}`;
    const existing = effReload === 0 ? teamOverviewCache.get(key) : undefined;
    if (existing && Date.now() - existing.at < EXT_RESULT_CACHE_TTL_MS && existing.cards.every((c) => !c.loading)) {
      setCards(existing.cards);
      return;
    }

    const sameServerAsClient = !!connectedPlatform && connectedPlatform === effPlatform;
    const initial: TeamMemberCardData[] = riotIds.slice(0, 5).map((raw) => {
      const parsed = parseRiotId(raw);
      return {
        riotId: raw,
        gameName: parsed?.gameName ?? raw,
        tagLine: parsed?.tagLine ?? "",
        platformId: effPlatform,
        profileIconId: 29,
        summonerLevel: 0,
        topChamps: [],
        avgKills: 0,
        avgDeaths: 0,
        avgAssists: 0,
        totalGames: 0,
        loading: true,
      };
    });
    setCards(initial);

    const updateCard = (idx: number, patch: Partial<TeamMemberCardData>) => {
      if (!alive) return;
      setCards((prev) => {
        const next = prev.map((c, i) => (i === idx ? { ...c, ...patch } : c));
        if (next.every((c) => !c.loading)) {
          teamOverviewCache.set(key, { at: Date.now(), cards: next });
        }
        return next;
      });
    };

    void Promise.allSettled(
      initial.map(async (item, idx) => {
        const parsed = parseRiotId(item.riotId);
        if (!parsed) {
          updateCard(idx, { loading: false, error: t("No player found by this name.") });
          return;
        }
        try {
          if (isConnectedNow() && sameServerAsClient) {
            const res = await lookup(parsed.gameName, parsed.tagLine, findSeenPuuid(item.riotId), effPlatform).catch(() => null);
            if (!alive) return;
            if (res) {
              const s = res.summoner;
              const lcuSolo = res.ranked?.queues.find((q) => q.queueType === "RANKED_SOLO_5x5");
              const lcuFlex = res.ranked?.queues.find((q) => q.queueType === "RANKED_FLEX_SR");
              const resolvedId = `${s.gameName}#${s.tagLine}`;
              updateCard(idx, {
                riotId: resolvedId,
                gameName: s.gameName,
                tagLine: s.tagLine,
                puuid: res.puuid,
                profileIconId: s.profileIconId || 29,
                summonerLevel: s.summonerLevel || 0,
                solo: lcuSolo,
                flex: lcuFlex,
              });
              const [enrichRes, sgpRes] = await Promise.allSettled([
                fetchProfileEnrichment(s.gameName, s.tagLine, effPlatform, res.puuid, effReload > 0),
                fetchSgpPage(res.puuid, 0, 20),
              ]);
              if (!alive) return;
              const enrich = enrichRes.status === "fulfilled" ? enrichRes.value : null;
              const games = sgpRes.status === "fulfilled" ? sgpRes.value.games : [];
              const summary = computePlayerSummary(games);
              const seasonChamps = enrich?.seasonSummary?.champions ?? [];
              const topChamps = (seasonChamps.length ? seasonChamps : summary.champions).slice(0, 3);
              const totalGames = enrich?.seasonSummary?.totalGames || summary.totalGames;
              updateCard(idx, {
                solo: mergeRankedQueue(lcuSolo, enrich?.soloQueue),
                flex: mergeRankedQueue(lcuFlex, enrich?.flexQueue),
                mainRoleLabelKey: summary.mainRole?.labelKey,
                topChamps,
                avgKills: enrich?.seasonSummary?.avgKills ?? summary.avgKills,
                avgDeaths: enrich?.seasonSummary?.avgDeaths ?? summary.avgDeaths,
                avgAssists: enrich?.seasonSummary?.avgAssists ?? summary.avgAssists,
                totalGames,
                loading: false,
              });
              return;
            }
          }

          const prof = await fetchExternalProfile(parsed.gameName, parsed.tagLine, effPlatform);
          if (!alive) return;
          const resolvedId = `${prof.gameName}#${prof.tagLine}`;
          updateCard(idx, {
            riotId: resolvedId,
            gameName: prof.gameName,
            tagLine: prof.tagLine,
            puuid: prof.puuid,
            platformId: prof.platformId,
            profileIconId: prof.profileIconId || 29,
            summonerLevel: prof.summonerLevel || 0,
            solo: prof.soloQueue,
            flex: prof.flexQueue,
          });
          const [pageRes, seasonRes] = await Promise.allSettled([
            fetchExternalMatchesFirstPage(prof),
            fetchExternalSeasonSummary(prof.puuid, effPlatform, undefined, effReload > 0),
          ]);
          if (!alive) return;
          const games = pageRes.status === "fulfilled" ? pageRes.value.games : [];
          const season = seasonRes.status === "fulfilled" ? seasonRes.value : null;
          const summary = computePlayerSummary(games);
          const topChamps = (season?.champions.length ? season.champions : summary.champions).slice(0, 3);
          const totalGames = season?.totalGames || summary.totalGames;
          updateCard(idx, {
            mainRoleLabelKey: summary.mainRole?.labelKey,
            topChamps,
            avgKills: season?.avgKills ?? summary.avgKills,
            avgDeaths: season?.avgDeaths ?? summary.avgDeaths,
            avgAssists: season?.avgAssists ?? summary.avgAssists,
            totalGames,
            loading: false,
          });
        } catch {
          updateCard(idx, { loading: false, error: t("No player found by this name.") });
        }
      }),
    );

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, platformId, connectedPlatform, effReload]);

  return (
    <WhileShown>
    <Panel
      title={t("Team overview")}
      actions={
        <div className="flex items-center gap-2">
          <span className="lol-chip">{PLATFORM_REGION[canonicalPlatform(platformId)] ?? platformId}</span>
          <button
            type="button"
            onClick={() => {
              teamOverviewCache.delete(cacheKey);
              setLocalReloadKey((k) => k + 1);
            }}
            className="lol-btn-ghost lol-btn-sm"
            title={t("Refresh")}
          >
            <RefreshCw size={12} />
            {t("Refresh")}
          </button>
          <button type="button" onClick={onClose} className="lol-btn-ghost lol-btn-sm">
            <X size={13} />
            {t("Close")}
          </button>
        </div>
      }
      bodyClassName="p-4"
    >
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.max(cards.length, 1)}, minmax(0, 1fr))` }}>
        {cards.map((card) => (
          <button
            key={`${card.platformId}:${card.riotId}`}
            type="button"
            onClick={() => onSelectPlayer(card.riotId, card.puuid, card.platformId)}
            onContextMenu={playerMenu({ gameName: card.gameName, tagLine: card.tagLine, puuid: card.puuid, open: () => onSelectPlayer(card.riotId, card.puuid, card.platformId) })}
            className="flex min-h-[336px] min-w-0 flex-col border border-hex-line bg-hex-black/40 p-[14px] text-left transition-colors duration-150 hover:border-gold-3"
          >
            <div className="flex w-full items-center gap-[10px]">
              <SummonerIcon id={card.profileIconId} size={40} level={card.summonerLevel > 0 ? card.summonerLevel : undefined} />
              <div className="min-w-0 flex-1 leading-[17px]">
                <div className="truncate text-[14px] font-semibold text-gold-1">{card.gameName}</div>
                <div className="flex items-center gap-[6px] truncate text-[11px] text-grey-faint">
                  {card.tagLine && `#${card.tagLine}`}
                  {card.loading ? <Spinner size={10} /> : card.mainRoleLabelKey && <span className="truncate text-grey-1">· {t(card.mainRoleLabelKey)}</span>}
                </div>
              </div>
            </div>
            {card.error ? (
              <p className="mt-[18px] w-full text-[12px] leading-[17px] text-grey-1">{card.error}</p>
            ) : (
              <>
                <div className="mt-[14px] flex w-full flex-col gap-[6px] border-t border-hex-line/70 pt-[10px]">
                  <QueueLine label={t("Solo / Duo")} queue={card.solo} />
                  <QueueLine label={t("Flex 5v5")} queue={card.flex} />
                </div>
                {card.totalGames > 0 && (
                  <div className="mt-[10px] w-full border-t border-hex-line/70 pt-[10px] text-[12px] leading-[17px] tabular-nums">
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-grey-faint">{t("Average KDA")}</span>
                      <b className="font-semibold text-gold-1">{formatDecimal((card.avgKills + card.avgAssists) / Math.max(1, card.avgDeaths), 2)}</b>
                    </div>
                    <div className="flex justify-between gap-2 text-[11px] text-grey-1">
                      <span className="truncate text-grey-faint">{t("{n} games", { n: card.totalGames })}</span>
                      <span className="shrink-0">{[card.avgKills, card.avgDeaths, card.avgAssists].map((n) => formatDecimal(n, 1)).join(" / ")}</span>
                    </div>
                  </div>
                )}
                {card.topChamps.length > 0 && (
                  <div className="mt-[10px] flex w-full flex-col gap-[8px] border-t border-hex-line/70 pt-[12px]">
                    {card.topChamps.map((c) => {
                      const wr = Math.round(c.winRate);
                      return (
                        <div key={c.championId} className="flex items-center gap-[10px] text-[12px] leading-[16px] tabular-nums">
                          <ChampionIcon id={c.championId} size={32} />
                          <div className="min-w-0 flex-1">
                            <div className="flex justify-between gap-2">
                              <span className="truncate text-gold-1">{champs?.get(c.championId)?.name ?? ""}</span>
                              <span className={`shrink-0 font-semibold ${wr >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(wr)}</span>
                            </div>
                            <div className="truncate text-[11px] text-grey-faint">{t("{n} games", { n: c.games })}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </button>
        ))}
      </div>
    </Panel>
    </WhileShown>
  );
}
