// Sending a friend request. By the player's own id wherever it is known: a Riot ID can be an old one (the
// client goes on naming a player as before while it stays open), and the client answers "done" to a
// request by name even when it reaches nobody. Afterwards the client's list says whether it went out.
import { lcu, LcuError } from "@/lib/lcu";
import type { FriendRequest } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export const FRIEND_REQUESTS = "/lol-chat/v2/friend-requests";
/** The client's ids; OP.GG's and U.GG's are others. */
const CLIENT_PUUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;

export interface RequestIo {
  get: <T>(path: string) => Promise<T>;
  post: (path: string, body?: unknown) => Promise<unknown>;
}
export interface Wanted {
  puuid?: string;
  gameName: string;
  tagLine: string;
}

/** Looks for the request in the client's list, which follows a moment later. */
const TRIES = 5;
const GAP_MS = 500;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * `name`: who it went to, by the name they have now. `listed`: the client shows it as sent (or they are
 * a friend already, having asked you too); false when it never did.
 */
export async function sendFriendRequest(who: Wanted, io: RequestIo = lcu, wait = pause): Promise<{ name: string; listed: boolean }> {
  let puuid = who.puuid && CLIENT_PUUID.test(who.puuid) ? who.puuid : undefined;
  if (!puuid) {
    try {
      puuid = (await io.get<{ puuid?: string }>(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(who.gameName)}&tagLine=${encodeURIComponent(who.tagLine)}`)).puuid || undefined;
    } catch (e) {
      if (e instanceof LcuError && e.status === 404) throw new Error(t("Nobody has this Riot ID now. They may have changed their name."));
      // The lookup itself is down: the name has to do.
    }
  }
  const typed = `${who.gameName}#${who.tagLine}`;
  const byName = { gameName: who.gameName, tagLine: who.tagLine };
  try {
    await io.post(FRIEND_REQUESTS, puuid ? { puuid } : byName);
  } catch (e) {
    // A client that wants the name.
    if (!puuid || !(e instanceof LcuError) || e.status !== 400) throw e;
    await io.post(FRIEND_REQUESTS, byName);
  }
  const same = (r: { puuid: string; gameName?: string; tagLine?: string | null; gameTag?: string }) => (puuid ? r.puuid === puuid : `${r.gameName}#${r.tagLine ?? r.gameTag}`.toLowerCase() === typed.toLowerCase());
  const nameOf = (r: { gameName?: string; tagLine?: string | null; gameTag?: string }) => (r.gameName ? `${r.gameName}#${r.tagLine ?? r.gameTag ?? ""}`.replace(/#$/, "") : typed);
  for (let i = 0; i < TRIES; i++) {
    if (i) await wait(GAP_MS);
    const [requests, friends] = await Promise.all([io.get<FriendRequest[]>(FRIEND_REQUESTS).catch(() => null), io.get<{ puuid: string; gameName: string; gameTag: string }[]>("/lol-chat/v1/friends").catch(() => null)]);
    const hit = (Array.isArray(requests) ? requests : []).find((r) => r.direction === "out" && same(r)) ?? (Array.isArray(friends) ? friends : []).find(same);
    if (hit) return { name: nameOf(hit), listed: true };
  }
  return { name: typed, listed: false };
}

/** Says what became of a friend request. */
export function saySent({ name, listed }: { name: string; listed: boolean }) {
  if (listed) notify.success(t("Friend request sent"), name);
  else notify.info(t("The request may not have arrived"), t("The client accepted it but doesn't list it as sent: {name}", { name }));
}
