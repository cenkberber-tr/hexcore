import { describe, expect, it } from "vitest";
import type { BuildOption, RuneChoice } from "@/lib/champBuild";
import type { DDChampion } from "@/lib/ddragon";
import { buildScenarios, readTeams, tune, type Traits } from "@/lib/runeScenarios";

const ROWS = [[8014, 8017, 8299], [8429, 8444, 8473], [8451, 8453, 8242], [5011, 5013, 5001], [8126, 8139, 8143]];
const sameRow = (a: number, b: number) => ROWS.some((r) => r.includes(a) && r.includes(b));
const none: Traits = { known: 5, tanks: 0, squishy: 0, burst: 0, poke: 0, cc: 0, allyCc: 0 };
const page = (over: Partial<Record<number, number>> = {}): RuneChoice => ({ primaryStyleId: 8000, subStyleId: 8400, perkIds: [8008, 9111, 9104, 8014, 8429, 8451, 5005, 5008, 5011].map((p, i) => over[i] ?? p) });
const played = (value: RuneChoice, play: number, wr: number, pickRate = 0.3): BuildOption<RuneChoice> => ({ value, play, win: play * wr, pickRate });
const champ = (key: number, id: string, tags: string[], info = { attack: 5, defense: 3, magic: 5, difficulty: 5 }) => ({ key: String(key), id, name: id, tags, info }) as unknown as DDChampion;

describe("reading the teams", () => {
  it("counts what a rune can answer", () => {
    const byId = new Map([champ(54, "Malphite", ["Tank"]), champ(111, "Nautilus", ["Tank", "Support"]), champ(238, "Zed", ["Assassin"]), champ(1, "Annie", ["Mage"]), champ(222, "Jinx", ["Marksman"]), champ(412, "Thresh", ["Support", "Tank"])].map((c) => [Number(c.key), c]));
    const t = readTeams([54, 111, 238, 1, 222, 999], [412], byId);
    expect(t).toMatchObject({ known: 5, tanks: 2, cc: 3, allyCc: 1, poke: 0 });
    expect(t.burst).toBeGreaterThanOrEqual(1);
  });
});

describe("changing single runes for the draft", () => {
  it("takes a neighbour of the same row and says why", () => {
    const { page: p, reasons } = tune(page(), { ...none, tanks: 3, burst: 2, cc: 3 }, sameRow);
    expect(p.perkIds).toEqual([8008, 9111, 9104, 8017, 8473, 8242, 5005, 5008, 5013]);
    expect(reasons.map((r) => [r.code, r.n, r.perkId])).toEqual([["tanks", 3, 8008], ["tanks", 3, 8017], ["burst", 2, 8473], ["cc", 3, 8242], ["cc", 3, 5013]]);
    // Still nine runes, each once in its row.
    expect(p.perkIds).toHaveLength(9);
  });
  it("leaves the page alone without a clear reason, or with too few enemies seen", () => {
    expect(tune(page(), { ...none, tanks: 1, burst: 1 }, sameRow)).toEqual({ page: page(), reasons: [] });
    expect(tune(page(), { ...none, known: 1, tanks: 5 }, sameRow).reasons).toEqual([]);
    // Never across rows, whatever the lists say.
    expect(tune(page(), { ...none, tanks: 2 }, () => false).page).toEqual(page());
  });
  it("keeps Coup de Grace for soft teams and Second Wind for poke", () => {
    const soft = tune(page({ 3: 8017 }), { ...none, squishy: 4 }, sameRow);
    expect(soft.page.perkIds[3]).toBe(8014);
    expect(tune(page(), { ...none, poke: 3 }, sameRow).page.perkIds[4]).toBe(8444);
  });
});

describe("the three scenarios", () => {
  const meta = page();
  const vs = page({ 0: 8021 });
  const other = page({ 0: 8005 });
  it("gives meta, counter and both teams, the last one chosen", () => {
    const s = buildScenarios({ general: [played(meta, 5000, 0.52), played(other, 2000, 0.5)], matchup: { opponentId: 7, likely: false, runes: [played(vs, 800, 0.55)] }, traits: { ...none, tanks: 2 }, sameRow });
    expect(s.map((x) => x.kinds)).toEqual([["meta"], ["counter"], ["teams"]]);
    expect(s.map((x) => x.best)).toEqual([false, false, true]);
    // Built on the page against the real opponent; a changed page has no win rate of its own.
    expect(s[2]!.perkIds[0]).toBe(8021);
    expect(s[2]!.winRate).toBeUndefined();
    expect(s[1]).toMatchObject({ opponentId: 7, winRate: 0.55 });
  });
  it("prepares for a likely opponent without choosing that page", () => {
    const s = buildScenarios({ general: [played(meta, 5000, 0.52), played(other, 2000, 0.5)], matchup: { opponentId: 7, likely: true, runes: [played(vs, 800, 0.55)] }, traits: { ...none, known: 0 }, sameRow });
    expect(s.map((x) => [x.kinds.join(), x.best])).toEqual([["meta", true], ["counter", false], ["", false]]);
    expect(s[1]!.likely).toBe(true);
  });
  it("makes one card of two scenarios with the same runes", () => {
    const s = buildScenarios({ general: [played(meta, 5000, 0.52)], matchup: { opponentId: 7, likely: false, runes: [played(meta, 900, 0.53)] }, traits: none, sameRow });
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ kinds: ["meta", "counter"], opponentId: 7, best: true, play: 900, winRate: 0.53 });
  });
  it("prefers a played page that suits the draft when it is about as good", () => {
    const cut = page({ 0: 8010, 3: 8017 });
    const s = buildScenarios({ general: [played(meta, 5000, 0.521), played(cut, 4000, 0.518)], traits: { ...none, tanks: 3 }, sameRow });
    const teams = s.find((x) => x.kinds.includes("teams"))!;
    expect(teams.perkIds.slice(0, 4)).toEqual([8010, 9111, 9104, 8017]);
    expect(teams.winRate).toBeCloseTo(0.518);
  });
  it("fills up with other pages against the opponent, another keystone first", () => {
    const shards = page({ 8: 5013 });
    const s = buildScenarios({ general: [played(meta, 5000, 0.52)], matchup: { opponentId: 7, likely: false, runes: [played(meta, 900, 0.56), played(shards, 500, 0.55), played(page({ 4: 8444 }), 400, 0.54), played(vs, 200, 0.53, 0.06), played(other, 12, 0.9, 0.06)] }, traits: none, sameRow });
    expect(s.map((x) => [x.perkIds[0], x.perkIds[4], x.kinds.join("+")])).toEqual([[8008, 8429, "meta+counter"], [8021, 8429, ""], [8008, 8444, ""]]);
    expect(s[1]).toMatchObject({ opponentId: 7, best: false });
  });
  it("doesn't fill up with pages that lose", () => {
    // Draven's real numbers on 26.24, ready for Vel'Koz.
    const s = buildScenarios({ general: [played(meta, 9690, 0.482)], matchup: { opponentId: 161, likely: true, runes: [played(meta, 100, 0.48), played(vs, 35, 0.4), played(other, 30, 0.267)] }, traits: { ...none, known: 0 }, sameRow });
    expect(s).toHaveLength(1);
  });
  it("takes no advice from a handful of games", () => {
    const s = buildScenarios({ general: [played(meta, 97, 0.515)], matchup: { opponentId: 61, likely: false, runes: [played(vs, 1, 1)] }, traits: { ...none, tanks: 2 }, sameRow });
    expect(s.some((x) => x.kinds.includes("counter"))).toBe(false);
    expect(s.find((x) => x.kinds.includes("teams"))!.perkIds[0]).toBe(8008);
  });
  it("has nothing to say without pages", () => {
    expect(buildScenarios({ general: [], traits: none, sameRow })).toEqual([]);
  });
});
