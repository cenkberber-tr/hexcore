// Riot's service messages (/lol-service-status/v1/ticker-messages) and the notice that the client is
// about to close for maintenance (/lol-shutdown/v1/notification), as the client's top bar lists them.
import { t } from "@/i18n";

export interface TickerMessage {
  severity: string;
  heading?: string;
  message?: string;
  createdAt?: string;
  updatedAt?: string;
}
export interface ShutdownNotice {
  reason?: string;
  /** Seconds left when it was sent. */
  countdown?: number;
}
export interface Incident {
  severity: string;
  heading: string;
  message: string;
}

/** The client's order: closing, an outage, a degraded service, then news. */
const WEIGHT: Record<string, number> = { info: 1, warn: 2, error: 3, shutdown: 4 };
const weight = (severity: string) => WEIGHT[severity] ?? 0;

/** How long the client has left, in its own words. */
export function closingText(seconds: number): string {
  if (seconds >= 60) return t("The client will close in {n} min", { n: Math.floor(seconds / 60) });
  if (seconds >= 1) return t("The client will close in {n} s", { n: Math.floor(seconds) });
  return t("The client will now close");
}

/** Worst first. `closingIn`: seconds until the client closes, null when it isn't closing. */
export function serviceIncidents(messages: TickerMessage[] | undefined | null, closingIn: number | null): Incident[] {
  const list = (Array.isArray(messages) ? messages : [])
    .map((m) => ({ severity: m.severity, heading: m.heading?.trim() ?? "", message: m.message?.trim() ?? "" }))
    .filter((m) => m.heading || m.message)
    .sort((a, b) => weight(b.severity) - weight(a.severity));
  if (closingIn === null) return list;
  return [{ severity: "shutdown", heading: closingText(closingIn), message: t("The server is closed for maintenance. We're sorry for the trouble.") }, ...list];
}

export type StatusColor = "blue" | "yellow" | "red";

/** The button's colour: the worst message's. */
export function statusColor(list: Incident[]): StatusColor {
  const worst = list[0] ? weight(list[0].severity) : 0;
  return worst >= 3 ? "red" : worst === 2 ? "yellow" : "blue";
}

/** Riot's own status page, when the client gives one that is safe to open. */
export function statusPage(url: string | undefined): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}
