// "Choose a skin by itself": once a champion is yours in champion select, one of the skins you own for
// it, a starred one or any. Pure; hooks/useAutomationEngine asks the client and sends the choice.

export type SkinFrom = "favorites" | "random";

export interface OwnedSkin {
  id: number;
  unlocked: boolean;
  disabled?: boolean;
  isBase?: boolean;
  championId?: number;
}

/** The skin to put on; null leaves the client's own choice (nothing starred, or only the base skin). */
export function chooseSkin(skins: OwnedSkin[], championId: number, from: SkinFrom, starred: number[], random: () => number = Math.random): number | null {
  const mine = skins.filter((s) => s.unlocked && !s.disabled && !s.isBase && Math.floor(s.id / 1000) === championId && (!s.championId || s.championId === championId));
  const pool = from === "favorites" ? mine.filter((s) => starred.includes(s.id)) : mine;
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!.id : null;
}

/**
 * What one champion select remembers: the skin of each champion you had, so a champion that comes
 * back from the bench has the skin it had, also one changed by hand.
 */
export class SkinMemory {
  private skins = new Map<number, number>();
  /** The champion whose skin was seen to; a hand's choice stays until the champion changes. */
  private done = 0;

  /** Whether this champion's skin is still to be chosen. Keeps what you have on meanwhile. */
  wants(championId: number, wearing: number): boolean {
    if (championId === this.done && Math.floor(wearing / 1000) === championId) this.skins.set(championId, wearing);
    return championId > 0 && championId !== this.done;
  }
  /**
   * This champion's skin is seen to from now on. Gives the one it had, read before the session's next
   * answers, which still tell the client's own skin.
   */
  take(championId: number): number | undefined {
    this.done = championId;
    return this.skins.get(championId);
  }
  clear() {
    this.skins.clear();
    this.done = 0;
  }
}
