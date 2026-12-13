// The client's small round button (gold ring, dark face) and the replay button built on it:
// Download, then Watch once the client has the replay. Used on the end-of-game screen and in
// the profile's match list.

import type { ReactNode } from "react";
import { Download, Play } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useReplay, type ReplayGame } from "@/hooks/useReplay";
import type { ReplayConfiguration } from "@/lib/replays";
import { t } from "@/i18n";
import { PG } from "./art";

/** `muted`: greyed out, as the client shows a replay that can no longer be had. */
export function RoundButton({ label, size, onClick, disabled, muted, children }: { label: string; size: number; onClick: (e: React.MouseEvent) => void; disabled?: boolean; muted?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`group/round relative flex shrink-0 items-center justify-center transition-[color,filter] duration-150 ${muted ? "text-[#5b5a56] grayscale" : "text-[#cdbe91]"} enabled:hover:text-[#f0e6d2] disabled:cursor-default`}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="absolute inset-[3px] rounded-full bg-[#1e2328]" />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_default.png)` }} />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-enabled/round:group-hover/round:opacity-100" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_hover.png)` }} />
      <span className="relative flex group-disabled/round:opacity-70">{children}</span>
    </button>
  );
}

export function ReplayRound({ game, config, active = true }: { game: ReplayGame; config: ReplayConfiguration; active?: boolean }) {
  const { state, progress, busy, blockedReason, onDownload, onWatch } = useReplay(game, config, active);
  const gone = state === "lost" || state === "incompatible" || state === "unsupported";
  if (state === "watch") {
    return (
      <RoundButton label={blockedReason ?? t("Watch replay")} size={32} disabled={busy || !!blockedReason} onClick={(e) => void onWatch(e)}>
        <Play size={13} />
      </RoundButton>
    );
  }
  const loading = busy || state === "checking" || state === "downloading";
  return (
    <RoundButton
      label={gone ? t("No replay for this match") : (blockedReason ?? (state === "downloading" ? `%${Math.round(progress)}` : t("Download replay")))}
      size={32}
      disabled={loading || gone || !!blockedReason}
      muted={gone}
      onClick={(e) => void onDownload(e)}
    >
      {loading ? <Spinner size={13} /> : gone ? <Play size={13} /> : <Download size={14} />}
    </RoundButton>
  );
}
