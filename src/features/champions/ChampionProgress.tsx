// The champion's card › Progression, the client's two pages in one: this season's mastery (level, points,
// marks and the milestone with the grades it asks for) and the champion's Eternals, series by
// series, each with its progress to the next milestone and the personal best.
import { useMemo, useState } from "react";
import { Lock, Star } from "lucide-react";
import { Pop } from "@/components/motion";
import { GameImage, Spinner } from "@/components/ui";
import type { EternalsSummary, Mastery } from "@/features/collection/ChampionsTab";
import { GradeBoxes, MasteryRing, milestoneText } from "@/features/collection/InfoCards";
import { openPurchase } from "@/features/collection/PurchaseHost";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { gradeBoxes } from "@/lib/championGroups";
import { errorMessage, formatNumber } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { localeTag, t } from "@/i18n";

const MASTERY_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/item-element";
/** Milestones of a series that light up its mastery emote, and of an Eternal that open its personal best. */
const SERIES_GOAL = 15;
const BEST_AT = 5;

interface Eternal {
  statstoneId: string;
  name: string;
  description: string;
  imageUrl: string;
  /** Progress to the next milestone, 0 to 1. */
  completionValue: number;
  formattedValue: string;
  formattedMilestoneLevel: string;
  formattedPersonalBest: string;
  nextMilestone: string;
  isComplete: boolean;
  isEpic: boolean;
  isFeatured: boolean;
}
interface Series {
  itemId: number;
  name: string;
  milestonesPassed: number;
  stonesOwned: number;
  statstones: Eternal[];
}

export function ChampionProgress({ championId, name }: { championId: number; name: string }) {
  const masteryQ = useLcuQuery<Mastery[]>("/lol-champion-mastery/v1/local-player/champion-mastery", { refetchOn: ["/lol-champion-mastery/v1/local-player"] });
  const path = `/lol-statstones/v2/player-statstones-self/${championId}`;
  const seriesQ = useLcuQuery<Series[]>(path, { retry: false, refetchOn: [path, "/lol-inventory/v2/inventory/STATSTONE"] });
  const totals = useLcuQuery<EternalsSummary[]>("/lol-statstones/v2/player-summary-self");
  const mastery = masteryQ.data?.find((m) => m.championId === championId);
  const grades = useMemo(() => {
    const next = mastery?.nextSeasonMilestone ?? masteryQ.data?.find((m) => !m.championSeasonMilestone)?.nextSeasonMilestone;
    return gradeBoxes(mastery?.milestoneGrades ?? [], next?.requireGradeCounts ?? { "A-": 1 });
  }, [mastery, masteryQ.data]);
  // The client's three places for Eternals shown in the game.
  const slotsPath = `/lol-statstones/v1/featured-champion-statstones/${championId}`;
  const slotsQ = useLcuQuery<Eternal[]>(slotsPath, { retry: false, refetchOn: [slotsPath] });
  const slots = Array.isArray(slotsQ.data) ? slotsQ.data : [];
  /** The Eternal whose place is being picked. */
  const [picking, setPicking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!masteryQ.data && !masteryQ.error)
    return (
      <div className="flex h-40 items-center justify-center">
        <Spinner />
      </div>
    );
  if (!masteryQ.data) return <p className="text-[13px] text-grey-2">{t("Open the client to see your progress on this champion.")}</p>;

  const since = mastery?.championPointsSinceLastLevel ?? 0;
  const goal = mastery ? since + mastery.championPointsUntilNextLevel : 1800;
  const level = mastery?.championLevel ?? 0;
  const head = "font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-1";
  const feature = (e: Eternal, index: number) => {
    setBusy(true);
    setPicking(null);
    lcu
      .post(`${slotsPath}/${e.statstoneId}`, { index, existingFeatured: slots })
      .then(() => Promise.all([seriesQ.refetch(), slotsQ.refetch()]))
      .catch((err) => notify.error(t("Could not feature the Eternal"), errorMessage(err)))
      .finally(() => setBusy(false));
  };
  const passed = totals.data?.find?.((e) => e.championId === championId)?.milestonesPassed ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h3 className={head}>{t("Mastery")}</h3>
        <div className="mt-3 flex items-center gap-5 border border-hex-line bg-hex-black/60 p-4">
          <img src={`${MASTERY_ART}/crest-and-banner-mastery-${Math.min(10, level)}.png`} alt="" className="h-[84px] w-[88px] shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <div className="font-display text-[18px] font-bold tracking-[0.05em] text-gold-1">{level ? t("Level {n} Mastery", { n: level }) : t("No mastery yet")}</div>
            <div className="mt-1 text-[12px] text-grey-1">
              {mastery ? t("{n} mastery points in total", { n: formatNumber(mastery.championPoints) }) : t("Play a game with this champion to unlock mastery.")}
              {!!mastery?.lastPlayTime && ` · ${t("Last played: {when}", { when: new Date(mastery.lastPlayTime).toLocaleDateString(localeTag(), { day: "numeric", month: "long", year: "numeric" }) })}`}
            </div>
            <Bar part={goal > 0 ? since / goal : 1} className="mt-3" />
            <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-grey-2">
              <span>{goal > 0 ? t("{current} / {next} pts", { current: formatNumber(since), next: formatNumber(goal) }) : t("{n} pts", { n: formatNumber(since) })}</span>
              {!!mastery?.markRequiredForNextLevel && <span>{t("{n} / {goal} Marks of Mastery", { n: mastery.tokensEarned ?? 0, goal: mastery.markRequiredForNextLevel })}</span>}
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-5 border border-hex-line bg-hex-black/60 p-4">
          <span className="flex w-[88px] shrink-0 justify-center">
            <MasteryRing size={56} percent={grades.length ? (grades.filter((g) => g.done).length / grades.length) * 100 : 0}>
              <b className="font-display text-[18px] text-gold-1">{mastery?.championSeasonMilestone ?? 0}</b>
            </MasteryRing>
          </span>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[14px] font-bold tracking-[0.075em] text-gold-2">{milestoneText(mastery?.championSeasonMilestone ?? 0)}</div>
            <div className="mt-1 text-[12px] text-grey-1">
              {t("Season's highest grade: {grade}", { grade: mastery?.highestGrade || t("N/A") })}
              {!!mastery?.nextSeasonMilestone?.rewardMarks && ` · ${t("Next milestone gives {n} Marks of Mastery", { n: mastery.nextSeasonMilestone.rewardMarks })}`}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="mb-1.5 text-[11px] text-grey-2">{t("Grades for the next milestone")}</div>
            <div className="flex justify-end">
              <GradeBoxes grades={grades} size={30} />
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="flex items-baseline justify-between">
          <h3 className={head}>{t("Eternals")}</h3>
          <span className="text-[12px] text-grey-1">{t("Milestones passed: {n}", { n: passed })}</span>
        </div>
        {seriesQ.error && <p className="mt-3 text-[12px] text-grey-2">{t("This champion's Eternals couldn't be loaded.")}</p>}
        {!seriesQ.data && !seriesQ.error && (
          <div className="flex h-24 items-center justify-center">
            <Spinner />
          </div>
        )}
        {seriesQ.data?.length === 0 && <p className="mt-3 text-[12px] text-grey-2">{t("This champion has no Eternals yet.")}</p>}
        {seriesQ.data?.map((s) => (
          <div key={s.itemId} className="mt-3 border border-hex-line bg-hex-black/60">
            <div className="flex h-[44px] items-center justify-between border-b border-hex-line px-4">
              <span className="font-display text-[13px] font-bold tracking-[0.05em] text-gold-1">{s.name}</span>
              {s.stonesOwned > 0 ? (
                <span className={`text-[12px] tabular-nums ${s.milestonesPassed >= SERIES_GOAL ? "text-gold-2" : "text-grey-1"}`} title={t("At {n} milestones the mastery emote gets its fiery upgrade.", { n: SERIES_GOAL })}>
                  {s.milestonesPassed} / {SERIES_GOAL}
                </span>
              ) : (
                <button
                  type="button"
                  className="lol-btn h-[26px] px-3 text-[11px]"
                  onClick={() => openPurchase({ category: "STATSTONE", itemId: s.itemId, name: `${name} - ${s.name}`, art: { src: skinSplashUrl(championId * 1000), cover: true } })}
                >
                  {t("Unlock")}
                </button>
              )}
            </div>
            {s.statstones.map((e) => {
              const has = s.stonesOwned > 0;
              const milestone = Number(e.formattedMilestoneLevel) || 0;
              return (
                <div key={e.statstoneId} className="flex items-center gap-3 px-4 py-2.5 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-hex-line/60">
                  <GameImage src={lcuAssetUrl(e.imageUrl)} alt="" className={`h-[44px] w-[44px] shrink-0 object-contain ${has ? "" : "opacity-50 grayscale"}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] text-gold-1">
                      <span className="truncate">{e.name}</span>
                      <span className="shrink-0 text-[10px] text-grey-2">{e.isEpic ? t("Unique Eternal") : t("Common Eternal")}</span>
                    </div>
                    <div className="text-[11.5px] leading-[15px] text-grey-2">{e.description}</div>
                    {has && (
                      <>
                        <Bar part={e.isComplete ? 1 : e.completionValue > 1 ? e.completionValue / 100 : e.completionValue} className="mt-1.5" />
                        <div className="mt-1 flex justify-between text-[11px] tabular-nums text-grey-2">
                          <span>{e.formattedValue || "0"}</span>
                          {!e.isComplete && e.nextMilestone && <span>{t("Next milestone: {n}", { n: e.nextMilestone })}</span>}
                        </div>
                      </>
                    )}
                  </div>
                  {has && (
                    <div className="w-[104px] shrink-0 text-right text-[11px] text-grey-2">
                      <div>{t("Personal best")}</div>
                      {milestone >= BEST_AT || e.formattedPersonalBest ? (
                        <div className="font-display text-[15px] text-gold-1">{e.formattedPersonalBest || "0"}</div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <Lock size={10} /> {t("Milestone {n}", { n: BEST_AT })}
                        </div>
                      )}
                    </div>
                  )}
                  {has && (
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPicking(picking === e.statstoneId ? null : e.statstoneId)}
                        aria-pressed={e.isFeatured}
                        aria-label={e.isFeatured ? t("Featured") : t("Feature this Eternal")}
                        title={e.isFeatured ? t("Featured") : t("Feature this Eternal")}
                        className={`p-1 transition-colors ${e.isFeatured ? "text-gold-2" : "text-grey-2 hover:text-gold-1"}`}
                      >
                        <Star size={15} fill={e.isFeatured ? "currentColor" : "none"} />
                      </button>
                      <Pop show={picking === e.statstoneId} className="absolute right-0 top-[28px] z-10 w-[200px] border border-gold-4 bg-hex-black shadow-[0_6px_18px_rgba(0,0,0,0.7)]">
                        <div className="border-b border-hex-line px-3 py-1.5 text-[11px] text-grey-2">{t("Select a slot")}</div>
                        {[0, 1, 2].map((n) => (
                          <button key={n} type="button" onClick={() => feature(e, n)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-grey-1 transition-colors hover:bg-hex-raised hover:text-gold-1">
                            <span className="text-gold-2">{n + 1}</span>
                            <span className="truncate">{slots[n]?.name || t("Empty")}</span>
                          </button>
                        ))}
                      </Pop>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </section>
    </div>
  );
}

function Bar({ part, className = "" }: { part: number; className?: string }) {
  return (
    <div className={`h-[5px] w-full overflow-hidden bg-grey-4 ${className}`}>
      <div className="h-full bg-gradient-to-r from-teal-4 to-teal-2 transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, part * 100))}%` }} />
    </div>
  );
}
