// What the panels of Profile Analysis share: the tones of a judgement, the modes, and the turning mark of a panel that still loads.
import { Spinner } from "@/components/ui";
import type { QueueFilterId, TagTone } from "@/lib/playerProfileAnalytics";
import { t } from "@/i18n";

export const TAG_TONE: Record<TagTone, string> = {
  good: "border-[#7fe39a]/50 bg-[#7fe39a]/10 text-[#7fe39a]",
  warn: "border-[#f3a15a]/50 bg-[#f3a15a]/10 text-[#f3a15a]",
  bad: "border-loss/50 bg-loss/10 text-loss",
  info: "border-win/50 bg-win/10 text-win",
};
export const BAR_TONE: Record<TagTone, string> = {
  good: "bg-[#7fe39a]",
  warn: "bg-[#f3a15a]",
  bad: "bg-loss",
  info: "bg-win",
};
export const QUEUE_FILTER_TABS: { id: QueueFilterId; labelKey: string }[] = [
  { id: "all", labelKey: "All queues" },
  { id: "solo", labelKey: "Solo / Duo" },
  { id: "flex", labelKey: "Flex 5v5" },
  { id: "normal", labelKey: "Normal" },
  { id: "aram", labelKey: "ARAM" },
  { id: "mayhem", labelKey: "ARAM: Mayhem" },
  { id: "arena", labelKey: "Arena" },
];

/** More is on its way: a small mark in a heading, its place always kept. */
export function BusyMark({ show }: { show: boolean }) {
  return (
    <span role="status" aria-hidden={!show} title={show ? t("Loading matches…") : undefined} className={`inline-flex transition-opacity duration-300 ${show ? "opacity-100 delay-150" : "opacity-0"}`}>
      <Spinner size={12} />
    </span>
  );
}
