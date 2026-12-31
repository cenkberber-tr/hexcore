// The client's "What is Ranked?" window (its ranked-reference-modal, 916×646), opened from the "?"
// over the rank on Profile › Overview: how ranks work, and a card for every tier with its season
// rewards. Your own tier is marked, and the row opens on it.
//
// Motion: the arrows slide the cards a page at a time; a card's text rises on hover to make room
// for the rewards that don't fit.
import { ArtBack } from "@/components/ArtBack";
import { useState } from "react";
import { motion } from "framer-motion";
import { Modal } from "@/components/Modal";
import { DURATION, useTransition } from "@/components/motion";
import { XButton } from "@/components/XButton";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { rankEmblemUrl } from "@/lib/assets";
import { tierName } from "@/lib/format";
import { divisionMarks, isApex, RANK_TIERS, tierRewards, yearRewards, type RankTier } from "@/lib/rankedRewards";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images";
const WIDTH = 916;
/** A card with its margins, and the space beside the outer ones. */
const STEP = 236;
const EDGE = 10;
const PER_PAGE = 3;

const GLOW: Record<RankTier, string> = {
  IRON: "#011725,#454445",
  BRONZE: "#011725,#51413d",
  SILVER: "#1c252c,#3b5766",
  GOLD: "#011725,#6c5737",
  PLATINUM: "#011725,#165b6d",
  EMERALD: "#011725,#0e7436",
  DIAMOND: "#011725,#453f8b",
  MASTER: "#011725,#632a7d",
  GRANDMASTER: "#011725,#522d2b",
  CHALLENGER: "#011725,#2b5e7a",
};

interface Queue {
  queueType: string;
  tier: string;
  division: string;
  leaguePoints: number;
  isProvisional: boolean;
}
interface Stats {
  highestRankedEntry?: Queue | null;
  queueMap?: Record<string, Queue>;
}
interface Season {
  seasonStart: number;
  metadata?: { currentSplit?: number };
}

/** The emblem art is 1280×720 with a 308px crest in the middle: drawn so the crest is `size`. */
function Emblem({ tier, size }: { tier: string; size: number }) {
  const w = (1280 * size) / 308;
  return <img src={rankEmblemUrl(tier)} alt="" draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2" style={{ width: w, height: (w * 9) / 16 }} />;
}

function Card({ tier, mine }: { tier: RankTier; mine?: Queue | null }) {
  const rewards = tierRewards(tier);
  const year = yearRewards();
  const more = rewards.length - 3 + year.length;
  const current = mine?.tier === tier;
  const marks = divisionMarks(tier, mine?.tier, mine?.division);
  const caps = "font-display font-bold uppercase text-gold-1";
  return (
    <div className="group/card relative mx-[10px] h-[303px] w-[216px] shrink-0">
      <div className="absolute inset-0 overflow-hidden border border-grey-3 transition-colors duration-200 group-hover/card:border-gold-soft">
        <div className="absolute inset-0 transition-[filter] duration-300 [mask-image:linear-gradient(#000,rgba(0,0,0,.5))] group-hover/card:blur-[3px]" style={{ backgroundImage: `linear-gradient(1turn,${GLOW[tier]})` }}>
          <span className="absolute left-1/2 top-[-30px] h-[250px] w-[250px] -translate-x-1/2 opacity-50">
            <Emblem tier={tier} size={190} />
          </span>
        </div>
        <div className="absolute inset-x-0 top-[100px] transition-transform duration-[600ms] ease-out group-hover/card:-translate-y-[78px]">
          <div className={`${caps} text-center text-[24px] leading-[28px] tracking-[0.05em]`}>{tierName(tier)}</div>
          <div className="flex h-[22px] items-center justify-center gap-[4px]">
            {marks.map((m, i) => (
              <img key={i} src={`${ART}/division_icon_${m}.png`} alt="" draggable={false} className="h-[12px] w-[12px]" />
            ))}
            {isApex(tier) && current && <span className="font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-3">{mine!.leaguePoints} LP</span>}
          </div>
          <div className="mt-[22px] px-[13px] text-[12px] leading-[16px] tracking-[0.025em] text-grey-1">
            <div className={`${caps} mb-[2px] text-[12px] tracking-[0.05em]`}>{t("Season rewards")}</div>
            {rewards.slice(0, 3).map((r, i) => (
              <Line key={i} {...r} />
            ))}
            <div className="relative">
              <div className="absolute inset-x-0 top-0 text-teal-3 transition-opacity duration-300 group-hover/card:opacity-0">{t("and {n} more", { n: more })}</div>
              <div className="opacity-0 transition-opacity duration-500 group-hover/card:opacity-100">
                {rewards.slice(3).map((r, i) => (
                  <Line key={i} {...r} />
                ))}
                <div className={`${caps} mb-[2px] mt-[8px] text-[12px] tracking-[0.05em]`}>{t("End of year rewards")}</div>
                {year.map((x) => (
                  <div key={x}>{x}</div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {current && (
        <div className="pointer-events-none absolute bottom-[-1px] left-[-1px] isolate h-[328px] w-[218px] text-center">
          <ArtBack src={`${ART}/current_rank_overlay.png`} className="bg-[length:100%_100%]" />
          <span className="font-display text-[12px] font-bold uppercase leading-[25px] tracking-[0.08em] text-grey-4">{t("Current rank")}</span>
        </div>
      )}
    </div>
  );
}

function Line({ strong, text }: { strong?: string; text: string }) {
  return (
    <div className="truncate group-hover/card:whitespace-normal">
      {strong && <span className="font-bold text-gold-1">{strong} </span>}
      {text}
    </div>
  );
}

function Arrow({ side, shown, onClick }: { side: "left" | "right"; shown: boolean; onClick: () => void }) {
  return (
    <div
      className={`absolute top-[277px] h-[330px] w-[100px] bg-[length:100%_100%] bg-no-repeat transition-opacity duration-300 ${side === "left" ? "left-0" : "right-0"} ${shown ? "" : "pointer-events-none opacity-0"}`}
      style={{ backgroundImage: `url(${ART}/gradient_${side}.png)` }}
    >
      <button
        type="button"
        disabled={!shown}
        data-sound="slide"
        aria-label={side === "left" ? t("Previous") : t("Next")}
        onClick={onClick}
        className={`group/arrow absolute top-[117px] h-[96px] w-[96px] ${side === "left" ? "left-[-8px]" : "right-[-8px] -scale-x-100"}`}
      >
        <span className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${ART}/left_arrow.png)` }} />
        <span className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity group-hover/arrow:opacity-100" style={{ backgroundImage: `url(${ART}/left_arrow_hover.png)` }} />
      </button>
    </div>
  );
}

export function RankedInfoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("What is Ranked?")} className="h-[656px] w-[918px]">
      <Body onClose={onClose} />
    </Modal>
  );
}

function Body({ onClose }: { onClose: () => void }) {
  const { data: stats } = useLcuQuery<Stats>("/lol-ranked/v1/current-ranked-stats", { retry: false });
  const { data: season } = useLcuQuery<Season>("/lol-seasons/v1/season/product/LOL", { retry: false });
  const mine = stats?.highestRankedEntry;
  const at = RANK_TIERS.indexOf(mine?.tier as RankTier);
  const [turned, setTurned] = useState<number | null>(null);
  const page = turned ?? Math.floor(Math.max(0, at) / PER_PAGE);
  const last = Math.ceil(RANK_TIERS.length / PER_PAGE) - 1;
  const total = RANK_TIERS.length * STEP + 2 * EDGE;
  const x = Math.max(0, Math.min(total - WIDTH, EDGE + page * PER_PAGE * STEP - (WIDTH - PER_PAGE * STEP) / 2));
  const slide = useTransition(DURATION.size * 1.6);
  const split = season?.metadata?.currentSplit;
  const from = RANK_TIERS[Math.max(0, Math.min(at, RANK_TIERS.length - 2))]!;
  const to = RANK_TIERS[RANK_TIERS.indexOf(from) + 1]!;
  const provisional = !mine || stats?.queueMap?.[mine.queueType]?.isProvisional;
  const caption = "font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.08em] text-grey-1";

  return (
    <div className="relative h-full w-full overflow-hidden bg-hex-black">
      <div aria-hidden className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${ART}/ranked-reference-modal-background-bottom.png),url(${ART}/ranked-reference-modal-background-top.png)` }} />
      <div className="relative flex h-[80px] items-center justify-center">
        <span aria-hidden className="h-[8px] w-[220px] -scale-y-100 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${ART}/ranked-reference-modal-title-wing.png)` }} />
        <h2 className="px-[16px] font-display text-[24px] font-bold uppercase tracking-[0.02em] text-gold-2">
          {season && split ? t("Ranked {year} - Split {n}", { year: new Date(season.seasonStart).getFullYear(), n: split }) : t("Ranked")}
        </h2>
        <span aria-hidden className="h-[8px] w-[220px] rotate-180 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${ART}/ranked-reference-modal-title-wing.png)` }} />
        <span className="absolute right-[12px] top-[12px]">
          <XButton label={t("Close")} size={28} onClick={onClose} />
        </span>
      </div>

      <div className="absolute left-[35px] top-[80px] flex h-[164px] w-[418px] flex-col justify-center">
        <h3 className="pb-[6px] font-display text-[18px] font-bold uppercase leading-[24px] tracking-[0.02em] text-gold-1">{t("What is Ranked?")}</h3>
        <p className="w-[398px] text-[13px] leading-[20px] tracking-[0.025em] text-grey-1">
          {t("Winning ranked games earns you LP, which takes you up through the divisions of a tier. Pass a tier's top division and you are promoted to the next tier, with better rewards!")}
        </p>
        {stats && provisional && (
          <p className="mt-[6px] flex items-center gap-[6px] text-[12px] leading-[20px] tracking-[0.025em] text-gold-1">
            <img src={`${ART}/warning_icon.svg`} alt="" className="h-[16px] w-[16px]" />
            {t("Finish all 5 placement games to earn rewards.")}
          </p>
        )}
      </div>

      <div className="absolute right-[27px] top-[80px] isolate h-[164px] w-[414px]">
        <ArtBack src={`${ART}/ranked-reference-modal-visual.png`} className="theme-art bg-cover bg-bottom" />
        <span className={`${caption} absolute inset-x-0 top-[30px] text-center`}>{t("Divisions")}</span>
        {[from, to].map((tier, i) => (
          <span key={i} className={`absolute top-[8px] flex h-[150px] w-[187px] flex-col items-center ${i ? "right-0" : "left-0"}`}>
            <span className="relative h-[124px] w-full">
              <Emblem tier={tier} size={84} />
            </span>
            <span className={caption}>{t("Tier")}</span>
          </span>
        ))}
      </div>

      <div className="absolute inset-x-0 top-[262px] h-[333px] overflow-hidden">
        <motion.div initial={false} animate={{ x: -x }} transition={slide} className="absolute bottom-[2px] flex" style={{ left: EDGE }}>
          {RANK_TIERS.map((tier) => (
            <Card key={tier} tier={tier} mine={mine} />
          ))}
        </motion.div>
      </div>
      <Arrow side="left" shown={page > 0} onClick={() => setTurned(page - 1)} />
      <Arrow side="right" shown={page < last} onClick={() => setTurned(page + 1)} />

      <div className="absolute inset-x-0 bottom-[10px] flex justify-center">
        <button
          type="button"
          className="lol-btn min-w-[160px]"
          onClick={() => {
            onClose();
            useNav.getState().go("lobby");
          }}
        >
          {t("Queue up")}
        </button>
      </div>
    </div>
  );
}
