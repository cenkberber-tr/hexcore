// Current-meta lane viability pools for Champ Select recommendations.
// Includes standard lane champions plus established meta flexes (e.g. bot-lane mages).
import type { DDChampion } from "./ddragon";

export type Lane = "top" | "jungle" | "middle" | "bottom" | "utility";

export const LANES: Lane[] = ["top", "jungle", "middle", "bottom", "utility"];

/** Established AP mages viable as Bot-lane carries in the current meta. */
export const BOT_AP_META = new Set<string>([
  "Ziggs",
  "Seraphine",
  "Swain",
  "Karthus",
  "Hwei",
  "Brand",
  "Lux",
  "Veigar",
  "Syndra",
  "Viktor",
  "Cassiopeia",
  "Mel",
  "AurelionSol",
  "Taliyah",
  "Heimerdinger",
]);

const LANE_POOLS: Record<Lane, Set<string>> = {
  top: new Set([
    "Aatrox", "Akali", "Ambessa", "Aurora", "Camille", "Cassiopeia", "Chogath", "Darius", "DrMundo",
    "Fiora", "Gangplank", "Garen", "Gnar", "Gragas", "Gwen", "Heimerdinger", "Illaoi", "Irelia",
    "Jax", "Jayce", "KSante", "Kayle", "Kennen", "Kled", "Malphite", "Maokai", "Mordekaiser",
    "Nasus", "Olaf", "Ornn", "Pantheon", "Poppy", "Quinn", "Renekton", "Riven", "Rumble", "Ryze",
    "Sett", "Shen", "Singed", "Sion", "Skarner", "Smolder", "TahmKench", "Teemo", "Trundle",
    "Tryndamere", "Udyr", "Urgot", "Vayne", "Vladimir", "Volibear", "Warwick", "MonkeyKing",
    "Yasuo", "Yone", "Yorick", "Zaahen", "Zac",
  ]),
  jungle: new Set([
    "Amumu", "Belveth", "Brand", "Briar", "Diana", "Ekko", "Elise", "Evelynn", "Fiddlesticks",
    "Gragas", "Graves", "Gwen", "Hecarim", "Ivern", "JarvanIV", "Jax", "Karthus", "Kayn", "Khazix",
    "Kindred", "LeeSin", "Lillia", "Maokai", "MasterYi", "Mordekaiser", "Morgana", "Naafiri",
    "Nidalee", "Nocturne", "Nunu", "Pantheon", "Poppy", "Rammus", "RekSai", "Rengar", "Rumble",
    "Sejuani", "Shaco", "Shyvana", "Skarner", "Sylas", "Taliyah", "Talon", "Teemo", "Trundle",
    "Udyr", "Vi", "Viego", "Volibear", "Warwick", "MonkeyKing", "XinZhao", "Zac", "Zed", "Zyra",
  ]),
  middle: new Set([
    "Ahri", "Akali", "Akshan", "Anivia", "Annie", "AurelionSol", "Aurora", "Azir", "Brand",
    "Cassiopeia", "Corki", "Diana", "Ekko", "Fizz", "Galio", "Gragas", "Heimerdinger", "Hwei",
    "Irelia", "Jayce", "Karma", "Kassadin", "Katarina", "Kayle", "Leblanc", "Lissandra", "Lucian",
    "Lux", "Malphite", "Malzahar", "Mel", "Naafiri", "Neeko", "Orianna", "Pantheon", "Qiyana",
    "Rumble", "Ryze", "Seraphine", "Smolder", "Swain", "Sylas", "Syndra", "Taliyah", "Talon",
    "Tristana", "TwistedFate", "Veigar", "Velkoz", "Vex", "Viktor", "Vladimir", "Xerath", "Yasuo",
    "Yone", "Zed", "Ziggs", "Zoe",
  ]),
  bottom: new Set([
    "Aphelios", "Ashe", "Caitlyn", "Corki", "Draven", "Ezreal", "Jhin", "Jinx", "Kaisa", "Kalista",
    "KogMaw", "Lucian", "MissFortune", "Nilah", "Samira", "Senna", "Sivir", "Smolder", "Tristana",
    "Twitch", "Varus", "Vayne", "Xayah", "Yasuo", "Yunara", "Zeri",
    ...BOT_AP_META,
  ]),
  utility: new Set([
    "Alistar", "Amumu", "Annie", "Ashe", "Bard", "Blitzcrank", "Brand", "Braum", "Camille",
    "Elise", "Fiddlesticks", "Galio", "Gragas", "Heimerdinger", "Hwei", "Janna", "Karma",
    "Leblanc", "Leona", "Lulu", "Lux", "Malphite", "Maokai", "Mel", "Milio", "Morgana", "Nami",
    "Nautilus", "Neeko", "Pantheon", "Poppy", "Pyke", "Rakan", "Rell", "Renata", "Senna",
    "Seraphine", "Shaco", "Shen", "Sona", "Soraka", "Swain", "TahmKench", "Taric", "Thresh",
    "Velkoz", "Xerath", "Yuumi", "Zac", "Zilean", "Zoe", "Zyra",
  ]),
};

/** Normalize LCU assignedPosition ("MIDDLE", "UTILITY", "top", ...) to Lane or null. */
export function normalizeLane(pos: string | undefined): Lane | null {
  const s = (pos ?? "").trim().toLowerCase();
  if (s === "top") return "top";
  if (s === "jungle") return "jungle";
  if (s === "middle" || s === "mid") return "middle";
  if (s === "bottom" || s === "bot" || s === "adc") return "bottom";
  if (s === "utility" || s === "support" || s === "supp") return "utility";
  return null;
}

/**
 * Role-balanced current-meta priority picks per lane (covering AP, AD, frontline,
 * engage, enchanter, anti-tank, and burst archetypes).
 */
export const LANE_META_PICKS: Record<Lane, string[]> = {
  top: ["Ambessa", "Jax", "Aatrox", "Ornn", "KSante", "Camille", "Gwen", "Rumble", "Malphite", "Renekton", "Darius", "Gnar", "Mordekaiser", "Shen", "Fiora"],
  jungle: ["Viego", "LeeSin", "JarvanIV", "Sejuani", "Lillia", "Graves", "Vi", "Amumu", "Nocturne", "Diana", "Maokai", "XinZhao", "Khazix", "Taliyah", "Zac"],
  middle: ["Ahri", "Orianna", "Syndra", "Viktor", "Hwei", "Aurora", "Sylas", "Yone", "Galio", "Taliyah", "Akali", "Azir", "Corki", "Leblanc", "Mel"],
  bottom: ["Jinx", "Kaisa", "Ezreal", "Caitlyn", "Ashe", "Jhin", "Varus", "Xayah", "Lucian", "Tristana", "MissFortune", "Ziggs", "Seraphine", "Swain", "Smolder"],
  utility: ["Thresh", "Nautilus", "Rell", "Lulu", "Nami", "Milio", "Alistar", "Leona", "Braum", "Janna", "Karma", "Rakan", "Pyke", "Bard", "Seraphine"],
};

const GENERAL_META_PICKS: string[] = [
  "Ambessa", "Aatrox", "Ornn", "Viego", "JarvanIV", "Lillia",
  "Ahri", "Orianna", "Sylas", "Jinx", "Kaisa", "Ezreal",
  "Thresh", "Nautilus", "Lulu", "Nami",
];

/** Ordered list of meta-priority champion keys (`DDChampion.id`) for `lane` or general play. */
export function getMetaChampionsForLane(lane: Lane | null): string[] {
  return lane ? LANE_META_PICKS[lane] : GENERAL_META_PICKS;
}

/** Whether a champion is a meta-viable pick for `lane`. */
export function championFitsLane(c: DDChampion, lane: Lane): boolean {
  if (LANE_POOLS[lane].has(c.id)) return true;
  // Unknown/future champion not in the static table: fall back to Data Dragon class tags.
  const knownAnywhere = LANES.some((l) => LANE_POOLS[l].has(c.id));
  if (knownAnywhere) return false;
  if (lane === "bottom") return c.tags.includes("Marksman");
  if (lane === "utility") return c.tags.includes("Support");
  if (lane === "middle") return c.tags.includes("Mage") || c.tags.includes("Assassin");
  if (lane === "top") return c.tags.includes("Fighter") || c.tags.includes("Tank");
  if (lane === "jungle") return c.tags.includes("Fighter") || c.tags.includes("Assassin") || c.tags.includes("Tank");
  return true;
}

const BOT_AP_META_LOWER = new Set([...BOT_AP_META].map((x) => x.toLowerCase()));
const LANE_POOLS_LOWER: Record<Lane, Set<string>> = {
  top: new Set([...LANE_POOLS.top].map((x) => x.toLowerCase())),
  jungle: new Set([...LANE_POOLS.jungle].map((x) => x.toLowerCase())),
  middle: new Set([...LANE_POOLS.middle].map((x) => x.toLowerCase())),
  bottom: new Set([...LANE_POOLS.bottom].map((x) => x.toLowerCase())),
  utility: new Set([...LANE_POOLS.utility].map((x) => x.toLowerCase())),
};

export interface LaneBotCandidate {
  id: number;
  alias?: string;
  roles?: string[];
}

/** Case-insensitive lane fit check using champion alias and LCU/DD class roles. */
export function aliasFitsLane(alias: string | undefined, lane: Lane, roles?: string[]): boolean {
  const key = (alias ?? "").trim().toLowerCase();
  if (key) {
    if (LANE_POOLS_LOWER[lane].has(key)) return true;
    if (LANES.some((l) => LANE_POOLS_LOWER[l].has(key))) return false;
  }
  const lowerRoles = new Set((roles ?? []).map((r) => r.toLowerCase()));
  if (lane === "bottom") return lowerRoles.has("marksman");
  if (lane === "utility") return lowerRoles.has("support");
  if (lane === "middle") return lowerRoles.has("mage") || lowerRoles.has("assassin");
  if (lane === "top") return lowerRoles.has("fighter") || lowerRoles.has("tank");
  if (lane === "jungle") return lowerRoles.has("fighter") || lowerRoles.has("assassin") || lowerRoles.has("tank");
  return true;
}

function isPrimaryMarksmanBot(b: LaneBotCandidate): boolean {
  const key = (b.alias ?? "").trim().toLowerCase();
  if (key && BOT_AP_META_LOWER.has(key)) return false;
  return (b.roles ?? []).some((r) => r.toLowerCase() === "marksman");
}

/**
 * Assign a distinct random bot to each requested position (`TOP`, `JUNGLE`, `MIDDLE`, `BOTTOM`, `UTILITY`),
 * matching champions to their lane and solving scarce lanes first so flex picks don't starve them.
 */
export function planBotsByLane<T extends LaneBotCandidate>(
  lanesToFill: string[],
  available: T[],
  takenIds: Set<number>,
  rng: () => number = Math.random,
): { position: string; bot: T }[] {
  if (!available.length || !lanesToFill.length) return [];

  const taken = new Set(takenIds);
  const pickRandom = (pool: T[]): T => pool[Math.floor(rng() * pool.length)]!;

  const items = lanesToFill.map((position, index) => {
    const lane = normalizeLane(position);
    const matching = lane ? available.filter((b) => aliasFitsLane(b.alias, lane, b.roles)) : [];
    return { index, position, lane, matching };
  });

  // Solve slots with the fewest matching candidates first so Jungle/Bot aren't starved by flex picks.
  const order = [...items].sort((a, b) => {
    const ca = a.matching.length || Number.MAX_SAFE_INTEGER;
    const cb = b.matching.length || Number.MAX_SAFE_INTEGER;
    return ca - cb || a.index - b.index;
  });

  const planned = new Array<{ position: string; bot: T }>(lanesToFill.length);
  for (const item of order) {
    let pool = item.matching.filter((b) => !taken.has(b.id));
    if (item.lane === "bottom" && pool.length > 0) {
      const adcs = pool.filter(isPrimaryMarksmanBot);
      if (adcs.length > 0) pool = adcs;
    }
    if (pool.length === 0) pool = available.filter((b) => !taken.has(b.id));
    if (pool.length === 0) pool = item.matching.length > 0 ? item.matching : available;

    const bot = pickRandom(pool);
    taken.add(bot.id);
    planned[item.index] = { position: item.position, bot };
  }

  return planned;
}
