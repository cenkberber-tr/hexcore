import { describe, expect, it } from "vitest";
import {
  MAX_ARCHIVED_PLAYERS,
  mergeArchivedNames,
  migratePastNamesArchive,
  pastNameArchiveKeys,
  usePastNamesArchive,
} from "@/stores/pastNamesArchive";

describe("past names archive", () => {
  it("keys players by every known PUUID, never by Riot ID", () => {
    expect(
      pastNameArchiveKeys({ puuids: ["client-puuid", "opgg-puuid", "client-puuid"], platformId: "TR1", gameName: "XLR8", tagLine: "8x8" }),
    ).toEqual(["puuid:client-puuid", "puuid:opgg-puuid"]);
    expect(pastNameArchiveKeys({ puuids: [undefined, "ext:xlr8#8x8"], platformId: "tr1", gameName: "XLR8", tagLine: "8x8" })).toEqual([]);
    expect(pastNameArchiveKeys({ puuids: [], platformId: "TR1", gameName: "", tagLine: "" })).toEqual([]);
  });

  it("merges records case-insensitively with the widest date range and union of sources", () => {
    const merged = mergeArchivedNames(
      [{ name: "sedna#vb12", games: 40, firstSeen: 200, lastSeen: 500, sources: ["ugg"] }],
      [
        { name: "Sedna#VB12", games: 61, firstSeen: 100, lastSeen: 900, sources: ["client"] },
        { name: "encoyb1", games: 3, lastSeen: 50, sources: ["opgg"] },
      ],
    );
    expect(merged).toEqual([
      { name: "Sedna#VB12", games: 61, firstSeen: 100, lastSeen: 900, sources: ["client", "ugg"] },
      { name: "encoyb1", games: 3, lastSeen: 50, sources: ["opgg"] },
    ]);
  });

  it("remembers names across lookups and keeps a renamed player's old current name", () => {
    const store = usePastNamesArchive.getState();
    store.clear();
    // First lookup: player is "XLR8#8x8" and an old name was found.
    store.record(["puuid:p1"], [
      { name: "Sedna#VB12", games: 61, firstSeen: 100, lastSeen: 900, sources: ["client"] },
      { name: "XLR8#8x8", games: 0, lastSeen: 1000 },
    ]);
    // Later the sources no longer return Sedna#VB12 and the player renamed to "NewName#TR1".
    usePastNamesArchive.getState().record(["puuid:p1"], [{ name: "NewName#TR1", games: 0, lastSeen: 2000 }]);
    const names = usePastNamesArchive.getState().lookup(["puuid:p1"]).map((r) => r.name);
    expect(names).toEqual(["NewName#TR1", "XLR8#8x8", "Sedna#VB12"]);
  });

  it("drops the least recently updated players beyond the cap", () => {
    usePastNamesArchive.getState().clear();
    const players: Record<string, { names: { name: string; games: number }[]; updatedAt: number }> = {};
    for (let i = 0; i < MAX_ARCHIVED_PLAYERS; i++) players[`puuid:old-${i}`] = { names: [{ name: `Old${i}`, games: 1 }], updatedAt: i + 1 };
    usePastNamesArchive.setState({ players });
    usePastNamesArchive.getState().record(["puuid:fresh"], [{ name: "Fresh#1", games: 1, lastSeen: 5 }]);
    const after = usePastNamesArchive.getState().players;
    expect(Object.keys(after)).toHaveLength(MAX_ARCHIVED_PLAYERS);
    expect(after["puuid:fresh"]).toBeDefined();
    expect(after["puuid:old-0"]).toBeUndefined();
  });

  it("ignores names without evidence when recording", () => {
    usePastNamesArchive.getState().clear();
    usePastNamesArchive.getState().record(["puuid:p2"], [
      { name: "Teammate#1", games: 0 },
      { name: "encoyb1", games: 1, firstSeen: Date.parse("2026-10-01"), lastSeen: Date.parse("2026-10-01"), sources: ["opgg"] },
      { name: "Real#TR1", games: 4, firstSeen: 10, lastSeen: 20, sources: ["client"] },
    ]);
    expect(usePastNamesArchive.getState().lookup(["puuid:p2"]).map((r) => r.name)).toEqual(["Real#TR1"]);
  });

  it("migrates version 1: drops name-keyed entries and names without evidence", () => {
    const migrated = migratePastNamesArchive(
      {
        players: {
          "puuid:p1": {
            updatedAt: 1,
            names: [
              { name: "Sedna#VB12", games: 741, firstSeen: 100, lastSeen: 900, sources: ["client", "ugg"] },
              { name: "encoyb1", games: 1, firstSeen: Date.parse("2026-10-01"), lastSeen: Date.parse("2026-10-01"), sources: ["opgg"] },
              { name: "FakuRR#rank1", games: 0 },
            ],
          },
          "puuid:empty": { updatedAt: 1, names: [{ name: "20Haziran#1907", games: 0 }] },
          "name:TR1:xlr8#8x8": { updatedAt: 1, names: [{ name: "Old#1", games: 2, lastSeen: 5, sources: ["client"] }] },
        },
      },
      1,
    );
    expect(Object.keys(migrated.players)).toEqual(["puuid:p1"]);
    expect(migrated.players["puuid:p1"]!.names.map((n) => n.name)).toEqual(["Sedna#VB12"]);
  });
});
