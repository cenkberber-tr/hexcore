import { useEffect, useMemo, useState } from "react";
import { errorMessage } from "@/lib/format";
import { resolveContext } from "@/lib/ddragon";
import { allItems, goldValues, loadItems, shopItems, type DDItem, type Item } from "@/lib/items";
import { loadModeLists, shopFilter, type ModeLists, type ShopId } from "@/lib/modeItems";
import { loadTooltipPack, type TooltipPack } from "@/lib/itemTooltips";
import { archivedItems, patchVersions, removedItems, soldOnRegularMap, type ArchivedItem, type Progress } from "@/lib/itemArchive";
import type { ClientBuild } from "@/lib/types";
import { useLcuQuery } from "./useLcuQuery";
import { useConnection } from "@/stores/connection";
import { useLang } from "@/i18n";

/** Data Dragon versions, newest first (one per patch). */
let versionList: Promise<string[]> | null = null;
export function ddVersions(): Promise<string[]> {
  if (!versionList) {
    versionList = fetch("https://ddragon.leagueoflegends.com/api/versions.json").then((r) => {
      if (!r.ok) throw new Error(`Data Dragon request failed (HTTP ${r.status})`);
      return r.json() as Promise<string[]>;
    });
    versionList.catch(() => (versionList = null));
  }
  return versionList;
}

/**
 * Current items (the client's patch when connected, else the latest) in the
 * app's language: the shop of a game mode, every item by id, and gold values.
 */
export function useItems(shop: ShopId = "sr") {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: build, error: buildError } = useLcuQuery<ClientBuild>("/system/v1/builds");
  const locale = useLang() === "tr" ? "tr_TR" : "en_US";
  const ready = !connected || build !== undefined || !!buildError;
  const [state, setState] = useState<{ version: string; locale: string; data: Record<string, DDItem> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Which items each mode sells; null when they couldn't be loaded (then Data Dragon's map flags are used).
  const [lists, setLists] = useState<{ version: string; lists: ModeLists | null } | null>(null);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    setError(null);
    resolveContext(build?.version, locale)
      .then(async (ctx) => {
        const data = await loadItems(ctx.version, ctx.locale);
        if (alive) setState({ version: ctx.version, locale: ctx.locale, data });
        const modeLists = await loadModeLists(ctx.version).catch(() => null);
        if (alive) setLists({ version: ctx.version, lists: modeLists });
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [ready, build?.version, locale]);

  // Removed items from every older patch (read once, then kept in IndexedDB).
  const [archive, setArchive] = useState<{ key: string; list: ArchivedItem[] | null; progress: Progress | null; error: string | null } | null>(null);
  const archiveKey = state ? `${state.version}|${state.locale}` : "";
  const listsReady = !!lists && !!state && lists.version === state.version;
  useEffect(() => {
    if (shop !== "removed" || !state || !lists || !listsReady || archive?.key === archiveKey) return;
    let alive = true;
    setArchive({ key: archiveKey, list: null, progress: null, error: null });
    // Names the regular shops sell now (Arena brings old items back as its own pool, so not Arena).
    const soldIds = lists.lists ? [...(lists.lists.sr ?? []), ...(lists.lists.aram ?? []), ...(lists.lists.mayhem ?? [])] : Object.keys(state.data).filter((id) => soldOnRegularMap(state.data[id]!));
    const sold = soldIds.map((id) => state.data[id]?.name ?? "").filter(Boolean);
    ddVersions()
      .then((all) => {
        const versions = patchVersions(all);
        const start = Math.max(0, versions.findIndex((v) => v.split(".").slice(0, 2).join(".") === state.version.split(".").slice(0, 2).join(".")));
        return removedItems(versions.slice(start), state.locale, sold, (progress) => alive && setArchive((a) => (a && a.key === archiveKey ? { ...a, progress } : a)));
      })
      .then((list) => alive && setArchive({ key: archiveKey, list, progress: null, error: null }))
      .catch((e) => alive && setArchive({ key: archiveKey, list: null, progress: null, error: errorMessage(e) }));
    return () => {
      alive = false;
      // Started again next time the shop is opened.
      setArchive((a) => (a && !a.list ? null : a));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per patch and language
  }, [shop, archiveKey, listsReady]);

  const modeLists = lists && state && lists.version === state.version ? lists.lists : undefined;
  const archived = useMemo(() => (archive?.list && archive.key === archiveKey ? archivedItems(archive.list) : null), [archive, archiveKey]);
  const derived = useMemo(() => {
    if (!state || modeLists === undefined) return null;
    const byId = allItems(state.data);
    const keep = shopFilter(shop, state.data, modeLists);
    const gold = goldValues(byId);
    let list = shopItems(state.data, keep);
    let added = 0;
    if (shop === "removed" && archived) {
      for (const [k, v] of archived.byId) byId.set(k, v);
      // The current patch's copy wins when it still has the item.
      const names = new Set(list.map((i) => i.name));
      const extra = archived.shop.filter((i) => !names.has(i.name));
      added = extra.length;
      list = [...list, ...extra].sort((a, b) => a.gold.total - b.gold.total || a.name.localeCompare(b.name));
    }
    return { shop: list, keep, byId, gold, added };
  }, [state, shop, modeLists, archived]);

  const archiveState = shop === "removed" && archive?.key === archiveKey ? { loading: !archive.list && !archive.error, progress: archive.progress, error: archive.error, count: derived?.added ?? 0 } : null;

  return {
    version: state?.version ?? null,
    locale: state?.locale ?? locale,
    raw: state?.data ?? null,
    error,
    archive: archiveState,
    shop: derived?.shop ?? null,
    keep: derived?.keep ?? null,
    byId: derived?.byId ?? null,
    gold: derived?.gold ?? null,
  } as {
    version: string | null;
    locale: string;
    raw: Record<string, DDItem> | null;
    error: string | null;
    /** The "removed" shop's older items: loading progress (null for other shops). */
    archive: { loading: boolean; progress: Progress | null; error: string | null; count: number } | null;
    shop: Item[] | null;
    /** Whether an item id belongs to this shop (for the patch-to-patch changes). */
    keep: ((id: string, item: DDItem) => boolean) | null;
    byId: Map<string, Item> | null;
    gold: ReturnType<typeof goldValues> | null;
  };
}

/**
 * Item texts with their real values (see itemTooltips.ts). Null until loaded
 * or when CommunityDragon can't be reached; callers then use Data Dragon's text.
 */
export function useTooltipPack(version: string | null, locale: string): TooltipPack | null {
  const [pack, setPack] = useState<{ key: string; pack: TooltipPack } | null>(null);
  const key = `${version}|${locale}`;
  useEffect(() => {
    if (!version) return;
    let alive = true;
    loadTooltipPack(version, locale)
      .then((p) => alive && setPack({ key, pack: p }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [version, locale, key]);
  return pack?.key === key ? pack.pack : null;
}
