import { useEffect, useState } from "react";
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

const summonerCache = new Map<number, SummonerById>();
const inflight = new Map<number, Promise<void>>();

export function useSummoners(ids: number[]): Map<number, SummonerById> {
  const [, force] = useState(0);
  const key = ids.filter((i) => i > 0).sort().join(",");

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const missing = key
      .split(",")
      .map(Number)
      .filter((id) => !summonerCache.has(id));
    const jobs = missing.map((id) => {
      let job = inflight.get(id);
      if (!job) {
        job = lcu
          .get<SummonerById>(`/lol-summoner/v1/summoners/${id}`)
          .then((s) => void summonerCache.set(id, s))
          .catch(() => undefined)
          .finally(() => inflight.delete(id));
        inflight.set(id, job);
      }
      return job;
    });
    if (jobs.length) void Promise.all(jobs).then(() => alive && force((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key]);

  return summonerCache;
}
