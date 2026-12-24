// "Most played champion as background": the champion you played most in your last 20 games is put
// behind your profile. The client only does this for players who never chose a background.
import { lcu } from "@/lib/lcu";
import type { SummonerProfile } from "@/lib/types";

/** The champion played most; a tie goes to the more recent one (games come newest first). */
export function mostPlayedChampion(games: { championId: number }[]): number | null {
  const n = new Map<number, number>();
  for (const g of games) if (g.championId > 0) n.set(g.championId, (n.get(g.championId) ?? 0) + 1);
  let best: number | null = null;
  for (const [id, count] of n) if (best === null || count > n.get(best)!) best = id;
  return best;
}

/** The skin to put on, or null when the background already shows that champion (any skin of it). */
export function backgroundFor(championId: number | null, current: number | undefined): number | null {
  if (!championId || Math.floor((current ?? 0) / 1000) === championId) return null;
  return championId * 1000;
}

/** Applies it; true when the background changed. */
export async function applyMostPlayedBackground(): Promise<boolean> {
  const [history, profile] = await Promise.all([
    lcu.get<{ games?: { games?: { gameCreation?: number; participants?: { championId: number }[] }[] } }>("/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=19"),
    lcu.get<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile"),
  ]);
  const games = [...(history.games?.games ?? [])].sort((a, b) => (b.gameCreation ?? 0) - (a.gameCreation ?? 0));
  const skin = backgroundFor(mostPlayedChampion(games.map((g) => ({ championId: g.participants?.[0]?.championId ?? 0 }))), profile.backgroundSkinId);
  if (skin === null) return false;
  await lcu.post("/lol-summoner/v1/current-summoner/summoner-profile", { key: "backgroundSkinId", value: skin });
  return true;
}
