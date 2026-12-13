import { describe, expect, it } from "vitest";
import type { DDChampion } from "../ddragon";
import type { MatchDetail } from "../types";
import { detectModeForSession, recommendChampions } from "../champRecommend";

const makeChamp = (key: number, name: string, tags: string[], info: { attack: number; defense: number; magic: number; difficulty: number }): DDChampion => ({
  id: name,
  key: String(key),
  name,
  title: "",
  blurb: "",
  tags,
  partype: "Mana",
  info,
});

describe("champRecommend", () => {
  const ddById = new Map<number, DDChampion>([
    [1, makeChamp(1, "Ahri", ["Mage", "Assassin"], { attack: 3, defense: 4, magic: 8, difficulty: 5 })],
    [2, makeChamp(2, "Darius", ["Fighter", "Tank"], { attack: 9, defense: 8, magic: 1, difficulty: 4 })],
    [3, makeChamp(3, "Zed", ["Assassin"], { attack: 9, defense: 2, magic: 1, difficulty: 7 })],
    [4, makeChamp(4, "Jinx", ["Marksman"], { attack: 9, defense: 2, magic: 1, difficulty: 6 })],
    [5, makeChamp(5, "Ornn", ["Tank", "Fighter"], { attack: 5, defense: 9, magic: 3, difficulty: 5 })],
  ]);

  const makeMatch = (
    gameId: number,
    myChamp: number,
    enemyChamp: number,
    win: boolean,
    opts?: {
      gameCreation?: number;
      gameDuration?: number;
      queueId?: number;
      gameMode?: string;
      myPuuid?: string;
      myGameName?: string;
      myTagLine?: string;
      kills?: number;
      deaths?: number;
      assists?: number;
    },
  ): MatchDetail => ({
    gameId,
    gameCreation: opts?.gameCreation ?? Date.now(),
    gameDuration: opts?.gameDuration ?? 1800,
    queueId: opts?.queueId ?? 420,
    gameMode: opts?.gameMode ?? "CLASSIC",
    platformId: "TR1",
    participantIdentities: [
      {
        participantId: 1,
        player: {
          puuid: opts?.myPuuid ?? "me",
          gameName: opts?.myGameName ?? "Me",
          tagLine: opts?.myTagLine ?? "TR1",
          profileIcon: 1,
          platformId: "TR1",
        },
      },
      { participantId: 2, player: { puuid: "enemy", gameName: "Enemy", tagLine: "TR1", profileIcon: 1, platformId: "TR1" } },
    ],
    participants: [
      {
        participantId: 1,
        teamId: 100,
        championId: myChamp,
        stats: {
          win,
          kills: opts?.kills ?? 5,
          deaths: opts?.deaths ?? 2,
          assists: opts?.assists ?? 5,
          totalMinionsKilled: 150,
          neutralMinionsKilled: 0,
          goldEarned: 10000,
          totalDamageDealtToChampions: 20000,
          visionScore: 15,
          champLevel: 15,
        },
      },
      {
        participantId: 2,
        teamId: 200,
        championId: enemyChamp,
        stats: {
          win: !win,
          kills: 2,
          deaths: 5,
          assists: 2,
          totalMinionsKilled: 140,
          neutralMinionsKilled: 0,
          goldEarned: 8000,
          totalDamageDealtToChampions: 12000,
          visionScore: 10,
          champLevel: 14,
        },
      },
    ],
  });

  it("prioritizes champions with high winrate vs enemy picks and needed AP/frontline", () => {
    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5],
      takenIds: new Set([4]),
      allyIds: [2, 3], // 2 AD, 0 AP
      enemyIds: [5], // enemy picked Ornn
      mastery: [{ championId: 1, championLevel: 7, championPoints: 120000 }],
      seasonDetails: [makeMatch(101, 1, 5, true), makeMatch(102, 1, 5, true), makeMatch(103, 3, 5, false), makeMatch(104, 3, 5, false)],
      myPuuid: "me",
      ddById,
    });

    expect(res.team.needsAp).toBe(true);
    // Jinx (4) is taken, so excluded
    expect(res.recommendations.some((r) => r.championId === 4)).toBe(false);
    // Ahri (1) wins 2/2 vs enemy Ornn + adds needed AP + high mastery -> #1
    expect(res.recommendations[0]?.championId).toBe(1);
    expect(res.recommendations[0]?.pros.some((p) => p.text.includes("magic damage"))).toBe(true);
  });

  it("filters strictly by assigned lane and allows meta bot-lane mages when team lacks AP", () => {
    const botDd = new Map<number, DDChampion>([
      ...ddById,
      [6, makeChamp(6, "Kassadin", ["Assassin", "Mage"], { attack: 3, defense: 5, magic: 8, difficulty: 8 })],
      [7, makeChamp(7, "Ziggs", ["Mage"], { attack: 2, defense: 4, magic: 9, difficulty: 4 })],
    ]);
    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5, 6, 7],
      takenIds: new Set(),
      allyIds: [2, 3], // 2 AD, 0 AP
      enemyIds: [5],
      mastery: [{ championId: 6, championLevel: 7, championPoints: 500000 }],
      seasonDetails: [],
      myPuuid: "me",
      ddById: botDd,
      lane: "bottom",
    });

    // Kassadin (6) is mid-only, so never suggested for bottom lane despite 500k mastery
    expect(res.recommendations.some((r) => r.championId === 6)).toBe(false);
    // Ziggs (7) is a meta bot-lane mage and team needs AP
    expect(res.recommendations[0]?.championId).toBe(7);
    expect(res.recommendations[0]?.pros.some((p) => p.text.includes("bot-lane mage"))).toBe(true);
  });

  it("splits stats cleanly between last 30 days and full season and excludes remakes", () => {
    const now = new Date("2026-12-06T00:00:00Z").getTime();
    const daysAgo = (d: number) => now - d * 86_400_000;

    const seasonDetails: MatchDetail[] = [
      // Recent 30 days: Ahri 2W 0L vs Ornn
      makeMatch(201, 1, 5, true, { gameCreation: daysAgo(5), kills: 10, deaths: 2, assists: 8 }),
      makeMatch(202, 1, 5, true, { gameCreation: daysAgo(20), kills: 8, deaths: 2, assists: 6 }),
      // Older than 30 days (this season): Ahri 0W 1L vs Ornn, Darius 3W 0L vs Ornn
      makeMatch(203, 1, 5, false, { gameCreation: daysAgo(45), kills: 2, deaths: 5, assists: 3 }),
      makeMatch(204, 2, 5, true, { gameCreation: daysAgo(50) }),
      makeMatch(205, 2, 5, true, { gameCreation: daysAgo(55) }),
      makeMatch(206, 2, 5, true, { gameCreation: daysAgo(60) }),
      // Remake (< 300s): must be ignored everywhere
      makeMatch(207, 1, 5, false, { gameCreation: daysAgo(1), gameDuration: 180 }),
    ];

    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5],
      takenIds: new Set([5]),
      allyIds: [],
      enemyIds: [5],
      mastery: [],
      seasonDetails,
      myPuuid: "me",
      ddById,
      nowMs: now,
      periodFocus: "30d",
    });

    expect(res.stats.totalMatches).toBe(6);
    expect(res.stats.filteredMatches).toBe(6);
    expect(res.stats.last30Matches).toBe(2);

    const ornnBreakdown = res.enemyBreakdowns.find((b) => b.enemyId === 5);
    expect(ornnBreakdown).toBeDefined();
    expect(ornnBreakdown?.last30.games).toBe(2);
    expect(ornnBreakdown?.last30.wins).toBe(2);
    expect(ornnBreakdown?.last30.winRate).toBe(100);
    expect(ornnBreakdown?.season.games).toBe(6);
    expect(ornnBreakdown?.season.wins).toBe(5);
    expect(ornnBreakdown?.season.winRate).toBe(83);
    // Strictly in "30d" mode, Darius's older 45-60 day wins are excluded; only Ahri appears in 30d bestPicks.
    expect(ornnBreakdown?.bestPicks.map((p) => p.championId)).toEqual([1]);

    // In "season" mode, Darius (3/3, 100%) beats Ahri (2/3, 67%).
    const seasonOnly = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5],
      takenIds: new Set([5]),
      allyIds: [],
      enemyIds: [5],
      mastery: [],
      seasonDetails,
      myPuuid: "me",
      ddById,
      nowMs: now,
      periodFocus: "season",
    });
    expect(seasonOnly.enemyBreakdowns.find((b) => b.enemyId === 5)?.bestPicks[0]?.championId).toBe(2);

    const ahriRec = res.recommendations.find((r) => r.championId === 1);
    expect(ahriRec?.overall.last30.games).toBe(2);
    expect(ahriRec?.overall.last30.wins).toBe(2);
    expect(ahriRec?.overall.season.games).toBe(3);
    expect(ahriRec?.overall.season.wins).toBe(2);
    // Strict 30d display stats exclude older season matches
    expect(ahriRec?.seasonGames).toBe(2);
    const dariusIn30d = res.recommendations.find((r) => r.championId === 2);
    expect(dariusIn30d?.seasonGames).toBe(0);
    expect(dariusIn30d?.vsEnemyGames).toBe(0);
  });

  it("filters by queue mode and computes currentPick even when myChampionId is locked in (takenIds)", () => {
    const seasonDetails: MatchDetail[] = [
      makeMatch(301, 1, 5, true, { queueId: 420 }), // Ranked Solo
      makeMatch(302, 1, 5, false, { queueId: 450, gameMode: "ARAM" }), // ARAM
      makeMatch(303, 1, 5, false, { queueId: 400 }), // Normal Draft
    ];

    const rankedRes = recommendChampions({
      pickableIds: [1, 2, 3],
      takenIds: new Set([1]), // Locked in Ahri
      allyIds: [],
      enemyIds: [5],
      mastery: [],
      seasonDetails,
      myPuuid: "me",
      myChampionId: 1,
      ddById,
      modeFilter: "ranked",
    });

    expect(rankedRes.stats.totalMatches).toBe(3);
    expect(rankedRes.stats.filteredMatches).toBe(1);
    // Excluded from new recommendations because it's locked in, but still shown in currentPick
    expect(rankedRes.recommendations.some((r) => r.championId === 1)).toBe(false);
    expect(rankedRes.currentPick?.championId).toBe(1);
    expect(rankedRes.currentPick?.vsTeam.season.games).toBe(1);
    expect(rankedRes.currentPick?.vsTeam.season.wins).toBe(1);
    expect(rankedRes.currentPick?.perEnemy[0]?.season.winRate).toBe(100);
  });

  it("matches player across OP.GG 78-char PUUIDs and Riot ID gameName#tagLine fallback", () => {
    const lcuUuid = "11111111-2222-3333-4444-555555555555";
    const opgg78 = "x".repeat(78);
    const otherExt = "ext:kas adam#125";

    const res = recommendChampions({
      pickableIds: [1, 2],
      takenIds: new Set(),
      allyIds: [],
      enemyIds: [5],
      mastery: [],
      seasonDetails: [
        makeMatch(401, 1, 5, true, { myPuuid: lcuUuid, myGameName: "Kas Adam", myTagLine: "125" }),
        makeMatch(402, 1, 5, true, { myPuuid: opgg78, myGameName: "Kas Adam", myTagLine: "125" }),
        makeMatch(403, 1, 5, false, { myPuuid: otherExt, myGameName: "Kas Adam", myTagLine: "125" }),
      ],
      myPuuid: lcuUuid,
      myOpggPuuid: opgg78,
      myGameName: "Kas Adam",
      myTagLine: "125",
      ddById,
    });

    expect(res.stats.filteredMatches).toBe(3);
    const ahri = res.recommendations.find((r) => r.championId === 1);
    expect(ahri?.vsEnemy.season.games).toBe(3);
    expect(ahri?.vsEnemy.season.wins).toBe(2);
  });

  it("filters enemyBreakdowns.bestPicks by assigned lane and tags reason categories", () => {
    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5],
      takenIds: new Set(),
      allyIds: [2, 3], // 2 AD, 0 AP
      enemyIds: [5], // Ornn
      mastery: [{ championId: 4, championLevel: 7, championPoints: 150000 }],
      seasonDetails: [
        makeMatch(501, 2, 5, true), // Darius (top) 100% vs Ornn
        makeMatch(502, 2, 5, true),
        makeMatch(503, 4, 5, true), // Jinx (bottom) 50% vs Ornn
        makeMatch(504, 4, 5, false),
      ],
      myPuuid: "me",
      ddById,
      lane: "bottom",
    });

    const ornnBreakdown = res.enemyBreakdowns.find((b) => b.enemyId === 5);
    expect(ornnBreakdown?.bestPicks.map((p) => p.championId)).toEqual([4]);

    const jinxRec = res.recommendations.find((r) => r.championId === 4);
    expect(jinxRec?.pros.some((p) => p.category === "mastery")).toBe(true);
  });

  it("auto-detects exact mode from queueId/gameMode/mapId and filters each queue cleanly", () => {
    expect(detectModeForSession(420, "CLASSIC", 11)).toBe("solo");
    expect(detectModeForSession(440, "CLASSIC", 11)).toBe("flex");
    expect(detectModeForSession(400, "CLASSIC", 11)).toBe("sr");
    expect(detectModeForSession(3110, "CLASSIC", 11)).toBe("sr");
    expect(detectModeForSession(450, "ARAM", 12)).toBe("aram");
    expect(detectModeForSession(2400, "KIWI", 12)).toBe("mayhem");
    expect(detectModeForSession(3270, "ARAM", 12)).toBe("mayhem");
    expect(detectModeForSession(1700, "CHERRY", 30)).toBe("arena");
    expect(detectModeForSession(undefined, undefined, undefined)).toBe("all");

    const seasonDetails: MatchDetail[] = [
      makeMatch(601, 1, 5, true, { queueId: 420, gameMode: "CLASSIC" }),
      makeMatch(602, 1, 5, false, { queueId: 440, gameMode: "CLASSIC" }),
      makeMatch(603, 1, 5, true, { queueId: 450, gameMode: "ARAM" }),
      makeMatch(604, 1, 5, false, { queueId: 2400, gameMode: "KIWI" }),
      makeMatch(605, 1, 5, true, { queueId: 1700, gameMode: "CHERRY" }),
    ];

    const run = (modeFilter: "solo" | "flex" | "mayhem" | "aram" | "arena" | "sr") =>
      recommendChampions({
        pickableIds: [1],
        takenIds: new Set(),
        allyIds: [],
        enemyIds: [5],
        mastery: [],
        seasonDetails,
        myPuuid: "me",
        ddById,
        modeFilter,
      }).stats.filteredMatches;

    expect(run("solo")).toBe(1);
    expect(run("flex")).toBe(1);
    expect(run("mayhem")).toBe(1);
    expect(run("aram")).toBe(1);
    expect(run("arena")).toBe(1);
    expect(run("sr")).toBe(2);
  });

  it("rewards strong situational KDA and exposes highlight tags", () => {
    const res = recommendChampions({
      pickableIds: [1, 3],
      takenIds: new Set(),
      allyIds: [2, 4], // 2 AD, 0 AP
      enemyIds: [5],
      mastery: [],
      seasonDetails: [
        // Ahri: 2W vs Ornn, high KDA (10/1/10 = 20 KDA)
        makeMatch(701, 1, 5, true, { kills: 10, deaths: 1, assists: 10 }),
        makeMatch(702, 1, 5, true, { kills: 8, deaths: 1, assists: 10 }),
        // Zed: 2W vs Ornn, low KDA (4/8/2 = 0.75 KDA)
        makeMatch(703, 3, 5, true, { kills: 4, deaths: 8, assists: 2 }),
        makeMatch(704, 3, 5, true, { kills: 4, deaths: 8, assists: 2 }),
      ],
      myPuuid: "me",
      ddById,
    });

    const ahri = res.recommendations.find((r) => r.championId === 1);
    const zed = res.recommendations.find((r) => r.championId === 3);
    expect(ahri).toBeDefined();
    expect(zed).toBeDefined();
    expect(ahri!.score).toBeGreaterThan(zed!.score);
    expect(ahri!.highlights).toEqual(expect.arrayContaining(["vs", "wr", "kda", "comp"]));
    expect(zed!.highlights).not.toContain("kda");
  });

  it("suggests lane meta & comp-fit picks even for unplayed champions", () => {
    const extDd = new Map<number, DDChampion>([
      ...ddById.entries(),
      [10, makeChamp(10, "Kaisa", ["Marksman", "Mage"], { attack: 8, defense: 3, magic: 5, difficulty: 6 })],
      [11, makeChamp(11, "Ziggs", ["Mage"], { attack: 2, defense: 3, magic: 9, difficulty: 4 })],
      [12, makeChamp(12, "Seraphine", ["Mage", "Support"], { attack: 2, defense: 4, magic: 8, difficulty: 4 })],
      [13, makeChamp(13, "Caitlyn", ["Marksman"], { attack: 9, defense: 2, magic: 2, difficulty: 6 })],
    ]);

    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5, 10, 11, 12, 13],
      takenIds: new Set([4]), // Jinx already taken
      allyIds: [2, 3], // AD top & AD assassin -> team lacks AP
      enemyIds: [5],
      mastery: [{ championId: 13, championLevel: 7, championPoints: 90000 }], // Player mains Caitlyn
      seasonDetails: [makeMatch(901, 13, 5, true)],
      myPuuid: "me",
      ddById: extDd,
      lane: "bottom",
    });

    expect(res.recommendations.map((r) => r.name)).toEqual(["Caitlyn"]);
    const metaIds = res.metaRecommendations.map((m) => m.name);
    expect(metaIds.length).toBeGreaterThan(0);
    // Ziggs & Seraphine are BOT_AP_META so they rank high when team needs AP
    expect(metaIds).toContain("Ziggs");
    expect(metaIds).not.toContain("Jinx");
    expect(metaIds).not.toContain("Caitlyn");
  });

  it("strictly honors selected Mid lane for metaRecommendations and tailors to team & enemy comp", () => {
    const midDd = new Map<number, DDChampion>([
      ...ddById.entries(),
      [20, makeChamp(20, "Orianna", ["Mage", "Support"], { attack: 4, defense: 3, magic: 9, difficulty: 7 })],
      [21, makeChamp(21, "Yone", ["Fighter", "Assassin"], { attack: 8, defense: 4, magic: 4, difficulty: 8 })],
      [22, makeChamp(22, "Galio", ["Tank", "Mage"], { attack: 1, defense: 10, magic: 6, difficulty: 5 })],
      [23, makeChamp(23, "Thresh", ["Support", "Tank"], { attack: 5, defense: 6, magic: 6, difficulty: 7 })],
      [24, makeChamp(24, "Viego", ["Fighter", "Assassin"], { attack: 6, defense: 4, magic: 2, difficulty: 5 })],
      [25, makeChamp(25, "Leona", ["Tank", "Support"], { attack: 4, defense: 8, magic: 3, difficulty: 4 })],
    ]);

    const res = recommendChampions({
      pickableIds: [1, 2, 3, 4, 5, 20, 21, 22, 23, 24, 25],
      takenIds: new Set([1]), // Ahri taken
      allyIds: [2, 4], // Darius + Jinx (2 AD, 0 AP, 1 frontline)
      enemyIds: [5, 25], // Enemy has 2 tanks (Ornn, Leona)
      mastery: [{ championId: 3, championLevel: 7, championPoints: 80000 }], // Player mains Zed
      seasonDetails: [makeMatch(951, 3, 5, true)],
      myPuuid: "me",
      ddById: midDd,
      lane: "middle",
    });

    const metaNames = res.metaRecommendations.map((m) => m.name);
    expect(metaNames.length).toBeGreaterThan(0);
    // Must ONLY suggest Mid-viable champions (never Darius, Jinx, Ornn, Thresh, Viego, Leona)
    for (const offLane of ["Darius", "Jinx", "Ornn", "Thresh", "Viego", "Leona"]) {
      expect(metaNames).not.toContain(offLane);
    }
    // Team lacks AP -> Orianna / Galio (Mid AP) should be suggested
    expect(metaNames).toContain("Orianna");
    expect(metaNames).toContain("Galio");
    // Enemy team composition & archetypes analyzed alongside your team
    expect(res.enemyTeam.frontlineCount).toBe(2);
    expect(res.enemyTeam.archetypes.map((a) => a.label)).toContain("Vanguard");
    expect(res.team.archetypes.map((a) => a.label)).toContain("Juggernaut");
  });
});
