import { describe, expect, it } from "vitest";
import { completionOf, fold, rankSuggestions, splitRiotId, type Suggestion } from "@/lib/riotIdSuggest";
import { findSeenPuuid, flushSeenPlayers, recordSeenPlayers, useSeenPlayers } from "@/lib/seenPlayers";

const riot = (id: string, region?: string, level?: number): Suggestion => ({ id, source: "riot", region, level });

describe("Riot ID suggestions", () => {
  it("folds case and accents the way Riot does", () => {
    expect(fold("Ahmęt")).toBe("ahmet");
    expect(fold("AHMET")).toBe(fold("ahmet"));
    expect(fold("Işık")).toBe("isik");
  });

  it("splits a Riot ID", () => {
    expect(splitRiotId("Ahmet #TR1")).toEqual({ name: "Ahmet", tag: "TR1", hasTag: true });
    expect(splitRiotId("Ahme")).toEqual({ name: "Ahme", tag: "", hasTag: false });
  });

  it("puts players on this server first, higher level first", () => {
    const out = rankSuggestions({
      value: "Ahmet",
      known: [],
      found: [riot("Ahmet#0001", "other", 300), riot("Ahmet#0002", "TR", 30), riot("Ahmet#TR1", "TR", 200), riot("Ahmet#9999")],
      myRegion: "TR",
    });
    expect(out.map((s) => s.id)).toEqual(["Ahmet#TR1", "Ahmet#0002", "Ahmet#9999", "Ahmet#0001"]);
  });

  it("filters by tag prefix once a tag is typed, and drops the exact text", () => {
    const out = rankSuggestions({
      value: "ahmet#tr",
      known: [],
      found: [riot("Ahmet#TR1", "TR"), riot("Ahmęt#TR12", "TR"), riot("Ahmet#0001", "TR"), riot("Ahmetcan#TR1", "TR"), riot("ahmet#tr", "TR")],
      myRegion: "TR",
    });
    expect(out.map((s) => s.id)).toEqual(["Ahmet#TR1", "Ahmęt#TR12"]);
  });

  it("lists known names first and merges the same player from two sources", () => {
    const out = rankSuggestions({
      value: "Acce",
      known: [{ id: "Accelerate#999", source: "friend", region: "TR" }],
      found: [{ id: "accelerate#999", source: "online", region: "TR", tier: "GOLD" }, { id: "Accel#6606", source: "online", region: "TR", tier: "MASTER" }],
      myRegion: "TR",
    });
    expect(out.map((s) => s.id)).toEqual(["Accelerate#999", "Accel#6606"]);
    expect(out[0]!.tier).toBe("GOLD");
  });

  it("matches the middle of known names only from three letters on", () => {
    const known: Suggestion[] = [{ id: "Big Ahmet#TR1", source: "recent", region: "TR" }];
    expect(rankSuggestions({ value: "hm", known, found: [] })).toEqual([]);
    expect(rankSuggestions({ value: "hme", known, found: [] }).map((s) => s.id)).toEqual(["Big Ahmet#TR1"]);
  });

  it("includes seen players in instant local matches before live OP.GG hits", () => {
    const out = rankSuggestions({
      value: "get",
      known: [{ id: "getsu#TR1", source: "seen", region: "TR", profileIconId: 7352 }],
      found: [{ id: "getsu2#TR1", source: "online", region: "TR", level: 200 }],
      myRegion: "TR",
    });
    expect(out.map((s) => `${s.id}:${s.source}`)).toEqual(["getsu#TR1:seen", "getsu2#TR1:online"]);
  });

  it("tracks previous Riot ID aliases by PUUID and resolves them via findSeenPuuid", () => {
    useSeenPlayers.setState({ players: [] });
    recordSeenPlayers([{ id: "OldNick#TR1", puuid: "real-puuid-abc", region: "TR", profileIconId: 10, level: 100 }]);
    recordSeenPlayers([{ id: "NewNick#999", puuid: "real-puuid-abc", region: "TR", profileIconId: 12, level: 105 }]);
    flushSeenPlayers();

    const stored = useSeenPlayers.getState().players;
    expect(stored).toHaveLength(1);
    expect(stored[0]!.id).toBe("NewNick#999");
    expect(stored[0]!.aliases).toEqual(["OldNick#TR1"]);
    expect(findSeenPuuid("OldNick#TR1")).toBe("real-puuid-abc");
    expect(findSeenPuuid("newnick#999")).toBe("real-puuid-abc");
  });

  it("ignores spaces, and takes a tag typed without its #", () => {
    const known: Suggestion[] = [{ id: "Ondan Koyma#TR1", source: "friend", region: "TR" }];
    for (const value of ["ondanko", "ondan ko", "ondan koyma tr", "ondankoyma#t"]) {
      expect(rankSuggestions({ value, known, found: [] }).map((s) => s.id)).toEqual(["Ondan Koyma#TR1"]);
    }
  });

  it("finds known names one typo away, after the ones that match", () => {
    const known: Suggestion[] = [
      { id: "Accelerate#999", source: "friend", region: "TR" },
      { id: "Acelya#TR1", source: "seen", region: "TR" },
    ];
    const ids = (value: string) => rankSuggestions({ value, known, found: [] }).map((s) => s.id);
    expect(ids("acele")).toEqual(["Accelerate#999", "Acelya#TR1"]);
    expect(ids("acely")).toEqual(["Acelya#TR1"]);
    expect(ids("accle")).toEqual(["Accelerate#999"]);
    expect(ids("xccel")).toEqual([]);
  });

  it("finds a player by an older name and says which", () => {
    const known: Suggestion[] = [{ id: "NewNick#999", source: "seen", region: "TR", aliases: ["OldNick#TR1"] }];
    const out = rankSuggestions({ value: "oldn", known, found: [] });
    expect(out.map((s) => [s.id, s.formerly])).toEqual([["NewNick#999", "OldNick#TR1"]]);
  });

  it("leaves out other servers where only this one counts", () => {
    const found = [riot("Ahmet#1", "TR"), riot("Ahmet#2", "other"), riot("Ahmet#3", "EUW"), riot("Ahmet#4")];
    expect(rankSuggestions({ value: "ahmet", known: [], found, myRegion: "TR", onlyMine: true }).map((s) => s.id)).toEqual(["Ahmet#1", "Ahmet#4"]);
  });

  it("puts exactly the typed name before longer ones", () => {
    const out = rankSuggestions({ value: "ahmet", known: [], found: [{ ...riot("Ahmetcan#TR1", "TR", 900), tier: "MASTER" }, riot("Ahmet#TR1", "TR", 30)], myRegion: "TR" });
    expect(out.map((s) => s.id)).toEqual(["Ahmet#TR1", "Ahmetcan#TR1"]);
  });

  it("completes what was typed, accents aside", () => {
    expect(completionOf("Acce", "Accelerate#999")).toBe("lerate#999");
    expect(completionOf("ahme", "Ahmęt#TR1")).toBe("t#TR1");
    expect(completionOf("celer", "Accelerate#999")).toBe("");
  });
});
