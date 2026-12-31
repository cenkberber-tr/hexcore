// Item advice for champion select: this patch's starter, core items and boots for your champion
// (against your lane opponent when it is known; see champBuild.ts), plus situational items for the
// enemy team: armor into an AD-heavy team, magic resist into AP, anti-heal into healing,
// penetration into tanks. The advice can be written to the client as an item set, so it shows in
// the in-game shop: only the set named after the app is ever written, the player's own sets stay.
import { analyzeTeam } from "./champRecommend";
import { pickBest, type BuildOption, type ChampBuild } from "./champBuild";
import type { DDChampion } from "./ddragon";
import type { DDItem } from "./items";
import { changeItemSets, type ItemSet, type ItemSetBlock } from "./itemSets";
import { formatDecimal } from "@/lib/format";

/** Champions whose healing makes anti-heal worth buying (Data Dragon ids). */
const HEALERS = new Set([
  "Aatrox", "Briar", "DrMundo", "Fiddlesticks", "Illaoi", "Kayn", "Maokai", "Nami", "Olaf", "Renekton", "Seraphine",
  "Sona", "Soraka", "Swain", "Sylas", "Trundle", "Vladimir", "Volibear", "Warwick", "Yuumi", "Zac", "Milio", "Gwen",
  "Darius", "Belveth", "Viego", "Samira", "Yunara",
]);

export type SituationalReason = "ad" | "ap" | "heal" | "tanks";

export interface ItemAdvice {
  starter: number[];
  core: number[];
  boots: number | null;
  situational: { id: number; reason: SituationalReason }[];
  /** Win rate and pick rate of the core trio (0..1). */
  coreWinRate?: number;
  corePickRate?: number;
  /** Set when the items are for this lane opponent. */
  opponentId?: number;
}

const winRate = (o: BuildOption<unknown>) => (o.play > 0 ? o.win / o.play : 0);
const isAntiHeal = (it: DDItem) => /grievous|ağır yara/i.test(it.description);

export function adviseItems(build: ChampBuild, enemyIds: number[], ddById: Map<number, DDChampion>, items: Record<string, DDItem>): ItemAdvice {
  const starter = pickBest(build.starter, 0.05);
  const core = pickBest(build.core, 0.03);
  const boots = pickBest(build.boots, 0.05);
  const coreIds = new Set(core?.value ?? []);
  const enemy = analyzeTeam(enemyIds, ddById);
  const healers = enemyIds.filter((id) => HEALERS.has(ddById.get(id)?.id ?? "")).length;

  // Situational: the champion's own late items (so they suit it), the best of each kind the
  // enemy team calls for.
  const late = build.lastItems
    .filter((o) => o.value.length === 1 && !coreIds.has(o.value[0]!) && items[String(o.value[0])])
    .sort((a, b) => winRate(b) * Math.min(1, b.pickRate * 10) - winRate(a) * Math.min(1, a.pickRate * 10));
  const situational: ItemAdvice["situational"] = [];
  const add = (reason: SituationalReason, test: (it: DDItem) => boolean) => {
    const hit = late.find((o) => test(items[String(o.value[0])]!) && !situational.some((s) => s.id === o.value[0]));
    if (hit) situational.push({ id: hit.value[0]!, reason });
  };
  const n = enemyIds.length;
  if (n > 0) {
    if (enemy.adCount >= 3 || enemy.adCount >= enemy.apCount + 2) add("ad", (it) => it.tags.includes("Armor"));
    if (enemy.apCount >= 3 || enemy.apCount >= enemy.adCount + 2) add("ap", (it) => it.tags.includes("SpellBlock"));
    if (healers > 0) add("heal", isAntiHeal);
    if (enemy.frontlineCount >= 2) add("tanks", (it) => it.tags.includes("ArmorPenetration") || it.tags.includes("MagicPenetration"));
  }

  return {
    starter: starter?.value ?? [],
    core: core?.value ?? [],
    boots: boots?.value[0] ?? null,
    situational,
    coreWinRate: core ? winRate(core) : undefined,
    corePickRate: core?.pickRate,
    opponentId: build.matchup?.opponentId,
  };
}

export const APP_ITEM_SET = "Hexcore";

/**
 * Write the advice as the app's item set for this champion (the client shows it in the in-game
 * shop). The whole list is sent back with only the app's set replaced.
 */
export async function writeItemSet(
  summonerId: number,
  championId: number,
  mapId: number,
  advice: ItemAdvice,
  labels: { starter: string; core: string; boots: string; situational: string },
): Promise<void> {
  const block = (type: string, ids: number[]): ItemSetBlock => ({
    type,
    items: ids.map((id) => ({ id: String(id), count: 1 })),
    hideIfSummonerSpell: "",
    showIfSummonerSpell: "",
  });
  const blocks = [
    advice.starter.length ? block(labels.starter, advice.starter) : null,
    advice.core.length ? block(labels.core, advice.core) : null,
    advice.boots ? block(labels.boots, [advice.boots]) : null,
    advice.situational.length ? block(labels.situational, advice.situational.map((s) => s.id)) : null,
  ].filter((b): b is ItemSetBlock => b !== null);
  if (blocks.length === 0) throw new Error("no items");
  await changeItemSets(summonerId, (sets) => {
    const mine: ItemSet = {
      uid: sets.find((s) => s.title === APP_ITEM_SET)?.uid ?? crypto.randomUUID(),
      title: APP_ITEM_SET,
      type: "custom",
      map: "any",
      mode: "any",
      sortrank: 0,
      startedFrom: "blank",
      associatedChampions: [championId],
      associatedMaps: [mapId],
      preferredItemSlots: [],
      blocks,
    };
    return [...sets.filter((s) => s.title !== APP_ITEM_SET), mine];
  });
}

/**
 * A champion's items this patch as the blocks of a set of its own: the best start, core and boots,
 * then the other common core items and the late ones, best first. `sold` leaves out what the shop
 * no longer has. The core's name carries its win rate.
 */
export function recommendedBlocks(
  build: Pick<ChampBuild, "starter" | "core" | "boots" | "lastItems">,
  sold: (id: number) => boolean,
  labels: { starter: string; core: string; boots: string; others: string; late: string; rate: (percent: string) => string },
): ItemSetBlock[] {
  const out: ItemSetBlock[] = [];
  const block = (type: string, ids: number[]) => {
    const counts = new Map<number, number>();
    for (const id of ids.filter(sold)) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (counts.size) out.push({ type, items: [...counts].map(([id, count]) => ({ id: String(id), count })), hideIfSummonerSpell: "", showIfSummonerSpell: "" });
  };
  const starter = pickBest(build.starter, 0.05);
  const core = pickBest(build.core, 0.03);
  const coreIds = new Set(core?.value ?? []);
  // Best first: the best is taken out again and again, so each list is ranked as pickBest ranks.
  const ranked = (list: BuildOption<number[]>[], minPick: number) => {
    const left = list.filter((o) => o.pickRate >= minPick);
    const ids: number[] = [];
    while (left.length) {
      const best = pickBest(left, 0)!;
      left.splice(left.indexOf(best), 1);
      ids.push(...best.value);
    }
    return [...new Set(ids)];
  };
  const bootIds = ranked(build.boots, 0.03).slice(0, 3);
  const others = ranked(build.core, 0.01).filter((id) => !coreIds.has(id) && !bootIds.includes(id)).slice(0, 5);
  const late = ranked(build.lastItems, 0.01).filter((id) => !coreIds.has(id) && !bootIds.includes(id) && !others.includes(id)).slice(0, 10);
  block(labels.starter, starter?.value ?? []);
  block(core && core.play > 0 ? `${labels.core} (${labels.rate(formatDecimal(winRate(core) * 100, 1))})` : labels.core, core?.value ?? []);
  block(labels.boots, bootIds);
  block(labels.others, others);
  block(labels.late, late);
  return out;
}
