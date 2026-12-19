import { PlayerHoverLayer } from "@/shell/PlayerHover";
import { startClientBridge } from "@/lib/clientBridge";
import { CLIENT_HOST } from "@/host/clientHost";
import { installInterfaceSounds } from "@/lib/interfaceSounds";
import { loadSounds } from "@/lib/sounds";
import { lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PageCoverSlot } from "@/components/PageCover";
import { TOP_H } from "@/shell/metrics";
import { PageBackdropSlot } from "@/components/PageBackdrop";
import { applyReduceMotion } from "@/components/motion";
import { MotionConfig } from "framer-motion";
import { TopNav } from "@/shell/TopNav";
import { SubNav } from "@/shell/SubNav";
import { SocialPanel } from "@/shell/SocialPanel";
import { ChatWindow } from "@/shell/ChatWindow";
import { BackgroundVideo } from "@/components/layout/BackgroundVideo";
import { Toasts } from "@/components/layout/Toasts";
import { Tooltips } from "@/components/layout/Tooltips";
import { UpdatePrompt } from "@/components/UpdatePrompt";
import { VanguardPrompt } from "@/components/VanguardPrompt";
import { useLcuBridge } from "@/hooks/useLcuBridge";
import { ClientAttachPrompt } from "@/features/settings/ClientAttachPrompt";
import { QuitDialog } from "@/shell/QuitDialog";
import { useAutomationEngine } from "@/hooks/useAutomationEngine";
import { useFollowChampSelect } from "@/hooks/useFollowChampSelect";
import { ChampSelectOverlay, useChampSelectShown } from "@/features/champselect/ChampSelectOverlay";
import { CelebrationOverlay } from "@/features/celebrations/CelebrationOverlay";
import { ReadyCheckOverlay } from "@/features/readycheck/ReadyCheckOverlay";
import { DebugDialog } from "@/shell/DebugDialog";
import { VoicePanel } from "@/features/voice/VoicePanel";
import { AccountNotices } from "@/features/notices/AccountNotices";
import { HonorOverlay } from "@/features/honor/HonorOverlay";
import { InGameOverlay } from "@/features/ingame/InGameOverlay";
import { PostGameOverlay } from "@/features/postgame/PostGameOverlay";
import { useKeepChatIcon } from "@/hooks/useKeepChatIcon";
import { useAccountSnapshot } from "@/hooks/useAccountSnapshot";
import { useAccountLink } from "@/hooks/useAccountLink";
import { PageCache } from "@/shell/PageCache";
import { Splash } from "@/shell/Splash";
import { ClientClosedScreen, useClientClosedScreen } from "@/shell/ClientClosedScreen";
import { useNav, type PageId } from "@/stores/navigation";
import { useSettings } from "@/stores/settings";
import { startAutoUpdateChecks } from "@/stores/update";
import { showNotesAfterUpdate } from "@/stores/versionNotes";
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
import { SettingsDialog } from "@/features/settings/SettingsDialog";
import { AccountsDialog } from "@/features/accounts/AccountsDialog";
import { HomeRail } from "@/features/home/HomeRail";
import { HomeBackdrop } from "@/features/home/HomeBackdrop";
import { sectionOf } from "@/shell/sections";

// Secondary pages are code-split so startup only loads the home page.
const HomeEventPage = lazy(() => import("@/features/home/HomeEventPage"));
const ProfileStudioPage = lazy(() => import("@/features/profile/ProfileStudioPage"));
const ProfileOverviewPage = lazy(() => import("@/features/profile/ProfileOverview"));
const ProfileChallengesPage = lazy(() => import("@/features/profile/ProfileChallenges"));
const ProfileRankedPage = lazy(() => import("@/features/profile/ProfileRanked"));
const ProfileMatchesPage = lazy(() => import("@/features/profile/ProfileMatches"));
const ClientToolsPage = lazy(() => import("@/features/client-tools/ClientToolsPage"));
const LobbyPage = lazy(() => import("@/features/client-tools/GamePages").then((m) => ({ default: m.LobbyPage })));
const ChampSelectPage = lazy(() => import("@/features/client-tools/GamePages").then((m) => ({ default: m.ChampSelectPage })));
const ChampionsPage = lazy(() => import("@/features/champions/ChampionsPage"));
const PlayerLookupPage = lazy(() => import("@/features/lookup/PlayerLookupPage"));
const LootPage = lazy(() => import("@/features/loot/LootPage"));
const MythicShopPage = lazy(() => import("@/features/loot/LootPage").then((m) => ({ default: m.MythicShopPage })));
const CollectionPage = lazy(() => import("@/features/collection/CollectionPage"));
const RunesPage = lazy(() => import("@/features/runes/RunesPage"));
const StorePage = lazy(() => import("@/features/collection/StorePage"));
const YourShopPage = lazy(() => import("@/features/collection/YourShop"));
const DiscordPage = lazy(() => import("@/features/discord/DiscordPage"));
const MissionsPage = lazy(() => import("@/features/missions/MissionsPage"));
const ItemSetsPage = lazy(() => import("@/features/item-sets/ItemSetsPage"));
const ItemsPage = lazy(() => import("@/features/items/ItemsPage"));
const ScenarioPage = lazy(() => import("@/features/scenario/ScenarioPage"));
const PatchNotesPage = lazy(() => import("@/features/patchnotes/PatchNotesPage"));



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
    case "profile-studio":
      return <ProfileStudioPage />;
    case "advanced":
      return <ClientToolsPage />;
    case "lobby":
      return <LobbyPage />;
    case "champselect":
      return <ChampSelectPage />;
    case "champions":
      return <ChampionsPage />;
    case "player-lookup":
      return <PlayerLookupPage />;
    case "collection":
      return <CollectionPage />;
    case "loot":
      return <LootPage />;
    case "mythic-shop":
      return <MythicShopPage />;
    case "runes":
      return <RunesPage />;
    case "store":
      return <StorePage />;
    case "yourshop":
      return <YourShopPage />;
    case "discord":
      return <DiscordPage />;
    case "missions":
      return <MissionsPage />;
    case "items":
      return <ItemSetsPage />;
    case "item-info":
      return <ItemsPage />;
    case "scenario":
      return <ScenarioPage />;
    case "patch-notes":
      return <PatchNotesPage />;

  }
}

/**
 * What only the Hexcore app itself runs: automation, chat icon, snapshots, Discord, alerts and
 * the tray. In client mode (the UI inside the client) the app in the tray already runs them.
 */
function Engine() {
  useAutomationEngine();
  useKeepChatIcon();
  useAccountSnapshot();
  useAccountLink();
  useDiscordPresence();
  useFriendAlertWatcher();
  useTrayShortcuts();
  useEffect(() => startAutoUpdateChecks(), []);
  // Experimental: the Hexcore plugin inside the client (Pengu Loader).
  useEffect(() => startClientBridge(), []);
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
    void invoke<boolean>("bridge_in_client")
      .then((v) => alive && setParked(v))
      .catch(() => undefined);
    const off = listen<boolean>("bridge://in-client", (e) => setParked(e.payload));
    return () => {
      alive = false;
      void off.then((u) => u());
    };
  }, []);
  return parked;
}

export default function App() {
  useLcuBridge();
  const parked = useParked();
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
    // F5, the only key shortcut (the rest are in the dev app's Debug window): window back to its
    // default size and centered, then the UI is reloaded. Inside the client only the UI there
    // reloads: Hexcore's own window stays in the tray. Ctrl+R does nothing (the webview's own
    // reload is blocked too).
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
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
    window.addEventListener("contextmenu", block);
    return () => window.removeEventListener("contextmenu", block);
  }, []);

  useEffect(() => {
    // Back: the mouse's back button (no key: F5 is the only key shortcut).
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
      {!CLIENT_HOST && <Engine />}
      {!CLIENT_HOST && <ClientAttachPrompt />}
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
            {/* The smoke runs behind the sub-tab bar too: the bar itself is see-through. */}
            <BackgroundVideo />
            <PageBackdropSlot />
            {home && <HomeBackdrop />}
            <SubNav />
            <div className="relative flex min-h-0 flex-1">
              {home && <HomeRail />}
              <div className="relative min-h-0 flex-1">
              <PageCache render={(id) => <Page id={id} />} />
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
        <InGameOverlay />
        <PostGameOverlay />
        <HonorOverlay />
        <ChampSelectOverlay />
        <CelebrationOverlay />
        <ReadyCheckOverlay />
        {/* One hover card for every player row (the social column and champion select's list). */}
        <PlayerHoverLayer />
        <DebugDialog />
        <SettingsDialog />
        <AccountsDialog />
        <Toasts />
        <Tooltips />
        <UpdatePrompt installed={installed} />
        <VersionNotes installed={installed} />
        <VanguardPrompt />
      </div>
      <ClientClosedScreen />
      </>
      )}
      <Splash />
    </MotionConfig>
  );
}
