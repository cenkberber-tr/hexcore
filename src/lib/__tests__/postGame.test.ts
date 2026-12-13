import { describe, expect, it } from "vitest";
import { availableGroups, axisTicks, bestOf, columnOptions, fromEogBlock, fromHistory, GRAPH_GROUPS, kdaRatio, playersOf, STAT_GROUPS, statOf, topChallenge, type EogBlock, type UpdatedChallenge } from "../postGame";

const player = (puuid: string, stats: Record<string, number>, more = {}) => ({ puuid, summonerId: 1, riotIdGameName: puuid, riotIdTagLine: "TR1", championId: 1, items: [1, 2], stats, ...more });
const block = (more: Partial<EogBlock> = {}): EogBlock => ({
  gameId: 5,
  gameLength: 600,
  gameMode: "CLASSIC",
  localPlayer: player("me", {}, { wins: 3, losses: 2 }),
  teams: [
    { teamId: 100, isPlayerTeam: true, isWinningTeam: true, players: [player("me", { CHAMPIONS_KILLED: 4, NUM_DEATHS: 0, ASSISTS: 2, MINIONS_KILLED: 100, NEUTRAL_MINIONS_KILLED: 20, LEVEL: 14, VISION_SCORE: 9, MAGIC_DAMAGE_TAKEN: 7, PLAYER_AUGMENT_1: 0 }, { level: 300 })] },
    { teamId: 200, isPlayerTeam: false, isWinningTeam: false, players: [player("foe", { CHAMPIONS_KILLED: 1, MINIONS_KILLED: 150 }, { wasAfk: true })] },
  ],
  ...more,
});

describe("end-of-game block", () => {
  it("reads stats into match history's names", () => {
    const g = fromEogBlock(block());
    const me = playersOf(g)[0]!;
    expect(me.local).toBe(true);
    expect(me.level).toBe(14);
    expect(me.stats).toMatchObject({ kills: 4, deaths: 0, assists: 2, magicalDamageTaken: 7 });
    expect(me.items).toEqual([1, 2, 0, 0, 0, 0, 0]);
    expect(me.augments).toEqual([]);
    expect(kdaRatio(me.stats)).toBe(6);
    expect(statOf(me, "cs")).toBe(120);
    expect(bestOf(g, "cs")).toBe(150);
    expect(playersOf(g)[1]!.leaver).toBe(true);
    expect(g.record).toEqual({ wins: 3, losses: 2 });
  });

  it("names the result", () => {
    expect(fromEogBlock(block()).result).toBe("victory");
    const early = { gameEndedInEarlySurrender: true };
    expect(fromEogBlock(block(early)).result).toBe("remake");
    expect(fromEogBlock(block({ ...early, teamEarlySurrendered: true, causedEarlySurrender: true })).result).toBe("remake-leaver");
    expect(fromEogBlock(block({ ...early, teamEarlySurrendered: true, earlySurrenderAccomplice: true })).result).toBe("remake-loss");
  });

  it("splits Arena into its teams, best place first", () => {
    const p = (id: string, team: number, place: number) => player(id, { PLAYER_SUBTEAM: team, PLAYER_SUBTEAM_PLACEMENT: place });
    const g = fromEogBlock(block({ gameMode: "CHERRY", teams: [{ teamId: 100, isPlayerTeam: true, isWinningTeam: false, players: [p("me", 3, 2), p("a", 1, 1), p("b", 3, 2)] }] }));
    expect(g.teams.map((x) => [x.subteam, x.place, x.mine, x.players.length])).toEqual([[1, 1, false, 1], [3, 2, true, 2]]);
    expect(g.result).toBe("place");
    expect(g.place).toBe(2);
  });

  it("offers crowd control and vision only when someone has any", () => {
    expect(columnOptions(fromEogBlock(block()))).toEqual([
      ["totalDamageDealtToChampions", "totalDamageTaken"],
      ["goldEarned", "cs", "visionScore"],
    ]);
  });

  it("reads a match history game the same way", () => {
    const g = fromHistory(
      {
        gameId: 1, gameDuration: 60, gameCreation: 0, gameMode: "KIWI",
        participants: [{ participantId: 1, teamId: 100, championId: 2, stats: { win: true, kills: 3, champLevel: 18, item0: 5, playerAugment1: 9, neutralMinionsKilled: 2 } }],
        participantIdentities: [{ participantId: 1, player: { gameName: "a", tagLine: "b", puuid: "x" } }],
      },
      "x",
    );
    expect(g.result).toBe("victory");
    expect(playersOf(g)[0]).toMatchObject({ level: 18, augments: [9], local: true });
    // The Howling Abyss has no jungle rows, and rows without numbers go away with their group.
    expect(availableGroups(STAT_GROUPS, g).map((x) => x.rows.map((r) => r.key))).toEqual([["kda"]]);
    expect(GRAPH_GROUPS.every((x) => x.rows.every(Boolean))).toBe(true);
  });
});

describe("graph axis", () => {
  it("uses round steps", () => {
    expect(axisTicks(0)).toEqual([0]);
    expect(axisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(axisTicks(41000)).toEqual([0, 10000, 20000, 30000, 40000]);
  });
});

describe("top challenge", () => {
  it("puts a gained level first and skips capstones", () => {
    const c = (id: number, more: Partial<UpdatedChallenge>): UpdatedChallenge => ({ id, name: "", currentLevel: "GOLD", previousLevel: "GOLD", currentValue: 5, currentThreshold: 0, nextThreshold: 10, ...more });
    expect(topChallenge([c(1, {}), c(2, { currentLevel: "IRON", previousLevel: "NONE" }), c(3, { isCapstone: true, currentLevel: "DIAMOND" })])?.id).toBe(2);
    expect(topChallenge([])).toBeUndefined();
  });
});
