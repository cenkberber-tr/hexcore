// Two extras on a profile's card in Profile Analysis: the player beside another one, and their last seven
// days beside the week before. Both read the season's matches the page already has; the other player's are
// loaded when they are chosen.
import { useMemo, useRef, useEffect, useState, type ReactNode } from "react";
import { CalendarDays, Lock, Scale, X } from "lucide-react";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { Collapse, FadeSwitch } from "@/components/motion";
import { InlineError, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { errorMessage, formatNumber, formatRank, isRanked } from "@/lib/format";
import { compareRows, kdaOf, numbersOf, sharedChampions, weekOf, type CompareRow, type PlayerNumbers } from "@/lib/playerCompare";
import { matchesQueueFilter, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import { loadPlayerSeasonDetails, matchDetailToSummary } from "@/lib/seasonMatchLoader";
import type { MatchGame, RankedQueue } from "@/lib/types";
import { openPanel } from "@/stores/panel";
import { useFeature } from "@/stores/premium";
import { localeTag, t, tk } from "@/i18n";
import type { FeatureId } from "@/lib/features";
import { RiotIdInput } from "./RiotIdInput";

export interface ToolPlayer {
  puuid: string;
  gameName: string;
  tagLine: string;
  platformId: string;
  icon: number;
  level: number;
  solo?: Partial<RankedQueue> | null;
}

/** Finds a player by Riot ID on the profile's own server; null when nobody has it. */
export type FindPlayer = (gameName: string, tagLine: string, puuid?: string) => Promise<ToolPlayer | null>;

const QUEUES: { id: QueueFilterId; label: string }[] = [
  { id: "all", label: tk("All queues") },
  { id: "solo", label: tk("Solo / Duo") },
  { id: "flex", label: tk("Flex 5v5") },
  { id: "normal", label: tk("Normal") },
  { id: "aram", label: tk("ARAM") },
  { id: "mayhem", label: tk("ARAM: Mayhem") },
  { id: "arena", label: tk("Arena") },
];

const show = (v: number | null, digits: number, percent?: boolean) => {
  if (v === null) return "—";
  const n = v.toLocaleString(localeTag(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return percent ? t("{n}%", { n }) : n;
};

function ToolButton({ id, icon, label, onClick }: { id: FeatureId; icon: ReactNode; label: string; onClick: () => void }) {
  const open = useFeature(id);
  return (
    <button type="button" className="lol-btn-ghost lol-btn-sm !gap-1.5 !px-2" title={open ? undefined : t("Premium feature: see what it is")} onClick={() => (open ? onClick() : openPanel("premium", id))}>
      {open ? icon : <Lock size={12} />} {label}
    </button>
  );
}

export function ProfileTools({ player, games, loading, find }: { player: ToolPlayer; games: MatchGame[]; /** The season's matches are still coming. */ loading: boolean; find: FindPlayer }) {
  const [shown, setShown] = useState<"compare" | "week" | null>(null);
  const close = () => setShown(null);
  return (
    <>
      <ToolButton id="compare" icon={<Scale size={12} />} label={t("Compare")} onClick={() => setShown("compare")} />
      <ToolButton id="weeklySummary" icon={<CalendarDays size={12} />} label={t("This week")} onClick={() => setShown("week")} />
      <Modal open={shown === "compare"} onClose={close} label={t("Compare players")} className="flex h-[592px] w-[720px] flex-col">
        <Compare player={player} games={games} loading={loading} find={find} onClose={close} />
      </Modal>
      <Modal open={shown === "week"} onClose={close} label={t("Weekly summary")} className="w-[620px]">
        <Weekly player={player} games={games} loading={loading} onClose={close} />
      </Modal>
    </>
  );
}

function Head({ title, children, onClose }: { title: string; children?: ReactNode; onClose: () => void }) {
  return (
    <header className="flex h-[54px] shrink-0 items-center gap-3 border-b border-hex-line px-5">
      <h2 className="min-w-0 flex-1 truncate font-display text-[16px] font-bold uppercase tracking-[0.05em] text-gold-1">{title}</h2>
      {children}
      <button type="button" onClick={onClose} aria-label={t("Close")} title={t("Close")} className="text-grey-2 transition-colors hover:text-gold-1">
        <X size={18} />
      </button>
    </header>
  );
}

/* ---- Compare ---- */

const rankText = (q: ToolPlayer["solo"]) => (q?.tier && isRanked(q.tier) ? `${formatRank(q.tier, q.division ?? "NA")} · ${t("{n} LP", { n: q.leaguePoints ?? 0 })}` : t("Unranked"));

function Player({ player, right = false }: { player: ToolPlayer; right?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-3 ${right ? "flex-row-reverse text-right" : ""}`}>
      <SummonerIcon id={player.icon || 29} size={48} />
      <div className="min-w-0">
        <div className="truncate text-[14px] font-bold text-gold-1">
          {player.gameName} <span className="font-normal text-grey-faint">#{player.tagLine}</span>
        </div>
        <div className="truncate text-[12px] text-grey-muted">{rankText(player.solo)}</div>
      </div>
    </div>
  );
}

/** The other player's season, as it comes in. */
function useSeason(player: ToolPlayer | null): { games: MatchGame[]; loading: boolean } {
  const [state, setState] = useState<{ of: string; games: MatchGame[]; loading: boolean }>({ of: "", games: [], loading: true });
  useEffect(() => {
    if (!player) return;
    const ctrl = new AbortController();
    const { puuid, gameName, tagLine, platformId } = player;
    void loadPlayerSeasonDetails(
      { puuid, gameName, tagLine, platformId },
      {
        signal: ctrl.signal,
        onUpdate: (snap) => {
          const who = { puuid, opggPuuid: snap.opggPuuid, gameName, tagLine, platformId };
          setState({ of: puuid, games: snap.details.map((d) => matchDetailToSummary(d, who)).filter((g): g is MatchGame => !!g), loading: snap.loading });
        },
      },
    ).catch(() => !ctrl.signal.aborted && setState((s) => ({ of: puuid, games: s.of === puuid ? s.games : [], loading: false })));
    return () => ctrl.abort();
  }, [player]);
  return player && state.of === player.puuid ? state : { games: [], loading: true };
}

function Bar({ row }: { row: CompareRow }) {
  const [a, b] = row.values;
  const total = (a ?? 0) + (b ?? 0);
  const share = total > 0 ? ((a ?? 0) / total) * 100 : 50;
  const cls = (i: 0 | 1) => (row.ahead === i ? "font-bold text-gold-1" : "text-grey-1");
  return (
    <div className="grid h-[34px] grid-cols-[72px_minmax(0,1fr)_72px] items-center gap-3">
      <span className={`text-right text-[13px] tabular-nums ${cls(0)}`}>{show(a, row.digits, row.percent)}</span>
      <div>
        <div className="mb-[4px] text-center text-[11px] leading-[13px] text-grey-faint">{t(row.label)}</div>
        <div className="flex h-[4px] gap-[2px]">
          <span className={`transition-[width,background-color] duration-300 ${row.ahead === 0 ? "bg-gold-2" : "bg-hex-line2"}`} style={{ width: `${share}%` }} />
          <span className={`min-w-0 flex-1 transition-colors duration-300 ${row.ahead === 1 ? "bg-gold-2" : "bg-hex-line2"}`} />
        </div>
      </div>
      <span className={`text-[13px] tabular-nums ${cls(1)}`}>{show(b, row.digits, row.percent)}</span>
    </div>
  );
}

function Compare({ player, games, loading, find, onClose }: { player: ToolPlayer; games: MatchGame[]; loading: boolean; find: FindPlayer; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [other, setOther] = useState<ToolPlayer | null>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueueFilterId>("all");
  const theirs = useSeason(other);
  const champs = useChampions();
  const turn = useRef(0);
  async function choose(id: string, puuid?: string) {
    const [gameName = "", tagLine = ""] = id.split("#").map((x) => x.trim());
    if (!gameName || !tagLine) return setError(t("Enter a Riot ID like Name#TAG."));
    const mine = ++turn.current;
    setLooking(true);
    setError(null);
    try {
      const got = await find(gameName, tagLine, puuid);
      if (mine !== turn.current) return;
      if (!got) setError(t("No player found with that Riot ID."));
      else if (got.puuid === player.puuid) setError(t("Choose another player than the one on this profile."));
      else setOther(got);
    } catch (e) {
      if (mine === turn.current) setError(errorMessage(e));
    } finally {
      if (mine === turn.current) setLooking(false);
    }
  }
  const [a, b] = useMemo(() => [games, theirs.games].map((list) => numbersOf(list.filter((g) => matchesQueueFilter(g, queue)))) as [PlayerNumbers, PlayerNumbers], [games, theirs.games, queue]);
  const rows = useMemo(() => compareRows(a, b), [a, b]);
  const shared = useMemo(() => sharedChampions(a.summary, b.summary, 4), [a, b]);
  const busy = loading || theirs.loading;
  return (
    <>
      <Head title={t("Compare players")} onClose={onClose}>
        {other && <Select size="sm" className="w-[150px]" aria-label={t("Queue")} value={queue} onChange={(v) => setQueue(v as QueueFilterId)} options={QUEUES.map((q) => ({ value: q.id, label: t(q.label) }))} />}
      </Head>
      <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
        <div className="flex h-[52px] shrink-0 items-center gap-4">
          <Player player={player} />
          <span className="shrink-0 font-display text-[12px] font-bold uppercase text-gold-4">{t("vs")}</span>
          {other ? (
            <>
              <Player player={other} right />
              <button type="button" onClick={() => setOther(null)} aria-label={t("Choose another player")} title={t("Choose another player")} className="shrink-0 text-grey-2 transition-colors hover:text-gold-1">
                <X size={15} />
              </button>
            </>
          ) : (
            <form
              className="flex min-w-0 flex-1 gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void choose(typed);
              }}
            >
              <RiotIdInput value={typed} onChange={setTyped} onPick={(id, puuid) => void choose(id, puuid)} recent={[]} placeholder={t("Name#TAG")} platform={player.platformId} />
              <button type="submit" className="lol-btn h-9 w-[64px] shrink-0 !px-0 !py-0" disabled={looking || !typed.trim()}>
                {looking ? <Spinner size={14} /> : t("Add")}
              </button>
            </form>
          )}
        </div>
        <Collapse open={!!error}>
          <div className="pt-3">{error && <InlineError message={error} />}</div>
        </Collapse>
        <FadeSwitch id={other ? other.puuid : "none"} className="min-h-0 flex-1 pt-4">
          {!other ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-[13px] text-grey-faint">
              <Scale size={34} strokeWidth={1.2} className="text-gold-4" />
              <p className="max-w-[320px]">{t("Choose a second player to see this season's numbers of both side by side.")}</p>
            </div>
          ) : (
            <div className="flex h-full flex-col">
              <div className="divide-y divide-hex-line/50">
                {rows.map((r) => (
                  <Bar key={r.id} row={r} />
                ))}
              </div>
              <div className="mt-3 flex min-h-0 flex-1 items-start gap-4 border-t border-hex-line pt-3">
                <span className="lol-eyebrow w-[92px] shrink-0 pt-[2px]">{t("Both play")}</span>
                <div className="flex min-w-0 flex-1 gap-2">
                  {shared.length === 0 && <span className="text-[12px] text-grey-faint">{busy ? t("Loading matches…") : t("No champion in common.")}</span>}
                  {shared.map((c) => (
                    <span key={c.championId} title={champs?.get(c.championId)?.name} className="flex min-w-0 flex-1 items-center gap-2 text-[11px] leading-[14px] tabular-nums text-grey-1">
                      <ChampionIcon id={c.championId} size={30} />
                      <span className="min-w-0">
                        {c.rows.map((r, i) => (
                          <span key={i} className="block truncate">{t("{n} games · %{wr}", { n: r.games, wr: Math.round(r.winRate) })}</span>
                        ))}
                      </span>
                    </span>
                  ))}
                </div>
                {/* Always there, so its coming and going moves nothing. */}
                <span className={`flex shrink-0 items-center gap-1.5 text-[11px] text-grey-faint transition-opacity duration-200 ${busy ? "" : "opacity-0"}`}>
                  <Spinner size={11} /> {t("Loading matches…")}
                </span>
              </div>
            </div>
          )}
        </FadeSwitch>
      </div>
    </>
  );
}

/* ---- The week ---- */

function Change({ now, before, digits, low }: { now: number | null; before: number | null; digits: number; low?: boolean }) {
  if (now === null || before === null) return <span className="text-grey-2">—</span>;
  const d = Number((now - before).toFixed(digits));
  if (!d) return <span className="text-grey-faint">{t("the same")}</span>;
  return <span className={d > 0 !== !!low ? "text-win" : "text-loss"}>{`${d > 0 ? "+" : "−"}${show(Math.abs(d), digits)}`}</span>;
}

function Tile({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="bg-hex-panel px-4 py-3">
      <div className="text-[11px] text-grey-faint">{label}</div>
      <div className="mt-0.5 font-display text-[20px] font-bold leading-[24px] text-gold-1">{value}</div>
      <div className="mt-0.5 text-[11px] tabular-nums">{children}</div>
    </div>
  );
}

function Weekly({ player, games, loading, onClose }: { player: ToolPlayer; games: MatchGame[]; loading: boolean; onClose: () => void }) {
  const champs = useChampions();
  const [now] = useState(() => Date.now());
  const week = useMemo(() => weekOf(games, now), [games, now]);
  const { summary: s } = week.now;
  const { summary: p } = week.before;
  const most = Math.max(1, ...week.days.map((d) => d.wins + d.losses));
  const wr = (x: typeof s) => (x.totalGames ? x.winRate : null);
  return (
    <>
      <Head title={t("Weekly summary")} onClose={onClose} />
      <div className="px-5 pb-5 pt-4">
        <div className="mb-4 flex items-center gap-3">
          <SummonerIcon id={player.icon || 29} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-bold text-gold-1">
              {player.gameName} <span className="font-normal text-grey-faint">#{player.tagLine}</span>
            </div>
            <div className="text-[12px] text-grey-muted">
              {`${new Date(week.days[0]!.start).toLocaleDateString(localeTag(), { day: "numeric", month: "long" })} – ${new Date(now).toLocaleDateString(localeTag(), { day: "numeric", month: "long" })}`}
            </div>
          </div>
          <span className={`flex items-center gap-1.5 text-[11px] text-grey-faint transition-opacity duration-200 ${loading ? "" : "opacity-0"}`}>
            <Spinner size={11} /> {t("Loading matches…")}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-px bg-hex-line">
          <Tile label={t("Games")} value={formatNumber(s.totalGames)}>
            <Change now={s.totalGames} before={p.totalGames} digits={0} />
          </Tile>
          <Tile label={t("Win rate")} value={show(wr(s), 0, true)}>
            <Change now={wr(s)} before={wr(p)} digits={0} />
          </Tile>
          <Tile label={t("KDA")} value={show(kdaOf(s), 2)}>
            <Change now={kdaOf(s)} before={kdaOf(p)} digits={2} />
          </Tile>
          <Tile label={t("Time in games")} value={t("{n} h", { n: show(week.hours[0], 1) })}>
            <Change now={week.hours[0]} before={week.hours[1]} digits={1} />
          </Tile>
        </div>
        <p className="mt-1.5 text-[11px] text-grey-faint">{t("The small numbers compare with the seven days before.")}</p>
        <div className="mt-4 flex h-[112px] items-end gap-2" role="img" aria-label={t("{w} wins and {l} losses in seven days", { w: s.wins, l: s.losses })}>
          {week.days.map((d) => {
            const n = d.wins + d.losses;
            return (
              <div key={d.start} title={n ? t("{w} wins, {l} losses", { w: d.wins, l: d.losses }) : t("No games")} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                <span className="text-[11px] tabular-nums text-grey-muted">{n || ""}</span>
                <span className="flex w-full max-w-[44px] flex-col justify-end gap-[2px]" style={{ height: 64 }}>
                  {d.losses > 0 && <span className="w-full bg-loss/80 transition-[height] duration-300" style={{ height: `${(d.losses / most) * 100}%` }} />}
                  {d.wins > 0 && <span className="w-full bg-win/80 transition-[height] duration-300" style={{ height: `${(d.wins / most) * 100}%` }} />}
                  {!n && <span className="h-[2px] w-full bg-hex-line2" />}
                </span>
                <span className="text-[11px] leading-[14px] text-grey-faint">{new Date(d.start).toLocaleDateString(localeTag(), { weekday: "short" })}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-4 border-t border-hex-line pt-3">
          <div className="lol-eyebrow mb-2">{t("Most played this week")}</div>
          <div className="grid min-h-[40px] grid-cols-3 gap-3">
            {s.champions.slice(0, 3).map((c) => (
              <div key={c.championId} className="flex min-w-0 items-center gap-2.5">
                <ChampionIcon id={c.championId} size={38} />
                <div className="min-w-0 text-[12px] leading-[16px]">
                  <div className="truncate text-gold-1">{champs?.get(c.championId)?.name}</div>
                  <div className="truncate tabular-nums text-grey-faint">{t("{n} games · %{wr}", { n: c.games, wr: Math.round(c.winRate) })}</div>
                </div>
              </div>
            ))}
            {s.champions.length === 0 && <p className="col-span-3 self-center text-[12px] text-grey-faint">{loading ? t("Loading matches…") : t("No games in the last seven days.")}</p>}
          </div>
        </div>
      </div>
    </>
  );
}
