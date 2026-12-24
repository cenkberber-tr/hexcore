// The Hexcore Panel: everything that is Hexcore's own to set up, in one place. Its sections stand on the
// left; how Hexcore itself runs (language, updates, its place in the client) stays in Settings.
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { english } from "@/components/EnglishWords";
import { FadeSwitch, useTransition } from "@/components/motion";
import { PageHeader } from "@/components/ui";
import { AutomationPage } from "@/features/client-tools/AutomationPanel";
import { DiscordParts } from "@/features/discord/DiscordParts";
import { ChampSelectPanels, InvitesPanel, NotificationsPanel, PrivacyPanel } from "@/features/settings/GameTabs";
import { Item, Page, useFound } from "@/features/settings/parts";
import type { PanelSection } from "@/lib/features";
import { usePanel } from "@/stores/panel";
import { useIsPremium, usePremium } from "@/stores/premium";
import { t } from "@/i18n";
import { AccountsSection } from "./AccountsSection";
import { AdminSection } from "./AdminSection";
import { BackupSection } from "./BackupSection";
import { FriendColorsPanel } from "./FriendColorsPanel";
import { LookSection } from "./LookSection";
import { PANEL_NAV } from "./nav";
import { PremiumSection } from "./PremiumSection";

const SECTIONS: Record<PanelSection, ReactNode> = {
  premium: <PremiumSection />,
  look: <LookSection />,
  automation: (
    <Item id="automation" flush>
      <AutomationPage />
    </Item>
  ),
  champselect: (
    <Page>
      <ChampSelectPanels />
    </Page>
  ),
  social: (
    <Page>
      <DiscordParts />
      <div className="grid grid-cols-2 items-start gap-4">
        <Page>
          <InvitesPanel />
          <PrivacyPanel />
        </Page>
        <Page>
          <NotificationsPanel />
          <FriendColorsPanel />
        </Page>
      </div>
    </Page>
  ),
  accounts: <AccountsSection />,
  backup: <BackupSection />,
  admin: <AdminSection />,
};

export default function PanelPage() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const slide = useTransition(0.24);
  const admin = usePremium((s) => s.admin);
  const premium = useIsPremium();
  const chosen = usePanel((s) => s.section);
  const setSection = usePanel((s) => s.setSection);
  const section = chosen === "admin" && !admin ? "premium" : chosen;
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [section]);
  useFound(page, usePanel((s) => s.found));
  // Whether a code still counts is asked again when the panel opens.
  useEffect(() => void usePremium.getState().refresh(), []);
  return (
    <>
      <PageHeader title={t("Hexcore Panel")} />
      <div className="grid h-[calc(100vh-158px)] min-h-[400px] grid-cols-[164px_minmax(0,1fr)] gap-[16px]">
        <nav className="flex flex-col border-r border-hex-line pr-[8px]">
          {PANEL_NAV.filter((x) => !x.admin || admin).map((x) => {
            const active = x.id === section;
            return (
              <button
                key={x.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setSection(x.id)}
                className={`relative flex h-[36px] w-full items-center text-left font-display text-[13px] font-bold uppercase tracking-[0.025em] transition-[color,background-color,padding] duration-150 ${active ? "pl-[19px] text-gold-1" : "pl-[14px] text-gold-soft hover:bg-[#1e2328] hover:text-gold-1"} ${x.admin ? "mt-auto" : ""}`}
              >
                {active && <motion.span layoutId={`panel-rail-${rail}`} transition={slide} className="absolute inset-y-0 left-0 w-[3px] bg-gold-2" />}
                <span className="min-w-0 flex-1 truncate">{english(t(x.label))}</span>
                {x.id === "premium" && <span aria-hidden className={`mr-[8px] h-[7px] w-[7px] rotate-45 border transition-colors duration-200 ${premium ? "border-gold-2 bg-gold-2" : "border-gold-4"}`} />}
              </button>
            );
          })}
        </nav>
        <div ref={page} className="min-h-0 min-w-0 overflow-y-auto overflow-x-hidden pr-[8px] [scrollbar-gutter:stable]">
          <FadeSwitch id={section}>{SECTIONS[section]}</FadeSwitch>
        </div>
      </div>
    </>
  );
}
