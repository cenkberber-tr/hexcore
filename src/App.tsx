import { PlayerMenuHost } from "@/components/PlayerMenu";
import { LobbyNotices } from "@/shell/LobbyNotices";
import { PlayerHoverLayer } from "@/shell/PlayerHover";
import { startClientBridge } from "@/lib/clientBridge";
import { startRoseWithHexcore } from "@/lib/roseStart";
import { followClientPengu } from "@/lib/clientIntegration";
import { CLIENT_HOST } from "@/host/clientHost";
import { installInterfaceSounds } from "@/lib/interfaceSounds";
import { loadSounds } from "@/lib/sounds";
import { sizeStep, stepWindowSize } from "@/lib/windowStep";
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { PageCoverSlot } from "@/components/PageCover";
import { TOP_H } from "@/shell/metrics";
import { PageBackdropSlot } from "@/components/PageBackdrop";
import { applyReduceMotion } from "@/components/motion";
import { MotionConfig } from "framer-motion";
import { TopNav } from "@/shell/TopNav";
import { PurchaseProgress } from "@/shell/PurchaseProgress";
import { TrollCard } from "@/shell/TrollCard";
import { SubNav } from "@/shell/SubNav";
import { SocialPanel } from "@/shell/SocialPanel";
import { ChatWindow } from "@/shell/ChatWindow";
import { PassVeil } from "@/features/pass/PassVeil";
import { PageBackground } from "@/components/layout/PageBackground";
import { Toasts } from "@/components/layout/Toasts";
import { Tooltips } from "@/components/layout/Tooltips";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { VanguardPrompt } from "@/components/VanguardPrompt";
import { useLcuBridge } from "@/hooks/useLcuBridge";
import { useFirstAttach } from "@/hooks/useFirstAttach";
import { QuitDialog } from "@/shell/QuitDialog";
import { useAutomationEngine } from "@/hooks/useAutomationEngine";
import { useTurnNotice } from "@/hooks/useTurnNotice";
import { useClashReminderEngine, useClashReminders, useClashTeam } from "@/hooks/useClashReminder";
import { useSocialNotices } from "@/hooks/useSocialNotices";
import { useAutoReplayEngine, useAutoReplayNews } from "@/hooks/useAutoReplay";
import { useFriendRanksEngine } from "@/hooks/useFriendRanks";
import { useGameProfileEngine, useGameProfileNews } from "@/hooks/useGameProfiles";
import { useQueueTimerEngine, useQueueTimerResults } from "@/hooks/useQueueTimer";
import { useFollowChampSelect } from "@/hooks/useFollowChampSelect";
import { ChampSelectOverlay, loadChampSelectScreen, useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { CelebrationOverlay } from "@/features/celebrations/CelebrationOverlay";
import { ReadyCheckOverlay } from "@/features/readycheck/ReadyCheckOverlay";
import { DebugDialog } from "@/shell/DebugDialog";
import { VoicePanel } from "@/features/voice/VoicePanel";
import { AccountNotices } from "@/features/notices/AccountNotices";
import { RankedNotices } from "@/features/notices/RankedNotices";
import { PurchaseHost } from "@/features/collection/PurchaseHost";
import { PrivateProfileDialog } from "@/features/profile/PrivateProfileDialog";
import { HonorOverlay } from "@/features/honor/HonorOverlay";
import { InGameOverlay } from "@/features/ingame/InGameOverlay";
import { LowPriorityDialog } from "@/features/client-tools/LowPriorityDialog";
import { PostGameOverlay } from "@/features/postgame/PostGameOverlay";
import { useAutoBackground } from "@/hooks/useAutoBackground";
import { useKeepChatIcon } from "@/hooks/useKeepChatIcon";
import { useAccountSnapshot } from "@/hooks/useAccountSnapshot";
import { useAccountLink } from "@/hooks/useAccountLink";
import { applyTheme } from "@/lib/themes";
import { applyArtFilter } from "@/lib/themeArt";
import { useShownTheme } from "@/stores/theme";
import { PageCache } from "@/shell/PageCache";
import { ClientTransition } from "@/shell/ClientTransition";
import { ClientClosedScreen, useClientClosedScreen } from "@/shell/ClientClosedScreen";
import { shortcutOf } from "@/lib/shortcut";
import { useAttachment } from "@/stores/attachment";
import { useNav, type PageId } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { startAutoUpdateChecks } from "@/stores/update";
import { showNotesAfterUpdate } from "@/stores/versionNotes";
import { ErrorReport } from "@/shell/ErrorReport";
import { VersionNotes } from "@/shell/VersionNotes";
import { getVersion } from "@tauri-apps/api/app";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/lcu";
import { useDiscordPresence } from "@/hooks/useDiscordPresence";
import { useFriendAlertWatcher } from "@/hooks/useFriendAlertWatcher";
import { useTrayShortcuts } from "@/hooks/useTrayShortcuts";
import { useLang } from "@/i18n";
import PatchSummaryPage from "@/features/home/PatchSummaryPage";
import { HonorPanel } from "@/features/honor/HonorPanel";
import { ObjectivesDialog } from "@/features/missions/ObjectivesDialog";
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { AccountsDialog } from "@/features/accounts/AccountsDialog";
import { HomeRail } from "@/features/home/HomeRail";
import { HomeBackdrop } from "@/features/home/HomeBackdrop";
import { sectionOf } from "@/shell/sections";

// Secondary pages are code-split so startup only loads the home page; the rest are fetched one by
// one once it is idle, so opening them waits for nothing.
const loaders: (() => Promise<unknown>)[] = [];
function page<T extends ComponentType>(load: () => Promise<{ default: T }>) {
  loaders.push(load);
  return lazy(load);
}

/** The screens that cover the window, and the accounts window, are fetched with the pages. */
const SCREENS = [
  loadChampSelectScreen,
  () => import("@/features/postgame/PostGameScreen"),
  () => import("@/features/honor/HonorScreen"),
  () => import("@/features/ingame/InGameScreen"),
  () => import("@/features/accounts/AccountsPage"),
];

/** How long after the start the other pages begin to be fetched, in ms: not during the opening. */
const PRELOAD_AFTER = 5000;

function usePreload(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let over = false;
    const timer = window.setTimeout(async () => {
      for (const load of [...loaders, ...SCREENS]) {
        await new Promise((r) => requestIdleCallback(r, { timeout: 2000 }));
        if (over) return;
        await load().catch(() => undefined);
      }
    }, PRELOAD_AFTER);
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [on]);
}

const HomeEventPage = page(() => import("@/features/home/HomeEventPage"));
const ProfileOverviewPage = page(() => import("@/features/profile/ProfileOverview"));
const ProfileChallengesPage = page(() => import("@/features/profile/ProfileChallenges"));
const ProfileRankedPage = page(() => import("@/features/profile/ProfileRanked"));
const HighlightsPage = page(() => import("@/features/profile/HighlightsPage"));
const ProfileMatchesPage = page(() => import("@/features/profile/ProfileMatches"));
const LobbyPage = page(() => import("@/features/client-tools/GamePages").then((m) => ({ default: m.LobbyPage })));
const ChampionCard = page(() => import("@/features/champions/ChampionCard"));
const PlayerLookupPage = page(() => import("@/features/lookup/PlayerLookupPage"));
const LootPage = page(() => import("@/features/loot/LootPage"));
const SanctumPage = page(() => import("@/features/loot/sanctum/SanctumPage"));
const MythicShopPage = page(() => import("@/features/loot/LootPage").then((m) => ({ default: m.MythicShopPage })));
const CollectionPage = page(() => import("@/features/collection/CollectionPage"));
const RunesPage = page(() => import("@/features/runes/RunesPage"));
const StorePage = page(() => import("@/features/collection/StorePage"));
const YourShopPage = page(() => import("@/features/collection/YourShop"));
const ClashPage = page(() => import("@/features/clash/ClashPage"));
const PassPage = page(() => import("@/features/pass/PassPage"));
const AutomationToolsPage = page(() => import("@/features/automation/AutomationToolsPage"));
const ItemsPage = page(() => import("@/features/items/ItemsPage"));
const ScenarioPage = page(() => import("@/features/scenario/ScenarioPage"));
const PatchNotesPage = page(() => import("@/features/patchnotes/PatchNotesPage"));



function Page({ id }: { id: PageId }) {
  switch (id) {
    case "patch-summary":
      return <PatchSummaryPage />;
    case "home-event":
      return <HomeEventPage />;
    case "profile":
      return <ProfileOverviewPage />;
    case "profile-challenges":
      return <ProfileChallengesPage />;
    case "profile-ranked":
      return <ProfileRankedPage />;
    case "profile-matches":
      return <ProfileMatchesPage />;
    case "profile-highlights":
      return <HighlightsPage />;
    case "lobby":
      return <LobbyPage />;
    case "champselect":
      // ChampSelectOverlay draws it, over the whole window.
      return null;
    case "player-lookup":
      return <PlayerLookupPage />;
    case "collection":
      return <CollectionPage />;
    case "loot":
      return <LootPage />;
    case "sanctum":
      return <SanctumPage />;
    case "mythic-shop":
      return <MythicShopPage />;
    case "runes":
      return <RunesPage />;
    case "store":
      return <StorePage />;
    case "yourshop":
      return <YourShopPage />;
    case "clash":
      return <ClashPage />;
    case "pass":
      return <PassPage />;
    case "automation":
      return <AutomationToolsPage />;
    case "items":
      return <ItemsPage />;
    case "scenario":
      return <ScenarioPage />;
    case "patch-notes":
      return <PatchNotesPage />;

  }
}

/** One function for good: PageCache redraws a kept page only when something of its own changes. */
const drawPage = (id: PageId) => <Page id={id} />;

/**
 * What only the Hexcore app itself runs: automation, chat icon, snapshots, Discord, alerts and
 * the tray. In client mode (the UI inside the client) the app in the tray already runs them.
 */
function Engine() {
  useAutomationEngine();
  useTurnNotice();
  useQueueTimerEngine();
  useKeepChatIcon();
  useAutoBackground();
  useAccountSnapshot();
  useAccountLink();
  useDiscordPresence();
  useFriendAlertWatcher();
  useSocialNotices();
  useGameProfileEngine();
  useAutoReplayEngine();
  useFriendRanksEngine();
  useTrayShortcuts();
  useFirstAttach();
  useEffect(() => startAutoUpdateChecks(), []);
  // Experimental: the Hexcore plugin inside the client (Pengu Loader).
  useEffect(() => startClientBridge(), []);
  // Another app's Pengu (Rose) took over: Hexcore follows it back into the client.
  useEffect(() => (isTauri() && !CLIENT_HOST ? followClientPengu() : undefined), []);
  useEffect(() => (isTauri() && !CLIENT_HOST ? startRoseWithHexcore() : undefined), []);
  return useClashTeam() ? <ClashReminder /> : null;
}

function ClashReminder() {
  useClashReminderEngine();
  return null;
}

/** In the client the app's window is unseen: the view there looks for new versions itself, to say so. */
function ClientUpdates() {
  useEffect(() => startAutoUpdateChecks(), []);
  return null;
}

/**
 * Whether this is Hexcore's own window while Hexcore shows inside the client. The window is
 * hidden then, and its pages and overlays are taken down so the client isn't asked everything
 * twice (once per UI); the Engine stays. They come back when the window shows again.
 */
function useParked(): boolean {
  const [parked, setParked] = useState(false);
  useEffect(() => {
    if (CLIENT_HOST || !isTauri()) return;
    let alive = true;
    const ask = () =>
      void invoke<boolean>("bridge_in_client")
        .then((v) => alive && setParked(v))
        .catch(() => undefined);
    ask();
    const off = listen<boolean>("bridge://in-client", (e) => setParked(e.payload));
    // A missed event must never leave a window on screen with nothing in it: asked again
    // whenever the window comes forward.
    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      alive = false;
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
      void off.then((u) => u());
    };
  }, []);
  return parked;
}

export default function App() {
  useLcuBridge();
  useQueueTimerResults();
  useClashReminders();
  useGameProfileNews();
  useAutoReplayNews();
  const parked = useParked();
  usePreload(!parked);
  // Inside the client only (nothing plays in Hexcore's own window).
  useEffect(() => {
    loadSounds();
    return installInterfaceSounds();
  }, []);
  const champSelectShown = useChampSelectShown();
  useFollowChampSelect();
  const page = useNav((s) => s.page);
  // The LoL tab: the client's left menu beside the page, the open page's picture behind both.
  const home = sectionOf(page) === "home";
  const reduceMotion = useSettings((s) => s.reduceMotion);
  // Before paint, so not one frame animates after Reduce motion is turned on.
  useLayoutEffect(() => applyReduceMotion(reduceMotion), [reduceMotion]);
  const theme = useShownTheme();
  useLayoutEffect(() => {
    applyTheme(theme);
    applyArtFilter(theme);
  }, [theme]);
  // Settings › Always on top, also after Restore defaults (Rust applies it at launch too).
  const alwaysOnTop = useSettings((s) => s.alwaysOnTop);
  useEffect(() => {
    if (isTauri()) void invoke("window_set_on_top", { on: alwaysOnTop }).catch(() => undefined);
  }, [alwaysOnTop]);
  const lang = useLang();

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Quiet update checks at startup and every few hours (installing always asks first) run in Engine.
  // The running version, for the notes dialog; after an update the notes open on it once.
  const [installed, setInstalled] = useState("dev");
  useEffect(() => {
    if (!isTauri()) return;
    void getVersion().then((v) => {
      setInstalled(v);
      showNotesAfterUpdate(v);
    });
  }, []);

  useEffect(() => {
    // Three key shortcuts (the rest are in the dev app's Debug window). F2, or what was chosen instead: out of the client and back in; a
    // key held down counts once. Ctrl+Up and Ctrl+Down: one size larger or smaller. F5: window back to its
    // default size and centered, then the UI is reloaded. Inside the client only the UI there
    // reloads: Hexcore's own window stays in the tray. Ctrl+R does nothing (the webview's own
    // reload is blocked too).
    const onKey = (e: KeyboardEvent) => {
      if (useAttachment.getState().choosing) return;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        return;
      }
      const size = sizeStep(e);
      if (size) {
        // Nothing else on the page (a list, the champion grid) takes the arrow too.
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) stepWindowSize(size);
        return;
      }
      if (shortcutOf(e) === useSettings.getState().attachKeys) {
        e.preventDefault();
        if (!e.repeat) void useAttachment.getState().toggle();
        return;
      }
      if (e.key !== "F5") return;
      e.preventDefault();
      if (isTauri() && !CLIENT_HOST) void invoke("window_reset").catch(() => window.location.reload());
      else window.location.reload();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    // Disable the webview's default context menu; this is a desktop app.
    const block = (e: MouseEvent) => {
      if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) e.preventDefault();
    };
    // Nor is anything dragged out of it (marked text, links, pictures): only what is made to be.
    const hold = (e: DragEvent) => {
      const from = e.target instanceof Element ? e.target : e.target instanceof Node ? e.target.parentElement : null;
      if (!from?.closest('[draggable="true"]')) e.preventDefault();
    };
    window.addEventListener("contextmenu", block);
    window.addEventListener("dragstart", hold, true);
    return () => {
      window.removeEventListener("contextmenu", block);
      window.removeEventListener("dragstart", hold, true);
    };
  }, []);

  useEffect(() => {
    // Back: the mouse's back button (no key: F5, Ctrl+Up and Down and the two in Settings are the only ones).
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        useNav.getState().back();
      }
    };
    window.addEventListener("mouseup", onMouse);
    return () => window.removeEventListener("mouseup", onMouse);
  }, []);

  // Under the sign-in screen the shell takes no clicks, keys or focus (inert; React 18 has no prop for it).
  const covered = useClientClosedScreen();
  const shellRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shellRef.current) shellRef.current.inert = covered;
  }, [covered, lang]);

  return (
    <MotionConfig reducedMotion={reduceMotion ? "always" : "never"}>
      {CLIENT_HOST ? <ClientUpdates /> : <Engine />}
      <AccountNotices />
      <QuitDialog />
      {!parked && (
      <>
      {/* Keyed on language so every string re-renders through t() when it changes. */}
      {/* The client's layout: top bar, then the page (with its sub-tabs) beside the social column. */}
      {/* The top bar lies over the page column like the client's: see-through and blurred, the
          smoke and the pages' pictures run on under it. */}
      <div key={lang} ref={shellRef} className="app-backdrop relative flex h-full flex-col">
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30">
          <TopNav />
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden" style={{ paddingTop: TOP_H }}>
            {/* The smoke (or the player's own picture) runs behind the sub-tab bar too: the bar itself is see-through. */}
            <PassVeil />
            <div data-behind className="behind-pages pointer-events-none absolute inset-0">
              <PageBackground covered={covered || champSelectShown} />
            </div>
            <PageBackdropSlot />
            {home && <HomeBackdrop />}
            <SubNav />
            <div className="relative flex min-h-0 flex-1">
              {home && <HomeRail />}
              <div className="relative min-h-0 flex-1">
              <PageCache render={drawPage} />
              </div>
            </div>
            <PageCoverSlot />
            {/* Champion select draws its own (over the draft), as the client does. */}
            {!champSelectShown && <ChatWindow />}
            {!champSelectShown && <VoicePanel />}
          </div>
          <div className="flex" style={{ paddingTop: TOP_H }}>
            <SocialPanel />
          </div>
        </div>
        <Suspense fallback={null}>
          <ChampionCard />
        </Suspense>
        <InGameOverlay />
        <PostGameOverlay />
        <LowPriorityDialog />
        <HonorOverlay />
        <ChampSelectOverlay />
        <CelebrationOverlay />
        <PlayerMenuHost />
        <ReadyCheckOverlay />
        <LobbyNotices />
        <RankedNotices />
        <PrivateProfileDialog />
        <PurchaseHost />
        {/* One hover card for every player row (the social column and champion select's list). */}
        <PlayerHoverLayer />
        <DebugDialog />
        <TrollCard />
        <PurchaseProgress />
        <ObjectivesDialog />
        <SettingsDialog />
        <HonorPanel />
        <AccountsDialog />
        <Toasts />
        <Tooltips />
        <UpdatePrompt installed={installed} />
        <VersionNotes installed={installed} />
        <ErrorReport />
        <VanguardPrompt />
      </div>
      <ClientClosedScreen />
      </>
      )}
      <ClientTransition />
    </MotionConfig>
  );
}
