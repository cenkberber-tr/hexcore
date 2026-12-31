import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeUggMatch } from "../externalProfile";
import { isEvidencedPastName, normalizePastNameRecords, RIOT_ID_ERA_START, type PastNameRecord } from "../matchAnalytics";
import { migrateSeenPlayers, flushSeenPlayers, recordSeenPlayers, useSeenPlayers } from "../seenPlayers";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const focus = { puuid: "my-puuid", gameName: "XLR8", tagLine: "8x8", platformId: "TR1" };
const summary = (teamA: { championId: number; riotUserName: string; riotTagLine: string }[], championId = 103) => ({
  matchId: 7001,
  matchCreationTime: Date.parse("2026-11-01T12:00:00Z"),
  matchDuration: 1500,
  queueType: "one_for_all",
  championId,
  teamA,
  teamB: [{ championId: 11, riotUserName: "Enemy", riotTagLine: "TR1" }],
});
const mine = (detail: { participantIdentities: { player: { puuid: string; gameName: string } }[] }) =>
  detail.participantIdentities.filter((i) => i.player.puuid === "my-puuid").map((i) => i.player.gameName);

describe("past names evidence", () => {
  beforeEach(() => useSeenPlayers.setState({ players: [] }));

  it("never gives the player's PUUID to teammates on the same champion", () => {
    // One for All, the player shows up under an older name: the champion alone is ambiguous.
    const ofa = normalizeUggMatch(
      summary([
        { championId: 103, riotUserName: "furqanrgn", riotTagLine: "OBG" },
        { championId: 103, riotUserName: "OldMe", riotTagLine: "VB12" },
        { championId: 103, riotUserName: "FakuRR", riotTagLine: "rank1" },
      ]),
      focus,
    )!;
    expect(mine(ofa.detail)).toEqual([]);
    expect(useSeenPlayers.getState().players.some((p) => p.puuid === "my-puuid")).toBe(false);

    // A unique champion still identifies the player under an old name.
    const normal = normalizeUggMatch(
      summary([
        { championId: 103, riotUserName: "OldMe", riotTagLine: "VB12" },
        { championId: 64, riotUserName: "Mate", riotTagLine: "TR1" },
      ]),
      focus,
    )!;
    expect(mine(normal.detail)).toEqual(["OldMe"]);

    // The name wins over the champion.
    const named = normalizeUggMatch(
      summary([
        { championId: 103, riotUserName: "Mate", riotTagLine: "TR1" },
        { championId: 103, riotUserName: "XLR8", riotTagLine: "8x8" },
      ]),
      focus,
    )!;
    expect(mine(named.detail)).toEqual(["XLR8"]);
  });

  it("keeps a Riot ID's earlier holder's aliases away from its new holder", () => {
    recordSeenPlayers([{ id: "Old#1", puuid: "first-owner" }]);
    recordSeenPlayers([{ id: "Taken#TR1", puuid: "first-owner" }]); // first owner renames: alias Old#1
    recordSeenPlayers([{ id: "Gone#2", puuid: "first-owner" }]); // and again, freeing Taken#TR1
    recordSeenPlayers([{ id: "Taken#TR1", puuid: "second-owner" }]); // someone else takes it
    flushSeenPlayers();
    const players = useSeenPlayers.getState().players;
    expect(players.find((p) => p.puuid === "second-owner")?.aliases).toBeUndefined();
    expect(players.find((p) => p.puuid === "first-owner")?.aliases).toEqual(["Old#1", "Taken#TR1"]);
  });

  it("migrates seen players by dropping every alias", () => {
    const out = migrateSeenPlayers({ players: [{ id: "A#1", puuid: "p", aliases: ["Teammate#2"], seenAt: 1 }] }, 1);
    expect(out.players[0]!.aliases).toBeUndefined();
  });

  it("accepts only evidenced names, and bare names only from before Riot IDs", () => {
    const before = RIOT_ID_ERA_START - 86_400_000;
    const after = RIOT_ID_ERA_START + 86_400_000;
    expect(isEvidencedPastName({ name: "Teammate#1", games: 0 })).toBe(false);
    expect(isEvidencedPastName({ name: "Sedna#VB12", games: 3, lastSeen: after, sources: ["client"] })).toBe(true);
    expect(isEvidencedPastName({ name: "encoyb1", games: 1, firstSeen: after, lastSeen: after, sources: ["opgg"] })).toBe(false);
    expect(isEvidencedPastName({ name: "Legacy", games: 9, firstSeen: before, lastSeen: before, sources: ["client"] })).toBe(true);
    expect(isEvidencedPastName({ name: "Legacy", games: 0, sources: ["opgg"], legacy: true })).toBe(true);

    const records: PastNameRecord[] = [
        { name: "FakuRR#rank1", games: 0 },
        { name: "Sedna#VB12", games: 741, firstSeen: 10, lastSeen: 20, sources: ["client"] },
        { name: "XLR8#8x8", games: 5, lastSeen: 30, sources: ["client"] },
    ];
    const map = new Map(records.map((r) => [r.name.toLowerCase(), r]));
    expect(normalizePastNameRecords(map, "XLR8", "8x8").map((r) => r.name)).toEqual(["Sedna#VB12"]);
  });
});

describe("names out of old matches", () => {
  beforeEach(() => useSeenPlayers.setState({ players: [] }));
  const of = () => useSeenPlayers.getState().players.map((p) => [p.id, p.aliases]);

  it("keeps the newest match's name when older ones are read after it", () => {
    recordSeenPlayers([{ id: "Kas#125", puuid: "p", at: 300 }, { id: "Kas#000", puuid: "p", at: 200 }, { id: "Kas#000", puuid: "p", at: 100 }]);
    flushSeenPlayers();
    expect(of()).toEqual([["Kas#125", ["Kas#000"]]]);
    // One that was kept the wrong way round before is put right by the next match.
    recordSeenPlayers([{ id: "New#1", puuid: "p", at: 400 }]);
    flushSeenPlayers();
    expect(of()).toEqual([["New#1", ["Kas#000", "Kas#125"]]]);
  });
});
