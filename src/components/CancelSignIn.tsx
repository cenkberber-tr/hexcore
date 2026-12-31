// "Cancel" beside a sign-in under way (Accounts, the sign-in screen).
import { useState } from "react";
import { accounts } from "@/lib/accounts";
import { t } from "@/i18n";

export function CancelSignIn({ className = "" }: { className?: string }) {
  const [asked, setAsked] = useState(false);
  return (
    <button
      type="button"
      className={`lol-btn-ghost lol-btn-sm ${className}`}
      disabled={asked}
      onClick={() => {
        setAsked(true);
        void accounts.cancelLogin().catch(() => setAsked(false));
      }}
    >
      {t("Cancel")}
    </button>
  );
}
