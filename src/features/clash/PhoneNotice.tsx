// Clash asks every player for a verified mobile number. Without one the client lets nobody invite, choose
// a ticket or lock in: said here before it gets that far, with the way to Riot's own account page.
import { openUrl } from "@tauri-apps/plugin-opener";
import { RefreshCw, Smartphone } from "lucide-react";
import { t } from "@/i18n";
import type { ClashNow } from "./data";

const ACCOUNT = "https://account.riotgames.com";

export function PhoneNotice({ clash }: { clash: ClashNow }) {
  if (!clash.needsPhone) return null;
  return (
    <div role="status" className="mb-[12px] flex min-h-[58px] shrink-0 items-center gap-[12px] border border-gold-4 bg-hex-black/75 py-[8px] pl-[14px] pr-[10px]">
      <Smartphone size={22} className="shrink-0 text-gold-2" />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-bold leading-[18px] text-gold-1">{t("Clash needs a verified phone number")}</div>
        <div className="text-[12px] leading-[16px] text-grey-1">{t("Without it you can't invite, choose a ticket or lock in. It has to be a mobile number.")}</div>
      </div>
      <button type="button" className="lol-btn" onClick={() => void openUrl(ACCOUNT)}>{t("Verify account")}</button>
      <button type="button" title={t("Check again")} aria-label={t("Check again")} disabled={clash.checkingPhone} onClick={clash.checkPhone} className="flex h-[32px] w-[32px] shrink-0 items-center justify-center text-gold-soft transition-colors duration-150 hover:text-gold-1">
        <RefreshCw size={15} className={clash.checkingPhone ? "animate-spin" : ""} />
      </button>
    </div>
  );
}
