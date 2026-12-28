// Clash as the client's own API gives it (/lol-clash), and what follows from it: which tournament
// and which moment of it counts, what a team still lacks to lock in, the bracket's columns, the cup
// a past run won. No screen here (features/clash) and no requests (features/clash/data.ts).

export type TournamentState = "UPCOMING" | "IDLE" | "LOCK_IN" | "SCOUTING" | "IN_GAME" | "RESULTS";
export type PlayerState = "NO_ROSTER" | "PENDING_ROSTER" | "REGISTERED_ROSTER" | "BRACKET_ROSTER" | "ELIMINATED";
export type MemberState = "PENDING" | "DECLINED" | "NOT_READY" | "FORCED_NOT_READY" | "READY";
export type TicketType = "BASIC" | "PREMIUM";
export type ClashPosition = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY" | "FILL" | "UNSELECTED";

export interface Phase {
  id: number;
  period: number;
  lockinStartTime: number;
  scoutingStartTime: number;
  cancelled: boolean;
  limitTiers: number[];
  capacityStatus?: string;
}
export interface Tournament {
  id: number;
  nameLocKey: string;
  nameLocKeySecondary: string;
  startTimeMs: number;
  endTimeMs: number;
  rosterCreateDeadline: number;
  allowRosterCreation: boolean;
  entryFee: number;
  rosterSize: number;
  buyInOptions: number[];
  buyInOptionsPremium: number[];
  queueId: number;
  bracketSize: string;
  lft: boolean;
  /** Asks for a verified mobile number, as every tournament so far did. */
  isSmsRestrictionEnabled: boolean;
  status: "CANCELLED" | "DEFAULT" | "PAUSED" | "PRERESUME";
  phases: Phase[];
  tierConfigs: { tier: number; delayTime: number; estimateTime: number }[];
}
export interface TournamentSummary {
  state: TournamentState;
  tournamentId: number;
  rosterId: string;
  bracketId: number;
}
export interface StateInfo {
  tournamentId: number;
  state: TournamentState;
  currentPhaseId: number;
  nextPhaseId: number;
  nextStateChangeTime: number;
}
export interface RosterMember {
  summonerId: number;
  state: MemberState;
  currentBuyin: number;
  buyinType: TicketType;
  incomingOffers: { summonerId: number; amount: number; ticketType: TicketType; isAccepted: boolean }[];
  position: ClashPosition;
  tier: number;
  inviterId: number;
}
export interface Roster {
  id: string;
  invitationId: string;
  tournamentId: number;
  name: string;
  shortName: string;
  iconId: number;
  iconColorId: number;
  captainSummonerId: number;
  tier: number;
  wins: number;
  losses: number;
  isEliminated: boolean;
  isRegistered: boolean;
  members: RosterMember[];
  availableLogos: { logo: number; memberOwnedCount: number }[] | null;
  suggestedInvites: { summonerId: number; suggesterSummonerId: number }[];
  lft: boolean;
}
export interface BracketMatch {
  id: number;
  round: number;
  order: number;
  rosterId1: number;
  rosterId2: number;
  status: "UPCOMING" | "STARTED" | "COMPLETED";
  winnerId: number;
  gameId: number;
  loserBracket: boolean;
  gameStartTime: number;
}
export interface BracketTeam {
  rosterId: number;
  name: string;
  shortName: string;
  logo: number;
  logoColor: number;
}
export interface Bracket {
  id: number;
  tournamentId: number;
  size: number;
  period: number;
  isComplete: boolean;
  matches: BracketMatch[];
  rosters: BracketTeam[];
}
export interface ClashPlayer {
  tickets: Record<string, number>;
  isClashBanned: boolean;
  tier: number;
  lft: boolean;
  primaryPos: string;
  secondaryPos: string;
}
export interface PastRun {
  rosterId: number;
  tournamentNameLocKey: string;
  tournamentNameLocKeySecondary: string;
  endTimeMs: number;
  tournamentPeriods: number;
  tier: number;
  rosterName: string;
  rosterShortName: string;
  rosterIconId: number;
  rosterIconColorId: number;
  periodStats: { period: number; bracketSize: number; time: number; matchStats: { round: number; win: boolean; loserBracket: boolean; opponentShortName: string; opponentIconId: number; opponentIconColorId: number; kills: number; opponentKills: number; durationMs: number; gameId: number; playerChampionIds: Record<string, number> }[] }[];
}
export interface Winner {
  rosterId: number;
  tier: number;
  shortName: string;
  name: string;
  logo: number;
  logoColor: number;
  averageWinDuration: number;
  playerIds: number[];
}
export interface OpenTeam {
  name: string;
  shortName: string;
  logo: number;
  logoColor: number;
  invitationId: string;
  captainId: number;
  tier: number;
  members: { playerId: number; position: ClashPosition; tier: number }[];
  openPositions: ClashPosition[];
}

/** Somebody looking for a team; `FRIEND`: a friend of a member's, not looking. */
export interface FreeAgent {
  playerId: number;
  tier: number;
  primaryPos: ClashPosition;
  secondaryPos: ClashPosition;
  type: "FREEAGENT" | "FRIEND";
}

/** The team size, name and tag the client asks for. */
export const TAG_LENGTH = 3;
export const NAME_MIN = 3;
export const NAME_MAX = 25;
/** A match's other side: nobody (a free win), or not known yet (below 0). */
export const BYE = 0;
/** ARAM Clash has no positions. */
export const isAramClash = (queueId: number) => queueId === 720;

export const ROMAN_TIER = ["", "I", "II", "III", "IV"] as const;

/** "day_2" → 2; 0 where the tournament has one day only. */
export const dayOf = (secondary: string): number => Number(/^day_(\d+)$/.exec(secondary)?.[1] ?? 0);

/** The live list has other names for the same things than a single tournament has. */
export function fromLive(raw: Record<string, unknown>, now = Date.now()): Tournament {
  const r = raw as unknown as Tournament & { scheduleTime?: number; scheduleEndTime?: number; smsRestriction?: boolean };
  return {
    ...r,
    startTimeMs: r.startTimeMs ?? r.scheduleTime ?? 0,
    endTimeMs: r.endTimeMs ?? r.scheduleEndTime ?? 0,
    // The list doesn't say whether teams can be set up, only until when.
    allowRosterCreation: r.allowRosterCreation ?? (r.rosterCreateDeadline ?? 0) > now,
    isSmsRestrictionEnabled: r.isSmsRestrictionEnabled ?? r.smsRestriction ?? true,
    buyInOptions: r.buyInOptions ?? [],
    buyInOptionsPremium: r.buyInOptionsPremium ?? [],
    tierConfigs: r.tierConfigs ?? [],
    phases: ((r.phases ?? []) as (Phase & { registrationTime?: number; startTime?: number })[]).map((p) => ({ ...p, limitTiers: p.limitTiers ?? [], lockinStartTime: p.lockinStartTime ?? p.registrationTime ?? 0, scoutingStartTime: p.scoutingStartTime ?? p.startTime ?? 0 })),
  };
}

/** The tournament the page opens on: the one you have a team in, else the first not over yet. */
export function currentTournament(list: Tournament[], summary: TournamentSummary[], now: number): Tournament | undefined {
  const open = list.filter((x) => x.status !== "CANCELLED" && x.endTimeMs > now).sort((a, b) => a.startTimeMs - b.startTimeMs);
  const mine = open.find((x) => summary.some((s) => s.tournamentId === x.id && !!s.rosterId && s.rosterId !== "-1" && s.state !== "RESULTS"));
  return mine ?? open[0];
}

/** When your tier locks in and starts, on each day that isn't cancelled. */
export function startTimes(x: Tournament, tier: number): { phase: Phase; lockin: number; start: number }[] {
  const delay = x.tierConfigs.find((c) => c.tier === tier)?.delayTime ?? 0;
  return x.phases
    .filter((p) => !p.cancelled && (tier <= 0 || !p.limitTiers.length || p.limitTiers.includes(tier)))
    .sort((a, b) => a.lockinStartTime - b.lockinStartTime)
    .map((phase) => ({ phase, lockin: phase.lockinStartTime + delay, start: phase.scoutingStartTime }));
}

/** How long before lock in opens a team is told, and how long after it is still news. */
export const REMIND_MS = 15 * 60_000;
const NEWS_MS = 10 * 60_000;
/** What there is to say about lock in right now, for somebody in the team who hasn't locked in; null: nothing. `key` stays the same for one piece of news. */
export function lockInNews(roster: Roster, x: Tournament, me: number, now: number): { kind: "soon" | "open"; key: string; minutes: number } | null {
  const mine = roster.members.find((m) => m.summonerId === me);
  if (!mine || mine.state === "PENDING" || mine.state === "DECLINED" || mine.state === "READY" || roster.isRegistered || x.status === "CANCELLED" || x.status === "PAUSED") return null;
  for (const { phase, lockin, start } of startTimes(x, roster.tier)) {
    const left = lockin - now;
    if (left > 0 && left <= REMIND_MS) return { kind: "soon", key: `${x.id}/${phase.id}/soon`, minutes: Math.ceil(left / 60_000) };
    if (left <= 0 && left > -NEWS_MS && (start <= 0 || now < start || start < lockin)) return { kind: "open", key: `${x.id}/${phase.id}/open`, minutes: 0 };
  }
  return null;
}

/** `verified` undefined: the client hasn't said, so nobody is held back for it. */
export const needsPhone = (x: Pick<Tournament, "isSmsRestrictionEnabled"> | undefined, verified: boolean | undefined): boolean => verified === false && (x?.isSmsRestrictionEnabled ?? true);

export type Missing = "phone" | "identity" | "members" | "ticket" | "phase";
/** What keeps you from locking in, in the order it is asked for. */
export function missingForLockIn(roster: Roster, x: Tournament, me: number, state: TournamentState, verified?: boolean): Missing[] {
  const mine = roster.members.find((m) => m.summonerId === me);
  const out: Missing[] = [];
  if (needsPhone(x, verified)) out.push("phone");
  if (roster.shortName.length !== TAG_LENGTH || roster.name.trim().length < NAME_MIN || roster.iconId <= 0) out.push("identity");
  if (joined(roster).length < x.rosterSize) out.push("members");
  if (x.entryFee > 0 && (mine?.currentBuyin ?? 0) < x.entryFee) out.push("ticket");
  if (state !== "LOCK_IN") out.push("phase");
  return out;
}

/** Those who are in the team, without the ones still asked or who declined. */
export const joined = (r: Roster): RosterMember[] => r.members.filter((m) => m.state !== "PENDING" && m.state !== "DECLINED");

/** Tag and name as the client takes them; null when fine. */
export function tagProblem(tag: string): "length" | "letters" | null {
  if (!/^[A-Za-z]*$/.test(tag)) return "letters";
  return tag.length === TAG_LENGTH ? null : "length";
}
export function nameProblem(name: string): "short" | "long" | "characters" | null {
  if (!/^[\p{L}0-9\s]*$/u.test(name)) return "characters";
  const n = name.trim().length;
  return n < NAME_MIN ? "short" : n > NAME_MAX ? "long" : null;
}

/** The bracket's columns, first round first, each from top to bottom. */
export function rounds(b: Bracket, losers: boolean): BracketMatch[][] {
  const by = new Map<number, BracketMatch[]>();
  for (const m of b.matches) if (m.loserBracket === losers) by.set(m.round, [...(by.get(m.round) ?? []), m]);
  return [...by.entries()].sort(([a], [z]) => a - z).map(([, list]) => list.sort((a, z) => a.order - z.order));
}

const plays = (m: BracketMatch, id: number) => m.rosterId1 === id || m.rosterId2 === id;
/** Your team's match that is on or comes next. */
export const nextMatch = (b: Bracket | undefined, id: number): BracketMatch | undefined =>
  b?.matches.filter((m) => m.status !== "COMPLETED" && plays(m, id)).sort((a, z) => a.round - z.round)[0];

/** The match a team's bracket opens on: the one it plays or waits for, else its last. */
export const ownMatch = (b: Bracket | undefined, id: number): BracketMatch | undefined =>
  nextMatch(b, id) ?? b?.matches.filter((m) => plays(m, id)).sort((a, z) => z.round - a.round)[0];

/** The other side of a match: a team, nobody (free win), or not known yet. */
export function opponentOf(b: Bracket, m: BracketMatch, id: number): BracketTeam | "bye" | "waiting" {
  const other = m.rosterId1 === id ? m.rosterId2 : m.rosterId1;
  if (other === BYE) return "bye";
  return b.rosters.find((r) => r.rosterId === other) ?? "waiting";
}

/** Each day of a past run: how it went, and the bracket it was in. */
export const daysOf = (run: PastRun) =>
  [...run.periodStats].sort((a, b) => a.period - b.period).map((p) => {
    const wins = p.matchStats.filter((m) => m.win).length;
    return { day: p.period + 1, wins, losses: p.matchStats.length - wins, size: p.bracketSize };
  });

/** The biggest bracket won whole: 4, 8 or 16; 0 without one (the client's rule). */
export const cupOf = (run: PastRun): number =>
  daysOf(run).reduce((best, d) => (d.size > best && d.losses === 0 && d.wins >= Math.floor(Math.log2(d.size)) ? d.size : best), 0);

/** "19:10" */
export const minutes = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** What is left, in its two biggest units. */
export function leftParts(ms: number): { d: number; h: number; m: number; s: number } {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
}
