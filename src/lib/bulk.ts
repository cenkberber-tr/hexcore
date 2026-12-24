// Doing one thing to many items: a few at a time, each tried again when it fails, and stoppable.

export interface BulkProgress {
  done: number;
  failed: number;
}

export interface BulkOptions {
  /** How many run at once. */
  width?: number;
  /** The waits before each new try of one item. */
  waits?: number[];
  onProgress?: (p: BulkProgress) => void;
  /** Asked before every item and every new try: true ends the work. */
  stopped?: () => boolean;
}

/** Runs `act` on every item. What wasn't started when it was stopped is in neither count. */
export async function runBulk<T>(items: readonly T[], act: (item: T) => Promise<unknown>, { width = 4, waits = [600, 2000], onProgress, stopped = () => false }: BulkOptions = {}): Promise<BulkProgress> {
  const p: BulkProgress = { done: 0, failed: 0 };
  let next = 0;
  async function one(item: T) {
    for (let i = 0; ; i++) {
      try {
        await act(item);
        p.done++;
        return;
      } catch {
        if (i >= waits.length || stopped()) {
          p.failed++;
          return;
        }
        await new Promise((r) => setTimeout(r, waits[i]));
      }
    }
  }
  const worker = async () => {
    while (next < items.length && !stopped()) {
      await one(items[next++]!);
      onProgress?.({ ...p });
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, worker));
  return p;
}
