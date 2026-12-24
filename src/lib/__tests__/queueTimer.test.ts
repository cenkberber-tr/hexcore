import { describe, expect, it } from "vitest";
import { LATE_MS, runTimer, TimerCancelled, timerOver, timerQueues, type TimerIo, type TimerPlan, type TimerQueue } from "@/lib/queueTimer";

const NOW = 1_000_000;
const lobbyPlan: TimerPlan = { kind: "lobby", queueId: 420, label: "Ranked", lanes: ["MIDDLE", "TOP"], start: true };

/** A small client: a lobby, its lanes and its queue. */
function client(opts: { phase?: string; queueId?: number; members?: number; leader?: boolean; custom?: boolean; ready?: boolean; opens?: boolean } = {}) {
  const calls: string[] = [];
  const make = (queueId: number, members = 1, leader = true) => ({
    canStartActivity: opts.ready ?? true,
    gameConfig: { queueId, isCustom: !!opts.custom, showPositionSelector: queueId === 420 },
    localMember: { summonerId: 1, isLeader: leader, allowedStartActivity: leader, firstPositionPreference: "UNSELECTED" },
    members: Array.from({ length: members }, (_, i) => ({ summonerId: i + 1, isBot: false, ready: true, firstPositionPreference: "FILL" })),
    restrictions: [],
  });
  let lobby = opts.queueId ? make(opts.queueId, opts.members, opts.leader) : null;
  let on = true;
  const io: TimerIo = {
    get: async <T,>(path: string) => {
      if (path.endsWith("gameflow-phase")) return (opts.phase ?? (lobby ? "Lobby" : "None")) as T;
      if (path === "/lol-lobby/v2/lobby" && lobby) return lobby as T;
      throw new Error("404");
    },
    post: async (path, body) => {
      calls.push(`POST ${path.replace("/lol-lobby/v2/lobby", "")} ${JSON.stringify(body) ?? ""}`.trim());
      if (path === "/lol-lobby/v2/lobby" && opts.opens !== false) lobby = make((body as { queueId: number }).queueId);
    },
    put: async (_path, body) => {
      const lanes = body as { firstPreference: string; secondPreference: string };
      calls.push(`PUT ${lanes.firstPreference} ${lanes.secondPreference}`);
      lobby!.localMember.firstPositionPreference = lanes.firstPreference;
    },
    wait: async () => undefined,
    on: () => on,
  };
  return { io, calls, cancel: () => (on = false) };
}

describe("a waiting timer", () => {
  const run = (plan: TimerPlan) => ({ id: "a", plan, endsAt: NOW });
  it("goes on while idle, in a lobby or after a game", () => {
    for (const phase of [null, "None", "Lobby", "EndOfGame"]) expect(timerOver(run({ kind: "queue" }), phase, NOW)).toBeNull();
  });
  it("ends with champion select or a game", () => {
    for (const phase of ["ChampSelect", "GameStart", "InProgress", "Reconnect"]) expect(timerOver(run(lobbyPlan), phase, NOW - 5)).toBeTruthy();
  });
  it("ends once the player queues, unless it is to set up a lobby", () => {
    expect(timerOver(run({ kind: "queue" }), "Matchmaking", NOW)).toBeTruthy();
    expect(timerOver(run(lobbyPlan), "Matchmaking", NOW)).toBeNull();
  });
  it("is dropped when its time passed long ago", () => {
    expect(timerOver(run({ kind: "queue" }), "Lobby", NOW + LATE_MS)).toBeNull();
    expect(timerOver(run({ kind: "queue" }), "Lobby", NOW + LATE_MS + 1)).toBeTruthy();
  });
});

describe("running a timer", () => {
  it("starts the queue of the lobby that is open", async () => {
    const c = client({ queueId: 450 });
    await runTimer({ kind: "queue" }, c.io);
    expect(c.calls).toEqual(["POST /matchmaking/search"]);
  });
  it("sets up the lobby, the lanes, then the queue", async () => {
    const c = client();
    await runTimer(lobbyPlan, c.io);
    expect(c.calls).toEqual(['POST  {"queueId":420}', "PUT MIDDLE TOP", "POST /matchmaking/search"]);
  });
  it("leaves the queue alone when only the lobby is wanted", async () => {
    const c = client();
    await runTimer({ ...lobbyPlan, start: false }, c.io);
    expect(c.calls).toEqual(['POST  {"queueId":420}', "PUT MIDDLE TOP"]);
  });
  it("keeps a lobby already in that mode, with its party", async () => {
    const c = client({ queueId: 420, members: 3 });
    await runTimer(lobbyPlan, c.io);
    expect(c.calls).toEqual(["PUT MIDDLE TOP", "POST /matchmaking/search"]);
  });
  it.each([
    ["no lobby", {}, { kind: "queue" }],
    ["a custom game", { queueId: 3140, custom: true }, { kind: "queue" }],
    ["a lobby that can't start", { queueId: 420, ready: false }, { kind: "queue" }],
    ["another player's party", { queueId: 450, members: 2, leader: false }, lobbyPlan],
    ["a game", { phase: "InProgress" }, lobbyPlan],
    ["a queue already running", { queueId: 450, phase: "Matchmaking" }, lobbyPlan],
  ] as [string, Parameters<typeof client>[0], TimerPlan][])("does nothing with %s", async (_name, state, plan) => {
    const c = client(state);
    await expect(runTimer(plan, c.io)).rejects.toThrow(/./);
    expect(c.calls).toEqual([]);
  });
  it("never queues when the lobby didn't open", async () => {
    const c = client({ opens: false });
    await expect(runTimer(lobbyPlan, c.io)).rejects.toThrow(/./);
    expect(c.calls).toEqual(['POST  {"queueId":420}']);
  });
  it("stops at the next step once cancelled", async () => {
    const c = client();
    const post = c.io.post;
    c.io.post = async (path, body) => (await post(path, body), c.cancel());
    await expect(runTimer(lobbyPlan, c.io)).rejects.toBeInstanceOf(TimerCancelled);
    expect(c.calls).toEqual(['POST  {"queueId":420}']);
  });
});

it("offers the client's modes without TFT, Classic, customs and closed ones", () => {
  const q = (id: number, more: Partial<TimerQueue>) => ({ id, name: "", description: "", gameMode: "CLASSIC", category: "", queueAvailability: "Available", gameSelectCategory: "kPvP", ...more }) as TimerQueue;
  const list = [q(890, { gameSelectCategory: "kVersusAI" }), q(400, {}), q(420, { gameSelectPriority: 5 }), q(1, { gameMode: "TFT" }), q(2, { gameMode: "JADE" }), q(3, { isCustom: true }), q(4, { queueAvailability: "DoesntMeetRequirements" }), q(5, { isVisible: false })];
  expect(timerQueues(list).map((x) => x.id)).toEqual([420, 400, 890]);
});
