// The ranked result on the end-of-game screen's Progression tab: the emblem, the LP won or lost and
// the rank after the game, its LP counting to the new number.
import { useEffect, useState } from "react";
import { animate, motion } from "framer-motion";
import { DURATION, EASE } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { rankEmblemUrl } from "@/lib/assets";
import type { LpChange as Change } from "@/lib/lpChange";

const TONE = { up: "text-win", down: "text-loss", even: "text-gold-1" } as const;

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
    <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: DURATION.modal, ease: EASE }} className="flex w-[218px] shrink-0 flex-col items-center text-center">
      {change.tier && (
        <span className="pointer-events-none flex h-[138px] w-[138px] shrink-0 items-center justify-center">
          {/* The emblem fills only the middle of its picture, so it is drawn larger than its box: 200px
              from wing to wing, as in the client. */}
          <GameImage src={rankEmblemUrl(change.tier)} alt="" className="h-[600%] w-[600%] max-w-none shrink-0 object-contain" />
        </span>
      )}
      <div className="mt-[12px] whitespace-nowrap">
        <div className={`font-display text-[22px] font-bold leading-[28px] tracking-[0.05em] tabular-nums ${TONE[change.tone]}`}>{change.headline}</div>
        {change.moved ? (
          // A new rank stands large under it, as in the client.
          <>
            <div className="font-display text-[18px] font-bold leading-[24px] tracking-[0.05em] text-gold-2">{change.rank}</div>
            {change.points !== null && (
              <div className="font-display text-[12px] font-bold leading-[16px] tracking-[0.05em] text-grey-1">
                <Points from={change.from} to={change.points} />
              </div>
            )}
          </>
        ) : (
          <div className="text-[12px] leading-[16px] text-grey-1">
            <span className="text-gold-1">{change.rank}</span>
            {change.points !== null && (
              <>
                {" · "}
                <Points from={change.from} to={change.points} />
              </>
            )}
          </div>
        )}
        {change.note && <div className="text-[11px] leading-[14px] text-gold-2">{change.note}</div>}
      </div>
    </motion.div>
  );
}
