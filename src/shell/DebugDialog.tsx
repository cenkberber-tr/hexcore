// The developer tools' Debug window: every action that only exists for development, in one place,
// instead of keyboard shortcuts nobody remembers, and what Hexcore is connected to with its log. Opened
// from Settings › App and data (stores/developer.ts). F5 is the only key for it: it reloads the UI (and
// puts Hexcore's own window back to its size when it has one).

import { useNav } from "@/stores/navigation";
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import type { ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { Tabs } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { isTauri } from "@/lib/lcu";
import { CLIENT_HOST } from "@/host/clientHost";
import { useSampleChampSelect } from "@/features/champselect/model";
import { useClashSample } from "@/features/clash/data";
import { startClashSample, stopClashSample } from "@/features/clash/sample";
import { startHonorSample } from "@/features/honor/sample";
import { startArenaSample, startInGameSample } from "@/features/ingame/sample";
import { useCelebrationSample } from "@/features/celebrations/useCelebrations";
import { useNoticeSample } from "@/features/notices/AccountNotices";
import { useRankedNoticeSample } from "@/features/notices/RankedNotices";
import { useStatusSample } from "@/features/status/ServiceStatus";
import { startArenaPostGameSample, startPostGameSample } from "@/features/postgame/sample";
import { useReadyCheckSample } from "@/features/readycheck/ReadyCheckOverlay";
import { useLowPriorityWindow } from "@/hooks/useLowPriority";
import { useLootSample } from "@/features/loot/api";
import { startSanctumSample, stopSanctumSample, useSanctumSample } from "@/features/loot/sanctum/data";
import { useVoiceStore } from "@/features/voice/useVoice";
import type { InGameMode } from "@/lib/inGame";
import { useDeveloperTools } from "@/stores/developer";
import { openHonorPanelSample } from "@/stores/honorPanel";
import { notify } from "@/stores/notifications";
import { useSessionState } from "@/stores/sessionState";
import { t, tk } from "@/i18n";
import { ApiConsole } from "./ApiConsole";
import { Diagnostics } from "./Diagnostics";

const useDebug = create<{ open: boolean; set(open: boolean): void }>((set) => ({ open: false, set: (open) => set({ open }) }));

export const openDebug = () => useDebug.getState().set(true);

const IN_GAME: { mode: InGameMode; label: string }[] = [
  { mode: "loading", label: tk("Loading screen") },
  { mode: "in-progress", label: tk("Game in progress") },
  { mode: "reconnect", label: tk("Reconnect") },
  { mode: "failed-to-launch", label: tk("Failed to launch") },
  { mode: "waiting-stats", label: tk("Waiting for Stats") },
  { mode: "waiting-pre-eog", label: tk("Waiting for the end of game") },
];

export function DebugDialog() {
  const open = useDebug((s) => s.open);
  const on = useDeveloperTools();
  const [tab, setTab] = useSessionState<"samples" | "diagnostics" | "console">("debug.tab", "samples");
  if (!on) return null;
  const close = () => useDebug.getState().set(false);
  /** Runs an action with the window closed, so its screen shows at once. */
  const run = (action: () => unknown) => () => {
    close();
    void Promise.resolve()
      .then(action)
      .catch((e) => notify.error(t("Couldn't load the sample"), errorMessage(e)));
  };

  return (
    <Modal open={open} onClose={close} label={t("Debug")} className="w-[720px]">
      <div className="px-6 pb-5 pt-5">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Debug")}</h2>
        <p className="mt-1 text-[12px] leading-[16px] text-grey-1">{t("Development tools. Samples never send anything to the client. F5 reloads the UI.")}</p>

        <Tabs
          className="mt-3"
          tabs={[
            { id: "samples", label: t("Samples") },
            { id: "diagnostics", label: t("Diagnostics") },
            { id: "console", label: t("API Console") },
          ]}
          value={tab}
          onChange={setTab}
        />
        {/* One height for all, so the window stays where it is. */}
        <FadeSwitch id={tab} className="h-[428px] pt-4">
          {tab === "diagnostics" ? <Diagnostics /> : tab === "console" ? <ApiConsole /> : <Samples run={run} />}
        </FadeSwitch>

        <div className="mt-4 flex justify-end">
          <button type="button" className="lol-btn" onClick={close}>
            {t("Close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Samples({ run }: { run: (action: () => unknown) => () => void }) {
  const clashOn = useClashSample((s) => s.sample !== null);
  const lootOn = useLootSample((s) => s.api !== null);
  const sanctumOn = useSanctumSample((s) => s.on);
  const ownWindow = isTauri() && !CLIENT_HOST;
  return (
    <>
      <Group title={t("Pages and notices")}>
        <Action onClick={run(() => {
          useSampleChampSelect.getState().start();
          // The draft shows on its own page.
          useNav.getState().go("champselect");
        })}>{t("Champion select")}</Action>
        <Action onClick={run(() => {
          useSampleChampSelect.getState().start("mayhem");
          useNav.getState().go("champselect");
        })}>{t("ARAM: Mayhem champion select")}</Action>
        {([["signup", t("Clash: sign-up")], ["team", t("Clash: team")], ["phone", t("Clash: no phone")], ["bracket", t("Clash: bracket")]] as const).map(([kind, label]) => <Action key={kind} onClick={run(() => startClashSample(kind))}>{label}</Action>)}
        {clashOn && <Action onClick={run(stopClashSample)}>{t("Clash (turn off)")}</Action>}
        <Action onClick={run(() => useReadyCheckSample.getState().start())}>{t("Match Found")}</Action>
        <Action onClick={run(() => useLowPriorityWindow.setState({ hidden: false, sampleUntil: Date.now() + 60_000 }))}>{t("Low Priority Queue")}</Action>
        <Action onClick={run(() => startPostGameSample())}>{t("End of game")}</Action>
        <Action onClick={run(() => startArenaPostGameSample())}>{t("End of an Arena game")}</Action>
        <Action onClick={run(() => startHonorSample())}>{t("Honor voting")}</Action>
        <Action onClick={run(() => openHonorPanelSample())}>{t("Behavior Standing")}</Action>
        <Action onClick={run(() => useNoticeSample.getState().start())}>{t("Penalty notices")}</Action>
        <Action onClick={run(() => useRankedNoticeSample.getState().start())}>{t("Ranked news")}</Action>
        <Action onClick={run(() => useVoiceStore.getState().startSample())}>{t("Voice chat")}</Action>
        <Action onClick={run(() => useStatusSample.getState().toggle())}>{t("Service status")}</Action>
        <Action onClick={run(() => useCelebrationSample.getState().start())}>{t("Level-up celebrations")}</Action>
        <Action
          onClick={run(async () => {
            const loot = await import("@/features/loot/samples");
            if (lootOn) return loot.stopLootSample();
            await loot.startLootSample();
            useNav.getState().go("loot");
          })}
        >
          {lootOn ? t("Loot (turn off)") : t("Loot")}
        </Action>
        <Action
          onClick={run(() => {
            if (sanctumOn) return stopSanctumSample();
            startSanctumSample();
            useNav.getState().go("sanctum");
          })}
        >
          {sanctumOn ? t("The Sanctum (turn off)") : t("The Sanctum")}
        </Action>
      </Group>

      <Group title={t("In-game screen")}>
        {IN_GAME.map((x) => (
          <Action key={x.mode} onClick={run(() => startInGameSample(x.mode))}>
            {t(x.label)}
          </Action>
        ))}
        <Action onClick={run(() => startArenaSample())}>{t("Arena in progress")}</Action>
      </Group>

      <Group title={t("Window")}>
        <Action onClick={run(() => window.location.reload())}>{t("Reload the UI")}</Action>
        {ownWindow && <Action onClick={run(() => invoke("window_reset"))}>{t("Reset size and position")}</Action>}
      </Group>
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4">
      <h3 className="mb-2 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-gold-4">{title}</h3>
      <div className="grid grid-cols-3 gap-2">{children}</div>
    </section>
  );
}

function Action({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="lol-btn-ghost lol-btn-sm h-[30px] justify-start !px-2.5 text-left !text-[11px] !tracking-[0.03em]">
      {children}
    </button>
  );
}
