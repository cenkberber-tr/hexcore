import { useEffect, useRef, useState } from "react";
import { useWaiting } from "@/components/ready";
import { lcu } from "@/lib/lcu";
import { loadGameData } from "@/lib/gameData";
import { championMap } from "@/lib/champions";
import type { ChampionSummary, SummonerById } from "@/lib/types";
import { useLang, type Lang } from "@/i18n";

/* ---------------------------------------------------------------- */
/* Champion names in the app language (not the client's)             */
/* ---------------------------------------------------------------- */

const championCache = new Map<Lang, Map<number, ChampionSummary>>();

function loadChampions(lang: Lang): Promise<Map<number, ChampionSummary>> {
  const hit = championCache.get(lang);
  if (hit) return Promise.resolve(hit);
  return loadGameData<ChampionSummary[]>("champion-summary.json", lang).then((list) => {
    const m = championMap(list);
    championCache.set(lang, m);
    return m;
  });
}

export function useChampions(): Map<number, ChampionSummary> | null {
  const lang = useLang();
  const [state, setState] = useState<{ lang: Lang; map: Map<number, ChampionSummary> } | null>(() => {
    const hit = championCache.get(lang);
    return hit ? { lang, map: hit } : null;
  });
  useEffect(() => {
    if (state?.lang === lang) return;
    let alive = true;
    loadChampions(lang)
      .then((map) => alive && setState({ lang, map }))
      .catch(() => {
        // Offline fallback: the client's own list (in the client's language).
        lcu
          .get<ChampionSummary[]>("/lol-game-data/assets/v1/champion-summary.json")
          .then((list) => alive && setState({ lang, map: championMap(list) }))
          .catch(() => undefined);
      });
    return () => {
      alive = false;
    };
  }, [lang, state?.lang]);
  useWaiting(state?.lang !== lang);
  return state?.lang === lang ? state.map : null;
}

/* ---------------------------------------------------------------- */
/* Summoner names by id (lobby members don't carry their Riot ID)    */
/* ---------------------------------------------------------------- */

/** Asked again after so long when the client doesn't answer: it often can't for a moment (a match found, a game ending). */
const NAME_RETRIES = [1000, 3000, 8000];

/** A lookup of summoners that keeps every answer and asks for each only once at a time. */
function summonerLookup<K extends string | number>(pathOf: (key: K) => string) {
  const cache = new Map<K, SummonerById>();
  const inflight = new Map<K, Promise<void>>();

  async function load(key: K) {
    for (let i = 0; ; i++) {
      try {
        cache.set(key, await lcu.get<SummonerById>(pathOf(key)));
        return;
      } catch {
        if (i >= NAME_RETRIES.length) return;
        await new Promise((r) => setTimeout(r, NAME_RETRIES[i]));
      }
    }
  }

  return function useLookup(keys: K[]): Map<K, SummonerById> {
    const [, force] = useState(0);
    // One key per line; Riot's ids and PUUIDs have none in them.
    const key = [...new Set(keys)].sort().join("\n");
    const wanted = useRef(keys);
    wanted.current = keys;
    useEffect(() => {
      if (!key) return;
      let alive = true;
      let told: number | undefined;
      // Those that come together are drawn together; one that takes long holds back none.
      const tell = () => {
        if (alive && told === undefined) told = window.setTimeout(() => ((told = undefined), force((n) => n + 1)), 20);
      };
      for (const k of new Set(wanted.current)) {
        if (cache.has(k)) continue;
        let job = inflight.get(k);
        if (!job) {
          job = load(k).finally(() => inflight.delete(k));
          inflight.set(k, job);
        }
        void job.then(tell);
      }
      return () => {
        alive = false;
        window.clearTimeout(told);
      };
    }, [key]);
    return cache;
  };
}

const useById = summonerLookup<number>((id) => `/lol-summoner/v1/summoners/${id}`);
const useByPuuid = summonerLookup<string>((puuid) => `/lol-summoner/v2/summoners/puuid/${encodeURIComponent(puuid)}`);

export const useSummoners = (ids: number[]) => useById(ids.filter((i) => i > 0));
export const useSummonersByPuuid = (puuids: (string | undefined)[]) => useByPuuid(puuids.filter((p): p is string => !!p));
