// Settings, as a dialog over the page and laid out as the client's: the client's own sections on the
// left with Hexcore's under them at the bottom, "<group> / <section>" on top with Restore Defaults,
// OK on the bottom edge. A search box over the sections finds any setting. Every change applies at
// once; OK only closes the dialog. What is where: settingsIndex.ts.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, Search, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { FadeSwitch, useTransition } from "@/components/motion";
import { VoiceSettingsTab } from "@/features/voice/VoiceSettingsTab";
import { CLIENT_HOST } from "@/host/clientHost";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri, subscribe } from "@/lib/lcu";
import type { CurrentSummoner } from "@/lib/types";
import { useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { openPanel } from "@/stores/panel";
import type { PanelSection } from "@/stores/panel";
import { useSettings, type WindowSize } from "@/stores/settings";
import { useSettingsDialog, type SettingsSection } from "@/stores/settingsDialog";
import { t } from "@/i18n";
import { ResetContext } from "./clientParts";
import { useFound } from "./parts";
import { BlockListPage, ChatPage, GeneralPage, NotificationsPage, SoundPage } from "./ClientPages";
import { GameplayPage, GameSoundPage, HotkeysPage, InterfacePage, ReplaysPage } from "./GamePages";
import { DataPage, HexcorePage } from "./HexcorePages";
import { CLIENT_NAV, HEXCORE_NAV, NAV, PLACES, searchSettings, SETTINGS, type NavGroup, type NavItem, type SettingEntry } from "./settingsIndex";

const LISTED = SETTINGS.filter((e) => !(e.ownWindow && CLIENT_HOST));
const SECTIONS = NAV.flatMap((g) => g.items.map((it) => ({ ...it, group: g.group })));
const HEXCORE = new Set<SettingsSection>(HEXCORE_NAV.items.map((i) => i.id));
const PAGES: Record<SettingsSection, ReactNode> = {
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
  hexcore: <HexcorePage />,
  data: <DataPage />,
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
    <label className="flex h-[28px] shrink-0 items-center gap-[6px] border border-grey-3 bg-hex-black/60 px-[8px] text-grey-muted transition-colors focus-within:border-gold-3 hover:border-gold-5">
      <Search size={14} className="shrink-0" />
      <input
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onEnter()}
        placeholder={t("Search settings")}
        aria-label={t("Search settings")}
        spellCheck={false}
        className="min-w-0 flex-1 bg-transparent text-[12px] text-grey-1 outline-none placeholder:text-grey-faint"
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
    <div className="lol-panel divide-y divide-hex-line">
      {list.map((e) => {
        const at = PLACES.find((p) => p.id === e.section)!;
        return (
          <button key={e.id} type="button" onClick={() => onPick(e)} className="block w-full px-5 py-[10px] text-left transition-colors duration-150 hover:bg-gold-5/20">
            <span className="block text-[13px] text-gold-1">{t(e.label)}</span>
            <span className="block text-[12px] text-grey-faint">{`${t(at.group)} › ${t(at.label)}`}</span>
          </button>
        );
      })}
    </div>
  );
}

function SectionNav({ faded, available, onPick }: { faded: boolean; available: (it: NavItem) => boolean; onPick: () => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const section = useSettingsDialog((s) => s.section);
  const setSection = useSettingsDialog((s) => s.setSection);
  const slide = useTransition(0.24);
  const list = useRef<HTMLDivElement>(null);
  // A section opened from the search or another page comes into view.
  useEffect(() => {
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [section]);
  const group = (g: NavGroup) => (
    <div key={g.group} className="[&+&]:mt-[16px]">
      <div className="mb-[8px] ml-[18px] text-[12px] leading-[16px] text-[#a09b8c]">{t(g.group)}</div>
      {g.items.map((it) => {
        const active = it.id === section && !faded;
        const off = !available(it);
        return (
          <button
            key={it.id}
            type="button"
            disabled={off}
            aria-current={active ? "page" : undefined}
            title={off ? (it.needs === "login" ? t("Opens once you're signed in to the client.") : t("Opens while the client is open.")) : undefined}
            onClick={() => {
              onPick();
              setSection(it.id);
            }}
            className={`relative flex h-[30px] w-full items-center text-left font-display text-[12px] font-bold uppercase tracking-[0.025em] transition-[color,background-color,opacity,padding] duration-150 disabled:opacity-35 ${
              active ? "pl-[19px] text-gold-1" : "pl-[14px] text-gold-soft enabled:hover:bg-[#1e2328] enabled:hover:text-gold-1"
            }`}
          >
            {active && <motion.span layoutId={`settings-nav-rail-${rail}`} transition={slide} className="absolute inset-y-0 left-0 w-[3px] bg-gold-2" />}
            <span className="truncate">{t(it.label)}</span>
          </button>
        );
      })}
    </div>
  );
  return (
    <nav className="flex min-h-0 flex-1 flex-col">
      <motion.div ref={list} layoutScroll className="min-h-0 flex-1 overflow-y-auto py-[14px] [scrollbar-gutter:stable]">
        {CLIENT_NAV.map(group)}
      </motion.div>
      <div className="ml-[10px] mr-[8px] shrink-0 border-t border-[#1e282d] pt-[10px] [&>div]:-ml-[10px]">
        {group(HEXCORE_NAV)}
        {/* The rest of Hexcore's own settings have a page of their own. */}
        <button type="button" onClick={() => openPanel()} className="group -ml-[10px] flex h-[30px] w-[calc(100%+18px)] items-center gap-[6px] pl-[14px] text-left font-display text-[12px] font-bold uppercase tracking-[0.025em] text-gold-soft transition-colors duration-150 hover:bg-[#1e2328] hover:text-gold-1">
          <span className="truncate">{t("Hexcore Settings")}</span>
          <ArrowUpRight size={13} className="shrink-0 text-gold-4 transition-colors duration-150 group-hover:text-gold-2" />
        </button>
      </div>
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
  const results = searchSettings(query, LISTED).filter((e) => {
    const at = PLACES.find((p) => p.id === e.section)!;
    return !at.item || available(at.item);
  });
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
  const current = SECTIONS.find((it) => it.id === wanted)!;
  const reachable = available(current);
  // The client's sections go with it: Hexcore's own are always there.
  useEffect(() => {
    if (open && !reachable) setSection("hexcore");
  }, [open, reachable, setSection]);
  const pick = (e: SettingEntry) => {
    setQuery("");
    const at = PLACES.find((p) => p.id === e.section)!;
    if (at.panel) openPanel(e.section as PanelSection, e.id);
    else useSettingsDialog.getState().find(e.section as SettingsSection, e.id);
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
  const ours = HEXCORE.has(wanted);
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
    <Modal open={open} onClose={close} label={t("Settings")} className="flex h-[586px] max-h-[calc(100vh-48px)] w-[700px] max-w-[calc(100vw-48px)] flex-col">
      <header className="mx-[10px] flex h-[67px] shrink-0 items-center justify-between gap-[12px] border-b border-[#1e282d] pr-[9px]">
        <h2 className="min-w-0 truncate font-display text-[18px] font-bold uppercase tracking-[0.05em]">
          <span className="text-[#a09b8c]">{t(current.group)}</span>
          <span className="mx-[9px] text-[#a09b8c]">/</span>
          <FadeSwitch id={wanted} className="inline-block text-gold-1">
            {t(current.label)}
          </FadeSwitch>
        </h2>
        <button type="button" disabled={current.noReset || searching} className={`lol-btn-ghost lol-btn-sm min-w-[152px] shrink-0 transition-opacity duration-150 ${current.noReset ? "opacity-0" : ""}`} onClick={() => setConfirmReset(true)}>
          {t("Restore defaults")}
        </button>
      </header>
      <div className="flex min-h-0 flex-1 pb-[42px]">
        <div className="flex w-[186px] shrink-0 flex-col pt-[12px]">
          <div className="px-[10px]">
            <SearchBox query={query} onQuery={setQuery} onEnter={() => results[0] && pick(results[0])} />
          </div>
          <SectionNav faded={searching} available={available} onPick={() => setQuery("")} />
        </div>
        <ResetContext.Provider value={resetPage}>
          <div ref={page} className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden py-[15px] pl-[8px] pr-[10px] [scrollbar-gutter:stable]">
            <FadeSwitch id={searching ? "search" : wanted}>{searching ? <Results list={results} onPick={pick} /> : reachable ? PAGES[wanted] : null}</FadeSwitch>
          </div>
        </ResetContext.Provider>
      </div>
      {/* OK stands on the bottom edge, as in the client. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center">
        <button type="button" className="lol-btn pointer-events-auto h-[32px] min-w-[100px] bg-hex-black" onClick={close}>
          {t("OK")}
        </button>
      </div>
      <ConfirmDialog open={confirmReset} title={t("Restore default settings?")} confirmLabel={t("Restore defaults")} danger onCancel={() => setConfirmReset(false)} onConfirm={restore}>
        {ours
          ? t("Every setting under Hexcore goes back to how it was at install, with the look, champion select and social settings of Hexcore Settings. Automation, saved accounts, presets, favorites and match data are kept.")
          : t("Every setting on this page goes back to its default in the client.")}
      </ConfirmDialog>
    </Modal>
  );
}
