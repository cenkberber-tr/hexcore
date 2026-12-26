// Change cards of past patches, kept in the webview's IndexedDB. A patch's
// notes stop changing once the next patch is out, so the change history
// downloads each old article once instead of on every search (all patches
// since 2019 are about 55 MB of pages, the kept cards a few MB).
import { changeBlocks, getPatch, type ChangeBlock } from "./patchNotes";

const DB = "hexcore";
const STORE = "patch-changes";
/** Bump when the article parser changes, so cards are read again. */
const VERSION = "v5";

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (!dbPromise)
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      // No storage (private mode, quota): work without the cache.
      req.onerror = () => resolve(null);
    });
  return dbPromise;
}

async function read(key: string): Promise<ChangeBlock[] | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    const req = d.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as ChangeBlock[] | undefined);
    req.onerror = () => resolve(undefined);
  });
}

async function write(key: string, blocks: ChangeBlock[]): Promise<void> {
  const d = await db();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put(blocks, key);
  } catch {
    // Full or closed: the next search downloads it again.
  }
}

/**
 * The change cards of one patch article. `keep` stores them for next time;
 * leave it off for the newest patch, which still gets hotfix additions.
 */
export async function patchChanges(path: string, keep: boolean): Promise<ChangeBlock[]> {
  const key = `${VERSION}:${path}`;
  if (keep) {
    const hit = await read(key);
    if (hit) return hit;
  }
  const blocks = changeBlocks(await getPatch(path)).map(({ block }) => block);
  if (keep) void write(key, blocks);
  return blocks;
}

/** Runs `job` over `items`, at most `limit` at a time; stops early when `cancelled()` turns true. */
export async function eachLimited<T>(items: T[], limit: number, job: (item: T) => Promise<void>, cancelled: () => boolean): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !cancelled()) await job(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}
