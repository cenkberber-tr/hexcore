// The top of the client's champion select: the phase line, the big timer with its two
// burning bars, the gold metalwork round it, each team's bans in the corners and "First Pick".
import { AnimatePresence, motion } from "framer-motion";
import { GameImage } from "@/components/ui";
import { EASE } from "@/components/motion";
import { championIconUrl } from "@/lib/assets";
import { t } from "@/i18n";
import { CS_ART } from "./art";

export function Header({
  message,
  mine,
  left,
  done,
  tone,
  allyBans,
  enemyBans,
  banSlots,
  firstPickMine,
  benchTop = false,
}: {
  message: string;
  mine: boolean;
  left: number | null;
  /** How far through the phase (0..1): the bars burn down from the outside in. */
  done: number;
  tone: "blue" | "red";
  allyBans: number[];
  enemyBans: number[];
  /** Bans each team has, for the empty slots. */
  banSlots: number;
  firstPickMine: boolean | null;
  /** Modes with a bench (ARAM): the bench takes the title's place and the timer sits under it. */
  benchTop?: boolean;
}) {
  const bar = tone === "red" ? "from-[#5c0b18] via-[#be1e37] to-[#e84057]" : "from-[#0a323c] via-[#0596aa] to-[#0acbe6]";
  return (
    <>
      {/* The gold metalwork under the title. */}
      {!benchTop && <svg aria-hidden className="pointer-events-none absolute left-[256px] top-[30px]" width="768" height="44" viewBox="0 0 768 44" fill="none">
        <path d="M8 6 H64 L88 30 H272 M760 6 H704 L680 30 H496" stroke="#785a28" strokeWidth="2" />
        <path d="M2 6 H8 M766 6 H760" stroke="#c8aa6e" strokeWidth="2" />
        <path d="M88 30 L100 42 M680 30 L668 42" stroke="#463714" strokeWidth="2" />
      </svg>}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-center">
        {benchTop ? (
          <div className="h-[58px]" />
        ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={message}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.22, ease: EASE }}
            className={`mt-[16px] h-[30px] whitespace-nowrap text-center font-display [text-shadow:0_0_5px_rgba(1,10,19,.8)] ${
              mine ? "text-[28px] font-bold leading-[30px] tracking-[0.05em] text-[#f0e6d2]" : "text-[22px] italic leading-[30px] text-[#a09b8c]"
            }`}
          >
            {message}
          </motion.div>
        </AnimatePresence>
        )}
        <div className="mt-[2px] flex h-[42px] w-[578px] items-center">
          <Burn done={done} className={bar} side="left" />
          <span className="w-[88px] text-center font-display text-[40px] font-bold leading-[42px] tracking-[0.05em] text-[#f0e6d2] tabular-nums [text-shadow:0_0_5px_rgba(1,10,19,.8)]">{left ?? ""}</span>
          <Burn done={done} className={bar} side="right" />
        </div>
      </div>

      {firstPickMine !== null && (
        <div className={`absolute top-[66px] font-display text-[12px] font-bold tracking-[0.05em] text-[#f0e6d2] ${firstPickMine ? "left-[14px]" : "right-[14px]"}`}>{t("First Pick")}</div>
      )}
      <Bans ids={allyBans} slots={banSlots} className="left-[14px] flex-row" />
      <Bans ids={enemyBans} slots={banSlots} className="right-[14px] flex-row-reverse" />
    </>
  );
}

/** One of the timer's bars: it burns from the outer end toward the timer. */
function Burn({ done, className, side }: { done: number; className: string; side: "left" | "right" }) {
  return (
    <span className="relative h-[5px] flex-1 overflow-hidden bg-[#010a13]/60">
      {/* Each bar is full at the timer and empties toward it from the outer end. */}
      <span
        className={`absolute inset-0 transition-transform duration-300 ease-linear ${className} ${side === "left" ? "bg-gradient-to-r" : "bg-gradient-to-l"}`}
        style={{ transform: `scaleX(${Math.max(0, 1 - done)})`, transformOrigin: side === "left" ? "right" : "left" }}
      />
    </span>
  );
}

function Bans({ ids, slots, className }: { ids: number[]; slots: number; className: string }) {
  if (slots <= 0 && ids.length === 0) return null;
  const n = Math.max(slots, ids.length);
  return (
    <div className={`absolute top-[28px] flex gap-[4px] ${className}`}>
      {Array.from({ length: n }, (_, i) => {
        const id = ids[i] ?? 0;
        return (
          <span key={i} className="relative block h-[28px] w-[28px] overflow-hidden border border-[#3c3c41] bg-[#010a13]/80">
            <AnimatePresence>
              {id > 0 ? (
                <motion.span key={id} initial={{ opacity: 0, scale: 1.3 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: EASE }} className="absolute inset-0">
                  <GameImage src={championIconUrl(id)} alt="" className="h-full w-full scale-110 grayscale-[0.7]" />
                  <span aria-hidden className="absolute left-1/2 top-1/2 h-[1.5px] w-[38px] -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-[#be1e37]" />
                </motion.span>
              ) : (
                <span aria-hidden className="absolute inset-[6px] bg-contain bg-center bg-no-repeat opacity-40" style={{ backgroundImage: `url(${CS_ART.banIcon})` }} />
              )}
            </AnimatePresence>
          </span>
        );
      })}
    </div>
  );
}
