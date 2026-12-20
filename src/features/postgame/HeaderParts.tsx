// The header pieces the end-of-game screen and the match details window share: the results' and
// places' names, the copy button for the game's id, and the dot between two facts.

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { DURATION } from "@/components/motion";
import type { PostResult } from "@/lib/postGame";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";

export const RESULT: Record<Exclude<PostResult, "place">, string> = {
  victory: tk("Victory"),
  defeat: tk("Defeat"),
  remake: tk("Remake"),
  "remake-loss": tk("Loss (remake)"),
  "remake-leaver": tk("Leaver (remake)"),
};
export const PLACES = [tk("First place"), tk("Second place"), tk("Third place"), tk("Fourth place"), tk("Fifth place"), tk("Sixth place"), tk("Seventh place"), tk("Eighth place")];

/** The client's copy mark: two filled sheets. */
const CopyMark = () => (
  <svg viewBox="0 0 12 14" className="h-[14px] w-[12px]" aria-hidden fill="currentColor">
    <path d="M3.500 0H12v10.500H3.500z" />
    <path d="M0 3h2v9h7v2H0z" opacity=".75" />
  </svg>
);

export function CopyId({ id }: { id: number }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={t("Copy game ID")}
      title={`${t("Copy game ID")}: ${id}`}
      onClick={() =>
        void navigator.clipboard
          .writeText(String(id))
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => notify.error(t("Couldn't access the clipboard")))
      }
      className="flex items-center gap-[4px] text-[#a09b8c] transition-colors duration-150 hover:text-[#f0e6d2]"
    >
      {t("Game ID")}
      <span className="relative flex h-[14px] w-[12px] items-center justify-center">
        <AnimatePresence initial={false}>
          <motion.span key={done ? "done" : "copy"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.micro }} className="absolute">
            {done ? <Check size={12} /> : <CopyMark />}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}

export const Dot = () => <span aria-hidden className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#3c3c41]" />;
