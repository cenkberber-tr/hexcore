// Every call the Loot pages make to change something, and the reads a crafter needs, in one place:
// the Debug window's sample stands in for all of them, so nothing is spent while testing.
import { create } from "zustand";
import { lcu } from "@/lib/lcu";
import type { LootOdds, MilestoneCounter, MilestoneTrack } from "@/lib/lootRules";
import type { LootItem, LootRecipe } from "@/lib/types";

/** Response of a craft, a redeem or a milestone claim (fields read defensively). */
export interface CraftResult {
  added?: { deltaCount?: number; playerLoot?: Partial<LootItem> }[];
  redeemed?: { deltaCount?: number; playerLoot?: Partial<LootItem> }[];
}

export interface LootApi {
  recipes(lootId: string): Promise<LootRecipe[]>;
  /** The client's own menu for an item: the only place that says whether it can be redeemed or rented. */
  actions(lootId: string): Promise<{ actionType: string; enabled: boolean; name: string }[]>;
  item(lootId: string): Promise<LootItem>;
  odds(recipeName: string): Promise<LootOdds>;
  craft(recipeName: string, body: string[], repeat: number): Promise<CraftResult | null>;
  craftMass(body: { recipeName: string; lootNames: string[]; repeat: number }[]): Promise<CraftResult | null>;
  redeem(lootName: string): Promise<CraftResult | null>;
  seen(lootId: string): Promise<unknown>;
  track(id: string): Promise<MilestoneTrack>;
  counter(id: string): Promise<MilestoneCounter>;
  claim(id: string): Promise<CraftResult | null>;
  /** The whole list again, after a change. */
  inventory(): Promise<LootItem[]>;
}

const id = encodeURIComponent;
const LOOT = "/lol-loot/v1";
const client: LootApi = {
  recipes: (x) => lcu.get(`${LOOT}/recipes/initial-item/${id(x)}`),
  actions: (x) => lcu.get(`${LOOT}/player-loot/${id(x)}/context-menu`),
  item: (x) => lcu.get(`${LOOT}/player-loot/${id(x)}`),
  odds: (x) => lcu.get(`${LOOT}/loot-odds/${id(x)}`),
  craft: (name, body, repeat) => lcu.post(`${LOOT}/recipes/${id(name)}/craft?repeat=${repeat}`, body),
  craftMass: (body) => lcu.post(`${LOOT}/craft/mass`, body),
  redeem: (x) => lcu.post(`${LOOT}/player-loot/${id(x)}/redeem`),
  seen: (x) => lcu.del(`${LOOT}/player-loot/${id(x)}/new-notification`),
  track: (x) => lcu.get(`${LOOT}/milestones/${id(x)}`),
  counter: (x) => lcu.get(`${LOOT}/milestones/${id(x)}/counter`),
  claim: (x) => lcu.post(`${LOOT}/milestones/${id(x)}/claim`),
  inventory: () => lcu.get(`${LOOT}/player-loot`),
};

/** The sample on show, and its list (every change goes through `set`, so the page follows it). */
export const useLootSample = create<{ api: LootApi | null; items: LootItem[] }>(() => ({ api: null, items: [] }));

export const lootApi = (): LootApi => useLootSample.getState().api ?? client;

/**
 * Make the loot plugin reload the player's loot from the server. Without
 * force=true it answers TOO_FREQUENT and keeps its copy (tested on patch 16.24).
 */
export const forceLootRefresh = () => (useLootSample.getState().api ? Promise.resolve(undefined) : lcu.post<string>(`${LOOT}/refresh?force=true`).catch(() => undefined));

/** What went wrong, in the client's own words (loot_error_{type}_title / _description). */
export type LootErrorType = "craft_failed" | "craft_timeout" | "redeem_failed" | "redeem_timeout" | "reward_claim_failed" | "disenchant_failed";
export class LootError extends Error {
  constructor(
    readonly type: LootErrorType,
    readonly cause?: unknown,
  ) {
    super(type);
  }
}

/** The client gives a craft 8 seconds. */
const TIMEOUT_MS = 8000;

/** Runs a change and turns a refusal or a long silence into the client's error. */
export async function lootChange<T>(run: () => Promise<T>, failed: LootErrorType, timedOut: LootErrorType = failed): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LootError(timedOut)), TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    throw e instanceof LootError ? e : new LootError(failed, e);
  } finally {
    clearTimeout(timer);
  }
}
