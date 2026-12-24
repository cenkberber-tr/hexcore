// What Profile › Match History shows of a game, by the client's own rules (rcp-fe-lol-match-history):
// its result, the summary beside the list, and the Overview tab's gold lines, events and map, read
// from the client's game timeline.

// ---------------------------------------------------------------------------
// Results

import { tk } from "@/i18n";

export type HistoryResult = "victory" | "defeat" | "remake" | "remake-loss" | "remake-leaver" | "terminated";

export interface ResultStats {
  win?: boolean;
  gameEndedInEarlySurrender?: boolean;
  causedEarlySurrender?: boolean;
  earlySurrenderAccomplice?: boolean;
  teamEarlySurrendered?: boolean;
  gameEndedInIGNBSurrender?: boolean;
}

export function historyResult(s: ResultStats, endOfGameResult?: string): HistoryResult {
  if (s.gameEndedInIGNBSurrender || endOfGameResult === "Abort_AntiCheatExit") return "terminated";
  const early = !!s.gameEndedInEarlySurrender;
  if (early && !s.causedEarlySurrender && !s.earlySurrenderAccomplice) return "remake";
  if (early && s.teamEarlySurrendered && s.causedEarlySurrender) return "remake-leaver";
  if (early && s.earlySurrenderAccomplice) return "remake-loss";
  return s.win ? "victory" : "defeat";
}

/** Why a terminated game was cut off, for the match's own page (the list only says it was). */
export const terminatedLabel = (endOfGameResult?: string) => (endOfGameResult === "Abort_AntiCheatExit" ? tk("Cancelled by Vanguard") : tk("Terminated - Disruptive Behavior"));

// ---------------------------------------------------------------------------
// The summary beside the list

export interface SummaryGame {
  championId: number;
  result: HistoryResult;
  kills: number;
  deaths: number;
  assists: number;
}

/** The champions played most, at most three; a tie keeps the more recent one first. */
export function mostPlayed(games: SummaryGame[], count = 3): { championId: number; games: number; share: number }[] {
  const n = new Map<number, number>();
  for (const g of games) n.set(g.championId, (n.get(g.championId) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, count).map(([championId, played]) => ({ championId, games: played, share: Math.round((100 * played) / games.length) }));
}

/** Wins, losses and the overall KDA. Remakes and cancelled games count for neither. */
export function formOf(games: SummaryGame[]) {
  const real = games.filter((g) => g.result === "victory" || g.result === "defeat");
  const sum = (k: "kills" | "deaths" | "assists") => real.reduce((a, g) => a + g[k], 0);
  const wins = real.filter((g) => g.result === "victory").length;
  return {
    wins,
    losses: real.length - wins,
    rate: real.length ? Math.round((100 * wins) / real.length) : 0,
    kda: real.length ? (sum("kills") + sum("assists")) / Math.max(1, sum("deaths")) : 0,
  };
}

// ---------------------------------------------------------------------------
// The timeline

export interface TimelineEvent {
  type: string;
  timestamp: number;
  killerId: number;
  victimId?: number;
  teamId?: number;
  buildingType?: string;
  monsterType?: string;
  monsterSubType?: string;
  position?: { x: number; y: number };
}
export interface Timeline {
  frames: { timestamp: number; participantFrames: Record<string, { participantId: number; totalGold: number }>; events: TimelineEvent[] }[];
}

/** Whose side something is on: the shown player's is blue. */
export type Side = "mine" | "theirs";
const other = (s: Side): Side => (s === "mine" ? "theirs" : "mine");

export interface OverviewPlayer {
  participantId: number;
  championId: number;
  side: Side;
  owner: boolean;
}

/** What a kill took: a champion, or a tower, dragon… with the side its icon is coloured for. */
export type Victim = { championId: number } | { objective: string; side: Side };
/** One killer's doings in a minute; without a champion, the minions did it. */
export interface KillRow {
  championId: number | null;
  victims: Victim[];
}
export interface EventFrame {
  timestamp: number;
  sides: Record<Side, { kills: number; objective: string | null; rows: KillRow[] }>;
}
export interface MapMark {
  timestamp: number;
  x: number;
  y: number;
  killer: number;
  victim?: number;
  /** The killer's side. */
  side: Side;
  /** A building's kind; a champion's death without. */
  building?: string;
}
export interface Overview {
  players: OverviewPlayer[];
  gold: { timestamp: number; mine: number; theirs: number; byPlayer: Record<number, number> }[];
  events: EventFrame[];
  kills: MapMark[];
  buildings: MapMark[];
}

const OBJECTIVES: Record<string, string> = {
  TOWER_BUILDING: "tower",
  INHIBITOR_BUILDING: "inhibitor",
  NEXUS_BUILDING: "nexus",
  DRAGON: "dragon",
  RIFTHERALD: "herald",
  BARON_NASHOR: "baron",
  VILEMAW: "vilemaw",
};
const DRAGONS: Record<string, string> = { AIR_DRAGON: "air", EARTH_DRAGON: "earth", FIRE_DRAGON: "fire", WATER_DRAGON: "water", ELDER_DRAGON: "elder" };
/** Of a minute's objectives only the greatest gets an icon. */
const GREATNESS = ["tower", "inhibitor", "herald", "dragon", "baron", "nexus"];

/** `ownerId`: the participant whose team is "mine". Null when the game has no timeline. */
export function readOverview(participants: { participantId: number; teamId: number; championId: number }[], ownerId: number, timeline: Timeline | undefined): Overview | null {
  const owner = participants.find((p) => p.participantId === ownerId);
  if (!owner || !timeline?.frames?.length) return null;
  const sideOf = (teamId: number | undefined): Side => (teamId === owner.teamId ? "mine" : "theirs");
  const players = participants
    .map((p) => ({ participantId: p.participantId, championId: p.championId, side: sideOf(p.teamId), owner: p.participantId === ownerId }))
    .sort((a, b) => rank(a) - rank(b));
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const out: Overview = { players, gold: [], events: [], kills: [], buildings: [] };

  for (const f of timeline.frames) {
    const rows = Object.values(f.participantFrames ?? {});
    if (!rows.length) continue;
    const gold = { timestamp: f.timestamp, mine: 0, theirs: 0, byPlayer: {} as Record<number, number> };
    for (const r of rows) {
      const p = byId.get(r.participantId);
      if (!p) continue;
      gold[p.side] += r.totalGold;
      gold.byPlayer[r.participantId] = r.totalGold;
    }
    out.gold.push(gold);

    const frame: EventFrame = { timestamp: f.timestamp, sides: { mine: { kills: 0, objective: null, rows: [] }, theirs: { kills: 0, objective: null, rows: [] } } };
    const rowsBy = new Map<string, KillRow>();
    const add = (side: Side, killerId: number, v: Victim) => {
      const key = `${side}${killerId}`;
      let row = rowsBy.get(key);
      if (!row) {
        row = { championId: byId.get(killerId)?.championId ?? null, victims: [] };
        rowsBy.set(key, row);
        frame.sides[side].rows.push(row);
      }
      row.victims.push(v);
    };
    const took = (side: Side, objective: string) => {
      const now = frame.sides[side].objective;
      if (!now || GREATNESS.indexOf(objective) >= GREATNESS.indexOf(now)) frame.sides[side].objective = objective;
    };
    for (const e of f.events ?? []) {
      const at = { timestamp: e.timestamp, x: e.position?.x ?? 0, y: e.position?.y ?? 0, killer: e.killerId };
      if (e.type === "CHAMPION_KILL") {
        const victim = e.victimId ? byId.get(e.victimId) : undefined;
        if (!victim) continue;
        const side = other(victim.side);
        frame.sides[side].kills++;
        add(side, e.killerId, { championId: victim.championId });
        if (e.position) out.kills.push({ ...at, victim: victim.participantId, side });
      } else if (e.type === "BUILDING_KILL") {
        // `teamId` is the side that lost the building.
        const kind = OBJECTIVES[e.buildingType ?? ""];
        if (!kind) continue;
        const side = other(sideOf(e.teamId));
        took(side, kind);
        add(side, e.killerId, { objective: kind, side: other(side) });
        if (e.position) out.buildings.push({ ...at, side, building: kind });
      } else if (e.type === "ELITE_MONSTER_KILL") {
        const kind = OBJECTIVES[e.monsterType ?? ""];
        const killer = byId.get(e.killerId);
        if (!kind || !killer) continue;
        took(killer.side, kind);
        add(killer.side, e.killerId, { objective: DRAGONS[e.monsterSubType ?? ""] ?? kind, side: killer.side });
      }
    }
    out.events.push(frame);
  }
  return out.gold.length ? out : null;
}
const rank = (p: OverviewPlayer) => (p.owner ? 0 : p.side === "mine" ? 1 : 2);

/** The gold lead as an area per side: a line that crosses zero is cut where it does. */
export function leadPoints(points: { x: number; y: number }[]): { x: number; y: number }[] {
  return points.flatMap((p, i) => {
    const next = points[i + 1];
    if (!next || p.y * next.y >= 0) return [p];
    return [p, { x: p.x + ((next.x - p.x) * p.y) / (p.y - next.y), y: 0 }];
  });
}

/** Round steps over a range, about `count` of them (d3's linear ticks, as the client draws). */
export function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  let step = 10 ** Math.floor(Math.log10(span / count));
  const err = (count / span) * step;
  if (err <= 0.15) step *= 10;
  else if (err <= 0.35) step *= 5;
  else if (err <= 0.75) step *= 2;
  const out: number[] = [];
  for (let n = Math.ceil(min / step - 1e-9); n * step <= max + step * 1e-9; n++) out.push(n * step || 0);
  return out;
}

/** The corners of each map in game units, for placing kills on its picture. */
export const MAP_BOUNDS: Record<number, { min: [number, number]; max: [number, number] }> = {
  11: { min: [0, 0], max: [14820, 14881] },
  12: { min: [-28, -19], max: [12849, 12858] },
  21: { min: [0, 0], max: [15000, 15000] },
};

/** A team's dragons by kind, in the order taken. */
export function dragonsOf(timeline: Timeline | undefined, members: ReadonlySet<number>): string[] {
  return (timeline?.frames ?? []).flatMap((f) => (f.events ?? []).filter((e) => e.type === "ELITE_MONSTER_KILL" && e.monsterType === "DRAGON" && members.has(e.killerId) && e.monsterSubType).map((e) => e.monsterSubType!));
}
