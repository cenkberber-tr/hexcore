// OP.GG's newer interface: profile and games.
import { invoke } from "@tauri-apps/api/core";
import type { MatchDetail, MatchGame, RankedQueue } from "@/lib/types";
import { canonicalPlatform, externalPuuid, platformToOpggRegion, stableGameId } from "@/lib/external/regions";
import type { AverageTierInfo, ExternalProfile, PreviousSeasonBadge } from "@/lib/external/types";
import { deduplicatePreviousSeasons, hadAccountBeforeRiotIds, opggSeasonLabel } from "@/lib/external/seasons";
import { computeAverageTier, extractIconFromUrl, mapOpggPosition, mapOpggQueue, normalizeDivision, normalizeTierName } from "@/lib/external/opggPage";

export interface OpggV3ProfileJson {
  puuid?: string;
  game_name?: string;
  tagline?: string;
  name?: string | null;
  profile_image_url?: string;
  level?: number;
  updated_at?: string;
  renewable_at?: string;
  previous_seasons?: {
    season_id?: number;
    tier_info?: { tier?: string; division?: number | string; lp?: number } | null;
  }[];
  league_stats?: {
    game_type?: string;
    tier_info?: { tier?: string; division?: number | string; lp?: number } | null;
    win?: number | null;
    lose?: number | null;
    match_record?: { play?: number | null; win?: number | null; lose?: number | null } | null;
  }[];
}
/** Riot IDs alike but for their case and spaces ("I" and "ı" count as one letter). */
const sameName = (a: string, b: string) => {
  const plain = (x: string) => x.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
  return plain(a) === plain(b);
};
/** OP.GG's profile of a Riot ID; null when its search only knows others with a similar name. */
export async function opggPlayer(region: string, gameName: string, tagLine: string): Promise<OpggV3ProfileJson | null> {
  const raw = await invoke<OpggV3ProfileJson | null>("opgg_v3_profile", { region, gameName, tagLine });
  if (raw?.game_name && !(sameName(raw.game_name, gameName) && sameName(raw.tagline ?? "", tagLine))) return null;
  return raw;
}
export function normalizeOpggV3Profile(
  raw: unknown,
  fallback: { gameName: string; tagLine: string; platformId: string },
): ExternalProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as OpggV3ProfileJson;
  const gameName = s.game_name || fallback.gameName;
  const tagLine = s.tagline || fallback.tagLine;
  const platformId = canonicalPlatform(fallback.platformId);
  const puuid = s.puuid || externalPuuid(gameName, tagLine);

  let soloQueue: RankedQueue | undefined;
  let flexQueue: RankedQueue | undefined;
  for (const ls of s.league_stats ?? []) {
    const gt = String(ls?.game_type ?? "").toUpperCase();
    const ti = ls?.tier_info;
    const tier = normalizeTierName(ti?.tier);
    const rawWin = typeof ls?.win === "number" ? ls.win : 0;
    const rawLose = typeof ls?.lose === "number" ? ls.lose : 0;
    const mrWin = typeof ls?.match_record?.win === "number" ? ls.match_record.win : 0;
    const mrLose = typeof ls?.match_record?.lose === "number" ? ls.match_record.lose : 0;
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

  const rawSeasons: PreviousSeasonBadge[] = [];
  for (const ps of s.previous_seasons ?? []) {
    if (!ps?.season_id) continue;
    const tier = normalizeTierName(ps.tier_info?.tier);
    if (!tier) continue;
    rawSeasons.push({
      seasonId: ps.season_id,
      label: opggSeasonLabel(ps.season_id),
      tier,
      division: normalizeDivision(ps.tier_info?.division, tier),
      lp: typeof ps.tier_info?.lp === "number" ? ps.tier_info.lp : 0,
    });
  }

  const previousNames: string[] = [];
  if (typeof s.name === "string" && s.name.trim() && hadAccountBeforeRiotIds(rawSeasons)) {
    const legacy = s.name.trim();
    if (legacy.toLowerCase() !== gameName.trim().toLowerCase()) {
      previousNames.push(legacy);
    }
  }

  return {
    source: "opgg",
    gameName,
    tagLine,
    platformId,
    region: platformToOpggRegion(platformId),
    puuid,
    profileIconId: extractIconFromUrl(s.profile_image_url),
    summonerLevel: typeof s.level === "number" ? s.level : 0,
    soloQueue,
    flexQueue,
    previousSeasons: deduplicatePreviousSeasons(rawSeasons),
    ...(previousNames.length ? { previousNames } : {}),
    updatedAt: typeof s.updated_at === "string" ? s.updated_at : undefined,
    renewableAt: typeof s.renewable_at === "string" ? s.renewable_at : undefined,
  };
}
export interface OpggV3GameJson {
  id?: string | number;
  created_at?: string;
  game_map?: string;
  game_type?: string;
  queue_id?: number;
  game_length_second?: number;
  average_tier_info?: { tier?: string; division?: number | string } | null;
  teams?: { key?: string; game_stat?: { is_win?: boolean } }[];
  participants?: {
    participant_id?: number;
    champion_id?: number;
    team_key?: string;
    position?: string;
    items?: number[];
    trinket_item?: number;
    role_bound_item?: number;
    spells?: number[];
    rune?: { primary_page_id?: number; primary_rune_id?: number; secondary_page_id?: number } | null;
    summoner?: {
      puuid?: string;
      game_name?: string;
      tagline?: string;
      name?: string;
      profile_image_url?: string;
    } | null;
    stats?: {
      champion_level?: number;
      kill?: number;
      death?: number;
      assist?: number;
      minion_kill?: number;
      neutral_minion_kill?: number;
      gold_earned?: number;
      total_damage_dealt_to_champions?: number;
      damage_dealt_to_turrets?: number;
      turret_kill?: number;
      vision_score?: number;
      ward_place?: number;
      vision_wards_bought_in_game?: number;
      largest_multi_kill?: number;
      result?: string;
    } | null;
  }[];
}
export function normalizeOpggV3Games(
  raw: unknown,
  focus: { puuid?: string; gameName: string; tagLine: string; platformId: string },
): { items: { game: MatchGame; detail: MatchDetail }[]; averageEnemyTier?: AverageTierInfo; lastCreatedAt?: string } {
  if (!Array.isArray(raw)) return { items: [] };
  const items: { game: MatchGame; detail: MatchDetail }[] = [];
  const avgTiers: { tier: string; division: string }[] = [];
  const platformId = canonicalPlatform(focus.platformId);
  const focusName = focus.gameName.trim().toLowerCase();
  const focusTag = focus.tagLine.trim().toLowerCase();
  let lastCreatedAt: string | undefined;

  for (const gh of raw as OpggV3GameJson[]) {
    if (!gh?.id || !gh.created_at) continue;
    const createdMs = Date.parse(gh.created_at);
    if (!Number.isFinite(createdMs) || createdMs <= 0) continue;
    lastCreatedAt = gh.created_at;

    const gameId = stableGameId(gh.id);
    const mappedQ = mapOpggQueue(String(gh.game_map ?? ""), String(gh.game_type ?? ""));
    const queueId = typeof gh.queue_id === "number" && gh.queue_id > 0 ? gh.queue_id : mappedQ.queueId;
    const durationSec = typeof gh.game_length_second === "number" ? gh.game_length_second : 0;

    if (gh.average_tier_info?.tier) {
      const t = normalizeTierName(gh.average_tier_info.tier);
      if (t) avgTiers.push({ tier: t, division: normalizeDivision(gh.average_tier_info.division, t) });
    }

    const rawParts = gh.participants ?? [];
    if (!rawParts.length) continue;

    const teamWins = new Map<number, boolean>();
    for (const tm of gh.teams ?? []) {
      if (!tm?.game_stat) continue;
      teamWins.set(String(tm.key ?? "").toUpperCase() === "RED" ? 200 : 100, !!tm.game_stat.is_win);
    }

    const participants: MatchDetail["participants"] = [];
    const participantIdentities: MatchDetail["participantIdentities"] = [];
    let focusIndex = -1;

    rawParts.forEach((rp, idx) => {
      const pid = rp.participant_id ?? idx + 1;
      const sum = rp.summoner;
      const pName = sum?.game_name || "";
      const pTag = sum?.tagline || "";
      const pPuuid = sum?.puuid || externalPuuid(pName, pTag);
      const teamId = String(rp.team_key ?? "").toUpperCase() === "RED" ? 200 : 100;
      const st = rp.stats;
      const rawItems = (rp.items ?? []).map((x) => Number(x) || 0);
      const spells = (rp.spells ?? []).map((x) => Number(x) || 0);
      const resultStr = String(st?.result ?? "").toUpperCase();
      const win = resultStr === "WIN" ? true : resultStr === "LOSE" ? false : (teamWins.get(teamId) ?? false);
      const multi = st?.largest_multi_kill ?? 0;

      if (
        focusIndex < 0 &&
        ((focus.puuid && pPuuid === focus.puuid) ||
          (pName.toLowerCase() === focusName && (!focusTag || pTag.toLowerCase() === focusTag)))
      ) {
        focusIndex = participants.length;
      }

      const trinket = rp.trinket_item || rawItems[6] || rp.role_bound_item || 0;
      const vision = st?.vision_score ?? ((st?.ward_place ?? 0) + (st?.vision_wards_bought_in_game ?? 0));

      participants.push({
        participantId: pid,
        teamId,
        championId: rp.champion_id ?? 0,
        spell1Id: spells[0] ?? 0,
        spell2Id: spells[1] ?? 0,
        stats: {
          win,
          kills: st?.kill ?? 0,
          deaths: st?.death ?? 0,
          assists: st?.assist ?? 0,
          totalMinionsKilled: st?.minion_kill ?? 0,
          neutralMinionsKilled: st?.neutral_minion_kill ?? 0,
          goldEarned: st?.gold_earned ?? 0,
          totalDamageDealtToChampions: st?.total_damage_dealt_to_champions ?? 0,
          visionScore: vision,
          champLevel: st?.champion_level ?? 1,
          item0: rawItems[0] ?? 0,
          item1: rawItems[1] ?? 0,
          item2: rawItems[2] ?? 0,
          item3: rawItems[3] ?? 0,
          item4: rawItems[4] ?? 0,
          item5: rawItems[5] ?? 0,
          item6: trinket,
          perk0: rp.rune?.primary_rune_id ?? 0,
          perkPrimaryStyle: rp.rune?.primary_page_id ?? 0,
          perkSubStyle: rp.rune?.secondary_page_id ?? 0,
          teamId,
          teamPosition: mapOpggPosition(rp.position),
          damageDealtToTurrets: st?.damage_dealt_to_turrets ?? 0,
          turretTakedowns: st?.turret_kill ?? 0,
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
      gameMode: mappedQ.gameMode,
      platformId,
      participants,
      participantIdentities,
    };
    const game: MatchGame = {
      gameId,
      gameCreation: createdMs,
      gameDuration: durationSec,
      gameMode: mappedQ.gameMode,
      queueId,
      mapId: mappedQ.mapId,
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

  return { items, averageEnemyTier: computeAverageTier(avgTiers), lastCreatedAt };
}
