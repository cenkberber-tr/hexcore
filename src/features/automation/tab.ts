// Which part of Tools › Automation is open; also for links that lead to one of them.
import { useNav } from "@/stores/navigation";
import { setSessionValue } from "@/stores/sessionState";

export type AutomationTab = "automation" | "trolls";
export const AUTOMATION_TAB = "automation.tab";

export function openAutomation(tab: AutomationTab) {
  setSessionValue(AUTOMATION_TAB, tab);
  useNav.getState().go("automation");
}
