// Champion Select advisor: one ranked list of picks for you against this enemy team, from your own
// matches (Client + OP.GG + U.GG), your mastery, your team's comp and this patch's OP.GG data.
// Each pick has a fit score (0..100) made of five parts, shown as small bars; a row opens to say
// why. The data comes from usePickAdvice, shared with the top picks and the enemy team panel.
import { createContext, useContext, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Award, ChevronDown, Info, Lock, RefreshCw, Swords, ThumbsDown, ThumbsUp } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { Panel, Select, Spinner } from "@/components/ui";
import type { ChampionRecommendation, PerformanceBucket, RecommendModeFilter, ScoreParts } from "@/lib/champRecommend";
import { LANES, type Lane } from "@/lib/laneMeta";
import type { ServiceSource } from "@/lib/seasonMatchLoader";
import { t, tk } from "@/i18n";
import { usePickAdvice, type PickAdvice, type PickAdviceInput } from "./usePickAdvice";

export type { DraftPrepConfig } from "./usePickAdvice";

const LANE_KEY: Record<Lane, string> = {
  top: tk("Top"),
  jungle: tk("Jungle"),
  middle: tk("Mid"),
  bottom: tk("Bot"),
  utility: tk("Support"),
};
export const laneLabel = (l: Lane) => t(LANE_KEY[l]);

function formatMasteryPoints(pts: number): string {
  if (pts >= 1_000_000) return `${(pts / 1_000_000).toFixed(2)}M`;
  if (pts >= 1_000) return `${(pts / 1_000).toFixed(1)}k`;
  return String(pts);
}

function formatSourceLabel(s: ServiceSource): string {
  if (s === "client") return t("Client");
  return s === "opgg" ? "OP.GG" : "U.GG";
}

export function wrColorClass(wr: number, games: number): string {
  if (games === 0) return "text-grey-faint";
  if (wr >= 55) return "text-[#7fe39a]";
  if (wr <= 45) return "text-loss";
  return "text-gold-1";
}

/** Fit score colour: green for a strong pick, gold for a fair one, grey below. */
function fitTone(fit: number): { text: string; border: string; bg: string } {
  if (fit >= 65) return { text: "text-[#7fe39a]", border: "border-[#7fe39a]/50", bg: "bg-[#7fe39a]/10" };
  if (fit >= 52) return { text: "text-gold-1", border: "border-gold-4/70", bg: "bg-gold-6/30" };
  return { text: "text-grey-2", border: "border-hex-line", bg: "bg-hex-black/40" };
}

const PARTS: { key: keyof ScoreParts; labelKey: string; color: string }[] = [
  { key: "personal", labelKey: tk("Your individual performance"), color: "#c8aa6e" },
  { key: "performance", labelKey: tk("Performance"), color: "#e8a849" },
  { key: "matchup", labelKey: tk("Matchup"), color: "#e2524d" },
  { key: "team", labelKey: tk("Team fit"), color: "#39a8e8" },
  { key: "meta", labelKey: tk("Patch"), color: "#4ec990" },
];

/** The fit score in a small box. */
function FitBadge({ fit, size = "md" }: { fit: number; size?: "md" | "lg" }) {
  const tone = fitTone(fit);
  return (
    <span
      title={t("Fit score: how good a pick this is for you here (0–100)")}
      className={`inline-flex shrink-0 items-center justify-center border font-display font-bold tabular-nums ${tone.border} ${tone.bg} ${tone.text} ${
        size === "lg" ? "h-9 w-11 text-[17px]" : "h-7 w-9 text-[13px]"
      }`}
    >
      {fit}
    </span>
  );
}

/** Five tiny bars, one per part of the score; a part without data is a dash. */
function PartBars({ parts }: { parts: ScoreParts }) {
  const tip = PARTS.map((p) => `${t(p.labelKey)}: ${parts[p.key] === null ? "—" : Math.round(parts[p.key]!)}`).join("\n");
  return (
    <span className="flex h-6 items-end gap-[3px]" title={tip}>
      {PARTS.map((p) => {
        const v = parts[p.key];
        return (
          <span key={p.key} className="relative h-full w-[7px] bg-hex-black/70">
            {v === null ? (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-hex-line" />
            ) : (
              <span
                className="absolute inset-x-0 bottom-0 transition-[height] duration-300 ease-out"
                style={{ height: `${Math.max(8, v)}%`, backgroundColor: p.color, opacity: v >= 50 ? 1 : 0.55 }}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}

/** Select (hover) or Lock in, as the draft allows. */
export function PickButton({ advice, championId }: { advice: PickAdvice; championId: number }) {
  if (!advice.canActOnPick(championId)) return null;
  const busy = advice.hoveringId !== null || advice.lockingId !== null;
  if (!advice.isPrep && advice.canLock && advice.activeHoveredId === championId) {
    return (
      <button
        type="button"
        disabled={busy}
        title={t("Lock in")}
        className="lol-btn lol-btn-sm shrink-0"
        onClick={(e) => {
          e.stopPropagation();
          void advice.lockIn(championId);
        }}
      >
        {advice.lockingId === championId ? (
          <Spinner size={11} />
        ) : (
          <>
            <Lock size={11} /> {t("Lock in")}
          </>
        )}
      </button>
    );
  }
  return (
    <button
      type="button"
      disabled={!advice.isPrep && (!advice.canHover || busy)}
      title={advice.isPrep || advice.canHover ? t("Select this champion") : t("Available during planning or your pick turn")}
      className="lol-btn-ghost lol-btn-sm shrink-0"
      onClick={(e) => {
        e.stopPropagation();
        void advice.selectOrHover(championId);
      }}
    >
      {advice.hoveringId === championId ? <Spinner size={11} /> : t("Select")}
    </button>
  );
}

function Record({ b, short = false }: { b: PerformanceBucket; short?: boolean }) {
  if (b.games === 0) return <span className="text-grey-faint">—</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      <strong className={wrColorClass(b.winRate, b.games)}>%{b.winRate}</strong>{" "}
      <span className="text-grey-muted">{t("{w}W {l}L", { w: b.wins, l: b.losses })}</span>
      {!short && <span className="text-grey-faint"> · {b.kda.toFixed(1)} KDA</span>}
    </span>
  );
}

/**
 * The picks worth a look first, as three cards: the best pick overall, the best counter to the
 * enemy team and the best fit for your team (each a different champion where possible).
 */
export function pickHighlights(advice: PickAdvice): { kind: "best" | "counter" | "team"; rec: ChampionRecommendation }[] {
  const a = advice.analysis;
  if (!a) return [];
  const all = [...a.recommendations, ...a.metaRecommendations].filter((r) => advice.canActOnPick(r.championId) || advice.isPrep);
  if (all.length === 0) return [];
  const used = new Set<number>();
  const out: { kind: "best" | "counter" | "team"; rec: ChampionRecommendation }[] = [];
  const take = (kind: "best" | "counter" | "team", score: (r: ChampionRecommendation) => number | null, min: number) => {
    const ranked = all
      .map((r) => ({ r, s: score(r) }))
      .filter((x): x is { r: ChampionRecommendation; s: number } => x.s !== null && x.s >= min)
      .sort((x, y) => y.s - x.s || y.r.fit - x.r.fit);
    const pick = ranked.find((x) => !used.has(x.r.championId)) ?? ranked[0];
    if (!pick) return;
    used.add(pick.r.championId);
    out.push({ kind, rec: pick.r });
  };
  take("best", (r) => r.fit, 0);
  if (advice.enemyIds.length > 0) take("counter", (r) => (r.parts.matchup === null ? null : r.parts.matchup * 0.7 + r.fit * 0.3), 55);
  take("team", (r) => r.parts.team * 0.7 + r.fit * 0.3, 55);
  return out;
}

const HIGHLIGHT_LABEL = { best: tk("Best pick"), counter: tk("Best counter"), team: tk("Best for your team") } as const;

/** The three highlighted picks as cards, for the top of the page while you still have to pick. */
export function TopPicks({ advice, compact = false }: { advice: PickAdvice; compact?: boolean }) {
  const reduceMotion = useReduceMotion();
  const picks = pickHighlights(advice);
  return (
    <Collapse open={picks.length > 0}>
      {/* One card a row in a narrow column, three side by side on a page. */}
      <div className={`grid grid-cols-1 gap-2 ${compact ? "" : "sm:grid-cols-3"}`}>
        <AnimatePresence initial={false} mode="popLayout">
          {picks.map(({ kind, rec }) => (
            <motion.div
              key={`${kind}:${rec.championId}`}
              layout={!reduceMotion}
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.22, ease: EASE }}
              className={`lol-panel flex items-center gap-3 px-3 py-2.5 ${kind === "best" ? "border-gold-4/70" : ""}`}
            >
              <ChampionIcon id={rec.championId} size={40} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-[9.5px] font-semibold uppercase tracking-client text-gold-3">{t(HIGHLIGHT_LABEL[kind])}</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <span className="truncate text-[13.5px] font-semibold text-gold-1">{rec.name}</span>
                  {rec.isMeta && <MetaBadge />}
                </div>
                {rec.reason && <div className="mt-0.5 truncate text-[11px] text-grey-muted">{t(rec.reason.text, rec.reason.vars)}</div>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <FitBadge fit={rec.fit} />
                <PickButton advice={advice} championId={rec.championId} />
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Collapse>
  );
}

function MetaBadge() {
  return (
    <span
      className="shrink-0 border border-teal-4/60 bg-teal-5/30 px-1 py-px text-[9px] font-semibold uppercase tracking-wider text-teal-2"
      title={t("Not in your pool: a strong pick this patch, a counter or a good pair for your team")}
    >
      {t("Meta")}
    </span>
  );
}

/** What your team still needs, and what the enemy team is made of, in one line. */
function DraftSummary({ advice }: { advice: PickAdvice }) {
  const a = advice.analysis;
  if (!a) return null;
  const needs = [a.team.needsAp && t("AP damage"), a.team.needsAd && t("AD damage"), a.team.needsFrontline && t("frontline")].filter(Boolean) as string[];
  const hasAllies = a.team.apCount + a.team.adCount + a.team.frontlineCount > 0;
  const hasEnemies = advice.enemyIds.length > 0;
  if (!hasAllies && !hasEnemies) return null;
  const topEnemyArch = a.enemyTeam.archetypes[0];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-hex-line bg-hex-black/35 px-4 py-2 text-[11.5px]">
      {hasAllies && (
        <span className="text-grey-muted">
          {needs.length > 0 ? (
            <>
              {t("Your team needs:")} <strong className="text-gold-1">{needs.join(", ")}</strong>
            </>
          ) : (
            <span className="text-[#7fe39a]">{t("Your team's damage and frontline are balanced")}</span>
          )}
        </span>
      )}
      {hasEnemies && (
        <span className="text-grey-muted">
          {t("Enemy:")}{" "}
          <span className="tabular-nums text-grey-1">
            {a.enemyTeam.apCount} AP · {a.enemyTeam.adCount} AD · {t("{n} frontline", { n: a.enemyTeam.frontlineCount })}
          </span>
          {topEnemyArch && topEnemyArch.count >= 2 && (
            <span className="text-grey-faint"> · {t("mostly {kind}", { kind: topEnemyArch.label })}</span>
          )}
        </span>
      )}
    </div>
  );
}

/** Columns of the list. The last one fits "Lock in" with the chevron, so the button never covers the stats. */
const ROW_GRID = "grid-cols-[minmax(0,1fr)_44px_52px_116px_138px]";
/**
 * In a narrow column (champion select's tools drawer) rows keep the champion, the fit and the
 * pick button; the parts and your stats move into the row's details, which stack in one column.
 */
const COMPACT_GRID = "grid-cols-[minmax(0,1fr)_40px_144px]";
const Compact = createContext(false);

function RecommendationRow({ advice, rec, expanded, onToggle }: { advice: PickAdvice; rec: ChampionRecommendation; expanded: boolean; onToggle: () => void }) {
  const ov = advice.period === "30d" ? rec.overall.last30 : rec.overall.season;
  const compact = useContext(Compact);
  return (
    <div className={expanded ? "bg-hex-raised/20" : ""}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggle();
          }
        }}
        className={`grid cursor-pointer items-center gap-3 py-1.5 transition-colors hover:bg-hex-raised/25 ${compact ? `px-3 ${COMPACT_GRID}` : `px-4 ${ROW_GRID}`}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ChampionIcon id={rec.championId} size={30} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[13px] font-semibold text-gold-1">{rec.name}</span>
              {rec.masteryLevel > 0 && (
                <span className="shrink-0 text-[10px] text-grey-faint" title={t("Mastery level {n}", { n: rec.masteryLevel })}>
                  M{rec.masteryLevel}
                </span>
              )}
              {rec.isMeta && <MetaBadge />}
            </div>
            {rec.reason && <div className="mt-0.5 truncate text-[11px] text-grey-muted">{t(rec.reason.text, rec.reason.vars)}</div>}
          </div>
        </div>
        <FitBadge fit={rec.fit} />
        {!compact && <PartBars parts={rec.parts} />}
        {/* Two short lines, so nothing is cut in the narrow column. */}
        {!compact && (
          <div className="min-w-0 text-[11.5px] leading-tight">
            <Record b={ov} short />
            {ov.games > 0 && <div className="mt-0.5 text-[10.5px] tabular-nums text-grey-faint">{ov.kda.toFixed(1)} KDA</div>}
          </div>
        )}
        <div className="flex items-center justify-end gap-1">
          <PickButton advice={advice} championId={rec.championId} />
          <ChevronDown size={14} className={`shrink-0 text-grey-faint transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
        </div>
      </div>
      <Collapse open={expanded}>
        <RecommendationDetail advice={advice} rec={rec} />
      </Collapse>
    </div>
  );
}

function RecommendationDetail({ advice, rec }: { advice: PickAdvice; rec: ChampionRecommendation }) {
  const ddName = (id: number) => advice.ddById.get(id)?.name ?? `#${id}`;
  const detailByEnemy = new Map(rec.vsEnemyDetails.map((d) => [d.enemyId, advice.period === "30d" ? d.last30 : d.season]));
  // The row already shows the main reason: the list starts after it.
  const same = (a: { text: string; vars?: Record<string, string | number> }) =>
    !!rec.reason && a.text === rec.reason.text && JSON.stringify(a.vars) === JSON.stringify(rec.reason.vars);
  const pros = rec.pros.filter((p) => !same(p)).slice(0, 4);
  const cons = rec.cons.slice(0, 2);
  const compact = useContext(Compact);
  return (
    <div className={`flex flex-col gap-3 border-t border-hex-line/60 bg-hex-black/40 py-3 text-[11.5px] ${compact ? "px-3" : "px-4"}`}>
      {/* The five parts of the fit score in one line (three and two in a narrow column). */}
      <div className={`grid gap-3 ${compact ? "grid-cols-3" : "grid-cols-5"}`}>
        {PARTS.map((p) => {
          const v = rec.parts[p.key];
          return (
            <div key={p.key} className="min-w-0">
              <div className="flex items-baseline justify-between gap-1 text-[10.5px]">
                <span className="leading-tight text-grey-muted">{t(p.labelKey)}</span>
                <span className="tabular-nums text-grey-1">{v === null ? "—" : Math.round(v)}</span>
              </div>
              <div className="mt-1 h-1 bg-hex-black">
                {v !== null && <div className="h-full transition-[width] duration-300" style={{ width: `${Math.max(3, v)}%`, backgroundColor: p.color }} />}
              </div>
            </div>
          );
        })}
      </div>

      <div className={`grid grid-cols-1 gap-4 border-t border-hex-line/50 pt-3 ${compact ? "" : "md:grid-cols-2"}`}>
        <div className="flex flex-col gap-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-grey-faint">{t("Why recommended?")}</div>
          {pros.length === 0 && cons.length === 0 ? (
            <div className="text-grey-faint">{rec.reason ? t(rec.reason.text, rec.reason.vars) : t("Solid fit for your current draft.")}</div>
          ) : (
            <>
              {pros.map((p, i) => (
                <div key={`p${i}`} className="flex items-start gap-1.5 text-[#7fe39a]">
                  <ThumbsUp size={11} className="mt-0.5 shrink-0" />
                  <span>{t(p.text, p.vars)}</span>
                </div>
              ))}
              {cons.map((c, i) => (
                <div key={`c${i}`} className="flex items-start gap-1.5 text-loss">
                  <ThumbsDown size={11} className="mt-0.5 shrink-0" />
                  <span>{t(c.text, c.vars)}</span>
                </div>
              ))}
            </>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-grey-faint">{t("Your stats")}</div>
          <StatLine label={t("Full season")}>
            <Record b={rec.overall.season} />
          </StatLine>
          <StatLine label={t("Last 30 days")}>
            <Record b={rec.overall.last30} />
          </StatLine>
          {rec.performance && (
            <StatLine label={t("Performance")}>
              <span className="tabular-nums text-grey-1">
                {rec.performance.avg}/100
                {rec.performance.mvps > 0 && <span className="text-gold-2"> · {t("{n} MVP", { n: rec.performance.mvps })}</span>}
                {rec.killParticipation !== null && <span className="text-grey-faint"> · %{rec.killParticipation} {t("KP")}</span>}
              </span>
            </StatLine>
          )}
          <StatLine
            label={
              <span className="flex items-center gap-1">
                <Award size={11} className="text-gold-2" /> {t("Champion mastery")}
              </span>
            }
          >
            {rec.masteryLevel > 0 ? (
              <span className="tabular-nums text-gold-1">
                {t("Mastery level {n}", { n: rec.masteryLevel })} <span className="text-grey-muted">({formatMasteryPoints(rec.masteryPoints)})</span>
              </span>
            ) : (
              <span className="text-grey-faint">—</span>
            )}
          </StatLine>
          {/* Your record against each enemy pick, the lane opponent first. */}
          {advice.enemyIds.length > 0 &&
            [...advice.enemyIds]
              .sort((a, b) => Number(b === rec.laneOpponent?.enemyId) - Number(a === rec.laneOpponent?.enemyId))
              .map((eid) => {
                const b = detailByEnemy.get(eid);
                const isLaneOpp = rec.laneOpponent?.enemyId === eid;
                return (
                  <StatLine
                    key={eid}
                    label={
                      <span className={`flex min-w-0 items-center gap-1.5 ${isLaneOpp ? "text-gold-1" : ""}`}>
                        <ChampionIcon id={eid} size={16} />
                        <span className="truncate">{t("Against {name}", { name: ddName(eid) })}</span>
                        {isLaneOpp && <span className="shrink-0 text-[9.5px] uppercase tracking-wider text-gold-3">{t("Lane")}</span>}
                      </span>
                    }
                  >
                    {b && b.games > 0 ? <Record b={b} short /> : <span className="text-grey-faint">—</span>}
                  </StatLine>
                );
              })}
        </div>
      </div>
    </div>
  );
}

function StatLine({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="min-w-0 text-grey-faint">{label}</span>
      <span className="shrink-0">{children}</span>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="divide-y divide-hex-line/70">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="flex animate-pulse items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="h-8 w-8 bg-hex-line/70" />
            <div className="space-y-1.5">
              <div className="h-3.5 w-24 bg-hex-line/70" />
              <div className="h-2.5 w-36 bg-hex-line/45" />
            </div>
          </div>
          <div className="h-3.5 w-28 bg-hex-line/50" />
          <div className="h-7 w-16 bg-hex-line/50" />
        </div>
      ))}
    </div>
  );
}

/** The advisor on its own data (draft prep) or on data the page already has (live draft). */
export function PickAdvisor({ compact = false, ...props }: PickAdviceInput & { advice?: PickAdvice; compact?: boolean }) {
  return <Compact.Provider value={compact}>{props.advice ? <PickAdvisorView advice={props.advice} /> : <StandalonePickAdvisor {...props} />}</Compact.Provider>;
}

function StandalonePickAdvisor(props: PickAdviceInput) {
  const advice = usePickAdvice(props);
  return (
    <div className="flex flex-col gap-3">
      {advice.isPrep && <TopPicks advice={advice} />}
      <PickAdvisorView advice={advice} />
    </div>
  );
}

const MODE_OPTIONS: { value: RecommendModeFilter; labelKey: string }[] = [
  { value: "all", labelKey: tk("All modes") },
  { value: "solo", labelKey: tk("Solo / Duo") },
  { value: "flex", labelKey: tk("Flex 5v5") },
  { value: "ranked", labelKey: tk("Ranked") },
  { value: "sr", labelKey: tk("Summoner's Rift") },
  { value: "aram", labelKey: tk("ARAM") },
  { value: "mayhem", labelKey: tk("ARAM: Mayhem") },
  { value: "arena", labelKey: tk("Arena") },
];

function PickAdvisorView({ advice }: { advice: PickAdvice }) {
  const { analysis, snapshot, period } = advice;
  const compact = useContext(Compact);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const sourcesText = snapshot.sources.map(formatSourceLabel).join(" + ");
  const initialLoading = snapshot.loading && snapshot.details.length === 0;
  // Your pool and the picks from outside it in one list, best fit first.
  const rows = analysis ? [...analysis.recommendations, ...analysis.metaRecommendations].sort((a, b) => b.fit - a.fit) : [];

  return (
    <div className="flex flex-col gap-3">
      {advice.offered.length > 0 && (
        <div className="flex items-center gap-2 border border-gold-4/50 bg-gold-6/15 px-3.5 py-2 text-[12px] text-gold-1">
          <Info size={13} className="shrink-0 text-gold-2" />
          {t("This mode offers you {n} champions to choose from; the list below ranks only those.", { n: advice.offered.length })}
        </div>
      )}
      <Panel
        title={
          <span className="flex items-center gap-1.5">
            <Swords size={12} /> {t("Suggested for you vs enemy team")}
          </span>
        }
        actions={
          <div className="flex items-center gap-2">
            {(snapshot.loading || advice.intelLoading) && <Spinner size={12} />}
            {sourcesText && !compact && (
              <span className="hidden text-[10px] font-semibold uppercase tracking-wider text-gold-2 lg:inline-block">
                {sourcesText}
                {advice.hasPatchData && <span className="text-teal-2"> · {t("Patch data")}</span>}
              </span>
            )}
            {analysis && (
              <span className="text-[11px] tabular-nums text-grey-muted">
                {t("{n} games", { n: period === "30d" ? analysis.stats.last30Matches : analysis.stats.filteredMatches })}
              </span>
            )}
            <button
              type="button"
              onClick={() => advice.refresh()}
              disabled={snapshot.loading}
              title={t("Refresh")}
              aria-label={t("Refresh")}
              className="inline-flex h-6 w-6 items-center justify-center border border-hex-line bg-hex-black/60 text-grey-2 transition-colors hover:border-gold-4 hover:text-gold-1 disabled:opacity-50"
            >
              <RefreshCw size={11} className={snapshot.loading ? "animate-spin" : ""} />
            </button>
          </div>
        }
        bodyClassName="p-0"
      >
        {/* Filters: what your stats count (period, mode) and the lane the picks are for. */}
        <div className={`flex items-center gap-2 border-b border-hex-line py-2 ${compact ? "px-3" : "flex-wrap px-4"}`}>
          <div className="inline-flex h-7 items-stretch border border-hex-line2 bg-hex-black/80 p-0.5" role="group" aria-label={t("Time range")}>
            {(
              [
                { id: "season", label: t("Full season") },
                { id: "30d", label: t("Last 30 days") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => advice.setPeriod(opt.id)}
                className={`flex items-center whitespace-nowrap border px-2.5 text-[11px] font-medium transition-colors ${
                  period === opt.id ? "border-gold-4/70 bg-gold-6/80 text-gold-1" : "border-transparent text-grey-2 hover:text-gold-1"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Select
            size="xs"
            className={compact ? "min-w-0 flex-1" : "w-36 shrink-0"}
            aria-label={t("Mode")}
            value={advice.modeFilter}
            onChange={(v) => advice.setModeFilter(v as RecommendModeFilter)}
            options={MODE_OPTIONS.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
          />
          {advice.isRift && (
            <Select
              size="xs"
              className={compact ? "min-w-0 flex-1" : "w-36 shrink-0"}
              aria-label={t("Position")}
              value={advice.activeLane ?? "all"}
              onChange={(v) => advice.setLaneOverride(v === "all" ? "all" : (v as Lane))}
              options={[
                { value: "all", label: t("All lanes") },
                ...LANES.map((l) => ({
                  value: l,
                  label: l === advice.assignedLane && !advice.isPrep ? `${laneLabel(l)} · ${t("assigned")}` : laneLabel(l),
                })),
              ]}
            />
          )}
        </div>

        {initialLoading ? (
          <LoadingSkeleton />
        ) : !analysis ? (
          <div className="p-5 text-[12px] text-grey-faint">{t("Waiting for match data…")}</div>
        ) : (
          <FadeSwitch id={`${period}:${advice.modeFilter}:${advice.activeLane ?? "all"}`} className="flex flex-col">
            <DraftSummary advice={advice} />
            {rows.length === 0 ? (
              <p className="p-4 text-[12px] text-grey-faint">{t("Play more games or wait for enemy picks to get tailored recommendations.")}</p>
            ) : (
              <div>
                <div
                  className={`grid items-center gap-3 border-b border-hex-line bg-hex-black/25 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-grey-faint ${compact ? `px-3 ${COMPACT_GRID}` : `px-4 ${ROW_GRID}`}`}
                >
                  <span>{t("Champion")}</span>
                  <span title={t("Fit score: how good a pick this is for you here (0–100)")}>{t("Fit")}</span>
                  {!compact && <span title={PARTS.map((p) => t(p.labelKey)).join(" · ")}>{t("Parts")}</span>}
                  {!compact && <span>{t("Your stats")}</span>}
                  <span />
                </div>
                <div className="divide-y divide-hex-line/70">
                  {rows.map((rec) => (
                    <RecommendationRow
                      key={rec.championId}
                      advice={advice}
                      rec={rec}
                      expanded={expandedId === rec.championId}
                      onToggle={() => setExpandedId((cur) => (cur === rec.championId ? null : rec.championId))}
                    />
                  ))}
                </div>
              </div>
            )}
          </FadeSwitch>
        )}
      </Panel>
    </div>
  );
}
