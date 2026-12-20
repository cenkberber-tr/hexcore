// The client and CommunityDragon also list "Classic" variants of champions for
// the Classic queues: same name, alias "Jade_<Champion>", id 60000 + the
// champion's id (Jade_Annie is 60001), and skins such as "Klasik Annie"
// (60001301). They're not separate champions, so the app never lists them.

const CLASSIC_OFFSET = 60000;

/** Real champions have ids 1–999; higher ids are special-mode variants. */
export const isRealChampionId = (id: number) => id > 0 && id < 1000;

/** The real champion behind a Classic variant id (60001 → 1); other ids unchanged. */
export const baseChampionId = (id: number) => (id > CLASSIC_OFFSET && id < CLASSIC_OFFSET + 1000 ? id - CLASSIC_OFFSET : id);

/** A real, non-base skin: champion × 1000 + n with n > 0, for a real champion. */
export const isRealSkinId = (id: number) => id % 1000 !== 0 && isRealChampionId(Math.floor(id / 1000));

/**
 * Real champions only, but lookups also accept a Classic variant id and return
 * its champion, so a Classic-queue champion select still shows names.
 */
export class ChampionMap<V> extends Map<number, V> {
  override get(id: number) {
    return super.get(baseChampionId(id));
  }
  override has(id: number) {
    return super.has(baseChampionId(id));
  }
}

export function championMap<V extends { id: number }>(list: V[]): ChampionMap<V> {
  return new ChampionMap(list.filter((c) => isRealChampionId(c.id)).map((c) => [c.id, c]));
}
