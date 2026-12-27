// The top of the client's champion select: the phase line, the big timer with its two
// burning bars, the gold metalwork round it, each team's bans in the corners and "First Pick".
import { ClientImg } from "@/components/ui";
import { useRef, type CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { EASE } from "@/components/motion";
import { championIconUrl } from "@/lib/assets";
import type { ChampionSummary } from "@/lib/types";
import { t } from "@/i18n";
import { CS_ART } from "./art";
import { BAN_STEP_MS, useClockValue, type BanSlot, type DraftClock } from "./model";
import "./banShowcase.css";

export function Header({
  message,
  mine,
  clock,
  tone,
  champs,
  allyBans,
  enemyBans,
  simultaneousBans,
  banSlots,
  firstPickMine,
  benchTop = false,
}: {
  message: string;
  mine: boolean;
  clock: DraftClock;
  tone: "blue" | "red";
  champs: Map<number, ChampionSummary> | null;
  allyBans: BanSlot[];
  enemyBans: BanSlot[];
  /** Everyone bans at once: the enemy's then land one by one. */
  simultaneousBans: boolean;
  /** Bans each team has, for the empty slots. */
  banSlots: number;
  firstPickMine: boolean | null;
  /** Modes with a bench (ARAM): the bench takes the title's place and the timer sits under it. */
  benchTop?: boolean;
}) {
  const bar = tone === "red" ? "from-[#5c0b18] via-[#be1e37] to-[#e84057]" : "from-teal-5 via-teal-3 to-[rgb(var(--cool-lit))]";
  return (
    <>
      {/* The gold metalwork under the title. */}
      {!benchTop && <svg aria-hidden className="pointer-events-none absolute left-[256px] top-[30px]" width="768" height="44" viewBox="0 0 768 44" fill="none">
        <path d="M8 6 H64 L88 30 H272 M760 6 H704 L680 30 H496" stroke="rgb(var(--gold-4))" strokeWidth="2" />
        <path d="M2 6 H8 M766 6 H760" stroke="rgb(var(--gold-2))" strokeWidth="2" />
        <path d="M88 30 L100 42 M680 30 L668 42" stroke="rgb(var(--gold-5))" strokeWidth="2" />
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
            className={`mt-[16px] h-[30px] whitespace-nowrap text-center font-display [text-shadow:0_0_5px_rgb(var(--hex-black)/.8)] ${
              mine ? "text-[28px] font-bold leading-[30px] tracking-[0.05em] text-gold-1" : "text-[22px] italic leading-[30px] text-[#a09b8c]"
            }`}
          >
            {message}
          </motion.div>
        </AnimatePresence>
        )}
        <div className="mt-[2px] flex h-[42px] w-[578px] items-center">
          <Burn clock={clock} className={bar} side="left" />
          <span className="w-[88px] text-center font-display text-[40px] font-bold leading-[42px] tracking-[0.05em] text-gold-1 tabular-nums [text-shadow:0_0_5px_rgb(var(--hex-black)/.8)]"><SecondsLeft clock={clock} /></span>
          <Burn clock={clock} className={bar} side="right" />
        </div>
      </div>

      {firstPickMine !== null && (
        <div className={`absolute top-[66px] font-display text-[12px] font-bold tracking-[0.05em] text-gold-1 ${firstPickMine ? "left-[14px]" : "right-[14px]"}`}>{t("First Pick")}</div>
      )}
      {/* Five bans end 15px off the window's edge; bans made in turn start nearest the middle. */}
      <Bans champs={champs} bans={allyBans} slots={banSlots} className={`right-[1070px] ${simultaneousBans ? "" : "flex-row-reverse"}`} />
      <Bans champs={champs} bans={enemyBans} slots={banSlots} stepped={simultaneousBans} className="left-[1070px]" />
    </>
  );
}

export const SecondsLeft = ({ clock }: { clock: DraftClock }) => <>{useClockValue(clock, (c) => c.left) ?? ""}</>;

/** One of the timer's bars, by how far through the phase it is: it burns from the outer end toward the timer. */
function Burn({ clock, className, side }: { clock: DraftClock; className: string; side: "left" | "right" }) {
  const done = useClockValue(clock, (c) => c.done);
  return (
    <span className="relative h-[5px] flex-1 overflow-hidden bg-hex-black/60">
      {/* Each bar is full at the timer and empties toward it from the outer end. */}
      <span
        className={`absolute inset-0 transition-transform duration-300 ease-linear ${className} ${side === "left" ? "bg-gradient-to-r" : "bg-gradient-to-l"}`}
        style={{ transform: `scaleX(${Math.max(0, 1 - done)})`, transformOrigin: side === "left" ? "right" : "left" }}
      />
    </span>
  );
}

/** A team's bans in its corner, as the client draws them: in colour, an empty slot with the ban mark. */
function Bans({ champs, bans, slots, stepped = false, className }: { champs: Map<number, ChampionSummary> | null; bans: BanSlot[]; slots: number; stepped?: boolean; className: string }) {
  // Bans already in when the screen opens just stand there.
  const before = useRef<Set<number>>();
  before.current ??= new Set(bans.filter((b) => b.completed).map((b) => b.id));
  const n = Math.max(slots, bans.length);
  if (n <= 0) return null;
  return (
    <div className={`absolute top-[30px] flex ${className}`}>
      {Array.from({ length: n }, (_, i) => {
        const b = bans[i];
        const on = !!b && b.completed && b.championId > 0;
        return (
          <span
            key={b?.id ?? `empty-${i}`}
            title={on ? champs?.get(b.championId)?.name : undefined}
            className="relative mx-[5px] block h-[30px] w-[30px] border border-[#1e282d] bg-hex-black/50 bg-center bg-no-repeat"
            style={{ backgroundImage: `url(${CS_ART.banIcon})`, backgroundSize: "66.7%" }}
          >
            {on && (
              <ClientImg
                src={championIconUrl(b.championId)}
                alt=""
                className={`absolute inset-0 h-full w-full ${before.current!.has(b.id) ? "" : "ban-strip-champion"}`}
                style={{ "--delay": stepped ? `${500 + i * BAN_STEP_MS}ms` : "0s" } as CSSProperties}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
