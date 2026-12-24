// The client's metered crafter: upgrades, forging and every recipe that takes several materials.
// A ring fills with how much of them you have; the button at its foot crafts, once or as many
// times as you chose. The shelf under it shows each part, how many it takes and what you have.
import { ArtBack } from "@/components/ArtBack";
import { useEffect, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import { GameImage, Spinner } from "@/components/ui";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { ESSENCE_ICON, lcuAssetUrl } from "@/lib/assets";
import { blockerOf, craftBody, craftCount, fillShare, fillSlots, type SlotFill } from "@/lib/lootRules";
import { formatNumber } from "@/lib/format";
import { playLootSound } from "@/lib/sounds";
import type { LootItem, LootRecipe } from "@/lib/types";
import { t } from "@/i18n";
import { lootApi } from "./api";
import { artOf, LOOT_ASSETS } from "./art";
import { CENTRED, LootClip } from "./clips";
import { clientText, kindOf, knownName, nameOf, recipeText } from "./names";

const FLEX = `${LOOT_ASSETS}/flexible_crafter`;
/** The client's crafter area; the page centres it. */
const W = 619;
const H = 561;
/** Each half of the ring turns this far when it is full. */
const FULL_TURN = 155;

/** What stands in a slot: its picture and name. */
function partOf(id: string, inventory: ReadonlyMap<string, LootItem>): { name: string; art: string | null } {
  const i = inventory.get(id);
  const essence = id === "CURRENCY_champion" ? ESSENCE_ICON.blue : id === "CURRENCY_cosmetic" ? ESSENCE_ICON.orange : id === "CURRENCY_mythic" ? ESSENCE_ICON.mythic : null;
  return { name: knownName(id) ?? (i ? nameOf(i) : id.replace(/_/g, " ")), art: essence ?? lcuAssetUrl(i?.tilePath) };
}

export function MeterCrafter({
  item,
  recipe,
  inventory,
  chosen,
  onClear,
  busy,
  onCraft,
  onClose,
}: {
  item: LootItem;
  recipe: LootRecipe;
  inventory: ReadonlyMap<string, LootItem>;
  /** What the player put in the slots that take one of several things (slot → item). */
  chosen: Readonly<Record<number, string>>;
  onClear: (slot: number) => void;
  busy: boolean;
  onCraft: (body: string[], n: number) => void;
  onClose: () => void;
}) {
  const fills = fillSlots(recipe, item, inventory, chosen);
  const max = craftCount(fills);
  const once = recipe.type === "UPGRADE" || recipe.type === "REDEEM";
  // Key fragments forge as many keys as they can, as in the client; the rest starts at one.
  const [wanted, setWanted] = useState(recipe.recipeName === "MATERIAL_key_fragment_forge" ? Infinity : 1);
  const n = once ? 1 : Math.max(1, Math.min(wanted, max || 1));
  const blocker = blockerOf(recipe, item, fills);
  const ready = max >= 1 && blocker?.kind !== "champion" && blocker?.kind !== "owned";
  const share = fillShare(fills);
  const reduce = useReduceMotion();
  const [opened, setOpened] = useState(false);
  const fade = useTransition(DURATION.size);
  useEffect(() => playLootSound("upgrade-intro"), []);
  useEffect(() => {
    if (opened && ready) playLootSound("upgrade-bar-max");
  }, [opened, ready]);

  // What comes out: an upgrade gives the item itself; a forge its first output.
  const outId = recipe.type === "UPGRADE" ? null : (recipe.outputs?.[0]?.lootName ?? null);
  const [output, setOutput] = useState<LootItem | null>(null);
  useEffect(() => {
    if (!outId) return setOutput(item);
    const own = inventory.get(outId);
    if (own) return setOutput(own);
    let alive = true;
    lootApi()
      .item(outId)
      .then((x) => alive && setOutput(x))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // The picture belongs to the recipe; counts changing around it don't matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outId, recipe.recipeName]);
  const outArt = output && (outId ? (lcuAssetUrl(output.splashPath) ?? lcuAssetUrl(output.tilePath)) : artOf(output));
  const big = /^(SKIN|CHAMPION|CHROMA)/.test(output?.type ?? "") && !/TOKEN/.test(output?.type ?? "");
  const outCount = (recipe.outputs?.[0]?.quantity ?? 1) * n;
  const token = /CHAMPION_TOKEN_([67])/.exec(`${item.lootId} ${item.lootName}`)?.[1];

  const label = once ? t("Upgrade") : recipe.type === "FORGE" ? (n > 1 ? t("Forge {n}", { n }) : t("Forge")) : n > 1 ? t("Craft {n}", { n }) : t("Craft");
  const why =
    blocker?.kind === "owned"
      ? t("You already own this. Upgrading it would waste the shard and the essence; disenchant or reroll it instead.")
      : blocker?.kind === "champion"
        ? t("You need this skin's champion before you can unlock it.")
        : blocker?.kind === "missing"
          ? t("You need {n} more: {item}", { n: formatNumber(blocker.short), item: partOf(blocker.lootId, inventory).name })
          : blocker?.kind === "empty"
            ? clientText("loot_open_disabled_unfilled_slots_tooltip_text") || t("Some parts are missing.")
            : max < 1
              ? t("Choose what goes in the empty slot from the list.")
              : null;
  const shelf = Math.min(3, Math.max(1, fills.length)) as 1 | 2 | 3;
  const half = (flip: boolean) => (
    <span aria-hidden className="absolute left-1/2 top-[45%] h-[400px] w-[401px]" style={{ transform: `translate(-50%, -50%)${flip ? " scaleX(-1)" : ""}`, maskImage: `url(${FLEX}/loot_flexible_meter_reveal.png)`, WebkitMaskImage: `url(${FLEX}/loot_flexible_meter_reveal.png)` }}>
      <motion.img src={`${FLEX}/loot_flexible_meter_endcap.png`} alt="" initial={{ rotate: 0 }} animate={{ rotate: opened ? share * FULL_TURN : 0 }} transition={{ duration: reduce ? 0 : 1.1, ease: [0, 0, 0, 1] }} />
    </span>
  );

  return (
    <div className="relative mt-[2px] shrink-0 self-start" style={{ width: W, height: H }}>
      {!opened && <LootClip src={`${FLEX}/anim_flexible_output_1_intro.webm`} early={0.7} onEnd={() => setOpened(true)} className={`${CENTRED} mt-[3px]`} />}
      <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: opened && !busy ? 1 : 0 }} transition={fade}>
        {/* The result, seen through the ring. */}
        <span aria-hidden className={`${CENTRED} !top-[calc(50%-33px)] flex h-[384px] w-[386px] items-center justify-center overflow-hidden`} style={{ maskImage: `url(${FLEX}/output_image_mask.png)`, WebkitMaskImage: `url(${FLEX}/output_image_mask.png)` }}>
          <GameImage src={outArt} alt="" className={big ? "h-full w-full object-cover object-[center_20%]" : "h-[220px] w-[220px] object-contain"} />
        </span>
        <LootClip src={`${FLEX}/anim_flexible_meter_loop.webm`} loop className={`${CENTRED} mt-px`} />
        {half(false)}
        {half(true)}
        {ready && opened && <LootClip src={`${FLEX}/anim_flexible_meter_complete_overlay.webm`} className={CENTRED} />}
        <img src={`${FLEX}/loot_flexible_frame_1.png`} alt="" className={`${CENTRED} max-w-none`} />
        <span className="absolute inset-x-0 top-[14px] flex justify-center">
          <img src={`${FLEX}/${token ? `crest_champion_token_${token}` : "loot_flexible_icon_upgrade"}.png`} alt="" />
        </span>
        <span className="absolute inset-x-0 top-[340px] px-[170px] text-center">
          <span className="block truncate font-display text-[15px] font-bold tracking-[0.05em] text-gold-1 [text-shadow:0_0_6px_#000,0_0_6px_#000]">
            {outCount > 1 && `${outCount}× `}
            {output ? nameOf(output) : (recipe.description ?? recipeText(recipe, "name"))}
          </span>
          {output && <span className="block text-[12px] text-[#a09b8c] [text-shadow:0_0_6px_#000,0_0_6px_#000]">{once && output.isRental ? t("Permanent") : kindOf(output)}</span>}
        </span>

        {/* Crafting, and how many times. */}
        <span className="absolute inset-x-0 top-[408px] flex items-center justify-center gap-[10px]">
          {!once && max > 1 && (
            <Round label={t("One fewer")} disabled={n <= 1 || busy} onClick={() => setWanted(n - 1)}>
              <Minus size={14} />
            </Round>
          )}
          <HoverTip className="inline-flex" side="right" tip={why && <span className="block max-w-[240px] px-[4px] text-[12px] leading-[17px] text-[#a09b8c]">{why}</span>}>
            <button
              type="button"
              disabled={!ready || busy}
              data-sound="none"
              onClick={() => {
                playLootSound("crafter-button-click");
                playLootSound("upgrade-outro");
                onCraft(craftBody(fills), n);
              }}
              className="group relative flex h-[44px] w-[142px] items-center justify-center font-display font-bold uppercase tracking-[0.075em] text-gold-soft hover:text-gold-1 active:text-gold-4 disabled:pointer-events-none disabled:text-[#3c3732]"
            >
              {(["up", "hover", "down"] as const).map((s) => (
                <span
                  key={s}
                  aria-hidden
                  className={`${CENTRED} h-[90px] w-[173px] ${s === "up" ? "group-hover:opacity-0" : s === "hover" ? "opacity-0 group-hover:opacity-100 group-active:opacity-0" : "opacity-0 group-active:opacity-100"}`}
                  style={{ backgroundImage: `url(${FLEX}/craftbutton-${ready || s !== "up" ? s : "disabled"}.png)` }}
                />
              ))}
              <span className={`relative whitespace-nowrap ${label.length > 11 ? "text-[11px]" : "text-[14px]"}`}>{label}</span>
            </button>
          </HoverTip>
          {!once && max > 1 && (
            <Round label={t("One more")} disabled={n >= max || busy} onClick={() => setWanted(n + 1)}>
              <Plus size={14} />
            </Round>
          )}
        </span>
      </motion.div>
      {busy && <LootClip src={`${FLEX}/anim_flexible_output_1_outro.webm`} className={CENTRED} />}
      {busy && reduce && (
        <span className={CENTRED}>
          <Spinner size={26} />
        </span>
      )}

      {/* The shelf. */}
      <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: busy ? 0 : 1 }} transition={fade}>
        <img src={`${FLEX}/slots-container-frame-${shelf}.png`} alt="" className={`${CENTRED} max-w-none`} />
        <div className="absolute inset-x-0 top-[504px] flex justify-center">
          <HoverTip
            tip={
              <div className="max-w-[260px] px-[4px] text-[12px] leading-[17px] text-[#a09b8c]">
                <b className="block text-gold-1">{recipe.description || recipeText(recipe, "name") || label}</b>
                {recipe.requirementText || recipeText(recipe, "desc") || t("Fill every slot to craft it. The counts are what you have and what it takes.")}
              </div>
            }
          >
            <span className="block h-[30px] w-[30px] bg-[length:30px_30px]" style={{ backgroundImage: `url(${FLEX}/button-crafter-tooltip.png)` }} />
          </HoverTip>
          {fills.map((f, k) => (
            <Part key={k} fill={f} n={n} part={f.lootId ? partOf(f.lootId, inventory) : null} choice={f.candidates.length > 1 && f.lootId !== item.lootId} onClear={() => onClear(k)} />
          ))}
          <button
            type="button"
            aria-label={t("Close")}
            title={t("Close")}
            disabled={busy}
            onClick={onClose}
            className="block h-[30px] w-[30px] bg-[image:var(--x)] bg-[length:30px_30px] hover:bg-[image:var(--xh)]"
            style={{ "--x": `url(${FLEX}/button-close.png)`, "--xh": `url(${FLEX}/button-close-hover.png)` } as CSSProperties}
          />
        </div>
      </motion.div>
    </div>
  );
}

function Round({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-gold-4 bg-hex-black text-gold-soft transition-colors enabled:hover:border-gold-2 enabled:hover:text-gold-1 disabled:opacity-35">
      {children}
    </button>
  );
}

function Part({ fill, n, part, choice, onClear }: { fill: SlotFill; n: number; part: { name: string; art: string | null } | null; choice: boolean; onClear: () => void }) {
  const need = fill.quantity * n;
  const enough = fill.lootId !== null && fill.have >= need;
  const face = part ? (
    <span className={`absolute inset-0 border-2 bg-hex-black p-[2px] transition-colors ${enough ? "border-teal-3" : "border-gold-4"} ${choice ? "group-hover:border-teal-1" : ""}`}>
      <GameImage src={part.art} alt={part.name} className={`h-full w-full object-contain ${enough ? "" : "opacity-60"}`} />
    </span>
  ) : (
    <span className="absolute inset-0 animate-pulse bg-center bg-no-repeat" style={{ backgroundImage: `url(${FLEX}/slot_glow.png)`, backgroundSize: "96px" }} />
  );
  const title = part ? (choice ? `${part.name} · ${t("Click to take it out")}` : part.name) : fill.candidates.length ? t("Choose one from the list") : t("You have none of these");
  return (
    <span className="mx-[7px] flex w-[69px] flex-col items-center gap-[4px]" title={title}>
      <button type="button" disabled={!choice || !part} onClick={onClear} aria-label={title} className="group relative isolate h-[69px] w-[69px]">
        <ArtBack src={`${FLEX}/socket_champ_shard.png`} className="bg-[length:69px_69px]" />
        {face}
      </button>
      <span className="whitespace-nowrap text-[12px] font-bold tabular-nums text-gold-1">
        <span className={enough ? "" : "text-[#e84057]"}>{formatNumber(fill.have)}</span> / {formatNumber(need)}
      </span>
    </span>
  );
}
