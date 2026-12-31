// The Mythic Shop, laid out as the client's (Loot → Mythic Shop, its shoppefront): search and the
// sections on the left, cards of 188 px beside them, some twice as wide or tall as the shop says,
// each with its price. Clicking an item asks to buy it, one at a time.
import { Modal } from "@/components/Modal";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { PageBackdrop } from "@/components/PageBackdrop";
import { ResetTimer } from "@/components/ResetTimer";
import { GameImage, InlineError, Spinner } from "@/components/ui";
import { FlatButton } from "@/features/client-tools/play/FlatButton";
import { RoundButton, SANCTUM_BG, STATIC_ART } from "@/features/loot/sanctum/parts";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { rotationLeft } from "@/lib/rotationLeft";
import { errorMessage, formatNumber } from "@/lib/format";
import { useGameData } from "@/lib/gameData";
import { buyItem, parseMythicShop, type MythicSection, type ShoppeStore, type StoreItem } from "@/lib/store";
import { notify } from "@/stores/notifications";
import { useConnection } from "@/stores/connection";
import { lcu } from "@/lib/lcu";
import type { InventoryItem } from "@/lib/types";
import { fold } from "@/lib/searchText";
import { localeTag, t, tk, useLang } from "@/i18n";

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

const SIZE = { "long-tile": "col-span-2 h-[188px] w-[392px]", "tall-tile": "row-span-2 h-[392px] w-[188px]", "large-square": "col-span-2 row-span-2 h-[392px] w-[392px]" };
const isSplash = (item: StoreItem) => item.skinId !== undefined || item.subInventoryType === "finisher";
const artOf = (item: StoreItem) => (item.skinId !== undefined ? skinSplashUrl(item.skinId) : lcuAssetUrl(item.image));

function MythicCard({ item, mythicIcon, plain, showTimer, onClick }: { item: StoreItem; mythicIcon: string | null; /** Every card small, as while searching. */ plain: boolean; showTimer: boolean; onClick: () => void }) {
  const left = showTimer ? rotationLeft(item.mythic?.endsAt) : null;
  const size = !plain && item.mythic?.tile ? SIZE[item.mythic.tile] : "h-[188px] w-[188px]";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={item.owned}
      className={`group relative block overflow-hidden border border-solid border-grey-4 text-center enabled:hover:[border-image:linear-gradient(rgb(var(--gold-2)),rgb(var(--gold-3)))_1] ${size} ${item.owned ? "cursor-default" : ""}`}
    >
      <GameImage
        src={artOf(item)}
        alt={item.name}
        className={
          isSplash(item)
            ? "absolute inset-0 h-full w-full object-cover object-[50%_20%]"
            : item.subInventoryType === "icon"
              ? "absolute left-1/2 top-[19px] h-[93px] w-[93px] -translate-x-1/2 object-contain"
              : "absolute left-1/2 top-0 h-[188px] w-[188px] -translate-x-1/2 object-contain"
        }
      />
      <span aria-hidden className={`absolute inset-0 ${item.owned ? "bg-black/70" : "bg-[linear-gradient(transparent,75%,rgba(0,0,0,.7))]"}`} />
      {/* The client's open lock, over a card that can be bought. */}
      {!item.owned && <img src={`${STATIC_ART}/images/shoppefront/assets/default/unlock.svg`} alt="" draggable={false} className="absolute left-[calc(50%-27px)] top-[calc(50%-27px)] h-[55px] w-[55px] opacity-0 transition-opacity duration-300 ease-in group-hover:opacity-70" />}
      {left && (
        <span className="absolute right-[4px] top-[5px]">
          <ResetTimer text={left} look="gold" />
        </span>
      )}
      <span className="absolute inset-x-0 bottom-[11px] block">
        {item.subInventoryType === "chroma" && <img src={`${STATIC_ART}/images/icons/chroma-icon.png`} alt="" draggable={false} className="mx-auto mb-[4px] h-[16px] w-[16px]" />}
        <span className="block px-[12px] text-[14px] leading-[20px] tracking-[0.025em] text-gold-1 line-clamp-2 group-hover:line-clamp-none">{item.name}</span>
        <span className="mt-[4px] flex items-center justify-center text-[12px] leading-[16px] tracking-[0.025em] text-gold-2">
          {item.owned ? (
            <>
              <Check size={14} strokeWidth={3} className="mr-[4px]" /> {t("Owned")}
            </>
          ) : (
            <>
              {mythicIcon && <img src={mythicIcon} alt="" draggable={false} className="mr-[4px] h-[13px] w-[13px] object-contain" />}
              {formatNumber(item.prices.ME ?? 0)}
            </>
          )}
        </span>
      </span>
    </button>
  );
}

const TERMS = { en: "https://www.riotgames.com/legal/terms-of-service#:~:text=4.1.", tr: "https://www.riotgames.com/tr/terms-of-service-TR#:~:text=4.1." };

/**
 * The client's purchase window: the item's art, its name, the licence line, then one price button
 * with the balance after buying (or "Not enough balance" in red, the button disabled).
 */
function PurchaseWindow({ item, balance, mythicIcon, busy, onClose, onBuy }: { item: StoreItem; balance: number; mythicIcon: string | null; busy: boolean; onClose: () => void; onBuy: () => void }) {
  const lang = useLang();
  const price = item.prices.ME ?? 0;
  const enough = price <= balance;
  const canBuy = enough && !item.owned;
  const splash = isSplash(item);
  const name = <h3 className="font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{item.name}</h3>;
  return (
    <Modal open onClose={onClose} label={item.name} className="relative w-[562px] max-w-[92vw]">
      <RoundButton className="absolute -right-[15px] -top-[15px] z-10" onClick={onClose} aria-label={t("Close")} title={t("Close")}>
        <svg width="10" height="10" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M1 1l10 10M11 1L1 11" />
        </svg>
      </RoundButton>
      {splash ? (
        <div className="relative h-[333px]">
          <GameImage src={item.skinId !== undefined ? skinSplashUrl(item.skinId).replace("/centered/", "/") : artOf(item)} alt={item.name} className="h-[329px] w-full object-cover" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-hex-black to-transparent to-45%" />
          <div className="absolute inset-x-[18px] bottom-[26px] text-center">{name}</div>
        </div>
      ) : (
        <div className="px-[18px] pt-[20px] text-center">
          <GameImage src={artOf(item)} alt={item.name} className="mx-auto h-[200px] w-[200px] object-contain" />
          <div className="mb-[10px] mt-[24px]">{name}</div>
        </div>
      )}
      <div className="flex flex-col items-center px-[18px] pb-[22px] text-center text-[14px] leading-[20px] tracking-[0.025em]">
        <p className="font-medium text-grey-1">
          {t("This purchase gives you a licence to this digital content.")}{" "}
          <button type="button" className="font-medium tracking-[0.05em] text-teal-3 transition-colors hover:text-gold-1" onClick={() => void openUrl(TERMS[lang])}>
            {t("Learn more##licence")} ↗
          </button>
        </p>
        {item.owned ? (
          <p className="mt-[16px] flex items-center gap-[6px] text-gold-2">
            <Check size={14} strokeWidth={3} /> {t("You already own this.")}
          </p>
        ) : (
          !enough && <p className="mt-[16px] text-loss">{t("Not enough balance.")}</p>
        )}
        <FlatButton primary disabled={!canBuy || busy} onClick={onBuy} className={`!w-auto min-w-[70px] px-[12px] ${canBuy ? "mt-[28px]" : "mt-[12px]"}`}>
          <span className="flex items-center gap-[4px]">
            {busy ? <Spinner size={14} /> : mythicIcon && <img src={mythicIcon} alt="" className="h-[16px] w-[16px] object-contain" />}
            {formatNumber(price)}
          </span>
        </FlatButton>
        {canBuy && (
          <p className="mt-[13px] flex items-center gap-[4px] text-[12px] uppercase leading-[16px] text-grey-1">
            {t("New balance:")} {mythicIcon && <img src={mythicIcon} alt="" className="h-[12px] w-[10px] object-contain" />} {formatNumber(balance - price)}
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
          name: c ? (c.kind === "chroma" ? t("{name} Chroma", { name: c.name }) : e.withBorder ? t("{name} with Border and Icon", { name: c.name }) : c.name) : e.name,
          owned,
          image: c?.image,
          skinId: c?.skinId,
          releaseDate: 0,
          prices: { ME: e.price },
          mythic: { storeId: e.storeId, entryId: e.entryId, paymentKey: e.paymentKey, section: e.section, endsAt: e.endsAt, contentId: e.contentId, tile: e.tile },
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
    <div className="relative flex h-full">
      <PageBackdrop>
        <ClientBackground>
          <img src={SANCTUM_BG} alt="" draggable={false} className="absolute inset-0 h-full w-full" />
        </ClientBackground>
      </PageBackdrop>
      <aside className="relative mt-[12px] w-[216px] shrink-0 bg-[linear-gradient(88deg,rgb(var(--hex-black)/.8)_6%,rgb(var(--hex-black)/.17)_75%)]">
        <div className="relative mb-[10px] ml-[16px]">
          <img src={`${STATIC_ART}/images/uikit/magnifying-glass-icon.png`} alt="" draggable={false} className="absolute left-[6px] top-[7px] h-[16px] w-[16px]" />
          <input className="lol-input h-[30px] border-gold-4 !bg-hex-black/70 pl-[24px] text-[12px] tracking-[0.025em] placeholder:!text-grey-1" placeholder={t("Search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <nav className="flex flex-col">
          {SECTIONS.map((s) => {
            const has = groups.some((g) => g.id === s.id);
            const on = active === s.id && has;
            return (
              <button
                key={s.id}
                type="button"
                disabled={!has}
                onClick={() => jump(s.id)}
                className={`h-[36px] border-solid pl-[30px] text-left font-display text-[15px] font-bold leading-[16px] tracking-[0.06em] text-gold-1 transition-colors duration-300 enabled:hover:bg-gold-1/10 disabled:text-grey-2 ${on ? "border-l-[3px] border-gold-3 bg-gold-1/10" : ""}`}
              >
                {t(s.label)}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* The balance is in the sub-tab row (LootWallet), as on the other Loot pages. */}
      <div ref={scroller} onScroll={onScroll} className="ml-[16px] mt-[2px] min-h-0 flex-1 overflow-y-auto pr-[8px] [scrollbar-gutter:stable]">
        {!shoppeQ.data ? (
          <div className="flex h-60 items-center justify-center">
            <Spinner size={26} />
          </div>
        ) : groups.length === 0 ? (
          <div className="flex h-60 items-center justify-center text-[14px] text-grey-1">{q ? t("No items matched your search results") : t("Nothing to show.")}</div>
        ) : (
          groups.map((g) => {
            // One end time for the section goes after its name; where they differ, each card has its own.
            const ends = [...new Set(g.list.map((i) => i.mythic?.endsAt).filter((e): e is string => !!e))];
            const left = ends.length === 1 ? rotationLeft(ends[0]) : null;
            return (
              <section key={g.id} ref={(el) => (sectionRefs.current[g.id] = el)} className="w-[800px]">
                <div className="flex h-[65px] items-center pt-[4px]">
                  <h3 className="font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{t(g.label)}</h3>
                  {left && (
                    <span className="ml-[16px] flex">
                      <ResetTimer look="plain" text={t("Section refreshes in {time}", { time: left })} title={t("Changes {when}", { when: new Date(ends[0]!).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })} />
                    </span>
                  )}
                  <span className="ml-auto text-[12px] text-grey-2">{t("{n} items", { n: g.list.length })}</span>
                </div>
                <div className="grid grid-cols-[repeat(4,188px)] gap-[16px]">
                  {g.list.map((i) => (
                    <MythicCard key={i.key} item={i} mythicIcon={mythicIcon} plain={!!q} showTimer={ends.length > 1 && !!i.mythic?.endsAt} onClick={() => !busy && setConfirm(i)} />
                  ))}
                </div>
              </section>
            );
          })
        )}
        <p className="pb-2 pt-[16px] text-[11px] text-grey-2">{t("The daily, weekly and two-weekly items are this account's own rotation, as in the client.")}</p>
        {/* Room under the last section, so even "Daily" can scroll to the top (and be selected). */}
        <div aria-hidden className="h-[calc(100vh-420px)]" />
      </div>

      {confirm && <PurchaseWindow item={confirm} balance={balance} mythicIcon={mythicIcon} busy={busy} onClose={() => !busy && setConfirm(null)} onBuy={() => void buy(confirm)} />}
    </div>
  );
}
