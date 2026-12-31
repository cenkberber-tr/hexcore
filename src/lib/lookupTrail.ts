// The players looked at in Profile Analysis, in order, for its Back button. The last one is the
// player on the page, or the last one that was when nobody is.

export interface Visit {
  riotId: string;
  puuid?: string;
  platform: string;
}

const MAX_VISITS = 30;

export const sameVisit = (a: Visit, b: Visit) => (!!a.puuid && a.puuid === b.puuid) || (a.platform === b.platform && a.riotId.toLowerCase() === b.riotId.toLowerCase());

/** `now` came on the page; `backTo`: the player Back was pressed for, if it was. */
export function arrive(trail: Visit[], now: Visit, backTo: Visit | null): Visit[] {
  const last = trail[trail.length - 1];
  if (last && sameVisit(last, now)) return [...trail.slice(0, -1), now];
  if (backTo && sameVisit(backTo, now)) return [...trail.slice(0, -2), now];
  return [...trail, now].slice(-MAX_VISITS);
}

/** Who Back opens: the one before the player on the page, or the last one while nobody is there (an error, a match, a team). */
export const backTarget = (trail: Visit[], shown: boolean): Visit | undefined => trail[trail.length - (shown ? 2 : 1)];
