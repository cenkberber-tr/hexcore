// Profile Analysis › Hours: the week as a table of hours, the best and the worst part of the day, and
// what playing on does (lib/playTimes.ts). By this computer's clock.
import { useMemo, useState } from "react";
import { FadeSwitch } from "@/components/motion";
import { Panel, Tabs } from "@/components/ui";
import { formatDecimal, formatNumber } from "@/lib/format";
import { sittingsOf, SPAN, spans, timesOf, type Tally } from "@/lib/playTimes";
import { formatPercent } from "@/lib/statNames";
import type { MatchGame } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { Nothing, StatTile } from "@/features/lookup/widgets/StatsPanel";

const rateOf = (x: Tally) => (x.games ? (x.wins / x.games) * 100 : 0);
/** 28 December 2026 is a Monday. */
const dayName = (i: number, weekday: "short" | "long") => new Date(2026, 11, 28 + i).toLocaleDateString(localeTag(), { weekday });
const clock = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;
const span = (h: number, n = 1) => `${clock(h)}–${clock(h + n)}`;
/** Fewer games than this in one hour of the week say nothing about winning. */
const CELL_MIN = 3;

/** A win rate as a bar from the middle line: over half to the right, under it to the left. */
function Rate({ label, tally, note }: { label: string; tally: Tally; note?: string }) {
  const r = rateOf(tally);
  const off = Math.min(50, Math.abs(r - 50) * 2);
  return (
    <div className="grid h-[34px] grid-cols-[190px_minmax(0,1fr)_44px_64px] items-center gap-3 text-[13px] tabular-nums" title={note}>
      <span className="truncate text-grey-1">{label}</span>
      <span className="relative h-[6px] bg-hex-black">
        <span aria-hidden className="absolute -inset-y-[3px] left-1/2 w-px bg-gold-4" />
        {tally.games > 0 && <span className={`absolute inset-y-0 transition-[width,left] duration-300 ${r >= 50 ? "bg-win" : "bg-loss"}`} style={{ left: `${r >= 50 ? 50 : 50 - off}%`, width: `${off}%` }} />}
      </span>
      <span className={`text-right font-semibold ${!tally.games ? "text-grey-2" : r >= 50 ? "text-win" : "text-loss"}`}>{tally.games ? formatPercent(Math.round(r)) : "—"}</span>
      <span className="text-right text-[12px] text-grey-faint">{t("{n} games", { n: formatNumber(tally.games) })}</span>
    </div>
  );
}

export function HoursPanel({ games, busy }: { games: MatchGame[]; busy: boolean }) {
  const times = useMemo(() => timesOf(games), [games]);
  const sits = useMemo(() => sittingsOf(games), [games]);
  const { best, worst } = useMemo(() => spans(times), [times]);
  const [show, setShow] = useSessionState<"games" | "wins">("lookup.hours.show", "games");
  const [at, setAt] = useState<{ d: number; h: number } | null>(null);
  if (!times.games)
    return (
      <div className="lol-panel flex p-6">
        <Nothing busy={busy}>{t("No matches in this mode and period.")}</Nothing>
      </div>
    );
  const most = Math.max(1, ...times.grid.flat().map((c) => c.games));
  const mostDay = Math.max(1, ...times.days.map((d) => d.games));
  const mostHour = Math.max(1, ...times.hours.map((h) => h.games));
  const favourite = times.hours.map((_, h) => ({ h, n: times.hours[h]!.games + times.hours[(h + 1) % 24]!.games + times.hours[(h + 2) % 24]!.games })).sort((a, b) => b.n - a.n)[0]!;
  const cell = at && times.grid[at.d]![at.h]!;
  const paint = (c: Tally): string | undefined => {
    if (!c.games) return undefined;
    if (show === "games") return `rgb(var(--gold-3) / ${0.12 + 0.88 * (c.games / most)})`;
    if (c.games < CELL_MIN) return "rgb(var(--gold-3) / 0.1)";
    const r = rateOf(c);
    return `rgb(${r >= 50 ? "10 203 230" : "255 35 69"} / ${0.18 + 0.72 * Math.min(1, Math.abs(r - 50) / 40)})`;
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-3">
        <div className="lol-panel p-1.5">
          <StatTile label={t("Plays most")}>{span(favourite.h, SPAN)}</StatTile>
        </div>
        <div className="lol-panel p-1.5">
          <StatTile label={t("Best hours")}>
            {best ? (
              <>
                {span(best.from, SPAN)} <span className="text-[13px] text-win">{formatPercent(Math.round(rateOf(best)))}</span>
              </>
            ) : (
              "—"
            )}
          </StatTile>
        </div>
        <div className="lol-panel p-1.5">
          <StatTile label={t("Hardest hours")}>
            {worst ? (
              <>
                {span(worst.from, SPAN)} <span className="text-[13px] text-loss">{formatPercent(Math.round(rateOf(worst)))}</span>
              </>
            ) : (
              "—"
            )}
          </StatTile>
        </div>
        <div className="lol-panel p-1.5">
          <StatTile label={t("Time in games")}>{t("{n} hours", { n: formatNumber(Math.round(times.played / 3600)) })}</StatTile>
        </div>
      </div>
      <div className="lol-panel">
        <div className="flex h-[48px] items-center gap-4 border-b border-hex-line px-4">
          <h2 className="lol-eyebrow">{t("The week, hour by hour")}</h2>
          <BusyMark show={busy} />
          <span className="ml-auto text-[12px] tabular-nums text-grey-1">
            {at && cell
              ? `${dayName(at.d, "long")} ${span(at.h)} · ${cell.games ? `${t("{n} games", { n: cell.games })} · ${t("{w}W {l}L", { w: cell.wins, l: cell.games - cell.wins })}` : t("No games")}`
              : show === "wins"
                ? t("Blue: more wins, red: more losses. Pale: fewer than {n} games.", { n: CELL_MIN })
                : t("The brighter, the more games.")}
          </span>
          <Tabs
            className="!border-b-0"
            tabs={[
              { id: "games", label: t("Matches") },
              { id: "wins", label: t("Win rate") },
            ]}
            value={show}
            onChange={setShow}
          />
        </div>
        <FadeSwitch id={show} className="p-4">
          <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))_120px] gap-[3px]" onMouseLeave={() => setAt(null)}>
            <span />
            {times.hours.map((_, h) => (
              <span key={h} className="h-[16px] text-center text-[10px] tabular-nums text-grey-faint">
                {h % 3 === 0 ? String(h).padStart(2, "0") : ""}
              </span>
            ))}
            <span />
            {times.grid.map((row, d) => (
              <Row key={d} name={dayName(d, "short")} full={`${dayName(d, "long")}: ${t("{n} games", { n: times.days[d]!.games })}`} total={times.days[d]!} most={mostDay}>
                {row.map((c, h) => (
                  <span key={h} onMouseEnter={() => setAt({ d, h })} className={`h-[24px] border transition-[border-color] duration-100 ${at?.d === d && at.h === h ? "border-gold-1" : "border-transparent"} ${c.games ? "" : "bg-hex-black/50"}`} style={{ backgroundColor: paint(c) }} />
                ))}
              </Row>
            ))}
            <span />
            {times.hours.map((c, h) => (
              <span key={h} title={`${span(h)}: ${t("{n} games", { n: c.games })}`} className="flex h-[34px] items-end">
                <span className="w-full bg-gold-4/70" style={{ height: `${(c.games / mostHour) * 100}%` }} />
              </span>
            ))}
            <span />
          </div>
        </FadeSwitch>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Panel title={t("Game after game")} bodyClassName="px-4 py-3">
          <p className="mb-1.5 text-[12px] leading-[17px] text-grey-faint">{t("{n} sittings, {avg} games each on average, {most} at most. An hour's break starts a new one.", { n: formatNumber(sits.count), avg: formatDecimal(sits.average, 1), most: sits.longest })}</p>
          {sits.nth.map((x, i) => (
            <Rate key={i} label={i === sits.nth.length - 1 ? t("{n}th game and later", { n: i + 1 }) : t("{n}. game", { n: i + 1 })} tally={x} />
          ))}
        </Panel>
        <Panel title={t("The next game")} bodyClassName="px-4 py-3">
          <p className="mb-1.5 text-[12px] leading-[17px] text-grey-faint">{t("How the next game of the same sitting goes.")}</p>
          <Rate label={t("After a win")} tally={sits.afterWin} />
          <Rate label={t("After a loss")} tally={sits.afterLoss} />
          <Rate label={t("After two losses in a row")} tally={sits.afterTwo} />
          <Advice after={sits.afterTwo} usual={{ games: times.games, wins: times.hours.reduce((n, h) => n + h.wins, 0) }} />
        </Panel>
      </div>
    </div>
  );
}

/** One line that says what the numbers mean, only where there are enough of them. */
function Advice({ after, usual }: { after: Tally; usual: Tally }) {
  const gap = rateOf(after) - rateOf(usual);
  const text = after.games < 10 ? t("Too few games after two losses to say more.") : gap <= -5 ? t("After two losses in a row a break pays off: {n} points fewer wins than usual.", { n: Math.round(-gap) }) : gap >= 5 ? t("Two losses in a row don't slow this player down: {n} points more wins than usual.", { n: Math.round(gap) }) : t("Two losses in a row change little here.");
  return <p className="mt-2 border-t border-hex-line pt-2.5 text-[13px] leading-[18px] text-grey-1">{text}</p>;
}

function Row({ name, full, total, most, children }: { name: string; full: string; total: Tally; most: number; children: React.ReactNode }) {
  const r = rateOf(total);
  return (
    <>
      <span className="flex h-[24px] items-center text-[12px] text-grey-1">{name}</span>
      {children}
      <span title={full} className="flex h-[24px] items-center gap-2 pl-2 text-[12px] tabular-nums">
        <span className="h-[6px] flex-1 bg-hex-black">
          <span className="block h-full bg-gold-4" style={{ width: `${(total.games / most) * 100}%` }} />
        </span>
        <span className={`w-[34px] text-right ${!total.games ? "text-grey-2" : r >= 50 ? "text-win" : "text-loss"}`}>{total.games ? formatPercent(Math.round(r)) : "—"}</span>
      </span>
    </>
  );
}
