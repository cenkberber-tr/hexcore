// Settings › Client › Voice chat, as the client lays it out: joining, the microphone with its test
// and level ring, and how it opens (by voice or by a key). Everything is saved in the client's
// own voice preferences, which it applies at once.
import { ArtBack } from "@/components/ArtBack";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Mic } from "lucide-react";
import { ConfirmDialog, Select } from "@/components/ui";
import { FadeSwitch } from "@/components/motion";
import { Caption, Check, Line, Section, SETTINGS_ART, Slide, useReset } from "@/features/settings/clientParts";
import { usePrefs } from "@/hooks/useClientSettings";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { micRing, MIC_ZONE, savedButton, savedKey, shownKey, UNBOUND } from "@/lib/clientSettings";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { VoiceDevice, VoiceInputMode } from "@/lib/voice";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";
import { VOICE } from "./useVoice";

/** The client's handle (and English name) for "whatever Windows uses". */
const DEFAULT_DEVICE = "Default System Device";
const MIC_TEST = `${VOICE}/mic-test`;

const ACCOUNT = { autoJoin: true, autoJoinTeamVoice: true, muteOnConnect: true, inputMode: "voiceActivity" as VoiceInputMode, pushToTalkKey: UNBOUND, pushToTalkTeamKey: UNBOUND };
const LOCAL = { currentCaptureDeviceHandle: DEFAULT_DEVICE, inputVolume: 50, vadAuto: false, vadSensitivity: 65, noiseSuppressionEnabled: true };

export function VoiceSettingsTab() {
  useEffect(() => {
    if (isTauri()) void subscribe([VOICE]).catch(() => undefined);
  }, []);
  const account = usePrefs<typeof ACCOUNT>("account", "lol-premade-voice", 1);
  const local = usePrefs<typeof LOCAL>("local", "lol-premade-voice", 1);
  const a = { ...ACCOUNT, ...account.values };
  const l = { ...LOCAL, ...local.values };
  const { data: devices } = useLcuQuery<VoiceDevice[]>(`${VOICE}/capturedevices`, { retry: false, keep: true, refetchOn: [`${VOICE}/capturedevices`] });
  const { data: teamVoice } = useLcuQuery<boolean>("/lol-client-config/v3/client-config/lol.client_settings.team_voice.enabled", { retry: false, keep: true });
  const { data: parents } = useLcuQuery<{ enabled?: boolean; isVoiceChatRestricted?: boolean }>("/lol-parental-controls/v1/status", { retry: false, keep: true });
  const saveAccount = account.save;
  const saveLocal = local.save;
  useReset(useCallback(() => Promise.all([saveAccount(ACCOUNT), saveLocal(LOCAL)]), [saveAccount, saveLocal]));
  const [binding, setBinding] = useState<"pushToTalkKey" | "pushToTalkTeamKey" | null>(null);

  const deviceName = (handle: string, name: string) => (handle === DEFAULT_DEVICE ? t("Default system device") : name);
  const options = (Array.isArray(devices) ? devices : []).map((d) => ({ value: d.handle, label: deviceName(d.handle, d.name) }));
  const current = l.currentCaptureDeviceHandle;
  if (!options.some((o) => o.value === current)) options.unshift({ value: current, label: deviceName(current, current) });
  const modes: { id: VoiceInputMode; label: string }[] = [
    { id: "voiceActivity", label: t("Voice activity") },
    { id: "pushToTalk", label: t("Push to talk") },
  ];
  const restricted = !!parents?.enabled && !!parents.isVoiceChatRestricted;

  return (
    <Line id="voice" className="">
      {restricted && <p className="mb-[15px] text-[12px] text-gold-3">{t("Voice has been disabled on this account. Please talk to your parent or guardian to enable this feature.")}</p>}
      <div className={restricted ? "pointer-events-none opacity-40" : ""}>
        <Section title={t("Voice Settings")} first>
          <Check label={t("Join party voice automatically")} checked={a.autoJoin} onChange={(v) => void account.save({ autoJoin: v })} />
          {teamVoice && <Check label={t("Join team voice automatically")} checked={a.autoJoinTeamVoice} onChange={(v) => void account.save({ autoJoinTeamVoice: v })} />}
          <Check label={t("Mute me when I connect to voice chat")} checked={a.muteOnConnect} onChange={(v) => void account.save({ muteOnConnect: v })} />
        </Section>
        <Section title={t("Input Settings")}>
          <Caption>{t("Input device")}</Caption>
          <MicTest>
            <Select size="sm" value={current} onChange={(v) => void local.save({ currentCaptureDeviceHandle: v })} options={options} aria-label={t("Input device")} className="w-[350px]" />
          </MicTest>
          <Slide value={l.inputVolume} label={(n) => t("Input Volume (Gain): {n}%", { n })} onSave={(n) => void local.save({ inputVolume: n })} width={465} className="mb-[8px] mt-[12px]" />
          <p className="mb-[12px] text-[10px] font-bold leading-[16px] tracking-[0.05em] text-[#a09b8c]">
            {t("Press the microphone next to the input device to set yours up. Speak normally and change where it stands and its volume until the ring sits in the shaded area and turns gold.")}
          </p>
          {/* The client offers it with team voice only. */}
          {teamVoice && <Check label={t("Enable Noise Suppression")} checked={l.noiseSuppressionEnabled} onChange={(v) => void local.save({ noiseSuppressionEnabled: v })} />}
        </Section>
        <hr className="mb-[14px] h-px border-0 bg-[#1e2328]" />
        <Section title={t("Party Voice Input Mode")} first>
          <p className="mb-[14px] text-[12px] leading-[16px] text-[#a09b8c]">{t("You can change how party voice opens. Team voice always uses push to talk.")}</p>
          <div className="mb-[18px] flex" role="radiogroup" aria-label={t("Party Voice Input Mode")}>
            {modes.map((m) => {
              const on = a.inputMode === m.id;
              return (
                <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => void account.save({ inputMode: m.id })} className="group flex w-[232px] items-center gap-[10px] text-[12px]">
                  <span className={`ml-[3px] flex h-[10px] w-[10px] rotate-45 items-center justify-center border transition-colors duration-150 ${on ? "border-gold-2" : "border-gold-4 group-hover:border-gold-2"}`}>
                    <span className={`h-[4px] w-[4px] bg-gold-1 transition-opacity duration-150 ${on ? "opacity-100" : "opacity-0"}`} />
                  </span>
                  <span className={`transition-colors duration-150 ${on ? "text-gold-1" : "text-[#a09b8c] group-hover:text-gold-1"}`}>{m.label}</span>
                </button>
              );
            })}
          </div>
          <FadeSwitch id={a.inputMode} className="min-h-[136px]">
            {a.inputMode === "voiceActivity" ? (
              <>
                <Check label={t("Automatically set voice activity")} checked={l.vadAuto} onChange={(v) => void local.save({ vadAuto: v })} />
                <Slide
                  value={l.vadSensitivity}
                  label={(n) => (l.vadAuto ? t("Voice Activation Threshold: Auto") : t("Voice Activation Threshold: {n}%", { n }))}
                  onSave={(n) => void local.save({ vadSensitivity: n })}
                  disabled={l.vadAuto}
                  width={465}
                />
              </>
            ) : (
              <div className="flex gap-[36px]">
                <KeyTile label={t("Push to talk: party")} icon="party-voice-keybind-icon" saved={a.pushToTalkKey} onClick={() => setBinding("pushToTalkKey")} />
                {teamVoice && <KeyTile label={t("Push to talk: team")} icon="team-voice-key-bind-icon" saved={a.pushToTalkTeamKey} onClick={() => setBinding("pushToTalkTeamKey")} />}
              </div>
            )}
          </FadeSwitch>
        </Section>
      </div>
      <KeyDialog
        open={binding !== null}
        saved={binding ? a[binding] : UNBOUND}
        onClose={() => setBinding(null)}
        onSave={(key) => {
          if (binding) void account.save({ [binding]: key });
          setBinding(null);
        }}
      />
    </Line>
  );
}

/** Quiet this long, the ring goes away. */
const SILENCE = 500;
/** The level of speech stands out this much over the room's noise. */
const OVER_NOISE = 6;

/** The device's dropdown, the button that lets you hear yourself, and the ring that shows how loud you are. */
function MicTest({ children }: { children: ReactNode }) {
  const { data } = useLcuQuery<{ isLoopbackEnabled?: boolean }>(MIC_TEST, { retry: false, refetchOn: [MIC_TEST] });
  const [on, setOn] = useState(false);
  const [level, setLevel] = useState<number | null>(null);
  const mine = useRef(false);
  useEffect(() => setOn(!!data?.isLoopbackEnabled), [data]);
  useEffect(() => {
    let smooth: number | null = null;
    let at = 0;
    let quiet = 0;
    const stop = useConnection.getState().addListener((e) => {
      if (e.uri !== MIC_TEST) return;
      const m = e.data as { fastEnergyMeter?: number; noiseFloorMeter?: number; isLoopbackEnabled?: boolean } | null;
      const now = m?.fastEnergyMeter ?? 0;
      if (!m?.isLoopbackEnabled || now === 0 || now - (m.noiseFloorMeter ?? 0) < OVER_NOISE) return;
      const t1 = performance.now();
      smooth = smooth === null ? now : smooth + (1 - Math.exp(-Math.min(50, t1 - at) / 200)) * (now - smooth);
      at = t1;
      setLevel(smooth);
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => setLevel(null), SILENCE);
    });
    return () => {
      stop();
      window.clearTimeout(quiet);
      // Leaving the page ends the test.
      if (mine.current) void lcu.del(MIC_TEST).catch(() => undefined);
    };
  }, []);
  async function toggle() {
    const next = !on;
    setOn(next);
    setLevel(null);
    mine.current = next;
    try {
      await (next ? lcu.post(MIC_TEST) : lcu.del(MIC_TEST));
    } catch (e) {
      mine.current = false;
      setOn(!next);
      notify.error(t("Couldn't test the microphone"), errorMessage(e));
    }
  }
  const shown = on && level !== null;
  const good = shown && level >= MIC_ZONE.low && level <= MIC_ZONE.high;
  const ring = shown ? micRing(level) : 0;
  return (
    <div className="flex h-[32px] items-center">
      {children}
      <button
        type="button"
        aria-pressed={on}
        aria-label={on ? t("Stop testing the microphone") : t("Test the microphone")}
        title={on ? t("Stop testing the microphone") : t("Test the microphone")}
        onClick={() => void toggle()}
        className={`ml-[12px] flex h-[32px] w-[32px] shrink-0 items-center justify-center border transition-colors duration-150 ${on ? "border-gold-2 bg-gold-5/60 text-gold-1" : "border-gold-5 bg-hex-black text-gold-soft hover:border-gold-3 hover:text-gold-1"}`}
      >
        <Mic size={16} />
      </button>
      <span aria-hidden className={`relative ml-[12px] h-[32px] w-[40px] shrink-0 transition-opacity duration-150 ${on ? "" : "opacity-35"}`}>
        <span
          className={`absolute left-1/2 top-1/2 h-[32px] w-[32px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[9px] transition-[border-color,box-shadow] duration-150 ${
            good ? "border-gold-3/30 [box-shadow:0_0_0_1px_rgb(var(--gold-2)),inset_0_0_0_1px_rgb(var(--gold-2))]" : "border-[#a09b8c]/20 [box-shadow:0_0_0_1px_rgba(160,155,140,.55),inset_0_0_0_1px_rgba(160,155,140,.55)]"
          }`}
        />
        <span
          className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[width,height,box-shadow] duration-100 ${good ? "border-2 border-gold-3 [box-shadow:0_0_6px_1px_rgb(var(--gold-3)/.7)]" : "border border-dashed border-[#a09b8c]"} ${shown ? "" : "opacity-0"}`}
          style={{ width: ring, height: ring }}
        />
      </span>
    </div>
  );
}

/** A push to talk key on the client's key art; a click sets another. */
function KeyTile({ label, icon, saved, onClick }: { label: string; icon: string; saved: string; onClick: () => void }) {
  const key = shownKey(saved);
  return (
    <div className="flex flex-col items-center">
      <div className="mb-[10px] text-[12px] text-[#a09b8c]">{label}</div>
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${key ? [key.held, key.key].filter(Boolean).join(" + ") : t("Not set")}`}
        className="group/key relative isolate flex h-[100px] w-[60px] flex-col items-center text-gold-1 active:text-gold-5"
      >
        <ArtBack src={`${SETTINGS_ART}/hotkey-background.png`} className="theme-art [background-position:-180px_0] group-hover/key:[background-position:-240px_0] group-active/key:[background-position:-120px_0]" />
        <span className="h-[24px] w-[50px] truncate text-center text-[11px] leading-[24px]">{key?.held}</span>
        <span className={`flex h-[50px] w-[56px] items-center justify-center overflow-hidden uppercase ${!key ? "text-[12px]" : key.key.length > 3 ? "text-[13px]" : key.key.length > 1 ? "text-[20px]" : "text-[30px]"}`}>{key?.key ?? t("Set")}</span>
        <span className="flex h-[24px] items-center">
          <img src={`${SETTINGS_ART}/${icon}.png`} alt="" className="mr-[2px] h-[19px] w-[19px] object-contain" />
          <img src={`${SETTINGS_ART}/mic-hover.png`} alt="" className="h-[17px] w-[17px]" />
        </span>
      </button>
    </div>
  );
}

function KeyDialog({ open, saved, onClose, onSave }: { open: boolean; saved: string; onClose: () => void; onSave: (key: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setPicked(null);
    const onKey = (e: KeyboardEvent) => {
      const key = savedKey(e);
      // Tab, Enter and Space would work the dialog's buttons, Escape would close it: here they are keys too.
      e.preventDefault();
      e.stopPropagation();
      if (key) setPicked(key);
    };
    const onMouse = (e: MouseEvent) => {
      const button = savedButton(e);
      if (!button) return;
      e.preventDefault();
      setPicked(button);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onMouse, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onMouse, true);
    };
  }, [open]);
  const now = shownKey(picked ?? saved);
  return (
    <ConfirmDialog open={open} title={t("Press a key to bind")} confirmLabel={t("Save")} confirmDisabled={picked === null} onCancel={onClose} onConfirm={() => picked && onSave(picked)}>
      <div className="mb-[10px] font-display text-[24px] font-bold uppercase leading-[31px] text-gold-1">{now ? [now.held, now.key].filter(Boolean).join(" + ") : t("Empty")}</div>
      <button type="button" className="text-[12px] text-gold-soft underline transition-colors duration-150 hover:text-gold-1 disabled:pointer-events-none disabled:opacity-40" disabled={!now} onClick={() => setPicked(UNBOUND)}>
        {t("Unbind")}
      </button>
      <p className="mt-[10px] text-[12px] italic text-[#5c5b57]">{t("The game may already use this key. Check your in-game keys so they don't clash.")}</p>
    </ConfirmDialog>
  );
}
