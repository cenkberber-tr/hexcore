// What you play: your champions and items from the season's matches saved on this computer (by the
// match history) and the client's last 20, with mastery and favourites for what those leave out.
import { useEffect, useMemo, useState } from "react";
import { seasonStartMs } from "@/lib/season";
import { useDDragonChampions } from "@/hooks/useDDragon";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { readSeason } from "@/lib/matchStore";
import { useRecentGames } from "@/lib/recentGames";
import { myPlay, topChampions } from "@/lib/patchSummary";
import type { CurrentSummoner, MatchDetail, MatchHistory } from "@/lib/types";
import { useFavorites } from "@/stores/favorites";

const NO_MASTERY: { championId: number; championPoints: number }[] = [];

export function useMyPlay() {
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const recent = useLcuQuery<MatchHistory>("/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19");
  const mastery = useLcuQuery<{ championId: number; championPoints: number }[]>("/lol-champion-mastery/v1/local-player/champion-mastery");
  const { champions } = useDDragonChampions();
  const favorites = useFavorites((s) => s.champions);
  const puuid = me?.puuid;
  const [saved, setSaved] = useState<{ puuid: string; details: MatchDetail[] } | null>(null);
  useEffect(() => {
    if (!puuid) return;
    let alive = true;
    void readSeason(puuid, seasonStartMs())
      .catch(() => null)
      .then((s) => alive && setSaved({ puuid, details: s?.details ?? [] }));
    return () => {
      alive = false;
    };
  }, [puuid]);

  const own = saved && saved.puuid === puuid ? saved : null;
  // The client's list can be short; what it leaves out is filled in.
  const { games, filling } = useRecentGames(recent.data?.games?.games, null);
  const play = useMemo(() => myPlay(puuid ?? "", own?.details ?? [], games), [puuid, own, games]);
  const points = mastery.data ?? NO_MASTERY;
  const top = useMemo(
    () => topChampions(play, points, (champions ?? []).filter((c) => favorites.includes(c.id)).map((c) => Number(c.key))),
    [play, points, champions, favorites],
  );
  const answered = (q: { data: unknown; error: string | null }) => q.data !== undefined || !!q.error;
  return { play, top, ready: !!own && answered(recent) && !filling && answered(mastery) };
}
