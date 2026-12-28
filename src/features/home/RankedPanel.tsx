// The lower right of the LoL tab's Ranked page, as the client has it: the season's rewards with how far
// you are (its mission of the page's campaign) and the page's wide banners, turning by themselves.
// Hexcore's own on top: your two ranks.
//
// Motion: tabs and banners crossfade in one box; the banners stand still under the pointer.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";
import { DURATION, useReduceMotion, useTransition } from "@/components/motion";
import { usePageActive } from "@/components/PageActive";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, rankEmblemUrl } from "@/lib/assets";
import { formatRank, isRanked } from "@/lib/format";
import type { HomeLink } from "@/lib/homeContent";
import type { Mission } from "@/lib/missions";
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";
import { t } from "@/i18n";

const TURN_MS = 6000;
const MISSIONS = "/lol-missions/v1/missions";
const STATS = "/lol-ranked/v1/current-ranked-stats";
interface Queue { queueType: string; tier: string; division: string; leaguePoints: number; wins: number; losses: number; isProvisional?: boolean; provisionalGamesRemaining?: number }

export function RankedPanel({ series, banners, actionOf }: { series: string | null; banners: HomeLink[]; actionOf: (b: HomeLink) => (() => void) | null }) {
  const { data: missions } = useLcuQuery<Mission[]>(series ? MISSIONS : null, { keep: true, refetchOn: [MISSIONS] });
  const { data: stats } = useLcuQuery<{ queueMap?: Record<string, Queue> }>(STATS, { retry: false, keep: true, refetchOn: ["/lol-ranked/v1/"] });
  const mine = (missions ?? []).filter((m) => (m as Mission & { seriesName?: string }).seriesName === series && m.rewards.length > 0);
  const tabs = [...(mine.length ? [{ id: "rewards", label: t("Rewards") }] : []), ...(banners.length ? [{ id: "news", label: t("What's new") }] : [])];
  const [picked, setPicked] = useState("rewards");
  const tab = tabs.find((x) => x.id === picked) ?? tabs[0];
  const fade = useTransition(DURATION.size);
  const queues = [["RANKED_SOLO_5x5", t("Solo/Duo")], ["RANKED_FLEX_SR", t("Flex")]] as const;
  return (
    <div className="w-[476px]">
      <div className="mb-[14px] flex gap-[8px]">
        {queues.map(([id, name]) => {
          const q = stats?.queueMap?.[id];
          return (
            <button key={id} type="button" onClick={() => {
                // The ladder opens on this queue, whichever was looked at last.
                setSessionValue("profile.ranked.queue", id);
                useNav.getState().go("profile-ranked");
              }} title={[q && q.wins + q.losses > 0 ? t("{w}W {l}L", { w: q.wins, l: q.losses }) : "", t("Open the ladder")].filter(Boolean).join(" · ")} className="flex h-[64px] min-w-0 flex-1 items-center gap-[10px] border border-gold-5 bg-hex-black/75 pl-[8px] pr-[12px] text-left transition-colors duration-150 hover:border-gold-2">
              <span className="relative h-[48px] w-[56px] shrink-0 overflow-hidden">
                {/* The crest is the middle quarter of its picture. */}
                {!isRanked(q?.tier) ? <span className="absolute left-1/2 top-1/2 h-[16px] w-[16px] -translate-x-1/2 -translate-y-1/2 rotate-45 border border-grey-3" /> : <img src={rankEmblemUrl(q!.tier)} alt="" className="absolute left-1/2 top-1/2 w-[210px] max-w-none -translate-x-1/2 -translate-y-1/2" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] text-grey-1">{name}</span>
                <span className="block truncate text-[14px] font-bold text-gold-1">{isRanked(q?.tier) ? `${formatRank(q!.tier, q!.division)} · ${q!.leaguePoints} LP` : t("Unranked")}</span>
              </span>
            </button>
          );
        })}
      </div>
      {tabs.length > 1 && (
        <div className="mb-[10px] flex gap-[24px]">
          {tabs.map((x) => (
            <button key={x.id} type="button" onClick={() => setPicked(x.id)} className={`relative pb-[3px] font-display text-[13px] font-bold tracking-[0.05em] transition-colors duration-150 [text-shadow:0_0_8px_#000] ${x === tab ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}>
              {x.label}
              <span className={`absolute inset-x-0 bottom-0 h-px bg-gold-soft transition-opacity duration-200 ${x === tab ? "opacity-100" : "opacity-0"}`} />
            </button>
          ))}
        </div>
      )}
      <div className="relative mb-[4px] h-[104px]">
        <AnimatePresence initial={false}>
          {tab && (
            <motion.div key={tab.id} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
              {tab.id === "rewards" ? <Rewards missions={mine} /> : <Banners banners={banners} actionOf={actionOf} />}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Rewards({ missions }: { missions: Mission[] }) {
  return (
    <div className="flex h-[88px] gap-[8px]">
      {missions.slice(0, 2).map((m) => {
        const p = m.objectives[0]?.progress;
        const total = Math.max(1, p?.totalCount ?? 1);
        const at = Math.min(total, p?.currentProgress ?? 0);
        const done = m.status === "COMPLETED" || at >= total;
        return (
          <div key={m.id} className="flex min-w-0 flex-1 items-center gap-[12px] border border-gold-5 bg-hex-black/75 px-[12px]" title={m.description}>
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[14px] font-bold text-gold-1">{m.title}</div>
              <div className="truncate text-[12px] leading-[16px] text-grey-1">{m.objectives[0]?.description}</div>
              <div className="mt-[6px] h-[4px] bg-grey-4"><div className={`h-full transition-[width] duration-500 ${done ? "bg-teal-2" : "bg-gold-2"}`} style={{ width: `${(at / total) * 100}%` }} /></div>
              <div className="mt-[5px] flex items-center gap-[4px] text-[12px] tabular-nums text-grey-1">{done && <Check size={13} className="text-teal-2" />}{done ? (m.rewards.every((r) => r.rewardFulfilled) ? t("Earned") : t("Earned, given out after the season")) : `${at} / ${total}`}</div>
            </div>
            {m.rewards.slice(0, 3).map((r, i) => (
              <span key={i} title={r.description} className={`h-[52px] w-[52px] shrink-0 ${done ? "" : "opacity-70"}`}>
                <GameImage src={lcuAssetUrl(r.iconUrl)} alt={r.description} className="own-art h-full w-full object-contain" />
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function Banners({ banners, actionOf }: { banners: HomeLink[]; actionOf: (b: HomeLink) => (() => void) | null }) {
  const [at, setAt] = useState(0);
  const [still, setStill] = useState(false);
  const reduce = useReduceMotion();
  const active = usePageActive();
  const fade = useTransition(DURATION.size);
  const count = banners.length;
  useEffect(() => {
    if (still || reduce || !active || count < 2) return;
    const id = window.setTimeout(() => setAt((i) => (i + 1) % count), TURN_MS);
    return () => window.clearTimeout(id);
  }, [at, still, reduce, active, count]);
  const b = banners[at % count]!;
  const run = actionOf(b);
  return (
    <div onMouseEnter={() => setStill(true)} onMouseLeave={() => setStill(false)}>
      <button type="button" disabled={!run} onClick={() => run?.()} className="group relative block h-[84px] w-full overflow-hidden border border-gold-4 bg-hex-black text-left transition-colors duration-150 enabled:hover:border-gold-2">
        <AnimatePresence initial={false}>
          <motion.span key={at} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
            <GameImage src={b.media!.url!} alt="" eager className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-gradient-to-r from-hex-black/85 via-hex-black/30 to-transparent" />
            <span className="absolute inset-y-0 left-[16px] flex max-w-[260px] items-center text-[14px] font-bold leading-[18px] text-gold-1 [text-shadow:0_0_8px_#000]">{b.title}</span>
          </motion.span>
        </AnimatePresence>
      </button>
      {count > 1 && (
        <div className="mt-[7px] flex justify-center gap-[8px]">
          {banners.map((x, i) => (
            <button key={x.title} type="button" aria-label={x.title} aria-current={i === at} onClick={() => setAt(i)} className="flex h-[12px] w-[12px] items-center justify-center">
              <span className={`h-[7px] w-[7px] rotate-45 border border-gold-3 transition-colors duration-200 ${i === at ? "bg-gold-3" : "bg-transparent hover:bg-gold-3/40"}`} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
