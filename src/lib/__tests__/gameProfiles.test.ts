import { describe, expect, it } from "vitest";
import { changesTo, isEmpty, modeOf, partsOf, profileFor, takeValues, valuesBefore, valuesToPutBack, type GameProfile, type GameValues } from "@/lib/gameProfiles";

const now: GameValues = {
  keys: { GameEvents: { evtCastSpell1: "[q]", evtCameraSnap: "[Space]" }, Quickbinds: { evtCastSpell1smart: true } },
  game: { General: { GameMouseSpeed: 10, WindowMode: 0, EnableAudio: true }, HUD: { MinimapScale: 0.99 }, Volume: { MasterVolume: 0.5 } },
};
const profile = (p: Partial<GameProfile>): GameProfile => ({ id: "a", name: "A", at: 0, champions: [], modes: [], keys: {}, game: {}, ...p });

describe("setting profiles", () => {
  it("take only the chosen parts, and nothing of the computer's screen", () => {
    expect(takeValues(now, ["keys"])).toEqual({ keys: now.keys, game: {} });
    expect(takeValues(now, ["sound"])).toEqual({ keys: {}, game: { General: { EnableAudio: true }, Volume: { MasterVolume: 0.5 } } });
    expect(takeValues(now, ["game"]).game).toEqual({ General: { GameMouseSpeed: 10 }, HUD: { MinimapScale: 0.99 } });
    expect(partsOf(takeValues(now, ["keys", "game"]))).toEqual(["keys", "game"]);
  });
  it("write only what differs, small roundings aside", () => {
    expect(isEmpty(changesTo({ keys: now.keys, game: { HUD: { MinimapScale: 0.9900000095 } } }, now))).toBe(true);
    expect(changesTo({ keys: { GameEvents: { evtCastSpell1: "[a]", evtCameraSnap: "[Space]" } }, game: {} }, now)).toEqual({ keys: { GameEvents: { evtCastSpell1: "[a]" } }, game: {} });
  });
  it("put the old values back, but not over what was changed during the game", () => {
    const applied = { keys: { GameEvents: { evtCastSpell1: "[a]" } }, game: { Volume: { MasterVolume: 0.2 }, General: { GameMouseSpeed: 5 } } };
    const before = valuesBefore(applied, now);
    expect(before).toEqual({ keys: { GameEvents: { evtCastSpell1: "[q]" } }, game: { Volume: { MasterVolume: 0.5 }, General: { GameMouseSpeed: 10 } } });
    const after: GameValues = { keys: { GameEvents: { evtCastSpell1: "[a]" } }, game: { Volume: { MasterVolume: 0.8 }, General: { GameMouseSpeed: 5.0001 } } };
    expect(valuesToPutBack(before, applied, after)).toEqual({ keys: { GameEvents: { evtCastSpell1: "[q]" } }, game: { General: { GameMouseSpeed: 10 } } });
    expect(isEmpty(valuesToPutBack(before, applied, now))).toBe(true);
  });
  it("leave a value alone that the account had none for", () => {
    expect(valuesBefore({ keys: { New: { key: "[x]" } }, game: {} }, now)).toEqual({ keys: {}, game: {} });
  });
  it("go to a champion in its mode before the champion, and to that before the mode", () => {
    const aram = profile({ id: "aram", modes: ["aram"] });
    const jinx = profile({ id: "jinx", champions: [222] });
    const both = profile({ id: "both", champions: [222], modes: ["aram"] });
    const byHand = profile({ id: "hand" });
    const all = [byHand, aram, jinx, both];
    expect(profileFor(all, 222, "aram")?.id).toBe("both");
    expect(profileFor(all, 222, "rift")?.id).toBe("jinx");
    expect(profileFor(all, 1, "aram")?.id).toBe("aram");
    expect(profileFor(all, 1, "rift")).toBeNull();
    expect(profileFor([byHand], 1, null)).toBeNull();
  });
  it("know the modes", () => {
    expect(["CLASSIC", "PRACTICETOOL", "ARAM", "KIWI", "CHERRY", "TFT", undefined].map(modeOf)).toEqual(["rift", "rift", "aram", "aram", "arena", null, null]);
  });
});
