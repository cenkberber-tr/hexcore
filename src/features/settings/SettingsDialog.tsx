// Settings, as a dialog over the page: the one place for everything that can be set. Three tabs on top
// (Hexcore, the client, the game), the open one's sections on the left; the client's keep its names and
// order. The search box looks through all three. Every change applies at once. What is where:
// settingsIndex.ts.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { Search, X } from "lucide-react";
import { ConfirmDialog, Tabs } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { FadeSwitch, useTransition } from "@/components/motion";
import { AutomationPage, TurnAllOff } from "@/features/client-tools/AutomationPanel";
import { BackupSection } from "@/features/panel/BackupSection";
import { ChampSelectSection } from "@/features/panel/ChampSelectSection";
import { LookSection } from "@/features/panel/LookSection";
import { RoseSection } from "@/features/panel/RoseSection";
import { SocialSection } from "@/features/panel/SocialSection";
import { VoiceSettingsTab } from "@/features/voice/VoiceSettingsTab";
import { CLIENT_HOST } from "@/host/clientHost";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri, subscribe } from "@/lib/lcu";
import type { CurrentSummoner } from "@/lib/types";
import { isInside, useAttachment } from "@/stores/attachment";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { useSettings, type WindowSize } from "@/stores/settings";
import { useSettingsDialog, type SettingsSection } from "@/stores/settingsDialog";
import { useUpdateReady } from "@/stores/update";
import { t } from "@/i18n";
import { AppSection } from "./AppTabs";
import { ResetContext } from "./clientParts";
import { Item, useFound } from "./parts";
import { BlockListPage, ChatPage, GeneralPage, NotificationsPage, SoundPage } from "./ClientPages";
import { GameplayPage, GameSoundPage, HotkeysPage, InterfacePage, ReplaysPage } from "./GamePages";
import { GameProfilesPage } from "./GameProfilesPage";
import { ReportSection } from "./ReportSection";
import { NAV, PLACES, searchSettings, SETTINGS, type NavGroup, type NavItem, type SettingEntry } from "./settingsIndex";
import { UpdatesSection } from "./UpdatesSection";

const LISTED = SETTINGS.filter((e) => !(e.ownWindow && CLIENT_HOST));
const PAGES: Record<SettingsSection, ReactNode> = {
  look: <LookSection />,
  automation: (
    <Item id="automation" flush>
      <AutomationPage />
    </Item>
  ),
  champselect: <ChampSelectSection />,
  social: <SocialSection />,
  accounts: <BackupSection />,
  rose: <RoseSection />,
  app: <AppSection />,
  updates: <UpdatesSection />,
  report: <ReportSection />,
  general: <GeneralPage />,
  notifications: <NotificationsPage />,
  chat: <ChatPage />,
  sound: <SoundPage />,
  voice: <VoiceSettingsTab />,
  blocked: <BlockListPage />,
  hotkeys: <HotkeysPage />,
  gameSound: <GameSoundPage />,
  interface: <InterfacePage />,
  gameplay: <GameplayPage />,
  replays: <ReplaysPage />,
  gameProfiles: <GameProfilesPage />,
};

/** Which sections can be opened now: the client's need it open, most of them signed in. */
function useAvailable(): (it: NavItem) => boolean {
  const connected = useIsConnected();
  const { data: me, error } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { retry: false, keep: true, refetchOn: ["/lol-summoner/v1/current-summoner"] });
  // Not asked yet isn't signed out: the section that was opened waits for the answer.
  const signedIn = connected && (!!me || error === null);
  return (it) => (it.needs === "login" ? signedIn : it.needs === "client" ? connected : true);
}

function SearchBox({ query, onQuery, onEnter }: { query: string; onQuery: (q: string) => void; onEnter: () => void }) {
  return (
    <label className="flex h-[32px] min-w-0 flex-1 items-center gap-[8px] border border-grey-3 bg-hex-black/60 px-[10px] text-grey-muted transition-colors focus-within:border-gold-3 hover:border-gold-5">
      <Search size={15} className="shrink-0" />
      <input
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onEnter()}
        placeholder={t("Search all settings")}
        aria-label={t("Search all settings")}
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-grey-1 outline-none placeholder:text-grey-faint"
      />
      {query && (
        <button type="button" className="shrink-0 transition-colors hover:text-gold-1" onClick={() => onQuery("")} aria-label={t("Clear")}>
          <X size={14} />
        </button>
      )}
    </label>
  );
}

function Results({ list, onPick }: { list: SettingEntry[]; onPick: (e: SettingEntry) => void }) {
  if (!list.length) return <p className="py-3 text-[13px] text-grey-faint">{t("No settings found")}</p>;
  return (
    <div className="divide-y divide-hex-line border-y border-hex-line">
      {list.map((e) => {
        const at = PLACES.find((p) => p.id === e.section)!;
        return (
          <button key={e.id} type="button" onClick={() => onPick(e)} className="flex min-h-[44px] w-full items-center justify-between gap-6 px-3 py-[8px] text-left transition-colors duration-150 hover:bg-gold-1/[0.04]">
            <span className="text-[14px] text-gold-1">{t(e.label)}</span>
            <span className="shrink-0 text-[12px] text-grey-faint">{`${t(at.group)} › ${t(at.label)}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A new version waits: beside Updates here, and on the gear. */
export const UpdateDot = ({ className = "" }: { className?: string }) => <span aria-hidden className={`h-[7px] w-[7px] shrink-0 rotate-45 bg-teal-2 ${className}`} />;

/** Out of the client or back into it, under the sections of every tab. */
function AttachButton({ onKeys }: { onKeys: () => void }) {
  const keys = useSettings((s) => s.attachKeys);
  const { state, busy, read, toggle } = useAttachment();
  useEffect(() => void read(), [read]);
  return (
    <div className="shrink-0 border-t border-hex-line p-[14px]">
      <button type="button" className="lol-btn-ghost lol-btn-sm w-full justify-center whitespace-nowrap !px-[6px]" disabled={!state || busy} onClick={() => void toggle()}>
        {state && !isInside(state) ? t("Attach to the client") : t("Detach from the client")}
      </button>
      {/* Under it: beside the words there is no room, in English least of all. */}
      <p className="mt-[8px] text-center text-[11px] leading-[14px] text-grey-2">{t("Shortcut: {keys}", { keys })}</p>
      <button type="button" className="mx-auto mt-[3px] block text-[11px] leading-[14px] text-gold-3 underline-offset-2 transition-colors hover:text-gold-1 hover:underline" onClick={onKeys}>
        {t("Change the shortcut")}
      </button>
    </div>
  );
}

function SectionNav({ group, current, faded, available, onPick }: { group: NavGroup; current: SettingsSection; faded: boolean; available: (it: NavItem) => boolean; onPick: (id: SettingsSection) => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const slide = useTransition(0.24);
  const update = useUpdateReady();
  return (
    <nav aria-label={t(group.group)}>
      {group.items.map((it) => {
        const active = it.id === current && !faded;
        const off = !available(it);
        return (
          <button
            key={it.id}
            type="button"
            disabled={off}
            aria-current={active ? "page" : undefined}
            title={off ? (it.needs === "login" ? t("Opens once you're signed in to the client.") : t("Opens while the client is open.")) : undefined}
            onClick={() => onPick(it.id)}
            className={`relative h-[40px] w-full text-left font-display text-[14px] font-bold tracking-[0.025em] transition-colors duration-150 disabled:opacity-35 ${active ? "text-gold-1" : "text-gold-soft enabled:hover:bg-gold-1/[0.04] enabled:hover:text-gold-1"}`}
          >
            {active && <motion.span layoutDependency={0} layoutId={`settings-nav-rail-${rail}`} transition={slide} className="absolute inset-0 border-l-[3px] border-gold-2 bg-gold-1/[0.06]" />}
            <span className="relative flex items-center gap-[10px] pl-[20px] pr-[10px]">
              <span className="truncate">{t(it.label)}</span>
              {it.id === "updates" && update && <UpdateDot />}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

export function SettingsDialog() {
  const open = useSettingsDialog((s) => s.open);
  const wanted = useSettingsDialog((s) => s.section);
  const hide = useSettingsDialog((s) => s.hide);
  const setSection = useSettingsDialog((s) => s.setSection);
  const resetHexcore = useSettings((s) => s.reset);
  const available = useAvailable();
  const [query, setQuery] = useState("");
  const results = searchSettings(query, LISTED).filter((e) => available(PLACES.find((p) => p.id === e.section)!));
  const searching = query.trim() !== "";
  const page = useRef<HTMLDivElement>(null);
  // Every page starts at its top; a setting found by the search scrolls to itself after this.
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [wanted, query]);
  useFound(page, useSettingsDialog((s) => s.found));
  useEffect(() => {
    if (!open) return;
    setQuery("");
    if (isTauri()) void subscribe(["/lol-settings", "/lol-game-settings"]).catch(() => undefined);
  }, [open]);
  const group = NAV.find((g) => g.items.some((it) => it.id === wanted))!;
  const current = group.items.find((it) => it.id === wanted)!;
  const reachable = available(current);
  // The client's sections go with it: Hexcore's own are always there.
  useEffect(() => {
    if (open && !reachable) setSection("look");
  }, [open, reachable, setSection]);
  // Each tab comes back to the section it was left on.
  const left = useRef<Partial<Record<string, SettingsSection>>>({});
  left.current[group.group] = wanted;
  const go = (id: SettingsSection) => {
    setQuery("");
    setSection(id);
  };
  const openTab = (name: string) => {
    const to = NAV.find((g) => g.group === name)!;
    const last = to.items.find((it) => it.id === left.current[name] && available(it));
    const first = last ?? to.items.find(available);
    if (first) go(first.id);
    else notify.info(t("Sign in to the client first"), t("These settings are the client's own: they open once you're signed in."));
  };
  const pick = (e: SettingEntry) => {
    setQuery("");
    useSettingsDialog.getState().find(e.section, e.id);
  };
  const resetPage = useRef<(() => unknown) | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // After Hexcore's own defaults are restored the app reloads when the dialog closes (as F5 does),
  // so every restored setting takes effect, not just the ones that apply live.
  const [reloadOnClose, setReloadOnClose] = useState(false);
  const close = () => {
    hide();
    if (reloadOnClose) {
      setReloadOnClose(false);
      // After the dialog's closing animation and the settings file write.
      window.setTimeout(() => window.location.reload(), 350);
    }
  };
  const ours = group === NAV[0];
  function restore() {
    setConfirmReset(false);
    if (!ours) {
      void resetPage.current?.();
      return;
    }
    resetHexcore();
    // The window size is the one setting the store can't apply by itself.
    const size = useSettings.getState().windowSize;
    if (isTauri())
      void invoke<WindowSize>("window_set_size", { size })
        .then((used) => useSettings.getState().set("windowSize", used))
        .catch(() => undefined);
    setReloadOnClose(true);
    notify.success(t("Settings restored to their defaults"));
  }
  return (
    <Modal open={open} onClose={close} label={t("Settings")} className="flex h-[640px] max-h-[calc(100vh-48px)] w-[1040px] max-w-[calc(100vw-48px)] flex-col">
      <header className="flex h-[60px] shrink-0 items-center gap-[36px] border-b border-gold-5/60 pl-[24px] pr-[18px]">
        <Tabs className="h-full shrink-0 items-end !flex-nowrap !gap-x-7 !border-b-0 [&>button]:h-[44px] [&>button]:!text-[14px]" tabs={NAV.map((g) => ({ id: g.group, label: t(g.group) }))} value={searching ? "" : group.group} onChange={openTab} />
        <SearchBox query={query} onQuery={setQuery} onEnter={() => results[0] && pick(results[0])} />
        <button type="button" onClick={close} aria-label={t("Close")} title={t("Close")} className="shrink-0 p-1 text-grey-1 transition-colors hover:text-gold-1">
          <X size={20} />
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-[212px] shrink-0 flex-col border-r border-hex-line">
          <div className="min-h-0 flex-1 overflow-y-auto py-[14px]">
            <FadeSwitch id={group.group}>
              <SectionNav group={group} current={wanted} faded={searching} available={available} onPick={go} />
            </FadeSwitch>
          </div>
          <AttachButton
            onKeys={() => {
              setQuery("");
              useSettingsDialog.getState().find("app", "attachKeys");
            }}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col pl-[26px]">
          <div className="flex h-[74px] shrink-0 items-center justify-between gap-[20px] pr-[28px]">
            <FadeSwitch id={searching ? "search" : wanted} className="min-w-0">
              <h2 className="font-display text-[20px] font-bold leading-[24px] tracking-[0.03em] text-gold-1">{searching ? t("Search results") : t(current.label)}</h2>
              {!searching && current.about && <p className="mt-[2px] truncate text-[12px] leading-[17px] text-grey-muted">{t(current.about)}</p>}
            </FadeSwitch>
            {!searching && wanted === "automation" && <TurnAllOff />}
            {!searching && !current.noReset && (
              <button type="button" className="lol-btn-ghost lol-btn-sm shrink-0" onClick={() => setConfirmReset(true)}>
                {t("Restore defaults")}
              </button>
            )}
          </div>
          <ResetContext.Provider value={resetPage}>
            <div ref={page} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-[24px] pr-[18px] [scrollbar-gutter:stable]">
              <FadeSwitch id={searching ? "search" : wanted}>{searching ? <Results list={results} onPick={pick} /> : reachable ? PAGES[wanted] : null}</FadeSwitch>
            </div>
          </ResetContext.Provider>
        </div>
      </div>
      <ConfirmDialog open={confirmReset} title={t("Restore default settings?")} confirmLabel={t("Restore defaults")} danger onCancel={() => setConfirmReset(false)} onConfirm={restore}>
        {ours
          ? t("Look, champion select, social and app settings go back to how they were at install. Automation, saved accounts, presets, favorites and match data are kept.")
          : t("Every setting on this page goes back to its default in the client.")}
      </ConfirmDialog>
    </Modal>
  );
}
