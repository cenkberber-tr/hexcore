import { useCallback, useMemo } from "react";
import type { ChatMe, CurrentSummoner, SummonerProfile } from "@/lib/types";
import type { ProfileSnapshot } from "@/stores/profileHistory";
import { useLcuQuery } from "./useLcuQuery";

/** The live profile (icon, background, status, availability) as one snapshot. */
export function useCurrentProfile() {
  const meQ = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const profileQ = useLcuQuery<SummonerProfile>("/lol-summoner/v1/current-summoner/summoner-profile", {
    refetchOn: ["/lol-summoner/v1/current-summoner"],
  });
  const chatQ = useLcuQuery<ChatMe>("/lol-chat/v1/me", { refetchOn: ["/lol-chat/v1/me"] });

  const current: ProfileSnapshot | null = useMemo(() => {
    if (!meQ.data || !profileQ.data || !chatQ.data) return null;
    return {
      // The chat icon is what others see; it equals the profile icon unless an
      // unowned icon was applied to chat only.
      iconId: chatQ.data.icon || meQ.data.profileIconId,
      backgroundSkinId: profileQ.data.backgroundSkinId,
      statusMessage: chatQ.data.statusMessage ?? "",
      availability: chatQ.data.availability,
    };
  }, [meQ.data, profileQ.data, chatQ.data]);

  const { refetch: r1 } = meQ;
  const { refetch: r2 } = profileQ;
  const { refetch: r3 } = chatQ;
  const refetch = useCallback(async () => {
    await Promise.all([r1(), r2(), r3()]);
  }, [r1, r2, r3]);

  return { me: meQ.data, current, error: meQ.error ?? profileQ.error ?? chatQ.error, refetch };
}
