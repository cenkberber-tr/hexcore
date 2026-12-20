// Profile › Challenges, laid out like the client's (its own sizes, art and rules at 1280×720):
// - left: the crystal with your total points, and the categories;
// - right: the category's name and progress, search, the order, the count of challenges per level
//   (a click shows them by level and goes there), then the challenges. "Group" shows capstones,
//   groups and retired ones; searching or another order shows cards under headings.
// Which challenge goes where is decided in lib/challengeCollection.ts.
// Ours besides the client's: the challenges nearest to their next level (under the categories),
// the "Closest to next level" and "Alphabetical" orders, and showing one map's challenges only.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, type MotionStyle } from "framer-motion";
import { Search, X } from "lucide-react";
import { HoverTip } from "@/components/HoverTip";
import { RequiresClient } from "@/components/league";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { PageBackdrop } from "@/components/PageBackdrop";
import { GameImage, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { lcuAssetUrl } from "@/lib/assets";
import {
  CATEGORY_IDS,
  closest,
  countLevels,
  groupRows,
  nextReward,
  onMap,
  retiresIn,
  sections,
  towardNext,
  type CollectionChallenge,
  type Heading,
  type MapFilter,
  type Sort,
} from "@/lib/challengeCollection";
import { formatNumber } from "@/lib/format";
import { useChallengeTexts } from "@/lib/gameData";
import { challengeIcon } from "@/lib/progression";
import type { ChallengeSummary, CurrentSummoner, Friend } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { ChallengeCard } from "./challenges/ChallengeCard";
import { CapstoneRow, GroupRow, LooseRow, RowTitle } from "./challenges/CollectionRows";
import { CollectionTip, StandingTip } from "./challenges/CollectionTips";
import { art, Bar, CollectionContext, levelFilter, LevelIcon, levelName, useCollection, type Collection } from "./challenges/parts";
import { Requirements } from "./challenges/Requirements";

/** The client's categories, in its order. */
const CATEGORIES = [
  { key: "EXPERTISE", label: tk("Expertise") },
  { key: "TEAMWORK", label: tk("Teamwork & Strategy") },
  { key: "IMAGINATION", label: tk("Imagination") },
  { key: "VETERANCY", label: tk("Veterancy") },
  { key: "COLLECTION", label: tk("Collection") },
  { key: "LEGACY", label: tk("Legacy") },
] as const;
type CategoryKey = (typeof CATEGORIES)[number]["key"];
const categoryIcon = (key: string) => art(`icon_category_${key.toLowerCase()}.svg`);

const SORTS: { value: Sort; label: string }[] = [
  { value: "CAPSTONE", label: tk("Group") },
  { value: "RARITY", label: tk("Rarity") },
  { value: "LEVEL", label: tk("Tier") },
  { value: "ACQUIRED", label: tk("Time earned") },
  { value: "CLOSEST", label: tk("Near next level") },
  { value: "NAME", label: tk("Alphabetical") },
];

const MAPS: { value: MapFilter; label: string }[] = [
  { value: "classic", label: tk("Only Summoner's Rift challenges") },
  { value: "aram", label: tk("Only ARAM challenges") },
  { value: "cherry", label: tk("Only Arena challenges") },
];

interface Standing {
  current: number;
  next: number;
  level: string;
  percentile: number;
  count: number;
}

interface TitleEntry {
  itemId: number;
  challengeTitleData: { challengeId: number; level: string } | null;
}

// Case-folding that works for Turkish İ/ı and English I/i.
const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

// ---------------------------------------------------------------------------
// Left column

function Crystal({ summary, next }: { summary?: ChallengeSummary; next: number }) {
  const grow = useTransition(DURATION.morph * 1.5, { ease: EASE });
  const score = summary?.totalChallengeScore ?? 0;
  const level = summary?.overallChallengeLevel ?? "NONE";
  const share = summary && next ? Math.min(score / next, 1) : 0;
  return (
    <HoverTip
      side="right"
      className="relative mx-auto flex h-[165px] w-[165px] items-center justify-center"
      tip={
        summary && (
          <StandingTip
            picture={<img src={art(`crystal_${(level === "NONE" ? "iron" : level).toLowerCase()}.png`)} alt="" className="absolute left-[-40%] top-[-40%] h-[180%] w-[180%] max-w-none" />}
            title={t("Total challenges")}
            level={level}
            percentile={summary.positionPercentile}
            description={t("Earn progress from challenges.")}
            current={score}
            next={next}
          />
        )
      }
    >
      <span aria-hidden className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("crystal-ring.png")})` }} />
      <span aria-hidden className="absolute left-[7px] top-[8px] h-[149px] w-[150px]">
        <span className="absolute inset-0 bg-contain bg-no-repeat" style={{ backgroundImage: `url(${art("crystal-radial-fill.png")})` }} />
        {/* 350° around, from just left of the bottom. Empty until the client answers, then it fills. */}
        <motion.span
          className="absolute inset-0 bg-contain bg-no-repeat"
          initial={{ "--ring": "0deg" } as Record<string, string>}
          animate={{ "--ring": `${share * 350}deg` } as Record<string, string>}
          transition={grow}
          style={
            {
              backgroundImage: `url(${art("crystal-radial-progress.png")})`,
              maskImage: "conic-gradient(from 185deg, #000 var(--ring), transparent 0)",
              WebkitMaskImage: "conic-gradient(from 185deg, #000 var(--ring), transparent 0)",
            } as MotionStyle
          }
        />
      </span>
      <motion.span initial={false} animate={{ opacity: summary ? 1 : 0 }} transition={{ duration: DURATION.fade, ease: EASE }} className="relative flex min-h-[125px] flex-col items-center">
        <span className="-mt-[4px] h-[72px] w-[72px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${art(`crystal_${(level === "NONE" ? "iron" : level).toLowerCase()}.png`)})` }} />
        <span className="-mt-[14px] bg-[linear-gradient(180deg,#cdbe91_0,#c8aa6e_35%,#765c29)] bg-clip-text font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-transparent">{formatNumber(score)}</span>
        <span className="client-caps mb-[4px] w-[120px] text-center font-display text-[12px] font-bold leading-[16px] tracking-[0.075em] text-[#a09b8c]">{levelName(level)}</span>
      </motion.span>
    </HoverTip>
  );
}

function CategoryTabs({ value, standings, onChange }: { value: CategoryKey; standings: Map<string, Standing>; onChange: (k: CategoryKey) => void }) {
  return (
    <nav className="mt-[15px]">
      {CATEGORIES.map(({ key, label }) => {
        const active = key === value;
        const s = standings.get(key);
        const legacy = key === "LEGACY";
        return (
          <div key={key}>
            {legacy && <span aria-hidden className="mb-[10px] mt-[15px] block h-px w-[208px] bg-[#1e282d]" />}
            <HoverTip
              side="right"
              className="mb-[5px] block h-[42px] w-[230px]"
              tip={
                <StandingTip
                  picture={<img src={categoryIcon(key)} alt="" className="h-full w-full" style={{ filter: levelFilter(s?.level) }} />}
                  title={t(label)}
                  level={legacy ? undefined : (s?.level ?? "NONE")}
                  percentile={legacy ? undefined : s?.percentile}
                  earned={legacy ? s?.count : undefined}
                  description={about(key)}
                  current={s?.current}
                  next={legacy ? undefined : s?.next}
                />
              }
            >
              <button type="button" onClick={() => onChange(key)} aria-current={active || undefined} className="group relative flex h-full w-full items-center text-left">
                <span aria-hidden className={`absolute inset-0 border-l-[3px] border-[#c89b3c] bg-[linear-gradient(270deg,rgba(205,190,145,0)_36.98%,rgba(205,190,145,0.17))] transition-opacity duration-150 ${active ? "opacity-100" : "opacity-0"}`} />
                <img src={categoryIcon(key)} alt="" className="relative ml-[20px] mr-[8px] h-[20px] w-[20px]" style={{ filter: levelFilter(legacy ? "NONE" : s?.level) }} />
                <span className={`relative w-[178px] text-[12px] leading-[16px] tracking-[0.025em] transition-colors duration-150 ${active ? "text-[#f0e6d2]" : "text-[#a09b8c] group-hover:text-[#f0e6d2]"}`}>{t(label)}</span>
              </button>
            </HoverTip>
          </div>
        );
      })}
    </nav>
  );
}

const about = (key: CategoryKey) =>
  key === "LEGACY"
    ? t("Legacy challenges are time-limited, seasonal, or otherwise difficult feats.")
    : t("Earn progress from {category} capstone challenges.", { category: t(CATEGORIES.find((c) => c.key === key)!.label) });

/** Ours: the five challenges nearest to their next level; a click shows one in its category. */
function Closest({ list, onPick }: { list: CollectionChallenge[]; onPick: (c: CollectionChallenge) => void }) {
  const { text } = useCollection();
  const fade = useTransition(DURATION.fade);
  if (!list.length) return null;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="mt-[6px] w-[208px] border-t border-[#1e282d] pl-[20px] pt-[10px]">
      <div className="mb-[6px] text-[12px] leading-[16px] tracking-[0.025em] text-[#5b5a56]">{t("Closest to next level")}</div>
      <div className="flex gap-[4px]">
        {list.map((c) => {
          const picture = challengeIcon(c);
          return (
            <HoverTip key={c.id} side="right" tip={<CollectionTip c={c} />}>
              <button type="button" onClick={() => onPick(c)} aria-label={text(c).name} className="group relative block h-[34px] w-[34px] pb-[4px]">
                <GameImage src={picture ? lcuAssetUrl(picture) : null} alt="" className={`h-[30px] w-full object-contain group-hover:brightness-125 ${c.currentLevel === "NONE" ? "opacity-40" : ""}`} />
                <span aria-hidden className="absolute inset-x-[3px] bottom-0 h-[2px] bg-[#1e282d]">
                  <span className="block h-full bg-[#0a96aa]" style={{ width: `${towardNext(c) * 100}%` }} />
                </span>
              </button>
            </HoverTip>
          );
        })}
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// The list

/** Where the list should scroll once it is drawn: a challenge, or a level's heading. */
type Goal = { challenge: number } | { level: string };

function scrollTo(box: HTMLElement, target: Element | null, smooth: boolean) {
  if (!target) return;
  const top = box.scrollTop + target.getBoundingClientRect().top - box.getBoundingClientRect().top;
  box.scrollTo({ top: top - 4, behavior: smooth ? "smooth" : "auto" });
}

function Scroller({ goal, onArrived, children }: { goal: Goal | null; onArrived: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const still = useReduceMotion();
  useEffect(() => {
    if (!goal || !box.current) return;
    const query = "level" in goal ? `[data-heading="${goal.level}"]` : `[data-challenge="${goal.challenge}"]`;
    scrollTo(box.current, box.current.querySelector(query), !still);
    onArrived();
  }, [goal, onArrived, still]);
  return (
    <div ref={box} className="client-scroll h-full overflow-y-auto overflow-x-hidden pl-[10px]" style={{ ["--top" as string]: "4px", ["--end" as string]: "4px" }}>
      {children}
    </div>
  );
}

function HeadingText({ heading, first }: { heading: Exclude<Heading, null>; first: CollectionChallenge }) {
  const { byId, text } = useCollection();
  if (heading.by === "level") return <>{levelName(heading.level)}</>;
  if (heading.by === "top") return <>{t("Top {n}%", { n: heading.percent })}</>;
  if (heading.by === "other") return <>{t("Other")}</>;
  if (heading.by === "year") return <>{t("Earned in {year}", { year: heading.year })}</>;
  const group = byId.get(heading.id);
  const name = group ? text(group).name : first.capstoneGroupName || (heading.legacy ? t("Legacy") : t("Others"));
  return <>{heading.retired ? t("Retired - {name}", { name }) : name}</>;
}

function Cards({ list, sort }: { list: CollectionChallenge[]; sort: Sort }) {
  const { text } = useCollection();
  const groups = sections(list, sort, (c) => text(c).name);
  if (!groups.length) return <p className="py-16 text-center font-body text-[13px] text-[#a09b8c]">{t("No challenges match.")}</p>;
  return (
    <>
      {groups.map((g) => {
        const days = g.heading?.by === "group" && !g.heading.retired ? retiresIn({ retireTimestamp: g.heading.retires }) : null;
        return (
          <section key={g.key} data-heading={g.heading?.by === "level" ? g.heading.level : undefined}>
            {g.heading && (
              <div className="flex h-[34px] items-end">
                <h3 className="client-caps mb-[6px] font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-[#f0e6d2]">
                  <HeadingText heading={g.heading} first={g.items[0]!} />
                </h3>
                {days !== null && (
                  <span
                    title={t("These challenges retire on {date}", { date: new Date(g.items[0]!.retireTimestamp).toLocaleString(localeTag(), { dateStyle: "medium", timeStyle: "short" }) })}
                    className="my-[5px] ml-[8px] flex items-center text-[12px] leading-[16px] tracking-[0.025em] text-[#c8aa6e] hover:text-[#f0e6d2]"
                  >
                    <img src={art("icon-clock.svg")} alt="" className="-mt-px mr-[4px] h-[20px] w-[20px]" />
                    <span className="border-b border-dashed border-current">{t("Retiring in {n} days", { n: days })}</span>
                  </span>
                )}
              </div>
            )}
            <div className="flex flex-wrap">
              {g.items.map((c) => (
                <div key={c.id} data-challenge={c.id} className="h-[228px] w-[197px]">
                  <ChallengeCard c={c} />
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function Groups({ list }: { list: CollectionChallenge[] }) {
  return (
    <>
      {groupRows(list).map((r) => {
        if (r.kind === "title") return <RowTitle key={r.title} title={r.title} />;
        if (r.kind === "capstone") return <CapstoneRow key={r.challenge.id} c={r.challenge} />;
        if (r.kind === "group") return <GroupRow key={r.challenge.id} c={r.challenge} />;
        return <LooseRow key="loose" ids={r.ids} />;
      })}
    </>
  );
}

// ---------------------------------------------------------------------------

function Challenges() {
  const { data: list } = useLcuQuery<Record<string, CollectionChallenge>>("/lol-challenges/v1/challenges/local-player", { refetchOn: ["/lol-challenges/v1/challenges/local-player"] });
  const { data: progress } = useLcuQuery<Record<string, { nextThreshold: number }>>("/lol-challenges/v1/challenges/category-data", { refetchOn: ["/lol-challenges/v1/challenges/category-data"] });
  const { data: summary } = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player", { refetchOn: ["/lol-challenges/v1/summary-player-data/local-player"] });
  const { data: allTitles } = useLcuQuery<Record<string, TitleEntry>>("/lol-challenges/v2/titles/all", { retry: false });
  const { data: friendList } = useLcuQuery<Friend[]>("/lol-chat/v1/friends");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const texts = useChallengeTexts();

  const [category, setCategory] = useSessionState<CategoryKey>("profile.challenges.category", "EXPERTISE");
  const [sort, setSort] = useState<Sort>("CAPSTONE");
  const [query, setQuery] = useState("");
  const [mapChoice, setMap] = useState<MapFilter | null>(null);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [collecting, setCollecting] = useState<CollectionChallenge | null>(null);
  const fade = useTransition(DURATION.fade);
  const swap = useTransition(DURATION.fade / 2);
  const arrived = useCallback(() => setGoal(null), []);

  const all = useMemo(() => Object.values(list ?? {}), [list]);
  const collection = useMemo<Collection>(() => {
    const titles = new Map<string, number>();
    for (const entry of Object.values(allTitles ?? {})) {
      const d = entry.challengeTitleData;
      if (d) titles.set(`${d.challengeId}-${d.level}`, entry.itemId);
    }
    return {
      byId: new Map(all.map((c) => [c.id, c])),
      // In the app's language where it is known; "@x@" stands for the next level's count.
      text: (c) => {
        const tx = texts.challenge(c.id);
        const full = (s: string) => s.replace(/@\w+@/g, String(c.nextThreshold || c.currentThreshold));
        return { name: tx?.name || c.name, short: full(tx?.descriptionShort || c.descriptionShort), description: full(tx?.description || c.description) };
      },
      reward: (c) => {
        const next = nextReward(c);
        if (!next) return null;
        if (next.reward.category !== "TITLE") return { level: next.level, text: next.reward.name || t("New banner accent") };
        const id = titles.get(`${c.id}-${next.level}`);
        return { level: next.level, text: (id !== undefined && texts.title(id)) || next.reward.name || t("New title") };
      },
      friends: new Map((friendList ?? []).map((f) => [f.puuid, f])),
      ladderUpdate: summary?.apexLadderUpdateTime ?? 0,
      myIcon: me?.profileIconId,
      openRequirements: setCollecting,
      goTo: (challenge) => setGoal({ challenge }),
    };
    // `texts` is a new object on every draw: what it holds changes once, when it is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, allTitles, friendList, summary, me, texts.ready]);

  const standings = useMemo(() => {
    const m = new Map<string, Standing>();
    for (const { key } of CATEGORIES) {
      const p = summary?.categoryProgress?.find((x) => x.category === key);
      m.set(key, {
        current: p?.current ?? 0,
        next: progress?.[String(CATEGORY_IDS[key])]?.nextThreshold ?? 0,
        level: p?.level || "NONE",
        percentile: p?.positionPercentile ?? 0,
        count: all.filter((c) => c.category === key && (key !== "LEGACY" || c.currentValue > 0)).length,
      });
    }
    return m;
  }, [all, summary, progress]);

  // Only the maps this category has challenges for; another choice waits until a category has some.
  const maps = useMemo(() => MAPS.filter((m) => all.some((c) => c.category === category && onMap(c, m.value))), [all, category]);
  const map = maps.some((m) => m.value === mapChoice) ? mapChoice : null;
  const q = norm(query.trim());
  const shown = useMemo(
    () =>
      all.filter((c) => {
        if (c.category !== category || !onMap(c, map)) return false;
        if (!q) return true;
        const tx = collection.text(c);
        return [tx.name, tx.short, tx.description, collection.reward(c)?.text ?? ""].some((s) => norm(s).includes(q));
      }),
    [all, category, map, q, collection],
  );
  const levels = useMemo(() => countLevels(shown), [shown]);
  const near = useMemo(() => closest(all, 5), [all]);
  const grouped = sort === "CAPSTONE" && !q && !map;
  const meta = CATEGORIES.find((c) => c.key === category)!;
  const standing = standings.get(category)!;

  function showClosest(c: CollectionChallenge) {
    setCategory(c.category as CategoryKey);
    setQuery("");
    setMap(null);
    setSort("CLOSEST");
    setGoal({ challenge: c.id });
  }

  if (!list)
    return (
      <div className="flex h-[calc(100vh-160px)] items-center justify-center">
        <Spinner size={28} />
      </div>
    );

  return (
    <CollectionContext.Provider value={collection}>
      <PageBackdrop>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="absolute inset-0 bg-cover" style={{ backgroundImage: `url(${art("background-collection.png")})` }} />
      </PageBackdrop>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="relative -mx-6 -my-5 flex h-[calc(100vh-118px)] min-h-[560px] overflow-hidden pt-[17px]">
        <aside className="w-[256px] shrink-0">
          <Crystal summary={summary} next={progress?.["0"]?.nextThreshold ?? 0} />
          <CategoryTabs value={category} standings={standings} onChange={setCategory} />
          <Closest list={near} onPick={showClosest} />
        </aside>

        <div className="flex w-[799px] shrink-0 flex-col">
          <div className="relative shrink-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.header key={category} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swap}>
                <h2 className="client-caps flex items-end font-display text-[24px] font-bold leading-[28px] tracking-[0.05em] text-[#f0e6d2]">
                  <img src={categoryIcon(category)} alt="" className="mr-[5px] h-[25px]" style={{ filter: levelFilter(category === "LEGACY" ? "NONE" : standing.level) }} />
                  {t(meta.label)}
                </h2>
                <p className="mt-[5px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">{about(category)}</p>
                {category !== "LEGACY" && <Bar className="mr-[23px] mt-[10px]" share={standing.next ? Math.min(standing.current / standing.next, 1) : 0} current={standing.current} next={standing.next} />}
              </motion.header>
            </AnimatePresence>
            <div className="absolute right-[23px] top-[6px] flex gap-[10px]">
              {maps.map((m) => {
                const on = map === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={on}
                    title={t(m.label)}
                    onClick={() => setMap(on ? null : m.value)}
                    className={`flex h-[26px] w-[26px] items-center justify-center border transition-[opacity,border-color,background-color] duration-150 ${on ? "border-[#785a28] bg-[#1e2328]" : `border-transparent hover:opacity-100 ${map ? "opacity-40" : "opacity-70"}`}`}
                  >
                    <img src={art(`icon-map-${m.value}.svg`)} alt="" className="h-[20px] w-[20px]" />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-[15px] flex h-[32px] w-full shrink-0 items-center">
            <label className="mr-[12px] flex h-[32px] w-[158px] items-center gap-[6px] border border-[#785a28] bg-black/70 px-[8px] transition-colors focus-within:border-[#c8aa6e]">
              <Search size={13} strokeWidth={2.5} className="shrink-0 text-[#cdbe91]" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} maxLength={50} placeholder={t("Search")} spellCheck={false} className="min-w-0 flex-1 bg-transparent text-[12px] text-[#f0e6d2] outline-none placeholder:text-[#785a28]" />
              {query && (
                <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="text-[#a09b8c] hover:text-[#f0e6d2]">
                  <X size={12} />
                </button>
              )}
            </label>
            <Select value={sort} onChange={(v) => setSort(v as Sort)} options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))} size="sm" className="w-[160px]" buttonClassName="!h-[32px] border-[#785a28] bg-[#1e2328]" aria-label={t("Sort")} />
            <div className="ml-auto mr-[23px] flex items-center text-[12px] leading-[15px] tracking-[0.025em] text-[#a09b8c]">
              {levels.map(({ level, count }) => (
                <button
                  key={level}
                  type="button"
                  title={levelName(level)}
                  onClick={() => {
                    setSort("LEVEL");
                    setGoal({ level });
                  }}
                  className="ml-[14px] flex items-center transition-colors hover:text-[#f0e6d2]"
                >
                  <span className="mr-px">
                    <LevelIcon level={level} />
                  </span>
                  {count}
                </button>
              ))}
            </div>
          </div>
          <span aria-hidden className="mb-[12px] mt-[8px] block h-px w-[calc(100%-23px)] shrink-0 bg-[#3c3c41]" />

          <div className="-ml-[10px] mr-px min-h-0 flex-1">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${category}-${grouped ? "rows" : sort}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={swap}
                className="h-full"
              >
                <Scroller goal={goal} onArrived={arrived}>
                  {grouped ? <Groups list={shown} /> : <Cards list={shown} sort={sort} />}
                </Scroller>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
      <Requirements challenge={collecting} onClose={() => setCollecting(null)} />
    </CollectionContext.Provider>
  );
}

export default function ProfileChallenges() {
  return (
    <RequiresClient>
      <Challenges />
    </RequiresClient>
  );
}
