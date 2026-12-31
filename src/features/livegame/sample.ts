// Made-up players for the game screen's sample in the Debug window: nobody's real numbers.
import type { LiveGame, LivePlayer, LiveRank } from "@/lib/liveGame";
import type { LiveHistory } from "@/lib/liveHistory";

const rank = (tier: string, division: string, lp: number, wins: number, losses: number): LiveRank => ({ queue: "solo", tier, division, lp, wins, losses });
/** Every other one of them plays Flex, too. */
const flexOf = (i: number): LiveRank | null => (i % 2 ? null : { ...rank("GOLD", ["I", "II", "III", "IV", "I"][i / 2]!, 7 + i * 9, 20 + i, 18), queue: "flex" });
const wins = (pattern: string) => [...pattern].map((c) => c === "W");

/** A season of made-up games, so the panel's choices have something to count. */
const LANES = ["top", "jungle", "middle", "bottom", "utility"] as const;
function games(i: number, championId: number, form: string, queues = [420, 420, 450, 400, 2400]): LiveHistory {
  const rows = Array.from({ length: 90 + i * 25 }, (_, n) => ({
    id: n + 1,
    at: Date.now() - n * (0.6 + i * 0.12) * 86_400_000,
    queueId: queues[(n * 7 + i) % 5]!,
    championId: (n * 5 + i) % (i === 2 ? 60 : 4) === 0 ? championId : 1 + (n % 60),
    // The third plays mid now and hardly ever does; the others have their own lane.
    ...([400, 420, 440].includes(queues[(n * 7 + i) % 5]!) ? { lane: LANES[(i + (i === 2 ? 1 : 0) + (n % 3 === 0 ? (i === 2 ? 1 : 3) : 0)) % 5]! } : {}),
    seconds: 1800,
    win: form[n % form.length] === "W",
    kills: 3 + ((n * 3 + i) % 9),
    deaths: 2 + ((n + i) % 7),
    assists: 4 + ((n * 2) % 11),
  }));
  return { rows, since: 0 };
}

function player(i: number, championId: number, gameName: string, more: Partial<LivePlayer> & { form?: string }): LivePlayer {
  const { form, ...rest } = more;
  const results = form ? wins(form) : [];
  return {
    key: `${i < 5 ? 100 : 200}:${i % 5}`,
    teamId: i < 5 ? 100 : 200,
    championId,
    gameName,
    tagLine: gameName ? "HEX" : "",
    lane: LANES[i % 5]!,
    spells: [4, [12, 11, 14, 7, 3][i % 5]!],
    keystone: [8010, 8112, 8112, 8005, 8465][i % 5]!,
    subStyle: 8300,
    level: 60 + i * 47,
    ...(form ? { history: games(i, championId, form) } : {}),
    ...(results.length ? { recent: { games: results.length, wins: results.filter(Boolean).length, kills: 90 + i * 9, deaths: 80 - i * 3, assists: 110 + i * 11, results, onChampion: 6, championWins: 3 } } : {}),
    ...(rest.rank !== undefined ? { ranks: { solo: rest.rank, flex: flexOf(i) } } : {}),
    ...rest,
  };
}
const record = (games: number, won: number, kills = games * 6, deaths = games * 5, assists = games * 7) => ({ games, wins: won, kills, deaths, assists });

/** Arena 3x6: eighteen players in one list, the client's two sides cut through it as it likes. */
export function sampleArena(): LiveGame {
  const names = ["Lumina", "Kuzey", "Vesper", "Soren", "Bora", "", "Mirei", "Rivenge", "Nox", "Atlas", "Deniz", "Poyraz", "Lodos", "Çınar", "Yakamoz", "Uzun Bir Oyuncu Adı", "Rüzgar", "Pelin"];
  const champions = [103, 64, 412, 266, 222, 234, 99, 145, 111, 122, 157, 238, 86, 54, 555, 201, 777, 233];
  const tiers = ["GOLD", "PLATINUM", "EMERALD", "DIAMOND"];
  const party = [1, 1, 1, 0, 0, 0, 2, 2, 0, 0, 3, 3, 3];
  return {
    id: "sample-arena",
    queueId: 1750,
    gameMode: "CHERRY",
    rift: false,
    startedAt: null,
    bans: { 100: [157, 238, 555], 200: [64, 53] },
    players: names.map((_, n) => {
      const i = (n * 7) % 18;
      const base = player(i % 10, champions[i]!, names[i]!, names[i] ? { rank: i % 5 === 4 ? null : rank(tiers[i % 4]!, ["I", "II", "III", "IV"][i % 4]!, (i * 13) % 100, 40 + i * 6, 44 + i * 5), champion: record(4 + i * 3, 2 + i * 2), season: record(60 + i * 9, 30 + i * 5), mastery: { level: 4 + i, points: 9_000 + i * 21_000 }, form: ["WLWWLWLLWW", "LLLWLWWLWL", "WWWWLWLWWL"][i % 3]! } : {});
      return { ...base, ...(base.history ? { history: games(i % 10, champions[i]!, ["WLWWLWLLWW", "LLLWLWWLWL", "WWWWLWLWWL"][i % 3]!, [1750, 1700, 420, 1750, 2400]) } : {}), key: `${n < 9 ? 100 : 200}:${n}`, teamId: n < 9 ? 100 : 200, lane: null, ...(party[i] ? { party: party[i]! } : {}), ...(i === 0 ? { me: true } : {}) };
    }),
  };
}

export const sampleLiveGame = (): LiveGame => ({
  id: "sample",
  queueId: 420,
  gameMode: "CLASSIC",
  rift: true,
  startedAt: null,
  bans: { 100: [157, 238, 555, 875, 350], 200: [64, 53, 119, 200, 141] },
  players: [
    player(0, 266, "Kuzey", { rank: rank("EMERALD", "II", 48, 96, 81), champion: record(112, 66), season: record(177, 96), mastery: { level: 31, points: 402_118 }, party: 1, form: "WWWLWLWWLWWLWLLWWLWL" }),
    player(1, 64, "Lumina", { me: true, rank: rank("PLATINUM", "I", 75, 120, 118), champion: record(38, 21), season: record(240, 122), mastery: { level: 14, points: 151_900 }, party: 1, form: "LWLWWLLWWLWLWWLLWLWW" }),
    player(2, 103, "Uzun Bir Oyuncu Adı", { rank: rank("PLATINUM", "III", 12, 44, 51), champion: record(2, 0), season: record(95, 44), mastery: { level: 3, points: 4_310 }, form: "LLLLWWLWLLWLWWLWLLWL" }),
    player(3, 222, "Vesper", { rank: rank("EMERALD", "IV", 0, 210, 206), champion: record(64, 33), season: record(416, 210), mastery: { level: 22, points: 288_002 }, form: "WLWLWWLWLLWLWWLWLWLW" }),
    player(4, 412, "Soren", { rank: null, champion: record(0, 0), season: record(18, 9), mastery: { level: 9, points: 88_400 }, form: "WLLWWLWL" }),
    player(5, 122, "Bora", { rank: rank("DIAMOND", "IV", 21, 152, 130), champion: record(140, 83), season: record(282, 152), mastery: { level: 40, points: 611_000 }, form: "WWWWWLWWLWWLWLWWLWLW" }),
    player(6, 234, "", { spells: [4, 11], level: undefined }),
    player(7, 99, "Mirei", { rank: rank("EMERALD", "I", 90, 77, 60), champion: record(31, 20), season: record(137, 77), mastery: { level: 18, points: 205_555 }, party: 2, form: "WLWWLWWLLWWLWWLWLWWL" }),
    player(8, 145, "Rivenge", { rank: rank("EMERALD", "III", 33, 88, 90), champion: record(22, 9), season: record(178, 88), mastery: { level: 11, points: 120_020 }, party: 2, form: "LLWLWLLWWLWLLWWLWLLW" }),
    player(9, 111, "Nox", { rank: rank("PLATINUM", "II", 61, 60, 58), season: record(118, 60), champion: record(17, 9), mastery: { level: 8, points: 70_000 }, form: "LWLWLWWLWLLWLWWLLWLW" }),
  ],
});
