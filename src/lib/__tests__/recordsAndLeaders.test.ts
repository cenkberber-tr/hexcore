import { describe, expect, it, vi } from "vitest";
import { findRecords } from "@/features/lookup/PlayerRecords";
import { opggChampionName } from "../leaderboards";
import type { MatchGame } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const game = (id: number, stats: Partial<MatchGame["participants"][number]["stats"]>, extra: Partial<MatchGame> = {}): MatchGame => ({
  gameId: id,
  gameCreation: 1_700_000_000_000 + id,
  gameDuration: 1800,
  gameMode: "CLASSIC",
  queueId: 420,
  mapId: 11,
  participants: [
    {
      championId: 119,
      spell1Id: 4,
      spell2Id: 14,
      stats: {
        win: true,
        kills: 0,
        deaths: 0,
        assists: 0,
        totalMinionsKilled: 0,
        neutralMinionsKilled: 0,
        goldEarned: 0,
        totalDamageDealtToChampions: 0,
        visionScore: 0,
        champLevel: 18,
        ...stats,
      },
    },
  ],
  ...extra,
});

describe("player records", () => {
  it("finds the best match for each record, leaving remakes out", () => {
    const games = [
      game(1, { kills: 12, deaths: 2, assists: 3, totalMinionsKilled: 200 }),
      game(2, { kills: 20, deaths: 9, assists: 1, pentaKills: 1 }),
      game(3, { kills: 30 }, { gameDuration: 200 }), // remake: ignored
      game(5, { kills: 90, goldEarned: 135_102 }, { queueId: 3140, gameMode: "PRACTICETOOL" }), // Practice Tool: ignored
      game(4, { kills: 3, assists: 20 }, { mapId: 12, queueId: 450 }), // ARAM: no CS record
    ];
    const byId = new Map(findRecords(games).map((r) => [r.def.id, r.game.gameId]));
    expect(byId.get("kills")).toBe(2);
    expect(byId.get("assists")).toBe(4);
    expect(byId.get("multi")).toBe(2);
    expect(byId.get("cs")).toBe(1);
    expect(byId.get("kda")).toBe(4);
  });
});

describe("OP.GG champion names", () => {
  it("turns English names into OP.GG's constant names", () => {
    expect(opggChampionName("Miss Fortune")).toBe("MISS_FORTUNE");
    expect(opggChampionName("Nunu & Willump")).toBe("NUNU_WILLUMP");
    expect(opggChampionName("Kai'Sa")).toBe("KAISA");
    expect(opggChampionName("Dr. Mundo")).toBe("DR_MUNDO");
    expect(opggChampionName("Renata Glasc")).toBe("RENATA_GLASC");
    expect(opggChampionName("Jarvan IV")).toBe("JARVAN_IV");
    expect(opggChampionName("Wukong")).toBe("WUKONG");
  });
});

describe("chroma names", () => {
  it("keeps only the chroma's own name", async () => {
    const { chromaLabel } = await import("@/features/champions/ChromaViewer");
    expect(chromaLabel("Ay Canavarı Annie (Yakut)", "Ay Canavarı Annie")).toBe("Yakut");
    expect(chromaLabel("Ejderbıçak Talon Ametist", "Ejderbıçak Talon")).toBe("Ametist");
    expect(chromaLabel("Something else", "Talon")).toBe("Something else");
  });
});

describe("League of Graphs style score", () => {
  it("rewards rank, win rate and KDA against the champion's average", async () => {
    const { leaderScore } = await import("../leaderboards");
    const base = { rank: 1, region: "TR", riotId: "A#1", profileIconId: 1, level: 30, kills: 300, deaths: 100, assists: 300 };
    const avg = { winRate: 0.5, kda: 3 };
    const master = { ...base, tier: "MASTER", games: 100, wins: 50 };
    const diamond1 = { ...base, tier: "DIAMOND", division: 1, games: 100, wins: 50 };
    // One tier up: ×5 (Diamond I is three quarters of the way to Master).
    expect(leaderScore(master, avg) / leaderScore(diamond1, avg)).toBeCloseTo(5 ** 0.25, 5);
    // 1.5× the average win rate: ×2.
    expect(leaderScore({ ...master, wins: 75 }, avg) / leaderScore(master, avg)).toBeCloseTo(2, 5);
    // 2× the average KDA: ×3.
    expect(leaderScore({ ...master, kills: 600, assists: 600 }, avg) / leaderScore(master, avg)).toBeCloseTo(3, 5);
    // Fewer than 20 games: not ranked; 40 games: half.
    expect(leaderScore({ ...master, games: 19, wins: 10 }, avg)).toBe(0);
    expect(leaderScore({ ...master, games: 40, wins: 20 }, avg) / leaderScore(master, avg)).toBeCloseTo(0.5, 5);
  });
});
