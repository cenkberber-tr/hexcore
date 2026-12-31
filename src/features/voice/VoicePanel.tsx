// The client's party voice: its microphone button and the panel that rises beside the social
// column. Sizes, pictures and states are the client's (its lol-parties-comm-panel). Team voice is
// off in the client, so only the party's channel is here.
import { useEffect, type MouseEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Minus } from "lucide-react";
import { playerMenu } from "@/components/PlayerMenu";
import { GameImage } from "@/components/ui";
import { DURATION, EASE, FadeSwitch, useTransition } from "@/components/motion";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { profileIconUrl } from "@/lib/assets";
import type { CurrentSummoner } from "@/lib/types";
import { haloBlur, pttKeyName, type VoiceMessage, type VoiceParticipant } from "@/lib/voice";
import { BarButton } from "@/shell/BarButton";
import { useChat } from "@/stores/chat";
import { useConnection } from "@/stores/connection";
import { openSettings } from "@/stores/settingsDialog";
import { t, tk } from "@/i18n";
import { useVoice, useVoiceStore, type Voice } from "./useVoice";
import { ArtButton, Level, VOICE_ART } from "./VoiceControls";

/** The chat window's width and the gap to it, when both are open. */
const BESIDE_CHAT = 548 + 8;

const MESSAGES: Record<NonNullable<VoiceMessage>, string> = {
  restricted: tk("Voice chat is turned off on this account. Talk to your parent or guardian to turn it on."),
  error: tk("Voice chat is unavailable right now."),
  custom: tk("Voice chat isn't available in custom games while spectating is allowed."),
  noParty: tk("Join a party with your friends to use voice chat."),
  connect: tk("Connect to talk with your party."),
  alone: tk("Party members show here when they connect to voice chat."),
};
const STATES = { connected: tk("Connected"), connecting: tk("Connecting…"), disconnected: tk("Disconnected") };
const STATE_COLOR = { connected: "text-[#3cb44b]", connecting: "text-gold-soft", disconnected: "text-grey-1" };

/** The microphone button of the bottom bars. A green dot says you are in the channel. */
export function VoiceButton({ tall }: { tall?: boolean } = {}) {
  const open = useVoiceStore((s) => s.open);
  const connected = useConnection((s) => s.status.state === "connected");
  const voice = useVoice();
  const { away } = voice;
  useEffect(() => {
    if (away) useVoiceStore.getState().close();
  }, [away]);
  return (
    <BarButton
      tall={tall}
      label={t("Voice chat")}
      sound="none"
      active={open}
      disabled={(!connected && !voice.sample) || voice.inGame}
      disabledTitle={connected ? t("Use the game's own voice controls while you play.") : undefined}
      onClick={() => useVoiceStore.getState().toggle()}
      count={0}
      sprite={`${VOICE_ART}/voice-button.png`}
    >
      <span
        aria-hidden
        className={`absolute right-[4px] top-[4px] h-[7px] w-[7px] rounded-full bg-[#3cb44b] shadow-[0_0_0_2px_rgb(var(--hex-black))] transition-opacity duration-200 ${
          voice.state === "connected" ? "opacity-100" : "opacity-0"
        }`}
      />
    </BarButton>
  );
}

/** Sits at the bottom right of its box, left of the chat window when that is open. Taller than the
 *  client's, so a full party fits without scrolling. */
export function VoicePanel() {
  const open = useVoiceStore((s) => s.open);
  const right = useChat((s) => s.open) ? BESIDE_CHAT : 0;
  const rise = useTransition(DURATION.modal);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="voice"
          role="region"
          aria-label={t("Voice chat")}
          data-sound="social"
          initial={{ opacity: 0, right }}
          animate={{ opacity: 1, right }}
          exit={{ opacity: 0, transition: { duration: DURATION.modal * 0.7, ease: EASE } }}
          transition={rise}
          className="absolute bottom-0 z-30 flex h-[386px] w-[288px] flex-col border border-grey-4 bg-hex-black shadow-[0_-8px_30px_rgba(0,0,0,0.6)]"
        >
          <Panel />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Panel() {
  const voice = useVoice();
  const { participants, myPuuid, message, state } = voice;
  const others = participants.filter((p) => p.puuid !== myPuuid);
  return (
    <>
      <header className="flex h-[47px] shrink-0 items-center gap-[8px] border-b border-gold-5 px-[8px]">
        <span className="flex-1 font-display text-[14px] font-bold uppercase tracking-[0.05em] text-gold-1">{t("Voice")}</span>
        <ArtButton name="settings" label={t("Voice settings")} onClick={() => openSettings("voice")} />
        <button
          type="button"
          data-sound="none"
          onClick={() => useVoiceStore.getState().close()}
          aria-label={t("Minimize")}
          title={t("Minimize")}
          className="flex h-[18px] w-[18px] items-center justify-center text-grey-1 transition-colors duration-150 hover:text-gold-1"
        >
          <Minus size={15} />
        </button>
      </header>
      <FadeSwitch id={message ?? "people"} className="flex min-h-0 flex-1 flex-col">
        {message ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <img src={`${VOICE_ART}/voice-poro.png`} alt="" draggable={false} className="h-[112px] w-[112px]" />
            <p className="w-[220px] text-[14px] leading-[18px] text-grey-1">{t(MESSAGES[message])}</p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-[11px]">
            <h3 className="py-[8px] font-display text-[12px] font-bold uppercase tracking-[0.075em] text-gold-1">{t("Party")}</h3>
            {others.map((p) => (
              <Member key={p.puuid} p={p} voice={voice} />
            ))}
          </div>
        )}
      </FadeSwitch>
      <div
        className={`flex h-[32px] shrink-0 items-center justify-between border-b border-grey-4 bg-gradient-to-t from-white/10 to-transparent px-[11px] text-[14px] transition-colors duration-200 ${STATE_COLOR[state]}`}
      >
        <FadeSwitch id={state} className="min-w-0 truncate">
          {t(STATES[state])}
        </FadeSwitch>
        {state === "connected" ? (
          <ArtButton name="disconnect" sound="voiceOff" label={t("Disconnect from voice chat")} onClick={() => void voice.disconnect()} />
        ) : (
          <ArtButton name="reconnect" sound="voiceOn" label={t("Connect to voice chat")} disabled={state === "connecting" || message !== "connect"} onClick={() => void voice.connect()} />
        )}
      </div>
      <Me voice={voice} />
    </>
  );
}

function Member({ p, voice }: { p: VoiceParticipant; voice: Voice }) {
  const { data } = useLcuQuery<CurrentSummoner>(voice.sample ? null : `/lol-summoner/v2/summoners/puuid/${encodeURIComponent(p.puuid)}`, { retry: false });
  const name = data?.gameName || p.displayName || t("A player");
  return (
    <Row onMenu={playerMenu({ gameName: data?.gameName, tagLine: data?.tagLine, puuid: p.puuid })} icon={data?.profileIconId} name={name} speaking={p.isSpeaking && !p.isMuted} energy={p.energy}>
      <Level value={p.volume} label={(n) => t("Volume: {n}%", { n })} onSet={(v) => void voice.setVolume(p, v)} />
      <ArtButton name={p.isMuted ? "muted" : "mute"} label={p.isMuted ? t("Unmute {name}", { name }) : t("Mute {name}", { name })} pressed={p.isMuted} onClick={() => void voice.mute(p)} />
    </Row>
  );
}

function Me({ voice }: { voice: Voice }) {
  const { settings, me, myPuuid, participants } = voice;
  const mine = participants.find((p) => p.puuid === myPuuid);
  const ptt = settings?.inputMode === "pushToTalk";
  const key = pttKeyName(settings?.pttKey);
  const muted = !ptt && !!settings?.localMicMuted;
  const off = !settings || voice.message === "error" || voice.message === "restricted";
  const note = !ptt ? undefined : key ? t("Push to talk: {key}", { key }) : t("Push to talk: no key");
  return (
    <div className="relative shrink-0 pl-[14px] pr-[11px] transition-colors duration-150 hover:bg-white/[0.05]">
      <span aria-hidden className="absolute inset-y-0 left-0 w-[7px] bg-gold-4" />
      <Row icon={me?.profileIconId} name={me?.gameName ?? mine?.displayName ?? ""} note={note} speaking={!!mine?.isSpeaking && !muted} energy={mine?.energy ?? 0}>
        <Level value={settings?.micLevel ?? 0} disabled={off} label={(n) => t("Input volume: {n}%", { n })} onSet={(v) => void voice.setMicLevel(v)} />
        <ArtButton
          name={muted ? "mic-muted" : "mic"}
          disabledArt="mic-disabled"
          disabled={off || ptt}
          label={ptt ? t("Disabled while you use push to talk.") : muted ? t("Unmute yourself") : t("Mute yourself")}
          pressed={muted}
          sound={muted ? "voiceUnmute" : "voiceMute"}
          onClick={() => void voice.muteSelf()}
        />
      </Row>
    </div>
  );
}

/** A player: their portrait with the green glow while they talk, the name, then the controls. */
function Row({ icon, name, note, speaking, energy, onMenu, children }: { onMenu?: (e: MouseEvent) => void; icon?: number; name: string; note?: string; speaking: boolean; energy: number; children: ReactNode }) {
  return (
    <div className="flex h-[54px] items-center gap-[9px]" onContextMenu={onMenu}>
      <span
        className="h-[32px] w-[32px] shrink-0 rounded-full transition-shadow duration-150"
        style={{ boxShadow: speaking ? `0 0 0 1px #4bb44b, 0 0 ${haloBlur(energy)}px 1px #36d987` : "0 0 0 1px rgb(var(--gold-4)), 0 0 0px 0px #36d987" }}
      >
        <GameImage src={icon ? profileIconUrl(icon) : null} alt="" className="h-full w-full rounded-full bg-hex-black" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-[6px] text-[14px] leading-[18px]">
          <span className="truncate text-gold-soft" title={name}>
            {name}
          </span>
          {note && <span className="ml-auto shrink-0 text-[11px] text-grey-2">{note}</span>}
        </div>
        <div className="flex items-center gap-[10px]">{children}</div>
      </div>
    </div>
  );
}
