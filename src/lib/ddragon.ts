// Riot Data Dragon: static champion data, matched to the client's patch and language.
// Responses are cached in memory and in localStorage per version + locale.

const BASE = "https://ddragon.leagueoflegends.com";
const DDRAGON_LOCALES = new Set([
  "en_US", "cs_CZ", "de_DE", "el_GR", "en_AU", "en_GB", "en_PH", "en_SG", "es_AR", "es_ES", "es_MX", "fr_FR", "hu_HU",
  "it_IT", "ja_JP", "ko_KR", "pl_PL", "pt_BR", "ro_RO", "ru_RU", "th_TH", "tr_TR", "vi_VN", "zh_CN", "zh_TW",
]);

export interface DDChampion {
  id: string; // alias, e.g. "Ahri"
  key: string; // numeric id as string, e.g. "103"
  name: string;
  title: string;
  blurb: string;
  tags: string[];
  partype: string;
  info: { attack: number; defense: number; magic: number; difficulty: number };
}

export interface DDSpell {
  /** Cooldowns per rank, e.g. "120/100/80". */
  cooldownBurn?: string;
  id: string;
  name: string;
  description: string;
  image: { full: string };
}

export interface DDChampionStats {
  hp: number;
  hpperlevel: number;
  mp: number;
  mpperlevel: number;
  movespeed: number;
  armor: number;
  armorperlevel: number;
  spellblock: number;
  spellblockperlevel: number;
  attackrange: number;
  hpregen: number;
  hpregenperlevel: number;
  mpregen: number;
  mpregenperlevel: number;
  attackdamage: number;
  attackdamageperlevel: number;
  attackspeedperlevel: number;
  attackspeed: number;
}

export interface DDChampionDetail extends DDChampion {
  lore: string;
  stats: DDChampionStats;
  /** Includes chroma and tier variants (with parentSkin), which have no images of their own. */
  skins: { id: string; num: number; name: string; chromas: boolean; parentSkin?: number }[];
  passive: { name: string; description: string; image: { full: string } };
  spells: DDSpell[];
  /** Short tips for playing this champion, and for playing against it. */
  allytips?: string[];
  enemytips?: string[];
}

export interface DDContext {
  version: string;
  locale: string;
}

const memory = new Map<string, unknown>();

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Data Dragon request failed (HTTP ${res.status})`);
  return (await res.json()) as T;
}

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (memory.has(key)) return memory.get(key) as T;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const v = JSON.parse(raw) as T;
      memory.set(key, v);
      return v;
    }
  } catch {
    /* storage unavailable or corrupt: fall through to network */
  }
  const v = await load();
  memory.set(key, v);
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* quota exceeded: memory cache still works */
  }
  return v;
}

/** Size in bytes of the Data Dragon cache in localStorage. */
export function cacheSize(): number {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("dd.")) bytes += (localStorage.getItem(k)?.length ?? 0) * 2;
    }
  } catch {
    /* storage unavailable */
  }
  return bytes;
}

/** Drop cached Data Dragon data; it is downloaded again when needed. Presets and settings are kept. */
export function clearCache(): void {
  memory.clear();
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith("dd.")) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage unavailable */
  }
}

async function getVersions(): Promise<string[]> {
  if (memory.has("dd.versions")) return memory.get("dd.versions") as string[];
  try {
    const v = await fetchJson<string[]>(`${BASE}/api/versions.json`);
    memory.set("dd.versions", v);
    try {
      localStorage.setItem("dd.versions", JSON.stringify(v));
    } catch {
      /* quota exceeded */
    }
    return v;
  } catch (e) {
    try {
      const raw = localStorage.getItem("dd.versions");
      if (raw) {
        const v = JSON.parse(raw) as string[];
        memory.set("dd.versions", v);
        return v;
      }
    } catch {
      /* storage unavailable */
    }
    throw e;
  }
}

/** Pick the Data Dragon version matching the client patch (e.g. client 16.23.x → 16.23.1). */
export async function resolveContext(clientVersion: string | undefined, clientLocale: string | undefined): Promise<DDContext> {
  const versions = await getVersions();
  const patch = clientVersion?.split(".").slice(0, 2).join(".");
  const version = (patch && versions.find((v) => v.startsWith(`${patch}.`))) || versions[0]!;
  const locale = clientLocale && DDRAGON_LOCALES.has(clientLocale) ? clientLocale : "en_US";
  return { version, locale };
}

export async function getChampions(ctx: DDContext): Promise<DDChampion[]> {
  const data = await cached(`dd.champions.${ctx.version}.${ctx.locale}`, () =>
    fetchJson<{ data: Record<string, DDChampion> }>(`${BASE}/cdn/${ctx.version}/data/${ctx.locale}/champion.json`),
  );
  return Object.values(data.data).sort((a, b) => a.name.localeCompare(b.name, ctx.locale.replace("_", "-")));
}

export async function getChampionDetail(ctx: DDContext, alias: string): Promise<DDChampionDetail> {
  // Details are large; keep them in memory only.
  const key = `dd.champion.${ctx.version}.${ctx.locale}.${alias}`;
  if (memory.has(key)) return memory.get(key) as DDChampionDetail;
  const data = await fetchJson<{ data: Record<string, DDChampionDetail> }>(
    `${BASE}/cdn/${ctx.version}/data/${ctx.locale}/champion/${alias}.json`,
  );
  const detail = data.data[alias];
  if (!detail) throw new Error(`No data for ${alias}`);
  // Drop chroma and tier variants: they have no loading-screen image (82 of
  // Ahri's 105 entries 404'd), which made the gallery slow and full of blanks.
  detail.skins = detail.skins.filter((s) => s.parentSkin === undefined);
  memory.set(key, detail);
  return detail;
}

export const ddImg = {
  square: (ctx: DDContext, alias: string) => `${BASE}/cdn/${ctx.version}/img/champion/${alias}.png`,
  spell: (ctx: DDContext, file: string) => `${BASE}/cdn/${ctx.version}/img/spell/${file}`,
  passive: (ctx: DDContext, file: string) => `${BASE}/cdn/${ctx.version}/img/passive/${file}`,
  loading: (alias: string, num: number) => `${BASE}/cdn/img/champion/loading/${alias}_${num}.jpg`,
  splash: (alias: string, num: number) => `${BASE}/cdn/img/champion/splash/${alias}_${num}.jpg`,
};

/** Data Dragon descriptions contain inline markup; render them as plain text. */
export function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
