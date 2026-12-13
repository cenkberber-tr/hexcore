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
import { Megaphone, NotebookPen, Users } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu } from "@/lib/lcu";
import { challengeArtUrl, rankMiniCrestUrl, skinSplashUrl } from "@/lib/assets";
import { useProfileBackground } from "@/hooks/useProfileBackground";
import { formatRank, isRanked, tierName } from "@/lib/format";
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
  /** Your note on a friend, shown at the card's foot as in the client. */
  note?: string;
}

interface Party {
  size: number;
  max: number;
  queueId: number;
  open: boolean;
  /** The members' PUUIDs, as presence lists them. */
  members: string[];
}

/** The lobby a player is in, from presence ("pty" is a JSON string). */
export function partyOf(lol: CardPlayer["lol"]): Party | null {
  if (!lol?.gameStatus?.startsWith("hosting_") || !lol.pty) return null;
  try {
    const p = JSON.parse(lol.pty) as { maxPlayers?: number; queueId?: number; summoners?: unknown[]; summonerPuuids?: unknown[]; isPartyOpen?: boolean };
    return {
      size: p.summoners?.length ?? 1,
      max: p.maxPlayers ?? 5,
      queueId: p.queueId ?? Number(lol.queueId ?? -1),
      open: !!p.isPartyOpen && lol.ptyType === "open",
      members: (p.summonerPuuids ?? []).filter((x): x is string => typeof x === "string" && x.length > 0),
    };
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
  // The client adds the map's short name to a lobby's queue on Summoner's Rift: "2/5 Ranked Flex (SR)".
  const lobbyQueue = (id: number) => {
    const name = queueName(id);
    return name && queues?.get(id)?.group === "kSummonersRift" ? `${name} (${t("SR")})` : name;
  };
  if (status === "inGame") {
    const champ = lol?.championId ? champs?.get(Number(lol.championId))?.name : undefined;
    const queue = queueName(Number(lol?.queueId ?? -1)) ?? (lol?.gameQueueType ? undefined : t("Custom game"));
    const text = [queue ?? t("In game"), champ].filter(Boolean).join(" - ");
    return { text, inGame: true, since: lol?.timeStamp ? Number(lol.timeStamp) : undefined };
  }
  const party = partyOf(lol);
  if (party) {
    const queue = lobbyQueue(party.queueId);
    return { text: queue ? `${party.size}/${party.max} ${queue}` : t("In lobby"), inGame: false };
  }
  if (status === "championSelect") return { text: t("In champion select"), inGame: false };
  if (status === "inQueue") return { text: t("In queue"), inGame: false };
  return { text: p.statusMessage || t(PRESENCE_TEXT[presenceOf(p)]), inGame: false };
}

/** Names for a lobby's members (the client answers one PUUID at a time). */
function useMemberNames(puuids: string[] | null): string[] {
  const key = puuids?.join(",") ?? "";
  const [names, setNames] = useState<{ key: string; list: string[] }>({ key: "", list: [] });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    void Promise.all(
      key.split(",").map((id) =>
        lcu
          .get<{ gameName?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(id)}`)
          .then((x) => x.gameName ?? "")
          .catch(() => ""),
      ),
    ).then((list) => alive && setNames({ key, list: list.filter(Boolean) }));
    return () => {
      alive = false;
    };
  }, [key]);
  return names.key === key ? names.list : [];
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

/** The card itself, 392px wide as in the client at 1280×720; `notch` puts the pointer on its right edge at that height. */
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
  let prestige = 1;
  try {
    const regalia = JSON.parse(lol.regalia ?? profile?.regalia ?? "{}") as { crestType?: number; selectedPrestigeCrest?: number };
    crestType = regalia.crestType ?? 2;
    prestige = regalia.selectedPrestigeCrest || 1;
  } catch {
    /* default: ranked */
  }
  // The client falls back to the level frame for a ranked crest without a rank.
  const levelFrame = crestType === 1 || (crestType === 2 && !ranked);
  const title = lol.playerTitleSelected ? titles?.[lol.playerTitleSelected]?.name : summary?.title?.name || undefined;
  const crystal = lol.challengeCrystalLevel ?? summary?.overallChallengeLevel;
  const points = lol.challengePoints ?? (summary?.totalChallengeScore !== undefined ? String(summary.totalChallengeScore) : undefined);
  const party = partyOf(p.lol);
  // The lobby's members by name, under the activity as the client lists them.
  const memberNames = useMemberNames(party && party.members.length > 1 ? party.members : null);
  const message = p.statusMessage?.trim();
  const apex = tier === "MASTER" || tier === "GRANDMASTER" || tier === "CHALLENGER";
  const offline = presence === "offline";

  return (
    <div className="relative w-[392px] border border-gold-4 bg-[#010a13] shadow-[0_10px_30px_rgba(0,0,0,0.75)]">
      <div className="relative overflow-hidden">
        {skin ? (
          // A plain image: a lazy one inside the popping card never started loading.
          <img src={skinSplashUrl(skin)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover object-[50%_22%]" />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-[#010a13]/75 via-[#010a13]/45 to-[#010a13]/20" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#010a13]/90 via-transparent to-[#010a13]/30" />
        {lol.legendaryMasteryScore && (
          <div className="absolute left-[10px] top-[8px] flex items-center gap-[4px] font-display text-[12px] font-bold text-[#f0e6d2]" title={t("Mastery Score")}>
            <span
              aria-hidden
              className="h-[13px] w-[13px] bg-[#f0e6d2]"
              style={{ mask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat`, WebkitMask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat` }}
            />
            {lol.legendaryMasteryScore}
          </div>
        )}
        {/* As tall as the client's card (about 218px above the status line), so the art shows. */}
        <div className="relative flex min-h-[218px] items-center gap-[6px] pb-[14px] pl-[8px] pr-[24px] pt-[32px]">
          <div className="relative">
            {/* The client's crest: division plate on top, challenge crystal on the ring's bottom. */}
            <SummonerIcon
              id={p.icon}
              size={64}
              tier={crestType === 2 && ranked ? tier : undefined}
              division={apex ? undefined : division}
              crystal={crystal}
              prestige={levelFrame ? prestige : undefined}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[17px] font-bold leading-[20px] text-[#f0e6d2]">{p.gameName}</div>
            <div className="text-[11px] leading-[15px] text-[#a09b8c]">#{p.gameTag}</div>
            {title && <div className="truncate text-[11px] italic leading-[15px] text-[#a09b8c]">{title}</div>}
            <div className="my-[6px] h-px bg-gradient-to-r from-[#785a28] to-transparent" />
            <div className="space-y-[3px] text-[12px] text-grey-1">
              {ranked ? (
                <div className="flex items-center gap-[7px]">
                  <img src={rankMiniCrestUrl(tier!)} alt="" className="h-[14px] w-[16px] object-contain" />
                  {formatRank(tier!, division ?? "")} ({t(QUEUE_LABEL[rankQueue ?? ""] ?? "Ranked")})
                </div>
              ) : (
                // As the client: "Unranked (Solo/Duo)".
                <div className="flex items-center gap-[7px]">
                  <img src={rankMiniCrestUrl("unranked")} alt="" className="h-[14px] w-[16px] object-contain" />
                  {t("Unranked")} ({t("Solo/Duo")})
                </div>
              )}
              {crystal && crystal !== "NONE" && (
                <div className="flex items-center gap-[7px]">
                  <img src={challengeArtUrl(`challenge-mini-crystal/${crystal.toLowerCase()}.svg`)} alt="" className="h-[14px] w-[16px] object-contain" />
                  {/* The client writes the points without grouping: "Platinum (11955 points)". */}
                  {t("{level} ({points} points)", { level: tierName(crystal), points: String(Number(points ?? 0)) })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className={`border-t border-hex-line px-[14px] py-[5px] text-[12px] leading-[17px] presence-${presence}`}>
        <div className="flex items-center gap-[6px]">
          {party ? <Users size={12} strokeWidth={2.5} className="shrink-0" /> : <span className={`block h-[8px] w-[8px] shrink-0 rounded-full border-2 border-current ${offline ? "" : "bg-current"}`} />}
          <span className="min-w-0 flex-1 truncate">{activity.text}</span>
          {elapsed && <span className="shrink-0 tabular-nums">{elapsed}</span>}
          {party?.open && <span className="shrink-0 text-[#0acf83]">{t("Open party")}</span>}
        </div>
        {memberNames.length > 0 && <div className="truncate">{memberNames.join(", ")}</div>}
      </div>
      {p.note?.trim() && (
        <div className="flex items-center gap-[6px] px-[14px] pb-[6px] text-[12px] leading-[17px] text-[#7c8d98]" title={t("Note")}>
          <NotebookPen size={11} className="shrink-0" />
          <span className="min-w-0 truncate">{p.note.trim()}</span>
        </div>
      )}
      {/* The status message under the activity, when the activity line doesn't already show it. */}
      {message && activity.text !== message && (
        <div className="flex items-start gap-[6px] px-[14px] pb-[6px] text-[12px] italic text-[#a09b8c]">
          <Megaphone size={12} className="mt-[3px] shrink-0 not-italic" />
          <span className="min-w-0 break-words">“{message}”</span>
        </div>
      )}
      {/* The pointer towards the hovered icon or row. */}
      <span
        aria-hidden
        className="absolute -right-[6px] h-[11px] w-[11px] rotate-45 border-r border-t border-gold-4 bg-[#010a13]"
        style={{ top: notch - 5.5 }}
      />
    </div>
  );
}
