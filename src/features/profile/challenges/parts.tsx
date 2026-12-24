// Shared pieces of Profile › Challenges: the client's art, level colours, texts and progress bar.
import { createContext, Fragment, useContext, type ReactNode } from "react";
import { motion } from "framer-motion";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { challengeArtUrl } from "@/lib/assets";
import type { CollectionChallenge } from "@/lib/challengeCollection";
import { tierName } from "@/lib/format";
import type { Friend } from "@/lib/types";
import { t } from "@/i18n";

export const art = (name: string) => challengeArtUrl(`challenges-shared/${name}`);
export const levelName = (level: string | undefined) => (!level || level === "NONE" ? t("Unranked") : tierName(level));

/** The client colours the one white icon of a category after its level with these filters. */
const LEVEL_FILTER: Record<string, string> = {
  NONE: "invert(34%) sepia(5%) saturate(391%) hue-rotate(11deg) brightness(98%) contrast(88%)",
  IRON: "brightness(0) saturate(100%) invert(89%) sepia(0) saturate(1%) hue-rotate(180deg) brightness(92%) contrast(84%)",
  BRONZE: "brightness(0) saturate(100%) invert(44%) sepia(13%) saturate(1684%) hue-rotate(330deg) brightness(97%) contrast(83%)",
  SILVER: "brightness(0) saturate(100%) invert(77%) sepia(7%) saturate(834%) hue-rotate(140deg) brightness(94%) contrast(83%)",
  GOLD: "brightness(0) saturate(100%) invert(69%) sepia(57%) saturate(253%) hue-rotate(359deg) brightness(87%) contrast(86%)",
  PLATINUM: "brightness(0) saturate(100%) invert(60%) sepia(31%) saturate(488%) hue-rotate(126deg) brightness(101%) contrast(88%)",
  DIAMOND: "brightness(0) saturate(100%) invert(49%) sepia(91%) saturate(284%) hue-rotate(207deg) brightness(110%) contrast(89%)",
  MASTER: "brightness(0) saturate(100%) invert(64%) sepia(78%) saturate(3345%) hue-rotate(241deg) brightness(103%) contrast(99%)",
  GRANDMASTER: "brightness(0) saturate(100%) invert(38%) sepia(61%) saturate(2581%) hue-rotate(325deg) brightness(96%) contrast(90%)",
  CHALLENGER: "brightness(0) saturate(100%) invert(90%) sepia(39%) saturate(593%) hue-rotate(311deg) brightness(105%) contrast(103%)",
};
export const levelFilter = (level: string | undefined) => LEVEL_FILTER[level || "NONE"] ?? LEVEL_FILTER.NONE;

export interface ChallengeText {
  name: string;
  short: string;
  description: string;
}

/** What every card and hover card on the page needs to know. */
export interface Collection {
  byId: Map<number, CollectionChallenge>;
  text: (c: CollectionChallenge) => ChallengeText;
  /** The next title or banner accent, written out, with the level that gives it. */
  reward: (c: CollectionChallenge) => { text: string; level: string } | null;
  friends: Map<string, Friend>;
  /** When the Master and above ladder is counted again (ms). */
  ladderUpdate: number;
  myIcon: number | undefined;
  openRequirements: (c: CollectionChallenge) => void;
  /** Scrolls to a group's row. */
  goTo: (id: number) => void;
}
export const CollectionContext = createContext<Collection | null>(null);
export const useCollection = () => useContext(CollectionContext)!;

/** Riot's texts carry <em> and <b>: the parts inside them get `className`, other tags go. */
export function Rich({ text, className = "font-bold" }: { text: string; className?: string }) {
  const parts = text.split(/<(?:em|b)>(.*?)<\/(?:em|b)>/gi);
  return (
    <>
      {parts.map((p, i) => {
        const clean = p.replace(/<[^>]+>/g, "");
        return i % 2 ? (
          <span key={i} className={className}>
            {clean}
          </span>
        ) : (
          <Fragment key={i}>{clean}</Fragment>
        );
      })}
    </>
  );
}

/** The client's progress bar, "current / next" in the middle, written without separators as there. */
export function Bar({ share, current, next, className = "" }: { share: number; current: ReactNode; next: ReactNode; className?: string }) {
  const grow = useTransition(DURATION.morph, { ease: EASE, delay: 0.1 });
  return (
    <div className={`border border-[#3c3c41] ${className}`}>
      <div className="relative flex h-[21px] items-center justify-center overflow-hidden border border-hex-black bg-[#1e282d]">
        <motion.span
          aria-hidden
          initial={{ scaleX: 0 }}
          animate={{ scaleX: share }}
          transition={grow}
          className="absolute inset-y-0 left-0 w-full origin-left bg-[linear-gradient(90deg,rgb(var(--teal-4)),rgb(var(--teal-3))_58.33%,rgb(var(--cool-pale)))]"
        />
        <span className="relative mt-[2px] font-body text-[12px] font-[550] leading-[16px] tracking-[0.05em] text-gold-1">
          {current} / {next}
        </span>
      </div>
    </div>
  );
}

export const LevelIcon = ({ level, size = 20 }: { level: string; size?: number }) => (
  <img src={art(`icon-token-${level.toLowerCase()}.png`)} alt={levelName(level)} draggable={false} className="shrink-0" style={{ width: size, height: size }} />
);
