// The client's rank popup on Profile › Overview: hovering the rank opens a
// panel above it with every League ranked queue (emblem, queue, rank, wins and
// LP; "[P]" while the placement games are still running) and, in a column of
// its own, last season's rank. TFT queues are left out (Hexcore is LoL only).
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked, tierName } from "@/lib/format";
import { t, tk } from "@/i18n";
import { HoverPopup } from "./HoverPopup";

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

/** The emblem art is 1280×720 with the crest (308px wide) in the middle: drawn so the crest is 142px. */
function Emblem({ tier }: { tier: string }) {
  return (
    <span className="relative block h-[145px] w-[150px]">
      {isRanked(tier) ? (
        <img src={rankEmblemUrl(tier)} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-[calc(50%+3px)] h-[332px] w-[590px] max-w-none -translate-x-1/2 -translate-y-1/2" />
      ) : (
        <img src={`${PROFILES}/profile_unranked.png`} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 h-[188px] w-[188px] max-w-none -translate-x-1/2 -translate-y-1/2" />
      )}
    </span>
  );
}

export function RankPopup({ puuid }: { puuid: string | null }) {
  const q = useLcuQuery<Stats>(puuid ? `/lol-ranked/v1/ranked-stats/${encodeURIComponent(puuid)}` : "/lol-ranked/v1/current-ranked-stats", { retry: false });
  const map = q.data?.queueMap ?? {};
  const top = q.data?.highestRankedEntry?.queueType;
  const order = [...QUEUES].sort(([a], [b]) => (a === top ? -1 : b === top ? 1 : 0));
  const prev = q.data?.highestPreviousSeasonEndTier ?? "";
  return (
    <HoverPopup left={-134} pointer={206}>
      <div className="flex py-[12px]">
        {order.map(([id, label]) => {
          const e = map[id];
          const tier = e?.tier ?? "";
          const rank = formatRank(tier, e?.division ?? "NA");
          return (
            <div key={id} className="flex h-[208px] w-[180px] flex-col items-center justify-center text-center">
              <Emblem tier={tier} />
              <span className="client-caps font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-[#a09b8c]">{t(label)}</span>
              <span className="client-caps font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-[#f0e6d2]">{e?.isProvisional && isRanked(tier) ? t("[P] {rank}", { rank }) : rank}</span>
              {isRanked(tier) && (
                <span className="font-body text-[12px] leading-4 tracking-[0.1em] text-[#a09b8c]">
                  {t("{n} Wins", { n: e!.wins })}<span className="ml-[4px] border-l border-[#a09b8c] pl-[4px]">{e!.leaguePoints} LP</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <span aria-hidden className="my-[5px] w-[2px] self-stretch bg-[linear-gradient(transparent,rgba(255,255,255,0.2)_50%,transparent)] opacity-50" />
      {/* Last season, in its own column as in the client. */}
      <div className="flex w-[227px] flex-col items-center justify-center text-center">
        <Emblem tier={prev} />
        <span className="client-caps font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-[#a09b8c]">{t("Previous season's rank")}</span>
        <span className="client-caps font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-[#f0e6d2]">{isRanked(prev) ? tierName(prev) : t("Unranked")}</span>
      </div>
    </HoverPopup>
  );
}
