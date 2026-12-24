import { useEffect, useState } from "react";

/** The time now, again on every full second while `on`, so all clocks on screen turn together. */
export function useClock(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    let id = 0;
    const turn = () => {
      const at = Date.now();
      setNow(at - (at % 1000));
      id = window.setTimeout(turn, 1000 - (at % 1000));
    };
    turn();
    return () => window.clearTimeout(id);
  }, [on]);
  return now;
}
