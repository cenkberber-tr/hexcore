// Settings › Game › Voice chat: the client's own voice settings. Every change goes straight to the
// client, and what shows is what the client holds afterwards. The push to talk key is set in the
// client's settings; here it only shows.
import { useEffect, type ReactNode } from "react";
import { Panel, Select, Toggle } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import { pttKeyName, type VoiceDevice, type VoiceInputMode, type VoiceSettings } from "@/lib/voice";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { VOICE } from "./useVoice";
import { Level } from "./VoiceControls";

/** The client's handle (and English name) for "whatever Windows uses". */
const DEFAULT_DEVICE = "Default System Device";

export function VoiceSettingsTab() {
  useEffect(() => {
    if (isTauri()) void subscribe([VOICE]).catch(() => undefined);
  }, []);
  const { data: s, refetch } = useLcuQuery<VoiceSettings>(`${VOICE}/settings`, { retry: false, refetchOn: [`${VOICE}/settings`] });
  const { data: devices, refetch: refetchDevices } = useLcuQuery<VoiceDevice[]>(`${VOICE}/capturedevices`, { retry: false, refetchOn: [`${VOICE}/capturedevices`] });

  async function put(path: string, value: string | number | boolean) {
    try {
      await lcu.put(`${VOICE}/${path}`, value);
    } catch (e) {
      notify.error(t("Couldn't change the voice setting"), errorMessage(e));
    }
    void refetch();
    void refetchDevices();
  }

  if (!s) {
    return (
      <Panel title={t("Voice chat")} bodyClassName="p-4">
        <p className="text-[12px] text-grey-faint">{t("Voice settings show here while the client is open.")}</p>
      </Panel>
    );
  }

  const deviceName = (handle: string, name: string) => (handle === DEFAULT_DEVICE ? t("Default system device") : name);
  const list = Array.isArray(devices) ? devices : [];
  const current = list.find((d) => d.is_current_device)?.handle ?? s.currentCaptureDeviceHandle ?? DEFAULT_DEVICE;
  const options = list.map((d) => ({ value: d.handle, label: deviceName(d.handle, d.name) }));
  if (!options.some((o) => o.value === current)) options.unshift({ value: current, label: deviceName(current, current) });
  const modes: { id: VoiceInputMode; label: string }[] = [
    { id: "pushToTalk", label: t("Push to talk") },
    { id: "voiceActivity", label: t("Voice activity") },
  ];
  const key = pttKeyName(s.pttKey);
  return (
    <div className="flex flex-col gap-4">
      <Panel title={t("Input")} bodyClassName="flex flex-col gap-3 p-4">
        <Field label={t("Input device")}>
          <Select value={current} onChange={(v) => void put("capturedevices", v)} options={options} aria-label={t("Input device")} className="w-full" />
        </Field>
        <Field label={t("Input volume")}>
          <Level value={s.micLevel} label={(n) => t("Input volume: {n}%", { n })} onSet={(v) => void put("self/micLevel", v)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {modes.map((m) => (
            <button key={m.id} type="button" className="lol-card px-2 py-2 text-center text-[12px]" data-selected={s.inputMode === m.id} onClick={() => void put("self/inputMode", m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <FadeSwitch id={s.inputMode}>
          {s.inputMode === "pushToTalk" ? (
            <p className="flex min-h-[36px] items-center text-[12px] text-grey-faint">
              {key ? t("You talk while you hold {key}. The key is set in the client's own settings.", { key }) : t("No push to talk key is set. Set one in the client's own settings.")}
            </p>
          ) : (
            <Field label={t("Voice activation threshold")}>
              <Level value={s.vadSensitivity ?? 0} label={(n) => t("Voice activation threshold: {n}%", { n })} onSet={(v) => void put("self/activationSensitivity", v)} />
            </Field>
          )}
        </FadeSwitch>
      </Panel>
      <Panel title={t("Voice chat")} bodyClassName="px-4 py-1">
        <Toggle checked={s.autoJoin} onChange={(v) => void put("self/autoJoin", v)} label={t("Join party voice automatically")} />
        <Toggle checked={s.muteOnConnect} onChange={(v) => void put("self/muteOnConnect", v)} label={t("Mute me when I connect to voice chat")} />
      </Panel>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-[36px] items-center justify-between gap-6">
      <span className="text-[13px] text-gold-1">{label}</span>
      <span className="flex w-[280px] shrink-0 items-center">{children}</span>
    </div>
  );
}
