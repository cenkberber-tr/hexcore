// Big answers of the client (the store's catalogue, the challenges) kept on this computer, so
// their page shows at once the next time Hexcore runs; the client is still asked, and its answer
// replaces the kept one. One set per account and client language, for the last few accounts.
import { lcu } from "./lcu";

const DB = "hexcore-answers";
const STORE = "answer";
const ACCOUNTS_KEY = "st:answerStore:accounts";
const MAX_ACCOUNTS = 3;
/** Older ones aren't shown: too much has changed. */
const MAX_AGE_MS = 7 * 86_400_000;

export interface Kept {
  at: number;
  /** JSON: comparing and writing text costs far less than cloning thousands of objects. */
  json: string;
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

let account: { epoch: number; key: Promise<string | null> } | null = null;
/** Whose answers these are: the signed-in account and the client's language. */
function accountKey(epoch: number): Promise<string | null> {
  if (account?.epoch === epoch) return account.key;
  const key = Promise.all([lcu.get<{ puuid?: string }>("/lol-summoner/v1/current-summoner"), lcu.get<{ locale?: string }>("/riotclient/region-locale")])
    .then(([me, region]) => (me.puuid ? `${me.puuid}|${region.locale ?? ""}` : null))
    .catch(() => {
      // Too early after a sign-in: asked again next time.
      if (account?.epoch === epoch) account = null;
      return null;
    });
  account = { epoch, key };
  return key;
}

function get(d: IDBDatabase, id: string): Promise<Kept | undefined> {
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(id);
      req.onsuccess = () => resolve(req.result as Kept | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** The kept answer for this path, if the signed-in account has a recent one. */
export async function readAnswer(path: string, epoch: number): Promise<Kept | undefined> {
  const [d, who] = await Promise.all([db(), accountKey(epoch)]);
  if (!d || !who) return undefined;
  const hit = await get(d, `${who}|${path}`);
  return hit && Date.now() - hit.at <= MAX_AGE_MS ? hit : undefined;
}

/** Keeps an answer, once the page has settled. */
export function writeAnswer(path: string, epoch: number, json: string): void {
  const idle = typeof requestIdleCallback === "function" ? (f: () => void) => requestIdleCallback(f, { timeout: 5000 }) : (f: () => void) => setTimeout(f, 0);
  idle(() => void write(path, epoch, json));
}

async function write(path: string, epoch: number, json: string) {
  const [d, who] = await Promise.all([db(), accountKey(epoch)]);
  if (!d || !who) return;
  try {
    d.transaction(STORE, "readwrite")
      .objectStore(STORE)
      .put({ at: Date.now(), json } satisfies Kept, `${who}|${path}`);
  } catch {
    return;
  }
  const accounts = readAccounts();
  if (accounts[0] === who) return;
  const next = [who, ...accounts.filter((a) => a !== who)];
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next.slice(0, MAX_ACCOUNTS)));
    const store = d.transaction(STORE, "readwrite").objectStore(STORE);
    for (const old of next.slice(MAX_ACCOUNTS)) store.delete(IDBKeyRange.bound(`${old}|`, `${old}|\uffff`));
  } catch {
    /* storage unavailable */
  }
}

function readAccounts(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export const hasAnswers = () => readAccounts().length > 0;

export async function clearAnswers(): Promise<void> {
  try {
    localStorage.removeItem(ACCOUNTS_KEY);
  } catch {
    /* storage unavailable */
  }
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
