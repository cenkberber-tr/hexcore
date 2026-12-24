// Settings › Hexcore: the parts of General (language, starting, motion, window), of Client and data
// (attaching, caching, what is kept here) and of the panel's Look. A line under a setting only where its name doesn't say it
// all. Which parts make a page: HexcorePages.tsx.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { FolderOpen, Trash2 } from "lucide-react";
import { Panel, Select, Toggle } from "@/components/ui";
import { Collapse } from "@/components/motion";
import { PremiumOnly } from "@/components/Premium";
import { useFeature } from "@/stores/premium";
import { CLIENT_HOST } from "@/host/clientHost";
import { attachToClient, detachFromClient, isAttached, readClientIntegration, type ClientIntegration } from "@/lib/clientIntegration";
import { appMemoryMb } from "@/lib/appMemory";
import { cacheSize, clearCache } from "@/lib/ddragon";
import { errorMessage, formatNumber } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { clearSeasons, savedSeasonCount } from "@/lib/matchStore";
import { clearAnswers, hasAnswers } from "@/lib/answerStore";
import { clearProfiles, pruneProfiles, savedProfileCount } from "@/lib/profileStore";
import { clearSeasonDetailsCache } from "@/lib/seasonMatchLoader";
import { notify } from "@/stores/notifications";
import { usePastNamesArchive } from "@/stores/pastNamesArchive";
import { CACHE_LIMITS, SAVED_PROFILES, useSettings, WINDOW_SIZES, type CacheLimitGb, type LanguagePref, type WindowSize } from "@/stores/settings";
import { t, tk } from "@/i18n";
import { Item, Row, Rows } from "./parts";
import { PageBackgroundPanel } from "./PageBackgroundPanel";

const LANGUAGES: { id: LanguagePref; label: string }[] = [
  { id: "auto", label: tk("System default") },
  { id: "tr", label: "Türkçe" },
  { id: "en", label: "English" },
];

/** Language and how Hexcore starts and closes. */
export function StartPanels() {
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
    <>
      <Item id="language" flush>
        <Panel title={t("Language")} bodyClassName="flex gap-2 p-4">
          {LANGUAGES.map((l) => (
            <button key={l.id} className="lol-card flex-1 px-3 py-2.5 text-center text-[13px]" data-selected={s.language === l.id} onClick={() => s.set("language", l.id)}>
              {l.id === "auto" ? t(l.label) : l.label}
            </button>
          ))}
        </Panel>
      </Item>
      <Rows title={t("Opening and closing")}>
        <Item id="autostart">
          <Toggle label={t("Start with Windows")} checked={!!autostart} onChange={(v) => void toggleAutostart(v)} />
        </Item>
        <Item id="tray">
          <Toggle
            label={t("Minimize to tray when closed")}
            detail={t("The close button hides the window and Hexcore keeps working. Quit from the tray icon's menu.")}
            checked={s.closeToTray}
            onChange={(v) => s.set("closeToTray", v)}
          />
        </Item>
      </Rows>
    </>
  );
}

/** Hexcore Panel › Look, but for the theme and the opening. */
export function LookPanels() {
  const s = useSettings();
  const hd = useFeature("hdSplash");
  return (
    <>
    <Rows title={t("Animation and pictures")}>
      <Item id="backgroundVideo">
        <Toggle
          label={t("Animated background")}
          detail={t("Off while Reduce motion is on.")}
          checked={s.backgroundVideo}
          onChange={(v) => s.set("backgroundVideo", v)}
        />
      </Item>
      <Item id="clientBackgrounds">
        <Toggle
          label={t("The client's own backgrounds")}
          detail={t("Loot, The Sanctum, Challenges, match details and the game screens show the client's background instead of Hexcore's.")}
          checked={s.clientBackgrounds}
          onChange={(v) => s.set("clientBackgrounds", v)}
        />
      </Item>
      <Item id="hdSplash">
        <PremiumOnly id="hdSplash">
          <Toggle label={t("4K splash art")} detail={t("Champion Info shows skins in 4K from Nerfplz, an unofficial fan site.")} checked={s.hdSplash && hd} onChange={(v) => s.set("hdSplash", v)} />
        </PremiumOnly>
      </Item>
    </Rows>
    <Item id="pageBackground" flush>
      <PageBackgroundPanel />
    </Item>
    </>
  );
}

/** Settings › General: motion, and Hexcore's own window. */
export function OwnWindowPanels() {
  const s = useSettings();
  return (
    <>
    <Rows title={t("Motion")}>
      <Item id="reduceMotion">
        <Toggle label={t("Reduce motion")} checked={s.reduceMotion} onChange={(v) => s.set("reduceMotion", v)} />
      </Item>
    </Rows>
    {/* Inside the client the window is the client's. */}
    {!CLIENT_HOST && (
      <Rows title={t("Hexcore's window")}>
        <Item id="windowSize">
          <WindowSizeRow />
        </Item>
        <Item id="alwaysOnTop">
          <Toggle
            label={t("Always on top")}
            detail={t("A game in full screen still covers it.")}
            checked={s.alwaysOnTop}
            onChange={(v) => s.set("alwaysOnTop", v)}
          />
        </Item>
      </Rows>
    )}
    </>
  );
}

/** Window size: the client's three sizes. */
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

/** Hexcore inside the client (Pengu Loader and our plugin), and the way out. */
export function ClientIntegrationPanel() {
  const [state, setState] = useState<ClientIntegration | null>(null);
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
    await action();
    setBusy(false);
    setState(await readClientIntegration().catch(() => null));
  }

  return (
    <Item id="attach" flush>
    <Panel title={t("Hexcore in the client")} bodyClassName="divide-y divide-hex-line px-5 py-1">
      {isAttached(state) ? (
        <>
          <Toggle
            label={t("Show Hexcore inside the client")}
            detail={t("Hexcore's screens open over the client's own, in its window. Off, Hexcore uses its own window again.")}
            checked={state.view}
            onChange={(v) => void setView(v)}
          />
          {/* Detaches at once: no dialog of ours, only Windows' own approval. */}
          <Row
            title={t("Detach Hexcore from the client")}
            detail={
              state.own
                ? t("Hexcore goes back to its own window and the client is as it was before. Windows asks for administrator approval.")
                : t("Hexcore goes back to its own window. This turns Pengu Loader off, so other Pengu plugins stop loading too. Windows asks for administrator approval.")
            }
          >
            <button className="lol-btn-ghost lol-btn-sm" disabled={busy} onClick={() => void run(detachFromClient)}>
              {t("Detach")}
            </button>
          </Row>
        </>
      ) : (
        <Row title={t("Attach Hexcore to the client")} detail={t("The client's window reloads and Hexcore opens in it; this window closes. Windows asks for administrator approval.")}>
          <button className="lol-btn-ghost lol-btn-sm" disabled={busy} onClick={() => void run(attachToClient)}>
            {t("Attach")}
          </button>
        </Row>
      )}
      <p className="py-3 text-[12px] text-grey-faint">{t("Pengu Loader changes the client in a way Riot does not approve: use it at your own risk.")}</p>
    </Panel>
    </Item>
  );
}

/** Caching mode, its memory limit and what is in use now. */
export function CachePanel() {
  const on = useSettings((s) => s.cacheMode);
  const limit = useSettings((s) => s.cacheLimitGb);
  const set = useSettings((s) => s.set);
  const [usedMb, setUsedMb] = useState<number | null>(null);
  useEffect(() => {
    if (!isTauri()) return;
    let stopped = false;
    const read = () => void appMemoryMb().then((mb) => !stopped && setUsedMb(mb)).catch(() => undefined);
    read();
    const timer = window.setInterval(read, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);
  const used = usedMb === null ? null : usedMb >= 1024 ? `${(usedMb / 1024).toFixed(1)} GB` : `${usedMb} MB`;
  return (
    <Rows title={t("Performance")}>
      <Item id="cacheMode">
      <Toggle
        label={t("Caching mode")}
        detail={t("Pages you leave stay loaded, so they come back at once and where you left them.")}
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
            options={CACHE_LIMITS.map((gb) => ({ value: String(gb), label: gb < 1 ? `${gb * 1024} MB` : `${gb} GB` }))}
          />
        </Row>
      </Collapse>
      </Item>
    </Rows>
  );
}

interface DataDirs {
  data: string;
  logs: string;
  /** False when the install folder isn't writable and %LOCALAPPDATA% is used instead. */
  portable: boolean;
}

export function SavedDataPanel() {
  const [cacheKb, setCacheKb] = useState(() => Math.round(cacheSize() / 1024));
  const [savedSeasons, setSavedSeasons] = useState(() => savedSeasonCount());
  const [profiles, setProfiles] = useState(() => savedProfileCount());
  const keep = useSettings((s) => s.savedProfiles);
  const set = useSettings((s) => s.set);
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
    <Rows title={t("Data on this computer")}>
        <Item id="savedProfiles">
        <Row
          title={t("Profiles kept")}
          detail={t("The last profiles opened in Profile Analysis open at once, and only their new matches are fetched. Kept now: {n}.", { n: profiles })}
        >
          <Select
            size="sm"
            className="w-28"
            value={String(keep)}
            onChange={(v) => {
              set("savedProfiles", Number(v));
              pruneProfiles();
              setProfiles(savedProfileCount());
            }}
            options={SAVED_PROFILES.map((n) => ({ value: String(n), label: t("{n} profiles", { n }) }))}
          />
        </Row>
        </Item>
        <Item id="storedData">
        {/* Everything here is downloaded again when it is needed. */}
        <Row title={t("Stored game data")} detail={t("{kb} KB of champion data and the season matches of {n} players. Downloaded again when needed.", { kb: formatNumber(cacheKb), n: savedSeasons })}>
          <button
            className="lol-btn-ghost lol-btn-sm"
            disabled={cacheKb === 0 && savedSeasons === 0 && profiles === 0 && !hasAnswers()}
            onClick={() => {
              clearCache();
              setCacheKb(Math.round(cacheSize() / 1024));
              void Promise.all([clearSeasons(), clearProfiles(), clearAnswers()]).then(() => {
                clearSeasonDetailsCache();
                setSavedSeasons(savedSeasonCount());
                setProfiles(savedProfileCount());
                notify.success(t("Stored game data cleared"));
              });
            }}
          >
            <Trash2 size={12} /> {t("Clear")}
          </button>
        </Row>
        </Item>
        <Item id="pastNames">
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
        </Item>
        <Item id="folders">
        <Row
          title={t("Data folders")}
          detail={
            <>
              {dirs && !dirs.portable && t("The install folder can't be written to, so data is kept in %LOCALAPPDATA% instead.")}
              {dirs && <span className="block break-all font-mono text-[11px] text-grey-2">{dirs.data}</span>}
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
        </Item>
    </Rows>
  );
}
