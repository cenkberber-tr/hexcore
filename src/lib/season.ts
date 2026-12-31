// Where "this season" begins. A year's season runs into January: the client says when it ends
// (/lol-seasons, 6 January 2027 for 2026). Counted from 1 January, a player's season would be
// empty for the first days of the year.
const KEY = "hexcore.seasonEnd";
/** Without the client's word: the last seasons began on 8 to 10 January. */
const FIRST_DAY = 8;

const told = (): number => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};

/** The client's word on when the running season ends (epoch ms). */
export function rememberSeasonEnd(end: number | undefined): void {
  if (!end || end === told()) return;
  try {
    localStorage.setItem(KEY, String(end));
  } catch {
    // Without it the usual date counts.
  }
}

/** The year whose season is played at `now`; `end`: when the client said a season ends, 0 when it didn't. */
export function seasonYear(now: number, end: number): number {
  const d = new Date(now);
  const year = d.getFullYear();
  if (d.getMonth() > 0) return year;
  // Said this January: still the old season until then. An end later in the year is the new season's.
  if (end >= new Date(year, 0, 1).getTime()) return now < end && end < new Date(year, 1, 1).getTime() ? year - 1 : year;
  return d.getDate() < FIRST_DAY ? year - 1 : year;
}

/** The year whose season is played now. */
export const currentSeasonYear = (now = Date.now()): number => seasonYear(now, told());

/** The first moment that counts as this season (epoch ms). */
export const seasonStartMs = (now = Date.now()): number => Date.UTC(seasonYear(now, told()), 0, 1);
