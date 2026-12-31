// The games the live game panel counted, kept on this computer (the webview's IndexedDB) as Profile
// Analysis keeps its seasons: a finished game never changes, so next time only the new ones are
// asked for. Only what the panel adds up is kept, some 100 bytes a game.
import type { HistoryRow } from "./liveHistory";
import { normalizeLane } from "./laneMeta";
import { readSeason } from "./matchStore";

export interface SavedHistory {
  /** Newest first, with none missing between them. */
  rows: HistoryRow[];
  /** Every game from then up to the newest row is in `rows` (epoch ms). */
  since: number;
  /** How many games the service gave for them: where the older ones begin. */
  raw: number;
}
type Entry = SavedHistory & { v: number; at: number };

const DB = "hexcore-live";
const STORE = "players";
/** 2: rows have their lane. */
const VERSION = 2;
/** Players kept, the last looked at first. */
const MOST = 300;

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbPromise ??= new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE).createIndex("at", "at");
    req.onsuccess = () => resolve(req.result);
    // No storage (private mode, quota): work without it.
    req.onerror = () => resolve(null);
  });
  return dbPromise;
}

/** Runs `work` on the store; null when it can't be done. */
async function onStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const tx = d.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? (req.result ?? null) : null);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** A season Profile Analysis keeps, as rows; only the client's own games, whose ids are the service's. */
async function fromSeason(puuid: string, seasonStart: number): Promise<SavedHistory | null> {
  const season = await readSeason(puuid, seasonStart).catch(() => null);
  if (!season?.clientComplete || season.sources.some((s) => s !== "client")) return null;
  const rows = season.details.flatMap((d): HistoryRow[] => {
    const id = d.participantIdentities.find((x) => x.player.puuid === puuid)?.participantId;
    const p = d.participants.find((x) => x.participantId === id);
    if (!p) return [];
    const lane = normalizeLane(p.stats.teamPosition);
    return [{ ...(lane ? { lane } : {}), id: d.gameId, at: d.gameCreation, queueId: d.queueId, championId: p.championId, seconds: d.gameDuration, win: p.stats.win, kills: p.stats.kills, deaths: p.stats.deaths, assists: p.stats.assists }];
  });
  // Some without them in it: not a whole season then.
  return rows.length && rows.length === season.details.length ? { rows: rows.sort((a, b) => b.at - a.at), since: seasonStart, raw: rows.length } : null;
}

export async function readHistory(puuid: string, seasonStart: number): Promise<SavedHistory | null> {
  const [own, season] = await Promise.all([onStore<Entry>("readonly", (s) => s.get(puuid)), fromSeason(puuid, seasonStart)]);
  const mine = own && own.v === VERSION && Array.isArray(own.rows) && own.rows.length && own.rows.length >= own.raw ? own : null;
  // Fewer rows than games given: a page is missing in it, so it is read anew.
  // The one that reaches further back; the newer games are asked for either way.
  return mine && (!season || mine.since <= season.since) ? { rows: mine.rows, since: mine.since, raw: mine.raw } : season;
}

export async function writeHistory(puuid: string, h: SavedHistory): Promise<void> {
  await onStore("readwrite", (s) => {
    s.put({ ...h, v: VERSION, at: Date.now() } satisfies Entry, puuid);
    const count = s.count();
    count.onsuccess = () => {
      let over = count.result - MOST;
      if (over <= 0) return;
      const oldest = s.index("at").openCursor();
      oldest.onsuccess = () => {
        if (!oldest.result || over-- <= 0) return;
        oldest.result.delete();
        oldest.result.continue();
      };
    };
  });
}

export async function clearHistories(): Promise<void> {
  await onStore("readwrite", (s) => void s.clear());
}
