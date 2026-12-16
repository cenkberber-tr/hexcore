// Profile › Challenges, laid out like the client's "İddialar" tab (measured at
// 1280×720 on 2026-12-12):
// - left: the crystal ring (total points and level) and the categories;
// - right: the category's header and progress, search, a sort select and the
//   count of challenges per level (which filter the list), then the capstone
//   groups. A group with sub-groups shows them as icons (click to open one); a
//   group of single challenges shows them as cards.
// Searching, sorting by something other than group, or picking a level shows
// the category's challenges as one grid of cards.

import { useId, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, Search, X } from "lucide-react";
import { RequiresClient } from "@/components/league";
import { DURATION, EASE, useTransition } from "@/components/motion";
import { GameImage, PageHeader, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl, lcuAssetUrl } from "@/lib/assets";
import { formatNumber, tierName } from "@/lib/format";
import { useChallengeTexts } from "@/lib/gameData";
import type { ChallengeSummary } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { t, tk } from "@/i18n";

const LEVELS = ["NONE", "IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "DIAMOND", "MASTER", "GRANDMASTER", "CHALLENGER"] as const;
const rankOf = (level: string) => Math.max(0, LEVELS.indexOf(level as (typeof LEVELS)[number]));

/** The client's categories, in its order; `id` is the category's own progress entry. */
const CATEGORIES = [
  { key: "EXPERTISE", id: 2, label: tk("Expertise"), icon: "expertise" },
  { key: "TEAMWORK", id: 4, label: tk("Teamwork & Strategy"), icon: "teamwork" },
  { key: "IMAGINATION", id: 1, label: tk("Imagination"), icon: "imagination" },
  { key: "VETERANCY", id: 3, label: tk("Veterancy"), icon: "veterancy" },
  { key: "COLLECTION", id: 5, label: tk("Collection"), icon: "collection" },
  { key: "LEGACY", id: -1, label: tk("Legacy"), icon: "legacy" },
] as const;
type CategoryKey = (typeof CATEGORIES)[number]["key"];

type Sort = "group" | "level" | "progress" | "name";
const SORTS: { value: Sort; label: string }[] = [
  { value: "group", label: tk("Group") },
  { value: "level", label: tk("Level") },
  { value: "progress", label: tk("Progress") },
  { value: "name", label: tk("Alphabetical") },
];

interface Challenge {
  id: number;
  name: string;
  description: string;
  descriptionShort: string;
  category: string;
  isCapstone: boolean;
  parentId: number;
  childrenIds: number[];
  currentLevel: string;
  nextLevel: string;
  currentValue: number;
  currentThreshold: number;
  nextThreshold: number;
  pointsAwarded: number;
  levelToIconPath: Record<string, string>;
}

interface TitleEntry {
  itemId: number;
  name: string;
  challengeTitleData: { challengeId: number; level: string } | null;
}

const SHARED = "challenges-shared";
const crystalUrl = (level: string) => challengeArtUrl(`${SHARED}/crystal_${level.toLowerCase()}.png`);
const miniCrystalUrl = (level: string) => challengeArtUrl(`challenge-mini-crystal/${level.toLowerCase()}.svg`);
const cardBgUrl = (level: string) => challengeArtUrl(`${SHARED}/challenge-card-background-${level.toLowerCase()}.png`);

/** The token at the player's level, or the first level's for an unstarted challenge. */
function tokenUrl(c: Challenge): string | null {
  const level = c.currentLevel !== "NONE" && c.levelToIconPath[c.currentLevel] ? c.currentLevel : LEVELS.find((l) => c.levelToIconPath[l]);
  return level ? lcuAssetUrl(c.levelToIconPath[level]) : null;
}

/** 0–1 toward the next level (full once the last level is reached). */
function progressOf(c: Pick<Challenge, "currentValue" | "nextThreshold">): number {
  if (!c.nextThreshold) return 1;
  return Math.max(0, Math.min(1, c.currentValue / c.nextThreshold));
}

/** Descriptions carry markup such as <em>…</em>. */
const plain = (s: string) => s.replace(/<[^>]+>/g, "");

// Case-folding that works for Turkish İ/ı and English I/i.
const norm = (s: string) => s.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");

/* ---------------------------------------------------------------- */

function LevelDot({ level, size = 12 }: { level: string; size?: number }) {
  if (level === "NONE") return <span className="inline-block shrink-0 rounded-full border border-grey-2 bg-[#3c3c41]" style={{ width: size - 2, height: size - 2 }} />;
  return <img src={miniCrystalUrl(level)} alt="" draggable={false} className="shrink-0" style={{ width: size, height: size }} />;
}

/** The client's blue progress bar with "current / next" in the middle. */
function Bar({ value, max, className = "" }: { value: number; max: number; className?: string }) {
  const grow = useTransition(DURATION.morph, { delay: 0.1 });
  const pct = max ? Math.min(100, (value / max) * 100) : 100;
  return (
    <div className={`relative overflow-hidden border border-[#1e2328] bg-[#010a13]/80 ${className}`}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ ...grow, ease: EASE }}
        className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#005a82] via-[#0397ab] to-[#cdfafa]/80"
      />
      <span className="relative flex h-full items-center justify-center text-[11px] font-bold text-[#f0e6d2] [text-shadow:0_1px_2px_#000]">
        {/* The client writes these without thousands separators. */}
        {max ? `${Math.floor(value)} / ${max}` : Math.floor(value)}
      </span>
    </div>
  );
}

/** The level's points in the card's top-left corner. */
function Points({ c }: { c: Challenge }) {
  if (!c.pointsAwarded) return null;
  const color: Record<string, string> = {
    IRON: "#51484a", BRONZE: "#8c523a", SILVER: "#80989d", GOLD: "#cd8837", PLATINUM: "#4e9996",
    DIAMOND: "#576bce", MASTER: "#9d48e0", GRANDMASTER: "#cd4545", CHALLENGER: "#f4c874",
  };
  return (
    <span
      className="absolute left-0 top-0 h-[34px] w-[48px] pl-[5px] pt-[2px] font-display text-[12px] font-bold text-[#f0e6d2] [text-shadow:0_1px_2px_#000]"
      style={{ background: `linear-gradient(135deg, ${color[c.currentLevel] ?? "#3c3c41"} 50%, transparent 50%)` }}
    >
      {c.pointsAwarded}
    </span>
  );
}

/** A token with the progress ring around it. */
/** `plain`: the capstone look, the token filling its circle with no progress ring (as the client draws it). */
function Token({ c, size, plain = false }: { c: Challenge; size: number; plain?: boolean }) {
  const url = tokenUrl(c);
  const r = size / 2 - 2;
  const len = 2 * Math.PI * r;
  return (
    <span className="relative flex shrink-0 items-center justify-center rounded-full bg-[#010a13]/70" style={{ width: size, height: size }}>
      {!plain && (
      <svg className="absolute inset-0 -rotate-90" width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e2328" strokeWidth={3} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#0ac8b9"
          strokeWidth={3}
          strokeDasharray={len}
          initial={{ strokeDashoffset: len }}
          animate={{ strokeDashoffset: len * (1 - progressOf(c)) }}
          transition={{ duration: DURATION.morph, ease: EASE, delay: 0.1 }}
        />
      </svg>
      )}
      {url && (
        <span className="relative flex" style={{ width: plain ? size : size * 0.8, height: plain ? size : size * 0.8 }}>
          <GameImage src={url} alt="" className={`h-full w-full object-contain ${c.currentLevel === "NONE" ? "opacity-40 grayscale" : ""}`} />
        </span>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------- */

function TitleReward({ title }: { title?: { name: string; level: string } }) {
  if (!title) return null;
  return (
    <span className="flex min-w-0 items-center gap-[5px] text-[12px] text-grey-1" title={t("Title reward")}>
      <img src={challengeArtUrl(`${SHARED}/icon_reward_title.svg`)} alt="" className="h-[14px] w-[14px] shrink-0 opacity-80" />
      <span className="truncate">{title.name}</span>
      <LevelDot level={title.level} />
    </span>
  );
}

function Card({ c, index, title, names }: { c: Challenge; index: number; title?: { name: string; level: string }; names: Names }) {
  const rise = useTransition(DURATION.size, { delay: Math.min(index, 12) * 0.03 });
  const text = names(c);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={rise}
      className="group relative flex h-[196px] flex-col items-center overflow-hidden border border-[#3c3c41] bg-[#1e2328] bg-cover bg-center px-[10px] pt-[14px] text-center transition-colors hover:border-gold-4"
      style={{ backgroundImage: `url(${cardBgUrl(c.currentLevel)})` }}
      title={`${text.description}\n${c.nextThreshold ? `${formatNumber(c.currentValue)} / ${formatNumber(c.nextThreshold)}` : formatNumber(c.currentValue)}`}
    >
      <Points c={c} />
      <Token c={c} size={86} />
      <span className="mt-[8px] line-clamp-1 font-display text-[14px] font-bold text-[#f0e6d2]">{text.name}</span>
      <span className="mt-[2px] line-clamp-3 text-[12px] leading-[16px] text-grey-1">{text.short}</span>
      {title && (
        <span className="absolute inset-x-0 bottom-0 flex h-[26px] items-center border-t border-[#3c3c41] bg-hex-black/60 px-[8px]">
          <TitleReward title={title} />
        </span>
      )}
    </motion.div>
  );
}

type Names = (c: Challenge) => { name: string; short: string; description: string };

function CardGrid({ items, titles, names }: { items: Challenge[]; titles: Map<number, { name: string; level: string }>; names: Names }) {
  return (
    <div className="grid grid-cols-4 gap-[8px]">
      {items.map((c, i) => (
        <Card key={c.id} c={c} index={i} title={titles.get(c.id)} names={names} />
      ))}
    </div>
  );
}

function GroupRow({
  group,
  index,
  byId,
  titles,
  names,
  onOpen,
}: {
  group: Challenge;
  index: number;
  byId: Map<number, Challenge>;
  titles: Map<number, { name: string; level: string }>;
  names: Names;
  onOpen: (id: number) => void;
}) {
  const rise = useTransition(DURATION.size, { delay: Math.min(index, 8) * 0.05 });
  const kids = group.childrenIds.map((id) => byId.get(id)).filter((c): c is Challenge => !!c);
  const subGroups = kids.filter((c) => c.isCapstone);
  const singles = kids.filter((c) => !c.isCapstone);
  return (
    <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={rise} className="border border-[#3c3c41] bg-[#0a1428]/70">
      <div className="relative flex h-[162px] items-center">
        <Points c={group} />
        <span className="flex w-[169px] shrink-0 justify-center">
          <Token c={group} size={136} plain />
        </span>
        <div className="min-w-0 flex-1 pr-[22px]">
          <div className="flex items-center gap-[8px]">
            <img src={challengeArtUrl(`${SHARED}/icon-capstone-light.svg`)} alt="" className="h-[17px] w-[15px]" />
            <span className="truncate font-display text-[19px] font-bold text-[#f0e6d2]">{names(group).name}</span>
            <span className="ml-auto">
              <TitleReward title={titles.get(group.id)} />
            </span>
          </div>
          <Bar value={group.currentValue} max={group.nextThreshold} className="mt-[6px] h-[24px]" />
          <p className="mt-[8px] text-[12px] text-grey-1">
            {subGroups.length ? t("Progress in the challenge groups below:") : t("Progress in the challenges below:")}
          </p>
          {subGroups.length > 0 && (
            <div className="mt-[6px] flex gap-[10px]">
              {subGroups.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpen(s.id)}
                  title={names(s).name}
                  className="rounded-full transition-transform duration-150 hover:scale-110"
                >
                  <Token c={s} size={36} plain />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {singles.length > 0 && (
        <div className="border-t border-[#3c3c41]/60 p-[8px]">
          <CardGrid items={singles} titles={titles} names={names} />
        </div>
      )}
    </motion.section>
  );
}

/* ---------------------------------------------------------------- */

function Ring({ summary, crystal }: { summary?: ChallengeSummary; crystal?: Challenge }) {
  const loaded = !!(summary || crystal);
  const level = summary?.overallChallengeLevel ?? crystal?.currentLevel ?? "NONE";
  const score = summary?.totalChallengeScore ?? crystal?.currentValue ?? 0;
  const from = crystal?.currentThreshold ?? 0;
  const to = crystal?.nextThreshold ?? 0;
  // An empty ring until the client answers (not a full one that then shrinks).
  const frac = !loaded ? 0 : to > from ? Math.min(1, (score - from) / (to - from)) : 1;
  const size = 158;
  const r = size / 2 - 6;
  const len = 2 * Math.PI * r;
  return (
    <div className="relative ml-[47px] flex items-center justify-center rounded-full bg-[#010a13] shadow-[0_0_0_2px_#3c3c41,0_0_24px_#000]" style={{ width: size, height: size }} title={to ? `${formatNumber(score)} / ${formatNumber(to)}` : undefined}>
      <svg className="absolute inset-0 rotate-90" width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1e2328" strokeWidth={6} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#0397ab"
          strokeWidth={6}
          strokeDasharray={len}
          initial={{ strokeDashoffset: len }}
          animate={{ strokeDashoffset: len * (1 - frac) }}
          transition={{ duration: DURATION.morph * 1.5, ease: EASE }}
        />
      </svg>
      <div className="relative flex flex-col items-center">
        {/* Until the client answers, and for players with no level yet, no crystal and no "NONE". */}
        {level !== "NONE" ? <img src={crystalUrl(level)} alt="" draggable={false} className="h-[56px] w-[56px] object-contain" /> : <span className="h-[56px] w-[56px]" />}
        {/* Hidden until the client answers, then faded in: no "0" flashing on every visit. */}
        <motion.span
          initial={false}
          animate={{ opacity: loaded ? 1 : 0, y: loaded ? 0 : 4 }}
          transition={{ duration: DURATION.fade, ease: EASE }}
          className="mt-[2px] font-display text-[24px] font-bold leading-none tracking-[0.04em] text-[#c8aa6e]"
        >
          {loaded ? formatNumber(score) : "\u00a0"}
        </motion.span>
        <motion.span
          initial={false}
          animate={{ opacity: loaded ? 1 : 0 }}
          transition={{ duration: DURATION.fade, ease: EASE, delay: 0.05 }}
          className="mt-[4px] h-[16px] text-[12px] font-bold text-[#f0e6d2]"
        >
          {level !== "NONE" ? tierName(level) : loaded ? t("Unranked") : ""}
        </motion.span>
      </div>
    </div>
  );
}

function CategoryNav({ value, onChange }: { value: CategoryKey; onChange: (k: CategoryKey) => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  return (
    <nav className="mt-[18px] mr-[28px] flex flex-col">
      {CATEGORIES.map((c) => {
        const active = c.key === value;
        return (
          <div key={c.key}>
            {c.key === "LEGACY" && <div className="mb-[8px] mt-[11px] h-px bg-[#3c3c41]" />}
            <button
              type="button"
              onClick={() => onChange(c.key)}
              className={`relative flex h-[47px] w-full items-center gap-[11px] pl-[19px] text-left text-[13px] transition-colors ${active ? "text-[#f0e6d2]" : "text-[#a09b8c] hover:text-[#f0e6d2]"}`}
            >
              {active && (
                <motion.span
                  layoutId={`challenge-category-rail-${rail}`}
                  className="absolute inset-0 border-l-2 border-gold-3 bg-gradient-to-r from-[#1e2328] to-transparent"
                  transition={{ duration: DURATION.size, ease: EASE }}
                />
              )}
              <img src={challengeArtUrl(`${SHARED}/icon_category_${c.icon}.svg`)} alt="" className="relative h-[18px] w-[18px]" />
              <span className="relative">{t(c.label)}</span>
            </button>
          </div>
        );
      })}
    </nav>
  );
}

/* ---------------------------------------------------------------- */

function Challenges() {
  const { data: list } = useLcuQuery<Record<string, Challenge>>("/lol-challenges/v1/challenges/local-player", {
    refetchOn: ["/lol-challenges/v1/challenges/local-player"],
  });
  const { data: categories } = useLcuQuery<Record<string, Challenge>>("/lol-challenges/v1/challenges/category-data");
  const { data: summary } = useLcuQuery<ChallengeSummary>("/lol-challenges/v1/summary-player-data/local-player");
  const { data: allTitles } = useLcuQuery<Record<string, TitleEntry>>("/lol-challenges/v2/titles/all", { retry: false });
  const texts = useChallengeTexts();

  const [category, setCategory] = useSessionState<CategoryKey>("profile.challenges.category", "EXPERTISE");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("group");
  const [levels, setLevels] = useState<Set<string>>(new Set());
  const [openGroup, setOpenGroup] = useState<number | null>(null);
  const fade = useTransition(DURATION.fade);

  const byId = useMemo(() => new Map(Object.values(list ?? {}).map((c) => [c.id, c])), [list]);
  const titles = useMemo(() => {
    const m = new Map<number, { name: string; level: string }>();
    for (const tl of Object.values(allTitles ?? {})) {
      const d = tl.challengeTitleData;
      if (d) m.set(d.challengeId, { name: texts.title(tl.itemId) || tl.name, level: d.level });
    }
    return m;
  }, [allTitles, texts]);
  const names: Names = (c) => {
    const tx = texts.challenge(c.id);
    return { name: tx?.name || c.name, short: plain(tx?.descriptionShort || c.descriptionShort), description: plain(tx?.description || c.description) };
  };

  const meta = CATEGORIES.find((c) => c.key === category)!;
  const progress = categories?.[String(meta.id)];
  const inCategory = useMemo(() => [...byId.values()].filter((c) => c.category === category), [byId, category]);
  const singles = inCategory.filter((c) => !c.isCapstone);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of inCategory) m.set(c.currentLevel, (m.get(c.currentLevel) ?? 0) + 1);
    return m;
  }, [inCategory]);

  const q = norm(query.trim());
  const flat = q !== "" || sort !== "group" || levels.size > 0;
  const shown = useMemo(() => {
    if (!flat) return [];
    const out = singles.filter((c) => {
      if (levels.size && !levels.has(c.currentLevel)) return false;
      if (!q) return true;
      const n = names(c);
      return norm(n.name).includes(q) || norm(n.description).includes(q);
    });
    const cmp: Record<Sort, (a: Challenge, b: Challenge) => number> = {
      group: (a, b) => a.id - b.id,
      level: (a, b) => rankOf(b.currentLevel) - rankOf(a.currentLevel) || progressOf(b) - progressOf(a),
      progress: (a, b) => progressOf(b) - progressOf(a),
      name: (a, b) => names(a).name.localeCompare(names(b).name, "tr"),
    };
    return out.sort(cmp[sort]);
    // `names` reads `texts`, which is in the list.
  }, [flat, singles, levels, q, sort, texts]);

  // Top groups: capstones whose parent is not a capstone of this category.
  const groups = useMemo(
    // The client's order: newest group first, the x10000 "masterpiece" group last.
    () =>
      inCategory
        .filter((c) => c.isCapstone && byId.get(c.parentId)?.category !== category)
        .sort((a, b) => Number(a.id % 100000 >= 10000) - Number(b.id % 100000 >= 10000) || b.id - a.id),
    [inCategory, byId, category],
  );
  // Single challenges outside any group (some Legacy ones).
  const loose = singles.filter((c) => byId.get(c.parentId)?.category !== category);
  const opened = openGroup ? byId.get(openGroup) : undefined;
  const openedParent = opened ? byId.get(opened.parentId) : undefined;

  function pickCategory(k: CategoryKey) {
    setCategory(k);
    setOpenGroup(null);
    setLevels(new Set());
    setQuery("");
  }

  function toggleLevel(l: string) {
    setLevels((s) => {
      const n = new Set(s);
      if (n.has(l)) n.delete(l);
      else n.add(l);
      return n;
    });
  }

  let body: ReactNode;
  let bodyKey: string;
  if (!list) {
    bodyKey = "loading";
    body = (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  } else if (flat) {
    // Typing and level picks update the grid in place; a new sort fades it.
    bodyKey = `flat-${category}-${sort}`;
    body = shown.length ? <CardGrid items={shown} titles={titles} names={names} /> : <p className="py-16 text-center text-[13px] text-grey-2">{t("No challenges match.")}</p>;
  } else if (opened) {
    bodyKey = `open-${opened.id}`;
    body = (
      <div className="flex flex-col gap-[8px]">
        <button
          type="button"
          onClick={() => setOpenGroup(openedParent?.isCapstone && openedParent.category === category ? openedParent.id : null)}
          className="flex w-fit items-center gap-[4px] text-[12px] font-bold uppercase tracking-[0.06em] text-[#cdbe91] transition-colors hover:text-gold-1"
        >
          <ChevronLeft size={14} />
          {openedParent?.isCapstone && openedParent.category === category ? names(openedParent).name : t(meta.label)}
        </button>
        <GroupRow group={opened} index={0} byId={byId} titles={titles} names={names} onOpen={setOpenGroup} />
      </div>
    );
  } else {
    bodyKey = `groups-${category}`;
    body = (
      <div className="flex flex-col gap-[8px]">
        {groups.length > 0 && (
          // The client's heading over a category's capstone groups.
          <h3 className="flex h-[40px] items-center gap-[8px] font-display text-[22px] font-bold text-[#f0e6d2]">
            <img src={challengeArtUrl(`${SHARED}/icon-capstone-light.svg`)} alt="" className="h-[22px] w-[20px]" />
            {t("Capstones")}
            <span aria-hidden className="ml-[8px] h-px flex-1 bg-[#3c3c41]" />
          </h3>
        )}
        {groups.map((g, i) => (
          <GroupRow key={g.id} group={g} index={i} byId={byId} titles={titles} names={names} onOpen={setOpenGroup} />
        ))}
        {loose.length > 0 && <CardGrid items={loose} titles={titles} names={names} />}
      </div>
    );
  }

  return (
    <div className="relative -mx-6 -my-5 flex h-[calc(100vh-118px)] min-h-[560px] overflow-hidden">
      <aside className="w-[236px] shrink-0 pt-[18px]">
        <Ring summary={summary} crystal={categories?.["0"]} />
        <CategoryNav value={category} onChange={pickCategory} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col pl-[21px] pr-[22px]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.header key={category} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} className="pt-[16px]">
            <h2 className="flex items-center gap-[8px] font-display text-[24px] font-bold leading-[30px] text-[#f0e6d2]">
              <img src={challengeArtUrl(`${SHARED}/icon_category_${meta.icon}.svg`)} alt="" className="h-[22px] w-[22px]" />
              {t(meta.label)}
            </h2>
            <p className="-mt-[1px] text-[12px] text-[#a09b8c]">
              {category === "LEGACY" ? t("Challenges from past seasons and events.") : t("Progress in the {category} capstone challenges.", { category: t(meta.label) })}
            </p>
            {progress && <Bar value={progress.currentValue} max={progress.nextThreshold} className="mt-[9px] h-[24px]" />}
          </motion.header>
        </AnimatePresence>
        <div className="mt-[14px] flex items-center gap-[14px] border-b border-[#3c3c41] pb-[10px]">
          <label className="flex h-[31px] w-[158px] items-center gap-[6px] border border-[#785a28] bg-[#010a13] px-[8px] transition-colors focus-within:border-gold-3">
            <Search size={13} className="shrink-0 text-gold-1" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("Search")}
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[13px] text-gold-1 outline-none placeholder:text-grey-2"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="text-grey-2 hover:text-gold-1">
                <X size={12} />
              </button>
            )}
          </label>
          <Select
            value={sort}
            onChange={(v) => setSort(v as Sort)}
            options={SORTS.map((s) => ({ value: s.value, label: t(s.label) }))}
            size="sm"
            className="w-[160px]"
            aria-label={t("Sort")}
          />
          <div className="ml-auto flex items-center gap-[10px]">
            {LEVELS.filter((l) => counts.get(l)).map((l) => {
              const on = levels.has(l);
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => toggleLevel(l)}
                  title={l === "NONE" ? t("Not started") : tierName(l)}
                  className={`flex items-center gap-[4px] text-[12px] transition-[color,opacity] duration-150 ${on ? "text-gold-1" : levels.size ? "text-grey-2 opacity-60 hover:opacity-100" : "text-[#a09b8c] hover:text-gold-1"}`}
                >
                  <LevelDot level={l} />
                  {counts.get(l)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="-mr-[22px] min-h-0 flex-1 overflow-y-auto pb-[16px] pr-[16px] pt-[10px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={bodyKey} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
              {body}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export default function ProfileChallenges() {
  return (
    <RequiresClient fallbackHeader={<PageHeader title={t("Challenges")} subtitle={t("Your challenges, as the client shows them.")} />}>
      <Challenges />
    </RequiresClient>
  );
}
