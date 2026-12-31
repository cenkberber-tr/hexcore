// What came to the collection since you last looked, as the client marks it: a dot on the sub-tab
// and a glow on the thing. Icons and emotes have the client's own notices; skins, wards, chromas and
// finishers are compared with the tab's last visit; runes with pages the client had to change.
// The client's own setting for collection notices turns the dots off here too.
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useGameData } from "@/lib/gameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcu } from "@/lib/lcu";
import type { InventoryItem } from "@/lib/types";
import { loadPrefs, useCollectionPrefs, type PrefTab } from "@/stores/collectionPrefs";
import { useConnection } from "@/stores/connection";
import { NOTICES_OFF, unread, type Notice } from "@/features/profile/identityNews";
import type { CollectionTab } from "./collectionTabs";
import { riotDate } from "./parts";

type NoticeType = "SUMMONER_ICON" | "EMOTE" | "SKIN_BORDER";

function useNotices(type: NoticeType, on = true) {
  const path = `/lol-inventory/v1/notifications/${type}`;
  return useLcuQuery<Notice[]>(on ? path : null, { refetchOn: [path], retry: false });
}

/** Whether a thing is new on this visit. Opening the tab tells the client you have seen them. */
export function useNewItems(type: NoticeType | null): (id: number) => boolean {
  const q = useNotices(type ?? "EMOTE", type !== null);
  const fresh = useRef(new Set<number>());
  const told = useRef(new Set<number>());
  for (const n of unread(q.data)) fresh.current.add(n.itemId);
  useEffect(() => {
    for (const n of unread(q.data)) {
      if (told.current.has(n.id)) continue;
      told.current.add(n.id);
      void lcu.post("/lol-inventory/v1/notification/acknowledge", n.id).catch(() => told.current.delete(n.id));
    }
  }, [q.data]);
  return useCallback((id: number) => fresh.current.has(id), []);
}

const BY_VISIT: PrefTab[] = ["skins", "wards", "chromas", "finishers"];

/** The sub-tabs that get a dot. */
export function useCollectionDots(): ReadonlySet<CollectionTab> {
  const { data: setting, loading } = useLcuQuery<{ data?: { disableCollectionsNotifications?: boolean } | null }>("/lol-settings/v2/account/LCUPreferences/lol-notifications", {
    refetchOn: ["/lol-settings/v2/account/LCUPreferences/lol-notifications"],
    retry: false,
  });
  const on = !!setting && !loading && !setting.data?.disableCollectionsNotifications;
  const icons = useNotices("SUMMONER_ICON", on);
  const emotes = useNotices("EMOTE", on);
  const borders = useNotices("SKIN_BORDER", on);
  const inventory = (type: string) => (on ? `/lol-inventory/v2/inventory/${type}` : null);
  const skins = useLcuQuery<InventoryItem[]>(inventory("CHAMPION_SKIN"), { refetchOn: ["/lol-inventory/v2/inventory/CHAMPION_SKIN"] });
  const wards = useLcuQuery<InventoryItem[]>(inventory("WARD_SKIN"), { refetchOn: ["/lol-inventory/v2/inventory/WARD_SKIN"] });
  const finishers = useLcuQuery<InventoryItem[]>(inventory("NEXUS_FINISHER"), { refetchOn: ["/lol-inventory/v2/inventory/NEXUS_FINISHER"] });
  const runes = useLcuQuery<boolean>(on ? "/lol-perks/v1/show-auto-modified-pages-notification" : null, { refetchOn: ["/lol-perks/v1/show-auto-modified-pages-notification"], retry: false });
  // Skins and chromas share one inventory: this tells them apart.
  const { data: catalog } = useGameData<Record<string, { chromas?: { id: number }[] | null }>>(on ? "skins.json" : null);
  const epoch = useConnection((s) => s.epoch);
  const tabs = useCollectionPrefs((s) => s.tabs);
  useEffect(() => {
    if (on) for (const tab of BY_VISIT) void loadPrefs(tab);
  }, [on, epoch]);

  return useMemo(() => {
    const out = new Set<CollectionTab>();
    if (!on) return out;
    const since = (tab: PrefTab, list: InventoryItem[] | undefined) => {
      const visit = tabs[tab]?.lastVisit;
      return !!visit && !!list?.some((i) => i.ownershipType !== "F2P" && riotDate(i.purchaseDate) >= visit);
    };
    if (unread(icons.data).length) out.add("icons");
    if (unread(emotes.data).length) out.add("emotes");
    if (catalog && skins.data) {
      const chromas = new Set(Object.values(catalog).flatMap((s) => (s.chromas ?? []).map((c) => c.id)));
      if (since("skins", skins.data.filter((i) => !chromas.has(i.itemId))) || unread(borders.data).length) out.add("skins");
      if (since("chromas", skins.data.filter((i) => chromas.has(i.itemId)))) out.add("chromas");
    }
    if (since("wards", wards.data)) out.add("wards");
    if (since("finishers", finishers.data)) out.add("finishers");
    if (runes.data === true) out.add("runes");
    return out;
  }, [on, tabs, icons.data, emotes.data, borders.data, skins.data, wards.data, finishers.data, runes.data, catalog]);
}

/**
 * Whether skins or chromas came after their tab was last opened. Both share one inventory, and which is
 * which takes the big skin list: "which" asks for it, only where a date falls between the two visits.
 */
export function newestSince(bought: number[], skins: number, chromas: number): boolean | "which" {
  if (!skins || !chromas) return false;
  const newest = Math.max(0, ...bought);
  return newest >= Math.max(skins, chromas) ? true : newest >= Math.min(skins, chromas) ? "which" : false;
}

/** The light on Collection in the top bar, by the client's rule: new icons, emotes, borders, skins, chromas or wards. */
export function useCollectionAlert(): boolean {
  const { data: setting, loading } = useLcuQuery<{ data?: { disableCollectionsNotifications?: boolean } | null }>(NOTICES_OFF, { refetchOn: [NOTICES_OFF], retry: false });
  const on = !loading && !setting?.data?.disableCollectionsNotifications;
  const notices = [useNotices("SUMMONER_ICON", on), useNotices("EMOTE", on), useNotices("SKIN_BORDER", on)];
  const inventory = (type: string) => (on ? `/lol-inventory/v2/inventory/${type}` : null);
  const skins = useLcuQuery<InventoryItem[]>(inventory("CHAMPION_SKIN"), { refetchOn: ["/lol-inventory/v2/inventory/CHAMPION_SKIN"] }).data;
  const wards = useLcuQuery<InventoryItem[]>(inventory("WARD_SKIN"), { refetchOn: ["/lol-inventory/v2/inventory/WARD_SKIN"] }).data;
  const epoch = useConnection((s) => s.epoch);
  const tabs = useCollectionPrefs((s) => s.tabs);
  useEffect(() => {
    if (on) for (const tab of ["skins", "chromas", "wards"] as const) void loadPrefs(tab);
  }, [on, epoch]);
  const visits = { skins: tabs.skins?.lastVisit ?? 0, chromas: tabs.chromas?.lastVisit ?? 0, wards: tabs.wards?.lastVisit ?? 0 };
  const bought = useMemo(() => (skins ?? []).filter((i) => i.ownershipType !== "F2P").map((i) => ({ id: i.itemId, at: riotDate(i.purchaseDate) })), [skins]);
  const some = useMemo(() => newestSince(bought.map((b) => b.at), visits.skins, visits.chromas), [bought, visits.skins, visits.chromas]);
  const { data: catalog } = useGameData<Record<string, { chromas?: { id: number }[] | null }>>(on && some === "which" ? "skins.json" : null);
  const skinOrChroma = useMemo(() => {
    if (some !== "which") return some;
    if (!catalog) return false;
    const chromas = new Set(Object.values(catalog).flatMap((s) => (s.chromas ?? []).map((c) => c.id)));
    return bought.some((b) => b.at >= (chromas.has(b.id) ? visits.chromas : visits.skins));
  }, [some, catalog, bought, visits.skins, visits.chromas]);
  const ward = !!visits.wards && !!wards?.some((i) => i.ownershipType !== "F2P" && riotDate(i.purchaseDate) >= visits.wards);
  return on && (notices.some((n) => unread(n.data).length > 0) || skinOrChroma || ward);
}
