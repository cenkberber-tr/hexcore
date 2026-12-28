// Profile Analysis › Compare: two players picked once, their season side by side and the matches
// both were in under it.
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Scale, X } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { Collapse, FadeSwitch } from "@/components/motion";
import { InlineError, Section, Select, Spinner } from "@/components/ui";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isCustomMatch } from "@/lib/countedGames";
import { canonicalPlatform } from "@/lib/externalProfile";
import { errorMessage, formatRank, isRanked } from "@/lib/format";
import { compareRows, numbersOf, sharedChampions, type CompareRow, type PlayerNumbers } from "@/lib/playerCompare";
import { matchesQueueFilter, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { loadPlayerSeasonDetails, matchDetailToSummary } from "@/lib/seasonMatchLoader";
import type { CurrentSummoner, MatchGame, RegionLocale } from "@/lib/types";
import { useIsConnected } from "@/stores/connection";
import { useSessionState } from "@/stores/sessionState";
import { t } from "@/i18n";
import { findToolPlayer } from "./page/lookupData";
import { QUEUE_FILTER_TABS } from "@/features/lookup/widgets/shared";
import { show, type ToolPlayer } from "./ProfileTools";
import { RiotIdInput } from "./RiotIdInput";
import { SharedMatches } from "./SharedMatches";

/** The two on the page, kept for the session; a profile's Compare button sets the first. */
export const COMPARE_KEYS = ["lookup.compare.a", "lookup.compare.b"] as const;

const rankText = (q: ToolPlayer["solo"]) => (q?.tier && isRanked(q.tier) ? `${formatRank(q.tier, q.division ?? "NA")} · ${t("{n} LP", { n: q.leaguePoints ?? 0 })}` : t("Unranked"));

/** A player's season, as it comes in. */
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
          setState({ of: puuid, games: snap.details.map((d) => matchDetailToSummary(d, who)).filter((g): g is MatchGame => !!g && !isCustomMatch(g)), loading: snap.loading });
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
    <div className="grid h-[36px] grid-cols-[84px_minmax(0,1fr)_84px] items-center gap-3">
      <span className={`text-right text-[14px] tabular-nums ${cls(0)}`}>{show(a, row.digits, row.percent)}</span>
      <div>
        <div className="mb-[4px] text-center text-[12px] leading-[14px] text-grey-faint">{t(row.label)}</div>
        <div className="flex h-[4px] gap-[2px]">
          <span className={`transition-[width,background-color] duration-300 ${row.ahead === 0 ? "bg-gold-2" : "bg-hex-line2"}`} style={{ width: `${share}%` }} />
          <span className={`min-w-0 flex-1 transition-colors duration-300 ${row.ahead === 1 ? "bg-gold-2" : "bg-hex-line2"}`} />
        </div>
      </div>
      <span className={`text-[14px] tabular-nums ${cls(1)}`}>{show(b, row.digits, row.percent)}</span>
    </div>
  );
}

/** One side: the player, or the box that finds one. */
function Side({ player, right = false, platform, viaClient, recent, me, taken, onPick }: { player: ToolPlayer | null; right?: boolean; platform: string; /** The client's own server is searched. */ viaClient: boolean; recent: string[]; me?: CurrentSummoner; /** Who is on the other side. */ taken?: string; onPick: (p: ToolPlayer | null) => void }) {
  const [typed, setTyped] = useState("");
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  async function choose(id: string, puuid?: string) {
    const [gameName = "", tagLine = ""] = id.split("#").map((x) => x.trim());
    if (!gameName || !tagLine) return setError(t("Enter a Riot ID like Name#TAG."));
    const mine = ++turn.current;
    setLooking(true);
    setError(null);
    try {
      const got = await findToolPlayer(gameName, tagLine, platform, viaClient ? platform : null, puuid);
      if (mine !== turn.current) return;
      if (!got) setError(t("No player found with that Riot ID."));
      else if (got.puuid === taken) setError(t("Enter two different players."));
      else {
        setTyped("");
        onPick(got);
      }
    } catch (e) {
      if (mine !== turn.current) return;
      const message = errorMessage(e);
      setError(message === "PLAYER_NOT_FOUND" ? t("No player found with that Riot ID.") : message === "NETWORK_ERROR" ? t("Could not reach profile servers. Check your internet connection and try again.") : message);
    } finally {
      if (mine === turn.current) setLooking(false);
    }
  }
  const mine = me?.gameName && me.tagLine && me.puuid !== taken ? `${me.gameName}#${me.tagLine}` : null;
  return (
    <div className="min-w-0 flex-1">
      <FadeSwitch id={player ? player.puuid : "none"}>
        {player ? (
          <div className={`flex h-[64px] min-w-0 items-center gap-4 ${right ? "flex-row-reverse text-right" : ""}`}>
            <SummonerIcon id={player.icon || 29} size={56} />
            <div className="min-w-0">
              <div className="truncate text-[16px] font-bold text-gold-1" onContextMenu={playerMenu(player)}>
                {player.gameName} <span className="font-normal text-grey-faint">#{player.tagLine}</span>
              </div>
              <div className="truncate text-[12px] text-grey-muted">
                {PLATFORM_REGION[player.platformId] ?? player.platformId} · {rankText(player.solo)}
              </div>
            </div>
            <button type="button" onClick={() => onPick(null)} aria-label={t("Choose another player")} title={t("Choose another player")} className="shrink-0 p-1 text-grey-2 transition-colors hover:text-gold-1">
              <X size={15} />
            </button>
          </div>
        ) : (
          <div className="h-[64px]">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void choose(typed);
              }}
            >
              <RiotIdInput value={typed} onChange={setTyped} onPick={(id, puuid) => void choose(id, puuid)} recent={recent} placeholder={t("Name#TAG")} platform={viaClient ? undefined : platform} />
              <button type="submit" className="lol-btn h-9 w-[72px] shrink-0 !px-0 !py-0" disabled={looking || !typed.trim()}>
                {looking ? <Spinner size={14} /> : t("Add")}
              </button>
            </form>
            <div className="mt-1.5 flex h-[18px] items-center text-[12px] text-grey-faint">
              {mine && viaClient ? (
                <button type="button" className="text-gold-3 transition-colors hover:text-gold-1" onClick={() => void choose(mine, me!.puuid)}>
                  {t("Use my account")}
                </button>
              ) : right ? (
                t("Player 2")
              ) : (
                t("Player 1")
              )}
            </div>
          </div>
        )}
      </FadeSwitch>
      <Collapse open={!!error}>
        <div className="pt-2">{error && <InlineError message={error} />}</div>
      </Collapse>
    </div>
  );
}

export function ComparePage({ recent, platform, onPlatformChange, onOpenMatchId }: { recent: string[]; /** The server picked for searches without the client. */ platform: string; onPlatformChange: (p: string) => void; onOpenMatchId: (gameId: number) => void }) {
  const connected = useIsConnected();
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const clientPlatform = connected && region?.region ? canonicalPlatform(region.region) : null;
  const [a, setA] = useSessionState<ToolPlayer | null>(COMPARE_KEYS[0], null);
  const [b, setB] = useSessionState<ToolPlayer | null>(COMPARE_KEYS[1], null);
  // The server to look on: the one already picked player's, then the client's.
  const [picked, setPicked] = useState<string | null>(null);
  const server = picked ?? a?.platformId ?? b?.platformId ?? clientPlatform ?? canonicalPlatform(platform);
  const viaClient = server === clientPlatform;
  const [queue, setQueue] = useSessionState<QueueFilterId>("lookup.compare.queue", "all");
  const [ofA, ofB] = [useSeason(a), useSeason(b)];
  const champs = useChampions();
  const [x, y] = useMemo(() => [ofA.games, ofB.games].map((list) => numbersOf(list.filter((g) => matchesQueueFilter(g, queue)))) as [PlayerNumbers, PlayerNumbers], [ofA.games, ofB.games, queue]);
  const rows = useMemo(() => compareRows(x, y), [x, y]);
  const shared = useMemo(() => sharedChampions(x.summary, y.summary, 6), [x, y]);
  const busy = ofA.loading || ofB.loading;
  const side = { platform: server, viaClient, recent, me };
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-6 border-b border-hex-line pb-4">
        <Side {...side} player={a} taken={b?.puuid} onPick={setA} />
        <div className="flex w-[104px] shrink-0 flex-col items-center gap-2">
          <Select
            size="sm"
            // With both chosen there is nothing left to look for; its place stays.
            className={`w-full transition-opacity duration-200 ${a && b ? "invisible opacity-0" : ""}`}
            value={server}
            onChange={(v) => {
              setPicked(v);
              onPlatformChange(v);
            }}
            aria-label={t("Server")}
            options={Object.entries(PLATFORM_REGION).map(([id, name]) => ({ value: id, label: name }))}
          />
          <button
            type="button"
            disabled={!a && !b}
            onClick={() => {
              setA(b);
              setB(a);
            }}
            title={t("Swap the two players")}
            className="flex items-center gap-1 text-[12px] text-gold-3 transition-colors hover:text-gold-1 disabled:opacity-40"
          >
            <ArrowLeftRight size={12} /> {t("Swap")}
          </button>
        </div>
        <Side {...side} right player={b} taken={a?.puuid} onPick={setB} />
      </div>
      <FadeSwitch id={a && b ? `${a.puuid}:${b.puuid}` : "none"}>
        {!a || !b ? (
          <div className="flex h-[280px] flex-col items-center justify-center gap-3 text-center text-[13px] text-grey-faint">
            <Scale size={34} strokeWidth={1.2} className="text-gold-4" />
            <p className="max-w-[340px]">{t("Choose two players to see their season side by side and the matches they were both in.")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <Section
              title={t("This season")}
              actions={
                <span className="flex items-center gap-3 text-[12px] text-grey-faint">
                  <span className={`flex items-center gap-2 transition-opacity duration-200 ${busy ? "" : "opacity-0"}`}>
                    <Spinner size={12} /> {t("Loading matches…")}
                  </span>
                  <Select size="xs" className="w-[150px]" aria-label={t("Mode")} value={queue} onChange={(v) => setQueue(v as QueueFilterId)} options={QUEUE_FILTER_TABS.map((q) => ({ value: q.id, label: t(q.labelKey) }))} />
                </span>
              }
            >
              <div className="grid grid-cols-2 gap-x-10">
                {rows.map((r) => (
                  <Bar key={r.id} row={r} />
                ))}
              </div>
              <div className="mt-4 flex min-h-[36px] items-center gap-5">
                <span className="w-[110px] shrink-0 text-[12px] text-grey-faint">{t("Both play")}</span>
                {shared.length === 0 && <span className="text-[12px] text-grey-faint">{busy ? t("Loading matches…") : t("No champion in common.")}</span>}
                {shared.map((c) => (
                  <span key={c.championId} title={champs?.get(c.championId)?.name} className="flex min-w-0 items-center gap-2 text-[11px] leading-[15px] tabular-nums text-grey-1">
                    <ChampionIcon id={c.championId} size={32} />
                    <span className="min-w-0">
                      {c.rows.map((r, i) => (
                        <span key={i} className="block truncate">
                          {t("{n} games · {wr}%", { n: r.games, wr: Math.round(r.winRate) })}
                        </span>
                      ))}
                    </span>
                  </span>
                ))}
              </div>
            </Section>
            <SharedMatches a={a} b={b} viaClient={!!clientPlatform && a.platformId === clientPlatform && b.platformId === clientPlatform} onOpenMatchId={onOpenMatchId} />
          </div>
        )}
      </FadeSwitch>
    </div>
  );
}
