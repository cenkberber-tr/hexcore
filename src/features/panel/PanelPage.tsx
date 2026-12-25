// Hexcore Settings: everything that is Hexcore's own to set up, in one place. Its sections stand on
// the left, each with how it stands now under its name; how Hexcore itself runs (language, updates,
// its place in the client) stays in Settings.
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Flower2, LayoutGrid, Laugh, Palette, Save, Swords, Users, UsersRound, Zap, type LucideIcon } from "lucide-react";
import { english } from "@/components/EnglishWords";
import { FadeSwitch, useTransition } from "@/components/motion";
import { PageHeader } from "@/components/ui";
import { AutomationPage, TurnAllOff, useAutomationsOn } from "@/features/client-tools/AutomationPanel";
import { Item, useFound } from "@/features/settings/parts";
import { themeOf } from "@/lib/themes";
import { useRoseStatus } from "@/lib/rose";
import { useLastBackup } from "@/stores/lastBackup";
import { usePanel, type PanelSection } from "@/stores/panel";
import { useSettings } from "@/stores/settings";
import { useShownTheme } from "@/stores/theme";
import { localeTag, t } from "@/i18n";
import { AccountsSection } from "./AccountsSection";
import { useAccountRows } from "./accountsList";
import { BackupSection } from "./BackupSection";
import { ChampSelectSection, CHAMP_SELECT_SWITCHES } from "./ChampSelectSection";
import { LookSection } from "./LookSection";
import { PANEL_NAV } from "./nav";
import { OverviewSection } from "./OverviewSection";
import { RoseSection } from "./RoseSection";
import { SocialSection } from "./SocialSection";
import { TrollsSection } from "./TrollsSection";

const ICONS: Record<PanelSection, LucideIcon> = {
  overview: LayoutGrid,
  look: Palette,
  automation: Zap,
  champselect: Swords,
  rose: Flower2,
  social: UsersRound,
  trolls: Laugh,
  accounts: Users,
  backup: Save,
};

const SECTIONS: Record<PanelSection, ReactNode> = {
  overview: <OverviewSection />,
  look: <LookSection />,
  automation: (
    <Item id="automation" flush>
      <AutomationPage />
    </Item>
  ),
  champselect: <ChampSelectSection />,
  rose: <RoseSection />,
  social: <SocialSection />,
  trolls: <TrollsSection />,
  accounts: <AccountsSection />,
  backup: <BackupSection />,
};

/** At the right end of a section's head. */
const ACTIONS: Partial<Record<PanelSection, ReactNode>> = { automation: <TurnAllOff /> };

/** How each section stands now, in a word or two. */
function useStanding(): Partial<Record<PanelSection, string>> {
  const theme = useShownTheme();
  const running = useAutomationsOn();
  const draft = useSettings((s) => CHAMP_SELECT_SWITCHES.filter((k) => s[k]).length);
  const discord = useSettings((s) => s.discordRpc);
  const accounts = useAccountRows().length;
  const backup = useLastBackup((s) => s.at);
  const rose = useRoseStatus();
  const count = (n: number) => (n ? t("{n} on", { n }) : t("Off"));
  return {
    look: t(themeOf(theme).name),
    automation: count(running),
    champselect: count(draft),
    rose: rose.connected ? t("Connected") : rose.running ? t("Connecting") : rose.path ? t("Not running") : t("Not installed"),
    social: discord ? t("Discord on") : t("Discord off"),
    accounts: accounts ? t("{n} accounts", { n: accounts }) : t("None yet"),
    backup: backup ? new Date(backup).toLocaleDateString(localeTag(), { day: "numeric", month: "long" }) : t("Never saved"),
  };
}

export default function PanelPage() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const slide = useTransition(0.24);
  const section = usePanel((s) => s.section);
  const setSection = usePanel((s) => s.setSection);
  const here = PANEL_NAV.find((x) => x.id === section)!;
  const standing = useStanding();
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [section]);
  useFound(page, usePanel((s) => s.found));
  return (
    <>
      <PageHeader title={t("Hexcore Settings")} />
      <div className="grid h-[calc(100vh-158px)] min-h-[400px] grid-cols-[206px_minmax(0,1fr)] gap-[24px]">
        <nav aria-label={t("Hexcore Settings")} className="flex min-h-0 flex-col overflow-y-auto border-r border-hex-line [scrollbar-width:none]">
          {PANEL_NAV.map((x) => {
            const active = x.id === section;
            const Icon = ICONS[x.id];
            const how = standing[x.id];
            return (
              <button
                key={x.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setSection(x.id)}
                className={`group relative h-[52px] w-full shrink-0 text-left outline-none transition-colors duration-150 ${active ? "" : "hover:bg-gold-1/[0.04] focus-visible:bg-gold-1/[0.06]"}`}
              >
                {active && <motion.span layoutId={`panel-rail-${rail}`} transition={slide} className="absolute inset-0 border-l-[3px] border-gold-2 bg-gradient-to-r from-gold-3/25 to-transparent" />}
                <Icon size={18} strokeWidth={1.9} className={`absolute left-[18px] top-[17px] transition-colors duration-150 ${active ? "text-gold-2" : "text-[#a09b8c] group-hover:text-gold-1"}`} />
                <span className={`absolute left-[50px] right-[8px] truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.03em] transition-colors duration-150 ${how ? "top-[9px]" : "top-[17px]"} ${active ? "text-gold-1" : "text-gold-soft group-hover:text-gold-1"}`}>{english(t(x.label))}</span>
                {how && <span className={`absolute left-[50px] right-[8px] top-[27px] truncate text-[11px] leading-[15px] transition-colors duration-150 ${active ? "text-gold-3" : "text-[#7c776b]"}`}>{how}</span>}
              </button>
            );
          })}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-col">
          {/* Its right end over the content's, not over the scrollbar. */}
          <header className="flex shrink-0 items-start justify-between gap-[20px] pb-[16px] pr-[18px]">
            <FadeSwitch id={section} className="min-w-0">
              <h1 className="font-display text-[22px] font-bold leading-[26px] tracking-[0.03em] text-gold-1">{english(t(here.label))}</h1>
              <p className="mt-[2px] text-[13px] leading-[18px] text-[#a09b8c]">{t(here.about)}</p>
            </FadeSwitch>
            {ACTIONS[section]}
          </header>
          <div ref={page} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-[12px] pr-[10px] [scrollbar-gutter:stable]">
            <FadeSwitch id={section}>{SECTIONS[section]}</FadeSwitch>
          </div>
        </div>
      </div>
    </>
  );
}
