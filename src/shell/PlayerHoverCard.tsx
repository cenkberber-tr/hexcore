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

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { useChampions } from "@/hooks/useGameData";
import { lcu } from "@/lib/lcu";
import { challengeArtUrl, rankMiniCrestUrl, skinSplashUrl } from "@/lib/assets";
import { formatRank, isRanked, tierName } from "@/lib/format";
import { useQueueNames } from "@/lib/gameData";
import { localeTag, t } from "@/i18n";
import { useConnection } from "@/stores/connection";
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
  /** A friend's: tells how long you have been friends. */
  summonerId?: number;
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

/**
 * The lobby a player is in, from presence ("pty" is a JSON string). Only its owner's status says
 * "hosting_…"; the others in an open lobby read "outOfGame", and the client lets you join by them too.
 */
export function partyOf(lol: CardPlayer["lol"]): Party | null {
  if (!lol?.pty) return null;
  const status = lol.gameStatus ?? "";
  const open = lol.ptyType === "open";
  if (!status.startsWith("hosting_") && (!open || status === "inGame" || status === "championSelect")) return null;
  try {
    const p = JSON.parse(lol.pty) as { partyId?: string; maxPlayers?: number; queueId?: number; summoners?: unknown[]; summonerPuuids?: unknown[] };
    return {
      size: p.summoners?.length ?? 1,
      max: p.maxPlayers ?? 5,
      queueId: p.queueId ?? Number(lol.queueId ?? -1),
      open,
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
    const text = [queue ?? t("In Game"), champ].filter(Boolean).join(" - ");
    return { text, inGame: true, since: lol?.timeStamp ? Number(lol.timeStamp) : undefined };
  }
  // The client names a custom lobby without its places.
  if (status === "hosting_Custom") return { text: t("Creating Custom Game"), inGame: false };
  const party = partyOf(lol);
  if (party) {
    const queue = lobbyQueue(party.queueId);
    return { text: queue ? `${party.size}/${party.max} ${queue}` : t("In lobby"), inGame: false };
  }
  if (status === "championSelect") return { text: t("Champ Select"), inGame: false };
  if (status === "inQueue") return { text: t("In Queue"), inGame: false };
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
  friend?: FriendSince;
}

/** Since when a friend is one, and whether the store lets you send them gifts by now. */
interface FriendSince {
  since: number;
  gifts: boolean;
}

const FRIENDS_TTL = 600_000;
/** `epoch`: of the client's connection, as another account has other friends. */
let friendsRead: { at: number; epoch: number; list: Promise<Map<number, FriendSince>> } | null = null;

/** The store's list of friends: the only place the client keeps the date. */
function friendDates(): Promise<Map<number, FriendSince>> {
  const { epoch } = useConnection.getState();
  if (!friendsRead || friendsRead.epoch !== epoch || Date.now() - friendsRead.at > FRIENDS_TTL) {
    const list = get<{ summonerId: number; friendsSince?: string; oldFriends?: boolean }[]>("/lol-store/v1/giftablefriends").then((all) => {
      const dates = new Map<number, FriendSince>();
      for (const f of Array.isArray(all) ? all : []) {
        // "2026-12-25 03:12:50", without a time zone.
        const since = Date.parse(`${(f.friendsSince ?? "").replace(" ", "T")}Z`);
        if (since > 0) dates.set(f.summonerId, { since, gifts: !!f.oldFriends });
      }
      if (!dates.size) friendsRead = null;
      return dates;
    });
    friendsRead = { at: Date.now(), epoch, list };
  }
  return friendsRead.list;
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
  const [profile, ranked, summary, titles, names, friends] = await Promise.all([
    p.mine || p.puuid
      ? get<{ backgroundSkinId?: number; regalia?: string }>(p.mine ? "/lol-summoner/v1/current-summoner/summoner-profile" : `/lol-summoner/v1/summoner-profile?puuid=${enc}`)
      : undefined,
    n.stats ? get<{ highestRankedEntrySR?: CardDetails["best"] }>(`/lol-ranked/v1/ranked-stats/${enc}`) : undefined,
    n.stats ? get<CardDetails["summary"]>(p.mine ? "/lol-challenges/v1/summary-player-data/local-player" : `/lol-challenges/v1/summary-player-data/player/${enc}`) : undefined,
    n.title ? (titlesOnce ??= lcu.get<Record<string, { name: string }>>("/lol-challenges/v2/titles/all").catch(() => ((titlesOnce = null), null))) : null,
    // The client answers one PUUID at a time.
    Promise.all(n.members.map((id) => get<{ gameName?: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(id)}`).then((x) => x?.gameName ?? ""))),
    p.summonerId && !p.mine ? Promise.race([friendDates(), new Promise<null>((r) => window.setTimeout(r, 1500, null))]) : null,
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
    friend: p.summonerId ? friends?.get(p.summonerId) : undefined,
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

const SOCIAL_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";
/** The frame's outer width: the 390px card, its edges, and the 11px pointer on the right. */
export const CARD_W = 406;

/**
 * The client's frame, drawn as its own hover card draws it: a gold line that runs out into the
 * pointer at `f`. (Not its second, thinner line behind the right edge: the maintainer's choice.)
 */
function Frame({ height, f }: { height: number; f: number }) {
  const r = 393;
  const b = height - 1;
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 overflow-visible" width={CARD_W} height={height}>
      <defs>
        <linearGradient id="hover-card-edge" x1="100%" y1="0%" x2="0%" y2="0%">
          <stop offset="60%" stopColor="rgb(var(--gold-4))" />
          <stop offset="100%" stopColor="rgb(var(--gold-5))" />
        </linearGradient>
      </defs>
      <path d={`M 1 1 H ${r} V ${f - 11} l 11 11 l -11 11 V ${b} H 1 Z`} fill="none" stroke="url(#hover-card-edge)" strokeWidth={2} />
    </svg>
  );
}

/** A status dot or mark at the card's foot, 8px, or the phone for Riot Mobile. */
function Dot({ presence }: { presence: ReturnType<typeof presenceOf> }) {
  if (presence === "mobile") return <img src={challengeArtUrl("mobile.svg")} alt="" className="mr-[5px] mt-[-2px] h-[12px] w-[12px] shrink-0" />;
  return <span className={`presence-${presence} mr-[5px] mt-[-2px] flex shrink-0`}><span className="presence-dot" /></span>;
}

/**
 * The card itself, in the client's sizes (its hover card's own styles at 1280x720): a strip of art
 * fading into a grey card, the crest over its edge, and the status at the foot. `notch` is the
 * pointer's height on the right edge; with `flip` the card is mirrored, its pointer on the left,
 * and what is written in it turned back. `d` is what `loadCardDetails` returned for this player.
 */
export function PlayerHoverCard({ p, notch, d, flip }: { p: CardPlayer; notch: number; d: CardDetails; flip?: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => setHeight(card.current?.offsetHeight ?? 0));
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
  const art = { backgroundImage: `url("${skin ? skinSplashUrl(skin) : `${SOCIAL_ART}/hovercard_default_bg.jpg`}")` };
  const back = flip ? { transform: "scaleX(-1)" } : undefined;
  const f = Math.max(20, Math.min(height - 20, notch));
  const clip = height ? `polygon(0 0, 394px 0, 394px ${f - 11}px, 405px ${f}px, 394px ${f + 11}px, 394px 100%, 0 100%)` : undefined;

  return (
    <div ref={card} className="relative p-[2px] text-[12px] tracking-[0.05em] text-grey-1" style={{ width: CARD_W, transform: flip ? "scaleX(-1)" : undefined }}>
      <div className="relative bg-[#06080d]" style={{ clipPath: clip && clip.replace(/(\d+(?:\.\d+)?)px/g, (_, n: string) => `${Number(n) - 2}px`) }}>
        {/* The art goes on under the dark lower part, and where it ends the card's own colour takes
            over: the card itself is solid, nothing behind it shows. The strip on top is the
            client's (390 wide, 15px of the art cut off above). */}
        <div
          aria-hidden
          className={`absolute inset-0 bg-no-repeat ${skin ? "right-auto w-[390px] bg-[length:390px_auto] bg-[position:0_-15px]" : "bg-[length:auto_203px] bg-[position:50%_0]"}`}
          // On a mirrored card the art stands the right way round, as in the client.
          style={{ ...art, ...back }}
        />
        {/* The pointer lies past the art's edge: there the art goes on mirrored. */}
        {skin && <div aria-hidden className={`absolute left-[390px] top-0 h-full w-[390px] ${flip ? "" : "-scale-x-100"} bg-[length:390px_auto] bg-[position:0_-15px] bg-no-repeat`} style={art} />}
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(6,8,13,0)_34px,rgba(6,8,13,0.8)_118px,rgba(6,8,13,0.86)_160px,#06080d_203px)]" />
        <div className="relative mr-[12px] h-[137px]" style={back}>
          {lol.legendaryMasteryScore && (
            <div className="absolute left-[9px] top-[11px] flex h-[18px] items-center font-display text-[14px] font-bold tracking-[0.03em] text-gold-1" title={t("Mastery Score")}>
              <span
                aria-hidden
                className="mr-[4px] h-[20px] w-[20px] bg-gold-1"
                style={{ mask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat`, WebkitMask: `url(${SHARED}/generic-mastery-icon.svg) center / contain no-repeat` }}
              />
              {lol.legendaryMasteryScore}
            </div>
          )}
        </div>
        <div className="relative mr-[12px] mt-[-35px] flex min-h-[100px] items-start" style={back}>
          <div className="relative ml-[40px] mr-[30px] h-[100px] w-[79px] shrink-0">
            {/* The crest, centred on the client's spot: division plate on top, challenge crystal at the bottom. */}
            <div className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2" style={{ top: crestType === 2 && ranked ? 37 : 42 }}>
              <SummonerIcon
                id={p.icon}
                size={61}
                tier={crestType === 2 && ranked ? tier : undefined}
                division={apex ? undefined : division}
                crystal={crystal}
                prestige={levelFrame ? prestige : undefined}
              />
            </div>
          </div>
          <div className="ml-[10px] mr-[37px] mt-[5px] min-w-0 flex-1">
            <div className="truncate font-display text-[18px] font-bold leading-[20px] tracking-[0.025em] text-gold-1">{p.gameName}</div>
            <div className="font-bold leading-[16px] text-grey-2">#{p.gameTag}</div>
            {title && <div className="truncate italic leading-[16px]">{title}</div>}
            <div className="mt-[5px] border-t border-grey-3 pt-[5px]">
              <div className="mb-[2px] flex h-[20px] items-center">
                <span className="mr-[4px] flex h-[20px] w-[20px] items-center justify-center">
                  <img src={rankMiniCrestUrl(ranked ? tier! : "unranked")} alt="" className="h-[20px] w-[20px] object-contain" />
                </span>
                {/* As the client: "Unranked (Solo/Duo)". */}
                <span className="truncate">{ranked ? `${formatRank(tier!, division ?? "")} (${t(QUEUE_LABEL[rankQueue ?? ""] ?? "Ranked")})` : `${t("Unranked")} (${t("Solo/Duo")})`}</span>
              </div>
              {crystal && crystal !== "NONE" && (
                <div className="mb-[2px] flex h-[20px] items-center">
                  <span className="mr-[4px] flex h-[20px] w-[20px] items-center justify-center">
                    <img src={challengeArtUrl(`challenge-mini-crystal/${crystal.toLowerCase()}.svg`)} alt="" className="h-[20px] w-[20px] object-contain" />
                  </span>
                  {/* The client writes the points without grouping: "Platinum (11955 points)". */}
                  <span className="truncate">{t("{level} ({points} points)", { level: tierName(crystal), points: String(Number(points ?? 0)) })}</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="relative mr-[12px] mt-[5px] min-h-[24px] border-t border-grey-4 leading-[20px]" style={back}>
          <div className={`px-[16px] pt-[2px] ${party?.open ? "text-[#00a741]" : presence === "offline" || presence === "mobile" ? "" : `presence-${presence}`}`}>
            <div className="flex items-center">
              {party?.open ? (
                <img src={`${SOCIAL_ART}/status_open_party.png`} alt="" className="mb-[1px] ml-[1px] mr-[5px] h-[16px] w-[16px] shrink-0" />
              ) : (
                <Dot presence={presence} />
              )}
              <span className="min-w-0 flex-1 truncate">{activity.text}</span>
              {elapsed && <span className="shrink-0 tabular-nums">{elapsed}</span>}
              {party?.open && <span className="mr-[4px] shrink-0">{t("Open party")}</span>}
            </div>
            {/* Everyone in the lobby, on as many lines as it takes; a name isn't split (the client cuts them to one line). */}
            {memberNames.length > 0 && (
              <div className="pb-[3px] leading-[17px]">
                {memberNames.map((name, i) => (
                  <span key={i}>
                    <span className="inline-block max-w-full truncate align-bottom">
                      {name}
                      {i < memberNames.length - 1 && ","}
                    </span>{" "}
                  </span>
                ))}
              </div>
            )}
          </div>
          {/* The status message under the activity, when the activity line doesn't already show it. */}
          {message && activity.text !== message && (
            <div className="flex items-center px-[16px] pb-[2px]">
              <img src={`${SOCIAL_ART}/bullhorn.png`} alt="" className="h-[16px] w-[16px] shrink-0" />
              <span className="ml-[8px] min-w-0 break-words">“{message}”</span>
            </div>
          )}
          {d.friend && (
            <div className="flex items-center px-[16px] pb-[2px] text-grey-2">
              <Users size={14} className="mx-[1px] shrink-0" />
              <span className="ml-[8px] min-w-0 truncate">
                {t("Friends since {date}", { date: new Date(d.friend.since).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) })} · {d.friend.gifts ? t("can get gifts") : t("can't get gifts yet")}
              </span>
            </div>
          )}
          {p.note?.trim() && (
            <div className="flex bg-grey-4 px-[16px] py-[3px] leading-[16px] text-grey-2" title={t("Note")}>
              <img src={`${SOCIAL_ART}/note.png`} alt="" className="h-[16px] w-[16px] shrink-0" />
              <span className="ml-[8px] min-w-0 break-words">{p.note.trim()}</span>
            </div>
          )}
        </div>
      </div>
      {height > 0 && <Frame height={height} f={f} />}
    </div>
  );
}
