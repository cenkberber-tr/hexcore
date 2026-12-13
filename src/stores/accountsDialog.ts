// Accounts open as a dialog over everything, like Settings (the account button in the top-right
// corner, also over the full-window sign-in screen), not as a page of their own.
import { create } from "zustand";
import { useConnection } from "@/stores/connection";

interface AccountsDialog {
  open: boolean;
  /** Opened by a quick sign-in: closes by itself once the client is connected. */
  auto: boolean;
  /**
   * Opened on the sign-in screen (its own panel shows the list there). It must not turn into the
   * dialog when that screen leaves after a sign-in: the screen closes it instead.
   */
  fromSignIn: boolean;
}

export const useAccountsDialog = create<AccountsDialog>(() => ({ open: false, auto: false, fromSignIn: false }));

export const openAccounts = (auto = false) =>
  useAccountsDialog.setState({ open: true, auto, fromSignIn: useConnection.getState().status.state !== "connected" });
export const closeAccounts = () => useAccountsDialog.setState({ open: false, auto: false, fromSignIn: false });
