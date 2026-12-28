// OP.GG's profile page, read from what it sends the browser.
import type { MatchDetail, MatchGame, RankedQueue } from "@/lib/types";
import { DIV_ROMAN, ROMAN_NUM, canonicalPlatform, externalPuuid, platformToOpggRegion, stableGameId } from "@/lib/external/regions";
import type { AverageTierInfo, ExternalProfile, LpHistoryPoint, PreviousSeasonBadge, PreviousSeasonPeak } from "@/lib/external/types";
import { deduplicatePreviousSeasons, hadAccountBeforeRiotIds, opggSeasonLabel } from "@/lib/external/seasons";
import { parseTimestampMs } from "@/lib/external/lpSeries";

export interface OpggNode {
  __type: string;
  [key: string]: unknown;
}
function isOpggNode(v: unknown, typeName?: string): v is OpggNode {
  return typeof v === "object" && v !== null && !Array.isArray(v) && (typeName === undefined || (v as OpggNode).__type === typeName);
}
/**
 * Parse OP.GG Public MCP's typed-constructor text payload:
 *   class Foo: bar,baz
 *   Foo("x", [Bar(1)])
 */
export function parseOpggTree(text: string): unknown {
  if (!text || !text.trim()) return null;
  const schema = new Map<string, string[]>();
  const lines = text.split(/\r?\n/);
  const bodyLines: string[] = [];
  for (const line of lines) {
    const m = /^class\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$/.exec(line.trim());
    if (m) {
      const fields = m[2]!
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);
      schema.set(m[1]!, fields);
    } else if (line.trim()) {
      bodyLines.push(line);
    }
  }
  const src = bodyLines.join("\n").trim();
  if (!src) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < src.length && /\s/.test(src[pos]!)) pos++;
  };

  const parseString = (): string => {
    pos++; // opening quote
    let out = "";
    while (pos < src.length) {
      const ch = src[pos++]!;
      if (ch === '"') return out;
      if (ch === "\\" && pos < src.length) {
        const esc = src[pos++]!;
        if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else out += esc;
      } else {
        out += ch;
      }
    }
    return out;
  };

  const parseIdentOrLiteral = (): string => {
    const start = pos;
    while (pos < src.length && /[A-Za-z0-9_.-]/.test(src[pos]!)) pos++;
    return src.slice(start, pos);
  };

  const parseValue = (): unknown => {
    skipWs();
    if (pos >= src.length) return undefined;
    const ch = src[pos]!;
    if (ch === '"') return parseString();
    if (ch === "[") {
      pos++;
      const arr: unknown[] = [];
      while (pos < src.length) {
        skipWs();
        if (src[pos] === "]") {
          pos++;
          return arr;
        }
        const v = parseValue();
        arr.push(v);
        skipWs();
        if (src[pos] === ",") pos++;
        else if (src[pos] === "]") {
          pos++;
          return arr;
        } else break;
      }
      return arr;
    }
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const tok = parseIdentOrLiteral();
      const num = Number(tok);
      return Number.isFinite(num) ? num : tok;
    }
    const ident = parseIdentOrLiteral();
    if (!ident) return undefined;
    skipWs();
    if (src[pos] === "(") {
      pos++;
      const args: unknown[] = [];
      while (pos < src.length) {
        skipWs();
        if (src[pos] === ")") {
          pos++;
          break;
        }
        args.push(parseValue());
        skipWs();
        if (src[pos] === ",") pos++;
        else if (src[pos] === ")") {
          pos++;
          break;
        } else break;
      }
      const fields = schema.get(ident) ?? [];
      const obj: OpggNode = { __type: ident };
      for (let i = 0; i < args.length; i++) {
        const key = fields[i] ?? `_${i}`;
        obj[key] = args[i];
      }
      return obj;
    }
    if (ident === "null") return null;
    if (ident === "true") return true;
    if (ident === "false") return false;
    return ident;
  };

  try {
    const root = parseValue();
    return root === undefined ? null : root;
  } catch {
    return null;
  }
}
function parseOpggLpHistories(rawList: unknown, targetQueue: "solo" | "flex" = "solo"): LpHistoryPoint[] | undefined {
  if (!Array.isArray(rawList) || rawList.length === 0) return undefined;
  const points: LpHistoryPoint[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawGt = rec.game_type ?? rec.queue_type ?? rec.type;
    const gt = typeof rawGt === "string" ? rawGt.trim().toUpperCase() : "";
    const isExplicitSolo = gt === "SOLORANKED" || gt === "RANKED_SOLO_5X5" || gt === "SOLO";
    const isExplicitFlex = gt === "FLEXRANKED" || gt === "RANKED_FLEX_SR" || gt === "FLEX";
    let queueVerified = false;
    if (targetQueue === "flex") {
      if (isExplicitFlex) queueVerified = true;
      else if (gt !== "") continue;
    } else {
      if (isExplicitSolo) queueVerified = true;
      else if (gt !== "") continue;
    }
    const ti =
      rec.tier_info && typeof rec.tier_info === "object" && !Array.isArray(rec.tier_info)
        ? (rec.tier_info as Record<string, unknown>)
        : rec;
    const tier = normalizeTierName(ti.tier);
    if (!tier) continue;
    const ts = parseTimestampMs(rec.created_at ?? rec.updated_at ?? rec.timestamp ?? ti.created_at);
    if (ts <= 0) continue;
    const seasonId = typeof rec.season_id === "number" ? rec.season_id : undefined;
    points.push({
      timestamp: ts,
      tier,
      division: normalizeDivision(ti.division, tier),
      lp: typeof ti.lp === "number" ? ti.lp : 0,
      seasonId,
      seasonLabel: seasonId !== undefined ? opggSeasonLabel(seasonId) : undefined,
      estimated: false,
      queueVerified,
    });
  }
  if (!points.length) return undefined;
  points.sort((a, b) => a.timestamp - b.timestamp);
  return points;
}
export function normalizeTierName(tier: unknown): string {
  return typeof tier === "string" ? tier.trim().toUpperCase() : "";
}
export function normalizeDivision(div: unknown, tier: string): string {
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier)) return "";
  if (typeof div === "number") return DIV_ROMAN[div] ?? "";
  if (typeof div === "string") {
    const up = div.trim().toUpperCase();
    if (ROMAN_NUM[up]) return up;
    const n = Number(up);
    if (DIV_ROMAN[n]) return DIV_ROMAN[n]!;
  }
  return "";
}
export function extractIconFromUrl(url: unknown): number {
  if (typeof url !== "string") return 29;
  const m = /profileIcon(\d+)/i.exec(url);
  return m ? Number(m[1]) || 29 : 29;
}
export function parseOpggProfile(
  rawText: string,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  const tree = parseOpggTree(rawText);
  if (!isOpggNode(tree)) return null;
  const data = isOpggNode(tree.data) ? tree.data : null;
  const summoner = data && isOpggNode(data.summoner) ? data.summoner : isOpggNode(tree, "Summoner") ? tree : null;
  if (!summoner) return null;

  const gameName = typeof summoner.game_name === "string" && summoner.game_name ? summoner.game_name : fallback.gameName;
  const tagLine = typeof summoner.tagline === "string" && summoner.tagline ? summoner.tagline : fallback.tagLine;
  const puuid = typeof summoner.puuid === "string" && summoner.puuid ? summoner.puuid : externalPuuid(gameName, tagLine);
  const profileIconId = extractIconFromUrl(summoner.profile_image_url);
  const summonerLevel = typeof summoner.level === "number" ? summoner.level : 0;

  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  if (Array.isArray(summoner.league_stats)) {
    for (const ls of summoner.league_stats) {
      if (!isOpggNode(ls)) continue;
      const gt = String(ls.game_type ?? "").toUpperCase();
      const ti = isOpggNode(ls.tier_info) ? ls.tier_info : null;
      const mr = isOpggNode(ls.match_record) ? ls.match_record : null;
      const tier = normalizeTierName(ti?.tier);
      const rawWin = typeof ls.win === "number" ? ls.win : 0;
      const rawLose = typeof ls.lose === "number" ? ls.lose : 0;
      const mrWin = mr && typeof mr.win === "number" ? mr.win : 0;
      const mrLose = mr && typeof mr.lose === "number" ? mr.lose : 0;
      const q: RankedQueue = {
        queueType: gt === "FLEXRANKED" ? "RANKED_FLEX_SR" : gt === "SOLORANKED" ? "RANKED_SOLO_5x5" : gt,
        tier,
        division: tier ? normalizeDivision(ti?.division, tier) : "",
        leaguePoints: typeof ti?.lp === "number" ? ti.lp : 0,
        wins: rawWin > 0 ? rawWin : mrWin,
        losses: rawLose > 0 ? rawLose : mrLose,
        isProvisional: false,
      };
      if (gt === "SOLORANKED") soloQueue = q;
      else if (gt === "FLEXRANKED") flexQueue = q;
    }
  }

  const seasonList: PreviousSeasonBadge[] = [];
  const flexSeasonList: PreviousSeasonBadge[] = [];
  const extractSeasonBadge = (seasonId: number, entry: OpggNode): PreviousSeasonBadge | null => {
    if (!isOpggNode(entry.rank_info)) return null;
    const ri = entry.rank_info;
    const tier = normalizeTierName(ri.tier);
    if (!tier) return null;
    const ts = parseTimestampMs(ri.created_at);
    let peak: PreviousSeasonPeak | undefined;
    if (isOpggNode(entry.high_rank_info)) {
      const hi = entry.high_rank_info;
      const hiTier = normalizeTierName(hi.tier);
      if (hiTier) {
        const hiTs = parseTimestampMs(hi.created_at);
        peak = {
          tier: hiTier,
          division: normalizeDivision(hi.division, hiTier),
          lp: typeof hi.lp === "number" ? hi.lp : 0,
          timestamp: hiTs > 0 ? hiTs : undefined,
        };
      }
    }
    return {
      seasonId,
      label: opggSeasonLabel(seasonId),
      tier,
      division: normalizeDivision(ri.division, tier),
      lp: typeof ri.lp === "number" ? ri.lp : 0,
      timestamp: ts > 0 ? ts : undefined,
      ...(peak ? { peak } : {}),
    };
  };
  if (Array.isArray(summoner.previous_season_tiers)) {
    for (const pst of summoner.previous_season_tiers) {
      if (!isOpggNode(pst) || typeof pst.season_id !== "number") continue;
      const entries = Array.isArray(pst.rank_entries) ? pst.rank_entries : [];
      const solo = entries.find((e) => isOpggNode(e) && String(e.game_type ?? "").toUpperCase() === "SOLORANKED");
      const untyped = entries.find((e) => isOpggNode(e) && !e.game_type && isOpggNode(e.rank_info));
      const soloEntry = solo ?? untyped;
      if (isOpggNode(soloEntry)) {
        const b = extractSeasonBadge(pst.season_id, soloEntry);
        if (b) seasonList.push(b);
      }
      const flexEntry = entries.find((e) => isOpggNode(e) && String(e.game_type ?? "").toUpperCase() === "FLEXRANKED");
      if (isOpggNode(flexEntry)) {
        const b = extractSeasonBadge(pst.season_id, flexEntry);
        if (b) flexSeasonList.push(b);
      }
    }
  }
  if (Array.isArray(summoner.previous_seasons)) {
    const seenIds = new Set(seasonList.map((s) => s.seasonId));
    for (const ps of summoner.previous_seasons) {
      if (!isOpggNode(ps) || typeof ps.season_id !== "number") continue;
      const ti = isOpggNode(ps.tier_info) ? ps.tier_info : null;
      const tier = normalizeTierName(ti?.tier);
      if (!tier || seenIds.has(ps.season_id)) continue;
      seenIds.add(ps.season_id);
      seasonList.push({
        seasonId: ps.season_id,
        label: opggSeasonLabel(ps.season_id),
        tier,
        division: normalizeDivision(ti?.division, tier),
        lp: typeof ti?.lp === "number" ? ti.lp : 0,
      });
    }
  }

  let currentSeasonHigh: LpHistoryPoint | undefined;
  let flexSeasonHigh: LpHistoryPoint | undefined;
  if (isOpggNode(summoner.current_season_high_tiers) && Array.isArray(summoner.current_season_high_tiers.rank_entries)) {
    for (const entry of summoner.current_season_high_tiers.rank_entries) {
      if (!isOpggNode(entry) || !isOpggNode(entry.high_rank_info)) continue;
      const gt = String(entry.game_type ?? "").toUpperCase();
      const hi = entry.high_rank_info;
      const tier = normalizeTierName(hi.tier);
      if (!tier) continue;
      const pt: LpHistoryPoint = {
        timestamp: parseTimestampMs(hi.created_at),
        tier,
        division: normalizeDivision(hi.division, tier),
        lp: typeof hi.lp === "number" ? hi.lp : 0,
        seasonLabel: "Current",
        isPeak: true,
        estimated: false,
        queueVerified: true,
      };
      if (gt === "SOLORANKED" && !currentSeasonHigh) currentSeasonHigh = pt;
      else if (gt === "FLEXRANKED" && !flexSeasonHigh) flexSeasonHigh = pt;
    }
  }

  const previousNames: string[] = [];
  if (typeof summoner.name === "string" && summoner.name.trim() && hadAccountBeforeRiotIds(seasonList)) {
    const legacy = summoner.name.trim();
    if (legacy.toLowerCase() !== gameName.trim().toLowerCase()) {
      previousNames.push(legacy);
    }
  }

  const previousSeasons = deduplicatePreviousSeasons(seasonList);
  const flexPreviousSeasons = deduplicatePreviousSeasons(flexSeasonList);
  const lpHistory = parseOpggLpHistories(summoner.lp_histories, "solo");
  const flexLpHistory = parseOpggLpHistories(summoner.lp_histories, "flex");
  const platformId = canonicalPlatform(fallback.platformId);

  return {
    source: "opgg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid,
    profileIconId,
    summonerLevel,
    soloQueue,
    flexQueue,
    previousSeasons,
    ...(flexPreviousSeasons.length ? { flexPreviousSeasons } : {}),
    ...(lpHistory ? { lpHistory } : {}),
    ...(flexLpHistory ? { flexLpHistory } : {}),
    ...(currentSeasonHigh ? { currentSeasonHigh } : {}),
    ...(flexSeasonHigh ? { flexSeasonHigh } : {}),
    ...(previousNames.length ? { previousNames } : {}),
  };
}
const TIER_SCORE: Record<string, number> = {
  IRON: 0,
  BRONZE: 4,
  SILVER: 8,
  GOLD: 12,
  PLATINUM: 16,
  EMERALD: 20,
  DIAMOND: 24,
  MASTER: 28,
  GRANDMASTER: 31,
  CHALLENGER: 34,
};
const SCORE_TO_TIER: { min: number; tier: string }[] = [
  { min: 34, tier: "CHALLENGER" },
  { min: 31, tier: "GRANDMASTER" },
  { min: 28, tier: "MASTER" },
  { min: 24, tier: "DIAMOND" },
  { min: 20, tier: "EMERALD" },
  { min: 16, tier: "PLATINUM" },
  { min: 12, tier: "GOLD" },
  { min: 8, tier: "SILVER" },
  { min: 4, tier: "BRONZE" },
  { min: 0, tier: "IRON" },
];
export function computeAverageTier(entries: { tier: string; division: string }[]): AverageTierInfo | undefined {
  const scores: number[] = [];
  for (const e of entries) {
    const tier = normalizeTierName(e.tier);
    const base = TIER_SCORE[tier];
    if (base === undefined) continue;
    const divNum = ROMAN_NUM[e.division] ?? (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier) ? 1 : 2);
    const step = ["MASTER", "GRANDMASTER", "CHALLENGER"].includes(tier) ? 0 : 4 - divNum;
    scores.push(base + step);
  }
  if (!scores.length) return undefined;
  const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  const hit = SCORE_TO_TIER.find((s) => avg >= s.min) ?? { min: 0, tier: "IRON" };
  if (["MASTER", "GRANDMASTER", "CHALLENGER"].includes(hit.tier)) {
    return { tier: hit.tier, division: "", matchCount: scores.length };
  }
  const offset = Math.max(0, Math.min(3, avg - hit.min));
  return {
    tier: hit.tier,
    division: DIV_ROMAN[4 - offset] ?? "IV",
    matchCount: scores.length,
  };
}
export function mapOpggQueue(gameMap: string, gameType: string): { queueId: number; gameMode: string; mapId: number } {
  const gm = gameMap.toUpperCase();
  const gt = gameType.toUpperCase();
  if (gm.includes("CHERRY") || gt.includes("ARENA")) return { queueId: 1700, gameMode: "CHERRY", mapId: 30 };
  if (gt.includes("MAYHEM") || gt.includes("KIWI")) return { queueId: 2400, gameMode: "KIWI", mapId: 12 };
  if (gm.includes("ARAM") || gm.includes("HOWLING") || gt === "ARAM") return { queueId: 450, gameMode: "ARAM", mapId: 12 };
  if (gt.includes("URF")) return { queueId: 900, gameMode: "URF", mapId: 11 };
  if (gt === "SOLORANKED" || gt.includes("SOLO")) return { queueId: 420, gameMode: "CLASSIC", mapId: 11 };
  if (gt === "FLEXRANKED" || gt.includes("FLEX")) return { queueId: 440, gameMode: "CLASSIC", mapId: 11 };
  if (gt.includes("SWIFT") || gt.includes("QUICK")) return { queueId: 480, gameMode: "SWIFTPLAY", mapId: 11 };
  if (gt.includes("BLIND")) return { queueId: 430, gameMode: "CLASSIC", mapId: 11 };
  return { queueId: 400, gameMode: "CLASSIC", mapId: 11 };
}
export function mapOpggPosition(pos: unknown): string {
  const p = typeof pos === "string" ? pos.trim().toUpperCase() : "";
  if (p === "MID") return "MIDDLE";
  if (p === "ADC" || p === "BOT") return "BOTTOM";
  if (p === "SUPPORT" || p === "SUP") return "UTILITY";
  if (["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"].includes(p)) return p;
  return "";
}
export function parseOpggMatches(
  rawText: string,
  focus: { puuid?: string; gameName: string; tagLine: string; platformId: string },
): { items: { game: MatchGame; detail: MatchDetail }[]; averageEnemyTier?: AverageTierInfo } {
  const tree = parseOpggTree(rawText);
  if (!isOpggNode(tree)) return { items: [] };
  const data = isOpggNode(tree.data) ? tree.data : null;
  const list = data && Array.isArray(data.game_history) ? data.game_history : [];
  const items: { game: MatchGame; detail: MatchDetail }[] = [];
  const avgTiers: { tier: string; division: string }[] = [];
  const platformId = canonicalPlatform(focus.platformId);
  const focusName = focus.gameName.trim().toLowerCase();
  const focusTag = focus.tagLine.trim().toLowerCase();

  for (const gh of list) {
    if (!isOpggNode(gh)) continue;
    const rawId = typeof gh.id === "string" || typeof gh.id === "number" ? gh.id : "";
    if (!rawId) continue;
    const createdMs = typeof gh.created_at === "string" ? Date.parse(gh.created_at) : 0;
    if (!Number.isFinite(createdMs) || createdMs <= 0) continue;
    const gameId = stableGameId(rawId);
    const { queueId, gameMode, mapId } = mapOpggQueue(String(gh.game_map ?? ""), String(gh.game_type ?? ""));
    const durationSec = typeof gh.game_length_second === "number" ? gh.game_length_second : 0;

    if (isOpggNode(gh.average_tier_info)) {
      const t = normalizeTierName(gh.average_tier_info.tier);
      if (t) avgTiers.push({ tier: t, division: normalizeDivision(gh.average_tier_info.division, t) });
    }

    const rawParts = Array.isArray(gh.participants) ? gh.participants : [];
    if (!rawParts.length) continue;

    const teamWins = new Map<number, boolean>();
    if (Array.isArray(gh.teams)) {
      for (const tm of gh.teams) {
        if (!isOpggNode(tm) || !isOpggNode(tm.game_stat)) continue;
        const tid = String(tm.key ?? "").toUpperCase() === "RED" ? 200 : 100;
        teamWins.set(tid, !!tm.game_stat.is_win);
      }
    }

    const participants: MatchDetail["participants"] = [];
    const participantIdentities: MatchDetail["participantIdentities"] = [];
    let focusIndex = -1;

    rawParts.forEach((rp, idx) => {
      if (!isOpggNode(rp)) return;
      const pid = idx + 1;
      const sum = isOpggNode(rp.summoner) ? rp.summoner : null;
      const pName = typeof sum?.game_name === "string" ? sum.game_name : "";
      const pTag = typeof sum?.tagline === "string" ? sum.tagline : "";
      const pPuuid = typeof sum?.puuid === "string" && sum.puuid ? sum.puuid : externalPuuid(pName, pTag);
      const teamId = String(rp.team_key ?? "").toUpperCase() === "RED" ? 200 : 100;
      const st = isOpggNode(rp.stats) ? rp.stats : null;
      const rawItems = Array.isArray(rp.items) ? rp.items.map((x) => Number(x) || 0) : [];
      const rune = isOpggNode(rp.rune) ? rp.rune : null;
      const spells = Array.isArray(rp.spells) ? rp.spells.map((x) => Number(x) || 0) : [];
      const win =
        String(st?.result ?? "").toUpperCase() === "WIN"
          ? true
          : String(st?.result ?? "").toUpperCase() === "LOSE"
            ? false
            : (teamWins.get(teamId) ?? false);
      const multi = typeof st?.largest_multi_kill === "number" ? st.largest_multi_kill : 0;

      if (
        focusIndex < 0 &&
        ((focus.puuid && pPuuid === focus.puuid) ||
          (pName.toLowerCase() === focusName && (!focusTag || pTag.toLowerCase() === focusTag)))
      ) {
        focusIndex = participants.length;
      }

      participants.push({
        participantId: pid,
        teamId,
        championId: typeof rp.champion_id === "number" ? rp.champion_id : 0,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: {
          win,
          kills: Number(st?.kill) || 0,
          deaths: Number(st?.death) || 0,
          assists: Number(st?.assist) || 0,
          totalMinionsKilled: Number(st?.minion_kill) || 0,
          neutralMinionsKilled: Number(st?.neutral_minion_kill) || 0,
          goldEarned: Number(st?.gold_earned) || 0,
          totalDamageDealtToChampions: Number(st?.total_damage_dealt_to_champions) || 0,
          visionScore: (Number(st?.ward_place) || 0) + (Number(st?.vision_wards_bought_in_game) || 0),
          champLevel: Number(st?.champion_level) || 1,
          item0: rawItems[0] ?? 0,
          item1: rawItems[1] ?? 0,
          item2: rawItems[2] ?? 0,
          item3: rawItems[3] ?? 0,
          item4: rawItems[4] ?? 0,
          item5: rawItems[5] ?? 0,
          item6: rawItems[6] ?? 0,
          perk0: Number(rune?.primary_rune_id) || 0,
          perkPrimaryStyle: Number(rune?.primary_page_id) || 0,
          perkSubStyle: Number(rune?.secondary_page_id) || 0,
          teamId,
          teamPosition: mapOpggPosition(rp.position),
          tripleKills: multi === 3 ? 1 : 0,
          quadraKills: multi === 4 ? 1 : 0,
          pentaKills: multi >= 5 ? 1 : 0,
        },
      });
      participantIdentities.push({
        participantId: pid,
        player: {
          puuid: pPuuid,
          gameName: pName,
          tagLine: pTag,
          profileIcon: extractIconFromUrl(sum?.profile_image_url),
          platformId,
        },
      });
    });

    // Without the player in it, the first row would be somebody else's numbers.
    if (!participants.length || (focusIndex < 0 && participants.length > 1)) continue;
    const mine = participants[focusIndex >= 0 ? focusIndex : 0]!;
    const detail: MatchDetail = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      queueId,
      gameMode,
      platformId,
      participants,
      participantIdentities,
    };
    const game: MatchGame = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      gameMode,
      queueId,
      mapId,
      platformId,
      participants: [
        {
          championId: mine.championId,
          spell1Id: mine.spell1Id ?? 0,
          spell2Id: mine.spell2Id ?? 0,
          stats: mine.stats,
        },
      ],
    };
    items.push({ game, detail });
  }

  return { items, averageEnemyTier: computeAverageTier(avgTiers) };
}
