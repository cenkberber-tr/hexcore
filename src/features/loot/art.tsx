// The client's loot art: tiles, badges and the hover card.
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { DURATION } from "@/components/motion";
import { ESSENCE_ICON, lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { rarityTagOf } from "@/lib/lootRules";
import type { LootItem } from "@/lib/types";
import { wholePixel } from "@/lib/wholePixel";
import { t, tk } from "@/i18n";
import { kindOf, nameOf } from "./names";

/** The client's own loot art (context-menu and category icons). */
export const LOOT_ASSETS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default/assets";
/** The client's outline chest, used on "+ chest" and the chest count. */
export const CHEST_ICON = `${LOOT_ASSETS}/category_icons/chest.png`;
export const MENU_ICON: Record<string, string> = {
  DISENCHANT: "disenchant.png",
  REROLL: "reroll.png",
  UPGRADE: "upgrade.png",
  OPEN: "open.png",
  FORGE: "forge.png",
  REDEEM: "redeem.png",
};

/** The badge over an item: owned, redeemable, or its champion missing (red, as in the client). */
export function statusOf(item: LootItem): { label: string; cls: string; bad: boolean } | null {
  if (item.itemStatus === "OWNED" || item.redeemableStatus === "ALREADY_OWNED") return { label: t("Already owned"), cls: "bg-[#6b1f1f] text-gold-1", bad: true };
  if (item.redeemableStatus === "REDEEMABLE_RENTAL" || item.redeemableStatus === "REDEEMABLE") return { label: t("Redeemable"), cls: "bg-[#0b3d4e] text-teal-1", bad: false };
  if (item.redeemableStatus === "CHAMPION_NOT_OWNED") return { label: t("Champion not owned"), cls: "bg-[#6b1f1f] text-gold-1", bad: true };
  return null;
}

/** Rarity tags ("rarity_epic") in words; the gem under the tile. */
export const RARITY_NAME: Record<string, string> = { rarity_epic: tk("Epic"), rarity_legendary: tk("Legendary"), rarity_mythic: tk("Mythic"), rarity_ultimate: tk("Ultimate") };

/**
 * A tile as in the client (rcp-fe-lol-loot .loot-item-visual): teal border and a blue wash for a
 * shard, gold for a permanent, with the lit border on hover; then the rarity gem and legacy mark.
 */
export function LootTileArt({ item, name, lit }: { item: LootItem; name: string; lit: boolean }) {
  const border = `${LOOT_ASSETS}/border_images/${item.isRental ? "shard" : "permanent"}`;
  const rarity = rarityTagOf(item);
  const mark = item.tags?.toLowerCase().split(",").find((x) => x === "legacy" || x === "exclusive");
  return (
    <>
      <GameImage src={lcuAssetUrl(item.tilePath)} alt={name} className="absolute inset-0 h-full w-full object-cover opacity-90" />
      <span aria-hidden className={`absolute inset-0 bg-black transition-opacity duration-150 ${lit ? "opacity-0" : "opacity-0 group-hover/tile:opacity-25"}`} />
      <img src={`${border}.png`} alt="" draggable={false} className={`absolute left-1/2 top-1/2 w-[70px] max-w-none -translate-x-1/2 -translate-y-1/2 ${lit ? "opacity-0" : "group-hover/tile:opacity-0"}`} />
      <img src={`${border}_hover.png`} alt="" draggable={false} className={`absolute left-1/2 top-1/2 w-[70px] max-w-none -translate-x-1/2 -translate-y-1/2 ${lit ? "" : "opacity-0 group-hover/tile:opacity-100"}`} />
      {/* Over the border too: the wash is what makes the grey shard border teal. */}
      {item.isRental && (
        <span
          aria-hidden
          className="absolute inset-0 bg-[#1b9eb0] opacity-70 mix-blend-color"
          style={{ WebkitMaskImage: "radial-gradient(circle closest-side at 50% 50%, rgba(0,0,0,.6) 100%, #fff 0)", maskImage: "radial-gradient(circle closest-side at 50% 50%, rgba(0,0,0,.6) 100%, #fff 0)" }}
        />
      )}
      {rarity && <img src={`${LOOT_ASSETS}/rarity_icons/${rarity}.png`} alt="" draggable={false} className="absolute -bottom-[30px] left-1/2 h-[32px] w-[67px] max-w-none -translate-x-1/2 -translate-y-1/2" />}
      {mark && <img src={`${LOOT_ASSETS}/tag_icons/${mark}.png`} alt="" draggable={false} className="absolute -bottom-[3px] -left-[3px] h-[20px] w-[20px]" />}
    </>
  );
}

/** Splash art for champions and skins (centered splash), else the item's tile. */
export function artOf(item: LootItem): string | null {
  const id = item.storeItemId ?? 0;
  if (id > 0 && (item.type.startsWith("SKIN") || item.type.startsWith("CHAMPION"))) return skinSplashUrl(item.type.startsWith("CHAMPION") ? id * 1000 : id);
  return lcuAssetUrl(item.tilePath);
}

/**
 * The client's hover card (rcp-fe-lol-loot .loot-item-tooltip): art with the name over its foot,
 * the status banner on its top edge, the store value, and what the shard gives or costs.
 */
export function LootHoverCard({ item, anchor }: { item: LootItem; anchor: DOMRect }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; arrow: number; flip: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const middle = anchor.top + anchor.height / 2;
    const flip = anchor.right + 14 + el.offsetWidth > window.innerWidth - 8;
    const left = flip ? Math.max(8, anchor.left - el.offsetWidth - 14) : anchor.right + 14;
    const top = Math.max(24, Math.min(middle - el.offsetHeight / 2, window.innerHeight - el.offsetHeight - 8));
    setPos({ left: wholePixel(left), top: wholePixel(top), arrow: middle - top, flip });
  }, [anchor]);
  const status = statusOf(item);
  const rarity = rarityTagOf(item);
  const legacy = item.tags?.toLowerCase().split(",").includes("legacy");
  const champion = item.type.startsWith("CHAMPION");
  const essence = item.disenchantLootName === "CURRENCY_cosmetic" ? "currency_cosmetic.png" : "currency_champion.png";
  const square = /^(WARDSKIN|EMOTE|SUMMONERICON)/.test(item.type);
  const kind = kindOf(item);
  // What isn't a picture of something to own (chests, materials) says in words what it is, as in the client.
  const words = /^(CHEST|MATERIAL|CURRENCY)/.test(item.type);
  const line = (label: string, amount: number) => (
    <div className="flex items-center justify-between leading-[20px]">
      <span>{label}</span>
      <span className="flex w-[54px] items-center justify-between">
        <img src={`${LOOT_ASSETS}/context_menu/${essence}`} alt="" className="h-[11px] object-contain" />
        {amount > 0 ? `+${amount}` : amount}
      </span>
    </div>
  );
  return createPortal(
    <motion.div
      ref={box}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: DURATION.micro }}
      className="pointer-events-none fixed z-[200] w-[304px] border-2 border-gold-4 bg-[#1a1c21] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1 shadow-[0_0_20px_rgba(0,0,0,0.6)]"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
    >
      {/* The pointer to the tile, with the border on its two sides. */}
      <span
        aria-hidden
        className={`absolute h-[15px] w-[15px] -translate-y-1/2 rotate-45 border-gold-4 bg-[#1a1c21] ${pos?.flip ? "-right-[9px] border-r-2 border-t-2" : "-left-[9px] border-b-2 border-l-2"}`}
        style={{ top: pos?.arrow ?? 0 }}
      />
      {status && (
        <span className={`absolute inset-x-0 -top-[13px] z-10 flex justify-center`}>
          <span className={`h-[24px] px-[2px] leading-[22px] ${status.bad ? "text-[#be1e37]" : "text-grey-1"}`} style={{ borderStyle: "solid", borderWidth: 1, borderImage: `url(${LOOT_ASSETS}/tooltips/action-banner.png) 49% fill / 50% 24px / 0 20px` }}>
            {status.label}
          </span>
        </span>
      )}
      {words && (
        <div className="p-[18px]">
          <div className="client-caps mb-[8px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{nameOf(item)}</div>
          {item.localizedDescription}
        </div>
      )}
      {!words && (
      <div className={`relative overflow-hidden bg-hex-black ${square ? "h-[300px]" : "h-[200px]"}`}>
        <GameImage src={artOf(item)} alt="" className="h-full w-full object-cover object-[center_20%]" />
        <div className="absolute inset-0" style={{ background: "linear-gradient(0deg, rgb(var(--hex-black)) 15%, rgb(var(--hex-black)/0) 55%)" }} />
        <div className="absolute inset-x-[16px] bottom-0">
          <div className="mb-[6px] flex items-center justify-between gap-[8px]">
            <span className="min-w-0 truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{nameOf(item)}</span>
            {item.value > 0 && item.type !== "CHEST" && item.type !== "MATERIAL" && (
              <span className="flex w-[50px] shrink-0 items-center justify-between" title={t("Store value")}>
                <img src={champion ? `${LOOT_ASSETS}/context_menu/currency_champion.png` : ESSENCE_ICON.rp} alt="" className="h-[12px] w-[12px] object-contain" />
                {item.value}
              </span>
            )}
          </div>
          <div className="mb-[10px] flex items-center justify-between">
            <span className="flex items-center">
              {rarity && <img src={`${LOOT_ASSETS}/tooltips/${rarity}.png`} alt="" className="mr-[3px] h-[12px] object-contain" />}
              {rarity ? t("{rarity} {kind}", { rarity: t(RARITY_NAME[rarity]!), kind }) : kind}
            </span>
            <span className="flex items-center gap-[8px]">
              {legacy && <span>{t("Legacy content")}</span>}
              {item.count > 1 && <span>×{item.count}</span>}
            </span>
          </div>
        </div>
      </div>
      )}
      {(item.disenchantValue > 0 || item.upgradeEssenceValue > 0) && (
        <div className="border-t border-grey-4 px-[16px] py-[10px]">
          {item.disenchantValue > 0 && line(t("Disenchant for essence"), item.disenchantValue)}
          {item.upgradeEssenceValue > 0 && line(t("Upgrade to permanent"), -item.upgradeEssenceValue)}
        </div>
      )}
    </motion.div>,
    document.body,
  );
}
