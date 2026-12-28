// The search with a server for each player.
import { useEffect, useState, type FormEvent } from "react";
import { ChevronRight, Globe, Search } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { EmptyState, InlineError, Section, Spinner } from "@/components/ui";
import { recordSeenPlayers } from "@/lib/seenPlayers";
import { errorMessage } from "@/lib/format";
import { searchAcrossRegions, type ExternalSearchHit } from "@/lib/externalProfile";
import { t } from "@/i18n";
import { useLookupSession } from "@/features/lookup/page/lookupData";

const MAJOR_SERVERS: { id: string; label: string }[] = [
  { id: "TR1", label: "TR" },
  { id: "EUW1", label: "EUW" },
  { id: "EUN1", label: "EUNE" },
  { id: "NA1", label: "NA" },
  { id: "KR", label: "KR" },
  { id: "RU", label: "RU" },
  { id: "BR1", label: "BR" },
  { id: "OC1", label: "OCE" },
  { id: "JP1", label: "JP" },
  { id: "ME1", label: "ME" },
];
export function DetailedSearch({
  initialQuery,
  onPick,
}: {
  initialQuery?: { query: string; allServers?: boolean; seq: number } | null;
  onPick: (hit: ExternalSearchHit) => void;
}) {
  const {
    detailedQuery: query,
    detailedHits: hits,
    detailedServers: servers,
    set: setLookupSession,
    setDetailedServers: setServers,
  } = useLookupSession();
  const setQuery = (v: string) => setLookupSession({ detailedQuery: v });
  const setHits = (v: ExternalSearchHit[] | null) => setLookupSession({ detailedHits: v });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleServer = (id: string) => {
    setServers((cur) => (cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : [...cur, id]));
  };

  async function executeSearch(rawQuery: string, targetServers: string[]) {
    const q = rawQuery.trim();
    if (q.length < 2) {
      setError(t("Enter at least 2 characters."));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await searchAcrossRegions(q, targetServers);
      setHits(res);
      if (res.length) {
        recordSeenPlayers(
          res.map((h) => ({
            id: `${h.gameName}#${h.tagLine}`,
            puuid: h.puuid,
            region: h.region,
            profileIconId: h.profileIconId,
            level: h.level || undefined,
          })),
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!initialQuery?.query) return;
    const targetServers = initialQuery.allServers ? MAJOR_SERVERS.map((s) => s.id) : servers;
    setQuery(initialQuery.query);
    if (initialQuery.allServers) setServers(targetServers);
    void executeSearch(initialQuery.query, targetServers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery?.seq]);

  function runSearch(e: FormEvent) {
    e.preventDefault();
    void executeSearch(query, servers);
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-[12px] text-grey-muted">
        {t("Search a player name or Riot ID across multiple servers at once to find accounts even if you don't know their tag or region.")}
      </p>
        <form onSubmit={runSearch} className="flex flex-col gap-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
              <input
                className="lol-input pl-9"
                placeholder={t("Riot ID or name (e.g. Name#TAG or Name)")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
            </div>
            <button className="lol-btn-play w-32" disabled={busy || query.trim().length < 2}>
              {busy ? <Spinner size={14} /> : t("Search")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="mr-1 text-[12px] text-grey-faint">{t("Servers")}:</span>
            {MAJOR_SERVERS.map((s) => {
              const active = servers.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleServer(s.id)}
                  className={`lol-chip h-6 cursor-pointer transition-colors ${
                    active ? "border-gold-2 bg-gold-6/60 text-gold-1" : "text-grey-faint hover:border-grey-2 hover:text-grey-1"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setServers(servers.length === MAJOR_SERVERS.length ? ["TR1", "EUW1", "EUN1", "NA1", "KR"] : MAJOR_SERVERS.map((s) => s.id))}
              className="ml-auto text-[11px] text-gold-3 hover:text-gold-1"
            >
              {servers.length === MAJOR_SERVERS.length ? t("Top 5 servers") : t("All servers")}
            </button>
          </div>
        </form>

      {error && <InlineError message={error} />}

      {busy && (
        <div className="flex h-28 items-center justify-center gap-3 text-[13px] text-grey-muted">
          <Spinner size={18} />
          <span>{t("Searching across {n} servers…", { n: servers.length })}</span>
        </div>
      )}

      {!busy && hits && (
        <Section title={t("Results ({n})", { n: hits.length })}>
          {hits.length === 0 ? (
            <EmptyState
              icon={<Globe size={26} />}
              title={t("No players found")}
              detail={t("No matching accounts were found across the selected servers.")}
            />
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {hits.map((hit) => {
                const full = `${hit.gameName}#${hit.tagLine}`;
                return (
                  <button
                    key={`${hit.platformId}:${full}`}
                    type="button"
                    onClick={() => onPick(hit)}
                    className="lol-card flex items-center gap-3 p-3 text-left"
                  >
                    <SummonerIcon id={hit.profileIconId} size={44} level={hit.level > 0 ? hit.level : undefined} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-gold-1">
                        {hit.gameName} <span className="font-normal text-grey-faint">#{hit.tagLine}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-grey-2">
                        <span className="lol-chip">{hit.region}</span>
                        {hit.level > 0 && <span>{t("Level {n}", { n: hit.level })}</span>}
                      </div>
                    </div>
                    <ChevronRight size={14} className="shrink-0 text-grey-faint" />
                  </button>
                );
              })}
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
