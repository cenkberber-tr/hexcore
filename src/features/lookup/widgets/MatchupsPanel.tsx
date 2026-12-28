// Profile Analysis › Matchups: every champion met across the player's own position, the best and the
// worst on top (lib/matchups.ts). A row opens its matches, and a match opens in the match history.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { ChampionIcon, useQueueName } from "@/components/league";
import { Collapse, FadeSwitch } from "@/components/motion";
import { Panel, Select, Spinner } from "@/components/ui";
import { POSITION_LABEL, PositionIcon } from "@/features/client-tools/play/queueInfo";
import { useChampions } from "@/hooks/useGameData";
import { formatDecimal, formatNumber } from "@/lib/format";
import { extremes, laneGames, LANES, MATCHUP_MIN, matchupsOf, type Lane, type Matchup } from "@/lib/matchups";
import { fold } from "@/lib/searchText";
import type { PlayerIdentity } from "@/lib/seasonMatchLoader";
import { formatPercent } from "@/lib/statNames";
import type { MatchDetail, MatchGame } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { Nothing } from "@/features/lookup/widgets/StatsPanel";

type SortId = "name" | "games" | "winRate" | "gold" | "cs";
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_120px_190px_80px_110px_110px_20px] items-center gap-5 px-4";
const HEADS: { id: SortId; label: string }[] = [
  { id: "name", label: tk("Opponent") },
  { id: "games", label: tk("Matches") },
  { id: "winRate", label: tk("Win rate") },
];
/** A match list as long as this is history, not a matchup's detail. */
const ROWS = 20;

const signed = (v: number, digits: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${digits ? formatDecimal(Math.abs(v), digits) : formatNumber(Math.abs(Math.round(v)))}`;
const Lead = ({ v, digits }: { v: number | null; digits: number }) => (v === null ? <span className="text-grey-2">—</span> : <span className={v > 0 ? "text-win" : v < 0 ? "text-loss" : "text-grey-1"}>{signed(v, digits)}</span>);

function Side({ title, list, good, nameOf, onPick }: { title: string; list: Matchup[]; good: boolean; nameOf: (id: number) => string; onPick: (enemy: number) => void }) {
  return (
    <Panel title={title} bodyClassName="flex flex-col p-0">
      {list.length === 0 ? (
        <Nothing busy={false}>{t("Nobody met {n} times stands out yet.", { n: MATCHUP_MIN })}</Nothing>
      ) : (
        <div className="py-1.5">
          {list.map((m) => (
            <button key={m.enemy} type="button" onClick={() => onPick(m.enemy)} className="grid h-[42px] w-full grid-cols-[30px_minmax(0,1fr)_140px_42px_64px] items-center gap-3 px-4 text-left text-[13px] tabular-nums transition-colors hover:bg-hex-raised">
              <ChampionIcon id={m.enemy} size={30} />
              <span className="truncate font-semibold text-gold-1">{nameOf(m.enemy)}</span>
              <span className="h-[5px] bg-hex-black">
                <span className={`block h-full transition-[width] duration-300 ${good ? "bg-win" : "bg-loss"}`} style={{ width: `${m.winRate}%` }} />
              </span>
              <span className={`text-right font-semibold ${good ? "text-win" : "text-loss"}`}>{formatPercent(Math.round(m.winRate))}</span>
              <span className="text-right text-[12px] text-grey-faint">{t("{n} games", { n: m.games })}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function MatchupsPanel({ details, identity, busy, onOpenMatch, openingId }: { details: MatchDetail[]; identity: PlayerIdentity; busy: boolean; onOpenMatch: (g: MatchGame) => void; /** The match being loaded before the page turns to it. */ openingId: number | null }) {
  const champs = useChampions();
  const queueName = useQueueName();
  const nameOf = (id: number) => champs?.get(id)?.name ?? `#${id}`;
  const [lane, setLane] = useSessionState<Lane | "all">("lookup.matchups.lane", "all");
  const [mine, setMine] = useSessionState<number>("lookup.matchups.mine", 0);
  const [sort, setSort] = useSessionState<SortId>("lookup.matchups.sort", "games");
  const [query, setQuery] = useSessionState("lookup.matchups.query", "");
  const [open, setOpen] = useState<number | null>(null);
  const { games: all, unknown } = useMemo(() => laneGames(details, identity), [details, identity]);
  const lanes = LANES.filter((l) => all.some((g) => g.lane === l));
  // What was chosen for another player or mode may not be there here.
  const lanePicked = lane !== "all" && lanes.includes(lane) ? lane : "all";
  const inLane = useMemo(() => (lanePicked === "all" ? all : all.filter((g) => g.lane === lanePicked)), [all, lanePicked]);
  const played = useMemo(() => {
    const n = new Map<number, number>();
    for (const g of inLane) n.set(g.mine, (n.get(g.mine) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }, [inLane]);
  const minePicked = played.some(([id]) => id === mine) ? mine : 0;
  const list = useMemo(() => matchupsOf(minePicked ? inLane.filter((g) => g.mine === minePicked) : inLane), [inLane, minePicked]);
  const { best, worst } = useMemo(() => extremes(list), [list]);
  const q = fold(query.trim());
  const rows = list
    .filter((m) => !q || fold(nameOf(m.enemy)).includes(q))
    .sort((a, b) => {
      const by = { name: 0, games: b.games - a.games, winRate: b.winRate - a.winRate, gold: (b.gold ?? -1e9) - (a.gold ?? -1e9), cs: (b.cs ?? -1e9) - (a.cs ?? -1e9) }[sort];
      return by || (sort !== "name" && b.games - a.games) || nameOf(a.enemy).localeCompare(nameOf(b.enemy), localeTag());
    });
  const most = Math.max(1, ...list.map((m) => m.games));
  const find = (enemy: number) => {
    setQuery(nameOf(enemy));
    setOpen(enemy);
  };
  const head = (id: SortId, label: string, right = false) => (
    <button key={id} type="button" onClick={() => setSort(id)} aria-pressed={sort === id} className={`flex items-center gap-1 whitespace-nowrap transition-colors ${right ? "justify-end" : ""} ${sort === id ? "text-gold-1" : "text-grey-faint hover:text-gold-1"}`}>
      {label}
      <ChevronDown size={12} className={`transition-opacity duration-150 ${sort === id ? "" : "opacity-0"}`} />
    </button>
  );

  if (all.length === 0)
    return (
      <div className="lol-panel flex p-6">
        <Nothing busy={busy}>{t("No matches with positions here. Matchups come from Summoner's Rift games, against the champion in the same position.")}</Nothing>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="lol-panel flex items-center gap-3 px-4 py-3">
        <div role="group" aria-label={t("Position")} className="flex gap-1">
          {(["all", ...lanes] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lanePicked === l}
              title={l === "all" ? t("Every position") : t(POSITION_LABEL[l]!)}
              onClick={() => setLane(l)}
              className={`flex h-[34px] min-w-[38px] items-center justify-center border px-2 text-[12px] transition-colors duration-150 ${lanePicked === l ? "border-gold-3 bg-gold-6/70 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 hover:text-gold-1"}`}
            >
              {l === "all" ? t("All") : <PositionIcon light={lanePicked === l} position={l} size={18} />}
            </button>
          ))}
        </div>
        <Select
          size="sm"
          className="w-[210px]"
          aria-label={t("Champion played")}
          value={String(minePicked)}
          onChange={(v) => setMine(Number(v))}
          options={[{ value: "0", label: t("With every champion") }, ...played.map(([id, n]) => ({ value: String(id), label: `${nameOf(id)} (${n})` }))]}
        />
        <span className="ml-auto flex items-center gap-2 text-[12px] tabular-nums text-grey-faint">
          <BusyMark show={busy} />
          {t("{n} opponents in {games} games", { n: list.length, games: formatNumber(list.reduce((s, m) => s + m.games, 0)) })}
          {unknown > 0 && !busy && ` · ${t("{n} games without a known opponent left out", { n: formatNumber(unknown) })}`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Side title={t("Good against")} list={best} good nameOf={nameOf} onPick={find} />
        <Side title={t("Struggles against")} list={worst} good={false} nameOf={nameOf} onPick={find} />
      </div>
      <div className="lol-panel">
        <div className="flex h-[52px] items-center justify-between border-b border-hex-line px-4">
          <h2 className="lol-eyebrow">{t("All opponents")}</h2>
          <div className="relative w-[240px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input className="lol-input h-[34px] pl-9" value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search champions")} />
          </div>
        </div>
        <div className={`${COLUMNS} h-[34px] border-b border-hex-line text-[12px]`}>
          {HEADS.map((h) => head(h.id, t(h.label)))}
          <span className="text-grey-faint">KDA</span>
          {head("gold", t("Gold lead"), true)}
          {head("cs", t("CS lead a min"), true)}
          <span />
        </div>
        <FadeSwitch id={`${sort}:${query}:${lanePicked}:${minePicked}`}>
          {rows.map((m) => (
            <div key={m.enemy} className="border-b border-hex-line/60 last:border-b-0">
              <button type="button" aria-expanded={open === m.enemy} onClick={() => setOpen(open === m.enemy ? null : m.enemy)} className={`${COLUMNS} h-[48px] w-full text-left text-[13px] tabular-nums transition-colors hover:bg-hex-raised`}>
                <span className="flex min-w-0 items-center gap-3">
                  <ChampionIcon id={m.enemy} size={34} />
                  <span className="truncate text-[14px] font-semibold text-gold-1">{nameOf(m.enemy)}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-6 text-right font-semibold text-gold-1">{m.games}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className="block h-full bg-gold-3" style={{ width: `${(m.games / most) * 100}%` }} />
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`w-10 text-right font-semibold ${m.winRate >= 50 ? "text-win" : "text-loss"}`}>{formatPercent(Math.round(m.winRate))}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className={`block h-full ${m.winRate >= 50 ? "bg-win" : "bg-loss"}`} style={{ width: `${m.winRate}%` }} />
                  </span>
                  <span className="w-[54px] text-[11px] text-grey-faint">{t("{w}W {l}L", { w: m.wins, l: m.games - m.wins })}</span>
                </span>
                <span className="text-gold-1">{formatDecimal(m.kda, 2)}</span>
                <span className="text-right">
                  <Lead v={m.gold} digits={0} />
                </span>
                <span className="text-right">
                  <Lead v={m.cs} digits={1} />
                </span>
                <ChevronRight size={15} className={`text-grey-2 transition-transform duration-200 ${open === m.enemy ? "rotate-90" : ""}`} />
              </button>
              <Collapse open={open === m.enemy}>
                <div className="bg-hex-black/40 py-1.5">
                  {m.list.slice(0, ROWS).map((g) => {
                    const s = g.game.participants[0]!.stats;
                    return (
                      <button key={g.game.gameId} type="button" title={t("Show this match")} disabled={openingId !== null} onClick={() => onOpenMatch(g.game)} className="grid h-[36px] w-full grid-cols-[28px_70px_90px_minmax(0,1fr)_110px_110px_110px] items-center gap-4 pl-[60px] pr-[36px] text-left text-[12px] tabular-nums text-grey-1 transition-colors hover:bg-hex-raised">
                        {openingId === g.game.gameId ? <span className="flex h-[26px] w-[26px] items-center justify-center"><Spinner size={16} /></span> : <ChampionIcon id={g.mine} size={26} />}
                        <span className={g.win ? "font-semibold text-win" : "font-semibold text-loss"}>{g.win ? t("Victory") : t("Defeat")}</span>
                        <span className="text-gold-1">
                          {s.kills} / {s.deaths} / {s.assists}
                        </span>
                        <span className="truncate">{queueName(g.game.queueId, g.game.gameMode, g.game.gameType)}</span>
                        <span className="text-right">
                          <Lead v={g.gold} digits={0} />
                        </span>
                        <span className="text-right">
                          <Lead v={g.cs} digits={1} />
                        </span>
                        <span className="text-right text-grey-faint">{new Date(g.game.gameCreation).toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" })}</span>
                      </button>
                    );
                  })}
                </div>
              </Collapse>
            </div>
          ))}
          {rows.length === 0 && <p className="py-10 text-center text-[13px] text-grey-faint">{t("No champions match.")}</p>}
        </FadeSwitch>
      </div>
    </div>
  );
}
