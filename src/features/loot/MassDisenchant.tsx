// Multi-Disenchant, the client's own tab: it proposes every shard of something you own and all but
// one of each duplicate, by kind. A kind is switched on and off as a whole; tiles in the list on
// the left add or take away single shards. Hexcore's own: any number at once (the client stops at
// its limit, so it is sent in batches), and a question before it starts, as it can't be undone.
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { motion } from "framer-motion";
import { ClientBackground } from "@/components/layout/ClientBackground";
import { ConfirmDialog } from "@/components/ui";
import { useReduceMotion } from "@/components/motion";
import { essenceIconOf } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { pickEssence, pickTotal, type MassCategory, type MassPick } from "@/lib/lootRules";
import { playLootSound } from "@/lib/sounds";
import { t } from "@/i18n";
import { LOOT_ASSETS } from "./art";
import { CENTRED, LootClip } from "./clips";
import { CATEGORIES, categoryOf, clientText, knownName, nameOf } from "./names";

const MASS = `${LOOT_ASSETS}/mass_disenchant`;

/** Client text with <b> in it, drawn without trusting it as HTML. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(<b>.*?<\/b>)/g).map((part, n) => {
        const bold = /^<b>(.*)<\/b>$/.exec(part);
        return bold ? (
          <b key={n} className="text-gold-1">
            {bold[1]}
          </b>
        ) : (
          part.replace(/<[^>]+>/g, "")
        );
      })}
    </>
  );
}

export function MassDisenchant({
  proposal,
  byHand,
  picks,
  onToggle,
  busy,
  progress,
  onDisenchant,
  onClose,
}: {
  proposal: MassCategory[];
  /** Opened by picking in the list: nothing was chosen for you. */
  byHand: boolean;
  picks: MassPick[];
  /** Puts a kind's proposal in the selection, or takes the kind out of it. */
  onToggle: (category: MassCategory, on: boolean) => void;
  busy: boolean;
  progress: number;
  onDisenchant: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const [burst, setBurst] = useState<string | null>(null);
  const reduce = useReduceMotion();
  const total = pickTotal(picks);
  const essence = pickEssence(picks);
  const nothing = proposal.length === 0 && total === 0;
  // Kinds only picked by hand get a row too.
  const extra = [...new Set(picks.map((p) => p.item.displayCategories))].filter((id) => !proposal.some((c) => c.id === id)).map((id): MassCategory => ({ id, picks: [] }));
  useEffect(() => playLootSound("upgrade-intro"), []);

  return (
    <div className="relative flex h-full w-full flex-col items-center">
      <ClientBackground>
        {!reduce && <LootClip src={`${LOOT_ASSETS}/reroll_crafter/loot_reroll_5_whirlpool_loop.webm`} loop play={!busy} className={`${CENTRED} !top-[46%] blur-[20px] brightness-[0.8]`} />}
      </ClientBackground>
      <button
        type="button"
        aria-label={t("Close")}
        title={t("Close")}
        disabled={busy}
        onClick={onClose}
        className="absolute right-[24px] top-[20px] z-10 h-[30px] w-[30px] bg-[image:var(--x)] bg-[length:30px_30px] hover:bg-[image:var(--xh)] disabled:opacity-40"
        style={{ "--x": `url(${LOOT_ASSETS}/flexible_crafter/button-close.png)`, "--xh": `url(${LOOT_ASSETS}/flexible_crafter/button-close-hover.png)` } as React.CSSProperties}
      />
      {/* The two gold rings around it all. */}
      {["inner", "outer"].map((r) => (
        <img key={r} src={`${MASS}/hextech_ring_${r}.png`} alt="" className={`${CENTRED} pointer-events-none !top-[52%] w-[600px] max-w-none`} />
      ))}

      <div className="relative mt-[56px] flex h-[440px] w-[500px] flex-col items-center">
        <span aria-hidden className="mb-[8px] h-[33px] w-[34px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${MASS}/disenchant_icon.svg)` }} />
        {nothing ? (
          <div className="mt-[90px] text-center">
            <h2 className="mb-[10px] font-display text-[20px] font-bold uppercase leading-[24px] tracking-[0.05em] text-gold-1">{t("Nothing to disenchant")}</h2>
            <p className="mx-auto mb-[12px] w-[295px] text-[12px] leading-[16px] text-[#a09b8c]">{t("You have no shards of things you own and no duplicates.")}</p>
            <p className="mx-auto w-[295px] text-[12px] leading-[16px] text-[#a09b8c]">{t("You can still pick any shard from the list on the left.")}</p>
          </div>
        ) : (
          <>
            <h2 className="mb-[10px] font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{t("Multi-Disenchant")}</h2>
            <p className="mb-[10px] w-[300px] text-center text-[12px] leading-[16px] text-[#a09b8c]">
              {byHand ? t("Only what you picked will be disenchanted.") : <Rich text={clientText("loot_mass_disenchant_auto_select_description$html") || t("Owned and duplicate shards will be disenchanted.")} />} {t("Click a shard on the left to add it or take it out.")}
            </p>
            <span aria-hidden className="h-[20px] w-[270px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${MASS}/hextech_header_line.png)` }} />
            <div className="h-[204px] w-[300px] overflow-y-auto py-[6px]">
              {[...proposal, ...extra].map((c) => {
                const mine = picks.filter((p) => p.item.displayCategories === c.id);
                const on = mine.length > 0;
                const first = (mine[0] ?? c.picks[0])!.item;
                const loot = first.disenchantLootName;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={busy || (!on && c.picks.length === 0)}
                    onClick={() => onToggle(c, !on)}
                    className={`flex h-[32px] w-full items-center gap-[8px] px-[6px] font-display text-[12px] font-bold uppercase tracking-[0.075em] transition-colors ${on ? "text-gold-1" : "text-[#a09b8c] hover:text-gold-soft"}`}
                  >
                    <span className={`flex h-[14px] w-[14px] items-center justify-center border ${on ? "border-gold-2 text-gold-2" : "border-gold-4"}`}>{on && <Check size={11} strokeWidth={3} />}</span>
                    <img src={`${MASS}/${c.id.toLowerCase()}.svg`} alt="" className={`h-[16px] w-[16px] ${on ? "" : "brightness-50"}`} />
                    <span className="flex-1 text-left">{t(CATEGORIES.find((x) => x.id === categoryOf(first))?.label ?? "Other")}</span>
                    <span className={`tabular-nums ${on ? (loot === "CURRENCY_cosmetic" ? "text-gold-3" : "text-[#0acbe6]") : ""}`}>{pickTotal(on ? mine : c.picks)}</span>
                  </button>
                );
              })}
            </div>
            <h3 className="mb-[8px] mt-[8px] font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-1">{t("You will receive")}</h3>
            <div className="flex h-[24px] items-center gap-[26px] font-display text-[14px] font-bold tracking-[0.075em] text-gold-1">
              {essence.length === 0 && <span className="text-[#5b5a56]">—</span>}
              {essence.map(([id, n]) => (
                <span key={id} className="flex items-center gap-[5px]" title={knownName(id)}>
                  <img src={essenceIconOf(id) ?? ""} alt="" className="h-[22px] w-[22px] object-contain" />+{formatNumber(n)}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
      <button type="button" className="lol-btn relative mt-[16px] h-[34px] min-w-[170px] justify-center overflow-hidden" disabled={busy || total === 0} onClick={() => setAsking(true)}>
        {busy && <motion.span aria-hidden className="absolute inset-y-0 left-0 bg-teal-3/40" initial={{ width: 0 }} animate={{ width: `${progress * 100}%` }} />}
        <span className="relative">{total ? t("Disenchant ({n})", { n: total }) : t("Disenchant")}</span>
      </button>
      {burst && (
        <LootClip
          src={`${LOOT_ASSETS}/videos/disenchant_outro_currency_${burst === "CURRENCY_cosmetic" ? "cosmetic" : "champion"}.webm`}
          onEnd={() => setBurst(null)}
          className={`${CENTRED} !top-[46%]`}
        />
      )}

      <ConfirmDialog
        open={asking}
        title={t("Disenchant {n} shards?", { n: total })}
        confirmLabel={t("Disenchant")}
        danger
        wide
        onCancel={() => setAsking(false)}
        onConfirm={() => {
          setAsking(false);
          const main = essence[0]?.[0] ?? null;
          void onDisenchant().then((ok) => ok && setBurst(main));
        }}
      >
        <ul className="grid max-h-[220px] grid-cols-2 gap-x-[24px] gap-y-[3px] overflow-y-auto pr-[8px] text-left text-[12px]">
          {picks.map((p) => (
            <li key={p.item.lootId} className="flex justify-between gap-[8px]">
              <span className="truncate" title={nameOf(p.item)}>
                {nameOf(p.item)}
              </span>
              <span className="tabular-nums text-gold-1">×{p.quantity}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 text-teal-soft">{essence.map(([id, n]) => `+ ${formatNumber(n)} ${knownName(id) ?? id}`).join(" · ")}</div>
        <div className="mt-2 text-loss">{t("This can't be undone.")}</div>
      </ConfirmDialog>
    </div>
  );
}
