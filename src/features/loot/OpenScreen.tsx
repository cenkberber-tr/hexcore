// A chest on its stage, as in the client: it lands, idles, and bursts when it is opened. Under it,
// the loot milestones it counts for and the buttons: Open, Open 10, or Get more when none is left.
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, useTransition } from "@/components/motion";
import { lcuAssetUrl } from "@/lib/assets";
import { craftBody, craftCount, fillSlots, openMultiple, type SlotFill } from "@/lib/lootRules";
import { playLootSound } from "@/lib/sounds";
import type { LootItem, LootRecipe } from "@/lib/types";
import { t } from "@/i18n";
import { LOOT_ASSETS } from "./art";
import { CENTRED, LootClip } from "./clips";
import { ContentsDialog } from "./ContentsDialog";
import { MilestoneTracker } from "./Milestones";
import { clientText, knownName, nameOf } from "./names";

/** Chests whose clips are the loot plugin's own files, for recipes that name none. */
const WITH_CLIPS = new Set(["open_cm", "open_cm_promotion", "open_worlds_large_orb", "open_worlds_med_orb", "portal_open_cm", "portal_open_cm_promotion", "portal_open_masterwork"]);
/** When the burst is far enough for the reward to show, in seconds before its end. */
const OUTRO_EARLY: Record<string, number> = { open_cm_promotion: 1.5, open_worlds_large_orb: 2.5, open_worlds_med_orb: 2.5 };

function artFor(recipe: LootRecipe) {
  const crafter = recipe.crafterName || "open_cm";
  const own = [recipe.introVideoPath, recipe.loopVideoPath, recipe.outroVideoPath].map((p) => lcuAssetUrl(p));
  const clips = own.every(Boolean)
    ? { intro: own[0]!, loop: own[1]!, outro: own[2]! }
    : WITH_CLIPS.has(crafter)
      ? { intro: `${LOOT_ASSETS}/videos/${crafter}_intro.webm`, loop: `${LOOT_ASSETS}/videos/${crafter}_loop.webm`, outro: `${LOOT_ASSETS}/videos/${crafter}_outro.webm` }
      : null;
  const image = lcuAssetUrl(recipe.imagePath) ?? `${LOOT_ASSETS}/videos/low_spec_images/${crafter}_image.png`;
  return { crafter, clips, image };
}

/** What an empty or short slot needs, by name. */
export function missingText(fills: readonly SlotFill[], inventory: ReadonlyMap<string, LootItem>, item: LootItem): string {
  if (item.count < 1) return t("You have none of these");
  const short = fills.find((f) => f.lootId && f.have < f.quantity);
  if (short) {
    const what = inventory.get(short.lootId!);
    return t("You need {n} more: {item}", { n: short.quantity - short.have, item: knownName(short.lootId!) ?? (what ? nameOf(what) : nameOf(item)) });
  }
  return item.lootId === "CHEST_generic" ? t("Needs a Hextech Key.") : clientText("loot_open_disabled_unfilled_slots_tooltip_text") || t("Some parts are missing.");
}

export function OpenScreen({
  item,
  recipe,
  inventory,
  onOpen,
  onClose,
  onGetMore,
  onClaim,
}: {
  item: LootItem;
  recipe: LootRecipe;
  inventory: ReadonlyMap<string, LootItem>;
  /** Opens `n`; `show` puts the rewards on screen once the burst is over. False when it failed. */
  onOpen: (body: string[], n: number, shown: Promise<void>) => Promise<boolean>;
  onClose: () => void;
  onGetMore: () => void;
  onClaim: (trackId: string) => Promise<void>;
}) {
  const { crafter, clips, image } = useMemo(() => artFor(recipe), [recipe]);
  const [phase, setPhase] = useState<"in" | "idle" | "out">(clips ? "in" : "idle");
  const [contents, setContents] = useState(false);
  const [hovered, setHovered] = useState(0);
  const burst = useRef<() => void>();
  const fade = useTransition(DURATION.fade);
  const fills = fillSlots(recipe, item, inventory);
  const can = craftCount(fills);
  const many = openMultiple(recipe, can);
  const name = recipe.description || nameOf(item);
  const busy = phase === "out";

  useEffect(() => {
    if (clips) playLootSound(`${crafter}-intro`);
  }, [clips, crafter]);

  async function open(n: number) {
    if (busy || can < 1) return;
    setHovered(0);
    const over = new Promise<void>((done) => {
      burst.current = done;
      // Never longer than the client's five seconds.
      setTimeout(done, clips ? 5000 : 0);
    });
    setPhase("out");
    playLootSound(`${crafter}-outro`);
    const ok = await onOpen(craftBody(fills), n, over);
    if (!ok) setPhase("idle");
  }

  const button = "lol-btn client-caps h-[32px] !min-w-0 justify-center !px-[18px]";
  return (
    <div className="relative h-full w-full">
      {/* The chest itself. */}
      <div className="pointer-events-none absolute inset-x-0 top-[-38px] h-[543px] [-webkit-mask-image:linear-gradient(180deg,transparent_0,#000_25%)]">
        {clips ? (
          <>
            <LootClip src={clips.intro} play={phase === "in"} onEnd={() => setPhase((p) => (p === "in" ? "idle" : p))} early={0.05} className={CENTRED} />
            <LootClip src={clips.loop} loop play={phase === "idle"} className={CENTRED} />
            <LootClip src={clips.outro} play={phase === "out"} onEnd={() => burst.current?.()} early={OUTRO_EARLY[crafter] ?? 0.65} className={CENTRED} />
          </>
        ) : (
          <GameImage src={image} fallback={lcuAssetUrl(item.tilePath) ?? undefined} alt="" className={`${CENTRED} max-h-[440px] max-w-[440px] object-contain transition-opacity duration-300 ${busy ? "opacity-0" : ""}`} />
        )}
      </div>

      <div className="absolute inset-x-0 top-[2px] flex items-center justify-center gap-[8px] px-[60px]">
        <h2 className="client-caps truncate font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1 [text-shadow:2px_2px_2px_#000]">{name}</h2>
        {recipe.hasVisibleLootOdds && (
          <button type="button" onClick={() => setContents(true)} title={t("What's inside and drop rates")} aria-label={t("What's inside and drop rates")} className="h-[20px] w-[20px] shrink-0 transition-opacity hover:opacity-80">
            <img src={`${LOOT_ASSETS}/tooltips/loot_odds_tooltip_icon.svg`} alt="" className="h-full w-full" />
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label={t("Close")}
        title={t("Close")}
        disabled={busy}
        onClick={onClose}
        className="absolute right-[6px] top-[-2px] h-[30px] w-[30px] bg-[image:var(--x)] bg-[length:30px_30px] hover:bg-[image:var(--xh)] disabled:opacity-40"
        style={{ "--x": `url(${LOOT_ASSETS}/flexible_crafter/button-close.png)`, "--xh": `url(${LOOT_ASSETS}/flexible_crafter/button-close-hover.png)` } as React.CSSProperties}
      />

      <div className="absolute inset-x-0 bottom-0">
        {recipe.lootMilestoneIds?.[0] && <MilestoneTracker trackId={recipe.lootMilestoneIds[0]} preview={hovered} count={inventory.get(item.lootId)?.count ?? 0} onClaim={onClaim} />}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: busy ? 0 : 1 }} transition={fade} className={`flex justify-center gap-[20px] ${recipe.lootMilestoneIds?.[0] ? "pb-[15px]" : "pb-[31px]"}`}>
                    {can < 1 ? (
            <HoverTip className="inline-flex" tip={<span className="block px-[4px] text-[12px] text-grey-1">{missingText(fills, inventory, item)}</span>}>
              {/* Lets the pointer through, so the tip opens over a disabled button too. */}
              <button type="button" className={`${button} pointer-events-none`} disabled>
                {t("Open")}
              </button>
            </HoverTip>
          ) : (
            <button type="button" className={button} disabled={busy} data-sound="none" onClick={() => void open(1)} onMouseEnter={() => setHovered(1)} onMouseLeave={() => setHovered(0)}>
              {t("Open")}
            </button>
          )}
          {many > 1 && (
            <button type="button" className={button} disabled={busy} data-sound="none" onClick={() => void open(many)} onMouseEnter={() => setHovered(many)} onMouseLeave={() => setHovered(0)}>
              {t("Open {n}", { n: many })}
            </button>
          )}
          {can < 1 && (item.storeItemId ?? 0) > 0 && (
            <button type="button" className={button} onClick={onGetMore}>
              {t("Get more")}
            </button>
          )}
        </motion.div>
      </div>
      <ContentsDialog recipeName={recipe.recipeName} name={name} open={contents} onClose={() => setContents(false)} />
    </div>
  );
}
