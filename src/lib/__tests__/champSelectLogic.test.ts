import { describe, expect, it } from "vitest";
import { actionsToHandle, banConflict, chooseBan, chooseIntent, choosePick, modeHasRunes, myLockedPick, myOpenPick, shouldDodge } from "../champSelectLogic";
import type { ChampSelectAction, ChampSelectSession } from "../types";

// Ids: Annie 1, Olaf 2, Galio 3, Twisted Fate 4, Xin Zhao 5. Local player is cell 0.
const ME = 0;

function action(p: Partial<ChampSelectAction> & { id: number }): ChampSelectAction {
  return { actorCellId: ME, championId: 0, type: "pick", completed: false, isInProgress: false, ...p };
}

function session(p: { actions?: ChampSelectAction[]; team?: { cellId: number; championId?: number; championPickIntent?: number }[]; phase?: string } = {}): ChampSelectSession {
  return {
    localPlayerCellId: ME,
    myTeam: (p.team ?? [{ cellId: ME }]).map((x) => ({ championId: 0, ...x })),
    theirTeam: [],
    actions: [p.actions ?? []],
    timer: { phase: p.phase ?? "BAN_PICK" },
  };
}

describe("auto-ban choice", () => {
  it("bans the first champion on the list", () => {
    expect(chooseBan(session(), [1, 2], [1, 2, 3])).toBe(1);
  });
  it("skips banned or picked champions", () => {
    const s = session({ actions: [action({ id: 1, actorCellId: 6, type: "ban", completed: true, championId: 1 })] });
    expect(chooseBan(s, [1, 2], [])).toBe(2);
  });
  it("never bans a teammate's pick or intent", () => {
    const s = session({ team: [{ cellId: ME }, { cellId: 1, championPickIntent: 1 }, { cellId: 2, championId: 2 }] });
    expect(chooseBan(s, [1, 2, 3], [])).toBe(3);
  });
  it("never bans your own intent", () => {
    const s = session({ team: [{ cellId: ME, championPickIntent: 1 }] });
    expect(chooseBan(s, [1, 2], [])).toBe(2);
  });
  it("respects the client's bannable list", () => {
    expect(chooseBan(session(), [1, 2], [2, 3])).toBe(2);
  });
  it("ignores a bannable list without real ids ([-1] in Tournament Draft)", () => {
    expect(chooseBan(session(), [1], [-1])).toBe(1);
  });
  it("maps Classic variants to the champion", () => {
    expect(chooseBan(session(), [60001], [1])).toBe(1);
  });
  it("gives up when nothing on the list can be banned", () => {
    expect(chooseBan(session(), [1], [2])).toBeUndefined();
  });
});

describe("auto-pick choice", () => {
  it("picks the first pickable champion", () => {
    expect(choosePick(session(), [1, 2], [2])).toBe(2);
  });
  it("skips taken and teammates' champions", () => {
    const s = session({
      actions: [action({ id: 1, actorCellId: 7, type: "ban", completed: true, championId: 1 })],
      team: [{ cellId: ME }, { cellId: 1, championPickIntent: 2 }],
    });
    expect(choosePick(s, [1, 2, 3], [1, 2, 3])).toBe(3);
  });
  it("needs the champion to be pickable (an empty list means none)", () => {
    expect(choosePick(session(), [1], [])).toBeUndefined();
    // "Any champion", as the client says it.
    expect(choosePick(session(), [1], [-1])).toBe(1);
  });
});

describe("planning intent", () => {
  it("shows the first champion no teammate wants", () => {
    const s = session({ phase: "PLANNING", team: [{ cellId: ME }, { cellId: 1, championPickIntent: 1 }] });
    expect(chooseIntent(s, [1, 2], [1, 2])).toBe(2);
  });
  it("finds your open and locked pick", () => {
    const open = session({ actions: [action({ id: 3 })] });
    expect(myOpenPick(open)?.id).toBe(3);
    expect(myLockedPick(open)).toBeUndefined();
    const locked = session({ actions: [action({ id: 3, completed: true, championId: 4 })] });
    expect(myOpenPick(locked)).toBeUndefined();
    expect(myLockedPick(locked)?.championId).toBe(4);
  });
});

describe("auto-dodge", () => {
  const banned = (id: number) => action({ id: 9, actorCellId: 8, type: "ban", completed: true, championId: id });
  it("dodges when the first champion of the list is banned", () => {
    expect(shouldDodge(session({ actions: [banned(1)] }), [1, 2])).toBe(true);
  });
  it("doesn't dodge for a later champion on the list", () => {
    expect(shouldDodge(session({ actions: [banned(2)] }), [1, 2])).toBe(false);
  });
  it("doesn't dodge once your pick is locked", () => {
    expect(shouldDodge(session({ actions: [banned(1), action({ id: 4, completed: true, championId: 3 })] }), [1])).toBe(false);
  });
  it("doesn't dodge for a ban that's only hovered", () => {
    expect(shouldDodge(session({ actions: [{ ...banned(1), completed: false }] }), [1])).toBe(false);
  });
  it("doesn't dodge with an empty list", () => {
    expect(shouldDodge(session({ actions: [banned(1)] }), [])).toBe(false);
  });
  it("matches a Classic variant on the list", () => {
    expect(shouldDodge(session({ actions: [banned(1)] }), [60001])).toBe(true);
  });
});

describe("which actions to handle", () => {
  const ban = action({ id: 1, type: "ban", isInProgress: true });
  it("acts only in BAN_PICK", () => {
    expect(actionsToHandle(session({ actions: [ban], phase: "PLANNING" }), () => false)).toEqual([]);
    expect(actionsToHandle(session({ actions: [ban] }), () => false).map((a) => a.id)).toEqual([1]);
  });
  it("skips other players', finished and already handled actions", () => {
    const s = session({
      actions: [ban, action({ id: 2, actorCellId: 3, isInProgress: true }), action({ id: 3, isInProgress: true, completed: true }), action({ id: 4 })],
    });
    expect(actionsToHandle(s, () => false).map((a) => a.id)).toEqual([1]);
    expect(actionsToHandle(s, (a) => a.id === 1)).toEqual([]);
  });
});

describe("modeHasRunes", () => {
  it("returns false for ARAM: Mayhem and Arena", () => {
    expect(modeHasRunes(2400, "KIWI", 12)).toBe(false);
    expect(modeHasRunes(3270, "ARAM", 12)).toBe(false);
    expect(modeHasRunes(undefined, "kiwi", 12)).toBe(false);
    expect(modeHasRunes(1700, "CHERRY", 30)).toBe(false);
    expect(modeHasRunes(undefined, "cherry", undefined)).toBe(false);
    expect(modeHasRunes(undefined, "STRAWBERRY")).toBe(false);
    expect(modeHasRunes(undefined, undefined, 30)).toBe(false);
  });

  it("returns true for Summoner's Rift and standard ARAM", () => {
    expect(modeHasRunes(420, "CLASSIC", 11)).toBe(true);
    expect(modeHasRunes(450, "ARAM", 12)).toBe(true);
    expect(modeHasRunes()).toBe(true);
  });
});

describe("ban conflict", () => {
  const team = [
    { cellId: ME, championPickIntent: 1 },
    { cellId: 1, championPickIntent: 2 },
  ];
  it("tells your own intent from a teammate's", () => {
    expect(banConflict(session({ team }), 1)?.who).toBe("self");
    expect(banConflict(session({ team }), 2)).toMatchObject({ who: "ally", player: { cellId: 1 }, blocked: false });
    expect(banConflict(session({ team }), 3)).toBeNull();
    expect(banConflict(session({ team: [{ cellId: 1 }] }), 0)).toBeNull();
  });
  it("is blocked only for a teammate's, where the server says so", () => {
    const s = { ...session({ team }), disallowBanningTeammateHoveredChampions: true };
    expect(banConflict(s, 2)?.blocked).toBe(true);
    expect(banConflict(s, 1)?.blocked).toBe(false);
  });
});
