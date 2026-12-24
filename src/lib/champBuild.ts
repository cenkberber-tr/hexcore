// A champion's runes, items, skill order and spells for this patch, from OP.GG's public MCP
// server: against the lane opponent when it is known (the lane matchup guide, which also says who
// wins the lane and how to play it), otherwise for the champion and lane in general (or ARAM).
// Each choice is "blended": among the options played often enough, the best win rate, with a
// small sample pulled toward the average so a rare 70% page doesn't beat a common 54% one.
import { invoke } from "@tauri-apps/api/core";
import { currentLang } from "@/i18n";
import { cached, englishChampions, fetchAllLaneMeta, LANE_TO_OPGG } from "./draftMeta";
import { parseOpggTree } from "./externalProfile";
import { opggChampionName } from "./leaderboards";
import type { Lane } from "./laneMeta";

export interface BuildOption<T> {
  value: T;
  play: number;
  win: number;
  /** Share of the champion's games with this choice (0..1). */
  pickRate: number;
}

export interface RuneChoice {
  primaryStyleId: number;
  subStyleId: number;
  /** Keystone + 3 primary, 2 secondary, 3 shards. */
  perkIds: number[];
}

export type LaneEdge = "me" | "opponent" | "even";

export interface MatchupInfo {
  opponentId: number;
  /** Who usually wins the lane. */
  laneAdvantage: LaneEdge;
  /** Who usually gets solo kills. */
  soloKillAdvantage: LaneEdge;
  /** OP.GG's advice: "aggressive", "even" or "passive". */
  playStyle: string;
  /** A short tip against the opponent (OP.GG writes these in English). */
  tip: string | null;
  /** Your champion's win rate by game length (minutes from). */
  gameLengths: { minute: number; winRate: number }[];
}

export interface ChampBuild {
  championId: number;
  runes: BuildOption<RuneChoice>[];
  starter: BuildOption<number[]>[];
  core: BuildOption<number[]>[];
  boots: BuildOption<number[]>[];
  /** Items finished last (often the situational ones). */
  lastItems: BuildOption<number[]>[];
  skills: BuildOption<string[]>[];
  spells: BuildOption<number[]>[];
  matchup?: MatchupInfo;
}

type Node = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const nums = (v: unknown) => (Array.isArray(v) ? v.map(num).filter((x) => x > 0) : []);
const nodes = (v: unknown): Node[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Node[]) : v && typeof v === "object" ? [v as Node] : []);

function options<T>(raw: unknown, value: (n: Node) => T | null): BuildOption<T>[] {
  const out: BuildOption<T>[] = [];
  for (const n of nodes(raw)) {
    const v = value(n);
    if (v === null) continue;
    out.push({ value: v, play: num(n.play), win: num(n.win), pickRate: num(n.pick_rate) });
  }
  return out;
}

const idList = (n: Node) => {
  const ids = nums(n.ids);
  return ids.length ? ids : null;
};

function runeChoice(n: Node): RuneChoice | null {
  const perkIds = [...nums(n.primary_rune_ids), ...nums(n.secondary_rune_ids), ...nums(n.stat_mod_ids)];
  const primaryStyleId = num(n.primary_page_id);
  const subStyleId = num(n.secondary_page_id);
  return perkIds.length === 9 && primaryStyleId && subStyleId ? { primaryStyleId, subStyleId, perkIds } : null;
}

/**
 * The options blended, best first: only those picked in at least `minPick` of games (all of them if
 * none is), ranked by win rate pulled toward the options' average by `prior` games.
 */
export function bestFirst<T>(list: BuildOption<T>[], minPick = 0.05, prior = 150): BuildOption<T>[] {
  const common = list.filter((o) => o.pickRate >= minPick && o.play > 0);
  const pool = common.length ? common : list;
  const play = pool.reduce((s, o) => s + o.play, 0);
  const avg = play > 0 ? pool.reduce((s, o) => s + o.win, 0) / play : 0.5;
  const score = (o: BuildOption<T>) => (o.win + avg * prior) / (o.play + prior);
  return [...pool].sort((a, b) => score(b) - score(a) || b.pickRate - a.pickRate);
}

export const pickBest = <T,>(list: BuildOption<T>[], minPick?: number, prior?: number): BuildOption<T> | null => bestFirst(list, minPick, prior)[0] ?? null;

const mcpLang = () => (currentLang() === "tr" ? "tr_TR" : "en_US");

function edge(raw: unknown, myName: string, oppName: string): LaneEdge {
  const v = String(raw ?? "").toLowerCase();
  if (v === myName.toLowerCase()) return "me";
  if (v === oppName.toLowerCase()) return "opponent";
  return "even";
}

/** Against the lane opponent: the matchup guide (it is JSON, unlike the other tools). */
export function fetchMatchupBuild(championId: number, opponentId: number, lane: Lane): Promise<ChampBuild> {
  const lang = mcpLang();
  return cached(`guide:${championId}:${opponentId}:${lane}:${lang}`, async () => {
    const english = await englishChampions();
    const me = english.byId.get(championId);
    const opp = english.byId.get(opponentId);
    if (!me || !opp) throw new Error("unknown champion");
    const text = await invoke<string>("opgg_matchup_guide", {
      champion: opggChampionName(me),
      opponent: opggChampionName(opp),
      position: LANE_TO_OPGG[lane],
      lang,
    });
    const root = JSON.parse(text) as Node;
    const d = (root.data ?? {}) as Node;
    const build: ChampBuild = {
      championId,
      runes: options(d.runes, runeChoice),
      starter: options(d.starter_items, idList),
      core: options(d.core_items, idList),
      boots: options(d.boots, idList),
      lastItems: options(d.last_items, idList),
      skills: options(d.skills, (n) => (Array.isArray(n.order) && n.order.length ? n.order.map(String) : null)),
      spells: options(d.summoner_spells, idList),
      matchup: {
        opponentId,
        laneAdvantage: edge(d.lane_advantage_champion, me, opp),
        soloKillAdvantage: edge(d.lane_solo_kill_advantage_champion, me, opp),
        playStyle: String(d.recommended_play_style ?? "even").toLowerCase(),
        tip: typeof d.opponent_champion_tip === "string" && d.opponent_champion_tip.trim() ? d.opponent_champion_tip.trim() : null,
        gameLengths: nodes(d.game_lengths)
          .map((g) => ({ minute: num(g.game_length), winRate: num(g.rate) }))
          .filter((g) => g.winRate > 0),
      },
    };
    if (build.runes.length === 0 && build.core.length === 0) throw new Error("empty matchup guide");
    return build;
  });
}

/** Without an opponent: the champion's own build for the lane (its most played lane if none), or ARAM. */
export function fetchChampionBuild(championId: number, lane: Lane | null, mode: "ranked" | "aram"): Promise<ChampBuild> {
  const lang = mcpLang();
  return cached(`build:${championId}:${lane ?? "auto"}:${mode}:${lang}`, async () => {
    const english = await englishChampions();
    const name = english.byId.get(championId);
    if (!name) throw new Error("unknown champion");
    let position = lane ? LANE_TO_OPGG[lane] : "mid";
    if (!lane && mode === "ranked") {
      const meta = await fetchAllLaneMeta();
      let best = 0;
      for (const [l, m] of meta) {
        const rate = m.get(championId)?.roleRate ?? 0;
        if (rate > best) {
          best = rate;
          position = LANE_TO_OPGG[l];
        }
      }
    }
    const text = await invoke<string>("opgg_champion_build", { champion: opggChampionName(name), position, gameMode: mode, lang });
    const d = ((parseOpggTree(text) as Node | null)?.data ?? {}) as Node;
    const build: ChampBuild = {
      championId,
      runes: options(d.runes, runeChoice),
      starter: options(d.starter_items, idList),
      core: options(d.core_items, idList),
      boots: options(d.boots, idList),
      lastItems: options(d.last_items, idList),
      skills: options(d.skills, (n) => (Array.isArray(n.order) && n.order.length ? n.order.map(String) : null)),
      spells: options(d.summoner_spells, idList),
    };
    if (build.runes.length === 0 && build.core.length === 0) throw new Error("empty champion build");
    return build;
  });
}

/** The matchup build when the lane opponent is known (falling back to the general one), else the general one. */
export async function fetchBuild(championId: number, opts: { lane: Lane | null; opponentId?: number; mode: "ranked" | "aram" }): Promise<ChampBuild> {
  if (opts.mode === "ranked" && opts.lane && opts.opponentId) {
    try {
      return await fetchMatchupBuild(championId, opts.opponentId, opts.lane);
    } catch {
      // No guide for this pairing: the champion's own build below.
    }
  }
  return fetchChampionBuild(championId, opts.lane, opts.mode);
}
