// "Refresh all shops": sign in to each saved account in turn, save its
// snapshot (rank, wallet, collection, personal Mythic shop) and move on, then
// go back to the account that was signed in at the start. Uses the same
// sign-in as the Accounts page (accounts.login); nothing else is changed.
import { create } from "zustand";
import { accounts, accountErrorCode, mergeSnapshot, snapshotComplete, takeSnapshot, type AccountSnapshot, type SavedAccount } from "./accounts";
import { lcu } from "./lcu";
import { invoke } from "@tauri-apps/api/core";
import { parsePersonalShop, readPersonalShop, realSkinIds } from "./shop";
import { isRealChampionId, isRealSkinId } from "./champions";
import type { RankedEntry, SavedLoot } from "./accounts";
import { loadGameData } from "./gameData";
import { currentLang, t } from "@/i18n";
import type { CurrentSummoner, RegionLocale } from "./types";
import { useConnection } from "@/stores/connection";

export type StepStatus = "waiting" | "running" | "done" | "failed" | "skipped";

export interface RefreshStep {
  id: string;
  name: string;
  /** Its nickname, all that shows of it while account info is hidden. */
  label: string;
  status: StepStatus;
  error?: string;
}

/**
 * "full": League opens for every account and everything is saved (rank,
 * wallet, collection, shop, loot). "shop": the same, read through the Riot
 * Client from Riot's servers without starting League (mythic.rs), much
 * faster. The name stays "shop" for saved state.
 */
export type RefreshMode = "full" | "shop";

interface RefreshStore {
  running: boolean;
  mode: RefreshMode;
  cancelled: boolean;
  steps: RefreshStep[];
  /** Account signed in again at the end, if it's saved. */
  returnTo: string | null;
  finishedAt: number | null;
}

export const useRefreshShops = create<RefreshStore>(() => ({ running: false, mode: "full", cancelled: false, steps: [], returnTo: null, finishedAt: null }));

const nameOf = (a: SavedAccount) => a.label || (a.gameName ? `${a.gameName}#${a.tagLine}` : a.username);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thrown inside a step when Stop is pressed, so the run ends right away instead of after the account. */
class Cancelled extends Error {
  constructor() {
    super("CANCELLED");
  }
}
let onCancel: Array<() => void> = [];

function checkCancelled() {
  if (useRefreshShops.getState().cancelled) throw new Cancelled();
}

/** Resolve with `p`, or reject as soon as Stop is pressed (the backend call finishes on its own). */
function untilCancelled<T>(p: Promise<T>): Promise<T> {
  checkCancelled();
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(new Cancelled());
    onCancel.push(stop);
    p.then(resolve, reject).finally(() => (onCancel = onCancel.filter((f) => f !== stop)));
  });
}

/** Sleep that wakes up early (and throws) when Stop is pressed. */
const wait = (ms: number) => untilCancelled(sleep(ms));

interface LoginSession {
  state?: string;
}

function setStep(id: string, patch: Partial<RefreshStep>) {
  useRefreshShops.setState((s) => ({ steps: s.steps.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
}

/**
 * Wait until League has (re)connected after `epoch` and reports a summoner.
 * A sign-in League itself refused ("An unexpected error occurred while signing
 * in", shown as <unknown player>) never recovers, so give up on it right away.
 */
async function waitForLeague(epoch: number, timeoutMs: number): Promise<CurrentSummoner | null> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const c = useConnection.getState();
    if (c.status.state === "connected" && c.epoch > epoch) {
      const me = await lcu.get<CurrentSummoner>("/lol-summoner/v1/current-summoner").catch(() => null);
      if (me?.puuid) return me;
      const session = await lcu.get<LoginSession>("/lol-login/v1/session").catch(() => null);
      if (session?.state === "ERROR") throw new Error("LEAGUE_LOGIN_ERROR");
    }
    await wait(2000);
  }
  return null;
}

/** The store loads a little after sign-in; retry until the personal shop answers. */
async function waitForShop(timeoutMs: number) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const shop = await readPersonalShop().catch(() => null);
    if (shop?.length) return;
    await wait(3000);
  }
}

/** Captcha / verification code: give up on that account after a minute and go on. */
const VERIFICATION_TIMEOUT_SECS = 60;

async function refreshOne(a: SavedAccount) {
  const epoch = useConnection.getState().epoch;
  await untilCancelled(accounts.login(a.id, VERIFICATION_TIMEOUT_SECS));
  const me = await waitForLeague(epoch, 3 * 60_000);
  if (!me) throw new Error("LEAGUE_TIMEOUT");
  const loginAt = Date.now();
  await waitForShop(60_000);
  const region = await lcu.get<RegionLocale>("/riotclient/region-locale").catch(() => null);
  await accounts.link(a.id, { puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, region: region?.region ?? "" });
  // Only move on once every part (wallet, champions, skins, ranked, shop) has
  // been read; the client loads them one after another after signing in.
  let snap = await takeSnapshot(me, loginAt);
  const end = Date.now() + 90_000;
  while (!snapshotComplete(snap) && Date.now() < end) {
    await wait(3000);
    snap = await takeSnapshot(me, loginAt);
  }
  const prev = (await accounts.list()).find((x) => x.puuid === me.puuid)?.snapshot;
  await accounts.setSnapshot(me.puuid, mergeSnapshot(prev, snap));
  window.dispatchEvent(new Event("accounts-changed"));
  if (!snapshotComplete(snap)) throw new Error("CONTENT_INCOMPLETE");
}

interface LedgeQueue {
  queueType: string;
  tier?: string;
  rank?: string;
  leaguePoints?: number;
  wins?: number;
  losses?: number;
  highestTier?: string;
  highestRank?: string;
  previousSeasonEndTier?: string;
  previousSeasonEndRank?: string;
  previousSeasonHighestTier?: string;
  previousSeasonHighestRank?: string;
}

interface HeadlessShop {
  puuid: string;
  gameName: string;
  tagLine: string;
  platformId: string;
  stores: { data?: unknown[] };
  summoner?: { level?: number; profileIconId?: number } | null;
  ranked?: { queues: LedgeQueue[] } | null;
  inventory?: { CHAMPION?: number[]; CHAMPION_SKIN?: number[] } | null;
  wallet?: { RP?: number; lol_blue_essence?: number; lol_mythic_essence?: number } | null;
  loot?: ServerLoot[] | null;
}

/** One entry of {league_edge}/loot/v2/player/{puuid}/loot. */
interface ServerLoot {
  lootName: string;
  /** What the item is for: a mastery token's champion id, for example. */
  refId?: string;
  count: number;
  lootItemType: string;
}

/**
 * The server's loot list has no names or pictures: they come from game data in
 * the app's language, with the same picture paths the client uses (champion
 * and skin tiles, ward images, the loot plugin's icons). Names left as the id
 * ("CHEST_128") are named by the Accounts page from the loot plugin's texts.
 */
export async function savedLoot(list: ServerLoot[]): Promise<SavedLoot[]> {
  const lang = currentLang();
  const soft = <T>(p: Promise<T>) => p.catch(() => null);
  const [skins, wards, emotes, icons] = await Promise.all([
    soft(loadGameData<Record<string, { id: number; name: string; tilePath?: string }>>("skins.json", lang)),
    soft(loadGameData<{ id: number; name: string; wardImagePath?: string }[]>("ward-skins.json", lang)),
    soft(loadGameData<{ id: number; name: string; inventoryIcon?: string }[]>("summoner-emotes.json", lang)),
    soft(loadGameData<{ id: number; title: string; imagePath?: string }[]>("summoner-icons.json", lang)),
  ]);
  const skin = new Map(Object.values(skins ?? {}).map((x) => [x.id, x]));
  const ward = new Map((wards ?? []).map((x) => [x.id, x]));
  const emote = new Map((emotes ?? []).map((x) => [x.id, x]));
  const icon = new Map((icons ?? []).map((x) => [x.id, x]));
  // The loot plugin's icon, except where the client uses another picture (checked 2026-11-29).
  const OWN_ICON: Record<string, string> = { CHEST_723: "/lol-game-data/assets/ASSETS/Loot/Mystery_Icon_490x490.png" };
  const lootIcon = (id: string) => OWN_ICON[id] ?? `/fe/lol-loot/assets/loot_item_icons/${id.toLowerCase()}.png`;
  // Mastery tokens come as one entry per champion, all named CHAMPION_TOKEN_6
  // (or _7) and told apart by refId (the champion), so those get their own id.
  const shared = new Set(list.filter((l, i) => list.findIndex((x) => x.lootName === l.lootName) !== i).map((l) => l.lootName));
  return list
    // Mastery tokens aren't kept (not wanted on the Accounts page); the server still sends them.
    .filter((l) => l.count > 0 && l.lootItemType !== "CHAMPION_TOKEN")
    .map((l) => {
      const id = Number(l.lootName.match(/_(\d+)$/)?.[1] ?? 0);
      const type = l.lootItemType;
      const lootId = shared.has(l.lootName) && l.refId ? `${l.lootName}-${l.refId}` : l.lootName;
      let name: string | undefined;
      let tilePath: string | undefined;
      if (type === "CHAMPION_TOKEN") {
        // The token's champion: its name and tile, with the token level ("6. Seviye İmgesi").
        const base = skin.get(Number(l.refId) * 1000);
        name = base ? t("{champion} · Mastery {level} token", { champion: base.name, level: id }) : undefined;
        tilePath = base?.tilePath;
      } else if (type.startsWith("CHAMPION")) {
        // The base skin (id × 1000) carries the champion's name and tile.
        const base = skin.get(id * 1000);
        name = base?.name;
        tilePath = base?.tilePath;
      } else if (type.startsWith("SKIN")) {
        name = skin.get(id)?.name;
        tilePath = skin.get(id)?.tilePath;
      } else if (type.startsWith("WARDSKIN")) {
        name = ward.get(id)?.name;
        tilePath = ward.get(id)?.wardImagePath;
      } else if (type.startsWith("EMOTE")) {
        name = emote.get(id)?.name;
        tilePath = emote.get(id)?.inventoryIcon;
      } else if (type.startsWith("SUMMONERICON") || type.startsWith("SUMMONER_ICON")) {
        name = icon.get(id)?.title;
        tilePath = icon.get(id)?.imagePath;
      }
      return { lootId, type, name: name ?? l.lootName, count: l.count, tilePath: tilePath ?? lootIcon(l.lootName) };
    });
}

/**
 * The snapshot from what the servers returned, the same way takeSnapshot reads
 * it from the client. Parts that didn't answer keep their saved value.
 */
async function headlessSnapshot(h: HeadlessShop, prev: AccountSnapshot | undefined): Promise<AccountSnapshot> {
  const shop = await parsePersonalShop(h.stores as Parameters<typeof parsePersonalShop>[0]);
  const base: AccountSnapshot = prev ?? { takenAt: 0, level: 0, profileIconId: 0, ranked: [], wallet: {}, champions: [], skins: [] };
  const next: AccountSnapshot = { ...base, takenAt: Date.now(), shop };
  if (h.summoner?.level) {
    next.level = h.summoner.level;
    next.profileIconId = h.summoner.profileIconId ?? base.profileIconId;
  }
  if (h.ranked) {
    // The servers call the division "rank"; unranked queues have no tier.
    next.ranked = h.ranked.queues.map((q): RankedEntry => ({
      queueType: q.queueType,
      tier: q.tier ?? "",
      division: q.rank ?? "",
      leaguePoints: q.leaguePoints ?? 0,
      wins: q.wins ?? 0,
      losses: q.losses ?? 0,
      previousSeasonEndTier: q.previousSeasonEndTier,
      previousSeasonEndDivision: q.previousSeasonEndRank,
      previousSeasonHighestTier: q.previousSeasonHighestTier,
      previousSeasonHighestDivision: q.previousSeasonHighestRank,
      highestTier: q.highestTier,
      highestDivision: q.highestRank,
    }));
    next.rankedLoaded = true;
  }
  if (h.wallet) next.wallet = { rp: h.wallet.RP ?? base.wallet.rp, be: h.wallet.lol_blue_essence ?? base.wallet.be, me: h.wallet.lol_mythic_essence ?? base.wallet.me };
  if (h.inventory?.CHAMPION?.length) next.champions = h.inventory.CHAMPION.filter(isRealChampionId);
  if (h.inventory?.CHAMPION_SKIN) {
    // Same split as takeSnapshot: no base skins or mode variants, chromas apart.
    const owned = h.inventory.CHAMPION_SKIN.filter(isRealSkinId);
    const real = await realSkinIds().catch(() => null);
    next.skins = real ? owned.filter((id) => real.has(id)) : owned;
    next.chromas = real ? owned.filter((id) => !real.has(id)) : undefined;
    next.skinsLoaded = true;
  }
  if (h.loot) next.loot = await savedLoot(h.loot);
  return next;
}

/** Platform id (TR1, EUW1…) → region name the saved accounts use. */
const PLATFORM_REGION: Record<string, string> = {
  TR1: "TR", EUW1: "EUW", EUN1: "EUNE", NA1: "NA", KR: "KR", JP1: "JP", BR1: "BR", LA1: "LA1", LA2: "LA2",
  OC1: "OC1", RU: "RU", ME1: "ME", SG2: "SG", TW2: "TW", VN2: "VN", PH2: "PH", TH2: "TH",
};

/** Without League: sign the Riot Client in, read shop, rank, wallet and collection from Riot's servers, save them. */
async function refreshShopOnly(a: SavedAccount) {
  await untilCancelled(accounts.login(a.id, VERIFICATION_TIMEOUT_SECS, false));
  // The Riot Client reports "signed in" a moment before its tokens are ready.
  let shop: HeadlessShop | null = null;
  let lastError: unknown = null;
  for (let i = 0; i < 5 && !shop; i++) {
    try {
      shop = await untilCancelled(invoke<HeadlessShop>("mythic_shop_headless"));
    } catch (e) {
      if (e instanceof Cancelled) throw e;
      lastError = e;
      await wait(2000);
    }
  }
  if (!shop) throw lastError ?? new Error("SHOP_READ_FAILED");
  await accounts.link(a.id, { puuid: shop.puuid, gameName: shop.gameName, tagLine: shop.tagLine, region: PLATFORM_REGION[shop.platformId] ?? a.region });
  const prev = (await accounts.list()).find((x) => x.puuid === shop!.puuid)?.snapshot ?? undefined;
  // The loot (and any part the servers didn't answer) stays as it was saved.
  await accounts.setSnapshot(shop.puuid, await headlessSnapshot(shop, prev));
  window.dispatchEvent(new Event("accounts-changed"));
}

export function cancelRefresh() {
  useRefreshShops.setState({ cancelled: true });
  const stops = onCancel;
  onCancel = [];
  stops.forEach((f) => f());
}

export async function refreshAllShops(list: SavedAccount[], currentPuuid: string | null, explain: (e: unknown) => string, mode: RefreshMode = "full") {
  if (useRefreshShops.getState().running) return;
  // Shop only signs in with the saved password (a saved session would start League).
  const usable = list.filter((a) => (mode === "shop" ? a.hasPassword : a.hasPassword || a.hasSession));
  const current = currentPuuid ? usable.find((a) => a.puuid === currentPuuid) : undefined;
  // The signed-in account goes last, so the run ends where it started.
  const order = [...usable.filter((a) => a !== current), ...(current ? [current] : [])];
  useRefreshShops.setState({
    running: true,
    mode,
    cancelled: false,
    finishedAt: null,
    returnTo: current?.id ?? null,
    steps: [
      ...order.map((a) => ({ id: a.id, name: nameOf(a), label: a.label, status: "waiting" as const })),
      ...list.filter((a) => !usable.includes(a)).map((a) => ({ id: a.id, name: nameOf(a), label: a.label, status: "skipped" as const, error: "NO_SIGN_IN" })),
    ],
  });
  try {
    for (const a of order) {
      if (useRefreshShops.getState().cancelled) {
        setStep(a.id, { status: "skipped" });
        continue;
      }
      setStep(a.id, { status: "running" });
      try {
        // The account you started on comes last and opens League again, so the run ends where it began.
        if (mode === "shop" && a !== current) await refreshShopOnly(a);
        else await refreshOne(a);
        setStep(a.id, { status: "done" });
      } catch (e) {
        if (e instanceof Cancelled) {
          setStep(a.id, { status: "skipped" });
          continue;
        }
        setStep(a.id, { status: "failed", error: explain(e) });
        // A running match or a missing Riot Client won't fix itself: stop here.
        const code = accountErrorCode(e)?.code;
        if (code === "GAME_RUNNING" || code === "RIOT_CLIENT_NOT_FOUND") useRefreshShops.setState({ cancelled: true });
      }
    }
  } finally {
    useRefreshShops.setState({ running: false, finishedAt: Date.now() });
  }
}
