// Settings, as a dialog over the page like the client's: sections on the left,
// "Hexcore / <section>" on top with Restore defaults, OK at the bottom. Every
// change applies at once; OK only closes the dialog.
import { useEffect, useId, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { getVersion, getTauriVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { FolderOpen, Trash2 } from "lucide-react";
import { ConfirmDialog, Panel, Select, Toggle } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { cacheSize, clearCache } from "@/lib/ddragon";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { useNav, type PageId } from "@/stores/navigation";
import { useAutomation } from "@/stores/automation";
import { useSettingsDialog, type SettingsSection } from "@/stores/settingsDialog";
import { MULTI_SEARCH_SITES, toMultiSearchSite } from "@/lib/external";
import { clearSeasons, savedSeasonCount } from "@/lib/matchStore";
import { clearSeasonDetailsCache } from "@/lib/seasonMatchLoader";
import { usePastNamesArchive } from "@/stores/pastNamesArchive";
import { CACHE_LIMITS, useSettings, WINDOW_SIZES, type CacheLimitGb, type LanguagePref, type WindowSize } from "@/stores/settings";
import { VoiceSettingsTab } from "@/features/voice/VoiceSettingsTab";
import { UpdatePanel } from "./UpdatePanel";
import { matchClientWindow } from "@/lib/bringForward";
import { CLIENT_HOST } from "@/host/clientHost";
import { attachToClient, detachFromClient, isAttached, readClientIntegration, type ClientIntegration } from "@/lib/clientIntegration";
import { t, tk } from "@/i18n";
import { Collapse, FadeSwitch, useTransition } from "@/components/motion";

/** [project, copyright holder, license] */
const LICENSES: [string, string, string][] = [
  ["Tauri", "Tauri Programme within The Commons Conservancy", "MIT / Apache-2.0"],
  ["React", "Meta Platforms, Inc. and affiliates", "MIT"],
  ["Zustand", "Paul Henschel", "MIT"],
  ["Framer Motion", "Framer B.V.", "MIT"],
  ["Lucide", "Lucide Contributors", "ISC"],
  ["Tailwind CSS", "Tailwind Labs, Inc.", "MIT"],
  ["Montserrat", "The Montserrat Project Authors", "SIL OFL 1.1"],
  ["Source Sans 3", "Adobe", "SIL OFL 1.1"],
  ["Tokio, Reqwest, Serde and other Rust crates", "their respective authors", "MIT / Apache-2.0"],
  ["LeagueAccounts (Riot Client sign-in script)", "", "MIT"],
  ["Pengu Loader (core, for Hexcore inside the client)", "Pengu Loader", "MIT"],
];

const LANGUAGES: { id: LanguagePref; label: string }[] = [
  { id: "auto", label: tk("System default") },
  { id: "tr", label: "Türkçe" },
  { id: "en", label: "English" },
];

/**
 * Settings › Hexcore › Hexcore's own window: where it opens when the client is closed, or when it
 * isn't shown inside the client. Its size, on top, Windows startup, the tray, and coming over the
 * client in champion select (only when it isn't inside the client already).
 */
function WindowPanel() {
  const s = useSettings();
  const [autostart, setAutostart] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    void invoke<boolean>("startup_enabled").then(setAutostart).catch(() => setAutostart(null));
  }, []);

  async function toggleAutostart(on: boolean) {
    try {
      // A shortcut in the Startup folder (shown in Task Manager › Startup apps); see src-tauri/src/startup.rs.
      setAutostart(await invoke<boolean>("startup_set", { enabled: on }));
    } catch (e) {
      notify.error(t("Could not change startup setting"), errorMessage(e));
    }
  }

  return (
    <Panel title={t("Hexcore's window")} bodyClassName="divide-y divide-hex-line px-5 py-1">
      <WindowSizeRow />
      <Toggle
        label={t("Always on top")}
        detail={t("Keep Hexcore above other windows. A game in full screen still covers it.")}
        checked={s.alwaysOnTop}
        onChange={(v) => s.set("alwaysOnTop", v)}
      />
      <Toggle
        label={t("Start with Windows")}
        detail={t("Open Hexcore when you sign in to Windows. It's listed in Task Manager under Startup apps.")}
        checked={!!autostart}
        onChange={(v) => void toggleAutostart(v)}
      />
      <Toggle
        label={t("Minimize to tray when closed")}
        detail={t("The close button hides the window to the system tray, so automation and the kept chat icon keep working. Quit from the tray icon's menu.")}
        checked={s.closeToTray}
        onChange={(v) => s.set("closeToTray", v)}
      />
      <Collapse open={!CLIENT_HOST}>
        <Toggle
          label={t("Bring Hexcore forward in champion select")}
          detail={t("The client comes to the front when champion select starts; Hexcore's window then comes back over it.")}
          checked={s.raiseOnChampSelect}
          onChange={(v) => s.set("raiseOnChampSelect", v)}
        />
        <Collapse open={s.raiseOnChampSelect}>
          <Toggle
            label={t("Sit over the client")}
            detail={t("Coming forward, Hexcore also moves to where the client's window is, and takes its size when it's one of the client's sizes.")}
            checked={s.matchClientWindow}
            onChange={(v) => {
              s.set("matchClientWindow", v);
              if (v) void matchClientWindow();
            }}
          />
        </Collapse>
      </Collapse>
    </Panel>
  );
}

/** One row: a title, what it does, and its control on the right. */
function Row({ title, detail, children }: { title: string; detail?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="min-w-0">
        <span className="block text-[13px] text-gold-1">{title}</span>
        {detail && <span className="block text-[12px] text-grey-faint">{detail}</span>}
      </span>
      <div className="flex shrink-0 gap-2">{children}</div>
    </div>
  );
}

/** Open another page from Settings: the dialog closes on the way. */
function goTo(page: PageId) {
  useSettingsDialog.getState().hide();
  useNav.getState().go(page);
}

/** Settings › Hexcore › Window size: the client's three sizes. */
function WindowSizeRow() {
  const size = useSettings((s) => s.windowSize);
  const [fits, setFits] = useState<Partial<Record<WindowSize, boolean>>>({});
  useEffect(() => {
    if (!isTauri()) return;
    void invoke<{ size: WindowSize; fits: boolean }[]>("window_sizes")
      .then((list) => setFits(Object.fromEntries(list.map((o) => [o.size, o.fits]))))
      .catch(() => undefined);
  }, []);
  async function change(next: WindowSize) {
    try {
      // The window may fall back to a smaller size that fits the screen: keep what was used.
      const used = isTauri() ? await invoke<WindowSize>("window_set_size", { size: next }) : next;
      useSettings.getState().set("windowSize", used);
    } catch (e) {
      notify.error(t("Could not change the window size"), errorMessage(e));
    }
  }
  return (
    <Row title={t("Window size")} detail={t("Sizes that don't fit on this screen can't be picked.")}>
      <Select
        size="sm"
        className="w-36"
        value={size}
        onChange={(v) => void change(v as WindowSize)}
        options={WINDOW_SIZES.map((v) => ({ value: v, label: v.replace("x", " x "), disabled: fits[v] === false }))}
      />
    </Row>
  );
}

/** Settings › General › Performance: caching mode, its memory limit and what is in use now. */
function CachePanel() {
  const on = useSettings((s) => s.cacheMode);
  const limit = useSettings((s) => s.cacheLimitGb);
  const set = useSettings((s) => s.set);
  const [usedMb, setUsedMb] = useState<number | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let stopped = false;
    const read = () => void invoke<number>("app_memory_mb").then((mb) => !stopped && setUsedMb(mb)).catch(() => undefined);
    read();
    const timer = window.setInterval(read, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);
  const used = usedMb === null ? null : usedMb >= 1024 ? `${(usedMb / 1024).toFixed(1)} GB` : `${usedMb} MB`;
  return (
    <Panel title={t("Performance")} bodyClassName="divide-y divide-hex-line px-5 py-1">
      <Toggle
        label={t("Caching mode")}
        detail={t("Pages you leave stay loaded: Match History, the Store, Profile and the rest keep their data, open views and scroll place when you come back. Lobby and Champion Select always start fresh.")}
        checked={on}
        onChange={(v) => set("cacheMode", v)}
      />
      <Collapse open={on}>
        <Row
          title={t("Memory limit")}
          detail={
            used
              ? t("Over the limit, the page left longest ago is let go. In use now: {used}.", { used })
              : t("Over the limit, the page left longest ago is let go.")
          }
        >
          <Select
            size="sm"
            className="w-28"
            value={String(limit)}
            onChange={(v) => set("cacheLimitGb", Number(v) as CacheLimitGb)}
            options={CACHE_LIMITS.map((gb) => ({ value: String(gb), label: `${gb} GB` }))}
          />
        </Row>
      </Collapse>
    </Panel>
  );
}

/** Settings › General: language, look, updates and memory. */
function GeneralTab() {
  const s = useSettings();
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("Language")} bodyClassName="flex gap-2 p-4">
        {LANGUAGES.map((l) => (
          <button key={l.id} className="lol-card flex-1 px-3 py-2.5 text-center text-[13px]" data-selected={s.language === l.id} onClick={() => s.set("language", l.id)}>
            {l.id === "auto" ? t(l.label) : l.label}
          </button>
        ))}
      </Panel>
      {/* Updates near the top: the menu's "Update" badge leads here. */}
      <UpdatePanel />
      <Panel title={t("Appearance")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Toggle label={t("Reduce motion")} detail={t("Turn off page and dialog animations.")} checked={s.reduceMotion} onChange={(v) => s.set("reduceMotion", v)} />
        <Toggle
          label={t("Animated background")}
          detail={t("The drifting smoke video from the client's loot screen, behind every page. Off while Reduce motion is on.")}
          checked={s.backgroundVideo}
          onChange={(v) => s.set("backgroundVideo", v)}
        />
        <Toggle
          label={t("4K splash art")}
          detail={t("Champion Info shows skins in 4K from Nerfplz, an unofficial fan site, when it has them. Also switched on the champion card.")}
          checked={s.hdSplash}
          onChange={(v) => s.set("hdSplash", v)}
        />
      </Panel>
      <CachePanel />
    </div>
  );
}

/** Settings › Hexcore: Hexcore inside the client (Pengu Loader and our plugin), and the way out. */
function ClientIntegrationPanel() {
  const [state, setState] = useState<ClientIntegration | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    const read = () => void readClientIntegration().then(setState).catch(() => setState(null));
    read();
    // The other side (the app's own window or the view inside the client) may have changed it.
    window.addEventListener("focus", read);
    return () => window.removeEventListener("focus", read);
  }, []);

  if (!state) return null;

  async function setView(on: boolean) {
    setState((s) => s && { ...s, view: on });
    try {
      await invoke("client_view_set", { on });
    } catch (e) {
      setState((s) => s && { ...s, view: !on });
      notify.error(errorMessage(e));
    }
  }

  async function run(action: () => Promise<boolean>) {
    setBusy(true);
    const ok = await action();
    setBusy(false);
    if (ok) setConfirm(false);
    setState(await readClientIntegration().catch(() => null));
  }

  return (
    <Panel title={t("Hexcore in the client")} bodyClassName="divide-y divide-hex-line px-5 py-1">
      {isAttached(state) ? (
        <>
          <Toggle
            label={t("Show Hexcore inside the client")}
            detail={t("Hexcore's screens open over the client's own, in its window. Off, Hexcore uses its own window again.")}
            checked={state.view}
            onChange={(v) => void setView(v)}
          />
          <Row title={t("Detach Hexcore from the client")} detail={t("Turns Hexcore off inside the client: the client is as it was before.")}>
            <button className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirm(true)}>
              {t("Detach")}
            </button>
          </Row>
        </>
      ) : (
        <Row title={t("Attach Hexcore to the client")} detail={t("Hexcore opens inside the client, in the client's own window. Windows asks for administrator approval.")}>
          <button className="lol-btn-ghost lol-btn-sm" disabled={busy} onClick={() => void run(attachToClient)}>
            {t("Attach")}
          </button>
        </Row>
      )}
      <p className="py-3 text-[12px] text-grey-faint">{t("Pengu Loader changes the client in a way Riot does not approve: use it at your own risk.")}</p>
      <ConfirmDialog
        open={confirm}
        title={t("Detach Hexcore from the client?")}
        confirmLabel={t("Detach")}
        danger
        busy={busy}
        onConfirm={() => void run(detachFromClient)}
        onCancel={() => setConfirm(false)}
      >
        {state.own
          ? t("Windows asks for administrator approval. Hexcore goes back to its own window.")
          : t("Windows asks for administrator approval to turn Pengu Loader off. Other Pengu plugins stop loading too. Hexcore goes back to its own window.")}
      </ConfirmDialog>
    </Panel>
  );
}

/** Settings › Hexcore: how Hexcore sits with the client, and its own window. */
function HexcoreTab() {
  return (
    <div className="flex flex-col gap-4">
      <ClientIntegrationPanel />
      <WindowPanel />
    </div>
  );
}

/** Settings › Client: finding the client, what to be told about it, and Discord. */
function ClientTab() {
  const s = useSettings();
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("Connection")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Toggle
          label={t("Detect the client automatically")}
          detail={t("Search for the client in the background and connect when it starts.")}
          checked={s.autoDetect}
          onChange={(v) => s.set("autoDetect", v)}
        />
        <Toggle
          label={t("Open Champion Select when it starts")}
          detail={t("When champion select starts in the client, the app switches to its Champion Select page, whatever page you are on.")}
          checked={s.followChampSelect}
          onChange={(v) => s.set("followChampSelect", v)}
        />
      </Panel>
      <Panel title={t("Notifications")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Toggle
          label={t("Client connection")}
          detail={t("Notify when the client connects or disconnects.")}
          checked={s.notifyOnConnection}
          onChange={(v) => s.set("notifyOnConnection", v)}
        />
        <Toggle
          label={t("Game phase changes")}
          detail={t("Notify on lobby, queue, champion select and game start.")}
          checked={s.notifyOnPhase}
          onChange={(v) => s.set("notifyOnPhase", v)}
        />
      </Panel>
      <Panel title={t("Discord")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Toggle label={t("Show your client status on Discord")} checked={s.discordRpc} onChange={(v) => s.set("discordRpc", v)} />
        <Row title={t("More Discord options")} detail={t("The rank shown, your own Discord app and a preview are on the Discord page.")}>
          <button className="lol-btn-ghost lol-btn-sm" onClick={() => goTo("discord")}>
            {t("Open")}
          </button>
        </Row>
      </Panel>
    </div>
  );
}

/** Settings › Champion select: the team, multi-search, and where automation is set up. */
function ChampSelectSettingsTab() {
  const s = useSettings();
  return (
    <Panel title={t("Champion select")} bodyClassName="divide-y divide-hex-line px-5 py-1">
      <Toggle
        label={t("Show hidden teammates")}
        detail={t("Lists your teammates' Riot IDs during champion select.")}
        checked={s.revealTeamNames}
        onChange={(v) => s.set("revealTeamNames", v)}
      />
      <Toggle
        label={t("Search the team automatically")}
        detail={t("Opens the whole team in Player Lookup once per champion select.")}
        checked={s.autoMultiSearch}
        onChange={(v) => s.set("autoMultiSearch", v)}
      />
      <Row title={t("Multi-search site")} detail={t("Where the team's multi-search opens.")}>
        <Select
          size="sm"
          className="w-32"
          value={s.multiSearchSite}
          onChange={(v) => s.set("multiSearchSite", toMultiSearchSite(v))}
          options={MULTI_SEARCH_SITES.map((x) => ({ value: x.id, label: x.label }))}
        />
      </Row>
      <Row title={t("Automation")} detail={t("Auto accept, ban, pick, spells, runes and chat are set up in Champion Select.")}>
        <button className="lol-btn-ghost lol-btn-sm" onClick={() => goTo("champselect")}>
          {t("Open")}
        </button>
      </Row>
    </Panel>
  );
}

/** Settings › Friends: game invites from others (see useAutomationEngine). */
function SocialTab() {
  const action = useAutomation((s) => s.inviteAction);
  const set = useAutomation((s) => s.set);
  const options: { id: typeof action; label: string }[] = [
    { id: "off", label: t("Ask me") },
    { id: "accept", label: t("Accept") },
    { id: "decline", label: t("Decline") },
  ];
  return (
    <Panel title={t("Incoming game invites")} bodyClassName="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button key={o.id} className="lol-card px-2 py-2 text-center text-[12px]" data-selected={action === o.id} onClick={() => set({ inviteAction: o.id })}>
            {o.label}
          </button>
        ))}
      </div>
      <FadeSwitch id={action} className="text-[12px] text-grey-faint">
        {action === "accept"
          ? t("Invites are accepted as soon as they arrive, except while you're in queue, champion select or a game.")
          : action === "decline"
            ? t("Invites are declined as soon as they arrive.")
            : t("Invites show up in the client as usual.")}
      </FadeSwitch>
    </Panel>
  );
}

interface DataDirs {
  data: string;
  logs: string;
  /** False when the install folder isn't writable and %LOCALAPPDATA% is used instead. */
  portable: boolean;
}

function PrivacyTab() {
  const s = useSettings();
  const [cacheKb, setCacheKb] = useState(() => Math.round(cacheSize() / 1024));
  const [savedSeasons, setSavedSeasons] = useState(() => savedSeasonCount());
  const archived = usePastNamesArchive((x) => Object.keys(x.players).length);
  const clearArchive = usePastNamesArchive((x) => x.clear);
  const [dirs, setDirs] = useState<DataDirs | null>(null);
  useEffect(() => {
    if (isTauri()) void invoke<DataDirs>("data_dirs").then(setDirs).catch(() => setDirs(null));
  }, []);

  async function reveal(dir: string | undefined) {
    if (!dir) return;
    try {
      await revealItemInDir(dir);
    } catch (e) {
      notify.error(t("Could not open folder"), errorMessage(e));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("Privacy")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Toggle
          label={t("Hide account info")}
          detail={t("Blurs sign-in names, Riot IDs and wallets on the Accounts page, for streams and screenshots. Also switched with the eye button there.")}
          checked={s.hideAccountInfo}
          onChange={(v) => s.set("hideAccountInfo", v)}
        />
      </Panel>
      <Panel title={t("Data on this computer")} bodyClassName="divide-y divide-hex-line px-5 py-1">
        <Row title={t("Champion data cache")} detail={t("{n} KB of Data Dragon data. Presets and settings are kept.", { n: cacheKb })}>
          <button
            className="lol-btn-ghost lol-btn-sm"
            disabled={cacheKb === 0}
            onClick={() => {
              clearCache();
              setCacheKb(Math.round(cacheSize() / 1024));
              notify.success(t("Cache cleared"));
            }}
          >
            <Trash2 size={12} /> {t("Clear")}
          </button>
        </Row>
        <Row title={t("Saved matches")} detail={t("Season matches of {n} players, so a second lookup opens at once.", { n: savedSeasons })}>
          <button
            className="lol-btn-ghost lol-btn-sm"
            disabled={savedSeasons === 0}
            onClick={() =>
              void clearSeasons().then(() => {
                clearSeasonDetailsCache();
                setSavedSeasons(savedSeasonCount());
                notify.success(t("Saved matches cleared"));
              })
            }
          >
            <Trash2 size={12} /> {t("Clear")}
          </button>
        </Row>
        <Row title={t("Past names archive")} detail={t("Past names found for {n} players, kept after the sources forget them.", { n: archived })}>
          <button
            className="lol-btn-ghost lol-btn-sm"
            disabled={archived === 0}
            onClick={() => {
              clearArchive();
              notify.success(t("Past names archive cleared"));
            }}
          >
            <Trash2 size={12} /> {t("Clear")}
          </button>
        </Row>
        <Row
          title={t("Data folders")}
          detail={
            <>
              {dirs && !dirs.portable
                ? t("The install folder can't be written to, so data is kept in %LOCALAPPDATA% instead. Install Hexcore in a folder you own to keep everything in one place.")
                : t("Settings, saved accounts, presets and logs are all kept in the data folder next to the app.")}
              {dirs && <span className="mt-0.5 block break-all font-mono text-[11px] text-grey-2">{dirs.data}</span>}
            </>
          }
        >
          <button className="lol-btn-ghost lol-btn-sm" disabled={!dirs} onClick={() => void reveal(dirs?.data)}>
            <FolderOpen size={12} /> {t("Data")}
          </button>
          <button className="lol-btn-ghost lol-btn-sm" disabled={!dirs} onClick={() => void reveal(dirs?.logs)}>
            <FolderOpen size={12} /> {t("Logs")}
          </button>
        </Row>
      </Panel>
    </div>
  );
}

function AboutTab() {
  const [versions, setVersions] = useState({ app: "dev", tauri: "—" });

  useEffect(() => {
    if (!isTauri()) return;
    void Promise.all([getVersion(), getTauriVersion()]).then(([app, tauri]) => setVersions({ app, tauri }));
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("About")} bodyClassName="space-y-2 p-5 text-[13px]">
        <div className="flex justify-between">
          <span className="text-grey-muted">{t("Hexcore")}</span>
          <span className="text-gold-1">v{versions.app}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-grey-muted">{t("Tauri runtime")}</span>
          <span className="text-gold-1">{versions.tauri}</span>
        </div>
        <div className="lol-divider !my-4 opacity-40" />
        <p className="text-[12px] leading-relaxed text-grey-faint">
          {t("Hexcore talks only to the client and the Riot Client on this computer, Riot's match history service, OP.GG, U.GG and public game-asset mirrors. It never reads or modifies game memory or network traffic, injects code, or interacts with Vanguard. It is not endorsed by Riot Games.")}
        </p>
      </Panel>
      <LicensesPanel />
    </div>
  );
}

function LicensesPanel() {
  return (
    <Panel title={t("Open-source licenses")} bodyClassName="p-0">
      <p className="border-b border-hex-line px-5 py-3 text-[12px] leading-relaxed text-grey-faint">
        {t("Hexcore is built on these open-source projects. Each one is used under its own license, and the copyright stays with its authors.")}
      </p>
      {LICENSES.map(([name, holder, lic]) => (
        <div key={name} className="flex items-center justify-between gap-4 border-b border-hex-line px-5 py-2.5 text-[12px] last:border-0">
          <span>
            <span className="block text-grey-muted">{name}</span>
            {holder && <span className="block text-[11px] text-grey-faint">© {holder}</span>}
          </span>
          <span className="shrink-0 text-grey-faint">{lic}</span>
        </div>
      ))}
    </Panel>
  );
}

const NAV: { group: string; items: { id: SettingsSection; label: string }[] }[] = [
  {
    group: tk("Application"),
    items: [
      { id: "general", label: tk("General") },
      { id: "hexcore", label: "Hexcore" },
      { id: "privacy", label: tk("Privacy") },
    ],
  },
  {
    group: tk("Client"),
    items: [
      { id: "client", label: tk("General") },
      { id: "champselect", label: tk("Champion select") },
      { id: "social", label: tk("Friends") },
      { id: "voice", label: tk("Voice") },
    ],
  },
  { group: tk("About"), items: [{ id: "about", label: tk("About") }] },
];

function SectionNav() {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const section = useSettingsDialog((s) => s.section);
  const setSection = useSettingsDialog((s) => s.setSection);
  const slide = useTransition(0.24);
  return (
    <nav className="flex w-[196px] shrink-0 flex-col border-r border-gold-5/60 py-3 pr-3">
      {NAV.map((g) => (
        <div key={g.group} className="mb-3">
          <div className="px-4 pb-2 pt-1 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#5b5a56]">{t(g.group)}</div>
          {g.items.map((it) => {
            const active = it.id === section;
            return (
              <button
                key={it.id}
                type="button"
                onClick={() => setSection(it.id)}
                className={`relative flex h-[32px] w-full items-center pl-4 pr-2 text-left font-display text-[12px] font-bold uppercase tracking-[0.06em] transition-colors duration-150 ${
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
  const current = NAV.flatMap((g) => g.items.map((it) => ({ ...it, group: g.group }))).find((it) => it.id === section)!;
  return (
    <Modal open={open} onClose={close} label={t("Settings")} className="flex h-[600px] max-h-[calc(100vh-48px)] w-[880px] max-w-[calc(100vw-48px)] flex-col">
      <header className="mx-6 flex h-[68px] shrink-0 items-center justify-between border-b border-gold-5/70">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em]">
          <span className="text-grey-1">{t(current.group)}</span>
          <span className="px-2 text-grey-2">/</span>
          <FadeSwitch id={section} className="inline-block text-gold-1">
            {t(current.label)}
          </FadeSwitch>
        </h2>
        <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={() => setConfirmReset(true)}>
          {t("Restore defaults")}
        </button>
      </header>
      <div className="mx-6 flex min-h-0 flex-1 pb-10">
        <SectionNav />
        <div className="min-w-0 flex-1 overflow-y-auto py-5 pl-6 pr-3 [scrollbar-gutter:stable]">
          <FadeSwitch id={section}>
            {section === "general" && <GeneralTab />}
            {section === "hexcore" && <HexcoreTab />}
            {section === "client" && <ClientTab />}
            {section === "champselect" && <ChampSelectSettingsTab />}
            {section === "social" && <SocialTab />}
            {section === "voice" && <VoiceSettingsTab />}
            {section === "privacy" && <PrivacyTab />}
            {section === "about" && <AboutTab />}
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
