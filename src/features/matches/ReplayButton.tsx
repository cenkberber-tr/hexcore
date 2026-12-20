import { useEffect, useRef, useState } from "react";
import { Download, Play } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useReplay } from "@/hooks/useReplay";
import type { ReplayConfiguration } from "@/lib/replays";
import type { MatchGame } from "@/lib/types";
import { t } from "@/i18n";

/**
 * Download / watch a match's replay with the League client's own replay viewer. Shown only on
 * matches of the client's patch and server (see `replayEligible`). The client is asked about a
 * row only once it scrolls into view, so a long list does not send hundreds of requests.
 */
export function ReplayButton({ game, config }: { game: MatchGame; config: ReplayConfiguration }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const { state, progress, busy, blockedReason, onDownload, onWatch } = useReplay(game, config, seen);

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  const chip = "inline-flex h-6 shrink-0 items-center gap-1 border px-2 text-[10.5px] font-medium leading-none";
  let body: JSX.Element;
  if (state === "checking" || state === "downloading" || busy) {
    body = (
      <span className={`${chip} border-hex-line text-grey-1`}>
        <Spinner size={10} />
        {state === "downloading" ? `%${Math.round(progress)}` : t("Replay")}
      </span>
    );
  } else if (state === "watch") {
    body = (
      <button
        type="button"
        onClick={onWatch}
        disabled={!!blockedReason}
        title={blockedReason ?? t("Watch this replay in the client")}
        className={`${chip} border-gold-4/70 bg-gold-6/30 text-gold-2 transition-colors hover:border-gold-2 hover:text-gold-1 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <Play size={11} />
        {t("Watch")}
      </button>
    );
  } else if (state === "incompatible" || state === "unsupported" || state === "lost" || state === "error") {
    const label =
      state === "incompatible" ? t("Old patch") : state === "unsupported" ? t("No replay for this mode") : t("Replay not found");
    body = (
      <span className={`${chip} cursor-default border-hex-line/50 text-grey-faint`} title={t("The client has no replay of this match")}>
        {label}
      </span>
    );
  } else {
    body = (
      <button
        type="button"
        onClick={onDownload}
        disabled={!!blockedReason}
        title={blockedReason ?? t("Download this match's replay from the client")}
        className={`${chip} border-hex-line text-grey-1 transition-colors hover:border-gold-4 hover:text-gold-1 disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <Download size={11} />
        {t("Download")}
      </button>
    );
  }

  return (
    <span ref={ref} className="inline-flex" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {body}
    </span>
  );
}
