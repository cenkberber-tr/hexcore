// Riot ID input with 3-layer natural autocomplete:
//  1. Instant local matches: friends, recent searches, saved accounts, and
//     players seen in past profiles/matches (useSeenPlayers).
//  2. Live Riot Client alias lookups across tags when connected.
//  3. Live OP.GG v3 tag completion (real icons + levels) for the chosen server.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { Globe, History, KeyRound, Search, Star, Users, X } from "lucide-react";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accounts, type SavedAccount } from "@/lib/accounts";
import { profileIconUrl } from "@/lib/assets";
import { platformToOpggRegion, searchExternalPlayers, type ExternalSearchHit } from "@/lib/externalProfile";
import { tierName } from "@/lib/format";
import { isTauri, lcu } from "@/lib/lcu";
import { DEFAULT_TAGS, fold, rankSuggestions, regionOf, splitRiotId, type Suggestion, type SuggestionSource } from "@/lib/riotIdSuggest";
import { useSeenPlayers } from "@/lib/seenPlayers";
import type { Friend, RegionLocale } from "@/lib/types";
import { t, tk } from "@/i18n";
import { Pop } from "@/components/motion";

interface AliasHit {
  gameName: string;
  tagLine: string;
  puuid: string;
}
interface OnServer {
  puuid: string;
  summonerLevel: number;
  profileIconId: number;
}

interface SuggestionRank {
  tier: string;
  division?: number;
}

const suggestionRankCache = new Map<string, SuggestionRank | null>();
const suggestionRankPending = new Set<string>();

function rankFromProfile(raw: unknown): SuggestionRank | null {
  if (!raw || typeof raw !== "object") return null;
  const queues = (raw as { league_stats?: { game_type?: string; tier_info?: { tier?: string; division?: number | string } | null }[] }).league_stats ?? [];
  const isRankedQueue = (queue: (typeof queues)[number]) => {
    const type = queue.game_type?.toUpperCase();
    const tier = queue.tier_info?.tier?.toUpperCase();
    return (type === "SOLORANKED" || type === "FLEXRANKED") && !!tier && tier !== "NONE";
  };
  const ranked = queues.find((queue) => queue.game_type?.toUpperCase() === "SOLORANKED" && isRankedQueue(queue))
    ?? queues.find((queue) => queue.game_type?.toUpperCase() === "FLEXRANKED" && isRankedQueue(queue));
  const tier = ranked?.tier_info?.tier?.toUpperCase();
  if (!tier) return null;
  const div = ranked?.tier_info?.division;
  const division = typeof div === "number" ? div : ({ I: 1, II: 2, III: 3, IV: 4 } as Record<string, number>)[String(div ?? "").toUpperCase()];
  return { tier, ...(division ? { division } : {}) };
}

const ICONS: Record<SuggestionSource, typeof Users> = {
  friend: Users,
  recent: History,
  account: KeyRound,
  seen: Users,
  riot: Star,
  online: Globe,
};
const SOURCE_LABEL: Record<SuggestionSource, string> = {
  friend: tk("Friend"),
  recent: tk("Recent"),
  account: tk("Your account"),
  seen: tk("Seen"),
  riot: tk("Riot"),
  online: "OP.GG",
};

// puuid → { level, icon } when on this server, null when not. Shared between renders and searches.
const serverCache = new Map<string, { level: number; icon: number } | null>();

/** Which of these players are on this server (one LCU call per 500). */
async function checkServer(puuids: string[]): Promise<void> {
  const todo = [...new Set(puuids)].filter((p) => p && !serverCache.has(p));
  for (let i = 0; i < todo.length; i += 500) {
    const batch = todo.slice(i, i + 500);
    const found = await lcu.post<OnServer[]>("/lol-summoner/v2/summoners/puuid", batch).catch(() => null);
    if (!found) return; // client not connected: leave unknown
    const byPuuid = new Map(found.map((s) => [s.puuid, s]));
    for (const p of batch) {
      const s = byPuuid.get(p);
      serverCache.set(p, s ? { level: s.summonerLevel, icon: s.profileIconId } : null);
    }
  }
}

export function RiotIdInput({
  value,
  onChange,
  onPick,
  recent,
  placeholder,
  platform: platformOverride,
  skipFriends,
}: {
  value: string;
  onChange: (v: string) => void;
  /** A suggestion was chosen (click, Enter or Tab on a highlighted one). */
  onPick: (id: string, puuid?: string) => void;
  recent: string[];
  placeholder: string;
  /** Server to suggest names from when League is closed (its own server otherwise). */
  platform?: string;
  /** Leave friends out (adding a friend: they're on the list already). */
  skipFriends?: boolean;
}) {
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends");
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: auth } = useLcuQuery<{ currentPlatformId?: string }>("/lol-rso-auth/v1/authorization");
  const seenPlayers = useSeenPlayers((s) => s.players);
  const platform = auth?.currentPlatformId?.toUpperCase() ?? platformOverride;
  const myRegion = locale?.region ?? regionOf(platform);
  const [saved, setSaved] = useState<SavedAccount[]>([]);
  const [riot, setRiot] = useState<{ key: string; hits: AliasHit[] }>({ key: "", hits: [] });
  const [web, setWeb] = useState<{ key: string; hits: ExternalSearchHit[] }>({ key: "", hits: [] });
  const [checked, setChecked] = useState(0); // bumps when serverCache fills in
  const [rankRevision, setRankRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [menuPos, setMenuPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isTauri()) void accounts.list().then(setSaved).catch(() => undefined);
  }, []);

  const q = splitRiotId(value);
  const showRecentMode = q.name.length < 2 && recent.length > 0;
  // Riot answers per exact name (and exact tag), so a new ask only when those change.
  const riotKey = q.name.length >= 2 ? `${fold(q.name)}#${q.hasTag ? fold(q.tag) : ""}` : "";
  useEffect(() => {
    if (!isTauri() || !riotKey) return;
    let alive = true;
    const id = setTimeout(() => {
      const defaultTag = platform ? DEFAULT_TAGS[platform] : undefined;
      const asks: Promise<AliasHit[]>[] = [invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: null })];
      if (q.hasTag && q.tag) asks.push(invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: q.tag }));
      else if (defaultTag) asks.push(invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: defaultTag }));
      setLoading(true);
      void Promise.all(asks.map((p) => p.catch(() => [] as AliasHit[])))
        .then(async (lists) => {
          const hits = lists.flat();
          if (!alive) return;
          setRiot({ key: riotKey, hits });
          await checkServer(hits.map((h) => h.puuid));
          if (alive) setChecked((n) => n + 1);
        })
        .finally(() => alive && setLoading(false));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riotKey, platform]);

  // Natural live tag completion via OP.GG v3 for the selected server (works online & offline).
  const webKey = platform && q.name.length >= 2 ? `${platform}:${fold(q.name)}` : "";
  useEffect(() => {
    if (!isTauri() || !webKey) return;
    let alive = true;
    const id = setTimeout(() => {
      void searchExternalPlayers(q.name, platform!)
        .then((hits) => alive && setWeb({ key: webKey, hits }))
        .catch(() => alive && setWeb({ key: webKey, hits: [] }));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webKey]);

  const all = useMemo<Suggestion[]>(() => {
    if (showRecentMode) {
      const metaByFold = new Map<string, Omit<Suggestion, "id" | "source">>();
      const mergeMeta = (id: string, m: Omit<Suggestion, "id" | "source">) => {
        const k = fold(id);
        const cur = metaByFold.get(k);
        if (!cur) {
          metaByFold.set(k, { ...m });
        } else {
          cur.region ??= m.region;
          cur.puuid ??= m.puuid;
          cur.profileIconId ??= m.profileIconId;
          cur.level ??= m.level;
          cur.tier ??= m.tier;
          cur.division ??= m.division;
        }
      };
      for (const f of friends ?? []) {
        if (!f.gameName || !f.gameTag) continue;
        mergeMeta(`${f.gameName}#${f.gameTag}`, {
          region: regionOf((f as Friend & { platformId?: string }).platformId) ?? myRegion,
          profileIconId: f.icon,
          puuid: f.puuid,
        });
      }
      for (const p of seenPlayers) {
        mergeMeta(p.id, {
          region: p.region,
          puuid: p.puuid,
          profileIconId: p.profileIconId,
          level: p.level,
        });
      }
      for (const a of saved) {
        if (!a.gameName || !a.tagLine) continue;
        mergeMeta(`${a.gameName}#${a.tagLine}`, { region: a.region || undefined });
      }

      const seenRecent = new Set<string>();
      const recentList: Suggestion[] = [];
      for (const id of recent) {
        const k = fold(id);
        if (!k || seenRecent.has(k)) continue;
        seenRecent.add(k);
        const meta = metaByFold.get(k);
        recentList.push({
          id,
          source: "recent",
          region: meta?.region ?? myRegion,
          puuid: meta?.puuid,
          profileIconId: meta?.profileIconId,
          level: meta?.level,
        });
      }

      const qf = fold(q.name);
      if (qf.length > 0) {
        recentList.sort((a, b) => {
          const aMatch = fold(a.id).startsWith(qf) ? 0 : fold(a.id).includes(qf) ? 1 : 2;
          const bMatch = fold(b.id).startsWith(qf) ? 0 : fold(b.id).includes(qf) ? 1 : 2;
          return aMatch - bMatch;
        });
      }
      return recentList.slice(0, 12);
    }

    const known: Suggestion[] = [
      // Recent searches went through this server's lookup, so they're on it.
      ...recent.map((id) => ({ id, source: "recent" as const, region: myRegion })),
      ...(friends ?? [])
        .filter((f) => f.gameName && f.gameTag)
        .map((f) => ({
          id: `${f.gameName}#${f.gameTag}`,
          source: "friend" as const,
          region: regionOf((f as Friend & { platformId?: string }).platformId) ?? myRegion,
          profileIconId: f.icon,
          puuid: f.puuid,
        })),
      ...saved.filter((a) => a.gameName && a.tagLine).map((a) => ({ id: `${a.gameName}#${a.tagLine}`, source: "account" as const, region: a.region || undefined })),
      ...seenPlayers.map((p) => ({
        id: p.id,
        source: "seen" as const,
        region: p.region,
        puuid: p.puuid,
        profileIconId: p.profileIconId,
        level: p.level,
      })),
    ];
    const found: Suggestion[] = [];
    if (riot.key && riot.key === riotKey) {
      for (const h of riot.hits) {
        const s = serverCache.get(h.puuid);
        found.push({
          id: `${h.gameName}#${h.tagLine}`,
          source: "riot",
          puuid: h.puuid,
          region: s === undefined ? undefined : s ? myRegion : "other",
          level: s?.level,
          profileIconId: s?.icon,
        });
      }
    }
    if (webKey && web.key === webKey) {
      for (const h of web.hits) {
        found.push({
          id: `${h.gameName}#${h.tagLine}`,
          source: "online",
          region: h.region,
          puuid: h.puuid,
          level: h.level || undefined,
          profileIconId: h.profileIconId || undefined,
          tier: h.tier,
          division: h.division,
        });
      }
    }
    return rankSuggestions({ value, known, found, myRegion });
    // `checked` re-reads serverCache once a server check finishes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, q.name, showRecentMode, recent, friends, saved, seenPlayers, riot, riotKey, web, webKey, myRegion, checked]);

  const suggestions = useMemo(() => {
    if (!skipFriends || !friends?.length) return all;
    const ids = new Set(friends.filter((f) => f.gameName && f.gameTag).map((f) => fold(`${f.gameName}#${f.gameTag}`)));
    return all.filter((x) => !ids.has(fold(x.id)));
  }, [all, skipFriends, friends]);

  // Riot IDs of saved accounts and friends, whatever source a suggestion was merged under.
  const privateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const f of friends ?? []) if (f.gameName && f.gameTag) ids.add(fold(`${f.gameName}#${f.gameTag}`));
    for (const a of saved) if (a.gameName && a.tagLine) ids.add(fold(`${a.gameName}#${a.tagLine}`));
    return ids;
  }, [friends, saved]);

  // Search results often contain only level and icon. Fetch current queue rank for the
  // visible candidates so the dropdown can show it when their profile has it. Saved accounts
  // and friends are never sent to OP.GG this way: only names the user searched, or players met
  // in matches and on OP.GG / Riot search.
  useEffect(() => {
    if (!open || suggestions.length === 0 || !isTauri()) return;
    const candidates = suggestions
      .filter((s) => s.source !== "account" && s.source !== "friend" && !privateIds.has(fold(s.id)) && s.region && s.region !== "other" && !s.tier)
      .slice(0, 10);
    const pending = candidates.filter((s) => {
      const key = `${s.region}:${s.id.toLocaleLowerCase()}`;
      return !suggestionRankCache.has(key) && !suggestionRankPending.has(key);
    });
    if (!pending.length) return;
    for (const s of pending) suggestionRankPending.add(`${s.region}:${s.id.toLocaleLowerCase()}`);
    void Promise.all(pending.map(async (s) => {
      const key = `${s.region}:${s.id.toLocaleLowerCase()}`;
      const [gameName, tagLine] = s.id.split("#");
      try {
        const raw = await invoke<unknown>("opgg_v3_profile", { region: platformToOpggRegion(s.region!), gameName, tagLine });
        suggestionRankCache.set(key, rankFromProfile(raw));
      } catch {
        suggestionRankCache.set(key, null);
      } finally {
        suggestionRankPending.delete(key);
      }
    })).then(() => setRankRevision((n) => n + 1));
  }, [open, suggestions, privateIds, rankRevision]);

  useEffect(() => setActive(0), [value]);

  const show = open && suggestions.length > 0;
  const activeIdx = suggestions.length > 0 ? Math.min(active, suggestions.length - 1) : 0;
  const activeSuggestion = suggestions[activeIdx];

  useLayoutEffect(() => {
    if (!show) {
      setMenuPos(null);
      return;
    }
    const anchor = box.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const EDGE = 8;
    const GAP = 4;
    const MAX_H = 360;
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(100, Math.min(MAX_H, flipUp ? spaceAbove : spaceBelow));
    const width = Math.min(rect.width, Math.max(0, window.innerWidth - EDGE * 2));
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
    setMenuPos({
      left,
      width,
      maxHeight,
      ...(flipUp ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    });
  }, [show, suggestions.length]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (target && (box.current?.contains(target) || dropdownRef.current?.contains(target))) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && dropdownRef.current && (target === dropdownRef.current || dropdownRef.current.contains(target))) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, []);

  const pick = (id: string, puuid?: string) => {
    onChange(id);
    setOpen(false);
    onPick(id, puuid);
  };

  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
      <input
        ref={inputRef}
        className={`lol-input pl-9 ${value.length > 0 ? "pr-8" : ""}`}
        placeholder={placeholder}
        value={value}
        spellCheck={false}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % suggestions.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + suggestions.length) % suggestions.length);
          } else if (e.key === "Tab" || (e.key === "Enter" && !value.includes("#"))) {
            // Tab always completes; Enter completes while there's no tag yet.
            e.preventDefault();
            if (activeSuggestion) pick(activeSuggestion.id, activeSuggestion.puuid);
          } else if (e.key === "Escape") setOpen(false);
        }}
      />
      {/* Inline completion hint, like a search box: the rest of the top suggestion in grey. */}
      {show && value.trim().length > 0 && activeSuggestion && fold(activeSuggestion.id).startsWith(fold(value)) && (
        <div className={`pointer-events-none absolute inset-y-0 left-9 ${value.length > 0 ? "right-8" : "right-3"} flex items-center overflow-hidden whitespace-pre text-[14px]`}>
          <span className="invisible">{value}</span>
          <span className="text-grey-2">{activeSuggestion.id.slice(value.length)}</span>
        </div>
      )}
      {value.length > 0 && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            setOpen(true);
            setActive(0);
            inputRef.current?.focus();
          }}
          aria-label={t("Clear")}
          title={t("Clear")}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-grey-2 transition-colors hover:text-gold-1"
        >
          <X size={13} />
        </button>
      )}
      {show &&
        createPortal(
          <div
            style={
              menuPos
                ? { left: menuPos.left, top: menuPos.top, bottom: menuPos.bottom, width: menuPos.width }
                : { left: -9999, top: -9999, visibility: "hidden" }
            }
            className="fixed z-[150]"
          >
            <Pop show={show}>
              <div
                ref={dropdownRef}
                style={menuPos ? { maxHeight: menuPos.maxHeight } : undefined}
                className="max-h-[420px] overflow-y-auto border border-gold-5 bg-hex-black/95 py-1 shadow-xl"
              >
                {showRecentMode && (
                  <div className="flex items-center gap-1.5 border-b border-hex-line px-3 py-1.5 font-display text-[10px] font-bold uppercase tracking-[0.1em] text-gold-2/85">
                    <History size={11} className="shrink-0 text-gold-3" />
                    <span>{t("Recent searches")}</span>
                  </div>
                )}
                {suggestions.map((s, i) => {
                  const Icon = ICONS[s.source];
                  const [name, tag] = s.id.split("#");
                  const mine = !!myRegion && s.region === myRegion;
                  const cachedRank = suggestionRankCache.get(`${s.region}:${s.id.toLocaleLowerCase()}`);
                  const rankTier = s.tier ?? cachedRank?.tier;
                  const rankDivision = s.division ?? cachedRank?.division;
                  const detail = rankTier ? `${tierName(rankTier)}${rankDivision && !["MASTER", "GRANDMASTER", "CHALLENGER"].includes(rankTier) ? ` ${["", "I", "II", "III", "IV"][rankDivision]}` : ""}` : s.level ? t("Level {n}", { n: s.level }) : "";
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(s.id, s.puuid);
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] ${i === activeIdx ? "bg-gold-6/40 text-gold-1" : "text-grey-1"}`}
                    >
                      {s.profileIconId ? (
                        <GameImage src={profileIconUrl(s.profileIconId)} alt="" className="h-6 w-6 shrink-0 rounded-full border border-gold-5" />
                      ) : (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                          <Icon size={12} className="text-grey-2" />
                        </span>
                      )}
                      <span className="min-w-0 truncate">
                        {name}
                        <span className="text-grey-faint">#{tag}</span>
                      </span>
                      {detail && <span className="shrink-0 text-[11px] text-grey-2">{detail}</span>}
                      <span
                        className={`ml-auto shrink-0 border px-1.5 text-[10px] font-semibold ${mine ? "border-teal-3/60 text-teal-1" : "border-grey-3 text-grey-2"}`}
                        title={
                          s.region === "other"
                            ? t("On another server: Player Lookup can't open it, but the stats sites can.")
                            : s.region
                              ? t("Server: {region}", { region: s.region })
                              : t("Checking server…")
                        }
                      >
                        {s.region === "other" ? t("Other server") : (s.region ?? "…")}
                      </span>
                      <span className="min-w-[56px] shrink-0 whitespace-nowrap text-right text-[10px] uppercase tracking-wider text-grey-2">{t(SOURCE_LABEL[s.source])}</span>
                    </button>
                  );
                })}
                {loading && <div className="px-3 py-1 text-[11px] text-grey-faint">{t("Searching…")}</div>}
              </div>
            </Pop>
          </div>,
          document.body,
        )}
    </div>
  );
}
