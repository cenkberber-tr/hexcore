// Which runes for this draft: up to three pages, each for a scenario.
//
//   meta     this patch's best page for the champion and lane
//   counter  the best against the lane opponent; before that one shows, against the matchup that
//            usually goes worst for you, to be ready for it (`likely`)
//   teams    the page that suits both teams, from what is known of them: tanks, burst, crowd control…
//
// The first two are OP.GG's games as they are. For the third the pages people really play are
// weighed by the draft, then single runes of the best one are changed for a neighbour of the same row
// where the draft clearly asks for it. Every change says why. Pure; lib/runes.ts fetches.
import { bestFirst, type BuildOption, type RuneChoice } from "./champBuild";
import { getChampionArchetype, isFrontline, isSquishy } from "./champRecommend";
import type { DDChampion } from "./ddragon";

export type ScenarioKind = "meta" | "counter" | "teams";
export type ReasonCode = "tanks" | "squishy" | "burst" | "poke" | "cc" | "allyCc";
export interface ScenarioReason {
  code: ReasonCode;
  /** How many champions it is about. */
  n: number;
  /** The rune taken for it. */
  perkId: number;
}
export interface Scenario extends RuneChoice {
  kinds: ScenarioKind[];
  play: number;
  /** 0..1; undefined for a page nobody's games stand for as it is. */
  winRate?: number;
  opponentId?: number;
  /** The opponent isn't known yet: the one to be ready for. */
  likely?: boolean;
  reasons: ScenarioReason[];
  /** The one Hexcore would take, and puts on by itself. */
  best: boolean;
}

/** Champions who hold you in place again and again (Data Dragon ids), besides tanks and catchers. */
const CONTROL = new Set([
  "Ahri", "Anivia", "Annie", "Ashe", "Cassiopeia", "Elise", "Fiddlesticks", "Hwei", "JarvanIV", "Lissandra", "Lux", "Mel", "Morgana", "Neeko",
  "Orianna", "Renata", "Seraphine", "Sona", "Swain", "Syndra", "Taliyah", "TwistedFate", "Varus", "Veigar", "Vi", "MonkeyKing", "Xerath", "Zoe", "Zyra", "Nami",
]);
/** Long range that wears you down before a fight. */
const POKE = new Set(["Caitlyn", "Corki", "Ezreal", "Gangplank", "Heimerdinger", "Hwei", "Jayce", "Karma", "Lux", "Mel", "Nidalee", "Seraphine", "Smolder", "Teemo", "Varus", "Velkoz", "Xerath", "Ziggs", "Zoe", "Zyra"]);

export interface Traits {
  known: number;
  tanks: number;
  squishy: number;
  burst: number;
  poke: number;
  cc: number;
  allyCc: number;
}

const controls = (c: DDChampion) => CONTROL.has(c.id) || ["Vanguard", "Warden", "Catcher"].includes(getChampionArchetype(c));
const bursts = (c: DDChampion) => ["Assassin", "Burst Mage"].includes(getChampionArchetype(c));

export function readTeams(enemies: number[], allies: number[], byId: Map<number, DDChampion>): Traits {
  const find = (ids: number[]) => ids.map((id) => byId.get(id)).filter((c): c is DDChampion => !!c);
  const them = find(enemies);
  const count = (list: DDChampion[], test: (c: DDChampion) => boolean) => list.filter(test).length;
  return {
    known: them.length,
    tanks: count(them, isFrontline),
    squishy: count(them, isSquishy),
    burst: count(them, bursts),
    poke: count(them, (c) => POKE.has(c.id)),
    cc: count(them, controls),
    allyCc: count(find(allies), controls),
  };
}

interface Rule {
  code: ReasonCode;
  /** How many, or 0 when it doesn't ask for the rune. */
  when: (t: Traits) => number;
  perk: number;
  /** The neighbours in the same row it is taken instead of. */
  over: number[];
}
const atLeast = (n: number, min: number) => (n >= min ? n : 0);
/** Changes within a row. The first that applies to a rune wins. */
export const RULES: Rule[] = [
  // Cut Down for tanks; Coup de Grace where nobody is one.
  { code: "tanks", when: (t) => atLeast(t.tanks, 2), perk: 8017, over: [8014, 8299] },
  { code: "squishy", when: (t) => (t.tanks === 0 ? atLeast(t.squishy, 3) : 0), perk: 8014, over: [8017] },
  // Bone Plating against burst, Second Wind against poke.
  { code: "burst", when: (t) => atLeast(t.burst, 2), perk: 8473, over: [8429, 8444] },
  { code: "poke", when: (t) => (t.burst < 2 ? atLeast(t.poke, 2) : 0), perk: 8444, over: [8429, 8473] },
  // Unflinching, and tenacity as the last shard, into crowd control.
  { code: "cc", when: (t) => atLeast(t.cc, 3), perk: 8242, over: [8451] },
  { code: "cc", when: (t) => atLeast(t.cc, 3), perk: 5013, over: [5011, 5001] },
  // Cheap Shot with teammates who hold them in place.
  { code: "allyCc", when: (t) => atLeast(t.allyCc, 2), perk: 8126, over: [8139, 8143] },
];
/** Keystones that suit what they are: long fights into tanks, quick kills on soft targets. */
const KEYSTONES: Rule[] = [
  ...[8010, 8005, 8008].map((perk): Rule => ({ code: "tanks", when: (t) => atLeast(t.tanks, 2), perk, over: [] })),
  ...[8112, 8128, 8369].map((perk): Rule => ({ code: "squishy", when: (t) => (t.tanks === 0 ? atLeast(t.squishy, 3) : 0), perk, over: [] })),
];

/** What a rune that suits the draft is worth, in points of win rate. Small: played pages stay ahead of guesses. */
const FITS = 0.008;
/** Fewer enemies than this say too little about a team. */
const ENOUGH = 2;
/** A page against one opponent needs this many games: a rare pairing's "100% of 1 game" is no advice. */
const PROVEN = 30;
/** A page that wins this much less than the best one isn't offered to fill a place. */
const FAR_BEHIND = 0.05;

/** The page with its runes changed for this draft, and why. `sameRow` says whether two runes are neighbours. */
export function tune(page: RuneChoice, t: Traits, sameRow: (a: number, b: number) => boolean): { page: RuneChoice; reasons: ScenarioReason[] } {
  if (t.known < ENOUGH) return { page, reasons: [] };
  const perkIds = [...page.perkIds];
  const reasons: ScenarioReason[] = [];
  const changed = new Set<number>();
  for (const [i, rule] of [...KEYSTONES, ...RULES].entries()) {
    const n = rule.when(t);
    if (!n) continue;
    if (i < KEYSTONES.length) {
      if (perkIds[0] === rule.perk) reasons.push({ code: rule.code, n, perkId: rule.perk });
      continue;
    }
    // Shards are the last three places; the tenacity one is only in the last row.
    const shard = rule.perk < 6000;
    const at = shard ? 8 : perkIds.findIndex((p, k) => k > 0 && k < 6 && (p === rule.perk || rule.over.includes(p)));
    const now = perkIds[at];
    if (at < 0 || now === undefined || changed.has(at)) continue;
    if (now !== rule.perk) {
      if (!rule.over.includes(now) || !sameRow(now, rule.perk)) continue;
      perkIds[at] = rule.perk;
    }
    changed.add(at);
    reasons.push({ code: rule.code, n, perkId: rule.perk });
  }
  return { page: { ...page, perkIds }, reasons };
}

/** How well a page suits the draft as it is, in runes. */
const suits = (page: RuneChoice, t: Traits) => (t.known < ENOUGH ? 0 : [...KEYSTONES, ...RULES].filter((r) => r.when(t) && page.perkIds.includes(r.perk)).length);

const rate = (o: BuildOption<unknown>) => (o.play > 0 ? o.win / o.play : undefined);
const sameRunes = (a: RuneChoice, b: RuneChoice) => a.perkIds.join() === b.perkIds.join();

export function buildScenarios(params: {
  /** The champion's pages in general. */
  general: BuildOption<RuneChoice>[];
  /** Its pages against the lane opponent, or the one to be ready for. */
  matchup?: { opponentId: number; likely: boolean; runes: BuildOption<RuneChoice>[] };
  traits: Traits;
  sameRow: (a: number, b: number) => boolean;
}): Scenario[] {
  const { traits, sameRow } = params;
  const general = bestFirst(params.general);
  const against = bestFirst((params.matchup?.runes ?? []).filter((o) => o.play >= PROVEN));
  const out: Scenario[] = [];
  /** Two scenarios with the same runes are one card with both names. */
  const add = (s: Omit<Scenario, "best">) => {
    const same = out.find((x) => sameRunes(x, s));
    if (!same) return void out.push({ ...s, best: false });
    same.kinds.push(...s.kinds.filter((k) => !same.kinds.includes(k)));
    same.reasons.push(...s.reasons);
    if (s.opponentId) Object.assign(same, { opponentId: s.opponentId, likely: s.likely });
    // Against your real opponent its games there count, like those of the cards beside it.
    if (s.opponentId && !s.likely) Object.assign(same, { play: s.play, winRate: s.winRate });
  };
  const from = (o: BuildOption<RuneChoice>) => ({ ...o.value, play: o.play, winRate: rate(o) });

  if (general[0]) add({ ...from(general[0]), kinds: ["meta"], reasons: [] });
  if (against[0]) add({ ...from(against[0]), kinds: ["counter"], reasons: [], opponentId: params.matchup!.opponentId, likely: params.matchup!.likely });

  // For the teams: against the opponent you really have where that is known, else in general.
  const pool = params.matchup && !params.matchup.likely && against.length ? against : general;
  if (traits.known >= ENOUGH && pool.length) {
    const weigh = (o: BuildOption<RuneChoice>) => {
      const avg = pool.reduce((s, x) => s + x.win, 0) / Math.max(1, pool.reduce((s, x) => s + x.play, 0));
      return (o.win + avg * 150) / (o.play + 150) + suits(o.value, traits) * FITS;
    };
    const base = [...pool].sort((a, b) => weigh(b) - weigh(a))[0]!;
    const { page, reasons } = tune(base.value, traits, sameRow);
    // A changed page isn't the one its games were played with: no win rate for it.
    if (reasons.length) add({ ...page, play: base.play, winRate: sameRunes(page, base.value) ? rate(base) : undefined, kinds: ["teams"], reasons });
  }
  // Fewer than three: other pages people play, in general or against that opponent (OP.GG gives more
  // of those), ones with another keystone first. A page that differs only in its shards isn't another one.
  const rest = [
    ...general.slice(1).map((o) => ({ o, vs: {} })),
    ...bestFirst((params.matchup?.runes ?? []).filter((o) => o.play >= PROVEN), 0.02).map((o) => ({ o, vs: { opponentId: params.matchup!.opponentId, likely: params.matchup!.likely } })),
  ];
  const top = Math.max(0, ...out.map((s) => s.winRate ?? 0));
  const alike = (a: RuneChoice, b: RuneChoice) => a.perkIds.slice(0, 6).join() === b.perkIds.slice(0, 6).join();
  for (const newKeystone of [true, false])
    for (const { o, vs } of rest) {
      if (out.length >= 3) break;
      if ((rate(o) ?? 0) < top - FAR_BEHIND || out.some((x) => alike(x, o.value) || (newKeystone && x.perkIds[0] === o.value.perkIds[0]))) continue;
      add({ ...from(o), ...vs, kinds: [], reasons: [] });
    }
  const best = out.find((s) => s.kinds.includes("teams")) ?? out.find((s) => s.kinds.includes("counter") && !s.likely) ?? out[0];
  if (best) best.best = true;
  return out.slice(0, 3);
}
