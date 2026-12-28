// The end-of-game screen's data. The client's end-of-game block (/lol-end-of-game/v1/eog-stats-block)
// names its stats in capitals; they are read into match history's names here, so the scoreboard
// and the advanced details work on one shape (and the dev app can show a finished match as a
// sample). The stat groups, their order and what ARAM hides are the client's own.
import { modeHasRunes } from "./champSelectLogic";
import { tk } from "@/i18n";
import type { XpBlock } from "@/lib/progression";

/** End-of-game stat names → match history's, as the client maps them. */
const EOG_STATS: Record<string, string> = {
  CHAMPIONS_KILLED: "kills",
  NUM_DEATHS: "deaths",
  ASSISTS: "assists",
  LARGEST_KILLING_SPREE: "largestKillingSpree",
  LARGEST_MULTI_KILL: "largestMultiKill",
  TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: "totalDamageDealtToChampions",
  PHYSICAL_DAMAGE_DEALT_TO_CHAMPIONS: "physicalDamageDealtToChampions",
  MAGIC_DAMAGE_DEALT_TO_CHAMPIONS: "magicDamageDealtToChampions",
  TRUE_DAMAGE_DEALT_TO_CHAMPIONS: "trueDamageDealtToChampions",
  TOTAL_DAMAGE_DEALT: "totalDamageDealt",
  PHYSICAL_DAMAGE_DEALT_PLAYER: "physicalDamageDealt",
  MAGIC_DAMAGE_DEALT_PLAYER: "magicDamageDealt",
  TRUE_DAMAGE_DEALT_PLAYER: "trueDamageDealt",
  LARGEST_CRITICAL_STRIKE: "largestCriticalStrike",
  TOTAL_HEAL: "totalHeal",
  TOTAL_HEAL_ON_TEAMMATES: "totalHealsOnTeammates",
  TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES: "totalDamageShieldedOnTeammates",
  TOTAL_DAMAGE_TAKEN: "totalDamageTaken",
  PHYSICAL_DAMAGE_TAKEN: "physicalDamageTaken",
  MAGIC_DAMAGE_TAKEN: "magicalDamageTaken",
  TRUE_DAMAGE_TAKEN: "trueDamageTaken",
  TOTAL_DAMAGE_SELF_MITIGATED: "damageSelfMitigated",
  TOTAL_DAMAGE_DEALT_TO_OBJECTIVES: "damageDealtToObjectives",
  TOTAL_DAMAGE_DEALT_TO_TURRETS: "damageDealtToTurrets",
  VISION_SCORE: "visionScore",
  TIME_CCING_OTHERS: "timeCCingOthers",
  WARD_PLACED: "wardsPlaced",
  WARD_KILLED: "wardsKilled",
  VISION_WARDS_BOUGHT_IN_GAME: "visionWardsBoughtInGame",
  GOLD_EARNED: "goldEarned",
  GOLD_SPENT: "goldSpent",
  MINIONS_KILLED: "totalMinionsKilled",
  NEUTRAL_MINIONS_KILLED: "neutralMinionsKilled",
  NEUTRAL_MINIONS_KILLED_YOUR_JUNGLE: "neutralMinionsKilledTeamJungle",
  NEUTRAL_MINIONS_KILLED_ENEMY_JUNGLE: "neutralMinionsKilledEnemyJungle",
  TURRETS_KILLED: "turretKills",
  BARRACKS_KILLED: "inhibitorKills",
  PERK0: "perk0",
  PERK1: "perk1",
  PERK2: "perk2",
  PERK3: "perk3",
  PERK4: "perk4",
  PERK5: "perk5",
  ...Object.fromEntries([0, 1, 2, 3, 4, 5].flatMap((n) => [1, 2, 3].map((v) => [`PERK${n}_VAR${v}`, `perk${n}Var${v}`]))),
  PERK_PRIMARY_STYLE: "perkPrimaryStyle",
  PERK_SUB_STYLE: "perkSubStyle",
  ROLE_BOUND_ITEM: "roleBoundItem",
  PLAYER_SUBTEAM: "playerSubteamId",
  PLAYER_SUBTEAM_PLACEMENT: "subteamPlacement",
};

export type Stats = Record<string, number>;

export interface PostPlayer {
  puuid: string;
  summonerId: number;
  name: string;
  tag: string;
  bot: boolean;
  local: boolean;
  /** Left the game or was away from it. */
  leaver: boolean;
  championId: number;
  level: number;
  /** Their skin's splash (a client path), when known. */
  splash?: string;
  spells: [number, number];
  items: number[];
  augments: number[];
  stats: Stats;
}

export interface PostTeam {
  key: string;
  mine: boolean;
  won: boolean;
  /** Arena: the team's finishing place. */
  place?: number;
  /** Arena: which of the mode's teams this is (1-based). */
  subteam?: number;
  players: PostPlayer[];
}

export type PostResult = "victory" | "defeat" | "remake" | "remake-loss" | "remake-leaver" | "place";

export interface PostGame {
  gameId: number;
  seconds: number;
  endedAt: number;
  gameMode: string;
  gameType: string;
  ranked: boolean;
  queueType: string;
  result: PostResult;
  place?: number;
  teams: PostTeam[];
  /** The local player's wins and losses in this queue, as the client counts them. */
  record: { wins: number; losses: number } | null;
  /** A loss that costs no LP. */
  lossPrevented?: boolean;
}

interface EogPlayer {
  puuid: string;
  summonerId: number;
  riotIdGameName?: string;
  riotIdTagLine?: string;
  summonerName?: string;
  championName?: string;
  botPlayer?: boolean;
  isLocalPlayer?: boolean;
  leaver?: boolean;
  wasAfk?: boolean;
  championId: number;
  level?: number;
  skinSplashPath?: string;
  spell1Id?: number;
  spell2Id?: number;
  items?: number[];
  wins?: number;
  losses?: number;
  stats?: Record<string, unknown>;
}

export interface EogBlock extends XpBlock {
  /** The result doesn't count (a loss the servers took back). */
  invalid?: boolean;
  gameId: number;
  gameLength: number;
  endOfGameTimestamp?: number;
  gameMode: string;
  gameType?: string;
  /** The map skin the game was played with, among others. */
  gameMutators?: string[];
  ranked?: boolean;
  queueType?: string;
  gameEndedInEarlySurrender?: boolean;
  teamEarlySurrendered?: boolean;
  causedEarlySurrender?: boolean;
  earlySurrenderAccomplice?: boolean;
  localPlayer?: EogPlayer;
  teams: { teamId: number; isPlayerTeam: boolean; isWinningTeam: boolean; players: EogPlayer[] }[];
}

/** Modes without rune pages: their rows show no keystone (augments where there are any). */
export const showsRunes = (mode: string) => modeHasRunes(undefined, mode);

const readStats = (raw: Record<string, unknown> | undefined): Stats => {
  const out: Stats = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const key = EOG_STATS[k];
    if (key && typeof v === "number") out[key] = v;
  }
  return out;
};

const augmentsOf = (at: (n: number) => unknown) => [1, 2, 3, 4, 5, 6].map(at).filter((x): x is number => typeof x === "number" && x > 0);

/** Arena's blocks have two sides; the scoreboard lists its teams, best place first. */
export function arenaTeams(players: PostPlayer[]): PostTeam[] {
  const by = new Map<number, PostPlayer[]>();
  for (const p of players) {
    const id = p.stats.playerSubteamId ?? 0;
    by.set(id, [...(by.get(id) ?? []), p]);
  }
  return [...by.entries()]
    .map(([id, list]) => {
      const place = list[0]?.stats.subteamPlacement ?? 0;
      return { key: `s${id}`, subteam: id, place, mine: list.some((p) => p.local), won: place === 1, players: list };
    })
    .sort((a, b) => a.place - b.place);
}

const isArena = (mode: string, players: PostPlayer[]) => mode === "CHERRY" && players.some((p) => (p.stats.playerSubteamId ?? 0) > 0);

export function fromEogBlock(b: EogBlock): PostGame {
  const me = b.localPlayer;
  const player = (p: EogPlayer): PostPlayer => ({
    puuid: p.puuid,
    summonerId: p.summonerId,
    name: p.riotIdGameName || p.summonerName || p.championName || "",
    tag: p.riotIdTagLine ?? "",
    bot: !!p.botPlayer,
    local: !!p.isLocalPlayer || (!!me?.puuid && p.puuid === me.puuid),
    leaver: !!p.leaver || !!p.wasAfk,
    championId: p.championId,
    // The block's `level` is the summoner's; the champion's is a stat.
    level: typeof p.stats?.LEVEL === "number" ? p.stats.LEVEL : 0,
    splash: p.skinSplashPath || undefined,
    spells: [p.spell1Id ?? 0, p.spell2Id ?? 0],
    items: Array.from({ length: 7 }, (_, i) => p.items?.[i] ?? 0),
    augments: augmentsOf((n) => p.stats?.[`PLAYER_AUGMENT_${n}`]),
    stats: readStats(p.stats),
  });
  let teams: PostTeam[] = b.teams.map((x) => ({ key: String(x.teamId), mine: x.isPlayerTeam, won: x.isWinningTeam, players: x.players.map(player) }));
  const all = teams.flatMap((x) => x.players);
  const arena = isArena(b.gameMode, all);
  if (arena) teams = arenaTeams(all);
  const mine = teams.find((x) => x.mine);
  const result: PostResult = b.gameEndedInEarlySurrender
    ? b.teamEarlySurrendered && b.causedEarlySurrender
      ? "remake-leaver"
      : b.teamEarlySurrendered && b.earlySurrenderAccomplice
        ? "remake-loss"
        : "remake"
    : arena
      ? "place"
      : mine?.won
        ? "victory"
        : "defeat";
  const wins = me?.wins ?? 0;
  const losses = me?.losses ?? 0;
  return {
    gameId: b.gameId,
    seconds: b.gameLength,
    endedAt: b.endOfGameTimestamp || Date.now(),
    gameMode: b.gameMode,
    gameType: b.gameType ?? "MATCHED_GAME",
    ranked: !!b.ranked,
    queueType: b.queueType ?? "",
    result,
    place: mine?.place,
    teams,
    // The client shows the record even at 0 - 0.
    record: me ? { wins, losses } : null,
    lossPrevented: !!b.invalid && !mine?.won,
  };
}

/** A finished match from match history, in the same shape (the dev app's sample). */
export interface HistoryGame {
  gameId: number;
  gameDuration: number;
  gameCreation: number;
  gameMode: string;
  gameType?: string;
  participants: { participantId: number; teamId: number; championId: number; spell1Id?: number; spell2Id?: number; stats: unknown }[];
  participantIdentities: { participantId: number; player: { gameName: string; tagLine: string; puuid: string; summonerId?: number } }[];
}

export function fromHistory(g: HistoryGame, puuid: string): PostGame {
  const who = new Map(g.participantIdentities.map((i) => [i.participantId, i.player]));
  const win = new Map<number, boolean>();
  const players = g.participants.map((p) => {
    const raw = p.stats as Record<string, unknown>;
    const id = who.get(p.participantId);
    const stats: Stats = {};
    for (const key of Object.values(EOG_STATS)) if (typeof raw[key] === "number") stats[key] = raw[key] as number;
    if (raw.win === true) win.set(p.teamId, true);
    const player: PostPlayer = {
      puuid: id?.puuid ?? "",
      summonerId: id?.summonerId ?? 0,
      name: id?.gameName ?? "",
      tag: id?.tagLine ?? "",
      bot: false,
      local: !!id && id.puuid === puuid,
      leaver: false,
      championId: p.championId,
      level: Number(raw.champLevel ?? 0),
      spells: [p.spell1Id ?? 0, p.spell2Id ?? 0],
      items: Array.from({ length: 7 }, (_, i) => Number(raw[`item${i}`] ?? 0)),
      augments: augmentsOf((n) => raw[`playerAugment${n}`]),
      stats,
    };
    return { teamId: p.teamId, player };
  });
  const all = players.map((p) => p.player);
  const arena = isArena(g.gameMode, all);
  const teams = arena
    ? arenaTeams(all)
    : [...new Set(players.map((p) => p.teamId))].map((id) => {
        const list = players.filter((p) => p.teamId === id).map((p) => p.player);
        return { key: String(id), mine: list.some((p) => p.local), won: !!win.get(id), players: list };
      });
  const mine = teams.find((x) => x.mine) as PostTeam | undefined;
  return {
    gameId: g.gameId,
    seconds: g.gameDuration,
    endedAt: g.gameCreation + g.gameDuration * 1000,
    gameMode: g.gameMode,
    gameType: g.gameType ?? "MATCHED_GAME",
    ranked: false,
    queueType: "",
    result: arena ? "place" : mine?.won ? "victory" : "defeat",
    place: mine?.place,
    teams,
    record: null,
  };
}

// ---------------------------------------------------------------------------
// Scoreboard columns

/** The stats the scoreboard's two switchable columns go through. */
export type ColumnStat = "totalDamageDealtToChampions" | "totalDamageTaken" | "timeCCingOthers" | "goldEarned" | "cs" | "visionScore";

export const statOf = (p: PostPlayer, stat: ColumnStat) =>
  stat === "cs" ? (p.stats.totalMinionsKilled ?? 0) + (p.stats.neutralMinionsKilled ?? 0) : (p.stats[stat] ?? 0);

export const playersOf = (g: PostGame) => g.teams.flatMap((x) => x.players);
export const bestOf = (g: PostGame, stat: ColumnStat) => Math.max(0, ...playersOf(g).map((p) => statOf(p, stat)));

/** The client offers crowd control and vision only when someone has any. */
export function columnOptions(g: PostGame): [ColumnStat[], ColumnStat[]] {
  const first: ColumnStat[] = ["totalDamageDealtToChampions", "totalDamageTaken"];
  const second: ColumnStat[] = ["goldEarned", "cs"];
  if (bestOf(g, "timeCCingOthers") > 0) first.push("timeCCingOthers");
  if (bestOf(g, "visionScore") > 0) second.push("visionScore");
  return [first, second];
}

export const kdaRatio = (s: Stats) => ((s.kills ?? 0) + (s.assists ?? 0)) / (s.deaths || 1);

// ---------------------------------------------------------------------------
// Advanced details

export interface StatRow {
  key: string;
  label: string;
  /** Not shown on the Howling Abyss. */
  riftOnly?: boolean;
}
export interface StatGroup {
  label: string;
  rows: StatRow[];
}

export const STAT_GROUPS: StatGroup[] = [
  {
    label: tk("Combat"),
    rows: [
      { key: "kda", label: "KDA" },
      { key: "largestKillingSpree", label: tk("Largest Killing Spree") },
      { key: "largestMultiKill", label: tk("Largest Multi Kill") },
      { key: "timeCCingOthers", label: tk("Crowd Control Score") },
    ],
  },
  {
    label: tk("Damage Dealt"),
    rows: [
      { key: "totalDamageDealtToChampions", label: tk("Total Damage to Champions") },
      { key: "physicalDamageDealtToChampions", label: tk("Physical Damage to Champions") },
      { key: "magicDamageDealtToChampions", label: tk("Magic Damage to Champions") },
      { key: "trueDamageDealtToChampions", label: tk("True Damage to Champions") },
      { key: "totalDamageDealt", label: tk("Total Damage Dealt") },
      { key: "physicalDamageDealt", label: tk("Physical Damage Dealt") },
      { key: "magicDamageDealt", label: tk("Magic Damage Dealt") },
      { key: "trueDamageDealt", label: tk("True Damage Dealt") },
      { key: "largestCriticalStrike", label: tk("Largest Critical Strike") },
      { key: "damageDealtToTurrets", label: tk("Total Damage To Turrets") },
      { key: "damageDealtToObjectives", label: tk("Total Damage To Objectives") },
    ],
  },
  {
    label: tk("Damage Taken and Healed"),
    rows: [
      { key: "totalHeal", label: tk("Damage Healed") },
      { key: "totalHealsOnTeammates", label: tk("Ally Healing") },
      { key: "totalDamageShieldedOnTeammates", label: tk("Ally Shielding") },
      { key: "totalDamageTaken", label: tk("Damage Taken") },
      { key: "physicalDamageTaken", label: tk("Physical Damage Taken") },
      { key: "magicalDamageTaken", label: tk("Magic Damage Taken") },
      { key: "trueDamageTaken", label: tk("True Damage Taken") },
      { key: "damageSelfMitigated", label: tk("Self Mitigated Damage") },
    ],
  },
  {
    label: tk("Vision"),
    rows: [
      { key: "visionScore", label: tk("Vision Score") },
      { key: "wardsPlaced", label: tk("Wards Placed") },
      { key: "wardsKilled", label: tk("Wards Destroyed") },
      { key: "visionWardsBoughtInGame", label: tk("Control Wards Purchased") },
    ],
  },
  {
    label: tk("Income"),
    rows: [
      { key: "goldEarned", label: tk("Gold Earned") },
      { key: "goldSpent", label: tk("Gold Spent") },
      { key: "totalMinionsKilled", label: tk("Minions Killed") },
      { key: "neutralMinionsKilled", label: tk("Neutral Minions Killed"), riftOnly: true },
      { key: "neutralMinionsKilledTeamJungle", label: tk("Neutral Minions Killed in Team Jungle"), riftOnly: true },
      { key: "neutralMinionsKilledEnemyJungle", label: tk("Neutral Minions Killed in Enemy Jungle"), riftOnly: true },
    ],
  },
  {
    label: tk("Misc"),
    rows: [
      { key: "turretKills", label: tk("Towers Destroyed") },
      { key: "inhibitorKills", label: tk("Inhibitors Destroyed") },
    ],
  },
];

/** The Graphs tab's own list: one fewer total, "Healing Done", and minions as a group. */
const pick = (group: number, ...keys: string[]) => keys.map((k) => STAT_GROUPS[group]!.rows.find((r) => r.key === k)!);
// Its names are the client's graph names, a few worded unlike the Stats tab's.
export const GRAPH_GROUPS: StatGroup[] = [
  {
    label: tk("Damage Dealt to Champions"),
    rows: [...STAT_GROUPS[1]!.rows.slice(0, 3), { key: "trueDamageDealtToChampions", label: tk("True Damage Dealt to Champions") }],
  },
  { label: tk("Total Damage Dealt"), rows: pick(1, "physicalDamageDealt", "magicDamageDealt", "trueDamageDealt", "damageDealtToTurrets", "damageDealtToObjectives") },
  { label: tk("Damage Taken and Healed"), rows: [{ key: "totalHeal", label: tk("Healing Done") }, ...STAT_GROUPS[2]!.rows.slice(1)] },
  { label: tk("Income"), rows: pick(4, "goldEarned", "goldSpent") },
  {
    label: tk("Vision"),
    rows: [
      STAT_GROUPS[3]!.rows[0]!,
      { key: "wardsPlaced", label: tk("Ward Placements") },
      { key: "wardsKilled", label: tk("Wards Killed") },
      STAT_GROUPS[3]!.rows[3]!,
    ],
  },
  {
    label: tk("Neutral Monsters and Minions"),
    rows: [
      { key: "totalMinionsKilled", label: tk("Minions Slain") },
      { key: "neutralMinionsKilled", label: tk("Neutral Monsters Killed"), riftOnly: true },
      { key: "neutralMinionsKilledTeamJungle", label: tk("Neutral Monsters Killed In Team Jungle"), riftOnly: true },
      { key: "neutralMinionsKilledEnemyJungle", label: tk("Neutral Monsters Killed In Enemy Jungle"), riftOnly: true },
    ],
  },
];

/** Groups with only the rows this game has numbers for; groups left empty go away. */
export function availableGroups(groups: StatGroup[], g: PostGame): StatGroup[] {
  const abyss = g.gameMode === "ARAM" || g.gameMode === "KIWI";
  const first = playersOf(g)[0]?.stats ?? {};
  return groups
    .map((x) => ({ ...x, rows: x.rows.filter((r) => r.key === "kda" || (first[r.key] !== undefined && !(abyss && r.riftOnly))) }))
    .filter((x) => x.rows.length > 0);
}

/** Round axis steps (1, 2 or 5 × a power of ten), about `count` of them up to `max`. */
export function axisTicks(max: number, count = 8): number[] {
  if (!(max > 0)) return [0];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].find((m) => m * pow >= raw * 0.999)! * pow);
  const out: number[] = [];
  for (let v = 0; v <= max; v += step) out.push(v);
  return out;
}

// ---------------------------------------------------------------------------
// The scoreboard's last column

/** A challenge that moved during the game (/lol-challenges/v1/updated-challenges/{game}/{puuid}). */
export interface UpdatedChallenge {
  id: number;
  name: string;
  description?: string;
  isCapstone?: boolean;
  priority?: number;
  currentLevel: string;
  previousLevel: string;
  nextLevel?: string;
  currentValue: number;
  currentThreshold: number;
  nextThreshold: number;
  levelToIconPath?: Record<string, string>;
}

const CHALLENGE_WEIGHT: Record<string, number> = { NONE: 1, IRON: 2, BRONZE: 3, SILVER: 5, GOLD: 8, PLATINUM: 13, DIAMOND: 21, MASTER: 1, GRANDMASTER: 1, CHALLENGER: 1 };

/** The one the client shows: a level gained counts ten times, else how far into the level it is. */
export function topChallenge(list: UpdatedChallenge[]): UpdatedChallenge | undefined {
  const score = (c: UpdatedChallenge) => {
    const w = CHALLENGE_WEIGHT[c.currentLevel] ?? 1;
    const into = (c.currentValue - c.currentThreshold) / (c.nextThreshold - c.currentThreshold || 1);
    return (c.priority || 1) * w * (c.currentLevel !== c.previousLevel ? 10 : 1 + into);
  };
  return list.filter((c) => !c.isCapstone).sort((a, b) => score(b) - score(a))[0];
}
