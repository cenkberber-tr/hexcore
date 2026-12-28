// A made-up tournament for the Debug window: Clash runs only a few weekends a year, and its team and
// bracket can't be opened otherwise. Nothing of it reaches the client.
import type { Bracket, BracketMatch, ClashPlayer, ClashPosition, FreeAgent, OpenTeam, PastRun, PlayerState, Roster, StateInfo, Tournament, TournamentSummary } from "@/lib/clash";
import { useNav } from "@/stores/navigation";
import { useClashSample } from "./data";

export interface ClashSample {
  me: number;
  verified: boolean;
  player: ClashPlayer;
  tournaments: Tournament[];
  summary: TournamentSummary[];
  info: StateInfo;
  standing: PlayerState;
  roster?: Roster;
  bracket?: Bracket;
  history: PastRun[];
  openTeams: OpenTeam[];
  agents: FreeAgent[];
  /** Names for the made-up players. */
  names: Record<number, string>;
}

const HOUR = 3_600_000;
const NAMES = ["Hexcore", "Kuzey", "Mavi Ay", "Pelin", "Rüzgar", "Deniz", "Atlas", "Poyraz", "Lodos", "Çınar"];
const TEAMS = ["Wolves", "Gromp", "Baron Nashor", "Kumsal", "Poro", "Yaman", "Krug", "Totem"];
const LANES: ClashPosition[] = ["MIDDLE", "TOP", "JUNGLE", "BOTTOM", "UTILITY"];

const tournament = (id: number, theme: string, day: number, start: number): Tournament => ({
  id, nameLocKey: theme, nameLocKeySecondary: `day_${day}`, startTimeMs: start - 6 * HOUR, endTimeMs: start + 9 * HOUR, rosterCreateDeadline: start, allowRosterCreation: true, entryFee: 1, rosterSize: 5,
  buyInOptions: [1], buyInOptionsPremium: [1], queueId: 700, bracketSize: "8", lft: true, isSmsRestrictionEnabled: true, status: "DEFAULT",
  phases: [{ id: id * 10, period: 0, lockinStartTime: start - HOUR, scoutingStartTime: start + 2 * HOUR, cancelled: false, limitTiers: [], capacityStatus: "LOW" }],
  tierConfigs: [{ tier: 1, delayTime: 2 * HOUR, estimateTime: 540000 }, { tier: 2, delayTime: 1.5 * HOUR, estimateTime: 360000 }, { tier: 3, delayTime: 0.75 * HOUR, estimateTime: 360000 }, { tier: 4, delayTime: 0, estimateTime: 180000 }],
});

const match = (id: number, round: number, order: number, a: number, b: number, winnerId = -1, loserBracket = false): BracketMatch => ({ id, round, order, rosterId1: a, rosterId2: b, winnerId, loserBracket, status: winnerId > 0 ? "COMPLETED" : a > 0 && b > 0 ? "STARTED" : "UPCOMING", gameId: 0, gameStartTime: 0 });

const pastRun = (id: number, theme: string, logo: number, daysAgo: number, wins: boolean[]): PastRun => ({
  rosterId: id, tournamentNameLocKey: theme, tournamentNameLocKeySecondary: "day_1", endTimeMs: Date.now() - daysAgo * 24 * HOUR, tournamentPeriods: 1, tier: 3, rosterName: TEAMS[id % 8]!, rosterShortName: "HEX", rosterIconId: logo, rosterIconColorId: 1,
  periodStats: [{ period: 0, bracketSize: 8, time: Date.now() - daysAgo * 24 * HOUR, matchStats: wins.map((win, i) => ({ round: i + 1, win, loserBracket: false, opponentShortName: ["PRO", "GRM", "KRG"][i]!, opponentIconId: 12 + i, opponentIconColorId: 1, kills: win ? 31 : 12, opponentKills: win ? 14 : 29, durationMs: 1_700_000 + i * 90_000, gameId: 0, playerChampionIds: { 1: 103, 2: 86, 3: 64, 4: 222, 5: 412 } })) }],
});

const openTeam = (i: number, logo: number, tier: number, members: number[], openPositions: ClashPosition[]): OpenTeam => ({
  name: TEAMS[i]!, shortName: TEAMS[i]!.slice(0, 3).toUpperCase(), logo, logoColor: 1, invitationId: `open-${i}`, captainId: members[0]!, tier, openPositions,
  members: members.map((playerId, k) => ({ playerId, position: LANES[k]!, tier })),
});

export function startClashSample(kind: "signup" | "team" | "phone" | "bracket") {
  const now = Date.now();
  const start = now + (kind === "signup" ? 50 * HOUR : 0.5 * HOUR);
  const first = tournament(1, "demacia", 1, start);
  const inTeam = kind !== "signup";
  const full = kind === "bracket";
  const roster: Roster = {
    id: "101", invitationId: "sample", tournamentId: 1, name: "Kötü Kurtlar", shortName: "KRT", iconId: 1, iconColorId: 1, captainSummonerId: 1, tier: 2, wins: full ? 1 : 0, losses: 0, isEliminated: false, isRegistered: full,
    members: (full ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]).map((id, i) => ({ summonerId: id, state: full || id === 2 ? "READY" : id === 4 ? "PENDING" : "NOT_READY", currentBuyin: full || id < 3 ? 1 : 0, buyinType: id === 2 ? "PREMIUM" : "BASIC", incomingOffers: [], position: LANES[i]!, tier: 1 + (i % 4), inviterId: 1 })),
    availableLogos: [], suggestedInvites: full ? [] : [{ summonerId: 5, suggesterSummonerId: 2 }], lft: false,
  };
  const bracket: Bracket = {
    id: 1, tournamentId: 1, size: 8, period: 0, isComplete: false,
    rosters: TEAMS.map((name, i) => ({ rosterId: 101 + i, name, shortName: name.slice(0, 3).toUpperCase(), logo: [1, 15, 20, 5, 14, 34, 12, 24][i]!, logoColor: 1 })),
    matches: [match(1, 1, 0, 101, 102, 101), match(2, 1, 1, 103, 104, 104), match(3, 1, 2, 105, 106), match(4, 1, 3, 107, 0, 107), match(5, 2, 0, 101, 104), match(6, 2, 1, -1, 107), match(7, 3, 0, -1, -1), match(8, 2, 0, 102, 103, -1, true), match(9, 3, 0, -1, -1, -1, true)],
  };
  useClashSample.setState({
    sample: {
      me: 1,
      verified: kind !== "phone",
      player: { tickets: { BASIC: 3, PREMIUM: 1 }, isClashBanned: false, tier: 2, lft: false, primaryPos: "MIDDLE", secondaryPos: "TOP" },
      tournaments: [first, tournament(2, "demacia", 2, start + 24 * HOUR)],
      summary: inTeam ? [{ state: full ? "SCOUTING" : "LOCK_IN", tournamentId: 1, rosterId: "101", bracketId: full ? 1 : -1 }] : [],
      info: { tournamentId: 1, state: full ? "SCOUTING" : inTeam ? "LOCK_IN" : "UPCOMING", currentPhaseId: 10, nextPhaseId: 10, nextStateChangeTime: now + (full ? 4 / 60 : inTeam ? 2.4 : 49) * HOUR },
      standing: full ? "BRACKET_ROSTER" : inTeam ? "PENDING_ROSTER" : "NO_ROSTER",
      roster: inTeam ? roster : undefined,
      bracket: full ? bracket : undefined,
      history: [pastRun(3, "ionia", 5, 30, [true, true, true]), pastRun(4, "noxus", 34, 60, [true, false]), pastRun(6, "zaun", 12, 92, [false])],
      openTeams: [openTeam(3, 5, 2, [6, 7, 8], ["BOTTOM", "UTILITY"]), openTeam(5, 34, 3, [9, 10], ["TOP", "JUNGLE", "FILL"]), openTeam(7, 24, 2, [2, 3, 4, 5], ["MIDDLE"])],
      agents: [6, 8, 10].map((playerId, i) => ({ playerId, tier: 2 + (i % 2), primaryPos: LANES[i + 1]!, secondaryPos: LANES[i]!, type: "FREEAGENT" })),
      names: Object.fromEntries(NAMES.map((n, i) => [i + 1, n])),
    },
  });
  const nav = useNav.getState();
  nav.go("clash");
  nav.setView("clashTab", kind === "signup" ? "hub" : kind === "bracket" ? "bracket" : "team", false);
}

export const stopClashSample = () => useClashSample.setState({ sample: null });
