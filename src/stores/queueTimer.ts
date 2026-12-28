// Automation's timer: the one that is running, and how it was last set up. Kept with the
// other saved state so a timer started in the client reaches the Hexcore app, which counts it.
import { create } from "zustand";
import { persist } from "@/stores/persist";
import type { TimerPlan, TimerRun } from "@/lib/queueTimer";

export interface TimerSetup {
  minutes: number;
  /** The queue of the lobby that is open; else a lobby of `queueId` is set up. */
  openLobby: boolean;
  queueId: number | null;
  lanes: [string, string];
  /** Start the queue once the lobby is up. */
  startQueue: boolean;
}

interface QueueTimerStore extends TimerSetup {
  run: TimerRun | null;
  setup: (p: Partial<TimerSetup>) => void;
  begin: (plan: TimerPlan, minutes: number) => void;
  /** Stops the timer; with an id, only that one. */
  stop: (id?: string) => void;
}

export const useQueueTimer = create<QueueTimerStore>()(
  persist(
    (set) => ({
      minutes: 10,
      openLobby: false,
      queueId: null,
      lanes: ["FILL", "UNSELECTED"],
      startQueue: true,
      run: null,
      setup: (p) => set(p),
      begin: (plan, minutes) => set({ run: { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, plan, endsAt: Date.now() + minutes * 60_000 } }),
      stop: (id) => set((s) => (s.run && (!id || s.run.id === id) ? { run: null } : s)),
    }),
    {
      name: "hexcore.queue-timer",
      version: 2,
      // v2: one timer in place of two.
      migrate: (old) => {
        const { queueMinutes: _, lobbyMinutes, ...rest } = old as { queueMinutes?: number; lobbyMinutes?: number };
        return { ...rest, minutes: lobbyMinutes ?? 10, openLobby: false } as unknown as QueueTimerStore;
      },
    },
  ),
);
