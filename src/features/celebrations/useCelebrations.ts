// Collects the client's level-up notices into one queue. The client marks a challenge notice as seen
// the moment it shows it itself (under Hexcore), so each is taken from the event that brings it, not
// from a later read. What was shown is remembered, as the client gives a mastery level-up again
// until the next game.
import { useEffect } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeUps, honorNews, masteryUp, RANKED_STEP, rankUps, type Celebration, type ChallengeNotice, type HonorMail, type MasteryNotice } from "@/lib/celebrations";
import type { PreEndOfGameSequenceEvent } from "@/lib/honor";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { RankedNotification } from "@/lib/rankedNotices";
import { useConnection } from "@/stores/connection";

const MASTERY = "/lol-champion-mastery/v1/notifications";
const CHALLENGES = "/lol-challenges/v1/notifications";
const HONOR = "/lol-honor-v2/v1/level-change-notifications";
const RANKED = "/lol-ranked/v1/notifications";
/** Riot's switches; only an explicit "no" turns the first two off, as in the client. */
const MASTERY_ON = "/lol-client-config/v3/client-config/lol.client_settings.champ_mastery.lcm_celebrations_enabled";
const CHALLENGES_ON = "/lol-platform-config/v1/namespaces/Challenges/LevelUpCelebrationEnabled";
const HONOR_CONFIG = "/lol-honor-v2/v1/config";

const KEEP = 40;

interface Store {
  queue: Celebration[];
  /** Keys already shown, oldest first. */
  seen: string[];
  add(list: (Celebration | null)[]): void;
  done(key: string): void;
  clear(): void;
}

export const useCelebrationQueue = create<Store>()(
  persist(
    (set) => ({
      queue: [],
      seen: [],
      add: (list) =>
        set((s) => {
          const fresh = list.filter((c): c is Celebration => !!c && !s.seen.includes(c.key) && !s.queue.some((q) => q.key === c.key));
          return fresh.length > 0 ? { queue: [...s.queue, ...fresh] } : s;
        }),
      done: (key) => set((s) => ({ queue: s.queue.filter((c) => c.key !== key), seen: [...s.seen.filter((k) => k !== key), key].slice(-KEEP) })),
      clear: () => set((s) => (s.queue.length > 0 ? { queue: [] } : s)),
    }),
    { name: "hexcore.celebrations", partialize: (s) => ({ seen: s.seen }) },
  ),
);

const READ: Record<string, (data: unknown) => (Celebration | null)[]> = {
  [MASTERY]: (d) => [masteryUp(d as MasteryNotice)],
  [CHALLENGES]: (d) => challengeUps(d as ChallengeNotice[]),
  [HONOR]: (d) => (Array.isArray(d) ? (d as HonorMail[]).map(honorNews) : []),
  [RANKED]: (d) => rankUps(d as RankedNotification[]),
};

/** What is there now, and every later change. */
function useSource(path: string, on: boolean) {
  const { data } = useLcuQuery<unknown>(on ? path : null, { retry: false });
  const addListener = useConnection((s) => s.addListener);
  useEffect(() => {
    if (on && data) useCelebrationQueue.getState().add(READ[path]!(data));
  }, [path, on, data]);
  useEffect(() => {
    if (!on) return;
    return addListener((e) => {
      if (e.uri === path && e.eventType !== "Delete" && e.data) useCelebrationQueue.getState().add(READ[path]!(e.data));
    });
  }, [path, on, addListener]);
}

export function useCelebrationSources() {
  useEffect(() => {
    if (isTauri()) void subscribe([MASTERY, CHALLENGES, HONOR, RANKED]).catch(() => undefined);
  }, []);
  const connected = useConnection((s) => s.status.state === "connected");
  useEffect(() => {
    // The next sign-in may be another account.
    if (!connected) useCelebrationQueue.getState().clear();
  }, [connected]);
  const mastery = useLcuQuery<boolean>(MASTERY_ON, { retry: false });
  const challenges = useLcuQuery<boolean>(CHALLENGES_ON, { retry: false });
  const honor = useLcuQuery<{ Enabled?: boolean }>(HONOR_CONFIG, { retry: false });
  useSource(MASTERY, connected && mastery.data !== false);
  useSource(CHALLENGES, connected && challenges.data !== false);
  useSource(HONOR, connected && !!honor.data?.Enabled);
  useSource(RANKED, connected);
}

/** The client goes on to the end of game once a new rank was read; if it doesn't, its step is ended for it. */
async function leaveRankedStep(id: number) {
  await lcu.post(`${RANKED}/${id}/acknowledge`).catch(() => undefined);
  await new Promise((r) => setTimeout(r, 2500));
  const step = await lcu.get<PreEndOfGameSequenceEvent>("/lol-pre-end-of-game/v1/currentSequenceEvent").catch(() => null);
  const more = useCelebrationQueue.getState().queue.some((c) => c.kind === "ranked");
  if (step?.name === RANKED_STEP && !more) await lcu.post(`/lol-pre-end-of-game/v1/complete/${RANKED_STEP}`).catch(() => undefined);
}

/** Shown: it leaves the queue, and the client is told where it keeps asking. */
export function finish(c: Celebration) {
  useCelebrationQueue.getState().done(c.key);
  if (c.kind === "ranked") void leaveRankedStep(c.id);
  if (c.kind === "challenge") void lcu.post(`/lol-challenges/v1/ack-challenge-update/${c.id}`).catch(() => undefined);
  if (c.kind === "honor" || c.kind === "note") void lcu.post(`/lol-honor-v2/v1/ack-honor-notification/${encodeURIComponent(c.mailId)}`).catch(() => undefined);
}

/** Dev app only: one of each, told to nobody. */
export const useCelebrationSample = create<{ queue: Celebration[]; start(): void; next(): void }>((set) => ({
  queue: [],
  start: () => {
    const id = Date.now();
    const honor = (actionType: string, level: number, checkpoint: number) => honorNews({ mailId: `${id}${actionType}`, message: JSON.stringify({ actionType, currentState: { level, checkpoint } }) });
    const categoryChallenges = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, { currentLevel: n % 2 ? "GOLD" : "PLATINUM", previousLevel: n % 2 ? "SILVER" : "PLATINUM" }]));
    const queue = [
      masteryUp({ gameId: id, championId: 103, championLevel: 6, championLevelUp: true }),
      ...challengeUps([{ id, level: "GOLD", displayType: "VIGNETTE", categoryChallenges }]),
      ...rankUps([{ id, gameId: id, displayType: "VIGNETTE", notifyReason: "LEAGUE_PROMOTED", queueType: "RANKED_FLEX_SR", tier: "MASTER", division: "NA", leaguePoints: 5 }]),
      honor("LEVEL_UP", 4, 0),
      honor("CHECKPOINT_REACHED", 3, 2),
      honor("DEMOTION_WARNING", 3, 0),
    ];
    set({ queue: queue.filter((c): c is Celebration => !!c) });
  },
  next: () => set((s) => ({ queue: s.queue.slice(1) })),
}));
