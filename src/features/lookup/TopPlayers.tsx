// Profile Analysis › Top players: the client's ladders (Master and up on its own server) and the
// best players of a champion on one server or the whole world (OP.GG). A row opens that player's
// profile. Long lists are shown a page at a time.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Crown, Swords } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { InlineError, Notice, Section, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { errorMessage, formatDecimal, formatNumber, formatRank } from "@/lib/format";
import { formatPercent } from "@/lib/statNames";
import { loadGameData } from "@/lib/gameData";
import {
  fetchApexLadder,
  fetchChampionLeaders,
  fetchChampionLeadersWorld,
  fetchChampionAverage,
  leaderScore,
  type ChampionAverage,
  resolveLadderNames,
  sortLeaders,
  type ApexTier,
  type ChampionLeader,
  type LadderEntry,
  type LadderQueue,
  type LeaderSort,
} from "@/lib/leaderboards";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { useIsConnected } from "@/stores/connection";
import { useSessionState } from "@/stores/sessionState";
import { t, tk } from "@/i18n";

type Mode = "ladder" | "champion";
const PAGE = 25;
/** The champion list over every server. */
const WORLD = "WORLD";

/** The score's rules, as League of Graphs writes them, and what this list can and can't use. */
const SCORE_RULES = [
  tk("Each tier up multiplies the score by 5 (a division counts as a quarter of a tier)."),
  tk("A win rate 1.5× the champion's average multiplies it by 2."),
  tk("A KDA 2× the champion's average multiplies it by 3."),
  tk("At least 20 games on the champion; between 20 and 80 games the score is lowered in proportion."),
  tk("Not used, because OP.GG only gives season totals: the last 30 days, each game's enemy tier, and Flex games counting 0.4."),
];

export function TopPlayers({
  platform,
  onPick,
}: {
  /** The server picked on the page (for the champion list). */
  platform: string;
  onPick: (pick: { riotId: string; puuid?: string; platformId?: string }) => void;
}) {
  const [mode, setMode] = useSessionState<Mode>("topPlayers.mode", "ladder");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["ladder", Crown, t("By league")],
            ["champion", Swords, t("By champion")],
          ] as const
        ).map(([id, Icon, label]) => (
          <button key={id} className={mode === id ? "lol-btn lol-btn-sm" : "lol-btn-ghost lol-btn-sm"} onClick={() => setMode(id)}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>
      {mode === "ladder" ? <Ladder onPick={onPick} /> : <ChampionBoard platform={platform} onPick={onPick} />}
    </div>
  );
}

const winRate = (w: number, l: number) => (w + l > 0 ? Math.round((w / (w + l)) * 100) : 0);

/** Page n of m with ‹ › and the page numbers around the current one. */
function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  if (pages <= 1) return null;
  const near = Array.from({ length: pages }, (_, i) => i).filter((i) => i === 0 || i === pages - 1 || Math.abs(i - page) <= 2);
  return (
    <div className="flex items-center justify-center gap-1 border-t border-hex-line p-2.5 text-[12px] tabular-nums">
      <button className="lol-btn-ghost lol-btn-sm !px-2" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label={t("Previous page")}>
        <ChevronLeft size={13} />
      </button>
      {near.map((i, k) => (
        <span key={i} className="flex items-center gap-1">
          {k > 0 && i - near[k - 1]! > 1 && <span className="px-1 text-grey-faint">…</span>}
          <button
            className={`h-7 min-w-7 border px-2 transition-colors ${i === page ? "border-gold-2 bg-gold-6/60 text-gold-1" : "border-hex-line text-grey-1 hover:border-gold-4 hover:text-gold-1"}`}
            onClick={() => onPage(i)}
          >
            {i + 1}
          </button>
        </span>
      ))}
      <button className="lol-btn-ghost lol-btn-sm !px-2" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label={t("Next page")}>
        <ChevronRight size={13} />
      </button>
    </div>
  );
}

function Ladder({ onPick }: { onPick: (pick: { riotId: string; puuid?: string }) => void }) {
  const connected = useIsConnected();
  const [queue, setQueue] = useSessionState<LadderQueue>("topPlayers.queue", "RANKED_SOLO_5x5");
  const [tier, setTier] = useSessionState<ApexTier>("topPlayers.tier", "CHALLENGER");
  const [rows, setRows] = useState<LadderEntry[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!connected) return;
    let alive = true;
    setRows(null);
    setError(null);
    setPage(0);
    fetchApexLadder(queue, tier)
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [connected, queue, tier]);

  const shownRows = rows?.slice(page * PAGE, page * PAGE + PAGE) ?? [];
  // Names for the page on screen (the ladder may carry only PUUIDs).
  useEffect(() => {
    let alive = true;
    const missing = shownRows.filter((r) => !r.riotId && !names.has(r.puuid));
    if (!missing.length) return;
    void resolveLadderNames(missing).then((m) => alive && m.size > 0 && setNames((cur) => new Map([...cur, ...m])));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, page]);

  if (!connected) return <Notice>{t("The ladders come from the client: open the client to see Master, Grandmaster and Challenger on your server.")}</Notice>;
  return (
    <Section
      title={t("Top players on your server")}
      actions={
        <div className="flex items-center gap-2">
          <Select
            size="xs"
            className="w-32"
            value={queue}
            onChange={(v) => setQueue(v as LadderQueue)}
            aria-label={t("Queue")}
            options={[
              { value: "RANKED_SOLO_5x5", label: t("Solo / Duo") },
              { value: "RANKED_FLEX_SR", label: t("Flex 5v5") },
            ]}
          />
          <Select
            size="xs"
            className="w-36"
            value={tier}
            onChange={(v) => setTier(v as ApexTier)}
            aria-label={t("Tier")}
            options={[
              { value: "CHALLENGER", label: formatRank("CHALLENGER", "") },
              { value: "GRANDMASTER", label: formatRank("GRANDMASTER", "") },
              { value: "MASTER", label: formatRank("MASTER", "") },
            ]}
          />
        </div>
      }
    >
      <div className="border-b border-hex-line pb-2.5 text-[12px] text-grey-faint">
        {t("Ranked by LP, as the client orders its ladder. Only your server: the ladders come from the client.")}
      </div>
      {error && (
        <div className="p-4">
          <InlineError message={error} />
        </div>
      )}
      {!rows && !error && (
        <div className="flex h-40 items-center justify-center">
          <Spinner />
        </div>
      )}
      {rows && rows.length === 0 && <div className="p-6 text-center text-[12px] text-grey-faint">{t("Nobody is in this tier yet.")}</div>}
      {rows && rows.length > 0 && (
        <>
          <div className="divide-y divide-hex-line/60">
            {shownRows.map((r) => {
              const riotId = r.riotId ?? names.get(r.puuid) ?? null;
              const wr = winRate(r.wins, r.losses);
              return (
                <button
                  key={r.puuid}
                  type="button"
                  disabled={!riotId}
                  onClick={() => riotId && onPick({ riotId, puuid: r.puuid })}
                  onContextMenu={riotId ? playerMenu({ gameName: riotId.split("#")[0], tagLine: riotId.split("#")[1], puuid: r.puuid, open: () => onPick({ riotId, puuid: r.puuid }) }) : undefined}
                  className="grid w-full grid-cols-[44px_minmax(0,1fr)_90px_110px_60px] items-center gap-3 px-4 py-2 text-left text-[12.5px] tabular-nums transition-colors hover:bg-gold-1/[0.04] disabled:cursor-default"
                >
                  <span className="font-display font-bold text-gold-3">{r.position}</span>
                  <span className="truncate text-gold-1">{riotId ?? <span className="inline-block h-3 w-28 animate-pulse bg-hex-raised align-middle" />}</span>
                  <span className="text-gold-2">{formatNumber(r.leaguePoints)} LP</span>
                  <span className="text-grey-1">{t("{w}W {l}L", { w: r.wins, l: r.losses })}</span>
                  <span className={wr >= 50 ? "text-win" : "text-loss"}>{formatPercent(wr)}</span>
                </button>
              );
            })}
          </div>
          <Pager page={page} pages={Math.ceil(rows.length / PAGE)} onPage={setPage} />
        </>
      )}
    </Section>
  );
}

const SORT_LABEL: Record<LeaderSort, string> = {
  score: tk("Score (League of Graphs)"),
  games: tk("Most games"),
  winRate: tk("Highest win rate"),
  rank: tk("Highest rank"),
};
const SORT_RULE: Record<LeaderSort, string> = {
  score: tk("Ranked by a score built like League of Graphs': rank, win rate and KDA against the champion's average, and games played."),
  games: tk("Ranked by games on this champion, most first; equal games by win rate."),
  winRate: tk("Ranked by win rate on this champion, highest first, among players with at least 20 games; the rest follow."),
  rank: tk("Ranked by rank: tier, then division, then LP."),
};

function ChampionBoard({ platform: pagePlatform, onPick }: { platform: string; onPick: (pick: { riotId: string; puuid?: string; platformId?: string }) => void }) {
  const champs = useChampions();
  const [english, setEnglish] = useState<Map<number, string> | null>(null);
  useEffect(() => {
    void loadGameData<{ id: number; name: string }[]>("champion-summary.json", "en")
      .then((list) => setEnglish(new Map(list.map((c) => [c.id, c.name]))))
      .catch(() => setEnglish(new Map()));
  }, []);
  const [platform, setPlatform] = useSessionState("topPlayers.platform", pagePlatform || "TR1");
  const [champion, setChampion] = useSessionState<number | null>("topPlayers.champion", null);
  const [sortBy, setSortBy] = useSessionState<LeaderSort>("topPlayers.sort", "score");
  const [average, setAverage] = useState<ChampionAverage | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [rows, setRows] = useState<ChampionLeader[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<{ done: number; total: number } | null>(null);
  const [page, setPage] = useState(0);
  const world = platform === WORLD;

  const options = useMemo(
    () =>
      [...(champs?.values() ?? [])]
        .filter((c) => c.id > 0)
        .sort((a, b) => a.name.localeCompare(b.name, "tr"))
        .map((c) => ({ value: String(c.id), label: c.name })),
    [champs],
  );

  useEffect(() => {
    const name = champion !== null ? english?.get(champion) : undefined;
    if (!name) return;
    let alive = true;
    setLoading({ done: 0, total: world ? 0 : 1 });
    setError(null);
    setPage(0);
    setAverage(null);
    void fetchChampionAverage(name).then((a) => alive && setAverage(a));
    const load = world
      ? fetchChampionLeadersWorld(name, (done, total) => alive && setLoading({ done, total }))
      : fetchChampionLeaders(platform, name);
    load
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(errorMessage(e)))
      .finally(() => alive && setLoading(null));
    return () => {
      alive = false;
    };
  }, [platform, champion, english, world]);

  const sorted = useMemo(() => (rows ? sortLeaders(rows, sortBy, average) : null), [rows, sortBy, average]);
  // Scores shown out of 100 for the best player in the list.
  const topScore = useMemo(() => Math.max(0, ...(rows ?? []).map((r) => leaderScore(r, average))), [rows, average]);
  const shownRows = sorted?.slice(page * PAGE, page * PAGE + PAGE) ?? [];

  return (
    <Section
      title={t("Best players of a champion")}
      actions={
        <div className="flex items-center gap-2">
          <Select
            size="xs"
            className="w-28"
            value={platform}
            onChange={setPlatform}
            aria-label={t("Server")}
            options={[{ value: WORLD, label: t("Whole world") }, ...Object.entries(PLATFORM_REGION).map(([id, name]) => ({ value: id, label: name }))]}
          />
          <Select
            size="xs"
            className="w-40"
            value={sortBy}
            onChange={(v) => {
              setSortBy(v as LeaderSort);
              setPage(0);
            }}
            aria-label={t("Sort by")}
            options={(Object.keys(SORT_LABEL) as LeaderSort[]).map((k) => ({ value: k, label: t(SORT_LABEL[k]) }))}
          />
          <Select
            size="xs"
            className="w-44"
            value={champion === null ? "" : String(champion)}
            placeholder={t("Pick a champion")}
            onChange={(v) => setChampion(Number(v))}
            aria-label={t("Champion")}
            options={options}
          />
        </div>
      }
    >
      <div className="border-b border-hex-line pb-2.5 text-[12px] text-grey-faint">
        {t("From OP.GG: high-ranked players with the most games on this champion this season.")} {t(SORT_RULE[sortBy])}
        {sortBy === "score" && (
          <>
            {" "}
            <button className="text-gold-2 underline decoration-gold-5 underline-offset-2 hover:text-gold-1" onClick={() => setShowRules((v) => !v)}>
              {showRules ? t("Hide the rules") : t("How is the score worked out?")}
            </button>
            {showRules && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-grey-1">
                {SCORE_RULES.map((r) => (
                  <li key={r}>{t(r)}</li>
                ))}
                {average && <li>{t("Champion average: {wr}% win rate, {kda} KDA.", { wr: Math.round(average.winRate * 100), kda: formatDecimal(average.kda, 2) })}</li>}
              </ul>
            )}
          </>
        )}
      </div>
      {error && (
        <div className="p-4">
          <InlineError message={error} />
        </div>
      )}
      {champion === null && <div className="p-6 text-center text-[12px] text-grey-faint">{t("Pick a champion to see its best players.")}</div>}
      {champion !== null && loading && (
        <div className="flex h-40 flex-col items-center justify-center gap-2 text-[12px] text-grey-faint">
          <Spinner />
          {world && loading.total > 0 && t("Servers checked: {done}/{total}", { done: loading.done, total: loading.total })}
        </div>
      )}
      {champion !== null && !loading && sorted && sorted.length === 0 && !error && (
        <div className="p-6 text-center text-[12px] text-grey-faint">{t("OP.GG has no ranking for this champion on this server.")}</div>
      )}
      {champion !== null && !loading && sorted && sorted.length > 0 && (
        <>
          <div className="divide-y divide-hex-line/60">
            {shownRows.map((r, i) => {
              const wr = winRate(r.wins, r.games - r.wins);
              const kda = r.games > 0 ? formatDecimal((r.kills + r.assists) / Math.max(1, r.deaths), 2) : "—";
              return (
                <button
                  key={`${r.region}:${r.riotId}`}
                  type="button"
                  onClick={() => onPick({ riotId: r.riotId, puuid: r.puuid, platformId: world ? r.region : platform })}
                  className="grid w-full grid-cols-[36px_minmax(0,1fr)_130px_110px_70px_48px] items-center gap-3 px-4 py-2 text-left text-[12.5px] tabular-nums transition-colors hover:bg-gold-1/[0.04]"
                >
                  <span className="font-display font-bold text-gold-3">{page * PAGE + i + 1}</span>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <SummonerIcon id={r.profileIconId} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate text-gold-1">{r.riotId}</span>
                      <span className="block text-[11px] text-grey-faint">
                        {world && <span className="mr-1.5 text-gold-3">{r.region}</span>}
                        {t("Level {n}", { n: r.level })}
                      </span>
                    </span>
                  </span>
                  <span className="text-gold-2">{r.tier ? `${formatRank(r.tier, r.division ? ["", "I", "II", "III", "IV"][r.division] ?? "" : "")}${r.lp !== undefined ? ` · ${r.lp} LP` : ""}` : "—"}</span>
                  <span className="flex items-center gap-1.5 text-grey-1">
                    {champion !== null && <ChampionIcon id={champion} size={18} />}
                    {t("{n} games", { n: r.games })}
                  </span>
                  <span>
                    <span className={wr >= 50 ? "text-win" : "text-loss"}>{formatPercent(wr)}</span>
                    <span className="ml-1.5 text-[11px] text-grey-faint">{kda}</span>
                  </span>
                  <span className="text-right font-semibold text-gold-1" title={t("Score (League of Graphs)")}>
                    {topScore > 0 && leaderScore(r, average) > 0 ? Math.round((leaderScore(r, average) / topScore) * 100) : "—"}
                  </span>
                </button>
              );
            })}
          </div>
          <Pager page={page} pages={Math.ceil(sorted.length / PAGE)} onPage={setPage} />
        </>
      )}
    </Section>
  );
}
