// Party voice ("League Voice") as the client reports it at /lol-premade-voice/v1. The Riot Client
// carries the sound itself; Hexcore only shows who is connected and sends the client's own calls.
// Pure: what the panel and its button show, from the client's answers.

export interface VoiceAvailability {
  enabled?: boolean;
  /** There is a party channel to connect to. */
  voiceChannelAvailable?: boolean;
  /** The client lost its voice server. */
  showDisconnectedState?: boolean;
}

export interface VoiceParticipant {
  puuid: string;
  displayName?: string;
  /** 0 to 100. */
  volume: number;
  /** How loud they are right now, 0 to 100. */
  energy: number;
  isMuted: boolean;
  isSpeaking: boolean;
}

export type VoiceInputMode = "pushToTalk" | "voiceActivity";

export interface VoiceSettings {
  currentCaptureDeviceHandle?: string;
  inputMode: VoiceInputMode;
  localMicMuted: boolean;
  micLevel: number;
  autoJoin: boolean;
  muteOnConnect: boolean;
  vadSensitivity?: number;
  /** "[`]", or "[<Unbound>]". */
  pttKey?: string;
}

export interface VoiceDevice {
  handle: string;
  name: string;
  usable?: boolean;
  is_current_device?: boolean;
}

export type VoiceState = "connected" | "connecting" | "disconnected";

/** Anybody in the channel means we are in it too: the client lists nobody from outside. */
export function voiceState(participants: VoiceParticipant[], joining: boolean): VoiceState {
  if (participants.length > 0) return "connected";
  return joining ? "connecting" : "disconnected";
}

/** Why the panel shows a message where the party's list would be. */
export type VoiceMessage = "restricted" | "error" | "custom" | "noParty" | "connect" | "alone" | null;

export function voiceMessage(v: {
  availability: VoiceAvailability | undefined;
  participants: VoiceParticipant[];
  /** A parent has turned voice off for the account. */
  restricted: boolean;
  /** In a custom game's lobby. */
  custom: boolean;
}): VoiceMessage {
  if (v.restricted) return "restricted";
  if (v.availability?.showDisconnectedState) return "error";
  if (v.participants.length === 1) return "alone";
  if (v.participants.length > 1) return null;
  if (v.availability?.voiceChannelAvailable) return "connect";
  return v.custom ? "custom" : "noParty";
}

/** The push to talk key to show, null when none is set. The client may list several: "[a],[b]". */
export function pttKeyName(raw: string | undefined): string | null {
  const key = raw?.split("],[")[0]!.replace(/^\[|\]$/g, "");
  return !key || key === "<Unbound>" ? null : key;
}

/** The green glow around a 32 px portrait, wider the louder the player is. */
export function haloBlur(energy: number): number {
  if (energy <= 0) return 0;
  return 32 * (1.5 - 1.2) * (Math.min(100, energy) / 100) + 1;
}
