// Your own season's matches, for pages that say how you do with something. They come from the same
// store Profile Analysis fills, so after the first time only the newest are fetched.
import { useEffect, useMemo, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isCustomMatch } from "@/lib/countedGames";
import { canonicalPlatform } from "@/lib/externalProfile";
import { loadPlayerSeasonDetails, matchDetailToSummary, type PlayerIdentity, type SeasonDetailsSnapshot } from "@/lib/seasonMatchLoader";
import type { CurrentSummoner, MatchDetail, MatchGame, RegionLocale } from "@/lib/types";

export interface MySeason {
  /** Null: nobody is signed in. */
  identity: PlayerIdentity | null;
  details: MatchDetail[];
  games: MatchGame[];
  loading: boolean;
}

const NONE: MatchDetail[] = [];

export function useMySeason(): MySeason {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const [state, setState] = useState<{ of: string; snap: SeasonDetailsSnapshot } | null>(null);
  const { puuid, gameName, tagLine } = me ?? {};
  const platformId = region?.region ? canonicalPlatform(region.region) : null;
  useEffect(() => {
    if (!puuid || !gameName || !tagLine || !platformId) return;
    const ctrl = new AbortController();
    void loadPlayerSeasonDetails({ puuid, gameName, tagLine, platformId }, { signal: ctrl.signal, onUpdate: (snap) => setState({ of: puuid, snap }) }).catch(() => undefined);
    return () => ctrl.abort();
  }, [puuid, gameName, tagLine, platformId]);
  const snap = state && state.of === puuid ? state.snap : null;
  const opggPuuid = snap?.opggPuuid;
  const identity = useMemo<PlayerIdentity | null>(() => (puuid ? { puuid, opggPuuid, gameName, tagLine, platformId: platformId ?? undefined } : null), [puuid, opggPuuid, gameName, tagLine, platformId]);
  const details = snap?.details ?? NONE;
  const games = useMemo(() => (identity ? details.map((d) => matchDetailToSummary(d, identity)).filter((g): g is MatchGame => !!g && !isCustomMatch(g)) : []), [details, identity]);
  return { identity, details, games, loading: !!puuid && (!snap || snap.loading) };
}
