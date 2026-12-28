// Champion select: teammates' Riot IDs even where the League client hides them
// (ranked anonymity), read from the Riot Client's champion-select chat room —
// the same way KBotExt does it (GameTab.h, MultiSearch). Against Riot's rules,
// so it's opt-in and says so.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { EyeOff, RefreshCw, Search, Users } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { Spinner, Toggle } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import type { ChampSelectSession, CurrentSummoner, GameflowPhase, RegionLocale } from "@/lib/types";
import { useNav } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { t, tk } from "@/i18n";

export const REVEAL_RISK_TEXT = tk(
  "This gets around Riot's champion-select anonymity, which is against its rules. Your account could be penalized.",
);

interface Participant {
  gameName: string;
  tagLine: string;
  puuid: string;
}

/** Players join the chat room one by one in the first seconds; keep asking until everyone is there. */
const POLL_MS = 3_000;
/** Auto-open with whoever is known after this long, even if someone never joined the chat. */
const AUTO_OPEN_FALLBACK_MS = 15_000;

/** The champion select whose team was opened already: the drawer's tab can come and go during one. */
let openedFor = 0;

export function TeamReveal({
  inChampSelect: inChampSelectProp,
  session: sessionProp,
}: {
  inChampSelect?: boolean;
  session?: ChampSelectSession | null;
} = {}) {
  const s = useSettings();
  const reveal = s.revealTeamNames;
  const search = s.autoMultiSearch;
  const hasPhaseProp = inChampSelectProp !== undefined;
  const { data: phase } = useLcuQuery<GameflowPhase>(
    !hasPhaseProp ? "/lol-gameflow/v1/gameflow-phase" : null,
    { refetchOn: ["/lol-gameflow/v1/gameflow-phase"] },
  );
  const inChampSelect = inChampSelectProp ?? phase === "ChampSelect";
  const active = isTauri() && reveal && inChampSelect;
  const hasSessionProp = sessionProp !== undefined;
  const { data: queriedSession } = useLcuQuery<ChampSelectSession>(
    active && !hasSessionProp ? "/lol-champ-select/v1/session" : null,
    { retry: false, refetchOn: ["/lol-champ-select/v1/session"] },
  );
  const session = hasSessionProp ? sessionProp : queriedSession;
  const { data: me } = useLcuQuery<CurrentSummoner>(active ? "/lol-summoner/v1/current-summoner" : null);
  const { data: region } = useLcuQuery<RegionLocale>(reveal ? "/riotclient/region-locale" : null);
  const { data: auth } = useLcuQuery<{ currentPlatformId?: string }>(reveal ? "/lol-rso-auth/v1/authorization" : null);
  const platformId = auth?.currentPlatformId || region?.region || undefined;

  const [players, setPlayers] = useState<Participant[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const autoOpened = useRef(false);
  const gameId = session?.gameId ?? 0;
  const startedAt = useRef(0);

  // The list shows your teammates; the multi-search inspects the whole team (up to 5, including you).
  const others = players.filter((p) => p.puuid !== me?.puuid);
  const teamSize = session?.myTeam.length ?? 5;
  const complete = players.length >= teamSize && teamSize > 0;

  const teamRiotIds = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (gameName?: string, tagLine?: string) => {
      const g = (gameName ?? "").trim();
      const tl = (tagLine ?? "").trim();
      if (!g || !tl) return;
      const id = `${g}#${tl}`;
      const key = id.toLocaleLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(id);
    };
    for (const p of players) push(p.gameName, p.tagLine);
    if (me?.gameName && me?.tagLine) push(me.gameName, me.tagLine);
    return list.slice(0, 5);
  }, [players, me?.gameName, me?.tagLine]);

  const openTeamInLookup = useCallback(() => {
    if (teamRiotIds.length === 0) return;
    useNav.getState().go("player-lookup", {
      lookupMultiRiotIds: teamRiotIds,
      lookupPlatformId: platformId,
    });
  }, [teamRiotIds, platformId]);

  async function fetchNow() {
    setLoading(true);
    try {
      setPlayers(await invoke<Participant[]>("riot_champ_select_participants"));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  // A new champion select starts with an empty list.
  useEffect(() => {
    if (!active) {
      setPlayers([]);
      setError(null);
      autoOpened.current = false;
      return;
    }
    startedAt.current = Date.now();
  }, [active]);

  useEffect(() => {
    if (!active || complete) return;
    void fetchNow();
    const id = setInterval(() => void fetchNow(), POLL_MS);
    return () => clearInterval(id);
  }, [active, complete]);

  // Open Profile Analysis with the full team once per champion select: when complete, or after fallback delay.
  useEffect(() => {
    if (!active || !search || autoOpened.current || (gameId > 0 && openedFor === gameId) || players.length === 0 || teamRiotIds.length === 0) return;
    const fire = () => {
      if (autoOpened.current) return;
      autoOpened.current = true;
      openedFor = gameId;
      openTeamInLookup();
    };
    if (complete) return fire();
    const id = setTimeout(fire, Math.max(0, startedAt.current + AUTO_OPEN_FALLBACK_MS - Date.now()));
    return () => clearTimeout(id);
  }, [active, gameId, search, complete, players.length, teamRiotIds.length, openTeamInLookup]);

  const openInAppLookup = (p: Participant) => {
    useNav.getState().go("player-lookup", {
      lookupRiotId: `${p.gameName}#${p.tagLine}`,
      lookupPuuid: p.puuid || undefined,
      lookupPlatformId: platformId,
    });
  };

  return (
    <div className="flex flex-col gap-3 px-4 py-1.5 pb-4">
      <div className="divide-y divide-hex-line">
        <Toggle
          label={t("Show hidden teammates")}
          detail={t("Lists your teammates' Riot IDs during champion select.")}
          checked={reveal}
          onChange={(v) => s.set("revealTeamNames", v)}
        />
        <Toggle
          label={t("Search the team automatically")}
          detail={t("Opens the whole team in Profile Analysis once per champion select.")}
          checked={search}
          onChange={(v) => s.set("autoMultiSearch", v)}
        />
      </div>

      {reveal &&
        (!inChampSelect ? (
          <div className="flex items-center gap-2 border border-hex-line/70 bg-hex-black/40 px-3 py-2.5 text-[12px] text-grey-faint">
            <EyeOff size={14} className="shrink-0" /> {t("Names appear here when champion select starts.")}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="lol-eyebrow flex items-center gap-1.5">
                <Users size={12} /> {t("Teammates ({n}/{total})", { n: others.length, total: Math.max(0, teamSize - 1) })}
              </span>
              <button className="text-grey-2 hover:text-gold-1" onClick={() => void fetchNow()} title={t("Refresh")} aria-label={t("Refresh")}>
                {loading ? <Spinner size={12} /> : <RefreshCw size={12} />}
              </button>
            </div>
            {error && <div className="text-[12px] text-loss">{t("Couldn't read the Riot Client's chat: {error}", { error })}</div>}
            {others.length === 0 && !error && <div className="text-[12px] text-grey-faint">{t("Waiting for teammates to join the chat…")}</div>}
            {others.map((p) => (
              <div key={p.puuid} className="flex items-center justify-between gap-2 border border-hex-line/60 bg-hex-black/40 px-3 py-2">
                <button
                  type="button"
                  onClick={() => openInAppLookup(p)}
                  onContextMenu={playerMenu({ gameName: p.gameName, tagLine: p.tagLine, puuid: p.puuid || undefined })}
                  className="min-w-0 flex-1 truncate text-left text-[13px] text-gold-1 transition-colors hover:text-gold-2 hover:underline"
                  title={`${p.gameName}#${p.tagLine} — ${t("Open in Profile Analysis")}`}
                >
                  {p.gameName}
                  <span className="text-grey-faint">#{p.tagLine}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openInAppLookup(p)}
                  title={t("Open in Profile Analysis")}
                  aria-label={t("Open in Profile Analysis")}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center border border-hex-line bg-hex-black/70 text-grey-2 transition-colors hover:border-gold-3 hover:text-gold-1"
                >
                  <Search size={11} />
                </button>
              </div>
            ))}
            {teamRiotIds.length > 0 && (
              <button
                type="button"
                className="lol-btn lol-btn-sm mt-1 w-full justify-center"
                onClick={openTeamInLookup}
              >
                <Search size={12} /> {t("Inspect team in Profile Analysis")}
              </button>
            )}
          </div>
        ))}
    </div>
  );
}
