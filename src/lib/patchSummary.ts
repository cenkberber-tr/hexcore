// "What did this patch do to me": which way a change in the patch notes goes (read from its
// numbers), and what you play, from your matches and mastery.
import type { ChangeBlock, ChangeLine } from "./patchNotes";
import type { MatchDetail, MatchGame, MatchParticipantStats } from "./types";
import type { Lang } from "@/i18n";

/** buff / nerf: every number moved that way. mixed: both ways. changed: the numbers don't say. */
export type Verdict = "buff" | "nerf" | "mixed" | "changed";

/** The numbers of a value, scales kept together: "8 / 16 / 24 (+%25 SG)" → [[8, 16, 24], [25]]. */
export function numberGroups(text: string, lang: Lang): number[][] {
  // Turkish writes 1.150,5; English 1,150.5.
  const plain = lang === "tr" ? text.replace(/\.(?=\d{3}(?!\d))/g, "").replace(/(\d),(?=\d)/g, "$1.") : text.replace(/,(?=\d{3}(?!\d))/g, "");
  return (plain.match(/\d+(?:\.\d+)?%?(?:\s*[/–-]\s*%?\d+(?:\.\d+)?%?)*/g) ?? []).map((g) => (g.match(/\d+(?:\.\d+)?/g) ?? []).map(Number));
}

/** Values that are better when lower: cooldowns and costs (not what reduces or gives them back). */
function lowerIsBetter(label: string, lang: Lang): boolean {
  const l = label.toLocaleLowerCase(lang);
  if (/azal|iade|reduc|refund|yenilen/.test(l)) return false;
  return /bekleme süresi|bedel|maliyet|ücret|fiyat|cooldown|\bcost\b|\bprice\b|cast time/.test(l);
}

/** Whether a line's numbers went up, down, or both, as [better, worse] for the player. */
function lineDirection(line: ChangeLine, lang: Lang): [boolean, boolean] {
  if (line.from === null || line.to === null) return [false, false];
  const a = numberGroups(line.from, lang);
  const b = numberGroups(line.to, lang);
  let up = false;
  let down = false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (!x || !y) {
      // A ratio was added, or one was taken away.
      if (a.length && b.length) {
        if (y) up = true;
        else down = true;
      }
      continue;
    }
    // One value against a scale is that value at every rank.
    const n = Math.max(x.length, y.length);
    if (x.length !== y.length && x.length !== 1 && y.length !== 1) continue;
    for (let k = 0; k < n; k++) {
      const d = (y.length === 1 ? y[0]! : y[k]!) - (x.length === 1 ? x[0]! : x[k]!);
      if (d > 0) up = true;
      if (d < 0) down = true;
    }
  }
  return lowerIsBetter(line.label, lang) ? [down, up] : [up, down];
}

export function verdictOf(block: Pick<ChangeBlock, "details">, lang: Lang): Verdict {
  let better = false;
  let worse = false;
  for (const d of block.details)
    for (const l of d.lines) {
      const [up, down] = lineDirection(l, lang);
      better ||= up;
      worse ||= down;
    }
  return better && worse ? "mixed" : better ? "buff" : worse ? "nerf" : "changed";
}

export interface Played {
  games: number;
  wins: number;
}
export interface MyPlay {
  champions: Map<number, Played>;
  /** In how many of those games you ended with the item. */
  items: Map<number, number>;
}

const REMAKE_SECONDS = 300;
const itemsOf = (s: MatchParticipantStats) => new Set([s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6].filter((id): id is number => !!id));

/** Your champions and items over the season's saved matches and the client's recent ones. */
export function myPlay(puuid: string, details: MatchDetail[], recent: MatchGame[]): MyPlay {
  const out: MyPlay = { champions: new Map(), items: new Map() };
  const seen = new Set<number>();
  const add = (gameId: number, seconds: number, me: { championId: number; stats: MatchParticipantStats } | undefined) => {
    if (!me || seen.has(gameId) || seconds < REMAKE_SECONDS) return;
    seen.add(gameId);
    const c = out.champions.get(me.championId) ?? { games: 0, wins: 0 };
    out.champions.set(me.championId, { games: c.games + 1, wins: c.wins + (me.stats.win ? 1 : 0) });
    for (const id of itemsOf(me.stats)) out.items.set(id, (out.items.get(id) ?? 0) + 1);
  };
  for (const d of details) {
    const pid = d.participantIdentities.find((x) => x.player.puuid === puuid)?.participantId;
    add(d.gameId, d.gameDuration, pid === undefined ? undefined : d.participants.find((x) => x.participantId === pid));
  }
  for (const g of recent) add(g.gameId, g.gameDuration, g.participants[0]);
  return out;
}

/** The champions that are "yours": most played first, then by mastery, favourites always in. */
export function topChampions(play: MyPlay, mastery: { championId: number; championPoints: number }[], favorites: number[], max = 15): number[] {
  const played = [...play.champions].sort((a, b) => b[1].games - a[1].games).map(([id]) => id);
  const mastered = [...mastery].sort((a, b) => b.championPoints - a.championPoints).map((m) => m.championId);
  const top = [...new Set([...played, ...mastered])].slice(0, max);
  return [...new Set([...top, ...favorites])];
}
