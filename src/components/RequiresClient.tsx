// What stands in place of a page that needs the client while it is closed.
import { motion } from "framer-motion";
import { LogIn } from "lucide-react";
import { t, tk } from "@/i18n";
import { useAccountLogin } from "@/stores/accountLogin";
import { openAccounts } from "@/stores/accountsDialog";
import { useConnection } from "@/stores/connection";
import { AppLogo } from "./layout/AppLogo";
import { DURATION, useTransition } from "./motion";
import { QuickSignInTiles } from "./QuickSignIn";
import { Spinner } from "./ui";

// Status messages produced by the Rust connection manager.
const BACKEND_MESSAGES = [
  tk("The client is not running"),
  tk("Client found, waiting for lockfile…"),
  tk("Client is starting…"),
  tk("Client closed"),
  tk("Searching for the client…"),
  tk("Running outside Tauri (browser preview)"),
];
export const backendMessage = (m: string | null | undefined) => (m ? (BACKEND_MESSAGES.includes(m) ? t(m) : m) : null);

/** Shown in place of a module when the League client isn't reachable. */
export function RequiresClient({ children, fallbackHeader }: { children: React.ReactNode; fallbackHeader?: React.ReactNode }) {
  const status = useConnection((s) => s.status);
  if (status.state === "connected") return <>{children}</>;
  return (
    <>
      {/* A page's own header (Profile Studio) comes first. */}
      {fallbackHeader}
      <ClientWelcome />
    </>
  );
}

/**
 * What every page that needs the client shows while it is closed: one centred
 * welcome with the Hexcore mark, what is going on, Open the client / Retry, and
 * the saved accounts that can sign in straight away. It fades and rises in.
 */
export function ClientWelcome() {
  const status = useConnection((s) => s.status);
  const connecting = status.state === "connecting";
  // A quick sign-in started from the tiles: the Accounts dialog works on it.
  const signingIn = useAccountLogin((s) => !!(s.busyId || s.pending));
  const rise = useTransition(DURATION.size);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={rise}
      className="flex min-h-[calc(100vh-230px)] flex-col items-center justify-center gap-[18px] py-[40px] text-center"
    >
      <div className="relative">
        <span aria-hidden className="absolute inset-[-18px] rounded-full bg-[radial-gradient(circle,rgba(58,168,255,0.18),transparent_70%)]" />
        <span className={connecting ? "block animate-pulse" : "block"}>
          <AppLogo size={64} />
        </span>
      </div>
      <div className="flex flex-col items-center gap-[6px]">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.08em] text-gold-1">
          {connecting ? t("Connecting to the client") : t("The client is closed")}
        </h2>
        <p className="max-w-[440px] text-[13px] leading-[19px] text-grey-muted">
          {backendMessage(status.message) ??
            (connecting
              ? t("Hexcore found the client and is connecting to it.")
              : t("Start the client and sign in. Hexcore finds it by itself and connects through the client's local API."))}
        </p>
      </div>
      {connecting || signingIn ? (
        <div className="flex flex-col items-center gap-[10px]">
          <Spinner size={22} />
          {signingIn && !connecting && <span className="text-[12px] text-grey-muted">{t("Signing in and starting the client…")}</span>}
        </div>
      ) : (
        // Signing in (and so starting the client) happens in the Accounts dialog. No Retry:
        // Hexcore finds the client by itself.
        <button className="lol-btn" onClick={() => openAccounts()}>
          <LogIn size={14} /> {t("Sign in")}
        </button>
      )}
      {!connecting && !signingIn && <QuickSignInTiles />}
    </motion.div>
  );
}
