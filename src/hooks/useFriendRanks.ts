// Writes down the ranks of you and your friends once a day, for the change of a week in Profile ›
// Ranked › Friends. Run by the Engine.
import { useEffect } from "react";
import { shareStore } from "@/lib/clientBridge";
import { friendLadderPath, writeDown, type FriendLadder } from "@/lib/friendRanks";
import { isTauri, lcu } from "@/lib/lcu";
import type { LadderQueue } from "@/lib/leaderboards";
import { useConnection } from "@/stores/connection";
import { FRIEND_RANKS_KEY, useFriendRanks } from "@/stores/friendRanks";

const QUEUES: LadderQueue[] = ["RANKED_SOLO_5x5", "RANKED_FLEX_SR"];
/** Not while the client is still signing in. */
const FIRST_MS = 30_000;
const EVERY_MS = 3 * 3_600_000;

export function useFriendRanksEngine() {
  const epoch = useConnection((s) => s.epoch);
  useEffect(() => {
    if (!isTauri()) return;
    let over = false;
    const look = async () => {
      for (const q of QUEUES) {
        const data = await lcu.get<FriendLadder>(friendLadderPath(q)).catch(() => null);
        if (over || !data) continue;
        const before = useFriendRanks.getState().history;
        const history = writeDown(before, q, data, Date.now());
        if (history === before) continue;
        useFriendRanks.setState({ history });
        shareStore(FRIEND_RANKS_KEY);
      }
    };
    const first = setTimeout(() => void look(), FIRST_MS);
    const again = setInterval(() => void look(), EVERY_MS);
    return () => {
      over = true;
      clearTimeout(first);
      clearInterval(again);
    };
  }, [epoch]);
}
