// How far the client's page is to be seen through Hexcore (PassPage, PassVeil).
import { create } from "zustand";
import { useNav } from "@/stores/navigation";

/** The client's page is there: what stands behind Hexcore's pages gives way to it. */
export const usePassSeen = create<{ seen: boolean }>(() => ({ seen: false }));

/** The page's view: which event's pass was asked for; none from the top bar, where any the client has open will do. */
export const PASS_EVENT = "passEvent";

export function openPass(eventId?: string) {
  const nav = useNav.getState();
  if (nav.page !== "pass") nav.go("pass");
  if (eventId) useNav.getState().setView(PASS_EVENT, eventId, false);
}
