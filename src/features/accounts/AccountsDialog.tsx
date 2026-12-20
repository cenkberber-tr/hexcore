// The Accounts dialog (top-right account button, quick sign-in, the tray's Accounts item): the
// accounts list with its sign-in, add, import/export and refresh, in a dialog shaped like
// Settings, while the client is connected (the sign-in screen has its own panel). A quick sign-in opens it to show its progress and closes it once the client is
// connected. It stays open (not dismissible) while a sign-in is running.
import { lazy, Suspense, useEffect } from "react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { useAccountLogin } from "@/stores/accountLogin";
import { closeAccounts, useAccountsDialog } from "@/stores/accountsDialog";
import { useConnection } from "@/stores/connection";
import { useClientClosedScreen } from "@/shell/ClientClosedScreen";
import { t } from "@/i18n";

const AccountsPage = lazy(() => import("./AccountsPage"));

export function AccountsDialog() {
  const open = useAccountsDialog((s) => s.open);
  const auto = useAccountsDialog((s) => s.auto);
  const fromSignIn = useAccountsDialog((s) => s.fromSignIn);
  const connected = useConnection((s) => s.status.state === "connected");
  const busy = useAccountLogin((s) => !!s.busyId);
  // On the sign-in screen the list opens in its own panel instead (ClientClosedScreen).
  const onSignInScreen = useClientClosedScreen();
  useEffect(() => {
    if (open && auto && connected) closeAccounts();
  }, [open, auto, connected]);
  return (
    <Modal open={open && !onSignInScreen && !fromSignIn} onClose={closeAccounts} dismissible={!busy} label={t("Accounts")} className="flex h-[600px] max-h-[calc(100vh-48px)] w-[980px] max-w-[calc(100vw-48px)] flex-col">
      <header className="mx-6 flex h-[68px] shrink-0 items-center border-b border-gold-5/70">
        <h2 className="font-display text-[18px] font-bold uppercase tracking-[0.05em]">
          <span className="text-grey-1">Hexcore</span>
          <span className="px-2 text-grey-2">/</span>
          <span className="text-gold-1">{t("Accounts")}</span>
        </h2>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-4 [scrollbar-gutter:stable]">
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center">
              <Spinner size={28} />
            </div>
          }
        >
          <AccountsPage />
        </Suspense>
      </div>
      {/* OK sits on the bottom edge, as in Settings and the client. */}
      <div className="pointer-events-none absolute inset-x-0 -bottom-[16px] flex justify-center">
        <button type="button" className="lol-btn pointer-events-auto h-[32px] min-w-[100px] bg-hex-black" disabled={busy} onClick={closeAccounts}>
          {t("OK")}
        </button>
      </div>
    </Modal>
  );
}
