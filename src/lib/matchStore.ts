// A player's season matches, kept on this computer (the webview's IndexedDB).
// A finished match never changes, so looking a player up again shows what was
// saved at once and only fetches the games played since. The players of the
// profiles kept (profileStore) are kept with them; of the others (your own
// accounts, read in champion select) the last MAX_OTHERS.
import type { ServiceSource } from "./seasonMatchLoader";
import type { MatchDetail } from "./types";

const DB = "hexcore-matches";
const STORE = "season";
/** Bump when the saved shape changes, so old entries are ignored. 2: `complete` could be set on a season with a gap in it. 3: matches kept U.GG's roster of names where the client had every number. */
const VERSION = 3;
const MAX_OTHERS = 5;
const INDEX_KEY = "st:matchStore:index";
/** localStorage key of the kept profiles' index (profileStore writes it). */
export const PROFILE_INDEX = "st:profileStore:index";

export interface StoredSeason {
  v: number;
  /** When it was saved (epoch ms). */
  at: number;
  /** The season these matches belong to (its first day, epoch ms). */
  seasonStart: number;
  /** True when the load that saved it went all the way back to the season start. */
  complete: boolean;
  /** The client's own history did: every game newer than a saved one is new, none older is missing. OP.GG and U.GG don't have every mode. */
  clientComplete?: boolean;
  details: MatchDetail[];
  sources: ServiceSource[];
  opggPuuid?: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (!dbPromise)
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      // No storage (private mode, quota): work without it.
      req.onerror = () => resolve(null);
    });
  return dbPromise;
}

/** The saved season of a player, if there is one for this season. */
export async function readSeason(puuid: string, seasonStart: number): Promise<StoredSeason | null> {
  const d = await db();
  if (!d) return null;
  const hit = await new Promise<StoredSeason | undefined>((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(puuid);
      req.onsuccess = () => resolve(req.result as StoredSeason | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
  if (!hit || hit.v !== VERSION || hit.seasonStart !== seasonStart || !Array.isArray(hit.details)) return null;
  touch(puuid, hit.at);
  return hit;
}

export async function writeSeason(puuid: string, data: Omit<StoredSeason, "v" | "at">): Promise<void> {
  const d = await db();
  if (!d) return;
  const at = Date.now();
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put({ ...data, v: VERSION, at } satisfies StoredSeason, puuid);
  } catch {
    return; // Full or closed: the next lookup fetches it again.
  }
  touch(puuid, at);
  prune(d);
}

/** How many players have saved matches on this computer. */
export function savedSeasonCount(): number {
  return Object.keys(readIndex()).length;
}

/** Delete every saved season (the next lookup of a player loads it again). */
export async function clearSeasons(): Promise<void> {
  const d = await db();
  if (d) {
    await new Promise<void>((resolve) => {
      try {
        const tx = d.transaction(STORE, "readwrite");
        tx.objectStore(STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.removeItem(INDEX_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** The kept profiles: when each was last looked at, and its player's ids (one per source). */
export function readProfileIndex(): Record<string, { at: number; puuids: string[] }> {
  try {
    const raw = window.localStorage.getItem(PROFILE_INDEX);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" ? (v as Record<string, { at: number; puuids: string[] }>) : {};
  } catch {
    return {};
  }
}

/** Which players are saved and when they were last looked at (kept small, in localStorage). */
function readIndex(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(INDEX_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function touch(puuid: string, at: number) {
  try {
    const idx = readIndex();
    idx[puuid] = Math.max(at, Date.now());
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    /* ignore */
  }
}

function prune(d: IDBDatabase) {
  const idx = readIndex();
  const profiles = new Set(Object.values(readProfileIndex()).flatMap((x) => x.puuids));
  drop(d, Object.keys(idx).filter((k) => !profiles.has(k)).sort((a, b) => idx[b]! - idx[a]!).slice(MAX_OTHERS));
}

/** Delete these players' saved seasons. */
export async function deleteSeasons(puuids: string[]): Promise<void> {
  const d = await db();
  if (d) drop(d, puuids);
}

function drop(d: IDBDatabase, puuids: string[]) {
  if (!puuids.length) return;
  const idx = readIndex();
  try {
    const store = d.transaction(STORE, "readwrite").objectStore(STORE);
    for (const k of puuids) {
      store.delete(k);
      delete idx[k];
    }
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    /* try again next time */
  }
}
