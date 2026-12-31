// Unlocking champions from the app, without opening the client's store.
//  - With Blue Essence: POST /lol-purchase-widget/v2/purchaseItems, the call the
//    client's own purchase widget makes (listed by /help on patch 16.23; the
//    request is { items: [{ itemKey, quantity, source, purchaseCurrencyInfo }] }).
//    Blue Essence is still the "IP" currency in the catalog and this call.
//    Note: on 16.23 the widget's own "purchasable" flag and validateOffer say
//    "not enough IP" even with enough Blue Essence, so they aren't used as a
//    pre-check; the server decides, and the catalog is re-read afterwards.
//  - With a champion shard: the shard's UPGRADE loot recipe, like Loot Manager.
// Champions bought with Blue Essence can be given back from Purchase History; ones unlocked with a shard can't.
import { lcu } from "./lcu";
import { clientPace } from "./purchasePace";
import type { LootItem, LootRecipe } from "./types";

export interface UnlockPlan {
  itemId: number;
  name: string;
  /** Blue Essence the unlock costs (store price, or the shard's upgrade cost). */
  cost: number;
  /** Store price in Blue Essence. */
  price: number;
  /** Use this shard instead of buying (when it's cheaper). */
  shard?: LootItem;
}

export async function unlockChampion(p: UnlockPlan): Promise<void> {
  if (p.shard) {
    const recipes = await lcu.get<LootRecipe[]>(`/lol-loot/v1/recipes/initial-item/${encodeURIComponent(p.shard.lootId)}`);
    const recipe = recipes.find((r) => r.type === "UPGRADE");
    if (!recipe) throw new Error("NO_UPGRADE_RECIPE");
    await lcu.post(`/lol-loot/v1/recipes/${encodeURIComponent(recipe.recipeName)}/craft?repeat=1`, [p.shard.lootId]);
    return;
  }
  await lcu.post("/lol-purchase-widget/v2/purchaseItems", {
    items: [
      {
        itemKey: { inventoryType: "CHAMPION", itemId: p.itemId, subInventoryType: "" },
        quantity: 1,
        source: "cdp",
        purchaseCurrencyInfo: { currencyType: "IP", price: p.price, originalPrice: p.price, purchasable: true },
      },
    ],
  });
}

/** Unlock one after another; reports each result as it comes. False when it stopped early because the client fell behind. */
export async function unlockChampions(
  plans: UnlockPlan[],
  onResult: (p: UnlockPlan, error: unknown | null) => void,
  shouldStop: () => boolean = () => false,
): Promise<boolean> {
  const rest = clientPace({ on: () => !shouldStop() });
  for (const p of plans) {
    if (shouldStop()) return true;
    const asked = Date.now();
    try {
      await unlockChampion(p);
      onResult(p, null);
    } catch (e) {
      onResult(p, e);
    }
    // The store, the wallet and the client keep up.
    if (p !== plans[plans.length - 1] && !(await rest(Date.now() - asked))) return shouldStop();
  }
  return true;
}
