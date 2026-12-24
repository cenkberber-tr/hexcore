// The end-of-game screen's advanced details, as in the client: Stats (every player's numbers in
// sections that fold), Graphs (bars for the stats ticked on the left) and Runes (RunesTab.tsx).
//
// Motion: the rail slides between the tabs, sections fold open and closed, and the bars grow and
// move to the ticked stats.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Collapse, DURATION, EASE, FadeSwitch, useTransition } from "@/components/motion";
import { RoundChampionIcon } from "@/components/league";
import { Checkbox } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { availableGroups, axisTicks, GRAPH_GROUPS, STAT_GROUPS, type PostGame, type PostPlayer, type StatGroup } from "@/lib/postGame";
import { t } from "@/i18n";
import { hasRunes, RunesTab } from "./RunesTab";

const CYAN = "#0a96aa";
const RED = "#be1e37";
const LOCAL = "#fabe0a";

interface Column {
  player: PostPlayer;
  mine: boolean;
  team: string;
}

const columnsOf = (g: PostGame): Column[] => g.teams.flatMap((x) => x.players.map((player) => ({ player, mine: x.mine, team: x.key })));
const nameOf = (p: PostPlayer) => (p.tag ? `${p.name}#${p.tag}` : p.name);
const edgeOf = (c: Column) => (c.player.local ? LOCAL : c.mine ? CYAN : RED);

// ---------------------------------------------------------------------------
// Stats

/** The columns' centres: ten players sit 74px apart, Arena's share the same width. */
const FIRST = 319;
const LAST = 985;

export function StatsTab({ game }: { game: PostGame }) {
  const groups = useMemo(() => availableGroups(STAT_GROUPS, game), [game]);
  const cols = useMemo(() => columnsOf(game), [game]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const pitch = cols.length > 1 ? (LAST - FIRST) / (cols.length - 1) : 0;
  const x = (i: number) => FIRST + i * pitch;
  // One column has no pitch: give it the full icon size.
  const icon = cols.length > 1 ? Math.max(12, Math.min(32, pitch - 4)) : 32;
  const value = (p: PostPlayer, key: string) =>
    key === "kda" ? `${p.stats.kills ?? 0}/${p.stats.deaths ?? 0}/${p.stats.assists ?? 0}` : formatNumber(p.stats[key] ?? 0);
  const toggle = (label: string) =>
    setClosed((s) => {
      const next = new Set(s);
      if (!next.delete(label)) next.add(label);
      return next;
    });
  return (
    <div className="flex h-full flex-col">
      <div className="relative h-[46px] shrink-0">
        {game.teams.map((team) => {
          const at = cols.flatMap((c, i) => (c.team === team.key ? [i] : []));
          return (
            <span
              key={team.key}
              aria-hidden
              className="absolute top-[18px] h-[2px]"
              style={{ left: x(at[0] ?? 0), width: x(at[at.length - 1] ?? 0) - x(at[0] ?? 0), background: team.mine ? CYAN : RED }}
            />
          );
        })}
        {cols.map((c, i) => (
          <span key={i} title={nameOf(c.player)} className="absolute rounded-full" style={{ left: x(i) - icon / 2, top: 19 - icon / 2, boxShadow: `0 0 0 2px ${edgeOf(c)}` }}>
            <RoundChampionIcon id={c.player.championId} size={icon} ring={0} />
          </span>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-[16px]" style={{ scrollbarGutter: "stable" }}>
        {groups.map((g) => {
          const open = !closed.has(g.label);
          return (
            <section key={g.label} className="ml-[48px] w-[976px]">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => toggle(g.label)}
                className="mt-[4px] flex h-[24px] w-full items-center gap-[10px] bg-[#1e2328]/80 px-[12px] text-left font-display text-[12px] font-bold uppercase tracking-[0.075em] text-gold-soft transition-colors duration-150 hover:bg-[#1e2328]"
              >
                <span aria-hidden className={`h-0 w-0 shrink-0 border-x-[3.5px] border-t-[5px] border-x-transparent border-t-[#a09b8c] transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
                {t(g.label)}
              </button>
              <Collapse open={open}>
                {g.rows.map((r) => (
                  <div key={r.key} className="relative h-[26px] text-[12px] leading-[26px] transition-colors duration-100 hover:bg-teal-1/[0.05]">
                    <span className="absolute left-[16px] w-[218px] truncate text-[#a09b8c]" title={t(r.label)}>
                      {t(r.label)}
                    </span>
                    {cols.map((c, i) => (
                      <span
                        key={i}
                        className={`absolute -translate-x-1/2 whitespace-nowrap tabular-nums ${c.player.local ? "text-[#fabe0a]" : "text-gold-1"} ${cols.length > 10 ? "text-[9px]" : ""}`}
                        style={{ left: x(i) - 48 }}
                      >
                        {value(c.player, r.key)}
                      </span>
                    ))}
                  </div>
                ))}
              </Collapse>
            </section>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Graphs

const MAX_PICKED = 6;
const BLUES = ["#1ba9bd", "#098c9e", "#06535d", "#04434a"];
const REDS = ["#ec2040", "#be1e37", "#8c1728", "#721220"];
const PLOT_W = 630;
const TEAM_GAP = 16;
const AXIS_LEFT = 42;

/** You first, then your team, then the others: the client's order in the graph. */
const graphOrder = (cols: Column[]) => [...cols].sort((a, b) => rankOf(a) - rankOf(b));
const rankOf = (c: Column) => (c.player.local ? 0 : c.mine ? 1 : 2);

function Chart({ cols, picked, labels }: { cols: Column[]; picked: string[]; labels: Map<string, string> }) {
  const [hover, setHover] = useState<string | null>(null);
  const move = useTransition(DURATION.size);
  const ordered = useMemo(() => graphOrder(cols), [cols]);
  const gaps = ordered.filter((c, i) => i > 0 && c.team !== ordered[i - 1]!.team).length;
  const plotH = Math.max(530, ordered.length * 44 + gaps * TEAM_GAP);
  const step = (plotH - gaps * TEAM_GAP) / Math.max(1, ordered.length);
  const band = step * 0.6;
  const max = Math.max(0, ...ordered.flatMap((c) => picked.map((k) => c.player.stats[k] ?? 0)));
  const ticks = axisTicks(max);
  const px = (v: number) => (max > 0 ? (v / max) * PLOT_W : 0);
  const bar = Math.min(30, band / Math.max(1, picked.length));
  let gap = 0;
  return (
    <div className="relative shrink-0" style={{ width: AXIS_LEFT + PLOT_W + 64, height: plotH + 46 }}>
      <div className="absolute inset-x-0 top-0 h-[20px] text-center text-[12px] text-white">
        <AnimatePresence>
          {hover && (
            <motion.span key={hover} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.micro, ease: EASE }} className="absolute inset-x-0">
              {t(labels.get(hover) ?? hover)}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="absolute top-[20px] border-b border-l border-[#04434a]" style={{ left: AXIS_LEFT, width: PLOT_W, height: plotH }}>
        {ticks.map((v) => (
          <span key={v} aria-hidden className="absolute inset-y-0 w-px bg-[#04434a]" style={{ left: px(v) }}>
            <span className="absolute left-1/2 top-[calc(100%+6px)] -translate-x-1/2 whitespace-nowrap text-[11px] tabular-nums text-[#7c7a74]">{formatNumber(v)}</span>
          </span>
        ))}
      </div>
      {ordered.map((c, i) => {
        if (i > 0 && c.team !== ordered[i - 1]!.team) gap += TEAM_GAP;
        const top = 20 + gap + i * step + (step - band) / 2;
        const inset = (band - bar * picked.length) / 2;
        return (
          <div key={c.player.puuid || i} className="absolute left-0" style={{ top, height: band }}>
            <span title={nameOf(c.player)} className="absolute left-[6px] rounded-full" style={{ top: band / 2 - 14, boxShadow: `0 0 0 2px ${edgeOf(c)}` }}>
              <RoundChampionIcon id={c.player.championId} size={28} ring={0} />
            </span>
            <AnimatePresence initial={false}>
              {picked.map((k, n) => {
                const v = c.player.stats[k] ?? 0;
                return (
                  <motion.span
                    key={k}
                    onMouseEnter={() => setHover(k)}
                    onMouseLeave={() => setHover(null)}
                    initial={{ width: 0, top: inset + n * bar, height: bar, opacity: 1 }}
                    animate={{ width: px(v), top: inset + n * bar, height: bar, opacity: 1 }}
                    exit={{ width: 0, opacity: 0 }}
                    transition={move}
                    className="absolute block"
                    style={{ left: AXIS_LEFT + 1, background: (c.mine ? BLUES : REDS)[n % 4] }}
                  >
                    {hover === k && <span className="pointer-events-none absolute left-[calc(100%+6px)] top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] tabular-nums text-white">{formatNumber(v)}</span>}
                  </motion.span>
                );
              })}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

export function GraphsTab({ game }: { game: PostGame }) {
  const groups = useMemo<StatGroup[]>(() => availableGroups(GRAPH_GROUPS, game), [game]);
  const cols = useMemo(() => columnsOf(game), [game]);
  const labels = useMemo(() => new Map(groups.flatMap((g) => g.rows.map((r) => [r.key, r.label] as const))), [groups]);
  const [picked, setPicked] = useState<string[]>(() => (groups[0] ? [groups[0].rows[0]!.key] : []));
  const toggle = (key: string) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : p.length < MAX_PICKED ? [...p, key] : p));
  // A group's own box ticks that group alone, or clears the group's rows.
  const toggleGroup = (g: StatGroup, on: boolean) =>
    setPicked((p) => (on ? g.rows.slice(0, MAX_PICKED).map((r) => r.key) : p.filter((k) => !g.rows.some((r) => r.key === k))));
  return (
    <div className="flex h-full">
      <div className="ml-[29px] w-[236px] shrink-0 overflow-y-auto pb-[16px] tracking-[0.04em]" style={{ scrollbarGutter: "stable" }}>
        {groups.map((g) => (
          <div key={g.label} className="mb-[2px]">
            <div className="flex min-h-[27px] items-center [&_label]:text-gold-soft">
              <Checkbox checked={g.rows.some((r) => picked.includes(r.key))} onChange={(on) => toggleGroup(g, on)} label={t(g.label)} />
            </div>
            {g.rows.map((r) => {
              const full = picked.length >= MAX_PICKED && !picked.includes(r.key);
              return (
                <div key={r.key} className={`ml-[10px] flex min-h-[27px] items-center transition-opacity duration-150 ${full ? "pointer-events-none opacity-40" : ""}`}>
                  <Checkbox checked={picked.includes(r.key)} onChange={() => toggle(r.key)} label={t(r.label)} />
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden pl-[6px]">
        <Chart cols={cols} picked={picked} labels={labels} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function AdvancedDetails({ game }: { game: PostGame }) {
  const [tab, setTab] = useState<"stats" | "graphs" | "runes">("stats");
  const slide = useTransition(0.28);
  // The rail is measured, not a shared layoutId: with Reduce motion on, a view holding one was
  // seen to stay mounted (and invisible) after its exit.
  const list = useRef<HTMLDivElement>(null);
  const [rail, setRail] = useState<{ x: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const on = list.current?.querySelector<HTMLElement>("[aria-selected=true]");
    if (on) setRail({ x: on.offsetLeft, width: on.offsetWidth });
  }, [tab]);
  const tabs = [
    { id: "stats" as const, label: t("Stats") },
    { id: "graphs" as const, label: t("Graphs") },
    ...(hasRunes(game) ? [{ id: "runes" as const, label: t("Runes") }] : []),
  ];
  return (
    <div className="flex h-full flex-col">
      <div ref={list} className="relative ml-[44px] flex h-[52px] shrink-0 items-center gap-[24px] pt-[8px]" role="tablist">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={`h-[28px] font-display text-[12px] font-bold tracking-[0.025em] transition-colors duration-150 ${tab === x.id ? "text-gold-1" : "text-[#a09b8c] hover:text-gold-1"}`}
          >
            {x.label}
          </button>
        ))}
        {rail && <motion.span aria-hidden initial={false} animate={rail} transition={slide} className="absolute left-0 top-[42px] h-px bg-[linear-gradient(90deg,transparent,rgb(var(--gold-2))_15%,rgb(var(--gold-2))_85%,transparent)]" />}
      </div>
      {/* Clipped: the new tab's short rise never makes a scrollbar. */}
      <div className="min-h-0 flex-1 overflow-clip">
        <FadeSwitch id={tab} className="h-full">
          {tab === "stats" ? <StatsTab game={game} /> : tab === "graphs" ? <GraphsTab game={game} /> : <RunesTab game={game} />}
        </FadeSwitch>
      </div>
    </div>
  );
}
