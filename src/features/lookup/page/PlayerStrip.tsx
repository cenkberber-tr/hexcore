// The top of Profile Analysis: a panel with who the player is, what can be opened for them and how they
// have been playing, and both ranks in panels of their own beside it. Your own server's players and everyone else's use the same one.
import type { ReactNode } from "react";
import { SummonerIcon } from "@/components/league";
import { GameImage } from "@/components/ui";
import { ProfileLinks } from "@/components/ProfileLinks";
import { skinSplashUrl } from "@/lib/assets";
import type { LpHistoryPoint } from "@/lib/externalProfile";
import type { QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { t } from "@/i18n";
import { RankedQueueCard } from "../widgets/RankedQueueCard";
import { bestTier } from "./lookupData";
import { CopyNameButton } from "./CopyNameButton";
import { PlayerSnapshot } from "./PlayerSnapshot";

export function PlayerStrip({
  gameName,
  tagLine,
  icon,
  level,
  region,
  platformId,
  splashSkinId,
  beside,
  chips,
  tools,
  solo,
  flex,
  soloPeak,
  flexPeak,
  recent,
  season,
  queueFilter,
  onQueueFilter,
}: {
  gameName: string;
  tagLine: string;
  icon: number;
  level?: number;
  region?: string;
  platformId?: string;
  /** The art behind the strip; 0: none yet. */
  splashSkinId: number;
  /** Small buttons beside the name. */
  beside: ReactNode;
  chips?: ReactNode;
  tools: ReactNode;
  solo?: RankedQueue;
  flex?: RankedQueue;
  soloPeak?: LpHistoryPoint;
  flexPeak?: LpHistoryPoint;
  /** The latest games, and all there are of the season. */
  recent: MatchGame[];
  season: MatchGame[];
  queueFilter: QueueFilterId;
  onQueueFilter: (q: QueueFilterId) => void;
}) {
  const rank = (q: "solo" | "flex") => ({ selected: queueFilter === q, onClick: () => onQueueFilter(queueFilter === q ? "all" : q) });
  return (
    <div className="grid h-[232px] grid-cols-[minmax(0,1fr)_320px] gap-[14px]">
      <div className="relative flex min-w-0 flex-col overflow-hidden border border-gold-5 bg-hex-panel/80">
        {splashSkinId > 0 && (
          <>
            <GameImage src={skinSplashUrl(splashSkinId)} alt="" className="absolute inset-0 h-full w-full object-cover object-[center_25%]" />
            <div className="absolute inset-0 bg-gradient-to-r from-hex-black via-hex-black/75 to-hex-black/30" />
          </>
        )}
        <div className="relative flex min-h-0 flex-1 items-center pl-3 pr-5">
          {/* The size of the ranked wings, so the icon doesn't move when the rank comes in. */}
          <div className="flex h-[124px] w-[188px] shrink-0 items-center justify-center">
            <SummonerIcon id={icon} size={76} level={level} tier={bestTier(solo?.tier, flex?.tier)} />
          </div>
          <div className="min-w-0 flex-1 pl-3">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-[24px] font-bold leading-[30px] text-gold-1" title={`${gameName}#${tagLine}`}>
                {gameName}
              </h2>
              <span className="shrink-0 text-[14px] text-grey-muted">#{tagLine}</span>
              <CopyNameButton riotId={`${gameName}#${tagLine}`} />
              {beside}
            </div>
            <div className="mt-[6px] flex h-[24px] items-center gap-2 overflow-hidden">
              {region && <span className="lol-chip">{region}</span>}
              {chips}
              <ProfileLinks compact region={region} platformId={platformId} gameName={gameName} tagLine={tagLine} only={["log"]} />
            </div>
            <div className="mt-[12px] flex gap-2">{tools}</div>
          </div>
        </div>
        <PlayerSnapshot recent={recent} season={season} />
      </div>
      <div className="grid min-w-0 grid-rows-2 gap-[14px]">
        <RankedQueueCard title={t("Solo / Duo")} region={platformId} soloQueue queue={solo} peak={soloPeak} {...rank("solo")} />
        <RankedQueueCard title={t("Flex 5v5")} queue={flex} peak={flexPeak} {...rank("flex")} />
      </div>
    </div>
  );
}
