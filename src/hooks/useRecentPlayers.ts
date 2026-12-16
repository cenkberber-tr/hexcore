import { useMemo } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { recentPlayers, type RecentPlayer } from "@/lib/recentPlayers";

const RECENT = "/lol-match-history/v1/recently-played-summoners";
const BLOCKED = "/lol-chat/v1/blocked-players";
/** Riot can turn the list off in each of the two places it shows. */
const OFF = "/lol-client-config/v3/client-config/lol.client_settings.match_history.recently_played_summoners";

const listOf = <T,>(v: T[] | undefined | null): T[] => (Array.isArray(v) ? v : []);

/**
 * The players of your last games who can be asked: never those you blocked, nor `hidden` (puuids;
 * pass a stable set). Asked for only while `open`, each time anew, as the client does.
 */
export function useRecentPlayers(place: "friend_finder" | "invite_dialog", open: boolean, hidden: ReadonlySet<string>) {
  const off = useLcuQuery<boolean>(open ? `${OFF}.${place}_disabled` : null, { retry: false });
  const { data, loading } = useLcuQuery<RecentPlayer[]>(open ? RECENT : null, { retry: false, refetchOn: [RECENT] });
  const { data: honors } = useLcuQuery<{ puuid?: string }[]>(open ? "/lol-honor-v2/v1/recognition-history" : null, { retry: false });
  const { data: blocked, refetch: refetchBlocked } = useLcuQuery<{ puuid: string }[]>(open ? BLOCKED : null, { retry: false, refetchOn: [BLOCKED] });
  const isOff = off.data === true;
  const players = useMemo(() => {
    const out = new Set(hidden);
    for (const b of listOf(blocked)) out.add(b.puuid);
    return recentPlayers(isOff ? [] : listOf(data), out, new Set(listOf(honors).flatMap((h) => (h.puuid ? [h.puuid] : []))));
  }, [data, honors, blocked, hidden, isOff]);
  return { ...players, loading: loading && !data, refetchBlocked };
}
