// The names a player had before, on their profile's button.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ToolbarPopover } from "@/components/Popover";
import { Check, History } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useIsConnected } from "@/stores/connection";
import { getCachedMatchDetail, mergePastNameSources, normalizePastNameRecords, scanSgpPastNames, type PastNameCoverage, type PastNameRecord, type PastNameScanResult, type PastNameSource } from "@/lib/matchAnalytics";
import { mergeArchivedNames, pastNameArchiveKeys, usePastNamesArchive } from "@/stores/pastNamesArchive";
import { readProfile, saveProfilePart } from "@/lib/profileStore";
import { scanExternalPastNames } from "@/lib/externalProfile";
import type { MatchGame } from "@/lib/types";
import { localeTag, t } from "@/i18n";
import { type SavedNames, extResultKey } from "@/features/lookup/page/lookupData";

function pastNameSourceLabel(source: PastNameSource): string {
  if (source === "opgg") return "OP.GG";
  if (source === "ugg") return "U.GG";
  return t("Client");
}
export function PastNamesButton({
  currentGameName,
  currentTagLine,
  puuid,
  altPuuid,
  platformId,
  externalNames,
  games,
}: {
  currentGameName: string;
  currentTagLine: string;
  puuid?: string;
  altPuuid?: string;
  platformId: string;
  externalNames?: string[];
  games: MatchGame[];
}) {
  const connected = useIsConnected();
  const [open, setOpen] = useState(false);
  const [scanState, setScanState] = useState<{
    scanning: boolean;
    scannedGames: number;
    names: PastNameRecord[];
    coverage: PastNameCoverage[];
  }>({ scanning: false, scannedGames: 0, names: [], coverage: [] });
  const anchorRef = useRef<HTMLDivElement>(null);
  const archivePlayers = usePastNamesArchive((s) => s.players);
  const recordArchive = usePastNamesArchive((s) => s.record);
  const archiveKeys = useMemo(
    () => pastNameArchiveKeys({ puuids: [puuid, altPuuid], platformId, gameName: currentGameName, tagLine: currentTagLine }),
    [puuid, altPuuid, platformId, currentGameName, currentTagLine],
  );
  const archivedNames = useMemo(
    () => mergeArchivedNames(...archiveKeys.map((k) => archivePlayers[k]?.names ?? [])),
    [archiveKeys, archivePlayers],
  );
  const archivedPastCount = useMemo(
    () => normalizePastNameRecords(new Map(archivedNames.map((r) => [r.name.toLowerCase(), r])), currentGameName, currentTagLine).length,
    [archivedNames, currentGameName, currentTagLine],
  );

  useEffect(() => {
    const targetPuuid = puuid && !puuid.startsWith("ext:") ? puuid : altPuuid && !altPuuid.startsWith("ext:") ? altPuuid : "";
    if (!targetPuuid && (!currentGameName || !currentTagLine)) return;

    const ctrl = new AbortController();
    const emptyRes: PastNameScanResult = { scannedGames: 0, names: [], coverage: [] };
    let clientRes = emptyRes;
    let extRes = emptyRes;
    const profileKey = extResultKey(platformId, currentGameName, currentTagLine);
    const publish = (scanning: boolean) => {
      if (ctrl.signal.aborted) return;
      const merged = new Map<string, PastNameRecord>();
      for (const rec of [...clientRes.names, ...extRes.names]) {
        const k = rec.name.trim().toLowerCase();
        const prev = merged.get(k);
        if (!prev) {
          merged.set(k, { ...rec });
          continue;
        }
        merged.set(k, {
          name: (rec.lastSeen ?? 0) >= (prev.lastSeen ?? 0) ? rec.name : prev.name,
          games: Math.max(prev.games, rec.games),
          firstSeen:
            prev.firstSeen && rec.firstSeen ? Math.min(prev.firstSeen, rec.firstSeen) : (prev.firstSeen ?? rec.firstSeen),
          lastSeen:
            prev.lastSeen && rec.lastSeen ? Math.max(prev.lastSeen, rec.lastSeen) : (prev.lastSeen ?? rec.lastSeen),
          sources: mergePastNameSources(prev.sources, rec.sources),
        });
      }
      setScanState({
        scanning,
        scannedGames: clientRes.scannedGames + extRes.scannedGames,
        names: normalizePastNameRecords(merged, currentGameName, currentTagLine),
        coverage: [...clientRes.coverage, ...extRes.coverage],
      });
      if (!scanning) {
        // Keep everything found (and the name in use right now) in the local archive, so it
        // still shows up after the sources forget those matches or the player renames again.
        const keys = pastNameArchiveKeys({ puuids: [puuid, altPuuid], platformId, gameName: currentGameName, tagLine: currentTagLine });
        const currentId = currentTagLine.trim() ? `${currentGameName.trim()}#${currentTagLine.trim()}` : currentGameName.trim();
        recordArchive(keys, [...merged.values(), ...(currentId ? [{ name: currentId, games: 0, lastSeen: Date.now() }] : [])]);
        // With the profile too, so the next look only reads the matches played since.
        const names: SavedNames = { client: clientRes, ext: extRes };
        void saveProfilePart(profileKey, "names", names);
      }
    };
    setScanState({ scanning: true, scannedGames: 0, names: [], coverage: [] });

    // Client, OP.GG and U.GG are always scanned together: each keeps a different depth of history.
    const clientScan = (known: PastNameScanResult | undefined) =>
      connected && targetPuuid
        ? scanSgpPastNames({
            puuid: targetPuuid,
            known,
            currentGameName,
            currentTagLine,
            signal: ctrl.signal,
            onProgress: (prog) => {
              clientRes = prog;
              publish(true);
            },
          })
            .then((res) => {
              clientRes = res;
            })
            .catch(() => undefined)
        : Promise.resolve();
    const extScan = (known: PastNameScanResult | undefined) => scanExternalPastNames({
      known,
      puuid: altPuuid || puuid || "",
      platformId,
      currentGameName,
      currentTagLine,
      maxPages: 40,
      maxUggPages: 50,
      signal: ctrl.signal,
      onProgress: (prog) => {
        extRes = prog;
        publish(true);
      },
    })
      .then((res) => {
        extRes = res;
      })
      .catch(() => undefined);

    void readProfile(profileKey)
      .catch(() => null)
      .then((parts) => {
        if (ctrl.signal.aborted) return;
        const kept = parts?.names?.data as SavedNames | undefined;
        if (kept) {
          clientRes = kept.client;
          extRes = kept.ext;
          publish(true);
        }
        return Promise.all([clientScan(kept?.client), extScan(kept?.ext)]).then(() => publish(false));
      });

    return () => {
      ctrl.abort();
    };
  }, [connected, puuid, altPuuid, platformId, currentGameName, currentTagLine, recordArchive]);

  const combinedNames = useMemo<PastNameRecord[]>(() => {
    const acc = new Map<string, PastNameRecord>();
    const addRec = (rec: PastNameRecord) => {
      const clean = rec.name.trim();
      if (!clean) return;
      const k = clean.toLowerCase();
      const prev = acc.get(k);
      if (!prev) {
        acc.set(k, { ...rec, name: clean });
      } else {
        acc.set(k, {
          name: prev.lastSeen && (!rec.lastSeen || prev.lastSeen >= rec.lastSeen) ? prev.name : clean,
          games: Math.max(prev.games, rec.games),
          firstSeen:
            prev.firstSeen && rec.firstSeen
              ? Math.min(prev.firstSeen, rec.firstSeen)
              : (prev.firstSeen ?? rec.firstSeen),
          lastSeen:
            prev.lastSeen && rec.lastSeen
              ? Math.max(prev.lastSeen, rec.lastSeen)
              : (prev.lastSeen ?? rec.lastSeen),
          sources: mergePastNameSources(prev.sources, rec.sources),
        });
      }
    };

    for (const r of scanState.names) addRec(r);
    for (const r of archivedNames) addRec(r);
    // OP.GG's legacy Summoner Name, only passed on when the account predates Riot IDs.
    for (const n of externalNames ?? []) addRec({ name: n, games: 0, sources: ["opgg"], legacy: true });

    // Names in loaded matches, only where exactly one participant is this player (a match
    // with several would be a mis-attributed detail, not evidence).
    const puuids = new Set([puuid, altPuuid].filter((p): p is string => !!p && !p.startsWith("ext:")));
    if (puuids.size > 0) {
      for (const g of games) {
        const detail = getCachedMatchDetail(g.gameId);
        if (!detail) continue;
        const mine = detail.participantIdentities.filter((ident) => !!ident.player.puuid && puuids.has(ident.player.puuid));
        if (mine.length !== 1) continue;
        const { gameName, tagLine } = mine[0]!.player;
        if (!gameName) continue;
        const ts = g.gameCreation || undefined;
        addRec({ name: tagLine ? `${gameName}#${tagLine}` : gameName, firstSeen: ts, lastSeen: ts, games: 1 });
      }
    }

    return normalizePastNameRecords(acc, currentGameName, currentTagLine);
  }, [scanState.names, archivedNames, externalNames, currentGameName, currentTagLine, puuid, altPuuid, games]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(localeTag(), { month: "short", year: "numeric" }),
    [],
  );
  // The oldest match any source reached: the end of what can be traced from match history.
  const oldestReached = useMemo(() => {
    const ts = scanState.coverage.map((c) => c.oldestTs ?? 0).filter((v) => v > 0);
    return ts.length ? Math.min(...ts) : 0;
  }, [scanState.coverage]);
  // Undated legacy Summoner Names predate Riot IDs, so they go after the oldest match reached.
  const timeline = useMemo(() => {
    const dated = combinedNames.filter((r) => r.lastSeen || r.firstSeen);
    const undated = combinedNames.filter((r) => !r.lastSeen && !r.firstSeen);
    return { dated, undated };
  }, [combinedNames]);
  const currentId = currentTagLine.trim() ? `${currentGameName.trim()}#${currentTagLine.trim()}` : currentGameName.trim();

  return (
    <div ref={anchorRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={t("Past names")}
        aria-label={t("Past names")}
        aria-expanded={open}
        className={`inline-flex h-7 shrink-0 items-center justify-center gap-1 border px-2 text-[11px] font-medium tabular-nums transition-colors ${
          open || combinedNames.length > 0
            ? "border-gold-4/80 bg-gold-6/30 text-gold-2 hover:border-gold-2 hover:text-gold-1"
            : "border-hex-line bg-hex-black/50 text-grey-2 hover:border-gold-4 hover:text-gold-1"
        }`}
      >
        {scanState.scanning && combinedNames.length === 0 ? <Spinner size={12} /> : <History size={13} />}
        {combinedNames.length > 0 && <span>{combinedNames.length}</span>}
      </button>
      <ToolbarPopover open={open} anchorRef={anchorRef} onClose={() => setOpen(false)}>
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b border-hex-line px-3 py-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-gold-3">
              <History size={11} />
              <span>{t("Past names")}</span>
              {combinedNames.length > 0 && <span className="text-grey-muted">({combinedNames.length})</span>}
            </div>
            <div className="flex items-center gap-1.5 text-[10px] tabular-nums text-grey-faint">
              {scanState.scanning && <Spinner size={10} />}
              {scanState.scannedGames > 0 && (
                <span>
                  {scanState.scanning
                    ? t("Scanning match history ({n} games)…", { n: scanState.scannedGames })
                    : t("Scanned {n} games", { n: scanState.scannedGames })}
                </span>
              )}
            </div>
          </div>
          {combinedNames.length === 0 ? (
            <div className="px-3 py-3 text-[12px] text-grey-faint">
              {scanState.scanning
                ? t("Scanning match history ({n} games)…", { n: scanState.scannedGames })
                : t("No past name changes found.")}
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto px-3 py-1">
              {/* Timeline: the name in use now, then every earlier name newest first, then where the
                  traceable history ends. */}
              <div className="relative flex items-center gap-2 py-1.5 pl-4 text-[12px]">
                <span className="absolute bottom-0 left-[3px] top-1/2 w-px bg-hex-line" />
                <span className="absolute left-0 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full bg-gold-2" />
                <span className="truncate font-medium text-gold-1">{currentId}</span>
                <span className="shrink-0 border border-gold-4/60 px-1 text-[9px] leading-[14px] text-gold-3">{t("Current name")}</span>
              </div>
              {[...timeline.dated, ...timeline.undated].map((rec, i, all) => {
                const hashIdx = rec.name.lastIndexOf("#");
                const main = hashIdx > 0 ? rec.name.slice(0, hashIdx) : rec.name;
                const tag = hashIdx > 0 ? rec.name.slice(hashIdx) : "";
                const showMarker = oldestReached > 0 && !scanState.scanning;
                const lineBelow = i < all.length - 1 || (showMarker && !timeline.undated.length);
                return (
                  <Fragment key={rec.name}>
                    {showMarker && i === timeline.dated.length && (
                      <div className="relative flex items-center py-1.5 pl-4 text-[10.5px] text-grey-faint">
                        <span className="absolute bottom-0 left-[3px] top-0 w-px bg-hex-line" />
                        <span className="absolute left-[1px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-hex-line" />
                        {t("Oldest match reached: {date}", { date: dateFmt.format(new Date(oldestReached)) })}
                      </div>
                    )}
                    <div className="relative flex items-center justify-between gap-2 py-1.5 pl-4 text-[12px]">
                      <span className={`absolute left-[3px] top-0 w-px bg-hex-line ${lineBelow ? "bottom-0" : "h-1/2"}`} />
                      <span className="absolute left-0 top-1/2 h-[7px] w-[7px] -translate-y-1/2 rounded-full border border-gold-4 bg-hex-black" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-medium text-gold-1">
                          {main}
                          {tag && <span className="font-normal text-grey-faint">{tag}</span>}
                        </span>
                        {(!!rec.sources?.length || !tag) && (
                          <span className="flex gap-1 pt-0.5">
                            {!tag && (
                              <span className="border border-gold-4/50 px-1 text-[9px] leading-[14px] text-gold-3">{t("Legacy summoner name")}</span>
                            )}
                            {rec.sources?.map((src) => (
                              <span key={src} className="border border-hex-line px-1 text-[9px] leading-[14px] text-grey-muted">
                                {pastNameSourceLabel(src)}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                      {(rec.lastSeen || rec.games > 0) && (
                        <span className="shrink-0 text-right text-[10.5px] tabular-nums text-grey-faint">
                          {rec.firstSeen && rec.lastSeen && dateFmt.format(new Date(rec.firstSeen)) !== dateFmt.format(new Date(rec.lastSeen))
                            ? `${dateFmt.format(new Date(rec.firstSeen))} – ${dateFmt.format(new Date(rec.lastSeen))}`
                            : rec.lastSeen
                              ? dateFmt.format(new Date(rec.lastSeen))
                              : ""}
                          {rec.lastSeen && rec.games > 0 ? " · " : ""}
                          {rec.games > 0 ? t("{n} games", { n: rec.games }) : ""}
                        </span>
                      )}
                    </div>
                  </Fragment>
                );
              })}
              {oldestReached > 0 && !scanState.scanning && !timeline.undated.length && (
                <div className="relative flex items-center py-1.5 pl-4 text-[10.5px] text-grey-faint">
                  <span className="absolute left-[3px] top-0 h-1/2 w-px bg-hex-line" />
                  <span className="absolute left-[1px] top-1/2 h-[5px] w-[5px] -translate-y-1/2 rounded-full bg-hex-line" />
                  {t("Oldest match reached: {date}", { date: dateFmt.format(new Date(oldestReached)) })}
                </div>
              )}
            </div>
          )}
          {(scanState.coverage.length > 0 || archivedPastCount > 0) && (
            <div className="flex flex-col gap-0.5 border-t border-hex-line px-3 py-2 text-[10.5px] tabular-nums text-grey-faint">
              {archivedPastCount > 0 && (
                <div className="flex items-center justify-between gap-2" title={t("Names found in earlier lookups are kept on this computer")}>
                  <span className="text-grey-muted">{t("Local archive")}</span>
                  <span>{t("{n} saved names", { n: archivedPastCount })}</span>
                </div>
              )}
              {scanState.coverage.map((cov) => (
                <div key={cov.source} className="flex items-center justify-between gap-2">
                  <span className="text-grey-muted">{pastNameSourceLabel(cov.source)}</span>
                  <span className="flex items-center gap-1">
                    {t("{n} games", { n: cov.scannedGames })}
                    {cov.oldestTs ? ` · ${t("back to {date}", { date: dateFmt.format(new Date(cov.oldestTs)) })}` : ""}
                    {cov.reachedEnd && (
                      <span title={t("Reached the oldest match this source keeps")} className="inline-flex text-win">
                        <Check size={11} />
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </ToolbarPopover>
    </div>
  );
}
