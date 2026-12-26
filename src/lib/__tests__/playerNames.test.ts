import { describe, expect, it } from "vitest";
import { isNameHidden, keepPlaces, teammateName } from "@/lib/playerNames";
import { t } from "@/i18n";
import type { ChampSelectPlayer } from "@/lib/types";

const player = (cellId: number, more: Partial<ChampSelectPlayer>) => ({ cellId, championId: 0, ...more }) as ChampSelectPlayer;
// ARAM: Mayhem as the client sends it: your party UNHIDDEN, the others HIDDEN and without a name.
const friend = player(5, { puuid: "f", summonerId: 1, gameName: "Yonkou", nameVisibilityType: "UNHIDDEN" });
const stranger = player(6, { puuid: "", summonerId: 0, gameName: "", obfuscatedPuuid: "x", obfuscatedSummonerId: 9, nameVisibilityType: "HIDDEN" });
const placed = (...team: ChampSelectPlayer[]) => {
  const places = new Map<string, number>();
  keepPlaces(places, team);
  return places;
};

describe("teammates' names", () => {
  it("gives a hidden player the client's stand-in, never nothing", () => {
    expect(teammateName(stranger, placed(friend, stranger))).toEqual({ name: "", shown: t("Krug") });
  });
  it("adds the stand-in to your party's names", () => {
    expect(teammateName(friend, placed(friend, stranger))).toEqual({ name: "Yonkou", shown: `Yonkou (${t("Gromp")})` });
  });
  it("keeps a hidden name hidden, even with an id that could be looked up", () => {
    const known = player(6, { puuid: "p", summonerId: 7, gameName: "", nameVisibilityType: "HIDDEN" });
    expect(isNameHidden(known)).toBe(true);
    expect(teammateName(known, placed(friend, known), "Secret").shown).toBe(t("Krug"));
  });
  it("shows a plain name where nothing is hidden, looked up when it was left out", () => {
    expect(teammateName(player(0, { gameName: "Ahri", nameVisibilityType: "VISIBLE" }), new Map()).shown).toBe("Ahri");
    expect(teammateName(player(0, { summonerId: 3, gameName: "", nameVisibilityType: "VISIBLE" }), new Map(), "Ahri").shown).toBe("Ahri");
  });
  it("keeps the stand-in when places are swapped", () => {
    const places = placed(friend, stranger);
    keepPlaces(places, [{ ...stranger, cellId: 5 }, { ...friend, cellId: 6 }]);
    expect(teammateName({ ...stranger, cellId: 5 }, places).shown).toBe(t("Krug"));
  });
});
