// Match-history analytics: shared MatchDetail cache, Riot SGP Match History
// (100 games/page, full season across all modes including ARAM: Mayhem & Arena)
// with LCU fallback, frequent teammates tally, and season encounter matching.
import { invoke } from "@tauri-apps/api/core";
import { registerExternalMatchMeta } from "./externalProfile";
import { isBot, isCustomMatch } from "./countedGames";
import { errorMessage } from "./format";
import { normalizeLane } from "./laneMeta";
import { lcu } from "./lcu";
import { regionOf } from "./riotIdSuggest";
import { recordSeenPlayers } from "./seenPlayers";
import type { HistoryRow } from "./liveHistory";
import type { MatchDetail, MatchGame, MatchHistory } from "./types";

const detailCache = new Map<number, MatchDetail>();

function hasPopulatedScoreboard(detail: MatchDetail): boolean {
  let populated = 0;
  for (const p of detail.participants) {
    const s = p.stats;
    if (s.kills + s.deaths + s.assists + s.goldEarned + s.totalDamageDealtToChampions > 0 || s.champLevel > 0) {
      populated++;
      if (populated >= 2) return true;
    }
  }
  return false;
}

/** Cached fetch of a full 10-player match detail (SGP/OP.GG full scoreboard first, then LCU). */
export async function getMatchDetail(gameId: number): Promise<MatchDetail | null> {
  const hit = detailCache.get(gameId);
  if (hit && hasPopulatedScoreboard(hit)) return hit;
  try {
    const d = await lcu.get<MatchDetail>(`/lol-match-history/v1/games/${gameId}`);
    if (d?.participants?.length) {
      primeMatchDetailCache(d);
      return detailCache.get(gameId) ?? d;
    }
  } catch {
    /* game unavailable */
  }
  return hit ?? null;
}

/** Saved details (from this computer) into the shared cache, where nothing newer is there yet. */
export function seedMatchDetails(list: MatchDetail[]): void {
  for (const d of list) if (d?.gameId && d.participants?.length && !detailCache.has(d.gameId)) detailCache.set(d.gameId, d);
}

/** Read a cached 10-player detail synchronously (used when SGP already populated it). */
export function getCachedMatchDetail(gameId: number): MatchDetail | null {
  return detailCache.get(gameId) ?? null;
}

function detailRichness(detail: MatchDetail): number {
  let score = 0;
  let populated = 0;
  for (const p of detail.participants) {
    const s = p.stats;
    if (s.kills + s.deaths + s.assists + s.goldEarned + s.totalDamageDealtToChampions > 0 || s.champLevel > 0) {
      populated++;
    }
    if (s.gameEndedInSurrender !== undefined) score += 20;
    if (s.augments?.length) score += 10;
    if ((s.turretTakedowns ?? 0) > 0 || (s.damageDealtToTurrets ?? 0) > 0) score += 2;
  }
  return score + populated * 10;
}

/** Populate the shared MatchDetail cache from an external source (OP.GG / U.GG) and record seen players without clobbering richer SGP details. */
export function primeMatchDetailCache(detail: MatchDetail): void {
  if (detail.gameId && detail.participants.length) {
    const existing = detailCache.get(detail.gameId);
    if (!existing || detailRichness(detail) >= detailRichness(existing)) {
      detailCache.set(detail.gameId, detail);
    }
    const region = regionOf(detail.platformId);
    const seen = detail.participantIdentities
      .filter((id) => id.player.gameName && id.player.tagLine)
      .map((id) => ({
        id: `${id.player.gameName}#${id.player.tagLine}`,
        puuid: id.player.puuid,
        region,
        profileIconId: id.player.profileIcon || undefined,
        ...(detail.gameCreation ? { at: detail.gameCreation } : {}),
      }));
    if (seen.length) recordSeenPlayers(seen);
  }
}

export interface FrequentTeammate {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIcon: number;
  championId: number;
  games: number;
  wins: number;
  lastPlayed: number;
}

/** Tally players who appeared on the same team as `focusPuuid` across `details`. */
export function computeFrequentTeammates(details: MatchDetail[], focusPuuid: string): FrequentTeammate[] {
  // Unify ext:name#tag fallback PUUIDs (U.GG) with real Riot PUUIDs seen in other matches (OP.GG/SGP).
  const nameToRealPuuid = new Map<string, string>();
  let focusNameKey = "";
  for (const d of details) {
    for (const id of d.participantIdentities) {
      const p = id.player;
      if (!p.gameName) continue;
      const key = `${p.gameName.trim().toLowerCase()}#${(p.tagLine || "").trim().toLowerCase()}`;
      if (p.puuid === focusPuuid) {
        focusNameKey = key;
      } else if (p.puuid && !p.puuid.startsWith("ext:")) {
        nameToRealPuuid.set(key, p.puuid);
      }
    }
  }

  const map = new Map<string, FrequentTeammate>();
  for (const d of details) {
    if (isCustomMatch(d)) continue;
    const myId = d.participantIdentities.find((x) => x.player.puuid === focusPuuid)?.participantId;
    if (!myId) continue;
    const myPart = d.participants.find((p) => p.participantId === myId);
    if (!myPart) continue;
    const win = !!myPart.stats.win;
    for (const id of d.participantIdentities) {
      const rawPuuid = id.player.puuid;
      if (!rawPuuid || rawPuuid === focusPuuid || isBot(id.player)) continue;
      const part = d.participants.find((p) => p.participantId === id.participantId);
      if (!part || part.teamId !== myPart.teamId) continue;
      const name = id.player.gameName || "";
      const tag = id.player.tagLine || "";
      const nameKey = `${name.trim().toLowerCase()}#${tag.trim().toLowerCase()}`;
      if (focusNameKey && nameKey === focusNameKey) continue;

      const puuid = !rawPuuid.startsWith("ext:") ? rawPuuid : (nameToRealPuuid.get(nameKey) ?? rawPuuid);
      if (puuid === focusPuuid) continue;

      const cur = map.get(puuid);
      if (cur) {
        cur.games++;
        if (win) cur.wins++;
        if (d.gameCreation > cur.lastPlayed) {
          cur.lastPlayed = d.gameCreation;
          if (name) cur.gameName = name;
          if (tag) cur.tagLine = tag;
          if (id.player.profileIcon) cur.profileIcon = id.player.profileIcon;
          if (part.championId) cur.championId = part.championId;
        }
      } else if (name) {
        map.set(puuid, {
          puuid,
          gameName: name,
          tagLine: tag,
          profileIcon: id.player.profileIcon ?? 0,
          championId: part.championId ?? 0,
          games: 1,
          wins: win ? 1 : 0,
          lastPlayed: d.gameCreation,
        });
      }
    }
  }
  return [...map.values()]
    .filter((x) => x.games >= 2)
    .sort((a, b) => b.games - a.games || b.lastPlayed - a.lastPlayed);
}

interface SgpPerkStyle {
  style?: number;
  selections?: { perk?: number }[];
}

interface SgpStatPerks {
  offense?: number;
  defense?: number;
  flex?: number;
}

export interface SgpPlayerRunes {
  championId: number;
  primaryStyle: number;
  subStyle: number;
  runes: number[];
  statShards: number[];
  augments?: number[];
}

const sgpRunesCache = new Map<string, SgpPlayerRunes>();
const sgpGamesWithRunes = new Set<number>();

/** True if Riot SGP cached full rune & stat-shard data for this match. */
export function hasSgpRunes(gameId: number): boolean {
  return sgpGamesWithRunes.has(gameId);
}

/** Look up cached Riot SGP runes & stat shards for a participant by participantId or PUUID. */
export function getSgpPlayerRunes(
  gameId: number,
  participantId?: number,
  puuid?: string,
): SgpPlayerRunes | null {
  if (participantId !== undefined) {
    const byPid = sgpRunesCache.get(`${gameId}:${participantId}`);
    if (byPid) return byPid;
  }
  if (puuid) {
    const byPuuid = sgpRunesCache.get(`${gameId}:${puuid}`);
    if (byPuuid) return byPuuid;
  }
  return null;
}

interface SgpParticipant {
  participantId?: number;
  puuid?: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  summonerName?: string;
  profileIcon?: number;
  teamId?: number;
  championId?: number;
  spell1Id?: number;
  spell2Id?: number;
  win?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  totalMinionsKilled?: number;
  neutralMinionsKilled?: number;
  goldEarned?: number;
  totalDamageDealtToChampions?: number;
  visionScore?: number;
  champLevel?: number;
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  item6?: number;
  perks?: {
    statPerks?: SgpStatPerks;
    styles?: SgpPerkStyle[];
  };
  teamPosition?: string;
  individualPosition?: string;
  damageDealtToTurrets?: number;
  turretTakedowns?: number;
  firstBloodKill?: boolean;
  doubleKills?: number;
  tripleKills?: number;
  quadraKills?: number;
  pentaKills?: number;
  gameEndedInSurrender?: boolean;
  playerAugment1?: number;
  playerAugment2?: number;
  playerAugment3?: number;
  playerAugment4?: number;
  playerAugment5?: number;
  playerAugment6?: number;
}

interface SgpGameEntry {
  json?: {
    gameId?: number;
    gameCreation?: number;
    gameDuration?: number;
    gameMode?: string;
    gameType?: string;
    gameVersion?: string;
    queueId?: number;
    mapId?: number;
    platformId?: string;
    participants?: SgpParticipant[];
  };
}

function parseSgpEntry(entry: SgpGameEntry, focusPuuid: string): { game: MatchGame; detail: MatchDetail } | null {
  const j = entry.json;
  if (!j?.gameId || !Array.isArray(j.participants) || !j.participants.length) return null;
  const gameId = j.gameId;
  const participants = j.participants.map((p, idx) => {
    const pid = p.participantId ?? idx + 1;
    const primary = p.perks?.styles?.[0];
    const sub = p.perks?.styles?.[1];
    const runes = [...(primary?.selections ?? []), ...(sub?.selections ?? [])]
      .map((s) => s?.perk ?? 0)
      .filter((id) => id > 0);
    const sp = p.perks?.statPerks;
    const statShards = [sp?.offense ?? 0, sp?.flex ?? 0, sp?.defense ?? 0].filter((id) => id > 0);
    const primaryStyle = primary?.style ?? 0;
    const subStyle = sub?.style ?? 0;
    const augments = [
      p.playerAugment1,
      p.playerAugment2,
      p.playerAugment3,
      p.playerAugment4,
      p.playerAugment5,
      p.playerAugment6,
    ].filter((id): id is number => typeof id === "number" && id > 0);
    if (primaryStyle || runes.length || statShards.length || augments.length) {
      const runeEntry: SgpPlayerRunes = {
        championId: p.championId ?? 0,
        primaryStyle,
        subStyle,
        runes,
        statShards,
        ...(augments.length > 0 ? { augments } : {}),
      };
      sgpRunesCache.set(`${gameId}:${pid}`, runeEntry);
      if (p.puuid) sgpRunesCache.set(`${gameId}:${p.puuid}`, runeEntry);
      sgpGamesWithRunes.add(gameId);
    }
    return {
      participantId: pid,
      teamId: p.teamId ?? 100,
      championId: p.championId ?? 0,
      spell1Id: p.spell1Id ?? 0,
      spell2Id: p.spell2Id ?? 0,
      stats: {
        win: !!p.win,
        kills: p.kills ?? 0,
        deaths: p.deaths ?? 0,
        assists: p.assists ?? 0,
        totalMinionsKilled: p.totalMinionsKilled ?? 0,
        neutralMinionsKilled: p.neutralMinionsKilled ?? 0,
        goldEarned: p.goldEarned ?? 0,
        totalDamageDealtToChampions: p.totalDamageDealtToChampions ?? 0,
        visionScore: p.visionScore ?? 0,
        champLevel: p.champLevel ?? 1,
        item0: p.item0 ?? 0,
        item1: p.item1 ?? 0,
        item2: p.item2 ?? 0,
        item3: p.item3 ?? 0,
        item4: p.item4 ?? 0,
        item5: p.item5 ?? 0,
        item6: p.item6 ?? 0,
        perk0: primary?.selections?.[0]?.perk ?? 0,
        perkPrimaryStyle: primary?.style ?? 0,
        perkSubStyle: sub?.style ?? 0,
        teamId: p.teamId ?? 100,
        teamPosition: p.teamPosition || p.individualPosition || "",
        damageDealtToTurrets: p.damageDealtToTurrets ?? 0,
        turretTakedowns: p.turretTakedowns ?? 0,
        firstBloodKill: !!p.firstBloodKill,
        doubleKills: p.doubleKills ?? 0,
        tripleKills: p.tripleKills ?? 0,
        quadraKills: p.quadraKills ?? 0,
        pentaKills: p.pentaKills ?? 0,
        gameEndedInSurrender: !!p.gameEndedInSurrender,
        ...(augments.length > 0 ? { augments } : {}),
      },
    };
  });
  const participantIdentities = j.participants.map((p, idx) => ({
    participantId: p.participantId ?? idx + 1,
    player: {
      puuid: p.puuid ?? "",
      gameName: p.riotIdGameName || p.summonerName || "",
      tagLine: p.riotIdTagline || "",
      profileIcon: p.profileIcon ?? 0,
      platformId: j.platformId ?? "",
    },
  }));
  const detail: MatchDetail = {
    gameId: j.gameId,
    gameCreation: j.gameCreation ?? 0,
    gameDuration: j.gameDuration ?? 0,
    queueId: j.queueId ?? 0,
    gameType: j.gameType,
    gameMode: j.gameMode ?? "",
    platformId: j.platformId ?? "",
    participants,
    participantIdentities,
  };
  const mineIdx = j.participants.findIndex((p) => p.puuid === focusPuuid);
  const focusPart = j.participants[mineIdx >= 0 ? mineIdx : 0];
  if (j.platformId) {
    registerExternalMatchMeta(
      j.gameId,
      j.platformId,
      j.gameVersion,
      focusPart?.riotIdGameName || focusPart?.summonerName,
      focusPart?.riotIdTagline,
    );
  }
  const mine = participants[mineIdx >= 0 ? mineIdx : 0]!;
  const game: MatchGame = {
    gameId: detail.gameId,
    gameCreation: detail.gameCreation,
    gameDuration: detail.gameDuration,
    gameMode: detail.gameMode,
    gameType: j.gameType,
    queueId: detail.queueId,
    mapId: j.mapId ?? 0,
    platformId: detail.platformId,
    ...(j.gameVersion ? { gameVersion: j.gameVersion } : {}),
    participants: [{ championId: mine.championId, spell1Id: mine.spell1Id, spell2Id: mine.spell2Id, stats: mine.stats }],
  };
  return { game, detail };
}

export type MatchSource = "sgp" | "external" | "lcu";

const sgpInFlight = new Map<string, Promise<{ games?: SgpGameEntry[] } | null>>();
/** One raw page of a history. The season, the names scan and the match list start together: the same page is asked for once. */
function sgpHistory(puuid: string, startIndex: number, count: number): Promise<{ games?: SgpGameEntry[] } | null> {
  const key = `${puuid}:${startIndex}:${count}`;
  const running = sgpInFlight.get(key);
  if (running) return running;
  const page = invoke<{ games?: SgpGameEntry[] } | null>("sgp_match_history", { puuid, startIndex, count }).finally(() => sgpInFlight.delete(key));
  sgpInFlight.set(key, page);
  return page;
}

/**
 * Fetch one page of matches via Riot's regional SGP Match History service
 * (1..100 games per page) and populate `detailCache` with full 10-player data.
 */
export async function fetchSgpPage(puuid: string, startIndex: number, count: number): Promise<{ games: MatchGame[]; rawCount: number }> {
  const payload = await sgpHistory(puuid, startIndex, Math.max(1, Math.min(100, count)));
  const batch = payload?.games ?? [];
  const games: MatchGame[] = [];
  for (const raw of batch) {
    const parsed = parseSgpEntry(raw, puuid);
    if (!parsed) continue;
    detailCache.set(parsed.detail.gameId, parsed.detail);
    games.push(parsed.game);
  }
  return { games, rawCount: batch.length };
}

/**
 * One page of a history with only what a player's own numbers need (lib/liveHistory): ten players'
 * seasons as whole scoreboards would fill the memory. `raw`: how many games the service gave.
 */
export async function fetchSgpRows(puuid: string, startIndex: number, count: number): Promise<{ rows: HistoryRow[]; raw: number }> {
  const games = (await sgpHistory(puuid, startIndex, count))?.games ?? [];
  const rows = games.flatMap((g): HistoryRow[] => {
    const me = g.json?.participants?.find((p) => p.puuid === puuid);
    if (!g.json?.gameId || !me) return [];
    const { gameId, gameCreation = 0, gameDuration = 0, queueId = 0 } = g.json;
    const lane = normalizeLane(me.teamPosition);
    return [{ ...(lane ? { lane } : {}), id: gameId, at: gameCreation, queueId, championId: me.championId ?? 0, seconds: gameDuration, win: !!me.win, kills: me.kills ?? 0, deaths: me.deaths ?? 0, assists: me.assists ?? 0 }];
  });
  return { rows, raw: games.length };
}

export interface SeasonScanResult {
  games: MatchGame[];
  source: MatchSource;
  sgpError?: string;
  /** The pages went back to `sinceMs`, or to the end of the history: nothing is missing. */
  whole: boolean;
}

/**
 * Paginate a player's full-season match history across all modes back to `sinceMs`
 * (up to `maxGames`, default 2000). Uses Riot's SGP Match History (100 games/page,
 * pre-filling full 10-player scoreboards), falling back to LCU if unavailable.
 */
export async function fetchSeasonGamesDetailed(
  puuid: string,
  sinceMs: number,
  maxGames = 5000,
  onProgress?: (scanned: number) => void,
): Promise<SeasonScanResult> {
  const out: MatchGame[] = [];
  const seen = new Set<number>();

  // 1. Riot SGP Match History (100 games/page, all modes including ARAM: Mayhem & Arena).
  let sgpWorked = false;
  let sgpError: string | undefined;
  let whole = false;
  const sgpPage = 100;
  for (let start = 0; start < maxGames; ) {
    let page: { games: MatchGame[]; rawCount: number };
    try {
      page = await fetchSgpPage(puuid, start, Math.min(sgpPage, maxGames - start));
    } catch (err) {
      sgpError = errorMessage(err);
      break;
    }
    if (page.rawCount === 0) {
      if (start > 0) sgpWorked = whole = true;
      break;
    }
    sgpWorked = true;
    start += Math.max(1, page.rawCount);
    let reachedCutoff = false;
    let added = 0;
    for (const g of page.games) {
      if (sinceMs > 0 && g.gameCreation > 0 && g.gameCreation < sinceMs) {
        reachedCutoff = true;
        continue;
      }
      if (!seen.has(g.gameId)) {
        seen.add(g.gameId);
        out.push(g);
        added++;
      }
    }
    onProgress?.(out.length);
    if (reachedCutoff || added === 0) {
      whole = true;
      break;
    }
  }
  if (sgpWorked) return { games: out, source: "sgp", whole };

  // 2. Fallback to LCU match-history proxy.
  const step = 20;
  for (let beg = 0; beg < maxGames; beg += step) {
    let res: MatchHistory;
    try {
      res = await lcu.get<MatchHistory>(`/lol-match-history/v1/products/lol/${puuid}/matches?begIndex=${beg}&endIndex=${beg + step - 1}`);
    } catch {
      break;
    }
    const batch = res?.games?.games ?? [];
    if (!batch.length) break;
    let reachedCutoff = false;
    let added = 0;
    for (const g of batch) {
      if (g.gameCreation < sinceMs) {
        reachedCutoff = true;
        continue;
      }
      if (!seen.has(g.gameId)) {
        seen.add(g.gameId);
        out.push(g);
        added++;
      }
    }
    onProgress?.(out.length);
    // The client's own list just stops after a while: only a game from before is proof.
    if (reachedCutoff) whole = true;
    if (reachedCutoff || added === 0) break;
  }
  return { games: out, source: "lcu", sgpError, whole };
}

/** Backwards-compatible helper returning only the matched games array. */
export async function fetchSeasonGames(
  puuid: string,
  sinceMs: number,
  maxGames = 5000,
  onProgress?: (scanned: number) => void,
): Promise<MatchGame[]> {
  const r = await fetchSeasonGamesDetailed(puuid, sinceMs, maxGames, onProgress);
  return r.games;
}

export interface EncounterMatch {
  gameId: number;
  gameCreation: number;
  queueId: number;
  gameMode: string;
  sameTeam: boolean;
  playerA: { championId: number; kills: number; deaths: number; assists: number; win: boolean };
  playerB: { championId: number; kills: number; deaths: number; assists: number; win: boolean };
}

/** Extract encounter info from a MatchDetail if both puuids played in it. */
export function extractEncounter(d: MatchDetail, puuidA: string, puuidB: string): EncounterMatch | null {
  const idA = d.participantIdentities.find((x) => x.player.puuid === puuidA)?.participantId;
  const idB = d.participantIdentities.find((x) => x.player.puuid === puuidB)?.participantId;
  if (!idA || !idB) return null;
  const pA = d.participants.find((p) => p.participantId === idA);
  const pB = d.participants.find((p) => p.participantId === idB);
  if (!pA || !pB) return null;
  return {
    gameId: d.gameId,
    gameCreation: d.gameCreation,
    queueId: d.queueId,
    gameMode: d.gameMode,
    sameTeam: pA.teamId === pB.teamId,
    playerA: { championId: pA.championId, kills: pA.stats.kills, deaths: pA.stats.deaths, assists: pA.stats.assists, win: !!pA.stats.win },
    playerB: { championId: pB.championId, kills: pB.stats.kills, deaths: pB.stats.deaths, assists: pB.stats.assists, win: !!pB.stats.win },
  };
}

/** Where a past name was seen. Rendered as "Client" / "OP.GG" / "U.GG" (never "SGP"). */
export type PastNameSource = "client" | "opgg" | "ugg";

export interface PastNameRecord {
  name: string;
  firstSeen?: number;
  lastSeen?: number;
  games: number;
  sources?: PastNameSource[];
  /** A bare legacy Summoner Name proven by the account's age (no dated match needed). */
  legacy?: boolean;
}

/** How far back one source's match history was scanned for past names. */
export interface PastNameCoverage {
  source: PastNameSource;
  scannedGames: number;
  /** Creation time of the oldest match reached. */
  oldestTs?: number;
  /** True when the source's oldest available match was reached (not cut by a limit). */
  reachedEnd: boolean;
  /** Creation time of the newest match read. */
  newestTs?: number;
  /** Read to its end or to the scan's limit, with no page missing: a later scan only needs newer matches. */
  complete?: boolean;
}

export interface PastNameScanResult {
  scannedGames: number;
  names: PastNameRecord[];
  coverage: PastNameCoverage[];
  /** Every name seen, the one in use now too: what a later scan goes on from. */
  seen?: PastNameRecord[];
}

/** Union two source lists, keeping a stable client → OP.GG → U.GG order. */
export function mergePastNameSources(a?: PastNameSource[], b?: PastNameSource[]): PastNameSource[] | undefined {
  const set = new Set([...(a ?? []), ...(b ?? [])]);
  if (!set.size) return undefined;
  return (["client", "opgg", "ugg"] as const).filter((s) => set.has(s));
}

const PAST_NAMES_TTL_MS = 10 * 60_000;
const sgpPastNamesCache = new Map<string, { result: PastNameScanResult; fetchedAt: number }>();

/**
 * Riot IDs replaced Summoner Names on 20 Nov 2023. A bare name (no `#TAG`) is a real legacy
 * Summoner Name only in a match played before that; afterwards the summoner-name field holds
 * an internal name the player never chose (often their sign-in username) and is ignored.
 */
export const RIOT_ID_ERA_START = Date.UTC(2023, 10, 20);

/** True when a bare summoner name seen at `ts` was the player's real legacy Summoner Name. */
export function isLegacyNameTime(ts: number | undefined): boolean {
  return !!ts && ts > 0 && ts < RIOT_ID_ERA_START;
}

/**
 * Whether a record is backed by evidence: a dated match in which the player was identified,
 * a source that reported it, or a legacy-name proof. Bare names also need to come from
 * before Riot IDs (or carry the legacy proof).
 */
export function isEvidencedPastName(rec: PastNameRecord): boolean {
  const dated = !!(rec.firstSeen || rec.lastSeen);
  if (!rec.name.includes("#")) return !!rec.legacy || isLegacyNameTime(rec.firstSeen);
  return dated || !!rec.sources?.length;
}

/**
 * Deduplicate and sort discovered past names chronologically newest-first, removing
 * bare summoner names that match the gameName part of an already-recorded `Name#TAG`, and
 * every record without evidence (see `isEvidencedPastName`).
 */
export function normalizePastNameRecords(
  rawMap: Map<string, PastNameRecord>,
  currentGameName: string,
  currentTagLine: string,
): PastNameRecord[] {
  const curNameLow = currentGameName.trim().toLowerCase();
  const curTagLow = currentTagLine.trim().toLowerCase();
  const curFullLow = curTagLow ? `${curNameLow}#${curTagLow}` : curNameLow;

  const taggedBases = new Set<string>();
  taggedBases.add(curNameLow);
  for (const rec of rawMap.values()) {
    const hash = rec.name.lastIndexOf("#");
    if (hash > 0) taggedBases.add(rec.name.slice(0, hash).trim().toLowerCase());
  }

  const out: PastNameRecord[] = [];
  for (const rec of rawMap.values()) {
    const low = rec.name.trim().toLowerCase();
    if (!low || low === curNameLow || low === curFullLow) continue;
    // Drop redundant bare legacy name when a tagged Riot ID already covers that base name.
    if (!low.includes("#") && taggedBases.has(low)) continue;
    if (!isEvidencedPastName(rec)) continue;
    out.push(rec);
  }

  return out.sort((a, b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0) || b.games - a.games);
}

const SGP_PAGE = 100;
/** The same small page the season asks for first, so the two share one answer. */
const SGP_FIRST_PAGE = 20;
const SGP_PAGES_IN_FLIGHT = 3;

/**
 * Every Riot ID (`Name#TAG`) and legacy Summoner Name recorded on `puuid` across the client's
 * whole match history (Riot keeps about two years).
 *
 * The history is read page by page (100 matches each, a few pages in flight) until it ends,
 * so every name is found, even one used for a handful of matches, with its exact first and
 * last match dates and match count. The player is identified by PUUID in each match.
 */
export async function scanSgpPastNames(params: {
  puuid: string;
  currentGameName: string;
  currentTagLine: string;
  maxGames?: number;
  onProgress?: (info: PastNameScanResult) => void;
  signal?: AbortSignal;
  /** An earlier scan of this player: only the matches played since are read. */
  known?: PastNameScanResult;
}): Promise<PastNameScanResult> {
  const { puuid, currentGameName, currentTagLine, maxGames = 20000, onProgress, signal, known } = params;
  const empty: PastNameScanResult = { scannedGames: 0, names: [], coverage: [] };
  if (!puuid || puuid.startsWith("ext:")) return empty;

  const cached = sgpPastNamesCache.get(puuid);
  if (cached && Date.now() - cached.fetchedAt < PAST_NAMES_TTL_MS) return cached.result;

  const before = known?.seen ? known.coverage.find((c) => c.source === "client" && c.complete && c.newestTs) : undefined;
  const acc = new Map<string, PastNameRecord>(before ? known!.seen!.map((r) => [r.name.toLowerCase(), { ...r }]) : []);
  const add = (name: string, ts: number) => {
    const clean = name.trim();
    if (!clean) return;
    const k = clean.toLowerCase();
    const prev = acc.get(k);
    const t = ts > 0 ? ts : undefined;
    if (!prev) {
      acc.set(k, { name: clean, games: 1, firstSeen: t, lastSeen: t, sources: ["client"] });
      return;
    }
    prev.games += 1;
    if (t) {
      prev.firstSeen = prev.firstSeen ? Math.min(prev.firstSeen, t) : t;
      if (!prev.lastSeen || t >= prev.lastSeen) {
        prev.lastSeen = t;
        prev.name = clean;
      }
    }
  };

  let scanned = before?.scannedGames ?? 0;
  let oldestTs = before?.oldestTs ?? 0;
  let newestTs = before?.newestTs ?? 0;
  let reachedEnd = false;
  let complete = false;
  const buildResult = (): PastNameScanResult => ({
    scannedGames: scanned,
    names: normalizePastNameRecords(acc, currentGameName, currentTagLine),
    coverage: [
      {
        source: "client",
        scannedGames: scanned,
        ...(oldestTs ? { oldestTs } : {}),
        ...(newestTs ? { newestTs } : {}),
        reachedEnd,
        complete,
      },
    ],
    seen: [...acc.values()],
  });

  const fetchPage = (startIndex: number, count: number): Promise<SgpGameEntry[] | null> =>
    sgpHistory(puuid, startIndex, count).then(
      (p) => p?.games ?? [],
      () => null,
    );

  let start = 0;
  let failed = false;
  while (!reachedEnd && !failed && start < maxGames) {
    if (signal?.aborted) return empty;
    // A few new matches at most since the last scan: one small page first.
    const small = !!before && start === 0;
    const size = small ? SGP_FIRST_PAGE : SGP_PAGE;
    const starts: number[] = [];
    for (let i = 0; i < (small ? 1 : SGP_PAGES_IN_FLIGHT) && start + i * size < maxGames; i++) starts.push(start + i * size);
    const pages = await Promise.all(starts.map((at) => fetchPage(at, size)));
    if (signal?.aborted) return empty;
    for (const games of pages) {
      if (games === null) {
        failed = true;
        break;
      }
      for (const entry of games) {
        const j = entry.json;
        if (!j) continue;
        const ts = j.gameCreation ?? 0;
        if (before && ts > 0 && ts <= before.newestTs!) {
          // From here on it is all known.
          reachedEnd = true;
          break;
        }
        scanned += 1;
        if (ts > newestTs) newestTs = ts;
        if (ts > 0 && (!oldestTs || ts < oldestTs)) oldestTs = ts;
        const me = j.participants?.find((p) => p.puuid === puuid);
        if (!me) continue;
        const rName = me.riotIdGameName?.trim() || "";
        const rTag = me.riotIdTagline?.trim() || "";
        if (rName) add(rTag ? `${rName}#${rTag}` : rName, ts);
        const sName = me.summonerName?.trim() || "";
        if (sName && sName.toLowerCase() !== rName.toLowerCase() && isLegacyNameTime(ts)) add(sName, ts);
      }
      if (reachedEnd) break;
      if (games.length < size) {
        reachedEnd = true;
        break;
      }
    }
    start += starts.length * size;
    onProgress?.(buildResult());
  }

  complete = !failed;
  // What the earlier scan reached still holds.
  if (before && !failed) reachedEnd = before.reachedEnd;
  const result = buildResult();
  if (!failed) sgpPastNamesCache.set(puuid, { result, fetchedAt: Date.now() });
  return result;
}
