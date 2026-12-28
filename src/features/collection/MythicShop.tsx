// The Mythic Shop, laid out like the client's (Loot → Mythic Shop): search and
// the sections on the left, wide cards for featured items and skins, small
// ones for the rest, each with its price and a gold timer pill. Clicking an
// item asks to buy it, one at a time, as in the client.
import { Modal } from "@/components/Modal";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock, Search, X } from "lucide-react";
import { GameImage, InlineError, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { buyItem, parseMythicShop, type MythicSection, type ShoppeStore, type StoreItem } from "@/lib/store";
import { notify } from "@/stores/notifications";
import { useConnection } from "@/stores/connection";
import { lcu } from "@/lib/lcu";
import type { InventoryItem } from "@/lib/types";
import { fold } from "@/lib/searchText";
import { localeTag, t, tk } from "@/i18n";

/** Section order and names as in the client. */
const SECTIONS: { id: MythicSection; label: string }[] = [
  { id: "featured", label: tk("Featured") },
  { id: "biweekly", label: tk("Every two weeks") },
  { id: "weekly", label: tk("Weekly") },
  { id: "daily", label: tk("Daily") },
];

interface SkinData {
  id: number;
  name: string;
  tilePath?: string;
  contentId?: string;
  chromas?: { id: number; name: string; chromaPath?: string; contentId?: string }[];
}

interface Content {
  kind: string;
  /** In-game id (icon id, skin or chroma id, Little Legend item id…). */
  id: number;
  name: string;
  image?: string;
  skinId?: number;
}

/** The client inventory that holds each kind of Mythic Shop item (chromas are listed with skins). */
const INVENTORY: Record<string, string> = {
  icon: "SUMMONER_ICON",
  emote: "EMOTE",
  ward: "WARD_SKIN",
  skin: "CHAMPION_SKIN",
  chroma: "CHAMPION_SKIN",
  finisher: "NEXUS_FINISHER",
  companion: "COMPANION",
};

const ownedIds = (list: InventoryItem[] | null | undefined) => new Set((list ?? []).filter((i) => i.owned).map((i) => i.itemId));

/**
 * What the account owns, from the client's inventory. The shop's own
 * ownedQuantity isn't updated after a purchase (2026-11-29: a bought item
 * stayed on sale, and buying it again "succeeded" without charging), so
 * ownership is checked here too.
 */
function useOwnedContent() {
  const opts = { refetchOn: ["/lol-inventory/"] };
  const icons = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/SUMMONER_ICON", opts);
  const emotes = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/EMOTE", opts);
  const wards = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/WARD_SKIN", opts);
  const skins = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/CHAMPION_SKIN", opts);
  const finishers = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/NEXUS_FINISHER", opts);
  const companions = useLcuQuery<InventoryItem[]>("/lol-inventory/v2/inventory/COMPANION", opts);
  return useMemo(
    () =>
      new Map<string, Set<number>>([
        ["SUMMONER_ICON", ownedIds(icons.data)],
        ["EMOTE", ownedIds(emotes.data)],
        ["WARD_SKIN", ownedIds(wards.data)],
        ["CHAMPION_SKIN", ownedIds(skins.data)],
        ["NEXUS_FINISHER", ownedIds(finishers.data)],
        ["COMPANION", ownedIds(companions.data)],
      ]),
    [icons.data, emotes.data, wards.data, skins.data, finishers.data, companions.data],
  );
}

/** Asks the client right now whether the account owns this item (false when it can't tell). */
async function ownsNow(c: Content | undefined): Promise<boolean> {
  const inv = c && INVENTORY[c.kind];
  if (!c || !inv) return false;
  const list = await lcu.get<InventoryItem[]>(`/lol-inventory/v2/inventory/${inv}`).catch(() => null);
  return ownedIds(list).has(c.id);
}

const mythicBalance = () =>
  lcu
    .get<Record<string, number>>('/lol-inventory/v1/wallet?currencyTypes=["lol_mythic_essence"]')
    .then((w) => w.lol_mythic_essence ?? null)
    .catch(() => null);

/**
 * Entries bought in this app since League connected. Kept outside the
 * component so switching tabs doesn't forget them, and reset when League
 * reconnects (possibly as another account).
 */
const bought = { epoch: -1, keys: new Set<string>() };
function boughtKeys() {
  const epoch = useConnection.getState().epoch;
  if (bought.epoch !== epoch) {
    bought.epoch = epoch;
    bought.keys = new Set();
  }
  return bought.keys;
}

/** Mythic Shop entries name their item by contentId: look it up (name and picture in the app's language). */
function useContentIndex() {
  const { data: skinData } = useGameData<Record<string, SkinData>>("skins.json");
  const { data: iconData } = useGameData<{ id: number; title: string; imagePath?: string; contentId?: string }[]>("summoner-icons.json");
  const { data: emoteData } = useGameData<{ id: number; name: string; inventoryIcon?: string; contentId?: string }[]>("summoner-emotes.json");
  const { data: wardData } = useGameData<{ id: number; name: string; wardImagePath?: string; contentId?: string }[]>("ward-skins.json");
  const { data: finisherData } = useGameData<{ itemId: number; translatedName: string; splashPath?: string; iconPath?: string; contentId?: string }[]>("nexusfinishers.json");
  const { data: companionData } = useGameData<{ itemId: number; name: string; loadoutsIcon?: string; contentId?: string }[]>("companions.json");
  return useMemo(() => {
    const m = new Map<string, Content>();
    for (const x of iconData ?? []) if (x.contentId) m.set(x.contentId, { kind: "icon", id: x.id, name: x.title, image: x.imagePath });
    for (const x of emoteData ?? []) if (x.contentId) m.set(x.contentId, { kind: "emote", id: x.id, name: x.name, image: x.inventoryIcon });
    for (const x of wardData ?? []) if (x.contentId) m.set(x.contentId, { kind: "ward", id: x.id, name: x.name, image: x.wardImagePath });
    for (const x of Object.values(skinData ?? {})) {
      if (x.contentId) m.set(x.contentId, { kind: "skin", id: x.id, name: x.name, image: x.tilePath, skinId: x.id });
      for (const c of x.chromas ?? []) if (c.contentId) m.set(c.contentId, { kind: "chroma", id: c.id, name: c.name, image: c.chromaPath });
    }
    // Nexus Finishers (e.g. "Light the Match") and Little Legends are sold there too.
    for (const x of finisherData ?? []) if (x.contentId) m.set(x.contentId, { kind: "finisher", id: x.itemId, name: x.translatedName, image: x.splashPath || x.iconPath });
    for (const x of companionData ?? []) if (x.contentId) m.set(x.contentId, { kind: "companion", id: x.itemId, name: x.name, image: x.loadoutsIcon });
    return m;
  }, [iconData, emoteData, wardData, skinData, finisherData, companionData]);
}

/** "13g. 15sa. 34dk." like the client's timer pills (English: "13d 15h 34m"). */
export function rotationLeft(ends: string | null | undefined): string | null {
  if (!ends) return null;
  const min = Math.floor((Date.parse(ends) - Date.now()) / 60000);
  if (!Number.isFinite(min) || min < 0) return null;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return t("{d}d {h}h {m}m", { d, h, m });
  if (h > 0) return t("{h}h {m}m", { h, m });
  return t("{m}m", { m: Math.max(1, m) });
}

function MythicCard({ item, mythicIcon, wide, showTimer, onClick }: { item: StoreItem; mythicIcon: string | null; wide: boolean; showTimer: boolean; onClick: () => void }) {
  const splash = item.skinId !== undefined;
  const img = splash ? skinSplashUrl(item.skinId!) : lcuAssetUrl(item.image);
  const left = showTimer ? rotationLeft(item.mythic?.endsAt) : null;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={item.owned}
      className={`group relative h-[235px] overflow-hidden border border-grey-4 bg-hex-black text-center transition-colors hover:border-gold-4 ${wide ? "col-span-2" : ""} ${item.owned ? "cursor-default" : ""}`}
    >
      <GameImage
        src={img}
        alt={item.name}
        className={splash || item.subInventoryType === "finisher" ? "absolute inset-0 h-full w-full object-cover object-[center_20%]" : `absolute inset-x-0 top-4 mx-auto w-[85%] object-contain ${item.name.length > 28 ? "h-[126px]" : "h-[150px]"}`}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-hex-black via-hex-black/50 to-transparent" />
      {left && (
        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-gold-3 px-2 py-0.5 text-[12px] font-bold text-hex-black">
          <Clock size={12} strokeWidth={2.5} /> {left}
        </span>
      )}
      <div className="absolute inset-x-3 bottom-3 flex flex-col items-center gap-1">
        <div className="text-[15px] font-semibold leading-tight text-gold-1">{item.name}</div>
        {item.owned ? (
          <div className="flex items-center gap-1 text-[13px] font-semibold text-teal-soft">
            <Check size={13} strokeWidth={3} /> {t("Owned")}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[14px] font-semibold text-grey-1">
            {mythicIcon && <GameImage src={mythicIcon} alt="" className="h-4 w-4 object-contain" />}
            {formatNumber(item.prices.ME ?? 0)}
          </div>
        )}
      </div>
    </button>
  );
}

/**
 * The client's purchase window: the item's art, its name, the licence line,
 * then one price button with the balance after buying (or "Not enough
 * balance" in red, the button disabled).
 */
function PurchaseWindow({
  item,
  balance,
  mythicIcon,
  busy,
  onClose,
  onBuy,
}: {
  item: StoreItem;
  balance: number;
  mythicIcon: string | null;
  busy: boolean;
  onClose: () => void;
  onBuy: () => void;
}) {
  const price = item.prices.ME ?? 0;
  const enough = price <= balance;
  const canBuy = enough && !item.owned;
  const splash = item.skinId !== undefined;
  const img = splash ? skinSplashUrl(item.skinId!) : lcuAssetUrl(item.image);
  return (
    <Modal open onClose={onClose} label={item.name} className="relative w-[700px] max-w-[92vw]">
        <button
          className="absolute -right-4 -top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border-2 border-gold-4 bg-grey-4 text-gold-soft hover:border-gold-2 hover:text-gold-1"
          onClick={onClose}
          aria-label={t("Close")}
        >
          <X size={16} strokeWidth={2.5} />
        </button>
        {splash || item.subInventoryType === "finisher" ? (
          <div className="relative h-[320px] overflow-hidden">
            <GameImage src={img} alt={item.name} className="h-full w-full object-cover object-[center_20%]" />
            <div className="absolute inset-0 bg-gradient-to-t from-hex-black via-transparent to-transparent" />
          </div>
        ) : (
          <div className="flex justify-center pt-8">
            <GameImage src={img} alt={item.name} className="h-[250px] w-[250px] object-contain" />
          </div>
        )}
        <div className="flex flex-col items-center gap-3 px-8 pb-7 pt-4 text-center">
          <h3 className="text-[20px] font-bold text-gold-1">{item.name}</h3>
          <p className="text-[14px] text-grey-1">{t("This purchase gives you a licence to this digital content.")}</p>
          {item.owned ? (
            <p className="flex items-center gap-1.5 text-[14px] font-semibold text-teal-soft">
              <Check size={14} strokeWidth={3} /> {t("You already own this.")}
            </p>
          ) : (
            !enough && <p className="text-[14px] text-loss">{t("Not enough balance.")}</p>
          )}
          <button
            disabled={!canBuy || busy}
            onClick={onBuy}
            className="mt-1 flex min-w-[110px] items-center justify-center gap-2 border-2 border-gold-4 bg-grey-4 px-5 py-1.5 text-[16px] font-bold text-gold-1 transition-colors enabled:hover:border-gold-2 enabled:hover:bg-[#2a2f36] disabled:border-grey-3 disabled:text-grey-2"
          >
            {busy ? <Spinner size={14} /> : mythicIcon && <GameImage src={mythicIcon} alt="" className="h-4 w-4 object-contain" />}
            {formatNumber(price)}
          </button>
          {canBuy && (
            <p className="flex items-center gap-1.5 text-[12px] uppercase tracking-wider text-grey-1">
              {t("New balance:")} {mythicIcon && <GameImage src={mythicIcon} alt="" className="h-3.5 w-3.5 object-contain" />} {formatNumber(balance - price)}
            </p>
          )}
        </div>
    </Modal>
  );
}

export function MythicShop({ balance: lootBalance, mythicIcon, onBought }: { balance: number; mythicIcon: string | null; onBought: () => void }) {
  // The wallet updates right after a purchase; the loot list (where the balance came from) only some time later.
  const walletQ = useLcuQuery<Record<string, number>>('/lol-inventory/v1/wallet?currencyTypes=["lol_mythic_essence"]', { refetchOn: ["/lol-inventory/v1/wallet"] });
  const balance = walletQ.data?.lol_mythic_essence ?? lootBalance;
  const shoppeQ = useLcuQuery<{ data?: ShoppeStore[] }>("/lol-shoppefront/v1/stores");
  const content = useContentIndex();
  const ownedContent = useOwnedContent();
  const [boughtTick, setBoughtTick] = useState(0);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<MythicSection>("featured");
  const [confirm, setConfirm] = useState<StoreItem | null>(null);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const jumpingUntil = useRef(0);
  const sectionRefs = useRef<Partial<Record<MythicSection, HTMLElement | null>>>({});

  const items = useMemo<StoreItem[]>(
    () =>
      parseMythicShop(shoppeQ.data ?? {}).map((e) => {
        const c = content.get(e.contentId);
        const inv = c && INVENTORY[c.kind];
        const owned = e.owned || (!!c && !!inv && !!ownedContent.get(inv)?.has(c.id)) || boughtKeys().has(`MYTHIC:${e.entryId}`);
        return {
          key: `MYTHIC:${e.entryId}`,
          itemId: 0,
          inventoryType: "MYTHIC",
          subInventoryType: c?.kind ?? "",
          category: "MYTHIC" as const,
          // The client calls chromas "<skin> (<colour>) Chroma" ("… Rengi").
          name: c ? (c.kind === "chroma" ? t("{name} Chroma", { name: c.name }) : c.name) : e.name,
          owned,
          image: c?.image,
          skinId: c?.skinId,
          releaseDate: 0,
          prices: { ME: e.price },
          mythic: { storeId: e.storeId, entryId: e.entryId, paymentKey: e.paymentKey, section: e.section, endsAt: e.endsAt, contentId: e.contentId },
        };
      }),
    // boughtTick: re-read boughtKeys() after a purchase.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shoppeQ.data, content, ownedContent, boughtTick],
  );
  // A rotation that ends while the page is open: the new one is asked for a moment later.
  const { refetch } = shoppeQ;
  useEffect(() => {
    const now = Date.now();
    const next = Math.min(...items.map((i) => Date.parse(i.mythic?.endsAt ?? "")).filter((ms) => ms > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => void refetch(), Math.min(next - now + 5000, 2 ** 31 - 1));
    return () => window.clearTimeout(timer);
  }, [items, refetch]);
  const q = fold(query.trim());
  const shown = items.filter((i) => !q || fold(i.name).includes(q));
  const groups = SECTIONS.map((s) => ({ ...s, list: shown.filter((i) => i.mythic?.section === s.id) })).filter((g) => g.list.length > 0);

  // Highlight the section at the top of the list while scrolling, as the client does.
  function onScroll() {
    // While a click on the side list scrolls there, keep that section highlighted.
    if (Date.now() < jumpingUntil.current) return;
    const top = scroller.current?.getBoundingClientRect().top ?? 0;
    let current: MythicSection = groups[0]?.id ?? "featured";
    for (const g of groups) {
      const el = sectionRefs.current[g.id];
      if (el && el.getBoundingClientRect().top - top <= 40) current = g.id;
    }
    setActive(current);
  }
  function jump(id: MythicSection) {
    jumpingUntil.current = Date.now() + 900;
    setActive(id);
    sectionRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function markBought(item: StoreItem) {
    boughtKeys().add(item.key);
    setBoughtTick((n) => n + 1);
  }

  async function buy(item: StoreItem) {
    setBusy(true);
    const c = item.mythic ? content.get(item.mythic.contentId) : undefined;
    try {
      // Checked again right before buying: the shop takes the request even for something you own.
      if (await ownsNow(c)) {
        markBought(item);
        notify.info(t("You already own {name}", { name: item.name }), t("It wasn't bought again and no Mythic Essence was spent."));
        return;
      }
      const price = item.prices.ME ?? 0;
      const before = await mythicBalance();
      await buyItem({ item, currency: "ME", price });
      // The wallet takes a moment to update; if nothing was spent, the shop didn't sell it.
      let after = await mythicBalance();
      for (let i = 0; i < 3 && before !== null && after === before && price > 0; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        after = await mythicBalance();
      }
      markBought(item);
      if (before !== null && after === before && price > 0) {
        notify.info(t("{name} wasn't charged", { name: item.name }), t("The shop accepted the request but no Mythic Essence was spent, so you most likely own it already."));
      } else {
        notify.success(t("Bought {name}", { name: item.name }));
      }
      await Promise.all([shoppeQ.refetch(), walletQ.refetch()]);
      onBought();
      // The loot list catches up a little later.
      setTimeout(onBought, 2500);
    } catch (e) {
      notify.error(t("Could not buy {name}", { name: item.name }), errorMessage(e));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  if (shoppeQ.error && !shoppeQ.data) return <InlineError message={shoppeQ.error} />;

  return (
    <div className="flex h-full gap-6">
      <aside className="flex w-[250px] shrink-0 flex-col gap-4">
        <div className="relative">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gold-1" />
          <input className="lol-input h-10 border-gold-5 pl-8" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <nav className="flex flex-col">
          {SECTIONS.map((s) => {
            const has = groups.some((g) => g.id === s.id);
            return (
              <button
                key={s.id}
                disabled={!has}
                onClick={() => jump(s.id)}
                className={`border-l-2 px-4 py-2.5 text-left text-[16px] font-bold transition-colors ${
                  active === s.id && has ? "border-gold-3 bg-grey-4 text-gold-1" : has ? "border-transparent text-grey-1 hover:text-gold-1" : "border-transparent text-grey-3"
                }`}
              >
                {t(s.label)}
              </button>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* The balance is in the sub-tab row (LootWallet), as on the other Loot pages. */}
        <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto pr-2">
          {!shoppeQ.data ? (
            <div className="flex h-60 items-center justify-center">
              <Spinner size={26} />
            </div>
          ) : groups.length === 0 ? (
            <div className="p-6 text-[12px] text-grey-faint">{t("Nothing to show.")}</div>
          ) : (
            groups.map((g) => {
              // The most common end time in the section goes in its header; cards ending at another time keep their own pill.
              const ends = new Map<string, number>();
              for (const i of g.list) if (i.mythic?.endsAt) ends.set(i.mythic.endsAt, (ends.get(i.mythic.endsAt) ?? 0) + 1);
              const sectionEnd = [...ends.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
              const left = rotationLeft(sectionEnd);
              return (
                <section key={g.id} ref={(el) => (sectionRefs.current[g.id] = el)} className="mb-6">
                  <div className="mb-3 flex items-center gap-3 border-b border-gold-5/70 pb-2">
                    <h3 className="text-[16px] font-bold text-gold-1">{t(g.label)}</h3>
                    {left && (
                      <span className="flex items-center gap-1 rounded-full bg-gold-3 px-2 py-0.5 text-[12px] font-bold text-hex-black" title={t("Changes {when}", { when: new Date(sectionEnd!).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })}>
                        <Clock size={12} strokeWidth={2.5} /> {left}
                      </span>
                    )}
                    <span className="ml-auto text-[12px] text-grey-2">{t("{n} items", { n: g.list.length })}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-5">
                    {g.list.map((i) => (
                      <MythicCard
                        key={i.key}
                        item={i}
                        mythicIcon={mythicIcon}
                        wide={i.subInventoryType === "skin" || i.subInventoryType === "finisher"}
                        showTimer={!!i.mythic?.endsAt && i.mythic.endsAt !== sectionEnd}
                        onClick={() => !busy && setConfirm(i)}
                      />
                    ))}
                  </div>
                </section>
              );
            })
          )}
          <p className="pb-2 text-[11px] text-grey-2">{t("The daily, weekly and two-weekly items are this account's own rotation, as in the client.")}</p>
          {/* Room under the last section, so even "Daily" can scroll to the top (and be selected). */}
          <div aria-hidden className="h-[calc(100vh-420px)]" />
        </div>
      </div>

      {confirm && <PurchaseWindow item={confirm} balance={balance} mythicIcon={mythicIcon} busy={busy} onClose={() => !busy && setConfirm(null)} onBuy={() => void buy(confirm)} />}
    </div>
  );
}
