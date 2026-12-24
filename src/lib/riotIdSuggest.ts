// Profile Analysis suggestions: merging local knowledge (friends, saved accounts,
// recent searches, previously seen players) with Riot client alias lookups and
// live OP.GG v3 tag completion. Kept apart from the UI component so it can be tested.

export type SuggestionSource = "friend" | "recent" | "account" | "played" | "seen" | "riot" | "online";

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
  /** Earlier Riot IDs of this player, so an old name finds them too. */
  aliases?: string[];
  /** Set on a result found by an old name: that name. */
  formerly?: string;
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

/** What names are compared by: folded and without spaces, which Riot ignores too ("ondan koyma" = "ondankoyma"). */
const keys = new Map<string, string>();
export function nameKey(s: string): string {
  let k = keys.get(s);
  if (k === undefined) {
    if (keys.size > 5000) keys.clear();
    k = fold(s).replace(/\s+/g, "");
    keys.set(s, k);
  }
  return k;
}

/** The rest of `id` after what was typed, shown in grey behind it; "" when it doesn't go on from it. */
export function completionOf(typed: string, id: string): string {
  return typed && fold(id.slice(0, typed.length)) === fold(typed) ? id.slice(typed.length) : "";
}

/** One letter too many, missing, wrong, or two swapped, anywhere in the typed start of a name. */
function oneTypoAway(typed: string, name: string): boolean {
  let i = 0;
  while (i < typed.length && typed[i] === name[i]) i++;
  // The first letter has to be right: otherwise too much looks alike.
  if (i === 0) return false;
  const rest = typed.slice(i);
  const left = name.slice(i);
  return (
    left.startsWith(rest.slice(1)) ||
    left.slice(1).startsWith(rest) ||
    left.slice(1).startsWith(rest.slice(1)) ||
    (rest.length > 1 && left.startsWith(rest[1]! + rest[0]! + rest.slice(2)))
  );
}

/** Split "Name#TAG" into its parts (tag is "" when there's no #). */
export function splitRiotId(value: string): { name: string; tag: string; hasTag: boolean } {
  const i = value.indexOf("#");
  return i < 0 ? { name: value.trim(), tag: "", hasTag: false } : { name: value.slice(0, i).trim(), tag: value.slice(i + 1).trim(), hasTag: true };
}

type Match = "prefix" | "contains" | "typo";

/**
 * Does `id` match what was typed? Name by prefix (or whole name when a tag is typed), tag by
 * prefix; then a later word of the name, its middle, and a name one typo away. "name tag" without
 * the # counts as well.
 */
function matches(id: string, q: { name: string; tag: string; hasTag: boolean }): Match | null {
  const { name, tag } = splitRiotId(id);
  const [n, qn] = [nameKey(name), nameKey(q.name)];
  if (q.hasTag) return n === qn && nameKey(tag).startsWith(nameKey(q.tag)) ? "prefix" : null;
  if (n.startsWith(qn) || (qn.length > n.length && (n + nameKey(tag)).startsWith(qn))) return "prefix";
  if (qn.length >= 2 && name.split(/\s+/).slice(1).some((w) => nameKey(w).startsWith(qn))) return "contains";
  if (qn.length >= 3 && n.includes(qn)) return "contains";
  return qn.length >= 4 && oneTypoAway(qn, n) ? "typo" : null;
}

/** Order: on this server before unknown before another server; then higher level / tier first. */
const TIER_ORDER = ["CHALLENGER", "GRANDMASTER", "MASTER", "DIAMOND", "EMERALD", "PLATINUM", "GOLD", "SILVER", "BRONZE", "IRON"];
function weight(s: Suggestion, q: string, myRegion?: string): number {
  const server = s.region === myRegion && myRegion ? 0 : s.region === undefined ? 1 : 2;
  const tier = s.tier ? TIER_ORDER.indexOf(s.tier.toUpperCase()) : -1;
  // Smaller sorts first.
  // On a server, exactly the typed name comes before longer ones.
  const longer = nameKey(splitRiotId(s.id).name) === q ? 0 : 1;
  return server * 2_000_000 + longer * 1_000_000 + (tier >= 0 ? tier * 10_000 : 200_000) - Math.min(s.level ?? 0, 9_999);
}

/**
 * Build the list shown under the input.
 *  1. names you know (recent searches, friends, your accounts) that start with the text;
 *  2. Riot and DeepLOL hits, players on this server first;
 *  3. players you know by an older name that starts with the text;
 *  4. known names that only contain the text, then those one typo away.
 * The exact text you typed is left out (nothing to complete).
 */
export function rankSuggestions(opts: {
  value: string;
  known: Suggestion[];
  found: Suggestion[];
  myRegion?: string;
  /** Leave out players on other servers (where they can't be opened or added). */
  onlyMine?: boolean;
  limit?: number;
}): Suggestion[] {
  const q = splitRiotId(opts.value);
  if (fold(q.name).length === 0) return [];
  const typed = fold(opts.value.trim());
  const out: Suggestion[] = [];
  const seen = new Map<string, Suggestion>();
  const here = (s: Suggestion) => !opts.onlyMine || !s.region || !opts.myRegion || s.region === opts.myRegion;
  const push = (s: Suggestion) => {
    if (!here(s)) return;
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
  const known = opts.known.map((s) => ({ s, how: matches(s.id, q) }));
  const only = (how: Match) => known.filter((k) => k.how === how).forEach((k) => push(k.s));
  const name = nameKey(q.name);
  only("prefix");
  opts.found
    .filter((s) => {
      const how = matches(s.id, q);
      return how === "prefix" || how === "contains";
    })
    .sort((a, b) => weight(a, name, opts.myRegion) - weight(b, name, opts.myRegion))
    .forEach(push);
  for (const { s } of known) {
    const old = s.aliases?.find((a) => matches(a, q) === "prefix");
    if (old) push({ ...s, formerly: old });
  }
  only("contains");
  only("typo");
  return out.slice(0, opts.limit ?? 12);
}
