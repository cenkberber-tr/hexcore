// The party voice channel, live: the client's data, what Hexcore adds to it (the open panel,
// "connecting"), and the calls. With a sample running (Debug window) nothing reaches the client.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import { playSound } from "@/lib/sounds";
import type { CurrentSummoner, Lobby } from "@/lib/types";
import { voiceMessage, voiceState, type VoiceAvailability, type VoiceParticipant, type VoiceSettings } from "@/lib/voice";
import { useConnection } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export const VOICE = "/lol-premade-voice/v1";
/** The client lists us a moment after the call that connects; past this it won't. */
const JOIN_WAIT = 6000;

interface VoiceSample {
  me: VoiceParticipant;
  others: VoiceParticipant[];
  connected: boolean;
  settings: VoiceSettings;
}

interface VoiceStore {
  open: boolean;
  joining: boolean;
  sample: VoiceSample | null;
  toggle(): void;
  close(): void;
  startSample(): void;
}

const person = (puuid: string, displayName: string, more: Partial<VoiceParticipant> = {}): VoiceParticipant => ({
  puuid,
  displayName,
  volume: 50,
  energy: 0,
  isMuted: false,
  isSpeaking: false,
  ...more,
});

export const useVoiceStore = create<VoiceStore>((set, get) => ({
  open: false,
  joining: false,
  sample: null,
  toggle: () => {
    if (get().open) return get().close();
    playSound("chatOpen");
    set({ open: true });
  },
  close: () => {
    if (!get().open) return;
    playSound("chatClose");
    set((s) => ({ open: false, sample: null, joining: s.sample ? false : s.joining }));
  },
  startSample: () =>
    set({
      open: true,
      joining: false,
      sample: {
        me: person("sample-me", "Hexcore"),
        others: [
          person("sample-1", "Nilüfer", { isSpeaking: true, energy: 70, volume: 80 }),
          person("sample-2", "Yusuf"),
          person("sample-3", "SummonerWithALongName", { isMuted: true, volume: 30 }),
        ],
        connected: false,
        settings: { inputMode: "voiceActivity", localMicMuted: false, micLevel: 50, autoJoin: false, muteOnConnect: true, pttKey: "[`]" },
      },
    }),
}));

/**
 * A path whose events carry its whole value: taken from them at once. Voice levels change several
 * times a second, too often to ask again after each (and to wait for a pause that never comes).
 */
function useLive<T>(path: string | null) {
  const { data, refetch } = useLcuQuery<T>(path, { retry: false });
  const connected = useConnection((s) => s.status.state === "connected");
  const addListener = useConnection((s) => s.addListener);
  const [live, setLive] = useState<{ value: T | undefined } | null>(null);
  useEffect(() => setLive(null), [data, connected]);
  useEffect(() => {
    if (!path) return;
    return addListener((e) => {
      if (e.uri === path) setLive({ value: e.eventType === "Delete" ? undefined : (e.data as T) });
    });
  }, [path, addListener]);
  return { data: live ? live.value : data, refetch };
}

export function useVoice() {
  const sample = useVoiceStore((s) => s.sample);
  const joining = useVoiceStore((s) => s.joining);
  const live = !sample;
  useEffect(() => {
    if (isTauri()) void subscribe([VOICE]).catch(() => undefined);
  }, []);
  const { phase } = useGameflow();
  const { data: availability } = useLive<VoiceAvailability>(live ? `${VOICE}/availability` : null);
  const people = useLive<VoiceParticipant[]>(live ? `${VOICE}/participants` : null);
  const settings = useLive<VoiceSettings>(live ? `${VOICE}/settings` : null);
  const { data: parental } = useLcuQuery<{ enabled?: boolean; isVoiceChatRestricted?: boolean }>(live ? `${VOICE}/parental-controls-status` : null, { retry: false });
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: lobby } = useLcuQuery<Lobby>(live && phase && phase !== "None" ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });

  const listed = Array.isArray(people.data) ? people.data : [];
  const participants = sample ? (sample.connected ? [sample.me, ...sample.others] : []) : listed;
  const shownSettings = sample ? sample.settings : settings.data;

  const there = participants.length > 0;
  useEffect(() => {
    if (there) useVoiceStore.setState({ joining: false });
  }, [there]);

  const setSample = (change: (s: VoiceSample) => VoiceSample) => useVoiceStore.setState((s) => (s.sample ? { sample: change(s.sample) } : s));
  const setSampleOther = (puuid: string, change: Partial<VoiceParticipant>) =>
    setSample((s) => ({ ...s, others: s.others.map((x) => (x.puuid === puuid ? { ...x, ...change } : x)) }));
  const setSampleSettings = (change: Partial<VoiceSettings>) => setSample((s) => ({ ...s, settings: { ...s.settings, ...change } }));

  /** One of the client's calls: says so when it fails, and shows what the client holds after it. */
  async function call(run: () => Promise<unknown>, failed: string) {
    try {
      await run();
      return true;
    } catch (e) {
      notify.error(failed, errorMessage(e));
      return false;
    } finally {
      void people.refetch();
      void settings.refetch();
    }
  }
  const personPath = (p: VoiceParticipant) => `${VOICE}/participants/${encodeURIComponent(p.puuid)}`;

  return {
    me,
    myPuuid: sample ? sample.me.puuid : me?.puuid,
    sample: !!sample,
    participants,
    settings: shownSettings,
    state: voiceState(participants, joining),
    message: voiceMessage({
      availability: sample ? { voiceChannelAvailable: true } : availability,
      participants,
      restricted: live && !!parental?.enabled && !!parental.isVoiceChatRestricted,
      custom: !!lobby?.gameConfig?.isCustom,
    }),
    /** In a game the game's own voice controls take over, as in the client. */
    inGame: live && phase === "InProgress",
    /** The client puts the panel away when a match is found. */
    away: live && (phase === "ReadyCheck" || phase === "InProgress"),

    async connect() {
      if (useVoiceStore.getState().joining) return;
      useVoiceStore.setState({ joining: true });
      if (sample) {
        window.setTimeout(() => {
          setSample((s) => ({ ...s, connected: true }));
          useVoiceStore.setState({ joining: false });
        }, 900);
        return;
      }
      const ok = await call(() => lcu.post(`${VOICE}/session`), t("Couldn't connect to voice chat"));
      if (ok) window.setTimeout(() => useVoiceStore.setState({ joining: false }), JOIN_WAIT);
      else useVoiceStore.setState({ joining: false });
    },
    async disconnect() {
      if (sample) return setSample((s) => ({ ...s, connected: false }));
      await call(() => lcu.del(`${VOICE}/session`), t("Couldn't disconnect from voice chat"));
    },
    async mute(p: VoiceParticipant) {
      if (sample) return setSampleOther(p.puuid, { isMuted: !p.isMuted });
      await call(() => lcu.put(`${personPath(p)}/mute`, p.isMuted ? 0 : 1), t("Couldn't mute the player"));
    },
    async setVolume(p: VoiceParticipant, volume: number) {
      if (sample) return setSampleOther(p.puuid, { volume });
      await call(() => lcu.put(`${personPath(p)}/volume`, volume), t("Couldn't change the volume"));
    },
    async muteSelf() {
      if (!shownSettings) return;
      const localMicMuted = !shownSettings.localMicMuted;
      if (sample) return setSampleSettings({ localMicMuted });
      await call(() => lcu.put(`${VOICE}/self/mute`, localMicMuted ? 1 : 0), t("Couldn't mute your microphone"));
    },
    async setMicLevel(micLevel: number) {
      if (sample) return setSampleSettings({ micLevel });
      await call(() => lcu.put(`${VOICE}/self/micLevel`, micLevel), t("Couldn't change the volume"));
    },
  };
}

export type Voice = ReturnType<typeof useVoice>;
