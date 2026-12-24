// Buying RP and redeeming codes. Both are Riot's own payment page for the signed-in account, which
// the client opens in a window of its own; so does Hexcore (src-tauri/src/payments.rs). The wallet
// follows by itself: the client tells of its changes.
import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { isTauri } from "@/lib/lcu";
import { errorMessage } from "@/lib/format";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

export type PaymentPage = "rp" | "codes";

/** The page being opened, so its buttons wait instead of asking twice. */
export const usePayments = create<{ opening: PaymentPage | null }>(() => ({ opening: null }));

export async function openPayments(page: PaymentPage) {
  if (usePayments.getState().opening || !isTauri()) return;
  usePayments.setState({ opening: page });
  try {
    await invoke("payments_open", { codes: page === "codes", title: page === "codes" ? t("Redeem a code · Riot Games") : t("Buy RP · Riot Games") });
  } catch (e) {
    notify.error(t("Riot's payment page couldn't be opened"), errorMessage(e));
  } finally {
    usePayments.setState({ opening: null });
  }
}
