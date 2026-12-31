import { create } from "zustand";
import { CLIENT_HOST, CLIENT_INTRO } from "@/host/clientHost";

/**
 * `over`: the opening in Hexcore's own window is over (inside the client it always counts as over).
 * `arrived`: Hexcore stands there whole, inside the client too. What opens by itself waits for this.
 */
export const useOpening = create<{ over: boolean; arrived: boolean }>(() => ({ over: !!CLIENT_HOST, arrived: !!CLIENT_HOST && !CLIENT_INTRO }));

/** Runs `then` once Hexcore stands there whole: now, or when its opening is over. */
export function onceArrived(then: () => void) {
  if (useOpening.getState().arrived) return then();
  const off = useOpening.subscribe((s) => {
    if (!s.arrived) return;
    off();
    then();
  });
}
