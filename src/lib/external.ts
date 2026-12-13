// Third-party stats sites, in one list. Every place that links out (player
// profiles, champion builds, team multi-search) reads from SERVICES, so a site
// added here shows up everywhere it supports. Opened in the user's browser via
// the opener plugin.
//
// URL formats checked on 2026-11-26:
//  - OP.GG     /lol/summoners/{region}/{Name-TAG}, /lol/champions/{id}/build, /lol/multisearch/{region}?summoners=
//  - U.GG      /lol/profile/{platform}/{Name-TAG}/overview, /lol/champions/{id}/build, /multisearch?summoners=&region=
//  - LoG       /summoner/{region}/{Name-TAG}, /champions/builds/{id}
//  - DPM       /{Name-TAG}, /champions/{Id}/build (its multi-search takes no names in the URL)
//  - DeepLOL   /summoner/{region}/{Name-TAG}, /champions/{id}/build (no multi-search URL)

export type ServiceId = "opgg" | "ugg" | "log" | "dpm" | "deeplol";

/** LCU region (e.g. "EUW", "TR") → slug used in the sites' URLs. */
const REGION_SLUGS: Record<string, string> = {
  EUW: "euw", EUNE: "eune", NA: "na", KR: "kr", BR: "br", LA1: "lan", LA2: "las", LAN: "lan", LAS: "las",
  OC1: "oce", OCE: "oce", RU: "ru", TR: "tr", JP: "jp", VN: "vn", TW: "tw", SG: "sg", PH: "ph", TH: "th", ME: "me",
};
const regionSlug = (region?: string) => (region ? REGION_SLUGS[region.toUpperCase()] : undefined);

const riotIdSlug = (gameName: string, tagLine: string) => encodeURIComponent(`${gameName}-${tagLine}`);

export interface PlayerRef {
  /** LCU region ("TR", "EUW"…). */
  region?: string;
  /** Platform id ("TR1", "EUW1"…), needed by U.GG. */
  platformId?: string;
  gameName: string;
  tagLine: string;
}

/** Champion as the client names it: `alias` is the id used in URLs ("MonkeyKing", "Aatrox"). */
export interface ChampionRef {
  alias: string;
}

export interface MultiSearchWhere {
  /** From /riotclient/region-locale ("tr", "euw"…). */
  webRegion: string;
  platformId?: string;
}

interface Service {
  id: ServiceId;
  label: string;
  /** Short label for tight rows. */
  short: string;
  profile?: (p: PlayerRef) => string | null;
  build?: (c: ChampionRef) => string;
  multiSearch?: (where: MultiSearchWhere, ids: { gameName: string; tagLine: string }[]) => string | null;
}

/** "Name#TAG" pairs joined by commas, each encoded. */
const joinIds = (ids: { gameName: string; tagLine: string }[]) => ids.map((i) => encodeURIComponent(`${i.gameName}#${i.tagLine}`)).join(",");

export const SERVICES: Service[] = [
  {
    id: "opgg",
    label: "OP.GG",
    short: "OP.GG",
    profile: (p) => {
      const r = regionSlug(p.region);
      return r ? `https://op.gg/lol/summoners/${r}/${riotIdSlug(p.gameName, p.tagLine)}` : null;
    },
    build: (c) => `https://op.gg/lol/champions/${c.alias.toLowerCase()}/build`,
    multiSearch: (w, ids) => `https://op.gg/lol/multisearch/${w.webRegion.toLowerCase()}?summoners=${joinIds(ids)}`,
  },
  {
    id: "ugg",
    label: "U.GG",
    short: "U.GG",
    profile: (p) => (p.platformId ? `https://u.gg/lol/profile/${p.platformId.toLowerCase()}/${riotIdSlug(p.gameName, p.tagLine)}/overview` : null),
    build: (c) => `https://u.gg/lol/champions/${c.alias.toLowerCase()}/build`,
    multiSearch: (w, ids) => (w.platformId ? `https://u.gg/multisearch?summoners=${joinIds(ids)}&region=${w.platformId.toLowerCase()}` : null),
  },
  {
    id: "log",
    label: "League of Graphs",
    short: "LoG",
    profile: (p) => {
      const r = regionSlug(p.region);
      return r ? `https://www.leagueofgraphs.com/summoner/${r}/${riotIdSlug(p.gameName, p.tagLine)}` : null;
    },
    build: (c) => `https://www.leagueofgraphs.com/champions/builds/${c.alias.toLowerCase()}`,
  },
  {
    id: "dpm",
    label: "DPM",
    short: "DPM",
    // DPM works out the region from the Riot ID itself.
    profile: (p) => `https://dpm.lol/${riotIdSlug(p.gameName, p.tagLine)}`,
    build: (c) => `https://dpm.lol/champions/${encodeURIComponent(c.alias)}/build`,
  },
  {
    id: "deeplol",
    label: "DeepLOL",
    short: "DeepLOL",
    profile: (p) => {
      const r = regionSlug(p.region);
      return r ? `https://www.deeplol.gg/summoner/${r}/${riotIdSlug(p.gameName, p.tagLine)}` : null;
    },
    build: (c) => `https://www.deeplol.gg/champions/${c.alias.toLowerCase()}/build`,
  },
];

export interface ExternalLink {
  id: ServiceId;
  label: string;
  short: string;
  url: string;
}

const service = (id: ServiceId) => SERVICES.find((s) => s.id === id)!;

/** Profile links for a player, in display order (sites that can't place the player are left out). */
export function profileLinks(p: PlayerRef): ExternalLink[] {
  return SERVICES.flatMap((s) => {
    const url = s.profile?.(p);
    return url ? [{ id: s.id, label: s.label, short: s.short, url }] : [];
  });
}

/** Build-guide links for a champion, in display order. */
export function buildLinks(c: ChampionRef): ExternalLink[] {
  return SERVICES.flatMap((s) => (s.build ? [{ id: s.id, label: s.label, short: s.short, url: s.build(c) }] : []));
}

export type MultiSearchSite = "opgg" | "ugg";

/** Sites that can open a whole team from the URL. */
export const MULTI_SEARCH_SITES: { id: MultiSearchSite; label: string }[] = SERVICES.filter((s) => s.multiSearch).map((s) => ({
  id: s.id as MultiSearchSite,
  label: s.label,
}));

/** A saved choice that is no longer offered (Porofessor, PORO.GG before 1.4.0) falls back to OP.GG. */
export const toMultiSearchSite = (v: unknown): MultiSearchSite => (MULTI_SEARCH_SITES.some((s) => s.id === v) ? (v as MultiSearchSite) : "opgg");

/**
 * A whole team on a stats site, the way KBotExt builds these links
 * (GameTab.h, MultiSearch): Riot IDs as "Name#TAG" joined by commas,
 * `webRegion` from /riotclient/region-locale ("tr", "euw"…), and for U.GG the
 * platform id from /lol-rso-auth/v1/authorization ("TR1", "EUW1"…).
 */
export function multiSearchUrl(site: MultiSearchSite, where: MultiSearchWhere, ids: { gameName: string; tagLine: string }[]): string | null {
  if (ids.length === 0 || !where.webRegion) return null;
  return service(site).multiSearch?.(where, ids) ?? null;
}

// Kept for callers and tests that need a single site.
export const opggProfile = (region: string, gameName: string, tagLine: string) => service("opgg").profile!({ region, gameName, tagLine });
export const uggProfile = (platformId: string, gameName: string, tagLine: string) => service("ugg").profile!({ platformId, gameName, tagLine })!;
