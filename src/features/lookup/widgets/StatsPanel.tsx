// Win rate, KDA and averages; roles or picked augments; the last games as a chart.
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { animate, motion } from "framer-motion";
import { Collapse, EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { GameImage, Panel } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useGameData } from "@/lib/gameData";
import { augmentLabel, type ClientAugment } from "@/lib/augments";
import { lcuAssetUrl, rankEmblemUrl } from "@/lib/assets";
import { duration, formatDecimal, formatNumber, formatRank } from "@/lib/format";
import { type AverageTierInfo } from "@/lib/externalProfile";
import { type PlayerProfileSummary, type RoleStat } from "@/lib/playerProfileAnalytics";
import type { MatchGame } from "@/lib/types";
import { formatPercent } from "@/lib/statNames";
import { t } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { TIER_COLOR } from "@/features/lookup/widgets/ranks";

const WIN = "#0acbe6";
const LOSS_RED = "#e2524d";
/** A number that counts from its previous value to the new one (filters and scopes switching). */
function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const reduceMotion = useReduceMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const formatRef = useRef(format);
  formatRef.current = format;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduceMotion || shown.current === value) {
      shown.current = value;
      el.textContent = formatRef.current(value);
      return;
    }
    const controls = animate(shown.current, value, {
      duration: 0.55,
      ease: EASE,
      onUpdate: (v) => {
        shown.current = v;
        el.textContent = formatRef.current(v);
      },
    });
    return () => controls.stop();
  }, [value, reduceMotion]);
  // The text is written by the effect only, so React never fights the animation over it.
  return <span ref={ref} className="tabular-nums" />;
}
/** Win-rate gauge: a ring that fills to the win rate, the win colour from 50 % up and red below. */
function WinRateRing({ winRate, size = 92 }: { winRate: number; size?: number }) {
  const reduceMotion = useReduceMotion();
  const stroke = 7;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, winRate));
  const good = pct >= 50;
  const color = good ? WIN : LOSS_RED;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        {/* the 50 % mark */}
        <line x1={size - stroke * 1.6} y1={size / 2} x2={size} y2={size / 2} stroke="rgba(255,255,255,0.22)" strokeWidth={1} transform={`rotate(180 ${size / 2} ${size / 2})`} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="butt"
          strokeDasharray={circ}
          initial={false}
          animate={{ strokeDashoffset: circ * (1 - pct / 100), stroke: color }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: EASE }}
          style={{ filter: `drop-shadow(0 0 4px ${color}55)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-[19px] font-bold leading-none" style={{ color }}>
          <AnimatedNumber value={pct} format={(v) => formatPercent(Math.round(v))} />
        </span>
        <span className="mt-1 max-w-[62px] text-center text-[7.5px] uppercase leading-tight tracking-wider text-grey-faint">{t("Win rate")}</span>
      </div>
    </div>
  );
}
function kdaTone(ratio: number): string {
  if (ratio >= 4) return "text-[#f5d68a]";
  if (ratio >= 3) return "text-gold-2";
  if (ratio >= 2) return "text-gold-1";
  return "text-grey-1";
}
export function StatTile({ label, children, accent }: { label: string; children: ReactNode; accent?: string }) {
  return (
    <div className="relative min-w-0 bg-hex-black/45 px-3 py-2">
      {accent && <span className="absolute inset-y-0 left-0 w-[2px]" style={{ backgroundColor: accent }} />}
      <div className="truncate text-[11px] text-grey-faint">{label}</div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-display text-[15px] font-bold leading-tight text-gold-1">{children}</div>
    </div>
  );
}
/** A panel with nothing to count yet. */
export const Nothing = ({ busy, children }: { busy: boolean; children: string }) => <p className="flex min-h-[92px] flex-1 items-center justify-center text-center text-[12px] leading-[17px] text-grey-faint">{busy ? t("Loading matches…") : children}</p>;

/** Win rate, KDA and the averages of a game. */
export function BasicStatsPanel({ summary, averageEnemyTier, busy }: { summary: PlayerProfileSummary; averageEnemyTier?: AverageTierInfo; busy: boolean }) {
  const reduceMotion = useReduceMotion();
  const hasGames = summary.totalGames > 0;
  const kdaRatio = summary.avgDeaths > 0 ? (summary.avgKills + summary.avgAssists) / summary.avgDeaths : summary.avgKills + summary.avgAssists;
  const winShare = hasGames ? (summary.wins / Math.max(1, summary.wins + summary.losses)) * 100 : 0;
  const { multiKills } = summary;
  const totalMulti = multiKills.double + multiKills.triple + multiKills.quadra + multiKills.penta;
  const highestMulti =
    multiKills.penta > 0
      ? `${multiKills.penta}× ${t("Pentakill")}`
      : multiKills.quadra > 0
        ? `${multiKills.quadra}× ${t("Quadrakill")}`
        : multiKills.triple > 0
          ? `${multiKills.triple}× ${t("Triplekill")}`
          : null;
  const barTransition = reduceMotion ? "" : "transition-[width] duration-500 ease-out";
  return (
    <Panel title={t("Basic stats")} actions={<BusyMark show={busy} />} bodyClassName="flex flex-col justify-between gap-4 p-4">
      {hasGames ? (
        <div className="flex items-center gap-4">
          <WinRateRing winRate={summary.winRate} />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-display text-[22px] font-bold leading-none text-gold-1">
                  <AnimatedNumber value={summary.totalGames} format={(v) => formatNumber(Math.round(v))} />
                  <span className="ml-1.5 font-sans text-[11px] font-normal uppercase tracking-client text-grey-faint">{t("Matches")}</span>
                </span>
              </div>
              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden bg-hex-black">
                <div className={`h-full ${barTransition}`} style={{ width: `${winShare}%`, backgroundColor: WIN }} />
                <div className="h-full flex-1" style={{ backgroundColor: `${LOSS_RED}cc` }} />
              </div>
              <div className="mt-1 flex justify-between text-[10.5px] tabular-nums">
                <span className="text-win">{t("{n} wins", { n: summary.wins })}</span>
                <span className="text-loss">{t("{n} losses", { n: summary.losses })}</span>
              </div>
            </div>
            <div className="flex items-baseline justify-between gap-2 border-t border-hex-line/70 pt-2">
              <span className={`font-display text-[18px] font-bold leading-none ${kdaTone(kdaRatio)}`}>
                <AnimatedNumber value={kdaRatio} format={(v) => formatDecimal(v, 2)} />
                <span className="ml-1 font-sans text-[10px] font-normal uppercase tracking-client text-grey-faint">KDA</span>
              </span>
              <span className="whitespace-nowrap text-[12px] font-semibold tabular-nums">
                <span className="text-win"><AnimatedNumber value={summary.avgKills} format={(v) => formatDecimal(v, 1)} /></span>
                <span className="text-grey-3"> / </span>
                <span className="text-loss"><AnimatedNumber value={summary.avgDeaths} format={(v) => formatDecimal(v, 1)} /></span>
                <span className="text-grey-3"> / </span>
                <span className="text-gold-2"><AnimatedNumber value={summary.avgAssists} format={(v) => formatDecimal(v, 1)} /></span>
              </span>
            </div>
          </div>
        </div>
      ) : (
        <Nothing busy={busy}>{t("No matches in this mode and period.")}</Nothing>
      )}
      <Collapse open={hasGames && (summary.avgDamage > 0 || summary.avgGold > 0)}>
        <div className="grid grid-cols-2 gap-2">
          <StatTile label={t("Average damage")} accent="#e8a849">
            {summary.avgDamage > 0 ? <AnimatedNumber value={summary.avgDamage} format={(v) => formatNumber(Math.round(v))} /> : "—"}
          </StatTile>
          <StatTile label={t("Average gold")} accent="#c8aa6e">
            <span className="text-gold-2">
              {summary.avgGold > 0 ? <AnimatedNumber value={summary.avgGold} format={(v) => formatNumber(Math.round(v))} /> : "—"}
            </span>
          </StatTile>
          <StatTile label={summary.avgKillParticipation !== null ? t("Kill participation") : t("Average game length")} accent="#39a8e8">
            <span className="text-win">
              {summary.avgKillParticipation !== null ? (
                <AnimatedNumber value={summary.avgKillParticipation} format={(v) => formatPercent(Math.round(v))} />
              ) : summary.avgDurationMin > 0 ? (
                duration(Math.round(summary.avgDurationMin * 60))
              ) : (
                "—"
              )}
            </span>
          </StatTile>
          <StatTile label={t("Multi-kills")} accent="#c98fff">
            <AnimatedNumber value={totalMulti} format={(v) => formatNumber(Math.round(v))} />
            {highestMulti && <span className="truncate font-sans text-[10px] font-medium text-win">{highestMulti}</span>}
          </StatTile>
        </div>
      </Collapse>

      <Collapse open={!!averageEnemyTier}>
        {averageEnemyTier && (
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden">
            <GameImage src={rankEmblemUrl(averageEnemyTier.tier)} alt={averageEnemyTier.tier} className="h-[210%] w-[210%] max-w-none object-contain" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] text-grey-faint">{t("Average enemies rating")}</div>
            <div className="truncate text-[13px] font-semibold" style={{ color: TIER_COLOR[averageEnemyTier.tier.toUpperCase()] ?? undefined }}>
              {formatRank(averageEnemyTier.tier, averageEnemyTier.division)}
              <span className="ml-1.5 text-[11px] font-normal text-grey-faint">
                ({t("Last {n} matches", { n: averageEnemyTier.matchCount })})
              </span>
            </div>
          </div>
        </div>
        )}
      </Collapse>

    </Panel>
  );
}

/** The positions played, or, where a mode has none, the augments picked most. */
export function RolesPanel({ summary, laneless, modeGames, busy }: { summary: PlayerProfileSummary; /** ARAM, Mayhem and Arena. */ laneless: boolean; modeGames: MatchGame[]; busy: boolean }) {
  const reduceMotion = useReduceMotion();
  const augments = laneless && modeGames.some((g) => (g.participants[0]?.stats.augments?.length ?? 0) > 0);
  const barTransition = reduceMotion ? "" : "transition-[width] duration-500 ease-out";
  const kind = summary.roles.length > 0 ? "roles" : augments ? "augments" : "none";
  return (
    <Panel title={kind === "augments" ? t("Most picked augments") : t("Most played roles")} bodyClassName="flex flex-col p-4">
      <FadeSwitch id={kind} className="flex flex-1 flex-col justify-center">
        {kind === "roles" ? (
          <div className="flex items-center gap-3.5">
            <RoleDonut roles={summary.roles} mainRole={summary.mainRole} />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              {summary.roles.map((r) => (
                <motion.div
                  key={r.role}
                  layout={reduceMotion ? false : "position"}
                  transition={{ layout: { duration: 0.35, ease: EASE } }}
                  className="grid grid-cols-[52px_minmax(0,1fr)_26px_38px] items-center gap-2 text-[11.5px] tabular-nums"
                >
                  <span className="truncate font-medium text-gold-1">{t(r.labelKey)}</span>
                  <span className="h-1.5 bg-hex-black">
                    <span className={`block h-full ${barTransition}`} style={{ width: `${Math.max(3, r.pct)}%`, backgroundColor: r.color }} />
                  </span>
                  <span className="text-right text-grey-1" title={t("Games")}>{r.games}</span>
                  <span className={`text-right font-semibold ${r.winRate >= 50 ? "text-win" : "text-loss"}`} title={t("WR")}>
                    {formatPercent(r.winRate)}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>
        ) : kind === "augments" ? (
          <MostPickedAugments games={modeGames} limit={5} />
        ) : (
          <Nothing busy={busy}>{laneless ? t("This mode has no lanes, so no role is assigned in its games.") : t("Not enough games with lane data to work out roles.")}</Nothing>
        )}
      </FadeSwitch>
    </Panel>
  );
}

/** How many of the last games the chart shows. */
const FORM_GAMES = 20;
/** A KDA past this fills the chart: one 20/0/10 game would flatten all the others. */
const FORM_TOP = 8;
const FORM_LEAST = 4;

/** The last games as bars, oldest first: as high as the KDA, in the colour of the result. One opens its match. */
export function FormPanel({ games, busy, onOpenMatch }: { games: MatchGame[]; busy: boolean; onOpenMatch: (g: MatchGame) => void }) {
  const champs = useChampions();
  const reduceMotion = useReduceMotion();
  const last = useMemo(() => games.filter((g) => g.gameDuration >= 300 && g.participants[0]).sort((a, b) => b.gameCreation - a.gameCreation).slice(0, FORM_GAMES), [games]);
  const kdaOf = (g: MatchGame) => {
    const s = g.participants[0]!.stats;
    return (s.kills + s.assists) / Math.max(1, s.deaths);
  };
  const won = (g: MatchGame) => !!g.participants[0]!.stats.win;
  const wins = last.filter(won).length;
  let streak = 0;
  while (streak < last.length && won(last[streak]!) === won(last[0]!)) streak++;
  const top = Math.min(FORM_TOP, Math.max(FORM_LEAST, ...last.map(kdaOf)));
  const mean = last.length ? last.reduce((n, g) => n + Math.min(top, kdaOf(g)), 0) / last.length : 0;
  return (
    <Panel
      title={t("Last {n} games", { n: FORM_GAMES })}
      actions={
        last.length > 0 && (
          <span className={`text-[12px] tabular-nums ${streak >= 3 ? (won(last[0]!) ? "text-win" : "text-loss") : "text-grey-1"}`}>
            {streak >= 3 ? (won(last[0]!) ? t("Win streak ({n})", { n: streak }) : t("Loss streak ({n})", { n: streak })) : t("{w}W {l}L", { w: wins, l: last.length - wins })}
          </span>
        )
      }
      bodyClassName="flex flex-col p-4"
    >
      {last.length === 0 ? (
        <Nothing busy={busy}>{t("No matches in this mode and period.")}</Nothing>
      ) : (
        <>
          <div className="relative min-h-[120px] flex-1 border-b border-hex-line2">
            <span aria-hidden className="absolute inset-x-0 border-t border-dashed border-gold-4/70" style={{ bottom: `${(mean / top) * 100}%` }} />
            <div className="absolute inset-0 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${FORM_GAMES}, minmax(0, 1fr))` }}>
              {/* The newest at the right end, whatever their number. */}
              {Array.from({ length: FORM_GAMES }, (_, i) => {
                const g = last[FORM_GAMES - 1 - i];
                if (!g) return <span key={i} />;
                const s = g.participants[0]!.stats;
                const about = `${champs?.get(g.participants[0]!.championId)?.name ?? ""} · ${won(g) ? t("Victory") : t("Defeat")}\n${s.kills}/${s.deaths}/${s.assists} · ${formatDecimal(kdaOf(g), 1)} KDA`;
                return (
                  <button key={g.gameId} type="button" title={about} aria-label={about} onClick={() => onOpenMatch(g)} className="group relative h-full">
                    <motion.span
                      className={`absolute inset-x-0 bottom-0 transition-[filter] duration-150 group-hover:brightness-125 ${won(g) ? "bg-win" : "bg-loss"}`}
                      initial={reduceMotion ? false : { height: 0 }}
                      animate={{ height: `${Math.max(4, (Math.min(top, kdaOf(g)) / top) * 100)}%` }}
                      transition={{ duration: 0.4, delay: reduceMotion ? 0 : i * 0.012, ease: EASE }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          <p className="mt-2 flex justify-between text-[11px] text-grey-faint">
            <span>{t("Bar height: KDA")}</span>
            <span>{t("newest at the right")}</span>
          </p>
        </>
      )}
    </Panel>
  );
}
const AUGMENT_RARITY_COLOR: Record<string, string> = { kPrismatic: "#c98fff", kGold: "#c8aa6e", kSilver: "#a0a8b0" };
/** Arena / ARAM: Mayhem: the augments picked most often in these games, with how they went. */
function MostPickedAugments({ games, limit = 5 }: { games: MatchGame[]; limit?: number }) {
  const reduceMotion = useReduceMotion();
  const { data: augmentsRaw } = useGameData<ClientAugment[]>("cherry-augments.json");
  const byId = useMemo(() => (augmentsRaw ? new Map(augmentsRaw.map((a) => [a.id, a])) : null), [augmentsRaw]);
  const rows = useMemo(() => {
    const picks = new Map<number, { n: number; wins: number }>();
    let withData = 0;
    for (const g of games) {
      const s = g.participants[0]?.stats;
      if (!s?.augments?.length || g.gameDuration < 300) continue;
      withData++;
      for (const id of new Set(s.augments)) {
        const cur = picks.get(id) ?? { n: 0, wins: 0 };
        cur.n++;
        if (s.win) cur.wins++;
        picks.set(id, cur);
      }
    }
    const list = [...picks.entries()]
      .map(([id, v]) => ({ id, ...v, rate: (v.n / Math.max(1, withData)) * 100, wr: (v.wins / v.n) * 100 }))
      .sort((a, b) => b.n - a.n || b.wr - a.wr)
      .slice(0, limit);
    return { list, withData };
  }, [games, limit]);
  if (rows.list.length === 0) return null;
  const max = rows.list[0]!.n;
  return (
    <div className="flex flex-col gap-1.5">
      {rows.list.map((r, idx) => {
        const aug = byId?.get(r.id);
        const color = (aug && AUGMENT_RARITY_COLOR[aug.rarity]) ?? "#a0a8b0";
        const name = augmentLabel(aug, r.id, t("Empowered ability"));
        return (
          <motion.div
            key={r.id}
            layout={reduceMotion ? false : "position"}
            initial={reduceMotion ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, delay: reduceMotion ? 0 : idx * 0.04, ease: EASE, layout: { duration: 0.35, ease: EASE } }}
            className="grid grid-cols-[24px_minmax(0,1fr)_60px_26px_38px] items-center gap-2 text-[11.5px] tabular-nums"
          >
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden border bg-hex-black" style={{ borderColor: `${color}99` }}>
              {aug?.augmentSmallIconPath && <GameImage src={lcuAssetUrl(aug.augmentSmallIconPath)} alt="" className="h-full w-full" />}
            </span>
            <span className="truncate font-medium text-gold-1" title={name}>
              {name}
            </span>
            <span className="h-1.5 bg-hex-black" title={t("Picked in {p} of games", { p: formatPercent(Math.round(r.rate)) })}>
              <motion.span
                className="block h-full"
                style={{ backgroundColor: color }}
                initial={reduceMotion ? false : { width: 0 }}
                animate={{ width: `${Math.max(4, (r.n / max) * 100)}%` }}
                transition={{ duration: 0.5, delay: reduceMotion ? 0 : 0.1 + idx * 0.04, ease: EASE }}
              />
            </span>
            <span className="text-right text-grey-1" title={t("Games")}>
              {r.n}
            </span>
            <span className={`text-right font-semibold ${r.wr >= 50 ? "text-win" : "text-loss"}`} title={t("WR")}>
              {formatPercent(Math.round(r.wr))}
            </span>
          </motion.div>
        );
      })}
    </div>
  );
}
function RoleDonut({ roles, mainRole }: { roles: RoleStat[]; mainRole: RoleStat | null }) {
  const size = 84;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const total = Math.max(1, roles.reduce((acc, r) => acc + r.games, 0));
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        {roles.map((r) => {
          const frac = r.games / total;
          const len = frac * circ;
          const dashOffset = -offset;
          offset += len;
          return (
            <circle
              key={r.role}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={r.color}
              strokeWidth={stroke}
              strokeDasharray={`${Math.max(0, len - 1.5)} ${circ}`}
              strokeDashoffset={dashOffset}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[9px] uppercase tracking-client text-grey-faint">{t("Main")}</span>
        <span className="max-w-[54px] truncate font-display text-[10.5px] font-bold text-gold-1">
          {mainRole ? t(mainRole.labelKey) : "—"}
        </span>
      </div>
    </div>
  );
}
