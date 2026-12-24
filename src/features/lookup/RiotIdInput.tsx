// Riot ID completion, shared by every box where a player is searched (this file's input, and
// the profile's two-field search in shell/ProfileSearch.tsx), from three layers:
//  1. Instant local matches: recent searches, friends, saved accounts, players of your last
//     games and players seen in past profiles/matches (useSeenPlayers), by older names too.
//  2. Live Riot Client alias lookups across tags when connected.
//  3. Live OP.GG v3 tag completion (real icons + levels) for the chosen server.
// Answers are kept while the app runs, so going on typing never empties the list and nothing is
// asked twice within a few minutes.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { Globe, History, KeyRound, Search, Star, Swords, Users, X } from "lucide-react";
import { GameImage } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { accounts, type SavedAccount } from "@/lib/accounts";
import { profileIconUrl } from "@/lib/assets";
import { extractIconFromUrl, platformToOpggRegion, searchExternalPlayers, type ExternalSearchHit } from "@/lib/externalProfile";
import { tierName } from "@/lib/format";
import { isTauri, lcu, LcuError } from "@/lib/lcu";
import { completionOf, DEFAULT_TAGS, fold, rankSuggestions, regionOf, splitRiotId, type Suggestion, type SuggestionSource } from "@/lib/riotIdSuggest";
import { useSeenPlayers } from "@/lib/seenPlayers";
import { useRecent } from "@/stores/lookupRecent";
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

/** Answers kept for the session: each source's players by their Riot ID, and when a text was last asked. */
const riotPool = new Map<string, AliasHit>();
const webPool = new Map<string, ExternalSearchHit & { asked: string }>();
const askedAt = new Map<string, number>();
const ASK_AGAIN_MS = 5 * 60_000;
const MAX_POOL = 2000;

const isFresh = (key: string) => Date.now() - (askedAt.get(key) ?? -Infinity) < ASK_AGAIN_MS;
function keep<T>(pool: Map<string, T>, key: string, value: T) {
  pool.delete(key);
  pool.set(key, value);
  if (pool.size > MAX_POOL) pool.delete(pool.keys().next().value!);
}

/** A player of your last games, as the client lists them. */
interface PlayedWith {
  gameName?: string;
  tagLine?: string;
  puuid?: string;
}

interface SuggestionRank {
  tier: string;
  division?: number;
}

const suggestionRankCache = new Map<string, SuggestionRank | null>();
const suggestionRankPending = new Set<string>();
/** Icons OP.GG gave along with the ranks, for when the client is closed. */
const webIcons = new Map<string, number>();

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
  played: Swords,
  seen: Users,
  riot: Star,
  online: Globe,
};
/** Where a name comes from, in the player's words: both searches simply find players. */
const SOURCE_LABEL: Record<SuggestionSource, string> = {
  friend: tk("Friend"),
  recent: tk("Recent"),
  account: tk("Your account"),
  played: tk("Played together"),
  seen: tk("Seen in matches"),
  riot: tk("Player"),
  online: tk("Player"),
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

/** The client's own player id by Riot ID, null when nobody here has it. */
const idCache = new Map<string, string | null>();
const CLIENT_PUUID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
/** A row's id as the client knows it (OP.GG's ids are its own); undefined until asked. */
const clientPuuid = (s: Suggestion) => (s.puuid && CLIENT_PUUID.test(s.puuid) ? s.puuid : idCache.get(fold(s.id)));

/** The row with its icon and level filled in from what is known by now. */
function withIcon(s: Suggestion): Suggestion {
  if (s.profileIconId) return s;
  const known = serverCache.get(clientPuuid(s) ?? "");
  const icon = known?.icon ?? webIcons.get(`${s.region}:${s.id.toLocaleLowerCase()}`);
  return icon ? { ...s, profileIconId: icon, level: s.level ?? known?.level } : s;
}

/** Asks the client for the icons these rows lack. */
async function findIcons(rows: Suggestion[]): Promise<void> {
  await Promise.all(
    rows
      .filter((s) => clientPuuid(s) === undefined)
      .map(async (s) => {
        const { name, tag } = splitRiotId(s.id);
        try {
          const hit = await lcu.get<{ puuid?: string }>(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(name)}&tagLine=${encodeURIComponent(tag)}`);
          idCache.set(fold(s.id), hit?.puuid ?? null);
        } catch (e) {
          if (e instanceof LcuError && e.status === 404) idCache.set(fold(s.id), null);
        }
      }),
  );
  await checkServer(rows.map((s) => clientPuuid(s) ?? ""));
}

/** The completion itself: the list for `value`, and the keys that move through it and pick from it. */
export function useRiotIdSuggestions({
  value,
  onPick,
  recent,
  platform: platformOverride,
  skipFriends,
  onlyMine,
}: {
  /** What is typed, "Name" or "Name#TAG". */
  value: string;
  /** A suggestion was chosen (click, Enter or Tab on a highlighted one). */
  onPick: (id: string, puuid?: string) => void;
  recent: string[];
  /** Server to suggest names from when the client is closed (its own server otherwise). */
  platform?: string;
  /** Leave friends out (adding a friend: they're on the list already). */
  skipFriends?: boolean;
  /** Only players on this server (where one elsewhere can't be opened). */
  onlyMine?: boolean;
}) {
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends");
  const { data: locale } = useLcuQuery<RegionLocale>("/riotclient/region-locale");
  const { data: auth } = useLcuQuery<{ currentPlatformId?: string }>("/lol-rso-auth/v1/authorization");
  const { data: playedWith } = useLcuQuery<PlayedWith[]>("/lol-match-history/v1/recently-played-summoners", { retry: false });
  const recentMeta = useRecent((s) => s.meta);
  const seenPlayers = useSeenPlayers((s) => s.players);
  const platform = auth?.currentPlatformId?.toUpperCase() ?? platformOverride;
  const myRegion = locale?.region ?? regionOf(platform);
  const [saved, setSaved] = useState<SavedAccount[]>([]);
  const [answers, setAnswers] = useState(0); // bumps when a pool or serverCache fills in
  const [rankRevision, setRankRevision] = useState(0);
  const [waiting, setWaiting] = useState({ riot: false, web: false });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** The arrows were used: what they stand on is meant, even where the text is already whole. */
  const [moved, setMoved] = useState(false);

  useEffect(() => {
    if (isTauri()) void accounts.list().then(setSaved).catch(() => undefined);
  }, []);

  const q = splitRiotId(value);
  const showRecentMode = q.name.length === 0 && !q.hasTag && recent.length > 0;
  // Riot answers per exact name (and exact tag), so a new ask only when those change.
  const riotKey = q.name.length >= 2 ? `${fold(q.name)}#${q.hasTag ? fold(q.tag) : ""}` : "";
  useEffect(() => {
    const ask = `riot:${platform ?? ""}:${riotKey}`;
    if (!isTauri() || !open || !riotKey || isFresh(ask)) return setWaiting((w) => (w.riot ? { ...w, riot: false } : w));
    let alive = true;
    setWaiting((w) => ({ ...w, riot: true }));
    const id = setTimeout(() => {
      const defaultTag = platform ? DEFAULT_TAGS[platform] : undefined;
      const asks: Promise<AliasHit[]>[] = [invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: null })];
      if (q.hasTag && q.tag) asks.push(invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: q.tag }));
      else if (defaultTag) asks.push(invoke<AliasHit[]>("riot_alias_lookup", { gameName: q.name, tagLine: defaultTag }));
      let failed = false;
      void Promise.all(asks.map((p) => p.catch(() => ((failed = true), [] as AliasHit[])))).then(async (lists) => {
        const hits = lists.flat();
        for (const h of hits) keep(riotPool, fold(`${h.gameName}#${h.tagLine}`), h);
        // Kept even when the text has moved on meanwhile: it may come back to it.
        if (!failed) askedAt.set(ask, Date.now());
        if (alive) {
          setAnswers((n) => n + 1);
          setWaiting((w) => ({ ...w, riot: false }));
        }
        await checkServer(hits.map((h) => h.puuid));
        if (alive) setAnswers((n) => n + 1);
      });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riotKey, platform, open]);

  // Natural live tag completion via OP.GG v3 for the selected server (works online & offline).
  const webKey = platform && q.name.length >= 2 ? `${platform}:${fold(q.name)}` : "";
  useEffect(() => {
    const ask = `web:${webKey}`;
    if (!isTauri() || !open || !webKey || isFresh(ask)) return setWaiting((w) => (w.web ? { ...w, web: false } : w));
    let alive = true;
    setWaiting((w) => ({ ...w, web: true }));
    const id = setTimeout(() => {
      void searchExternalPlayers(q.name, platform!)
        .then((hits) => {
          for (const h of hits) keep(webPool, `${platform}:${fold(`${h.gameName}#${h.tagLine}`)}`, { ...h, asked: platform! });
          askedAt.set(ask, Date.now());
        })
        .catch(() => undefined)
        .finally(() => {
          if (!alive) return;
          setAnswers((n) => n + 1);
          setWaiting((w) => ({ ...w, web: false }));
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webKey, open]);
  const loading = waiting.riot || waiting.web;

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
        const kept = recentMeta[id.toLowerCase()];
        recentList.push({
          id,
          source: "recent",
          region: regionOf(kept?.platformId) ?? meta?.region ?? myRegion,
          puuid: kept?.puuid ?? meta?.puuid,
          profileIconId: meta?.profileIconId ?? kept?.profileIconId,
          level: meta?.level,
        });
      }

      return (onlyMine ? recentList.filter((x) => !x.region || !myRegion || x.region === myRegion) : recentList).slice(0, 12);
    }

    const known: Suggestion[] = [
      ...recent.map((id) => {
        const kept = recentMeta[id.toLowerCase()];
        return { id, source: "recent" as const, region: regionOf(kept?.platformId) ?? myRegion, puuid: kept?.puuid, profileIconId: kept?.profileIconId };
      }),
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
      ...(Array.isArray(playedWith) ? playedWith : [])
        .filter((p) => p.gameName && p.tagLine)
        .map((p) => ({ id: `${p.gameName}#${p.tagLine}`, source: "played" as const, region: myRegion, puuid: p.puuid })),
      ...seenPlayers.map((p) => ({
        aliases: p.aliases,
        id: p.id,
        source: "seen" as const,
        region: p.region,
        puuid: p.puuid,
        profileIconId: p.profileIconId,
        level: p.level,
      })),
    ];
    const found: Suggestion[] = [];
    for (const h of riotPool.values()) {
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
    for (const h of webPool.values()) {
      if (h.asked !== platform) continue;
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
    return rankSuggestions({ value, known, found, myRegion, onlyMine });
    // `answers` re-reads the pools and serverCache when something new is in them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, showRecentMode, recent, recentMeta, friends, saved, playedWith, seenPlayers, platform, myRegion, onlyMine, answers]);

  const suggestions = useMemo(() => {
    if (!skipFriends || !friends?.length) return all.map(withIcon);
    const ids = new Set(friends.filter((f) => f.gameName && f.gameTag).map((f) => fold(`${f.gameName}#${f.gameTag}`)));
    return all.filter((x) => !ids.has(fold(x.id))).map(withIcon);
  }, [all, skipFriends, friends]);

  // Every row gets its player's icon: the client has it for anyone on this server.
  const clientOpen = !!locale;
  useEffect(() => {
    if (!open || !clientOpen) return;
    const rows = suggestions.filter((s) => !s.profileIconId && (!s.region || s.region === myRegion));
    if (!rows.length) return;
    let alive = true;
    const id = setTimeout(() => {
      void findIcons(rows).then(() => {
        // Only when there is something new to show, or this would go round for ever.
        if (alive && rows.some((s) => withIcon(s) !== s)) setAnswers((n) => n + 1);
      });
    }, 150);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [open, clientOpen, suggestions, myRegion]);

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
    // Only once the typing pauses: asked for every letter, most of the answers would never be seen.
    const id = setTimeout(() => {
    for (const s of pending) suggestionRankPending.add(`${s.region}:${s.id.toLocaleLowerCase()}`);
    void Promise.all(pending.map(async (s) => {
      const key = `${s.region}:${s.id.toLocaleLowerCase()}`;
      const [gameName, tagLine] = s.id.split("#");
      try {
        const raw = await invoke<unknown>("opgg_v3_profile", { region: platformToOpggRegion(s.region!), gameName, tagLine });
        suggestionRankCache.set(key, rankFromProfile(raw));
        const icon = extractIconFromUrl((raw as { profile_image_url?: string } | null)?.profile_image_url);
        if (icon) webIcons.set(key, icon);
      } catch {
        suggestionRankCache.set(key, null);
      } finally {
        suggestionRankPending.delete(key);
      }
    })).then(() => {
      setRankRevision((n) => n + 1);
      setAnswers((n) => n + 1);
    });
    }, 450);
    return () => clearTimeout(id);
  }, [open, suggestions, privateIds, rankRevision]);

  useEffect(() => {
    setActive(0);
    setMoved(false);
  }, [value]);

  // Nothing yet, but more on its way, or nobody by that name (a match ID isn't one).
  const nobody = suggestions.length === 0 && q.name.length >= 3 && !/_\d*$/.test(q.name) && !(q.hasTag && q.tag);
  const show = open && (suggestions.length > 0 || (nobody && isTauri()));
  const activeIdx = suggestions.length > 0 ? Math.min(active, suggestions.length - 1) : 0;
  const activeSuggestion = suggestions[activeIdx];

  const pick = (id: string, puuid?: string) => {
    setOpen(false);
    onPick(id, puuid);
  };
  /** Moves through the list and picks from it; false when the key isn't the list's. */
  const onKeyDown = (e: KeyboardEvent): boolean => {
    if (!show) {
      if (e.key !== "ArrowDown" || open) return false;
      setOpen(true);
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setOpen(false);
      return true;
    } else if (!suggestions.length) return false;
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const step = e.key === "ArrowDown" ? 1 : -1;
      // From an empty box the first press lands on the first one.
      setActive((i) => (showRecentMode && !moved ? (step > 0 ? 0 : suggestions.length - 1) : (Math.min(i, suggestions.length - 1) + step + suggestions.length) % suggestions.length));
      setMoved(true);
    } else if ((e.key === "Tab" && !e.shiftKey && (value.trim() || moved)) || (e.key === "Enter" && (moved || (value.trim() && !q.tag)))) {
      // Tab completes; Enter does while there's no tag yet, or on one picked with the arrows.
      if (activeSuggestion) pick(activeSuggestion.id, activeSuggestion.puuid);
    } else return false;
    e.preventDefault();
    return true;
  };
  const point = useCallback((i: number) => setActive(i), []);
  return {
    suggestions,
    show,
    open,
    setOpen,
    loading,
    showRecentMode,
    activeIdx,
    /** What the highlighted one adds to the typed text. */
    hint: show && activeSuggestion && !activeSuggestion.formerly ? completionOf(value, activeSuggestion.id) : "",
    pick,
    point,
    /** Nothing is highlighted until the arrows or the mouse are used (the recent searches). */
    quiet: showRecentMode && !moved,
    onKeyDown,
    myRegion,
  };
}

/** The list under the box `anchor`, at least `minWidth` wide (growing from its `align` side), kept inside the window. */
export function SuggestionMenu({ list, anchor, minWidth = 0, align = "left" }: { list: ReturnType<typeof useRiotIdSuggestions>; anchor: RefObject<HTMLElement>; minWidth?: number; align?: "left" | "right" }) {
  const { suggestions, show, setOpen, loading, showRecentMode, activeIdx, pick, point, myRegion } = list;
  const [menuPos, setMenuPos] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dropdownRef.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [activeIdx]);

  useLayoutEffect(() => {
    if (!show) {
      setMenuPos(null);
      return;
    }
    if (!anchor.current) return;
    const rect = anchor.current.getBoundingClientRect();
    const EDGE = 8;
    const GAP = 4;
    const MAX_H = 360;
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const flipUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(100, Math.min(MAX_H, flipUp ? spaceAbove : spaceBelow));
    const width = Math.min(Math.max(rect.width, minWidth), Math.max(0, window.innerWidth - EDGE * 2));
    const left = Math.max(EDGE, Math.min(align === "right" ? rect.right - width : rect.left, window.innerWidth - width - EDGE));
    setMenuPos({
      left,
      width,
      maxHeight,
      ...(flipUp ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    });
  }, [show, suggestions.length, anchor, minWidth, align]);

  useEffect(() => {
    const close = (e: Event) => {
      const target = e.target as Node | null;
      if (target && (anchor.current?.contains(target) || dropdownRef.current?.contains(target))) return;
      setOpen(false);
    };
    const onResize = () => setOpen(false);
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && dropdownRef.current && (target === dropdownRef.current || dropdownRef.current.contains(target))) return;
      setOpen(false);
    };
    window.addEventListener("mousedown", close);
    // Tabbing on to something else closes it too.
    window.addEventListener("focusin", close);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("focusin", close);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [anchor, setOpen]);

  if (!show) return null;
  return createPortal(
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
                    <button
                      type="button"
                      // Keeps the typing in the box.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => useRecent.getState().clear()}
                      className="ml-auto font-sans text-[11px] font-normal normal-case tracking-normal text-grey-2 transition-colors duration-150 hover:text-gold-1"
                    >
                      {t("Clear")}
                    </button>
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
                      data-active={i === activeIdx || undefined}
                      type="button"
                      onMouseEnter={() => point(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pick(s.id, s.puuid);
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-[13px] ${i === activeIdx && !list.quiet ? "bg-gold-6/40 text-gold-1" : "text-grey-1"}`}
                    >
                      {s.profileIconId ? (
                        <GameImage src={profileIconUrl(s.profileIconId)} alt="" className="h-6 w-6 shrink-0 rounded-full border border-gold-5" />
                      ) : (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-gold-5">
                          <Icon size={12} className="text-grey-2" />
                        </span>
                      )}
                      <span className="min-w-0 truncate">
                        {name}
                        <span className="text-grey-faint">#{tag}</span>
                      </span>
                      {s.formerly && <span className="min-w-0 shrink-[2] truncate text-[11px] italic text-grey-2">{t("formerly {name}", { name: s.formerly })}</span>}
                      {detail && <span className="shrink-0 text-[11px] text-grey-2">{detail}</span>}
                      <span
                        className={`ml-auto shrink-0 border px-1.5 text-[10px] font-semibold ${mine ? "border-teal-3/60 text-teal-1" : "border-grey-3 text-grey-2"}`}
                        title={
                          s.region === "other"
                            ? t("On another server: Profile Analysis can't open it, but the stats sites can.")
                            : s.region
                              ? t("Server: {region}", { region: s.region })
                              : t("Checking server…")
                        }
                      >
                        {s.region === "other" ? t("Other server") : (s.region ?? "…")}
                      </span>
                      <span className="min-w-[112px] shrink-0 whitespace-nowrap text-right text-[10px] uppercase tracking-wider text-grey-2">{t(SOURCE_LABEL[s.source])}</span>
                    </button>
                  );
                })}
                {(loading || !suggestions.length) && <div className="px-3 py-1.5 text-[11px] text-grey-faint">{loading ? t("Searching…") : t("No player with this name found.")}</div>}
              </div>
            </Pop>
          </div>,
          document.body,
  );
}

export function RiotIdInput({
  value,
  onChange,
  onPick,
  recent,
  placeholder,
  platform,
  skipFriends,
  onlyMine,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (id: string, puuid?: string) => void;
  recent: string[];
  placeholder: string;
  platform?: string;
  skipFriends?: boolean;
  onlyMine?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const list = useRiotIdSuggestions({
    value,
    recent,
    platform,
    skipFriends,
    onlyMine,
    onPick: (id, puuid) => {
      onChange(id);
      onPick(id, puuid);
    },
  });
  const { setOpen } = list;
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
        onKeyDown={list.onKeyDown}
      />
      {/* Inline completion hint, like a search box: the rest of the top suggestion in grey. */}
      {list.hint && (
        <div className={`pointer-events-none absolute inset-y-0 left-9 ${value.length > 0 ? "right-8" : "right-3"} flex items-center overflow-hidden whitespace-pre text-[14px]`}>
          <span className="invisible">{value}</span>
          <span className="text-grey-2">{list.hint}</span>
        </div>
      )}
      {value.length > 0 && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange("");
            setOpen(true);
            inputRef.current?.focus();
          }}
          aria-label={t("Clear")}
          title={t("Clear")}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-grey-2 transition-colors hover:text-gold-1"
        >
          <X size={13} />
        </button>
      )}
      <SuggestionMenu list={list} anchor={box} minWidth={412} />
    </div>
  );
}
