// Game data (names and descriptions) in the app's language.
// The client's /lol-game-data files always follow the client's language, so
// with the app in English and the client in Turkish, icon and skin searches
// matched Turkish text. CommunityDragon serves the same files per locale
// (same ids and shape), so names come from there and the client only
// supplies what's personal (ownership, inventory).
import { useEffect, useMemo, useState } from "react";
import { useWaiting } from "@/components/ready";
import { useLang, type Lang } from "@/i18n";

const BASE = "https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global";
const locale = (lang: Lang) => (lang === "tr" ? "tr_tr" : "default");

const cache = new Map<string, Promise<unknown>>();
/** Files already here, so a screen opened again has its names from the first frame. */
const loaded = new Map<string, unknown>();

export function loadGameData<T>(file: string, lang: Lang): Promise<T> {
  const key = `${locale(lang)}/${file}`;
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${BASE}/${locale(lang)}/v1/${file}`).then((r) => {
      if (!r.ok) throw new Error(`Game data request failed (HTTP ${r.status})`);
      return r.json() as Promise<T>;
    });
    // Forget failures so the next call can retry.
    p.then((data) => loaded.set(key, data)).catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Load a localized game-data file (e.g. "summoner-icons.json") for the current app language. */
export function useGameData<T>(file: string | null): { data: T | undefined; error: string | null } {
  const lang = useLang();
  const [state, setState] = useState<{ key: string; data?: T; error: string | null }>(() => {
    const ready = file ? (loaded.get(`${locale(lang)}/${file}`) as T | undefined) : undefined;
    return ready === undefined ? { key: "", error: null } : { key: `${lang}/${file}`, data: ready, error: null };
  });
  const key = file ? `${lang}/${file}` : "";

  useEffect(() => {
    if (!file) return;
    let alive = true;
    loadGameData<T>(file, lang)
      .then((data) => alive && setState((s) => (s.key === key && s.data === data ? s : { key, data, error: null })))
      .catch((e) => alive && setState({ key, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [file, lang, key]);

  useWaiting(!!file && state.key !== key);

  // Never show the previous language's data while the new one loads.
  return state.key === key ? { data: state.data, error: state.error } : { data: undefined, error: null };
}

/* ---------------------------------------------------------------- */
/* Lookups                                                           */
/* ---------------------------------------------------------------- */

interface SkinEntry {
  id: number;
  name: string;
  chromas?: { id: number; name: string }[];
}

/** Skin id → name in the app language (chromas included). */
export function useSkinNames(): Map<number, string> | null {
  const { data } = useGameData<Record<string, SkinEntry>>("skins.json");
  return useMemo(() => {
    if (!data) return null;
    const m = new Map<number, string>();
    for (const s of Object.values(data)) {
      m.set(s.id, s.name);
      for (const c of s.chromas ?? []) m.set(c.id, c.name);
    }
    return m;
  }, [data]);
}

/** Chroma id → the skin it recolours, which has the splash art (a chroma has none). */
export function useChromaParents(): Map<number, number> | null {
  const { data } = useGameData<Record<string, SkinEntry>>("skins.json");
  return useMemo(() => (data ? new Map(Object.values(data).flatMap((s) => (s.chromas ?? []).map((c) => [c.id, s.id] as const))) : null), [data]);
}

interface ChallengesFile {
  challenges: Record<string, { name: string; description: string; descriptionShort: string }>;
  titles: Record<string, { name: string; itemId: number }>;
}

/** Challenge and title names in the app language. */
export function useChallengeTexts() {
  const { data } = useGameData<ChallengesFile>("challenges.json");
  const titles = useMemo(() => (data ? new Map(Object.values(data.titles).map((t) => [t.itemId, t.name])) : null), [data]);
  return {
    challenge: (id: number) => data?.challenges[String(id)],
    title: (itemId: number) => titles?.get(itemId),
    ready: !!data,
  };
}

/** Summoner icon id → localized title in the app language. */
export function useIconNames(): Map<number, string> | null {
  const { data } = useGameData<{ id: number; title?: string }[]>("summoner-icons.json");
  return useMemo(() => {
    if (!data) return null;
    const m = new Map<number, string>();
    for (const ic of data) {
      if (ic.id > 0 && ic.title?.trim()) m.set(ic.id, ic.title.trim());
    }
    return m;
  }, [data]);
}

/** Queue id → { name, description } in the app language. */
/** Riot's Turkish queue names abbreviate Summoner's Rift as "SV" (e.g. "SV Özel Kapalı Seçim"); spell it out. */
export const expandMapAbbr = (s: string) => (s ? s.replace(/\bSV\b/g, "Sihirdar Vadisi") : s);

export function useQueueNames(): Map<number, { name: string; shortName: string; description: string; group?: string; ai: boolean }> | null {
  const { data } = useGameData<{ id: number; name: string; shortName?: string; description: string; gameSelectModeGroup?: string; gameSelectCategory?: string }[]>("queues.json");
  return useMemo(
    () => (data ? new Map(data.map((q) => [q.id, { name: expandMapAbbr(q.name), shortName: q.shortName ?? "", description: expandMapAbbr(q.description), group: q.gameSelectModeGroup, ai: /VersusAi/i.test(q.gameSelectCategory ?? "") }])) : null),
    [data],
  );
}
