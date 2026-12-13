// The client's rank popup on Profile › Overview: hovering the rank opens a
// panel above it with every League ranked queue (emblem, queue, rank, wins and
// LP; "[P]" while the placement games are still running) and, in a column of
// its own, last season's rank. TFT queues are left out (Hexcore is LoL only).
import { motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked, tierName } from "@/lib/format";
import { t, tk } from "@/i18n";

const PROFILES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-profiles/global/default";

interface Queue {
  queueType: string;
  tier: string;
  division: string;
  leaguePoints: number;
  wins: number;
  isProvisional: boolean;
}
interface Stats {
  queueMap?: Record<string, Queue>;
  highestRankedEntry?: { queueType: string } | null;
  highestPreviousSeasonEndTier?: string;
}

/** League's ranked queues, in the client's order (the highest-ranked one moves to the front). */
const QUEUES: [string, string][] = [
  ["RANKED_SOLO_5x5", tk("Solo / Duo")],
  ["RANKED_FLEX_SR", tk("Flex 5v5")],
  ["RANKED_PREMADE_5x5", tk("5v5")],
];

/** The emblem art is 1280×720 with the crest (308px wide) in the middle: drawn so the crest is 136px. */
function Emblem({ tier }: { tier: string }) {
  return (
    <span className="relative block h-[112px] w-full">
      {isRanked(tier) ? (
        <img src={rankEmblemUrl(tier)} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 h-[318px] w-[566px] max-w-none -translate-x-1/2 -translate-y-1/2" />
      ) : (
        <img src={`${PROFILES}/profile_unranked.png`} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-h-[100px] -translate-x-1/2 -translate-y-1/2 object-contain opacity-60" />
      )}
    </span>
  );
}

export function RankPopup({ puuid }: { puuid: string | null }) {
  const q = useLcuQuery<Stats>(puuid ? `/lol-ranked/v1/ranked-stats/${encodeURIComponent(puuid)}` : "/lol-ranked/v1/current-ranked-stats", { retry: false });
  const pop = useTransition(DURATION.fade);
  const map = q.data?.queueMap ?? {};
  const top = q.data?.highestRankedEntry?.queueType;
  const order = [...QUEUES].sort(([a], [b]) => (a === top ? -1 : b === top ? 1 : 0));
  const prev = q.data?.highestPreviousSeasonEndTier ?? "";
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={pop}
      className="pointer-events-none absolute bottom-[calc(100%+10px)] left-[-124px] z-[150] flex border border-[#785a28] bg-[#1e2328] shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
    >
      <div className="flex px-[14px] py-[18px]">
        {order.map(([id, label]) => {
          const e = map[id];
          const tier = e?.tier ?? "";
          const rank = formatRank(tier, e?.division ?? "NA");
          return (
            <div key={id} className="flex w-[176px] flex-col items-center text-center">
              <Emblem tier={tier} />
              <span className="mt-[16px] text-[12px] font-bold text-[#a09b8c]">{t(label)}</span>
              <span className="mt-[2px] text-[14px] font-bold text-[#f0e6d2]">{e?.isProvisional && isRanked(tier) ? t("[P] {rank}", { rank }) : rank}</span>
              {isRanked(tier) && (
                <span className="mt-[2px] text-[12px] text-[#a09b8c]">
                  {t("{n} Wins", { n: e!.wins })} <span className="mx-[3px] text-[#5b5a56]">|</span> {e!.leaguePoints} LP
                </span>
              )}
            </div>
          );
        })}
      </div>
      {/* Last season, in its own column as in the client. */}
      <div className="flex w-[210px] flex-col items-center justify-center border-l border-[#3c3c41] px-[14px] text-center">
        <Emblem tier={prev} />
        <span className="mt-[16px] text-[12px] font-bold text-[#a09b8c]">{t("Previous season's rank")}</span>
        <span className="mt-[2px] text-[14px] font-bold text-[#f0e6d2]">{isRanked(prev) ? tierName(prev) : t("Unranked")}</span>
      </div>
      {/* The pointer down to the rank. */}
      <span aria-hidden className="absolute -bottom-[7px] left-[190px] h-[12px] w-[12px] rotate-45 border-b border-r border-[#785a28] bg-[#1e2328]" />
    </motion.div>
  );
}
