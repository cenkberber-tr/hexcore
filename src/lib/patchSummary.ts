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
/** The kinds of game a patch is told apart by; Riot's notes have a section of its own for some. */
export type PlayMode = "rift" | "aram" | "mayhem" | "arena" | "other";
export const PLAY_MODES: PlayMode[] = ["rift", "aram", "mayhem", "arena", "other"];
/** Which of them a game is; null where nothing here counts (practice, tutorials, LoL Classic with its own items, TFT). */
export function playMode(gameMode: string, queueId: number): PlayMode | null {
  const m = gameMode.toUpperCase();
  if (/PRACTICE|TUTORIAL|JADE|TFT/.test(m)) return null;
  if (m === "KIWI" || queueId === 2400 || queueId === 3270) return "mayhem";
  if (m === "ARAM") return "aram";
  if (m === "CHERRY") return "arena";
  return m === "CLASSIC" || m === "SWIFTPLAY" ? "rift" : "other";
}
/** The notes' section about one mode only, by its anchor ("patch-aram:-mayhem"). */
export const MODE_SECTION: Partial<Record<PlayMode, string>> = { aram: "patch-aram", mayhem: "patch-aram:-mayhem", arena: "patch-arena" };

/** One game of yours, as far as this page needs it. */
export interface PlayedGame {
  mode: PlayMode;
  championId: number;
  at: number;
  win: boolean;
  items: Set<number>;
}
export interface MyPlay {
  /** Newest first. */
  list: PlayedGame[];
  champions: Map<number, Played>;
  /** In how many of those games you ended with the item. */
  items: Map<number, number>;
}

const REMAKE_SECONDS = 300;
const itemsOf = (s: MatchParticipantStats) => new Set([s.item0, s.item1, s.item2, s.item3, s.item4, s.item5, s.item6].filter((id): id is number => !!id));

/** Champions and items counted over some games. */
export function countPlay(list: PlayedGame[]): MyPlay {
  const out: MyPlay = { list, champions: new Map(), items: new Map() };
  for (const g of list) {
    const c = out.champions.get(g.championId) ?? { games: 0, wins: 0 };
    out.champions.set(g.championId, { games: c.games + 1, wins: c.wins + (g.win ? 1 : 0) });
    for (const id of g.items) out.items.set(id, (out.items.get(id) ?? 0) + 1);
  }
  return out;
}

/** A mode played less than this has no tab of its own: it is among the others. */
const TAB_GAMES = 5;
/** The modes with a tab, most played first, the others at the end. */
export function modeTabs(list: PlayedGame[]): { id: PlayMode; games: number }[] {
  const own = PLAY_MODES.filter((m) => m !== "other")
    .map((id) => ({ id, games: list.filter((g) => g.mode === id).length }))
    .filter((m) => m.games >= TAB_GAMES)
    .sort((a, b) => b.games - a.games);
  const rest = list.length - own.reduce((n, m) => n + m.games, 0);
  return rest ? [...own, { id: "other", games: rest }] : own;
}
/** The games of one tab. */
export const inTab = (list: PlayedGame[], tab: PlayMode, tabs: { id: PlayMode }[]) => list.filter((g) => (tab === "other" ? g.mode === "other" || !tabs.some((x) => x.id === g.mode) : g.mode === tab));

/** An item you really build: in three games, or in one of ten when you played few. */
export const buildsOften = (games: number, of: number) => games >= 3 || games * 10 >= of;

/** Your champions and items over the season's saved matches and the client's recent ones. */
export function myPlay(puuid: string, details: MatchDetail[], recent: MatchGame[]): MyPlay {
  const list: PlayedGame[] = [];
  const seen = new Set<number>();
  const add = ({ gameId, gameDuration: seconds, gameMode, gameType, queueId, gameCreation }: Pick<MatchDetail, "gameId" | "gameDuration" | "gameMode" | "gameType" | "queueId" | "gameCreation">, me: { championId: number; stats: MatchParticipantStats } | undefined) => {
    if (!me || seen.has(gameId) || seconds < REMAKE_SECONDS) return;
    seen.add(gameId);
    const mode = gameType === "CUSTOM_GAME" ? null : playMode(gameMode ?? "", queueId);
    if (mode) list.push({ mode, championId: me.championId, at: gameCreation, win: me.stats.win, items: itemsOf(me.stats) });
  };
  for (const d of details) {
    const pid = d.participantIdentities.find((x) => x.player.puuid === puuid)?.participantId;
    add(d, pid === undefined ? undefined : d.participants.find((x) => x.participantId === pid));
  }
  for (const g of recent) add(g, g.participants[0]);
  return countPlay(list.sort((a, b) => b.at - a.at));
}

/** The champions that are "yours": most played first, then by mastery, favourites always in. */
export function topChampions(play: MyPlay, mastery: { championId: number; championPoints: number }[], favorites: number[], max = 15): number[] {
  const played = [...play.champions].sort((a, b) => b[1].games - a[1].games).map(([id]) => id);
  const mastered = [...mastery].sort((a, b) => b.championPoints - a.championPoints).map((m) => m.championId);
  const top = [...new Set([...played, ...mastered])].slice(0, max);
  return [...new Set([...top, ...favorites])];
}
