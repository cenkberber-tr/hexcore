// The client's rank popup on Profile › Overview: hovering the rank opens a
// panel above it with every League ranked queue (emblem, queue, rank, wins and
// LP; "[P]" and the games played while the placement games are still running, a warning when the
// demotion shield is about to end) and, in a column of its own, last season's rank. Ours besides:
// the win rate, and the days until LP decay. TFT queues are left out (Hexcore is LoL only).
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
  losses: number;
  provisionalGameThreshold?: number;
  provisionalGamesRemaining?: number;
  /** `demotionWarning`: 1 the shield is ending, 2 it is about to. */
  warnings?: { demotionWarning?: number; daysUntilDecay?: number } | null;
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

/** What is worth knowing about a queue, under its numbers. */
function notes(e: Queue | undefined, mine: boolean): { text: string; color: string }[] {
  if (!e) return [];
  const left = e.provisionalGamesRemaining ?? 0;
  const all = e.provisionalGameThreshold ?? 0;
  const decay = e.warnings?.daysUntilDecay;
  const shield = e.warnings?.demotionWarning ?? 0;
  const games = e.wins + e.losses;
  return [
    ...(e.isProvisional && all > 0 && left < all ? [{ text: t("{n} of {all} games", { n: all - left, all }), color: "#a09b8c" }] : []),
    // Other players' losses come as 0.
    ...(isRanked(e.tier) && games > 0 && (mine || e.losses > 0) ? [{ text: t("{n}% win rate", { n: Math.round((100 * e.wins) / games) }), color: "#a09b8c" }] : []),
    ...(shield > 0 ? [{ text: t("Demotion shield expiring"), color: shield > 1 ? "#ff2345" : "rgb(var(--gold-3))" }] : []),
    ...(mine && isRanked(e.tier) && decay !== undefined && decay >= 0 ? [{ text: decay === 0 ? t("LP decays at the next update") : t("LP decays in {n} days", { n: decay }), color: decay <= 3 ? "#ff2345" : "rgb(var(--gold-3))" }] : []),
  ];
}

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
            <div key={id} className="flex h-[232px] w-[180px] flex-col items-center pt-[4px] text-center">
              <Emblem tier={tier} />
              <span className="client-caps font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-[#a09b8c]">{t(label)}</span>
              <span className="client-caps font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-gold-1">{e?.isProvisional && isRanked(tier) ? t("[P] {rank}", { rank }) : rank}</span>
              {isRanked(tier) && (
                <span className="font-body text-[12px] leading-4 tracking-[0.1em] text-[#a09b8c]">
                  {t("{n} Wins", { n: e!.wins })}<span className="ml-[4px] border-l border-[#a09b8c] pl-[4px]">{e!.leaguePoints} LP</span>
                </span>
              )}
              {notes(e, puuid === null).map((n) => (
                <span key={n.text} className="mt-[3px] flex items-center gap-[5px] font-body text-[12px] leading-4 tracking-[0.025em]" style={{ color: n.color }}>
                  {n.text}
                </span>
              ))}
            </div>
          );
        })}
      </div>
      <span aria-hidden className="my-[5px] w-[2px] self-stretch bg-[linear-gradient(transparent,rgba(255,255,255,0.2)_50%,transparent)] opacity-50" />
      {/* Last season, in its own column as in the client. */}
      <div className="flex w-[227px] flex-col items-center pt-[16px] text-center">
        <Emblem tier={prev} />
        <span className="client-caps font-display text-[12px] font-bold leading-4 tracking-[0.075em] text-[#a09b8c]">{t("Previous season's rank")}</span>
        <span className="client-caps font-display text-[14px] font-bold leading-[24px] tracking-[0.075em] text-gold-1">{isRanked(prev) ? tierName(prev) : t("Unranked")}</span>
      </div>
    </HoverPopup>
  );
}
