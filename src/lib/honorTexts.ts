// What the client says about your Honor on Profile › Overview, and the emblem it shows.
import { t } from "@/i18n";

export interface HonorProfile {
  honorLevel: number;
  checkpoint: number;
  /** After a penalty: nothing is earned until Honor is won back. */
  rewardsLocked?: boolean;
}

const HONOR = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/honor/profile";
export const HONOR_LOCK = `${HONOR}/honor_lock.png`;

/** The client counts 0 to 3; at the top level it answers -1. */
const reached = (h: HonorProfile) => Math.max(0, Math.min(3, h.checkpoint));

export function honorEmblem(h: HonorProfile): string {
  const level = Math.max(0, Math.min(5, h.honorLevel));
  if (h.rewardsLocked) return level < 2 ? `${HONOR}/emblem_${level}_locked.png` : level < 5 ? `${HONOR}/emblem_${level}-0.png` : `${HONOR}/emblem_5.png`;
  return level >= 2 && level <= 4 ? `${HONOR}/emblem_${level}-${reached(h)}.png` : `${HONOR}/emblem_${level}.png`;
}

export const honorShowsLock = (h: HonorProfile) => !!h.rewardsLocked || h.honorLevel < 2;

export function honorLines(h: HonorProfile): string[] {
  if (h.rewardsLocked) return [t("Honor is locked, so you can't earn loot or Honor rewards. Play with honor to unlock levels and rewards again.")];
  if (h.honorLevel >= 5) return [t("Congratulations on being among the most honorable players! Keep it up to earn level 5 orbs until the season ends.")];
  const next = h.honorLevel + 1;
  const n = reached(h);
  return [
    n === 3 ? t("You've reached the last checkpoint before level {next}.", { next }) : t("You've reached checkpoint {n} of 3 before level {next}.", { n, next }),
    ...(h.honorLevel === 0 ? [t("Get back to Honor level 2 to earn rewards again. You can do it!")] : h.honorLevel === 1 ? [t("Get back to Honor level 2 to earn better rewards!")] : []),
  ];
}
