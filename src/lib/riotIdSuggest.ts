// Player Lookup suggestions: merging local knowledge (friends, saved accounts,
// recent searches, previously seen players) with Riot client alias lookups and
// live OP.GG v3 tag completion. Kept apart from the UI component so it can be tested.

export type SuggestionSource = "friend" | "recent" | "account" | "seen" | "riot" | "online";

export interface Suggestion {
  /** "Name#TAG". */
  id: string;
  source: SuggestionSource;
  /** Server shown next to the name ("TR", "EUW"…); "other" when it's on another server; undefined while unknown. */
  region?: string;
  puuid?: string;
  /** Summoner level, when known (players on this server). */
  level?: number;
  /** Ranked tier and division, when known ("MASTER", 1). */
  tier?: string;
  division?: number;
  profileIconId?: number;
}

/** Platform id (TR1, EUW1, LA2…) → the server name players use. */
export const PLATFORM_REGION: Record<string, string> = {
  TR1: "TR", EUW1: "EUW", EUN1: "EUNE", NA1: "NA", KR: "KR", JP1: "JP", BR1: "BR", LA1: "LAN", LA2: "LAS",
  OC1: "OCE", RU: "RU", ME1: "ME", SG2: "SG", TW2: "TW", VN2: "VN", PH2: "PH", TH2: "TH",
};
export const regionOf = (platform?: string) => (platform ? (PLATFORM_REGION[platform.toUpperCase()] ?? platform.toUpperCase()) : undefined);

/**
 * The tag Riot gives new accounts on each server ("Name#TR1"). Riot's own
 * lookup cuts common names at 500 results sorted by tag, so these lettered
 * tags never make it into the list; they are asked for separately.
 */
export const DEFAULT_TAGS: Record<string, string> = {
  TR1: "TR1", EUW1: "EUW", EUN1: "EUNE", NA1: "NA1", KR: "KR1", JP1: "JP1", BR1: "BR1", LA1: "LAN", LA2: "LAS",
  OC1: "OCE", RU: "RU", ME1: "ME1", SG2: "SG2", TW2: "TW2", VN2: "VN2", PH2: "PH2", TH2: "TH2",
};

/** Lowercase without accents, the way Riot compares names ("Ahmęt" = "ahmet"). */
export const fold = (s: string) => s.toLocaleLowerCase("tr").normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

/** Split "Name#TAG" into its parts (tag is "" when there's no #). */
export function splitRiotId(value: string): { name: string; tag: string; hasTag: boolean } {
  const i = value.indexOf("#");
  return i < 0 ? { name: value.trim(), tag: "", hasTag: false } : { name: value.slice(0, i).trim(), tag: value.slice(i + 1).trim(), hasTag: true };
}

/** Does `id` match what was typed? Name by prefix (or whole name when a tag is typed), tag by prefix. */
function matches(id: string, q: { name: string; tag: string; hasTag: boolean }): "prefix" | "contains" | null {
  const { name, tag } = splitRiotId(id);
  const [n, qn] = [fold(name), fold(q.name)];
  if (q.hasTag) return n === qn && fold(tag).startsWith(fold(q.tag)) ? "prefix" : null;
  if (n.startsWith(qn)) return "prefix";
  return qn.length >= 3 && n.includes(qn) ? "contains" : null;
}

/** Order: on this server before unknown before another server; then higher level / tier first. */
const TIER_ORDER = ["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND", "EMERALD", "PLATINUM", "GOLD", "SILVER", "BRONZE", "IRON"];
function weight(s: Suggestion, myRegion?: string): number {
  const server = s.region === myRegion && myRegion ? 0 : s.region === undefined ? 1 : 2;
  const tier = s.tier ? TIER_ORDER.indexOf(s.tier.toUpperCase()) : -1;
  // Smaller sorts first.
  return server * 1_000_000 + (tier >= 0 ? tier * 10_000 : 200_000) - Math.min(s.level ?? 0, 9_999);
}

/**
 * Build the list shown under the input.
 *  1. names you know (recent searches, friends, your accounts) that start with the text;
 *  2. Riot and DeepLOL hits, players on this server first;
 *  3. known names that only contain the text.
 * The exact text you typed is left out (nothing to complete).
 */
export function rankSuggestions(opts: {
  value: string;
  known: Suggestion[];
  found: Suggestion[];
  myRegion?: string;
  limit?: number;
}): Suggestion[] {
  const q = splitRiotId(opts.value);
  if (fold(q.name).length === 0) return [];
  const typed = fold(opts.value.trim());
  const out: Suggestion[] = [];
  const seen = new Map<string, Suggestion>();
  const push = (s: Suggestion) => {
    const k = fold(s.id);
    const prev = seen.get(k);
    if (prev) {
      // Same player from another source: keep the first, fill in what it lacks.
      prev.region ??= s.region;
      prev.level ??= s.level;
      prev.tier ??= s.tier;
      prev.division ??= s.division;
      prev.puuid ??= s.puuid;
      prev.profileIconId ??= s.profileIconId;
      return;
    }
    if (k === typed) return;
    const copy = { ...s };
    seen.set(k, copy);
    out.push(copy);
  };
  opts.known.filter((s) => matches(s.id, q) === "prefix").forEach(push);
  opts.found
    .filter((s) => matches(s.id, q) !== null)
    .sort((a, b) => weight(a, opts.myRegion) - weight(b, opts.myRegion))
    .forEach(push);
  opts.known.filter((s) => matches(s.id, q) === "contains").forEach(push);
  return out.slice(0, opts.limit ?? 12);
}
