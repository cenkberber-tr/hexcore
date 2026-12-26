import { expect, it } from "vitest";
import { lpByGame, type LpTimelineEntry } from "@/lib/externalProfile";
import type { MatchGame } from "@/lib/types";

const T = Date.UTC(2026, 11, 20, 18);
const game = (gameId: number, at: number, win: boolean, queueId = 420) => ({ gameId, gameCreation: at, gameDuration: 1800, queueId, participants: [{ championId: 1, stats: { win } }] }) as unknown as MatchGame;
const lp = (timestamp: number, win: boolean, more: Partial<LpTimelineEntry> = {}): LpTimelineEntry => ({ timestamp, win, queueId: 420, durationSec: 1803, ...more });

it("puts U.GG's LP beside the match it belongs to, and nothing where it isn't known", () => {
  const hour = 3_600_000;
  const out = lpByGame(
    [game(1, T, true), game(2, T + hour, false), game(3, T + 2 * hour, true), game(4, T + 3 * hour, true, 450), game(5, T + 4 * hour, true, 440)],
    [lp(T + 20_000, true, { lpDelta: 21 }), lp(T + hour, true, { lpDelta: 19 }), lp(T + 2 * hour, true), lp(T + 3 * hour, true, { lpDelta: 5 }), lp(T + 4 * hour, true, { queueId: 440, promotedTo: { tier: "GOLD", division: "IV" } })],
  );
  expect([...out].map(([id, e]) => [id, e.lpDelta ?? e.promotedTo?.tier])).toEqual([[1, 21], [5, "GOLD"]]);
  expect(lpByGame([game(1, T, true)], undefined).size).toBe(0);
});
