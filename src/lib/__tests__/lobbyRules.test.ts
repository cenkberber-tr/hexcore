import { describe, expect, it } from "vitest";
import { autofillNote, botWarnings, canStartQueue, canWatch, customStartError, joinError, lockReason, longestPenalty, hidesSecond, missingPositions, openGames, partyWarnings, penaltyClock, suggestedOrder, swiftplayRules, tournamentCode, trimRestrictions, whyNotStart, whyRefused, type OpenGame } from "@/lib/lobbyRules";
import type { Lobby, LobbyMember } from "@/lib/types";
import { t } from "@/i18n";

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

describe("positions, by the client's own rule", () => {
  const alone = (first: string, second: string, config = {}, more: Partial<Lobby> = {}) =>
    lobby({ canStartActivity: true, gameConfig: { showPositionSelector: true, queueId: 420, maxTeamSize: 5, ...config } as never, ...more }, [member(1, { firstPositionPreference: first, secondPositionPreference: second })]);
  it("needs a second one while the team has places left, though the lobby says it can start", () => {
    const l = alone("TOP", "UNSELECTED");
    expect(canStartQueue(l)).toBe(false);
    expect(whyNotStart(l, nameOf)).toEqual([t("Choose your second position too.")]);
    expect(canStartQueue(alone("TOP", "MIDDLE"))).toBe(true);
  });
  it("asks for champions only where they are chosen in the lobby", () => {
    const restrictions = [{ restrictionCode: "QPInvalidNumberOfPlayerSlotsRestriction" }];
    const why = (queueId: number) => whyNotStart(alone("UNSELECTED", "UNSELECTED", { queueId }, { canStartActivity: false, restrictions }), nameOf);
    expect(why(420)).toEqual([t("Choose your positions.")]);
    expect(why(480)).toEqual([t("Choose your champions and positions.")]);
  });
  it("needs none with Fill, or in a full team", () => {
    expect(canStartQueue(alone("FILL", "UNSELECTED"))).toBe(true);
    const five = [1, 2, 3, 4, 5].map((id) => member(id, { secondPositionPreference: "" }));
    expect(canStartQueue(lobby({ canStartActivity: true, gameConfig: { showPositionSelector: true, queueId: 440, maxTeamSize: 5 } as never }, five))).toBe(true);
  });
  it("shows the first position alone in a full team, back again when someone leaves", () => {
    const team = (n: number) => lobby({ gameConfig: { showPositionSelector: true, queueId: 440, maxTeamSize: 5 } as never }, Array.from({ length: n }, (_, i) => member(i + 1)));
    expect([hidesSecond(team(5), "TOP"), hidesSecond(team(4), "TOP"), hidesSecond(team(4), "FILL")]).toEqual([true, false, true]);
  });
  it("lets a priority position stand alone where one is asked for", () => {
    const force = { shouldForceScarcePositionSelection: true };
    expect(canStartQueue(alone("UTILITY", "", force, { scarcePositions: ["UTILITY"] }))).toBe(true);
    expect(canStartQueue(alone("TOP", "", force, { scarcePositions: ["UTILITY"] }))).toBe(false);
  });
  it("names the others who still have to choose", () => {
    const l = lobby({ canStartActivity: true }, [member(1), member(2, { secondPositionPreference: "UNSELECTED" })]);
    expect(whyNotStart(l, nameOf)).toEqual([t("Hasn't chosen a second position: {players}", { players: "Ahri" })]);
  });
  it("asks for none in modes without positions, Swiftplay and custom games", () => {
    for (const config of [{ showPositionSelector: false }, { queueId: 480 }, { showQuickPlaySlotSelection: true }, { isCustom: true }]) expect(missingPositions(alone("", "", config))).toEqual({ first: [], second: [] });
  });
});

describe("a refused queue", () => {
  it("speaks of a penalty only when there is one, with its time", () => {
    const l = lobby({ canStartActivity: true });
    const why = whyRefused(l, [{ errorType: "QUEUE_DODGER", penalizedSummonerId: 2, penaltyTimeRemaining: 247 }], nameOf);
    expect(why).toContain("Ahri");
    expect(why).toContain("4:07");
    expect(whyRefused(l, [], nameOf)).toBeNull();
  });
  it("says what is missing otherwise", () => {
    const l = lobby({ canStartActivity: true }, [member(1, { secondPositionPreference: "" })]);
    expect(whyRefused(l, [], nameOf)).toBe(t("Choose your second position too."));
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
