// The Debug window's loot: a made-up inventory with every kind of item, whose chests open, shards
// upgrade and milestones pay out here only. Nothing is asked of the client but texts and odds.
import type { MilestoneCounter, MilestoneTrack } from "@/lib/lootRules";
import { lcu } from "@/lib/lcu";
import { t } from "@/i18n";
import type { LootItem, LootRecipe } from "@/lib/types";
import { useLootSample, type CraftResult, type LootApi } from "./api";

const ICONS = "/fe/lol-loot/assets/loot_item_icons";

const base: LootItem = {
  asset: "", count: 1, disenchantLootName: "", disenchantRecipeName: "", disenchantValue: 0, displayCategories: "", isRental: false, itemDesc: "", itemStatus: "NONE",
  localizedName: "", lootId: "", lootName: "", parentStoreItemId: -1, rarity: "DEFAULT", redeemableStatus: "NOT_REDEEMABLE", storeItemId: 0, tags: "", tilePath: "", type: "",
  upgradeEssenceValue: 0, upgradeLootName: "", value: 0,
} as unknown as LootItem;
const make = (lootId: string, more: Partial<LootItem>): LootItem => ({ ...base, lootId, lootName: lootId, ...more });

/** Skins' own art, by id (a champion's is its first skin's). */
let art: Record<string, { tilePath: string; splashPath: string }> = {};
const artFor = (id: number) => ({ tilePath: art[id]?.tilePath ?? "", splashPath: art[id]?.splashPath ?? "" });

const skin = (id: number, count: number, rarity: string, more: Partial<LootItem> = {}): LootItem => {
  const champion = Math.floor(id / 1000);
  const value = rarity === "rarity_legendary" ? 1820 : rarity === "rarity_epic" ? 1350 : 975;
  return make(`CHAMPION_SKIN_RENTAL_${id}`, {
    count, type: "SKIN_RENTAL", isRental: true, storeItemId: id, parentStoreItemId: champion, displayCategories: "SKIN", tags: rarity, value,
    redeemableStatus: "REDEEMABLE_RENTAL", ...artFor(id),
    disenchantRecipeName: "SKIN_RENTAL_disenchant", disenchantLootName: "CURRENCY_cosmetic", disenchantValue: Math.round(value / 5), upgradeEssenceValue: value === 1820 ? 1520 : value === 1350 ? 1050 : 600,
    ...more,
  });
};
const champion = (id: number, count: number, value: number, more: Partial<LootItem> = {}): LootItem =>
  make(`CHAMPION_RENTAL_${id}`, {
    count, type: "CHAMPION_RENTAL", isRental: true, storeItemId: id, displayCategories: "CHAMPION", value, ...artFor(id * 1000),
    disenchantRecipeName: "CHAMPION_RENTAL_disenchant", disenchantLootName: "CURRENCY_champion", disenchantValue: Math.round(value / 5), upgradeEssenceValue: Math.round(value * 0.6),
    ...more,
  });
const thing = (lootId: string, count: number, more: Partial<LootItem>): LootItem => make(lootId, { count, tilePath: `${ICONS}/${lootId.toLowerCase()}.png`, splashPath: `${ICONS}/${lootId.toLowerCase()}.png`, ...more });
const icon = (id: number): LootItem => make(`SUMMONER_ICON_${id}`, { type: "SUMMONERICON", displayCategories: "SUMMONERICON", storeItemId: id, itemDesc: t("Summoner Icon"), redeemableStatus: "REDEEMABLE", tilePath: `/lol-game-data/assets/v1/profile-icons/${id}.jpg`, splashPath: `/lol-game-data/assets/v1/profile-icons/${id}.jpg` });

const start = (): LootItem[] => [
  thing("CHEST_generic", 12, { type: "CHEST", displayCategories: "CHEST", storeItemId: 1 }),
  thing("CHEST_promotion", 14, { type: "CHEST", displayCategories: "CHEST", storeItemId: 1, isNew: true, localizedName: t("Sample chest with milestones"), tilePath: `${ICONS}/chest_generic.png`, splashPath: `${ICONS}/chest_generic.png` }),
  thing("MATERIAL_key", 11, { type: "MATERIAL" }),
  thing("MATERIAL_key_fragment", 10, { type: "MATERIAL" }),
  make("CURRENCY_cosmetic", { type: "CURRENCY", count: 1900 }),
  make("CURRENCY_champion", { type: "CURRENCY", count: 2400 }),
  thing("CURRENCY_mythic", 35, { type: "CURRENCY", displayCategories: "CHEST", tilePath: "/lol-game-data/assets/ASSETS/Loot/Mythic_Essence_490px.png" }),
  skin(103015, 3, "rarity_epic", { isNew: true }),
  skin(99007, 1, "rarity_ultimate", { value: 3250, disenchantValue: 650, upgradeEssenceValue: 2950 }),
  skin(222004, 2, "", { redeemableStatus: "ALREADY_OWNED", itemStatus: "OWNED" }),
  skin(157002, 1, "rarity_epic", { redeemableStatus: "CHAMPION_NOT_OWNED" }),
  skin(84014, 70, "rarity_legendary,legacy"),
  champion(1, 4, 450, { redeemableStatus: "ALREADY_OWNED", itemStatus: "OWNED" }),
  champion(266, 1, 4800, { redeemableStatus: "REDEEMABLE_RENTAL" }),
  champion(887, 2, 6300, { redeemableStatus: "REDEEMABLE_RENTAL", isNew: true }),
  // Always fails: the error window.
  skin(64011, 1, "rarity_epic", { localizedName: "fails" }),
];

const recipe = (recipeName: string, type: string, slots: [string[], number][], more: Partial<LootRecipe> = {}): LootRecipe =>
  ({ recipeName, type, description: "", contextMenuText: "", requirementText: "", crafterName: "", imagePath: "", introVideoPath: "", loopVideoPath: "", outroVideoPath: "", hasVisibleLootOdds: false, singleOpen: false, lootMilestoneIds: [], outputs: [], slots: slots.map(([lootIds, quantity], slotNumber) => ({ lootIds, quantity, slotNumber, tags: "" })), ...more }) as unknown as LootRecipe;

const pool = (): LootItem[] => [skin(103027, 1, "rarity_legendary"), champion(777, 1, 6300), skin(81022, 1, "rarity_epic"), icon(4567), skin(84014, 1, "rarity_legendary,legacy"), thing("CURRENCY_cosmetic", 1, { type: "CURRENCY" })];

const makeTrack = (): MilestoneTrack => ({
  id: "sample",
  endDate: new Date(Date.now() + 9 * 86_400_000).toISOString(),
  repeat: { repeatCount: -1 },
  milestones: [
    { id: "a", threshold: 5, rewards: [{ rewardType: "LOOT_ITEM", quantity: 2, lootItem: thing("CHEST_generic", 1, { type: "CHEST" }) }] },
    { id: "b", threshold: 10, rewards: [{ rewardType: "LOOT_ITEM", quantity: 1, lootItem: skin(81022, 1, "rarity_epic") }, { rewardType: "LOOT_ITEM", quantity: 3, lootItem: thing("MATERIAL_key", 1, { type: "MATERIAL" }) }] },
    { id: "c", threshold: 25, rewards: [{ rewardType: "STORE_CATALOG_ITEM", quantity: 1, lootItem: icon(4567) }] },
  ],
});

export async function startLootSample() {
  art = await lcu.get<typeof art>("/lol-game-data/assets/v1/skins.json");
  const POOL = pool();
  const track = makeTrack();
  let items = start();
  const counter: MilestoneCounter = { counterValue: 3, completedLoops: 1, readyToClaimMilestones: [] };
  let turn = 0;
  const later = <T>(value: T, ms = 500) => new Promise<T>((done) => setTimeout(() => done(value), ms));
  const find = (id: string) => items.find((i) => i.lootId === id);
  const give = (item: LootItem, n: number) => {
    const had = find(item.lootId);
    items = had ? items.map((i) => (i === had ? { ...i, count: i.count + n } : i)) : [...items, { ...item, count: n, isNew: true }];
  };
  const take = (id: string, n: number) => {
    items = items.map((i) => (i.lootId === id ? { ...i, count: i.count - n } : i)).filter((i) => i.count > 0 || i.type === "CURRENCY");
  };
  const publish = () => useLootSample.setState({ items });
  const own = (id: string) => (find(id)?.count ? [id] : []);

  const recipesOf = (id: string): LootRecipe[] => {
    const i = find(id);
    if (id === "CHEST_generic") return [recipe("CHEST_generic_OPEN", "OPEN", [[own(id), 1], [own("MATERIAL_key"), 1]], { crafterName: "open_cm", hasVisibleLootOdds: true })];
    if (id === "CHEST_promotion") return [recipe("CHEST_promotion_OPEN", "OPEN", [[own(id), 1]], { crafterName: "open_cm_promotion", lootMilestoneIds: ["sample"] })];
    if (id === "MATERIAL_key_fragment") return [recipe("MATERIAL_key_fragment_forge", "FORGE", [[own(id), 3]], { outputs: [{ lootName: "MATERIAL_key", quantity: 1 }] as LootRecipe["outputs"] })];
    if (!i) return [];
    const kind = i.type.startsWith("SKIN") ? "SKIN" : "CHAMPION";
    const same = items.filter((x) => x.type === i.type).map((x) => x.lootId);
    return [
      ...(i.redeemableStatus === "CHAMPION_NOT_OWNED" ? [] : [recipe(`${kind}_upgrade`, "UPGRADE", [[[id], 1], [[i.disenchantLootName], i.upgradeEssenceValue]])]),
      recipe(`${kind}_reroll`, "REROLL", [[same, 1], [same, 1], [same, 1]]),
      recipe(i.disenchantRecipeName, "DISENCHANT", [[[id], 1]], { outputs: [{ lootName: i.disenchantLootName, quantity: i.disenchantValue }] as LootRecipe["outputs"] }),
    ];
  };

  const api: LootApi = {
    recipes: (id) => later(recipesOf(id), 120),
    actions: () => later([], 60),
    item: (id) => (find(id) ? later(find(id)!, 60) : Promise.reject(new Error("none"))),
    odds: (name) => lcu.get(`/lol-loot/v1/loot-odds/${name}`),
    async craft(name, body, repeat): Promise<CraftResult | null> {
      await later(null);
      const first = find(body[0]!)!;
      if (first.localizedName === "fails") throw new Error("Sample failure");
      const r = recipesOf(first.lootId).find((x) => x.recipeName === name)!;
      r.slots.forEach((slot, n) => take(body[n]!, slot.quantity * repeat));
      const out: CraftResult = { added: [], redeemed: [] };
      const add = (item: LootItem, n: number) => {
        give(item, n);
        out.added!.push({ deltaCount: n, playerLoot: item });
      };
      if (r.type === "OPEN") {
        for (let n = 0; n < repeat; n++) {
          const got = POOL[turn++ % POOL.length]!;
          if (got.type === "SUMMONERICON") out.redeemed!.push({ deltaCount: 1, playerLoot: got });
          else add(got, got.type === "CURRENCY" ? 270 : 1);
        }
        if (name.includes("promotion")) {
          const was = counter.counterValue;
          counter.counterValue += repeat;
          for (const m of track.milestones) if (m.threshold > was && m.threshold <= counter.counterValue) counter.readyToClaimMilestones.push(m.id);
        }
      } else if (r.type === "DISENCHANT") give(make(first.disenchantLootName, { type: "CURRENCY" }), first.disenchantValue * repeat);
      else if (r.type === "FORGE") add(thing("MATERIAL_key", 1, { type: "MATERIAL" }), repeat);
      else if (r.type === "REROLL") add({ ...skin(145014, 1, "rarity_epic"), lootId: "CHAMPION_SKIN_145014", type: "SKIN", isRental: false }, 1);
      else out.redeemed!.push({ deltaCount: 1, playerLoot: { ...first, isRental: false, type: first.type.replace("_RENTAL", ""), lootId: first.lootId.replace("_RENTAL", "") } });
      publish();
      return out;
    },
    async craftMass(body) {
      await later(null, 700);
      for (const b of body) {
        const i = find(b.lootNames[0]!)!;
        take(i.lootId, b.repeat);
        give(make(i.disenchantLootName, { type: "CURRENCY" }), i.disenchantValue * b.repeat);
      }
      publish();
      return null;
    },
    redeem: () => later(null),
    seen: () => later(null, 0),
    track: () => later(track, 200),
    counter: () => later({ ...counter, readyToClaimMilestones: [...counter.readyToClaimMilestones] }, 200),
    async claim() {
      await later(null);
      for (const m of track.milestones) if (counter.readyToClaimMilestones.includes(m.id)) for (const r of m.rewards) if (r.rewardType === "LOOT_ITEM") give(r.lootItem as LootItem, r.quantity);
      counter.readyToClaimMilestones = [];
      publish();
      return null;
    },
    inventory: () => later(items, 0),
  };
  useLootSample.setState({ api, items });
}

export const stopLootSample = () => useLootSample.setState({ api: null, items: [] });
