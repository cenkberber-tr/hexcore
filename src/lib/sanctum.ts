// The Sanctum's rules, as the client's loot plugin has them: how the drop table is put together
// from a banner's odds, what a roll's node ids stand for, and how far the guaranteed reward is.

export interface SanctumDrop {
  nodeId: string;
  itemInstanceId: string;
  /** ENTITLEMENT or CURRENCY. */
  type: string;
  quantity: number;
  /** Percent. */
  odds: number;
  /** 1 S, 2 A, 3 B. */
  tier: number;
  isChaseItem: boolean;
  /** Drops with the same parent come together. */
  bundleParentNodeId: string;
  /** Currency that comes on top of the item. */
  bundledCurrencyNodeIds: string[];
}

export interface SanctumTier {
  odds: number;
  tier: number;
  mainDrops: SanctumDrop[];
  /** What comes instead once everything in the tier is owned. */
  fallbackDrops: SanctumDrop[];
}

export interface SanctumOdds {
  bannerId: string;
  sTierRewards: SanctumTier;
  aTierRewards: SanctumTier;
  bTierRewards: SanctumTier;
  nodeIdToDropDetailsMap: Record<string, SanctumDrop>;
}

export interface SanctumBanner {
  id: string;
  bannerSkin: { id: number; name: string; rarity: string };
  bannerBackgroundTexture: string;
  bannerBackgroundParallax: string;
  bannerChaseAnimationWebmPath: string;
  bannerChaseAnimationParallax: string;
  skinIntroAnimationPath: string;
  chaseCelebrationIntroAnimationPath: string;
  chasePityCounter: { id: string } | null;
  chasePityThreshold: number;
  highlightPityThreshold: number;
  pityCounter?: { amount: number } | null;
  sanctumRollVideos?: Record<string, string>;
  /** Seconds. */
  startDate: number;
  endDate: number;
}

/** What an item id stands for (looked up in the client's game data). */
export interface SanctumContent {
  kind: string;
  id: number;
  name: string;
  image?: string;
}

export const MYTHIC_ESSENCE_ID = "8ce03930-7079-5e3f-a49b-d4721b00dbb3";

export interface SanctumReward {
  key: string;
  /** skin, chroma, icon, emote, banner, currency… ("item" when the game data doesn't know it). */
  kind: string;
  id: number;
  name: string;
  image?: string;
  itemId: string;
  quantity: number;
  odds: number;
  tier: number;
  owned: boolean;
  chase: boolean;
  /** Mythic Essence that comes with it. */
  bonus: number;
  /** The rest of its bundle. */
  bundled: SanctumReward[];
}

export type Lookup = (itemInstanceId: string) => SanctumContent | undefined;
export type IsOwned = (content: SanctumContent) => boolean;

/** Paths the server leaves empty come as the bare asset folder. */
export const sanctumPath = (path: string | undefined | null, ending = ""): string | null => (path && /\.\w+$/.test(path) && path.toLowerCase().endsWith(ending) ? path : null);

function toReward(d: SanctumDrop, look: Lookup, owns: IsOwned): SanctumReward {
  const content = d.type === "CURRENCY" ? undefined : look(d.itemInstanceId);
  return {
    key: d.nodeId,
    kind: d.type === "CURRENCY" ? "currency" : (content?.kind ?? "item"),
    id: content?.id ?? 0,
    name: content?.name ?? "",
    image: content?.image,
    itemId: d.itemInstanceId,
    quantity: d.quantity,
    odds: d.odds,
    tier: d.tier,
    owned: content !== undefined && owns(content),
    chase: d.isChaseItem,
    bonus: 0,
    bundled: [],
  };
}

const bonusOf = (drops: (SanctumDrop | undefined)[]) => drops.reduce((n, d) => n + (d?.itemInstanceId === MYTHIC_ESSENCE_ID ? d.quantity : 0), 0);

/** The one a bundle is shown as: its skin, else its chroma, else whatever is first. */
const leadOf = (list: SanctumReward[]) => list.find((r) => r.kind === "skin") ?? list.find((r) => r.kind === "chroma") ?? list[0]!;

/** One part of the drop table: currency first, then what isn't owned, the likelier first. */
export function tableOf(drops: SanctumDrop[], odds: SanctumOdds, look: Lookup, owns: IsOwned): SanctumReward[] {
  const out: SanctumReward[] = [];
  const bundles = new Map<string, SanctumReward[]>();
  for (const d of drops) {
    const r = toReward(d, look, owns);
    r.bonus = bonusOf(d.bundledCurrencyNodeIds.map((id) => odds.nodeIdToDropDetailsMap[id]));
    // The S tier shows every part of its bundle; the others show the bundle as one.
    if (!d.bundleParentNodeId || d.tier === 1) out.push(r);
    else bundles.set(d.bundleParentNodeId, [...(bundles.get(d.bundleParentNodeId) ?? []), r]);
  }
  for (const list of bundles.values()) {
    const lead = leadOf(list);
    out.push({ ...lead, bundled: list.filter((r) => r !== lead) });
  }
  const money = (r: SanctumReward) => (r.kind === "currency" ? 0 : 1);
  return out.sort((a, b) => money(a) - money(b) || (money(a) === 0 ? a.quantity - b.quantity : Number(a.owned) - Number(b.owned) || b.odds - a.odds));
}

/**
 * The cards a roll shows. The server answers with every node that came out: a bundle's parts and
 * the essence that comes with an item are drawn on one card, so there is one card per roll.
 */
export function rollCards(nodeIds: string[], quantity: number, odds: SanctumOdds, look: Lookup, owns: IsOwned): SanctumReward[] {
  const drops = nodeIds.map((id) => odds.nodeIdToDropDetailsMap[id]).filter((d): d is SanctumDrop => !!d);
  if (drops.length <= quantity) return drops.map((d) => toReward(d, look, owns));
  const extras = new Set(drops.flatMap((d) => d.bundledCurrencyNodeIds));
  const loose = drops.filter((d) => extras.has(d.nodeId));
  const cards: SanctumReward[] = [];
  const bundles = new Map<string, SanctumReward[]>();
  for (const d of drops) {
    if (extras.has(d.nodeId)) continue;
    const r = toReward(d, look, owns);
    if (d.bundleParentNodeId) {
      const had = bundles.get(d.bundleParentNodeId);
      if (had) had.push(r);
      else bundles.set(d.bundleParentNodeId, [r]);
      continue;
    }
    // Each extra belongs to one card: two of the same icon take one each.
    const mine = d.bundledCurrencyNodeIds.flatMap((id) => {
      const n = loose.findIndex((x) => x.nodeId === id);
      return n < 0 ? [] : loose.splice(n, 1);
    });
    r.bonus = bonusOf(mine);
    cards.push(r);
  }
  for (const list of bundles.values()) {
    // A bundle that came twice has every part twice: one card for each time.
    const times = Math.max(1, list.filter((r) => r.key === list[0]!.key).length);
    const parts = list.filter((r, n) => list.findIndex((x) => x.key === r.key) === n);
    const lead = leadOf(parts);
    for (let n = 0; n < times; n++) cards.push({ ...lead, bundled: parts.filter((r) => r !== lead) });
  }
  return [...cards, ...loose.map((d) => toReward(d, look, owns))];
}

export const bestTier = (cards: SanctumReward[]) => cards.reduce((best, c) => Math.min(best, c.tier), 3);

/** The client's name for the clip a roll opens with. */
export const introKey = (cards: SanctumReward[], many: boolean) => `intro${{ 1: "TierOne", 2: "TierTwo" }[bestTier(cards)] ?? "TierThree"}${many ? "Multi" : ""}WebmPath`;

/** Rolls until the S-tier reward is certain (1: the next one). */
export const pityLeft = (threshold: number, amount: number) => Math.max(1, threshold - amount);

export interface SparkEntry {
  purchaseLimits?: { ruleId: string; remaining?: number }[];
  purchaseUnits?: { paymentOptions?: { payments?: { finalDelta?: number; delta?: number }[] }[] }[];
}

/** What an Ancient Spark costs and how many more may be bought today; null when it isn't on sale. */
export function sparkOffer(entry: SparkEntry | undefined, limits: Record<string, { availableTokens?: number; refill?: string }> | undefined): { price: number; full: number; left: number; refill: string | null } | null {
  const pay = entry?.purchaseUnits?.[0]?.paymentOptions?.[0]?.payments?.[0];
  // The price is never guessed: without one there is nothing to buy.
  if (!pay?.finalDelta) return null;
  const rule = entry?.purchaseLimits?.[0];
  const limit = rule ? limits?.[rule.ruleId] : undefined;
  return { price: pay.finalDelta, full: pay.delta ?? pay.finalDelta, left: limit?.availableTokens ?? rule?.remaining ?? 0, refill: limit?.refill || null };
}
