// Profile Analysis › Compare, lower half: the matches two players were both in, together or against
// each other.
import { useEffect, useMemo, useState } from "react";
import { playerMenu } from "@/components/PlayerMenu";
import { seasonStartMs } from "@/lib/season";
import { ChevronDown, ChevronRight, Users } from "lucide-react";
import { ChampionIcon, useQueueName } from "@/components/league";
import { EmptyState, InlineError, Section, Select, Spinner } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { errorMessage, formatNumber } from "@/lib/format";
import { extractEncounter, fetchSeasonGamesDetailed, getMatchDetail, primeMatchDetailCache, type EncounterMatch, type MatchSource } from "@/lib/matchAnalytics";
import { fetchExternalEncounters, fetchUggMatchDetail, hasFullDetailStats, hasUggMatchMeta } from "@/lib/externalProfile";
import { matchesQueueFilter, type QueueFilterId } from "@/lib/playerProfileAnalytics";
import type { MatchDetail } from "@/lib/types";
import { localeTag, t } from "@/i18n";
import type { ToolPlayer } from "./ProfileTools";

type EncounterTimeFilter = "all" | "7d" | "30d" | "90d";

const TIME_CUTOFF_DAYS: Record<Exclude<EncounterTimeFilter, "all">, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

type SharedMatch = EncounterMatch & { detail: MatchDetail };
interface Shared {
  puuidA: string;
  puuidB: string;
  nameA: string;
  nameB: string;
  scannedA: number;
  scannedB: number;
  source: MatchSource;
  sgpWarning?: string;
  matches: SharedMatch[];
}

/** Both players' matches through the client, where it can see them; OP.GG and U.GG otherwise. */
async function findShared(a: ToolPlayer, b: ToolPlayer, scope: "season" | "all", viaClient: boolean, alive: () => boolean, onProgress: (a: number, b: number) => void): Promise<Shared | null> {
  const names = { puuidA: a.puuid, puuidB: b.puuid, nameA: `${a.gameName}#${a.tagLine}`, nameB: `${b.gameName}#${b.tagLine}` };
  const outside = () => fetchExternalEncounters(a, b, a.platformId, (x, y) => alive() && onProgress(x, y));
  if (!viaClient) {
    const ext = await outside();
    return { ...names, scannedA: ext.scannedA, scannedB: ext.scannedB, source: "external", matches: ext.matches };
  }
  const since = scope === "all" ? 0 : seasonStartMs();
  const maxGames = scope === "all" ? 20000 : 2000;
  const seen = { a: 0, b: 0 };
  const [scanA, scanB] = await Promise.all([
    fetchSeasonGamesDetailed(a.puuid, since, maxGames, (n) => alive() && onProgress((seen.a = n), seen.b)),
    fetchSeasonGamesDetailed(b.puuid, since, maxGames, (n) => alive() && onProgress(seen.a, (seen.b = n))),
  ]);
  if (!alive()) return null;
  const ofB = new Set(scanB.games.map((g) => g.gameId));
  const sharedIds = scanA.games.filter((g) => ofB.has(g.gameId)).map((g) => g.gameId);
  // Shared matches' details, four at a time (most are already cached by the history pages).
  const matches: SharedMatch[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, sharedIds.length) }, async () => {
      while (next < sharedIds.length && alive()) {
        const d = await getMatchDetail(sharedIds[next++]!);
        const enc = d ? extractEncounter(d, a.puuid, b.puuid) : null;
        if (d && enc) matches.push({ ...enc, detail: d });
      }
    }),
  );
  if (!alive()) return null;
  let source: MatchSource = scanA.source === "sgp" && scanB.source === "sgp" ? "sgp" : "lcu";
  let [scannedA, scannedB] = [scanA.games.length, scanB.games.length];
  // Where the long history wasn't to be had for one of them, OP.GG and U.GG fill in past the
  // client's last 20 games.
  if (source === "lcu") {
    const ext = await outside().catch(() => null);
    if (!alive()) return null;
    if (ext) {
      for (const em of ext.matches) {
        const dup = matches.some((m) => m.gameId === em.gameId || (Math.abs(m.gameCreation - em.gameCreation) <= 180_000 && m.playerA.championId === em.playerA.championId));
        if (!dup) matches.push(em);
      }
      if (ext.scannedA > 0 || ext.scannedB > 0) {
        [scannedA, scannedB] = [Math.max(scannedA, ext.scannedA), Math.max(scannedB, ext.scannedB)];
        source = "external";
      }
    }
  }
  matches.sort((x, y) => y.gameCreation - x.gameCreation);
  return { ...names, scannedA, scannedB, source, sgpWarning: scanA.sgpError || scanB.sgpError, matches };
}

export function SharedMatches({ a, b, viaClient, onOpenMatchId }: { a: ToolPlayer; b: ToolPlayer; /** The client is open on their server. */ viaClient: boolean; onOpenMatchId: (gameId: number) => void }) {
  const queueLabel = useQueueName();
  // This season (fast), or every match the client still keeps (about two years).
  const [scope, setScope] = useState<"season" | "all">("season");
  const [progress, setProgress] = useState<{ a: number; b: number } | null>(null);
  const [openGameId, setOpenGameId] = useState<number | null>(null);
  const [modeFilter, setModeFilter] = useState<QueueFilterId>("all");
  const [timeFilter, setTimeFilter] = useState<EncounterTimeFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Shared | null>(null);
  const sameServer = a.platformId === b.platformId;

  useEffect(() => {
    if (!sameServer) return;
    let on = true;
    const alive = () => on;
    setError(null);
    setOpenGameId(null);
    setProgress({ a: 0, b: 0 });
    void findShared(a, b, scope, viaClient, alive, (x, y) => setProgress({ a: x, b: y }))
      .then((found) => on && found && setRes(found))
      .catch((e) => on && setError(errorMessage(e)))
      .finally(() => on && setProgress(null));
    return () => void (on = false);
  }, [a, b, scope, viaClient, sameServer]);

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

  const heading = !res || !sameServer ? t("Shared matches") : res.matches.length === 0 ? t("No shared games found") : isFiltered && filteredMatches.length !== res.matches.length ? `${t("Met in {n} games", { n: filteredMatches.length })} (${res.matches.length})` : t("Met in {n} games", { n: filteredMatches.length });
  return (
    <Section
      title={heading}
      actions={
        <span className="flex items-center gap-3 text-[12px] tabular-nums text-grey-faint">
          {progress && (
            <>
              <Spinner size={12} /> {t("{n} matches read", { n: formatNumber(progress.a + progress.b) })}
            </>
          )}
          {viaClient && sameServer && (
            <Select
              size="xs"
              className="w-[150px]"
              value={scope}
              onChange={(v) => setScope(v as "season" | "all")}
              aria-label={t("Range")}
              options={[
                { value: "season", label: t("This season") },
                { value: "all", label: t("All available history") },
              ]}
            />
          )}
        </span>
      }
    >
      {error && <InlineError message={error} />}
      {!sameServer && <p className="text-[13px] text-grey-faint">{t("They play on different servers, so they can't have met.")}</p>}
      {sameServer && !res && !error && <p className="text-[13px] text-grey-faint">{t("Looking for matches both were in…")}</p>}
      {sameServer && res && (
        <FadeSwitch id={`${res.puuidA}:${res.puuidB}:${res.source}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hex-line pb-2.5 text-[12px] text-grey-1">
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
                            onOpenMatchId(m.gameId);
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
        </FadeSwitch>
      )}
    </Section>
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
                    <div className="min-w-0 flex-1 truncate" onContextMenu={playerMenu({ gameName: pl?.gameName, tagLine: pl?.tagLine, puuid: pl?.puuid })}>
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
