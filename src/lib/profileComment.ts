// The short comment on top of Profile Analysis: what a player does best, worst, and how it goes
// lately. Worked out here from the matches already on screen; nothing is sent anywhere. Pure.
import { computePlayerSummary } from "./playerProfileAnalytics";
import type { MatchGame } from "./types";
import { tk } from "@/i18n";

/** Fewer games than this say more about luck than about the player. */
export const COMMENT_MIN_GAMES = 10;

export interface Remark {
  id: string;
  /** An English key with {name}, {n}, {value}, {other}. */
  text: string;
  championId?: number;
  /** A position's label key. */
  role?: string;
  n?: number;
  value?: number;
  other?: number;
  /** How `value` and `other` are written. */
  as?: "percent" | "decimal";
}

export interface ProfileComment {
  games: number;
  strong: Remark | null;
  weak: Remark | null;
  trend: Remark | null;
  /** The champion that pays off most, how the game after a loss goes, the best part of the day. */
  champion: Remark | null;
  afterLoss: Remark | null;
  time: Remark | null;
}

/** 1 is worth a sentence; the largest gets it. */
type Scored = Remark & { score: number };

const isRift = (g: MatchGame) => g.mapId === 11 && g.gameMode !== "CHERRY";
const pct = (part: number, of: number) => (part / of) * 100;

/** How surely a win rate over `n` games differs from the player's usual one, in standard errors. */
const surprise = (rate: number, usual: number, n: number) => (rate - usual) / (50 / Math.sqrt(n));

export function profileComment(games: MatchGame[]): ProfileComment {
  const played = games.filter((g) => g.gameDuration >= 300 && g.participants[0]).sort((a, b) => b.gameCreation - a.gameCreation);
  const s = computePlayerSummary(played);
  if (s.totalGames < COMMENT_MIN_GAMES) return { games: s.totalGames, strong: null, weak: null, trend: null, champion: null, afterLoss: null, time: null };
  const good: Scored[] = [];
  const bad: Scored[] = [];
  /** `score` above 0 is good, below 0 bad. */
  const weigh = (score: number, up: Remark, down: Remark) => {
    if (score > 0) good.push({ ...up, score });
    else if (score < 0) bad.push({ ...down, score: -score });
  };

  for (const c of s.champions) {
    // A champion that is nearly every game is the usual win rate itself.
    if (c.games < 8 || c.games > s.totalGames * 0.8) continue;
    const base = { championId: c.championId, n: c.games, value: c.winRate, as: "percent" as const };
    weigh(
      surprise(c.winRate, s.winRate, c.games),
      { id: "champion", text: tk("{name} suits them best: {value} won over {n} games."), ...base },
      { id: "champion", text: tk("{name} doesn't go well: {value} won over {n} games."), ...base },
    );
  }
  for (const r of s.roles) {
    if (r.games < 8 || r.pct > 80) continue;
    const base = { role: r.labelKey, n: r.games, value: r.winRate, as: "percent" as const };
    weigh(
      surprise(r.winRate, s.winRate, r.games),
      { id: "role", text: tk("Strongest as {name}: {value} won over {n} games."), ...base },
      { id: "role", text: tk("Struggles as {name}: {value} won over {n} games."), ...base },
    );
  }

  const rift = played.filter(isRift);
  if (rift.length >= COMMENT_MIN_GAMES) {
    const long = rift.filter((g) => g.gameDuration >= 1800);
    const short = rift.filter((g) => g.gameDuration < 1800);
    if (long.length >= 8 && short.length >= 8) {
      const rate = (l: MatchGame[]) => pct(l.filter((g) => g.participants[0]!.stats.win).length, l.length);
      const [l, sh] = [rate(long), rate(short)];
      const score = (l - sh) / (50 * Math.sqrt(1 / long.length + 1 / short.length));
      const late = { value: l, other: sh, as: "percent" as const };
      const early = { value: sh, other: l, as: "percent" as const };
      if (score > 0) {
        good.push({ id: "long", text: tk("Better the longer a game goes: {value} won past 30 minutes, {other} before."), ...late, score });
        bad.push({ id: "short", text: tk("Loses more of the short games: {value} won before 30 minutes, {other} after."), ...early, score: score * 0.9 });
      } else if (score < 0) {
        good.push({ id: "short", text: tk("Ends games early: {value} won before 30 minutes, {other} after."), ...early, score: -score });
        bad.push({ id: "long", text: tk("Long games slip away: {value} won past 30 minutes, {other} before."), ...late, score: -score * 0.9 });
      }
    }
    const deaths = rift.reduce((n, g) => n + g.participants[0]!.stats.deaths, 0) / rift.length;
    const d = { value: deaths, as: "decimal" as const };
    if (deaths <= 4.5) good.push({ id: "deaths", text: tk("Hard to kill: {value} deaths a game."), ...d, score: 1 + (4.5 - deaths) });
    if (deaths >= 7) bad.push({ id: "deaths", text: tk("Dies often: {value} deaths a game."), ...d, score: 1 + (deaths - 7) });

    // Minions only say something of those who farm a lane, wards most of a support.
    const perMin = (list: MatchGame[], of: (g: MatchGame) => number) => list.reduce((n, g) => n + of(g), 0) / Math.max(1, list.reduce((n, g) => n + g.gameDuration / 60, 0));
    const lane = rift.filter((g) => ["TOP", "MIDDLE", "BOTTOM"].includes((g.participants[0]!.stats.teamPosition ?? "").toUpperCase()));
    if (lane.length >= 8) {
      const cs = perMin(lane, (g) => g.participants[0]!.stats.totalMinionsKilled + g.participants[0]!.stats.neutralMinionsKilled);
      const c = { value: cs, as: "decimal" as const };
      if (cs >= 7) good.push({ id: "cs", text: tk("Farms well: {value} minions a minute in lane."), ...c, score: 1 + (cs - 7) * 1.5 });
      if (cs > 0 && cs <= 5.2) bad.push({ id: "cs", text: tk("Leaves gold in lane: {value} minions a minute."), ...c, score: 1 + (5.2 - cs) * 1.5 });
    }
    const [supports, others] = [rift.filter((g) => g.participants[0]!.stats.teamPosition === "UTILITY"), rift.filter((g) => g.participants[0]!.stats.teamPosition !== "UTILITY")];
    const support = supports.length > others.length;
    const vision = perMin(support ? supports : others, (g) => g.participants[0]!.stats.visionScore ?? 0);
    const v = { value: vision, as: "decimal" as const };
    const [high, low] = support ? [2.2, 1.2] : [1.1, 0.5];
    if (vision >= high) good.push({ id: "vision", text: tk("Keeps the map lit: {value} vision score a minute."), ...v, score: 1 + (vision - high) * 2 });
    // A source without vision scores gives zeros.
    if (vision > 0.05 && vision <= low) bad.push({ id: "vision", text: tk("Wards too little: {value} vision score a minute."), ...v, score: 1 + (low - vision) * 2 });
  }
  if (s.avgKillParticipation !== null && !played.some((g) => g.gameMode === "CHERRY")) {
    const kp = { value: s.avgKillParticipation, as: "percent" as const };
    if (s.avgKillParticipation >= 62) good.push({ id: "kp", text: tk("Always in the fight: part of {value} of the team's kills."), ...kp, score: 1 + (s.avgKillParticipation - 62) / 8 });
    if (s.avgKillParticipation <= 42) bad.push({ id: "kp", text: tk("Often away from the fight: part of {value} of the team's kills."), ...kp, score: 1 + (42 - s.avgKillParticipation) / 8 });
  }

  const best = (list: Scored[], not?: Remark | null): Remark | null => {
    const top = list.filter((r) => r.score >= 1 && !(not && ["long", "short"].includes(not.id) && ["long", "short"].includes(r.id))).sort((a, b) => b.score - a.score)[0];
    if (!top) return null;
    const { score: _, ...remark } = top;
    return remark;
  };
  const strong = best(good);
  return { games: s.totalGames, strong, weak: best(bad, strong), trend: trendOf(played), champion: championOf(s.champions, strong?.championId), afterLoss: afterLossOf(played), time: timeOf(played, s.winRate) };
}

/** The last games beside those before them. */
function trendOf(played: MatchGame[]): Remark {
  const won = (l: MatchGame[]) => l.filter((g) => g.participants[0]!.stats.win).length;
  const first = !!played[0]!.participants[0]!.stats.win;
  let streak = 0;
  while (streak < played.length && !!played[streak]!.participants[0]!.stats.win === first) streak++;
  if (streak >= 4) return { id: first ? "win-streak" : "loss-streak", text: first ? tk("Won the last {n} games in a row.") : tk("Lost the last {n} games in a row."), n: streak };
  const n = Math.min(20, Math.floor(played.length / 2));
  const recent = played.slice(0, n);
  const before = played.slice(n);
  const [now, then] = [pct(won(recent), n), pct(won(before), before.length)];
  const base = { n, value: now, other: then, as: "percent" as const };
  if (now - then >= 10) return { id: "up", text: tk("On the way up: {value} won over the last {n} games, {other} before."), ...base };
  if (then - now >= 10) return { id: "down", text: tk("Going through a slump: {value} won over the last {n} games, {other} before."), ...base };
  return { id: "steady", text: tk("Steady: {value} won over the last {n} games, about the same as before."), ...base };
}

/** The champion with the surest wins (many games count for more), another than the one already named. */
function championOf(champions: { championId: number; games: number; winRate: number }[], named?: number): Remark | null {
  const worth = (c: { games: number; winRate: number }) => c.winRate - 50 / Math.sqrt(c.games);
  const top = champions.filter((c) => c.games >= 5 && c.winRate >= 50 && c.championId !== named).sort((a, b) => worth(b) - worth(a))[0];
  return top ? { id: "champion", text: tk("{name}: {value} won over {n} games."), championId: top.championId, n: top.games, value: top.winRate, as: "percent" } : null;
}

/** A game begun within this time of the last one's end is played in its mood. */
const SAME_SITTING_MS = 3_600_000;
const AFTER_MIN = 8;
/** The games begun soon after a loss, beside those begun soon after a win. */
function afterLossOf(played: MatchGame[]): Remark | null {
  const after = { loss: { n: 0, w: 0 }, win: { n: 0, w: 0 } };
  for (let i = 0; i + 1 < played.length; i++) {
    const [g, before] = [played[i]!, played[i + 1]!];
    const gap = g.gameCreation - (before.gameCreation + before.gameDuration * 1000);
    if (gap < 0 || gap > SAME_SITTING_MS) continue;
    const x = before.participants[0]!.stats.win ? after.win : after.loss;
    x.n++;
    if (g.participants[0]!.stats.win) x.w++;
  }
  if (after.loss.n < AFTER_MIN || after.win.n < AFTER_MIN) return null;
  const [value, other] = [pct(after.loss.w, after.loss.n), pct(after.win.w, after.win.n)];
  const base = { n: after.loss.n, value, other, as: "percent" as const };
  if (other - value >= 8) return { id: "tilt", text: tk("A loss lingers: {value} won right after one, {other} after a win."), ...base };
  if (value - other >= 8) return { id: "bounce", text: tk("Comes back strong: {value} won right after a loss, {other} after a win."), ...base };
  return { id: "calm", text: tk("Keeps calm: {value} won right after a loss, {other} after a win."), ...base };
}

const PARTS = [
  { from: 5, text: tk("Mornings (05:00 to 12:00): {value} won over {n} games.") },
  { from: 12, text: tk("Afternoons (12:00 to 18:00): {value} won over {n} games.") },
  { from: 18, text: tk("Evenings (18:00 to 00:00): {value} won over {n} games.") },
  { from: 0, text: tk("Nights (00:00 to 05:00): {value} won over {n} games.") },
];
/** The part of the day that goes best, by this computer's clock. Nothing when it is hardly better than usual. */
function timeOf(played: MatchGame[], usual: number): Remark | null {
  const parts = PARTS.map((p) => ({ ...p, n: 0, w: 0 }));
  for (const g of played) {
    const h = new Date(g.gameCreation).getHours();
    const p = parts[h < 5 ? 3 : h < 12 ? 0 : h < 18 ? 1 : 2]!;
    p.n++;
    if (g.participants[0]!.stats.win) p.w++;
  }
  const top = parts.filter((p) => p.n >= 10 && pct(p.w, p.n) - usual >= 2).sort((a, b) => surprise(pct(b.w, b.n), usual, b.n) - surprise(pct(a.w, a.n), usual, a.n))[0];
  return top ? { id: "time", text: top.text, n: top.n, value: pct(top.w, top.n), as: "percent" } : null;
}
