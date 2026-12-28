// Every champion a player has played in the chosen mode and period. A row opens the matches with
// that champion.
import { useMemo } from "react";
import { BookOpen, ChevronDown, Search } from "lucide-react";
import { ChampionIcon } from "@/components/league";
import { FadeSwitch } from "@/components/motion";
import { useChampions } from "@/hooks/useGameData";
import { formatDecimal, formatNumber } from "@/lib/format";
import { openChampion } from "@/lib/links";
import { type ChampRowStat } from "@/lib/playerProfileAnalytics";
import { formatPercent } from "@/lib/statNames";
import { fold } from "@/lib/searchText";
import { useSessionState } from "@/stores/sessionState";
import { localeTag, t, tk } from "@/i18n";

type ChampSort = "name" | "games" | "winRate" | "kda";
const champKda = (c: ChampRowStat) => (c.avgKills + c.avgAssists) / Math.max(1, c.avgDeaths);
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_170px_200px_150px_32px] items-center gap-6 px-4";
const HEADS: { id: ChampSort; label: string }[] = [
  { id: "name", label: tk("Champion") },
  { id: "games", label: tk("Matches") },
  { id: "winRate", label: tk("Win rate") },
  { id: "kda", label: tk("KDA") },
];

export function ChampionsPanel({ champions, loading, onPick }: { champions: ChampRowStat[]; loading: boolean; onPick: (championId: number) => void }) {
  const champs = useChampions();
  const [query, setQuery] = useSessionState("lookup.champs.query", "");
  const [sort, setSort] = useSessionState<ChampSort>("lookup.champs.sort", "games");
  const list = useMemo(() => {
    const nameOf = (id: number) => champs?.get(id)?.name ?? `#${id}`;
    const q = fold(query.trim());
    const rows = champions.map((c) => ({ c, name: nameOf(c.championId) })).filter((r) => !q || fold(r.name).includes(q));
    const byName = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.name.localeCompare(b.name, localeTag());
    const by: Record<ChampSort, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
      name: byName,
      games: (a, b) => b.c.games - a.c.games || byName(a, b),
      winRate: (a, b) => b.c.winRate - a.c.winRate || b.c.games - a.c.games || byName(a, b),
      kda: (a, b) => champKda(b.c) - champKda(a.c) || b.c.games - a.c.games || byName(a, b),
    };
    return rows.sort(by[sort]);
  }, [champions, champs, query, sort]);
  const most = Math.max(1, ...champions.map((c) => c.games));

  return (
    <div className="lol-panel">
      <div className="flex items-center gap-4 border-b border-hex-line px-4 py-3">
        <div className="relative w-[260px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
          <input className="lol-input pl-9" value={query} spellCheck={false} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search champions")} />
        </div>
        <span className="text-[12px] tabular-nums text-grey-faint">{t("{n} champions", { n: list.length })}</span>
        <span className="ml-auto text-[12px] text-grey-faint">{t("Click a champion to see the matches with it.")}</span>
      </div>
      <div className={`${COLUMNS} h-[30px] border-b border-gold-5/60 text-[12px]`}>
        {HEADS.map((h) => (
          <button
            key={h.id}
            type="button"
            onClick={() => setSort(h.id)}
            aria-pressed={sort === h.id}
            className={`flex items-center gap-1 text-left transition-colors ${sort === h.id ? "text-gold-1" : "text-grey-faint hover:text-gold-1"}`}
          >
            {t(h.label)}
            <ChevronDown size={12} className={`transition-opacity duration-150 ${sort === h.id ? "" : "opacity-0"}`} />
          </button>
        ))}
        <span />
      </div>
      <FadeSwitch id={`${sort}:${query}`}>
        {list.map(({ c, name }) => {
          const good = c.winRate >= 50;
          return (
            <div key={c.championId} className="relative border-b border-hex-line/60 transition-colors hover:bg-gold-1/[0.04]">
              <button type="button" onClick={() => onPick(c.championId)} title={t("Matches with {name}", { name })} className={`${COLUMNS} h-[52px] w-full text-left`}>
                <span className="flex min-w-0 items-center gap-3">
                  <ChampionIcon id={c.championId} size={36} />
                  <span className="truncate text-[14px] font-semibold text-gold-1">{name}</span>
                </span>
                <span className="flex items-center gap-3 text-[13px] tabular-nums">
                  <span className="w-8 text-right font-semibold text-gold-1">{formatNumber(c.games)}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className="block h-full bg-gold-3 transition-[width] duration-300" style={{ width: `${(c.games / most) * 100}%` }} />
                  </span>
                </span>
                <span className="flex items-center gap-3 text-[13px] tabular-nums">
                  <span className={`w-10 text-right font-semibold ${good ? "text-win" : "text-loss"}`}>{formatPercent(Math.round(c.winRate))}</span>
                  <span className="h-1 flex-1 bg-hex-black">
                    <span className={`block h-full transition-[width] duration-300 ${good ? "bg-win" : "bg-loss"}`} style={{ width: `${c.winRate}%` }} />
                  </span>
                  <span className="w-[58px] text-[11px] text-grey-faint">{t("{w}W {l}L", { w: c.wins, l: c.losses })}</span>
                </span>
                <span className="text-[13px] leading-[17px] tabular-nums">
                  <span className="block font-semibold text-gold-1">{formatDecimal(champKda(c), 2)}</span>
                  <span className="block text-[11px] text-grey-faint">{[c.avgKills, c.avgDeaths, c.avgAssists].map((n) => formatDecimal(n, 1)).join(" / ")}</span>
                </span>
                <span />
              </button>
              <button
                type="button"
                onClick={() => openChampion(c.championId)}
                title={t("{name}: open the champion's card", { name })}
                aria-label={t("{name}: open the champion's card", { name })}
                className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-grey-2 transition-colors hover:text-gold-1"
              >
                <BookOpen size={15} />
              </button>
            </div>
          );
        })}
        {list.length === 0 && <p className="py-10 text-center text-[13px] text-grey-faint">{loading ? t("Loading matches…") : query ? t("No champions match.") : t("No matches.")}</p>}
      </FadeSwitch>
    </div>
  );
}
