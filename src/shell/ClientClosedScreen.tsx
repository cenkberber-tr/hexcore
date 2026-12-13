// While the client is closed (or Hexcore is still connecting to it) the whole window is the
// sign-in screen, laid out like the client's old login screen: a skin's animated splash fills
// the window (a new skin every half minute, the countdown bottom right), the Hexcore mark sits
// top left, the sign-in panel under it (username and password, and the accounts that can sign
// in with one click; the list folds away and stays so). "Saved accounts" grows the
// panel in place, over the video, into the full accounts list (no dialog here); Back shrinks it.
// It lies over the shell, which stays mounted underneath and shows as the screen fades away
// once the client is connected. Settings still opens over it (z-[100] is below dialogs).
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { animate, AnimatePresence, motion, useMotionValue, type MotionValue } from "framer-motion";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArrowLeft, ChevronUp, LogIn, UsersRound } from "lucide-react";
import { AUTO_DETECT_OFF, backendMessage } from "@/components/league";
import { QuickSignInList } from "@/components/QuickSignIn";
import { Collapse, DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { Checkbox, Spinner } from "@/components/ui";
import { useDialogEscape } from "@/components/Modal";
import { isTauri } from "@/lib/lcu";
import { ROTATE_MS, useLoginSkin, type LoginSkin } from "@/lib/loginBackdrop";
import { accounts } from "@/lib/accounts";
import { explainAccountError } from "@/lib/accountErrors";
import { notify } from "@/stores/notifications";
import { invoke } from "@tauri-apps/api/core";
import { useAccountLogin } from "@/stores/accountLogin";
import { closeAccounts, openAccounts, useAccountsDialog } from "@/stores/accountsDialog";
import { useConnection } from "@/stores/connection";
import { useSettings } from "@/stores/settings";
import logoGlow from "@/assets/logo-glow.svg";
import { t } from "@/i18n";
import { WindowControls } from "./ShellParts";

const loadAccountsPage = () => import("@/features/accounts/AccountsPage");
const AccountsPage = lazy(loadAccountsPage);

/** Whether the shell is covered by the sign-in screen. */
export function useClientClosedScreen() {
  return useConnection((s) => s.status.state !== "connected");
}

export function ClientClosedScreen() {
  const shown = useClientClosedScreen();
  const fade = useTransition(DURATION.morph);
  const full = useSettings((s) => s.windowSize === "full");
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
    if (full || e.button !== 0 || !isTauri() || (e.target as Element).closest("button, label, a")) return;
    e.preventDefault();
    void getCurrentWindow().startDragging();
  };
  return (
    <AnimatePresence initial={false}>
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
    </AnimatePresence>
  );
}

function SignInScreen() {
  const { skin, next, endsAt } = useLoginSkin();
  // The name bottom right is the skin you see, which can lag behind the one asked for.
  const [onShow, setOnShow] = useState<LoginSkin | null>(null);
  // "Saved accounts" grows straight into the list, without waiting for its code.
  useEffect(() => void loadAccountsPage(), []);
  return (
    <>
      <SkinBackdrop skin={skin} onShown={setOnShow} />
      <header className="absolute right-[4px] top-[4px] z-10">
        <WindowControls />
      </header>
      {/* The mark, where the opening animation lands it. */}
      <div className="pointer-events-none absolute left-[40px] top-[28px] z-10 flex items-center gap-[10px]">
        <img data-splash-target src={logoGlow} alt="" aria-hidden draggable={false} width={84} height={84} className="block" />
        <span className="font-display text-[26px] font-bold uppercase tracking-[0.3em] text-gold-1 [text-shadow:0_2px_8px_rgba(0,0,0,0.8)]">Hexcore</span>
      </div>
      <SignInPanel />
      {onShow && <SkinCredit skin={onShow} endsAt={endsAt} onNext={next} />}
    </>
  );
}

/** Bottom right: the skin's name and a ring counting down to the next one (a click skips ahead). */
function SkinCredit({ skin, endsAt, onNext }: { skin: LoginSkin; endsAt: number; onNext: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  // A new skin restarts the count at once, not on the next tick.
  useEffect(() => setNow(Date.now()), [endsAt]);
  const total = ROTATE_MS / 1000;
  const left = Math.min(total, Math.max(0, Math.ceil((endsAt - now) / 1000)));
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <button
      className="group absolute bottom-[14px] right-[20px] z-10 flex items-center gap-[8px] text-[12px] text-grey-muted transition-colors hover:text-gold-1 [text-shadow:0_1px_4px_rgba(0,0,0,0.9)]"
      onClick={onNext}
      title={t("Show another skin")}
    >
      <span>{skin.name}</span>
      <span className="relative flex h-[18px] w-[18px] items-center justify-center" aria-label={t("Next skin in {n} s", { n: left })}>
        <svg viewBox="0 0 18 18" className="absolute inset-0 -rotate-90">
          <circle cx="9" cy="9" r={r} fill="none" stroke="rgba(160,155,140,0.25)" strokeWidth="1.5" />
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeDasharray={c}
            strokeDashoffset={c * (left / total)}
            className="text-gold-3 transition-[stroke-dashoffset] duration-1000 ease-linear"
          />
        </svg>
        <span className="text-[8px] tabular-nums text-grey-1">{left}</span>
      </span>
    </button>
  );
}

/**
 * The skin backdrop. A new skin waits unseen over the one on show until it can move (its video
 * plays, or its splash has loaded where there is no video), then fades in over it: the still
 * splash never shows between two animated skins. Skipping ahead quickly keeps only the skin on
 * show, the one fading in and the newest.
 */
function SkinBackdrop({ skin, onShown }: { skin: LoginSkin | null; onShown: (skin: LoginSkin) => void }) {
  const fade = useTransition(DURATION.morph);
  const reduceMotion = useReduceMotion();
  const [layers, setLayers] = useState<LoginSkin[]>([]);
  const [shown, setShown] = useState<number | null>(null);
  const [coming, setComing] = useState<number | null>(null);
  const keep = useRef({ shown, coming });
  keep.current = { shown, coming };
  const latest = useRef({ layers, onShown });
  latest.current = { layers, onShown };
  useEffect(() => {
    if (!skin) return;
    setLayers((ls) => (ls.some((l) => l.id === skin.id) ? ls : [...ls.filter((l) => l.id === keep.current.shown || l.id === keep.current.coming), skin]));
  }, [skin]);
  const newest = layers[layers.length - 1]?.id ?? null;
  const onReady = (id: number) => {
    if (id === newest && id !== shown) setComing(id);
  };
  // Once it has faded in, it is the skin on show and the ones under it go.
  useEffect(() => {
    if (coming === null) return;
    const timer = window.setTimeout(
      () => {
        setShown(coming);
        const now = latest.current.layers.find((l) => l.id === coming);
        if (now) latest.current.onShown(now);
        setComing(null);
        setLayers((ls) => ls.slice(Math.max(0, ls.findIndex((l) => l.id === coming))));
      },
      reduceMotion ? 0 : DURATION.morph * 1000 + 60,
    );
    return () => window.clearTimeout(timer);
  }, [coming, reduceMotion]);
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {layers.map((l) => (
        <motion.div
          key={l.id}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: l.id === shown || l.id === coming ? 1 : 0 }}
          transition={fade}
        >
          <SkinLayer skin={l} onReady={() => onReady(l.id)} />
        </motion.div>
      ))}
      {/* Dark on the left, where the panel is, and along the bottom for the skin's name. */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(1,10,19,0.8)_0%,rgba(1,10,19,0.45)_38%,transparent_65%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[120px] bg-gradient-to-t from-[rgba(1,10,19,0.7)] to-transparent" />
    </div>
  );
}

/**
 * One skin: its splash, and its video over it. Ready once the video plays (or, without one, once
 * the splash has loaded); after a few seconds it is ready anyway, so a video that never starts
 * still lets its splash show.
 */
function SkinLayer({ skin, onReady }: { skin: LoginSkin; onReady: () => void }) {
  const animated = useSettings((s) => s.backgroundVideo && !s.reduceMotion);
  const withVideo = animated && !!skin.video;
  const img = useRef<HTMLImageElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    if (!withVideo && img.current?.complete) ready.current();
    const timer = window.setTimeout(() => ready.current(), 4000);
    return () => window.clearTimeout(timer);
  }, [withVideo]);
  return (
    <>
      <img ref={img} src={skin.image} alt="" draggable={false} onLoad={() => !withVideo && onReady()} className="absolute inset-0 h-full w-full object-cover" />
      {withVideo && (
        <video
          src={skin.video ?? undefined}
          autoPlay
          muted
          loop
          playsInline
          disablePictureInPicture
          onPlaying={onReady}
          onError={onReady}
          className="absolute inset-0 h-full w-full object-cover"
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

const PANEL_LEFT = 48;
const PANEL_TOP = 136;
const PANEL_WIDTH = 360;

function SignInPanel() {
  const open = useAccountsDialog((s) => s.open);
  const auto = useAccountsDialog((s) => s.auto);
  // A quick sign-in (auto) runs in the accounts list unseen; "Saved accounts" shows it.
  const expanded = open && !auto;
  const busy = useAccountLogin((s) => !!s.busyId);
  // Escape shrinks the list back, after any dialog opened over it (it takes Escape first).
  useDialogEscape("sign-in-accounts", expanded, closeAccounts, !busy);
  const vp = useViewport();
  const size = useTransition(DURATION.morph);
  const swap = useTransition(DURATION.fade);
  const grownWidth = Math.min(1000, vp.w - PANEL_LEFT * 2);
  const width = expanded ? grownWidth : PANEL_WIDTH;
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
    <motion.section
      ref={section}
      className="absolute z-10 flex flex-col overflow-hidden border border-gold-5/60 bg-[rgba(1,10,19,0.88)] shadow-[0_10px_40px_rgba(0,0,0,0.6)] backdrop-blur-[3px]"
      style={{ left: PANEL_LEFT, top: PANEL_TOP, height }}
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
  );
}

function CompactPanel() {
  const status = useConnection((s) => s.status);
  const connecting = status.state === "connecting";
  const signingIn = useAccountLogin((s) => !!(s.busyId || s.pending));
  // Signed in from the form: the client takes a while to come up; wait for it (at most 90 s).
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!started) return;
    const timer = window.setTimeout(() => setStarted(false), 90_000);
    return () => window.clearTimeout(timer);
  }, [started]);
  const message = backendMessage(status.message);
  const working = connecting || signingIn || started;
  // The quick sign-in handle is the divider above "Saved accounts" when it's shown.
  const quick = !working && status.message !== AUTO_DETECT_OFF;
  return (
    <div className="flex flex-col gap-[12px] px-[20px] pb-[18px] pt-[12px]">
      {working ? (
        <div className="flex items-center gap-[10px] py-[6px] text-[12px] text-grey-1">
          <Spinner size={18} />
          {connecting ? t("Connecting to the client") : t("Signing in and starting the client…")}
        </div>
      ) : status.message === AUTO_DETECT_OFF ? (
        <>
          <p className="text-[12px] leading-[17px] text-grey-muted">{message}</p>
          <button className="lol-btn self-start" onClick={() => useSettings.getState().set("autoDetect", true)}>
            {t("Turn on automatic detection")}
          </button>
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
          className="flex h-[20px] w-[46px] items-center justify-center border border-gold-5 bg-hex-black/80 text-gold-2 transition-[color,border-color,box-shadow] hover:border-gold-3 hover:text-gold-1 hover:shadow-[0_0_10px_rgba(200,170,110,0.35)]"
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
    if (!ready) return;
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
      notify.error(t("Could not sign in"), explainAccountError(err));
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
        <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={256} />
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
