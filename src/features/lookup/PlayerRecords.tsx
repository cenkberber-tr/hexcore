// Notable stats in the matches the dashboard counts (like League of Graphs' records):
// the best (or most) of something in one match, each opening that match in the list below.
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trophy } from "lucide-react";
import { ChampionIcon, useQueueName } from "@/components/league";
import { Spinner } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { MORPH_DURATION, MorphDialog, MorphDialogHeader, MorphSource, useMorph, type Morph } from "@/components/MorphDialog";
import { decimal, duration, formatNumber } from "@/lib/format";
import type { MatchGame } from "@/lib/types";
import { localeTag, t, tk } from "@/i18n";

/**
 * Summoner's Rift (Classic games): CS, CS per minute, vision, turrets and fastest wins only mean
 * something there. By game mode, since some sources leave the map id at 11 for every game.
 */
const isRift = (g: MatchGame) => (g.gameMode || "").toUpperCase() === "CLASSIC" && g.queueId !== 1700;
const minutes = (g: MatchGame) => Math.max(1, g.gameDuration / 60);
const cs = (g: MatchGame) => {
  const s = g.participants[0]!.stats;
  return s.totalMinionsKilled + s.neutralMinionsKilled;
};
const kdaRatio = (g: MatchGame) => {
  const s = g.participants[0]!.stats;
  return (s.kills + s.assists) / Math.max(1, s.deaths);
};
const multi = (g: MatchGame) => {
  const s = g.participants[0]!.stats;
  return (s.pentaKills ?? 0) > 0 ? 5 : (s.quadraKills ?? 0) > 0 ? 4 : (s.tripleKills ?? 0) > 0 ? 3 : (s.doubleKills ?? 0) > 0 ? 2 : 0;
};
const MULTI_LABEL: Record<number, string> = { 2: tk("Double kill"), 3: tk("Triplekill"), 4: tk("Quadrakill"), 5: tk("Pentakill") };

interface RecordDef {
  id: string;
  label: string;
  /** Which matches count (default: all). */
  applies?: (g: MatchGame) => boolean;
  /** Bigger is better, unless `lowest`. */
  value: (g: MatchGame) => number;
  lowest?: boolean;
  show: (v: number, g: MatchGame) => string;
}

const RECORDS: RecordDef[] = [
  { id: "kills", label: tk("Most kills"), value: (g) => g.participants[0]!.stats.kills, show: (v) => String(v) },
  { id: "assists", label: tk("Most assists"), value: (g) => g.participants[0]!.stats.assists, show: (v) => String(v) },
  { id: "deaths", label: tk("Most deaths"), value: (g) => g.participants[0]!.stats.deaths, show: (v) => String(v) },
  {
    id: "kda",
    label: tk("Best KDA"),
    value: kdaRatio,
    show: (v, g) => {
      const s = g.participants[0]!.stats;
      return `${decimal(v, 1)} (${s.kills}/${s.deaths}/${s.assists})`;
    },
  },
  { id: "multi", label: tk("Biggest multi-kill"), value: multi, show: (v) => t(MULTI_LABEL[v] ?? "") },
  { id: "damage", label: tk("Most damage to champions"), value: (g) => g.participants[0]!.stats.totalDamageDealtToChampions, show: (v) => formatNumber(v) },
  {
    id: "dpm",
    label: tk("Most damage per minute"),
    value: (g) => g.participants[0]!.stats.totalDamageDealtToChampions / minutes(g),
    show: (v) => formatNumber(Math.round(v)),
  },
  { id: "gold", label: tk("Most gold"), value: (g) => g.participants[0]!.stats.goldEarned, show: (v) => formatNumber(v) },
  { id: "cs", label: tk("Most CS"), applies: isRift, value: cs, show: (v) => String(v) },
  { id: "csm", label: tk("Best CS per minute"), applies: (g) => isRift(g) && g.gameDuration >= 15 * 60, value: (g) => cs(g) / minutes(g), show: (v) => decimal(v, 1) },
  { id: "vision", label: tk("Best vision score"), applies: isRift, value: (g) => g.participants[0]!.stats.visionScore, show: (v) => String(v) },
  { id: "turrets", label: tk("Most damage to turrets"), applies: isRift, value: (g) => g.participants[0]!.stats.damageDealtToTurrets ?? 0, show: (v) => formatNumber(v) },
  { id: "longest", label: tk("Longest match"), value: (g) => g.gameDuration, show: (v) => duration(v) },
  {
    id: "fastestWin",
    label: tk("Fastest win"),
    applies: (g) => g.participants[0]!.stats.win && isRift(g),
    value: (g) => g.gameDuration,
    lowest: true,
    show: (v) => duration(v),
  },
];

interface Found {
  def: RecordDef;
  game: MatchGame;
  value: number;
}

/** The record for each kind, from games that were played out (remakes and very short games left out). */
export function findRecords(games: MatchGame[]): Found[] {
  const played = games.filter((g) => g.gameDuration >= 300 && g.participants[0]);
  const out: Found[] = [];
  for (const def of RECORDS) {
    let best: Found | null = null;
    for (const g of played) {
      if (def.applies && !def.applies(g)) continue;
      const v = def.value(g);
      if (!Number.isFinite(v) || (!def.lowest && v <= 0)) continue;
      // Ties: the most recent match.
      if (!best || (def.lowest ? v < best.value : v > best.value) || (v === best.value && g.gameCreation > best.game.gameCreation)) {
        best = { def, game: g, value: v };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

/** The best `n` matches for one record, best first (ties: the most recent). */
export function rankRecord(games: MatchGame[], def: RecordDef, n: number): { game: MatchGame; value: number }[] {
  return games
    .filter((g) => g.gameDuration >= 300 && g.participants[0] && (!def.applies || def.applies(g)))
    .map((g) => ({ game: g, value: def.value(g) }))
    .filter(({ value }) => Number.isFinite(value) && (def.lowest || value > 0))
    .sort((a, b) => (def.lowest ? a.value - b.value : b.value - a.value) || b.game.gameCreation - a.game.gameCreation)
    .slice(0, n);
}

/**
 * Notable stats in the matches the dashboard counts (its queue and period); one opens its full list.
 * A match picked there that the history hasn't loaded yet keeps the dialog open with "Loading
 * match…" on its row; the dialog closes once the match is in, and the list scrolls to it.
 */
export function PlayerRecords({
  games,
  scopeLabel,
  onOpenMatch,
  openingMatchId,
}: {
  games: MatchGame[];
  scopeLabel: string;
  onOpenMatch?: (g: MatchGame) => void;
  /** A match asked for through `onOpenMatch` that the history is still loading. */
  openingMatchId?: number | null;
}) {
  const queueName = useQueueName();
  const records = useMemo(() => findRecords(games), [games]);
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(localeTag(), { day: "numeric", month: "short", year: "numeric" }), []);
  // The stats page: open on one stat, its best matches listed.
  const [openId, setOpenId] = useState<string | null>(null);
  const morph = useMorph();
  // The match picked in the dialog, while the history pages back to it.
  const [pending, setPending] = useState<{ id: number; seen: boolean } | null>(null);
  const close = () => {
    morph.hide();
    setPending(null);
  };
  useEffect(() => {
    if (!pending) return;
    if (openingMatchId === pending.id) {
      if (!pending.seen) setPending({ id: pending.id, seen: true });
      return;
    }
    // Loaded (it was loading, now it isn't), or it never needed loading: close a moment after
    // the click so a load that is just starting gets the chance to show.
    if (pending.seen) {
      close();
      return;
    }
    const timer = window.setTimeout(close, 250);
    return () => window.clearTimeout(timer);
  }, [pending, openingMatchId]);
  const openOn = (id: string) => {
    setOpenId(id);
    morph.show();
  };
  if (records.length === 0) return null;
  return (
    <>
    <RecordsDialog
      morph={morph}
      games={games}
      records={records}
      current={openId ?? records[0]!.def.id}
      onPick={setOpenId}
      scopeLabel={scopeLabel}
      onClose={close}
      openingId={pending?.id ?? null}
      onOpenMatch={
        onOpenMatch &&
        ((g) => {
          if (pending) return;
          setPending({ id: g.gameId, seen: false });
          onOpenMatch(g);
        })
      }
    />
    {/* The panel grows into the dialog and shrinks back into it. */}
    <MorphSource morph={morph} frameClassName="lol-panel flex flex-col" contentClassName="flex flex-col">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-hex-line px-4">
              <h2 className="lol-eyebrow flex items-center gap-1.5">
                <Trophy size={12} /> {t("Notable stats")}
              </h2>
              <span className="flex items-center gap-3">
                <span className="text-[11px] text-grey-faint">{scopeLabel}</span>
                <button className="lol-btn-ghost lol-btn-sm" onClick={() => openOn(records[0]!.def.id)}>
                  {t("See all")}
                </button>
              </span>
            </div>
            {/* Compact: one line per stat (icon, what, value), the match under it in small type. */}
            <div className="grid grid-cols-2 gap-px bg-hex-line/60 lg:grid-cols-3 2xl:grid-cols-4">
              {records.map(({ def, game, value }) => (
                <button
                  key={def.id}
                  type="button"
                  onClick={() => openOn(def.id)}
                  title={t("See the best matches for this stat")}
                  className="group flex items-center gap-2.5 bg-hex-panel px-3 py-1.5 text-left transition-colors hover:bg-hex-raised"
                >
                  <ChampionIcon id={game.participants[0]!.championId} size={26} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[10px] uppercase tracking-wider text-grey-faint">{t(def.label)}</span>
                      <span className="shrink-0 text-[13px] font-semibold tabular-nums text-gold-1">{def.show(value, game)}</span>
                    </span>
                    <span className="block truncate text-[10px] text-grey-2">
                      {queueName(game.queueId, game.gameMode, game.gameType)} · {dateFmt.format(new Date(game.gameCreation))}
                    </span>
                  </span>
                </button>
              ))}
              {/* Empty cells after the last stat keep the grid's background even. */}
              {Array.from({ length: (3 - (records.length % 3)) % 3 }, (_, i) => (
                <span key={`pad${i}`} className="hidden bg-hex-panel lg:block 2xl:hidden" />
              ))}
              {Array.from({ length: (4 - (records.length % 4)) % 4 }, (_, i) => (
                <span key={`pad4${i}`} className="hidden bg-hex-panel 2xl:block" />
              ))}
              {records.length % 2 === 1 && <span className="bg-hex-panel lg:hidden" />}
            </div>
    </MorphSource>
    </>
  );
}

/**
 * Every stat on one screen: the stats down the left, the chosen one's best 20 matches on the
 * right (the best, then the second, the third…). A match opens it in the list. The dialog's frame
 * shares a layout id with the panel, so it opens out of the panel and closes back into it.
 */
function RecordsDialog({
  morph,
  games,
  records,
  current,
  onPick,
  scopeLabel,
  onClose,
  openingId,
  onOpenMatch,
}: {
  morph: Morph;
  games: MatchGame[];
  records: Found[];
  current: string;
  onPick: (id: string) => void;
  scopeLabel: string;
  onClose: () => void;
  /** The match being loaded before the dialog closes onto it. */
  openingId: number | null;
  onOpenMatch?: (g: MatchGame) => void;
}) {
  const reduceMotion = useReduceMotion();
  const queueName = useQueueName();
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(localeTag(), { day: "numeric", month: "short", year: "numeric" }), []);
  const def = (records.find((r) => r.def.id === current) ?? records[0]!).def;
  const open = morph.open;
  const ranked = useMemo(() => (open ? rankRecord(games, def, 20) : []), [open, games, def]);
  const listRef = useRef<HTMLDivElement | null>(null);
  // Another stat starts its list from the top.
  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [def.id]);
  return (
    <MorphDialog morph={morph} onClose={onClose} label={t("Notable stats")}>
              <MorphDialogHeader icon={<Trophy size={14} className="text-gold-2" />} title={t("Notable stats")} extra={scopeLabel} onClose={onClose} />
              <div className="flex min-h-0 flex-1">
                <div className="w-[260px] shrink-0 overflow-y-auto border-r border-hex-line">
                  {records.map(({ def: d, game, value }, i) => (
                    <motion.button
                      key={d.id}
                      type="button"
                      onClick={() => onPick(d.id)}
                      initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.22, delay: reduceMotion ? 0 : MORPH_DURATION * 0.55 + i * 0.02, ease: EASE }}
                      className={`relative flex w-full items-center gap-2 border-b border-hex-line/50 px-3 py-2 text-left transition-colors ${
                        d.id === def.id ? "" : "hover:bg-hex-raised"
                      }`}
                    >
                      {/* The highlight slides to the picked stat. */}
                      {d.id === def.id && (
                        <motion.span
                          layoutId={`${morph.layoutId}-pick`}
                          transition={{ duration: 0.25, ease: EASE }}
                          className="absolute inset-0 bg-gold-6/50"
                        />
                      )}
                      <span className="relative">
                        <ChampionIcon id={game.participants[0]!.championId} size={22} />
                      </span>
                      <span className="relative min-w-0 flex-1 truncate text-[11px] uppercase tracking-wider text-grey-1">{t(d.label)}</span>
                      <span className="relative shrink-0 text-[12px] font-semibold tabular-nums text-gold-1">{d.show(value, game)}</span>
                    </motion.button>
                  ))}
                </div>
                <div ref={listRef} className="min-w-0 flex-1 overflow-y-auto">
                  {/* Above the rows (champion icons are positioned) so nothing scrolls over it. */}
                  <div className="sticky top-0 z-10 border-b border-hex-line bg-hex-panel px-4 py-2 text-[13px] font-semibold text-gold-1">
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={def.id}
                        className="block"
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.15, ease: EASE }}
                      >
                        {t(def.label)}
                      </motion.span>
                    </AnimatePresence>
                  </div>
                  {/* Keyed on the stat: a new pick brings its rows in one after another. */}
                  <div key={def.id}>
                    {ranked.map(({ game, value }, i) => {
                      const s = game.participants[0]!.stats;
                      const opening = openingId === game.gameId;
                      return (
                        <motion.button
                          key={game.gameId}
                          type="button"
                          disabled={!onOpenMatch || (openingId !== null && !opening)}
                          onClick={() => onOpenMatch?.(game)}
                          title={onOpenMatch ? t("Show this match") : undefined}
                          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: openingId !== null && !opening ? 0.5 : 1, y: 0 }}
                          transition={{ duration: 0.22, delay: reduceMotion ? 0 : Math.min(i, 12) * 0.025, ease: EASE }}
                          className={`relative grid w-full grid-cols-[32px_30px_minmax(0,1fr)_90px_110px] items-center gap-3 overflow-hidden border-b border-hex-line/50 px-4 py-2 text-left text-[12.5px] tabular-nums transition-colors hover:bg-hex-raised disabled:cursor-default ${
                            opening ? "bg-hex-raised" : ""
                          }`}
                        >
                          {opening && !reduceMotion && (
                            <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[record-scan_1.1s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-gold-3/15 to-transparent" />
                          )}
                          <span className={`font-display font-bold ${i === 0 ? "text-gold-1" : "text-gold-3"}`}>{i + 1}</span>
                          <ChampionIcon id={game.participants[0]!.championId} size={28} />
                          <span className="min-w-0">
                            <span className="block truncate text-gold-1">{queueName(game.queueId, game.gameMode, game.gameType)}</span>
                            <span className="block text-[11px] text-grey-faint">{dateFmt.format(new Date(game.gameCreation))}</span>
                          </span>
                          <span className={s.win ? "text-win" : "text-loss"}>
                            {s.kills}/{s.deaths}/{s.assists}
                          </span>
                          <AnimatePresence mode="wait" initial={false}>
                            {opening ? (
                              <motion.span
                                key="loading"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                className="flex items-center justify-end gap-1.5 whitespace-nowrap text-[11px] text-gold-2"
                              >
                                <Spinner size={11} />
                                {t("Loading match…")}
                              </motion.span>
                            ) : (
                              <motion.span
                                key="value"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                className="text-right text-[14px] font-semibold text-gold-1"
                              >
                                {def.show(value, game)}
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              </div>
    </MorphDialog>
  );
}
