// Loot, as in the client: the list on the left (kinds, search, order), what an item can become on
// the right. The right side is one stage at a time: a chest, the metered crafter, the reroll ring,
// Multi-Disenchant, or what the last of them gave.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Gem, Search, Sparkles, X } from "lucide-react";
import { PageBackdrop } from "@/components/PageBackdrop";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { isMultiClick, noShiftTextSelect, rangeBetween } from "@/hooks/useRangeSelect";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { RequiresClient } from "@/components/RequiresClient";
import { DURATION, EASE, FadeSwitch, useReduceMotion, useTransition } from "@/components/motion";
import { ConfirmDialog, EmptyState, PageHeader, Select, Spinner } from "@/components/ui";
import { MythicShop } from "@/features/collection/MythicShop";
import { ESSENCE_ICON, essenceIconOf, lcuAssetUrl } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { useSkinNames } from "@/lib/gameData";
import { fillSlots, massBatches, massBody, massProposal, pickTotal, screenOf, sortLoot, splitMass, trackState, type LootSort, type MassPick } from "@/lib/lootRules";
import { playLootSound } from "@/lib/sounds";
import type { LootItem, LootRecipe } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { fold } from "@/lib/searchText";
import { t, tk } from "@/i18n";
import { forceLootRefresh, lootApi, lootChange, LootError, useLootSample, type CraftResult, type LootErrorType } from "./api";
import { CHEST_ICON, LOOT_ASSETS, LootHoverCard, LootTileArt } from "./art";
import { CENTRED, LootClip } from "./clips";
import { gainsOf, type Gain } from "./gains";
import { LootClosed } from "./LootClosed";
import { LootErrorDialog } from "./LootErrorDialog";
import { LootHelp } from "./LootHelp";
import { LootMenu } from "./LootMenu";
import { MassDisenchant } from "./MassDisenchant";
import { MeterCrafter } from "./MeterCrafter";
import { CATEGORIES, categoryOf, isHiddenLoot, nameOf, setLocalNames, type Category } from "./names";
import { OpenScreen } from "./OpenScreen";
import { RerollCrafter } from "./RerollCrafter";
import { RevealScreen } from "./RevealScreen";
import { StageRest } from "./StageRest";
import { TrayCount } from "./Tray";
import { useClientTexts } from "./useClientTexts";

/** The short line before the last entries of the rail. */
const RAIL_LINE = "mb-[5px] ml-[19px] mt-[15px] h-px w-[18px] shrink-0 bg-gold-4";

/** The client's category icons for the rail (others keep a drawn icon). */
const CATEGORY_ART: Partial<Record<Category, string>> = {
  all: "all.png",
  chests: "chest.png",
  champions: "champion.png",
  skins: "skin.png",
  eternals: "eternals.png",
  wards: "wardskin.png",
  emotes: "emote.png",
  icons: "summonericon.png",
};

/** The client's loot sort options, plus Quantity (ours). "Selected" is for Multi-Disenchant. */
const SORTS: { id: LootSort; label: string }[] = [
  { id: "alpha", label: tk("Alphabetical") },
  { id: "value", label: tk("Value") },
  { id: "rarity", label: tk("Rarity") },
  { id: "champion", label: tk("Champion") },
  { id: "redeemable", label: tk("Redeemable") },
  { id: "selected", label: tk("Selected amount") },
  { id: "count", label: tk("Quantity") },
];

/** Shown even at 0, as in the client. */
const ALWAYS = "CHEST_generic";
/** Counted in the bottom bar instead of the list. */
const IN_TRAY = new Set(["MATERIAL_key", "MATERIAL_key_fragment"]);
/** The metered crafter winds down for this long before its reward shows. */
const METER_OUT_MS = 2000;

type Crafting = { kind: "open" | "meter"; lootId: string; recipe: LootRecipe };
type Stage =
  | Crafting
  | { kind: "reroll" }
  | { kind: "mass"; byHand?: boolean }
  | { kind: "redeem"; item: LootItem }
  | { kind: "reveal"; gains: Gain[]; back: Crafting | null };

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** Shards that can be disenchanted (not chests, keys or materials). */
const canDisenchant = (i: LootItem) => !!i.disenchantRecipeName && i.disenchantValue > 0 && categoryOf(i) !== "chests";

/** The loot list, live; or the Debug window's sample. */
function useLoot() {
  const sample = useLootSample();
  const real = useLcuQuery<LootItem[]>("/lol-loot/v1/player-loot", { refetchOn: ["/lol-loot/v1/player-loot"] });
  // Owned champions, kept live: buying a champion (here or in the client) changes them.
  const ownedQ = useLcuQuery<{ id: number; ownership?: { owned?: boolean } }[]>("/lol-champions/v1/owned-champions-minimal", {
    refetchOn: ["/lol-champions/v1/owned-champions-minimal", "/lol-champions/v1/inventories/", "/lol-inventory/v1/"],
  });
  const ownedChamps = useMemo(() => new Set((ownedQ.data ?? []).filter((c) => c.ownership?.owned).map((c) => c.id)), [ownedQ.data]);
  // The loot plugin works out "champion not owned" when it loads the loot and
  // keeps it after the champion is bought, so the shard stays locked. Such a
  // shard is shown without the red badge, and the plugin is made to reload.
  const staleIds = useMemo(
    () => (real.data ?? []).filter((i) => i.redeemableStatus === "CHAMPION_NOT_OWNED" && ownedChamps.has(i.parentStoreItemId ?? 0)).map((i) => i.lootId),
    [real.data, ownedChamps],
  );
  const { refetch } = real;
  const staleKey = staleIds.join(",");
  const refreshedFor = useRef("");
  useEffect(() => {
    // Once per set of stale shards, so a plugin that still disagrees doesn't loop.
    if (!staleKey || refreshedFor.current === staleKey) return;
    refreshedFor.current = staleKey;
    void forceLootRefresh().then(() => refetch());
  }, [staleKey, refetch]);
  const missing = !!real.data && !real.data.some((i) => i.lootId === ALWAYS);
  const chest = useLcuQuery<LootItem>(missing ? `/lol-loot/v1/player-loot/${ALWAYS}` : null);
  const data = useMemo(() => {
    if (sample.api) return sample.items;
    if (!real.data) return undefined;
    const stale = new Set(staleKey ? staleKey.split(",") : []);
    const list = stale.size ? real.data.map((i) => (stale.has(i.lootId) ? { ...i, redeemableStatus: "UNKNOWN" } : i)) : real.data;
    return missing && chest.data ? [...list, { ...chest.data, count: 0 }] : list;
  }, [sample, real.data, staleKey, missing, chest.data]);
  return { data, error: sample.api ? null : real.error, refetch, ownedChamps };
}

function Loot() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data: live, error, refetch, ownedChamps } = useLoot();
  // While something is being crafted the list stands still, as in the client: what came of it shows
  // with the reward, and the crafter keeps the item it is using up.
  const [busy, setBusy] = useState(false);
  const held = useRef(live);
  if (!busy) held.current = live;
  const data = held.current;
  const enabled = useLcuQuery<boolean>("/lol-loot/v1/enabled", { refetchOn: ["/lol-loot/v1/enabled"] });
  const limits = useLcuQuery<{ enabled?: boolean; maxLootItemsSizeMassCraft?: number }>("/lol-loot/v1/mass-disenchant/configuration");
  const massRecipes = useLcuQuery<{ recipeName: string }[]>("/lol-loot/v1/mass-disenchant-recipes");
  const skinNames = useSkinNames();
  const champions = useChampions();
  const reduce = useReduceMotion();
  const textReady = useClientTexts();
  setLocalNames((i) => {
    const id = i.storeItemId ?? 0;
    const type = i.type ?? "";
    if (!id) return undefined;
    if (type.startsWith("SKIN")) return skinNames?.get(id);
    if (type.startsWith("CHAMPION")) return champions?.get(id)?.name;
    return undefined;
  });

  const stageFade = useTransition(DURATION.size);
  const [category, setCategory] = useSessionState<Category>("loot.category", "all");
  const [query, setQuery] = useSessionState("loot.query", "");
  const [sort, setSort] = useSessionState<LootSort>("loot.sort", "alpha");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [hover, setHover] = useState<{ id: string; rect: DOMRect } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>();
  const [stage, setStage] = useState<Stage | null>(null);
  const [failure, setFailure] = useState<LootError | null>(null);
  const [help, setHelp] = useState(false);
  const [rerollAsk, setRerollAsk] = useState(false);
  // What is put in: the reroll ring's shards, the metered crafter's chosen slots, Multi-Disenchant's amounts.
  const [picked, setPicked] = useState<string[]>([]);
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [amounts, setAmounts] = useState<Record<string, number>>({});
  const [progress, setProgress] = useState(0);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const rangeFrom = useRef<string | null>(null);
  const sortBefore = useRef<LootSort>("alpha");

  // The client asks the server for the loot again each time its page opens.
  useEffect(() => {
    if (!useLootSample.getState().api) void forceLootRefresh();
  }, []);

  const inventory = useMemo(() => new Map((data ?? []).map((i) => [i.lootId, i])), [data]);
  const shown = useMemo(() => {
    void textReady;
    return (data ?? []).filter((i) => i.type !== "CURRENCY" && (i.count > 0 || i.lootId === ALWAYS) && !isHiddenLoot(i) && !IN_TRAY.has(i.lootId));
  }, [data, textReady]);
  const isNew = (i: LootItem) => !!i.isNew && i.count > 0 && !seen.has(i.lootId);
  const counts = new Map<Category, { all: number; fresh: number }>();
  for (const i of shown)
    for (const c of ["all", categoryOf(i)] as Category[]) {
      const was = counts.get(c) ?? { all: 0, fresh: 0 };
      counts.set(c, { all: was.all + 1, fresh: was.fresh + Number(isNew(i)) });
    }
  const items = useMemo(() => {
    const q = fold(query.trim());
    const list = shown.filter((i) => category === "all" || categoryOf(i) === category).filter((i) => !q || fold(nameOf(i)).includes(q));
    return sortLoot(list, sort, {
      name: nameOf,
      champion: (i) => champions?.get(i.parentStoreItemId && i.parentStoreItemId > 0 ? i.parentStoreItemId : i.type.startsWith("CHAMPION") ? (i.storeItemId ?? 0) : 0)?.name ?? "",
      selected: (i) => amounts[i.lootId] ?? 0,
    });
    // Names change once the app-language game data arrives. The list keeps its order while amounts
    // are picked by hand, so a tile doesn't run from under the pointer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, category, query, sort, skinNames, champions]);
  // The grid's sections. As in the client, "All" keeps the title of a kind you have none of.
  const groups = useMemo(
    () =>
      (category === "all"
        ? CATEGORIES.filter((c) => c.id !== "all").map((c) => ({ c, list: items.filter((i) => categoryOf(i) === c.id) }))
        : [{ c: CATEGORIES.find((c) => c.id === category)!, list: items }]
      ).filter((g) => g.list.length > 0 || (category === "all" && !query.trim() && g.c.id !== "other")),
    [category, items, query],
  );

  /* ---- Stages ---- */

  const crafting = stage?.kind === "open" || stage?.kind === "meter" ? stage : null;
  const mode = stage?.kind === "mass" ? "mass" : stage?.kind === "reroll" ? "reroll" : null;
  const locked = busy || stage?.kind === "reveal";
  const close = useCallback(() => {
    setStage((s) => {
      if (s?.kind === "mass") setSort(sortBefore.current);
      return null;
    });
    setPicked([]);
    setChosen({});
    setAmounts({});
  }, [setSort]);
  // Left with Multi-Disenchant open: its order goes with it, the player's own comes back.
  const massOpen = useRef(false);
  massOpen.current = stage?.kind === "mass";
  useEffect(
    () => () => {
      if (massOpen.current) setSort(sortBefore.current);
    },
    [setSort],
  );
  const show = (s: Stage) => {
    close();
    setSelectedId(null);
    setStage(s);
  };
  // A recipe's slots list what you own, so they are asked for again whenever the loot changes.
  const crafterId = crafting?.lootId;
  useEffect(() => {
    if (!crafterId || !data) return;
    let alive = true;
    lootApi()
      .recipes(crafterId)
      .then((list) => {
        if (!alive) return;
        setStage((s) => {
          if (s?.kind !== "open" && s?.kind !== "meter") return s;
          const same = list.find((r) => r.recipeName === s.recipe.recipeName);
          return same ? { ...s, recipe: same } : s;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [crafterId, data]);
  // The item used up (and not a chest that always shows): its crafter closes.
  const crafterItem = crafting ? inventory.get(crafting.lootId) : undefined;
  useEffect(() => {
    if (crafting && data && !busy && (!crafterItem || (crafterItem.count < 1 && crafterItem.lootId !== ALWAYS))) close();
  }, [crafting, crafterItem, data, busy, close]);

  /** Runs a change, then shows what it gave. False when it failed; the client's words say why. */
  async function change(run: () => Promise<CraftResult | null>, types: [failed: LootErrorType, timedOut: LootErrorType], after: (gains: Gain[]) => void, until: Promise<unknown> = Promise.resolve()): Promise<boolean> {
    const before = data ?? null;
    setBusy(true);
    try {
      const [res] = await Promise.all([lootChange(run, ...types), until]);
      const now = await lootApi()
        .inventory()
        .catch(() => null);
      setBusy(false);
      after(gainsOf(res, before, now));
      void refetch();
      return true;
    } catch (e) {
      setBusy(false);
      setFailure(e instanceof LootError ? e : new LootError(types[0], e));
      void forceLootRefresh().then(() => refetch());
      return false;
    }
  }
  const reveal = (gains: Gain[], back: Crafting | null = null) => {
    if (gains.length) return show({ kind: "reveal", gains, back });
    notify.info(t("Done"), t("The client didn't report what was added. Check your loot list."));
    close();
  };

  /** A chest opens on its stage with one click; anything with more to choose from opens its menu. */
  async function openItem(i: LootItem, rect: DOMRect) {
    if (categoryOf(i) === "chests") {
      const recipes = await lootApi()
        .recipes(i.lootId)
        .catch(() => []);
      const only = recipes.length === 1 ? recipes[0]! : null;
      const screen = only && screenOf(only);
      if (only && (screen === "open" || screen === "meter")) return show({ kind: screen, lootId: i.lootId, recipe: only });
    }
    setAnchor(rect);
    setSelectedId(i.lootId);
  }

  async function disenchant(recipe: LootRecipe, body: string[], n: number) {
    await change(
      () => lootApi().craft(recipe.recipeName, body, n),
      ["disenchant_failed", "craft_timeout"],
      () => notify.success(t("Disenchanting complete")),
    );
  }

  async function craftMeter(stageNow: Crafting, item: LootItem, body: string[], n: number) {
    const { recipe } = stageNow;
    const unlocks = recipe.type === "UPGRADE" || recipe.type === "REDEEM";
    const send = () => lootApi().craft(recipe.recipeName, body, n);
    await change(
      async () => {
        try {
          return await send();
        } catch (e) {
          // A skin shard whose champion was bought after the loot loaded: the
          // plugin still thinks it isn't owned. Reload the loot and try once more.
          if (!unlocks || !((item.parentStoreItemId ?? 0) > 0)) throw e;
          await forceLootRefresh();
          return send();
        }
      },
      ["craft_failed", "craft_timeout"],
      (gains) =>
        // An upgrade says little about what it gave: it is the shard itself, for good.
        reveal(gains.length || !unlocks ? gains : [{ item: { ...item, isRental: false, type: item.type.replace("_RENTAL", "") }, count: 1, redeemed: true }]),
      wait(reduce ? 0 : METER_OUT_MS),
    );
  }

  async function claim(trackId: string) {
    const back = crafting;
    try {
      const [track, counter] = await Promise.all([lootApi().track(trackId), lootApi().counter(trackId)]);
      const gains = trackState(track, counter)
        .steps.filter((s) => s.state === "ready")
        .flatMap((s) => s.rewards)
        .filter((r) => r.lootItem?.lootName || r.lootItem?.lootId)
        .map((r): Gain => ({ item: { lootId: r.lootItem!.lootName, ...r.lootItem } as LootItem, count: r.quantity, collection: r.rewardType === "STORE_CATALOG_ITEM" }));
      await lootChange(() => lootApi().claim(trackId), "reward_claim_failed");
      reveal(gains, back);
      void refetch();
    } catch (e) {
      setFailure(e instanceof LootError ? e : new LootError("reward_claim_failed", e));
    }
  }

  async function redeem(item: LootItem) {
    await change(
      () => lootApi().redeem(item.lootName || item.lootId),
      ["redeem_failed", "redeem_timeout"],
      () => {
        close();
        notify.success(nameOf(item), item.isRental ? t("Added to your collection for a while.") : t("Added to your collection for good."));
      },
    );
  }

  /* ---- Reroll: three shards of one kind (skins or champions), as in the client ---- */

  const pickedItems = picked.map((id) => inventory.get(id)).filter((i): i is LootItem => !!i);
  const rerollKind = pickedItems.length === 3 && new Set(pickedItems.map(categoryOf)).size === 1;
  const rerollable = (i: LootItem) => {
    const kind = categoryOf(i);
    if (kind !== "champions" && kind !== "skins") return false;
    if (picked.includes(i.lootId)) return true;
    return i.count > 0 && pickedItems.length < 3 && (pickedItems.length === 0 || categoryOf(pickedItems[0]!) === kind);
  };
  const copies = (id: string) => picked.filter((x) => x === id).length;
  // Several copies of one shard may go in; a click with none left to add takes them out again.
  const pickReroll = (i: LootItem) => setPicked((s) => (s.length < 3 && copies(i.lootId) < i.count ? [...s, i.lootId] : s.filter((x) => x !== i.lootId)));
  const unpickReroll = (id: string) => setPicked((s) => s.filter((_, n) => n !== s.lastIndexOf(id)));
  async function reroll() {
    setRerollAsk(false);
    playLootSound("reroll-outro");
    await change(
      async () => {
        const recipe = (await lootApi().recipes(picked[0]!)).find((r) => r.type === "REROLL" && r.slots.length === 3);
        if (!recipe) throw new Error(t("These shards can't be rerolled together."));
        return lootApi().craft(recipe.recipeName, picked, 1);
      },
      ["craft_failed", "craft_timeout"],
      (gains) => reveal(gains),
      wait(reduce ? 0 : 1500),
    );
  }

  /* ---- Multi-Disenchant ---- */

  const massOn = limits.data?.enabled !== false;
  const massNames = useMemo(
    () => new Set((massOn && massRecipes.data?.map((r) => r.recipeName)) || (data ?? []).filter(canDisenchant).map((i) => i.disenchantRecipeName)),
    [massOn, massRecipes.data, data],
  );
  const proposal = useMemo(() => massProposal((data ?? []).filter(canDisenchant), massNames, ["CHAMPION", "SKIN", "ETERNALS", "EMOTE", "WARDSKIN", "SUMMONERICON"]), [data, massNames]);
  const picks: MassPick[] = Object.entries(amounts).flatMap(([id, quantity]) => {
    const item = inventory.get(id);
    return item && quantity > 0 ? [{ item, quantity: Math.min(quantity, item.count) }] : [];
  });
  const openMass = () => {
    if (stage?.kind === "mass") return close();
    show({ kind: "mass" });
    sortBefore.current = sort;
    setAmounts(Object.fromEntries(proposal.flatMap((c) => c.picks.map((p) => [p.item.lootId, p.quantity]))));
    setSort("selected");
  };
  /** Picking by hand, straight from the list: nothing is proposed, and the list keeps its order. */
  const pickByHand = (start: Record<string, number>) => {
    show({ kind: "mass", byHand: true });
    sortBefore.current = sort;
    setAmounts(start);
  };
  /** A section's shards, every one of them, or none any more. */
  const pickSection = (list: LootItem[], on: boolean) => {
    const change = Object.fromEntries(list.map((i) => [i.lootId, on ? i.count : 0]));
    if (mode === "mass") setAmounts((a) => ({ ...a, ...change }));
    else pickByHand(change);
  };
  /** Ctrl + click: all of one tile, or none of it. Shift + click: everything between two. */
  const multiClick = (i: LootItem, shift: boolean) => {
    if (mode === "mass" && shift) return massClick(i, true);
    rangeFrom.current = i.lootId;
    if (mode !== "mass") return pickByHand({ [i.lootId]: i.count });
    setAmounts((a) => ({ ...a, [i.lootId]: (a[i.lootId] ?? 0) > 0 ? 0 : i.count }));
  };
  const massClick = (i: LootItem, shift: boolean) => {
    const from = rangeFrom.current;
    const keys = shift && from ? rangeBetween(groups.flatMap((g) => g.list).filter(canDisenchant).map((x) => x.lootId), from, i.lootId) : null;
    // Shift takes everything between two tiles, whole; a plain click one more, then none again.
    if (keys) return setAmounts((a) => ({ ...a, ...Object.fromEntries(keys.map((id) => [id, inventory.get(id)?.count ?? 0])) }));
    rangeFrom.current = i.lootId;
    setAmounts((a) => ({ ...a, [i.lootId]: (a[i.lootId] ?? 0) >= i.count ? 0 : (a[i.lootId] ?? 0) + 1 }));
  };
  async function disenchantPicked(): Promise<boolean> {
    const { together, single } = splitMass(picks, massNames, massOn);
    const batches = massBatches(together, limits.data?.maxLootItemsSizeMassCraft ?? 50);
    const total = pickTotal(picks);
    let done = 0;
    setProgress(0);
    const ok = await change(
      async () => null,
      ["disenchant_failed", "craft_timeout"],
      () => undefined,
      (async () => {
        for (const b of batches) {
          await lootChange(() => lootApi().craftMass(massBody(b)), "disenchant_failed", "craft_timeout");
          done += pickTotal(b);
          setProgress(done / total);
        }
        for (const p of single) {
          await lootChange(() => lootApi().craft(p.item.disenchantRecipeName, [p.item.lootId], p.quantity), "disenchant_failed", "craft_timeout");
          done += p.quantity;
          setProgress(done / total);
        }
      })(),
    );
    setAmounts({});
    if (ok) notify.success(t("Disenchanted {done} shards", { done: total }));
    else if (done) notify.info(t("Disenchanted {done} of {total} shards", { done, total }));
    return ok;
  }

  /* ---- Tiles ---- */

  // The metered crafter's open slot waits for one of these; the rest of the list dims.
  const meterFills = stage?.kind === "meter" && crafterItem ? fillSlots(stage.recipe, crafterItem, inventory, chosen) : [];
  const openFills = stage?.kind === "open" && crafterItem ? fillSlots(stage.recipe, crafterItem, inventory) : [];
  const openSlot = meterFills.findIndex((f) => !f.lootId && f.candidates.length > 1);
  const wanted = openSlot >= 0 ? new Set(meterFills[openSlot]!.candidates) : null;
  const pickable = (i: LootItem): boolean => (mode === "mass" ? canDisenchant(i) : mode === "reroll" ? rerollable(i) : wanted ? wanted.has(i.lootId) : true);

  function clickTile(i: LootItem, el: HTMLElement, shift: boolean, multi = false) {
    clearTimeout(hoverTimer.current);
    setHover(null);
    if (multi && (mode === null || mode === "mass")) return canDisenchant(i) ? multiClick(i, shift) : undefined;
    if (mode === "mass") return canDisenchant(i) && massClick(i, shift);
    if (mode === "reroll") {
      if (!rerollable(i)) return;
      playLootSound("reroll-populate");
      return pickReroll(i);
    }
    if (wanted?.has(i.lootId)) {
      playLootSound("reroll-populate");
      return setChosen((c) => ({ ...c, [openSlot]: i.lootId }));
    }
    if (i.lootId === selectedId) return setSelectedId(null);
    void openItem(i, el.getBoundingClientRect());
  }

  const selected = selectedId ? inventory.get(selectedId) : undefined;

  if (enabled.data === false && !useLootSample.getState().api) return <LootClosed />;
  // A client that is busy for a moment doesn't take the list away.
  if (error && !data) return <LootClosed error={error} onRetry={() => void forceLootRefresh().then(() => refetch())} />;
  if (!data)
    return (
      <div className="flex h-60 items-center justify-center">
        <Spinner size={26} />
      </div>
    );

  const count = (id: string) => inventory.get(id)?.count ?? 0;
  const goLootStore = () => {
    useNav.getState().go("store");
    useNav.getState().setView("storeTab", "LOOT", false);
  };
  const fragments = inventory.get("MATERIAL_key_fragment");
  const stageKey = stage === null ? "none" : crafting ? `${crafting.kind}:${crafting.lootId}:${crafting.recipe.recipeName}` : stage.kind;

  return (
    // Full bleed under the sub-tabs, measured on the client at 1280×720: the category rail
    // (62px), then the 321px list with search and sort, the bottom bar under it.
    <div className="relative isolate -mx-6 -my-5 flex h-[calc(100vh-118px)] min-h-[560px] overflow-hidden">
      {/* The whole window's film, behind the sub-tabs too, as in the client. */}
      <PageBackdrop>
        <ClientBackground>
          <LootClip src={`${LOOT_ASSETS}/videos/background_ambient.webm`} loop className="absolute left-0 top-0 h-[720px] w-[1280px] object-cover" />
        </ClientBackground>
      </PageBackdrop>
      <div className={`flex w-[383px] shrink-0 flex-col pt-[7px] transition-opacity duration-300 ${locked ? "pointer-events-none opacity-50" : ""}`}>
        <div className="flex min-h-0 flex-1">
          {/* Category rail, in the client's order; Multi-Disenchant under it. */}
          <nav className="-mt-[5px] flex w-[61px] shrink-0 flex-col">
            {CATEGORIES.map((c, idx) => {
              const has = counts.get(c.id);
              // Ours, for what fits nowhere: only while there is something in it.
              if (c.id === "other" && !has && category !== "other") return <span key={c.id} className={RAIL_LINE} />;
              return (
                <div key={c.id} className="contents">
                  {idx === CATEGORIES.length - 1 && <span className={RAIL_LINE} />}
                  <button
                    className="group/rail relative flex h-[42px] w-full shrink-0 items-center pl-[19px]"
                    title={`${t(c.label)} (${has?.all ?? 0})`}
                    onClick={() => setCategory(c.id)}
                  >
                    {category === c.id && (
                      <motion.span layoutDependency={0} layoutId={`loot-category-rail-${rail}`} className="absolute inset-y-[5px] left-0 w-[4px] bg-gold-3" transition={{ duration: DURATION.size, ease: EASE }} />
                    )}
                    <span className={`flex transition-opacity duration-150 ${category === c.id ? "opacity-70 group-hover/rail:opacity-100" : "opacity-[.35] group-hover/rail:opacity-50"}`}>
                      {CATEGORY_ART[c.id] ? <img src={`${LOOT_ASSETS}/category_icons/${CATEGORY_ART[c.id]}`} alt="" draggable={false} className="h-[20px] w-[20px]" /> : <Sparkles size={20} strokeWidth={1.8} className="text-white" />}
                    </span>
                    {!!has?.fresh && <span className="pointer-events-none absolute left-[34px] top-[4px] rounded-[4px] bg-gold-3 px-[4px] py-[2px] text-[10px] font-black leading-[10px] text-black">{has.fresh}</span>}
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              aria-pressed={mode === "mass"}
              aria-label={t("Multi-Disenchant")}
              title={t("Multi-Disenchant")}
              onClick={openMass}
              className={`flex h-[42px] w-full shrink-0 items-center pl-[19px] transition-colors duration-150 ${mode === "mass" ? "text-[rgb(var(--cool-lit))]" : "text-grey-2 hover:text-grey-1"}`}
            >
              <svg width="20" height="20" viewBox="0 0 19 20" fill="currentColor" aria-hidden>
                <path fillRule="evenodd" clipRule="evenodd" d={BOLT} />
              </svg>
            </button>
          </nav>

          <div className="flex w-[322px] shrink-0 flex-col">
            {/* Search and sort. */}
            <div className="flex gap-[4px]">
              <label className="flex h-[32px] w-[200px] items-center gap-[6px] border border-gold-4 bg-hex-black/70 px-[8px] transition-colors focus-within:border-gold-3">
                <img src="https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/uikit/magnifying-glass-icon.png" alt="" draggable={false} className="h-[16px] w-[16px] shrink-0" />
                <input
                  className="min-w-0 flex-1 bg-transparent text-[12px] tracking-[0.025em] text-gold-1 outline-none placeholder:text-grey-1"
                  placeholder={t("Search")}
                  spellCheck={false}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="text-grey-2 hover:text-gold-1">
                    <X size={12} />
                  </button>
                )}
              </label>
              <Select
                size="sm"
                className="w-[118px] shrink-0"
                buttonClassName="!h-[32px]"
                value={sort}
                onChange={(v) => setSort(v as LootSort)}
                options={SORTS.filter((s) => s.id !== "selected" || mode === "mass").map((s) => ({ value: s.id, label: t(s.label) }))}
                aria-label={t("Sort")}
              />
            </div>

            {/* Grouped grid. */}
            <div className="-mr-[14px] mt-[20px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-[10px]" onScroll={() => selectedId && setSelectedId(null)}>
              <FadeSwitch id={category}>
                {items.length === 0 ? (
                  query.trim() ? (
                  <EmptyState icon={<Search size={26} />} title={t("No loot matches your search.")} />
                  ) : (
                  <EmptyState icon={<Gem size={26} />} title={t("No loot here")} detail={t("Earn chests, shards and keys by playing; they show up here.")} />
                  )
                ) : (
                  groups.map(({ c, list }) => {
                    const shards = list.filter(canDisenchant);
                    const allIn = mode === "mass" && shards.every((i) => (amounts[i.lootId] ?? 0) >= i.count);
                    return (
                    <section key={c.id} className={`mr-[4px] ${list.length ? "mb-[16px]" : ""}`}>
                      <div className="client-caps mb-[14px] flex items-baseline justify-between border-b border-gold-4 pb-[4px] pt-[5px] font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-grey-1">
                        {t(c.label)}
                        {shards.length > 0 && (mode === null || mode === "mass") && (
                          <button
                            type="button"
                            title={t("Picks shards to disenchant. Ctrl + click picks one tile, Shift + click everything between two.")}
                            onClick={() => pickSection(shards, !allIn)}
                            className="font-sans text-[12px] font-normal normal-case tracking-normal text-gold-2 transition-colors hover:text-gold-1"
                          >
                            {allIn ? t("Clear selection") : t("Select all")}
                          </button>
                        )}
                      </div>
                      <div className="ml-[2px] grid grid-cols-[repeat(4,69px)] gap-x-[14px] gap-y-[16px]">
                        {list.map((i) => {
                          const can = pickable(i);
                          // How many of it are put in: the crafter's own mark, "3 (-1)".
                          const taken = mode === "mass" ? (amounts[i.lootId] ?? 0) : mode === "reroll" ? copies(i.lootId) : Object.values(chosen).filter((x) => x === i.lootId).length;
                          const spent = crafterItem && stage?.kind === "open" ? openFills.filter((f) => f.lootId === i.lootId).reduce((n, f) => n + f.quantity, 0) : 0;
                          const lit = taken > 0 || i.lootId === selectedId || i.lootId === crafterId;
                          return (
                            <Tile
                              key={i.lootId}
                              item={i}
                              lit={lit}
                              dim={!can}
                              taken={taken || Math.min(spent, i.count)}
                              rest={stage?.kind === "open" && !spent}
                              fresh={isNew(i)}
                              hint={mode === "mass" && can ? t("Click for one more, right-click for one fewer; Ctrl takes all of it, Shift everything between two") : undefined}
                              onEnter={(el) => {
                                const rect = el.getBoundingClientRect();
                                clearTimeout(hoverTimer.current);
                                hoverTimer.current = setTimeout(() => setHover({ id: i.lootId, rect }), 350);
                                if (isNew(i)) {
                                  setSeen((s) => new Set(s).add(i.lootId));
                                  void lootApi()
                                    .seen(i.lootId)
                                    .catch(() => undefined);
                                }
                              }}
                              onLeave={() => {
                                clearTimeout(hoverTimer.current);
                                setHover(null);
                              }}
                              onClick={(el, e) => clickTile(i, el, e.shiftKey, isMultiClick(e))}
                              onRight={(el) => {
                                if (mode === "mass") setAmounts((a) => ({ ...a, [i.lootId]: Math.max(0, (a[i.lootId] ?? 0) - 1) }));
                                else if (mode === null) clickTile(i, el, false);
                              }}
                            />
                          );
                        })}
                      </div>
                    </section>
                    );
                  })
                )}
              </FadeSwitch>
            </div>
          </div>
        </div>

        {/* Bottom bar as in the client: help, "+ chest", then orange essence, keys and chests. */}
        <div className="relative h-[78px] shrink-0">
          <span aria-hidden className="absolute left-[63px] top-0 h-px w-[330px] bg-no-repeat" style={{ backgroundImage: `url(${LOOT_ASSETS}/tray_icons/footer-bar-decoration.png)` }} />
          <button
            type="button"
            aria-label={t("How Hextech Crafting works")}
            title={t("How Hextech Crafting works")}
            onClick={() => setHelp(true)}
            className="absolute left-[17px] top-[27px] h-[25px] w-[25px] bg-[image:var(--q)] bg-contain bg-no-repeat hover:bg-[image:var(--qh)]"
            style={{ "--q": `url(${LOOT_ASSETS}/flexible_crafter/button-crafter-tooltip.png)`, "--qh": `url(${LOOT_ASSETS}/flexible_crafter/button-crafter-tooltip-hover.png)` } as React.CSSProperties}
          />
          <div className="absolute left-[73px] top-[16px] flex w-[290px] items-start justify-between">
            <button
              type="button"
              className="mr-[10px] mt-[5px] h-[38px] w-[72px] shrink-0 bg-[image:var(--b)] bg-contain bg-no-repeat hover:bg-[image:var(--bh)] active:bg-[image:var(--bp)]"
              style={{ "--b": `url(${LOOT_ASSETS}/purchase_buttons/chest_generic.png)`, "--bh": `url(${LOOT_ASSETS}/purchase_buttons/chest_generic_hover.png)`, "--bp": `url(${LOOT_ASSETS}/purchase_buttons/chest_generic_pressed.png)` } as React.CSSProperties}
              onClick={goLootStore}
              title={t("Get chests and keys in the Store")}
              aria-label={t("Get chests and keys in the Store")}
            />
            <TrayCount lootId="CURRENCY_cosmetic" count={count("CURRENCY_cosmetic")} label={t("Orange Essence")} icon={essenceIconOf("CURRENCY_cosmetic")} />
            <TrayCount lootId="MATERIAL_key" count={count("MATERIAL_key")} label={t("Keys")} mask={`${LOOT_ASSETS}/tray_icons/material_key.png`} />
            {fragments && fragments.count > 0 && (
              // Key fragments are forged from here: a click opens their crafter.
              <button type="button" className="transition-[filter] hover:brightness-125" onClick={(e) => void openItem(fragments, e.currentTarget.getBoundingClientRect())} title={`${nameOf(fragments)} · ${t("Click to forge keys")}`}>
                <TrayCount lootId="MATERIAL_key_fragment" count={fragments.count} label="" icon={lcuAssetUrl(fragments.tilePath)} />
              </button>
            )}
            <TrayCount lootId="CHEST_generic" count={count("CHEST_generic")} label={t("Chests")} mask={CHEST_ICON} />
          </div>
        </div>
      </div>

      {/* Picking shards one click at a time; the crafter on the right shows what they give. */}
      <button
        type="button"
        aria-pressed={mode === "mass"}
        disabled={locked}
        title={mode === "mass" ? t("Clears the selection") : t("Click shards one after another to pick them, then disenchant them together.")}
        onClick={() => (mode === "mass" ? close() : pickByHand({}))}
        className={`client-caps absolute left-[391px] top-[7px] z-10 flex h-[32px] items-center border bg-grey-4/50 px-[14px] font-display text-[12px] font-bold tracking-[0.075em] transition-colors duration-150 disabled:opacity-50 ${mode === "mass" ? "border-gold-2 text-gold-1" : "border-gold-4 text-gold-soft hover:border-gold-2 hover:text-gold-1"}`}
      >
        {mode === "mass" ? t("Cancel") : t("Select")}
      </button>

      {/* The stage. Old and new cross-fade in the same place. */}
      <div className="relative ml-[36px] mr-[18px] min-w-0 flex-1">
        <AnimatePresence initial={false}>
          {!stage && (
            <motion.div key="rest" className="absolute inset-0 flex items-center justify-center pb-[40px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={stageFade}>
              <StageRest chests={shown.filter((i) => i.type === "CHEST" && i.count > 0)} proposal={proposal} onOpen={(i, rect) => void openItem(i, rect)} onMass={openMass} />
            </motion.div>
          )}
          {stage && (
            <motion.div key={stageKey} className="absolute inset-0 flex items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={stageFade}>
              {stage.kind === "open" && crafterItem && (
                <OpenScreen
                  item={crafterItem}
                  recipe={stage.recipe}
                  inventory={inventory}
                  onOpen={(body, n, burst) =>
                    change(
                      () => lootApi().craft(stage.recipe.recipeName, body, n),
                      ["craft_failed", "craft_timeout"],
                      (gains) => reveal(gains, stage),
                      burst,
                    )
                  }
                  onClose={close}
                  onGetMore={goLootStore}
                  onClaim={claim}
                />
              )}
              {stage.kind === "meter" && crafterItem && (
                <MeterCrafter
                  item={crafterItem}
                  recipe={stage.recipe}
                  inventory={inventory}
                  chosen={chosen}
                  onClear={(slot) => setChosen((c) => Object.fromEntries(Object.entries(c).filter(([k]) => Number(k) !== slot)))}
                  busy={busy}
                  onCraft={(body, n) => void craftMeter(stage, crafterItem, body, n)}
                  onClose={close}
                />
              )}
              {stage.kind === "reroll" && (
                <RerollCrafter
                  slots={pickedItems.map((i) => ({ id: i.lootId, name: nameOf(i), tile: lcuAssetUrl(i.tilePath) }))}
                  ready={rerollKind}
                  busy={busy}
                  onRemove={unpickReroll}
                  onClose={close}
                  onCraft={() => setRerollAsk(true)}
                />
              )}
              {stage.kind === "mass" && (
                <MassDisenchant
                  proposal={proposal}
                  byHand={!!stage.byHand}
                  picks={picks}
                  busy={busy}
                  progress={progress}
                  onToggle={(c, on) =>
                    setAmounts((a) => {
                      const next = { ...a };
                      for (const p of picks) if (p.item.displayCategories === c.id) delete next[p.item.lootId];
                      if (on) for (const p of c.picks) next[p.item.lootId] = p.quantity;
                      return next;
                    })
                  }
                  onDisenchant={disenchantPicked}
                  onClose={close}
                />
              )}
              {stage.kind === "redeem" && <RevealScreen gains={[{ item: stage.item, count: 1 }]} rent={{ busy, onRent: () => void redeem(stage.item), onCancel: close }} onDone={close} />}
              {stage.kind === "reveal" && (
                <RevealScreen
                  gains={stage.gains}
                  onDone={() => {
                    // Back to the chest while there is one to look at; otherwise the stage empties.
                    const back = stage.back;
                    const left = back ? inventory.get(back.lootId) : undefined;
                    if (back && left && (left.count > 0 || left.lootId === ALWAYS)) setStage(back);
                    else close();
                  }}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {hover && !selected && inventory.get(hover.id) && <LootHoverCard item={inventory.get(hover.id)!} anchor={hover.rect} />}
      {selected && anchor && (
        <LootMenu
          key={selected.lootId}
          item={selected}
          anchor={anchor}
          inventory={inventory}
          onClose={() => setSelectedId(null)}
          onDisenchant={disenchant}
          onScreen={(recipe) => {
            const screen = screenOf(recipe);
            show({ kind: screen === "open" ? "open" : "meter", lootId: selected.lootId, recipe });
          }}
          championName={champions?.get(selected.parentStoreItemId ?? 0)?.name}
          championOwned={ownedChamps.has(selected.parentStoreItemId ?? 0)}
          onReroll={(i) => {
            // As in the client: Reroll opens the crafter with this shard in the first slot.
            show({ kind: "reroll" });
            setPicked([i.lootId]);
          }}
          onRedeem={(i) => show({ kind: "redeem", item: i })}
        />
      )}
      <ConfirmDialog open={rerollAsk} title={t("Reroll these 3 shards?")} confirmLabel={t("Reroll")} onCancel={() => setRerollAsk(false)} onConfirm={() => void reroll()}>
        <ul className="space-y-0.5 text-left">
          {pickedItems.map((i, n) => (
            <li key={n}>• {nameOf(i)}</li>
          ))}
        </ul>
        <div className="mt-3">{t("You get one random permanent item of the same kind.")}</div>
        <div className="mt-2 text-loss">{t("This can't be undone.")}</div>
      </ConfirmDialog>
      <LootErrorDialog error={failure} onClose={() => setFailure(null)} onReload={() => forceLootRefresh().then(() => refetch())} />
      <LootHelp open={help} onClose={() => setHelp(false)} />
    </div>
  );
}

/** Multi-Disenchant's bolt, the client's own drawing. */
const BOLT =
  "M8.3103 7.93103C9.34478 2.75862 9.34478 2.75862 9.68961 0C9.81451 0.915933 9.89417 1.62075 9.97775 2.36024C10.1249 3.66235 10.2842 5.07198 10.7241 7.93103C11.1017 10.3852 11.8735 13.7931 12.1034 14.1379H14.862L9.68961 20L3.82754 14.1379H6.93099C6.96272 13.9793 7.02177 13.7366 7.10728 13.3851C7.33156 12.4633 7.73782 10.7934 8.3103 7.93103ZM14.8622 12.4141L14.1725 4.82794L19.0001 9.65552L14.8622 12.4141ZM4.86225 5.17221L4.1726 12.7584L0.034668 9.99979L4.86225 5.17221Z";

function Tile({
  item,
  lit,
  dim,
  rest,
  taken,
  fresh,
  hint,
  onEnter,
  onLeave,
  onClick,
  onRight,
}: {
  item: LootItem;
  lit: boolean;
  dim: boolean;
  /** A crafter that doesn't take it is open: in its shade, but still a click away. */
  rest: boolean;
  taken: number;
  fresh: boolean;
  hint?: string;
  onEnter: (el: HTMLElement) => void;
  onLeave: () => void;
  onClick: (el: HTMLElement, e: MouseEvent) => void;
  onRight: (el: HTMLElement) => void;
}) {
  const none = item.count < 1;
  const essence = item.disenchantValue > 0 ? ` · ${item.disenchantLootName === "CURRENCY_cosmetic" ? t("{n} Orange Essence", { n: formatNumber(item.disenchantValue) }) : t("{n} Blue Essence", { n: formatNumber(item.disenchantValue) })}` : "";
  const note = item.itemStatus === "OWNED" ? ` · ${t("Owned")}` : item.redeemableStatus === "CHAMPION_NOT_OWNED" ? ` · ${t("Champion not owned")}` : "";
  return (
    <button
      aria-label={`${nameOf(item)}${essence}${note}`}
      title={hint}
      className={`group/tile relative isolate h-[69px] w-[69px] bg-hex-black transition-[opacity,filter] duration-150 ${dim ? "opacity-35" : none ? "opacity-60 grayscale-[0.7] hover:opacity-90" : ""}`}
      onMouseDown={noShiftTextSelect}
      onMouseEnter={(e) => onEnter(e.currentTarget)}
      onMouseLeave={onLeave}
      onClick={(e) => onClick(e.currentTarget, e)}
      onContextMenu={(e) => {
        e.preventDefault();
        onRight(e.currentTarget);
      }}
    >
      <LootTileArt item={item} name={nameOf(item)} lit={lit} />
      {lit && <LootClip src={`${LOOT_ASSETS}/loot_item_states/anim_item_state_context_menu_loop.webm`} loop className={`${CENTRED} h-[100px] w-[100px]`} />}
      <span aria-hidden className={`pointer-events-none absolute inset-0 bg-black/50 transition-opacity duration-150 ${rest ? "group-hover/tile:opacity-0" : "opacity-0"}`} />
      {/* The client's light on something new, until the pointer has been on it. */}
      <AnimatePresence>
        {fresh && <motion.img key="new" src={`${LOOT_ASSETS}/border_images/new_state.png`} alt={t("New")} exit={{ opacity: 0 }} transition={{ duration: DURATION.fade }} className="loot-new pointer-events-none absolute left-1/2 top-1/2 h-[88px] w-[88px] max-w-none -translate-x-1/2 -translate-y-1/2" />}
      </AnimatePresence>
      {(item.count !== 1 || taken > 0) && (
        <span className="absolute bottom-[3px] right-[4px] font-display text-[13px] font-medium leading-[16px] tracking-[0.075em] text-gold-soft [text-shadow:0_0_3px_#000,0_0_3px_#000]">
          {formatNumber(item.count)}
          {taken > 0 && (
            <>
              {" "}
              (<span className="text-loss">-{taken}</span>)
            </>
          )}
        </span>
      )}
    </button>
  );
}

export default function LootPage() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Crafting")} subtitle={t("Your Hextech loot and essences. Click an item to see what it can be crafted into.")} />}>
      <Loot />
    </RequiresClient>
  );
}

/** Loot › Mythic Shop: its own sub-tab, as in the client. */
function MythicShopView() {
  const { data, refetch } = useLcuQuery<LootItem[]>("/lol-loot/v1/player-loot", { refetchOn: ["/lol-loot/v1/player-loot"] });
  const mythic = data?.find((i) => i.lootId === "CURRENCY_mythic");
  return (
    <div className="relative -mx-6 -my-5 h-[calc(100vh-118px)] min-h-[600px]">
      <MythicShop balance={mythic?.count ?? 0} mythicIcon={ESSENCE_ICON.mythic} onBought={() => void refetch()} />
    </div>
  );
}

export function MythicShopPage() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Mythic Shop")} subtitle={t("Spend Mythic Essence on the client's rotating items.")} />}>
      <MythicShopView />
    </RequiresClient>
  );
}
