// The client's player card, shown when hovering your own card at the top right
// or a friend in the social column. Online players' details come from chat
// presence (the `lol` fields): mastery score, crest and rank, challenge level,
// title, and what the player is doing. Offline players have no presence, so
// their crest, best rank, challenge level and title are read from the client
// (profile, ranked stats, challenge summary). The background is their profile
// background, or the champion they are playing while in game.
//
// Everything the card fetches is loaded in one go (`loadCardDetails`), the background picture
// included, before the card is shown: nothing appears or moves after it is on screen. Details
// are kept for a minute, so hovering the same player again opens the card at once.
//
// Motion: PlayerHover fades the card in and out; the in-game timer ticks.

import { useEffect, useState } from "react";
import { Megaphone, NotebookPen, Users } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { useChampions } from "@/hooks/useGameData";
import { lcu } from "@/lib/lcu";
import { challengeArtUrl, rankMiniCrestUrl, skinSplashUrl } from "@/lib/assets";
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
  /** The party's id, which an open party is joined by. */
  partyId: string | null;
}

/** The lobby a player is in, from presence ("pty" is a JSON string). */
export function partyOf(lol: CardPlayer["lol"]): Party | null {
  if (!lol?.gameStatus?.startsWith("hosting_") || !lol.pty) return null;
  try {
    const p = JSON.parse(lol.pty) as { partyId?: string; maxPlayers?: number; queueId?: number; summoners?: unknown[]; summonerPuuids?: unknown[]; isPartyOpen?: boolean };
    return {
      size: p.summoners?.length ?? 1,
      max: p.maxPlayers ?? 5,
      queueId: p.queueId ?? Number(lol.queueId ?? -1),
      open: !!p.isPartyOpen && lol.ptyType === "open",
      members: (p.summonerPuuids ?? []).filter((x): x is string => typeof x === "string" && x.length > 0),
      partyId: typeof p.partyId === "string" && p.partyId ? p.partyId : null,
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

/** What the card shows beyond presence, loaded before it opens. */
export interface CardDetails {
  /** The skin whose splash is the background (profile background, top mastery, or the champion in game). */
  skin?: number;
  regalia?: string;
  best?: { tier?: string; division?: string; queueType?: string };
  summary?: { overallChallengeLevel?: string; totalChallengeScore?: number; title?: { name?: string } };
  titleName?: string;
  memberNames: string[];
}

const DETAILS_TTL = 60_000;
const detailsCache = new Map<string, { at: number; value: CardDetails }>();
const detailsPending = new Map<string, Promise<CardDetails>>();
let titlesOnce: Promise<Record<string, { name: string }> | null> | null = null;

const get = <T,>(path: string): Promise<T | undefined> => lcu.get<T>(path).catch(() => undefined);

/** Resolves once the picture has loaded (or failed, or taken too long), so it shows with the card. */
function preload(url: string, wait = 1500): Promise<void> {
  return new Promise((done) => {
    const img = new Image();
    const end = () => done();
    img.onload = end;
    img.onerror = end;
    window.setTimeout(end, wait);
    img.src = url;
  });
}

/** Presence fields that decide what has to be fetched: details are cached under them. */
function needsOf(p: CardPlayer) {
  const lol = p.lol ?? {};
  const party = partyOf(lol);
  return {
    stats: !lol.rankedLeagueTier && !lol.challengeCrystalLevel && !!p.puuid,
    title: lol.playerTitleSelected ?? "",
    champ: lol.gameStatus === "inGame" && lol.championId ? Number(lol.championId) : 0,
    members: party && party.members.length > 1 ? party.members : [],
  };
}

export function cardDetailsKey(p: CardPlayer): string {
  const n = needsOf(p);
  return [p.mine ? "me" : p.puuid, n.stats ? 1 : 0, n.title, n.champ, n.members.join(",")].join("|");
}

async function fetchCardDetails(p: CardPlayer): Promise<CardDetails> {
  const n = needsOf(p);
  const enc = encodeURIComponent(p.puuid);
  const [profile, ranked, summary, titles, names] = await Promise.all([
    p.mine || p.puuid
      ? get<{ backgroundSkinId?: number; regalia?: string }>(p.mine ? "/lol-summoner/v1/current-summoner/summoner-profile" : `/lol-summoner/v1/summoner-profile?puuid=${enc}`)
      : undefined,
    n.stats ? get<{ highestRankedEntrySR?: CardDetails["best"] }>(`/lol-ranked/v1/ranked-stats/${enc}`) : undefined,
    n.stats ? get<CardDetails["summary"]>(p.mine ? "/lol-challenges/v1/summary-player-data/local-player" : `/lol-challenges/v1/summary-player-data/player/${enc}`) : undefined,
    n.title ? (titlesOnce ??= lcu.get<Record<string, { name: string }>>("/lol-challenges/v2/titles/all").catch(() => ((titlesOnce = null), null))) : null,
    // The client answers one PUUID at a time.
    Promise.all(n.members.map((id) => get<{ gameName?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(id)}`).then((x) => x?.gameName ?? ""))),
  ]);
  // No background chosen: the client shows their highest-mastery champion.
  let skin = n.champ ? n.champ * 1000 : profile?.backgroundSkinId || undefined;
  if (!skin && (p.mine || p.puuid)) {
    const mastery = await get<{ championId: number; championPoints: number }[]>(
      p.mine ? "/lol-champion-mastery/v1/local-player/champion-mastery" : `/lol-champion-mastery/v1/${enc}/champion-mastery`,
    );
    const top = mastery?.reduce<{ championId: number; championPoints: number } | null>((a, m) => (!a || m.championPoints > a.championPoints ? m : a), null);
    if (top) skin = top.championId * 1000;
  }
  if (skin) await preload(skinSplashUrl(skin));
  return {
    skin,
    regalia: profile?.regalia,
    best: ranked?.highestRankedEntrySR,
    summary,
    titleName: n.title ? titles?.[n.title]?.name : undefined,
    memberNames: names.filter(Boolean),
  };
}

/** The details if they are loaded and fresh, else null. */
export function cachedCardDetails(key: string): CardDetails | null {
  const hit = detailsCache.get(key);
  return hit && Date.now() - hit.at < DETAILS_TTL ? hit.value : null;
}

/** Loads a player's details once, however many ask at the same time. */
export function loadCardDetails(p: CardPlayer): Promise<CardDetails> {
  const key = cardDetailsKey(p);
  const hit = cachedCardDetails(key);
  if (hit) return Promise.resolve(hit);
  let pending = detailsPending.get(key);
  if (!pending) {
    pending = fetchCardDetails(p).then((value) => {
      detailsCache.set(key, { at: Date.now(), value });
      detailsPending.delete(key);
      return value;
    });
    detailsPending.set(key, pending);
  }
  return pending;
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

/**
 * The card itself, 392px wide as in the client at 1280×720; `notch` puts the pointer on its right
 * edge at that height. `d` is what `loadCardDetails` returned for this player.
 */
export function PlayerHoverCard({ p, notch, d }: { p: CardPlayer; notch: number; d: CardDetails }) {
  const lol = p.lol ?? {};
  const presence = presenceOf(p);
  const activity = useActivity(p);
  const elapsed = useElapsed(activity.inGame ? activity.since : undefined);

  const skin = d.skin;
  const best = d.best;
  const summary = d.summary;
  const tier = lol.rankedLeagueTier ?? (best?.tier && best.tier !== "NONE" ? best.tier : undefined);
  const division = lol.rankedLeagueDivision ?? best?.division;
  const rankQueue = lol.rankedLeagueQueue ?? best?.queueType;
  const ranked = isRanked(tier);
  let crestType = 2;
  let prestige = 1;
  try {
    const regalia = JSON.parse(lol.regalia ?? d.regalia ?? "{}") as { crestType?: number; selectedPrestigeCrest?: number };
    crestType = regalia.crestType ?? 2;
    prestige = regalia.selectedPrestigeCrest || 1;
  } catch {
    /* default: ranked */
  }
  // The client falls back to the level frame for a ranked crest without a rank.
  const levelFrame = crestType === 1 || (crestType === 2 && !ranked);
  const title = lol.playerTitleSelected ? d.titleName : summary?.title?.name || undefined;
  const crystal = lol.challengeCrystalLevel ?? summary?.overallChallengeLevel;
  const points = lol.challengePoints ?? (summary?.totalChallengeScore !== undefined ? String(summary.totalChallengeScore) : undefined);
  const party = partyOf(p.lol);
  // The lobby's members by name, under the activity as the client lists them.
  const memberNames = d.memberNames;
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
