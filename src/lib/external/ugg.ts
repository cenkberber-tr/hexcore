// U.GG's answers: profiles, match lists, single matches and builds.
import { invoke } from "@tauri-apps/api/core";
import { getCachedMatchDetail, getSgpPlayerRunes, primeMatchDetailCache } from "@/lib/matchAnalytics";
import type { MatchDetail, MatchGame, RankedQueue } from "@/lib/types";
import type { UggMatchesResponse } from "@/lib/externalProfile";
import { canonicalPlatform, externalPuuid, platformToOpggRegion, platformToUggRegion } from "@/lib/external/regions";
import type { ExternalProfile, PreviousSeasonBadge } from "@/lib/external/types";
import { CANONICAL_SEASON_BY_LABEL, deduplicatePreviousSeasons, normalizeSeasonLabel, uggSeasonLabel } from "@/lib/external/seasons";
import { normalizeDivision, normalizeTierName } from "@/lib/external/opggPage";

interface UggRankScore {
  queueType?: string;
  tier?: string;
  rank?: string;
  lp?: number;
  wins?: number;
  losses?: number;
}
interface UggProfilePayload {
  profileInit?: {
    playerInfo?: {
      iconId?: number;
      summonerLevel?: number;
      riotUserName?: string;
      riotTagLine?: string;
      regionId?: string;
    };
  };
  getHistoricRanks?: {
    season?: number;
    queueId?: number;
    tier?: string;
    rank?: string;
    lp?: number;
  }[];
  ranksCurrent?: { rankScores?: UggRankScore[] };
}
function mapUggRank(rs: UggRankScore | undefined): RankedQueue | undefined {
  if (!rs) return undefined;
  const tier = normalizeTierName(rs.tier);
  if (!tier) return undefined;
  const qt = String(rs.queueType ?? "").toLowerCase();
  const queueType = qt.includes("flex") ? "RANKED_FLEX_SR" : "RANKED_SOLO_5x5";
  return {
    queueType,
    tier,
    division: normalizeDivision(rs.rank, tier),
    leaguePoints: rs.lp ?? 0,
    wins: rs.wins ?? 0,
    losses: rs.losses ?? 0,
    isProvisional: false,
  };
}
export function normalizeUggProfile(
  raw: unknown,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as UggProfilePayload;
  const info = data.profileInit?.playerInfo;

  const gameName = info?.riotUserName || fallback.gameName;
  const tagLine = info?.riotTagLine || fallback.tagLine;
  const platformId = canonicalPlatform(info?.regionId || fallback.platformId);
  // Only this season's: last season's rank is a badge of its own, never today's rank.
  const scores = data.ranksCurrent?.rankScores ?? [];
  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  for (const rs of scores) {
    const mapped = mapUggRank(rs);
    if (!mapped) continue;
    if (mapped.queueType === "RANKED_SOLO_5x5" && !soloQueue) soloQueue = mapped;
    if (mapped.queueType === "RANKED_FLEX_SR" && !flexQueue) flexQueue = mapped;
  }

  const rawSeasons: PreviousSeasonBadge[] = [];
  const rawFlexSeasons: PreviousSeasonBadge[] = [];
  for (const hr of data.getHistoricRanks ?? []) {
    if (!hr?.season) continue;
    const isSolo = !hr.queueId || hr.queueId === 420;
    const isFlex = hr.queueId === 440;
    if (!isSolo && !isFlex) continue;
    const tier = normalizeTierName(hr.tier);
    if (!tier) continue;
    const label = uggSeasonLabel(hr.season);
    const canonical = CANONICAL_SEASON_BY_LABEL[normalizeSeasonLabel(label)];
    const badge: PreviousSeasonBadge = {
      // OP.GG's ids, so a season both know is one: later ones by the same rule as in opggSeasonLabel.
      seasonId: canonical ? canonical.seasonId : hr.season > 26 ? 33 + (hr.season - 26) * 2 : hr.season,
      label,
      tier,
      division: normalizeDivision(hr.rank, tier),
      lp: hr.lp ?? 0,
    };
    if (isFlex) rawFlexSeasons.push(badge);
    else rawSeasons.push(badge);
  }
  const previousSeasons = deduplicatePreviousSeasons(rawSeasons);
  const flexPreviousSeasons = deduplicatePreviousSeasons(rawFlexSeasons);

  // U.GG returns empty placeholder rankScores objects ({ tier: "", ... }) even when a player doesn't exist.
  if (!info && !soloQueue && !flexQueue && previousSeasons.length === 0 && flexPreviousSeasons.length === 0) return null;

  return {
    source: "ugg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid: externalPuuid(gameName, tagLine),
    profileIconId: info?.iconId ?? 29,
    summonerLevel: info?.summonerLevel ?? 0,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
  };
}
export interface UggMatchSummary {
  matchId: number;
  version?: string;
  matchCreationTime: number;
  matchDuration: number;
  queueType?: string;
  championId: number;
  level?: number;
  role?: number;
  win?: boolean;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  jungleCs?: number;
  gold?: number;
  damage?: number;
  visionScore?: number;
  killParticipation?: number;
  items?: number[];
  summonerSpells?: number[];
  primaryStyle?: number;
  subStyle?: number;
  runes?: number[];
  teamA?: { championId?: number; riotUserName?: string; riotTagLine?: string }[];
  teamB?: { championId?: number; riotUserName?: string; riotTagLine?: string }[];
  /** LP change of this match and the division it promoted the player to (U.GG only). */
  lpInfo?: { lp?: number | null; promotedTo?: { tier?: string; rank?: string } | null } | null;
}
export function mapUggQueue(qt: string | undefined): { queueId: number; gameMode: string; mapId: number } {
  const q = (qt ?? "").toLowerCase();
  if (q.includes("mayhem") || q.includes("kiwi")) return { queueId: 2400, gameMode: "KIWI", mapId: 12 };
  if (q.includes("arena") || q.includes("cherry")) return { queueId: 1700, gameMode: "CHERRY", mapId: 30 };
  if (q.includes("aram")) return { queueId: 450, gameMode: "ARAM", mapId: 12 };
  if (q.includes("urf")) return { queueId: 900, gameMode: "URF", mapId: 11 };
  if (q.includes("solo")) return { queueId: 420, gameMode: "CLASSIC", mapId: 11 };
  if (q.includes("flex")) return { queueId: 440, gameMode: "CLASSIC", mapId: 11 };
  if (q.includes("swift") || q.includes("quick")) return { queueId: 480, gameMode: "SWIFTPLAY", mapId: 11 };
  if (q.includes("blind")) return { queueId: 430, gameMode: "CLASSIC", mapId: 11 };
  return { queueId: 400, gameMode: "CLASSIC", mapId: 11 };
}
const UGG_ROLE_MAP: Record<number, string> = {
  1: "JUNGLE",
  2: "UTILITY",
  3: "BOTTOM",
  4: "TOP",
  5: "MIDDLE",
};
interface UggMatchMeta {
  gameId: number;
  uggMatchId?: number;
  regionId: string;
  version: string;
  queueId: number;
  gameMode: string;
  gameCreation: number;
  gameDuration: number;
  platformId: string;
  focusGameName: string;
  focusTagLine: string;
  focusPuuid: string;
  focusWin: boolean;
}
export interface PlayerBuildDeepDive {
  riotId: string;
  championId: number;
  primaryStyle: number;
  subStyle: number;
  runes: number[];
  statShards: number[];
  skillPath: number[];
  itemPath: { itemId: number; timestamp: number; type: string }[];
  augments?: number[];
}
export const uggMatchMeta = new Map<number, UggMatchMeta>();
const uggDetailInFlight = new Map<number, Promise<MatchDetail | null>>();
const playerBuildCache = new Map<string, PlayerBuildDeepDive>();
const playerBuildInFlight = new Map<string, Promise<PlayerBuildDeepDive | null>>();
const uggSeedCooldown = new Map<string, number>();
const uggSeedInFlight = new Map<string, Promise<void>>();
const UGG_SEED_COOLDOWN_MS = 300_000;
function toUggVersion(gameVersion?: string): string {
  if (!gameVersion) return "";
  const m = /^(\d+)[._](\d+)/.exec(gameVersion.trim());
  return m ? `${m[1]}_${m[2]}` : "";
}
/**
 * Register region + patch version metadata for an SGP/LCU match so `ugg_match_detail`
 * can be queried without first loading U.GG match pages. Never overwrites existing U.GG
 * metadata that already has an exact `uggMatchId`.
 */
export function registerExternalMatchMeta(
  gameId: number,
  platformId: string,
  gameVersion?: string,
  focusGameName?: string,
  focusTagLine?: string,
): void {
  if (!gameId || !platformId) return;
  const existing = uggMatchMeta.get(gameId);
  if (existing?.uggMatchId) return;
  const version = toUggVersion(gameVersion) || existing?.version || "";
  if (!version) return;
  const canonical = canonicalPlatform(platformId);
  uggMatchMeta.set(gameId, {
    gameId,
    regionId: platformToUggRegion(canonical),
    version,
    queueId: existing?.queueId ?? 0,
    gameMode: existing?.gameMode ?? "",
    gameCreation: existing?.gameCreation ?? 0,
    gameDuration: existing?.gameDuration ?? 0,
    platformId: canonical,
    focusGameName: focusGameName || existing?.focusGameName || "",
    focusTagLine: focusTagLine || existing?.focusTagLine || "",
    focusPuuid: existing?.focusPuuid ?? "",
    focusWin: existing?.focusWin ?? false,
  });
}
function upsertUggMetaFromSummary(
  summary: UggMatchSummary,
  focus: { puuid: string; gameName: string; tagLine: string; platformId: string },
): void {
  if (!summary?.matchId || !summary.version) return;
  const { queueId, gameMode } = mapUggQueue(summary.queueType);
  const platformId = canonicalPlatform(focus.platformId);
  uggMatchMeta.set(summary.matchId, {
    gameId: summary.matchId,
    uggMatchId: summary.matchId,
    regionId: platformToUggRegion(platformId),
    version: summary.version,
    queueId,
    gameMode,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    platformId,
    focusGameName: focus.gameName,
    focusTagLine: focus.tagLine,
    focusPuuid: focus.puuid,
    focusWin: !!summary.win,
  });
}
/**
 * Fetch U.GG match summaries page 1 on demand (5-minute cooldown per player) to populate
 * exact U.GG `version` + `uggMatchId` metadata for client-sourced matches.
 */
export async function seedUggMatchMetaForPlayer(
  gameName: string,
  tagLine: string,
  platformId: string,
): Promise<void> {
  const gName = gameName.trim();
  const tLine = tagLine.trim();
  if (!gName || !tLine || !platformId) return;
  const canonical = canonicalPlatform(platformId);
  const key = `${canonical}:${gName.toLowerCase()}#${tLine.toLowerCase()}`;
  const last = uggSeedCooldown.get(key);
  if (last !== undefined && Date.now() - last < UGG_SEED_COOLDOWN_MS) return;

  const inflight = uggSeedInFlight.get(key);
  if (inflight) return inflight;

  const task = invoke<UggMatchesResponse>("ugg_matches", {
    regionId: platformToUggRegion(canonical),
    gameName: gName,
    tagLine: tLine,
    page: 1,
  })
    .then((res) => {
      uggSeedCooldown.set(key, Date.now());
      const focus = { puuid: externalPuuid(gName, tLine), gameName: gName, tagLine: tLine, platformId: canonical };
      for (const m of res?.matchSummaries ?? []) {
        upsertUggMetaFromSummary(m, focus);
      }
    })
    .catch(() => {
      /* best-effort U.GG seeding */
    })
    .finally(() => {
      uggSeedInFlight.delete(key);
    });
  uggSeedInFlight.set(key, task);
  return task;
}
export function hasUggMatchMeta(gameId: number): boolean {
  const m = uggMatchMeta.get(gameId);
  return !!(m && m.version);
}
/** True when a MatchDetail holds per-player stats for >=2 players (not a summary stub). */
export function hasFullDetailStats(detail: MatchDetail | null): boolean {
  if (!detail) return false;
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
interface UggPostGameRow {
  riotUserName?: string;
  riotTagLine?: string;
  championId?: number;
  teamId?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  jungleCs?: number;
  gold?: number;
  damage?: number;
  visionScore?: number;
  level?: number;
  items?: number[];
  summonerSpells?: number[];
  keystone?: number;
  subStyle?: number;
  role?: number;
}
interface UggItemPathRow {
  itemId?: number;
  timestamp?: number;
  type?: string;
}
interface UggFullMatchPayload {
  winningTeam?: number;
  historicalData?: {
    primaryStyle?: number;
    subStyle?: number;
    runes?: number[];
    statShards?: number[];
    skillPath?: number[];
    itemPath?: UggItemPathRow[];
    postGameData?: UggPostGameRow[];
  };
}
export function normalizeUggMatchDetail(
  raw: unknown,
  meta: Omit<UggMatchMeta, "regionId" | "version" | "focusWin"> & { focusWin?: boolean },
): MatchDetail | null {
  if (!raw || typeof raw !== "object") return null;
  const payload = raw as UggFullMatchPayload;
  const rows = payload.historicalData?.postGameData;
  if (!Array.isArray(rows) || rows.length === 0) return null;

  const fName = meta.focusGameName.trim().toLowerCase();
  const fTag = meta.focusTagLine.trim().toLowerCase();
  const matchesFocus = (r: UggPostGameRow) =>
    (r.riotUserName ?? "").trim().toLowerCase() === fName &&
    (!fTag || (r.riotTagLine ?? "").trim().toLowerCase() === fTag);

  let winningTeam = payload.winningTeam === 100 || payload.winningTeam === 200 ? payload.winningTeam : 0;
  if (!winningTeam && meta.focusWin !== undefined) {
    const focusRow = rows.find(matchesFocus);
    const focusTid = focusRow?.teamId === 200 ? 200 : focusRow?.teamId === 100 ? 100 : 0;
    if (focusTid) winningTeam = meta.focusWin ? focusTid : focusTid === 100 ? 200 : 100;
  }

  const participants: MatchDetail["participants"] = [];
  const participantIdentities: MatchDetail["participantIdentities"] = [];

  rows.forEach((r, idx) => {
    const pid = idx + 1;
    const teamId = r.teamId === 200 ? 200 : 100;
    const items = r.items ?? [];
    const spells = r.summonerSpells ?? [];
    const isFocus = matchesFocus(r);
    const pName = r.riotUserName || "";
    const pTag = r.riotTagLine || "";

    participants.push({
      participantId: pid,
      teamId,
      championId: r.championId ?? 0,
      spell1Id: spells[0] ?? 0,
      spell2Id: spells[1] ?? 0,
      stats: {
        win: winningTeam ? teamId === winningTeam : false,
        kills: r.kills ?? 0,
        deaths: r.deaths ?? 0,
        assists: r.assists ?? 0,
        totalMinionsKilled: r.cs ?? 0,
        neutralMinionsKilled: r.jungleCs ?? 0,
        goldEarned: r.gold ?? 0,
        totalDamageDealtToChampions: r.damage ?? 0,
        visionScore: r.visionScore ?? 0,
        champLevel: r.level ?? 1,
        item0: items[0] ?? 0,
        item1: items[1] ?? 0,
        item2: items[2] ?? 0,
        item3: items[3] ?? 0,
        item4: items[4] ?? 0,
        item5: items[5] ?? 0,
        item6: items[6] ?? 0,
        perk0: r.keystone ?? 0,
        perkSubStyle: r.subStyle ?? 0,
        teamId,
        teamPosition: UGG_ROLE_MAP[r.role ?? 0] ?? "",
      },
    });
    participantIdentities.push({
      participantId: pid,
      player: {
        puuid: isFocus ? meta.focusPuuid : externalPuuid(pName, pTag),
        gameName: pName,
        tagLine: pTag,
        profileIcon: 0,
        platformId: meta.platformId,
      },
    });
  });

  return {
    gameId: meta.gameId,
    gameCreation: meta.gameCreation,
    gameDuration: meta.gameDuration,
    queueId: meta.queueId,
    gameMode: meta.gameMode,
    platformId: meta.platformId,
    participants,
    participantIdentities,
  };
}
export function normalizeUggBuildDeepDive(
  raw: unknown,
  who: { gameName: string; tagLine: string; championId?: number },
): PlayerBuildDeepDive | null {
  if (!raw || typeof raw !== "object") return null;
  const hd = (raw as UggFullMatchPayload).historicalData;
  if (!hd || typeof hd !== "object") return null;
  const primaryStyle = typeof hd.primaryStyle === "number" ? hd.primaryStyle : 0;
  const subStyle = typeof hd.subStyle === "number" ? hd.subStyle : 0;
  const runes = Array.isArray(hd.runes) ? hd.runes.filter((n): n is number => typeof n === "number" && n > 0) : [];
  const statShards = Array.isArray(hd.statShards)
    ? hd.statShards.filter((n): n is number => typeof n === "number" && n > 0)
    : [];
  const skillPath = Array.isArray(hd.skillPath)
    ? hd.skillPath.filter((n): n is number => typeof n === "number" && n >= 1 && n <= 4)
    : [];
  const itemPath = Array.isArray(hd.itemPath)
    ? hd.itemPath
        .filter((x): x is { itemId: number; timestamp: number; type: string } =>
          !!x && typeof x.itemId === "number" && x.itemId > 0 && typeof x.timestamp === "number",
        )
        .map((x) => ({ itemId: x.itemId, timestamp: x.timestamp, type: String(x.type ?? "") }))
    : [];

  if (!primaryStyle && !runes.length && !skillPath.length && !itemPath.length) return null;

  const pName = who.gameName.trim().toLowerCase();
  const pTag = who.tagLine.trim().toLowerCase();
  const matchedRow = (hd.postGameData ?? []).find(
    (r) =>
      (r.riotUserName ?? "").trim().toLowerCase() === pName &&
      (!pTag || (r.riotTagLine ?? "").trim().toLowerCase() === pTag),
  );
  return {
    riotId: `${who.gameName}#${who.tagLine}`,
    championId: matchedRow?.championId ?? who.championId ?? 0,
    primaryStyle,
    subStyle,
    runes,
    statShards,
    skillPath,
    itemPath,
  };
}
export async function fetchPlayerMatchBuild(
  gameId: number,
  playerGameName: string,
  playerTagLine: string,
  championId?: number,
  opts?: { platformId?: string; participantId?: number; puuid?: string },
): Promise<PlayerBuildDeepDive | null> {
  const gName = playerGameName.trim();
  const tLine = playerTagLine.trim();
  const hasRiotId = !!(gName && tLine);
  if (!hasRiotId && opts?.participantId === undefined && !opts?.puuid) return null;

  const key = hasRiotId
    ? `${gameId}:${gName.toLowerCase()}#${tLine.toLowerCase()}`
    : `${gameId}:pid:${opts?.participantId ?? opts?.puuid}`;
  const cached = playerBuildCache.get(key);
  if (cached) return cached;
  const inflight = playerBuildInFlight.get(key);
  if (inflight) return inflight;

  const task = (async (): Promise<PlayerBuildDeepDive | null> => {
    let meta = uggMatchMeta.get(gameId);
    if ((!meta || !meta.version) && opts?.platformId && hasRiotId) {
      await seedUggMatchMetaForPlayer(gName, tLine, opts.platformId);
      meta = uggMatchMeta.get(gameId);
      if (!meta && opts.platformId) {
        registerExternalMatchMeta(gameId, opts.platformId, undefined, gName, tLine);
        meta = uggMatchMeta.get(gameId);
      }
    }

    let dive: PlayerBuildDeepDive | null = null;
    if (meta && meta.version && hasRiotId) {
      try {
        const raw = await invoke<unknown>("ugg_match_detail", {
          regionId: meta.regionId,
          matchId: String(meta.uggMatchId ?? gameId),
          gameName: gName,
          tagLine: tLine,
          version: meta.version,
        });
        if (raw && !hasFullDetailStats(getCachedMatchDetail(gameId) ?? null)) {
          const detail = normalizeUggMatchDetail(raw, meta);
          if (detail) primeMatchDetailCache(detail);
        }
        dive = normalizeUggBuildDeepDive(raw, { gameName: gName, tagLine: tLine, championId });
      } catch {
        dive = null;
      }
    }

    const sgpRunes = getSgpPlayerRunes(gameId, opts?.participantId, opts?.puuid);
    const cachedDetail = getCachedMatchDetail(gameId);
    const cachedPart = cachedDetail
      ? (opts?.participantId !== undefined
          ? cachedDetail.participants.find((p) => p.participantId === opts.participantId)
          : undefined) ??
        (championId ? cachedDetail.participants.find((p) => p.championId === championId) : undefined)
      : undefined;
    const augments =
      sgpRunes?.augments?.length
        ? sgpRunes.augments
        : cachedPart?.stats.augments?.length
          ? cachedPart.stats.augments
          : undefined;

    if (dive) {
      if (sgpRunes || augments) {
        dive = {
          ...dive,
          primaryStyle: dive.primaryStyle || sgpRunes?.primaryStyle || 0,
          subStyle: dive.subStyle || sgpRunes?.subStyle || 0,
          runes: dive.runes.length ? dive.runes : (sgpRunes?.runes ?? []),
          statShards: dive.statShards.length ? dive.statShards : (sgpRunes?.statShards ?? []),
          ...(augments ? { augments } : {}),
        };
      }
      playerBuildCache.set(key, dive);
      return dive;
    }

    if (sgpRunes || augments) {
      const fallbackDive: PlayerBuildDeepDive = {
        riotId: hasRiotId ? `${gName}#${tLine}` : String(opts?.participantId ?? opts?.puuid ?? ""),
        championId: sgpRunes?.championId || cachedPart?.championId || championId || 0,
        primaryStyle: sgpRunes?.primaryStyle ?? 0,
        subStyle: sgpRunes?.subStyle ?? 0,
        runes: sgpRunes?.runes ?? [],
        statShards: sgpRunes?.statShards ?? [],
        skillPath: [],
        itemPath: [],
        ...(augments ? { augments } : {}),
      };
      playerBuildCache.set(key, fallbackDive);
      return fallbackDive;
    }

    return null;
  })().finally(() => {
    playerBuildInFlight.delete(key);
  });

  playerBuildInFlight.set(key, task);
  return task;
}
export async function fetchUggMatchDetail(gameId: number): Promise<MatchDetail | null> {
  const existing = uggDetailInFlight.get(gameId);
  if (existing) return existing;
  const meta = uggMatchMeta.get(gameId);
  if (!meta || !meta.version) return null;

  const task = invoke<unknown>("ugg_match_detail", {
    regionId: meta.regionId,
    matchId: String(meta.uggMatchId ?? gameId),
    gameName: meta.focusGameName,
    tagLine: meta.focusTagLine,
    version: meta.version,
  })
    .then((raw) => {
      const detail = normalizeUggMatchDetail(raw, meta);
      if (detail) primeMatchDetailCache(detail);
      return detail;
    })
    .catch(() => null)
    .finally(() => {
      uggDetailInFlight.delete(gameId);
    });
  uggDetailInFlight.set(gameId, task);
  return task;
}
export function normalizeUggMatch(
  summary: UggMatchSummary,
  focus: { puuid: string; gameName: string; tagLine: string; platformId: string },
): { game: MatchGame; detail: MatchDetail } | null {
  if (!summary?.matchId || !summary.championId) return null;
  const { queueId, gameMode, mapId } = mapUggQueue(summary.queueType);
  const platformId = canonicalPlatform(focus.platformId);
  upsertUggMetaFromSummary(summary, focus);
  const teamA = summary.teamA ?? [];
  const teamB = summary.teamB ?? [];
  const fName = focus.gameName.trim().toLowerCase();
  const fTag = focus.tagLine.trim().toLowerCase();
  const matchesFocus = (p: { championId?: number; riotUserName?: string; riotTagLine?: string }) =>
    (p.riotUserName ?? "").trim().toLowerCase() === fName &&
    (!fTag || (p.riotTagLine ?? "").trim().toLowerCase() === fTag);

  const inA = teamA.some(matchesFocus);
  const inB = teamB.some(matchesFocus);
  const focusTeamId = inB ? 200 : inA ? 100 : teamA.some((p) => p.championId === summary.championId) ? 100 : 200;
  // The focus row: the one with the player's name, else the one on their champion. Modes where
  // several players share a champion (One for All, URF) make the champion ambiguous: that row
  // still carries the stats, but not the player's PUUID, so a teammate's name is never taken
  // for one of the player's own names.
  const focusRoster = focusTeamId === 200 ? teamB : teamA;
  const champRows = focusRoster.filter((p) => p.championId === summary.championId);
  const focusRow = focusRoster.find(matchesFocus) ?? champRows[0];
  const focusIdentified = !!focusRow && (matchesFocus(focusRow) || champRows.length === 1);
  const teamPosition = UGG_ROLE_MAP[summary.role ?? 0] ?? "";
  const items = summary.items ?? [];
  const spells = summary.summonerSpells ?? [];
  const focusStats: MatchGame["participants"][number]["stats"] = {
    win: !!summary.win,
    kills: summary.kills ?? 0,
    deaths: summary.deaths ?? 0,
    assists: summary.assists ?? 0,
    totalMinionsKilled: summary.cs ?? 0,
    neutralMinionsKilled: summary.jungleCs ?? 0,
    goldEarned: summary.gold ?? 0,
    totalDamageDealtToChampions: summary.damage ?? 0,
    visionScore: summary.visionScore ?? 0,
    champLevel: summary.level ?? 1,
    item0: items[0] ?? 0,
    item1: items[1] ?? 0,
    item2: items[2] ?? 0,
    item3: items[3] ?? 0,
    item4: items[4] ?? 0,
    item5: items[5] ?? 0,
    item6: items[6] ?? 0,
    perk0: summary.runes?.[0] ?? 0,
    perkPrimaryStyle: summary.primaryStyle ?? 0,
    perkSubStyle: summary.subStyle ?? 0,
    teamId: focusTeamId,
    teamPosition,
    killParticipation: typeof summary.killParticipation === "number" ? summary.killParticipation : undefined,
  };

  const participants: MatchDetail["participants"] = [];
  const participantIdentities: MatchDetail["participantIdentities"] = [];
  let pid = 1;
  for (const [teamId, roster] of [
    [100, teamA],
    [200, teamB],
  ] as const) {
    for (const rp of roster) {
      const isFocus = rp === focusRow;
      const teamWin = teamId === focusTeamId ? !!summary.win : !summary.win;
      const pName = rp.riotUserName || "";
      const pTag = rp.riotTagLine || "";
      participants.push({
        participantId: pid,
        teamId,
        championId: rp.championId ?? 0,
        spell1Id: isFocus ? (spells[0] ?? 0) : 0,
        spell2Id: isFocus ? (spells[1] ?? 0) : 0,
        stats: isFocus
          ? focusStats
          : {
              win: teamWin,
              kills: 0,
              deaths: 0,
              assists: 0,
              totalMinionsKilled: 0,
              neutralMinionsKilled: 0,
              goldEarned: 0,
              totalDamageDealtToChampions: 0,
              visionScore: 0,
              champLevel: 0,
              teamId,
            },
      });
      participantIdentities.push({
        participantId: pid,
        player: {
          puuid: isFocus && focusIdentified ? focus.puuid : externalPuuid(pName, pTag),
          gameName: pName,
          tagLine: pTag,
          profileIcon: 0,
          platformId,
        },
      });
      pid++;
    }
  }

  const detail: MatchDetail = {
    gameId: summary.matchId,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    queueId,
    gameMode,
    platformId,
    participants,
    participantIdentities,
  };
  const game: MatchGame = {
    gameId: summary.matchId,
    gameCreation: summary.matchCreationTime,
    gameDuration: summary.matchDuration,
    gameMode,
    queueId,
    mapId,
    platformId,
    ...(summary.version ? { gameVersion: summary.version } : {}),
    participants: [
      {
        championId: summary.championId,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: focusStats,
      },
    ],
  };
  return { game, detail };
}
