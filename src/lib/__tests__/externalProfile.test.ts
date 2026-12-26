import { describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  buildSeasonLpSeries,
  computeAverageTier,
  deduplicatePreviousSeasons,
  externalPuuid,
  fetchExternalMatchesNextPage,
  fetchExternalProfile,
  fetchPlayerMatchBuild,
  hasFullDetailStats,
  hasUggMatchMeta,
  mergeExternalGames,
  mergeRankedQueue,
  needsAutoSync,
  normalizeOpggV3Games,
  normalizeOpggV3Profile,
  normalizeOpggV3SeasonSummary,
  normalizeUggBuildDeepDive,
  normalizeUggMatch,
  normalizeUggMatchDetail,
  normalizeUggProfile,
  parseOpggMatches,
  parseOpggProfile,
  parseOpggTree,
  registerExternalMatchMeta,
  fetchLpTimeline,
  scanExternalPastNames,
  uggSummariesToLpTimeline,
  type LpTimelineEntry,
} from "../externalProfile";
import { fetchSeasonGamesDetailed, fetchSgpPage, getSgpPlayerRunes, hasSgpRunes, scanSgpPastNames } from "../matchAnalytics";
import { clearSeasonDetailsCache, loadPlayerSeasonDetails } from "../seasonMatchLoader";
import { computeGameInsights } from "../playerProfileAnalytics";
import type { MatchGame } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const SAMPLE_OPGG_PROFILE = `
class LolGetSummonerProfile: data
class Data: summoner
class Summoner: id,summoner_id,acct_id,puuid,game_name,tagline,region,name,internal_name,profile_image_url,level,updated_at,renewable_at,revision_at,player,lp_histories,previous_seasons,previous_season_tiers,current_season_high_tiers,league_stats
class PreviousSeason: season_id,tier_info
class TierInfo: tier,division,lp,level,tier_image_url,border_image_url
class PreviousSeasonTier: season_id,rank_entries
class RankEntrie: game_type,rank_info,high_rank_info
class RankInfo: tier,division,lp,win,lose,elo,created_at
class LeagueStat: game_type,tier_info,win,lose

LolGetSummonerProfile(Data(Summoner(24868729,"s1","a1","puuid-123","Accelerate","999",null,"Will","will","https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon7339.jpg",662,"2026-12-05T00:00:00Z",null,null,null,[],[PreviousSeason(31,TierInfo("DIAMOND",2,75,null,"",""))],[PreviousSeasonTier(23,[RankEntrie("SOLORANKED",RankInfo("GRANDMASTER",1,448,null,null,null,"2024-01-10"),null)]),PreviousSeasonTier(19,[RankEntrie("SOLORANKED",RankInfo("DIAMOND",2,3,null,null,null,"2022-11-15"),null)])],null,[LeagueStat("SOLORANKED",TierInfo("MASTER",1,120,null,"",""),40,20),LeagueStat("FLEXRANKED",TierInfo(null,null,null,null,"",""),null,null)])))
`;

const SAMPLE_OPGG_MATCHES = `
class LolListSummonerMatches: data
class Data: game_history
class GameHistory: id,created_at,game_map,game_type,game_length_second,average_tier_info,participants,teams
class AverageTierInfo: tier,division,border_image_url
class Participant: summoner,champion_id,champion_name,team_key,position,items,items_names,rune,spells,stats,role_bound_item
class Summoner: puuid,game_name,tagline,profile_image_url,player
class Rune: primary_page_id,primary_rune_id,secondary_page_id
class Stats: champion_level,total_damage_taken,total_damage_dealt_to_champions,largest_critical_strike,time_ccing_others,vision_wards_bought_in_game,ward_place,kill,death,assist,largest_multi_kill,largest_killing_spree,minion_kill,neutral_minion_kill_team_jungle,neutral_minion_kill_enemy_jungle,neutral_minion_kill,gold_earned,total_heal,result,op_score,op_score_rank
class Team: key,game_stat,banned_champions,banned_champions_names
class GameStat: is_win,champion_kill

LolListSummonerMatches(Data([GameHistory("match-abc-1","2026-11-16T04:00:52+09:00","SUMMONERS_RIFT","NORMAL",2413,AverageTierInfo("DIAMOND",1,""),[Participant(Summoner("puuid-123","Accelerate","999","https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon7339.jpg",null),24,"Jax","BLUE","TOP",[6333,3078,3181,3153,6610,3071],["Death's Dance"],Rune(8000,8010,8400),[4,12],Stats(18,30000,45000,0,15,2,10,20,10,12,3,5,300,0,0,27,19000,5000,"WIN",9.1,1),0),Participant(Summoner("puuid-456","getsu","TR1","https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon3590.jpg",null),800,"Mel","BLUE","SUPPORT",[3870,6617,3047,0,0,0],[],Rune(8200,8214,8400),[4,7],Stats(17,12000,15000,0,20,4,25,2,5,25,0,0,40,0,0,0,11000,4000,"WIN",7.8,3),0),Participant(Summoner("puuid-789","Rival","TR1","",null),86,"Garen","RED","TOP",[3071,3047,0,0,0,0],[],Rune(8000,8010,8400),[4,14],Stats(17,40000,25000,0,10,0,5,8,11,4,0,0,250,0,0,0,14000,2000,"LOSE",4.2,8),0)],[Team("BLUE",GameStat(true,22),[],[]),Team("RED",GameStat(false,8),[],[])])]))
`;

describe("externalProfile", () => {
  it("parses OP.GG typed-constructor syntax cleanly", () => {
    const tree = parseOpggTree('class Pair: a,b\nPair("hello \\"world\\"", [1, true, null, -5])') as Record<string, unknown>;
    expect(tree.__type).toBe("Pair");
    expect(tree.a).toBe('hello "world"');
    expect(tree.b).toEqual([1, true, null, -5]);
  });

  it("extracts OP.GG summoner profile, ranks, and previous seasons", () => {
    const prof = parseOpggProfile(SAMPLE_OPGG_PROFILE, {
      gameName: "Accelerate",
      tagLine: "999",
      platformId: "TR1",
    });
    expect(prof).not.toBeNull();
    expect(prof!.puuid).toBe("puuid-123");
    expect(prof!.profileIconId).toBe(7339);
    expect(prof!.summonerLevel).toBe(662);
    expect(prof!.soloQueue?.tier).toBe("MASTER");
    expect(prof!.soloQueue?.division).toBe("");
    expect(prof!.soloQueue?.wins).toBe(40);
    expect(prof!.flexQueue?.tier).toBe("");
    expect(prof!.previousSeasons.map((s) => `${s.label} ${s.tier}`)).toEqual([
      "S2022 DIAMOND",
      "S13 S2 GRANDMASTER",
      "S2025 DIAMOND",
    ]);
  });

  it("extracts OP.GG 10-player matches and average enemy tier", () => {
    const parsed = parseOpggMatches(SAMPLE_OPGG_MATCHES, {
      puuid: "puuid-123",
      gameName: "Accelerate",
      tagLine: "999",
      platformId: "TR1",
    });
    expect(parsed.items).toHaveLength(1);
    const { game, detail } = parsed.items[0]!;
    expect(game.participants[0]?.championId).toBe(24);
    expect(game.participants[0]?.stats.win).toBe(true);
    expect(game.participants[0]?.stats.teamPosition).toBe("TOP");
    expect(game.participants[0]?.stats.item0).toBe(6333);
    expect(game.participants[0]?.stats.perk0).toBe(8010);
    expect(detail.participants).toHaveLength(3);
    expect(parsed.averageEnemyTier).toEqual({ tier: "DIAMOND", division: "I", matchCount: 1 });
  });

  it("computes average enemy tier across multiple lobbies", () => {
    expect(
      computeAverageTier([
        { tier: "EMERALD", division: "I" },
        { tier: "DIAMOND", division: "III" },
      ]),
    ).toEqual({ tier: "DIAMOND", division: "IV", matchCount: 2 });
  });

  it("normalizes U.GG profiles and match summaries", () => {
    const prof = normalizeUggProfile(
      {
        profileInit: { playerInfo: { iconId: 3590, summonerLevel: 1023, riotUserName: "getsu", riotTagLine: "TR1", regionId: "tr1" } },
        getHistoricRanks: [{ season: 24, queueId: 420, tier: "DIAMOND", rank: "II", lp: 55 }],
        ranksCurrent: { rankScores: [{ queueType: "ranked_solo_5x5", tier: "EMERALD", rank: "IV", lp: 12, wins: 10, losses: 8 }] },
      },
      { gameName: "getsu", tagLine: "TR1", platformId: "TR1" },
    );
    expect(prof?.profileIconId).toBe(3590);
    expect(prof?.soloQueue?.tier).toBe("EMERALD");
    expect(prof?.previousSeasons[0]).toMatchObject({ label: "S14 S3", tier: "DIAMOND", division: "II" });

    const norm = normalizeUggMatch(
      {
        matchId: 1759915635,
        matchCreationTime: 1795035734420,
        matchDuration: 2128,
        queueType: "normal_draft_5x5",
        championId: 147,
        level: 17,
        role: 2,
        win: true,
        kills: 2,
        deaths: 4,
        assists: 18,
        cs: 47,
        jungleCs: 0,
        gold: 10419,
        damage: 5316,
        visionScore: 119,
        killParticipation: 53,
        items: [2530, 3870, 6617, 3047, 6621, 3108, 3364],
        summonerSpells: [4, 7],
        primaryStyle: 8200,
        subStyle: 8400,
        runes: [8214, 8224],
        teamA: [
          { championId: 147, riotUserName: "getsu", riotTagLine: "TR1" },
          { championId: 24, riotUserName: "Accelerate", riotTagLine: "999" },
        ],
        teamB: [{ championId: 86, riotUserName: "Rival", riotTagLine: "TR1" }],
      },
      { puuid: externalPuuid("getsu", "TR1"), gameName: "getsu", tagLine: "TR1", platformId: "TR1" },
    );
    expect(norm?.game.queueId).toBe(400);
    expect(norm?.game.mapId).toBe(11);
    expect(norm?.game.participants[0]?.stats.teamPosition).toBe("UTILITY");
    expect(norm?.game.participants[0]?.stats.killParticipation).toBe(53);
    expect(norm?.detail.participants).toHaveLength(3);
  });

  it("deduplicates matching OP.GG and U.GG games when merging", () => {
    const op = parseOpggMatches(SAMPLE_OPGG_MATCHES, {
      puuid: "puuid-123",
      gameName: "Accelerate",
      tagLine: "999",
      platformId: "TR1",
    }).items;
    const ugSame = normalizeUggMatch(
      {
        matchId: 99999999,
        // U.GG stores start time, OP.GG stores end time (duration = 2413s earlier).
        matchCreationTime: Date.parse("2026-11-16T04:00:52+09:00") - 2413 * 1000,
        matchDuration: 2413,
        queueType: "normal_draft_5x5",
        championId: 24,
        win: true,
      },
      { puuid: "puuid-123", gameName: "Accelerate", tagLine: "999", platformId: "TR1" },
    )!;
    const ugOlder = normalizeUggMatch(
      {
        matchId: 88888888,
        matchCreationTime: Date.parse("2026-11-01T12:00:00Z"),
        matchDuration: 1800,
        queueType: "normal_aram",
        championId: 157,
        win: false,
      },
      { puuid: "puuid-123", gameName: "Accelerate", tagLine: "999", platformId: "TR1" },
    )!;

    const merged = mergeExternalGames(op, [ugSame, ugOlder]);
    expect(merged).toHaveLength(2);
    expect(merged[0]!.gameId).toBe(op[0]!.game.gameId);
    expect(merged[1]!.gameId).toBe(88888888);
  });

  it("uses real killParticipation and suppresses false Top Damage on partial U.GG summaries", () => {
    const focusPuuid = externalPuuid("getsu", "TR1");
    const norm = normalizeUggMatch(
      {
        matchId: 1759915636,
        version: "16_22",
        matchCreationTime: 1795035734420,
        matchDuration: 2128,
        queueType: "ranked_solo_5x5",
        championId: 222,
        level: 15,
        role: 3,
        win: false,
        kills: 13,
        deaths: 7,
        assists: 11,
        cs: 242,
        jungleCs: 0,
        gold: 18800,
        damage: 41359,
        visionScore: 22,
        killParticipation: 53,
        items: [3085, 3031, 3006, 3036, 3094, 0, 3363],
        summonerSpells: [4, 7],
        teamA: [
          { championId: 222, riotUserName: "getsu", riotTagLine: "TR1" },
          { championId: 150, riotUserName: "ally1", riotTagLine: "TR1" },
        ],
        teamB: [{ championId: 86, riotUserName: "enemy1", riotTagLine: "TR1" }],
      },
      { puuid: focusPuuid, gameName: "getsu", tagLine: "TR1", platformId: "TR1" },
    )!;

    expect(hasUggMatchMeta(1759915636)).toBe(true);
    expect(hasFullDetailStats(norm.detail)).toBe(false);

    const insights = computeGameInsights(norm.game, norm.detail, focusPuuid);
    expect(insights.killParticipation).toBe(53);
    expect(insights.badges.some((b) => b.id === "top-dmg")).toBe(false);
  });

  it("normalizes full 10-player U.GG postGameData into a complete MatchDetail", () => {
    const focusPuuid = externalPuuid("getsu", "TR1");
    const full = normalizeUggMatchDetail(
      {
        winningTeam: 200,
        historicalData: {
          postGameData: [
            {
              riotUserName: "getsu",
              riotTagLine: "TR1",
              championId: 222,
              teamId: 100,
              kills: 13,
              deaths: 7,
              assists: 11,
              cs: 242,
              jungleCs: 0,
              gold: 18800,
              damage: 41359,
              visionScore: 22,
              level: 15,
              items: [3085, 3031, 3006, 3036, 3094, 0, 3363],
              summonerSpells: [4, 7],
              keystone: 8008,
              subStyle: 8300,
              role: 3,
            },
            {
              riotUserName: "ally1",
              riotTagLine: "TR1",
              championId: 150,
              teamId: 100,
              kills: 4,
              deaths: 6,
              assists: 8,
              cs: 180,
              jungleCs: 12,
              gold: 12400,
              damage: 21000,
              visionScore: 18,
              level: 14,
              items: [3071, 3047, 0, 0, 0, 0, 3340],
              summonerSpells: [4, 12],
              keystone: 8010,
              subStyle: 8400,
              role: 4,
            },
            {
              riotUserName: "enemy1",
              riotTagLine: "TR1",
              championId: 86,
              teamId: 200,
              kills: 11,
              deaths: 5,
              assists: 9,
              cs: 250,
              jungleCs: 0,
              gold: 19000,
              damage: 45000,
              visionScore: 25,
              level: 17,
              items: [6631, 3046, 3006, 0, 0, 0, 3340],
              summonerSpells: [4, 14],
              keystone: 8230,
              subStyle: 8400,
              role: 4,
            },
          ],
        },
      },
      {
        gameId: 1759915636,
        queueId: 420,
        gameMode: "CLASSIC",
        gameCreation: 1795035734420,
        gameDuration: 2128,
        platformId: "TR1",
        focusGameName: "getsu",
        focusTagLine: "TR1",
        focusPuuid,
      },
    )!;

    expect(full).not.toBeNull();
    expect(hasFullDetailStats(full)).toBe(true);
    expect(full.participants).toHaveLength(3);
    expect(full.participants[1]?.stats.kills).toBe(4);
    expect(full.participants[1]?.stats.item0).toBe(3071);
    expect(full.participants[2]?.stats.win).toBe(true);
    expect(full.participants[2]?.stats.perk0).toBe(8230);
    expect(full.participantIdentities[0]?.player.puuid).toBe(focusPuuid);
  });

  it("normalizes OP.GG v3 profile, games, trinket items, and freshness timestamps", () => {
    const prof = normalizeOpggV3Profile(
      {
        puuid: "real-puuid-999",
        game_name: "Accelerate",
        tagline: "999",
        profile_image_url: "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon7339.jpg",
        level: 662,
        updated_at: "2026-12-05T00:00:00Z",
        renewable_at: "2026-12-05T00:02:00Z",
        previous_seasons: [{ season_id: 31, tier_info: { tier: "DIAMOND", division: 2, lp: 75 } }],
        league_stats: [{ game_type: "SOLORANKED", tier_info: { tier: "MASTER", division: 1, lp: 44 }, win: 12, lose: 6 }],
      },
      { gameName: "Accelerate", tagLine: "999", platformId: "TR1" },
    )!;

    expect(prof.profileIconId).toBe(7339);
    expect(prof.summonerLevel).toBe(662);
    expect(prof.updatedAt).toBe("2026-12-05T00:00:00Z");
    expect(prof.soloQueue?.tier).toBe("MASTER");
    expect(prof.previousSeasons[0]?.label).toBe("S2025");

    const gamesParsed = normalizeOpggV3Games(
      [
        {
          id: "YyfXz-game-1",
          created_at: "2026-12-05T05:00:00Z",
          game_map: "SUMMONERS_RIFT",
          game_type: "NORMAL",
          queue_id: 400,
          game_length_second: 1950,
          average_tier_info: { tier: "EMERALD", division: 2 },
          teams: [
            { key: "BLUE", game_stat: { is_win: true } },
            { key: "RED", game_stat: { is_win: false } },
          ],
          participants: [
            {
              participant_id: 1,
              champion_id: 24,
              team_key: "BLUE",
              position: "TOP",
              items: [3078, 6333, 3047, 0, 0, 0],
              trinket_item: 3340,
              spells: [4, 12],
              rune: { primary_page_id: 8000, primary_rune_id: 8010, secondary_page_id: 8400 },
              summoner: {
                puuid: "real-puuid-999",
                game_name: "Accelerate",
                tagline: "999",
                profile_image_url: "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon7339.jpg",
              },
              stats: {
                champion_level: 17,
                kill: 12,
                death: 3,
                assist: 7,
                minion_kill: 210,
                neutral_minion_kill: 14,
                gold_earned: 15200,
                total_damage_dealt_to_champions: 38000,
                damage_dealt_to_turrets: 5600,
                turret_kill: 3,
                vision_score: 29,
                largest_multi_kill: 3,
                result: "WIN",
              },
            },
            {
              participant_id: 2,
              champion_id: 147,
              team_key: "BLUE",
              position: "SUPPORT",
              items: [3870, 6617, 0, 0, 0, 0],
              trinket_item: 3364,
              spells: [4, 7],
              rune: { primary_page_id: 8200, primary_rune_id: 8214, secondary_page_id: 8400 },
              summoner: {
                puuid: "real-puuid-friend",
                game_name: "NewFriendName",
                tagline: "TR1",
                profile_image_url: "https://opgg-static.akamaized.net/meta/images/profile_icons/profileIcon7352.jpg",
              },
              stats: {
                champion_level: 15,
                kill: 2,
                death: 4,
                assist: 19,
                minion_kill: 35,
                neutral_minion_kill: 0,
                gold_earned: 10500,
                total_damage_dealt_to_champions: 12000,
                vision_score: 74,
                result: "WIN",
              },
            },
          ],
        },
      ],
      { puuid: "real-puuid-999", gameName: "Accelerate", tagLine: "999", platformId: "TR1" },
    );

    expect(gamesParsed.lastCreatedAt).toBe("2026-12-05T05:00:00Z");
    expect(gamesParsed.averageEnemyTier).toEqual({ tier: "EMERALD", division: "II", matchCount: 1 });
    expect(gamesParsed.items).toHaveLength(1);
    const mine = gamesParsed.items[0]!.game.participants[0]!;
    expect(mine.stats.item6).toBe(3340);
    expect(mine.stats.visionScore).toBe(29);
    expect(mine.stats.damageDealtToTurrets).toBe(5600);
    expect(gamesParsed.items[0]!.detail.participantIdentities[1]?.player.profileIcon).toBe(7352);

    const now = Date.parse("2026-12-05T00:05:00Z");
    expect(needsAutoSync(prof, now)).toBe(true);
    expect(needsAutoSync({ ...prof, updatedAt: "2026-12-05T00:04:00Z", renewableAt: "2026-12-05T00:06:00Z" }, now)).toBe(false);
  });

  it("rejects empty U.GG placeholder rank objects when player does not exist", () => {
    const empty = normalizeUggProfile(
      {
        profileInit: { playerInfo: null },
        getHistoricRanks: [],
        ranksCurrent: {
          rankScores: [
            { queueType: "", tier: "", rank: "", lp: 0, wins: 0, losses: 0 },
            { queueType: "", tier: "", rank: "", lp: 0, wins: 0, losses: 0 },
          ],
        },
      },
      { gameName: "Yunari", tagLine: "Ynkai", platformId: "TR1" },
    );
    expect(empty).toBeNull();
  });

  it("distinguishes network failures from player-not-found in fetchExternalProfile", async () => {
    const mockInvoke = vi.mocked(invoke);
    mockInvoke.mockRejectedValue(new Error("Failed to fetch"));
    await expect(fetchExternalProfile("Aslao", "9999", "TR1")).rejects.toThrow("NETWORK_ERROR");

    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "ugg_profile") return { profileInit: { playerInfo: null }, ranksCurrent: { rankScores: [] } };
      return null;
    });
    await expect(fetchExternalProfile("MissingUser", "TR1", "TR1")).rejects.toThrow("PLAYER_NOT_FOUND");
  });

  it("parses OP.GG v3 full-season summary and U.GG build deep dive", () => {
    const season = normalizeOpggV3SeasonSummary({
      summoner: {
        most_champions: {
          play: 80,
          win: 55,
          lose: 25,
          champion_stats: [
            { id: 360, play: 12, win: 8, lose: 4, kill: 144, death: 60, assist: 72 },
            { id: 119, play: 8, win: 6, lose: 2, kill: 80, death: 40, assist: 48 },
          ],
        },
      },
    });
    expect(season?.totalGames).toBe(80);
    expect(season?.wins).toBe(55);
    expect(season?.losses).toBe(25);
    expect(season?.champions).toHaveLength(2);
    expect(season?.champions[0]).toMatchObject({ championId: 360, games: 12, avgKills: 12, avgDeaths: 5, avgAssists: 6 });

    const dive = normalizeUggBuildDeepDive(
      {
        historicalData: {
          primaryStyle: 8000,
          subStyle: 8400,
          runes: [8008, 8009, 9104, 8299, 8473, 8242],
          statShards: [5005, 5008, 5001],
          skillPath: [3, 2, 1, 2, 2, 4],
          itemPath: [
            { itemId: 1055, timestamp: 3860, type: 1 },
            { itemId: 3078, timestamp: 938087, type: 1 },
          ],
          postGameData: [{ riotUserName: "Accelerate", riotTagLine: "999", championId: 24 }],
        },
      },
      { gameName: "Accelerate", tagLine: "999" },
    );
    expect(dive?.championId).toBe(24);
    expect(dive?.runes).toEqual([8008, 8009, 9104, 8299, 8473, 8242]);
    expect(dive?.statShards).toEqual([5005, 5008, 5001]);
    expect(dive?.skillPath).toEqual([3, 2, 1, 2, 2, 4]);
    expect(dive?.itemPath).toEqual([
      { itemId: 1055, timestamp: 3860, type: "1" },
      { itemId: 3078, timestamp: 938087, type: "1" },
    ]);
  });

  it("deduplicates colliding seasonIds and collapses unsplit base labels in chronological order", () => {
    const ugProf = normalizeUggProfile(
      {
        profileInit: { playerInfo: { iconId: 100, summonerLevel: 500, riotUserName: "Test", riotTagLine: "TR1", regionId: "tr1" } },
        getHistoricRanks: [
          { season: 21, queueId: 420, tier: "GOLD", rank: "I", lp: 50 }, // U.GG S13
          { season: 23, queueId: 420, tier: "PLATINUM", rank: "III", lp: 20 }, // U.GG S14 S2 (raw 23)
          { season: 25, queueId: 420, tier: "EMERALD", rank: "IV", lp: 10 }, // U.GG S2025 (raw 25)
        ],
      },
      { gameName: "Test", tagLine: "TR1", platformId: "TR1" },
    )!;

    const opBadges = [
      { seasonId: 21, label: "S13 S1", tier: "GOLD", division: "II", lp: 40 },
      { seasonId: 23, label: "S13 S2", tier: "GOLD", division: "I", lp: 90 },
      { seasonId: 25, label: "S14 S1", tier: "PLATINUM", division: "IV", lp: 15 },
    ];

    const merged = deduplicatePreviousSeasons(ugProf.previousSeasons, opBadges);
    expect(merged.map((s) => `${s.seasonId}:${s.label}`)).toEqual([
      "21:S13 S1",
      "23:S13 S2",
      "25:S14 S1",
      "27:S14 S2",
      "31:S2025",
    ]);
    expect(new Set(merged.map((s) => s.seasonId)).size).toBe(merged.length);

    // Also verifies direct collision when raw unsplit S13 shares seasonId 23 with OP.GG S13 S2.
    const rawCollision = deduplicatePreviousSeasons(
      [{ seasonId: 23, label: "S13", tier: "GOLD", division: "I", lp: 0 }],
      [
        { seasonId: 21, label: "S13 S1", tier: "GOLD", division: "II", lp: 10 },
        { seasonId: 23, label: "S13 S2", tier: "PLATINUM", division: "IV", lp: 25 },
      ],
    );
    expect(rawCollision.map((s) => s.label)).toEqual(["S13 S1", "S13 S2"]);
    expect(new Set(rawCollision.map((s) => s.seasonId)).size).toBe(2);
  });

  it("parses OP.GG MCP lp_histories and preserves created_at timestamps on previous_season_tiers", () => {
    const raw = `
class LolGetSummonerProfile: data
class Data: summoner
class Summoner: puuid,game_name,tagline,profile_image_url,level,lp_histories,previous_seasons,previous_season_tiers,league_stats
class LpHistory: created_at,tier_info
class PreviousSeasonTier: season_id,rank_entries
class RankEntrie: game_type,rank_info
class RankInfo: tier,division,lp,created_at
class TierInfo: tier,division,lp
class LeagueStat: game_type,tier_info,win,lose

LolGetSummonerProfile(Data(Summoner("p-1","Tester","TR1","",120,[LpHistory("2026-03-02T12:00:00Z",TierInfo("EMERALD",2,40)),LpHistory("2026-03-01T12:00:00Z",TierInfo("EMERALD",2,20))],[],[PreviousSeasonTier(23,[RankEntrie("SOLORANKED",RankInfo("DIAMOND",4,12,"2024-01-10"))])],[LeagueStat("SOLORANKED",TierInfo("EMERALD",2,40),20,10)])))
`;
    const prof = parseOpggProfile(raw, { gameName: "Tester", tagLine: "TR1", platformId: "TR1" })!;
    expect(prof.previousSeasons[0]?.timestamp).toBe(Date.parse("2024-01-10"));
    expect(prof.lpHistory).toHaveLength(2);
    expect(prof.lpHistory![0]).toMatchObject({ tier: "EMERALD", division: "II", lp: 20, estimated: false });
    expect(prof.lpHistory![1]).toMatchObject({ tier: "EMERALD", division: "II", lp: 40, estimated: false });
  });

  it("builds intra-season LP series from real history, reconstructed Solo/Duo games, multi-splits, and single fallback", () => {
    const mkSoloGame = (id: number, tsIso: string, win: boolean, queueId = 420, dur = 1800): MatchGame => ({
      gameId: id,
      gameCreation: Date.parse(tsIso),
      gameDuration: dur,
      gameMode: "CLASSIC",
      queueId,
      mapId: 11,
      participants: [
        {
          championId: 24,
          spell1Id: 4,
          spell2Id: 12,
          stats: {
            win,
            kills: 5,
            deaths: 3,
            assists: 7,
            totalMinionsKilled: 150,
            neutralMinionsKilled: 10,
            goldEarned: 12000,
            totalDamageDealtToChampions: 20000,
            visionScore: 15,
            champLevel: 15,
          },
        },
      ],
    });

    const prevSeasons = [
      { seasonId: 21, label: "S13 S1", tier: "PLATINUM", division: "III", lp: 40, timestamp: Date.parse("2023-07-18T00:00:00Z") },
      { seasonId: 23, label: "S13 S2", tier: "EMERALD", division: "IV", lp: 65, timestamp: Date.parse("2024-01-09T00:00:00Z") },
      { seasonId: 31, label: "S2025", tier: "DIAMOND", division: "IV", lp: 10, timestamp: Date.parse("2025-12-31T00:00:00Z") },
    ];

    // a) Real lpHistory takes precedence when >= 2 matching points exist.
    const realSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", division: "III", leaguePoints: 50, wins: 10, losses: 5, isProvisional: false },
      lpHistory: [
        { timestamp: Date.parse("2026-02-01T10:00:00Z"), tier: "DIAMOND", division: "IV", lp: 30 },
        { timestamp: Date.parse("2026-02-02T10:00:00Z"), tier: "DIAMOND", division: "III", lp: 50 },
        // Prior season point should be excluded from "current":
        { timestamp: Date.parse("2025-05-01T10:00:00Z"), tier: "EMERALD", division: "I", lp: 80, seasonId: 31 },
      ],
      games: [],
    });
    expect(realSeries.isDetailed).toBe(true);
    expect(realSeries.isEstimated).toBe(false);
    expect(realSeries.points).toHaveLength(2);
    expect(realSeries.points[0]?.lp).toBe(30);

    // b) Reconstructed progression wraps divisions/tiers cleanly and skips remakes/non-SoloDuo.
    const games = [
      mkSoloGame(1, "2026-03-01T10:00:00Z", true), // before win2/loss3 -> SILVER I 90 LP
      mkSoloGame(2, "2026-03-02T10:00:00Z", true), // Win -> SILVER I 90 -> GOLD IV 10 LP
      mkSoloGame(3, "2026-03-03T10:00:00Z", true), // Win -> GOLD IV 10 -> GOLD IV 30 LP
      mkSoloGame(4, "2026-03-04T10:00:00Z", false, 420, 200), // remake (<300s), ignored
      mkSoloGame(5, "2026-03-05T10:00:00Z", false, 450, 1200), // ARAM, ignored
    ];
    const recon = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "IV", leaguePoints: 10, wins: 3, losses: 0, isProvisional: false },
      games,
    });
    expect(recon.isDetailed).toBe(true);
    expect(recon.isEstimated).toBe(true);
    expect(recon.points.map((p) => `${p.tier} ${p.division} ${p.lp}`)).toEqual([
      "SILVER I 70",
      "SILVER I 90",
      "GOLD IV 10",
    ]);
    // Guessed from win or loss: not told as if it were known.
    expect(recon.points[2]?.deltaLp).toBeUndefined();
    expect(recon.points[2]?.win).toBe(true);

    // Master+ demote/uncapped LP wrapping:
    const masterGames = [
      mkSoloGame(10, "2026-04-01T10:00:00Z", true),
      mkSoloGame(11, "2026-04-02T10:00:00Z", true),
    ];
    const masterRecon = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "MASTER", division: "", leaguePoints: 10, wins: 2, losses: 0, isProvisional: false },
      games: masterGames,
    });
    expect(
      masterRecon.points.map((p) => [p.tier, p.division, String(p.lp)].filter(Boolean).join(" ")),
    ).toEqual(["DIAMOND I 90", "MASTER 10"]);

    const challRecon = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "CHALLENGER", division: "", leaguePoints: 950, wins: 2, losses: 0, isProvisional: false },
      games: masterGames,
    });
    expect(challRecon.points.map((p) => `${p.tier} ${p.lp}`)).toEqual(["CHALLENGER 930", "CHALLENGER 950"]);

    // c) Multi-split season returns all matching splits when no ranked matches exist in window.
    const s13Series = buildSeasonLpSeries({
      selectedSeasonKey: "season-21",
      previousSeasons: prevSeasons,
      games,
    });
    expect(s13Series.isDetailed).toBe(true);
    expect(s13Series.isEstimated).toBe(false);
    expect(s13Series.points.map((p) => p.label)).toEqual(["S13 S1", "S13 S2"]);

    // d) Single end-of-season badge fallback.
    const singleSeries = buildSeasonLpSeries({
      selectedSeasonKey: "season-31",
      previousSeasons: prevSeasons,
      games,
    });
    expect(singleSeries.isDetailed).toBe(false);
    expect(singleSeries.isEstimated).toBe(false);
    expect(singleSeries.points).toHaveLength(1);
    expect(singleSeries.points[0]?.tier).toBe("DIAMOND");
  });

  it("rebuilds the season curve from U.GG LP changes and promotions without ever exceeding the season peak", () => {
    const H = 3_600_000;
    const abs = (p: { tier: string; division: string; lp: number }) => {
      const order = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
      const idx = order.indexOf(p.tier);
      if (idx < 0) return 2800 + p.lp;
      return idx * 400 + ["IV", "III", "II", "I"].indexOf(p.division) * 100 + p.lp;
    };
    const masterAbs = 2800 + 448;
    const d2Abs = abs({ tier: "DIAMOND", division: "II", lp: 75 });

    // XLR8#8x8-like season (real shape from U.GG): placements in April, promotions from Silver to
    // Master on Jul 1, peak Master 448, losses through August, last game Sep 7, then decay to D2 75.
    const timeline: LpTimelineEntry[] = [];
    let ts = Date.parse("2026-04-12T10:00:00Z");
    const push = (e: Omit<LpTimelineEntry, "timestamp" | "queueId" | "durationSec">) => {
      ts += 6 * H;
      timeline.push({ timestamp: ts, queueId: 420, durationSec: 1700, ...e });
    };
    for (let i = 0; i < 10; i++) push({ win: i % 4 !== 1 }); // placements: LP unknown
    const ladder: [string, string][] = [
      ["SILVER", "I"], ["GOLD", "IV"], ["GOLD", "III"], ["GOLD", "II"], ["GOLD", "I"], ["PLATINUM", "IV"],
      ["PLATINUM", "III"], ["PLATINUM", "II"], ["PLATINUM", "I"], ["EMERALD", "IV"], ["EMERALD", "III"],
      ["EMERALD", "II"], ["EMERALD", "I"], ["DIAMOND", "IV"], ["DIAMOND", "III"], ["DIAMOND", "II"], ["DIAMOND", "I"],
    ];
    for (const [tier, division] of ladder) {
      push({ win: true, lpDelta: 30 });
      push({ win: false, lpDelta: -12 });
      push({ win: true }); // unknown LP
      push({ win: true, lpDelta: 28, promotedTo: { tier, division } });
    }
    ts = Date.parse("2026-07-01T07:00:00Z");
    push({ win: true, lpDelta: 42, promotedTo: { tier: "MASTER", division: "I" } });
    // In Master: a long winning stretch with mostly unknown LP (raw estimate overshoots 448)...
    for (let i = 0; i < 60; i++) push({ win: i % 3 !== 2, ...(i % 4 === 0 ? { lpDelta: i % 3 !== 2 ? 22 : -18 } : {}) });
    // ...then a losing August.
    for (let i = 0; i < 40; i++) push({ win: i % 3 === 0, ...(i % 2 === 0 ? { lpDelta: i % 3 === 0 ? 20 : -31 } : {}) });
    timeline.push({ timestamp: Date.parse("2026-09-07T14:54:00Z"), queueId: 420, durationSec: 1800, win: false, lpDelta: -31 });
    // A remake and a Flex game must be ignored.
    timeline.push({ timestamp: Date.parse("2026-09-07T16:00:00Z"), queueId: 420, durationSec: 200, win: false });
    timeline.push({ timestamp: Date.parse("2026-09-07T17:00:00Z"), queueId: 440, durationSec: 1800, win: true, lpDelta: 25 });
    const soloEntries = timeline.filter((e) => e.queueId === 420 && e.durationSec >= 300);

    const prevSeasons = [{ seasonId: 13, label: "S2019", tier: "BRONZE", division: "I", lp: 64 }];
    const currentRank = { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", division: "II", leaguePoints: 75, wins: 155, losses: 92, isProvisional: false };
    // OP.GG reports the right peak LP with a wrong date (Apr 26, before the player even left Silver).
    const currentSeasonHigh = { timestamp: Date.parse("2026-04-26T14:08:56Z"), tier: "MASTER", division: "I", lp: 448, isPeak: true, queueVerified: true };

    const series = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank,
      currentSeasonHigh,
      lpHistory: [],
      games: [],
      lpTimeline: timeline,
      queueId: 420,
    });
    const pts = series.points;
    expect(series.isDetailed).toBe(true);
    // One point per counted Solo game, then the decay start and the live rank.
    expect(pts).toHaveLength(soloEntries.length + 2);
    // The curve peaks exactly at Master 448 LP, after the Master promotion, and never above it.
    const values = pts.map(abs);
    expect(Math.max(...values)).toBe(masterAbs);
    const peakIdx = values.indexOf(masterAbs);
    expect(pts[peakIdx]).toMatchObject({ tier: "MASTER", lp: 448, isPeak: true });
    expect(pts[peakIdx]!.timestamp).toBeGreaterThan(Date.parse("2026-07-01T00:00:00Z"));
    // Promotions land on the promoted division.
    const promoIdx = soloEntries.findIndex((e) => e.promotedTo?.tier === "PLATINUM" && e.promotedTo.division === "IV");
    expect(pts[promoIdx]).toMatchObject({ tier: "PLATINUM", division: "IV" });
    const masterIdx = soloEntries.findIndex((e) => e.promotedTo?.tier === "MASTER");
    expect(pts[masterIdx]!.tier).toBe("MASTER");
    // Before the promotions start the player is in Silver or below, not in Master.
    expect(values[0]!).toBeLessThan(abs({ tier: "GOLD", division: "IV", lp: 0 }));
    // Ends on the live rank, with the inactivity decay as the last segment.
    expect(pts[pts.length - 1]).toMatchObject({ tier: "DIAMOND", division: "II", lp: 75, estimated: false });
    expect(values[values.length - 2]!).toBeGreaterThan(d2Abs);
    // The rank holds until decay can start (14 days after the last game), then decays.
    const decayStartPt = pts[pts.length - 2]!;
    expect(decayStartPt).toMatchObject({ decay: true });
    expect(decayStartPt.timestamp).toBe(Date.parse("2026-09-07T14:54:00Z") + 14 * 86_400_000);
    expect(abs(decayStartPt)).toBe(values[values.length - 3]!);
    expect(pts[pts.length - 1]).toMatchObject({ decay: true });

    // Without U.GG data the match-based fallback ignores OP.GG's wrong peak date and still never
    // draws anything above the peak.
    const games: MatchGame[] = soloEntries.map((e, i) => ({
      gameId: 70_000 + i,
      gameCreation: e.timestamp,
      gameDuration: e.durationSec,
      gameMode: "CLASSIC",
      queueId: 420,
      mapId: 11,
      participants: [
        {
          championId: 360,
          spell1Id: 4,
          spell2Id: 7,
          stats: {
            win: e.win,
            kills: 8,
            deaths: 4,
            assists: 6,
            totalMinionsKilled: 200,
            neutralMinionsKilled: 5,
            goldEarned: 13000,
            totalDamageDealtToChampions: 25000,
            visionScore: 18,
            champLevel: 16,
          },
        },
      ],
    }));
    const fallback = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prevSeasons,
      currentRank,
      currentSeasonHigh,
      lpHistory: [],
      games,
      queueId: 420,
    });
    const fbValues = fallback.points.map(abs);
    expect(Math.max(...fbValues)).toBe(masterAbs);
    expect(fallback.points[fallback.points.length - 1]).toMatchObject({ tier: "DIAMOND", division: "II", lp: 75 });
    expect(fallback.points.find((p) => p.isPeak)!.timestamp).toBeGreaterThan(Date.parse("2026-05-01T00:00:00Z"));
  });

  it("turns U.GG match summaries into a ranked LP timeline", () => {
    const tl = uggSummariesToLpTimeline([
      { matchId: 1, matchCreationTime: 3000, matchDuration: 1800, queueType: "ranked_solo_5x5", championId: 1, win: true, lpInfo: { lp: 30, promotedTo: { tier: "D", rank: "IV" } } },
      { matchId: 2, matchCreationTime: 1000, matchDuration: 1800, queueType: "ranked_flex_sr", championId: 1, win: false, lpInfo: { lp: 0, promotedTo: { tier: "", rank: "" } } },
      { matchId: 3, matchCreationTime: 2000, matchDuration: 1800, queueType: "ranked_solo_5x5", championId: 1, win: true, lpInfo: { lp: -9992 } },
      { matchId: 4, matchCreationTime: 4000, matchDuration: 1800, queueType: "aram", championId: 1, win: true, lpInfo: { lp: 10 } },
      { matchId: 1, matchCreationTime: 3000, matchDuration: 1800, queueType: "ranked_solo_5x5", championId: 1, win: true },
    ]);
    expect(tl).toEqual([
      { timestamp: 1000, queueId: 440, durationSec: 1800, win: false },
      { timestamp: 2000, queueId: 420, durationSec: 1800, win: true },
      { timestamp: 3000, queueId: 420, durationSec: 1800, win: true, lpDelta: 30, promotedTo: { tier: "DIAMOND", division: "IV" } },
    ]);
  });
  it("caches SGP runes/statPerks, registers match version meta, and falls back in fetchPlayerMatchBuild", async () => {
    const mockInvoke = vi.mocked(invoke);
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "sgp_match_history") {
        return {
          games: [
            {
              json: {
                gameId: 777000111,
                gameCreation: Date.parse("2026-12-05T10:00:00Z"),
                gameDuration: 1500,
                gameMode: "KIWI",
                gameType: "MATCHED_GAME",
                gameVersion: "16.23.635.1234",
                queueId: 2400,
                mapId: 12,
                platformId: "TR1",
                participants: [
                  {
                    participantId: 1,
                    puuid: "sgp-puuid-1",
                    riotIdGameName: "ClientHero",
                    riotIdTagline: "TR1",
                    teamId: 100,
                    championId: 103,
                    win: true,
                    perks: {
                      statPerks: { offense: 5008, flex: 5008, defense: 5001 },
                      styles: [
                        { style: 8100, selections: [{ perk: 8112 }, { perk: 8139 }, { perk: 8138 }, { perk: 8106 }] },
                        { style: 8200, selections: [{ perk: 8226 }, { perk: 8210 }] },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        };
      }
      if (cmd === "ugg_match_detail") return null;
      return null;
    });

    await fetchSgpPage("sgp-puuid-1", 0, 20);
    expect(hasSgpRunes(777000111)).toBe(true);
    expect(hasUggMatchMeta(777000111)).toBe(true);
    expect(getSgpPlayerRunes(777000111, 1, "sgp-puuid-1")).toEqual({
      championId: 103,
      primaryStyle: 8100,
      subStyle: 8200,
      runes: [8112, 8139, 8138, 8106, 8226, 8210],
      statShards: [5008, 5008, 5001],
    });

    // U.GG returns null for ARAM: Mayhem -> fetchPlayerMatchBuild falls back cleanly to SGP runes!
    const fallbackBuild = await fetchPlayerMatchBuild(777000111, "ClientHero", "TR1", 103, {
      platformId: "TR1",
      participantId: 1,
      puuid: "sgp-puuid-1",
    });
    expect(fallbackBuild).toEqual({
      riotId: "ClientHero#TR1",
      championId: 103,
      primaryStyle: 8100,
      subStyle: 8200,
      runes: [8112, 8139, 8138, 8106, 8226, 8210],
      statShards: [5008, 5008, 5001],
      skillPath: [],
      itemPath: [],
    });

    // registerExternalMatchMeta must NOT overwrite existing U.GG meta that already has uggMatchId.
    registerExternalMatchMeta(1759915636, "EUW1", "16.99.1.1");
    expect(hasUggMatchMeta(1759915636)).toBe(true);

    // Uncached SGP match seeds U.GG on demand via ugg_matches and resolves ugg_match_detail.
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "ugg_matches") {
        return {
          matchSummaries: [
            {
              matchId: 777000222,
              version: "16_23",
              matchCreationTime: Date.parse("2026-12-05T12:00:00Z"),
              matchDuration: 1800,
              queueType: "ranked_solo_5x5",
              championId: 24,
              win: true,
            },
          ],
        };
      }
      if (cmd === "ugg_match_detail") {
        return {
          historicalData: {
            primaryStyle: 8000,
            subStyle: 8400,
            runes: [8010, 9111, 9104, 8299, 8473, 8242],
            statShards: [5005, 5008, 5001],
            skillPath: [1, 2, 3, 2, 2, 4],
            itemPath: [{ itemId: 3078, timestamp: 700000, type: "1" }],
            postGameData: [{ riotUserName: "SeedUser", riotTagLine: "TR1", championId: 24 }],
          },
        };
      }
      return null;
    });

    const seededBuild = await fetchPlayerMatchBuild(777000222, "SeedUser", "TR1", 24, { platformId: "TR1" });
    expect(seededBuild?.skillPath).toEqual([1, 2, 3, 2, 2, 4]);
    expect(seededBuild?.statShards).toEqual([5005, 5008, 5001]);
    expect(hasUggMatchMeta(777000222)).toBe(true);
  });

  it("extracts SGP playerAugment1..6 into PlayerBuildDeepDive.augments for ARAM: Mayhem / Arena", async () => {
    const mockInvoke = vi.mocked(invoke);
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "sgp_match_history") {
        return {
          games: [
            {
              json: {
                gameId: 777000333,
                gameCreation: Date.parse("2026-12-05T13:00:00Z"),
                gameDuration: 1050,
                gameMode: "KIWI",
                queueId: 2400,
                mapId: 12,
                platformId: "TR1",
                gameVersion: "16.23.1.1",
                participants: [
                  {
                    participantId: 1,
                    puuid: "mayhem-puuid-1",
                    riotIdGameName: "MayhemHero",
                    riotIdTagline: "TR1",
                    teamId: 100,
                    championId: 81,
                    win: true,
                    playerAugment1: 201,
                    playerAugment2: 204,
                    playerAugment3: 209,
                    playerAugment4: 0,
                  },
                ],
              },
            },
          ],
        };
      }
      return null;
    });

    const page = await fetchSgpPage("mayhem-puuid-1", 0, 20);
    expect(page.games[0]?.participants[0]?.stats.augments).toEqual([201, 204, 209]);
    expect(hasSgpRunes(777000333)).toBe(true);

    const build = await fetchPlayerMatchBuild(777000333, "MayhemHero", "TR1", 81, {
      platformId: "TR1",
      participantId: 1,
      puuid: "mayhem-puuid-1",
    });
    expect(build?.augments).toEqual([201, 204, 209]);
  });

  it("prefers U.GG 10-player rosters over 1-player OP.GG MCP stubs and keeps role_bound_item out of item6", () => {
    const mcpStub = parseOpggMatches(
      `class LolListSummonerMatches: data
class Data: game_history
class GameHistory: id,created_at,game_map,game_type,game_length_second,participants
class Participant: champion_id,team_key,position,items,role_bound_item,spells,rune,summoner,stats
class Stats: champion_level,kill,death,assist,minion_kill,neutral_minion_kill,gold_earned,total_damage_dealt_to_champions,ward_place,vision_wards_bought_in_game,result
class Summoner: game_name,tagline,puuid
LolListSummonerMatches(Data([GameHistory("mcp-1","2026-11-16T19:40:00Z","SUMMONERS_RIFT","FLEXRANKED",911,[Participant(134,"RED","MID",[6655,2031,1082,0,1056,0],3020,[4,12],null,Summoner("Kas Adam","125","puuid-k"),Stats(8,0,6,1,86,0,4800,6442,5,0,"LOSE"))])]))`,
      { gameName: "Kas Adam", tagLine: "125", platformId: "TR1", puuid: "puuid-k" },
    );
    expect(mcpStub.items).toHaveLength(1);
    expect(mcpStub.items[0]!.detail.participants).toHaveLength(1);
    // role_bound_item (Boots 3020) must NOT leak into the Trinket slot (item6).
    expect(mcpStub.items[0]!.game.participants[0]!.stats.item6).toBe(0);

    const ugFull = normalizeUggMatch(
      {
        matchId: 1759403172,
        version: "16_22",
        matchCreationTime: Date.parse("2026-11-16T19:24:49Z"),
        matchDuration: 911,
        queueType: "ranked_flex_sr",
        championId: 134,
        win: false,
        kills: 0,
        deaths: 6,
        assists: 1,
        teamA: Array.from({ length: 5 }, (_, i) => ({ championId: 10 + i, riotUserName: `Blue${i}`, riotTagLine: "TR1" })),
        teamB: [
          { championId: 134, riotUserName: "Kas Adam", riotTagLine: "125" },
          ...Array.from({ length: 4 }, (_, i) => ({ championId: 20 + i, riotUserName: `Red${i}`, riotTagLine: "TR1" })),
        ],
      },
      { puuid: "puuid-k", gameName: "Kas Adam", tagLine: "125", platformId: "TR1" },
    )!;

    const merged = mergeExternalGames(mcpStub.items, [ugFull]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.gameId).toBe(1759403172);
    expect(merged[0]!.participants).toHaveLength(1);
  });

  it("fills missing LCU losses from OP.GG/U.GG fallback and parses OP.GG peak & past names", () => {
    const mergedSolo = mergeRankedQueue(
      {
        queueType: "RANKED_SOLO_5x5",
        tier: "PLATINUM",
        division: "III",
        leaguePoints: 56,
        wins: 256,
        losses: 0,
        isProvisional: false,
      },
      {
        queueType: "RANKED_SOLO_5x5",
        tier: "PLATINUM",
        division: "III",
        leaguePoints: 56,
        wins: 256,
        losses: 238,
        isProvisional: false,
      },
    );
    expect(mergedSolo?.wins).toBe(256);
    expect(mergedSolo?.losses).toBe(238);

    const raw = `
class LolGetSummonerProfile: data
class Data: summoner
class Summoner: puuid,game_name,tagline,name,profile_image_url,level,lp_histories,previous_seasons,previous_season_tiers,current_season_high_tiers,league_stats
class LpHistory: created_at,tier_info
class PreviousSeasonTier: season_id,rank_entries
class RankEntrie: game_type,rank_info,high_rank_info
class RankEntrie1: game_type,high_rank_info
class RankInfo: tier,division,lp,win,lose,elo,created_at
class TierInfo: tier,division,lp
class LeagueStat: game_type,tier_info,win,lose,match_record
class MatchRecord: play,win,lose

LolGetSummonerProfile(Data(Summoner("p-bathu","Bathu","LBGT","BJK1903BATU2009","",196,[LpHistory("2026-12-01T12:00:00Z",TierInfo("PLATINUM",3,56))],[],[PreviousSeasonTier(31,[RankEntrie("SOLORANKED",RankInfo("SILVER",4,1,null,null,null,"2026-01-08T07:33:51Z"),RankInfo("SILVER",2,46,null,null,null,"2025-09-23T04:47:43Z"))])],PreviousSeasonTier(33,[RankEntrie1("SOLORANKED",RankInfo("PLATINUM",1,66,null,null,null,"2026-01-09T23:37:43Z"))]),[LeagueStat("SOLORANKED",TierInfo("PLATINUM",3,56),256,null,MatchRecord(490,257,233))])))
`;
    const prof = parseOpggProfile(raw, { gameName: "Bathu", tagLine: "LBGT", platformId: "TR1" })!;
    expect(prof.soloQueue?.losses).toBe(233);
    // Only 2025+ seasons: the summoner `name` may be an internal name, not a legacy Summoner Name.
    expect(prof.previousNames).toBeUndefined();
    expect(prof.previousSeasons[0]?.peak).toMatchObject({ tier: "SILVER", division: "II", lp: 46 });
    expect(prof.currentSeasonHigh).toMatchObject({ tier: "PLATINUM", division: "I", lp: 66, isPeak: true });

    const series = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prof.previousSeasons,
      currentRank: prof.soloQueue,
      currentSeasonHigh: prof.currentSeasonHigh,
      lpHistory: prof.lpHistory,
      games: [],
    });
    expect(series.isDetailed).toBe(true);
    expect(series.points.some((p) => p.tier === "PLATINUM" && p.division === "I" && p.lp === 66)).toBe(true);

    const s31 = buildSeasonLpSeries({
      selectedSeasonKey: "season-31",
      previousSeasons: prof.previousSeasons,
      games: [],
    });
    expect(s31.isDetailed).toBe(true);
    expect(s31.points.map((p) => `${p.tier} ${p.division} ${p.lp}`)).toEqual(["SILVER II 46", "SILVER IV 1"]);
  });

  it("scans paginated SGP match history to uncover all historical Riot IDs and distinct legacy names", async () => {
    const mockInvoke = vi.mocked(invoke);
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      json: {
        gameId: 9000 + i,
        gameCreation: Date.parse("2026-10-01T12:00:00Z") - i * 86_400_000,
        participants: [
          {
            puuid: "xlr-puuid",
            riotIdGameName: i < 40 ? "XLR8" : "Sedna",
            riotIdTagline: i < 40 ? "8x8" : "VB12",
            summonerName: i < 40 ? "XLR8" : "Sedna",
          },
        ],
      },
    }));
    const page2 = [
      {
        json: {
          gameId: 8001,
          gameCreation: Date.parse("2024-03-15T12:00:00Z"),
          participants: [
            {
              puuid: "xlr-puuid",
              riotIdGameName: "Sedna",
              riotIdTagline: "VB12",
              summonerName: "TR ENGiN V1P BG",
            },
          ],
        },
      },
      {
        json: {
          gameId: 8002,
          gameCreation: Date.parse("2023-08-10T12:00:00Z"),
          participants: [
            {
              puuid: "xlr-puuid",
              riotIdGameName: "",
              riotIdTagline: "",
              summonerName: "encoyb1",
            },
          ],
        },
      },
    ];

    const allGames = [...page1, ...page2];
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd !== "sgp_match_history") return null;
      const { startIndex = 0, count = 100 } = (args ?? {}) as { startIndex?: number; count?: number };
      return { games: allGames.slice(startIndex, startIndex + count) };
    });

    const res = await scanSgpPastNames({
      puuid: "xlr-puuid",
      currentGameName: "XLR8",
      currentTagLine: "8x8",
    });

    expect(res.scannedGames).toBe(102);
    expect(res.coverage).toMatchObject([
      { source: "client", scannedGames: 102, oldestTs: Date.parse("2023-08-10T12:00:00Z"), reachedEnd: true },
    ]);
    expect(res.names.every((n) => n.sources?.join() === "client")).toBe(true);
    expect(res.names.map((n) => n.name)).toEqual(["Sedna#VB12", "encoyb1"]);
    // Bare "Sedna" from page1 must not duplicate "Sedna#VB12". "TR ENGiN V1P BG" sits in the
    // summoner-name field of a 2024 match (after Riot IDs) and is not a name the player used;
    // "encoyb1" comes from a 2023 match, before Riot IDs, so it was a real Summoner Name.
    expect(res.names.find((n) => n.name === "Sedna#VB12")?.games).toBe(61);
  });

  it("separates Solo (420) and Flex (440) LP series, previous seasons, and LP histories cleanly", () => {
    const prof = normalizeUggProfile(
      {
        profileInit: { playerInfo: { iconId: 100, summonerLevel: 300, riotUserName: "Flexer", riotTagLine: "TR1", regionId: "tr1" } },
        getHistoricRanks: [
          { season: 25, queueId: 420, tier: "DIAMOND", rank: "IV", lp: 20 },
          { season: 25, queueId: 440, tier: "GOLD", rank: "II", lp: 55 },
        ],
        ranksCurrent: {
          rankScores: [
            { queueType: "ranked_solo_5x5", tier: "EMERALD", rank: "I", lp: 80, wins: 50, losses: 40 },
            { queueType: "ranked_flex_sr", tier: "PLATINUM", rank: "III", lp: 40, wins: 12, losses: 8 },
          ],
        },
      },
      { gameName: "Flexer", tagLine: "TR1", platformId: "TR1" },
    )!;

    expect(prof.previousSeasons).toHaveLength(1);
    expect(prof.previousSeasons[0]).toMatchObject({ label: "S2025", tier: "DIAMOND", division: "IV" });
    expect(prof.flexPreviousSeasons).toHaveLength(1);
    expect(prof.flexPreviousSeasons![0]).toMatchObject({ label: "S2025", tier: "GOLD", division: "II" });

    const baseTs = Date.UTC(2026, 4, 10, 12, 0, 0);
    const mixedGames: MatchGame[] = [
      {
        gameId: 101,
        gameCreation: baseTs - 3 * 3_600_000,
        gameDuration: 1800,
        gameMode: "CLASSIC",
        queueId: 420,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 24, spell1Id: 4, spell2Id: 12, stats: { win: true } as MatchGame["participants"][0]["stats"] }],
      },
      {
        gameId: 102,
        gameCreation: baseTs - 2 * 3_600_000,
        gameDuration: 1800,
        gameMode: "CLASSIC",
        queueId: 420,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 24, spell1Id: 4, spell2Id: 12, stats: { win: true } as MatchGame["participants"][0]["stats"] }],
      },
      {
        gameId: 201,
        gameCreation: baseTs - 3_600_000,
        gameDuration: 1900,
        gameMode: "CLASSIC",
        queueId: 440,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 86, spell1Id: 4, spell2Id: 12, stats: { win: false } as MatchGame["participants"][0]["stats"] }],
      },
      {
        gameId: 202,
        gameCreation: baseTs,
        gameDuration: 1900,
        gameMode: "CLASSIC",
        queueId: 440,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 86, spell1Id: 4, spell2Id: 12, stats: { win: true } as MatchGame["participants"][0]["stats"] }],
      },
    ];

    const soloSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prof.previousSeasons,
      currentRank: prof.soloQueue,
      games: mixedGames,
      queueId: 420,
    });
    expect(soloSeries.points).toHaveLength(2);
    expect(soloSeries.points[1]).toMatchObject({ tier: "EMERALD", division: "I", lp: 80 });

    const flexSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      previousSeasons: prof.flexPreviousSeasons,
      currentRank: prof.flexQueue,
      games: mixedGames,
      queueId: 440,
    });
    expect(flexSeries.points).toHaveLength(2);
    expect(flexSeries.points[1]).toMatchObject({ tier: "PLATINUM", division: "III", lp: 40 });
    expect(flexSeries.points[0]).toMatchObject({ tier: "PLATINUM", division: "III", lp: 20 });
  });

  it("paginates complete SGP season history past 500 games and does not break on short pages", async () => {
    const mockInvoke = vi.mocked(invoke);
    clearSeasonDetailsCache("deep-puuid");
    const yearNow = new Date().getUTCFullYear();
    const nowTs = Date.UTC(yearNow, 5, 1, 12, 0, 0);

    // Simulate 620 season games where page 1 returns 99 items (1 missing) and page 2..7 return the rest.
    const totalGames = 620;
    const allEntries = Array.from({ length: totalGames }, (_, idx) => ({
      json: {
        gameId: 500_000 + idx,
        gameCreation: nowTs - idx * 3_600_000,
        gameDuration: 1800,
        queueId: idx % 2 === 0 ? 420 : 450,
        gameMode: idx % 2 === 0 ? "CLASSIC" : "ARAM",
        platformId: "TR1",
        participants: [
          { participantId: 1, puuid: "deep-puuid", riotIdGameName: "DeepPlayer", riotIdTagline: "TR1", teamId: 100, championId: 24, win: true, kills: 5, deaths: 2, assists: 7 },
          { participantId: 2, puuid: "ally-puuid", riotIdGameName: "Ally", riotIdTagline: "TR1", teamId: 200, championId: 86, win: false, kills: 1, deaths: 5, assists: 2 },
        ],
      },
    }));

    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "sgp_match_history") {
        const start = (args as { startIndex?: number })?.startIndex ?? 0;
        const count = (args as { count?: number })?.count ?? 100;
        // First page deliberately returns 99 instead of 100 to verify we don't stop prematurely.
        const effCount = start === 0 ? Math.min(99, count) : count;
        return { games: allEntries.slice(start, start + effCount) };
      }
      return null;
    });

    const scan = await fetchSeasonGamesDetailed("deep-puuid", Date.UTC(yearNow, 0, 1));
    expect(scan.source).toBe("sgp");
    expect(scan.games).toHaveLength(620);

    const snap = await loadPlayerSeasonDetails(
      { puuid: "deep-puuid" },
      { force: true, sinceMs: Date.UTC(yearNow, 0, 1) },
    );
    expect(snap.details).toHaveLength(620);
    expect(snap.details.filter((d) => d.queueId === 420)).toHaveLength(310);

    // Also verify external pagination continues past the old 50-page U.GG cap.
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === "ugg_matches") {
        return {
          totalNumMatches: 1500,
          finishedMatchSummaries: false,
          matchSummaries: [
            {
              matchId: 777001,
              matchCreationTime: nowTs - 86_400_000,
              matchDuration: 1800,
              queueType: "ranked_solo_5x5",
              championId: 24,
              win: true,
            },
          ],
        };
      }
      return null;
    });

    const extPage55 = await fetchExternalMatchesNextPage(
      { gameName: "DeepPlayer", tagLine: "TR1", platformId: "TR1", puuid: externalPuuid("DeepPlayer", "TR1") },
      55,
    );
    expect(extPage55.games).toHaveLength(1);
    expect(extPage55.hasMore).toBe(true);
    expect(extPage55.nextPage).toBe(56);
  });

  it("filters untyped OP.GG lp_histories Flex snapshots and V-spikes out of Solo/Duo while preserving real progression", () => {
    // Realistic OP.GG MCP payload where lp_histories has NO game_type field:
    // Solo Diamond II player climbs steadily, with an untyped Flex Gold I snapshot
    // created right after a queueId=440 Flex game and another untyped V-spike.
    const SAMPLE_UNTYPED_MIX = `
class LolGetSummonerProfile: data
class Data: summoner
class Summoner: puuid,game_name,tagline,profile_image_url,level,lp_histories,previous_seasons,previous_season_tiers,league_stats
class LpHistory: created_at,tier_info
class TierInfo: tier,division,lp
class LeagueStat: game_type,tier_info,win,lose

LolGetSummonerProfile(Data(Summoner("p-mix","DiamondPlayer","TR1","",200,[LpHistory("2026-05-01T10:00:00Z",TierInfo("DIAMOND",2,10)),LpHistory("2026-05-02T12:30:00Z",TierInfo("EMERALD",1,45)),LpHistory("2026-05-03T10:00:00Z",TierInfo("DIAMOND",2,60)),LpHistory("2026-05-04T12:00:00Z",TierInfo("DIAMOND",2,95))],[],[],[LeagueStat("SOLORANKED",TierInfo("DIAMOND",2,95),80,60),LeagueStat("FLEXRANKED",TierInfo("EMERALD",1,45),20,10)])))
`;
    const prof = parseOpggProfile(SAMPLE_UNTYPED_MIX, {
      gameName: "DiamondPlayer",
      tagLine: "TR1",
      platformId: "TR1",
    })!;
    expect(prof.lpHistory).toHaveLength(4);
    expect(prof.flexLpHistory).toHaveLength(4);

    const gamesWithFlexMatch: MatchGame[] = [
      {
        gameId: 901,
        gameCreation: Date.parse("2026-05-02T11:30:00Z"),
        gameDuration: 1800,
        gameMode: "CLASSIC",
        queueId: 440,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 24, spell1Id: 4, spell2Id: 12, stats: { win: true } as MatchGame["participants"][0]["stats"] }],
      },
      {
        gameId: 902,
        gameCreation: Date.parse("2026-05-03T09:00:00Z"),
        gameDuration: 1800,
        gameMode: "CLASSIC",
        queueId: 420,
        mapId: 11,
        platformId: "TR1",
        participants: [{ championId: 24, spell1Id: 4, spell2Id: 12, stats: { win: true } as MatchGame["participants"][0]["stats"] }],
      },
    ];

    const soloSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      currentRank: prof.soloQueue,
      otherQueueRank: prof.flexQueue,
      lpHistory: prof.lpHistory,
      games: gamesWithFlexMatch,
      queueId: 420,
    });
    expect(soloSeries.points.every((p) => p.tier === "DIAMOND")).toBe(true);
    expect(soloSeries.points.map((p) => p.lp)).toEqual([10, 60, 95]);

    const flexSeries = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      currentRank: prof.flexQueue,
      otherQueueRank: prof.soloQueue,
      lpHistory: prof.flexLpHistory,
      games: gamesWithFlexMatch,
      queueId: 440,
    });
    expect(flexSeries.points.some((p) => p.tier === "EMERALD" && p.division === "I" && p.lp === 45)).toBe(true);
    expect(flexSeries.points.some((p) => p.tier === "DIAMOND")).toBe(false);

    // Without game timestamps, an isolated V-spike (Diamond II -> Gold I -> Diamond II) is dropped from Solo,
    // while legitimate step-by-step progression / decay is preserved.
    const vSpikeSolo = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", division: "II", leaguePoints: 75, wins: 50, losses: 40, isProvisional: false },
      lpHistory: [
        { timestamp: Date.parse("2026-06-01T10:00:00Z"), tier: "DIAMOND", division: "II", lp: 40, queueVerified: false },
        { timestamp: Date.parse("2026-06-02T10:00:00Z"), tier: "GOLD", division: "I", lp: 20, queueVerified: false },
        { timestamp: Date.parse("2026-06-03T10:00:00Z"), tier: "DIAMOND", division: "II", lp: 75, queueVerified: false },
      ],
      games: [],
      queueId: 420,
    });
    expect(vSpikeSolo.points.map((p) => `${p.tier} ${p.lp}`)).toEqual(["DIAMOND 40", "DIAMOND 75"]);

    const legitimateDecaySolo = buildSeasonLpSeries({
      selectedSeasonKey: "current",
      currentRank: { queueType: "RANKED_SOLO_5x5", tier: "DIAMOND", division: "II", leaguePoints: 75, wins: 50, losses: 40, isProvisional: false },
      lpHistory: [
        { timestamp: Date.parse("2026-07-01T10:00:00Z"), tier: "DIAMOND", division: "I", lp: 50, queueVerified: false },
        { timestamp: Date.parse("2026-07-02T10:00:00Z"), tier: "DIAMOND", division: "II", lp: 95, queueVerified: false },
        { timestamp: Date.parse("2026-07-03T10:00:00Z"), tier: "DIAMOND", division: "II", lp: 75, queueVerified: false },
      ],
      games: [],
      queueId: 420,
    });
    expect(legitimateDecaySolo.points.map((p) => `${p.tier} ${p.division} ${p.lp}`)).toEqual([
      "DIAMOND I 50",
      "DIAMOND II 95",
      "DIAMOND II 75",
    ]);
  });

  it("paginates OP.GG past short pages and scans U.GG matchSummaries while skipping mirror matches", async () => {
    const mockInvoke = vi.mocked(invoke);

    // 1. SGP default maxGames continues past the old 2,000-game limit.
    const sgpPages = new Map<number, { json: { gameId: number; gameCreation: number; participants: { puuid: string; riotIdGameName: string; riotIdTagline: string; summonerName: string }[] } }[]>();
    for (let start = 0; start <= 2100; start += 100) {
      const count = start === 2100 ? 50 : 100;
      sgpPages.set(
        start,
        Array.from({ length: count }, (_, idx) => {
          const gid = start + idx + 1;
          const isOld = gid > 2050;
          return {
            json: {
              gameId: 800_000 + gid,
              gameCreation: Date.parse("2026-11-01T12:00:00Z") - gid * 3_600_000,
              participants: [
                {
                  puuid: "deep-sgp-puuid",
                  riotIdGameName: isOld ? "AncientAlias" : "DeepMain",
                  riotIdTagline: isOld ? "OLD" : "TR1",
                  summonerName: isOld ? "AncientAlias" : "DeepMain",
                },
              ],
            },
          };
        }),
      );
    }
    const deepGames = [...sgpPages.keys()].sort((a, b) => a - b).flatMap((k) => sgpPages.get(k)!);
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd !== "sgp_match_history") return null;
      const { startIndex = 0, count = 100 } = (args ?? {}) as { startIndex?: number; count?: number };
      return { games: deepGames.slice(startIndex, startIndex + count) };
    });

    const deepSgp = await scanSgpPastNames({
      puuid: "deep-sgp-puuid",
      currentGameName: "DeepMain",
      currentTagLine: "TR1",
    });
    expect(deepSgp.scannedGames).toBe(2150);
    expect(deepSgp.names.map((n) => n.name)).toEqual(["AncientAlias#OLD"]);
    expect(deepSgp.names[0]?.games).toBe(100);

    // 2. OP.GG short page (< 20 games) continues to page 2 AND U.GG finds unique champion matches while skipping mirrors.
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "opgg_v3_profile") {
        return { puuid: "opgg-short-puuid", game_name: "XLR8", tagline: "8x8" };
      }
      if (cmd === "opgg_v3_games") {
        const endedAt = (args as { endedAt?: string })?.endedAt;
        if (!endedAt) {
          return [
            {
              id: "op-short-1",
              created_at: "2026-11-07T14:02:40+09:00",
              participants: [{ summoner: { puuid: "opgg-short-puuid", game_name: "XLR8", tagline: "8x8", name: "encoyb1" } }],
            },
          ];
        }
        if (endedAt === "2026-11-07T14:02:40+09:00") {
          return [
            {
              id: "op-short-2",
              created_at: "2026-10-20T10:00:00Z",
              participants: [{ summoner: { puuid: "opgg-short-puuid", game_name: "OldOpgg", tagline: "99", name: "encoyb1" } }],
            },
          ];
        }
        return [];
      }
      if (cmd === "ugg_matches") {
        const page = (args as { page?: number })?.page ?? 1;
        if (page === 1) {
          return {
            finishedMatchSummaries: true,
            matchSummaries: [
              {
                matchId: 5001,
                matchCreationTime: Date.parse("2026-08-22T12:00:00Z"),
                championId: 24,
                teamA: [{ championId: 24, riotUserName: "Sedna", riotTagLine: "VB12" }],
                teamB: [{ championId: 86, riotUserName: "Enemy", riotTagLine: "TR1" }],
              },
              {
                // Mirror match (championId 24 on both teams): must be skipped to avoid pulling the enemy's name.
                matchId: 5002,
                matchCreationTime: Date.parse("2026-08-21T12:00:00Z"),
                championId: 24,
                teamA: [{ championId: 24, riotUserName: "XLR8", riotTagLine: "8x8" }],
                teamB: [{ championId: 24, riotUserName: "MirrorEnemy", riotTagLine: "ENEMY" }],
              },
            ],
          };
        }
        return { finishedMatchSummaries: true, matchSummaries: [] };
      }
      return null;
    });

    const extWithBoth = await scanExternalPastNames({
      puuid: "",
      platformId: "TR1",
      currentGameName: "XLR8",
      currentTagLine: "8x8",
    });
    expect(extWithBoth.names.map((n) => n.name)).toContain("OldOpgg#99");
    // OP.GG's summoner `name` in a 2026 match is an internal name (here the sign-in name), never a past name.
    expect(extWithBoth.names.map((n) => n.name)).not.toContain("encoyb1");
    expect(extWithBoth.names.map((n) => n.name)).toContain("Sedna#VB12");
    expect(extWithBoth.names.map((n) => n.name)).not.toContain("MirrorEnemy#ENEMY");
    expect(extWithBoth.names.find((n) => n.name === "OldOpgg#99")?.sources).toEqual(["opgg"]);
    expect(extWithBoth.names.find((n) => n.name === "Sedna#VB12")?.sources).toEqual(["ugg"]);
    expect(extWithBoth.coverage).toMatchObject([
      { source: "opgg", scannedGames: 2, oldestTs: Date.parse("2026-10-20T10:00:00Z"), reachedEnd: true },
      { source: "ugg", scannedGames: 2, oldestTs: Date.parse("2026-08-21T12:00:00Z"), reachedEnd: true },
    ]);

    // 3. Even when OP.GG PUUID resolution returns null, U.GG still recovers past names.
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "opgg_v3_profile") return null;
      if (cmd === "ugg_matches") {
        const page = (args as { page?: number })?.page ?? 1;
        if (page === 1) {
          return {
            finishedMatchSummaries: true,
            matchSummaries: [
              {
                matchId: 6001,
                matchCreationTime: Date.parse("2026-07-10T12:00:00Z"),
                championId: 157,
                teamA: [{ championId: 157, riotUserName: "UggOnlyOld", riotTagLine: "777" }],
                teamB: [],
              },
            ],
          };
        }
        return { finishedMatchSummaries: true, matchSummaries: [] };
      }
      return null;
    });

    const uggOnly = await scanExternalPastNames({
      puuid: "",
      platformId: "EUW1",
      currentGameName: "UggOnlyCurrent",
      currentTagLine: "EUW",
    });
    expect(uggOnly.scannedGames).toBe(1);
    expect(uggOnly.names.map((n) => n.name)).toEqual(["UggOnlyOld#777"]);
  });

  it("brings a complete LP timeline up to date from the newest page alone", async () => {
    const mockInvoke = vi.mocked(invoke);
    const m = (id: number, lp: number) => ({ matchId: id, queueType: "ranked_solo_5x5", matchCreationTime: id * 1000, matchDuration: 1800, win: true, lpInfo: { lp } });
    let pages: unknown[] = [];
    mockInvoke.mockReset();
    mockInvoke.mockImplementation(async (_cmd, args) => {
      const page = pages[(args as { page: number }).page - 1];
      if (!page) throw new Error("down");
      return page;
    });
    pages = [{ matchSummaries: [m(4, 20), m(3, 20)] }, { matchSummaries: [m(2, 20), m(1, 20)], finishedMatchSummaries: true }];
    const first = await fetchLpTimeline("LpInc", "1", "TR1");
    expect(first).toMatchObject({ complete: true });
    expect(first.timeline.map((e) => e.timestamp)).toEqual([1000, 2000, 3000, 4000]);

    mockInvoke.mockClear();
    pages = [{ matchSummaries: [m(5, 21), m(4, 25)] }];
    const second = await fetchLpTimeline("LpInc2", "1", "TR1", { known: first });
    expect(mockInvoke).toHaveBeenCalledTimes(1);
    // The fourth match's LP was corrected since.
    expect(second.timeline.map((e) => e.lpDelta)).toEqual([20, 20, 20, 25, 21]);

    // A page that fails before the known part is reached: no gap, the known one stays.
    pages = [{ matchSummaries: [m(9, 1), m(8, 1)] }];
    expect(await fetchLpTimeline("LpInc3", "1", "TR1", { known: first })).toBe(first);
  });

  it("goes on from an earlier names scan and reads only the matches played since", async () => {
    const mockInvoke = vi.mocked(invoke);
    const t0 = Date.parse("2026-12-01T00:00:00Z");
    const seen = [{ name: "Me#NEW", games: 299, firstSeen: 1, lastSeen: t0 }, { name: "Old#1", games: 1, firstSeen: 1, lastSeen: 1 }];
    const cov = { scannedGames: 300, oldestTs: 1, newestTs: t0, reachedEnd: true, complete: true };
    mockInvoke.mockReset();
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "sgp_match_history") {
        const { count } = args as { count: number };
        return {
          games: Array.from({ length: count }, (_, i) => ({
            json: { gameId: 9000 - i, gameCreation: t0 + (2 - i) * 1000, participants: [{ puuid: "inc-puuid", riotIdGameName: "Me", riotIdTagline: "NEW" }] },
          })),
        };
      }
      if (cmd === "opgg_v3_profile") return { puuid: "inc-opgg", game_name: "Me", tagline: "NEW" };
      if (cmd === "opgg_v3_games") {
        return [1, 0].map((n) => ({
          id: `inc-${n}`,
          created_at: new Date(t0 + n * 1000).toISOString(),
          participants: [{ summoner: { puuid: "inc-opgg", game_name: "Me", tagline: "NEW" } }],
        }));
      }
      if (cmd === "ugg_matches") {
        return { matchSummaries: [{ matchId: 1, championId: 1, matchCreationTime: t0, teamA: [], teamB: [] }] };
      }
      return null;
    });

    const client = await scanSgpPastNames({
      puuid: "inc-puuid",
      currentGameName: "Me",
      currentTagLine: "NEW",
      known: { scannedGames: 300, names: [], coverage: [{ source: "client", ...cov }], seen },
    });
    expect(client.scannedGames).toBe(302);
    expect(client.names.map((n) => n.name)).toEqual(["Old#1"]);
    expect(client.seen?.find((n) => n.name === "Me#NEW")?.games).toBe(301);
    expect(client.coverage[0]).toMatchObject({ newestTs: t0 + 2000, oldestTs: 1, reachedEnd: true, complete: true });
    expect(mockInvoke.mock.calls.filter((c) => c[0] === "sgp_match_history")).toHaveLength(1);

    const ext = await scanExternalPastNames({
      puuid: "",
      platformId: "TR1",
      currentGameName: "Me",
      currentTagLine: "NEW",
      known: { scannedGames: 300, names: [], coverage: [{ source: "opgg", ...cov }, { source: "ugg", ...cov }], seen },
    });
    expect(ext.coverage).toMatchObject([
      { source: "opgg", scannedGames: 301, complete: true },
      { source: "ugg", scannedGames: 300, complete: true },
    ]);
    expect(mockInvoke.mock.calls.filter((c) => c[0] === "opgg_v3_games")).toHaveLength(1);
    expect(mockInvoke.mock.calls.filter((c) => c[0] === "ugg_matches")).toHaveLength(1);
  });

  it("reads the whole client history and catches names used for only a few matches", async () => {
    const mockInvoke = vi.mocked(invoke);
    // 5,000 matches, newest first. Names: Current (0-1233), MidName#EUW (1234-3999) with a
    // 5-match detour to Blip#X (2000-2004), OldName#TR1 (4000-4876), then legacy summoner name
    // only (4877-4999, played before Riot IDs).
    const total = 5000;
    const nameAt = (i: number) =>
      i < 1234
        ? { riotIdGameName: "Current", riotIdTagline: "NOW", summonerName: "Current" }
        : i >= 2000 && i < 2005
          ? { riotIdGameName: "Blip", riotIdTagline: "X", summonerName: "Blip" }
          : i < 4000
            ? { riotIdGameName: "MidName", riotIdTagline: "EUW", summonerName: "MidName" }
            : i < 4877
              ? { riotIdGameName: "OldName", riotIdTagline: "TR1", summonerName: "OldName" }
              : { riotIdGameName: "", riotIdTagline: "", summonerName: "Legacy Summoner" };
    const tsAt = (i: number) =>
      i < 4877 ? Date.parse("2026-11-01T00:00:00Z") - i * 3_600_000 : Date.parse("2023-06-01T00:00:00Z") - (i - 4877) * 3_600_000;
    let calls = 0;
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd !== "sgp_match_history") return null;
      calls += 1;
      const { startIndex = 0, count = 100 } = (args ?? {}) as { startIndex?: number; count?: number };
      const games = [];
      for (let i = startIndex; i < Math.min(total, startIndex + count); i++) {
        games.push({ json: { gameId: 1_000_000 + i, gameCreation: tsAt(i), participants: [{ puuid: "full-puuid", ...nameAt(i) }] } });
      }
      return { games };
    });

    const res = await scanSgpPastNames({ puuid: "full-puuid", currentGameName: "Current", currentTagLine: "NOW" });

    expect(res.scannedGames).toBe(5000);
    expect(res.coverage[0]).toMatchObject({ source: "client", scannedGames: 5000, oldestTs: tsAt(4999), reachedEnd: true });
    expect(res.names).toEqual([
      { name: "MidName#EUW", games: 2761, lastSeen: tsAt(1234), firstSeen: tsAt(3999), sources: ["client"] },
      { name: "Blip#X", games: 5, lastSeen: tsAt(2000), firstSeen: tsAt(2004), sources: ["client"] },
      { name: "OldName#TR1", games: 877, lastSeen: tsAt(4000), firstSeen: tsAt(4876), sources: ["client"] },
      { name: "Legacy Summoner", games: 123, lastSeen: tsAt(4877), firstSeen: tsAt(4999), sources: ["client"] },
    ]);
    // 50 full pages plus the empty one that marks the end, three pages in flight at a time.
    expect(calls).toBe(51);
  });
});
