import { describe, expect, it } from "vitest";
import { lpChange, type LpNotification } from "@/lib/lpChange";

const game = { gameId: 7, won: true };
const base: LpNotification = { gameId: 7, tier: "GOLD", division: "II", leaguePoints: 45, leaguePointsDelta: 21, notifyReason: "NONE" };

describe("LP after a ranked game", () => {
  it("shows nothing for another game, no notification or no rank", () => {
    expect(lpChange({ ...base, gameId: 6 }, game)).toBeNull();
    expect(lpChange("" as never, game)).toBeNull();
    expect(lpChange({ ...base, tier: "NONE" }, game)).toBeNull();
  });

  it("counts from the LP before the game to the LP after it", () => {
    expect(lpChange(base, game)).toMatchObject({ headline: "+21 LP", tone: "up", from: 24, points: 45, note: null });
    expect(lpChange({ ...base, leaguePointsDelta: -18 }, { gameId: 7, won: false })).toMatchObject({ headline: "-18 LP", tone: "down", from: 63 });
  });

  it("doesn't count across divisions", () => {
    expect(lpChange({ ...base, notifyReason: "LEAGUE_PROMOTED", leaguePoints: 5 }, game)).toMatchObject({ tone: "up", from: null, points: 5 });
    expect(lpChange({ ...base, notifyReason: "LEAGUE_DEMOTED" }, { gameId: 7, won: false })).toMatchObject({ tone: "down", from: null });
  });

  it("titles the screen with a new rank only", () => {
    expect(lpChange(base, game)).toMatchObject({ tagline: null, moved: false });
    const up = lpChange({ ...base, notifyReason: "LEAGUE_PROMOTED", tier: "MASTER", division: "NA" }, game)!;
    expect(up.moved).toBe(true);
    expect(up.tagline).toContain(up.rank);
  });

  it("says how many placement games are left, before and after there is a rank", () => {
    const first = lpChange({ gameId: 7, tier: "NONE", provisionalGamesRemaining: 3, leaguePointsDelta: 0 }, game)!;
    expect(first.tier).toBeNull();
    expect(first.points).toBeNull();
    expect(first.note).toContain("3");
    expect(first.tone).toBe("up");
  });

  it("explains a softened loss, a leaver penalty and a loss that didn't count", () => {
    expect(lpChange({ ...base, leaguePointsDelta: -8, consolationLpUsed: 10 }, { gameId: 7, won: false })!.note).toContain("+10 LP");
    expect(lpChange({ ...base, leaguePointsDelta: -28, afkLpPenaltyAmount: -10 }, { gameId: 7, won: false })!.note).toContain("-10 LP");
    expect(lpChange({ ...base, leaguePointsDelta: 0 }, { gameId: 7, won: false, lossPrevented: true })).toMatchObject({ tone: "even", from: null });
  });
});
