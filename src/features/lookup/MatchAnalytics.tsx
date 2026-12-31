// Frequent teammates sidebar panel + "Have two players met this season?" tool.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { seasonStartMs } from "@/lib/season";
import { ArrowLeftRight, ChevronDown, ChevronRight, Users } from "lucide-react";
import { ChampionIcon, SummonerIcon, useQueueName } from "@/components/league";
import { EmptyState, InlineError, Notice, Panel, Select, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage, formatNumber } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import {
  computeFrequentTeammates,
  extractEncounter,
  fetchSeasonGamesDetailed,
  getCachedMatchDetail,
  getMatchDetail,
  primeMatchDetailCache,
  type EncounterMatch,
  type FrequentTeammate,
  type MatchSource,
} from "@/lib/matchAnalytics";
import {
  externalPuuid,
  fetchExternalEncounters,
  fetchUggMatchDetail,
  hasFullDetailStats,
  hasUggMatchMeta,
  resolveExternalIdentities,
} from "@/lib/externalProfile";
import { PLATFORM_REGION } from "@/lib/riotIdSuggest";
import { matchesQueueFilter, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { CurrentSummoner, MatchDetail, MatchGame, RegionLocale } from "@/lib/types";
import { useIsConnected } from "@/stores/connection";
import { AnimatePresence, motion } from "framer-motion";
import { AutoHeight, EASE, useReduceMotion } from "@/components/motion";
import { RiotIdInput } from "./RiotIdInput";
import { localeTag, t } from "@/i18n";

export function FrequentTeammates({
  games,
  focusPuuid,
  altPuuid,
  gameName,
  tagLine,
  platform,
  preloadedDetails,
  loadingExternal = false,
  scopeNote,
  onSelect,
}: {
  games: MatchGame[];
  focusPuuid: string;
  altPuuid?: string;
  gameName?: string;
  tagLine?: string;
  platform?: string;
  preloadedDetails?: MatchDetail[];
  loadingExternal?: boolean;
  scopeNote?: string;
  onSelect: (riotId: string, puuid?: string) => void;
}) {
  const connected = useIsConnected();
  const reduceMotion = useReduceMotion();
  const [list, setList] = useState<FrequentTeammate[] | null>(null);
  const computedOnce = useRef(false);
  // The whole season has room for a longer list than a page of matches.
  const limit = preloadedDetails !== undefined ? 20 : 8;
  const [loading, setLoading] = useState(false);

  const normalizeFocusDetails = (rawDetails: MatchDetail[]): MatchDetail[] => {
    const targetName = (gameName ?? "").trim().toLowerCase();
    const targetTag = (tagLine ?? "").trim().toLowerCase();
    return rawDetails.map((d) => {
      if (d.participantIdentities.some((x) => x.player.puuid === focusPuuid)) return d;
      const idx = d.participantIdentities.findIndex((x) => {
        if (altPuuid && x.player.puuid === altPuuid) return true;
        if (!targetName) return false;
        const pName = (x.player.gameName ?? "").trim().toLowerCase();
        if (pName !== targetName) return false;
        const pTag = (x.player.tagLine ?? "").trim().toLowerCase();
        return !targetTag || !pTag || pTag === targetTag;
      });
      if (idx < 0) return d;
      return {
        ...d,
        participantIdentities: d.participantIdentities.map((x, i) =>
          i === idx ? { ...x, player: { ...x.player, puuid: focusPuuid } } : x,
        ),
      };
    });
  };

  useEffect(() => {
    let alive = true;

    const enrichTop = async (base: FrequentTeammate[]) => {
      const top = base.slice(0, limit);
      if (!top.length) return;
      if (connected) {
        const realPuuids = top.map((x) => x.puuid).filter((p) => p && !p.startsWith("ext:"));
        if (!realPuuids.length) return;
        // Names already looked up this session are reused; the rest go in small batches, since the
        // client rejects long lists (400) and rate-limits (429) repeated ones.
        const missing = realPuuids.filter((p) => !liveSummonerCache.has(p));
        for (let i = 0; i < missing.length; i += 8) {
          const fresh = await lcu
            .post<LiveSummoner[]>("/lol-summoner/v2/summoners/puuid", missing.slice(i, i + 8))
            .catch(() => null);
          if (!alive) return;
          if (Array.isArray(fresh)) for (const s of fresh) if (s?.puuid) liveSummonerCache.set(s.puuid, s);
        }
        const byP = new Map(realPuuids.flatMap((p) => (liveSummonerCache.has(p) ? [[p, liveSummonerCache.get(p)!] as const] : [])));
        if (byP.size === 0) return;
        setList((cur) =>
          cur
            ? cur.map((tm) => {
                const live = byP.get(tm.puuid);
                return live
                  ? {
                      ...tm,
                      gameName: live.gameName || tm.gameName,
                      tagLine: live.tagLine || tm.tagLine,
                      profileIcon: live.profileIconId || tm.profileIcon,
                    }
                  : tm;
              })
            : cur,
        );
      } else {
        const resolved = await resolveExternalIdentities(top, platform || games[0]?.platformId || "TR1");
        if (!alive || resolved.size === 0) return;
        setList((cur) =>
          cur
            ? cur.map((tm) => {
                const live = resolved.get(tm.puuid);
                return live
                  ? {
                      ...tm,
                      gameName: live.gameName || tm.gameName,
                      tagLine: live.tagLine || tm.tagLine,
                      profileIcon: live.profileIcon || tm.profileIcon,
                    }
                  : tm;
              })
            : cur,
        );
      }
    };

    if (preloadedDetails !== undefined) {
      if (preloadedDetails.length === 0) {
        setList(loadingExternal ? null : []);
        setLoading(loadingExternal);
        return () => {
          alive = false;
        };
      }
      // Counting teammates over a whole season is heavy: after the first time, wait until the
      // filter's animations have played so the work doesn't stutter them.
      const run = () => {
        if (!alive) return;
        const normalized = normalizeFocusDetails(preloadedDetails);
        const base = computeFrequentTeammates(normalized, focusPuuid);
        setList(base);
        setLoading(false);
        void enrichTop(base);
      };
      const timer = window.setTimeout(run, computedOnce.current ? 340 : 0);
      computedOnce.current = true;
      return () => {
        alive = false;
        window.clearTimeout(timer);
      };
    }

    if (!games.length) {
      setList([]);
      setLoading(false);
      return;
    }

    setList(null);
    setLoading(true);
    const ids = games.slice(0, 200).map((g) => g.gameId);
    const details: MatchDetail[] = [];
    let idx = 0;

    async function worker() {
      while (idx < ids.length && alive) {
        const gid = ids[idx++]!;
        const d = getCachedMatchDetail(gid) ?? (connected ? await getMatchDetail(gid) : null);
        if (d) details.push(d);
      }
    }

    void Promise.all(Array.from({ length: 4 }, worker)).then(async () => {
      if (!alive) return;
      const base = computeFrequentTeammates(normalizeFocusDetails(details), focusPuuid);
      setList(base);
      setLoading(false);
      await enrichTop(base);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preloadedDetails, loadingExternal, games, focusPuuid, altPuuid, gameName, tagLine, platform, connected]);

  const showSkeleton = (loading || loadingExternal) && !list;
  const scannedMatchesCount = preloadedDetails !== undefined ? preloadedDetails.length : Math.min(200, games.length);

  return (
    <Panel
      title={t("Played with")}
      actions={loadingExternal ? <Spinner size={10} /> : undefined}
      className={limit > 8 ? "" : "xl:sticky xl:top-5"}
      bodyClassName="p-0"
    >
      {scopeNote && (
        <div className="flex flex-wrap items-center gap-1 border-b border-hex-line bg-hex-black/30 px-3 py-1.5">
          {scopeNote.split(" · ").map((part, i) => (
            <span key={i} className={`text-[10.5px] tabular-nums ${i === 0 ? "font-semibold text-gold-2" : "text-grey-faint"}`}>
              {i > 0 && <span className="mr-1 text-grey-3">·</span>}
              {part}
            </span>
          ))}
        </div>
      )}
      {showSkeleton && (
        <div className="divide-y divide-hex-line">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-2.5 px-3 py-2">
              <div className={`h-[30px] w-[30px] shrink-0 rounded-full border border-hex-line bg-hex-raised ${reduceMotion ? "" : "animate-pulse"}`} />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className={`h-3 w-24 bg-hex-line/70 ${reduceMotion ? "" : "animate-pulse"}`} />
                <div className={`h-2.5 w-16 bg-hex-line/45 ${reduceMotion ? "" : "animate-pulse"}`} />
              </div>
              <div className={`h-3 w-8 bg-hex-line/55 ${reduceMotion ? "" : "animate-pulse"}`} />
            </div>
          ))}
        </div>
      )}
      {!showSkeleton && list && list.length === 0 && (
        <p className="p-4 text-[12px] text-grey-faint">{t("No repeat teammates in the last {n} games.", { n: scannedMatchesCount })}</p>
      )}
      {list && list.length > 0 && (
        <AutoHeight>
          {/* Players who stay in the list slide to their new place when the filter changes. */}
          <div>
            <AnimatePresence initial={false}>
            {list.slice(0, limit).map((tm, idx) => {
              const wr = Math.round((tm.wins / tm.games) * 100);
              const riotId = tm.tagLine ? `${tm.gameName}#${tm.tagLine}` : tm.gameName;
              return (
                <motion.div
                  key={tm.puuid}
                  layout={reduceMotion ? false : "position"}
                  initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={reduceMotion ? { height: 0, opacity: 0, transition: { duration: 0 } } : { height: 0, opacity: 0, transition: { duration: 0.24, ease: EASE } }}
                  transition={{ duration: 0.3, delay: reduceMotion ? 0 : Math.min(idx, 10) * 0.015, ease: EASE, layout: { duration: 0.34, ease: EASE } }}
                  className="overflow-hidden border-b border-hex-line bg-hex-panel last:border-b-0"
                >
                  <button
                    type="button"
                    onClick={() => (tm.tagLine || (tm.puuid && !tm.puuid.startsWith("ext:"))) && onSelect(riotId, tm.puuid)}
                    disabled={!tm.tagLine && (!tm.puuid || tm.puuid.startsWith("ext:"))}
                    title={tm.tagLine ? riotId : undefined}
                    className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors enabled:hover:bg-hex-raised disabled:cursor-default"
                  >
                    <SummonerIcon id={tm.profileIcon > 0 ? tm.profileIcon : 29} size={30} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-medium text-gold-1">
                        {tm.gameName}
                        {tm.tagLine && <span className="text-grey-faint"> #{tm.tagLine}</span>}
                      </div>
                      <div className="text-[11px] text-grey-faint">
                        {t("{n} games", { n: tm.games })} · {t("{w}W {l}L", { w: tm.wins, l: tm.games - tm.wins })}
                      </div>
                    </div>
                    <span className={`shrink-0 text-[12px] font-semibold tabular-nums ${wr >= 50 ? "text-win" : "text-loss"}`}>{t("{n}%", { n: wr })}</span>
                  </button>
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>
        </AutoHeight>
      )}
    </Panel>
  );
}

interface LiveSummoner {
  puuid: string;
  gameName: string;
  tagLine: string;
  profileIconId: number;
}
/** Current names and icons of teammates, looked up through the client once per session. */
const liveSummonerCache = new Map<string, LiveSummoner>();

function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const i = input.lastIndexOf("#");
  if (i <= 0 || i === input.length - 1) return null;
  const gameName = input.slice(0, i).trim();
  const tagLine = input.slice(i + 1).trim();
  return gameName && tagLine ? { gameName, tagLine } : null;
}

type EncounterTimeFilter = "all" | "7d" | "30d" | "90d";

const TIME_CUTOFF_DAYS: Record<Exclude<EncounterTimeFilter, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

export function EncounterChecker({
  recent,
  platform = "TR1",
  onPlatformChange,
  onOpenMatchId,
}: {
  recent: string[];
  platform?: string;
  onPlatformChange?: (platform: string) => void;
  onOpenMatchId?: (gameId: number) => void;
}) {
  const connected = useIsConnected();
  const queueLabel = useQueueName();
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner");
  const { data: region } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const [localPlatform, setLocalPlatform] = useState(platform);
  const activePlatform = onPlatformChange ? platform : localPlatform;
  const setPlatform = onPlatformChange ?? setLocalPlatform;
  const [aInput, setAInput] = useState("");
  const [bInput, setBInput] = useState("");
  // This season (fast), or every match the client still keeps (about two years).
  const [scope, setScope] = useState<"season" | "all">("season");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ a: number; b: number } | null>(null);
  const [openGameId, setOpenGameId] = useState<number | null>(null);
  const [modeFilter, setModeFilter] = useState<QueueFilterId>("all");
  const [timeFilter, setTimeFilter] = useState<EncounterTimeFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{
    puuidA: string;
    puuidB: string;
    nameA: string;
    nameB: string;
    scannedA: number;
    scannedB: number;
    source: MatchSource;
    sgpWarning?: string;
    matches: (EncounterMatch & { detail: MatchDetail })[];
  } | null>(null);
  const runId = useRef(0);

  useEffect(() => () => {
    runId.current++;
  }, []);

  async function resolvePuuid(raw: string): Promise<{ puuid: string; gameName: string; tagLine: string; label: string }> {
    const parsed = parseRiotId(raw);
    if (!parsed) throw new Error(t("Enter a Riot ID like Name#TAG."));
    const q = `gameName=${encodeURIComponent(parsed.gameName)}&tagLine=${encodeURIComponent(parsed.tagLine)}`;
    const alias = await lcu.get<{ puuid: string }>(`/lol-summoner/v1/alias/lookup?${q}`);
    if (!alias?.puuid) throw new Error(t("No player named {id} in {region}.", { id: `${parsed.gameName}#${parsed.tagLine}`, region: t("your region") }));
    return {
      puuid: alias.puuid,
      gameName: parsed.gameName,
      tagLine: parsed.tagLine,
      label: `${parsed.gameName}#${parsed.tagLine}`,
    };
  }

  async function check(e: FormEvent) {
    e.preventDefault();
    const req = ++runId.current;
    const alive = () => runId.current === req;
    setError(null);
    setBusy(true);
    setOpenGameId(null);
    setModeFilter("all");
    setTimeFilter("all");
    setProgress({ a: 0, b: 0 });
    try {
      if (!connected) {
        const parsedA = parseRiotId(aInput);
        const parsedB = parseRiotId(bInput);
        if (!parsedA || !parsedB) throw new Error(t("Enter a Riot ID like Name#TAG."));
        if (
          parsedA.gameName.toLowerCase() === parsedB.gameName.toLowerCase() &&
          parsedA.tagLine.toLowerCase() === parsedB.tagLine.toLowerCase()
        ) {
          setError(t("Enter two different players."));
          return;
        }
        const puuidA = externalPuuid(parsedA.gameName, parsedA.tagLine);
        const puuidB = externalPuuid(parsedB.gameName, parsedB.tagLine);
        const ext = await fetchExternalEncounters(
          { ...parsedA, puuid: puuidA },
          { ...parsedB, puuid: puuidB },
          activePlatform,
          (a, b) => alive() && setProgress({ a, b }),
        );
        if (!alive()) return;
        setRes({
          puuidA,
          puuidB,
          nameA: `${parsedA.gameName}#${parsedA.tagLine}`,
          nameB: `${parsedB.gameName}#${parsedB.tagLine}`,
          scannedA: ext.scannedA,
          scannedB: ext.scannedB,
          source: "external",
          matches: ext.matches,
        });
        return;
      }

      const [pA, pB] = await Promise.all([resolvePuuid(aInput), resolvePuuid(bInput)]);
      if (!alive()) return;
      if (pA.puuid === pB.puuid) {
        setError(t("Enter two different players."));
        return;
      }
      const since = scope === "all" ? 0 : seasonStartMs();
      const maxGames = scope === "all" ? 20000 : 2000;
      const [scanA, scanB] = await Promise.all([
        fetchSeasonGamesDetailed(pA.puuid, since, maxGames, (n) => alive() && setProgress((p) => ({ a: n, b: p?.b ?? 0 }))),
        fetchSeasonGamesDetailed(pB.puuid, since, maxGames, (n) => alive() && setProgress((p) => ({ a: p?.a ?? 0, b: n }))),
      ]);
      if (!alive()) return;
      const gamesA = scanA.games;
      const gamesB = scanB.games;
      const setB = new Set(gamesB.map((g) => g.gameId));
      const sharedIds = gamesA.filter((g) => setB.has(g.gameId)).map((g) => g.gameId);

      // Shared matches' details, four at a time (most are already cached by the history pages).
      const matches: (EncounterMatch & { detail: MatchDetail })[] = [];
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(4, sharedIds.length) }, async () => {
          while (next < sharedIds.length && alive()) {
            const gid = sharedIds[next++]!;
            const d = await getMatchDetail(gid);
            const enc = d ? extractEncounter(d, pA.puuid, pB.puuid) : null;
            if (d && enc) matches.push({ ...enc, detail: d });
          }
        }),
      );
      if (!alive()) return;

      let source: MatchSource = scanA.source === "sgp" && scanB.source === "sgp" ? "sgp" : "lcu";
      let scannedA = gamesA.length;
      let scannedB = gamesB.length;
      const sgpWarning = scanA.sgpError || scanB.sgpError;

      // If SGP wasn't available for either player, automatically pull OP.GG + U.GG
      // matches too so we aren't boxed into LCU's 20-game cap.
      if (source === "lcu") {
        try {
          const ext = await fetchExternalEncounters(
            { gameName: pA.gameName, tagLine: pA.tagLine, puuid: pA.puuid },
            { gameName: pB.gameName, tagLine: pB.tagLine, puuid: pB.puuid },
            region?.region || activePlatform,
          );
          if (!alive()) return;
          for (const em of ext.matches) {
            const dup = matches.some(
              (m) =>
                m.gameId === em.gameId ||
                (Math.abs(m.gameCreation - em.gameCreation) <= 180_000 && m.playerA.championId === em.playerA.championId),
            );
            if (!dup) matches.push(em);
          }
          if (ext.scannedA > 0 || ext.scannedB > 0) {
            scannedA = Math.max(scannedA, ext.scannedA);
            scannedB = Math.max(scannedB, ext.scannedB);
            source = "external";
          }
        } catch {
          /* keep LCU results if external failed */
        }
      }

      matches.sort((x, y) => y.gameCreation - x.gameCreation);
      setRes({
        puuidA: pA.puuid,
        puuidB: pB.puuid,
        nameA: pA.label,
        nameB: pB.label,
        scannedA,
        scannedB,
        source,
        sgpWarning,
        matches,
      });
    } catch (err) {
      if (alive()) setError(errorMessage(err));
    } finally {
      if (alive()) {
        setBusy(false);
        setProgress(null);
      }
    }
  }

  const filteredMatches = useMemo(() => {
    const list = res?.matches ?? [];
    if (!list.length) return list;
    const cutoff = timeFilter === "all" ? 0 : Date.now() - TIME_CUTOFF_DAYS[timeFilter] * 86_400_000;
    return list.filter((m) => {
      if (modeFilter !== "all" && !matchesQueueFilter({ queueId: m.queueId, gameMode: m.gameMode }, modeFilter)) {
        return false;
      }
      if (cutoff > 0 && m.gameCreation < cutoff) return false;
      return true;
    });
  }, [res, modeFilter, timeFilter]);

  const sameTeamCount = filteredMatches.filter((m) => m.sameTeam).length;
  const oppCount = filteredMatches.length - sameTeamCount;
  // Together: wins and losses as a team. Against each other: who won how often.
  const together = filteredMatches.filter((m) => m.sameTeam);
  const togetherWins = together.filter((m) => m.playerA.win).length;
  const against = filteredMatches.filter((m) => !m.sameTeam);
  const aWins = against.filter((m) => m.playerA.win && !m.playerB.win).length;
  const bWins = against.filter((m) => m.playerB.win && !m.playerA.win).length;
  const isFiltered = modeFilter !== "all" || timeFilter !== "all";

  return (
    <div className="flex flex-col gap-5">
      <Notice>
        {connected
          ? t("Checks both players' match histories via the Client (this season, or everything it keeps), with OP.GG + U.GG as a fallback, across all game modes.")
          : t("The client is closed: checking shared matches via OP.GG + U.GG for the server you pick.")}
      </Notice>
      <Panel bodyClassName="p-4">
        <form onSubmit={check} className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex min-h-[18px] items-center justify-between gap-2 text-[11px] font-display uppercase tracking-client text-grey-faint">
                <span>{t("Player 1")}</span>
                {connected && me?.gameName && me?.tagLine && (
                  <button
                    type="button"
                    className="font-sans text-[11px] normal-case tracking-normal text-gold-3 hover:text-gold-1"
                    onClick={() => setAInput(`${me.gameName}#${me.tagLine}`)}
                  >
                    {t("Use my account")}
                  </button>
                )}
              </div>
              <RiotIdInput
                value={aInput}
                onChange={setAInput}
                onPick={setAInput}
                recent={recent}
                platform={connected ? undefined : activePlatform}
                placeholder={t("Riot ID, e.g. Name#TAG")}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex min-h-[18px] items-center justify-between gap-2 text-[11px] font-display uppercase tracking-client text-grey-faint">
                <span>{t("Player 2")}</span>
                <button
                  type="button"
                  disabled={!aInput && !bInput}
                  className="flex items-center gap-1 font-sans text-[11px] normal-case tracking-normal text-gold-3 hover:text-gold-1 disabled:opacity-40"
                  onClick={() => {
                    setAInput(bInput);
                    setBInput(aInput);
                  }}
                  title={t("Swap the two players")}
                >
                  <ArrowLeftRight size={11} /> {t("Swap")}
                </button>
              </div>
              <RiotIdInput
                value={bInput}
                onChange={setBInput}
                onPick={setBInput}
                recent={recent}
                platform={connected ? undefined : activePlatform}
                placeholder={t("Riot ID, e.g. Name#TAG")}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {busy && progress && (
              <span className="text-[11px] tabular-nums text-grey-faint">
                {t("Player 1")}: {progress.a} · {t("Player 2")}: {progress.b}
              </span>
            )}
            {connected && (
              <Select
                className="w-40 shrink-0"
                value={scope}
                onChange={(v) => setScope(v as "season" | "all")}
                aria-label={t("Range")}
                options={[
                  { value: "season", label: t("This season") },
                  { value: "all", label: t("All available history") },
                ]}
              />
            )}
            {!connected && (
              <Select
                className="w-24 shrink-0"
                value={activePlatform}
                onChange={setPlatform}
                aria-label={t("Server")}
                options={Object.entries(PLATFORM_REGION).map(([id, name]) => ({ value: id, label: name }))}
              />
            )}
            <button className="lol-btn-play min-w-[160px]" disabled={busy || !aInput.trim() || !bInput.trim()}>
              {busy ? <Spinner size={14} /> : t("Check encounters")}
            </button>
          </div>
        </form>
      </Panel>

      {error && <InlineError message={error} />}

      {res && (
        <Panel
          title={
            res.matches.length === 0
              ? t("No shared games found")
              : isFiltered && filteredMatches.length !== res.matches.length
                ? `${t("Met in {n} games", { n: filteredMatches.length })} (${res.matches.length})`
                : t("Met in {n} games", { n: filteredMatches.length })
          }
          bodyClassName="p-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hex-line bg-hex-black/40 px-4 py-2.5 text-[12px] text-grey-1">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span title={t("Wins and losses when they were on the same team")}>
                {t("Same team")}: <strong className="text-win">{sameTeamCount}</strong>
                {sameTeamCount > 0 && (
                  <span className="ml-1 text-grey-faint">({t("{w}W {l}L", { w: togetherWins, l: sameTeamCount - togetherWins })})</span>
                )}
              </span>
              <span title={t("Who won when they played against each other")}>
                {t("Opponents")}: <strong className="text-loss">{oppCount}</strong>
                {oppCount > 0 && (
                  <span className="ml-1 text-grey-faint">
                    ({res.nameA.split("#")[0]} {aWins} – {bWins} {res.nameB.split("#")[0]})
                  </span>
                )}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-grey-faint">
              {res.matches.length > 0 && (
                <>
                  <Select
                    size="xs"
                    className="w-36"
                    aria-label={t("Mode")}
                    value={modeFilter}
                    onChange={(v) => {
                      setOpenGameId(null);
                      setModeFilter(v as QueueFilterId);
                    }}
                    options={[
                      { value: "all", label: t("All modes") },
                      { value: "solo", label: t("Solo / Duo") },
                      { value: "flex", label: t("Flex 5v5") },
                      { value: "normal", label: t("Normal") },
                      { value: "aram", label: t("ARAM") },
                      { value: "mayhem", label: t("ARAM: Mayhem") },
                      { value: "arena", label: t("Arena") },
                    ]}
                  />
                  <Select
                    size="xs"
                    className="w-32"
                    aria-label={t("Time range")}
                    value={timeFilter}
                    onChange={(v) => {
                      setOpenGameId(null);
                      setTimeFilter(v as EncounterTimeFilter);
                    }}
                    options={[
                      { value: "all", label: t("Any time") },
                      { value: "7d", label: t("Last 7 days") },
                      { value: "30d", label: t("Last 30 days") },
                      { value: "90d", label: t("Last 90 days") },
                    ]}
                  />
                </>
              )}
              <span className="lol-chip">
                {res.source === "sgp" ? t("Client") : res.source === "external" ? "OP.GG + U.GG" : "LCU"}
              </span>
              <span>
                {t("Checked {a} games for {nameA}, {b} games for {nameB}", {
                  a: res.scannedA,
                  nameA: res.nameA,
                  b: res.scannedB,
                  nameB: res.nameB,
                })}
              </span>
            </div>
          </div>
          {res.source === "lcu" && res.sgpWarning && (
            <div className="border-b border-hex-line bg-hex-black/25 px-4 py-1.5 text-[11px] text-grey-faint">
              {t("Extended client history was unavailable ({reason}); fell back to the 20-game cache.", { reason: res.sgpWarning })}
            </div>
          )}

          {res.matches.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users size={26} />}
                title={t("No shared games found")}
                detail={t("No overlapping matches were found in the match history returned by the client.")}
              />
            </div>
          ) : filteredMatches.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users size={26} />}
                title={t("No shared games match the selected filters.")}
                action={
                  <button
                    type="button"
                    className="lol-btn-ghost lol-btn-sm"
                    onClick={() => {
                      setModeFilter("all");
                      setTimeFilter("all");
                    }}
                  >
                    {t("Clear filters")}
                  </button>
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-hex-line">
              {filteredMatches.map((m) => {
                const isOpen = openGameId === m.gameId;
                return (
                  <div key={m.gameId}>
                    <div className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-hex-raised">
                      <button
                        type="button"
                        onClick={() => setOpenGameId(isOpen ? null : m.gameId)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        {isOpen ? <ChevronDown size={14} className="shrink-0 text-gold-2" /> : <ChevronRight size={14} className="shrink-0 text-grey-2" />}
                        <span
                          className={`lol-chip shrink-0 ${
                            m.sameTeam ? "border-win/50 text-win" : "border-loss/50 text-loss"
                          }`}
                        >
                          {m.sameTeam ? t("Same team") : t("Opponents")}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[12px] font-medium text-gold-1">{queueLabel(m.queueId, m.gameMode)}</div>
                          <div className="text-[11px] text-grey-faint">
                            {new Date(m.gameCreation).toLocaleDateString(localeTag(), { day: "numeric", month: "short", year: "numeric" })}
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-3 text-[12px] tabular-nums">
                        <button
                          type="button"
                          onClick={() => {
                            primeMatchDetailCache(m.detail);
                            onOpenMatchId?.(m.gameId);
                          }}
                          title={t("Match #{id}", { id: m.gameId })}
                          className="lol-chip cursor-pointer border-gold-4/50 text-gold-2 transition-colors hover:border-gold-2 hover:bg-gold-6/40 hover:text-gold-1"
                        >
                          #{m.gameId}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOpenGameId(isOpen ? null : m.gameId)}
                          className="flex flex-wrap items-center gap-3 text-left"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <ChampionIcon id={m.playerA.championId} size={28} />
                            <div className="min-w-0 max-w-[140px]">
                              <div className="truncate text-[11px] text-grey-faint" title={res.nameA}>
                                {res.nameA}
                              </div>
                              <div className={m.playerA.kills + m.playerA.deaths + m.playerA.assists > 0 ? (m.playerA.win ? "text-win" : "text-loss") : "text-grey-faint"}>
                                {m.playerA.kills + m.playerA.deaths + m.playerA.assists > 0
                                  ? `${m.playerA.kills}/${m.playerA.deaths}/${m.playerA.assists}`
                                  : "—"}
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 text-grey-faint">{m.sameTeam ? "&" : "×"}</span>
                          <div className="flex min-w-0 items-center gap-2">
                            <ChampionIcon id={m.playerB.championId} size={28} />
                            <div className="min-w-0 max-w-[140px]">
                              <div className="truncate text-[11px] text-grey-faint" title={res.nameB}>
                                {res.nameB}
                              </div>
                              <div className={m.playerB.kills + m.playerB.deaths + m.playerB.assists > 0 ? (m.playerB.win ? "text-win" : "text-loss") : "text-grey-faint"}>
                                {m.playerB.kills + m.playerB.deaths + m.playerB.assists > 0
                                  ? `${m.playerB.kills}/${m.playerB.deaths}/${m.playerB.assists}`
                                  : "—"}
                              </div>
                            </div>
                          </div>
                        </button>
                      </div>
                    </div>
                    {isOpen && <EncounterScoreboard detail={m.detail} puuidA={res.puuidA} puuidB={res.puuidB} />}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}

function EncounterScoreboard({ detail: initialDetail, puuidA, puuidB }: { detail: MatchDetail; puuidA: string; puuidB: string }) {
  const [detail, setDetail] = useState<MatchDetail>(initialDetail);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setDetail(initialDetail);
    if (hasFullDetailStats(initialDetail) || !hasUggMatchMeta(initialDetail.gameId)) return;
    let alive = true;
    setLoading(true);
    void fetchUggMatchDetail(initialDetail.gameId)
      .then((full) => {
        if (!alive || !full) return;
        const known = new Map<string, string>();
        for (const id of initialDetail.participantIdentities) {
          if (id.player.puuid === puuidA || id.player.puuid === puuidB) {
            known.set(`${id.player.gameName.toLowerCase()}#${id.player.tagLine.toLowerCase()}`, id.player.puuid);
          }
        }
        const merged: MatchDetail = {
          ...full,
          participantIdentities: full.participantIdentities.map((id) => {
            const key = `${id.player.gameName.toLowerCase()}#${id.player.tagLine.toLowerCase()}`;
            const p = known.get(key);
            return p ? { ...id, player: { ...id.player, puuid: p } } : id;
          }),
        };
        setDetail(merged);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [initialDetail, puuidA, puuidB]);

  if (loading && !hasFullDetailStats(detail)) {
    return (
      <div className="flex h-24 items-center justify-center border-t border-hex-line bg-hex-black/70">
        <Spinner size={18} />
      </div>
    );
  }

  const idMap = new Map(detail.participantIdentities.map((x) => [x.participantId, x.player]));
  const teams = [100, 200]
    .map((teamId) => ({
      teamId,
      win: detail.participants.find((p) => p.teamId === teamId)?.stats.win ?? false,
      players: detail.participants.filter((p) => p.teamId === teamId),
    }))
    .filter((team) => team.players.length > 0);

  const encCols = "grid grid-cols-[minmax(0,1fr)_68px_52px_68px] items-center gap-2";

  return (
    <div className="grid grid-cols-1 gap-3 border-t border-hex-line bg-hex-black/70 p-4 lg:grid-cols-2">
      {teams.map((team) => (
        <div key={team.teamId} className={`border border-hex-line border-l-[3px] bg-hex-panel/60 ${team.win ? "border-l-win" : "border-l-loss"}`}>
          <div className={`border-b border-hex-line px-3 py-1.5 font-display text-[11px] font-semibold uppercase tracking-client ${team.win ? "bg-win/5 text-win" : "bg-loss/5 text-loss"}`}>
            {team.win ? t("Victory") : t("Defeat")}
          </div>
          <div className={`${encCols} border-b border-hex-line/60 px-3 py-1 text-[10px] font-semibold uppercase tracking-client text-grey-2`}>
            <span>{t("Player")}</span>
            <span className="text-right">KDA</span>
            <span className="text-right">CS</span>
            <span className="text-right">{t("Damage")}</span>
          </div>
          <div className="divide-y divide-hex-line">
            {team.players.map((p) => {
              const pl = idMap.get(p.participantId);
              const highlight = pl?.puuid === puuidA || pl?.puuid === puuidB;
              const cs = (p.stats.totalMinionsKilled ?? 0) + (p.stats.neutralMinionsKilled ?? 0);
              const hasStats =
                p.stats.kills + p.stats.deaths + p.stats.assists + p.stats.goldEarned + p.stats.totalDamageDealtToChampions > 0 ||
                p.stats.champLevel > 0;
              return (
                <div
                  key={p.participantId}
                  className={`${encCols} border-l-2 px-3 py-1.5 text-[12px] ${highlight ? "border-l-gold-2 bg-gold-6/40" : "border-l-transparent"}`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <ChampionIcon id={p.championId} size={24} />
                    <div className="min-w-0 flex-1 truncate">
                      <span className={highlight ? "font-semibold text-gold-1" : "text-grey-1"}>{pl?.gameName || "—"}</span>
                      {pl?.tagLine && <span className="text-[11px] text-grey-faint"> #{pl.tagLine}</span>}
                    </div>
                  </div>
                  <div className="text-right tabular-nums text-gold-1">
                    {hasStats ? `${p.stats.kills}/${p.stats.deaths}/${p.stats.assists}` : "—"}
                  </div>
                  <div className="text-right text-[11px] tabular-nums text-grey-faint">
                    {hasStats ? `${cs} CS` : "—"}
                  </div>
                  <div className="text-right text-[11px] tabular-nums text-grey-1">
                    {hasStats ? formatNumber(p.stats.totalDamageDealtToChampions ?? 0) : "—"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
