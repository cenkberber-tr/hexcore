// The Collection's scrolling grid: headed groups of tiles, laid out like the client's. Only the
// rows in view are drawn, since a tab can hold thousands of things.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";
import { layoutRows, type ItemGroup } from "@/lib/collectionGroups";
import { gemOf, RARITY_RANK } from "@/lib/skinGroups";

const ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images";
const GEM_BY_RANK = new Map(Object.entries(RARITY_RANK).map(([id, rank]) => [rank, gemOf(id)]));

/** A jump to a rarity's group; a new object for each press. */
export type Jump = { tier: number } | null;

export function GroupedGrid<T extends { id: number }>({
  groups,
  cols,
  rowHeight,
  headHeight,
  counts,
  totals = false,
  foreign = false,
  jump = null,
  jumped,
  tile,
}: {
  groups: ItemGroup<T>[];
  cols: number;
  rowHeight: number;
  headHeight: number;
  /** "owned / available" beside each heading, and the whole number after it. */
  counts: boolean;
  totals?: boolean;
  /** The headings are names (champions, teams), not words of the app's language. */
  foreign?: boolean;
  jump?: Jump;
  /** The last jump made, so a new grid doesn't make it again. */
  jumped?: MutableRefObject<Jump>;
  tile: (item: T) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 800 });
  const { rows, height } = useMemo(() => layoutRows(groups, cols, rowHeight, headHeight), [groups, cols, rowHeight, headHeight]);
  const fade = useTransition(DURATION.fade);
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    // Whole steps, so scrolling doesn't draw again at every pixel.
    const top = Math.floor(el.scrollTop / 80) * 80;
    setView((v) => (v.top === top && v.height === el.clientHeight ? v : { top, height: el.clientHeight }));
  }, []);
  useLayoutEffect(() => {
    measure();
    const seen = new ResizeObserver(measure);
    if (box.current) seen.observe(box.current);
    return () => seen.disconnect();
  }, [measure]);
  // A rarity button: its group to the top.
  useEffect(() => {
    if (!jump || !jumped || jumped.current === jump || !box.current) return;
    const row = rows.find((r) => r.kind === "head" && r.group.tier === jump.tier);
    if (!row) return;
    jumped.current = jump;
    box.current.scrollTop = row.top;
    measure();
  }, [jump, jumped, rows, measure]);
  const drawn = rows.filter((r) => r.top + r.height > view.top - 240 && r.top < view.top + view.height + 320);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={fade} className="h-full">
      <div
        ref={box}
        data-keep-scroll="collection"
        onScroll={measure}
        className="h-full overflow-y-auto overflow-x-hidden"
        style={{ scrollbarGutter: "stable", maskImage: "linear-gradient(180deg, transparent 0, #000 1%, #000 99%, transparent)", WebkitMaskImage: "linear-gradient(180deg, transparent 0, #000 1%, #000 99%, transparent)" }}
      >
        <div className="relative" style={{ height }}>
          {drawn.map((r) =>
            r.kind === "head" ? (
              <div key={`h:${r.group.key}`} className="absolute left-0 w-[753px] max-w-full" style={{ top: r.top, height: r.height }}>
                <GroupHeading group={r.group} first={r.first} counts={counts} totals={totals} foreign={foreign} />
              </div>
            ) : (
              <div key={`r:${r.key}`} className="absolute left-0 flex" style={{ top: r.top, height: r.height }}>
                {r.items.map((i) => (
                  <div key={i.id} className="contents">
                    {tile(i)}
                  </div>
                ))}
              </div>
            ),
          )}
        </div>
      </div>
    </motion.div>
  );
}

function GroupHeading<T>({ group, first, counts, totals, foreign }: { group: ItemGroup<T>; first: boolean; counts: boolean; totals: boolean; foreign: boolean }) {
  // Esports and champion names aren't Turkish words: no "İ" in their capitals.
  const lang = foreign && (group.event || !/\d{4}$/.test(group.title)) ? "en" : undefined;
  const ornament = <img src={`${ART}/grid/esport-event-name-decorator.png`} alt="" className="h-[16px]" />;
  const gem = group.tier ? GEM_BY_RANK.get(group.tier) : undefined;
  return (
    <>
      {group.major && !first && <div className="mb-[8px] h-px w-full bg-[#1b292a]" />}
      {group.event ? (
        <div className={`flex flex-col items-center justify-center gap-[6px] ${group.note ? "h-[108px]" : "h-[92px]"}`}>
          <div className="flex items-center gap-[12px]">
            {ornament}
            <h3 lang={lang} className="font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">
              {group.title}
            </h3>
            {ornament}
          </div>
          {group.note && <p className="line-clamp-3 px-[20px] text-center text-[14px] leading-[20px] tracking-[0.025em] text-[#a09b8c]">{group.note}</p>}
        </div>
      ) : (
        <div className="flex items-baseline px-[8px] pt-[8px]">
          {gem && <img src={gem} alt="" className="mr-[8px] h-[20px] w-[20px] shrink-0 self-center object-contain" />}
          {group.title && (
            <h3 lang={lang} className={`truncate pr-[32px] font-display font-bold uppercase leading-[22px] text-gold-1 ${group.major ? "text-[18px] tracking-[0.05em]" : "text-[14px] tracking-[0.075em]"}`}>
              {group.title}
            </h3>
          )}
          {counts && (
            <span
              className={`shrink-0 bg-gradient-to-b from-gold-soft via-gold-2 to-gold-4 bg-clip-text pr-[4px] font-display font-bold italic tracking-[0.075em] text-transparent ${group.major ? "text-[16px]" : "text-[14px]"}`}
            >
              {group.owned} / {group.available}
              {totals && <span className="pl-[8px]">({group.total})</span>}
            </span>
          )}
        </div>
      )}
    </>
  );
}
