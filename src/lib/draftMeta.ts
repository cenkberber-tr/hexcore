// This patch's ranked data for Champion Select, from OP.GG's public MCP server: each lane's tier
// list, head-to-head counters for the enemy picks and lane-pair synergies for the allies. Every
// call is cached for the session (the data moves once a patch), and a failure just means less
// data: the advisor still works from the player's own matches.
import { isRealChampionId } from "./champions";
import { invoke } from "@tauri-apps/api/core";
import { parseOpggTree } from "./externalProfile";
import { loadGameData } from "./gameData";
import { opggChampionName } from "./leaderboards";
import type { Lane } from "./laneMeta";

export type OpggPosition = "top" | "jungle" | "mid" | "adc" | "support";

export const LANE_TO_OPGG: Record<Lane, OpggPosition> = {
  top: "top",
  jungle: "jungle",
  middle: "mid",
  bottom: "adc",
  utility: "support",
};
const SR_LANES: Lane[] = ["top", "jungle", "middle", "bottom", "utility"];

export interface LaneMetaEntry {
  championId: number;
  /** 1 = OP … 5 = weak. */
  tier: number;
  rank: number;
  winRate: number;
  pickRate: number;
  /** Share of the champion's games played in this lane (0..1). */
  roleRate: number;
  /** Considered unplayable in this lane. */
  isRip: boolean;
  games: number;
}

export interface MatchupEntry {
  championId: number;
  /** The first champion's win rate in this pairing (0..1). */
  winRate: number;
  games: number;
}

/** Head to head for one enemy champion in its lane. */
export interface CounterData {
  /** Champions that beat it: their win rate against it. */
  beatenBy: MatchupEntry[];
  /** Champions it beats: its win rate against them. */
  beats: MatchupEntry[];
}

export interface SynergyEntry {
  championId: number;
  /** Win rate of the pair (0..1). */
  winRate: number;
  games: number;
}

type Node = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const asNodes = (v: unknown): Node[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Node[]) : []);

/** Session cache: one promise per request, dropped again if it fails so a later try can work. */
const cache = new Map<string, Promise<unknown>>();
export function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load().catch((e) => {
      cache.delete(key);
      throw e;
    });
    cache.set(key, p);
  }
  return p;
}

/** English champion names (OP.GG's MCP speaks English) by id, and ids by a loose name key. */
const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
export function englishChampions(): Promise<{ byId: Map<number, string>; byKey: Map<string, number> }> {
  return cached("english", async () => {
    const list = await loadGameData<{ id: number; name: string }[]>("champion-summary.json", "en");
    const byId = new Map<number, string>();
    const byKey = new Map<string, number>();
    for (const c of list) {
      // Mode copies share the name; the last one would take the real champion's place.
      if (!isRealChampionId(c.id)) continue;
      byId.set(c.id, c.name);
      byKey.set(nameKey(c.name), c.id);
    }
    return { byId, byKey };
  });
}

export function fetchLaneMeta(lane: Lane): Promise<Map<number, LaneMetaEntry>> {
  const position = LANE_TO_OPGG[lane];
  return cached(`meta:${position}`, async () => {
    const [text, english] = await Promise.all([invoke<string>("opgg_lane_meta", { position }), englishChampions()]);
    const root = parseOpggTree(text) as Node | null;
    const rows = asNodes(((root?.data as Node | undefined)?.positions as Node | undefined)?.[position]);
    const out = new Map<number, LaneMetaEntry>();
    for (const r of rows) {
      const id = english.byKey.get(nameKey(String(r.champion ?? "")));
      if (!id) continue;
      out.set(id, {
        championId: id,
        tier: num(r.tier) || 5,
        rank: num(r.rank),
        winRate: num(r.win_rate),
        pickRate: num(r.pick_rate),
        roleRate: num(r.role_rate),
        isRip: r.is_rip === true,
        games: num(r.play),
      });
    }
    if (out.size === 0) throw new Error("empty lane meta");
    return out;
  });
}

/** Every lane's tier list (lanes that fail to load are left out). */
export async function fetchAllLaneMeta(): Promise<Map<Lane, Map<number, LaneMetaEntry>>> {
  const out = new Map<Lane, Map<number, LaneMetaEntry>>();
  await Promise.all(
    SR_LANES.map((lane) =>
      fetchLaneMeta(lane)
        .then((m) => void out.set(lane, m))
        .catch(() => undefined),
    ),
  );
  return out;
}

function matchups(rows: unknown): MatchupEntry[] {
  return asNodes(rows)
    .map((r) => ({ championId: num(r.champion_id), winRate: num(r.win_rate), games: num(r.play) }))
    .filter((m) => m.championId > 0 && m.winRate > 0);
}

export function fetchCounters(championId: number, lane: Lane): Promise<CounterData> {
  const position = LANE_TO_OPGG[lane];
  return cached(`counters:${championId}:${position}`, async () => {
    const english = await englishChampions();
    const name = english.byId.get(championId);
    if (!name) throw new Error("unknown champion");
    const text = await invoke<string>("opgg_champion_counters", { champion: opggChampionName(name), position });
    const data = (parseOpggTree(text) as Node | null)?.data as Node | undefined;
    return { beatenBy: matchups(data?.weak_counters), beats: matchups(data?.strong_counters) };
  });
}

export function fetchSynergies(championId: number, lane: Lane, partnerLane: Lane): Promise<SynergyEntry[]> {
  const my = LANE_TO_OPGG[lane];
  const partner = LANE_TO_OPGG[partnerLane];
  return cached(`synergy:${championId}:${my}:${partner}`, async () => {
    const english = await englishChampions();
    const name = english.byId.get(championId);
    if (!name) throw new Error("unknown champion");
    const text = await invoke<string>("opgg_champion_synergies", {
      champion: opggChampionName(name),
      myPosition: my,
      synergyPosition: partner,
    });
    const data = (parseOpggTree(text) as Node | null)?.data as Node | undefined;
    return asNodes(data?.synergies)
      .map((r) => ({ championId: num(r.synergy_champion_id), winRate: num(r.win_rate), games: num(r.play) }))
      .filter((s) => s.championId > 0 && s.winRate > 0);
  });
}

/**
 * The client hides the enemy team's lanes, so each enemy gets the lane it is most often played in,
 * one lane each: the assignment with the highest total share of games (5 champions: 120 orders).
 * Champions with no data in any lane keep `null`.
 */
export function guessLanes(championIds: number[], meta: Map<Lane, Map<number, LaneMetaEntry>>, taken: Lane[] = []): Map<number, Lane | null> {
  const ids = championIds.filter((id) => id > 0).slice(0, 5);
  const lanes = SR_LANES.filter((l) => !taken.includes(l));
  const rate = (id: number, lane: Lane) => meta.get(lane)?.get(id)?.roleRate ?? 0;
  let best: { total: number; pick: (Lane | null)[] } = { total: -1, pick: ids.map(() => null) };
  const used = new Set<Lane>();
  const pick: (Lane | null)[] = [];
  const walk = (i: number, total: number) => {
    if (i === ids.length) {
      if (total > best.total) best = { total, pick: [...pick] };
      return;
    }
    let placed = false;
    for (const lane of lanes) {
      if (used.has(lane)) continue;
      placed = true;
      used.add(lane);
      pick.push(lane);
      walk(i + 1, total + rate(ids[i]!, lane));
      pick.pop();
      used.delete(lane);
    }
    // More champions than free lanes: this one stays unplaced.
    if (!placed) {
      pick.push(null);
      walk(i + 1, total);
      pick.pop();
    }
  };
  walk(0, 0);
  const out = new Map<number, Lane | null>();
  ids.forEach((id, i) => out.set(id, best.pick[i] && rate(id, best.pick[i]!) > 0 ? best.pick[i]! : null));
  return out;
}
