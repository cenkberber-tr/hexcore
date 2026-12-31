// The light on your crest and on your player card: something came that Customize Your Identity shows as
// new (the client's "hasUnreadNotifications", rcp-fe-lol-profiles). Icons, titles and banners have
// notices of their own; a challenge is new when its level went up after the tokens were last looked at.
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu } from "@/lib/lcu";

export interface Notice {
  id: number;
  itemId: number;
  type: string;
  acknowledged: boolean;
}
export const unread = (list: Notice[] | undefined | null) => (Array.isArray(list) ? list : []).filter((n) => n.type === "CREATE" && !n.acknowledged);

/** `seen`: when the tokens were last looked at; without it nothing counts, as in the client. */
export const tokensAreNew = (seen: number | undefined, ...levelUps: (number | undefined | null)[]) => !!seen && levelUps.some((at) => !!at && at > seen);

const PREFS = "/lol-settings/v2/account/LCUPreferences";
/** The client's own setting for collection notices turns these lights off, too. */
export const NOTICES_OFF = `${PREFS}/lol-notifications`;
const TOKENS = `${PREFS}/lol-customizer-tokens`;
const SAVED = `${PREFS}/lol-challenges-latest-level-up`;
const LATEST = "/lol-challenges/v1/latest-challenge-level-up";
const notices = (type: string) => `/lol-inventory/v1/notifications/${type}`;

const live = (path: string) => ({ refetchOn: [path], retry: false });

interface Saved<T> {
  data?: T | null;
}

/** Opening Customize Your Identity puts the light out, as in the client; its tabs keep theirs until they are looked at. */
export async function identityOpened(): Promise<void> {
  const read = <T,>(path: string) => lcu.get<Saved<T>>(path).catch(() => null);
  const [seen, saved] = await Promise.all([read<{ lastVisitTime?: number }>(TOKENS), read<{ lastLevelUpTime?: number }>(SAVED)]);
  if (tokensAreNew(seen?.data?.lastVisitTime, saved?.data?.lastLevelUpTime)) await lcu.put(SAVED, { schemaVersion: 1, data: { lastLevelUpTime: 0 } }).catch(() => undefined);
}

export function useIdentityNews(): boolean {
  const off = useLcuQuery<Saved<{ disableCollectionsNotifications?: boolean }>>(NOTICES_OFF, live(NOTICES_OFF));
  const on = !off.loading && !off.data?.data?.disableCollectionsNotifications;
  const ask = (path: string) => (on ? path : null);
  const icons = useLcuQuery<Notice[]>(ask(notices("SUMMONER_ICON")), live(notices("SUMMONER_ICON"))).data;
  const titles = useLcuQuery<Notice[]>(ask(notices("ACHIEVEMENT_TITLE")), live(notices("ACHIEVEMENT_TITLE"))).data;
  const banners = useLcuQuery<Notice[]>(ask(notices("REGALIA_BANNER")), live(notices("REGALIA_BANNER"))).data;
  const seen = useLcuQuery<Saved<{ lastVisitTime?: number }>>(ask(TOKENS), live(TOKENS)).data?.data?.lastVisitTime;
  const saved = useLcuQuery<Saved<{ lastLevelUpTime?: number }>>(ask(SAVED), live(SAVED)).data?.data?.lastLevelUpTime;
  const latest = useLcuQuery<number>(ask(LATEST), live(LATEST)).data;
  return on && ([icons, titles, banners].some((l) => unread(l).length > 0) || tokensAreNew(seen, saved, typeof latest === "number" ? latest : undefined));
}
