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
