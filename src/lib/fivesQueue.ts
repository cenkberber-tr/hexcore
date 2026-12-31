// When Ranked 5s opens next: Friday to Sunday at 16:00 by the server's own clock (rcp-fe-lol-parties,
// fivesQueueStartDate and its table of the servers' time zones).

const ZONES: Record<string, string> = {
  NA1: "America/Chicago", LA2: "America/Santiago", LA1: "America/New_York", BR1: "America/Sao_Paulo", TR1: "Asia/Riyadh", RU: "Europe/Berlin", ME1: "Asia/Riyadh", EUW1: "Europe/Berlin",
  EUN1: "Europe/Berlin", VN2: "Asia/Ho_Chi_Minh", TW2: "Asia/Singapore", SG2: "Asia/Singapore", OC1: "Australia/Sydney", KR: "Asia/Seoul", JP1: "Asia/Tokyo",
};
const OPENS_AT = 16;

function clock(at: number, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: n("year"), month: n("month") - 1, day: n("day"), hour: n("hour"), minute: n("minute"), second: n("second") };
}

/** The next opening (ms). From Monday 04:00 on it is Friday's; before that, the same day's. */
export function fivesOpenAt(now: number, platform: string): number {
  const zone = ZONES[platform.toUpperCase()] ?? ZONES.NA1!;
  const c = clock(now, zone);
  const weekday = new Date(Date.UTC(c.year, c.month, c.day)).getUTCDay();
  const days = (weekday === 1 && c.hour >= 4) || (weekday > 1 && weekday < 5) ? 5 - weekday : 0;
  const wanted = Date.UTC(c.year, c.month, c.day + days, OPENS_AT);
  // The zone's own offset then: a guess with today's, put right once the clocks have changed.
  const offset = (at: number) => {
    const z = clock(at, zone);
    return Date.UTC(z.year, z.month, z.day, z.hour, z.minute, z.second) - Math.floor(at / 1000) * 1000;
  };
  const guess = wanted - offset(now);
  return wanted - offset(guess);
}
