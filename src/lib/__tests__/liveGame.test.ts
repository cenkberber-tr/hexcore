import { describe, expect, it } from "vitest";
import { arenaOrder, byLane, fromOpgg, fromSession, mergeLive, mergeRanks, missingFrom, rankFromClient, recentOf, streakOf, tagsOf, teamNumbers, withGames, withLanes, type LivePlayer, type OpggLiveGame } from "@/lib/liveGame";
import type { GameflowSession, MatchGame, RankedQueue } from "@/lib/types";

const session = {
  phase: "InProgress",
  map: { id: 11 },
  gameData: {
    gameId: 77,
    queue: { id: 420, description: "", gameMode: "CLASSIC" },
    teamOne: [
      { puuid: "me", selectedPosition: "MIDDLE", teamParticipantId: 4, gameCustomization: { perks: JSON.stringify({ perkIds: [8112, 1], perkSubStyle: 8300 }) } },
      { puuid: "duo", championId: 64, selectedPosition: "JUNGLE", teamParticipantId: 4 },
      { championId: 51, selectedPosition: "BOTTOM", teamParticipantId: 9, gameCustomization: { perks: "{broken" } },
    ],
    teamTwo: [{ puuid: "foe", championId: 157, selectedPosition: "", teamParticipantId: 7 }, { championId: 22, botDifficulty: "HARD", puuid: "bot" }],
    playerChampionSelections: [{ puuid: "me", championId: 103, spell1Id: 4, spell2Id: 14 }],
  },
} as unknown as GameflowSession;

const opgg: OpggLiveGame = {
  game_id: "x",
  created_at: "2026-12-25T05:38:56+09:00",
  game_map: "SUMMONERS_RIFT",
  queue_id: 420,
  teams: [{ key: "BLUE", banned_champions: [58, null] }, { key: "RED", banned_champions: null }],
  participants: [
    {
      team_key: "BLUE", champion_id: 103, position: null, spells: [4, 14], rune_build: { primary_rune_ids: [8112], secondary_page_id: 8300 },
      most_champion_stat: { play: 43, win: 26, kill: 275, death: 100, assist: 225 }, champion_mastery: { level: 27, points: 264604 }, season_kda: { play: 100, win: 0, kill: 1, death: 0, assist: 1 },
      summoner: { game_name: "Ben", tagline: "TR1", profile_image_url: "https://x/profileIcon586.jpg", level: 714 },
      league_stats: [{ game_type: "FLEXRANKED", win: 1, lose: 2, tier_info: { tier: "GOLD", division: 3, lp: 5 } }, { game_type: "SOLORANKED", win: 60, lose: 40, tier_info: { tier: "CHALLENGER", division: 1, lp: 900 } }],
      last_season: { tier: "DIAMOND", division: 2 },
    },
    { team_key: "BLUE", champion_id: 51, spells: [4, 7], summoner: { game_name: "Gizli", tagline: "X" } },
    { team_key: "RED", champion_id: 157, spells: null, most_champion_stat: null, summoner: { game_name: "Rakip", tagline: "EUW" }, league_stats: [] },
  ],
};

describe("the client's game", () => {
  const game = fromSession(session, "me")!;
  it("reads who plays what", () => {
    expect(game).toMatchObject({ id: "77", queueId: 420, rift: true, startedAt: null });
    expect(game.players.map((p) => [p.teamId, p.championId, p.lane, !!p.me, !!p.bot])).toEqual([
      [100, 103, "middle", true, false],
      [100, 64, "jungle", false, false],
      [100, 51, "bottom", false, false],
      [200, 157, null, false, false],
      [200, 22, null, false, true],
    ]);
    expect(game.players[0]).toMatchObject({ spells: [4, 14], keystone: 8112, subStyle: 8300 });
    expect(game.players[4]!.puuid).toBeUndefined();
  });
  it("numbers parties of two or more only", () => {
    expect(game.players.map((p) => p.party)).toEqual([1, 1, undefined, undefined, undefined]);
  });
  it("is nothing without players", () => {
    expect(fromSession(undefined)).toBeNull();
    expect(fromSession({ phase: "InProgress", gameData: { queue: { id: 1, description: "", gameMode: "X" } } })).toBeNull();
  });
});

describe("OP.GG's game", () => {
  const game = fromOpgg(opgg)!;
  it("reads ranks, records and bans", () => {
    expect(game).toMatchObject({ queueId: 420, gameMode: "CLASSIC", rift: true, bans: { 100: [58], 200: [] }, startedAt: Date.parse("2026-12-24T20:38:56Z") });
    expect(game.players[0]).toMatchObject({ rank: { queue: "solo", tier: "CHALLENGER", division: "NA", lp: 900 }, champion: { games: 43, wins: 26 }, icon: 586, lastSeason: { tier: "DIAMOND", division: "II" } });
    // Known and unranked, never played the champion.
    expect(game.players[2]).toMatchObject({ rank: null, champion: { games: 0 }, spells: [] });
    // The season's wins aren't told: nothing may read as 0 %.
    expect(game.players[0]!.season).toEqual({ games: 100, kills: 1, deaths: 0, assists: 1 });
    expect(fromOpgg({ ...opgg, queue_id: 440 })!.players[0]!.rank).toMatchObject({ queue: "flex", division: "III" });
  });
  it("knows how many hide their name", () => {
    const of = (blue: number, red: number, game_map = "SUMMONERS_RIFT") => fromOpgg({ game_map, participants: [...Array(blue).fill({ team_key: "BLUE" }), ...Array(red).fill({ team_key: "RED" })] })!;
    expect([missingFrom(of(4, 5), 100), missingFrom(of(4, 5), 200), missingFrom(of(2, 4), 100)]).toEqual([1, 0, 3]);
    expect([missingFrom(of(1, 1), 100), missingFrom(of(6, 2, "CHERRY"), 200)]).toEqual([0, 0]);
    expect(missingFrom({ ...of(4, 4), custom: true }, 100)).toBe(0);
    expect([missingFrom(of(4, 4), 100), missingFrom(of(4, 4), 200)]).toEqual([1, 1]);
  });
  it("says what those left out play, on their side, and not who they are", () => {
    const team = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ puuid: `p${from + i}`, championId: from + i }));
    const pick = (id: number) => ({ puuid: `p${id}`, championId: id, spell1Id: 4, spell2Id: 32 });
    const of = (teamOne: object[], teamTwo: object[], order: number[]) =>
      fromSession({ phase: "InProgress", map: { id: 12 }, gameData: { gameId: 1, queue: { id: 2400, gameMode: "KIWI" }, teamOne, teamTwo, playerChampionSelections: order.map(pick) } } as unknown as GameflowSession)!.hidden;
    const ten = [1, 2, 3, 4, 5, 11, 12, 13, 14, 15];
    const seen = (championId: number) => ({ championId, spells: [4, 32] });
    expect(of(team(1, 4), team(11, 5), ten)).toEqual({ 100: [seen(5)], 200: [] });
    expect(of(team(1, 5), team(11, 3), [...ten].reverse())).toEqual({ 100: [], 200: [seen(15), seen(14)] });
    // Both short: by the order of the picks, whichever team comes first.
    expect(of(team(1, 4), team(11, 4), ten)).toEqual({ 100: [seen(5)], 200: [seen(15)] });
    expect(of(team(1, 4), team(11, 4), [11, 12, 13, 14, 15, 1, 2, 3, 4, 5])).toEqual({ 100: [seen(5)], 200: [seen(15)] });
    // An order the known players don't agree with says nothing.
    expect(of(team(1, 4), team(11, 4), [1, 11, 2, 12, 3, 13, 4, 14, 5, 15])).toBeUndefined();
    expect(of(team(1, 5), team(11, 5), ten)).toBeUndefined();
  });
  it("is nothing when nobody is in it", () => {
    expect(fromOpgg(null)).toBeNull();
    expect(fromOpgg({ participants: [] })).toBeNull();
  });
  it("fills in the client's game and never names who hides", () => {
    const base = fromSession(session, "me")!;
    base.players[0] = { ...base.players[0]!, gameName: "ben", tagLine: "tr1", rank: { queue: "solo", tier: "MASTER", division: "NA", lp: 1, wins: 1, losses: 1 } };
    const both = mergeLive(base, game);
    expect(both.players[0]).toMatchObject({ me: true, puuid: "me", key: "100:0", gameName: "ben", lane: "middle", rank: { tier: "MASTER" }, champion: { games: 43 }, mastery: { level: 27 } });
    // Not in the public game: whatever the client knew of them goes.
    expect(both.players[1]).toEqual({ key: "100:1", teamId: 100, championId: 64, gameName: "", tagLine: "", lane: "jungle", spells: [], party: 1 });
    expect(both.players[2]).toMatchObject({ championId: 51, gameName: "", tagLine: "" });
    expect(both.players[3]).toMatchObject({ puuid: "foe", gameName: "Rakip", rank: null });
    expect(both.players[4]).toMatchObject({ bot: true, championId: 22 });
    expect(both.bans[100]).toEqual([58]);
    expect(both.startedAt).toBe(game.startedAt);
  });
  it("finds Arena's players whichever side each source puts them on", () => {
    const one = (key: string, teamId: 100 | 200, championId: number, more: Partial<LivePlayer> = {}): LivePlayer => ({ key, teamId, championId, gameName: "", tagLine: "", spells: [], ...more });
    const arena = { ...fromSession(session, "me")!, gameMode: "CHERRY", queueId: 1700, players: [one("100:0", 100, 1, { puuid: "a" }), one("200:0", 200, 2, { puuid: "b", party: 1 }), one("200:1", 200, 3, { puuid: "c", party: 1, me: true })] };
    const seen = { ...arena, players: [one("100:0", 100, 1, { gameName: "A", tagLine: "1" }), one("100:1", 100, 2, { gameName: "B", tagLine: "1" })] };
    const both = mergeLive(arena, seen);
    expect(both.players.map((p) => p.puuid)).toEqual(["a", "b", "c"]);
    // A party on both of the client's sides is still one.
    const split = { ...session, gameData: { ...(session as never as { gameData: object }).gameData, queue: { id: 1750, description: "", gameMode: "CHERRY" }, teamOne: [{ puuid: "a", championId: 1, teamParticipantId: 5 }], teamTwo: [{ puuid: "b", championId: 2, teamParticipantId: 5 }, { puuid: "c", championId: 3, teamParticipantId: 6 }] } } as unknown as GameflowSession;
    const parties = fromSession(split, "a")!.players;
    expect(parties.map((p) => p.party)).toEqual([1, 1, undefined]);
    expect(arenaOrder(parties, (p) => !!p.me).map((p) => p.puuid)).toEqual(["a", "b", "c"]);
    // On the Rift the other side's player is somebody else.
    expect(mergeLive({ ...arena, gameMode: "CLASSIC", queueId: 420 }, seen).players[1]!.puuid).toBeUndefined();
    expect(arenaOrder(both.players, (p) => !!p.me).map((p) => p.key)).toEqual(["200:1", "200:0", "100:0"]);
  });
});

const g = (win: boolean, at: number, championId = 1, gameDuration = 1800) =>
  ({ gameCreation: at, gameDuration, gameMode: "CLASSIC", participants: [{ championId, stats: { win, kills: 4, deaths: 2, assists: 6 } }] }) as unknown as MatchGame;
const player = (more: Partial<LivePlayer>): LivePlayer => ({ key: "k", teamId: 100, championId: 1, gameName: "a", tagLine: "b", spells: [], ...more });
const rec = (games: number, wins: number) => ({ games, wins, kills: 0, deaths: 0, assists: 0 });

describe("what the numbers say", () => {
  it("counts the last games, newest first and without remakes", () => {
    const r = recentOf([g(false, 1), g(true, 3, 2), g(true, 2), g(false, 9, 1, 120)], 1);
    expect(r).toMatchObject({ games: 3, wins: 2, results: [true, true, false], onChampion: 2, championWins: 1, kills: 12, deaths: 6, assists: 18 });
    expect(streakOf(r)).toEqual({ won: true, n: 2 });
    expect(streakOf(recentOf([], 1))).toBeNull();
  });
  it("takes the queue's own rank first", () => {
    const q = (queueType: string, tier: string) => ({ queueType, tier, division: "II", leaguePoints: 3, wins: 1, losses: 2 }) as RankedQueue;
    const both = [q("RANKED_SOLO_5x5", "GOLD"), q("RANKED_FLEX_SR", "SILVER")];
    expect(rankFromClient(420, both)?.tier).toBe("GOLD");
    expect(rankFromClient(440, both)?.tier).toBe("SILVER");
    expect(rankFromClient(450, [q("RANKED_SOLO_5x5", ""), both[1]!])?.queue).toBe("flex");
    expect(rankFromClient(420, [q("RANKED_SOLO_5x5", "NONE")])).toBeNull();
  });
  it("never reads the client's missing losses as winning everything", () => {
    const client = rankFromClient(420, [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "I", leaguePoints: 17, wins: 40, losses: 0 } as RankedQueue])!;
    expect(client).toMatchObject({ lp: 17, wins: 0, losses: 0 });
    const opgg = { queue: "solo" as const, tier: "GOLD", division: "II", lp: 90, wins: 40, losses: 38 };
    expect(withGames(client, opgg)).toEqual({ ...client, wins: 40, losses: 38 });
    expect(withGames(client, { ...opgg, queue: "flex" })).toEqual(client);
    expect(withGames({ ...opgg, wins: 5 }, opgg)!.wins).toBe(5);
    expect(withGames(null, opgg)).toBeNull();
  });
  it("keeps both queues' ranks, the client's first", () => {
    const r = (queue: "solo" | "flex", lp: number, wins = 0, losses = 0) => ({ queue, tier: "GOLD", division: "I", lp, wins, losses });
    const opgg = { solo: r("solo", 1, 5, 4), flex: r("flex", 2, 3, 3) };
    expect(mergeRanks({ solo: r("solo", 9), flex: null }, opgg)).toEqual({ solo: r("solo", 9, 5, 4), flex: r("flex", 2, 3, 3) });
    expect(mergeRanks(undefined, opgg)).toBe(opgg);
    expect(mergeRanks({ solo: null, flex: null }, { solo: null, flex: null })).toEqual({ solo: null, flex: null });
  });
  it("tells what stands out", () => {
    const tags = (p: Partial<LivePlayer>) => tagsOf(player(p)).map((x) => x.tag);
    expect(tags({ champion: rec(50, 30), season: rec(100, 50) })).toEqual(["main", "strong"]);
    expect(tags({ champion: rec(0, 0), mastery: { level: 2, points: 900 } })).toEqual(["new"]);
    expect(tags({ champion: rec(0, 0), mastery: { level: 20, points: 300_000 } })).toEqual([]);
    expect(tags({ recent: recentOf([g(false, 3), g(false, 2), g(false, 1)], 1) })).toEqual(["loseStreak"]);
    expect(tags({})).toEqual([]);
  });
  it("averages a team over who is known", () => {
    const rank = (tier: string, division: string, wins: number, losses: number) => ({ queue: "solo" as const, tier, division, lp: 0, wins, losses });
    const n = teamNumbers([player({ rank: rank("GOLD", "II", 60, 40) }), player({ rank: rank("GOLD", "IV", 40, 60) }), player({ rank: null })]);
    expect(n.winRate).toBe(50);
    expect(n.kda).toBeNull();
    expect(n.rank).toEqual({ tier: "GOLD", division: "III" });
    expect(teamNumbers([player({})])).toEqual({ winRate: null, kda: null, rank: null });
  });
  it("puts Smite in the jungle and orders by lane", () => {
    const team = [player({ key: "a", championId: 1 }), player({ key: "b", championId: 2, spells: [4, 11] }), player({ key: "c", championId: 3 })];
    const seen: unknown[] = [];
    const out = withLanes(team, (ids, taken) => (seen.push(ids, taken), new Map([[1, "utility"], [3, "top"]])));
    expect(seen).toEqual([[1, 3], ["jungle"]]);
    expect(byLane(out).map((p) => p.key)).toEqual(["c", "b", "a"]);
    const given = [player({ lane: "top" }), player({})];
    expect(withLanes(given, () => new Map())).toBe(given);
  });
});
