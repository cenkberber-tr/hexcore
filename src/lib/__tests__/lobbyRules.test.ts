import { describe, expect, it } from "vitest";
import { autofillNote, botWarnings, canWatch, customStartError, joinError, lockReason, longestPenalty, openGames, partyWarnings, penaltyClock, suggestedOrder, swiftplayRules, tournamentCode, trimRestrictions, whyNotStart, type OpenGame } from "@/lib/lobbyRules";
import type { Lobby, LobbyMember } from "@/lib/types";

const member = (summonerId: number, more: Partial<LobbyMember> = {}) =>
  ({ summonerId, isBot: false, ready: true, firstPositionPreference: "TOP", secondPositionPreference: "FILL", allowedStartActivity: summonerId === 1, ...more }) as LobbyMember;
const lobby = (more: Partial<Lobby> = {}, members = [member(1), member(2)]) =>
  ({ canStartActivity: false, members, localMember: members[0], restrictions: [], warnings: [], gameConfig: { showPositionSelector: true, queueId: 400 }, ...more }) as unknown as Lobby;
const nameOf = (id: number) => ({ 1: "Ben", 2: "Ahri" })[id];

describe("why the queue can't start", () => {
  it("is empty when it can", () => expect(whyNotStart(lobby({ canStartActivity: true }), nameOf)).toEqual([]));
  it("names who isn't ready or has no position", () => {
    const why = whyNotStart(lobby({}, [member(1), member(2, { ready: false, firstPositionPreference: "UNSELECTED" })]), nameOf);
    expect(why).toHaveLength(2);
    expect(why.every((w) => w.includes("Ahri"))).toBe(true);
  });
  it("says the client's restriction first, with the players", () => {
    const why = whyNotStart(lobby({ restrictions: [{ restrictionCode: "PlayerMinLevelRestriction", restrictionArgs: { playerMinLevelRestriction: "30" }, summonerIds: [2] }] }), nameOf);
    expect(why[0]).toContain("30");
    expect(why[0]).toContain("Ahri");
  });
  it("shows an unknown code rather than nothing", () => expect(whyNotStart(lobby({ restrictions: [{ restrictionCode: "BrandNew" }] }), nameOf)[0]).toContain("BrandNew"));
  it("leaves out what another restriction says", () =>
    expect(trimRestrictions([{ restrictionCode: "TeamSkillRestriction" }, { restrictionCode: "TeamDivisionRestriction" }]).map((r) => r.restrictionCode)).toEqual(["TeamDivisionRestriction"]));
  it("locks only what isn't eligible", () => {
    expect(lockReason({ queueId: 1, eligible: true }, nameOf, 1)).toBe("");
    expect(lockReason({ queueId: 1, eligible: false, restrictions: [] }, nameOf, 1)).not.toBe("");
  });
});

describe("penalties", () => {
  it("takes the longest one in the party", () => {
    const e = (penalizedSummonerId: number, penaltyTimeRemaining: number) => ({ errorType: "QUEUE_DODGER", penalizedSummonerId, penaltyTimeRemaining });
    expect(longestPenalty([e(1, 10), e(2, 300), e(99, 9000)], [member(1), member(2)])?.penalizedSummonerId).toBe(2);
    expect(longestPenalty(undefined, [])).toBeNull();
  });
  it("writes the time left", () => {
    expect(penaltyClock(247)).toBe("4:07");
    expect(penaltyClock(3729)).toBe("1:02:09");
    expect(penaltyClock(-3)).toBe("0:00");
  });
});

describe("autofill", () => {
  const l = (more: Partial<Lobby> = {}, first = "TOP") => lobby({ scarcePositions: ["UTILITY"], ...more }, [member(1, { firstPositionPreference: first, secondPositionPreference: "MIDDLE" })]);
  it("follows the client's order of states", () => {
    expect(autofillNote(l({ gameConfig: { shouldForceScarcePositionSelection: true } as never }), undefined, false)?.state).toBe("disabled");
    expect(autofillNote(l({}, "UTILITY"), { queueId: 420, autoFillEligible: true }, true)?.state).toBe("protected");
    expect(autofillNote(l(), { queueId: 420, autoFillProtectedForStreaking: true, autoFillEligible: true }, true)?.state).toBe("protected");
    expect(autofillNote(l(), { queueId: 420, overridePositionSelectionsWithFill: true, autoFillEligible: true }, true)?.state).toBe("carryover");
    expect(autofillNote(l(), { queueId: 420, autoFillEligible: true }, true)?.state).toBe("possible");
    expect(autofillNote(l(), { queueId: 400, autoFillEligible: true }, false)?.state).toBe("active");
    expect(autofillNote(l(), undefined, true)).toBeNull();
  });
});

it("warns about the party and in-demand picks", () => {
  const w = partyWarnings(lobby({ warnings: [{ restrictionCode: "FullPartyUnranked" }, { restrictionCode: "PlayerDisruptiveVoiceTeamMuteWarning", summonerIds: [2] }], popularChampions: [103] }, [member(1, { playerSlots: [{ championId: 103 } as never] })]), nameOf);
  expect(w.map((x) => x.key)).toEqual(["unranked", "voice", "demand"]);
  expect(w[1]!.text).toContain("Ahri");
});

it("has Swiftplay's rules for each party size", () => {
  expect(new Set([1, 3, 5].map((n) => swiftplayRules(n).heading)).size).toBe(3);
  expect(swiftplayRules(2)).toEqual(swiftplayRules(4));
});

describe("custom games", () => {
  it("says who stopped the start, or how many are missing", () => {
    expect(customStartError({ failedPlayers: [{ reason: "RANKED_NUM_CHAMPS", summonerName: "Ahri" }] }, 2)).toContain("Ahri");
    expect(customStartError({ httpStatus: 436, message: "10 required" }, 3)).toContain("10");
    expect(customStartError({ httpStatus: 500 }, 3)).toBeNull();
    expect(customStartError("boom", 3)).toBeNull();
  });
  it("warns about twin bots and lanes that aren't recommended", () => {
    const bot = (botUuid: string, botChampionId: number, botPosition: string) => member(0, { isBot: true, botUuid, botChampionId, botPosition });
    const w = botWarnings([bot("a", 1, "MIDDLE"), bot("b", 1, "TOP"), bot("c", 7, "TOP")], { "1": { recommendedPositions: ["MIDDLE"] } });
    expect(w.duplicates).toBe(true);
    expect([...w.offRole]).toEqual(["b"]);
  });
  const g = (lobbyName: string, more: Partial<OpenGame> = {}): OpenGame => ({ partyId: lobbyName, id: 1, lobbyName, ownerDisplayName: "X", mapId: 11, hasPassword: false, filledPlayerSlots: 1, maxPlayerSlots: 10, filledSpectatorSlots: 0, maxSpectatorSlots: 4, spectatorPolicy: "ALL", ...more });
  it("filters and sorts the open games", () => {
    const list = [g("Beta", { filledPlayerSlots: 5 }), g("alfa", { hasPassword: true }), g("Çay", { maxSpectatorSlots: 0 })];
    const show = (q: string, only = { watchable: false, locked: false }, by: "lobbyName" | "players" = "lobbyName", down = false) => openGames(list, q, only, { by, down }, () => "Rift", "tr").map((x) => x.lobbyName);
    expect(show("")).toEqual(["alfa", "Beta", "Çay"]);
    expect(show("BET")).toEqual(["Beta"]);
    expect(show("", { watchable: true, locked: false })).toEqual(["alfa", "Beta"]);
    expect(show("", { watchable: false, locked: true })).toEqual(["alfa"]);
    expect(show("", undefined, "players", true)[0]).toBe("Beta");
    expect(canWatch(g("x", { spectatorPolicy: "NotAllowed" }))).toBe(false);
  });
  it("reads the join errors by what the client sends", () => {
    expect(joinError(403, {}, false)).toBe(joinError(400, { message: "INVALID_PERMISSIONS" }, true));
    expect(joinError(undefined, null, true)).toBe(joinError(418, null, false));
  });
  it("finds a tournament code in what was pasted", () => {
    const code = "TR04a1b-0a1b2c3d-1234-5678-9abc-0123456789ab";
    expect(tournamentCode(` ${code} `)).toBe(code);
    expect(tournamentCode("hello")).toBeNull();
  });
});

it("orders suggestions as the client: two honored, friends, the rest", () => {
  const p = (summonerId: number, reason: string) => ({ summonerId, reason });
  expect(suggestedOrder([p(1, "PreviousPremade"), p(2, "OnlineFriend"), p(3, "HonorInteractions"), p(4, "HonorInteractions"), p(5, "HonorInteractions")]).map((x) => x.summonerId)).toEqual([3, 4, 2, 1, 5]);
});
