// The running search and its times. The lobby's own search state has only whether the party is
// searching and what holds it back; how long it has been and the client's estimate are in
// /lol-matchmaking/v1/search, which the client sends again every second.
import { useEffect, useState } from "react";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { LowPriorityData } from "@/lib/lowPriority";
import { useConnection } from "@/stores/connection";

const SEARCH = "/lol-matchmaking/v1/search";

export interface QueueSearch {
  timeInQueue?: number;
  /** In seconds; 0 while the client has none yet. */
  estimatedQueueTime?: number;
  /** The wait after leaving games (lib/lowPriority.ts). */
  lowPriorityData?: LowPriorityData;
}

export function useQueueSearch(active: boolean): QueueSearch | undefined {
  const [search, setSearch] = useState<QueueSearch>();
  useEffect(() => {
    if (!active) return setSearch(undefined);
    let alive = true;
    let told = false;
    const take = (s: QueueSearch | null) => setSearch(s ? { timeInQueue: s.timeInQueue, estimatedQueueTime: s.estimatedQueueTime, lowPriorityData: s.lowPriorityData } : undefined);
    if (isTauri()) void subscribe([SEARCH]).catch(() => undefined);
    const off = useConnection.getState().addListener((e) => {
      if (e.uri !== SEARCH) return;
      told = true;
      take(e.eventType === "Delete" ? null : (e.data as QueueSearch));
    });
    // What the client says meanwhile is newer than this answer.
    void lcu.get<QueueSearch>(SEARCH).then(
      (s) => alive && !told && take(s),
      () => undefined,
    );
    return () => {
      alive = false;
      off();
    };
  }, [active]);
  return search;
}

/** Where the queue's clock counts from: so many seconds at that moment. */
export interface QueueClock {
  value: number;
  at: number;
}

export const queueSeconds = (c: QueueClock, now: number) => Math.floor(c.value) + Math.max(0, Math.floor((now - c.at) / 1000));

/** The clock goes on by itself; only a count more than a second off (Hexcore came in later) sets it. */
export const setQueueClock = (c: QueueClock, reported: number | undefined, now: number): QueueClock =>
  reported === undefined || Math.abs(queueSeconds(c, now) - Math.floor(reported)) <= 1 ? c : { value: reported, at: now };
