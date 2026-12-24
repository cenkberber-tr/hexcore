// The client's "Private Player" dialog, for a profile its owner hid (lib/openProfile).
import { useRef } from "react";
import { Modal } from "@/components/Modal";
import { usePrivateProfile } from "@/lib/openProfile";
import { t } from "@/i18n";

export function PrivateProfileDialog() {
  const { name, hide } = usePrivateProfile();
  // The dialog keeps its text while it closes.
  const last = useRef("");
  if (name) last.current = name;
  return (
    <Modal open={name !== null} onClose={hide} label={t("Private Player")} className="w-[440px] max-w-[calc(100vw-32px)]">
      <div className="px-6 pb-6 pt-6 text-center">
        <h3 className="lol-title text-[18px]">{t("Private Player")}</h3>
        <div className="lol-divider mx-auto my-4 w-40" />
        <p className="text-[14px] leading-[20px] text-[#a09b8c]">{t("{name} has set their profile to private.", { name: last.current })}</p>
      </div>
      <div className="flex justify-center border-t border-gold-5 bg-hex-bg px-6 py-4">
        <button type="button" className="lol-btn min-w-[130px]" onClick={hide}>
          {t("OK")}
        </button>
      </div>
    </Modal>
  );
}
