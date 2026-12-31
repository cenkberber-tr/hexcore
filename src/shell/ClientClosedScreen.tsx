// While the client is closed (or Hexcore is still connecting to it) the whole window is the
// sign-in screen, laid out like the client's old login screen: a video fills the window (the
// client's old login screens, skins' animated splashes, Riot's trailers, one after another; its name, sound and
// the gear that chooses what plays are bottom right), the Hexcore mark sits
// top left, the sign-in panel under it (username and password, and the accounts that can sign
// in with one click; the list folds away and stays so). A handle at its edge slides the panel off
// its side, as the home page's menu, and a button in its header moves it to the right, where the
// old client had it (many old login screens keep their champion on the left); both are
// remembered. "Saved accounts" grows the
// panel in place, over the video, into the full accounts list (no dialog here); Back shrinks it.
// It lies over the shell, which stays mounted underneath and shows as the screen fades away
// once the client is connected. Settings still opens over it (z-[100] is below dialogs).
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { animate, AnimatePresence, motion, useIsPresent, useMotionValue, type MotionValue } from "framer-motion";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowLeft, ArrowLeftRight, ChevronLeft, ChevronUp, LogIn, UsersRound } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { QuickSignInList } from "@/components/QuickSignIn";
import { Collapse, DURATION, EASE, useReduceMotion, useTransition, ScreenPresence } from "@/components/motion";
import { Checkbox, Spinner } from "@/components/ui";
import { useDialogEscape } from "@/components/Modal";
import { isTauri } from "@/lib/lcu";
import { useLoginBackdrop, useLoginMoves, type Backdrop } from "@/lib/loginBackdrop";
import { rememberSilent } from "@/lib/loginVideos";
import { accounts, loginLetGo } from "@/lib/accounts";
import { CancelSignIn } from "@/components/CancelSignIn";
import { explainAccountError } from "@/lib/accountErrors";
import { notify } from "@/stores/notifications";
import { invoke } from "@tauri-apps/api/core";
import { useAccountLogin } from "@/stores/accountLogin";
import { closeAccounts, openAccounts, useAccountsDialog } from "@/stores/accountsDialog";
import { useConnection } from "@/stores/connection";
import { useSettings } from "@/stores/settings";
import logoGlow from "@/assets/logo-glow.webp";
import { t } from "@/i18n";
import { BackdropBar } from "./BackdropBar";
import { WindowControls } from "./ShellParts";
import { useBarZoom } from "./useBarZoom";
import { useVideoSound } from "./useVideoSound";
import { YouTubeLayer, YouTubeStage } from "./YouTubeLayer";

const loadAccountsPage = () => import("@/features/accounts/AccountsPage");
const AccountsPage = lazy(loadAccountsPage);

/** Whether the shell is covered by the sign-in screen. */
export function useClientClosedScreen() {
  return useConnection((s) => s.status.state !== "connected");
}

export function ClientClosedScreen() {
  const shown = useClientClosedScreen();
  const fade = useTransition(DURATION.morph);
  // Signed in from here: the accounts list belonged to this screen, so it leaves with it.
  const wasShown = useRef(shown);
  useEffect(() => {
    if (wasShown.current && !shown && useAccountsDialog.getState().open) closeAccounts();
    wasShown.current = shown;
  }, [shown]);
  // A list opened before the client went away (an account switch) now belongs to this screen too.
  const accountsOpen = useAccountsDialog((s) => s.open);
  useEffect(() => {
    if (shown && accountsOpen) useAccountsDialog.setState({ fromSignIn: true });
  }, [shown, accountsOpen]);
  // The empty top strip moves the window, like the top bar it stands in for.
  const drag = (e: ReactMouseEvent<HTMLElement>) => {
    const on = e.target as Element;
    // React passes on presses from the gear's menu too, though it lies elsewhere in the page.
    if (e.button !== 0 || !isTauri() || !e.currentTarget.contains(on) || on.closest("button, label, a, input")) return;
    e.preventDefault();
    void getCurrentWindow().startDragging();
  };
  return (
    <ScreenPresence shown={shown} initial={false}>
      {shown && (
        <motion.div
          key="client-closed"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          // While it fades out the app under it already takes clicks.
          exit={{ opacity: 0, pointerEvents: "none" }}
          transition={fade}
          onMouseDown={drag}
          className="app-backdrop fixed inset-0 z-[100] overflow-hidden"
        >
          <SignInScreen />
        </motion.div>
      )}
    </ScreenPresence>
  );
}

function SignInScreen() {
  const login = useLoginBackdrop();
  // The name bottom right is the video you see, which can lag behind the one asked for.
  const [onShow, setOnShow] = useState<Backdrop | null>(null);
  // "Saved accounts" grows straight into the list, without waiting for its code.
  useEffect(() => void loadAccountsPage(), []);
  return (
    <>
      <VideoBackdrop backdrop={login.backdrop} prepare={login.prepare} onShown={setOnShow} onBegan={login.began} />
      <header className="absolute right-[4px] top-[4px] z-10">
        <WindowControls />
      </header>
      <div className="pointer-events-none absolute left-[40px] top-[28px] z-10 flex items-center gap-[10px]">
        <img src={logoGlow} alt="" aria-hidden draggable={false} width={84} height={84} className="block" />
        <span className="font-display text-[26px] font-bold uppercase tracking-[0.3em] text-gold-1 [text-shadow:0_2px_8px_rgba(0,0,0,0.8)]">Hexcore</span>
      </div>
      <SignInPanel />
      {onShow && <BackdropBar login={login} onShow={onShow} />}
    </>
  );
}

/**
 * The backdrop. A new one waits unseen over the one on show until it can move, or for a moment at
 * most: then its picture fades in and the video follows over it. The one to prepare loads under
 * the same key, unseen and held, so as the next one it moves at once. Skipping ahead quickly keeps
 * only the one on show, the one fading in and the newest.
 */
function VideoBackdrop({
  backdrop,
  prepare,
  onShown,
  onBegan,
}: {
  backdrop: Backdrop | null;
  prepare: Backdrop | null;
  onShown: (b: Backdrop) => void;
  onBegan: (key: string, seconds: number) => void;
}) {
  const fade = useTransition(DURATION.morph);
  const reduceMotion = useReduceMotion();
  const panelHidden = useSettings((s) => s.signInPanelHidden);
  const panelRight = useSettings((s) => s.signInPanelRight);
  // Signed in: the screen is fading out, and the sound goes with it.
  const present = useIsPresent();
  const [layers, setLayers] = useState<Backdrop[]>([]);
  const [shown, setShown] = useState<string | null>(null);
  const [coming, setComing] = useState<string | null>(null);
  const keep = useRef({ shown, coming });
  keep.current = { shown, coming };
  const latest = useRef({ layers, onShown });
  latest.current = { layers, onShown };
  useEffect(() => {
    if (!backdrop) return;
    // Back to one that is still there: it moves to the top.
    setLayers((ls) =>
      ls[ls.length - 1]?.key === backdrop.key ? ls : [...ls.filter((l) => l.key !== backdrop.key && (l.key === keep.current.shown || l.key === keep.current.coming)), backdrop],
    );
  }, [backdrop]);
  // The new one is in `layers` a moment later, but may be ready before: it counts from the start, and
  // stays in the page until then, or what was prepared is lost.
  const newest = backdrop?.key ?? null;
  // The one asked for as it is now: its picture changes when Reduce motion is switched.
  const all = layers.map((l) => (l.key === newest && backdrop ? backdrop : l));
  for (const b of [backdrop, prepare]) if (b && !all.some((l) => l.key === b.key)) all.push(b);
  const onReady = (key: string) => {
    if (key === newest && key !== shown) setComing(key);
  };
  // Once it has faded in, it is the one on show and the ones under it go.
  useEffect(() => {
    if (coming === null) return;
    const timer = window.setTimeout(
      () => {
        setShown(coming);
        const now = latest.current.layers.find((l) => l.key === coming);
        if (now) latest.current.onShown(now);
        setComing(null);
        setLayers((ls) => ls.slice(Math.max(0, ls.findIndex((l) => l.key === coming))));
      },
      reduceMotion ? 0 : DURATION.morph * 1000 + 60,
    );
    return () => window.clearTimeout(timer);
  }, [coming, reduceMotion]);
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {all.map((l) => (
        <motion.div
          key={l.key}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: l.key === shown || l.key === coming ? 1 : 0 }}
          transition={fade}
        >
          <BackdropLayer
            backdrop={l}
            heard={present && l.key === (coming ?? shown)}
            held={l.key === prepare?.key && l.key !== backdrop?.key && l.key !== shown && l.key !== coming}
            newest={l.key === newest}
            leaving={coming !== null && l.key === shown}
            onReady={() => onReady(l.key)}
            onBegan={(seconds) => onBegan(l.key, seconds)}
          />
        </motion.div>
      ))}
      <YouTubeStage />
      {/* Dark on the left, where the panel is, and along the edges: the name and the window buttons must
          read over a bright video too. */}
      {/* Darker on the panel's side. */}
      {["bg-[linear-gradient(90deg,rgb(var(--hex-black)/0.8)_0%,rgb(var(--hex-black)/0.45)_38%,transparent_65%)]", "bg-[linear-gradient(270deg,rgb(var(--hex-black)/0.8)_0%,rgb(var(--hex-black)/0.45)_38%,transparent_65%)]"].map((shade, i) => (
        <div key={shade} className={`absolute inset-0 ${shade} transition-opacity duration-300 ${panelRight !== (i === 1) ? "opacity-0" : panelHidden ? "opacity-30" : ""}`} />
      ))}
      <div className="absolute inset-x-0 bottom-0 h-[130px] bg-gradient-to-t from-[rgb(var(--hex-black)/0.85)] to-transparent" />
      <div className="absolute inset-x-0 top-0 h-[70px] bg-gradient-to-b from-[rgb(var(--hex-black)/0.6)] to-transparent" />
    </div>
  );
}

/**
 * One backdrop: its picture, and its video over it. Ready once the video plays, or its picture has
 * loaded and the video takes longer than a moment; after a few seconds it is ready anyway. Held,
 * it only loads. With the sound on, one whose file is silent plays its
 * video on YouTube instead.
 */
function BackdropLayer({
  backdrop,
  heard,
  held,
  newest,
  leaving,
  onReady,
  onBegan,
}: {
  backdrop: Backdrop;
  heard: boolean;
  held: boolean;
  newest: boolean;
  leaving: boolean;
  onReady: () => void;
  onBegan: (seconds: number) => void;
}) {
  const animated = useLoginMoves();
  // Once there, the YouTube video stays: turning the sound off only quiets it.
  const sound = useSettings((s) => s.loginSound);
  const [voiced, setVoiced] = useState(sound);
  if (sound && !voiced) setVoiced(true);
  const [failed, setFailed] = useState(false);
  const [silent, setSilent] = useState(!!backdrop.silent);
  // With the sound on from the start it begins with that one, not with the silent video first.
  const [direct] = useState(sound && silent && !!backdrop.youtube);
  const withVideo = animated && !!backdrop.video && (!direct || failed);
  const youtube = animated && !failed && (!backdrop.video || (voiced && silent)) ? backdrop.youtube : undefined;
  const only = !!youtube && !withVideo;
  const zoom = useBarZoom(youtube);
  const [pictured, setPictured] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const started = useRef(false);
  const latest = useRef({ onReady, onBegan });
  latest.current = { onReady, onBegan };
  const begin = (seconds: number) => {
    started.current = true;
    onBegan(seconds);
    onReady();
  };
  useVideoSound(video, withVideo && heard, () => {
    rememberSilent(backdrop.key);
    setSilent(true);
  });
  useEffect(() => {
    if (held) return;
    const ready = () => latest.current.onReady();
    const began = (seconds: number) => latest.current.onBegan(seconds);
    if (!withVideo && !only) {
      if (!pictured) return;
      ready();
      return began(NaN);
    }
    void video.current?.play().catch(() => undefined);
    const timers = [
      // YouTube's player takes seconds, so the picture doesn't wait for it.
      window.setTimeout(ready, !pictured ? 4000 : only ? 0 : 700),
      window.setTimeout(() => !started.current && began(NaN), 14_000),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [held, withVideo, only, pictured]);
  // Asked for again while it was still there: it plays already.
  useEffect(() => {
    if (newest && started.current) latest.current.onBegan(NaN);
  }, [newest]);
  return (
    <>
      <img src={backdrop.image} alt="" draggable={false} onLoad={() => setPictured(true)} className="absolute inset-0 h-full w-full object-cover" style={backdrop.video ? undefined : { scale: backdrop.youtube?.zoom }} />
      {withVideo && (
        <video
          ref={video}
          src={backdrop.video ?? undefined}
          preload="auto"
          muted
          loop
          playsInline
          disablePictureInPicture
          // Again after a stall or a round: it has begun only once.
          onPlaying={(e) => !started.current && begin(e.currentTarget.duration)}
          onError={() => !held && begin(NaN)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {youtube && zoom !== null && (
        // Shows on the stage once it plays cleanly, over the picture (or the silent video).
        <YouTubeLayer
          id={youtube.id}
          zoom={zoom}
          heard={heard}
          held={held}
          leaving={leaving}
          onReady={begin}
          onFail={() => setFailed(true)}
        />
      )}
    </>
  );
}

/** Window size in CSS pixels, for the panel's grown size. */
function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

const PANEL_EDGE = 48;
const PANEL_TOP = 136;
const PANEL_WIDTH = 360;

function SignInPanel() {
  const open = useAccountsDialog((s) => s.open);
  const auto = useAccountsDialog((s) => s.auto);
  // A quick sign-in (auto) runs in the accounts list unseen; "Saved accounts" shows it.
  const expanded = open && !auto;
  const busy = useAccountLogin((s) => !!s.busyId);
  // The accounts list always comes into view.
  const hidden = useSettings((s) => s.signInPanelHidden) && !expanded;
  const right = useSettings((s) => s.signInPanelRight);
  const move = right ? t("Move the panel to the left") : t("Move the panel to the right");
  const handle = hidden ? t("Show the sign-in panel") : t("Hide the sign-in panel");
  // Escape shrinks the list back, after any dialog opened over it (it takes Escape first).
  useDialogEscape("sign-in-accounts", expanded, closeAccounts, !busy);
  const vp = useViewport();
  const size = useTransition(DURATION.morph);
  const swap = useTransition(DURATION.fade);
  const grownWidth = Math.min(1000, vp.w - PANEL_EDGE * 2);
  const width = expanded ? grownWidth : PANEL_WIDTH;
  // Its left edge. On the right it moves as the width grows, so the right edge stays where it is.
  const x = hidden ? (right ? vp.w : -PANEL_WIDTH) : right ? vp.w - PANEL_EDGE - width : PANEL_EDGE;
  const grownHeight = vp.h - PANEL_TOP - 48;
  // The height runs from the compact panel's own height to the grown one and back. Left to
  // animate from "auto", it would be measured after the compact panel had already gone (the
  // header alone) and the panel would shrink before it grows. "auto" again once it is compact.
  const section = useRef<HTMLElement>(null);
  const compactHeight = useRef(0);
  const height = useMotionValue<number | string>("auto");
  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (height.get() === "auto") compactHeight.current = el.offsetHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [height]);
  const reduceMotion = useReduceMotion();
  const grow = { duration: reduceMotion ? 0 : DURATION.morph, ease: EASE };
  const wasExpanded = useRef(expanded);
  useLayoutEffect(() => {
    const changed = wasExpanded.current !== expanded;
    wasExpanded.current = expanded;
    const now = height.get();
    if (expanded) {
      if (!changed) return void height.set(grownHeight);
      height.set(typeof now === "number" ? now : compactHeight.current);
      const run = animate(height as MotionValue<number>, grownHeight, grow);
      return () => run.stop();
    }
    if (!changed) return;
    const run = animate(height as MotionValue<number>, compactHeight.current || (section.current?.scrollHeight ?? 0), grow);
    void run.then(() => height.set("auto"));
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, grownHeight]);
  return (
    <motion.div className="absolute left-0 z-10" style={{ top: PANEL_TOP }} initial={false} animate={{ x }} transition={size}>
      <motion.section
        ref={section}
        // Hidden, it can't be tabbed into.
        className={`flex flex-col overflow-hidden border border-gold-5/60 bg-[rgb(var(--hex-black)/0.88)] shadow-[0_10px_40px_rgba(0,0,0,0.6)] backdrop-blur-[3px] transition-[visibility] duration-300 ${hidden ? "invisible" : "visible"}`}
        style={{ height }}
        initial={false}
        animate={{ width }}
        transition={size}
      >
        <header className="mx-[20px] flex h-[48px] shrink-0 items-center gap-[10px] border-b border-hex-line">
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.button
                className="-ml-[6px] flex h-[28px] w-[28px] items-center justify-center text-grey-muted transition-colors hover:text-gold-1 disabled:opacity-40"
                disabled={busy}
                onClick={closeAccounts}
                aria-label={t("Back")}
                title={t("Back")}
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 28 }}
                exit={{ opacity: 0, width: 0 }}
                transition={swap}
              >
                <ArrowLeft size={16} />
              </motion.button>
            )}
          </AnimatePresence>
          <h2 className="font-display text-[15px] font-bold uppercase tracking-[0.06em] text-gold-1">{expanded ? t("Accounts") : t("Account sign-in")}</h2>
          {!expanded && (
            <button
              type="button"
              aria-label={move}
              title={move}
              onClick={() => useSettings.getState().set("signInPanelRight", !right)}
              className="-mr-[6px] ml-auto flex h-[28px] w-[28px] items-center justify-center text-grey-muted transition-colors hover:text-gold-1"
            >
              <ArrowLeftRight size={15} />
            </button>
          )}
        </header>
        {/* One accounts list, always ready (so the panel grows into it, not into a blank) and kept
            in one place: shown when grown, at work unseen for a quick sign-in. Laid out at the grown
            width from the start: the panel only uncovers it, nothing reflows. */}
        <div className={expanded ? "min-h-0 flex-1 overflow-y-auto px-[20px] pb-[20px] pt-[14px] [scrollbar-gutter:stable]" : "hidden"} style={{ width: grownWidth - 2 }}>
          <Suspense
            fallback={
              <div className="flex h-48 items-center justify-center">
                <Spinner size={24} />
              </div>
            }
          >
            <motion.div initial={false} animate={{ opacity: expanded ? 1 : 0 }} transition={swap}>
              <AccountsPage shown={expanded} />
            </motion.div>
          </Suspense>
        </div>
        {!expanded && (
          <motion.div className="shrink-0" style={{ width: PANEL_WIDTH - 2 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={swap}>
            <CompactPanel />
          </motion.div>
        )}
      </motion.section>
      {/* A handle for either side, at the panel's inner edge: they fade over as it changes sides. */}
      {[false, true].map((side) => (
        <button
          key={String(side)}
          type="button"
          aria-label={handle}
          aria-expanded={!hidden}
          title={handle}
          onClick={() => useSettings.getState().set("signInPanelHidden", !hidden)}
          className={`absolute top-1/2 flex h-[72px] w-[16px] -translate-y-1/2 items-center justify-center border border-gold-5 bg-hex-black/70 text-gold-soft transition-[color,background-color,border-color,opacity,visibility] duration-150 hover:border-gold-2 hover:bg-grey-4 hover:text-gold-1 ${side ? "right-full" : "left-full"} ${expanded || side !== right ? "invisible opacity-0" : ""}`}
        >
          <ChevronLeft size={13} strokeWidth={2.2} className={`transition-transform duration-300 ${hidden !== side ? "rotate-180" : ""}`} />
        </button>
      ))}
    </motion.div>
  );
}

function CompactPanel() {
  const status = useConnection((s) => s.status);
  const connecting = status.state === "connecting";
  // The sign-in itself, also one started from inside the client (lib/clientBridge.ts).
  const busy = useAccountLogin((s) => !!s.busyId);
  const pending = useAccountLogin((s) => s.pending);
  // Signed in: the client takes a while to come up; wait for it (at most 90 s), then the form is back.
  const [started, setStarted] = useState(false);
  const waiting = !busy && (started || pending !== null);
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!waiting) return;
    const timer = window.setTimeout(() => (setLate(true), setStarted(false)), 90_000);
    return () => window.clearTimeout(timer);
  }, [waiting, pending]);
  const working = connecting || busy || (waiting && !late);
  // The quick sign-in handle is the divider above "Saved accounts" when it's shown.
  const quick = !working;
  return (
    <div className="flex flex-col gap-[12px] px-[20px] pb-[18px] pt-[12px]">
      {working ? (
        <>
          <Working text={connecting ? t("Connecting to the client") : busy ? t("Signing in to the account…") : t("Signing in and starting the client…")} signIn={busy} />
          {busy && <CancelSignIn className="w-full justify-center" />}
        </>
      ) : (
        <>
          <SignInForm onStarted={() => setStarted(true)} />
          <QuickSignIn />
        </>
      )}
      <div className={quick ? "" : "border-t border-hex-line pt-[12px]"}>
        <button className="lol-btn-ghost w-full justify-center" disabled={working} onClick={() => openAccounts()}>
          <UsersRound size={14} /> {t("Saved accounts")}
        </button>
      </div>
    </div>
  );
}

/** Once this long has passed (ms), a second line says that it is still going. */
const SLOW_MS = 12_000;

/** The client is on its way: what is being waited for, over a running light as on the cover in the client. */
function Working({ text, signIn }: { text: string; signIn: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex flex-col gap-[10px] py-[6px] text-[12px] text-grey-1">
      <span className="flex items-center gap-[10px]">
        <span aria-hidden className="working-core" />
        {text}
      </span>
      <span aria-hidden className="working-line" />
      <Collapse open={slow}>
        <span className="block text-grey-muted">{signIn ? t("If Riot asks for a code, enter it in the Riot Client.") : t("Still loading, this can take a while")}</span>
      </Collapse>
    </div>
  );
}

/**
 * The quick sign-in accounts, title and all, fold up into the handle under them (remembered).
 * The handle, a framed chevron between two gold rules, stays as the divider.
 */
function QuickSignIn() {
  const collapsed = useSettings((s) => s.quickSignInCollapsed);
  const swap = useTransition(DURATION.fade);
  const label = collapsed ? t("Show quick sign-in") : t("Hide quick sign-in");
  return (
    <div className="flex flex-col">
      <Collapse open={!collapsed}>
        <div className="flex flex-col gap-[8px] border-t border-hex-line pb-[10px] pt-[12px]">
          <span className="lol-eyebrow">{t("Quick sign-in")}</span>
          <QuickSignInList compact />
        </div>
      </Collapse>
      <div className="flex items-center gap-[8px]">
        <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold-5/80" />
        <button
          className="flex h-[20px] w-[46px] items-center justify-center border border-gold-5 bg-hex-black/80 text-gold-2 transition-[color,border-color,box-shadow] hover:border-gold-3 hover:text-gold-1 hover:shadow-[0_0_10px_rgb(var(--gold-2)/0.35)]"
          onClick={() => useSettings.getState().set("quickSignInCollapsed", !collapsed)}
          aria-expanded={!collapsed}
          aria-label={label}
          title={label}
        >
          <motion.span className="flex" initial={false} animate={{ rotate: collapsed ? 180 : 0 }} transition={swap}>
            <ChevronUp size={16} strokeWidth={2.6} />
          </motion.span>
        </button>
        <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold-5/80" />
      </div>
    </div>
  );
}

/**
 * Username and password, as on the old login screen: Sign in fills them into the Riot Client
 * and starts the client. "Save account" saves the account first (or updates the saved one with
 * that username), so it lands in the quick sign-in list; otherwise nothing is kept.
 */
function SignInForm({ onStarted }: { onStarted: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const ready = username.trim() !== "" && password !== "" && !busy && isTauri();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || useAccountLogin.getState().busyId) return;
    setBusy(true);
    const login = useAccountLogin.getState();
    let id: string | null = null;
    try {
      if (remember) {
        const name = username.trim();
        const existing = (await accounts.list()).find((a) => a.username.toLowerCase() === name.toLowerCase());
        const saved = await accounts.saveManual(existing?.id ?? null, {
          label: existing?.label ?? "",
          username: name,
          password,
          gameName: existing?.gameName ?? "",
          tagLine: existing?.tagLine ?? "",
        });
        id = saved.id;
        window.dispatchEvent(new Event("accounts-changed"));
        // Once the client connects, the account's Riot ID and PUUID attach to it (useAccountLink).
        login.set({ busyId: id, pending: { id, epoch: useConnection.getState().epoch } });
        await accounts.login(id);
      } else {
        login.set({ busyId: "typed" });
        await invoke("accounts_login_typed", { username: username.trim(), password });
      }
      setPassword("");
      onStarted();
    } catch (err) {
      if (id) login.set({ pending: null });
      if (!loginLetGo(err)) notify.error(t("Could not sign in"), explainAccountError(err));
    } finally {
      useAccountLogin.getState().set({ busyId: null });
      setBusy(false);
    }
  }

  const field =
    "h-[32px] w-full border border-grey-3 bg-hex-black/80 px-[10px] text-[13px] text-grey-1 outline-none transition-colors placeholder:text-grey-faint hover:border-gold-5 focus:border-gold-3";
  return (
    <form className="flex flex-col gap-[10px]" onSubmit={(e) => void submit(e)} autoComplete="off">
      <label className="flex flex-col gap-[4px] text-[12px] text-grey-muted">
        {t("Username")}
        <input className={field} value={username} onChange={(e) => setUsername(e.target.value)} spellCheck={false} autoCapitalize="off" maxLength={64} />
      </label>
      <label className="flex flex-col gap-[4px] text-[12px] text-grey-muted">
        {t("Password")}
        <PasswordInput className={field} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={256} />
      </label>
      <div className="flex items-center justify-between gap-[10px]">
        <Checkbox label={t("Save account")} checked={remember} onChange={setRemember} />
        <button type="submit" className="lol-btn" disabled={!ready}>
          <LogIn size={14} /> {t("Sign in")}
        </button>
      </div>
    </form>
  );
}
