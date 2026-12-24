// What The Sanctum's pages read and the two things they can do: roll and buy Ancient Sparks. The
// Debug window's sample stands in for the balance, the counter and both, so nothing is spent.
import { useMemo } from "react";
import { create } from "zustand";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useGameData } from "@/lib/gameData";
import { lcu } from "@/lib/lcu";
import type { IsOwned, Lookup, SanctumBanner, SanctumContent, SanctumOdds, SparkEntry } from "@/lib/sanctum";

const API = "/lol-sanctum/v1";

export const useSanctumSample = create<{ on: boolean; sparks: number; rp: number; amount: number; next: number }>(() => ({ on: false, sparks: 0, rp: 0, amount: 0, next: 0 }));

/** The window that buys Ancient Sparks: how many it starts with, and the roll they are for. */
export const useSparkDialog = create<{ open: boolean; quantity: number; roll: number | null }>(() => ({ open: false, quantity: 1, roll: null }));
export const openSparks = (quantity = 1, roll: number | null = null) => useSparkDialog.setState({ open: true, quantity, roll });

const WALLET = '/lol-inventory/v1/wallet?currencyTypes=["lol_blessing_token","RP"]';
const SPARK = "lol_blessing_token";

/** Ancient Sparks and RP; undefined until the client has said. */
export function useSparks(): { sparks: number | undefined; rp: number | undefined } {
  const sample = useSanctumSample();
  const { data } = useLcuQuery<Record<string, number>>(WALLET, { refetchOn: ["/lol-inventory/v1/wallet"], keep: true });
  return { sparks: sample.on ? sample.sparks : data?.[SPARK], rp: sample.on ? sample.rp : data?.RP };
}

export const useBanners = () => useLcuQuery<SanctumBanner[]>(`${API}/banners`, { refetchOn: [`${API}/banners`], keep: true });
export const useSelectedBanner = () => useLcuQuery<string>(`${API}/banners/selected/id`, { keep: true, retry: false });
/** Remembered by the client, which opens its own page on it too. */
export const rememberBanner = (bannerId: string) => (useSanctumSample.getState().on ? undefined : void lcu.post(`${API}/banners/selected/id`, { bannerId }).catch(() => undefined));
export const useOdds = (banner: string | null) => useLcuQuery<SanctumOdds>(banner && `${API}/banners/${banner}/odds`, { refetchOn: banner ? [`${API}/banners/${banner}/odds`] : [], keep: true });
export const useSparkEntry = (banner: string | null) => useLcuQuery<SparkEntry>(banner && `${API}/banners/${banner}/token-catalog-entry`, { refetchOn: [`${API}/purchases`], keep: true });
export const useSparkLimits = () => useLcuQuery<Record<string, { availableTokens?: number; refill?: string }>>(`${API}/velocity-limits`, { refetchOn: [`${API}/velocity-limits`, `${API}/purchases`], keep: true });

/** How many rolls since the last guaranteed reward. */
export function usePity(counter: string | undefined): number | undefined {
  const sample = useSanctumSample();
  const { data } = useLcuQuery<{ amount?: number }>(counter ? `${API}/counters/${counter}` : null, { refetchOn: counter ? [`${API}/counters/${counter}`, `${API}/purchases`] : [], keep: true });
  return sample.on ? sample.amount : data?.amount;
}

/* ---------------------------------------------------------------- */
/* What an item id is, and whether it is owned                       */

const INVENTORY: Record<string, string> = { skin: "CHAMPION_SKIN", chroma: "CHAMPION_SKIN", icon: "SUMMONER_ICON", emote: "EMOTE", banner: "REGALIA_BANNER" };

type Named = { id: number; name: string; contentId?: string };

export function useContents(): { look: Lookup; ready: boolean } {
  const { data: skins } = useGameData<Record<string, Named & { tilePath?: string; chromas?: (Named & { chromaPath?: string })[] }>>("skins.json");
  const { data: icons } = useGameData<{ id: number; title: string; imagePath?: string; contentId?: string }[]>("summoner-icons.json");
  const { data: emotes } = useGameData<(Named & { inventoryIcon?: string })[]>("summoner-emotes.json");
  const { data: regalia } = useGameData<Record<string, { id: string; idSecondary?: string; localizedName: string; assetPath?: string; contentId?: string; regaliaType: string }>>("regalia.json");
  const look = useMemo<Lookup>(() => {
    const all = new Map<string, SanctumContent>();
    for (const x of icons ?? []) if (x.contentId) all.set(x.contentId, { kind: "icon", id: x.id, name: x.title, image: x.imagePath });
    for (const x of emotes ?? []) if (x.contentId) all.set(x.contentId, { kind: "emote", id: x.id, name: x.name, image: x.inventoryIcon });
    for (const x of Object.values(regalia ?? {})) if (x.contentId && /banner/i.test(x.regaliaType)) all.set(x.contentId, { kind: "banner", id: Number(x.id), name: x.localizedName, image: x.assetPath });
    for (const x of Object.values(skins ?? {})) {
      if (x.contentId) all.set(x.contentId, { kind: "skin", id: x.id, name: x.name, image: x.tilePath });
      for (const c of x.chromas ?? []) if (c.contentId) all.set(c.contentId, { kind: "chroma", id: c.id, name: c.name, image: c.chromaPath });
    }
    return (id) => all.get(id);
  }, [skins, icons, emotes, regalia]);
  return { look, ready: !!skins && !!icons && !!emotes };
}

/** Parts the game data has no list for (titles, skin borders), asked of the client one by one. */
const asked = new Map<string, Promise<SanctumContent | null>>();
export function askContent(id: string): Promise<SanctumContent | null> {
  let answer = asked.get(id);
  if (!answer) {
    answer = lcu
      .get<{ gipItemId?: number; gipName?: string; gipImage?: string; gipInventoryType?: string }>(`/lol-game-data-inventory/v1/items/contentIds/${id}`)
      .then((x) => (x.gipName ? { kind: (x.gipInventoryType ?? "item").toLowerCase(), id: x.gipItemId ?? 0, name: x.gipName, image: x.gipImage } : null))
      .catch(() => null);
    asked.set(id, answer);
  }
  return answer;
}

type Owned = { itemId: number; ownershipType: string }[];
const inventory = (type: string) => `/lol-inventory/v2/inventory/${type}`;

export function useOwned(): IsOwned {
  const opts = { refetchOn: ["/lol-inventory/"], keep: true };
  const skins = useLcuQuery<Owned>(inventory("CHAMPION_SKIN"), opts).data;
  const icons = useLcuQuery<Owned>(inventory("SUMMONER_ICON"), opts).data;
  const emotes = useLcuQuery<Owned>(inventory("EMOTE"), opts).data;
  const banners = useLcuQuery<Owned>(inventory("REGALIA_BANNER"), opts).data;
  return useMemo(() => {
    const ids = (list: Owned | undefined) => new Set((list ?? []).filter((x) => x.ownershipType === "OWNED").map((x) => x.itemId));
    const sets: Record<string, Set<number>> = { CHAMPION_SKIN: ids(skins), SUMMONER_ICON: ids(icons), EMOTE: ids(emotes), REGALIA_BANNER: ids(banners) };
    return (c) => c.id > 0 && !!sets[INVENTORY[c.kind] ?? ""]?.has(c.id);
  }, [skins, icons, emotes, banners]);
}

/* ---------------------------------------------------------------- */
/* Rolling and buying                                                */

/** The request was taken but its result never came: it may still go through, so it isn't a failure. */
export class StillPending extends Error {}

const LIMIT_MS = 15_000;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function finished(id: string): Promise<{ rollResultNodeIds?: string[] }> {
  const until = Date.now() + LIMIT_MS;
  while (Date.now() < until) {
    const p = await lcu.get<{ status?: string; rollResultNodeIds?: string[] }>(`${API}/purchases/${encodeURIComponent(id)}`).catch(() => null);
    if (p?.status === "Success") return p;
    if (p?.status === "Failure") throw new Error("Failure");
    await wait(350);
  }
  throw new StillPending();
}

/** Rolls with sparks already owned; the node ids of what came out. */
export async function roll(bannerId: string, quantity: number, odds: SanctumOdds, threshold: number): Promise<string[]> {
  if (useSanctumSample.getState().on) return sampleRoll(quantity, odds, threshold);
  const id = await lcu.post<string>(`${API}/purchase/roll`, { quantity, bannerId });
  return (await finished(id)).rollResultNodeIds ?? [];
}

/** Buys sparks with RP. */
export async function buySparks(bannerId: string, quantity: number, price: number): Promise<void> {
  if (useSanctumSample.getState().on) {
    await wait(700);
    useSanctumSample.setState((s) => ({ sparks: s.sparks + quantity, rp: s.rp - price * quantity }));
    return;
  }
  await finished(await lcu.post<string>(`${API}/purchase/token`, { quantity, bannerId }));
}

/** The sample: B, B, A, B… from the banner's real table, and the S reward when it is due. */
async function sampleRoll(quantity: number, odds: SanctumOdds, threshold: number): Promise<string[]> {
  await wait(500);
  let { sparks, amount, next } = useSanctumSample.getState();
  const out: string[] = [];
  for (let n = 0; n < quantity; n++, next++) {
    amount++;
    if (amount >= threshold) {
      out.push(...odds.sTierRewards.mainDrops.map((d) => d.nodeId));
      amount = 0;
      continue;
    }
    const pool = next % 3 === 2 ? odds.aTierRewards.mainDrops : odds.bTierRewards.mainDrops;
    const d = pool[(next * 37) % pool.length]!;
    out.push(d.nodeId, ...d.bundledCurrencyNodeIds);
  }
  sparks -= quantity;
  useSanctumSample.setState({ sparks, amount, next });
  return out;
}

export const startSanctumSample = () => useSanctumSample.setState({ on: true, sparks: 12, rp: 6000, amount: 28, next: 0 });
export const stopSanctumSample = () => useSanctumSample.setState({ on: false });
