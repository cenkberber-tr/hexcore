// The last profiles opened in Profile Analysis, kept on this computer (the webview's IndexedDB): the
// header, ranks, first matches and everything else but the season's matches, which matchStore keeps.
// A kept profile shows at once and is brought up to date in place. The number is set in Settings;
// the ones looked at longest ago are dropped first, their season with them.
import { useSettings } from "@/stores/settings";
import { deleteSeasons, PROFILE_INDEX, readProfileIndex } from "./matchStore";

const DB = "hexcore-profiles";
const STORE = "profile";
/** Bump when a part's shape changes, so old entries are ignored. */
const VERSION = 1;
/** The parts of a profile arrive within moments of each other: written together. */
const WRITE_GAP_MS = 400;

export interface SavedPart<T = unknown> {
  /** When it was fetched (epoch ms). */
  at: number;
  data: T;
}
export type SavedParts = Record<string, SavedPart | undefined>;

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

const loaded = new Map<string, Promise<SavedParts>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

async function readParts(key: string): Promise<SavedParts> {
  const d = await db();
  if (!d) return {};
  const hit = await new Promise<{ v: number; parts: SavedParts } | undefined>((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as { v: number; parts: SavedParts } | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
  return hit?.v === VERSION && hit.parts ? hit.parts : {};
}

function partsOf(key: string): Promise<SavedParts> {
  let p = loaded.get(key);
  if (!p) loaded.set(key, (p = readParts(key)));
  return p;
}

/** What is kept of a profile (`key`: its server and Riot ID); null when it isn't kept. */
export async function readProfile(key: string): Promise<SavedParts | null> {
  if (!readProfileIndex()[key]) return null;
  const parts = await partsOf(key);
  return Object.keys(parts).length > 0 ? parts : null;
}

/** Marks a profile as looked at now, so it is kept; the oldest beyond the limit go. */
export function keepProfile(key: string, puuid: string): void {
  const idx = readProfileIndex();
  const puuids = new Set(idx[key]?.puuids ?? []);
  puuids.add(puuid);
  idx[key] = { at: Date.now(), puuids: [...puuids] };
  writeIndex(idx);
  pruneProfiles();
}

/** Keeps one part of a profile. Ignored for profiles that aren't kept. */
export async function saveProfilePart(key: string, name: string, data: unknown, at = Date.now()): Promise<void> {
  if (!readProfileIndex()[key]) return;
  const parts = await partsOf(key);
  parts[name] = { at, data };
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void write(key, parts);
    }, WRITE_GAP_MS),
  );
}

async function write(key: string, parts: SavedParts) {
  const d = await db();
  if (!d || !readProfileIndex()[key]) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put({ v: VERSION, parts }, key);
  } catch {
    /* Full or closed: the next look fetches it again. */
  }
}

/** Drops what is over the limit set in Settings. */
export function pruneProfiles(): void {
  const idx = readProfileIndex();
  const keys = Object.keys(idx).sort((a, b) => idx[b]!.at - idx[a]!.at);
  const drop = keys.slice(useSettings.getState().savedProfiles);
  if (!drop.length) return;
  const puuids = drop.flatMap((k) => idx[k]!.puuids);
  for (const k of drop) {
    delete idx[k];
    forget(k);
  }
  writeIndex(idx);
  // The same player may be kept under another name too.
  const still = new Set(Object.values(idx).flatMap((x) => x.puuids));
  void deleteSeasons(puuids.filter((p) => !still.has(p)));
  void db().then((d) => {
    try {
      const store = d?.transaction(STORE, "readwrite").objectStore(STORE);
      for (const k of drop) store?.delete(k);
    } catch {
      /* not read again: its index entry is gone */
    }
  });
}

/** How many profiles are kept on this computer. */
export function savedProfileCount(): number {
  return Object.keys(readProfileIndex()).length;
}

export async function clearProfiles(): Promise<void> {
  for (const k of [...loaded.keys(), ...timers.keys()]) forget(k);
  writeIndex({});
  const d = await db();
  if (!d) return;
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

function forget(key: string) {
  clearTimeout(timers.get(key));
  timers.delete(key);
  loaded.delete(key);
}

function writeIndex(idx: ReturnType<typeof readProfileIndex>) {
  try {
    window.localStorage.setItem(PROFILE_INDEX, JSON.stringify(idx));
  } catch {
    /* storage unavailable: nothing is kept */
  }
}
