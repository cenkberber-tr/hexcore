import { describe, expect, it } from "vitest";
import { dragonsOf, formOf, historyResult, leadPoints, mostPlayed, niceTicks, readOverview, type SummaryGame, type Timeline } from "@/lib/matchOverview";

describe("match history results", () => {
  it("names each ending as the client does", () => {
    expect(historyResult({ win: true })).toBe("victory");
    expect(historyResult({ win: false })).toBe("defeat");
    expect(historyResult({ win: true, gameEndedInEarlySurrender: true })).toBe("remake");
    expect(historyResult({ gameEndedInEarlySurrender: true, causedEarlySurrender: true, teamEarlySurrendered: true })).toBe("remake-leaver");
    expect(historyResult({ gameEndedInEarlySurrender: true, earlySurrenderAccomplice: true })).toBe("remake-loss");
    expect(historyResult({ win: true }, "Abort_AntiCheatExit")).toBe("terminated");
  });
});

describe("the summary", () => {
  const g = (championId: number, result: SummaryGame["result"], kills = 0, deaths = 0, assists = 0): SummaryGame => ({ championId, result, kills, deaths, assists });
  it("takes the three most played, the recent one first in a tie", () => {
    const top = mostPlayed([g(1, "victory"), g(2, "defeat"), g(2, "defeat"), g(3, "victory"), g(4, "victory")]);
    expect(top.map((c) => c.championId)).toEqual([2, 1, 3]);
    expect(top[0]).toMatchObject({ games: 2, share: 40 });
  });
  it("leaves remakes out of the form", () => {
    expect(formOf([g(1, "victory", 5, 2, 3), g(1, "defeat", 1, 2, 3), g(1, "remake", 0, 9, 0)])).toEqual({ wins: 1, losses: 1, rate: 50, kda: 3 });
    expect(formOf([])).toEqual({ wins: 0, losses: 0, rate: 0, kda: 0 });
  });
});

describe("the timeline", () => {
  const people = [
    { participantId: 1, teamId: 100, championId: 11 },
    { participantId: 2, teamId: 100, championId: 12 },
    { participantId: 6, teamId: 200, championId: 16 },
  ];
  const gold = (a: number, b: number, c: number) => ({ "1": { participantId: 1, totalGold: a }, "2": { participantId: 2, totalGold: b }, "6": { participantId: 6, totalGold: c } });
  const at = { x: 100, y: 200 };
  const tl: Timeline = {
    frames: [
      { timestamp: 0, participantFrames: gold(500, 500, 500), events: [] },
      {
        timestamp: 60000,
        participantFrames: gold(900, 700, 1200),
        events: [
          { type: "CHAMPION_KILL", timestamp: 30000, killerId: 6, victimId: 1, position: at },
          { type: "CHAMPION_KILL", timestamp: 31000, killerId: 0, victimId: 6, position: at },
          { type: "BUILDING_KILL", timestamp: 32000, killerId: 6, teamId: 100, buildingType: "TOWER_BUILDING", position: at },
          { type: "ELITE_MONSTER_KILL", timestamp: 33000, killerId: 6, monsterType: "DRAGON", monsterSubType: "FIRE_DRAGON", position: at },
          { type: "ELITE_MONSTER_KILL", timestamp: 34000, killerId: 6, monsterType: "HORDE", position: at },
          { type: "WARD_PLACED", timestamp: 35000, killerId: 0 },
        ],
      },
    ],
  };
  it("reads it from the shown player's side", () => {
    const o = readOverview(people, 6, tl)!;
    expect(o.players.map((p) => p.participantId)).toEqual([6, 1, 2]);
    expect(o.gold[1]).toMatchObject({ mine: 1200, theirs: 1600 });
    const { mine, theirs } = o.events[1]!.sides;
    expect(mine).toMatchObject({ kills: 1, objective: "dragon" });
    expect(mine.rows).toEqual([{ championId: 16, victims: [{ championId: 11 }, { objective: "tower", side: "theirs" }, { objective: "fire", side: "mine" }] }]);
    expect(theirs).toMatchObject({ kills: 1, objective: null, rows: [{ championId: null, victims: [{ championId: 16 }] }] });
    expect(o.kills.map((k) => [k.killer, k.victim, k.side])).toEqual([[6, 1, "mine"], [0, 6, "theirs"]]);
    expect(o.buildings).toMatchObject([{ building: "tower", side: "mine" }]);
  });
  it("has nothing to show without frames or the player", () => {
    expect(readOverview(people, 6, { frames: [] })).toBeNull();
    expect(readOverview(people, 6, undefined)).toBeNull();
    expect(readOverview(people, 9, tl)).toBeNull();
  });
  it("lists a team's dragons", () => {
    expect(dragonsOf(tl, new Set([6]))).toEqual(["FIRE_DRAGON"]);
    expect(dragonsOf(tl, new Set([1, 2]))).toEqual([]);
  });
});

describe("the chart", () => {
  it("cuts the lead where it changes hands", () => {
    expect(leadPoints([{ x: 0, y: 10 }, { x: 10, y: -30 }])).toEqual([{ x: 0, y: 10 }, { x: 2.5, y: 0 }, { x: 10, y: -30 }]);
    expect(leadPoints([{ x: 0, y: 0 }, { x: 10, y: 5 }])).toHaveLength(2);
  });
  it("steps in round numbers", () => {
    expect(niceTicks(-3000, 3000, 10)).toEqual([-3000, -2500, -2000, -1500, -1000, -500, 0, 500, 1000, 1500, 2000, 2500, 3000]);
    expect(niceTicks(0, 1282000, 5)).toEqual([0, 200000, 400000, 600000, 800000, 1000000, 1200000]);
    expect(niceTicks(0, 0, 5)).toEqual([0]);
  });
});
