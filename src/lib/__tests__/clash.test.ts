import { describe, expect, it } from "vitest";
import { needsPhone, cupOf, currentTournament, dayOf, fromLive, lockInNews, minutes, missingForLockIn, nameProblem, nextMatch, opponentOf, ownMatch, rounds, startTimes, tagProblem, type Bracket, type BracketMatch, type PastRun, type Roster, type Tournament } from "@/lib/clash";

const cup = (id: number, startTimeMs: number, over: Partial<Tournament> = {}): Tournament => ({
  id, nameLocKey: "freljord", nameLocKeySecondary: "day_1", startTimeMs, endTimeMs: startTimeMs + 100, rosterCreateDeadline: startTimeMs + 50, allowRosterCreation: true, entryFee: 1, rosterSize: 5,
  buyInOptions: [1], buyInOptionsPremium: [1], queueId: 700, bracketSize: "8", lft: true, isSmsRestrictionEnabled: true, status: "DEFAULT", tierConfigs: [],
  phases: [{ id: 1, period: 0, lockinStartTime: startTimeMs, scoutingStartTime: startTimeMs + 30, cancelled: false, limitTiers: [] }], ...over,
});
const match = (id: number, round: number, order: number, a: number, b: number, over: Partial<BracketMatch> = {}): BracketMatch => ({ id, round, order, rosterId1: a, rosterId2: b, status: "UPCOMING", winnerId: -1, gameId: 0, loserBracket: false, gameStartTime: 0, ...over });
const member = (summonerId: number, state: "READY" | "NOT_READY" | "PENDING", currentBuyin = 0) => ({ summonerId, state, currentBuyin, buyinType: "BASIC" as const, incomingOffers: [], position: "TOP" as const, tier: 2, inviterId: 0 });
const team = (over: Partial<Roster> = {}): Roster => ({ id: "9", invitationId: "i", tournamentId: 1, name: "Wolves", shortName: "WLV", iconId: 1, iconColorId: 1, captainSummonerId: 1, tier: 2, wins: 0, losses: 0, isEliminated: false, isRegistered: false, members: [1, 2, 3, 4, 5].map((i) => member(i, "NOT_READY", 1)), availableLogos: [], suggestedInvites: [], lft: false, ...over });

describe("clash", () => {
  it("opens on the tournament you have a team in, else on the next one", () => {
    const list = [cup(2, 500), cup(1, 300), cup(3, 10)];
    expect(currentTournament(list, [], 200)?.id).toBe(1);
    expect(currentTournament(list, [{ state: "UPCOMING", tournamentId: 2, rosterId: "77", bracketId: -1 }], 200)?.id).toBe(2);
    expect(currentTournament([cup(1, 300, { status: "CANCELLED" })], [], 200)).toBeUndefined();
  });

  it("reads the live list's own names", () => {
    const x = fromLive({ id: 5, scheduleTime: 10, scheduleEndTime: 20, phases: [{ id: 1, period: 0, registrationTime: 11, startTime: 12, cancelled: false }] });
    expect([x.startTimeMs, x.endTimeMs, x.phases[0]?.lockinStartTime, x.phases[0]?.scoutingStartTime]).toEqual([10, 20, 11, 12]);
  });

  it("knows from the live list whether teams can still be set up", () => {
    expect(fromLive({ id: 5, rosterCreateDeadline: 100 }, 50).allowRosterCreation).toBe(true);
    expect(fromLive({ id: 5, rosterCreateDeadline: 100 }, 150).allowRosterCreation).toBe(false);
    expect(fromLive({ id: 5, rosterCreateDeadline: 100, allowRosterCreation: false }, 50).allowRosterCreation).toBe(false);
  });

  it("asks for a verified phone only where the tournament does", () => {
    expect(missingForLockIn(team(), cup(1, 0), 1, "LOCK_IN", false)).toEqual(["phone"]);
    expect(missingForLockIn(team(), cup(1, 0), 1, "LOCK_IN", true)).toEqual([]);
    expect(needsPhone(fromLive({ id: 5, smsRestriction: false }), false)).toBe(false);
    // No tournament yet: every one so far asked for it. Not answered: nobody is held back.
    expect([needsPhone(undefined, false), needsPhone(undefined, undefined)]).toEqual([true, false]);
  });

  it("adds a tier's own delay to its lock in", () => {
    const x = cup(1, 1000, { tierConfigs: [{ tier: 1, delayTime: 700, estimateTime: 0 }, { tier: 4, delayTime: 0, estimateTime: 0 }] });
    expect(startTimes(x, 1)[0]?.lockin).toBe(1700);
    expect(startTimes(x, 4)[0]?.lockin).toBe(1000);
    expect(startTimes(cup(1, 1000, { phases: [{ ...x.phases[0]!, cancelled: true }] }), 4)).toEqual([]);
  });

  it("says what a team still lacks", () => {
    expect(missingForLockIn(team(), cup(1, 0), 1, "LOCK_IN")).toEqual([]);
    expect(missingForLockIn(team({ shortName: "", members: [member(1, "NOT_READY"), member(2, "PENDING", 1)] }), cup(1, 0), 1, "UPCOMING")).toEqual(["identity", "members", "ticket", "phase"]);
  });

  it("takes the names the client takes", () => {
    expect([tagProblem("ABC"), tagProblem("AB"), tagProblem("A1C")]).toEqual([null, "length", "letters"]);
    expect([nameProblem("Kötü Kurtlar"), nameProblem("ab"), nameProblem("a".repeat(26)), nameProblem("a_b!")]).toEqual([null, "short", "long", "characters"]);
  });

  it("puts the bracket in columns and finds your match", () => {
    const b: Bracket = { id: 1, tournamentId: 1, size: 4, period: 0, isComplete: false, rosters: [{ rosterId: 8, name: "B", shortName: "BBB", logo: 1, logoColor: 1 }], matches: [match(3, 2, 0, 7, -1), match(2, 1, 1, 9, 10), match(1, 1, 0, 7, 8, { status: "COMPLETED", winnerId: 7 }), match(4, 2, 0, 8, 0, { loserBracket: true })] };
    expect(rounds(b, false).map((r) => r.map((m) => m.id))).toEqual([[1, 2], [3]]);
    expect(nextMatch(b, 7)?.id).toBe(3);
    expect(opponentOf(b, b.matches[0]!, 7)).toBe("waiting");
    expect(opponentOf(b, b.matches[3]!, 8)).toBe("bye");
    expect(opponentOf(b, b.matches[2]!, 7)).toMatchObject({ shortName: "BBB" });
  });

  it("gives the cup of the biggest bracket won whole", () => {
    const day = (period: number, bracketSize: number, wins: boolean[]) => ({ period, bracketSize, time: 0, matchStats: wins.map((win) => ({ win })) });
    const run = (...p: ReturnType<typeof day>[]) => ({ periodStats: p }) as unknown as PastRun;
    expect(cupOf(run(day(0, 8, [true, true, true])))).toBe(8);
    expect(cupOf(run(day(0, 8, [true, true, false]), day(1, 4, [true, true])))).toBe(4);
    expect(cupOf(run(day(0, 8, [true])))).toBe(0);
  });

  it("reads days and times", () => {
    expect([dayOf("day_2"), dayOf("")]).toEqual([2, 0]);
    expect(minutes(1150535)).toBe("19:10");
  });

  it("tells a team before its own tier's lock in, and as it opens", () => {
    const min = 60_000;
    const x = cup(1, 100 * min, { phases: [{ id: 7, period: 0, lockinStartTime: 100 * min, scoutingStartTime: 200 * min, cancelled: false, limitTiers: [] }], tierConfigs: [{ tier: 2, delayTime: 30 * min, estimateTime: 0 }] });
    expect(lockInNews(team(), x, 1, 100 * min)).toBeNull();
    expect(lockInNews(team(), x, 1, 116 * min)).toMatchObject({ kind: "soon", minutes: 14 });
    expect(lockInNews(team(), x, 1, 131 * min)).toMatchObject({ kind: "open" });
    expect(lockInNews(team(), x, 1, 150 * min)).toBeNull();
    // Locked in already, only invited, or not in it: nothing to say.
    expect(lockInNews(team({ members: [member(1, "READY", 1)] }), x, 1, 116 * min)).toBeNull();
    expect(lockInNews(team({ members: [member(1, "PENDING")] }), x, 1, 116 * min)).toBeNull();
    expect(lockInNews(team(), x, 99, 116 * min)).toBeNull();
  });

  it("opens the bracket on your next match, else on your last", () => {
    const b = { matches: [match(1, 1, 0, 7, 8, { status: "COMPLETED", winnerId: 8 }), match(2, 2, 0, 8, 9)] } as Bracket;
    expect(ownMatch(b, 8)?.id).toBe(2);
    expect(ownMatch(b, 7)?.id).toBe(1);
    expect(ownMatch(b, 5)).toBeUndefined();
  });
});
