// The signed-in player's item sets and the client's rules for them (its platform config).
import { useCallback, useMemo } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useGameData } from "@/lib/gameData";
import { changeItemSets, itemSetsPath, MAX_BLOCKS, MAX_SETS, type ClientItem, type ItemSet, type ItemSetsDoc } from "@/lib/itemSets";
import { lcu } from "@/lib/lcu";
import type { CurrentSummoner } from "@/lib/types";

interface Config {
  MaxItemSets?: number;
  MaxBlocksPerSet?: number;
  ItemSetSharingDisabled?: boolean;
  ItemSetRenamingDisabled?: boolean;
  PreferredItemSlotsDisabled?: boolean;
  RestrictedPageNamesEnabled?: boolean;
}

export interface ItemSets {
  /** Null until they are in. */
  sets: ItemSet[] | null;
  error: string | null;
  full: boolean;
  maxSets: number;
  maxBlocks: number;
  config: Config;
  /** Changes the list in the client, then reads it again. */
  change: (f: (sets: ItemSet[]) => ItemSet[]) => Promise<void>;
  /** Whether the client allows a name; it asks Riot's filter where names are checked. */
  nameAllowed: (name: string) => Promise<boolean>;
}

const NO_CONFIG: Config = {};

export function useItemSets(): ItemSets {
  const { data: me, error: meError } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const path = me?.summonerId ? itemSetsPath(me.summonerId) : null;
  const doc = useLcuQuery<ItemSetsDoc>(path, { refetchOn: path ? [path] : [] });
  const { data } = useLcuQuery<Config>("/lol-platform-config/v1/namespaces/ItemSets", { retry: false });
  const config = data ?? NO_CONFIG;
  const { refetch } = doc;
  const summonerId = me?.summonerId;
  const change = useCallback(
    async (f: (sets: ItemSet[]) => ItemSet[]) => {
      if (!summonerId) throw new Error("no summoner");
      await changeItemSets(summonerId, f);
      await refetch();
    },
    [summonerId, refetch],
  );
  const checked = config.RestrictedPageNamesEnabled === true;
  const nameAllowed = useCallback(
    async (name: string) => !checked || (await lcu.post<{ success?: boolean }>("/lol-item-sets/v1/item-sets/validate", { name }))?.success === true,
    [checked],
  );
  const sets = useMemo(() => (doc.data ? (doc.data.itemSets ?? []) : null), [doc.data]);
  const maxSets = config.MaxItemSets ?? MAX_SETS;
  return { sets, error: doc.error ?? meError, full: (sets?.length ?? 0) >= maxSets, maxSets, maxBlocks: config.MaxBlocksPerSet ?? MAX_BLOCKS, config, change, nameAllowed };
}

/** The client's items in the app language, by id too. */
export function useClientItems() {
  const { data, error } = useGameData<ClientItem[]>("items.json");
  const byId = useMemo(() => new Map((data ?? []).map((i) => [i.id, i])), [data]);
  return { items: data ?? null, byId, error };
}
