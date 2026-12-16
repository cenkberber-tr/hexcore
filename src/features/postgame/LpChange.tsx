// The ranked result in the end-of-game header: the emblem, the LP won or lost and the rank after
// the game, its LP counting to the new number. The client shows it on its Progression tab, which
// Hexcore doesn't have yet.
import { useEffect, useState } from "react";
import { animate, motion } from "framer-motion";
import { DURATION, EASE } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { rankEmblemUrl } from "@/lib/assets";
import type { LpChange as Change } from "@/lib/lpChange";

const TONE = { up: "text-[#0acbe6]", down: "text-[#e84057]", even: "text-[#f0e6d2]" } as const;

function Points({ from, to }: { from: number | null; to: number }) {
  const [shown, setShown] = useState(from ?? to);
  useEffect(() => {
    const run = animate(from ?? to, to, { duration: 0.8, delay: from === null ? 0 : 0.5, ease: EASE, onUpdate: (v) => setShown(Math.round(v)) });
    return () => run.stop();
  }, [from, to]);
  return <span className="tabular-nums">{shown} LP</span>;
}

export function LpChange({ change }: { change: Change }) {
  return (
    <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: DURATION.modal, ease: EASE }} className="flex shrink-0 items-center gap-[10px]">
      {change.tier && (
        <span className="flex h-[56px] w-[56px] shrink-0 items-center justify-center overflow-hidden">
          {/* The emblem fills only the middle of its picture, so it is drawn larger than its box. */}
          <GameImage src={rankEmblemUrl(change.tier)} alt="" className="h-[210%] w-[210%] max-w-none object-contain" />
        </span>
      )}
      <div className="whitespace-nowrap">
        <div className={`font-display text-[18px] font-bold leading-[22px] tracking-[0.025em] tabular-nums ${TONE[change.tone]}`}>{change.headline}</div>
        <div className="text-[12px] leading-[16px] text-[#a09b8c]">
          <span className="text-[#f0e6d2]">{change.rank}</span>
          {change.points !== null && (
            <>
              {" · "}
              <Points from={change.from} to={change.points} />
            </>
          )}
        </div>
        {change.note && <div className="text-[11px] leading-[14px] text-[#c8aa6e]">{change.note}</div>}
      </div>
    </motion.div>
  );
}
