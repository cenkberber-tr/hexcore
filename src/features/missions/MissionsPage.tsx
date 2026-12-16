// Missions: the client's active missions (daily, weekly, event, season,
// mastery…) with progress, rewards and time left, on one page; below them the
// ones already completed while their event runs, and the ones about to start.
// Read-only: GET /lol-missions/v1/missions (checked on patch 16.23).
import { useId, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarClock, CheckCircle2, ChevronDown, ScrollText } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { EmptyState, GameImage, InlineError, PageHeader, Panel, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import { formatNumber, timeAgo, timeLeft } from "@/lib/format";
import { stripTags } from "@/lib/ddragon";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";

interface MissionObjective {
  description: string;
  progress: { currentProgress: number; totalCount: number };
  sequence: number;
}
interface MissionReward {
  description: string;
  iconUrl: string;
  rewardFulfilled: boolean;
}
interface Mission {
  id: string;
  title: string;
  internalName?: string;
  missionLineText: string;
  description: string;
  status: string;
  displayType: string;
  startTime: number;
  endTime: number;
  completedDate?: number;
  isNew?: boolean;
  display?: { locations?: string[] };
  objectives: MissionObjective[];
  rewards: MissionReward[];
}

/**
 * Mission texts can hold markup (a <br>, or a support-site link around a
 * word). Shown as plain text: tags removed, the link's words kept, no URL.
 */
const clean = (s: string) => stripTags(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

type GroupId = "daily" | "weekly" | "events" | "season" | "mastery" | "other";
const GROUPS: { id: GroupId; label: string }[] = [
  { id: "daily", label: tk("Daily") },
  { id: "weekly", label: tk("Weekly") },
  { id: "events", label: tk("Events") },
  { id: "season", label: tk("Season") },
  { id: "mastery", label: tk("Mastery") },
  { id: "other", label: tk("Other") },
];

const DAY = 86_400_000;
/** Time left under this reads as "hurry". */
const SOON_MS = 3 * DAY;
/** Progress at or above this reads as "almost there". */
const NEARLY = 0.8;

function groupOf(m: Mission): GroupId {
  const loc = (m.display?.locations ?? []).join(",");
  if (loc.includes("_DAILY")) return "daily";
  if (loc.includes("_WEEKLY")) return "weekly";
  if (loc.includes("EVENTS")) return "events";
  if (loc.includes("SEASONAL")) return "season";
  if (loc.includes("MASTERY")) return "mastery";
  return "other";
}

/** Classic missions (daily, weekly, warm-up…) are left out: the user found them noise. */
function isClassic(m: Mission) {
  return (m.display?.locations ?? []).some((l) => l.startsWith("LOL_CLASSIC")) || m.internalName?.startsWith("Classic_") || /^Classic\b/.test(m.missionLineText || m.title);
}

const named = (m: Mission) => !!(m.missionLineText || m.title);
const shownInClient = (m: Mission) => !isClassic(m) && m.displayType !== "TUTORIAL_ONLY" && named(m);

/** What the client shows in its mission list: started, not finished, not tutorial-only (Classic left out). */
function isActive(m: Mission, now: number) {
  return shownInClient(m) && m.status === "PENDING" && m.startTime <= now && m.endTime > now;
}
/** Done while its event or week still runs. */
const isCompleted = (m: Mission, now: number) => shownInClient(m) && m.status === "COMPLETED" && m.endTime > now;
/** Given out but not started yet. */
const isUpcoming = (m: Mission, now: number) => shownInClient(m) && (m.status === "UPCOMING" || (m.status === "PENDING" && m.startTime > now)) && m.endTime > now;

/** Missions without a real end date use one far in the future. */
const realEnd = (m: Mission) => m.endTime - Date.now() < 365 * DAY;

/** The objectives a card shows: some missions list many alternatives (any one counts), so only the furthest one. */
function shownObjectives(m: Mission) {
  const sorted = [...m.objectives].sort((a, b) => a.sequence - b.sequence);
  const ratio = (o: MissionObjective) => o.progress.currentProgress / Math.max(1, o.progress.totalCount);
  return sorted.length > 3 ? [sorted.reduce((best, o) => (ratio(o) > ratio(best) ? o : best))] : sorted;
}

/** Overall progress of a mission, 0–1 (the least finished objective counts). */
function missionProgress(m: Mission) {
  const objs = shownObjectives(m);
  if (!objs.length) return 0;
  return Math.min(...objs.map((o) => Math.min(1, o.progress.currentProgress / Math.max(1, o.progress.totalCount))));
}

/**
 * "1.000 KXP" → 1000 of "KXP". Reward texts are the client's own, in its language; a
 * reward without a leading number (a champion, an emote) is counted as one item.
 */
function parseReward(desc: string): { amount: number; unit: string } | null {
  const m = /^\s*([\d.,]+)\s+(.+?)\s*$/.exec(clean(desc));
  if (!m) return null;
  const amount = Number(m[1]!.replace(/[.,](?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(amount) && amount > 0 ? { amount, unit: m[2]! } : null;
}

function rewardTotals(missions: Mission[]) {
  const sums = new Map<string, number>();
  let items = 0;
  for (const m of missions)
    for (const r of m.rewards) {
      if (!r.description || r.rewardFulfilled) continue;
      const p = parseReward(r.description);
      if (p) sums.set(p.unit, (sums.get(p.unit) ?? 0) + p.amount);
      else items++;
    }
  return { sums: [...sums.entries()].sort((a, b) => b[1] - a[1]), items };
}

function Rewards({ rewards, muted = false }: { rewards: MissionReward[]; muted?: boolean }) {
  const list = rewards.filter((r) => r.description);
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {list.map((r, i) => (
        <span key={i} className={`flex items-center gap-1.5 text-[11px] ${muted ? "text-grey-muted" : "text-gold-3"}`}>
          {r.iconUrl && <GameImage src={lcuAssetUrl(r.iconUrl)} alt="" className="h-4 w-4 object-contain" />}
          {clean(r.description)}
        </span>
      ))}
    </div>
  );
}

function MissionCard({ m }: { m: Mission }) {
  const objectives = shownObjectives(m);
  const ends = realEnd(m) ? timeLeft(m.endTime) : null;
  const soon = !!ends && m.endTime - Date.now() < SOON_MS;
  const nearly = missionProgress(m) >= NEARLY;
  return (
    <div className={`relative flex flex-col gap-2 border-b border-hex-line px-4 py-3 last:border-0 ${nearly ? "bg-gold-6/10" : ""}`}>
      {/* Almost done: a gold edge so it stands out in the list. */}
      {nearly && <span className="absolute inset-y-0 left-0 w-[3px] bg-gold-3" />}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-gold-1">
            {clean(m.missionLineText || m.title)}
            {m.isNew && <span className="ml-2 text-[10px] font-semibold uppercase tracking-client text-teal-1">{t("New")}</span>}
          </div>
          {m.missionLineText && m.title && <div className="text-[11px] text-grey-faint">{clean(m.title)}</div>}
        </div>
        {ends && (
          <span className={`shrink-0 text-[11px] ${soon ? "font-semibold text-[#f3a15a]" : "text-grey-faint"}`} title={soon ? t("Ends soon") : undefined}>
            {ends}
          </span>
        )}
      </div>
      {objectives.map((o) => {
        const total = Math.max(1, o.progress.totalCount);
        const cur = Math.min(o.progress.currentProgress, total);
        const ratio = cur / total;
        const left = total - cur;
        return (
          <div key={o.sequence} className="flex flex-col gap-1">
            {o.description && <div className="whitespace-pre-line text-[12px] text-grey-1">{clean(o.description)}</div>}
            <div className="flex items-center gap-3">
              <div className={`h-1.5 flex-1 bg-hex-black ${cur === 0 ? "opacity-60" : ""}`}>
                {/* Fills smoothly when progress comes in after a game. */}
                <div
                  className={`h-full transition-[width] duration-700 ease-out ${ratio >= NEARLY ? "bg-gradient-to-r from-gold-4 to-gold-2" : "bg-gradient-to-r from-teal-4 to-teal-2"}`}
                  style={{ width: `${ratio * 100}%` }}
                />
              </div>
              <span className="w-[112px] shrink-0 text-right text-[11px] tabular-nums">
                <span className={ratio >= NEARLY ? "text-gold-2" : "text-grey-muted"}>
                  {cur}/{total}
                </span>
                {left > 0 && <span className="text-grey-faint"> · {t("{n} to go", { n: formatNumber(left) })}</span>}
              </span>
            </div>
          </div>
        );
      })}
      <Rewards rewards={m.rewards} />
    </div>
  );
}

/** A finished one: name, when it was done and what it gave. */
function CompletedRow({ m }: { m: Mission }) {
  return (
    <div className="flex items-start gap-3 border-b border-hex-line px-4 py-2.5 last:border-0">
      <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-[#7fe39a]" />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] text-grey-1">{clean(m.missionLineText || m.title)}</div>
        <div className="mt-1">
          <Rewards rewards={m.rewards} muted />
        </div>
      </div>
      {m.completedDate ? <span className="shrink-0 text-[11px] text-grey-faint">{timeAgo(m.completedDate)}</span> : null}
    </div>
  );
}

const startDate = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Not started yet: name, when it starts and what it gives. */
function UpcomingRow({ m }: { m: Mission }) {
  return (
    <div className="flex items-start gap-3 border-b border-hex-line px-4 py-2.5 last:border-0">
      <CalendarClock size={15} className="mt-0.5 shrink-0 text-teal-1" />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] text-grey-1">{clean(m.missionLineText || m.title)}</div>
        <div className="mt-1">
          <Rewards rewards={m.rewards} muted />
        </div>
      </div>
      {m.startTime > Date.now() && <span className="shrink-0 text-[11px] text-grey-faint">{t("Starts {when}", { when: startDate(m.startTime) })}</span>}
    </div>
  );
}

/** A section that opens and closes, for the lists you only look at now and then. */
function FoldPanel({ title, count, storageKey, children }: { title: string; count: number; storageKey: string; children: React.ReactNode }) {
  const [open, setOpen] = useSessionState(storageKey, false);
  return (
    <div className="lol-panel">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition-colors hover:bg-hex-raised/30" aria-expanded={open}>
        <ChevronDown size={14} className={`text-gold-3 transition-transform duration-300 ${open ? "" : "-rotate-90"}`} />
        <span className="lol-eyebrow">{title}</span>
        <span className="text-[11px] tabular-nums text-grey-faint">{count}</span>
      </button>
      <Collapse open={open}>
        <div className="border-t border-hex-line">{children}</div>
      </Collapse>
    </div>
  );
}

function Missions() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { data, error, loading } = useLcuQuery<Mission[]>("/lol-missions/v1/missions", { refetchOn: ["/lol-missions/v1/missions"] });
  const [group, setGroup] = useSessionState<GroupId | "all">("missions.group", "all");
  const reduceMotion = useReduceMotion();
  const [now] = useState(() => Date.now());
  const [showAllCompleted, setShowAllCompleted] = useState(false);
  const { byGroup, active, completed, upcoming } = useMemo(() => {
    const at = Date.now();
    const m = new Map<GroupId, Mission[]>();
    const all = data ?? [];
    const act = all.filter((x) => isActive(x, at));
    for (const x of act) m.set(groupOf(x), [...(m.get(groupOf(x)) ?? []), x]);
    // Soonest to end first.
    for (const list of m.values()) list.sort((a, b) => a.endTime - b.endTime);
    return {
      byGroup: m,
      active: act,
      completed: all.filter((x) => isCompleted(x, at)).sort((a, b) => (b.completedDate ?? 0) - (a.completedDate ?? 0)),
      upcoming: all.filter((x) => isUpcoming(x, at)).sort((a, b) => a.startTime - b.startTime),
    };
  }, [data]);

  if (error) return <InlineError message={error} />;
  if (!data) return <div className="flex h-48 items-center justify-center">{loading ? <Spinner size={24} /> : null}</div>;
  const shown = GROUPS.filter((g) => byGroup.has(g.id));
  const activeGroup = group === "all" || byGroup.has(group) ? group : "all";
  const total = active.length;
  const totals = rewardTotals(active);
  const soonest = active.filter(realEnd).reduce<Mission | null>((best, x) => (!best || x.endTime < best.endTime ? x : best), null);
  const soonestLeft = soonest ? timeLeft(soonest.endTime) : null;

  return (
    <div className="flex flex-col gap-5">
      {total > 0 && (
        // The whole picture in one line: how many, what they give in total, what ends first.
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border border-hex-line bg-hex-panel/70 px-4 py-2.5 text-[12px]">
          <span className="text-grey-1">
            <span className="font-semibold tabular-nums text-gold-1">{total}</span> {t("active missions")}
          </span>
          {(totals.sums.length > 0 || totals.items > 0) && (
            <span className="flex flex-wrap items-center gap-x-2 text-grey-faint">
              {t("Up for grabs:")}
              {totals.sums.map(([unit, n]) => (
                <span key={unit} className="font-semibold tabular-nums text-gold-2">
                  {formatNumber(n)} {unit}
                </span>
              ))}
              {totals.items > 0 && <span className="text-gold-3">{t("+{n} other rewards", { n: totals.items })}</span>}
            </span>
          )}
          {soonest && soonestLeft && (
            <span className={`ml-auto ${soonest.endTime - now < SOON_MS ? "text-[#f3a15a]" : "text-grey-faint"}`} title={clean(soonest.missionLineText || soonest.title)}>
              {t("Next to end:")} <span className="font-semibold">{soonestLeft}</span>
            </span>
          )}
        </div>
      )}

      {total === 0 ? (
        <EmptyState icon={<ScrollText size={28} />} title={t("No active missions")} detail={t("New missions show up here when the client gives them.")} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {[{ id: "all" as const, label: tk("All"), n: total }, ...shown.map((g) => ({ ...g, n: byGroup.get(g.id)!.length }))].map((g) => (
              <button
                key={g.id}
                onClick={() => setGroup(g.id)}
                className={`relative h-8 border px-3 font-display text-[11px] font-semibold uppercase tracking-client transition-colors ${
                  activeGroup === g.id ? "border-transparent text-gold-1" : "border-grey-3 bg-hex-black text-grey-1 hover:text-gold-1"
                }`}
              >
                {activeGroup === g.id && (
                  <motion.span
                    layoutId={`missions-group-filter-${rail}`}
                    className="absolute -inset-px border border-gold-3 bg-gold-6"
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE }}
                  />
                )}
                <span className="relative">
                  {t(g.label)} <span className="ml-1 tabular-nums text-grey-faint">{g.n}</span>
                </span>
              </button>
            ))}
          </div>
          {/* Two columns that each pack their panels from the top, so a short group
              doesn't leave a tall empty panel next to a long one. */}
          {/* One group on its own takes the full width instead of half of it. */}
          <FadeSwitch id={activeGroup} className={`gap-5 ${activeGroup === "all" && shown.length > 1 ? "lg:columns-2" : ""}`}>
            {shown
              .filter((g) => activeGroup === "all" || g.id === activeGroup)
              .map((g) => (
                <Panel key={g.id} title={t(g.label)} className="mb-5 break-inside-avoid" bodyClassName="p-0">
                  {byGroup.get(g.id)!.map((m) => (
                    <MissionCard key={m.id} m={m} />
                  ))}
                </Panel>
              ))}
          </FadeSwitch>
        </>
      )}

      {(completed.length > 0 || upcoming.length > 0) && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          {completed.length > 0 && (
            <FoldPanel title={t("Completed")} count={completed.length} storageKey="missions.completedOpen">
              {(showAllCompleted ? completed : completed.slice(0, 30)).map((m) => (
                <CompletedRow key={m.id} m={m} />
              ))}
              {completed.length > 30 && (
                <button
                  type="button"
                  onClick={() => setShowAllCompleted((v) => !v)}
                  className="w-full border-t border-hex-line px-4 py-2 text-center text-[11px] font-medium text-gold-3 transition-colors hover:bg-hex-raised/30 hover:text-gold-1"
                >
                  {showAllCompleted ? t("Show fewer") : t("Show all ({n})", { n: completed.length })}
                </button>
              )}
            </FoldPanel>
          )}
          {upcoming.length > 0 && (
            <FoldPanel title={t("Coming up")} count={upcoming.length} storageKey="missions.upcomingOpen">
              {upcoming.map((m) => (
                <UpcomingRow key={m.id} m={m} />
              ))}
            </FoldPanel>
          )}
        </div>
      )}
    </div>
  );
}

export default function MissionsPage() {
  return (
    <>
      <PageHeader title={t("Missions")} subtitle={t("Your active missions, their progress, rewards and time left.")} />
      <RequiresClient>
        <Missions />
      </RequiresClient>
    </>
  );
}
