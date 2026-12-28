// Tools › Automation: everything that works by itself, side by side with room to set it up, and the
// pranks on friends as a part of their own. The same switches are in Settings › Automation, as one
// list, and in champion select, where only what the mode has shows (features/client-tools/AutomationPanel).
import { FadeSwitch } from "@/components/motion";
import { PageHeader, Tabs } from "@/components/ui";
import { AutomationBoard, TurnAllOff } from "@/features/client-tools/AutomationPanel";
import { TrollsPanel } from "@/features/trolls/TrollsPanel";
import { useSessionState } from "@/stores/sessionState";
import { AUTOMATION_TAB, type AutomationTab } from "./tab";
import { t } from "@/i18n";

export default function AutomationToolsPage() {
  const [tab, setTab] = useSessionState<AutomationTab>(AUTOMATION_TAB, "automation");
  return (
    <div className="flex flex-col gap-[16px]">
      <PageHeader title={t("Automation")} />
      <div className="flex h-[36px] items-center justify-between gap-[20px]">
        <Tabs
          tabs={[
            { id: "automation", label: t("Automatic actions") },
            { id: "trolls", label: t("Prank-o-Matic") },
          ]}
          value={tab}
          onChange={setTab}
        />
        {tab === "automation" && <TurnAllOff />}
      </div>
      <FadeSwitch id={tab}>{tab === "automation" ? <AutomationBoard /> : <TrollsPanel />}</FadeSwitch>
    </div>
  );
}
