// Automation's timers: after a while, start the queue in the lobby that is open, or set up a lobby
// (mode, lanes) and, if wanted, start its queue. What to do and when to give up is here;
// useQueueTimerEngine counts and runs it, the store (stores/queueTimer.ts) keeps it.
import { whyNotStart } from "@/lib/lobbyRules";
import type { GameQueue, Lobby } from "@/lib/types";
import { t } from "@/i18n";

export type TimerPlan =
  | { kind: "queue" }
  | { kind: "lobby"; queueId: number; label: string; /** Null in modes without lanes. */ lanes: [string, string] | null; start: boolean };

export interface TimerRun {
  id: string;
  plan: TimerPlan;
  endsAt: number;
}

/** What became of a timer, for the UI wherever it is (Hexcore's window or the client). */
export interface TimerEnd {
  id: string;
  ok: boolean;
  title: string;
  detail?: string;
}

/** Later than this (the computer slept), a timer is dropped, never run late. */
export const LATE_MS = 60_000;

const PLAYING = new Set(["ChampSelect", "GameStart", "InProgress", "Reconnect"]);

/** Whether a game or champion select is on: no timer starts or runs then. */
export const isPlayingPhase = (phase: string | null | undefined) => !!phase && PLAYING.has(phase);

/** Why a waiting timer has nothing left to do, or null while it goes on. */
export function timerOver(run: TimerRun, phase: string | null | undefined, now: number): string | null {
  if (now - run.endsAt > LATE_MS) return t("Its time passed while the computer was asleep.");
  if (isPlayingPhase(phase)) return t("You are in champion select or a game.");
  if (run.plan.kind === "queue" && (phase === "Matchmaking" || phase === "ReadyCheck")) return t("You are already in the queue.");
  return null;
}

export interface TimerQueue extends GameQueue {
  gameSelectCategory?: string;
  gameSelectModeGroup?: string;
  gameSelectPriority?: number;
  isVisible?: boolean;
  showPositionSelector?: boolean;
}

/** The modes a timer can set up: what the game select offers under PvP and Co-op vs. AI (no TFT, no Classic). */
export const timerQueues = (queues: TimerQueue[]) =>
  queues
    .filter(
      (q) =>
        q.queueAvailability === "Available" &&
        !q.isCustom &&
        q.isVisible !== false &&
        (q.gameSelectCategory === "kPvP" || q.gameSelectCategory === "kVersusAI") &&
        q.gameMode !== "TFT" &&
        q.gameSelectModeGroup !== "kTeamfightTactics" &&
        q.gameMode !== "JADE" &&
        q.gameSelectModeGroup !== "kJade",
    )
    .sort((a, b) => (a.gameSelectCategory === b.gameSelectCategory ? (b.gameSelectPriority ?? 0) - (a.gameSelectPriority ?? 0) : a.gameSelectCategory === "kPvP" ? -1 : 1));

export interface TimerIo {
  get: <T>(path: string) => Promise<T>;
  post: (path: string, body?: unknown) => Promise<unknown>;
  put: (path: string, body?: unknown) => Promise<unknown>;
  wait: (ms: number) => Promise<void>;
  /** False once the timer was cancelled. */
  on: () => boolean;
}

/** Cancelled by the player: nothing to tell. */
export class TimerCancelled extends Error {}

const LOBBY = "/lol-lobby/v2/lobby";
const SEARCH = `${LOBBY}/matchmaking/search`;
const STEP_MS = 1000;
const TRIES = 10;

/** Runs a timer whose time is up. Resolves to what was done; throws why it couldn't be. */
export async function runTimer(plan: TimerPlan, io: TimerIo): Promise<{ title: string; detail?: string }> {
  const check = () => {
    if (!io.on()) throw new TimerCancelled();
  };
  const lobbyNow = () => io.get<Lobby>(LOBBY).catch(() => null);
  /** Asks for the lobby until it is as wanted, or for about ten seconds; the last answer either way. */
  const lobbyWhen = async (good: (l: Lobby) => boolean) => {
    let lobby: Lobby | null = null;
    for (let i = 0; i < TRIES; i++) {
      check();
      lobby = await lobbyNow();
      if (lobby && good(lobby)) return lobby;
      await io.wait(STEP_MS);
    }
    return lobby;
  };

  const phase = await io.get<string>("/lol-gameflow/v1/gameflow-phase");
  if (isPlayingPhase(phase)) throw new Error(t("You are in champion select or a game."));
  if (phase === "Matchmaking" || phase === "ReadyCheck") throw new Error(t("You are already in the queue."));

  let lobby = await lobbyNow();
  if (plan.kind === "lobby") {
    const others = !!lobby && lobby.members.filter((m) => !m.isBot).length > 1;
    if (others && !lobby!.localMember.isLeader) throw new Error(t("You are in someone else's party."));
    check();
    // Already in that mode's lobby: it stays, with whoever is in it.
    if (lobby?.gameConfig.queueId !== plan.queueId) {
      await io.post(LOBBY, { queueId: plan.queueId });
      lobby = await lobbyWhen((l) => l.gameConfig.queueId === plan.queueId);
      if (lobby?.gameConfig.queueId !== plan.queueId) throw new Error(t("The client didn't open the lobby."));
    }
    if (plan.lanes && lobby.gameConfig.showPositionSelector) {
      check();
      await io.put(`${LOBBY}/members/localMember/position-preferences`, { firstPreference: plan.lanes[0], secondPreference: plan.lanes[1] });
      const [first] = plan.lanes;
      lobby = await lobbyWhen((l) => l.localMember.firstPositionPreference === first);
    }
    if (!plan.start) return { title: t("Lobby created"), detail: plan.label };
  }

  if (!lobby) throw new Error(t("No lobby is open."));
  if (lobby.gameConfig.isCustom) throw new Error(t("A custom game has no queue."));
  const ready = (l: Lobby) => l.canStartActivity && l.localMember.allowedStartActivity;
  if (!ready(lobby)) lobby = (await lobbyWhen(ready)) ?? lobby;
  check();
  if (!ready(lobby)) {
    const names = new Map<number, string>();
    await Promise.all(
      lobby.members
        .filter((m) => !m.isBot)
        .map((m) =>
          io
            .get<{ gameName?: string }>(`/lol-summoner/v1/summoners/${m.summonerId}`)
            .then((s) => s.gameName && names.set(m.summonerId, s.gameName))
            .catch(() => undefined),
        ),
    );
    throw new Error(whyNotStart(lobby, (id) => names.get(id))[0]);
  }
  await io.post(SEARCH);
  return { title: t("Looking for a match"), detail: plan.kind === "lobby" ? plan.label : undefined };
}
