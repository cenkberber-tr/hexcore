// Shared 3-way season match detail loader (Client SGP + OP.GG + U.GG) with
// progressive snapshot streaming and deduplication via `sameExternalMatch`.
import {
  fetchExternalMatchesFirstPage,
  fetchExternalMatchesNextPage,
  fetchProfileEnrichment,
  sameExternalMatch,
} from "./externalProfile";
import {
  fetchSeasonGamesDetailed,
  fetchSgpPage,
  getCachedMatchDetail,
  getMatchDetail,
  seedMatchDetails,
} from "./matchAnalytics";
import type { MatchDetail, MatchGame } from "./types";
import { seasonStartMs } from "@/lib/season";
import { readSeason, writeSeason } from "./matchStore";

type MatchParticipant = MatchDetail["participants"][number];

export type ServiceSource = "client" | "opgg" | "ugg";

const SERVICE_ORDER: ServiceSource[] = ["client", "opgg", "ugg"];

export interface PlayerIdentity {
  puuid: string;
  opggPuuid?: string;
  gameName?: string;
  tagLine?: string;
  platformId?: string;
}

export interface SeasonDetailsSnapshot {
  details: MatchDetail[];
  sources: ServiceSource[];
  opggPuuid?: string;
  loading: boolean;
  scannedCount: number;
  /** What's shown came from this computer and is being brought up to date (no loading overlays). */
  fromDisk?: boolean;
}

/**
 * Locate the target player's participant record in a MatchDetail across
 * Riot SGP, LCU, OP.GG v3, and U.GG (handling 36-char LCU UUID vs 78-char PUUID
 * differences by falling back to case-insensitive Riot ID matching).
 */
export function findMyParticipantInDetail(
  detail: MatchDetail,
  identity: PlayerIdentity,
): MatchParticipant | null {
  const opggPuuid = identity.opggPuuid;
  let idMatch = detail.participantIdentities.find(
    (x) =>
      (!!identity.puuid && x.player.puuid === identity.puuid) ||
      (!!opggPuuid && x.player.puuid === opggPuuid),
  );
  if (!idMatch && identity.gameName) {
    const targetName = identity.gameName.trim().toLowerCase();
    const targetTag = (identity.tagLine ?? "").trim().toLowerCase();
    idMatch = detail.participantIdentities.find((x) => {
      const pName = (x.player.gameName ?? "").trim().toLowerCase();
      if (!pName || pName !== targetName) return false;
      const pTag = (x.player.tagLine ?? "").trim().toLowerCase();
      return !targetTag || !pTag || pTag === targetTag;
    });
  }
  if (!idMatch) return null;
  return detail.participants.find((p) => p.participantId === idMatch.participantId) ?? null;
}

/**
 * Each loaded match converted once per player: a season update re-reads the whole list, and only
 * the matches new since the last update need the work. Keyed by the detail object, so a match
 * reloaded later (a new object) is converted again.
 */
const summaryCache = new WeakMap<MatchDetail, { key: string; game: MatchGame | null }>();

/** Convert a cached/loaded MatchDetail into a player-scoped MatchGame summary for analytics widgets. */
export function matchDetailToSummary(detail: MatchDetail, identity: PlayerIdentity): MatchGame | null {
  const key = `${identity.puuid}|${identity.opggPuuid ?? ""}|${identity.gameName ?? ""}#${identity.tagLine ?? ""}`;
  const hit = summaryCache.get(detail);
  if (hit && hit.key === key) return hit.game;
  const game = convertDetail(detail, identity);
  summaryCache.set(detail, { key, game });
  return game;
}

/** A match's details don't name its map. Everything not here is played on Summoner's Rift. */
const MAP_OF_MODE: Record<string, number> = { ARAM: 12, KIWI: 12, KIWI_JADE: 12, CHERRY: 30, BRAWL: 35, NEXUSBLITZ: 21, STRAWBERRY: 33 };
const MAP_OF_QUEUE: Record<number, number> = { 450: 12, 720: 12, 2400: 12, 3270: 12, 1700: 30, 1710: 30, 1750: 30, 2300: 35 };

function convertDetail(detail: MatchDetail, identity: PlayerIdentity): MatchGame | null {
  const me = findMyParticipantInDetail(detail, identity);
  if (!me) return null;
  const qid = detail.queueId;
  const mapId = MAP_OF_MODE[detail.gameMode] ?? MAP_OF_QUEUE[qid] ?? 11;
  return {
    gameId: detail.gameId,
    gameCreation: detail.gameCreation,
    gameDuration: detail.gameDuration,
    gameMode: detail.gameMode,
    gameType: detail.gameType,
    queueId: qid,
    mapId,
    platformId: detail.platformId,
    participants: [
      {
        championId: me.championId,
        spell1Id: me.spell1Id ?? 0,
        spell2Id: me.spell2Id ?? 0,
        stats: me.stats,
      },
    ],
  };
}

/** How many of a match's players came with their numbers: U.GG's pages name the other nine and no more. */
const withNumbers = (d: MatchDetail) => d.participants.filter((p) => p.stats.champLevel > 0 || p.stats.goldEarned > 0).length;
const fuller = (a: MatchDetail, b: MatchDetail) => a.participants.length > b.participants.length || (a.participants.length === b.participants.length && withNumbers(a) > withNumbers(b));

/** Merge incoming MatchDetail arrays, deduplicating by exact gameId first then cross-provider timestamp+champ, keeping the one that knows more of its players. */
export function mergeSeasonMatchDetails(
  existing: MatchDetail[],
  incoming: MatchDetail[],
  identity: PlayerIdentity,
): MatchDetail[] {
  if (!incoming.length) return existing;
  const out = [...existing];
  const byGameId = new Map<number, number>();
  const myChampByIdx: (number | undefined)[] = out.map((cur, idx) => {
    byGameId.set(cur.gameId, idx);
    return findMyParticipantInDetail(cur, identity)?.championId;
  });

  for (const cand of incoming) {
    if (!cand?.gameId || !cand.participants.length) continue;
    const candMe = findMyParticipantInDetail(cand, identity);
    let idx = byGameId.get(cand.gameId) ?? -1;
    if (idx < 0) {
      idx = out.findIndex((cur, i) =>
        sameExternalMatch(
          {
            gameId: cur.gameId,
            championId: myChampByIdx[i],
            gameCreation: cur.gameCreation,
            gameDuration: cur.gameDuration,
            queueId: cur.queueId,
          },
          {
            gameId: cand.gameId,
            championId: candMe?.championId,
            gameCreation: cand.gameCreation,
            gameDuration: cand.gameDuration,
            queueId: cand.queueId,
          },
        ),
      );
    }
    if (idx < 0) {
      const nextIdx = out.length;
      out.push(cand);
      byGameId.set(cand.gameId, nextIdx);
      myChampByIdx.push(candMe?.championId);
    } else if (fuller(cand, out[idx]!)) {
      byGameId.delete(out[idx]!.gameId);
      out[idx] = cand;
      byGameId.set(cand.gameId, idx);
      myChampByIdx[idx] = candMe?.championId;
    }
  }
  out.sort((a, b) => b.gameCreation - a.gameCreation);
  return out;
}

function mergeSources(current: ServiceSource[], incoming: readonly ServiceSource[]): ServiceSource[] {
  const set = new Set([...current, ...incoming]);
  return SERVICE_ORDER.filter((s) => set.has(s));
}

const CACHE_TTL_MS = 5 * 60_000;
const EMIT_GAP_MS = 500;
const snapshotCache = new Map<string, { at: number; snap: SeasonDetailsSnapshot; complete: boolean; clientComplete: boolean }>();

/** Cache key: the current season, or every match the sources still keep (`sinceMs: 0`). */
const snapshotKey = (puuid: string, sinceMs: number | undefined) => (sinceMs === 0 ? `${puuid}|all` : puuid);

/** The cached, still-fresh snapshot for a player, if any (no network). `all`: the full history. */
export function peekSeasonDetails(puuid: string, all = false): SeasonDetailsSnapshot | undefined {
  const cached = snapshotCache.get(snapshotKey(puuid, all ? 0 : undefined));
  if (!cached || Date.now() - cached.at >= CACHE_TTL_MS) return undefined;
  return { ...cached.snap, loading: false };
}

export function clearSeasonDetailsCache(puuid?: string): void {
  if (puuid) {
    snapshotCache.delete(puuid);
    snapshotCache.delete(snapshotKey(puuid, 0));
  }
  else snapshotCache.clear();
}

/**
 * Load a player's current-season MatchDetail list in parallel from Riot Client
 * (SGP with LCU fallback) and OP.GG + U.GG, streaming updates as pages arrive.
 * `sinceMs: 0` loads every match the sources still keep (cached apart from the season).
 */
export async function loadPlayerSeasonDetails(
  identity: PlayerIdentity,
  opts?: {
    force?: boolean;
    maxSgpGames?: number;
    maxExtPages?: number;
    sinceMs?: number;
    onUpdate?: (snap: SeasonDetailsSnapshot) => void;
    signal?: AbortSignal;
  },
): Promise<SeasonDetailsSnapshot> {
  const cacheKey = snapshotKey(identity.puuid, opts?.sinceMs);
  const cacheable = opts?.sinceMs === undefined || opts.sinceMs === 0;
  const cached = !opts?.force && cacheable ? snapshotCache.get(cacheKey) : undefined;
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    const hit: SeasonDetailsSnapshot = { ...cached.snap, loading: false };
    opts?.onUpdate?.(hit);
    return hit;
  }

  const maxSgpGames = opts?.maxSgpGames ?? 2500;
  const maxExtPages = opts?.maxExtPages ?? 30;
  const seasonStart = opts?.sinceMs ?? seasonStartMs();
  const isAborted = () => !!opts?.signal?.aborted;

  let currentIdentity: PlayerIdentity = { ...identity };
  let details: MatchDetail[] = [];
  let sources: ServiceSource[] = [];
  let scannedCount = 0;

  // Saved on this computer from an earlier lookup: shown at once, then only newer games are
  // fetched, on a refresh (force) too: a finished match never changes. The full history isn't
  // saved; what this session has of it is built on in the same way.
  const useDisk = opts?.sinceMs === undefined;
  const held = cacheable && !useDisk ? snapshotCache.get(cacheKey) : undefined;
  const stored = useDisk ? await readSeason(identity.puuid, seasonStart).catch(() => null) : held ? { ...held.snap, complete: held.complete, clientComplete: held.clientComplete } : null;
  if (isAborted()) return { details: [], sources: [], loading: false, scannedCount: 0 };
  const incremental = !!stored?.complete;
  // The client's pages may stop at a saved game only if they got to the end before: a season OP.GG or
  // U.GG completed lacks the modes they don't have.
  const clientIncremental = !!stored?.clientComplete;
  const knownIds = new Set<number>();
  let newestKnown = 0;
  let fromDisk = false;
  if (stored && stored.details.length > 0) {
    seedMatchDetails(stored.details);
    details = stored.details;
    sources = stored.sources;
    if (stored.opggPuuid) currentIdentity = { ...currentIdentity, opggPuuid: stored.opggPuuid };
    for (const d of stored.details) {
      knownIds.add(d.gameId);
      if (d.gameCreation > newestKnown) newestKnown = d.gameCreation;
    }
    fromDisk = true;
  }

  // Progress goes out at most every EMIT_GAP_MS: each update redraws every analysis panel on the
  // page, and a full season arrives in dozens of pages. The last one is sent at once.
  let lastEmit = 0;
  let pendingEmit: ReturnType<typeof setTimeout> | undefined;
  const sendNow = (loading: boolean) => {
    clearTimeout(pendingEmit);
    pendingEmit = undefined;
    if (isAborted()) return;
    lastEmit = Date.now();
    const snap: SeasonDetailsSnapshot = {
      details,
      sources,
      opggPuuid: currentIdentity.opggPuuid,
      loading,
      scannedCount: Math.max(scannedCount, details.length),
      fromDisk: loading && fromDisk,
    };
    opts?.onUpdate?.(snap);
  };
  const emit = (loading: boolean) => {
    if (isAborted() || pendingEmit) return;
    const wait = EMIT_GAP_MS - (Date.now() - lastEmit);
    if (wait <= 0) sendNow(loading);
    else pendingEmit = setTimeout(() => sendNow(loading), wait);
  };

  emit(true);

  let clientComplete = false;
  let externalComplete = false;

  const clientTask = async () => {
    // A few new games at most since the last look: a small page first, and big ones only when no
    // saved game turned up in it.
    const firstPage = clientIncremental ? 20 : 100;
    let sgpWorked = false;
    // Set when the pages ran out on their own (season start, end of history, a saved game).
    let sgpReachedEnd = false;
    const seenSgpIds = new Set<number>();
    for (let start = 0; start < maxSgpGames; ) {
      if (isAborted()) return;
      try {
        const page = await fetchSgpPage(identity.puuid, start, Math.min(start === 0 ? firstPage : 100, maxSgpGames - start));
        if (isAborted()) return;
        if (page.rawCount === 0) {
          if (start > 0) sgpWorked = true;
          sgpReachedEnd = true;
          break;
        }
        sgpWorked = true;
        start += Math.max(1, page.rawCount);
        scannedCount += page.rawCount;
        const batch: MatchDetail[] = [];
        let reachedCutoff = false;
        let reachedKnown = false;
        let newInPage = 0;
        for (const g of page.games) {
          if (seasonStart > 0 && g.gameCreation > 0 && g.gameCreation < seasonStart) {
            reachedCutoff = true;
            continue;
          }
          if (clientIncremental && knownIds.has(g.gameId)) reachedKnown = true;
          if (seenSgpIds.has(g.gameId)) continue;
          seenSgpIds.add(g.gameId);
          newInPage++;
          const d = getCachedMatchDetail(g.gameId);
          if (d && d.participants.length >= 2) batch.push(d);
        }
        sources = mergeSources(sources, ["client"]);
        if (batch.length > 0) {
          details = mergeSeasonMatchDetails(details, batch, currentIdentity);
        }
        emit(true);
        // Everything older than a saved game is saved too.
        if (reachedCutoff || reachedKnown || newInPage === 0) {
          sgpReachedEnd = true;
          break;
        }
      } catch {
        break;
      }
    }
    // Not after an error or the page limit: the games past that point were never seen.
    if (!isAborted() && sgpReachedEnd && sgpWorked) clientComplete = true;

    if (!sgpWorked && !isAborted()) {
      try {
        const res = await fetchSeasonGamesDetailed(identity.puuid, seasonStart, maxSgpGames);
        if (isAborted()) return;
        if (res.games.length > 0) {
          sources = mergeSources(sources, ["client"]);
          const out: MatchDetail[] = [];
          let idx = 0;
          const worker = async () => {
            while (idx < res.games.length && !isAborted()) {
              const g = res.games[idx++]!;
              const d = await getMatchDetail(g.gameId);
              if (d && d.participants.length >= 2) out.push(d);
            }
          };
          await Promise.all(Array.from({ length: 4 }, worker));
          if (!isAborted() && res.games.length > 0) {
            // A short list, or one with matches that didn't open, is no whole season: saved as one, the
            // games between it and the season's start were never asked for again.
            clientComplete = res.whole && out.length === res.games.length;
            if (out.length > 0) {
              details = mergeSeasonMatchDetails(details, out, currentIdentity);
              emit(true);
            }
          }
        }
      } catch {
        /* ignore LCU fallback errors */
      }
    }
  };

  const externalTask = async () => {
    if (!identity.gameName || !identity.tagLine || isAborted()) return;
    const platformId = identity.platformId || "TR1";

    const enrichPromise = fetchProfileEnrichment(
      identity.gameName,
      identity.tagLine,
      platformId,
      identity.puuid,
    )
      .then((res) => {
        if (res.opggPuuid) {
          currentIdentity = { ...currentIdentity, opggPuuid: res.opggPuuid };
        }
      })
      .catch(() => undefined);

    const extFirst = await fetchExternalMatchesFirstPage({
      gameName: identity.gameName,
      tagLine: identity.tagLine,
      platformId,
      puuid: identity.puuid,
    }).catch(() => null);

    await enrichPromise;
    if (isAborted() || !extFirst) return;

    if (extFirst.sources?.length) {
      sources = mergeSources(sources, extFirst.sources);
    }

    const collectDetails = (games: { gameId: number; gameCreation: number }[]) => {
      const batch: MatchDetail[] = [];
      let reachedCutoff = false;
      for (const g of games) {
        if (g.gameCreation < seasonStart) {
          reachedCutoff = true;
          continue;
        }
        const d = getCachedMatchDetail(g.gameId);
        if (d && d.participants.length >= 2) batch.push(d);
      }
      return { batch, reachedCutoff };
    };

    const firstCollected = collectDetails(extFirst.games);
    scannedCount = Math.max(scannedCount, extFirst.totalMatches || extFirst.games.length);
    if (firstCollected.batch.length > 0) {
      details = mergeSeasonMatchDetails(details, firstCollected.batch, currentIdentity);
    }
    emit(true);

    if (firstCollected.reachedCutoff || !extFirst.hasMore) {
      externalComplete = true;
      return;
    }
    if (incremental && newestKnown > 0 && extFirst.games.some((g) => g.gameCreation > 0 && g.gameCreation < newestKnown - 3_600_000)) {
      externalComplete = true;
      return;
    }

    let nextPage = extFirst.nextPage;
    let cursor = extFirst.opggNextCursor;
    let extReachedEnd = false;
    for (let step = 0; step < maxExtPages && !isAborted(); step++) {
      const extPage = await fetchExternalMatchesNextPage(
        {
          gameName: identity.gameName,
          tagLine: identity.tagLine,
          platformId,
          puuid: identity.puuid,
        },
        nextPage,
        cursor,
      ).catch(() => null);
      if (isAborted() || !extPage) break;
      if (!extPage.games.length) {
        extReachedEnd = true;
        break;
      }
      const collected = collectDetails(extPage.games);
      if (collected.batch.length > 0) {
        details = mergeSeasonMatchDetails(details, collected.batch, currentIdentity);
        emit(true);
      }
      if (
        collected.reachedCutoff ||
        !extPage.hasMore ||
        (incremental && newestKnown > 0 && extPage.games.some((g) => g.gameCreation > 0 && g.gameCreation < newestKnown - 3_600_000))
      ) {
        extReachedEnd = true;
        break;
      }
      nextPage = extPage.nextPage;
      cursor = extPage.opggNextCursor;
    }
    // Not after an error or the page limit (maxExtPages).
    if (!isAborted() && extReachedEnd) externalComplete = true;
  };

  await Promise.allSettled([clientTask(), externalTask()]);
  clearTimeout(pendingEmit);

  const finalSnap: SeasonDetailsSnapshot = {
    details,
    sources,
    opggPuuid: currentIdentity.opggPuuid,
    loading: false,
    scannedCount: Math.max(scannedCount, details.length),
  };

  if (!isAborted()) {
    // From this load only: an earlier save's flag isn't carried over, or a refresh that broke
    // halfway would be saved as complete and leave a gap no later visit fills.
    const complete = clientComplete || externalComplete;
    if (details.length > 0 || sources.length > 0) {
      if (cacheable) snapshotCache.set(cacheKey, { at: Date.now(), snap: finalSnap, complete, clientComplete });
    }
    // Nothing new since the save (a season is megabytes): it stays as it is.
    const same = incremental && complete && (clientIncremental || !clientComplete) && stored!.details.length === details.length && details.every((d, i) => d === stored!.details[i]);
    if (useDisk && details.length > 0 && !same) {
      void writeSeason(identity.puuid, { seasonStart, complete, clientComplete, details, sources, opggPuuid: currentIdentity.opggPuuid }).catch(() => undefined);
    }
    opts?.onUpdate?.(finalSnap);
  }

  return finalSnap;
}
