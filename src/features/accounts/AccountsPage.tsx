// Saved accounts, like LeagueAccounts / QuickSwitch: add an account by hand
// (sign-in name and password, stored encrypted with Windows DPAPI), sign in
// with one click, and see what each account owns as of its last sign-in.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { open as openFile, save } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, CheckCircle2, ChevronDown, ShoppingBag, Download, Search, Eye, EyeOff, GripVertical, KeyRound, LockOpen, LogIn, Pencil, Save, ShieldCheck, Trash2, UserRoundPlus, X, XCircle, FileOutput, RefreshCcw } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { cancelRefresh, refreshAllShops, useRefreshShops, type StepStatus } from "@/lib/refreshShops";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { Checkbox, ConfirmDialog, EmptyState, GameImage, InlineError, Panel, Select, Spinner, Tabs, useEscape } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useChampions } from "@/hooks/useGameData";
import { accountErrorCode, loginLetGo, accounts, takeSnapshot, type RankedEntry, type SavedAccount, type SavedLoot } from "@/lib/accounts";
import { CancelSignIn } from "@/components/CancelSignIn";
import type { ShopItem, ShopRotation } from "@/lib/shop";
import { essenceIconOf, lcuAssetUrl, profileIconUrl, rankMiniCrestUrl, skinSplashUrl } from "@/lib/assets";
import { HIDDEN_LOOT_IDS, savedLootName, useLootText } from "@/lib/lootNames";
import { openChampion, openSkin } from "@/lib/links";
import { createPortal } from "react-dom";
import { useGameData, useSkinNames } from "@/lib/gameData";
import { errorMessage, formatNumber, formatRank, isRanked, timeAgo, timeLeft } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import type { CurrentSummoner, RegionLocale } from "@/lib/types";
import { useAccountLogin } from "@/stores/accountLogin";
import { closeAccounts } from "@/stores/accountsDialog";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { isRealChampionId, isRealSkinId } from "@/lib/champions";
import { notify } from "@/stores/notifications";
import { localeTag, t, tk } from "@/i18n";
import { AutoHeight, Collapse } from "@/components/motion";
import { useSessionState } from "@/stores/sessionState";
import { fold } from "@/lib/searchText";
import { explainAccountError as explain } from "@/lib/accountErrors";

/** "29 Kasım 18:36" for a tooltip. */
const exactTime = (ms: number) => new Date(ms).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function useSavedAccounts() {
  const [list, setList] = useState<SavedAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    if (!isTauri()) return setList([]);
    accounts
      .list()
      .then((l) => {
        setList(l);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener("accounts-changed", reload);
    return () => window.removeEventListener("accounts-changed", reload);
  }, [reload]);
  return { list, error, reload };
}

const CADENCE_LABEL: Record<ShopRotation["cadence"], string> = {
  daily: tk("Daily"),
  weekly: tk("Weekly"),
  biweekly: tk("Every two weeks"),
  other: tk("Other"),
};

/** Icon and emote id → name in the app language. */
interface SkinData {
  id: number;
  tilePath?: string;
  chromas?: { id: number; chromaPath?: string }[];
}

/** Names and pictures for shop items, from CommunityDragon's game data. */
function useExtraNames() {
  const { data: icons } = useGameData<{ id: number; title: string }[]>("summoner-icons.json");
  const { data: emotes } = useGameData<{ id: number; name: string; inventoryIcon?: string }[]>("summoner-emotes.json");
  const { data: wards } = useGameData<{ id: number; name: string; wardImagePath?: string }[]>("ward-skins.json");
  const { data: skins } = useGameData<Record<string, SkinData>>("skins.json");
  return useMemo(() => {
    const image = new Map<string, string | null>();
    for (const e of emotes ?? []) image.set(`emote:${e.id}`, lcuAssetUrl(e.inventoryIcon));
    for (const w of wards ?? []) image.set(`ward:${w.id}`, lcuAssetUrl(w.wardImagePath));
    for (const s of Object.values(skins ?? {})) {
      image.set(`skin:${s.id}`, lcuAssetUrl(s.tilePath));
      for (const c of s.chromas ?? []) image.set(`chroma:${c.id}`, lcuAssetUrl(c.chromaPath));
    }
    return {
      icon: new Map((icons ?? []).map((i) => [i.id, i.title])),
      emote: new Map((emotes ?? []).map((e) => [e.id, e.name])),
      ward: new Map((wards ?? []).map((w) => [w.id, w.name])),
      image,
    };
  }, [icons, emotes, wards, skins]);
}

const SHOP_TYPE_LABEL: Record<ShopItem["type"], string> = {
  skin: tk("Skin"),
  chroma: tk("Chroma"),
  icon: tk("Summoner icon"),
  emote: tk("Emote"),
  ward: tk("Ward skin"),
  other: tk("Item"),
};

/**
 * Bigger look at a shop item while the mouse is on it. Rendered into <body>:
 * the account cards sit in a drag-and-drop list whose transforms would
 * otherwise clip or shift a fixed-position card.
 */
function ShopPreview({ item, name, picture, price, anchor }: { item: ShopItem; name: string; picture: string | null; price: string; anchor: DOMRect }) {
  const wide = item.type === "skin";
  const width = wide ? 384 : 232;
  // Prefer the right side of the item; flip left or clamp when there's no room.
  const left = anchor.right + 12 + width < window.innerWidth ? anchor.right + 12 : Math.max(8, anchor.left - width - 12);
  const height = wide ? 300 : 300;
  const top = Math.min(Math.max(8, anchor.top + anchor.height / 2 - height / 2), window.innerHeight - height - 8);
  const image = wide ? skinSplashUrl(item.id) : picture;
  return createPortal(
    <div className="pointer-events-none fixed z-[150] border border-gold-4 bg-hex-black/95 shadow-2xl" style={{ left, top, width }}>
      {image ? (
        <img src={image} alt="" className={wide ? "aspect-video w-full object-cover" : "mx-auto my-3 h-[176px] w-[176px] object-contain"} />
      ) : (
        <ChampionIcon id={Math.floor(item.id / 1000)} size={176} className="mx-auto my-3" />
      )}
      <div className="border-t border-gold-5/60 px-3 py-2">
        <div className="lol-eyebrow">{t(SHOP_TYPE_LABEL[item.type])}</div>
        <div className="mt-0.5 text-[14px] font-semibold text-gold-1">{name}</div>
        <div className="mt-0.5 text-[12px] text-grey-muted">{price}</div>
      </div>
    </div>,
    document.body,
  );
}

function ShopItemView({ item, skinNames, extra }: { item: ShopItem; skinNames: Map<number, string> | null; extra: ReturnType<typeof useExtraNames> }) {
  const name =
    (item.type === "skin" || item.type === "chroma"
      ? skinNames?.get(item.id)
      : item.type === "icon"
        ? extra.icon.get(item.id)
        : item.type === "emote"
          ? extra.emote.get(item.id)
          : item.type === "ward"
            ? extra.ward.get(item.id)
            : null) || item.name;
  const picture = item.type === "icon" && item.id ? profileIconUrl(item.id) : item.id ? (extra.image.get(`${item.type}:${item.id}`) ?? null) : null;
  const [hover, setHover] = useState<DOMRect | null>(null);
  const price = item.owned ? t("Owned") : item.currency === "lol_mythic_essence" ? t("{n} Mythic Essence", { n: item.price }) : `${item.price} ${item.currency}`;
  return (
    <div
      className={`flex cursor-default items-center gap-2 bg-hex-black/40 px-2 py-1.5 transition-colors hover:bg-hex-raised/70 ${item.owned ? "opacity-50" : ""}`}
      onMouseEnter={(e) => setHover(e.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => setHover(null)}
    >
      {hover && item.id > 0 && <ShopPreview item={item} name={name} picture={picture} price={price} anchor={hover} />}
      {picture ? (
        <img src={picture} alt="" className="h-10 w-10 shrink-0 object-contain" loading="lazy" />
      ) : (item.type === "skin" || item.type === "chroma") && item.id ? (
        <ChampionIcon id={Math.floor(item.id / 1000)} size={40} />
      ) : (
        <div className="h-10 w-10 shrink-0 border border-hex-line" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12px] text-gold-1">
          {name}
        </div>
        <div className="text-[11px] text-grey-faint">{price}</div>
      </div>
    </div>
  );
}

function MythicShop({ shop, takenAt }: { shop: ShopRotation[] | undefined; takenAt: number }) {
  const skinNames = useSkinNames();
  const extra = useExtraNames();
  if (!shop?.length) return <div className="text-[12px] text-grey-faint">{t("No personal shop was seen for this account yet.")}</div>;
  return (
    <div className="flex flex-col gap-3">
      <div className="text-[11px] text-grey-2">{t("As it was {ago}. Each account gets its own rotation.", { ago: timeAgo(takenAt) })}</div>
      {shop.map((r) => {
        const expired = r.endsAt !== null && Date.parse(r.endsAt) < Date.now();
        return (
          <div key={r.cadence}>
            <div className="mb-1.5 flex items-baseline gap-2">
              <span className="lol-eyebrow">{t(CADENCE_LABEL[r.cadence])}</span>
              {r.endsAt && (
                <span className={`text-[11px] ${expired ? "text-loss" : "text-grey-faint"}`}>
                  {expired
                    ? t("Rotated since; sign in to see the new one")
                    : t("Changes {when}", { when: new Date(r.endsAt).toLocaleString(localeTag(), { day: "numeric", month: "long", weekday: "long", hour: "2-digit", minute: "2-digit" }) })}
                </span>
              )}
              {r.endsAt && !expired && timeLeft(Date.parse(r.endsAt)) && (
                <span className="bg-gold-6/40 px-1.5 text-[11px] font-semibold text-gold-1">{timeLeft(Date.parse(r.endsAt))}</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-4">
              {r.items.map((it, i) => (
                <ShopItemView key={`${it.id}-${i}`} item={it} skinNames={skinNames} extra={extra} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** For loot the client has no picture for (an event material like MATERIAL_240): the loot plugin's chest category icon. */
const GENERIC_LOOT_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets/category_icons/chest.png";

/** The saved Hextech Crafting inventory: essences and keys on one line, then the tiles, as in the Loot Manager. */
function SavedLootView({ loot, takenAt }: { loot: SavedLoot[] | undefined; takenAt: number }) {
  const text = useLootText();
  if (!loot) return <div className="text-[12px] text-grey-faint">{t("Sign in to this account once (or refresh all content) to save its loot.")}</div>;
  const ORDER = ["CURRENCY_champion", "CURRENCY_cosmetic", "CURRENCY_mythic", "MATERIAL_key", "MATERIAL_key_fragment"];
  const top = ORDER.map((id) => loot.find((l) => l.lootId === id)).filter((l): l is SavedLoot => !!l);
  // "Zeri Kristali", "Kalıcı Zeri"; names the client left empty ("CHEST_128") from the loot plugin's text.
  const nameOf = (l: SavedLoot) => savedLootName(l, text);
  // Mastery tokens are left out: only what you'd use in Hextech Crafting is shown. Older saves still have them.
  // Older saves may still hold leftover event loot (MATERIAL_240): hidden like in the Loot Manager.
  const tiles = loot.filter((l) => l.type !== "CURRENCY" && l.type !== "CHAMPION_TOKEN" && !ORDER.includes(l.lootId) && !HIDDEN_LOOT_IDS.has(l.lootId)).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, "tr"));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-grey-1">
        {top.map((l) => (
          <span key={l.lootId} className="flex items-center gap-1.5" title={nameOf(l)}>
            <GameImage src={essenceIconOf(l.lootId) ?? lcuAssetUrl(l.tilePath)} alt="" className="h-4 w-4 object-contain" />
            <span className="font-semibold text-gold-1">{formatNumber(l.count)}</span> {nameOf(l)}
          </span>
        ))}
      </div>
      {tiles.length === 0 ? (
        <div className="text-[12px] text-grey-faint">{t("No chests or shards.")}</div>
      ) : (
        <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto">
          {/* Keyed with the position too: loot saved by 1.5.0 builds before the fix had many
              items under one id (mastery tokens), which made React keep stale tiles on screen. */}
          {tiles.map((l, i) => (
            <div key={`${l.lootId}-${i}`} className="relative h-[60px] w-[60px] border-2 border-gold-4 bg-hex-black p-[2px]" title={nameOf(l)}>
              <GameImage src={lcuAssetUrl(l.tilePath)} alt={nameOf(l)} fallback={GENERIC_LOOT_ICON} className="h-full w-full object-cover object-top" />
              {l.count > 1 && <span className="absolute bottom-0 right-1 text-[11px] font-bold text-gold-1 [text-shadow:0_0_3px_#000]">{l.count}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="text-[11px] text-grey-faint">{t("Saved on {when}.", { when: new Date(takenAt).toLocaleString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })}</div>
    </div>
  );
}

type HitKind = "champion" | "skin" | "chroma" | "loot" | "shop";
const HIT_KIND_LABEL: Record<HitKind, string> = {
  champion: tk("Champion"),
  skin: tk("Skin"),
  chroma: tk("Chroma"),
  loot: tk("Hextech Crafting"),
  shop: tk("Mythic shop"),
};

interface Hit {
  key: string;
  kind: HitKind;
  name: string;
  picture: ReactNode;
  /** Who has it, and how ("×2", "1.200 Mythic Essence"). */
  accounts: { account: SavedAccount; note?: string }[];
  /** Champions and skins open on the champion's card. */
  open?: () => void;
}

/**
 * Search everything the saved accounts have: owned champions, skins and
 * chromas, Hextech Crafting items and the Mythic shop on sale. "sett" finds
 * Sett, his skins and shards; "küre" finds every orb. One row per thing, with
 * the accounts that have it; clicking an account scrolls to its card.
 */
function AccountSearch({ list, query }: { list: SavedAccount[]; query: string }) {
  const champs = useChampions();
  const skinNames = useSkinNames();
  const extra = useExtraNames();
  const text = useLootText();
  const hits = useMemo(() => {
    const q = fold(query.trim());
    if (q.length < 2) return [];
    const out = new Map<string, Hit>();
    const add = (key: string, kind: HitKind, name: string, picture: ReactNode, account: SavedAccount, note?: string, open?: () => void) => {
      if (!fold(name).includes(q)) return;
      const hit = out.get(key) ?? { key, kind, name, picture, accounts: [], open };
      if (!hit.accounts.some((x) => x.account.id === account.id)) hit.accounts.push({ account, note });
      out.set(key, hit);
    };
    for (const a of list) {
      const snap = a.snapshot;
      if (!snap) continue;
      for (const id of snap.champions.filter(isRealChampionId)) {
        const name = champs?.get(id)?.name;
        if (name) add(`champion:${id}`, "champion", name, <ChampionIcon id={id} size={36} />, a, undefined, () => openChampion(id));
      }
      for (const id of snap.skins.filter(isRealSkinId)) {
        const name = skinNames?.get(id);
        if (name) add(`skin:${id}`, "skin", name, <GameImage src={extra.image.get(`skin:${id}`) ?? null} alt="" className="h-9 w-9 object-cover" />, a, undefined, () => openSkin(id));
      }
      for (const id of snap.chromas ?? []) {
        const name = skinNames?.get(id);
        if (name) add(`chroma:${id}`, "chroma", name, <GameImage src={extra.image.get(`chroma:${id}`) ?? null} alt="" className="h-9 w-9 object-contain" />, a);
      }
      for (const l of snap.loot ?? []) {
        if (l.type === "CHAMPION_TOKEN" || HIDDEN_LOOT_IDS.has(l.lootId)) continue;
        const name = savedLootName(l, text);
        add(`loot:${l.lootId}`, "loot", name, <GameImage src={lcuAssetUrl(l.tilePath)} alt="" fallback={GENERIC_LOOT_ICON} className="h-9 w-9 object-cover object-top" />, a, l.count > 1 ? `×${formatNumber(l.count)}` : undefined);
      }
      for (const r of snap.shop ?? []) {
        for (const it of r.items) {
          if (it.owned) continue;
          const name =
            (it.type === "skin" || it.type === "chroma" ? skinNames?.get(it.id) : it.type === "icon" ? extra.icon.get(it.id) : it.type === "emote" ? extra.emote.get(it.id) : it.type === "ward" ? extra.ward.get(it.id) : null) || it.name;
          const picture = it.type === "icon" && it.id ? profileIconUrl(it.id) : it.id ? (extra.image.get(`${it.type}:${it.id}`) ?? null) : null;
          add(`shop:${it.type}:${it.id || it.name}`, "shop", name, <GameImage src={picture} alt="" className="h-9 w-9 object-contain" />, a, it.currency === "lol_mythic_essence" ? t("{n} Mythic Essence", { n: formatNumber(it.price) }) : undefined);
        }
      }
    }
    // Exact names first ("Sett" before "Sett Kristali"), then by kind and name.
    const order: HitKind[] = ["champion", "skin", "chroma", "loot", "shop"];
    return [...out.values()].sort(
      (a, b) => Number(fold(b.name) === q) - Number(fold(a.name) === q) || order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name, "tr"),
    );
  }, [list, query, champs, skinNames, extra, text]);

  const LIMIT = 80;
  if (fold(query.trim()).length < 2) return <div className="px-4 py-3 text-[12px] text-grey-2">{t("Type at least 2 letters.")}</div>;
  if (hits.length === 0) return <div className="px-4 py-3 text-[12px] text-grey-2">{t("None of your accounts has anything called \"{q}\".", { q: query.trim() })}</div>;
  // Scroll to the card, then let its frame glow gold (restarted if it was still glowing).
  const jump = (a: SavedAccount) => {
    const el = document.getElementById(`account-${a.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("account-glow");
    void el.offsetWidth;
    el.classList.add("account-glow");
    el.addEventListener("animationend", () => el.classList.remove("account-glow"), { once: true });
  };
  return (
    <div className="flex max-h-[420px] flex-col overflow-y-auto">
      <div className="px-4 pb-1 pt-2 text-[11px] text-grey-2">{t("{n} results", { n: hits.length })}</div>
      {hits.slice(0, LIMIT).map((h) => (
        <div key={h.key} className="flex items-center gap-3 border-t border-hex-line/60 px-4 py-2">
          {/* Champions and skins: the picture and name open them on the champion's card. */}
          <button
            type="button"
            disabled={!h.open}
            onClick={h.open}
            title={h.open ? t("{name}: open the champion's card", { name: h.name }) : h.name}
            className="group/hit flex w-[calc(38%+48px)] min-w-0 max-w-[348px] shrink-0 items-center gap-3 text-left disabled:cursor-default"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden border border-hex-line bg-hex-black group-enabled/hit:group-hover/hit:border-gold-3">{h.picture}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] text-gold-1 group-enabled/hit:group-hover/hit:underline">{h.name}</div>
              <div className="text-[11px] text-grey-2">{t(HIT_KIND_LABEL[h.kind])}</div>
            </div>
          </button>
          <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
            {h.accounts.map(({ account, note }) => (
              <button
                key={account.id}
                onClick={() => jump(account)}
                className="lol-chip h-6 normal-case tracking-normal hover:border-gold-4 hover:text-gold-1"
                title={t("Go to this account")}
              >
                {displayName(account)}
                {note && <span className="ml-1 text-grey-2">{note}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
      {hits.length > LIMIT && <div className="px-4 py-2 text-[11px] text-grey-2">{t("Showing the first {n}. Type more to narrow it down.", { n: LIMIT })}</div>}
    </div>
  );
}

function Details({ account, onOpenMythic }: { account: SavedAccount; onOpenMythic: () => void }) {
  const champs = useChampions();
  const skinNames = useSkinNames();
  const snap = account.snapshot;
  const [tab, setTab] = useState<"leagues" | "loot" | "champions" | "skins" | "shop">("leagues");
  const champList = useMemo(
    () => (snap?.champions ?? []).filter(isRealChampionId).map((id) => ({ id, name: champs?.get(id)?.name ?? `#${id}` })).sort((a, b) => a.name.localeCompare(b.name, "tr")),
    [snap, champs],
  );
  const skinList = useMemo(
    () =>
      (snap?.skins ?? [])
        .filter(isRealSkinId)
        .map((id) => ({ id, champ: Math.floor(id / 1000), name: skinNames?.get(id) ?? `#${id}` }))
        .sort((a, b) => a.name.localeCompare(b.name, "tr")),
    [snap, skinNames],
  );
  const [byChampion, setByChampionState] = useState(() => readPref(SKINS_BY_CHAMPION_KEY));
  const setByChampion = (v: boolean) => {
    setByChampionState(v);
    writePref(SKINS_BY_CHAMPION_KEY, v);
  };
  /** Skins grouped under their champion, champions A→Z. */
  const skinGroups = useMemo(() => {
    const groups = new Map<number, typeof skinList>();
    for (const s of skinList) groups.set(s.champ, [...(groups.get(s.champ) ?? []), s]);
    return [...groups.entries()]
      .map(([champ, skins]) => ({ champ, name: champs?.get(champ)?.name ?? `#${champ}`, skins }))
      .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  }, [skinList, champs]);
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const hidden = useSettings((s) => s.hideAccountInfo);
  if (!snap) return <div className="px-4 pb-4 text-[12px] text-grey-faint">{t("Sign in to this account once while the app is open to see what it owns.")}</div>;
  return (
    <div className="border-t border-hex-line px-4 py-3">
      {/* What the card face leaves out: wallet, collection and when it was read. */}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-grey-muted">
        {snap.wallet.be !== undefined && <span className={hidden ? "select-none blur-[5px]" : ""}>{t("{n} Blue Essence", { n: formatNumber(snap.wallet.be) })}</span>}
        {snap.wallet.rp !== undefined && <span className={hidden ? "select-none blur-[5px]" : ""}>{t("{n} RP", { n: formatNumber(snap.wallet.rp) })}</span>}
        {snap.wallet.me !== undefined && <span className={hidden ? "select-none blur-[5px]" : ""}>{t("{n} Mythic Essence", { n: formatNumber(snap.wallet.me) })}</span>}
        <span>{t("{c} champions · {s} skins", { c: snap.champions.filter(isRealChampionId).length, s: snap.skins.filter(isRealSkinId).length })}</span>
        <span className="text-grey-2">
          {snap.loginAt && <span title={exactTime(snap.loginAt)}>{t("Last signed in {ago}", { ago: timeAgo(snap.loginAt) })} · </span>}
          <span title={exactTime(snap.takenAt)}>{t("Content refreshed {ago}", { ago: timeAgo(snap.takenAt) })}</span>
        </span>
      </div>
      <Tabs
        className="mb-3"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "leagues", label: t("Leagues") },
          { id: "loot", label: t("Hextech Crafting") },
          {
            id: "shop",
            label: (
              <span className="flex items-center gap-1">
                {t("Mythic shop")}
                {shopOutdated(snap) && <span className="notify-dot h-[6px] w-[6px]" title={t("Outdated")} />}
              </span>
            ),
          },
          { id: "champions", label: t("Champions ({n})", { n: champList.length }) },
          { id: "skins", label: t("Skins ({n})", { n: skinList.length }) },
        ]}
      />
      {/* The box grows or shrinks to the new tab, which fades in. */}
      <AutoHeight>
        <motion.div key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduceMotion ? 0 : 0.2 }}>
      {tab === "leagues" ? (
        <Leagues ranked={snap.ranked} />
      ) : tab === "loot" ? (
        <SavedLootView loot={snap.loot} takenAt={snap.takenAt} />
      ) : tab === "shop" ? (
        <div className="flex flex-col gap-3">
          <div>
            <button className="lol-btn lol-btn-sm" onClick={onOpenMythic}>
              <ShoppingBag size={13} /> {t("Open in the Loot Manager")}
            </button>
          </div>
          <MythicShop shop={snap.shop} takenAt={snap.takenAt} />
        </div>
      ) : tab === "champions" ? (
        <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
          {champList.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => openChampion(c.id)}
              title={t("{name}: open the champion's card", { name: c.name })}
              className="transition-transform hover:scale-105 focus-visible:scale-105"
            >
              <ChampionIcon id={c.id} size={34} className="hover:border-gold-2" />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex gap-1 text-[11px]">
            <button className={`px-2 py-0.5 ${!byChampion ? "bg-gold-6/40 text-gold-1" : "text-grey-2 hover:text-gold-1"}`} onClick={() => setByChampion(false)}>
              {t("A–Z list")}
            </button>
            <button className={`px-2 py-0.5 ${byChampion ? "bg-gold-6/40 text-gold-1" : "text-grey-2 hover:text-gold-1"}`} onClick={() => setByChampion(true)}>
              {t("By champion")}
            </button>
          </div>
          {byChampion ? (
            <div className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto md:grid-cols-2 lg:grid-cols-3">
              {skinGroups.map((g) => (
                <div key={g.champ} className="bg-hex-black/40 px-2.5 py-2">
                  <button type="button" onClick={() => openChampion(g.champ)} className="mb-1 flex w-full items-center gap-2 text-left hover:text-gold-1" title={t("{name}: open the champion's card", { name: g.name })}>
                    <ChampionIcon id={g.champ} size={24} />
                    <span className="truncate text-[12px] font-semibold text-gold-1">{g.name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-grey-2">{g.skins.length}</span>
                  </button>
                  <div className="flex flex-col gap-0.5 pl-8 text-[12px] text-grey-1">
                    {g.skins.map((s) => (
                      <button key={s.id} type="button" onClick={() => openSkin(s.id)} className="truncate text-left hover:text-gold-1" title={t("{name}: open the champion's card", { name: s.name })}>
                        {s.name}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid max-h-64 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-[12px] text-grey-1 lg:grid-cols-3">
              {skinList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => openSkin(s.id)}
                  className="flex items-center gap-2 truncate text-left hover:text-gold-1"
                  title={t("{name}: open the champion's card", { name: s.name })}
                >
                  <ChampionIcon id={s.champ} size={20} />
                  <span className="truncate">{s.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
        </motion.div>
      </AutoHeight>
    </div>
  );
}

const SKINS_BY_CHAMPION_KEY = "hexcore.accounts.skinsByChampion";
function readPref(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function writePref(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? "1" : "0");
  } catch {
    /* storage unavailable: the choice just isn't remembered */
  }
}

/** The saved Mythic Shop has a rotation whose end time has passed (it changed since the snapshot). */
function shopOutdated(snap: SavedAccount["snapshot"]): boolean {
  return !!snap?.shop?.some((r) => r.endsAt !== null && Date.parse(r.endsAt) < Date.now());
}


const realName = (a: SavedAccount) => (a.gameName ? `${a.gameName}#${a.tagLine}` : a.username);
const MASK = "•••••";
/** The account's name, or its nickname (or a mask) while account info is hidden. */
const displayName = (a: SavedAccount) => (useSettings.getState().hideAccountInfo ? a.label || MASK : realName(a));

const QUEUE_LABELS: Record<string, string> = {
  RANKED_SOLO_5x5: tk("Solo/Duo"),
  RANKED_FLEX_SR: tk("Flex"),
  RANKED_PREMADE_5x5: tk("Ranked 5-stack"),
  RANKED_TFT: "TFT",
  RANKED_TFT_DOUBLE_UP: tk("TFT Double Up"),
  RANKED_TFT_TURBO: tk("TFT Hyper Roll"),
  RANKED_TFT_PAIRS: tk("TFT Double Up"),
};
/** The Classic (JADE_*) queues aren't shown anywhere. */
const isClassicQueue = (q: string) => q.startsWith("JADE_");
const queueLabel = (q: string) => (QUEUE_LABELS[q] ? t(QUEUE_LABELS[q]!) : q);
/** Solo/Duo first, then Flex, then the rest in the order above. */
const QUEUE_ORDER = Object.keys(QUEUE_LABELS);
const sortLeagues = (list: RankedEntry[]) =>
  [...list].sort((a, b) => (QUEUE_ORDER.indexOf(a.queueType) + 1 || 99) - (QUEUE_ORDER.indexOf(b.queueType) + 1 || 99));
const rankText = (q: RankedEntry) => (isRanked(q.tier) ? `${formatRank(q.tier, q.division)} · ${q.leaguePoints} LP` : t("Unranked"));
const tierText = (tier?: string, division?: string) => (tier && isRanked(tier) ? formatRank(tier, division ?? "") : null);

/** Every ranked queue: current tier and LP, wins/losses, and past-season results. */
function Leagues({ ranked: all }: { ranked: RankedEntry[] }) {
  // Solo/Duo and Flex always; another queue only when it says something (a tier, games, or a
  // past-season result), not as a row of "Unranked".
  const ranked = all.filter(
    (q) =>
      !isClassicQueue(q.queueType) &&
      (q.queueType === "RANKED_SOLO_5x5" ||
        q.queueType === "RANKED_FLEX_SR" ||
        isRanked(q.tier) ||
        q.wins + q.losses > 0 ||
        isRanked(q.previousSeasonEndTier) ||
        isRanked(q.previousSeasonHighestTier)),
  );
  if (!ranked.length) return <div className="text-[12px] text-grey-faint">{t("No ranked data yet.")}</div>;
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {sortLeagues(ranked).map((q) => {
        const lastEnd = tierText(q.previousSeasonEndTier, q.previousSeasonEndDivision);
        const lastBest = tierText(q.previousSeasonHighestTier, q.previousSeasonHighestDivision);
        const best = tierText(q.highestTier, q.highestDivision);
        return (
          <div key={q.queueType} className="bg-hex-black/40 px-3 py-2 text-[12px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="lol-eyebrow">{queueLabel(q.queueType)}</span>
              {q.wins + q.losses > 0 && <span className="text-grey-faint">{t("{w}W {l}L", { w: q.wins, l: q.losses })}</span>}
            </div>
            <div className="mt-0.5 text-[13px] text-gold-1">{rankText(q)}</div>
            <div className="mt-1 flex flex-col gap-0.5 text-grey-muted">
              <span>{t("Last season ended: {rank}", { rank: lastEnd ?? t("Unranked") })}</span>
              {lastBest && lastBest !== lastEnd && <span>{t("Best last season: {rank}", { rank: lastBest })}</span>}
              {best && <span>{t("Best this season: {rank}", { rank: best })}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"];
/** One number for an account's Solo/Duo (else Flex) rank, for sorting: higher is better, -1 unranked. */
export function accountRankScore(a: SavedAccount): number {
  const ranked = a.snapshot?.ranked ?? [];
  const q = ranked.find((r) => r.queueType === "RANKED_SOLO_5x5" && isRanked(r.tier)) ?? ranked.find((r) => r.queueType === "RANKED_FLEX_SR" && isRanked(r.tier));
  if (!q) return -1;
  const tier = TIERS.indexOf(q.tier.toUpperCase());
  const division = tier >= 7 ? 0 : 4 - (ROMAN[q.division] ?? 4);
  return tier * 100_000 + division * 10_000 + q.leaguePoints;
}

/** A queue's rank as its mini crest and "Diamond II · 75 LP" (the queue's name in the tooltip). */
function RankBadge({ q }: { q: RankedEntry }) {
  const ranked = isRanked(q.tier);
  return (
    <span className="flex min-w-0 items-center gap-1.5" title={`${queueLabel(q.queueType)}: ${rankText(q)}`}>
      {ranked ? (
        <GameImage src={rankMiniCrestUrl(q.tier)} alt="" className="h-[22px] w-[22px] shrink-0 object-contain" />
      ) : (
        <span aria-hidden className="h-[22px] w-[22px] shrink-0 rounded-full border border-grey-3/70" />
      )}
      <span className="min-w-0 leading-[13px]">
        <span className="block text-[10px] uppercase tracking-[0.06em] text-grey-2">{queueLabel(q.queueType)}</span>
        <span className={`block truncate text-[12px] ${ranked ? "text-grey-1" : "text-grey-faint"}`}>
          {ranked ? `${formatRank(q.tier, q.division)} · ${q.leaguePoints} LP` : t("Unranked")}
        </span>
      </span>
    </span>
  );
}

/**
 * One account in the grid: icon and level, name, Solo/Duo and Flex crests, when it last signed
 * in. Sign in shows on hover (a double click signs in too); the chevron opens the details, and an
 * open card spans the whole row. An account that can't sign in by itself (no password or kept
 * sign-in) is dimmed and offers "Add password".
 */
function AccountCard({
  account,
  current,
  busy,
  open,
  onToggle,
  onLogin,
  onEdit,
  onRemove,
  onOpenMythic,
  handle,
}: {
  account: SavedAccount;
  current: boolean;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
  onLogin: () => void;
  onEdit: () => void;
  onRemove: () => void;
  /** Open this account's Mythic Shop in the Store (signing in to it first if needed). */
  onOpenMythic: () => void;
  /** Drag handle for reordering (custom order only). */
  handle?: ReactNode;
}) {
  const snap = account.snapshot;
  const solo = snap?.ranked.find((q) => q.queueType === "RANKED_SOLO_5x5");
  const flex = snap?.ranked.find((q) => q.queueType === "RANKED_FLEX_SR");
  const canLogin = account.hasPassword || account.hasSession;
  const hidden = useSettings((s) => s.hideAccountInfo);
  const priv = hidden ? "select-none blur-[5px]" : "";
  const reduceMotion = useSettings((s) => s.reduceMotion);
  const loginDisabled = current || busy || !canLogin;

  return (
    <div
      className={`group/card relative flex h-full flex-col border bg-hex-black/55 transition-[border-color,box-shadow,background-color] duration-200 ${
        current ? "border-gold-4" : "border-hex-line hover:border-gold-5"
      } hover:bg-hex-raised/30 hover:shadow-[0_0_18px_rgb(var(--gold-2)/0.12)]`}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button, a, input")) return;
        if (!loginDisabled) onLogin();
      }}
    >
      <div className={`flex items-start gap-3 p-3 ${canLogin ? "" : "opacity-55"}`}>
        {/* Before the first snapshot: the default icon, dimmed, instead of an empty ring. */}
        <div className={snap ? "" : "opacity-40 grayscale"}>
          <SummonerIcon id={snap?.profileIconId ?? 29} size={48} level={snap?.level} />
        </div>
        <div className="min-w-0 flex-1">
          {account.label && <div className="truncate text-[14px] font-semibold text-gold-1">{account.label}</div>}
          <div className={`truncate ${priv} ${account.label ? "text-[12px] text-grey-1" : "text-[14px] font-semibold text-gold-1"}`}>
            {account.gameName ? (
              <>
                {account.gameName}
                <span className="font-normal text-grey-faint">#{account.tagLine}</span>
              </>
            ) : (
              account.username
            )}
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-grey-2">
            <KeyRound size={10} className="shrink-0" /> <span className={`truncate ${priv}`}>{account.username}</span>
            {account.region && <span className={`shrink-0 ${priv}`}>· {account.region}</span>}
          </div>
        </div>
        {handle}
      </div>
      {/* Kept to a card's width when the card is open and spans the row. */}
      <div className={`grid max-w-[300px] grid-cols-2 gap-2 px-3 ${canLogin ? "" : "opacity-55"}`}>
        {snap ? (
          <>
            {solo ? <RankBadge q={solo} /> : <span />}
            {flex ? <RankBadge q={flex} /> : <span />}
          </>
        ) : (
          <span className="col-span-2 text-[11px] text-grey-faint">{t("Sign in once to see rank, wallet and collection.")}</span>
        )}
      </div>
      <div className="mt-auto flex items-center gap-1.5 px-3 pb-2.5 pt-2.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-[11px] text-grey-2">
          {current ? (
            <span className="lol-chip h-5 border-teal-3 text-teal-1">{t("Signed in")}</span>
          ) : !canLogin ? (
            <button className="lol-chip h-5 border-gold-5 text-gold-2 hover:border-gold-3 hover:text-gold-1" onClick={onEdit}>
              <KeyRound size={10} /> {t("Add password")}
            </button>
          ) : snap?.loginAt ? (
            <span className="truncate" title={exactTime(snap.loginAt)}>
              {timeAgo(snap.loginAt)}
            </span>
          ) : null}
          {shopOutdated(snap) && (
            <span
              className="notify-dot h-[6px] w-[6px] shrink-0"
              title={t("The Mythic shop saved for this account has rotated since. Refresh all content (or sign in to it) to see the new one.")}
            />
          )}
        </div>
        {/* The card's tools show on hover (and keyboard focus), as the client does on its tiles. */}
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/card:opacity-100">
          <button className="p-1.5 text-grey-2 hover:text-gold-1" onClick={onEdit} aria-label={t("Edit account")} title={t("Edit account")}>
            <Pencil size={13} />
          </button>
          <button className="p-1.5 text-grey-2 hover:text-loss" onClick={onRemove} aria-label={t("Remove account")} title={t("Remove account")}>
            <Trash2 size={13} />
          </button>
          {canLogin && !current && (
            <button className="lol-btn lol-btn-sm ml-1" disabled={loginDisabled} onClick={onLogin}>
              {busy ? <Spinner size={12} /> : <LogIn size={12} />} {t("Sign in")}
            </button>
          )}
        </div>
        {busy && <Spinner size={14} />}
        {snap && (
          <button
            className={`ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-[transform,color,border-color] duration-300 motion-reduce:transition-none ${
              open ? "rotate-180 border-gold-3 text-gold-1" : "border-gold-5 text-gold-3 hover:border-gold-3 hover:text-gold-1"
            }`}
            onClick={onToggle}
            aria-expanded={open}
            aria-label={open ? t("Hide details") : t("Show details")}
            title={open ? t("Hide details") : t("Show details")}
          >
            <ChevronDown size={14} strokeWidth={2.5} />
          </button>
        )}
      </div>
      {/* Opens and closes by sliding, its height animated from 0 to its own. */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="details"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <Details account={account} onOpenMythic={onOpenMythic} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface FormValues {
  label: string;
  username: string;
  password: string;
  riotId: string;
}

/** Add or edit an account by hand. */
function AccountForm({ account, onClose, onSaved }: { account: SavedAccount | null; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<FormValues>({
    label: account?.label ?? "",
    username: account?.username ?? "",
    password: "",
    riotId: account?.gameName ? `${account.gameName}#${account.tagLine}` : "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editing = !!account;
  const hidden = useSettings((s) => s.hideAccountInfo);
  const needsPassword = !editing || !account.hasPassword;

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    const [gameName = "", tagLine = ""] = v.riotId.split("#");
    setBusy(true);
    setError(null);
    try {
      await accounts.saveManual(account?.id ?? null, { label: v.label, username: v.username, password: v.password, gameName: gameName.trim(), tagLine: tagLine.trim() });
      notify.success(editing ? t("Account updated") : t("Account added"), v.label || (hidden ? undefined : v.riotId || v.username));
      onSaved();
      onClose();
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof FormValues, label: string, opts: { placeholder?: string; type?: string; optional?: boolean; max?: number } = {}) => (
    <label className="block">
      <span className="lol-eyebrow mb-1.5 flex items-center gap-1.5">
        {label}
        {opts.optional && <span className="normal-case tracking-normal text-grey-2">({t("optional")})</span>}
      </span>
      <input
        className="lol-input w-full"
        type={opts.type ?? "text"}
        value={v[key]}
        maxLength={opts.max ?? 64}
        placeholder={opts.placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setV((s) => ({ ...s, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <ConfirmDialog
      open
      title={editing ? t("Edit account") : t("Add account")}
      confirmLabel={editing ? t("Save") : t("Add account")}
      busy={busy}
      confirmDisabled={!v.username.trim() || (needsPassword && !v.password)}
      onCancel={onClose}
      onConfirm={() => void submit()}
    >
      <form className="flex flex-col gap-3 text-left" onSubmit={(e) => void submit(e)}>
        {field("label", t("Nickname"), { placeholder: t("e.g. main, smurf, ARAM"), optional: true, max: 40 })}
        {field("username", t("Sign-in name"), { placeholder: t("The name you sign in to the Riot Client with") })}
        <label className="block">
          <span className="lol-eyebrow mb-1.5 block">{t("Password")}</span>
          <PasswordInput
            className="lol-input w-full"
            value={v.password}
            maxLength={256}
            placeholder={editing && account.hasPassword ? t("Leave empty to keep the saved password") : ""}
            autoComplete="new-password"
            onChange={(e) => setV((s) => ({ ...s, password: e.target.value }))}
          />
        </label>
        {field("riotId", "Riot ID", { placeholder: t("Name#TAG"), optional: true, max: 22 })}
        <p className="text-[11px] text-grey-faint">{t("The password is encrypted so only your Windows user on this PC can read it, and is only ever put into the Riot Client's own sign-in form. The Riot ID is filled in by itself after the first sign-in.")}</p>
        {error && <div className="text-[12px] text-loss">{error}</div>}
        <button type="submit" className="hidden" />
      </form>
    </ConfirmDialog>
  );
}

const STEP_LABEL: Record<StepStatus, string> = {
  waiting: tk("Waiting"),
  running: tk("Signing in and reading the account…"),
  done: tk("Saved"),
  failed: tk("Failed"),
  skipped: tk("Skipped"),
};

/** Progress of "Refresh all shops". */
function RefreshProgress() {
  const { running, steps, finishedAt, cancelled } = useRefreshShops();
  const hidden = useSettings((s) => s.hideAccountInfo);
  if (!running && !finishedAt) return null;
  const done = steps.filter((s) => s.status === "done").length;
  return (
    <Panel
      title={running ? t("Refreshing accounts ({done}/{n})", { done, n: steps.length }) : t("Accounts refreshed ({done}/{n})", { done, n: steps.length })}
      actions={
        running ? (
          <button className="lol-btn-ghost lol-btn-sm" disabled={cancelled} onClick={cancelRefresh}>
            {cancelled ? t("Stopping…") : t("Stop")}
          </button>
        ) : (
          <button className="text-grey-2 hover:text-gold-1" onClick={() => useRefreshShops.setState({ finishedAt: null, steps: [] })} aria-label={t("Close")}>
            <X size={14} />
          </button>
        )
      }
      bodyClassName="divide-y divide-hex-line px-4"
    >
      {steps.map((s) => (
        <div key={s.id} className="flex items-center gap-3 py-2 text-[13px]">
          <span className="w-4 shrink-0">
            {s.status === "running" ? (
              <Spinner size={12} />
            ) : s.status === "done" ? (
              <CheckCircle2 size={14} className="text-[#0acb6c]" />
            ) : s.status === "failed" ? (
              <XCircle size={14} className="text-loss" />
            ) : (
              <span className="block h-1.5 w-1.5 rotate-45 bg-grey-3" />
            )}
          </span>
          <span className="min-w-0 flex-1 truncate text-gold-1">{hidden ? s.label || MASK : s.name}</span>
          <span className={`shrink-0 text-[12px] ${s.status === "failed" ? "text-loss" : "text-grey-muted"}`} title={s.error}>
            {s.error === "NO_SIGN_IN" ? t("No saved password") : s.status === "failed" && s.error ? s.error : t(STEP_LABEL[s.status])}
          </span>
        </div>
      ))}
    </Panel>
  );
}

/**
 * Export to / import from a file: plain JSON with or without the accounts'
 * passwords (default), or encrypted with a file password.
 */
function TransferDialog({ mode, onClose, onDone }: { mode: "export" | "import"; onClose: () => void; onDone: () => void }) {
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [withPasswords, setWithPasswords] = useState(false);
  /** Import: the chosen file, once it turned out to need a password. */
  const [encryptedFile, setEncryptedFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exporting = mode === "export";
  const valid = exporting ? !encrypt || (pass.length >= 6 && pass === pass2) : !encryptedFile || pass.length > 0;
  const filters = [{ name: "Hexcore", extensions: ["json"] }];

  async function doImport(path: string, passphrase: string | null) {
    const r = await accounts.importFrom(path, passphrase);
    notify.success(t("Accounts imported"), t("{added} added, {updated} updated.", r));
    onDone();
    onClose();
  }

  async function run() {
    setError(null);
    try {
      // Inside the client the file dialog would open behind it.
      if (!encryptedFile && !(await invoke<boolean>("file_dialog_front"))) return;
      if (exporting) {
        const path = await save({ defaultPath: `hexcore-accounts-${new Date().toISOString().slice(0, 10)}.json`, filters });
        if (!path) return;
        setBusy(true);
        const n = await accounts.exportTo(path, encrypt ? pass : null, !encrypt && withPasswords);
        notify.success(t("Accounts exported"), t("{n} accounts written to the file.", { n }));
        onClose();
      } else if (encryptedFile) {
        setBusy(true);
        await doImport(encryptedFile, pass);
      } else {
        const path = await openFile({ multiple: false, directory: false, filters });
        if (!path || Array.isArray(path)) return;
        setBusy(true);
        // Plain files import right away; encrypted ones ask for their password first.
        if (await accounts.inspectImport(path)) setEncryptedFile(path);
        else await doImport(path, null);
      }
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  const confirmLabel = exporting ? t("Choose file and export") : encryptedFile ? t("Import") : t("Choose file and import");

  return (
    <ConfirmDialog open title={exporting ? t("Export accounts") : t("Import accounts")} confirmLabel={confirmLabel} busy={busy} confirmDisabled={!valid} onCancel={onClose} onConfirm={() => void run()}>
      <div className="flex flex-col gap-3 text-left">
        {exporting ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button className="lol-card px-3 py-2 text-left" data-selected={!encrypt} onClick={() => setEncrypt(false)}>
                <span className="flex items-center gap-1.5 text-[13px] text-gold-1">
                  <LockOpen size={13} /> {t("Without a file password")}
                </span>
                <span className="mt-0.5 block text-[11px] text-grey-faint">{t("Plain JSON, readable by anyone.")}</span>
              </button>
              <button className="lol-card px-3 py-2 text-left" data-selected={encrypt} onClick={() => setEncrypt(true)}>
                <span className="flex items-center gap-1.5 text-[13px] text-gold-1">
                  <ShieldCheck size={13} /> {t("With a file password")}
                </span>
                <span className="mt-0.5 block text-[11px] text-grey-faint">{t("Encrypted. Passwords included.")}</span>
              </button>
            </div>
            {encrypt ? (
              <>
                <p>{t("Sign-in names, passwords, nicknames and Riot IDs are written to a file encrypted with the password you choose here. Keep the file and the password safe; anyone with both can sign in to your accounts.")}</p>
                <PasswordInput className="lol-input w-full" autoComplete="new-password" placeholder={t("File password")} value={pass} onChange={(e) => setPass(e.target.value)} />
                <PasswordInput className="lol-input w-full" autoComplete="new-password" placeholder={t("Repeat the file password")} value={pass2} onChange={(e) => setPass2(e.target.value)} />
                {pass.length > 0 && pass.length < 6 && <div className="text-[12px] text-grey-faint">{t("At least 6 characters.")}</div>}
                {pass2.length > 0 && pass !== pass2 && <div className="text-[12px] text-loss">{t("The passwords don't match.")}</div>}
              </>
            ) : (
              <>
                <p>{t("Sign-in names, nicknames and Riot IDs are written to a plain file that needs no password to import.")}</p>
                <Checkbox checked={withPasswords} onChange={setWithPasswords} label={t("Include account passwords")} />
                {withPasswords && (
                  <div className="flex items-start gap-2 border border-loss/60 bg-loss/10 px-3 py-2 text-[12px] text-[#f2c4c4]">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-loss" />
                    <span>{t("Passwords are written as plain text. Anyone who opens or receives this file can sign in to your accounts. Only keep it somewhere private, and delete it when you're done.")}</span>
                  </div>
                )}
              </>
            )}
          </>
        ) : encryptedFile ? (
          <>
            <p>{t("This file is protected. Enter the password it was exported with.")}</p>
            <PasswordInput className="lol-input w-full" autoComplete="off" autoFocus placeholder={t("File password")} value={pass} onChange={(e) => setPass(e.target.value)} />
          </>
        ) : (
          <p>{t("Choose a file exported from Hexcore or from another app that writes the same format. Protected files ask for their password next. Accounts with the same sign-in name are updated, the rest are added.")}</p>
        )}
        {error && <div className="text-[12px] text-loss">{error}</div>}
      </div>
    </ConfirmDialog>
  );
}

/**
 * The ⓘ button next to the eye: how passwords are kept, in a small box under
 * it (it used to be a notice across the top of the page). Closes on a click
 * outside or Escape.
 */
/**
 * One button of the accounts toolbar: an icon in a cell of the joined bar, gold when hovered or
 * active. Its label is the tooltip and the accessible name.
 */
function ToolButton({
  label,
  active = false,
  children,
  ...rest
}: { label: string; active?: boolean; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title" | "aria-label">) {
  return (
    <button
      type="button"
      {...rest}
      title={label}
      aria-label={label}
      className={`relative flex h-full w-[36px] items-center justify-center transition-colors duration-150 disabled:pointer-events-none disabled:opacity-35 ${
        active ? "bg-gold-6/30 text-gold-1" : "text-grey-1 hover:bg-gold-6/20 hover:text-gold-1"
      } after:absolute after:inset-x-[8px] after:bottom-0 after:h-px after:bg-gold-3 after:opacity-0 after:transition-opacity hover:after:opacity-100 ${active ? "after:opacity-100" : ""}`}
    >
      {children}
    </button>
  );
}

function SecurityInfo() {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  useEscape(() => setOpen(false), open);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const trigger = box.current;
    const el = popover.current;
    if (!trigger || !el) return;
    const rect = trigger.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const EDGE = 8;
    const GAP = 8;
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - w - EDGE));
    const flipUp = rect.bottom + GAP + h > window.innerHeight - EDGE && rect.top - GAP - h >= EDGE;
    const top = flipUp ? Math.max(EDGE, rect.top - GAP - h) : Math.min(rect.bottom + GAP, Math.max(EDGE, window.innerHeight - h - EDGE));
    setPos({ left, top });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: globalThis.MouseEvent) => {
      const target = e.target as Node | null;
      if (target && (box.current?.contains(target) || popover.current?.contains(target))) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open]);
  return (
    <div ref={box} className="relative flex">
      <ToolButton active={open} onClick={() => setOpen((v) => !v)} aria-expanded={open} label={t("How passwords are kept")}>
        <ShieldCheck size={15} strokeWidth={1.75} />
      </ToolButton>
      {open &&
        createPortal(
          <div
            ref={popover}
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? "visible" : "hidden" }}
            className="lol-panel-gold fixed z-[150] w-[360px] max-w-[calc(100vw-16px)] p-4 text-left text-[12px] leading-relaxed text-grey-1 shadow-2xl"
          >
            <div className="flex items-start gap-2">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-teal-2" />
              <span>
                {t("Passwords are encrypted with Windows (only your Windows user on this PC can read them) and are never logged or sent anywhere. Signing in restarts the Riot Client and fills in its own sign-in form in the background.")}
              </span>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** The list's order: the saved (dragged) one, or sorted. */
type AccountSort = "custom" | "recent" | "rank" | "name";
const SORT_KEY = "hexcore.accounts.sort";

/**
 * The accounts list, in the Accounts dialog and on the sign-in screen. `shown` says whether it
 * is in view (the sign-in screen keeps it mounted unseen): each time it comes into view the
 * cards come in one after another.
 */
export default function AccountsPage({ shown = true }: { shown?: boolean } = {}) {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { list, error, reload } = useSavedAccounts();
  const { busyId, set: setLogin } = useAccountLogin();
  const [remembered, setRemembered] = useState<boolean | null>(null);
  const refresh = useRefreshShops();
  const [confirmRefresh, setConfirmRefresh] = useState(false);
  const [search, setSearch] = useSessionState("accounts.search", "");
  const [transfer, setTransfer] = useState<"export" | "import" | null>(null);
  // Local order while dragging; saved when a card is dropped.
  const [order, setOrder] = useState<SavedAccount[]>([]);
  useEffect(() => setOrder(list ?? []), [list]);
  const orderRef = useRef(order);
  orderRef.current = order;
  const saveOrder = useCallback(() => {
    void accounts.reorder(orderRef.current.map((a) => a.id)).catch((e) => notify.error(t("Could not save the order"), errorMessage(e)));
  }, []);
  const [sort, setSortState] = useState<AccountSort>(() => {
    try {
      const v = localStorage.getItem(SORT_KEY);
      return v === "recent" || v === "rank" || v === "name" ? v : "custom";
    } catch {
      return "custom";
    }
  });
  const setSort = (v: AccountSort) => {
    setSortState(v);
    try {
      localStorage.setItem(SORT_KEY, v);
    } catch {
      /* not remembered */
    }
  };
  const shownList = useMemo(() => {
    if (sort === "custom") return order;
    const name = (a: SavedAccount) => (a.label || realName(a)).toLocaleLowerCase();
    const by: Record<Exclude<AccountSort, "custom">, (a: SavedAccount, b: SavedAccount) => number> = {
      recent: (a, b) => (b.snapshot?.loginAt ?? 0) - (a.snapshot?.loginAt ?? 0),
      rank: (a, b) => accountRankScore(b) - accountRankScore(a),
      name: (a, b) => name(a).localeCompare(name(b), "tr"),
    };
    return [...order].sort(by[sort]);
  }, [order, sort]);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!shown) return setSettled(false);
    const timer = window.setTimeout(() => setSettled(true), 400);
    return () => window.clearTimeout(timer);
  }, [shown]);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set());
  const toggleOpen = (id: string) =>
    setOpenIds((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  // Custom order: drag a card by its grip; it takes the place of the card under the pointer.
  // Custom order: drag a card by its grip. A copy of the card follows the pointer, its place
  // shows as an empty slot, and the card under the pointer gives way (the others slide). On
  // release the copy glides into the slot.
  const [drag, setDrag] = useState<{ id: string; width: number; height: number } | null>(null);
  const dragId = drag?.id ?? null;
  const ghostX = useMotionValue(0);
  const ghostY = useMotionValue(0);
  function startDrag(id: string, e: ReactPointerEvent) {
    e.preventDefault();
    const card = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-account-id]");
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;
    ghostX.set(rect.left);
    ghostY.set(rect.top);
    setDrag({ id, width: rect.width, height: rect.height });
    document.documentElement.style.cursor = "grabbing";
    let quietUntil = 0;
    const move = (ev: PointerEvent) => {
      ghostX.set(ev.clientX - offX);
      ghostY.set(ev.clientY - offY);
      // Cards slide after a swap; wait for them before reading what is under the pointer again.
      if (performance.now() < quietUntil) return;
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-account-id]")?.dataset.accountId;
      if (!over || over === id) return;
      setOrder((o) => {
        const from = o.findIndex((x) => x.id === id);
        const to = o.findIndex((x) => x.id === over);
        if (from < 0 || to < 0) return o;
        const n = [...o];
        n.splice(to, 0, n.splice(from, 1)[0]!);
        return n;
      });
      quietUntil = performance.now() + 220;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.documentElement.style.cursor = "";
      saveOrder();
      const slot = document.querySelector<HTMLElement>(`[data-account-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (!slot || useSettings.getState().reduceMotion) return setDrag(null);
      const glide = { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const };
      animate(ghostX, slot.left, glide);
      void animate(ghostY, slot.top, glide).then(() => setDrag(null));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{ account: SavedAccount | null } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: "login" | "remove"; account: SavedAccount; then?: "mythic" } | null>(null);
  const [removing, setRemoving] = useState(false);
  const hidden = useSettings((s) => s.hideAccountInfo);
  const setSetting = useSettings((s) => s.set);

  useEffect(() => {
    if (isTauri()) void accounts.remembered().then(setRemembered).catch(() => setRemembered(null));
  }, [me?.puuid]);

  const currentSaved = list?.some((a) => a.puuid === me?.puuid) ?? false;

  // Quick sign-in from the welcome screen: the same path as this page's sign-in button.
  const quick = useAccountLogin((s) => s.quick);
  useEffect(() => {
    if (!quick || !list) return;
    useAccountLogin.getState().set({ quick: null });
    const a = list.find((x) => x.id === quick);
    if (a) void requestLogin(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quick, list]);

  async function saveCurrent() {
    if (!me) return;
    setSaving(true);
    try {
      await accounts.saveCurrent({ puuid: me.puuid, gameName: me.gameName, tagLine: me.tagLine, region: region?.region ?? "" });
      await accounts.setSnapshot(me.puuid, await takeSnapshot(me, Date.now())).catch(() => undefined);
      notify.success(t("Account saved"), hidden ? undefined : `${me.gameName}#${me.tagLine}`);
      reload();
    } catch (e) {
      notify.error(t("Could not save the account"), explain(e));
    } finally {
      setSaving(false);
    }
  }

  const goMythic = () => {
    // The shop is a page: the dialog steps aside for it.
    closeAccounts();
    useNav.getState().go("mythic-shop");
  };
  /** The account's Mythic Shop: right away if it's the one signed in, else after signing in to it. */
  function openMythic(a: SavedAccount) {
    if (a.puuid && a.puuid === me?.puuid) goMythic();
    else void requestLogin(a, "mythic");
  }

  /**
   * Sign-in button: when nobody is signed in (League not connected and the
   * Riot Client signed out or closed) there is nothing to close, so sign in
   * straight away; otherwise ask first, since the current session ends.
   */
  async function requestLogin(a: SavedAccount, then?: "mythic") {
    if (refresh.running) return;
    const riotUser = me ? "league" : await invoke<string | null>("riot_signed_in_username").catch(() => null);
    if (!riotUser) void login(a, then);
    else setConfirm({ kind: "login", account: a, then });
  }

  async function login(a: SavedAccount, then?: "mythic") {
    setConfirm(null);
    // One at a time, whichever window or button it began from.
    if (useAccountLogin.getState().busyId) return;
    useAccountLogin.getState().set({ redirect: then === "mythic" ? { accountId: a.id, page: "mythic-shop", view: {} } : null });
    setLogin({ busyId: a.id, pending: { id: a.id, epoch: useConnection.getState().epoch } });
    try {
      await accounts.login(a.id);
      notify.success(t("Signed in"), t("The client is starting as {name}.", { name: displayName(a) }));
    } catch (e) {
      const c = accountErrorCode(e);
      if (c) setLogin({ pending: null, redirect: null });
      if (!loginLetGo(e)) notify.error(t("Could not sign in to {name}", { name: displayName(a) }), explain(e));
    } finally {
      setLogin({ busyId: null });
    }
  }

  async function remove(a: SavedAccount) {
    if (removing) return;
    setRemoving(true);
    try {
      await accounts.remove(a.id);
      reload();
      setConfirm(null);
    } catch (e) {
      notify.error(t("Could not remove the account"), explain(e));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <>
      {/* One row: how many, search, order, and the tools. */}
      <div className="mb-3 flex items-center gap-2">
        <span className="lol-eyebrow shrink-0 pr-1">{t("{n} accounts", { n: list?.length ?? 0 })}</span>
        <div className="relative min-w-0 flex-1">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
          <input
            className="lol-input h-8 pl-8 pr-8 text-[12px]"
            placeholder={t("Search accounts: a champion, skin or item")}
            value={search}
            disabled={!list?.some((a) => a.snapshot)}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Escape" || !search) return;
              // Clearing the search is this Escape's job, not closing the list.
              e.stopPropagation();
              setSearch("");
            }}
          />
          {search && (
            <button className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-grey-2 hover:text-gold-1" onClick={() => setSearch("")} aria-label={t("Clear")}>
              <X size={13} />
            </button>
          )}
        </div>
        <Select
          size="sm"
          value={sort}
          onChange={(v) => setSort(v as AccountSort)}
          aria-label={t("Sort")}
          options={[
            { value: "custom", label: t("Custom order") },
            { value: "recent", label: t("Last signed in") },
            { value: "rank", label: t("Rank") },
            { value: "name", label: t("Name") },
          ]}
        />
        {/* The tools as one joined bar, like the client's grouped icon buttons. */}
        <div className="flex h-8 shrink-0 items-stretch divide-x divide-hex-line border border-grey-3/70 bg-hex-black/70">
          <SecurityInfo />
          <ToolButton active={hidden} aria-pressed={hidden} onClick={() => setSetting("hideAccountInfo", !hidden)} label={hidden ? t("Show account info") : t("Hide account info")}>
            {hidden ? <EyeOff size={15} strokeWidth={1.75} /> : <Eye size={15} strokeWidth={1.75} />}
          </ToolButton>
          <ToolButton disabled={!isTauri() || refresh.running} onClick={() => setTransfer("import")} label={t("Import accounts from a file")}>
            <Download size={15} strokeWidth={1.75} />
          </ToolButton>
          <ToolButton disabled={!isTauri() || !list?.length} onClick={() => setTransfer("export")} label={t("Export accounts to a file")}>
            <FileOutput size={15} strokeWidth={1.75} />
          </ToolButton>
          <ToolButton
            disabled={!isTauri() || refresh.running || !!busyId || !list?.some((a) => a.hasPassword)}
            onClick={() => setConfirmRefresh(true)}
            label={`${t("Refresh all content")}: ${t("Rank, wallet, collection, loot and Mythic shop of every account, without opening the client")}`}
          >
            <RefreshCcw size={15} strokeWidth={1.75} className={refresh.running ? "animate-spin [animation-direction:reverse]" : ""} />
          </ToolButton>
        </div>
        {/* As tall as the search, the sort menu and the tool bar beside it (32px). */}
        <button className="lol-btn lol-btn-sm h-8 shrink-0" disabled={!isTauri() || refresh.running} onClick={() => setForm({ account: null })}>
          <UserRoundPlus size={13} /> {t("Add account")}
        </button>
      </div>
      <div className="flex flex-col gap-3">
        <RefreshProgress />

        {busyId && !refresh.running && (
          <div className="flex items-center gap-3 border border-gold-4 bg-gold-6/30 px-4 py-3 text-[13px] text-gold-1">
            <Spinner size={14} /> {t("Signing in… If Riot asks for a verification code or a captcha, the Riot Client window opens: finish it there.")}
            <CancelSignIn className="ml-auto shrink-0" />
          </div>
        )}

        {connected && me && !currentSaved && remembered && (
          <Panel bodyClassName="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="text-[13px] text-grey-1">{t("Signed in as {name}. This sign-in can be saved without a password.", { name: hidden ? MASK : `${me.gameName}#${me.tagLine}` })}</div>
            <button className="lol-btn-ghost lol-btn-sm" disabled={saving} onClick={() => void saveCurrent()}>
              {saving ? <Spinner size={12} /> : <Save size={12} />} {t("Save this account")}
            </button>
          </Panel>
        )}

        <Collapse open={!!search.trim()}>
          <div className="lol-panel">
            <AccountSearch list={list ?? []} query={search} />
          </div>
        </Collapse>

        {error && <InlineError message={error} />}
        {list === null ? (
          <div className="flex h-32 items-center justify-center">
            <Spinner />
          </div>
        ) : list.length === 0 ? (
          <EmptyState
            icon={<KeyRound size={28} />}
            title={t("No saved accounts yet")}
            detail={t("Add your accounts one by one with their sign-in name and password, then sign in to any of them with one click.")}
            action={
              <button className="lol-btn" disabled={!isTauri()} onClick={() => setForm({ account: null })}>
                <UserRoundPlus size={13} /> {t("Add account")}
              </button>
            }
          />
        ) : (
          // The cards come in one after another each time the list is shown; an open card takes the whole row.
          <motion.div
            className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-3"
            initial="hide"
            animate={shown ? "show" : "hide"}
            variants={{ show: { transition: { staggerChildren: 0.035 } }, hide: {} }}
          >
            {shownList.map((a) => (
              <motion.div
                key={a.id}
                // Cards slide to new places (drag, sort, an opened card) only once the list is in
                // view: measured while hidden, they would fly in from nowhere.
                layout={settled}
                data-account-id={a.id}
                className={`${openIds.has(a.id) ? "col-span-full" : ""} ${dragId === a.id ? "border-2 border-dashed border-gold-3/80 bg-gold-6/25 [&>*]:invisible" : ""}`}
                variants={{ hide: { opacity: 0, y: -6 }, show: { opacity: 1, y: 0 } }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                <AccountCard
                  account={a}
                  open={openIds.has(a.id)}
                  onToggle={() => toggleOpen(a.id)}
                  handle={
                    sort === "custom" ? (
                      <button
                        type="button"
                        className="-mr-1 -mt-0.5 cursor-grab touch-none p-1 text-grey-2 opacity-0 transition-opacity hover:text-gold-1 focus:opacity-100 active:cursor-grabbing group-hover/card:opacity-100"
                        onPointerDown={(e) => startDrag(a.id, e)}
                        aria-label={t("Drag to reorder")}
                        title={t("Drag to reorder")}
                      >
                        <GripVertical size={15} />
                      </button>
                    ) : undefined
                  }
                  current={!!a.puuid && a.puuid === me?.puuid}
                  busy={busyId === a.id}
                  onLogin={() => void requestLogin(a)}
                  onEdit={() => setForm({ account: a })}
                  onRemove={() => setConfirm({ kind: "remove", account: a })}
                  onOpenMythic={() => !refresh.running && openMythic(a)}
                />
              </motion.div>
            ))}
          </motion.div>
        )}
      </div>

      {/* The dragged card's copy, over everything (popover layer), following the pointer. */}
      {drag &&
        (() => {
          const a = order.find((x) => x.id === drag.id);
          return a
            ? createPortal(
                <motion.div
                  aria-hidden
                  className="pointer-events-none fixed left-0 top-0 z-[150] shadow-[0_14px_40px_rgba(0,0,0,0.65)]"
                  style={{ x: ghostX, y: ghostY, width: drag.width, height: drag.height }}
                  initial={{ scale: 1, rotate: 0 }}
                  animate={{ scale: 1.03, rotate: -1 }}
                  transition={{ duration: 0.15 }}
                >
                  <div className="h-full bg-hex-black">
                    <AccountCard
                      account={a}
                      open={false}
                      onToggle={() => {}}
                      current={!!a.puuid && a.puuid === me?.puuid}
                      busy={false}
                      onLogin={() => {}}
                      onEdit={() => {}}
                      onRemove={() => {}}
                      onOpenMythic={() => {}}
                    />
                  </div>
                </motion.div>,
                document.body,
              )
            : null;
        })()}

      {form && <AccountForm account={form.account} onClose={() => setForm(null)} onSaved={reload} />}
      {transfer && <TransferDialog mode={transfer} onClose={() => setTransfer(null)} onDone={reload} />}

      <ConfirmDialog
        open={confirmRefresh}
        title={t("Refresh all content?")}
        confirmLabel={t("Start")}
        onCancel={() => setConfirmRefresh(false)}
        onConfirm={() => {
          setConfirmRefresh(false);
          // Read from Riot's servers without the client; the account you're on comes last and opens the client again.
          if (list) void refreshAllShops(list, me?.puuid ?? null, explain, "shop");
        }}
      >
        <div className="flex flex-col gap-2 text-left">
          <p>{t("Each saved account is signed in to in turn, and its rank, wallet, collection, loot and Mythic shop are read straight from Riot, without opening the client. It takes about 10–20 seconds per account.")}</p>
          <p className="text-[#f2c4c4]">{t("Riot doesn't officially allow this. Reading an account signs it out of the client, so don't use it while someone is playing on one of them. Accounts without a saved password are skipped.")}</p>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === "login" ? t("Sign in to {name}?", { name: confirm ? displayName(confirm.account) : "" }) : t("Remove {name}?", { name: confirm ? displayName(confirm.account) : "" })}
        name={confirm ? displayName(confirm.account) : undefined}
        confirmLabel={confirm?.kind === "remove" ? t("Remove") : t("Sign in")}
        danger={confirm?.kind === "remove"}
        busy={removing}
        onCancel={() => !removing && setConfirm(null)}
        onConfirm={() => confirm && void (confirm.kind === "login" ? login(confirm.account, confirm.then) : remove(confirm.account))}
      >
        {confirm?.kind === "remove"
          ? t("Its saved password, sign-in and last snapshot are deleted from this PC. The Riot account itself isn't affected.")
          : t("The Riot Client and the client will close, then the Riot Client signs in to this account in the background and the client starts. Lobbies and queues you're in are left.")}
        {confirm?.then === "mythic" && <p className="mt-2">{t("Its Mythic Shop opens in the Loot Manager once the client is signed in.")}</p>}
      </ConfirmDialog>
    </>
  );
}
