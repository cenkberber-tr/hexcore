// Beside a player's name in Profile Analysis: the whole Riot ID goes to the clipboard, a tick says so.
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { t } from "@/i18n";
import { notify } from "@/stores/notifications";

export function CopyNameButton({ riotId }: { riotId: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const done = copied === riotId;
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const label = done ? t("Riot ID copied") : t("Copy Riot ID");
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          .writeText(riotId)
          .then(() => setCopied(riotId))
          .catch(() => notify.error(t("Couldn't access the clipboard")))
      }
      title={label}
      aria-label={label}
      className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center border bg-hex-black/50 transition-colors ${done ? "border-gold-2 text-gold-1" : "border-hex-line text-grey-2 hover:border-gold-4 hover:text-gold-1"}`}
    >
      <Copy size={14} className={`transition-opacity duration-150 ${done ? "opacity-0" : ""}`} />
      <Check size={14} strokeWidth={3} aria-hidden className={`absolute transition-opacity duration-150 ${done ? "" : "opacity-0"}`} />
    </button>
  );
}
