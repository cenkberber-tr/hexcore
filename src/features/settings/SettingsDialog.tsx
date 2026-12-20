// Settings, as a dialog over the page like the client's: a search box and the sections on the
// left, "<group> / <section>" on top with Restore defaults, OK at the bottom. Every change applies
// at once; OK only closes the dialog. What is where: settingsIndex.ts.
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { Search, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { FadeSwitch, useTransition } from "@/components/motion";
import { VoiceSettingsTab } from "@/features/voice/VoiceSettingsTab";
import { CLIENT_HOST } from "@/host/clientHost";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { useSettings, type WindowSize } from "@/stores/settings";
import { useSettingsDialog, type SettingsSection } from "@/stores/settingsDialog";
import { t } from "@/i18n";
import { AboutTab } from "./AboutTab";
import { DataTab, GeneralTab, LookTab, WindowTab } from "./AppTabs";
import { ChampSelectTab, InvitesTab, NotificationsTab, PrivacyTab } from "./GameTabs";
import { Item } from "./parts";
import { NAV, searchSettings, SETTINGS, type SettingEntry } from "./settingsIndex";

const LISTED = SETTINGS.filter((e) => !(e.ownWindow && CLIENT_HOST));
const SECTIONS = NAV.flatMap((g) => g.items.map((it) => ({ ...it, group: g.group })));
const TABS: Record<SettingsSection, ReactNode> = {
  general: <GeneralTab />,
  look: <LookTab />,
  window: <WindowTab />,
  data: <DataTab />,
  champselect: <ChampSelectTab />,
  invites: <InvitesTab />,
  voice: (
    <Item id="voice" flush>
      <VoiceSettingsTab />
    </Item>
  ),
  notifications: <NotificationsTab />,
  privacy: <PrivacyTab />,
  about: <AboutTab />,
};

function SearchBox({ query, onQuery, onEnter }: { query: string; onQuery: (q: string) => void; onEnter: () => void }) {
  return (
    <label className="flex h-[32px] shrink-0 items-center gap-[8px] border border-grey-3 bg-hex-black/60 px-[10px] text-grey-muted transition-colors focus-within:border-gold-3 hover:border-gold-5">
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
        const at = SECTIONS.find((s) => s.id === e.section)!;
        return (
          <button key={e.id} type="button" onClick={() => onPick(e)} className="block w-full px-5 py-[10px] text-left transition-colors duration-150 hover:bg-gold-5/20">
            <span className="block text-[13px] text-gold-1">{t(e.label)}</span>
            <span className="block text-[12px] text-grey-faint">{at.group === at.label ? t(at.label) : `${t(at.group)} › ${t(at.label)}`}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A setting chosen in the search: its row comes into view and lights up briefly. */
function useFound(page: RefObject<HTMLDivElement>) {
  const found = useSettingsDialog((s) => s.found);
  useEffect(() => {
    if (!found) return;
    let row: Element | null = null;
    let tries = 0;
    let timer = 0;
    // Some panels come a moment later, once the app has answered.
    const look = () => {
      row = page.current?.querySelector(`[data-setting="${found.id}"]`) ?? null;
      if (!row) {
        if (++tries < 20) timer = window.setTimeout(look, 50);
        return;
      }
      row.scrollIntoView({ block: "nearest" });
      row.classList.add("setting-found");
      timer = window.setTimeout(() => row?.classList.remove("setting-found"), 2000);
    };
    look();
    return () => {
      window.clearTimeout(timer);
      row?.classList.remove("setting-found");
    };
  }, [found, page]);
}

function SectionNav({ faded, onPick }: { faded: boolean; onPick: () => void }) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const section = useSettingsDialog((s) => s.section);
  const setSection = useSettingsDialog((s) => s.setSection);
  const slide = useTransition(0.24);
  return (
    <nav className="min-h-0 flex-1 overflow-y-auto py-[6px]">
      {NAV.map((g) => (
        <div key={g.group} className="mb-2 last:mb-0">
          <div className="px-4 pb-2 pt-1 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#5b5a56]">{t(g.group)}</div>
          {g.items.map((it) => {
            const active = it.id === section && !faded;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => {
                  onPick();
                  setSection(it.id);
                }}
                className={`relative flex h-[29px] w-full items-center pl-4 pr-2 text-left font-display text-[12px] font-bold uppercase tracking-[0.06em] transition-colors duration-150 ${
                  active ? "text-gold-1" : "text-[#cdbe91] hover:text-gold-1"
                }`}
              >
                {active && <motion.span layoutId={`settings-nav-rail-${rail}`} transition={slide} className="absolute left-0 inset-y-[6px] w-[2px] bg-gold-2" />}
                <span className="truncate">{t(it.label)}</span>
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

export function SettingsDialog() {
  const open = useSettingsDialog((s) => s.open);
  const section = useSettingsDialog((s) => s.section);
  const hide = useSettingsDialog((s) => s.hide);
  const reset = useSettings((s) => s.reset);
  const [query, setQuery] = useState("");
  const results = searchSettings(query, LISTED);
  const searching = query.trim() !== "";
  const page = useRef<HTMLDivElement>(null);
  useFound(page);
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  const pick = (e: SettingEntry) => {
    setQuery("");
    useSettingsDialog.getState().find(e.section, e.id);
  };
  const [confirmReset, setConfirmReset] = useState(false);
  // After Restore defaults the app reloads when the dialog closes (as F5 does), so every
  // restored setting takes effect, not just the ones that apply live.
  const [reloadOnClose, setReloadOnClose] = useState(false);
  const close = () => {
    hide();
    if (reloadOnClose) {
      setReloadOnClose(false);
      // After the dialog's closing animation and the settings file write.
      window.setTimeout(() => window.location.reload(), 350);
    }
  };
  const current = SECTIONS.find((it) => it.id === section)!;
  return (
    <Modal open={open} onClose={close} label={t("Settings")} className="flex h-[600px] max-h-[calc(100vh-48px)] w-[880px] max-w-[calc(100vw-48px)] flex-col">
      <header className="mx-6 flex h-[68px] shrink-0 items-center justify-between border-b border-gold-5/70">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em]">
          <span className="text-grey-1">{t(current.group)}</span>
          {current.group !== current.label && (
            <>
              <span className="px-2 text-grey-2">/</span>
              <FadeSwitch id={section} className="inline-block text-gold-1">
                {t(current.label)}
              </FadeSwitch>
            </>
          )}
        </h2>
        <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirmReset(true)}>
          {t("Restore defaults")}
        </button>
      </header>
      <div className="mx-6 flex min-h-0 flex-1 pb-10">
        <div className="flex w-[208px] shrink-0 flex-col border-r border-gold-5/60 pr-3 pt-4">
          <SearchBox query={query} onQuery={setQuery} onEnter={() => results[0] && pick(results[0])} />
          <SectionNav faded={searching} onPick={() => setQuery("")} />
        </div>
        <div ref={page} className="min-w-0 flex-1 overflow-y-auto py-5 pl-6 pr-3 [scrollbar-gutter:stable]">
          <FadeSwitch id={searching ? "search" : section}>{searching ? <Results list={results} onPick={pick} /> : TABS[section]}
          </FadeSwitch>
        </div>
      </div>
      {/* OK sits on the bottom edge, as in the client. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[16px] flex justify-center">
        <button type="button" className="lol-btn pointer-events-auto h-[32px] min-w-[100px] bg-hex-black" onClick={close}>
          {t("OK")}
        </button>
      </div>
      <ConfirmDialog
        open={confirmReset}
        title={t("Restore default settings?")}
        confirmLabel={t("Restore defaults")}
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          reset();
          // The window size is the one setting the store can't apply by itself.
          const size = useSettings.getState().windowSize;
          if (isTauri())
            void invoke<WindowSize>("window_set_size", { size })
              .then((used) => useSettings.getState().set("windowSize", used))
              .catch(() => undefined);
          setReloadOnClose(true);
          setConfirmReset(false);
          notify.success(t("Settings restored to their defaults"));
        }}
      >
        {t("Every preference on this page and the others listed here goes back to how it was at install. Saved accounts, presets, favorites and match data are kept.")}
      </ConfirmDialog>
    </Modal>
  );
}
