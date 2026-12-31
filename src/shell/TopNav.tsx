// The client's top bar, measured on the client at 1280×720: the logo and the
// Play button on the left, text tabs (LoL, Tools), a group of five icon tabs
// (Missions, Profile, Collection, Loot, Store), the wallet, and the player's own
// card above the social column with the window buttons over it.
//
// Motion: the active text tab's underline and the active icon tab's column
// slide from tab to tab; colours ease on hover; wallet amounts roll in when
// they change; hovering the player card opens a profile card.

import { RoseTab } from "./RoseTab";
import { inGameModeOf } from "@/lib/inGame";
import { useInGame } from "@/stores/inGame";
import { usePostGame } from "@/stores/postGame";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { PlayEmblem } from "./PlayEmblem";
import { VideoLayers } from "@/components/VideoLayers";
import { HoverTip } from "@/components/HoverTip";
import { openHonorPanel } from "@/stores/honorPanel";
import { GameImage } from "@/components/ui";
import { DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { useGameflow } from "@/hooks/useGameflow";
import { playSound } from "@/lib/sounds";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { profileIconUrl } from "@/lib/assets";
import { lcu, subscribe, isTauri } from "@/lib/lcu";
import { openPayments, usePayments } from "@/lib/payments";
import type { CurrentSummoner } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { openProfile } from "@/lib/openProfile";
import { useNav, type PageId } from "@/stores/navigation";
import { YOUR_SHOP_ICON, useYourShop } from "@/lib/yourShop";
import { t } from "@/i18n";
import { ConnectionIndicator, NotificationCenter, WindowControls } from "./ShellParts";
import { openPass } from "@/features/pass/passView";
import { useCollectionAlert } from "@/features/collection/newItems";
import { useIdentityNews } from "@/features/profile/identityNews";
import { Pip } from "@/components/Pip";
import { Count } from "./BarButton";
import { usePasses, useUnclaimed } from "@/lib/passes";
import { CLIENT_HOST } from "@/host/clientHost";
import { CLASH_ICON } from "@/features/clash/data";
import { SECTIONS, sectionOf, type SectionId } from "./sections";
import { presenceOf, PRESENCE_TEXT, type ChatMe, type Presence } from "./presence";
import { errorMessage, formatNumber } from "@/lib/format";
import { notify } from "@/stores/notifications";
import { partyOf, useActivity, type CardPlayer } from "./PlayerHoverCard";
import { usePlayerHover } from "./PlayerHover";
import { FRAME_MASK, HexEnd, HexFrame } from "./PlayHex";
import { ServiceStatus } from "@/features/status/ServiceStatus";

/** Stands in for your card while the client hasn't said who you are (nothing is hovered then). */
const EMPTY_PLAYER: CardPlayer = { puuid: "", gameName: "", gameTag: "", icon: 0, availability: "offline" };
import { SOCIAL_W, TOP_H } from "./metrics";
import { getCurrentWindow } from "@tauri-apps/api/window";

const STATIC = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";

/** The page last shown in each section, so its top tab returns there (like the client). */
const lastInSection = new Map<SectionId, PageId>();
useNav.subscribe((s) => {
  lastInSection.set(sectionOf(s.page), s.page);
});

function openSection(id: SectionId) {
  useNav.getState().go(lastInSection.get(id) ?? SECTIONS[id].pages[0]!.id);
}

function useSection(): SectionId {
  return useNav((s) => sectionOf(s.page));
}

// ---------------------------------------------------------------------------
// Play

/** The client's own Play button pictures and videos (rcp-fe-lol-static-assets). */
const STATIC_ASSETS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default";
type PlayVideo = "intro" | "hoverLoop" | "hoverOutro" | "release";
type PlayVariant = "play" | "party";
const PLAY_VIDEOS: Record<PlayVariant, Record<PlayVideo, string>> = {
  play: {
    intro: "play-button-enabled-intro",
    hoverLoop: "play-button-hover-loop",
    hoverOutro: "play-button-hover-outro",
    release: "play-button-release",
  },
  party: {
    intro: "lobby-button-intro",
    hoverLoop: "lobby-button-hover-loop",
    hoverOutro: "lobby-button-hover-outro",
    release: "lobby-button-release",
  },
};
const PLAY_VARIANTS = Object.keys(PLAY_VIDEOS) as PlayVariant[];
const PLAY_VIDEO_NAMES = Object.keys(PLAY_VIDEOS.play) as PlayVideo[];
const PLAY_PICTURES = ["play-button-default", "play-button-hover", "play-button-lobby-default", "play-button-lobby-hover", "play-button-disabled"] as const;
/** The phases in which the client's button is the way back to the party (its service:play-button). */
const PARTY_PHASES = ["Lobby", "Matchmaking", "ReadyCheck", "ChampSelect"];

/**
 * The Play button as the client builds it (patcher-play-button, 162x40): its frame, the
 * chevron picture for the state (146x58, 20px in) and over it, at the same place (their
 * frames line up with the picture), the client's videos with
 * transparency: a light-up when it becomes usable, a glow that loops at once on hover and
 * fades out on leave, and a burst on click. Our own logo sits on the left in place of the
 * client's. With Reduce motion only the pictures change. While the player is in a party it
 * becomes the client's Party button, with its own pictures, videos and sounds.
 */
function PlayButton() {
  const active = useSection() === "play";
  const { phase } = useGameflow();
  const connected = useConnection((s) => s.status.state === "connected");
  const inGameDismissed = useInGame((s) => s.dismissed);
  const inGameSample = useInGame((s) => !!s.sample);
  const inGamePhase = phase !== undefined && inGameModeOf(phase) !== null;
  const canRestoreInGame = inGameDismissed && (inGamePhase || inGameSample);
  const enabled = (connected && !inGamePhase) || canRestoreInGame;
  const variant: PlayVariant = !canRestoreInGame && PARTY_PHASES.includes(phase ?? "") ? "party" : "play";
  // On the Play pages the button rests greyed out (after its click burst), as in the client;
  // leaving them brings it back to life with the light-up. If the in-game screen was tucked away,
  // Play stays lit so clicking it returns to the match.
  const live = enabled && (!active || canRestoreInGame);
  const reduceMotion = useReduceMotion();
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [video, setVideo] = useState<PlayVideo | null>(null);
  const hovering = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const layers = useRef<HTMLDivElement>(null);

  // Lights up each time it becomes usable or changes between Play and Party; going to the Play pages lets the click burst finish.
  // A button disabled under the pointer sends no mouse-leave: ask the page whether it is still there,
  // or the hover glow would start by itself after the light-up.
  useEffect(() => {
    hovering.current = !!root.current?.matches(":hover");
    setHover(hovering.current);
    setVideo((cur) => (live ? "intro" : enabled && cur === "release" ? cur : null));
  }, [live, enabled, variant]);
  function ended(name: PlayVideo) {
    setVideo((cur) => {
      if (cur !== name) return cur;
      if (name === "release" && active && !canRestoreInGame) return null;
      if (name === "release") return hovering.current ? "hoverLoop" : "hoverOutro";
      if (name === "intro") return hovering.current ? "hoverLoop" : null;
      return null;
    });
  }

  function press() {
    if (!live) return;
    playSound(variant);
    if (!reduceMotion) setVideo("release");
    if (canRestoreInGame) {
      useInGame.getState().setDismissed(false);
      return;
    }
    useNav.getState().go(phase === "ChampSelect" ? "champselect" : "lobby");
  }

  const bursting = video === "release";
  const grey = !enabled || (active && !canRestoreInGame && !bursting);
  // On the Play pages the picture under the click burst is already the greyed one: the burst
  // ends on that same shape, so nothing of the lit arrow shows while it fades out.
  const picture = grey || (active && !canRestoreInGame && enabled) ? "play-button-disabled" : `play-button-${variant === "party" ? "lobby-" : ""}${hover ? "hover" : "default"}`;
  const buttonLabel = canRestoreInGame
    ? phase === "Reconnect" || phase === "FailedToLaunch"
      ? t("Reconnect")
      : t("In Game")
    : variant === "party"
      ? t("Party")
      : t("Play");
  return (
    <div className="flex h-full items-center pl-[30px]">
      <div
        ref={root}
        data-sound="none"
        className="group relative h-[40px] w-[162px]"
        onMouseEnter={() => {
          hovering.current = true;
          setHover(true);
          if (live) playSound(`${variant}Hover`);
          // The bright hover loop starts at once (the client's hover intro is a dim second before
          // it), cutting the light-up short; only the click burst finishes first.
          if (live) setVideo((cur) => (cur === "release" ? cur : "hoverLoop"));
        }}
        onMouseLeave={() => {
          hovering.current = false;
          setHover(false);
          setPressed(false);
          setVideo((cur) => (cur === "hoverLoop" ? "hoverOutro" : cur));
        }}
        onPointerDown={() => setPressed(live)}
        onPointerUp={() => setPressed(false)}
        onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
        onBlur={() => setFocused(false)}
      >
        <HexFrame grey={grey} />
        {/* The frame's left end is ours, and HexEnd draws what is in `layers` (PlayHex.tsx).
            The frame's two pictures differ by a pixel here and there: a slow crossfade hides it. */}
        {(["play-button-frame-default", "play-button-frame-disabled"] as const).map((name) => (
          <span
            key={name}
            aria-hidden
            className="theme-art pointer-events-none absolute inset-0 bg-contain bg-center bg-no-repeat transition-opacity duration-500 ease-in-out"
            style={{ backgroundImage: `url(${STATIC_ASSETS}/images/${name}.png)`, maskImage: FRAME_MASK, WebkitMaskImage: FRAME_MASK, opacity: (name === "play-button-frame-disabled") === grey ? 1 : 0 }}
          />
        ))}
        <div ref={layers} className="pointer-events-none absolute inset-0 opacity-0">
        {/* The pictures stacked, crossfading between states. */}
        {PLAY_PICTURES.map((name) => (
          <img
            key={name}
            src={`${STATIC_ASSETS}/images/${name}.png`}
            alt=""
            draggable={false}
            className="absolute left-[20px] top-[-9px] h-[58px] w-[146px] max-w-none transition-opacity duration-150"
            style={{ opacity: name === picture ? 1 : 0 }}
          />
        ))}
        {!reduceMotion &&
          PLAY_VARIANTS.map((v) => (
            <VideoLayers
              key={v}
              names={PLAY_VIDEO_NAMES}
              src={(name) => `${STATIC_ASSETS}/videos/${PLAY_VIDEOS[v][name]}.webm`}
              current={v === variant ? video : null}
              loop={(name) => name === "hoverLoop"}
              onEnded={(name) => v === variant && ended(name)}
              className="pointer-events-none absolute left-[20px] top-[-9px] h-[58px] w-[146px] max-w-none"
            />
          ))}
        </div>
        <HexEnd layers={layers} watch={`${picture} ${video} ${variant}`} />
        {/* Our logo, in the client's place for its own; a click on it works as Play. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          disabled={!live}
          onClick={press}
          className="absolute left-[-13px] top-[-7px] z-10 flex h-[54px] w-[64px] items-center justify-center disabled:pointer-events-none"
        >
          <span className={`transition-[filter] duration-200 ${!grey && (hover || focused || bursting) ? "drop-shadow-[0_0_7px_rgba(58,168,255,0.75)] brightness-110" : ""}`}>
            <PlayEmblem size={44} on={!grey && (hover || focused || bursting)} pressed={pressed} />
          </span>
        </button>
        <button
          type="button"
          onClick={press}
          disabled={!live}
          className="absolute left-[36px] top-0 h-full w-[calc(100%-34px)] p-[6px] disabled:pointer-events-none"
        >
          <span
            className={`flex h-full w-[calc(100%-16px)] items-center justify-center font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] transition-colors ${
              // On the Play pages the text dims with the click burst (its light is gone in about
              // half a second), not after it.
              grey || (active && !canRestoreInGame && enabled) ? "text-grey-3 duration-500" : "text-gold-1 duration-200"
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={buttonLabel} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12, ease: EASE }}>
                {buttonLabel}
              </motion.span>
            </AnimatePresence>
          </span>
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs

function TextTab({ id }: { id: SectionId }) {
  const active = useSection() === id;
  const label = SECTIONS[id].label;
  return (
    <button
      type="button"
      data-sound="tab"
      onClick={() => openSection(id)}
      aria-current={active ? "page" : undefined}
      className={`nav-tab flex h-full items-center px-[12px] font-display text-[14px] font-bold uppercase tracking-[0.075em] transition-colors duration-150 ${
        active ? "text-gold-1" : "text-gold-soft hover:text-gold-1"
      }`}
    >
      {/* "LoL" keeps its own casing, as in the client. */}
      <span className={label === "LoL" ? "normal-case" : ""}>{label === "LoL" ? label : t(label)}</span>
    </button>
  );
}

/** An icon tab: the client's own single-colour icon, drawn in the text colour. */
function IconTab({ id, icon, light = false }: { id: SectionId; icon: string; /** Something new is there. */ light?: boolean }) {
  const active = useSection() === id;
  // These pages need the client: dimmed while it is closed, still open (they offer to start it).
  const connected = useConnection((s) => s.status.state === "connected");
  const label = t(SECTIONS[id].label);
  const mask = `url(${icon.startsWith("http") ? icon : `${STATIC}/${icon}`}) center / contain no-repeat`;
  return (
    <button
      type="button"
      data-sound="tab"
      onClick={() => openSection(id)}
      title={connected ? label : t("{page} · Needs the client", { page: label })}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`nav-tab group relative flex h-full w-[48px] items-center justify-center transition-[color,opacity] duration-300 ${active ? "text-gold-1" : "text-gold-soft hover:text-gold-1"} ${connected || active ? "" : "opacity-45 hover:opacity-80"}`}
    >
      <span aria-hidden className="relative block h-[24px] w-[24px] bg-current transition-transform duration-150 group-active:scale-95" style={{ mask, WebkitMask: mask }} />
      {/* As in the client, not on the page that is open. */}
      {light && !active && <Pip className="left-[35px] top-[26px]" />}
    </button>
  );
}

/** Collection, with the client's light when something new came to it. */
const CollectionTab = () => <IconTab id="collection" icon="nav-icon-collections.svg" light={useCollectionAlert()} />;

/** The divider between groups of icon tabs, fading out at both ends (the client's right-nav-vertical-rule). */
const IconDivider = () => <span aria-hidden className="mt-[13px] h-[57px] w-[2px] shrink-0 bg-gradient-to-b from-transparent via-gold-soft to-transparent" />;

// ---------------------------------------------------------------------------
// Wallet

interface Wallet {
  RP?: number;
  lol_blue_essence?: number;
}

const WALLET = '/lol-inventory/v1/wallet?currencyTypes=["RP","lol_blue_essence"]';

/** A number that rolls in when it changes. */
function Amount({ value }: { value: number | undefined }) {
  const roll = useTransition(DURATION.fade);
  // The client writes wallet amounts without grouping
  // ("1401"), and from a hundred thousand up in thousands ("144 K"); resting on it tells the rest.
  const text = value === undefined ? "–" : value >= 100_000 ? t("{n}K", { n: Math.floor(value / 1000) }) : String(value);
  return (
    <span className="relative inline-flex overflow-hidden">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span key={text} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={roll}>
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function WalletAmounts() {
  useEffect(() => {
    if (isTauri()) void subscribe(["/lol-inventory/v1/wallet"]).catch(() => undefined);
  }, []);
  const connected = useConnection((s) => s.status.state === "connected");
  const { data } = useLcuQuery<Wallet>(WALLET, { refetchOn: ["/lol-inventory/v1/wallet"] });
  const show = connected && !!data;
  const opening = usePayments((s) => s.opening);
  // Kept in place while the client is closed (dimmed, with dashes), so the bar doesn't shift.
  return (
    <motion.div
      initial={false}
      animate={{ opacity: show ? 1 : 0.45 }}
      transition={{ duration: DURATION.fade }}
      className={`relative h-[53px] w-[117px] font-display text-[14px] font-bold tracking-[0.075em] text-gold-1 ${show ? "" : "pointer-events-none"}`}
      title={show ? "" : t("Needs the client")}
    >
      <div className="absolute inset-x-0 top-0 h-[28px] rounded-[14px] border border-[rgba(161,156,140,.5)] bg-hex-black" title={t("Riot Points")}>
        <img src={`${STATIC}/images/icon-rp-32.png`} alt="" className="absolute left-[10px] top-[6px] h-[15px] w-[15px]" draggable={false} />
        <span className="absolute left-[32px] top-[4px] leading-[18px]">
          <Amount value={show ? data?.RP : undefined} />
        </span>
        <button
          type="button"
          disabled={opening !== null}
          onClick={() => void openPayments("rp")}
          className="absolute left-[91px] top-[3px] h-[20px] w-[20px] bg-[image:var(--up)] bg-center bg-no-repeat hover:bg-[image:var(--up-hover)] disabled:opacity-50"
          style={{ "--up": `url(${STATIC}/images/rp-top-up-nav-resting.svg)`, "--up-hover": `url(${STATIC}/images/rp-top-up-nav-hover.svg)` } as CSSProperties}
          aria-label={t("Buy RP")}
          title={t("Buy RP")}
        />
      </div>
      <div className="absolute left-0 top-[32px] h-[19px]" title={show && data?.lol_blue_essence !== undefined ? `${t("Blue Essence")}: ${formatNumber(data.lol_blue_essence)}` : t("Blue Essence")}>
        <img src={`${STATIC}/images/icon-be-150.png`} alt="" className="absolute left-[9px] top-[1px] h-[17px] w-[17px] max-w-none" draggable={false} />
        <span className="absolute left-[34px] top-0 leading-[18px]">
          <Amount value={show ? data?.lol_blue_essence : undefined} />
        </span>
      </div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------
// Player card

/**
 * The summoner icon with the level-progress ring and the level under it, measured on the
 * client: the XP arc fills clockwise from the bottom, the icon in it, and over both the client's own
 * gold ring with the plate for the level.
 */
function LevelIcon({ me }: { me: CurrentSummoner }) {
  const news = useIdentityNews();
  const pct = Math.max(0, Math.min(100, me.percentCompleteForNextLevel ?? 0));
  return (
    <div className="relative h-[70px] w-[70px] shrink-0">
      <div
        className="absolute inset-[7px] rounded-full transition-[background] duration-500"
        style={{ background: `conic-gradient(from 180deg, rgb(var(--teal-3)) ${pct * 3.6}deg, rgb(var(--teal-5)) 0)` }}
      />
      <div className="absolute inset-[11px] rounded-full bg-hex-black" />
      <GameImage src={profileIconUrl(me.profileIconId)} alt="" className="absolute left-[14px] top-[14px] h-[44px] w-[44px] rounded-full" />
      <span aria-hidden className="absolute inset-0 bg-[length:76px_76px] bg-center bg-no-repeat" style={{ backgroundImage: "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/social_panel_level_ring.png)" }} />
      <span className="absolute left-[20px] top-[52px] w-[32px] text-center font-display text-[11px] font-bold leading-[18px] tracking-[0.075em] text-grey-1">{me.summonerLevel}</span>
      {/* The client's light: something new in Customize Your Identity. */}
      {news && <Pip className="left-[69px] top-[9px]" />}
    </div>
  );
}

const STATUSES: { id: string; label: string; presence: Presence }[] = [
  { id: "chat", label: "Online", presence: "online" },
  { id: "away", label: "Away", presence: "away" },
  { id: "mobile", label: "Mobile", presence: "mobile" },
  { id: "offline", label: "Appear offline", presence: "offline" },
];

const HONOR_PROFILE = "/lol-honor-v2/v1/profile";

/** Your honor level on your card; it opens the Behavior Standing drawer, as in the client. */
function HonorBadge() {
  const { data } = useLcuQuery<{ honorLevel?: number }>(HONOR_PROFILE, { refetchOn: [HONOR_PROFILE], retry: false });
  const level = data?.honorLevel ?? 0;
  if (level < 1 || level > 5) return null;
  const label = t("Honor level {n}", { n: level });
  return (
    <HoverTip side="left" tip={<div className="px-[10px] py-[8px]">{t("Honor")}</div>} className="absolute right-[34px] top-[43.5px] z-10 h-[18px] w-[18px]">
      <button type="button" onClick={openHonorPanel} aria-label={label} className="block h-[18px] w-[18px] transition-[filter] duration-150 hover:brightness-[1.15]">
        <img src={`https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default/badge-honor-${level}.svg`} alt="" draggable={false} className="h-[18px] w-[18px]" />
      </button>
    </HoverTip>
  );
}

/**
 * The status under your name; it opens the client's status menu:
 * availability and the status message, applied through chat.
 */
function StatusLine({ chat, presence, away }: { chat: ChatMe | undefined; presence: Presence; /** "View Profile" has its place. */ away: boolean }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  useEffect(() => {
    if (open) setMessage(chat?.statusMessage ?? "");
  }, [open, chat?.statusMessage]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  const put = (body: Record<string, string>) => lcu.put("/lol-chat/v1/me", body).catch((e) => notify.error(t("Could not change your status"), errorMessage(e)));
  // In a lobby or a game the client writes that here too ("4/5 ARAM: Mayhem"), as on friends' rows.
  const activity = useActivity({ ...EMPTY_PLAYER, availability: chat?.availability ?? "chat", lol: chat?.lol });
  const busy = !!partyOf(chat?.lol) || ["inGame", "championSelect", "inQueue"].includes(chat?.lol?.gameStatus ?? "");
  const text = busy ? activity.text : chat?.statusMessage || t(PRESENCE_TEXT[presence]);
  return (
    <div ref={box} className="relative">
      <button type="button" data-sound="statusMenu" onClick={() => setOpen((o) => !o)} className={`group block h-[16px] w-full overflow-hidden text-left text-[12px] tracking-[0.025em] ${SLIDE} ${away ? AWAY : "left-0"}`} aria-label={t("Change status")}>
        <span className={`presence-${presence} absolute inset-0 flex items-center gap-[5px]`}>
          <span className="presence-dot shrink-0" />
          <span className="truncate">{text}</span>
          <ChevronDown size={12} className={`shrink-0 text-gold-soft transition-all duration-150 ${open ? "rotate-180 opacity-100" : "opacity-0 group-hover:opacity-100"}`} />
        </span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={pop}
            className="absolute right-[-24px] top-[22px] z-[150] w-[200px] border border-gold-5 bg-hex-black py-[4px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
          >
            {STATUSES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => (setOpen(false), void put({ availability: s.id }))}
                className={`flex w-full items-center gap-[8px] px-[12px] py-[6px] text-left text-[13px] transition-colors hover:bg-grey-4 ${chat?.availability === s.id ? "text-gold-1" : "text-gold-soft"}`}
              >
                <span className={`presence-${s.presence}`}>
                  <span className="presence-dot" />
                </span>
                {t(s.label)}
              </button>
            ))}
            <div className="mx-[10px] my-[4px] h-px bg-hex-line" />
            <input
              value={message}
              maxLength={100}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                setOpen(false);
                void put({ statusMessage: message.trim() });
              }}
              placeholder={t("Status message")}
              title={t("Status message (Enter to save)")}
              className="lol-input mx-[8px] mb-[4px] h-[28px] w-[calc(100%-16px)] px-2 text-[12px]"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The client's mark before "View Profile". */
const PROFILE_MARK = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/nav-icon-profile.svg) center / contain no-repeat";

/**
 * What slides on the card: moved by its place, not by a transform, and on a layer of its own all along
 * (`will-change: opacity`, never transform). Drawn on one only while it moves, the letters jumped a part
 * of a pixel as they came to rest.
 */
const SLIDE = "relative transition-[left,opacity] duration-[225ms] [transition-timing-function:cubic-bezier(0,0,0,1)] [will-change:opacity]";
const AWAY = "pointer-events-none left-[135px] opacity-0";

function PlayerCard() {
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: me } = useLcuQuery<CurrentSummoner>("/lol-summoner/v1/current-summoner", { refetchOn: ["/lol-summoner/v1/current-summoner"] });
  const { data: chat } = useLcuQuery<ChatMe & Omit<CardPlayer, "availability" | "statusMessage" | "lol">>("/lol-chat/v1/me", { refetchOn: ["/lol-chat/v1/me"] });
  const presence = chat ? presenceOf(chat) : "online";
  const ready = connected && !!me;
  // Your own card goes through the same hover as the friends' (PlayerHover): left of this block,
  // the card's top a little under the icon's middle and its pointer near its top, as measured on
  // the client.
  const block = useRef<HTMLDivElement>(null);
  const card = useMemo<CardPlayer | null>(
    () =>
      me
        ? { ...(chat ?? {}), puuid: me.puuid, gameName: me.gameName, gameTag: me.tagLine, icon: chat?.icon || me.profileIconId, availability: chat?.availability ?? "chat", lol: chat?.lol, mine: true }
        : null,
    [me, chat],
  );
  const hoverMe = usePlayerHover("me", card ?? EMPTY_PLAYER, () => {
    const left = block.current?.getBoundingClientRect().left ?? window.innerWidth;
    return { right: Math.round(window.innerWidth - left + 5), top: 28, notch: 20 };
  });
  const hoverTo = (on: boolean) => (on ? hoverMe.onMouseEnter() : hoverMe.onMouseLeave());
  // Over the icon "View Profile" comes in from the left in place of the name, the status and what
  // stands beside them, as in the client (.social-identity-transition-container: 135px, 225 ms).
  const [onIcon, setOnIcon] = useState(false);
  const openMine = () => {
    hoverMe.close();
    // Also back from another player's, on the same page.
    void openProfile();
  };
  // No line between the wallet and the player card: the social column's border starts under the bar.
  return (
    <div ref={block} className="top-nav-player relative flex h-full shrink-0" style={{ width: SOCIAL_W }}>
      <div className="absolute right-[4px] top-[4px] z-10">
        <WindowControls />
      </div>
      <div className={`transition-opacity duration-[225ms] ${onIcon && ready ? "pointer-events-none opacity-0" : ""}`}>
        <div className="absolute right-[4px] top-[41.5px] z-10">
          <NotificationCenter />
        </div>
        {ready && <HonorBadge />}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {ready ? (
          <motion.div
            key="me"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATION.fade, ease: EASE }}
            className="flex min-w-0 flex-1 items-start gap-[5px] pl-[4px] pt-[5px] text-left"
          >
            {/* The icon and the name open the profile; the status line below has its own menu. */}
            <button
              type="button"
              onClick={openMine}
              onMouseEnter={() => (setOnIcon(true), hoverTo(true))}
              onMouseLeave={() => (setOnIcon(false), hoverTo(false))}
              aria-label={t("View Profile")}
            >
              <LevelIcon me={me} />
            </button>
            {/* The two stand beside each other and move as one; clipped here, clear of the icon. */}
            <div className={`relative mt-[20px] min-w-0 flex-1 ${onIcon ? "[overflow-x:clip]" : ""}`}>
            <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-[135px] overflow-hidden">
              <div className={`flex h-full items-center gap-[5px] whitespace-nowrap text-[12px] leading-[16px] text-gold-soft ${SLIDE} ${onIcon ? "left-0" : "left-[-135px] opacity-0"}`}>
                <span className="h-[11px] w-[11px] shrink-0 bg-current" style={{ mask: PROFILE_MARK, WebkitMask: PROFILE_MARK }} />
                {t("View Profile")}
              </div>
            </div>
            <div className="min-w-0 pr-[50px]">
              <button
                type="button"
                onClick={openMine}
                onMouseEnter={() => hoverTo(true)}
                onMouseLeave={() => hoverTo(false)}
                className={`block max-w-full truncate font-display text-[14px] font-bold leading-[18px] tracking-[0.0375em] text-gold-1 ${SLIDE} ${onIcon ? AWAY : "left-0"}`}
              >
                {me.gameName}
              </button>
              <div className="mt-[3px]">
                <StatusLine chat={chat} presence={presence} away={onIcon} />
              </div>
            </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="offline"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: DURATION.fade, ease: EASE }}
            className="flex min-w-0 flex-1 items-center pl-[11px] pt-[2px]"
          >
            <ConnectionIndicator />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The client's own tickets for the event passes. */
const PASS_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default/event-hub/passes.svg";

/** The client's button for the event passes, left of its other icons while one is open; one for them all, as there. */
function PassTab() {
  const passes = usePasses();
  const unclaimed = useUnclaimed(passes);
  const active = useSection() === "pass";
  // Only inside the client: the page is the client's own, seen through Hexcore.
  if (!CLIENT_HOST || !passes.length) return null;
  const label = t("Events");
  const mask = `url("${PASS_ICON}") center / contain no-repeat`;
  return (
    <>
      <button
        type="button"
        data-sound="tab"
        onClick={() => openPass()}
        title={label}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={`nav-tab group relative flex h-full w-[48px] items-center justify-center transition-colors duration-300 ${active ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}
      >
        <span aria-hidden className="relative block h-[24px] w-[24px] bg-current transition-transform duration-150 group-active:scale-95" style={{ mask, WebkitMask: mask }} />
        {unclaimed > 0 ? <Count n={unclaimed} className="absolute left-[33px] top-[25px]" /> : passes.some((p) => p.showPip) && !active && <Pip className="left-[35px] top-[26px]" />}
      </button>
      <IconDivider />
    </>
  );
}

/**
 * The client's Your Shop icon, left of the Store: lit while the client has the shop open,
 * greyed otherwise (the dev app still opens its sample page).
 */
function YourShopTab() {
  const { live } = useYourShop();
  const active = useSection() === "yourshop";
  const label = t(SECTIONS.yourshop.label);
  const mask = `url(${YOUR_SHOP_ICON}) center / contain no-repeat`;
  const usable = live || import.meta.env.DEV;
  return (
    <button
      type="button"
      onClick={() => usable && openSection("yourshop")}
      title={live ? label : t("{page} · Closed right now", { page: label })}
      aria-label={label}
      aria-disabled={!live}
      aria-current={active ? "page" : undefined}
      className={`nav-tab group flex h-full w-[48px] items-center justify-center transition-[color,opacity] duration-300 ${
        live || active ? (active ? "text-gold-1" : "text-gold-soft hover:text-gold-1") : `text-grey-2 opacity-60 ${usable ? "hover:opacity-90" : "cursor-default"}`
      }`}
    >
      <span aria-hidden className="relative block h-[24px] w-[24px] bg-current transition-transform duration-150 group-active:scale-95" style={{ mask, WebkitMask: mask }} />
    </button>
  );
}

// ---------------------------------------------------------------------------

export function TopNav() {
  // The bar moves the window (inside the client, the client's window).
  const drag = { "data-tauri-drag-region": true };
  const postGame = usePostGame((s) => s.open);
  const inGame = useInGame((s) => s.open);
  const bare = postGame || inGame;
  const profile = useNav((s) => s.page === "profile");
  const leftRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (leftRef.current) leftRef.current.inert = bare;
  }, [bare]);
  // Any empty spot in the bar's top half moves the window too (the drag region attribute only
  // covers the element it sits on, not the gaps around the tabs, wallet and player card).
  const dragFromGap = (e: ReactMouseEvent<HTMLElement>) => {
    if (e.button !== 0 || !isTauri()) return;
    if (e.clientY - e.currentTarget.getBoundingClientRect().top > TOP_H / 2) return;
    const target = e.target as Element;
    // Tauri already drags from the elements marked as drag regions.
    if (target.hasAttribute("data-tauri-drag-region") || target.closest("button, a, input, textarea, [role=button], [role=menu]")) return;
    e.preventDefault();
    void getCurrentWindow().startDragging();
  };
  return (
    // Over the end-of-game and in-game screens only the player card stays, as in the client.
    <header {...drag} onMouseDown={dragFromGap} className={`top-nav relative z-30 flex shrink-0 items-stretch justify-end ${bare ? "top-nav-bare" : ""}`} style={{ height: TOP_H }}>
      {/* A layer of its own: on the bar itself the blur would hold its menus inside it. */}
      {!bare && <span aria-hidden className={`top-nav-glass ${profile ? "top-nav-glass-profile" : ""}`} />}
      <div ref={leftRef} className={`flex min-w-0 flex-1 items-stretch transition-opacity duration-300 ${bare ? "opacity-0" : ""}`}>
      <PlayButton />
      <div className="ml-[36px] flex items-stretch">
        <ServiceStatus />
        <div className="-mx-[12px] flex items-stretch">
          <TextTab id="home" />
          <TextTab id="tools" />
        </div>
      </div>
      <div {...drag} className="flex-1" />
      <div className="flex items-stretch">
        {/* No Missions or Profile tabs: the player card opens the profile, the bottom bar the Objectives window. */}
        <RoseTab divider={<IconDivider />} />
        <PassTab />
        <IconTab id="clash" icon={CLASH_ICON} />
        <IconDivider />
        <CollectionTab />
        <IconTab id="loot" icon="nav-icon-loot.svg" />
        <IconDivider />
        <YourShopTab />
        <IconTab id="store" icon="nav-icon-store.svg" />
        <IconDivider />
      </div>
      <div className="pl-[23px] pr-[35px] pt-[16px]">
        <WalletAmounts />
      </div>
      </div>
      <PlayerCard />
    </header>
  );
}
