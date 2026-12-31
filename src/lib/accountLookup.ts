// The client's search for an account by its Riot ID. It answers 200 with an empty id when nobody has the
// name, and takes "I" for "i" only: "SIFIR" doesn't find "sıfır", nor "kıss" "KISS" (tried 2026-12-31).
// So a name that finds nobody is tried in its other Turkish spellings.
import { lcu, LcuError } from "@/lib/lcu";

export interface FoundAccount {
  puuid: string;
  /** The name as the player writes it. */
  alias?: { gameName?: string; tagLine?: string };
}

/** Other ways the same name may be meant, by its dotted and dotless i. */
export function spellings(gameName: string, tagLine: string): [name: string, tag: string][] {
  const ways = (x: string) => [x, x.replace(/I/g, "ı"), x.replace(/ı/g, "i")];
  const out = new Map<string, [string, string]>();
  for (const name of ways(gameName)) for (const tag of ways(tagLine)) out.set(`${name}#${tag}`, [name, tag]);
  return [...out.values()];
}

/** The account with this Riot ID on the client's server; null when there is none. Throws when the client can't say. */
export async function findAccount(gameName: string, tagLine: string, get: <T>(path: string) => Promise<T> = lcu.get): Promise<FoundAccount | null> {
  for (const [name, tag] of spellings(gameName, tagLine)) {
    try {
      const hit = await get<FoundAccount | null>(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(name)}&tagLine=${encodeURIComponent(tag)}`);
      if (hit?.puuid) return hit;
    } catch (e) {
      if (!(e instanceof LcuError && e.status === 404)) throw e;
    }
  }
  return null;
}
