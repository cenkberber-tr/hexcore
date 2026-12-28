// Profile Analysis › Teammates: whom the player plays with, each one's win rate against the games
// without them, and the champions that win together (lib/teammates.ts). A row opens its games.
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Search, UserSearch } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { ChampionIcon, SummonerIcon, useQueueName } from "@/components/league";
import { Collapse, FadeSwitch } from "@/components/motion";
import { Panel, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { formatDecimal, formatNumber } from "@/lib/format";
import { fold } from "@/lib/searchText";
import type { PlayerIdentity } from "@/lib/seasonMatchLoader";
import { formatPercent } from "@/lib/statNames";
import { bestMate, TEAMMATE_MIN, teamsOf, type Teammate } from "@/lib/teammates";
import type { MatchDetail, MatchGame } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";
import { BusyMark } from "@/features/lookup/widgets/shared";
import { Nothing } from "@/features/lookup/widgets/StatsPanel";

type SortId = "name" | "games" | "winRate" | "difference" | "last";
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_120px_190px_110px_64px_100px_20px] items-center gap-5 px-4";
const HEADS: { id: SortId; label: string }[] = [
  { id: "name", label: tk("Player") },
  { id: "games", label: tk("Matches") },
  { id: "winRate", label: tk("Win rate together") },
  { id: "difference", label: tk("Than without") },
];
const ROWS = 20;
/** Rows drawn at first; a season can have hundreds of teammates. */
const PAGE = 40;

const difference = (m: Teammate) => (m.without === null ? null : m.winRate - m.without);
const day = (ms: number) => new Date(ms).toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" });
const tone = (v: number) => (v >= 50 ? "text-win" : "text-loss");

function Difference({ v }: { v: number | null }) {
  if (v === null) return <span className="text-grey-2">—</span>;
  const n = Math.round(v);
  return <span className={n > 0 ? "text-win" : n < 0 ? "text-loss" : "text-grey-1"}>{t("{n} points", { n: `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}` })}</span>;
}

function Share({ label, tally, most }: { label: string; tally: { games: number; wins: number }; most: number }) {
  const rate = tally.games ? (tally.wins / tally.games) * 100 : 0;
  return (
    <div className="grid h-[42px] grid-cols-[150px_minmax(0,1fr)_48px] items-center gap-3 text-[13px] tabular-nums">
      <span className="min-w-0">
        <span className="block truncate text-gold-1">{label}</span>
        <span className="block text-[11px] text-grey-faint">{t("{n} games", { n: formatNumber(tally.games) })}</span>
      </span>
      {/* As wide as its share of the games, filled as far as they were won. */}
      <span className="h-[8px] bg-hex-black">
        <span className="block h-full bg-loss/70" style={{ width: `${(tally.games / most) * 100}%` }}>
          <span className="block h-full bg-win transition-[width] duration-300" style={{ width: `${rate}%` }} />
        </span>
      </span>
      <span className={`text-right font-semibold ${tally.games ? tone(rate) : "text-grey-2"}`}>{tally.games ? formatPercent(Math.round(rate)) : "—"}</span>
    </div>
  );
}

export function TeammatesPanel({ details, identity, busy, onOpenMatch, openingId, onSelect }: { details: MatchDetail[]; identity: PlayerIdentity; busy: boolean; onOpenMatch: (g: MatchGame) => void; openingId: number | null; onSelect: (riotId: string, puuid?: string) => void }) {
  const champs = useChampions();
  const queueName = useQueueName();
  const champion = (id: number) => champs?.get(id)?.name ?? `#${id}`;
  const teams = useMemo(() => teamsOf(details, identity), [details, identity]);
  const [sort, setSort] = useSessionState<SortId>("lookup.teammates.sort", "games");
  const [query, setQuery] = useSessionState("lookup.teammates.query", "");
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const best = useMemo(() => bestMate(teams), [teams]);
  const pairs = useMemo(
    () =>
      teams.mates
        .flatMap((m) => m.pairs.map((p) => ({ ...p, mate: m })))
        .filter((p) => p.games >= TEAMMATE_MIN)
        .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)
        .slice(0, 5),
    [teams],
  );
  const q = fold(query.trim());
  const rows = teams.mates
    .filter((m) => !q || fold(`${m.gameName}#${m.tagLine}`).includes(q))
    .sort((a, b) => {
      const by = { name: 0, games: b.games - a.games, winRate: b.winRate - a.winRate, difference: (difference(b) ?? -999) - (difference(a) ?? -999), last: b.last - a.last }[sort];
      return by || (sort !== "name" && b.games - a.games) || a.gameName.localeCompare(b.gameName, localeTag());
    });
  const most = Math.max(1, ...teams.mates.map((m) => m.games));
  const head = (id: SortId, label: string, right = false) => (
    <button key={id} type="button" onClick={() => setSort(id)} aria-pressed={sort === id} className={`flex items-center gap-1 whitespace-nowrap transition-colors ${right ? "justify-end" : ""} ${sort === id ? "text-gold-1" : "text-grey-faint hover:text-gold-1"}`}>
      {label}
      <ChevronDown size={12} className={`transition-opacity duration-150 ${sort === id ? "" : "opacity-0"}`} />
    </button>
  );
  const find = (m: Teammate) => {
    setQuery(m.gameName);
    setOpen(m.key);
  };

  if (teams.mates.length === 0)
    return (
      <div className="lol-panel flex p-6">
        <Nothing busy={busy}>{t("Nobody was on this player's team {n} times or more here. Arena isn't counted.", { n: TEAMMATE_MIN })}</Nothing>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Panel title={t("With and without teammates")} actions={<BusyMark show={busy} />} bodyClassName="px-4 py-2.5">
          <Share label={t("With a teammate")} tally={teams.together} most={Math.max(1, teams.together.games, teams.alone.games)} />
          <Share label={t("Without")} tally={teams.alone} most={Math.max(1, teams.together.games, teams.alone.games)} />
          <div className="mt-1.5 flex h-[44px] items-center gap-3 border-t border-hex-line pt-2 text-[13px]">
            {best ? (
              <>
                <SummonerIcon id={best.icon} size={30} />
                <button type="button" onClick={() => find(best)} className="min-w-0 flex-1 truncate text-left text-grey-1 transition-colors hover:text-gold-1">
                  {t("Wins most with {name}", { name: best.gameName })}
                </button>
                <span className="font-semibold tabular-nums text-win">{formatPercent(Math.round(best.winRate))}</span>
                <span className="text-[12px] tabular-nums text-grey-faint">{t("{n} games", { n: best.games })}</span>
              </>
            ) : (
              <span className="text-[12px] text-grey-faint">{t("No teammate stands out yet.")}</span>
            )}
          </div>
        </Panel>
        <Panel title={t("Best champion pairs")} bodyClassName="flex flex-col p-0">
          {pairs.length === 0 ? (
            <Nothing busy={busy}>{t("No two champions were played together {n} times yet.", { n: TEAMMATE_MIN })}</Nothing>
          ) : (
            <div className="py-1">
              {pairs.map((p) => (
                <button key={`${p.mate.key}-${p.mine}-${p.theirs}`} type="button" onClick={() => find(p.mate)} title={`${champion(p.mine)} + ${champion(p.theirs)}`} className="grid h-[31px] w-full grid-cols-[58px_minmax(0,1fr)_42px_64px] items-center gap-3 px-4 text-left text-[13px] tabular-nums transition-colors hover:bg-hex-raised">
                  <span className="flex gap-1">
                    <ChampionIcon id={p.mine} size={26} />
                    <ChampionIcon id={p.theirs} size={26} />
                  </span>
                  <span className="truncate text-grey-1">{p.mate.gameName}</span>
                  <span className={`text-right font-semibold ${tone((p.wins / p.games) * 100)}`}>{formatPercent(Math.round((p.wins / p.games) * 100))}</span>
                  <span className="text-right text-[12px] text-grey-faint">{t("{n} games", { n: p.games })}</span>
                </button>
              ))}
            </div>
          )}
        </Panel>
      </div>
      <div className="lol-panel">
        <div className="flex h-[52px] items-center justify-between border-b border-hex-line px-4">
          <h2 className="lol-eyebrow">
            {t("All teammates")} <span className="ml-1 text-grey-faint">{formatNumber(teams.mates.length)}</span>
          </h2>
          <div className="relative w-[240px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input className="lol-input h-[34px] pl-9" value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search by player name")} />
          </div>
        </div>
        <div className={`${COLUMNS} h-[34px] border-b border-hex-line text-[12px]`}>
          {HEADS.map((h) => head(h.id, t(h.label)))}
          <span className="text-grey-faint" title={t("Their own KDA in these games")}>
            KDA
          </span>
          {head("last", t("Last together"), true)}
          <span />
        </div>
        <FadeSwitch id={`${sort}:${query}`}>
          {rows.slice(0, shown).map((m) => (
            <div key={m.key} className="border-b border-hex-line/60 last:border-b-0">
              <button type="button" aria-expanded={open === m.key} onContextMenu={playerMenu({ gameName: m.gameName, tagLine: m.tagLine, puuid: m.key, open: () => onSelect(`${m.gameName}#${m.tagLine}`, m.key.startsWith("ext:") ? undefined : m.key) })} onClick={() => setOpen(open === m.key ? null : m.key)} className={`${COLUMNS} h-[48px] w-full text-left text-[13px] tabular-nums transition-colors hover:bg-hex-raised`}>
                <span className="flex min-w-0 items-center gap-3">
                  <SummonerIcon id={m.icon} size={32} />
                  <span className="truncate text-[14px] font-semibold text-gold-1">
                    {m.gameName}
                    {m.tagLine && <span className="ml-1 text-[12px] font-normal text-grey-faint">#{m.tagLine}</span>}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="w-6 text-right font-semibold text-gold-1">{m.games}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className="block h-full bg-gold-3" style={{ width: `${(m.games / most) * 100}%` }} />
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className={`w-10 text-right font-semibold ${tone(m.winRate)}`}>{formatPercent(Math.round(m.winRate))}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className={`block h-full ${m.winRate >= 50 ? "bg-win" : "bg-loss"}`} style={{ width: `${m.winRate}%` }} />
                  </span>
                  <span className="w-[54px] text-[11px] text-grey-faint">{t("{w}W {l}L", { w: m.wins, l: m.games - m.wins })}</span>
                </span>
                <span title={m.without === null ? undefined : t("{rate} without them", { rate: formatPercent(Math.round(m.without)) })}>
                  <Difference v={difference(m)} />
                </span>
                <span className="text-gold-1">{formatDecimal(m.kda, 2)}</span>
                <span className="text-right text-[12px] text-grey-faint">{day(m.last)}</span>
                <ChevronRight size={15} className={`text-grey-2 transition-transform duration-200 ${open === m.key ? "rotate-90" : ""}`} />
              </button>
              <Collapse open={open === m.key}>
                <div className="bg-hex-black/40 py-1.5">
                  <div className="flex h-[36px] items-center gap-4 pl-[60px] pr-[36px] text-[12px] text-grey-1">
                    <span className="text-grey-faint">{t("Most often together:")}</span>
                    {m.pairs.slice(0, 4).map((p) => (
                      <span key={`${p.mine}-${p.theirs}`} title={`${champion(p.mine)} + ${champion(p.theirs)}`} className="flex items-center gap-1 tabular-nums">
                        <ChampionIcon id={p.mine} size={22} />
                        <ChampionIcon id={p.theirs} size={22} />
                        <span className="ml-0.5">
                          {p.wins} / {p.games}
                        </span>
                      </span>
                    ))}
                    {m.tagLine && (
                      <button type="button" onClick={() => onSelect(`${m.gameName}#${m.tagLine}`, m.key.startsWith("ext:") ? undefined : m.key)} className="ml-auto flex items-center gap-1.5 text-gold-2 transition-colors hover:text-gold-1">
                        <UserSearch size={14} /> {t("Open in Profile Analysis")}
                      </button>
                    )}
                  </div>
                  {m.list.slice(0, ROWS).map((g) => (
                    <button key={g.game.gameId} type="button" title={t("Show this match")} disabled={openingId !== null} onClick={() => onOpenMatch(g.game)} className="grid h-[36px] w-full grid-cols-[58px_70px_110px_minmax(0,1fr)_110px] items-center gap-4 pl-[60px] pr-[36px] text-left text-[12px] tabular-nums text-grey-1 transition-colors hover:bg-hex-raised">
                      {openingId === g.game.gameId ? (
                        <span className="flex h-[26px] items-center">
                          <Spinner size={16} />
                        </span>
                      ) : (
                        <span className="flex gap-1">
                          <ChampionIcon id={g.mine} size={26} />
                          <ChampionIcon id={g.theirs} size={26} />
                        </span>
                      )}
                      <span className={g.win ? "font-semibold text-win" : "font-semibold text-loss"}>{g.win ? t("Victory") : t("Defeat")}</span>
                      <span title={t("Their own KDA in these games")} className="text-gold-1">
                        {g.kills} / {g.deaths} / {g.assists}
                      </span>
                      <span className="truncate">{queueName(g.game.queueId, g.game.gameMode, g.game.gameType)}</span>
                      <span className="text-right text-grey-faint">{day(g.game.gameCreation)}</span>
                    </button>
                  ))}
                </div>
              </Collapse>
            </div>
          ))}
          {rows.length === 0 && <p className="py-10 text-center text-[13px] text-grey-faint">{t("No player matches your search.")}</p>}
          {rows.length > shown && (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className="h-[40px] w-full text-[13px] text-gold-2 transition-colors hover:bg-hex-raised hover:text-gold-1">
              {t("Show more")}
            </button>
          )}
        </FadeSwitch>
      </div>
    </div>
  );
}
