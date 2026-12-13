// The sign-in screen's backdrop: a skin's animated splash, picked from the skins the game data
// marks with one (Ultimate and Exalted skins). The data comes from CommunityDragon's "latest", so
// a new animated splash shows up by itself after a patch. Hexcore notes the day it first sees
// each one: skins it met in the last 60 days are "new" and preferred; with none, the newest
// tiers (Exalted, Mythic) are. Never the same skin twice in a row. The skin changes by itself
// every ROTATE_MS; `endsAt` says when, for the countdown beside its name.
import { useEffect, useMemo, useState } from "react";
import { lcuAssetUrl, skinSplashUrl } from "@/lib/assets";
import { useGameData } from "@/lib/gameData";

interface SkinMeta {
  id: number;
  name: string;
  rarity?: string;
  splashVideoPath?: string;
}

export interface LoginSkin {
  id: number;
  name: string;
  /** The still splash, shown first and with Reduce motion. */
  image: string;
  video: string | null;
}

const SEEN_KEY = "hexcore.loginSkins.firstSeen";
const LAST_KEY = "hexcore.loginSkins.last";
const NEW_FOR_MS = 60 * 24 * 60 * 60 * 1000;
/** How long one skin stays before the next. */
export const ROTATE_MS = 30_000;
const NEWEST_TIERS = new Set(["kExalted", "kMythic", "kTranscendent"]);

function readSeen(): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : null;
  } catch {
    return null;
  }
}

/** The skins worth showing now, newest first in spirit (see the file comment). */
export function loginSkinPool(skins: SkinMeta[], seen: Record<string, number> | null, now: number) {
  const animated = skins.filter((s) => s.splashVideoPath);
  // The first time ever, every skin is old news: only later arrivals count as new.
  const firstSeen = (s: SkinMeta) => seen?.[s.id] ?? (seen ? now : 0);
  const fresh = animated.filter((s) => now - firstSeen(s) < NEW_FOR_MS && firstSeen(s) > 0);
  if (fresh.length) return fresh;
  const newest = animated.filter((s) => s.rarity && NEWEST_TIERS.has(s.rarity));
  return newest.length ? newest : animated;
}

function remember(skins: SkinMeta[], seen: Record<string, number> | null, now: number) {
  const next: Record<string, number> = { ...(seen ?? {}) };
  let changed = !seen;
  for (const s of skins) {
    if (!s.splashVideoPath || next[s.id] !== undefined) continue;
    next[s.id] = seen ? now : 0;
    changed = true;
  }
  if (changed) {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      /* storage full or off: the pick still works */
    }
  }
}

function pick(pool: SkinMeta[], avoid: number | null): SkinMeta | null {
  const choices = pool.length > 1 ? pool.filter((s) => s.id !== avoid) : pool;
  return choices[Math.floor(Math.random() * choices.length)] ?? null;
}

/** The skin behind the sign-in screen, and a way to show another one. */
export function useLoginSkin(): { skin: LoginSkin | null; next: () => void; endsAt: number } {
  const { data } = useGameData<Record<string, SkinMeta>>("skins.json");
  const [id, setId] = useState<number | null>(null);
  // Bumped by every change, so the timer restarts after a click too.
  const [turn, setTurn] = useState(0);
  const [endsAt, setEndsAt] = useState(() => Date.now() + ROTATE_MS);
  const pool = useMemo(() => {
    if (!data) return null;
    const skins = Object.values(data);
    const seen = readSeen();
    const now = Date.now();
    const p = loginSkinPool(skins, seen, now);
    remember(skins, seen, now);
    return p;
  }, [data]);

  useEffect(() => {
    if (!pool || id !== null) return;
    const last = Number(localStorage.getItem(LAST_KEY)) || null;
    const s = pick(pool, last);
    if (s) setId(s.id);
  }, [pool, id]);

  useEffect(() => {
    if (id !== null) localStorage.setItem(LAST_KEY, String(id));
  }, [id]);

  const meta = id !== null ? data?.[String(id)] : undefined;
  const skin = meta ? { id: meta.id, name: meta.name, image: skinSplashUrl(meta.id), video: lcuAssetUrl(meta.splashVideoPath) } : null;
  // The skin after this one is chosen now and its still splash fetched, so the change never
  // crossfades into a blank while the image downloads.
  const upcoming = useMemo(() => (pool && id !== null ? pick(pool, id) : null), [pool, id]);
  useEffect(() => {
    if (upcoming) new Image().src = skinSplashUrl(upcoming.id);
  }, [upcoming]);
  const next = () => {
    if (!pool) return;
    const s = upcoming ?? pick(pool, id);
    if (s) setId(s.id);
    setTurn((n) => n + 1);
  };
  useEffect(() => {
    if (id === null || !pool || pool.length < 2) return;
    setEndsAt(Date.now() + ROTATE_MS);
    const timer = window.setTimeout(next, ROTATE_MS);
    return () => window.clearTimeout(timer);
    // Restart on every change of skin (or click).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, turn, pool]);
  return { skin, next, endsAt };
}
