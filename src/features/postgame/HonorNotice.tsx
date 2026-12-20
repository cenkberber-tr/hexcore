// The honors received for this game, right of the footer: the client's emblem, then a mark per
// honor, each lit up as it arrives. Resting on one names who gave it.
import { AnimatePresence, motion } from "framer-motion";
import { HoverTip } from "@/components/HoverTip";
import { DURATION, EASE, useReduceMotion } from "@/components/motion";
import { playersOf, type PostGame } from "@/lib/postGame";
import type { ReceivedHonor } from "@/stores/postGame";
import { t } from "@/i18n";
import { PG } from "./art";

/** The client shows no more than nine. */
const MOST = 9;

export function HonorNotice({ honors, game }: { honors: ReceivedHonor[]; game: PostGame }) {
  const still = useReduceMotion();
  return (
    <AnimatePresence>
      {honors.length > 0 && (
        <motion.div
          key="honor"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATION.modal, ease: EASE }}
          className="relative flex h-[62px] w-[260px] items-center"
          aria-label={t("Honors received: {n}", { n: honors.length })}
        >
          <img src={`${PG}/honor-highlight.png`} alt="" className="pointer-events-none absolute left-0 top-0 h-[62px] w-[205px] max-w-none" />
          <img src={`${PG}/honor-emblem.png`} alt="" className="relative mr-[10px] h-[27px] w-[30px]" />
          {honors.slice(0, MOST).map((h, i) => (
            <HoverTip
              key={`${h.senderPuuid}${i}`}
              className={`relative flex h-[20px] w-[16px] shrink-0 items-center justify-center ${i % 2 ? "mt-[12px]" : "mb-[4px]"}`}
              tip={(() => {
                const name = playersOf(game).find((p) => p.puuid === h.senderPuuid)?.name;
                return name ? <div className="px-[10px] py-[6px] text-[#f0e6d2]">{name}</div> : null;
              })()}
            >
              {still ? (
                <img src={`${PG}/heart_miniicon.png`} alt="" className="h-[16px] w-[16px] object-contain" />
              ) : (
                // The film ends on the lit mark and stays there.
                <video src={`${PG}/mograph/eog_honor_received.webm`} autoPlay muted playsInline className="pointer-events-none absolute h-[80px] w-[80px] max-w-none" />
              )}
            </HoverTip>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
