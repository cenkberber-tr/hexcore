// What scripts/check-flicker.mjs drives: it opens Hexcore's screens one after another inside the client and
// films each for parts that go black or missing. There only with the developer tools on (stores/developer.ts);
// the theme it puts on is a try, as in the colour picker, so no setting changes, and the screens are samples.
import { useCelebrationSample } from "@/features/celebrations/useCelebrations";
import { useSampleChampSelect } from "@/features/champselect/model";
import { startClashSample } from "@/features/clash/sample";
import { startHonorSample } from "@/features/honor/sample";
import { startArenaSample, startInGameSample } from "@/features/ingame/sample";
import { startSanctumSample } from "@/features/loot/sanctum/data";
import { startArenaPostGameSample, startPostGameSample } from "@/features/postgame/sample";
import { useNoticeSample } from "@/features/notices/AccountNotices";
import { useRankedNoticeSample } from "@/features/notices/RankedNotices";
import { useReadyCheckSample } from "@/features/readycheck/ReadyCheckOverlay";
import { useStatusSample } from "@/features/status/ServiceStatus";
import { useVoiceStore } from "@/features/voice/useVoice";
import { useLowPriorityWindow } from "@/hooks/useLowPriority";
import { lcu } from "@/lib/lcu";
import { PAGE_IDS, useNav, type PageId } from "@/stores/navigation";
import { openHonorPanelSample } from "@/stores/honorPanel";
import { openSettings } from "@/stores/settingsDialog";
import { useThemeTry } from "@/stores/theme";
import { t } from "@/i18n";

const go = (page: PageId) => useNav.getState().go(page);

/** Not pages of their own: the draft is a sample below, the pass is the client's own page. */
const ELSEWHERE: PageId[] = ["champselect", "pass"];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The choice of a game, also while a party is open: its arrow back to it, the party stays. */
async function gameSelect() {
  go("lobby");
  await wait(900);
  document.querySelector<HTMLElement>(`button[aria-label="${t("Choose another mode")}"]`)?.click();
}
/** The kinds of game chosen one after another, the pointer going over them: their icons' films start and fade. */
async function choosing() {
  await gameSelect();
  let n = 0;
  window.setInterval(() => {
    const cards = [...document.querySelectorAll<HTMLElement>("button.group")].filter((b) => b.offsetHeight === 230);
    const [one, next] = [cards[n % cards.length], cards[(n + 1) % cards.length]];
    if (n++ % 2) one?.click();
    else next?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
  }, 450);
}

/** The samples cover the window; the UI is loaded anew after each (`reload`), which ends it whatever it is. */
const SAMPLES: Record<string, () => unknown> = {
  "settings window": () => openSettings(),
  "game select": gameSelect,
  "game select, choosing": choosing,
  "champion select": () => (useSampleChampSelect.getState().start(), go("champselect")),
  "ARAM: Mayhem champion select": () => (useSampleChampSelect.getState().start("mayhem"), go("champselect")),
  "match found": () => useReadyCheckSample.getState().start(),
  "loading screen": () => startInGameSample("loading"),
  "in game": () => startInGameSample("in-progress"),
  "Arena in game": () => startArenaSample(),
  "end of game": () => startPostGameSample(),
  "end of an Arena game": () => startArenaPostGameSample(),
  "honor voting": () => startHonorSample(),
  celebrations: () => useCelebrationSample.getState().start(),
  "Clash bracket": () => startClashSample("bracket"),
  "loot with things in it": async () => (await (await import("@/features/loot/samples")).startLootSample(), go("loot")),
  "Behavior Standing": () => openHonorPanelSample(),
  "penalty notices": () => useNoticeSample.getState().start(),
  "ranked news": () => useRankedNoticeSample.getState().start(),
  "low priority queue": () => useLowPriorityWindow.setState({ hidden: false, sampleUntil: Date.now() + 60_000 }),
  "voice chat": () => useVoiceStore.getState().startSample(),
  "service status": () => useStatusSample.getState().toggle(),
  "The Sanctum": () => (startSanctumSample(), go("sanctum")),
};

export const screenCheck = {
  pages: PAGE_IDS.filter((p) => !ELSEWHERE.includes(p)) as string[],
  samples: Object.keys(SAMPLES),
  /** The page that is open, to go back to. */
  page: () => useNav.getState().page,
  phase: () => lcu.get<string>("/lol-gameflow/v1/gameflow-phase"),
  theme: (colour: string | null) => useThemeTry.getState().attempt(colour),
  async open(name: string) {
    const sample = SAMPLES[name];
    if (sample) await sample();
    else go(name as PageId);
  },
};

declare global {
  interface Window {
    hexcoreCheck?: typeof screenCheck;
  }
}

window.hexcoreCheck = screenCheck;
