// The client's loot context menu: opens next to the clicked tile with the item's name, kind and
// status, then one row per recipe (icon, verb, what you get, essence gained or spent). Disenchant
// asks first; everything else opens its own screen on the right, as in the client.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { ExternalLink } from "lucide-react";
import { ConfirmDialog, GameImage, Spinner, useEscape } from "@/components/ui";
import { DURATION, useTransition } from "@/components/motion";
import { lcuAssetUrl } from "@/lib/assets";
import { errorMessage, formatNumber } from "@/lib/format";
import { openChampion, openSkin } from "@/lib/links";
import { blockerOf, craftBody, craftCount, fillSlots, screenOf, type Blocker, type SlotFill } from "@/lib/lootRules";
import type { LootItem, LootRecipe } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";
import { wholePixel } from "@/lib/wholePixel";
import { forceLootRefresh, lootApi } from "./api";
import { LOOT_ASSETS, MENU_ICON, statusOf } from "./art";
import { DISENCHANT_TITLE, kindOf, knownName, nameOf, RECIPE_LABEL, recipeText } from "./names";

/** Same order as the client's menu. */
const ORDER = ["REROLL", "DISENCHANT", "UPGRADE", "REDEEM", "OPEN", "FORGE"];
const rank = (type: string) => ORDER.indexOf(type) + 1 || 99;
const currencyIcon = (lootId: string) => (lootId === "CURRENCY_cosmetic" ? "currency_cosmetic.png" : lootId === "CURRENCY_champion" ? "currency_champion.png" : null);

/** A blocked row's reason, in a few words. */
function reasonOf(b: Blocker | null, inventory: ReadonlyMap<string, LootItem>): string | null {
  if (!b) return null;
  if (b.kind === "owned") return t("You already own this; upgrading would waste it.");
  if (b.kind === "champion") return t("You need its champion first.");
  if (b.kind === "empty") return t("Some parts are missing.");
  const what = inventory.get(b.lootId);
  return t("You need {n} more: {item}", { n: formatNumber(b.short), item: knownName(b.lootId) ?? (what ? nameOf(what) : b.lootId) });
}

interface Plan {
  recipe: LootRecipe;
  fills: SlotFill[];
  max: number;
  blocker: Blocker | null;
}

export function LootMenu({
  item,
  anchor,
  inventory,
  onClose,
  onDisenchant,
  onScreen,
  onReroll,
  onRedeem,
  championName,
  championOwned,
}: {
  item: LootItem;
  anchor: DOMRect;
  inventory: ReadonlyMap<string, LootItem>;
  onClose: () => void;
  onDisenchant: (recipe: LootRecipe, body: string[], n: number) => Promise<void>;
  /** Opens the recipe's own screen: the chest's stage or the metered crafter. */
  onScreen: (recipe: LootRecipe) => void;
  onReroll: (i: LootItem) => void;
  /** Puts a permanent on the account, or rents a shard (where Riot still offers it). */
  onRedeem: (i: LootItem) => void;
  /** The skin's champion, for "Unlock champion" when you don't have it. */
  championName?: string;
  /** Whether that champion is owned now (it may have been bought after the loot loaded). */
  championOwned?: boolean;
}) {
  const [recipes, setRecipes] = useState<LootRecipe[] | null>(null);
  const [redeem, setRedeem] = useState<"redeem" | "redeem_rental" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  // Disenchanting can't be undone: the row chosen waits for a yes. The menu gives way to the question.
  const [asking, setAsking] = useState<{ plan: Plan; n: number } | null>(null);
  const askingNow = useRef(false);
  askingNow.current = asking !== null;
  useEscape(onClose, asking === null);

  // Bumped to ask for the recipes again after the loot plugin reloads.
  const [reload, setReload] = useState(0);
  const reloaded = useRef(false);
  useEffect(() => {
    let alive = true;
    Promise.all([lootApi().recipes(item.lootId), lootApi().actions(item.lootId).catch(() => [])])
      .then(([r, actions]) => {
        if (!alive) return;
        const act = actions.filter((a) => a.enabled).map((a) => a.actionType.toLowerCase());
        setRedeem(act.includes("redeem") ? "redeem" : act.includes("redeem_rental") ? "redeem_rental" : null);
        setRecipes(r);
      })
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
    // The recipes change with the shard's status (no Upgrade while its champion isn't owned).
  }, [item.lootId, item.redeemableStatus, reload]);
  // A skin shard whose champion was bought after the loot loaded: the plugin
  // leaves Upgrade out of its recipes until it reloads the loot. Reload once.
  useEffect(() => {
    if (!recipes || reloaded.current || !championOwned || !item.type.startsWith("SKIN")) return;
    if (recipes.some((r) => r.type === "UPGRADE" || r.type === "REDEEM")) return;
    reloaded.current = true;
    void forceLootRefresh().then(() => setReload((n) => n + 1));
  }, [recipes, championOwned, item.type]);

  // The menu shows once its rows are known, so it never grows after it opened. Only a slow client
  // gets the waiting ring.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 900);
    return () => window.clearTimeout(timer);
  }, []);
  const ready = recipes !== null || error !== null || slow;

  // Right of the tile, or left of it when there's no room; kept inside the window.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = anchor.right + 6;
    if (left + w > window.innerWidth - 8) left = Math.max(8, anchor.left - w - 6);
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    const top = Math.max(8, Math.min(anchor.top, window.innerHeight - h - 8));
    setPos({ left: wholePixel(left), top: wholePixel(top) });
  }, [anchor, recipes, error]);

  useEffect(() => {
    const close = (e: MouseEvent) => !askingNow.current && !box.current?.contains(e.target as Node) && onClose();
    const resized = () => !askingNow.current && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", resized);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", resized);
    };
  }, [onClose]);

  const plans: Plan[] = (recipes ?? [])
    .map((recipe) => {
      const fills = fillSlots(recipe, item, inventory);
      return { recipe, fills, max: craftCount(fills), blocker: blockerOf(recipe, item, fills) };
    })
    .sort((a, b) => rank(a.recipe.type) - rank(b.recipe.type));
  const status = statusOf(item);

  const askGain = asking?.plan.recipe.outputs?.find((o) => o.lootName.startsWith("CURRENCY_"));
  const question = (
    <ConfirmDialog
      open={asking !== null}
      title={DISENCHANT_TITLE[item.type] ? t(DISENCHANT_TITLE[item.type]!) : t("Disenchant")}
      confirmLabel={t("Disenchant")}
      danger
      busy={busy}
      onCancel={() => setAsking(null)}
      onConfirm={() => {
        if (!asking) return;
        setBusy(true);
        void onDisenchant(asking.plan.recipe, craftBody(asking.plan.fills), asking.n).finally(() => {
          setBusy(false);
          onClose();
        });
      }}
    >
      <div className="flex items-center gap-4 text-left">
        <GameImage src={lcuAssetUrl(item.tilePath)} alt="" className="h-[72px] w-[72px] shrink-0 border border-gold-4 object-cover" />
        <div className="min-w-0">
          <div className="font-display text-[14px] font-bold text-gold-1">
            {nameOf(item)}
            {(asking?.n ?? 1) > 1 && ` ×${asking!.n}`}
          </div>
          {askGain && (
            <div className="mt-1 text-teal-soft">
              + {formatNumber(askGain.quantity * asking!.n)} {knownName(askGain.lootName) ?? askGain.lootName}
            </div>
          )}
          <div className="mt-1 text-[12px]">{t("This can't be undone.")}</div>
        </div>
      </div>
    </ConfirmDialog>
  );

  const rowClass = "group flex w-full items-center gap-[8px] px-[12px] py-[8px] text-left transition-colors enabled:hover:bg-gold-6/30 disabled:opacity-60";
  // The client's menu icons hold two 18×18 frames side by side (normal, hover).
  const menuIcon = (file: string | undefined) => (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center">
      {file && <span aria-hidden className="block h-[18px] w-[18px] bg-[length:200%_100%] bg-left bg-no-repeat group-enabled:group-hover:bg-right" style={{ backgroundImage: `url(${LOOT_ASSETS}/context_menu/${file})` }} />}
    </span>
  );
  const amount = (n: number, lootId: string, red: boolean) => (
    <span className={`flex shrink-0 items-center gap-1.5 font-display text-[14px] font-bold tracking-[0.075em] ${red ? "text-[#e84057]" : "text-grey-1"}`}>
      {red ? "-" : "+"}
      {n}
      {currencyIcon(lootId) && <GameImage src={`${LOOT_ASSETS}/context_menu/${currencyIcon(lootId)}`} alt="" className="h-4 w-4 object-contain" />}
    </span>
  );

  const rowsOf = (p: Plan) => {
    const { recipe, fills, max, blocker } = p;
    const screen = screenOf(recipe);
    const gain = screen === "disenchant" ? recipe.outputs?.find((o) => o.lootName.startsWith("CURRENCY_")) : undefined;
    const cost = fills.find((f) => f.lootId?.startsWith("CURRENCY_") && f.lootId !== item.lootId);
    // Short of materials still opens the crafter, which shows how far you are.
    const disabled = busy || blocker?.kind === "owned" || blocker?.kind === "champion" || (screen === "disenchant" && max < 1);
    const why = screen === "reroll" ? null : reasonOf(blocker, inventory);
    const label = recipeText(recipe, "name") ?? recipe.contextMenuText ?? (RECIPE_LABEL[recipe.type] ? t(RECIPE_LABEL[recipe.type]!) : recipe.description || t("Craft"));
    const row = (n: number, key: string) => (
      <button
        key={key}
        disabled={disabled}
        onClick={() => {
          if (screen === "reroll") onReroll(item);
          else if (screen === "disenchant") setAsking({ plan: p, n });
          else onScreen(recipe);
        }}
        className={rowClass}
      >
        {menuIcon(MENU_ICON[recipe.type])}
        <span className="min-w-0 flex-1 text-[13px] leading-[17px] text-grey-1">
          <span className="font-bold text-gold-1">{n > 1 ? t("{action} ×{n}", { action: label, n }) : label}</span> {recipeText(recipe, "desc")}
          {why && <span className="block text-[11px] leading-[15px] text-[#e84057]">{why}</span>}
        </span>
        {gain && amount(gain.quantity * n, gain.lootName, false)}
        {!gain && cost && amount(cost.quantity * n, cost.lootId!, true)}
      </button>
    );
    return screen === "disenchant" && max > 1 ? [row(1, recipe.recipeName), row(max, `${recipe.recipeName}-all`)] : [row(1, recipe.recipeName)];
  };

  return (
    <>
      {question}
      {createPortal(
        <motion.div
          ref={box}
          initial={{ opacity: 0 }}
          animate={pos && ready && !asking ? { opacity: 1 } : { opacity: 0 }}
          transition={pop}
          aria-hidden={asking ? true : undefined}
          className={`${asking || !ready ? "pointer-events-none" : ""} fixed z-[150] max-h-[calc(100vh-16px)] w-max min-w-[250px] max-w-[360px] overflow-y-auto border-2 border-gold-4 bg-hex-black shadow-[0_8px_30px_rgba(0,0,0,0.8)]`}
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-start gap-2 border-b border-gold-5/60 px-[12px] py-[10px]">
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{nameOf(item)}</div>
              <div className="text-[12px] text-grey-1">
                {kindOf(item)}
                {item.count > 1 && ` · ×${item.count}`}
              </div>
              {/* Champion and skin shards: their card in Champion Info. */}
              {(item.storeItemId ?? 0) > 0 && (item.type.startsWith("CHAMPION") || item.type.startsWith("SKIN")) && (
                <button
                  type="button"
                  className="mt-1 flex items-center gap-1 whitespace-nowrap text-[11px] text-gold-2 hover:text-gold-1"
                  onClick={() => {
                    onClose();
                    if (item.type.startsWith("SKIN")) openSkin(item.storeItemId!);
                    else openChampion(item.storeItemId!);
                  }}
                >
                  <ExternalLink size={11} /> {t("Open in Champion Info")}
                </button>
              )}
            </div>
            {status && <span className={`-mr-[12px] -mt-[10px] shrink-0 px-[10px] py-[5px] text-[12px] font-semibold ${status.cls}`}>{status.label}</span>}
          </div>
          <div className="py-1">
            {error && <div className="px-4 py-2 text-[12px] text-loss">{error}</div>}
            {!recipes && !error && (
              <div className="flex h-12 items-center justify-center">
                <Spinner size={14} />
              </div>
            )}
            {recipes && plans.length === 0 && !redeem && <div className="px-4 py-3 text-[12px] text-grey-2">{t("Nothing can be crafted from this item.")}</div>}
            {redeem && !plans.some((p) => p.recipe.type === "REDEEM") && (
              <button className={rowClass} onClick={() => onRedeem(item)}>
                {menuIcon(MENU_ICON.REDEEM)}
                <span className="text-[13px] font-bold text-gold-1">{redeem === "redeem" ? t("Unlock Permanently") : t("Consume to Rent")}</span>
              </button>
            )}
            {plans.flatMap(rowsOf)}
            {item.redeemableStatus === "CHAMPION_NOT_OWNED" && championName && (
              // As in the client: a skin for a champion you don't have offers to unlock that champion (in the Store).
              <button
                onClick={() => {
                  onClose();
                  useNav.getState().go("store");
                  useNav.getState().setView("storeTab", "CHAMPIONS", false);
                  useNav.getState().setView("storeSearch", championName, false);
                }}
                className={rowClass}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                  <span
                    aria-hidden
                    className="h-[18px] w-[18px] bg-gold-2"
                    style={{ mask: `url(${LOOT_ASSETS}/category_icons/champion.png) center / contain no-repeat`, WebkitMask: `url(${LOOT_ASSETS}/category_icons/champion.png) center / contain no-repeat` }}
                  />
                </span>
                <span className="text-[13px] font-bold text-gold-1">{t("Unlock {champion}", { champion: championName })}</span>
              </button>
            )}
          </div>
        </motion.div>,
        document.body,
      )}
    </>
  );
}
