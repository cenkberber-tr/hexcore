// The event passes the client has open now, as its own buttons show them.
import { useLcuQuery } from "@/hooks/useLcuQuery";

export interface PassButton {
  activeEventId: string;
  eventName: string;
  showGlow: boolean;
  showPip: boolean;
}

const BUTTONS = "/lol-event-hub/v1/navigation-button-data";
const NONE: PassButton[] = [];

export function usePasses(): PassButton[] {
  const { data } = useLcuQuery<PassButton[]>(BUTTONS, { keep: true, retry: false, refetchOn: [BUTTONS] });
  return Array.isArray(data) ? data : NONE;
}

const EVENTS = "/lol-event-hub/v1/events";
type Waiting = { id: string; n: number }[];
const waiting = (body: { eventId?: string; eventInfo?: { unclaimedRewardCount?: number } }[]): Waiting =>
  (Array.isArray(body) ? body : []).map((e) => ({ id: e.eventId ?? "", n: e.eventInfo?.unclaimedRewardCount ?? 0 }));

/** Rewards that wait to be claimed in all the open passes together: the number on the client's button. */
export function useUnclaimed(passes: PassButton[]): number {
  const { data } = useLcuQuery<Waiting>(passes.length ? EVENTS : null, { retry: false, refetchOn: [EVENTS], pick: waiting });
  return (data ?? []).reduce((sum, e) => sum + (passes.some((p) => p.activeEventId === e.id) ? e.n : 0), 0);
}
