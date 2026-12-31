// What plays behind the sign-in screen: the client's old login screens (lib/oldLogins.ts), skins'
// animated splashes, and Riot's own videos (lib/loginVideos.ts): champion trailers, Worlds, season
// cinematics and music; and the player's own photos and videos (lib/ownMedia.ts). A file without a sound plays only with the sound off: with it on, the
// same skin's or trailer's video on YouTube, which has one, takes its place. One that has none
// anywhere is left out. The player chooses which kinds, or one video that stays (the gear bottom
// right).
//
// The skins are those with an animated splash (Ultimate and Exalted ones) whose own video is named
// in SKIN_VIDEOS (lib/oldLogins.ts): a new one is added there.
//
// What comes next is drawn from all of them alike, leaving out what was shown lately (kept across
// starts). A video plays to its end (short ones more than once, about half a minute in all), an old
// login screen, a song of minutes, for one. `endsAt` says when the next comes, for the countdown.
// The next one gets ready unseen once this one plays (`prepare`), so the change doesn't wait for it;
// so does one in the list that the pointer rests on.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";
import { ownMediaUrl, ownStillUrl, useOwnMedia, type OwnMedia } from "@/lib/ownMedia";
import { isSilent, useSiteVideos, youtubeId } from "@/lib/loginVideos";
import { OLD_LOGINS, oldLoginName, SKIN_VIDEOS } from "@/lib/oldLogins";
import { fold } from "@/lib/riotIdSuggest";
import { useChampions } from "@/hooks/useGameData";
import { useSettings, type BackdropKind } from "@/stores/settings";

interface SkinMeta {
  id: number;
  name: string;
  splashVideoPath?: string;
  tilePath?: string;
}

export interface Backdrop {
  key: string;
  kind: BackdropKind;
  name: string;
  /** The still picture, shown first and with Reduce motion. */
  image: string;
  /** A small one for the list. */
  thumb: string;
  video: string | null;
  /** `video` is known to have no sound. */
  silent?: boolean;
  /** Plays on YouTube's player: if there is a `video` too, only where that is silent and the sound on.
   *  `zoom` crops black bars; without it they are measured. */
  youtube?: { id: string; zoom?: number };
  /** For the search: the English name, the year. */
  words?: string;
  /** The whole video's address, for Riot's videos. */
  link: string | null;
}

const RECENT_KEY = "hexcore.loginBackdrop.recent";
/** About how long one video stays before the next. */
const ROTATE_MS = 30_000;
/** The longest one stays. */
const LONGEST_MS = 60_000;
/** How long the first pick waits for Riot's videos, the first time ever. */
const LIST_WAIT_MS = 3000;
/** Whether a title is about a skin ("Revenant Reign Viego | …"): no champion's own trailer. */
export function namesSkin(title: string, skins: Record<string, SkinMeta> | undefined): boolean {
  return Object.values(skins ?? {}).some((s) => s.id % 1000 !== 0 && s.name.includes(" ") && title.includes(s.name));
}

/** How long a video of `seconds` stays: whole rounds of it, about half a minute in all; a minute at most. */
export function stayFor(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 1) return ROTATE_MS;
  return Math.min(LONGEST_MS, Math.max(1, Math.round(ROTATE_MS / 1000 / seconds)) * seconds * 1000);
}

/** The videos whose name (in either language), or year, has every word typed. */
export function searchBackdrops<T extends { name: string; words?: string }>(all: T[], typed: string): T[] {
  const wanted = fold(typed).split(/\s+/).filter(Boolean);
  if (!wanted.length) return all;
  return all.filter((b) => {
    const text = fold(`${b.name} ${b.words ?? ""}`);
    return wanted.every((w) => text.includes(w));
  });
}

/** One of the player's own files. A moving picture (GIF, WebP) stands still where nothing should move. */
export function ownBackdrop(m: OwnMedia, moving: boolean): Backdrop {
  const still = ownStillUrl(m);
  return { key: `own:${m.id}`, kind: "own", name: m.name, image: m.video || !moving ? still : ownMediaUrl(m), thumb: still, video: m.video ? ownMediaUrl(m) : null, link: null };
}

/** What comes by itself: the kinds that are on, or everything when those have nothing. */
export function backdropPool<T extends { kind: BackdropKind }>(all: T[], off: readonly BackdropKind[]): T[] {
  const on = all.filter((b) => !off.includes(b.kind));
  return on.length ? on : all;
}

/**
 * One of `pool`, each as likely as any other, but none of the last shown (`recent`, the newest
 * last): they come again only once three quarters of the others had their turn.
 */
export function pickBackdrop<T extends { key: string }>(pool: T[], recent: string[], random = Math.random): T | null {
  const keys = new Set(pool.map((b) => b.key));
  const rest = Math.min(pool.length - 1, Math.max(1, Math.floor(pool.length * 0.75)));
  const lately = new Set(rest > 0 ? recent.filter((k) => keys.has(k)).slice(-rest) : []);
  const choices = pool.filter((b) => !lately.has(b.key));
  return choices[Math.floor(random() * choices.length)] ?? null;
}

export function readRecent(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((k) => typeof k === "string") : [];
  } catch {
    return [];
  }
}

/** Whether the sign-in screen's videos play: its own switch (the gear), and never with Reduce motion. */
export const useLoginMoves = () => useSettings((s) => s.loginVideo && !s.reduceMotion);

export interface LoginBackdrop {
  backdrop: Backdrop | null;
  /** Everything there is to choose from. */
  all: Backdrop[];
  next: () => void;
  /** Chosen, but its video does not play yet. */
  loading: boolean;
  /** One to get ready unseen. */
  prepare: Backdrop | null;
  /** This one (or, with "next", the next) will probably be asked for. */
  hint: (b: Backdrop | "next" | null) => void;
  choose: (b: Backdrop) => void;
  /** The video began, and lasts this long: it stays for whole rounds of it. NaN: it has none. */
  began: (key: string, seconds: number) => void;
  /** When the next one comes, and how long this one stays in all (ms); null: it stays. */
  turn: { endsAt: number; total: number } | null;
}

/** The last ones shown, newest first, without the one on show. */
export function lastShown<T extends { key: string }>(all: T[], recent: string[], now: string, count: number): T[] {
  const byKey = new Map(all.map((b) => [b.key, b]));
  return [...recent].reverse().flatMap((k) => (k !== now && byKey.get(k)) || []).slice(0, count);
}

export function useLoginBackdrop(): LoginBackdrop {
  const { data, error } = useGameData<Record<string, SkinMeta>>("skins.json");
  const champions = useChampions();
  const names = useMemo(() => (champions ? [...champions.values()].filter((c) => c.id > 0).map((c) => c.name) : null), [champions]);
  const site = useSiteVideos(names);
  const off = useSettings((s) => s.loginKindsOff);
  const titles = useMemo(() => new Map([...(champions?.values() ?? [])].flatMap((c) => (c.description ? [[c.name, c.description] as const] : []))), [champions]);
  const rotate = useSettings((s) => s.loginRotate);
  const moving = useLoginMoves();
  const own = useOwnMedia((s) => s.items);
  const ownLoaded = useOwnMedia((s) => s.loaded);
  useEffect(() => void useOwnMedia.getState().load(), []);

  const skins = useMemo(() => Object.values(data ?? {}).filter((s) => s.splashVideoPath && SKIN_VIDEOS[s.id]).sort((a, b) => (b.id % 1000) - (a.id % 1000) || b.id - a.id), [data]);
  const all = useMemo<Backdrop[]>(
    () => [
      ...own.map((m) => ownBackdrop(m, moving)).reverse(),
      ...OLD_LOGINS.map((o) => {
        const name = oldLoginName(o.name, titles, o.skin ? data?.[o.skin]?.name : undefined);
        return {
          key: `login:${o.id}`,
          kind: "logins" as const,
          name: name.includes(String(o.year)) ? name : `${name} (${o.year})`,
          image: o.image,
          thumb: o.thumb,
          video: null,
          youtube: { id: o.id, zoom: o.zoom },
          words: o.name,
          link: `https://www.youtube.com/watch?v=${o.id}`,
        };
      }).reverse(),
      ...site.videos.flatMap((v) => {
        const id = youtubeId(v.link);
        const silent = isSilent(v.key);
        if (silent && !id) return [];
        return { ...v, silent, youtube: id ? { id } : undefined, kind: v.kind === "champions" && namesSkin(v.title, data) ? ("cinematics" as const) : v.kind, name: v.named ? t(v.title) : v.title, thumb: `${v.image}&w=160` };
      }),
      ...skins.map((s) => ({
        key: `skin:${s.id}`,
        kind: "skins" as const,
        name: s.name,
        image: skinSplashUrl(s.id),
        thumb: lcuAssetUrl(s.tilePath) ?? skinSplashUrl(s.id),
        video: lcuAssetUrl(s.splashVideoPath),
        silent: true,
        youtube: { id: SKIN_VIDEOS[s.id]! },
        link: `https://www.youtube.com/watch?v=${SKIN_VIDEOS[s.id]}`,
      })),
    ],
    [own, moving, site.videos, skins, data, titles],
  );
  // What comes by itself.
  const pool = useMemo(() => backdropPool(all, off), [all, off]);

  const [key, setKey] = useState<string | null>(null);
  const [turn, setTurn] = useState({ endsAt: 0, total: ROTATE_MS });
  const show = useCallback((b: Backdrop) => {
    setKey(b.key);
    setTurn({ endsAt: Date.now() + ROTATE_MS, total: ROTATE_MS });
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([...readRecent().filter((k) => k !== b.key), b.key].slice(-400)));
    } catch {
      /* storage full or off */
    }
    useSettings.getState().set("loginChoice", b.key);
  }, []);

  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), LIST_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  // The player's own are there at once: with one of those to show, nothing else is waited for.
  const ownFirst = rotate ? pool.length > 0 && pool.every((b) => b.kind === "own") : all.some((b) => b.kind === "own" && b.key === useSettings.getState().loginChoice);
  const ready = ownLoaded && (ownFirst || waited || (site.settled && (!!data || !!error)));
  useEffect(() => {
    if (key !== null || !ready) return;
    const { loginRotate, loginChoice } = useSettings.getState();
    const first = (!loginRotate && all.find((b) => b.key === loginChoice)) || pickBackdrop(pool, readRecent());
    if (first) show(first);
  }, [key, ready, all, pool, show]);

  // The one after this is chosen now and its picture fetched, so the change never crossfades
  // into a blank while the image downloads.
  const upcoming = useMemo(() => (key !== null ? pickBackdrop(pool, [...readRecent(), key]) : null), [pool, key]);
  useEffect(() => {
    if (upcoming) new Image().src = upcoming.image;
  }, [upcoming]);
  const next = () => {
    if (upcoming) show(upcoming);
  };
  const latest = useRef(next);
  latest.current = next;
  const alone = !upcoming || upcoming.key === key;
  useEffect(() => {
    if (key === null || !rotate || alone) return;
    const timer = window.setTimeout(() => latest.current(), Math.max(0, turn.endsAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [key, rotate, alone, turn]);
  // Turned on again: the count starts over, not from a moment long gone.
  useEffect(() => {
    if (rotate) setTurn({ endsAt: Date.now() + ROTATE_MS, total: ROTATE_MS });
  }, [rotate]);

  // Its kind was just switched off: on to one that is still wanted.
  const kindOnShow = useMemo(() => all.find((b) => b.key === key)?.kind, [all, key]);
  useEffect(() => {
    const unwanted = kindOnShow && off.includes(kindOnShow);
    if (unwanted && useSettings.getState().loginRotate) latest.current();
    // Only when the kinds change: one chosen by hand from another kind may stay its time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [off]);

  // One of the player's own was removed while it was on show.
  const gone = !!key?.startsWith("own:") && ownLoaded && !all.some((b) => b.key === key);
  useEffect(() => {
    if (gone) latest.current();
  }, [gone]);

  const [begun, setBegun] = useState<string | null>(null);
  const [hinted, hint] = useState<Backdrop | "next" | null>(null);
  const loading = key !== null && begun !== key;
  // By itself only once this one plays: its own loading comes first.
  const wanted = hinted === "next" ? upcoming : (hinted ?? (rotate && !loading ? upcoming : null));
  const prepare = wanted && wanted.key !== key ? wanted : null;

  const current = useRef(key);
  current.current = key;
  const began = useCallback((which: string, seconds: number) => {
    if (which !== current.current) return;
    setBegun(which);
    const total = stayFor(seconds);
    setTurn({ endsAt: Date.now() + total, total });
  }, []);

  const backdrop = useMemo(() => all.find((b) => b.key === key) ?? null, [all, key]);
  return { backdrop, all, next, loading, prepare, hint, choose: show, began, turn: rotate && !alone ? turn : null };
}
