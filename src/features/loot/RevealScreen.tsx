// What a chest, a craft or a milestone gave, one thing at a time as in the client: the art comes in
// on a burst of light, its name and kind under it, and a button puts it where it goes. Several at
// once also have "Take all", which (Hexcore's own) first shows everything together.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { lcuAssetUrl } from "@/lib/assets";
import { rarityTagOf } from "@/lib/lootRules";
import { formatNumber } from "@/lib/format";
import { playLootSound } from "@/lib/sounds";
import type { LootItem } from "@/lib/types";
import { t } from "@/i18n";
import { artOf, LOOT_ASSETS, LootTileArt, RARITY_NAME } from "./art";
import { CENTRED, LootClip } from "./clips";
import type { Gain } from "./gains";
import { kindOf, nameOf } from "./names";

const REVEAL = `${LOOT_ASSETS}/reveal_redeem`;
const PIPS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-loot/global/default";
/** Things the client draws with clips of their own. */
const LIVING = new Set(["material_key", "material_rare"]);

/** How an item's art stands on the stage. */
function layoutOf(item: LootItem): "splash" | "ward" | "icon" | "plain" {
  const type = item.type ?? "";
  if (/^(CHAMPION|SKIN)(_RENTAL)?$/.test(type) || type.startsWith("CHROMA")) return "splash";
  if (type.startsWith("WARDSKIN")) return "ward";
  return type.startsWith("SUMMONERICON") ? "icon" : "plain";
}

const FADE_OUT = "linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent)";

function Art({ item }: { item: LootItem }) {
  const layout = layoutOf(item);
  const id = (item.lootName || item.lootId || "").toLowerCase();
  const src = layout === "splash" ? artOf(item) : (lcuAssetUrl(item.splashPath) ?? lcuAssetUrl(item.tilePath));
  if (LIVING.has(id)) return <Living id={id} />;
  if (layout === "splash")
    return (
      // The splash fades into the page on every side, so the client's round light frames it.
      <div className="absolute inset-0" style={{ maskImage: "linear-gradient(#000 62%, transparent 92%)", WebkitMaskImage: "linear-gradient(#000 62%, transparent 92%)" }}>
        <div className="absolute inset-0" style={{ maskImage: FADE_OUT, WebkitMaskImage: FADE_OUT }}>
          <GameImage src={src} alt="" className="h-full w-full object-cover object-[center_20%]" />
          {item.isRental && <span aria-hidden className="absolute inset-0 bg-[#1b9eb0] opacity-40 mix-blend-hue" />}
        </div>
      </div>
    );
  if (layout === "icon")
    return (
      <div className={`${CENTRED} !top-[45%] flex h-[414px] w-[414px] items-center justify-center`}>
        <GameImage src={src} alt="" className="h-[226px] w-[226px] object-cover" />
        <span aria-hidden className="absolute inset-0" style={{ background: `url(${REVEAL}/summonericon_frame.png) center / contain no-repeat` }} />
      </div>
    );
  return (
    <>
      {layout === "ward" && <span aria-hidden className={`${CENTRED} h-full w-[990px] max-w-[100vw]`} style={{ background: `url(${REVEAL}/wardskin_backdrop.png) center no-repeat`, maskImage: FADE_OUT, WebkitMaskImage: FADE_OUT }} />}
      {item.shadowPath && <img src={lcuAssetUrl(item.shadowPath) ?? ""} alt="" className={`${CENTRED} !top-[44%] h-[280px]`} />}
      <GameImage src={src} alt="" className={`${CENTRED} !top-[44%] h-[270px] w-[270px] object-contain`} />
    </>
  );
}

function Living({ id }: { id: string }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <LootClip src={`${REVEAL}/lootitems/${id}_intro.webm`} play={!on} onEnd={() => setOn(true)} className={`${CENTRED} !top-[44%]`} />
      <LootClip src={`${REVEAL}/lootitems/${id}_loop.webm`} loop play={on} className={`${CENTRED} !top-[44%]`} />
    </>
  );
}

/** The light behind the item: teal for a shard, gold for a permanent, and its rarity's gem. */
function Light({ item }: { item: LootItem }) {
  const reduce = useReduceMotion();
  const [on, setOn] = useState(false);
  const kind = item.isRental ? "shard" : "permanent";
  const rarity = rarityTagOf(item) ?? "rarity_none";
  if (reduce)
    return (
      <>
        <img src={`${REVEAL}/loot_reveal_low_spec_${kind}_loop.png`} alt="" className={`${CENTRED} max-w-none`} />
        <img src={`${REVEAL}/rarity/${rarity}.png`} alt="" className="absolute left-1/2 top-[74.5%] -translate-x-1/2 -translate-y-1/2" />
      </>
    );
  return (
    <>
      <LootClip src={`${REVEAL}/anim_reveal_${kind}_intro.webm`} play={!on} onEnd={() => setOn(true)} early={0.1} className={CENTRED} />
      <LootClip src={`${REVEAL}/anim_reveal_${kind}_loop.webm`} loop play={on} className={CENTRED} />
      <LootClip src={`${REVEAL}/anim_reveal_${rarity}_intro.webm`} play={!on} className={CENTRED} />
      <LootClip src={`${REVEAL}/anim_reveal_${rarity}_loop.webm`} loop play={on} className={CENTRED} />
    </>
  );
}

const soundOf = (item: LootItem) => {
  const id = (item.lootName || item.lootId || "").toLowerCase();
  if (LIVING.has(id) || id === "currency_champion" || id === "currency_cosmetic") return `reveal-${id}`;
  return `reveal-${item.isRental ? "shard" : "permanent"}-${rarityTagOf(item) ?? "rarity_none"}`;
};

/** Everything at once, after "Take all". */
function Summary({ gains, onDone }: { gains: Gain[]; onDone: () => void }) {
  const fade = useTransition(DURATION.fade);
  return (
    <motion.div role="dialog" aria-label={t("What you got")} className="flex h-full w-full flex-col items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade}>
      <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{t("What you got")}</h2>
      <span aria-hidden className="my-[14px] h-[20px] w-[270px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${LOOT_ASSETS}/mass_disenchant/hextech_header_line.png)` }} />
      <div className="flex max-h-[380px] w-[600px] flex-wrap justify-center gap-x-[14px] gap-y-[20px] overflow-y-auto overflow-x-hidden px-[8px] py-[6px]">
        {gains.map(({ item, count }) => (
          <div key={item.lootId} className="flex w-[104px] flex-col items-center gap-[12px] text-center">
            <span className="relative isolate block h-[69px] w-[69px] bg-hex-black">
              <LootTileArt item={item} name={nameOf(item)} lit={false} />
            </span>
            <span className="text-[12px] leading-[16px] text-gold-1">
              {count > 1 && <b className="mr-[4px] tabular-nums text-gold-2">{formatNumber(count)}×</b>}
              {nameOf(item)}
              {item.type !== "CURRENCY" && <span className="block text-[11px] text-grey-1">{kindOf(item)}</span>}
            </span>
          </div>
        ))}
      </div>
      <button type="button" className="lol-btn mt-[26px] h-[34px] min-w-[150px] justify-center" onClick={onDone}>
        {t("OK")}
      </button>
    </motion.div>
  );
}

export function RevealScreen({
  gains,
  rent,
  onDone,
}: {
  gains: Gain[];
  /** Asks before renting a shard or unlocking a permanent: the button does it, the × leaves it. */
  rent?: { onRent: () => void; onCancel: () => void; busy: boolean };
  onDone: () => void;
}) {
  const [n, setN] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [summary, setSummary] = useState(false);
  const gain = gains[Math.min(n, gains.length - 1)]!;
  const { item, count } = gain;
  const reduce = useReduceMotion();
  const fade = useTransition(DURATION.fade);
  useEffect(() => playLootSound(soundOf(item)), [n, item]);
  if (summary) return <Summary gains={gains} onDone={onDone} />;

  const next = (all: boolean) => {
    if (leaving) return;
    if (rent) return rent.onRent();
    playLootSound("reveal-acknowledge");
    if (all) return setSummary(true);
    if (n < gains.length - 1) return setN(n + 1);
    setLeaving(true);
    // The last one goes out on the client's clip.
    window.setTimeout(onDone, reduce ? 0 : 260);
  };
  const rarity = rarityTagOf(item);
  const mark = item.tags?.toLowerCase().split(",").find((x) => x === "legacy" || x === "exclusive");
  const kind = kindOf(item);
  const label = rent
    ? item.isRental
      ? t("Consume to Rent")
      : t("Unlock Permanently")
    : gain.redeemed
      ? item.isRental
        ? t("Consume to Rent")
        : t("Unlock Permanently")
      : gain.collection
        ? t("Add to Collection")
        : t("Add to Loot");
  const button = "lol-btn h-[34px] min-w-[150px] justify-center";
  return (
    <motion.div className="relative h-full w-full" initial={{ opacity: 0 }} animate={{ opacity: leaving ? 0 : 1 }} transition={fade} role="dialog" aria-label={nameOf(item)}>
      <div className="absolute inset-x-0 bottom-[96px] top-0">
        <AnimatePresence>
          <motion.div
            key={n}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.2 } }}
            transition={fade}
          >
            <Light item={item} />
            {/* The client's splash comes forward from 90%. */}
            <motion.div className="absolute inset-0" initial={reduce ? false : { scale: 0.9 }} animate={{ scale: 1 }} exit={reduce ? undefined : gain.redeemed ? { y: -60 } : { x: -60 }} transition={{ duration: reduce ? 0 : 0.3, ease: EASE }}>
              <Art item={item} />
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>
      {leaving && !reduce && <LootClip src={`${REVEAL}/${gain.redeemed ? "anim_redeem_outro" : "anim_reveal_outro"}.webm`} className={CENTRED} />}

      <div className="absolute inset-x-0 bottom-[112px] text-center">
        <h2 className="px-[40px] font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.025em] text-gold-1 [text-shadow:0_0_8px_#000]">
          {count > 1 && <span className="mr-[8px] tabular-nums">{formatNumber(count)}×</span>}
          {nameOf(item)}
        </h2>
        <div className="mt-[4px] flex items-center justify-center gap-[14px] text-[12px] leading-[16px] text-grey-1">
          <span className="flex items-center gap-[5px]">
            {rarity && <img src={`${LOOT_ASSETS}/tooltips/${rarity}.png`} alt="" className="h-[12px]" />}
            {rarity ? t("{rarity} {kind}", { rarity: t(RARITY_NAME[rarity]!), kind }) : kind}
          </span>
          {mark && (
            <span className="flex items-center gap-[5px]">
              <img src={`${LOOT_ASSETS}/tag_icons/${mark}.png`} alt="" className="h-[14px]" />
              {mark === "legacy" ? t("Legacy content") : t("Exclusive content")}
            </span>
          )}
        </div>
      </div>

      {gains.length > 1 && (
        <div className="absolute inset-x-0 bottom-[82px] flex h-[14px] items-center justify-center gap-[6px]">
          {gains.length <= 5 ? (
            gains.map((_, k) => <span key={k} aria-hidden className={`h-[12px] w-[12px] ${k < n ? "opacity-50" : ""}`} style={{ backgroundImage: `url(${PIPS}/reveal_counter${k === n ? "_selected" : ""}.png)` }} />)
          ) : (
            <span className="font-display text-[16px] font-bold tabular-nums tracking-[0.05em] text-grey-1">
              {n + 1} / {gains.length}
            </span>
          )}
        </div>
      )}
      <div className="absolute inset-x-0 bottom-[30px] flex justify-center gap-[20px]">
        <button type="button" className={button} data-sound="none" disabled={leaving || rent?.busy} onClick={() => next(false)}>
          {label}
        </button>
        {gains.length - n > 1 && (
          <button type="button" className={button} data-sound="none" disabled={leaving} onClick={() => next(true)}>
            {t("Take all")}
          </button>
        )}
      </div>
      {rent && (
        <button
          type="button"
          aria-label={t("Cancel")}
          title={t("Cancel")}
          onClick={rent.onCancel}
          className="absolute right-[40px] top-[50px] h-[30px] w-[30px] bg-[length:30px_30px]"
          style={{ backgroundImage: `url(${LOOT_ASSETS}/flexible_crafter/button-close.png)` }}
        />
      )}
    </motion.div>
  );
}
