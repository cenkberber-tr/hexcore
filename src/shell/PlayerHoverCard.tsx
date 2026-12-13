// The client's player card, shown when hovering your own card at the top right
// or a friend in the social column. Online players' details come from chat
// presence (the `lol` fields): mastery score, crest and rank, challenge level,
// title, and what the player is doing. Offline players have no presence, so
// their crest, best rank, challenge level and title are read from the client
// (profile, ranked stats, challenge summary). The background is their profile
// background, or the champion they are playing while in game.
//
// Motion: the card pops in (Pop, by the caller); the in-game timer ticks.

import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl, rankMiniCrestUrl, skinSplashUrl } from "@/lib/assets";
import { useProfileBackground } from "@/hooks/useProfileBackground";
import { formatNumber, formatRank, isRanked, tierName } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { t } from "@/i18n";
import { presenceOf, PRESENCE_TEXT } from "./presence";

const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";

export interface CardPlayer {
  puuid: string;
  gameName: string;
  gameTag: string;
  icon: number;
  availability: string;
  statusMessage?: string | null;
  productName?: string;
  lol?: Record<string, string | undefined>;
  mine?: boolean;
}

interface Party {
  size: number;
  max: number;
  queueId: number;
  open: boolean;
}

/** The lobby a player is in, from presence ("pty" is a JSON string). */
export function partyOf(lol: CardPlayer["lol"]): Party | null {
  if (!lol?.gameStatus?.startsWith("hosting_") || !lol.pty) return null;
  try {
    const p = JSON.parse(lol.pty) as { maxPlayers?: number; queueId?: number; summoners?: unknown[]; isPartyOpen?: boolean };
    return { size: p.summoners?.length ?? 1, max: p.maxPlayers ?? 5, queueId: p.queueId ?? Number(lol.queueId ?? -1), open: !!p.isPartyOpen && lol.ptyType === "open" };
  } catch {
    return null;
  }
}

const QUEUE_LABEL: Record<string, string> = { RANKED_SOLO_5x5: "Solo/Duo", RANKED_FLEX_SR: "Flex 5v5" };

/** What the player is doing, as the client writes it: "1/5 ARAM: Mayhem", "Custom game - LeBlanc". */
export function useActivity(p: CardPlayer): { text: string; inGame: boolean; since?: number } {
  const queues = useQueueNames();
  const champs = useChampions();
  const lol = p.lol;
  const status = lol?.gameStatus ?? "";
  const queueName = (id: number) => (id > 0 ? queues?.get(id)?.description || queues?.get(id)?.name : undefined);
  if (status === "inGame") {
    const champ = lol?.championId ? champs?.get(Number(lol.championId))?.name : undefined;
    const queue = queueName(Number(lol?.queueId ?? -1)) ?? (lol?.gameQueueType ? undefined : t("Custom game"));
    const text = [queue ?? t("In game"), champ].filter(Boolean).join(" - ");
    return { text, inGame: true, since: lol?.timeStamp ? Number(lol.timeStamp) : undefined };
  }
  const party = partyOf(lol);
  if (party) {
    const queue = queueName(party.queueId);
    return { text: queue ? `${party.size}/${party.max} ${queue}` : t("In lobby"), inGame: false };
  }
  if (status === "championSelect") return { text: t("In champion select"), inGame: false };
  if (status === "inQueue") return { text: t("In queue"), inGame: false };
  return { text: p.statusMessage || t(PRESENCE_TEXT[presenceOf(p)]), inGame: false };
}

function useElapsed(since: number | undefined): string | null {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!since) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [since]);
  if (!since) return null;
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The card itself, 490px wide as in the client; `notch` puts the pointer on its right edge at that height. */
export function PlayerHoverCard({ p, notch }: { p: CardPlayer; notch: number }) {
  const lol = p.lol ?? {};
  const presence = presenceOf(p);
  const enc = encodeURIComponent(p.puuid);
  const { data: profile, loading: profileLoading } = useLcuQuery<{ backgroundSkinId?: number; regalia?: string }>(
    p.mine ? "/lol-summoner/v1/current-summoner/summoner-profile" : p.puuid ? `/lol-summoner/v1/summoner-profile?puuid=${enc}` : null,
    { retry: false },
  );
  const { data: titles } = useLcuQuery<Record<string, { name: string }>>(lol.playerTitleSelected ? "/lol-challenges/v2/titles/all" : null, { retry: false });
  // No presence details (offline): ask the client for them.
  const needStats = !lol.rankedLeagueTier && !lol.challengeCrystalLevel && !!p.puuid;
  const { data: rankedStats } = useLcuQuery<{ highestRankedEntrySR?: { tier?: string; division?: string; queueType?: string } }>(
    needStats ? `/lol-ranked/v1/ranked-stats/${enc}` : null,
    { retry: false },
  );
  const { data: summary } = useLcuQuery<{ overallChallengeLevel?: string; totalChallengeScore?: number; title?: { name?: string } }>(
    needStats ? (p.mine ? "/lol-challenges/v1/summary-player-data/local-player" : `/lol-challenges/v1/summary-player-data/player/${enc}`) : null,
    { retry: false },
  );
  const activity = useActivity(p);
  const elapsed = useElapsed(activity.inGame ? activity.since : undefined);

  const champ = activity.inGame && lol.championId ? Number(lol.championId) : 0;
  // No background chosen: the client shows their highest-mastery champion.
  const background = useProfileBackground(p.mine ? null : p.puuid || null, profile?.backgroundSkinId, !!profile && !profileLoading && (p.mine || !!p.puuid));
  const skin = champ ? champ * 1000 : background;
  const best = rankedStats?.highestRankedEntrySR;
  const tier = lol.rankedLeagueTier ?? (best?.tier && best.tier !== "NONE" ? best.tier : undefined);
  const division = lol.rankedLeagueDivision ?? best?.division;
  const rankQueue = lol.rankedLeagueQueue ?? best?.queueType;
  const ranked = isRanked(tier);
  let crestType = 2;
  try {
    crestType = (JSON.parse(lol.regalia ?? profile?.regalia ?? "{}") as { crestType?: number }).crestType ?? 2;
  } catch {
    /* default: ranked */
  }
  const title = lol.playerTitleSelected ? titles?.[lol.playerTitleSelected]?.name : summary?.title?.name || undefined;
  const crystal = lol.challengeCrystalLevel ?? summary?.overallChallengeLevel;
  const points = lol.challengePoints ?? (summary?.totalChallengeScore !== undefined ? String(summary.totalChallengeScore) : undefined);
  const party = partyOf(p.lol);
  const message = p.statusMessage?.trim();
  const apex = tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER";
  const offline = presence === "offline";

  return (
    <div className="relative w-[490px] border border-gold-4 bg-[#010a13] shadow-[0_10px_30px_rgba(0,0,0,0.75)]">
      <div className="relative overflow-hidden">
        {skin ? (
          // A plain image: a lazy one inside the popping card never started loading.
          <img src={skinSplashUrl(skin)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover object-[50%_22%]" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-[#010a13]/75 via-[#010a13]/45 to-[#010a13]/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#010a13]/90 via-transparent to-[#010a13]/30" />
        {lol.legendaryMasteryScore && (
          <div className="absolute left-[12px] top-[9px] flex items-center gap-[5px] font-display text-[14px] font-bold text-[#f0e6d2]" title={t("Mastery Score")}>
            <span
              aria-hidden
              className="h-[16px] w-[16px] bg-[#f0e6d2]"
              style={{ mask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat`, WebkitMask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat` }}
            />
            {lol.legendaryMasteryScore}
          </div>
        )}
        {/* As tall as the client's card (about 250px above the status line), so the art shows. */}
        <div className="relative flex min-h-[250px] items-center gap-[4px] pb-[18px] pl-[6px] pr-[20px] pt-[40px]">
          <div className="relative">
            {/* The client's crest: division plate on top, challenge crystal on the ring's bottom. */}
            <SummonerIcon
              id={p.icon}
              size={66}
              tier={crestType === 2 && ranked ? tier : undefined}
              division={apex ? undefined : division}
              crystal={crystal}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[20px] font-bold leading-[24px] text-[#f0e6d2]">{p.gameName}</div>
            <div className="text-[13px] text-grey-2">#{p.gameTag}</div>
            {title && <div className="truncate text-[13px] italic text-[#a09b8c]">{title}</div>}
            <div className="my-[8px] h-px bg-gradient-to-r from-[#785a28] to-transparent" />
            <div className="space-y-[4px] text-[13px] text-grey-1">
              {ranked && (
                <div className="flex items-center gap-[7px]">
                  <img src={rankMiniCrestUrl(tier!)} alt="" className="h-[16px] w-[18px] object-contain" />
                  {formatRank(tier!, division ?? "")} ({t(QUEUE_LABEL[rankQueue ?? ""] ?? "Ranked")})
                </div>
              )}
              {crystal && crystal !== "NONE" && (
                <div className="flex items-center gap-[7px]">
                  <img src={challengeArtUrl(`challenge-mini-crystal/${crystal.toLowerCase()}.svg`)} alt="" className="h-[16px] w-[18px] object-contain" />
                  {t("{level} ({points} points)", { level: tierName(crystal), points: formatNumber(Number(points ?? 0)) })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={`flex h-[32px] items-center gap-[7px] border-t border-hex-line px-[16px] text-[13px] presence-${presence}`}>
        <span className={`block h-[9px] w-[9px] rounded-full border-2 border-current ${offline ? "" : "bg-current"}`} />
        <span className="min-w-0 flex-1 truncate">{activity.text}</span>
        {elapsed && <span className="shrink-0 tabular-nums">{elapsed}</span>}
        {party?.open && <span className="shrink-0 text-[#0acf83]">{t("Open party")}</span>}
      </div>
      {/* The status message under the activity, when the activity line doesn't already show it. */}
      {message && activity.text !== message && (
        <div className="flex items-start gap-[7px] px-[16px] pb-[8px] text-[13px] italic text-[#a09b8c]">
          <Megaphone size={13} className="mt-[3px] shrink-0 not-italic" />
          <span className="min-w-0 break-words">“{message}”</span>
        </div>
      )}
      {/* The pointer towards the hovered icon or row. */}
      <span
        aria-hidden
        className="absolute -right-[8px] h-[14px] w-[14px] rotate-45 border-r border-t border-gold-4 bg-[#010a13]"
        style={{ top: notch - 7 }}
      />
    </div>
  );
}
