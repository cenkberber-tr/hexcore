// Items through every patch on Data Dragon (back to 0.151, 2011). Each patch's
// item.json (30–75 KB compressed, about 330 patches) is read once and boiled
// down to a fingerprint per item: name, price, recipe and text. The
// fingerprints are kept in the webview's IndexedDB (a few MB) and only new
// patches are added later. From them:
//  - an item's history across all patches: only the patches where its
//    fingerprint changed are downloaded again and compared, and
//  - items the game no longer has (Duskblade of Draktharr…), shown from the
//    last patch they were in.
import { diffItem, toItem, type DDItem, type Item, type PatchChanges } from "./items";
import { eachLimited } from "./patchCache";

const DB = "hexcore-items";
const STORE = "item-index";
/** Bump when the fingerprint changes, so patches are read again. */
const FORMAT = "f2";

/** One patch: fingerprint and name by item id, and the ids sold on a regular map. */
export interface PatchIndex {
  h: Record<string, number>;
  n: Record<string, string>;
  /** Buyable on Summoner's Rift (old and new), Howling Abyss, Twisted Treeline or Crystal Scar. */
  s: string[];
}

/** Data Dragon versions, newest first, one per patch (the newest build of each). */
export function patchVersions(all: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of all) {
    if (!/^\d+\.\d+\.\d+$/.test(v)) continue;
    const patch = v.split(".").slice(0, 2).join(".");
    if (seen.has(patch)) continue;
    seen.add(patch);
    out.push(v);
  }
  return out;
}

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Not Arena: it brings old items back as its own pool, and its own items never were in the other shops.
const REGULAR_MAPS = ["1", "8", "10", "11", "12"];

/** Sold in a regular mode's shop (not an event map, not a champion's own item). */
export function soldOnRegularMap(i: DDItem): boolean {
  return (
    !!i.gold?.purchasable &&
    (i.gold.total ?? 0) > 0 &&
    !i.hideFromAll &&
    !i.requiredChampion &&
    !i.requiredAlly &&
    i.inStore !== false &&
    !!i.name?.trim() &&
    REGULAR_MAPS.some((m) => i.maps?.[m])
  );
}

export function indexPatch(data: Record<string, DDItem>): PatchIndex {
  const out: PatchIndex = { h: {}, n: {}, s: [] };
  for (const [id, i] of Object.entries(data)) {
    out.h[id] = hash(`${i.name}|${i.gold?.total}|${[...(i.from ?? [])].sort().join(",")}|${i.description}`);
    out.n[id] = i.name;
    if (soldOnRegularMap(i)) out.s.push(id);
  }
  return out;
}

/* ---------------------------- storage ---------------------------- */

let dbPromise: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  if (!dbPromise)
    dbPromise = new Promise((resolve) => {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  return dbPromise;
}

async function readAll(prefix: string): Promise<Map<string, PatchIndex>> {
  const d = await db();
  const out = new Map<string, PatchIndex>();
  if (!d) return out;
  return new Promise((resolve) => {
    const req = d.transaction(STORE).objectStore(STORE).openCursor(IDBKeyRange.bound(prefix, `${prefix}￿`));
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      out.set(String(c.key).slice(prefix.length), c.value as PatchIndex);
      c.continue();
    };
    req.onerror = () => resolve(out);
  });
}

async function readOne<T>(key: string): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    const req = d.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => resolve(undefined);
  });
}

async function write(key: string, value: unknown): Promise<void> {
  const d = await db();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
  } catch {
    // Full or closed: read again next time.
  }
}

/* ----------------------------- files ----------------------------- */

/** Data Dragon has no such file (early patches lack some languages); anything else may work later. */
class NoFile extends Error {}
/** Patches known to have no item file at all. */
const noFile = new Set<string>();

/** One patch's item file. Not kept in memory: hundreds of them would be several hundred MB. */
async function fetchItems(version: string, locale: string): Promise<Record<string, DDItem>> {
  const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/data/${locale}/item.json`);
  if (r.status === 403 || r.status === 404) throw new NoFile();
  if (!r.ok) throw new Error(`Data Dragon request failed (HTTP ${r.status})`);
  return ((await r.json()) as { data: Record<string, DDItem> }).data;
}

export interface Progress {
  done: number;
  total: number;
}

const building = new Map<string, { p: Promise<Map<string, PatchIndex>>; listeners: Set<(p: Progress) => void>; last: Progress | null }>();

/**
 * Fingerprints of every patch in `versions` (newest first). Patches already
 * read come from IndexedDB; the rest are downloaded, 8 at a time.
 */
export function patchIndex(versions: string[], locale: string, onProgress?: (p: Progress) => void): Promise<Map<string, PatchIndex>> {
  const key = `${locale}|${versions[0]}|${versions.length}`;
  const running = building.get(key);
  if (running) {
    if (onProgress) {
      running.listeners.add(onProgress);
      if (running.last) onProgress(running.last);
    }
    return running.p;
  }
  const job = { p: null as unknown as Promise<Map<string, PatchIndex>>, listeners: new Set(onProgress ? [onProgress] : []), last: null as Progress | null };
  const report = (pr: Progress) => {
    job.last = pr;
    for (const l of job.listeners) l(pr);
  };
  const p = (async () => {
    const prefix = `${FORMAT}:${locale}:`;
    const have = await readAll(prefix);
    const missing = versions.filter((v) => !have.has(v));
    let done = versions.length - missing.length;
    report({ done, total: versions.length });
    await eachLimited(
      missing,
      8,
      async (v) => {
        try {
          const data = await fetchItems(v, locale).catch((e) => (e instanceof NoFile && locale !== "en_US" ? fetchItems(v, "en_US") : Promise.reject(e)));
          const idx = indexPatch(data);
          have.set(v, idx);
          void write(prefix + v, idx);
        } catch (e) {
          // A patch without any item file: left out. One that didn't come is asked for next time.
          if (e instanceof NoFile) noFile.add(v);
        }
        report({ done: ++done, total: versions.length });
      },
      () => false,
    );
    return have;
  })();
  job.p = p;
  building.set(key, job);
  p.finally(() => building.delete(key)).catch(() => undefined);
  return p;
}

function hashFor(idx: PatchIndex, id: string): number | undefined {
  if (idx.h[id] !== undefined) return idx.h[id];
  if (id.length === 6) {
    const base = String(Number(id) % 10000);
    if (base !== "0") return idx.h[base];
  }
  return undefined;
}

function itemFor(data: Record<string, DDItem>, id: string): DDItem | undefined {
  if (data[id]) return data[id];
  if (id.length === 6) {
    const base = String(Number(id) % 10000);
    if (base !== "0") return data[base];
  }
  return undefined;
}

/** Patches (newest first) where an item's fingerprint differs from the patch before. */
export function changePoints(id: string, versions: string[], index: Map<string, PatchIndex>): { newer: string; older: string }[] {
  const out: { newer: string; older: string }[] = [];
  const present = versions.filter((v) => index.has(v));
  for (let k = 0; k < present.length - 1; k++) {
    const newer = present[k]!;
    const older = present[k + 1]!;
    if (hashFor(index.get(newer)!, id) !== hashFor(index.get(older)!, id)) out.push({ newer, older });
  }
  return out;
}

/** An item's changes across every patch in `versions` (newest first). */
export async function itemHistoryAll(id: string, versions: string[], locale: string, onProgress?: (p: Progress) => void): Promise<PatchChanges[]> {
  const index = await patchIndex(versions, locale, onProgress);
  const points = changePoints(id, versions, index);
  const files = new Map<string, Promise<Record<string, DDItem> | null>>();
  const file = (v: string) => {
    let f = files.get(v);
    if (!f) {
      f = fetchItems(v, locale)
        .catch(() => (locale === "en_US" ? null : fetchItems(v, "en_US").catch(() => null)));
      files.set(v, f);
    }
    return f;
  };
  const out: PatchChanges[] = [];
  // In order, a few at a time; only this item's entries are kept.
  const entries = new Map<string, DDItem | undefined>();
  await eachLimited(
    [...new Set(points.flatMap((p) => [p.newer, p.older]))],
    6,
    async (v) => {
      const data = await file(v);
      if (data) entries.set(v, itemFor(data, id));
      files.delete(v);
    },
    () => false,
  );
  for (const p of points) {
    if (!entries.has(p.newer) || !entries.has(p.older)) continue;
    const changes = diffItem(entries.get(p.older), entries.get(p.newer));
    if (changes.length) out.push({ version: p.newer, older: p.older, changes });
  }
  return out;
}

export interface ArchivedItem {
  id: string;
  /** The last patch it was in. */
  version: string;
  item: DDItem;
  /** Its recipe's items from the same patch, by id (they may be gone too). */
  parts: Record<string, DDItem>;
}

const nameKey = (n: string | undefined) => (n ?? "").trim().toLocaleLowerCase("tr");

/**
 * Where each removed item was last sold, by lowercased name: the newest patch
 * in `versions` (newest first) that sold an item whose name is not in `sold`
 * (the names the current shops sell).
 */
export function lastSightings(versions: string[], index: Map<string, PatchIndex>, sold: string[]): Map<string, { id: string; version: string }> {
  const currentNames = new Set(sold.map(nameKey));
  const last = new Map<string, { id: string; version: string }>();
  for (const v of versions) {
    const idx = index.get(v);
    if (!idx) continue;
    for (const id of idx.s) {
      const name = nameKey(idx.n[id]);
      if (name && !currentNames.has(name) && !last.has(name)) last.set(name, { id, version: v });
    }
  }
  return last;
}

/**
 * Items no longer in the game: once sold on a regular map, and neither the id
 * nor the name is in the current patch. Each comes from the last patch it was
 * in (one entry per name).
 */
export async function removedItems(versions: string[], locale: string, sold: string[], onProgress?: (p: Progress) => void): Promise<ArchivedItem[]> {
  // Worked out once per patch, and kept only when nothing it needs was missing.
  const cacheKey = `removed3:${FORMAT}:${locale}:${versions[0]}`;
  const hit = await readOne<ArchivedItem[]>(cacheKey);
  if (hit) return hit;
  const index = await patchIndex(versions, locale, onProgress);
  const last = lastSightings(versions.slice(1), index, sold);
  let whole = versions.every((v) => index.has(v) || noFile.has(v));
  // Read the item from its last patch, one file per patch.
  const byVersion = new Map<string, string[]>();
  for (const { id, version } of last.values()) byVersion.set(version, [...(byVersion.get(version) ?? []), id]);
  const out: ArchivedItem[] = [];
  await eachLimited(
    [...byVersion.keys()],
    6,
    async (v) => {
      const data = await fetchItems(v, locale).catch((e) => {
        if (!(e instanceof NoFile)) whole = false;
        return null;
      });
      if (!data) return;
      for (const id of byVersion.get(v) ?? []) {
        const item = data[id];
        if (!item) continue;
        const parts: Record<string, DDItem> = {};
        const walk = (ids: string[] | undefined) => {
          for (const p of ids ?? []) {
            if (parts[p] || !data[p]) continue;
            parts[p] = data[p]!;
            walk(data[p]!.from);
          }
        };
        walk(item.from);
        out.push({ id, version: v, item, parts });
      }
    },
    () => false,
  );
  if (whole) void write(cacheKey, out);
  return out;
}

/** Key of an old item (or one of its parts): ids are reused, so the patch is part of it. */
export const archivedKey = (version: string, id: string) => `${id}@${version}`;

/**
 * Old items shaped like the catalog, with their recipe parts from the same
 * patch. `shop` is the items themselves; `byId` also has the parts.
 */
export function archivedItems(list: ArchivedItem[]): { shop: Item[]; byId: Map<string, Item> } {
  const byId = new Map<string, Item>();
  const shop: Item[] = [];
  for (const a of list) {
    const data = { ...a.parts, [a.id]: a.item };
    const convert = (id: string, i: DDItem): Item => {
      const item = toItem(id, i, data);
      return {
        ...item,
        id: archivedKey(a.version, id),
        raw: id,
        version: a.version,
        from: item.from.filter((f) => data[f]).map((f) => archivedKey(a.version, f)),
        // What it built into is not part of the archive.
        into: [],
      };
    };
    for (const [id, i] of Object.entries(a.parts)) {
      const key = archivedKey(a.version, id);
      if (!byId.has(key)) byId.set(key, convert(id, i));
    }
    const item = convert(a.id, a.item);
    byId.set(item.id, item);
    shop.push(item);
  }
  return { shop, byId };
}
