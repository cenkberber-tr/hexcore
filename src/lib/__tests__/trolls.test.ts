import { describe, expect, it } from "vitest";
import { backwardsLines, benchDance, countdownLines, inviteRain, inWords, isEnough, isFrom, isOld, isPlea, LIMITS, mocked, newsLines, parrot, repeated, sendLines, TrollOver, tuned, TUNING, undecided, whereIs, type DraftHands, type Hands, type Heard } from "@/lib/trolls";
import type { ChampSelectSession, Lobby } from "@/lib/types";

const target = { id: "a@x", puuid: "a", summonerId: 7, name: "A" };

/** A client on a table: time passes only in `wait`. */
function table(more: Partial<Hands> = {}, script: { at: number; body: string }[] = []) {
  const w = { t: 0, on: true, sent: [] as string[], invites: 0, lobbies: 0, members: [1], phase: "None", open: false, queue: 0 };
  let told = 0;
  const hands: Hands = {
    on: () => w.on,
    wait: async (ms) => void (w.t += ms),
    now: () => w.t,
    progress: () => undefined,
    say: async (text) => void w.sent.push(text),
    heard: async () => {
      const got: Heard[] = script.filter((m, i) => i >= told && m.at <= w.t).map((m, i) => ({ id: String(told + i), body: m.body }));
      told += got.length;
      return got;
    },
    where: async () => "here",
    settled: async () => true,
    phase: async () => w.phase,
    lobby: async () => (w.open ? ({ members: w.members.map((summonerId) => ({ summonerId })), gameConfig: { queueId: w.queue || 440, isCustom: false } } as unknown as Lobby) : null),
    openLobby: async (q) => {
      w.open = true;
      w.queue = q;
      w.lobbies++;
    },
    leaveLobby: async () => void (w.open = false),
    invite: async () => void w.invites++,
    ...more,
  };
  return { w, hands };
}

describe("texts", () => {
  it("takes no word of the friend's as a sign to end (the maintainer's decision, 2026-12-30)", () => {
    for (const x of ["yeter artık!", "YETER", "enough", "dur", "stop pls", "ne yapıyorsun", ""]) expect([isEnough(x), isPlea(x)], x).toEqual([false, false]);
  });
  it("mocks, splits and counts within the limit", () => {
    expect(mocked("ne istiyon?")).toBe("nE iSt" + "İyOn?");
    expect(inWords("  bir iki   üç ")).toEqual(["bir", "iki", "üç"]);
    const long = inWords(Array.from({ length: 95 }, (_, i) => `w${i}`).join(" "));
    expect(long.length).toBeLessThanOrEqual(LIMITS.messages);
    expect(long.join(" ").split(" ")).toHaveLength(95);
    expect(newsLines().length).toBeLessThanOrEqual(LIMITS.messages);
    expect(repeated("x", 500)).toHaveLength(LIMITS.messages);
  });
});

describe("the player's own limits", () => {
  it("never go past the outermost ones, whatever is saved", () => {
    const wild = tuned({ messages: 9999, invites: 500, messageGap: 0, inviteGap: -1, parrot: Infinity, danceRounds: 80, danceGap: 0, hoverGap: 0 });
    expect(wild).toEqual({ messages: 50, invites: 30, messageGap: 0.25, inviteGap: 0.5, parrot: 15, danceRounds: 15, danceGap: 0.15, hoverGap: 0.25 });
    expect(tuned({ messages: "50" } as never).messages).toBe(TUNING.messages.first);
  });
  it("hold the pranks to them", async () => {
    const a = table();
    expect(await sendLines(a.hands, Array(200).fill("hey"), { messages: 9999, messageGap: 0 })).toBe(50);
    expect(a.w.t).toBe(49 * 250);
    const b = table();
    expect(await sendLines(b.hands, Array(20).fill("hey"), { messages: 6, messageGap: 4 })).toBe(6);
    expect(b.w.t).toBe(5 * 4000);
    expect(await inviteRain(table().hands, target, 10, { invites: 3 })).toBe(3);
    expect(await benchDance(draft().hands, undefined, { danceRounds: 1 })).toBe(3);
    const quick = table();
    expect(await inviteRain(quick.hands, target, 99, { invites: 99, inviteGap: 0 })).toBe(LIMITS.invites);
    expect(quick.w.t).toBe(29 * 500);
    // However quick the dance, it waits as long as before for a card refused for now: it comes home.
    const slow = draft(60_000, 7);
    await benchDance(slow.hands, undefined, { danceGap: 0 });
    expect(slow.w.mine).toBe(1);
    const hasty = draft(60_000);
    expect(await undecided(hasty.hands, [2, 3, 4], () => 0.5, { hoverGap: 0 })).toBe(LIMITS.hovers);
    expect(hasty.w.pick.championId).toBe(99);
    // The news still ends on its last line.
    expect(newsLines(5)).toHaveLength(5);
    expect(newsLines(5).slice(-1)).toEqual(newsLines().slice(-1));
  });
});

describe("messages", () => {
  it("sends no more than the limit, however many are given", async () => {
    const { w, hands } = table();
    expect(await sendLines(hands, Array(200).fill("hey"))).toBe(TUNING.messages.first);
    expect(w.sent).toHaveLength(TUNING.messages.first);
  });
  it("goes on to its limit whatever the friend writes, and answers nothing", async () => {
    const { w, hands } = table({}, [{ at: 2000, body: "dur" }, { at: 3000, body: "yeter" }]);
    expect(await sendLines(hands, Array(20).fill("hey"))).toBe(20);
    expect(w.sent).toEqual(Array(20).fill("hey"));
  });
  it("ends when the player stops it", async () => {
    const { w, hands } = table();
    hands.say = async (x) => {
      w.sent.push(x);
      if (w.sent.length === 3) w.on = false;
    };
    expect(await sendLines(hands, Array(20).fill("hey"))).toBe(3);
  });
  it("parrots each message once, then falls silent", async () => {
    const { w, hands } = table({}, [{ at: 2000, body: "naber" }, { at: 9000, body: "lan" }]);
    expect(await parrot(hands)).toBe(2);
    expect(w.sent).toEqual([mocked("naber"), mocked("lan")]);
    expect(w.t).toBeGreaterThanOrEqual(TUNING.parrot.first * 60_000);
    const chatty = table({}, Array.from({ length: 90 }, (_, i) => ({ at: i * 100, body: "a" })));
    expect(await parrot(chatty.hands)).toBe(TUNING.messages.first);
  });
});

describe("where the friend is", () => {
  it("reaches a friend in a game too, not one who is away from the client", () => {
    expect(["chat", "dnd", "mobile", "offline"].map((availability) => whereIs({ availability }))).toEqual(["here", "here", "offline", "offline"]);
    expect(whereIs(undefined)).toBe("offline");
  });
  it("ends a prank when they go offline, and starts none then", async () => {
    const a = table();
    a.hands.where = async () => (a.w.sent.length < 3 ? "here" : "offline");
    await expect(sendLines(a.hands, Array(20).fill("hey"))).rejects.toBeInstanceOf(TrollOver);
    expect(a.w.sent).toHaveLength(3);
    const b = table({ where: async () => "offline" });
    await expect(inviteRain(b.hands, target, 5)).rejects.toBeInstanceOf(TrollOver);
    expect(b.w).toMatchObject({ lobbies: 0, invites: 0 });
  });
});

describe("backwards and countdown", () => {
  it("turns the message round, whole characters at a time", () => {
    expect(backwardsLines("naber 👨‍👩‍👧 şş")[0]).toBe("şş 👨‍👩‍👧 reban");
    expect(backwardsLines("ab").length).toBeLessThanOrEqual(TUNING.messages.min);
    expect(backwardsLines("  ")).toEqual([]);
  });
  it("counts down and ends with the message, within the limit", () => {
    expect(countdownLines(" hadi ", 3)).toEqual(["3", "2", "1", "hadi"]);
    expect(countdownLines("hadi", 500)).toHaveLength(LIMITS.messages);
    expect(countdownLines("hadi", 19, 6)).toEqual(["5", "4", "3", "2", "1", "hadi"]);
    expect(countdownLines("", 5)).toEqual([]);
  });
});

describe("invite rain", () => {
  it("sends no more while the client can't keep up", async () => {
    const { w, hands } = table({ settled: async () => false });
    await expect(inviteRain(hands, target, 5)).rejects.toBeInstanceOf(TrollOver);
    expect(w.invites).toBe(1);
  });
  it("opens a new lobby for each invite, never more than the limit", async () => {
    const { w, hands } = table();
    expect(await inviteRain(hands, target, 99)).toBe(TUNING.invites.first);
    expect(w).toMatchObject({ invites: TUNING.invites.first, lobbies: TUNING.invites.first, queue: 450 });
  });
  it("ends when the friend comes, and leaves others' lobbies alone", async () => {
    const came = table();
    came.hands.invite = async () => {
      if (++came.w.invites === 3) came.w.members = [1, 7];
    };
    expect(await inviteRain(came.hands, target, 10)).toBe(3);
    expect(came.w.open).toBe(true);
    const party = table();
    Object.assign(party.w, { open: true, members: [1, 2] });
    await expect(inviteRain(party.hands, target, 10)).rejects.toBeInstanceOf(TrollOver);
    expect(party.w).toMatchObject({ open: true, invites: 0 });
    const queued = table();
    queued.w.phase = "Matchmaking";
    await expect(inviteRain(queued.hands, target, 10)).rejects.toBeInstanceOf(TrollOver);
  });
});

/** A draft on a table: one of five, a bench, a clock. */
function draft(left = 60_000, refuse = 0) {
  const w = { left, on: true, mine: 1, bench: [10, 11, 12], log: [] as number[], pick: { id: 5, championId: 99, completed: false }, over: false, refuse };
  const hands: DraftHands = {
    on: () => w.on,
    wait: async (ms) => void (w.left -= ms),
    progress: () => undefined,
    draft: () =>
      w.over
        ? null
        : {
            left: w.left,
            session: {
              localPlayerCellId: 0,
              myTeam: [{ cellId: 0, championId: w.mine }, { cellId: 1, championId: 50, championPickIntent: 51 }],
              theirTeam: [],
              benchChampions: w.bench.map((championId) => ({ championId })),
              actions: [[{ id: 5, actorCellId: 0, championId: w.pick.championId, type: "pick", completed: w.pick.completed, isInProgress: true }]],
            } as unknown as ChampSelectSession,
          },
    swap: async (id) => {
      if (w.refuse-- > 0) throw new Error("not yet");
      w.bench = [...w.bench.filter((b) => b !== id), w.mine];
      w.mine = id;
      w.log.push(id);
    },
    hover: async (_, id) => {
      w.pick.championId = id;
      w.log.push(id);
    },
  };
  return { w, hands };
}

describe("bench dance", () => {
  it("goes round and ends on your champion", async () => {
    const { w, hands } = draft();
    expect(await benchDance(hands)).toBe(3 * TUNING.danceRounds.first);
    expect(w.log).toEqual([...Array.from({ length: TUNING.danceRounds.first }, () => [10, 11, 12]).flat(), 1]);
    expect(w.mine).toBe(1);
  });
  it("goes to and fro between a single card and yours", async () => {
    const { w, hands } = draft();
    w.bench = [10];
    await benchDance(hands);
    expect(w.log).toEqual(Array.from({ length: TUNING.danceRounds.first }, () => [10, 1]).flat());
    expect(w.mine).toBe(1);
  });
  it("comes home when stopped, refused for a while, or short of time", async () => {
    const a = draft();
    const swap = a.hands.swap;
    a.hands.swap = async (id) => {
      await swap(id);
      if (a.w.log.length === 2) a.w.on = false;
    };
    await benchDance(a.hands);
    expect(a.w.log).toEqual([10, 11, 1]);
    const b = draft(60_000, 3);
    await benchDance(b.hands);
    expect(b.w.mine).toBe(1);
    const c = draft(LIMITS.draftSpareMs + 1000);
    await benchDance(c.hands);
    expect(c.w.mine).toBe(1);
    expect(c.w.left).toBeGreaterThan(LIMITS.draftSpareMs - 2000);
  });
  it("tells when a friend took your champion meanwhile", async () => {
    const { w, hands } = draft();
    const swap = hands.swap;
    hands.swap = async (id) => {
      await swap(id);
      w.bench = w.bench.filter((b) => b !== 1);
    };
    await expect(benchDance(hands)).rejects.toBeInstanceOf(TrollOver);
  });
});

describe("undecided", () => {
  it("ends on the champion you meant, with time left", async () => {
    const { w, hands } = draft(20_000);
    const n = await undecided(hands, [2, 3, 4, 50, 51], () => 0.5);
    expect(n).toBeGreaterThan(5);
    expect(w.pick.championId).toBe(99);
    expect(w.left).toBeGreaterThan(LIMITS.draftSpareMs - 1500);
    // Nothing a teammate wants or has.
    expect(w.log.filter((id) => id === 50 || id === 51)).toEqual([]);
  });
  it("ends on it when stopped too, and leaves a locked pick alone", async () => {
    const a = draft();
    const hover = a.hands.hover;
    a.hands.hover = async (i, id) => {
      await hover(i, id);
      if (a.w.log.length === 3) a.w.on = false;
    };
    await undecided(a.hands, [2, 3, 4]);
    expect(a.w.pick.championId).toBe(99);
    const b = draft();
    b.w.pick.completed = true;
    await expect(undecided(b.hands, [2, 3])).rejects.toBeInstanceOf(TrollOver);
  });
});

describe("the friend's messages", () => {
  const who = { id: "aa-1@eu1.pvp.net", puuid: "aa-1", summonerId: 7 };
  const line = (more: object) => ({ id: "1", body: "hi", ...more });
  it("knows them however the client signs them", () => {
    expect([line({ fromId: "aa-1@eu1.pvp.net" }), line({ fromId: "aa-1" }), line({ fromId: "aa-1@eu2.pvp.net" }), line({ fromSummonerId: 7 }), line({ fromId: "", fromSummonerId: 7 })].every((m) => isFrom(m, who))).toBe(true);
    expect(isFrom(line({ fromId: "bb-2@eu1.pvp.net", fromSummonerId: 8 }), who)).toBe(false);
    expect(isFrom(line({}), { ...who, summonerId: 0 })).toBe(false);
  });
  it("leaves out only what was written before the prank", () => {
    const since = Date.parse("2026-12-27T10:00:00.000Z");
    const old = (timestamp: string | undefined, isHistorical = false) => isOld(line({ timestamp, isHistorical }), since);
    expect([old("2026-12-27T10:00:05.000Z"), old("2026-12-27 10:00:05.000"), old("2026-12-27T10:00:05.000Z", true), old("2026-12-27T09:59:30.000Z"), old(undefined)]).toEqual([false, false, false, false, false]);
    expect([old("2026-12-27T09:50:00.000Z"), old("2026-12-27T09:59:30.000Z", true), old(undefined, true)]).toEqual([true, true, true]);
  });
});
