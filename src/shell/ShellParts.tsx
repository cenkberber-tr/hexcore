// Small parts of the client-style top bar: connection state (quick sign-in when
// the client is closed), the notification list and the window buttons.
import { CLIENT_HOST } from "@/host/clientHost";
import { askQuit } from "./QuitDialog";
import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AlertTriangle, CheckCircle2, ChevronDown, Info, LogIn, PlugZap, UserRound } from "lucide-react";
import { closeAccounts, openAccounts, useAccountsDialog } from "@/stores/accountsDialog";
import { useAccountLogin } from "@/stores/accountLogin";
import { AnimatePresence, motion } from "framer-motion";
import { isTauri, reconnect } from "@/lib/lcu";
import { QuickSignInList } from "@/components/QuickSignIn";
import { t } from "@/i18n";
import { backendMessage } from "@/components/RequiresClient";
import { timeAgo } from "@/lib/format";
import { useConnection } from "@/stores/connection";
import { useStoreCart } from "@/stores/storeCart";
import { PurchaseBar, StopBuying } from "./PurchaseProgress";
import { useNotifications, type Notice } from "@/stores/notifications";
import { openSettings, useSettingsDialog } from "@/stores/settingsDialog";
import { useUpdateReady } from "@/stores/update";

/**
 * The player card while the client is closed or connecting: an empty icon ring
 * where your icon goes, "The client is closed" where your name goes, and under it
 * "Open the client", which opens quick sign-in (the saved accounts).
 */
export function ConnectionIndicator() {
  const status = useConnection((s) => s.status);
  const connecting = status.state === "connecting";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (open && connecting) setOpen(false);
  const detail = backendMessage(status.message);
  return (
    <div ref={ref} className="relative flex min-w-0 flex-1 items-center gap-[12px]">
      <span className="relative flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-full border-[3px] border-grey-3 bg-hex-black/60">
        {connecting ? (
          <span className="h-[30px] w-[30px] animate-spin rounded-full border-2 border-gold-5 border-t-gold-2" />
        ) : (
          <PlugZap size={20} className="text-grey-3" />
        )}
      </span>
      <div className="min-w-0 flex-1 pr-[30px]">
        <div className="truncate font-display text-[14px] font-bold text-grey-1" title={detail ?? undefined}>
          {connecting ? t("Connecting…") : t("The client is closed")}
        </div>
        {!connecting && (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="mt-[1px] flex items-center gap-1 whitespace-nowrap text-[12px] text-gold-2 transition-colors hover:text-gold-1"
          >
            <LogIn size={12} /> {t("Open the client")}
            <ChevronDown size={12} className={`transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="lol-panel-gold absolute left-0 top-[62px] z-[150] w-[300px]"
          >
            <div className="border-b border-gold-5 px-4 py-2.5">
              <span className="lol-eyebrow">{t("Quick sign-in")}</span>
              <div className="mt-0.5 text-[11px] text-grey-faint">{detail ?? t("The client isn't running. Sign in to start it.")}</div>
            </div>
            <div className="max-h-[360px] overflow-y-auto p-3">
              <QuickSignInList onPicked={() => setOpen(false)} />
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-hex-line px-3 py-2">
              <button type="button" className="text-[11.5px] text-grey-faint transition-colors hover:text-gold-1" onClick={() => void reconnect()}>
                {t("Retry now")}
              </button>
              <button
                type="button"
                className="text-[11.5px] text-gold-2 transition-colors hover:text-gold-1"
                onClick={() => {
                  setOpen(false);
                  openAccounts();
                }}
              >
                {t("All accounts")}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const NOTICE_ICON = { info: Info, success: CheckCircle2, error: AlertTriangle };
const NOTICE_TONE = { info: "text-teal-2", success: "text-gold-2", error: "text-loss" };
/** A longer detail than this is cut to two lines, and opens with a click. */
const LONG = 90;

function NoticeRow({ n }: { n: Notice }) {
  const [open, setOpen] = useState(false);
  const Icon = NOTICE_ICON[n.kind];
  const long = !!n.detail && (n.detail.length > LONG || n.detail.includes("\n"));
  return (
    <div className="flex gap-[10px] border-b border-hex-line px-[14px] py-[11px] last:border-0">
      <Icon size={15} className={`mt-[1px] shrink-0 ${NOTICE_TONE[n.kind]}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[13px] leading-[17px] text-gold-1">{n.title}</span>
          <span className="shrink-0 text-[11px] text-grey-faint">{timeAgo(n.at)}</span>
        </div>
        {n.detail && <div className={`mt-[3px] whitespace-pre-line break-words text-[12px] leading-[17px] text-grey-1 ${long && !open ? "line-clamp-2" : ""}`}>{n.detail}</div>}
        {long && (
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="mt-[4px] text-[12px] text-gold-2 transition-colors duration-150 hover:text-gold-1">
            {open ? t("Show less") : t("Show all")}
          </button>
        )}
      </div>
    </div>
  );
}

const BELL = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/notifications_button_icon.png) center / contain no-repeat";

export function NotificationCenter() {
  const { items, markAllRead, clear } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const unread = items.filter((i) => !i.read).length;
  const buying = useStoreCart((s) => !!s.buying);
  // Put away, a running purchase is told by the bell.
  const away = useStoreCart((s) => !!s.buying && s.away);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        className={`relative ${CONTROL} !text-grey-2 hover:!text-gold-1`}
        onClick={() => {
          setOpen((o) => !o);
          markAllRead();
        }}
        aria-label={t("Notifications")}
      >
        {/* The client's own bell, in #5b5a56. */}
        <span aria-hidden className="block h-[18px] w-[18px] bg-current" style={{ mask: BELL, WebkitMask: BELL }} />
        {(unread > 0 || away) && <span className="notify-dot absolute right-1 top-0.5 h-[6px] w-[6px]" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="lol-panel-gold absolute right-0 top-8 z-50 w-80"
          >
            <div className="flex items-center justify-between border-b border-gold-5 px-4 py-2.5">
              <span className="lol-eyebrow">{t("Notifications")}</span>
              {items.length > 0 && (
                <button className="text-[11px] uppercase tracking-wide text-grey-faint hover:text-gold-1" onClick={clear}>
                  {t("Clear")}
                </button>
              )}
            </div>
            {buying && (
              <div className="flex flex-col gap-[10px] border-b border-gold-5 bg-gold-6/20 px-4 py-3">
                <PurchaseBar />
                <StopBuying className="w-full" />
              </div>
            )}
            <div className="max-h-[360px] overflow-y-auto">
              {items.length === 0 ? (
                <div className="px-4 py-6 text-center text-[12px] text-grey-faint">{t("Nothing new.")}</div>
              ) : (
                items.map((n) => <NoticeRow key={n.id} n={n} />)
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** One button of the top-right control row, like the client's. */
const CONTROL = "flex h-[22px] w-[33px] items-center justify-center text-grey-1 transition-colors duration-150 hover:text-gold-1";

const CONTROL_ICONS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default/images";

/** The client's own control icon, drawn in the text colour so it can change on hover. */
function ControlIcon({ name, size = 18 }: { name: "help" | "hide" | "settings" | "close"; size?: number }) {
  const mask = `url(${CONTROL_ICONS}/control-${name}.png) center / contain no-repeat`;
  return <span aria-hidden className="block bg-current" style={{ width: size, height: size, mask, WebkitMask: mask }} />;
}

/** The client's top-right row: accounts (the client's help), minimize, settings and close. */
export function WindowControls() {
  const settingsOpen = useSettingsDialog((s) => s.open);
  const update = useUpdateReady();
  // A quick sign-in opens the list unseen; only a list you can see counts as open.
  const accountsOpen = useAccountsDialog((s) => s.open && !s.auto);
  const signingIn = useAccountLogin((s) => !!s.busyId);
  const w = isTauri() ? getCurrentWindow() : null;
  return (
    <div className="flex items-center" data-sound="social">
      {/* Where the client has "?": Accounts (About is in Settings). A second click closes them,
          except while an account is signing in from the list. */}
      <button
        className={`${CONTROL} ${accountsOpen ? "text-gold-1" : ""}`}
        onClick={() => (accountsOpen ? !signingIn && closeAccounts() : openAccounts())}
        aria-pressed={accountsOpen}
        aria-label={t("Accounts")}
        title={t("Accounts")}
      >
        <UserRound size={16} strokeWidth={2.2} />
      </button>
      <button className={CONTROL} onClick={() => void w?.minimize()} aria-label={t("Minimize")} title={t("Minimize")}>
        <ControlIcon name="hide" />
      </button>
      <button className={`relative ${CONTROL} ${settingsOpen ? "text-gold-1" : ""}`} onClick={() => openSettings()} aria-label={t("Settings")} title={update ? `${t("Settings")}\n${t("A new version of Hexcore is ready.")}` : t("Settings")}>
        <ControlIcon name="settings" />
        {update && <span aria-hidden className="absolute right-[4px] top-0 h-[7px] w-[7px] rotate-45 bg-teal-2" />}
      </button>
      {/* Inside the client this is the client's close button: Hexcore asks, then both close. */}
      <button data-sound="social" className={`${CONTROL} hover:!text-[#ff8a8a]`} onClick={() => (CLIENT_HOST ? askQuit() : void w?.close())} aria-label={t("Close")} title={t("Close")}>
        <ControlIcon name="close" />
      </button>
    </div>
  );
}
