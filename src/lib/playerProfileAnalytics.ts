// League-of-Graphs-style player analytics computed directly from Riot SGP / LCU
// match history: role distribution, per-champion breakdown with bars, playstyle
// tags, personal patterns (surrender rate, late-game WR, side preference), and
// per-match performance badges + kill participation.
import { getCachedMatchDetail } from "./matchAnalytics";
import type { MatchDetail, MatchGame } from "./types";
import { formatPercent } from "./statNames";
import { tk } from "@/i18n";

/** A win rate and how far it is from the usual one: "54% (−1)". */
const withDiff = (rate: number, diff: number) => `${formatPercent(rate)} (${diff >= 0 ? "+" : "−"}${Math.abs(diff)})`;

export type RoleId = "TOP" | "JUNGLE" | "MIDDLE" | "BOTTOM" | "UTILITY";

export interface RoleStat {
  role: RoleId;
  labelKey: string;
  color: string;
  games: number;
  wins: number;
  pct: number;
  winRate: number;
}

export interface ChampRowStat {
  championId: number;
  games: number;
  wins: number;
  losses: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  winRate: number;
}

export type TagTone = "good" | "warn" | "bad" | "info";

export interface PlayerTag {
  id: string;
  labelKey: string;
  params?: Record<string, string | number>;
  tone: TagTone;
}

export interface PersonalPattern {
  id: string;
  labelKey: string;
  /** Displayed metric text, e.g. "+12%" or "28%". */
  valueText: string;
  /** Bar fill fraction 0..100. */
  barPct: number;
  tone: TagTone;
}

export interface MultiKillCounts {
  double: number;
  triple: number;
  quadra: number;
  penta: number;
}

export interface PlayerProfileSummary {
  totalGames: number;
  wins: number;
  losses: number;
  winRate: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  avgDamage: number;
  avgGold: number;
  avgKillParticipation: number | null;
  avgDurationMin: number;
  multiKills: MultiKillCounts;
  recentForm: ("W" | "L")[];
  roles: RoleStat[];
  mainRole: RoleStat | null;
  champions: ChampRowStat[];
  tags: PlayerTag[];
  patterns: PersonalPattern[];
}

export type QueueFilterId = "all" | "solo" | "flex" | "normal" | "aram" | "mayhem" | "arena";

export function matchesQueueFilter(g: Pick<MatchGame, "queueId" | "gameMode">, filter: QueueFilterId): boolean {
  switch (filter) {
    case "all":
      return true;
    case "solo":
      return g.queueId === 420;
    case "flex":
      return g.queueId === 440;
    case "normal":
      return [400, 430, 480, 490].includes(g.queueId);
    case "aram":
      return g.queueId === 450;
    case "mayhem":
      return g.queueId === 2400 || g.gameMode === "KIWI";
    case "arena":
      return g.queueId === 1700 || g.gameMode === "CHERRY";
  }
}

const isRemake = (g: MatchGame) => g.gameDuration < 300;
const isRift = (g: MatchGame) => g.mapId === 11 || [400, 420, 430, 440, 480, 490].includes(g.queueId);

const ROLE_META: Record<RoleId, { labelKey: string; color: string }> = {
  TOP: { labelKey: tk("Top"), color: "#e8a849" },
  JUNGLE: { labelKey: tk("Jungle"), color: "#4ec990" },
  MIDDLE: { labelKey: tk("Mid"), color: "#8c7bff" },
  BOTTOM: { labelKey: tk("Bot"), color: "#39a8e8" },
  UTILITY: { labelKey: tk("Support"), color: "#e06c88" },
};

function normalizeRole(pos: string | undefined): RoleId | null {
  const p = (pos ?? "").toUpperCase();
  if (p === "TOP") return "TOP";
  if (p === "JUNGLE") return "JUNGLE";
  if (p === "MIDDLE" || p === "MID") return "MIDDLE";
  if (p === "BOTTOM" || p === "BOT" || p === "ADC") return "BOTTOM";
  if (p === "UTILITY" || p === "SUPPORT") return "UTILITY";
  return null;
}

export function computePlayerSummary(games: MatchGame[]): PlayerProfileSummary {
  const counted = games.filter((g) => !isRemake(g) && g.participants[0]);
  const totalGames = counted.length;
  let wins = 0;
  let kSum = 0;
  let dSum = 0;
  let aSum = 0;
  let dmgSum = 0;
  let goldSum = 0;
  let durationSecSum = 0;
  let kpSum = 0;
  let kpCount = 0;
  const multiKills: MultiKillCounts = { double: 0, triple: 0, quadra: 0, penta: 0 };

  const roleMap = new Map<RoleId, { games: number; wins: number }>();
  const champMap = new Map<number, { games: number; wins: number; k: number; d: number; a: number }>();

  let riftGames = 0;
  let csPerMinSum = 0;
  let visionPerMinSum = 0;
  let turretDmgSum = 0;
  let turretTakedownSum = 0;
  let dmgPerMinSum = 0;
  let fbCount = 0;
  /** Games whose source says whether the player drew first blood (not every source does). */
  let fbKnown = 0;
  let surrenderGames = 0;
  let blueGames = 0;
  let blueWins = 0;
  let redGames = 0;
  let redWins = 0;
  let longGames = 0;
  let longWins = 0;
  let shortGames = 0;
  let shortWins = 0;

  for (const g of counted) {
    const p = g.participants[0]!;
    const s = p.stats;
    const win = !!s.win;
    const mins = Math.max(1, g.gameDuration / 60);
    if (win) wins++;
    kSum += s.kills;
    dSum += s.deaths;
    aSum += s.assists;
    dmgSum += s.totalDamageDealtToChampions ?? 0;
    goldSum += s.goldEarned ?? 0;
    durationSecSum += g.gameDuration;
    multiKills.double += s.doubleKills ?? 0;
    multiKills.triple += s.tripleKills ?? 0;
    multiKills.quadra += s.quadraKills ?? 0;
    multiKills.penta += s.pentaKills ?? 0;
    const { kp } = resolveDetailMetrics(g, getCachedMatchDetail(g.gameId));
    if (kp !== null) {
      kpSum += kp;
      kpCount++;
    }
    dmgPerMinSum += (s.totalDamageDealtToChampions ?? 0) / mins;
    if (s.firstBloodKill) fbCount++;
    if (s.firstBloodKill !== undefined) fbKnown++;
    if (s.gameEndedInSurrender) surrenderGames++;

    // Arena has no sides.
    if (g.gameMode === "CHERRY") {
      /* neither */
    } else if (s.teamId === 100) {
      blueGames++;
      if (win) blueWins++;
    } else if (s.teamId === 200) {
      redGames++;
      if (win) redWins++;
    }

    if (g.gameDuration >= 1500) {
      longGames++;
      if (win) longWins++;
    } else {
      shortGames++;
      if (win) shortWins++;
    }

    if (isRift(g)) {
      riftGames++;
      csPerMinSum += ((s.totalMinionsKilled ?? 0) + (s.neutralMinionsKilled ?? 0)) / mins;
      visionPerMinSum += (s.visionScore ?? 0) / mins;
      turretDmgSum += s.damageDealtToTurrets ?? 0;
      turretTakedownSum += s.turretTakedowns ?? 0;
      const role = normalizeRole(s.teamPosition);
      if (role) {
        const cur = roleMap.get(role) ?? { games: 0, wins: 0 };
        cur.games++;
        if (win) cur.wins++;
        roleMap.set(role, cur);
      }
    }

    const ch = champMap.get(p.championId) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0 };
    ch.games++;
    if (win) ch.wins++;
    ch.k += s.kills;
    ch.d += s.deaths;
    ch.a += s.assists;
    champMap.set(p.championId, ch);
  }

  const totalRoleGames = [...roleMap.values()].reduce((acc, r) => acc + r.games, 0);
  const roles: RoleStat[] = [...roleMap.entries()]
    .map(([role, r]) => ({
      role,
      labelKey: ROLE_META[role].labelKey,
      color: ROLE_META[role].color,
      games: r.games,
      wins: r.wins,
      pct: totalRoleGames > 0 ? Math.round((r.games / totalRoleGames) * 100) : 0,
      winRate: r.games > 0 ? Math.round((r.wins / r.games) * 100) : 0,
    }))
    .sort((a, b) => b.games - a.games);

  const champions: ChampRowStat[] = [...champMap.entries()]
    .map(([championId, c]) => ({
      championId,
      games: c.games,
      wins: c.wins,
      losses: c.games - c.wins,
      avgKills: c.k / c.games,
      avgDeaths: c.d / c.games,
      avgAssists: c.a / c.games,
      winRate: (c.wins / c.games) * 100,
    }))
    .sort((a, b) => b.games - a.games || b.winRate - a.winRate);

  const tags: PlayerTag[] = [];
  if (totalGames >= 3) {
    // Current win/loss streak (games are newest first).
    const firstWin = !!counted[0]!.participants[0]!.stats.win;
    let streak = 0;
    for (const g of counted) {
      if (!!g.participants[0]!.stats.win === firstWin) streak++;
      else break;
    }
    if (streak >= 3) {
      tags.push({
        id: firstWin ? "win-streak" : "loss-streak",
        labelKey: firstWin ? tk("Win streak ({n})") : tk("Loss streak ({n})"),
        params: { n: streak },
        tone: firstWin ? "good" : "bad",
      });
    }

    if (riftGames >= 3 && csPerMinSum / riftGames >= 6.8) {
      tags.push({ id: "good-cs", labelKey: tk("Good CSer"), tone: "good" });
    }
    if (dmgPerMinSum / totalGames >= 950) {
      tags.push({ id: "high-dmg", labelKey: tk("High Damage"), tone: "good" });
    }
    if (riftGames >= 3 && (turretDmgSum / riftGames >= 3200 || turretTakedownSum / riftGames >= 2.2)) {
      tags.push({ id: "turret", labelKey: tk("Turret Destroyer"), tone: "good" });
    }
    if (riftGames >= 3 && visionPerMinSum / riftGames >= 1.1) {
      tags.push({ id: "vision", labelKey: tk("Good Vision"), tone: "good" });
    }
    if (kSum / totalGames >= 8.5) {
      tags.push({ id: "aggressive", labelKey: tk("Aggressive Player"), tone: "good" });
    }
    if (aSum / totalGames >= 10) {
      tags.push({ id: "teamplayer", labelKey: tk("Team Player"), tone: "info" });
    }
    if (fbCount / totalGames >= 0.22 || (shortGames >= 4 && shortWins / shortGames >= 0.62)) {
      tags.push({ id: "snowball", labelKey: tk("Snowballs"), tone: "good" });
    }
    if (blueGames >= 3 && redGames >= 3) {
      const bWr = blueWins / blueGames;
      const rWr = redWins / redGames;
      if (bWr - rWr >= 0.15) tags.push({ id: "blue-side", labelKey: tk("Blue side lover"), tone: "info" });
      else if (rWr - bWr >= 0.15) tags.push({ id: "red-side", labelKey: tk("Red side lover"), tone: "info" });
    }
    if (surrenderGames / totalGames >= 0.35) {
      tags.push({ id: "surrenders", labelKey: tk("Surrenders often"), tone: "warn" });
    }
    if (dSum / totalGames >= 8.5) {
      tags.push({ id: "vulnerable", labelKey: tk("High Deaths"), tone: "bad" });
    }
  }

  const patterns: PersonalPattern[] = [];
  const overallWr = totalGames > 0 ? (wins / totalGames) * 100 : 0;
  if (totalGames >= 4) {
    const surrPct = Math.round((surrenderGames / totalGames) * 100);
    patterns.push({
      id: "surrender",
      labelKey: tk("Surrender rate"),
      valueText: formatPercent(surrPct),
      barPct: Math.min(100, surrPct),
      tone: surrPct >= 35 ? "warn" : "info",
    });
    if (fbKnown >= 4) {
      const fbPct = Math.round((fbCount / fbKnown) * 100);
      patterns.push({
        id: "first-blood",
        labelKey: tk("First blood rate"),
        valueText: formatPercent(fbPct),
        barPct: Math.min(100, fbPct),
        tone: fbPct >= 20 ? "good" : "info",
      });
    }
    if (shortGames >= 2) {
      const sWr = Math.round((shortWins / shortGames) * 100);
      const diff = Math.round(sWr - overallWr);
      patterns.push({
        id: "early-wr",
        labelKey: tk("Under 25 min games winrate"),
        valueText: withDiff(sWr, diff),
        barPct: sWr,
        tone: sWr >= 52 ? "good" : sWr <= 45 ? "bad" : "info",
      });
    }
    if (longGames >= 2) {
      const lWr = Math.round((longWins / longGames) * 100);
      const diff = Math.round(lWr - overallWr);
      patterns.push({
        id: "late-wr",
        labelKey: tk("25+ min games winrate"),
        valueText: withDiff(lWr, diff),
        barPct: lWr,
        tone: lWr >= 52 ? "good" : lWr <= 45 ? "bad" : "info",
      });
    }
    if (blueGames >= 2 && redGames >= 2) {
      const bWr = Math.round((blueWins / blueGames) * 100);
      const rWr = Math.round((redWins / redGames) * 100);
      patterns.push({
        id: "side-wr",
        labelKey: tk("Blue / Red winrate"),
        valueText: `${formatPercent(bWr)} / ${formatPercent(rWr)}`,
        barPct: Math.max(bWr, rWr),
        tone: "info",
      });
    }
  }

  const recentForm: ("W" | "L")[] = counted
    .slice(0, 20)
    .map((g) => (g.participants[0]!.stats.win ? "W" : "L"));

  return {
    totalGames,
    wins,
    losses: totalGames - wins,
    winRate: overallWr,
    avgKills: totalGames ? kSum / totalGames : 0,
    avgDeaths: totalGames ? dSum / totalGames : 0,
    avgAssists: totalGames ? aSum / totalGames : 0,
    avgDamage: totalGames ? dmgSum / totalGames : 0,
    avgGold: totalGames ? goldSum / totalGames : 0,
    avgKillParticipation: kpCount > 0 ? Math.round(kpSum / kpCount) : null,
    avgDurationMin: totalGames ? durationSecSum / totalGames / 60 : 0,
    multiKills,
    recentForm,
    roles,
    mainRole: roles[0] ?? null,
    champions,
    tags,
    patterns,
  };
}

function resolveDetailMetrics(
  game: MatchGame,
  detail: MatchDetail | null,
  focusPuuid?: string,
): { kp: number | null; isTopDmg: boolean } {
  const p = game.participants[0];
  if (!p) return { kp: null, isTopDmg: false };
  const s = p.stats;
  let kp: number | null = null;
  let isTopDmg = false;
  const hasFullDetail =
    !!detail &&
    detail.participants.filter(
      (x) =>
        (x.stats.totalDamageDealtToChampions ?? 0) > 0 ||
        x.stats.kills + x.stats.deaths + x.stats.assists > 0,
    ).length >= 2;
  if (hasFullDetail && detail) {
    const myId = focusPuuid
      ? detail.participantIdentities.find((x) => x.player.puuid === focusPuuid)?.participantId
      : detail.participants.find(
          (x) => x.championId === p.championId && x.stats.kills === s.kills && x.stats.deaths === s.deaths,
        )?.participantId;
    const myPart = myId ? detail.participants.find((x) => x.participantId === myId) : undefined;
    // Arena's "teams" here are halves of the lobby, not the two or three who play together.
    if (myPart && detail.gameMode !== "CHERRY") {
      const teamKills = detail.participants
        .filter((x) => x.teamId === myPart.teamId)
        .reduce((acc, x) => acc + x.stats.kills, 0);
      if (teamKills > 0) kp = Math.min(100, Math.round(((s.kills + s.assists) / teamKills) * 100));
    }
    if (myPart) {
      const maxDmg = Math.max(...detail.participants.map((x) => x.stats.totalDamageDealtToChampions));
      if (maxDmg > 0 && myPart.stats.totalDamageDealtToChampions >= maxDmg) isTopDmg = true;
    }
  }
  if (kp === null && typeof s.killParticipation === "number" && s.killParticipation >= 0) {
    kp = Math.min(100, Math.round(s.killParticipation));
  }
  return { kp, isTopDmg };
}

export interface GameInsights {
  killParticipation: number | null;
  badges: PlayerTag[];
}

/** Computed once per match (and its detail and player): the match list asks again on every redraw. */
const insightsCache = new WeakMap<MatchGame, { detail: MatchDetail | null; focus: string | undefined; res: GameInsights }>();

/** Per-match performance tags and kill participation (League of Graphs style). */
export function computeGameInsights(game: MatchGame, detail: MatchDetail | null, focusPuuid?: string): GameInsights {
  const hit = insightsCache.get(game);
  if (hit && hit.detail === detail && hit.focus === focusPuuid) return hit.res;
  const res = computeGameInsightsUncached(game, detail, focusPuuid);
  insightsCache.set(game, { detail, focus: focusPuuid, res });
  return res;
}

function computeGameInsightsUncached(game: MatchGame, detail: MatchDetail | null, focusPuuid?: string): GameInsights {
  const p = game.participants[0];
  if (!p) return { killParticipation: null, badges: [] };
  const s = p.stats;
  const mins = Math.max(1, game.gameDuration / 60);
  const badges: PlayerTag[] = [];

  const { kp, isTopDmg } = resolveDetailMetrics(game, detail, focusPuuid);

  if ((s.pentaKills ?? 0) > 0) badges.push({ id: "penta", labelKey: tk("Pentakill"), tone: "good" });
  else if ((s.quadraKills ?? 0) > 0) badges.push({ id: "quadra", labelKey: tk("Quadrakill"), tone: "good" });
  else if ((s.tripleKills ?? 0) > 0) badges.push({ id: "triple", labelKey: tk("Triplekill"), tone: "good" });

  if (isTopDmg) badges.push({ id: "top-dmg", labelKey: tk("Top Damage"), tone: "good" });
  else if ((s.totalDamageDealtToChampions ?? 0) / mins >= 1100) badges.push({ id: "high-dmg", labelKey: tk("High Damage"), tone: "good" });

  if (s.deaths === 0 && s.kills + s.assists >= 5) badges.push({ id: "unstoppable", labelKey: tk("Unkillable"), tone: "good" });
  if (s.firstBloodKill) badges.push({ id: "fb", labelKey: tk("First Blood"), tone: "good" });

  if (isRift(game)) {
    const cspm = ((s.totalMinionsKilled ?? 0) + (s.neutralMinionsKilled ?? 0)) / mins;
    if (cspm >= 7.5) badges.push({ id: "good-cs", labelKey: tk("Good CSer"), tone: "good" });
    if ((s.damageDealtToTurrets ?? 0) >= 4500 || (s.turretTakedowns ?? 0) >= 3) {
      badges.push({ id: "turret", labelKey: tk("Turret Destroyer"), tone: "good" });
    }
    if ((s.visionScore ?? 0) / mins >= 1.3) badges.push({ id: "vision", labelKey: tk("Good Vision"), tone: "good" });
  }

  if (kp !== null && kp >= 65) badges.push({ id: "high-kp", labelKey: tk("High Kill Participation"), tone: "info" });
  if (s.deaths >= 10 && s.kills < s.deaths) badges.push({ id: "deaths", labelKey: tk("High Deaths"), tone: "bad" });

  return { killParticipation: kp, badges: badges.slice(0, 5) };
}
