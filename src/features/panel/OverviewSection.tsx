// Hexcore Panel › Overview: where Hexcore runs, what is on now, and the switches and themes people
// change most, a click away. Everything here is also in its own section.
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { AlertTriangle, EyeOff, Gem, ImageIcon, Pipette, Radio, ScrollText, Sparkles, UserRoundSearch, Wand2, Wind, Zap, type LucideIcon } from "lucide-react";
import { AppLogo } from "@/components/layout/AppLogo";
import { PremiumOnly } from "@/components/Premium";
import { CLIENT_HOST } from "@/host/clientHost";
import { useAutomationsOn } from "@/features/client-tools/AutomationPanel";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri } from "@/lib/lcu";
import type { FeatureId, PanelSection } from "@/lib/features";
import { THEMES, themeOf } from "@/lib/themes";
import type { CurrentSummoner } from "@/lib/types";
import { useAutomation } from "@/stores/automation";
import { useConnection } from "@/stores/connection";
import { openPanel, usePanel } from "@/stores/panel";
import { useIsPremium, usePremium } from "@/stores/premium";
import { isOpen } from "@/lib/features";
import { useSettings } from "@/stores/settings";
import { useGeneralTheme } from "@/stores/theme";
import { t } from "@/i18n";
import { AccountThemeNote, ThemeSwatch } from "./LookSection";
import { Group } from "./ui";

const goTo = (section: PanelSection) => usePanel.getState().setSection(section);

/** One figure of the head; a click opens the section it belongs to. */
function Figure({ icon: Icon, label, value, lit, onClick }: { icon: LucideIcon; label: string; value: string; lit?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group relative h-[64px] w-[124px] border-l border-gold-5/70 text-left outline-none transition-colors duration-150 hover:bg-gold-1/[0.04] focus-visible:bg-gold-1/[0.06]">
      <span className="absolute left-[14px] right-[8px] top-[12px] flex items-center gap-[6px] text-[11px] leading-[14px] text-[#a09b8c]">
        <Icon size={13} className={lit ? "text-gold-2" : ""} /> <span className="truncate">{label}</span>
      </span>
      <span className={`absolute left-[14px] right-[8px] top-[33px] truncate font-display text-[16px] font-bold leading-[20px] ${lit ? "text-gold-1" : "text-grey-1"}`}>{value}</span>
    </button>
  );
}

function Head() {
  const [version, setVersion] = useState("");
  useEffect(() => {
    if (isTauri()) void getVersion().then(setVersion).catch(() => undefined);
  }, []);
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const hidden = useSettings((s) => s.hideAccountInfo);
  const premium = useIsPremium();
  const running = useAutomationsOn();
  const discord = useSettings((s) => s.discordRpc);
  return (
    <section className="relative flex h-[116px] items-center gap-[18px] overflow-hidden border border-gold-5 bg-hex-black pl-[20px]">
      <span aria-hidden className="absolute inset-0 bg-[radial-gradient(46%_150%_at_8%_60%,rgb(var(--teal-4)/0.42),transparent),radial-gradient(50%_160%_at_100%_0%,rgb(var(--gold-3)/0.18),transparent)]" />
      <span className="relative shrink-0">
        <AppLogo size={70} />
      </span>
      <div className="relative min-w-0 flex-1">
        <h2 className="flex items-baseline gap-[9px] font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.08em] text-gold-1">
          Hexcore {version && <span className="text-[13px] tracking-[0.04em] text-gold-3">{version}</span>}
        </h2>
        <p className="mt-[5px] flex items-center gap-[7px] text-[13px] leading-[18px] text-[#a09b8c]">
          <span aria-hidden className={`h-[7px] w-[7px] shrink-0 rotate-45 transition-colors duration-200 ${connected ? "bg-[#0acb6c]" : "bg-grey-3"}`} />
          <span className="truncate">
            {connected ? (CLIENT_HOST ? t("Inside the client") : t("Connected to the client")) : t("The client is closed")}
            {me && connected && (
              <>
                {" · "}
                <span className={hidden ? "blur-[5px]" : ""}>
                  {me.gameName}#{me.tagLine}
                </span>
              </>
            )}
          </span>
        </p>
      </div>
      <div className="relative flex shrink-0 self-center">
        <Figure icon={Zap} label={t("Automation")} value={running ? t("{n} on", { n: running }) : t("Off")} lit={running > 0} onClick={() => goTo("automation")} />
        <Figure icon={Radio} label="Discord" value={discord ? t("On") : t("Off")} lit={discord} onClick={() => goTo("social")} />
        <Figure icon={Gem} label={t("Premium")} value={premium ? t("On") : t("Off")} lit={premium} onClick={() => goTo("premium")} />
      </div>
    </section>
  );
}

interface Quick {
  icon: LucideIcon;
  label: string;
  /** The feature it stands on: gone with it when it is off. */
  feature?: FeatureId;
  on: boolean;
  set: (on: boolean) => void;
  /** Leans on Riot's rules: the line under the switches is about these. */
  risky?: boolean;
}

function Tile({ q }: { q: Quick }) {
  // Placed, not stretched: the client's browser doesn't stretch what is in a button.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={q.on}
      aria-label={q.label}
      onClick={() => q.set(!q.on)}
      className={`relative h-[86px] min-w-0 border text-left outline-none transition-colors duration-200 focus-visible:border-gold-2 ${q.on ? "border-gold-3 bg-gradient-to-br from-gold-6 to-gold-6/20" : "border-hex-line bg-hex-panel/80 hover:border-gold-5"}`}
    >
      <q.icon size={20} strokeWidth={1.8} className={`absolute left-[14px] top-[14px] transition-colors duration-200 ${q.on ? "text-gold-1" : "text-[#a09b8c]"}`} />
      <span className={`absolute right-[12px] top-[15px] flex items-center gap-[6px] text-[11px] font-bold leading-[16px] transition-colors duration-200 ${q.on ? "text-gold-2" : "text-grey-2"}`}>
        {q.on ? t("On") : t("Off")}
        <span aria-hidden className={`h-[7px] w-[7px] rotate-45 border transition-colors duration-200 ${q.on ? "border-gold-2 bg-gold-2" : "border-grey-3"}`} />
      </span>
      <span className={`absolute bottom-[10px] left-[14px] right-[10px] line-clamp-2 text-[13px] leading-[16px] transition-colors duration-200 ${q.on ? "text-gold-1" : "text-grey-1"}`}>
        {q.label}
      </span>
    </button>
  );
}

function QuickSwitches() {
  const a = useAutomation();
  const s = useSettings();
  const access = usePremium();
  const all: Quick[] = [
    { icon: Zap, label: t("Auto-accept matches"), feature: "autoAccept", on: a.autoAccept, set: (v) => a.set({ autoAccept: v }), risky: true },
    { icon: Sparkles, label: t("Auto runes"), feature: "autoRunes", on: a.autoRunes, set: (v) => a.set({ autoRunes: v }), risky: true },
    { icon: Wand2, label: t("Auto summoner spells"), feature: "autoSpells", on: a.autoSpells, set: (v) => a.set({ autoSpells: v }), risky: true },
    { icon: UserRoundSearch, label: t("Show hidden teammates"), feature: "revealTeamNames", on: s.revealTeamNames, set: (v) => s.set("revealTeamNames", v), risky: true },
    { icon: Radio, label: t("Discord Presence"), feature: "discordRpc", on: s.discordRpc, set: (v) => s.set("discordRpc", v) },
    { icon: Wind, label: t("Animated background"), on: s.backgroundVideo, set: (v) => s.set("backgroundVideo", v) },
    { icon: ImageIcon, label: t("The client's own backgrounds"), on: s.clientBackgrounds, set: (v) => s.set("clientBackgrounds", v) },
    { icon: EyeOff, label: t("Hide account info"), on: s.hideAccountInfo, set: (v) => s.set("hideAccountInfo", v) },
  ];
  const shown = all.filter((q) => !q.feature || isOpen(access, q.feature));
  return (
    <Group
      title={t("Quick switches")}
      note={
        shown.some((q) => q.risky) && (
          <span className="flex items-start gap-[8px]">
            <AlertTriangle size={14} className="mt-[1px] shrink-0 text-loss" />
            {t("Automation and hidden teammates act or show more than Riot offers: your account could be penalized. Use them at your own risk.")}
          </span>
        )
      }
    >
      <div className="grid grid-cols-4 gap-[10px]">
        {shown.map((q) => (
          <Tile key={q.label} q={q} />
        ))}
      </div>
    </Group>
  );
}

function ThemeStrip() {
  const theme = useGeneralTheme();
  const set = useSettings((s) => s.set);
  const own = themeOf(theme).id.startsWith("#");
  return (
    <Group
      title={t("Theme")}
      actions={
        <button type="button" onClick={() => goTo("look")} className="flex shrink-0 items-center gap-[6px] text-[12px] text-grey-1 transition-colors duration-150 hover:text-gold-1">
          <ScrollText size={13} /> {t("All of Look")}
        </button>
      }
    >
      <PremiumOnly id="themes">
        <div className="grid grid-cols-8 gap-[10px]">
          {/* The ready ones, then your own colour, or the way to choose one. */}
          {[...THEMES.map((x) => x.id), ...(own ? [theme] : [])].map((id) => {
            const on = themeOf(theme).id === id;
            const name = t(themeOf(id).name);
            return (
              <button key={id} type="button" aria-pressed={on} aria-label={name} title={name} onClick={() => set("theme", id)} className={`relative h-[50px] overflow-hidden border outline-none transition-colors duration-150 focus-visible:border-gold-1 ${on ? "border-gold-2" : "border-hex-line2 hover:border-gold-4"}`}>
                <ThemeSwatch choice={id} />
              </button>
            );
          })}
          {!own && (
            <button type="button" aria-label={t("Your own colour")} title={t("Your own colour")} onClick={() => openPanel("look", "theme")} className="relative h-[50px] border border-dashed border-gold-5 text-gold-3 outline-none transition-colors duration-150 hover:border-gold-3 hover:text-gold-1 focus-visible:border-gold-1">
              <Pipette size={17} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
            </button>
          )}
        </div>
        <AccountThemeNote />
      </PremiumOnly>
    </Group>
  );
}

export function OverviewSection() {
  return (
    <div className="flex flex-col gap-[22px]">
      <Head />
      <QuickSwitches />
      <ThemeStrip />
    </div>
  );
}

