// Smart Champion Select recommendation & personal vs-enemy performance engine:
// Combines dual-window personal matchup history (Last 30 Days + Full Season),
// champion mastery, lane viability, and team composition balance (AP/AD/frontline).
import type { DDChampion } from "./ddragon";
import type { CounterData, LaneMetaEntry, SynergyEntry } from "./draftMeta";
import { BOT_AP_META, championFitsLane, getMetaChampionsForLane, type Lane } from "./laneMeta";
import { findMyParticipantInDetail } from "./seasonMatchLoader";
import type { MatchDetail } from "./types";
import { tk } from "@/i18n";

export interface MasteryEntry {
  championId: number;
  championLevel: number;
  championPoints: number;
}

export interface Reason {
  text: string;
  vars?: Record<string, string | number>;
  category?: "vs" | "form" | "mastery" | "comp" | "meta";
}

export interface PerformanceBucket {
  games: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  winRate: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  kda: number;
}

export interface DualWindowStats {
  last30: PerformanceBucket;
  season: PerformanceBucket;
}

export interface VsEnemyChampStat {
  enemyId: number;
  last30: PerformanceBucket;
  season: PerformanceBucket;
}

export interface EnemyCounterPick {
  championId: number;
  name: string;
  last30: PerformanceBucket;
  season: PerformanceBucket;
}

export interface VsEnemyBreakdown {
  enemyId: number;
  name: string;
  last30: PerformanceBucket;
  season: PerformanceBucket;
  bestPicks: EnemyCounterPick[];
}

export interface CurrentPickPerformance {
  championId: number;
  name: string;
  overall: DualWindowStats;
  vsTeam: DualWindowStats;
  perEnemy: {
    enemyId: number;
    name: string;
    last30: PerformanceBucket;
    season: PerformanceBucket;
  }[];
}

export type RecommendModeFilter =
  | "all"
  | "solo"
  | "flex"
  | "ranked"
  | "sr"
  | "aram"
  | "mayhem"
  | "arena";
export type PerformancePeriod = "30d" | "season";

export type RecommendationHighlight = "vs" | "wr" | "kda" | "comp";

export type ChampionArchetype =
  | "Control Mage"
  | "Burst Mage"
  | "Diver"
  | "Juggernaut"
  | "Assassin"
  | "Skirmisher"
  | "Marksman"
  | "Vanguard"
  | "Warden"
  | "Enchanter"
  | "Catcher";

/** The parts of the fit score, each 0..100 (null: no data for it). */
export interface ScoreParts {
  /** Your win rate (pulled toward 50% on few games), KDA and mastery on it. */
  personal: number;
  /** Your match performance on it against the whole lobby. */
  performance: number | null;
  /** Against these enemy picks: your record and this patch's head-to-head numbers. */
  matchup: number | null;
  /** Fit with your team's comp and its lane-pair synergies. */
  team: number;
  /** Its tier in this lane this patch. */
  meta: number | null;
}

export interface LaneOpponentInfo {
  enemyId: number;
  /** Your record on this champion against it in lane. */
  record?: PerformanceBucket;
  /** This champion's win rate against it this patch (0..1). */
  patchWinRate?: number;
}

/** This patch's data the advisor can use (see draftMeta.ts); everything is optional. */
export interface DraftIntel {
  /** Tier list of your lane. */
  laneMeta?: Map<number, LaneMetaEntry>;
  /** Each enemy's likely lane. */
  enemyLanes: Map<number, Lane | null>;
  /** Head to head for each enemy pick. */
  counters: Map<number, CounterData>;
  /** For each ally: the champions in your lane that pair best with it. */
  synergies: Map<number, SynergyEntry[]>;
}

export interface ChampionRecommendation {
  championId: number;
  name: string;
  /** Same as `fit`. */
  score: number;
  /** 0..100: how good a pick this is for you here, all parts together. */
  fit: number;
  parts: ScoreParts;
  /** Not in your pool (a meta, counter or synergy pick). */
  isMeta: boolean;
  /** The one reason that weighs most. */
  reason: Reason | null;
  /** Your match performance on it in the period: average 0..100 and MVP games. */
  performance: { games: number; avg: number; mvps: number } | null;
  /** Your average kill participation on it (%). */
  killParticipation: number | null;
  laneOpponent?: LaneOpponentInfo;
  /** Its tier in this lane this patch (1 = OP). */
  metaTier?: number;
  masteryLevel: number;
  masteryPoints: number;
  seasonGames: number;
  seasonWins: number;
  vsEnemyGames: number;
  vsEnemyWins: number;
  overall: DualWindowStats;
  vsEnemy: DualWindowStats;
  vsEnemyDetails: VsEnemyChampStat[];
  highlights: RecommendationHighlight[];
  pros: Reason[];
  cons: Reason[];
}

export interface TeamAnalysis {
  apCount: number;
  adCount: number;
  frontlineCount: number;
  needsAp: boolean;
  needsAd: boolean;
  needsFrontline: boolean;
  archetypes: { label: ChampionArchetype; count: number }[];
}

interface RawAccum {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

interface DualAccum {
  last30: RawAccum;
  season: RawAccum;
}

const MS_30D = 30 * 86_400_000;
const SR_QUEUES = new Set([400, 420, 430, 440, 480, 490, 700]);

interface PerfAccum {
  games: number;
  sum: number;
  mvps: number;
  kpSum: number;
  kpGames: number;
}
const emptyPerf = (): PerfAccum => ({ games: 0, sum: 0, mvps: 0, kpSum: 0, kpGames: 0 });
function addPerf(acc: PerfAccum, p: { score: number; mvp: boolean; kp: number | null }): void {
  acc.games += 1;
  acc.sum += p.score;
  if (p.mvp) acc.mvps += 1;
  if (p.kp !== null) {
    acc.kpSum += p.kp;
    acc.kpGames += 1;
  }
}

const emptyAccum = (): RawAccum => ({ games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 });
const emptyDualAccum = (): DualAccum => ({ last30: emptyAccum(), season: emptyAccum() });

function addSample(acc: RawAccum, win: boolean, kills: number, deaths: number, assists: number): void {
  acc.games += 1;
  if (win) acc.wins += 1;
  acc.kills += kills;
  acc.deaths += deaths;
  acc.assists += assists;
}

function finalizeBucket(acc: RawAccum | undefined): PerformanceBucket {
  if (!acc || acc.games === 0) {
    return {
      games: 0,
      wins: 0,
      losses: 0,
      kills: 0,
      deaths: 0,
      assists: 0,
      winRate: 0,
      avgKills: 0,
      avgDeaths: 0,
      avgAssists: 0,
      kda: 0,
    };
  }
  const losses = acc.games - acc.wins;
  const winRate = Math.round((acc.wins / acc.games) * 100);
  const avgKills = acc.kills / acc.games;
  const avgDeaths = acc.deaths / acc.games;
  const avgAssists = acc.assists / acc.games;
  const kda = (acc.kills + acc.assists) / Math.max(1, acc.deaths);
  return {
    games: acc.games,
    wins: acc.wins,
    losses,
    kills: acc.kills,
    deaths: acc.deaths,
    assists: acc.assists,
    winRate,
    avgKills,
    avgDeaths,
    avgAssists,
    kda,
  };
}

function finalizeDual(acc: DualAccum | undefined): DualWindowStats {
  return {
    last30: finalizeBucket(acc?.last30),
    season: finalizeBucket(acc?.season),
  };
}

/** Automatically infer the matching performance mode filter from the active lobby/gameflow queue. */
export function detectModeForSession(
  queueId?: number,
  gameMode?: string,
  mapId?: number,
): RecommendModeFilter {
  const mode = (gameMode ?? "").trim().toUpperCase();
  if (queueId === 420) return "solo";
  if (queueId === 440) return "flex";
  if (queueId === 2400 || queueId === 3270 || mode === "KIWI") return "mayhem";
  if (queueId === 1700 || mode === "CHERRY" || mapId === 30) return "arena";
  if (queueId === 450 || mode === "ARAM" || mapId === 12) return "aram";
  if (
    (queueId !== undefined && SR_QUEUES.has(queueId)) ||
    mode === "CLASSIC" ||
    mode === "SWIFTPLAY" ||
    mode === "PRACTICETOOL" ||
    mapId === 11
  ) {
    return "sr";
  }
  return "all";
}

function matchesModeFilter(d: MatchDetail, filter: RecommendModeFilter): boolean {
  const mode = (d.gameMode ?? "").trim().toUpperCase();
  switch (filter) {
    case "all":
      return true;
    case "solo":
      return d.queueId === 420;
    case "flex":
      return d.queueId === 440;
    case "ranked":
      return d.queueId === 420 || d.queueId === 440;
    case "sr":
      return SR_QUEUES.has(d.queueId) || mode === "CLASSIC" || mode === "SWIFTPLAY";
    case "aram":
      return d.queueId === 450 || (mode === "ARAM" && d.queueId !== 2400 && d.queueId !== 3270);
    case "mayhem":
      return d.queueId === 2400 || d.queueId === 3270 || mode === "KIWI";
    case "arena":
      return d.queueId === 1700 || mode === "CHERRY";
  }
}

const CONTROL_MAGE_IDS = new Set([
  "Anivia", "AurelionSol", "Azir", "Cassiopeia", "Heimerdinger", "Hwei", "Karthus", "Lissandra",
  "Malzahar", "Orianna", "Ryze", "Seraphine", "Swain", "Syndra", "Taliyah", "TwistedFate",
  "Viktor", "Velkoz", "Xerath", "Ziggs", "Zyra", "Morgana",
]);

const BURST_MAGE_IDS = new Set([
  "Ahri", "Annie", "Aurora", "Brand", "Lux", "Neeko", "Sylas", "Vex", "Veigar", "Zoe", "Kennen",
]);

const JUGGERNAUT_IDS = new Set([
  "Aatrox", "Darius", "DrMundo", "Garen", "Illaoi", "Mordekaiser", "Nasus", "Sett", "Shyvana",
  "Trundle", "Udyr", "Urgot", "Volibear", "Yorick",
]);

const DIVER_IDS = new Set([
  "Briar", "Camille", "Diana", "Elise", "Hecarim", "Irelia", "JarvanIV", "Kled", "LeeSin",
  "Nocturne", "Olaf", "Pantheon", "RekSai", "Renekton", "Rengar", "Vi", "Warwick", "MonkeyKing", "XinZhao",
]);

const SKIRMISHER_IDS = new Set([
  "Ambessa", "Belveth", "Fiora", "Gangplank", "Gwen", "Jax", "Ksante", "Lillia", "MasterYi",
  "Nilah", "Riven", "Tryndamere", "Viego", "Yasuo", "Yone",
]);

const VANGUARD_IDS = new Set([
  "Alistar", "Amumu", "Gragas", "Leona", "Malphite", "Maokai", "Nautilus", "Nunu", "Ornn",
  "Rammus", "Rell", "Sejuani", "Sion", "Skarner", "Zac",
]);

const WARDEN_IDS = new Set([
  "Braum", "Galio", "Poppy", "Shen", "TahmKench", "Taric",
]);

const ENCHANTER_IDS = new Set([
  "Janna", "Karma", "Lulu", "Milio", "Nami", "Renata", "Sona", "Soraka", "Yuumi",
]);

const CATCHER_IDS = new Set([
  "Bard", "Blitzcrank", "Ivern", "Pyke", "Rakan", "Thresh",
]);

const ASSASSIN_IDS = new Set([
  "Akali", "Akshan", "Ekko", "Evelynn", "Fizz", "Kassadin", "Katarina", "Khazix", "Leblanc",
  "Naafiri", "Nidalee", "Qiyana", "Shaco", "Talon", "Zed",
]);

export function getChampionArchetype(dd: DDChampion): ChampionArchetype {
  const id = dd.id;
  if (CONTROL_MAGE_IDS.has(id)) return "Control Mage";
  if (BURST_MAGE_IDS.has(id)) return "Burst Mage";
  if (JUGGERNAUT_IDS.has(id)) return "Juggernaut";
  if (DIVER_IDS.has(id)) return "Diver";
  if (SKIRMISHER_IDS.has(id)) return "Skirmisher";
  if (VANGUARD_IDS.has(id)) return "Vanguard";
  if (WARDEN_IDS.has(id)) return "Warden";
  if (ENCHANTER_IDS.has(id)) return "Enchanter";
  if (CATCHER_IDS.has(id)) return "Catcher";
  if (ASSASSIN_IDS.has(id)) return "Assassin";

  if (dd.tags.includes("Marksman")) return "Marksman";
  if (dd.tags.includes("Assassin")) return "Assassin";
  if (dd.tags.includes("Tank")) return dd.info.defense >= 8 ? "Warden" : "Vanguard";
  if (dd.tags.includes("Support")) return dd.tags.includes("Tank") ? "Vanguard" : "Enchanter";
  if (dd.tags.includes("Mage")) return dd.info.difficulty >= 6 ? "Control Mage" : "Burst Mage";
  if (dd.tags.includes("Fighter")) return dd.info.defense >= 6 ? "Juggernaut" : "Diver";
  return "Skirmisher";
}

const isAp = (c: DDChampion) => c.info.magic >= 6 || c.tags.includes("Mage");
const isAd = (c: DDChampion) =>
  c.info.attack >= 6 ||
  c.tags.includes("Marksman") ||
  c.tags.includes("Fighter") ||
  (c.tags.includes("Assassin") && c.info.attack >= c.info.magic);
export const isFrontline = (c: DDChampion) => c.tags.includes("Tank") || c.info.defense >= 7;
export const isSquishy = (c: DDChampion) =>
  !isFrontline(c) && (c.tags.includes("Marksman") || c.tags.includes("Mage") || c.tags.includes("Assassin"));

export function analyzeTeam(allyIds: number[], ddById: Map<number, DDChampion>): TeamAnalysis {
  const allies = allyIds.map((id) => ddById.get(id)).filter((c): c is DDChampion => !!c);
  const apCount = allies.filter(isAp).length;
  const adCount = allies.filter(isAd).length;
  const frontlineCount = allies.filter(isFrontline).length;
  const archCounts = new Map<ChampionArchetype, number>();
  for (const c of allies) {
    const a = getChampionArchetype(c);
    archCounts.set(a, (archCounts.get(a) ?? 0) + 1);
  }
  const archetypes = [...archCounts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return {
    apCount,
    adCount,
    frontlineCount,
    needsAp: allies.length >= 2 && apCount === 0,
    needsAd: allies.length >= 2 && adCount === 0,
    needsFrontline: allies.length >= 2 && frontlineCount === 0,
    archetypes,
  };
}

function getOrCreateDual(map: Map<number, DualAccum>, key: number): DualAccum {
  let entry = map.get(key);
  if (!entry) {
    entry = emptyDualAccum();
    map.set(key, entry);
  }
  return entry;
}

function getOrCreatePairDual(map: Map<string, DualAccum>, champId: number, enemyId: number): DualAccum {
  const key = `${champId}:${enemyId}`;
  let entry = map.get(key);
  if (!entry) {
    entry = emptyDualAccum();
    map.set(key, entry);
  }
  return entry;
}

function confidenceScore(b: PerformanceBucket): number {
  if (b.games === 0) return -1;
  // Bayesian smoothed winrate (prior 2 games at 50%) + small sample bonus so 3/3 beats 1/1.
  const smoothed = (b.wins + 1) / (b.games + 2);
  return smoothed * 100 + Math.min(12, b.games * 1.5) + Math.min(4, b.kda * 0.4);
}

function evaluateCompAndCounters(params: {
  dd: DDChampion;
  team: TeamAnalysis;
  lane: Lane | null;
  enemyTanks: number;
  enemySquishies: number;
  enemyAssassins: number;
  weightScale?: number;
}): { scoreDelta: number; pros: Reason[]; cons: Reason[] } {
  const { dd, team, lane, enemyTanks, enemySquishies, enemyAssassins, weightScale = 1 } = params;
  const pros: Reason[] = [];
  const cons: Reason[] = [];
  let scoreDelta = 0;

  const champAp = isAp(dd);
  const champAd = isAd(dd);
  const champTank = isFrontline(dd);

  if (team.needsAp && champAp) {
    scoreDelta += Math.round(18 * weightScale);
    if (lane === "bottom" && BOT_AP_META.has(dd.id)) {
      scoreDelta += Math.round(8 * weightScale);
      pros.push({ category: "comp", text: tk("Viable bot-lane mage when your team lacks AP") });
    } else {
      pros.push({ category: "comp", text: tk("Adds needed magic damage (AP) to your team") });
    }
  } else if (team.apCount >= 3 && champAp && !champAd) {
    scoreDelta -= Math.round(12 * weightScale);
    cons.push({ category: "comp", text: tk("Team already leans heavy AP (enemies can stack MR)") });
  }

  if (team.needsAd && champAd) {
    scoreDelta += Math.round(18 * weightScale);
    pros.push({ category: "comp", text: tk("Adds needed physical damage (AD) to your team") });
  } else if (team.adCount >= 3 && champAd && !champAp) {
    scoreDelta -= Math.round(12 * weightScale);
    cons.push({ category: "comp", text: tk("Team already leans heavy AD (enemies can stack Armor)") });
  }

  if (team.needsFrontline && champTank) {
    scoreDelta += Math.round(16 * weightScale);
    pros.push({ category: "comp", text: tk("Provides frontline and engage your team lacks") });
  } else if (team.needsFrontline && isSquishy(dd)) {
    scoreDelta -= Math.round(6 * weightScale);
    cons.push({ category: "comp", text: tk("Leaves the team without a dedicated frontline") });
  }

  if (enemyTanks >= 2 && (dd.tags.includes("Marksman") || dd.tags.includes("Fighter"))) {
    scoreDelta += Math.round(10 * weightScale);
    pros.push({ category: "comp", text: tk("Sustained damage matches well into enemy tanks") });
  }
  if (enemySquishies >= 3 && (dd.tags.includes("Assassin") || dd.tags.includes("Mage"))) {
    scoreDelta += Math.round(10 * weightScale);
    pros.push({ category: "comp", text: tk("High burst threat against squishy enemy comp") });
  }
  if (enemyAssassins >= 2 && (champTank || dd.tags.includes("Support"))) {
    scoreDelta += Math.round(9 * weightScale);
    pros.push({ category: "comp", text: tk("Strong peel and frontline against enemy divers") });
  }
  if (enemyTanks >= 2 && dd.tags.includes("Assassin") && !dd.tags.includes("Fighter")) {
    scoreDelta -= Math.round(10 * weightScale);
    cons.push({ category: "comp", text: tk("Assassins struggle to burst through multiple tanks") });
  }

  return { scoreDelta, pros, cons };
}

export function recommendChampions(params: {
  pickableIds: number[];
  takenIds: Set<number>;
  allyIds: number[];
  enemyIds: number[];
  mastery: MasteryEntry[];
  seasonDetails: MatchDetail[];
  myPuuid: string;
  myOpggPuuid?: string;
  myGameName?: string;
  myTagLine?: string;
  myChampionId?: number;
  ddById: Map<number, DDChampion>;
  lane?: Lane | null;
  modeFilter?: RecommendModeFilter;
  periodFocus?: PerformancePeriod;
  nowMs?: number;
  limit?: number;
  metaLimit?: number;
  /** This patch's data, when it could be loaded. */
  intel?: DraftIntel;
}): {
  team: TeamAnalysis;
  enemyTeam: TeamAnalysis;
  recommendations: ChampionRecommendation[];
  metaRecommendations: ChampionRecommendation[];
  enemyBreakdowns: VsEnemyBreakdown[];
  currentPick: CurrentPickPerformance | null;
  stats: {
    totalMatches: number;
    filteredMatches: number;
    last30Matches: number;
  };
} {
  const {
    pickableIds,
    takenIds,
    allyIds,
    enemyIds,
    mastery,
    seasonDetails,
    myPuuid,
    myOpggPuuid,
    myGameName,
    myTagLine,
    myChampionId = 0,
    ddById,
    lane = null,
    modeFilter = "all",
    periodFocus = "season",
    nowMs = Date.now(),
    limit = 6,
    metaLimit = 4,
    intel,
  } = params;

  const team = analyzeTeam(allyIds, ddById);
  const uniqueEnemyIds = [...new Set(enemyIds.filter((id) => id > 0))];
  const enemyTeam = analyzeTeam(uniqueEnemyIds, ddById);
  const enemySet = new Set(uniqueEnemyIds);
  const enemies = uniqueEnemyIds.map((id) => ddById.get(id)).filter((c): c is DDChampion => !!c);
  const enemyTanks = enemies.filter(isFrontline).length;
  const enemySquishies = enemies.filter(isSquishy).length;
  const enemyAssassins = enemies.filter((c) => c.tags.includes("Assassin") || c.tags.includes("Fighter")).length;

  const identity = { puuid: myPuuid, opggPuuid: myOpggPuuid, gameName: myGameName, tagLine: myTagLine };
  const cutoff30d = nowMs - MS_30D;

  const overallMap = new Map<number, DualAccum>();
  const vsTeamMap = new Map<number, DualAccum>();
  const pairMap = new Map<string, DualAccum>();
  const enemyOverallMap = new Map<number, DualAccum>();
  const pairChampsByEnemy = new Map<number, Set<number>>();
  /** Your record on a champion against an enemy champion in the same lane: "champ:enemy". */
  const laneVsMap = new Map<string, DualAccum>();
  /** Your match performance per champion, in the season and the last 30 days. */
  const perfMap = new Map<number, { season: PerfAccum; last30: PerfAccum }>();

  let totalMatches = 0;
  let filteredMatches = 0;
  let last30Matches = 0;

  for (const d of seasonDetails) {
    if (d.gameDuration < 300 || d.participants.length < 2) continue;
    const me = findMyParticipantInDetail(d, identity);
    if (!me || me.championId <= 0) continue;

    totalMatches += 1;
    if (!matchesModeFilter(d, modeFilter)) continue;

    filteredMatches += 1;
    const isLast30 = d.gameCreation >= cutoff30d;
    if (isLast30) last30Matches += 1;

    const win = !!me.stats.win;
    const k = me.stats.kills ?? 0;
    const dth = me.stats.deaths ?? 0;
    const a = me.stats.assists ?? 0;

    const ov = getOrCreateDual(overallMap, me.championId);
    addSample(ov.season, win, k, dth, a);
    if (isLast30) addSample(ov.last30, win, k, dth, a);

    const perf = matchPerformance(d, me.participantId);
    if (perf) {
      let pe = perfMap.get(me.championId);
      if (!pe) {
        pe = { season: emptyPerf(), last30: emptyPerf() };
        perfMap.set(me.championId, pe);
      }
      addPerf(pe.season, perf);
      if (isLast30) addPerf(pe.last30, perf);
    }

    const myPos = (me.stats.teamPosition ?? "").toUpperCase();
    if (enemySet.size > 0 && myPos && myPos !== "NONE" && myPos !== "INVALID") {
      const opp = d.participants.find((p) => p.teamId !== me.teamId && (p.stats.teamPosition ?? "").toUpperCase() === myPos);
      if (opp && enemySet.has(opp.championId)) {
        const lv = getOrCreatePairDual(laneVsMap, me.championId, opp.championId);
        addSample(lv.season, win, k, dth, a);
        if (isLast30) addSample(lv.last30, win, k, dth, a);
      }
    }

    if (enemySet.size > 0) {
      const facedSet = new Set<number>();
      for (const p of d.participants) {
        if (p.teamId !== me.teamId && enemySet.has(p.championId)) {
          facedSet.add(p.championId);
        }
      }
      if (facedSet.size > 0) {
        const vs = getOrCreateDual(vsTeamMap, me.championId);
        addSample(vs.season, win, k, dth, a);
        if (isLast30) addSample(vs.last30, win, k, dth, a);

        for (const eid of facedSet) {
          const eOv = getOrCreateDual(enemyOverallMap, eid);
          addSample(eOv.season, win, k, dth, a);
          if (isLast30) addSample(eOv.last30, win, k, dth, a);

          const pair = getOrCreatePairDual(pairMap, me.championId, eid);
          addSample(pair.season, win, k, dth, a);
          if (isLast30) addSample(pair.last30, win, k, dth, a);

          let champSet = pairChampsByEnemy.get(eid);
          if (!champSet) {
            champSet = new Set<number>();
            pairChampsByEnemy.set(eid, champSet);
          }
          champSet.add(me.championId);
        }
      }
    }
  }

  // Build per-enemy personal breakdown + top lane-aware counter picks from user history.
  const enemyBreakdowns: VsEnemyBreakdown[] = uniqueEnemyIds.map((eid) => {
    const dual = finalizeDual(enemyOverallMap.get(eid));
    const champSet = pairChampsByEnemy.get(eid);
    const lanePicks: EnemyCounterPick[] = [];
    const anyLanePicks: EnemyCounterPick[] = [];
    if (champSet) {
      for (const cid of champSet) {
        const pairDual = finalizeDual(pairMap.get(`${cid}:${eid}`));
        const primaryBucket = periodFocus === "30d" ? pairDual.last30 : pairDual.season;
        if (primaryBucket.games === 0) continue;
        const dd = ddById.get(cid);
        const item: EnemyCounterPick = {
          championId: cid,
          name: dd?.name ?? `#${cid}`,
          last30: pairDual.last30,
          season: pairDual.season,
        };
        anyLanePicks.push(item);
        if (!lane || (dd && championFitsLane(dd, lane))) {
          lanePicks.push(item);
        }
      }
      const sortPicks = (arr: EnemyCounterPick[]) =>
        arr.sort((a, b) => {
          const scorePick = (x: EnemyCounterPick) =>
            periodFocus === "30d" ? confidenceScore(x.last30) : confidenceScore(x.season);
          return scorePick(b) - scorePick(a) || b.season.wins - a.season.wins || b.season.games - a.season.games;
        });
      sortPicks(lanePicks);
      sortPicks(anyLanePicks);
    }
    const chosenPicks = lanePicks.length > 0 ? lanePicks : anyLanePicks;
    const activePickBucket = (x: EnemyCounterPick) => (periodFocus === "30d" ? x.last30 : x.season);
    const winningPicks = chosenPicks.filter((x) => activePickBucket(x).wins > 0);
    return {
      enemyId: eid,
      name: ddById.get(eid)?.name ?? `#${eid}`,
      last30: dual.last30,
      season: dual.season,
      bestPicks: (winningPicks.length > 0 ? winningPicks : chosenPicks).slice(0, 3),
    };
  });

  // Build current hovered/locked champion performance against the enemy team.
  let currentPick: CurrentPickPerformance | null = null;
  if (myChampionId > 0) {
    const ov = finalizeDual(overallMap.get(myChampionId));
    const vs = finalizeDual(vsTeamMap.get(myChampionId));
    const perEnemy = uniqueEnemyIds.map((eid) => {
      const pair = finalizeDual(pairMap.get(`${myChampionId}:${eid}`));
      return {
        enemyId: eid,
        name: ddById.get(eid)?.name ?? `#${eid}`,
        last30: pair.last30,
        season: pair.season,
      };
    });
    currentPick = {
      championId: myChampionId,
      name: ddById.get(myChampionId)?.name ?? `#${myChampionId}`,
      overall: ov,
      vsTeam: vs,
      perEnemy,
    };
  }

  const masteryById = new Map(mastery.map((m) => [m.championId, m]));
  const laneMeta = intel?.laneMeta;
  /** In this lane: the patch's tier list when there is one (it knows flex picks), else the static pools. */
  const fitsLane = (dd: DDChampion) => {
    if (!lane) return true;
    const entry = laneMeta?.get(Number(dd.key));
    if (entry) return !entry.isRip && entry.roleRate >= 0.08;
    return championFitsLane(dd, lane);
  };
  const eligible = (id: number) => {
    if (takenIds.has(id) || !pickableIds.includes(id)) return false;
    const dd = ddById.get(id);
    return !!dd && fitsLane(dd);
  };

  // The player's own pool: champions played in this mode or with real mastery. Only if there are
  // none in this lane, any pickable lane champion stands in.
  const candidateSet = new Set<number>();
  for (const id of overallMap.keys()) if (eligible(id)) candidateSet.add(id);
  for (const m of mastery.slice(0, 40)) if (m.championPoints >= 20_000 && eligible(m.championId)) candidateSet.add(m.championId);
  if (candidateSet.size === 0) {
    for (const id of pickableIds) {
      if (eligible(id)) candidateSet.add(id);
      if (candidateSet.size >= 30) break;
    }
  }

  const evaluate = (id: number, dd: DDChampion, isMeta: boolean): ChampionRecommendation => {
    const m = masteryById.get(id);
    const ovDual = finalizeDual(overallMap.get(id));
    const vsDual = finalizeDual(vsTeamMap.get(id));
    const vsEnemyDetails: VsEnemyChampStat[] = uniqueEnemyIds
      .map((eid) => {
        const pair = finalizeDual(pairMap.get(`${id}:${eid}`));
        return { enemyId: eid, last30: pair.last30, season: pair.season };
      })
      .filter((x) => x.season.games > 0 || x.last30.games > 0);
    const activeOv = periodFocus === "30d" ? ovDual.last30 : ovDual.season;
    const activeVs = periodFocus === "30d" ? vsDual.last30 : vsDual.season;
    const pros: Reason[] = [];
    const cons: Reason[] = [];
    /** Reasons with how much each moved the score, for the one-line reason. */
    const weighed: { reason: Reason; weight: number }[] = [];

    // 1. Your strength on it: win rate pulled toward 50% until there are enough games, KDA, mastery.
    const g = activeOv.games;
    const masteryPts = m?.championPoints ?? 0;
    const masteryScore = Math.min(100, 20 + Math.log10(1 + masteryPts / 1000) * 35);
    let personal: number;
    if (g > 0) {
      const smoothed = (activeOv.wins + 2.5) / (g + 5);
      const wrScore = clamp(50 + (smoothed - 0.5) * 300);
      const kdaScore = clamp(((activeOv.kda - 1.5) / 3) * 100);
      const conf = g / (g + 5);
      const played = 50 * (1 - conf) + conf * (0.75 * wrScore + 0.25 * kdaScore);
      personal = 0.8 * played + 0.2 * masteryScore;
      if (g >= 3 && activeOv.winRate >= 55) {
        const r: Reason = {
          category: "form",
          text: periodFocus === "30d" ? tk("Strong 30-day form ({wr}% over {games} games)") : tk("Strong season form ({wr}% over {games} games)"),
          vars: { wr: activeOv.winRate, games: g },
        };
        pros.push(r);
        weighed.push({ reason: r, weight: (personal - 50) * WEIGHTS.personal });
      } else if (g >= 3 && activeOv.winRate < 45) {
        cons.push({
          category: "form",
          text: periodFocus === "30d" ? tk("Below 45% winrate in the last 30 days ({games} games)") : tk("Below 45% winrate this season ({games} games)"),
          vars: { games: g },
        });
      }
    } else {
      // Never played here: comfort comes from mastery alone, and stays under a proven pick.
      personal = 0.6 * masteryScore;
    }
    if (masteryPts >= 20_000) {
      const r: Reason = { category: "mastery", text: tk("High comfort pick (Mastery {level})"), vars: { level: m?.championLevel ?? 0 } };
      pros.push(r);
      weighed.push({ reason: r, weight: (masteryScore - 50) * WEIGHTS.personal * 0.4 });
    }

    // 2. How you play it: your match performance against the other nine (MVP = best of the ten).
    const perf = perfMap.get(id);
    const perfGames = perf ? (periodFocus === "30d" ? perf.last30 : perf.season) : undefined;
    let performance: number | null = null;
    if (perfGames && perfGames.games > 0) {
      const avg = perfGames.sum / perfGames.games;
      performance = (avg * perfGames.games + 50 * 3) / (perfGames.games + 3);
      if (perfGames.mvps >= 2 || (perfGames.games >= 3 && avg >= 65)) {
        const r: Reason =
          perfGames.mvps >= 2
            ? { category: "form", text: tk("MVP in {mvps} of {games} games"), vars: { mvps: perfGames.mvps, games: perfGames.games } }
            : { category: "form", text: tk("Plays above the lobby on it (performance {score})"), vars: { score: Math.round(avg) } };
        pros.push(r);
        weighed.push({ reason: r, weight: (performance - 50) * WEIGHTS.performance });
      }
    }

    // 3. Against these enemies: the lane opponent counts most. Your own record (in lane, then any
    // game against them) and this patch's head-to-head numbers.
    const contributions: { value: number; weight: number }[] = [];
    let laneOpponent: LaneOpponentInfo | undefined;
    for (const eid of uniqueEnemyIds) {
      const eLane = intel?.enemyLanes.get(eid) ?? null;
      const w = !lane || !eLane ? 0.5 : eLane === lane ? 1 : 0.3;
      const enemyName = ddById.get(eid)?.name ?? `#${eid}`;
      const laneDual = finalizeDual(laneVsMap.get(`${id}:${eid}`));
      const laneRec = periodFocus === "30d" ? laneDual.last30 : laneDual.season;
      if (laneRec.games > 0) {
        const sm = (laneRec.wins + 1.5) / (laneRec.games + 3);
        const value = clamp(50 + (sm - 0.5) * 300);
        const weight = w * (laneRec.games / (laneRec.games + 3)) * 1.2;
        contributions.push({ value, weight });
        if (laneRec.winRate >= 55 || laneRec.winRate <= 40) {
          const r: Reason = {
            category: "vs",
            text: tk("{wins}W {losses}L against {enemy} in lane"),
            vars: { wins: laneRec.wins, losses: laneRec.losses, enemy: enemyName },
          };
          (laneRec.winRate >= 55 ? pros : cons).push(r);
          if (laneRec.winRate >= 55) weighed.push({ reason: r, weight: (value - 50) * weight * WEIGHTS.matchup });
        }
      }
      const pairDual = finalizeDual(pairMap.get(`${id}:${eid}`));
      const pairRec = periodFocus === "30d" ? pairDual.last30 : pairDual.season;
      if (pairRec.games > laneRec.games) {
        const sm = (pairRec.wins + 2) / (pairRec.games + 4);
        contributions.push({ value: clamp(50 + (sm - 0.5) * 250), weight: w * 0.5 * (pairRec.games / (pairRec.games + 4)) });
      }
      const counters = intel?.counters.get(eid);
      const beats = counters?.beatenBy.find((x) => x.championId === id);
      const beaten = counters?.beats.find((x) => x.championId === id);
      if (beats) {
        const value = clamp(50 + (beats.winRate - 0.5) * 400);
        contributions.push({ value, weight: w });
        const r: Reason = { category: "vs", text: tk("Counters {enemy} ({wr}% this patch)"), vars: { enemy: enemyName, wr: Math.round(beats.winRate * 100) } };
        pros.push(r);
        weighed.push({ reason: r, weight: (value - 50) * w * WEIGHTS.matchup });
      } else if (beaten) {
        contributions.push({ value: clamp(50 - (beaten.winRate - 0.5) * 400), weight: w });
        cons.push({ category: "vs", text: tk("{enemy} counters it ({wr}% this patch)"), vars: { enemy: enemyName, wr: Math.round(beaten.winRate * 100) } });
      }
      if (eLane && eLane === lane) {
        laneOpponent = {
          enemyId: eid,
          record: laneRec.games > 0 ? laneRec : undefined,
          patchWinRate: beats ? beats.winRate : beaten ? 1 - beaten.winRate : undefined,
        };
      }
    }
    const totalW = contributions.reduce((s, c) => s + c.weight, 0);
    const matchup = totalW >= 0.15 ? (contributions.reduce((s, c) => s + c.value * c.weight, 0) + 50 * 0.5) / (totalW + 0.5) : null;
    if (activeVs.games > 0 && activeVs.winRate >= 55 && !pros.some((p) => p.category === "vs")) {
      pros.push({
        category: "vs",
        text: periodFocus === "30d" ? tk("Won {wins}/{games} ({wr}%) vs enemy picks in the last 30 days") : tk("Won {wins}/{games} ({wr}%) vs enemy picks this season"),
        vars: { wins: activeVs.wins, games: activeVs.games, wr: activeVs.winRate },
      });
    }

    // 4. With your team: damage mix, frontline, the enemy comp, and this patch's lane-pair synergies.
    const compEval = evaluateCompAndCounters({ dd, team, lane, enemyTanks, enemySquishies, enemyAssassins, weightScale: 1 });
    let teamScore = clamp(50 + compEval.scoreDelta * 1.2);
    for (const pr of compEval.pros) {
      pros.push(pr);
      weighed.push({ reason: pr, weight: 10 * WEIGHTS.team });
    }
    cons.push(...compEval.cons);
    for (const [allyId, list] of intel?.synergies ?? []) {
      const syn = list.find((s) => s.championId === id);
      if (!syn) continue;
      const bonus = Math.max(-10, Math.min(15, (syn.winRate - 0.5) * 250));
      teamScore = clamp(teamScore + bonus);
      if (bonus > 0) {
        const r: Reason = { category: "comp", text: tk("Pairs well with {ally} ({wr}% together)"), vars: { ally: ddById.get(allyId)?.name ?? `#${allyId}`, wr: Math.round(syn.winRate * 100) } };
        pros.push(r);
        weighed.push({ reason: r, weight: bonus * WEIGHTS.team });
      }
    }

    // 5. This patch: the champion's tier in this lane.
    let meta: number | null = null;
    const metaEntry = laneMeta?.get(id);
    if (laneMeta && lane) {
      if (!metaEntry) meta = 30;
      else if (metaEntry.isRip) meta = 10;
      else {
        meta = clamp((TIER_SCORE[metaEntry.tier] ?? 35) + (metaEntry.winRate - 0.5) * 200);
        if (metaEntry.tier <= 2) {
          const r: Reason = { category: "meta", text: tk("Tier {tier} in this lane this patch ({wr}%)"), vars: { tier: metaEntry.tier, wr: Math.round(metaEntry.winRate * 100) } };
          pros.push(r);
          weighed.push({ reason: r, weight: (meta - 50) * WEIGHTS.meta });
        }
      }
    }

    const parts: ScoreParts = { personal, performance, matchup, team: teamScore, meta };
    const fit = combineParts(parts);
    weighed.sort((a, b) => b.weight - a.weight);
    if (pros.length === 0 && isMeta) pros.push({ category: "meta", text: tk("Strong meta pick for this lane") });

    const highlights: RecommendationHighlight[] = [];
    if (pros.some((p) => p.category === "vs")) highlights.push("vs");
    if (activeOv.games >= 2 && activeOv.winRate >= 55) highlights.push("wr");
    if (activeOv.games >= 2 && activeOv.kda >= 3.2) highlights.push("kda");
    if (pros.some((p) => p.category === "comp")) highlights.push("comp");

    return {
      championId: id,
      name: dd.name,
      score: fit,
      fit,
      parts,
      isMeta,
      reason: weighed[0]?.reason ?? pros[0] ?? null,
      performance: perfGames && perfGames.games > 0 ? { games: perfGames.games, avg: Math.round(perfGames.sum / perfGames.games), mvps: perfGames.mvps } : null,
      killParticipation: perfGames && perfGames.kpGames > 0 ? Math.round((perfGames.kpSum / perfGames.kpGames) * 100) : null,
      laneOpponent,
      metaTier: metaEntry && !metaEntry.isRip ? metaEntry.tier : undefined,
      masteryLevel: m?.championLevel ?? 0,
      masteryPoints: masteryPts,
      seasonGames: activeOv.games,
      seasonWins: activeOv.wins,
      vsEnemyGames: activeVs.games,
      vsEnemyWins: activeVs.wins,
      overall: ovDual,
      vsEnemy: vsDual,
      vsEnemyDetails,
      highlights,
      pros: pros.slice(0, 6),
      cons: cons.slice(0, 4),
    };
  };

  const recs: ChampionRecommendation[] = [];
  for (const id of candidateSet) {
    const dd = ddById.get(id);
    if (dd) recs.push(evaluate(id, dd, false));
  }
  const byFit = (a: ChampionRecommendation, b: ChampionRecommendation) =>
    b.fit - a.fit || b.vsEnemyWins - a.vsEnemyWins || b.masteryPoints - a.masteryPoints;
  recs.sort(byFit);
  const topRecs = recs.slice(0, limit);
  const shownIds = new Set(topRecs.map((r) => r.championId));

  // Picks outside your pool: this patch's strong champions for the lane, the ones that counter the
  // enemy picks and the ones that pair with your allies. Without patch data, the static meta list.
  const outsideIds: number[] = [];
  const addOutside = (id: number) => {
    if (!shownIds.has(id) && !candidateSet.has(id) && !outsideIds.includes(id) && eligible(id)) outsideIds.push(id);
  };
  if (laneMeta && lane) {
    [...laneMeta.values()]
      .filter((e) => !e.isRip && e.tier <= 3)
      .sort((a, b) => a.tier - b.tier || a.rank - b.rank)
      .forEach((e) => addOutside(e.championId));
  }
  for (const c of intel?.counters.values() ?? []) for (const b of c.beatenBy) addOutside(b.championId);
  for (const list of intel?.synergies.values() ?? []) for (const s of list) addOutside(s.championId);
  if (!laneMeta) {
    const ddByKey = new Map<string, DDChampion>();
    for (const dd of ddById.values()) ddByKey.set(dd.id, dd);
    for (const key of getMetaChampionsForLane(lane)) {
      const dd = ddByKey.get(key);
      if (dd) addOutside(Number(dd.key));
    }
    if (lane) for (const id of pickableIds) addOutside(id);
  }
  const metaCandidates: ChampionRecommendation[] = [];
  for (const id of outsideIds) {
    const dd = ddById.get(id);
    if (dd) metaCandidates.push(evaluate(id, dd, true));
  }
  metaCandidates.sort(byFit);

  return {
    team,
    enemyTeam,
    recommendations: topRecs,
    metaRecommendations: metaCandidates.slice(0, metaLimit),
    enemyBreakdowns,
    currentPick,
    stats: {
      totalMatches,
      filteredMatches,
      last30Matches,
    },
  };
}

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** How much each part counts toward the fit score (parts without data are left out). */
export const WEIGHTS: Record<keyof ScoreParts, number> = {
  personal: 0.32,
  performance: 0.13,
  matchup: 0.25,
  team: 0.15,
  meta: 0.15,
};

const TIER_SCORE: Record<number, number> = { 1: 95, 2: 80, 3: 65, 4: 50, 5: 35 };

/** The fit score (0..100): the parts that have data, weighted. */
export function combineParts(parts: ScoreParts): number {
  let sum = 0;
  let weight = 0;
  for (const key of Object.keys(WEIGHTS) as (keyof ScoreParts)[]) {
    const v = parts[key];
    if (v === null) continue;
    sum += v * WEIGHTS[key];
    weight += WEIGHTS[key];
  }
  return weight > 0 ? Math.round(sum / weight) : 0;
}

/**
 * How the player did in one match against everyone in it (0..100), from KDA, kill participation,
 * damage share, gold share and vision per minute, each ranked among the participants. The best of
 * the lobby is the match's MVP.
 */
export function matchPerformance(
  d: MatchDetail,
  meId: number,
): { score: number; mvp: boolean; kp: number | null } | null {
  // Some sources fill in only the player's own numbers and leave everyone else at zero: the player
  // would top every match. A match counts only with a full lobby that has real numbers.
  const ps = d.participants;
  const filled = ps.filter((p) => (p.stats.totalDamageDealtToChampions ?? 0) > 0 && (p.stats.goldEarned ?? 0) > 0).length;
  if (ps.length < 6 || filled < ps.length * 0.8) return null;
  const mins = Math.max(1, d.gameDuration / 60);
  const teams = new Map<number, { kills: number; dmg: number; gold: number }>();
  for (const p of ps) {
    const tm = teams.get(p.teamId) ?? { kills: 0, dmg: 0, gold: 0 };
    tm.kills += p.stats.kills ?? 0;
    tm.dmg += p.stats.totalDamageDealtToChampions ?? 0;
    tm.gold += p.stats.goldEarned ?? 0;
    teams.set(p.teamId, tm);
  }
  const metrics = ps.map((p) => {
    const s = p.stats;
    const tm = teams.get(p.teamId)!;
    return [
      ((s.kills ?? 0) + (s.assists ?? 0)) / Math.max(1, s.deaths ?? 0),
      ((s.kills ?? 0) + (s.assists ?? 0)) / Math.max(1, tm.kills),
      (s.totalDamageDealtToChampions ?? 0) / Math.max(1, tm.dmg),
      (s.goldEarned ?? 0) / Math.max(1, tm.gold),
      (s.visionScore ?? 0) / mins,
    ];
  });
  const metricWeights = [0.3, 0.25, 0.25, 0.1, 0.1];
  /** Share of the others below this value (ties count half). */
  const pct = (values: number[], i: number) => {
    let below = 0;
    for (let j = 0; j < values.length; j++) {
      if (j === i) continue;
      if (values[j]! < values[i]!) below += 1;
      else if (values[j] === values[i]) below += 0.5;
    }
    return below / (values.length - 1);
  };
  const composite = ps.map((_, i) => metricWeights.reduce((s, w, k) => s + w * pct(metrics.map((m) => m[k]!), i), 0));
  const meIdx = ps.findIndex((p) => p.participantId === meId);
  if (meIdx < 0) return null;
  const mine = composite[meIdx]!;
  const tm = teams.get(ps[meIdx]!.teamId)!;
  const kp = tm.kills > 0 ? metrics[meIdx]![1]! : null;
  return {
    score: Math.round(pct(composite, meIdx) * 100),
    mvp: composite.every((c, i) => i === meIdx || c < mine),
    kp: kp !== null ? Math.min(1, kp) : null,
  };
}
