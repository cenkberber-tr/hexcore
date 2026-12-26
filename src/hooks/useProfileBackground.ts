// A player's profile background as the client shows it: the skin they chose,
// or, when they never chose one (the profile has 0 or no background), the
// default splash of their highest-mastery champion.
import { useLcuQuery } from "@/hooks/useLcuQuery";

/** `backgroundSkinId` from the profile (undefined while it loads); `puuid` null for yourself. */
export function useProfileBackground(puuid: string | null, backgroundSkinId: number | undefined, loaded: boolean): number | undefined {
  const needDefault = loaded && !backgroundSkinId;
  const path = !needDefault
    ? null
    : puuid
      ? `/lol-champion-mastery/v1/${encodeURIComponent(puuid)}/champion-mastery`
      : "/lol-champion-mastery/v1/local-player/champion-mastery";
  const { data } = useLcuQuery<{ championId: number; championPoints: number }[]>(path, { keep: puuid === null, retry: false });
  if (backgroundSkinId) return backgroundSkinId;
  const top = data?.reduce<{ championId: number; championPoints: number } | null>((a, m) => (!a || m.championPoints > a.championPoints ? m : a), null);
  return top ? top.championId * 1000 : undefined;
}
