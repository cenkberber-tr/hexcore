// Hexcore's own tools in champion select, in a window over the draft: the pick advisor (for your
// team, the enemy team and your lane), matchup tips, items for your champion, automation and hidden
// teammates. Opened from the bottom bar's sparkle button.
import { useId } from "react";
import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ShoppingBag, Sparkles, Swords, Users, Zap, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/Modal";
import { XButton } from "@/components/XButton";
import { EASE, FadeSwitch } from "@/components/motion";
import type { Lane } from "@/lib/laneMeta";
import type { ChampSelectSession } from "@/lib/types";
import { useSessionState } from "@/stores/sessionState";
import { useSettings } from "@/stores/settings";
import { t, tk } from "@/i18n";
import { DraftTrolls } from "./DraftTrolls";
import { AUTOMATION_RISK_TEXT, AutomationPanel, useAutomationsOn, type DraftHas } from "../client-tools/AutomationPanel";
import { ItemAdvicePanel } from "../client-tools/ItemAdvicePanel";
import { MatchupTips } from "../client-tools/MatchupTips";
import { PickAdvisor, pickHighlights, TopPicks } from "../client-tools/PickAdvisor";
import { REVEAL_RISK_TEXT, TeamReveal } from "../client-tools/TeamReveal";
import type { PickAdvice } from "../client-tools/usePickAdvice";

type Tab = "advice" | "matchup" | "items" | "automation" | "reveal";
const TABS: { id: Tab; label: string; about: string; icon: LucideIcon }[] = [
  { id: "advice", label: tk("Suggestions"), about: tk("Hexcore's champion picks for both teams and your lane."), icon: Sparkles },
  { id: "matchup", label: tk("Matchup"), about: tk("How to play against each enemy, your lane opponent first."), icon: Swords },
  { id: "items", label: tk("Items"), about: tk("Hexcore's item picks for your champion in this game."), icon: ShoppingBag },
  { id: "automation", label: tk("Automation"), about: tk("What Hexcore does for you here."), icon: Zap },
  { id: "reveal", label: tk("Hidden teammates"), about: tk("Who you are playing with, and their matches."), icon: Users },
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
  against,
  buildMode,
  mapId,
  sample,
  has,
}: {
  open: boolean;
  onClose: () => void;
  session: ChampSelectSession;
  advice: PickAdvice;
  myChampionId: number;
  lockedChampionId: number;
  myLane: Lane | null;
  laneOpponentId?: number;
  /** The enemy the Matchup page opens on; 0 for your lane opponent. */
  against: number;
  buildMode: "ranked" | "aram" | null;
  mapId?: number;
  sample: boolean;
  has: DraftHas;
}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const [tab, setTab] = useSessionState<Tab>("champselect.drawerTab", "advice");
  const here = TABS.find((x) => x.id === tab) ?? TABS[0]!;
  const running = useAutomationsOn();
  // Without them (your pick is made, nothing to suggest yet) the list has the whole width.
  const highlights = pickHighlights(advice).length > 0;
  const risk = tab === "automation" ? AUTOMATION_RISK_TEXT : tab === "reveal" ? REVEAL_RISK_TEXT : null;
  // Searching the team automatically doesn't need the tab open.
  const reveal = useSettings((s) => s.revealTeamNames);
  const search = useSettings((s) => s.autoMultiSearch);
  const searchTeam = reveal && search && !sample && !(open && tab === "reveal");
  return (
    <>
    {searchTeam && (
      <div hidden>
        <TeamReveal inChampSelect session={session} />
      </div>
    )}
      {/* A window of the rune window's size: the timer stays in sight above it. */}
      <Modal open={open} onClose={onClose} label={t("Draft assistant")} className="top-[41px] flex h-[600px] w-[1058px] !max-w-none">
        <nav aria-label={t("Draft assistant")} className="flex w-[222px] shrink-0 flex-col border-r border-gold-5 bg-hex-bg2/60 py-[18px]">
          <h2 className="px-[20px] pb-[14px] font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-gold-1">{t("Draft assistant")}</h2>
          {TABS.map((x) => {
            const active = tab === x.id;
            return (
              <button
                key={x.id}
                type="button"
                aria-current={active || undefined}
                onClick={() => setTab(x.id)}
                className={`group relative flex h-[52px] items-center gap-[12px] px-[20px] text-left transition-colors duration-150 ${active ? "text-gold-1" : "text-grey-1 hover:bg-gold-1/5 hover:text-gold-1"}`}
              >
                {active && <motion.span layoutDependency={0} layoutId={`cs-assistant-rail-${rail}`} transition={{ duration: 0.25, ease: EASE }} className="absolute inset-0 border-l-[3px] border-gold-2 bg-gradient-to-r from-gold-3/25 to-transparent" />}
                <x.icon size={18} className={`relative shrink-0 transition-colors duration-150 ${active ? "text-gold-2" : ""}`} />
                <span className="relative min-w-0 flex-1 font-display text-[14px] font-bold leading-[17px] tracking-[0.03em]">{t(x.label)}</span>
                {x.id === "automation" && running > 0 && (
                  <span title={t("{n} on", { n: running })} className="relative flex h-[20px] min-w-[20px] items-center justify-center rounded-full border border-teal-2/60 bg-teal-5/60 px-[5px] text-[11px] font-bold tabular-nums text-teal-1">
                    {running}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="shrink-0 px-[26px] pb-[14px] pt-[20px]">
            <FadeSwitch id={tab}>
              <h3 className="font-display text-[20px] font-bold leading-[24px] tracking-[0.03em] text-gold-1">{t(here.label)}</h3>
              <p className="mt-[3px] text-[13px] leading-[18px] text-grey-1">{t(here.about)}</p>
            </FadeSwitch>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-[26px] pb-[24px] [scrollbar-gutter:stable]">
            <FadeSwitch id={tab}>
              {risk && (
                <div className="mb-[16px] flex items-start gap-[10px] border border-[#be1e37]/50 bg-[#be1e37]/10 px-[14px] py-[9px] text-[12px] leading-[17px] text-[#e8b4b4]">
                  <AlertTriangle size={15} className="mt-[1px] shrink-0 text-loss" />
                  {t(risk)}
                </div>
              )}
              {tab === "advice" ? (
                <div className={highlights ? "grid grid-cols-[minmax(0,1fr)_250px] items-start gap-[18px]" : ""}>
                  <PickAdvisor advice={advice} />
                  {highlights && <TopPicks advice={advice} />}
                </div>
              ) : tab === "matchup" ? (
                myChampionId > 0 || session.theirTeam.some((p) => p.championId > 0) ? (
                  <MatchupTips key={against} focus={against} myChampionId={myChampionId} enemyIds={session.theirTeam.map((p) => p.championId)} laneOpponentId={advice.isRift ? laneOpponentId : undefined} lane={advice.isRift ? myLane : null} />
                ) : (
                  <Empty>{t("Tips appear once a champion is picked.")}</Empty>
                )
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
                  <Empty>{buildMode ? t("Items appear once you lock in your champion.") : t("This mode has no item builds to suggest.")}</Empty>
                )
              ) : tab === "automation" ? (
                <>
                  <AutomationPanel has={has} />
                  <DraftTrolls session={session} />
                </>
              ) : (
                <TeamReveal inChampSelect={!sample} session={sample ? undefined : session} />
              )}
            </FadeSwitch>
          </div>
        </div>
        <XButton label={t("Close")} size={34} className="!absolute right-[-17px] top-[-17px] z-30" onClick={onClose} />
      </Modal>
    </>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <p className="py-[90px] text-center text-[14px] text-grey-1">{children}</p>;
