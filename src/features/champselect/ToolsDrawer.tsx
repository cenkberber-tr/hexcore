// Hexcore's own tools in champion select, in a drawer over the enemy column: the pick advisor
// (for your team, the enemy team and your lane), matchup tips, items for your champion,
// automation and hidden teammates. Opened from the bottom bar's sparkle button.
import { useId } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, X } from "lucide-react";
import { EASE, FadeSwitch } from "@/components/motion";
import type { Lane } from "@/lib/laneMeta";
import type { ChampSelectSession } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { useSettingOn } from "@/stores/premium";
import { t, tk } from "@/i18n";
import { DraftTrolls } from "./DraftTrolls";
import { AUTOMATION_RISK_TEXT, AutomationPanel } from "../client-tools/AutomationPanel";
import { ItemAdvicePanel } from "../client-tools/ItemAdvicePanel";
import { MatchupTips } from "../client-tools/MatchupTips";
import { PickAdvisor, TopPicks } from "../client-tools/PickAdvisor";
import { REVEAL_RISK_TEXT, TeamReveal } from "../client-tools/TeamReveal";
import type { PickAdvice } from "../client-tools/usePickAdvice";

type Tab = "advice" | "matchup" | "items" | "automation" | "reveal";
const TABS: { id: Tab; label: string }[] = [
  { id: "advice", label: tk("Suggestions") },
  { id: "matchup", label: tk("Matchup") },
  { id: "items", label: tk("Items") },
  { id: "automation", label: tk("Automation") },
  { id: "reveal", label: tk("Hidden teammates") },
];

export function ToolsDrawer({
  open,
  onClose,
  session,
  advice,
  myChampionId,
  lockedChampionId,
  myLane,
  laneOpponentId,
  buildMode,
  mapId,
  sample,
}: {
  open: boolean;
  onClose: () => void;
  session: ChampSelectSession;
  advice: PickAdvice;
  myChampionId: number;
  lockedChampionId: number;
  myLane: Lane | null;
  laneOpponentId?: number;
  buildMode: "ranked" | "aram" | null;
  mapId?: number;
  sample: boolean;
}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const [tab, setTab] = useSessionState<Tab>("champselect.drawerTab", "advice");
  const risk = tab === "automation" ? AUTOMATION_RISK_TEXT : tab === "reveal" ? REVEAL_RISK_TEXT : null;
  // Searching the team automatically doesn't need the tab open.
  const reveal = useSettingOn("revealTeamNames");
  const search = useSettingOn("autoMultiSearch");
  const searchTeam = reveal && search && !sample && !(open && tab === "reveal");
  return (
    <>
    {searchTeam && (
      <div hidden>
        <TeamReveal inChampSelect session={session} />
      </div>
    )}
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: 40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 40, opacity: 0 }}
          transition={{ duration: 0.28, ease: EASE }}
          className="absolute right-0 top-[88px] z-20 flex h-[560px] w-[452px] flex-col border-l border-y border-gold-4 bg-hex-black/[0.97] shadow-[-12px_0_32px_rgba(0,0,0,.55)]"
        >
          <div className="flex h-[36px] shrink-0 items-stretch border-b border-gold-5">
            {TABS.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setTab(x.id)}
                className={`relative flex-1 whitespace-nowrap px-[4px] font-display text-[11px] font-bold uppercase tracking-[0.05em] transition-colors duration-200 ${tab === x.id ? "text-gold-1" : "text-[#a09b8c] hover:text-gold-1"}`}
              >
                {t(x.label)}
                {tab === x.id && <motion.span layoutId={`cs-drawer-rail-${rail}`} transition={{ duration: 0.25, ease: EASE }} className="absolute inset-x-[8px] bottom-0 h-[2px] bg-gold-2" />}
              </button>
            ))}
            <button type="button" onClick={onClose} aria-label={t("Close")} className="flex w-[34px] items-center justify-center text-[#a09b8c] hover:text-gold-1">
              <X size={15} />
            </button>
          </div>
          {risk && (
            <div className="flex shrink-0 items-start gap-[8px] border-b border-gold-5 bg-[#be1e37]/10 px-[12px] py-[7px] text-[11px] leading-[15px] text-[#e8b4b4]">
              <AlertTriangle size={13} className="mt-[1px] shrink-0 text-[#e84057]" />
              {t(risk)}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto p-[12px]">
            <FadeSwitch id={tab}>
              {tab === "advice" ? (
                <div className="flex flex-col gap-[12px]">
                  <TopPicks advice={advice} />
                  <PickAdvisor advice={advice} />
                </div>
              ) : tab === "matchup" ? (
                <MatchupTips myChampionId={myChampionId} enemyIds={session.theirTeam.map((p) => p.championId)} laneOpponentId={advice.isRift ? laneOpponentId : undefined} lane={advice.isRift ? myLane : null} />
              ) : tab === "items" ? (
                lockedChampionId && buildMode ? (
                  <ItemAdvicePanel
                    championId={lockedChampionId}
                    lane={buildMode === "ranked" ? myLane : null}
                    opponentId={buildMode === "ranked" ? laneOpponentId : undefined}
                    mode={buildMode}
                    mapId={mapId ?? (buildMode === "aram" ? 12 : 11)}
                    enemyIds={advice.enemyIds}
                    ddById={advice.ddById}
                  />
                ) : (
                  <p className="py-[24px] text-center text-[12px] text-[#a09b8c]">{buildMode ? t("Items appear once you lock in your champion.") : t("This mode has no item builds to suggest.")}</p>
                )
              ) : tab === "automation" ? (
                <>
                  <AutomationPanel />
                  <DraftTrolls session={session} />
                </>
              ) : (
                <TeamReveal inChampSelect={!sample} session={sample ? undefined : session} />
              )}
            </FadeSwitch>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
    </>
  );
}
