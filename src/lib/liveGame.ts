// The game being played now, with what is known about each player: their rank, how they do on the
// champion they picked, and their last games. Your own game comes from the client and is filled in from
// OP.GG; another player's comes from OP.GG and is filled in from the client when it is on your server.
// A player who hides their name stays hidden: nothing here looks for who it is.
import { computeAverageTier, extractIconFromUrl } from "./externalProfile";
import { ENOUGH_GAMES } from "./enemyIntel";
import type { Lane } from "./laneMeta";
import { normalizeLane } from "./laneMeta";
import type { LiveHistory } from "./liveHistory";
import type { GameflowSession, MatchGame, RankedQueue } from "./types";

export interface LiveRecord {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

export interface LiveRank {
  queue: "solo" | "flex";
  tier: string;
  /** "I".."IV", or "NA" above Diamond. */
  division: string;
  lp: number;
  wins: number;
  losses: number;
}

/** Both ranked queues; null: no rank there this season. */
export type LiveRanks = Record<LiveRank["queue"], LiveRank | null>;

export interface LiveRecent extends LiveRecord {
  /** Won or lost, newest first. */
  results: boolean[];
  /** Those of them on the champion played now. */
  onChampion: number;
  championWins: number;
}

export interface LivePlayer {
  /** Team and place in it: stays the same while the rest arrives. */
  key: string;
  teamId: 100 | 200;
  championId: number;
  /** The client's id; never OP.GG's own. */
  puuid?: string;
  /** Empty for a player who hides their name, and for a bot. */
  gameName: string;
  tagLine: string;
  bot?: boolean;
  me?: boolean;
  lane?: Lane | null;
  /** Nobody told the lane: it is the one their champion is mostly played on. */
  laneGuess?: boolean;
  spells: number[];
  keystone?: number;
  subStyle?: number;
  icon?: number;
  level?: number;
  /** The one that counts in this game (`rankFor`). null: no rank this season; undefined: not known (yet). */
  rank?: LiveRank | null;
  /** Both queues', as the card shows them. */
  ranks?: LiveRanks;
  /** Where last season ended. */
  lastSeason?: { tier: string; division: string };
  /** This season on the champion played now; no games when they never played it. */
  champion?: LiveRecord;
  /** The whole season; how many of them were won isn't told. */
  season?: Omit<LiveRecord, "wins">;
  mastery?: { level: number; points: number };
  recent?: LiveRecent;
  /** Their games, for the numbers of the chosen modes and period (lib/liveHistory). */
  history?: LiveHistory;
  /** Players who queued together have the same number. */
  party?: number;
}

export interface LiveGame {
  id: string;
  queueId: number;
  gameMode: string;
  /** A custom game: its teams can be of any size. */
  custom?: boolean;
  /** Summoner's Rift, where players have lanes. */
  rift: boolean;
  startedAt: number | null;
  players: LivePlayer[];
  /** What those left out of the players (they hide their information) play, by team: as seen in the game, never who they are. */
  hidden?: Record<100 | 200, LivePick[]>;
  bans: { 100: number[]; 200: number[] };
}

export type LivePick = Pick<LivePlayer, "championId" | "spells">;

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const APEX = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);
const ROMAN = ["", "I", "II", "III", "IV"];
const LANE_ORDER: Lane[] = ["top", "jungle", "middle", "bottom", "utility"];
const SMITE = 11;
export const RECENT_GAMES = 20;
/** Shorter ones were remakes. */
export const REMAKE_S = 300;

/* ---- From the client ---- */

interface SessionPlayer {
  puuid?: string;
  summonerName?: string;
  championId?: number;
  profileIconId?: number;
  selectedPosition?: string;
  teamParticipantId?: number;
  botDifficulty?: string;
  gameCustomization?: { perks?: string };
}
interface SessionPick {
  puuid?: string;
  championId?: number;
  spell1Id?: number;
  spell2Id?: number;
}
type LiveSession = GameflowSession & {
  gameData?: { gameId?: number; isCustomGame?: boolean; teamOne?: SessionPlayer[]; teamTwo?: SessionPlayer[]; playerChampionSelections?: SessionPick[] };
};

/** A real champion's id: 0 is none yet, and Bravery (-3) stands there until the game has drawn one. */
const championOf = (id: unknown) => Math.max(0, num(id));

/** The runes a player of the session carries, when the client tells them. */
function runesOf(raw: string | undefined): { keystone?: number; subStyle?: number } {
  if (!raw) return {};
  try {
    const perks = JSON.parse(raw) as { perkIds?: number[]; perkSubStyle?: number };
    return { ...(perks.perkIds?.[0] ? { keystone: perks.perkIds[0] } : {}), ...(perks.perkSubStyle ? { subStyle: perks.perkSubStyle } : {}) };
  } catch {
    return {};
  }
}

/**
 * The champions of players the client leaves out of both teams: it still lists what was picked. The side
 * is the team that is short of players; with both short, the picks' own order (one team, then the other)
 * where the players that are known agree with it.
 */
function hiddenPicks(picks: SessionPick[], one: SessionPlayer[], two: SessionPlayer[]): Record<100 | 200, LivePick[]> {
  const out: Record<100 | 200, LivePick[]> = { 100: [], 200: [] };
  const teamOf = (pick: SessionPick) => {
    const mine = (p: SessionPlayer) => (p.puuid ? p.puuid === pick.puuid : p.championId === pick.championId);
    return one.some(mine) ? 100 : two.some(mine) ? 200 : null;
  };
  const sides = picks.map(teamOf);
  const inOrder = picks.length === 10 && sides.every((s, i) => s === null || s === (sides.slice(0, 5).find((x) => x !== null) === 200 ? (i < 5 ? 200 : 100) : i < 5 ? 100 : 200));
  const first = sides.slice(0, 5).find((x) => x !== null) ?? (sides.slice(5).includes(100) ? 200 : 100);
  const other = first === 100 ? 200 : 100;
  picks.forEach((pick, i) => {
    const championId = championOf(pick.championId);
    if (sides[i] !== null || !championId) return;
    const side = one.length >= 5 ? 200 : two.length >= 5 ? 100 : inOrder ? (i < 5 ? first : other) : null;
    if (side) out[side].push({ championId, spells: [num(pick.spell1Id), num(pick.spell2Id)].filter((id) => id > 0) });
  });
  return out;
}

/** The client's running game; null while it doesn't say who plays. */
export function fromSession(session: GameflowSession | undefined, myPuuid?: string): LiveGame | null {
  const s = session as LiveSession | undefined;
  const data = s?.gameData;
  if (!data) return null;
  const picks = new Map((data.playerChampionSelections ?? []).filter((p) => p.puuid).map((p) => [p.puuid!, p]));
  const players = ([[100, data.teamOne], [200, data.teamTwo]] as const).flatMap(([teamId, list]) =>
    (list ?? []).map((p, i): LivePlayer => {
      const pick = p.puuid ? picks.get(p.puuid) : undefined;
      const bot = !!p.botDifficulty && p.botDifficulty !== "NONE";
      return {
        key: `${teamId}:${i}`,
        teamId,
        championId: championOf(p.championId) || championOf(pick?.championId),
        ...(p.puuid && !bot ? { puuid: p.puuid } : {}),
        gameName: "",
        tagLine: "",
        ...(bot ? { bot } : {}),
        ...(p.puuid && p.puuid === myPuuid ? { me: true } : {}),
        lane: normalizeLane(p.selectedPosition),
        spells: [num(pick?.spell1Id), num(pick?.spell2Id)].filter((id) => id > 0),
        ...runesOf(p.gameCustomization?.perks),
        ...(p.profileIconId ? { icon: p.profileIconId } : {}),
        ...(p.teamParticipantId && !data.isCustomGame ? { party: p.teamParticipantId } : {}),
      };
    }),
  );
  if (players.filter((p) => p.championId > 0).length < 2) return null;
  const hidden = hiddenPicks(data.playerChampionSelections ?? [], data.teamOne ?? [], data.teamTwo ?? []);
  const mapId = s?.map?.id;
  const queueId = num(data.queue?.id);
  const gameMode = data.queue?.gameMode ?? s?.map?.gameMode ?? "";
  return {
    id: String(data.gameId ?? ""),
    queueId,
    gameMode,
    ...(data.isCustomGame ? { custom: true } : {}),
    rift: mapId === 11,
    startedAt: null,
    players: withParties(players, !isArena({ gameMode, queueId })),
    ...(hidden[100].length || hidden[200].length ? { hidden } : {}),
    bans: { 100: [], 200: [] },
  };
}

/** How much of the game the client has told: while it loads, champions and spells can come after the names. */
export const toldOf = (game: LiveGame): number => game.players.reduce((n, p) => n + 1 + (p.championId > 0 ? 1 : 0) + (p.spells.length > 0 ? 1 : 0), 0) + (game.hidden ? game.hidden[100].length + game.hidden[200].length : 0);

/** A party number only one player has says nothing: it goes. */
function withParties(players: LivePlayer[], sides: boolean): LivePlayer[] {
  const size = new Map<string, number>();
  // Arena's two sides are no teams: who queued together can stand on both.
  const id = (p: LivePlayer) => (sides ? `${p.teamId}:${p.party}` : String(p.party));
  for (const p of players) if (p.party) size.set(id(p), (size.get(id(p)) ?? 0) + 1);
  const numbers = new Map<string, number>();
  return players.map((p) => {
    const { party, ...rest } = p;
    if (!party || (size.get(id(p)) ?? 0) < 2) return rest;
    if (!numbers.has(id(p))) numbers.set(id(p), numbers.size + 1);
    return { ...rest, party: numbers.get(id(p))! };
  });
}

/** The rank that counts in this queue: Flex in Flex, else Solo/Duo, else the other one. */
export function rankFor(queueId: number, queues: LiveRanks): LiveRank | null {
  const order = queueId === 440 ? (["flex", "solo"] as const) : (["solo", "flex"] as const);
  return queues[order[0]] ?? queues[order[1]] ?? null;
}

/** The client's rank is the newer one; what it doesn't tell of won and lost games comes from OP.GG's. */
export function withGames(rank: LiveRank | null | undefined, other: LiveRank | null | undefined): LiveRank | null | undefined {
  if (!rank || rank.wins + rank.losses > 0 || !other || other.queue !== rank.queue) return rank;
  return { ...rank, wins: other.wins, losses: other.losses };
}

/** Both queues, each as `withGames`; one the client doesn't have is taken from OP.GG. */
export function mergeRanks(client: LiveRanks | undefined, other: LiveRanks | undefined): LiveRanks | undefined {
  if (!client || !other) return client ?? other;
  const of = (queue: LiveRank["queue"]) => (client[queue] ? withGames(client[queue], other[queue])! : other[queue]);
  return { solo: of("solo"), flex: of("flex") };
}

export function ranksFromClient(queues: RankedQueue[]): LiveRanks {
  const of = (type: string, queue: LiveRank["queue"]) => {
    const q = queues.find((x) => x.queueType === type);
    // The client leaves other players' losses at 0: their wins alone would read as 100 %.
    const told = !!q && q.losses > 0;
    return q?.tier && q.tier !== "NONE" ? { queue, tier: q.tier, division: q.division || "NA", lp: q.leaguePoints, wins: told ? q.wins : 0, losses: told ? q.losses : 0 } : null;
  };
  return { solo: of("RANKED_SOLO_5x5", "solo"), flex: of("RANKED_FLEX_SR", "flex") };
}

export const rankFromClient = (queueId: number, queues: RankedQueue[]): LiveRank | null => rankFor(queueId, ranksFromClient(queues));

/** What a player's last games say (the client's match history, one participant each). */
export function recentOf(games: MatchGame[], championId: number): LiveRecent {
  const out: LiveRecent = { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0, results: [], onChampion: 0, championWins: 0 };
  const played = games
    .filter((g) => g.participants?.[0] && g.gameDuration >= REMAKE_S && g.gameMode !== "TFT")
    .sort((a, b) => b.gameCreation - a.gameCreation)
    .slice(0, RECENT_GAMES);
  for (const g of played) {
    const p = g.participants[0]!;
    out.games++;
    out.wins += p.stats.win ? 1 : 0;
    out.kills += p.stats.kills;
    out.deaths += p.stats.deaths;
    out.assists += p.stats.assists;
    out.results.push(p.stats.win);
    if (p.championId === championId) {
      out.onChampion++;
      out.championWins += p.stats.win ? 1 : 0;
    }
  }
  return out;
}

/* ---- From OP.GG ---- */

interface OpggTier {
  tier?: string | null;
  division?: number | null;
  lp?: number | null;
}
interface OpggStat {
  play?: number;
  win?: number;
  kill?: number;
  death?: number;
  assist?: number;
}
/** What `opgg_live_game` keeps (src-tauri/src/commands.rs, trim_live_game). */
export interface OpggLiveGame {
  game_id?: string;
  created_at?: string;
  game_map?: string;
  queue_id?: number;
  teams?: { key?: string; banned_champions?: (number | null)[] | null }[];
  participants?: {
    team_key?: string;
    champion_id?: number;
    position?: string | null;
    spells?: number[] | null;
    rune_build?: { primary_rune_ids?: number[]; secondary_page_id?: number } | null;
    most_champion_stat?: OpggStat | null;
    champion_mastery?: { level?: number; points?: number } | null;
    season_kda?: OpggStat | null;
    summoner?: { game_name?: string; tagline?: string; profile_image_url?: string; level?: number } | null;
    league_stats?: { game_type?: string; win?: number; lose?: number; tier_info?: OpggTier | null }[];
    last_season?: OpggTier | null;
  }[];
}

const record = (s: OpggStat | null | undefined): LiveRecord => ({ games: num(s?.play), wins: num(s?.win), kills: num(s?.kill), deaths: num(s?.death), assists: num(s?.assist) });
const seasonOf = (s: OpggStat | null | undefined): Omit<LiveRecord, "wins"> => {
  const { wins: _, ...rest } = record(s);
  return rest;
};
const divisionOf = (t: OpggTier) => (APEX.has(t.tier!.toUpperCase()) ? "NA" : ROMAN[num(t.division)] || "IV");
const MODES: [RegExp, string][] = [[/CHERRY|ARENA/i, "CHERRY"], [/ABYSS|ARAM/i, "ARAM"], [/RIFT/i, "CLASSIC"]];

export function fromOpgg(raw: OpggLiveGame | null | undefined): LiveGame | null {
  if (!raw?.participants?.length) return null;
  const queueId = num(raw.queue_id);
  const mode = MODES.find(([re]) => re.test(raw.game_map ?? ""))?.[1] ?? "";
  const count = { 100: 0, 200: 0 };
  const players = raw.participants.map((p): LivePlayer => {
    const teamId = /red/i.test(p.team_key ?? "") ? 200 : 100;
    const ranks: LiveRanks = { solo: null, flex: null };
    for (const l of p.league_stats ?? []) {
      const queue = l.game_type === "SOLORANKED" ? "solo" : l.game_type === "FLEXRANKED" ? "flex" : null;
      if (!queue || !l.tier_info?.tier) continue;
      ranks[queue] = { queue, tier: l.tier_info.tier.toUpperCase(), division: divisionOf(l.tier_info), lp: num(l.tier_info.lp), wins: num(l.win), losses: num(l.lose) };
    }
    const gameName = text(p.summoner?.game_name);
    return {
      key: `${teamId}:${count[teamId]++}`,
      teamId,
      championId: num(p.champion_id),
      gameName,
      tagLine: text(p.summoner?.tagline),
      lane: normalizeLane(p.position ?? undefined),
      spells: (p.spells ?? []).filter((id) => id > 0),
      ...(p.rune_build?.primary_rune_ids?.[0] ? { keystone: p.rune_build.primary_rune_ids[0] } : {}),
      ...(p.rune_build?.secondary_page_id ? { subStyle: p.rune_build.secondary_page_id } : {}),
      ...(p.summoner?.profile_image_url ? { icon: extractIconFromUrl(p.summoner.profile_image_url) } : {}),
      ...(p.summoner?.level ? { level: p.summoner.level } : {}),
      ...(gameName
        ? {
            rank: rankFor(queueId, ranks),
            ranks,
            champion: record(p.most_champion_stat),
            season: seasonOf(p.season_kda),
            ...(p.last_season?.tier ? { lastSeason: { tier: p.last_season.tier.toUpperCase(), division: divisionOf(p.last_season) } } : {}),
            ...(p.champion_mastery ? { mastery: { level: num(p.champion_mastery.level), points: num(p.champion_mastery.points) } } : {}),
          }
        : {}),
    };
  });
  const bans = (key: string) => (raw.teams?.find((t) => t.key === key)?.banned_champions ?? []).filter((id): id is number => !!id && id > 0);
  const started = Date.parse(raw.created_at ?? "");
  return {
    id: `opgg:${raw.game_id ?? ""}`,
    queueId,
    gameMode: isArena({ queueId, gameMode: mode }) ? "CHERRY" : mode,
    rift: /RIFT/i.test(raw.game_map ?? ""),
    startedAt: Number.isFinite(started) ? started : null,
    players,
    bans: { 100: bans("BLUE"), 200: bans("RED") },
  };
}

/* ---- Both together ---- */

const nameKey = (p: Pick<LivePlayer, "gameName" | "tagLine">) => (p.gameName ? `${p.gameName}#${p.tagLine}`.toLocaleLowerCase("en") : "");

/**
 * Whether OP.GG's game is the one the client runs. For a while after a game began OP.GG can still tell of the
 * one before it: taken for this one, nearly everybody would count as hiding their name.
 */
export function sameGame(base: LiveGame, extra: LiveGame): boolean {
  const arena = isArena(base);
  const left = base.players.filter((p) => p.championId > 0);
  let hits = 0;
  for (const x of extra.players) {
    const i = left.findIndex((p) => p.championId === x.championId && (arena || p.teamId === x.teamId));
    if (i < 0) continue;
    left.splice(i, 1);
    hits++;
  }
  return hits > extra.players.length / 2;
}

/**
 * The client's game with what only OP.GG knows. What the client said itself stays. Riot leaves players who
 * hide their name out of the public game OP.GG reads: they lose whatever the client told about them, too.
 */
export function mergeLive(base: LiveGame, extra: LiveGame): LiveGame {
  const left = [...extra.players];
  const take = (match: (p: LivePlayer) => boolean) => {
    const i = left.findIndex(match);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  const found = new Map<string, LivePlayer>();
  // By name first, then by champion: names can be old on OP.GG.
  for (const p of base.players) {
    const hit = nameKey(p) && take((x) => nameKey(x) === nameKey(p));
    if (hit) found.set(p.key, hit);
  }
  for (const p of base.players) {
    if (found.has(p.key) || p.bot) continue;
    const hit = take((x) => x.championId === p.championId && x.teamId === p.teamId);
    if (hit) found.set(p.key, hit);
  }
  // Arena has no two sides: the client and OP.GG split its players each in their own way, and everyone
  // left over here would count as hiding their name. A champion only one of them plays says who it is.
  if (isArena(base)) {
    for (const p of base.players) {
      if (found.has(p.key) || p.bot || base.players.filter((x) => x.championId === p.championId).length > 1) continue;
      const hit = left.filter((x) => x.championId === p.championId).length === 1 && take((x) => x.championId === p.championId);
      if (hit) found.set(p.key, hit);
    }
  }
  return {
    ...base,
    startedAt: base.startedAt ?? extra.startedAt,
    bans: extra.bans[100].length || extra.bans[200].length ? extra.bans : base.bans,
    players: base.players.map((p) => {
      const x = found.get(p.key);
      if (!x) return p.me || p.bot ? p : { key: p.key, teamId: p.teamId, championId: p.championId, gameName: "", tagLine: "", lane: p.lane, spells: p.spells, ...(p.party ? { party: p.party } : {}) };
      const known = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== undefined && !((k === "lane" || k === "rank") && v === null) && !(Array.isArray(v) && v.length === 0)));
      // Without an id in the client's list there is no name either: hidden stays hidden.
      const named = p.gameName || !p.puuid ? p : x;
      return { ...x, ...known, ...(p.rank ? { rank: withGames(p.rank, x.rank) } : {}), ...(p.ranks ? { ranks: mergeRanks(p.ranks, x.ranks) } : {}), gameName: named.gameName, tagLine: named.tagLine } as LivePlayer;
    }),
  };
}

/** 1750 is Arena 3x6, 1740 the Arena of Bravery. */
export const ARENA_QUEUES = new Set([1700, 1704, 1710, 1740, 1750]);
/** Arena, by its mode or any of its queues. */
export const isArena = (g: Pick<LiveGame, "gameMode" | "queueId">): boolean => g.gameMode === "CHERRY" || ARENA_QUEUES.has(g.queueId);

/** Arena's players in one list: yours first, then those who queued together side by side. */
export function arenaOrder(players: LivePlayer[], isFocus: (p: LivePlayer) => boolean): LivePlayer[] {
  const focus = players.find(isFocus);
  // The two sides mean nothing here: a party can stand on both.
  const group = (p: LivePlayer) => (p.party ? `party:${p.party}` : p.key);
  const first = focus && group(focus);
  const seen: string[] = [];
  for (const p of players) if (!seen.includes(group(p))) seen.push(group(p));
  const at = (p: LivePlayer) => (p === focus ? -2 : group(p) === first ? -1 : seen.indexOf(group(p)));
  return [...players].sort((a, b) => at(a) - at(b));
}

/** Players by lane, those without one after them in the order they came. */
export const byLane = (players: LivePlayer[]): LivePlayer[] => {
  const at = (p: LivePlayer) => (p.lane ? LANE_ORDER.indexOf(p.lane) : LANE_ORDER.length);
  return [...players].sort((a, b) => at(a) - at(b));
};

/** Lanes for a team nobody gave any: who has Smite jungles, the rest go where their champion is mostly played. */
export function withLanes(players: LivePlayer[], guess: (ids: number[], taken: Lane[]) => Map<number, Lane | null>): LivePlayer[] {
  if (players.some((p) => p.lane) || players.length > 5) return players;
  const smiters = players.filter((p) => p.spells.includes(SMITE));
  const jungler = smiters.length === 1 ? smiters[0] : undefined;
  const rest = players.filter((p) => p !== jungler);
  const lanes = guess(rest.map((p) => p.championId), jungler ? ["jungle"] : []);
  return players.map((p) => ({ ...p, ...(p === jungler ? { lane: "jungle" as const } : { lane: lanes.get(p.championId) ?? null, laneGuess: true }) }));
}

/** Players a team of five is short of: the client and the public game leave out who hides their information. */
export const missingFrom = (game: LiveGame, teamId: 100 | 200): number => {
  if (isArena(game) || game.custom) return 0;
  const team = game.players.filter((p) => p.teamId === teamId).length;
  const other = game.players.length - team;
  // Only where the other team, or this one's size, says it is a five: a small custom game isn't.
  return team > 0 && Math.max(team, other) >= 3 ? Math.max(0, 5 - team) : 0;
};

/* ---- What it adds up to ---- */

export const rateOf = (r: { games: number; wins: number } | undefined): number | null => (r && r.games > 0 ? (r.wins / r.games) * 100 : null);
export const kdaOf = (r: Omit<LiveRecord, "wins"> | undefined): number | null => (r && r.games > 0 ? (r.kills + r.assists) / Math.max(1, r.deaths) : null);

export type LiveTag = "main" | "strong" | "new" | "winStreak" | "loseStreak";

/** How many of the last games ended the same way, one after the other. */
export function streakOf(recent: LiveRecent | undefined): { won: boolean; n: number } | null {
  const first = recent?.results[0];
  if (first === undefined) return null;
  const end = recent!.results.findIndex((r) => r !== first);
  return { won: first, n: end < 0 ? recent!.results.length : end };
}

const STREAK = 3;
/** A short word on what stands out about a player, the most telling first. */
export function tagsOf(p: LivePlayer, c: LiveRecord | undefined = p.champion, all: { games: number } | undefined = p.season): { tag: LiveTag; n: number }[] {
  const out: { tag: LiveTag; n: number }[] = [];
  if (c) {
    const rate = rateOf(c) ?? 0;
    if (c.games >= 30 && all && all.games > 0 && c.games / all.games >= 0.35) out.push({ tag: "main", n: c.games });
    if (c.games >= 15 && rate >= 57) out.push({ tag: "strong", n: Math.round(rate) });
    // Only when both say so: an old champion can be new this season.
    if (c.games < 5 && p.mastery && p.mastery.points < 10_000) out.push({ tag: "new", n: c.games });
  }
  const streak = streakOf(p.recent);
  if (streak && streak.n >= STREAK) out.push({ tag: streak.won ? "winStreak" : "loseStreak", n: streak.n });
  return out;
}

export interface LiveTeamNumbers {
  /** Average win rate of the players it is known for, 0..100. */
  winRate: number | null;
  kda: number | null;
  rank: { tier: string; division: string } | null;
}

export function teamNumbers(players: LivePlayer[]): LiveTeamNumbers {
  const mean = (list: (number | null)[]) => {
    const known = list.filter((n): n is number => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  };
  // Their last games where known, else the ranked season.
  const rate = (p: LivePlayer) => {
    if (p.recent && p.recent.games >= ENOUGH_GAMES) return rateOf(p.recent);
    const games = p.rank ? p.rank.wins + p.rank.losses : 0;
    return games >= ENOUGH_GAMES ? (p.rank!.wins / games) * 100 : null;
  };
  const average = computeAverageTier(players.flatMap((p) => (p.rank ? [{ tier: p.rank.tier, division: p.rank.division }] : [])));
  return {
    winRate: mean(players.map(rate)),
    kda: mean(players.map((p) => kdaOf(p.recent) ?? kdaOf(p.season))),
    rank: average ? { tier: average.tier, division: average.division || "NA" } : null,
  };
}
