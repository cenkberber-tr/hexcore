// The bottom bar's numbers. As in the client, a count rolls to its new value over 0.6 s while a
// burst plays on the icon; something gained also sounds.
import { useEffect, useRef, useState } from "react";
import { GameImage } from "@/components/ui";
import { useReduceMotion } from "@/components/motion";
import { formatNumber } from "@/lib/format";
import { playLootSound } from "@/lib/sounds";
import { LOOT_ASSETS } from "./art";
import { CENTRED, LootClip } from "./clips";

/** The things the client has a burst for. */
const BURSTS = new Set(["chest_generic", "currency_champion", "currency_cosmetic", "material_key", "material_rare"]);
const ROLL_MS = 600;

/** Rolls from the last number to `value`; at once with Reduce motion. */
export function useRollingCount(value: number): number {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(value);
  const now = useRef(value);
  now.current = shown;
  useEffect(() => {
    const from = now.current;
    if (from === value) return;
    if (reduce) return setShown(value);
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ROLL_MS);
      setShown(Math.round(from + (value - from) * k));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduce]);
  return shown;
}

export function TrayCount({ lootId, count, label, icon, mask }: { lootId: string; count: number; label: string; icon?: string | null; mask?: string }) {
  const shown = useRollingCount(count);
  const last = useRef(count);
  const [burst, setBurst] = useState<{ kind: "add" | "remove"; key: number } | null>(null);
  const asset = lootId.toLowerCase();
  useEffect(() => {
    const before = last.current;
    last.current = count;
    if (before === count || !BURSTS.has(asset)) return;
    const gained = count > before;
    setBurst({ kind: gained ? "add" : "remove", key: Date.now() });
    if (gained) playLootSound(`tray-receive-${asset}`);
  }, [count, asset]);
  return (
    <div className="relative flex w-[50px] shrink-0 flex-col items-center gap-[3px]" title={label}>
      <span className="relative flex h-[24px] w-[24px] items-center justify-center">
        {mask ? (
          <span aria-hidden className="h-[22px] w-[22px] bg-grey-1" style={{ mask: `url(${mask}) center / contain no-repeat`, WebkitMask: `url(${mask}) center / contain no-repeat` }} />
        ) : (
          <GameImage src={icon ?? null} alt="" className="h-[24px] w-[24px] object-contain" />
        )}
        {burst && (
          <LootClip key={burst.key} src={`${LOOT_ASSETS}/videos/resource_${burst.kind}_${asset}.webm`} onEnd={() => setBurst(null)} className={`${CENTRED} h-[150px] w-[150px]`} />
        )}
      </span>
      <span className="font-display text-[13px] font-bold tabular-nums tracking-[0.05em] text-grey-1">{formatNumber(shown)}</span>
    </div>
  );
}
