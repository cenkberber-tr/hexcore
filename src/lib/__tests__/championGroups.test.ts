import { describe, expect, it } from "vitest";
import { gradeBoxes, groupChampions, parsePositions, sortChampions, type ChampionCard, type ChampionLabels } from "../championGroups";
import { moveTo } from "../order";
import { carouselBox, carouselSlots } from "../skinCarousel";

const card = (id: number, o: Partial<ChampionCard> = {}): ChampionCard => ({
  id, name: `C${id}`, owned: true, free: false, rental: null, loyalty: false, gamePass: false, bought: 0, roles: [], positions: [], art: null, level: 0, points: 0,
  levelPoints: 0, levelGoal: 0, marks: 0, marksNeeded: 0, lastPlayed: 0, milestone: 0, grades: [], bestGrade: "", milestones: 0, stonesOwned: 0, eternals: [], ...o,
});
const labels: ChampionLabels = {
  position: { top: "Top", jungle: "Jungle", middle: "Mid", bottom: "Bot", support: "Sup" },
  role: { assassin: "A", fighter: "F", mage: "M", marksman: "K", support: "S", tank: "T" },
  ownership: { free: "Free", rented: "Rented", owned: "Owned", unowned: "Unowned" },
  favorites: { starred: "Favorites", others: "Others" },
};
const ids = (l: ChampionCard[]) => l.map((c) => c.id);

describe("champion groups", () => {
  it("fills the hardest grade a game is good enough for", () => {
    const boxes = gradeBoxes(["S", "A-"], { "A-": 2, "S-": 1 });
    expect(boxes).toEqual([{ grade: "S-", done: true }, { grade: "A-", done: true }, { grade: "A-", done: false }]);
    expect(gradeBoxes(["B"], { "A-": 1 })[0]!.done).toBe(false);
  });

  it("sorts by season, last game and Eternals", () => {
    const list = [card(1, { milestone: 1, lastPlayed: 5 }), card(2, { milestone: 3, lastPlayed: 1 }), card(3, { milestones: 9, lastPlayed: 9 })];
    expect(ids(sortChampions(list, "seasonalChampionMastery", "en"))).toEqual([2, 1, 3]);
    expect(ids(sortChampions(list, "recentlyPlayed", "en"))).toEqual([3, 1, 2]);
    expect(ids(sortChampions(list, "milestonesPassed", "en"))[0]).toBe(3);
  });

  it("puts a champion under each of its positions, and leaves empty groups out", () => {
    const g = groupChampions([card(1, { positions: ["top", "support"] }), card(2, { owned: false, positions: ["top"] })], "position", "firstLetterAscending", { locale: "en" }, labels);
    expect(g.map((x) => [x.title, ids(x.items)])).toEqual([["Top", [1]], ["Sup", [1]]]);
  });

  it("puts favorites first, also those you don't have", () => {
    const g = groupChampions([card(1), card(2, { owned: false }), card(3, { owned: false })], "favorites", "firstLetterAscending", { locale: "en", starred: new Set([2]) }, labels);
    expect(g.map((x) => [x.title, x.items.map((c) => c.id)])).toEqual([["Favorites", [2]], ["Others", [1]]]);
  });
  it("ownership shows what you don't have", () => {
    const g = groupChampions([card(1), card(2, { owned: false, free: true })], "ownership", "firstLetterAscending", { locale: "en" }, labels);
    expect(g.map((x) => [x.title, ids(x.items)])).toEqual([["Free", [2]], ["Owned", [1]], ["Unowned", [2]]]);
  });

  it("reads the client's position table", () => {
    const m = parsePositions(`x=JSON.parse('{"TOP":{"2":0.01},"SUPPORT":{"2":0.2,"5":0.1}}');`);
    expect(m.get(2)).toEqual(["top", "support"]);
    expect(parsePositions("nothing here").size).toBe(0);
  });
});

describe("moving and the carousel", () => {
  it("moves one thing to another's place", () => {
    expect(moveTo([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
    expect(moveTo([1, 2, 3, 4], 3, 1)).toEqual([1, 4, 2, 3]);
    expect(moveTo([1, 2], -1, 1)).toEqual([1, 2]);
  });

  it("turns past the ends when there are many skins", () => {
    const s = carouselSlots(8, 8);
    expect(s.map((x) => x.index)).toEqual([5, 6, 7, 0, 1, 2, 3]);
    expect(s.find((x) => x.big)).toMatchObject({ index: 0, key: 8, x: 0 });
  });

  it("keeps a few skins in place, inside the strip", () => {
    const n = 4;
    const s = carouselSlots(n, 1);
    const half = carouselBox(n) / 2;
    expect(s[0]!.x - 97 / 2).toBe(-half);
    expect(s[3]!.x + 97 / 2).toBe(half);
  });
});
