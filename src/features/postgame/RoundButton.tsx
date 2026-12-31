// The client's small round button (gold ring, dark face) and the replay button built on it:
// Download, then Watch once the client has the replay. Used on the end-of-game screen (a plain
// ring there, as in the client) and in the profile's match list.

import { HoverTip } from "@/components/HoverTip";
import type { ReactNode } from "react";
import { Download, Play } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useReplay, type ReplayGame } from "@/hooks/useReplay";
import type { ReplayConfiguration } from "@/lib/replays";
import { t } from "@/i18n";
import { PG } from "./art";

/** The client's download mark: an arrow into a tray. */
const DownloadMark = () => (
  <svg viewBox="0 0 20 20" className="h-[20px] w-[20px]" aria-hidden fill="currentColor">
    <path d="M8.6 2h2.8v6.1h3L10 12.9 5.600 8.100h3z" />
    <path d="M2 10.500h2.200v4.700h11.600v-4.700H18v7H2z" />
  </svg>
);

/** `muted`: greyed out, as the client shows a replay that can no longer be had. `plain`: a ring without points; `quiet`: that ring without its tip. */
export function RoundButton({
  label,
  size,
  onClick,
  disabled,
  muted,
  plain,
  quiet,
  children,
}: {
  label: string;
  size: number;
  onClick: (e: React.MouseEvent) => void;
  disabled?: boolean;
  muted?: boolean;
  plain?: boolean;
  quiet?: boolean;
  children: ReactNode;
}) {
  if (plain) {
    return (
      <HoverTip side="bottom" className="flex shrink-0" tip={quiet ? null : <div className="w-[168px] px-[14px] py-[16px] text-center leading-[16px] tracking-[0.025em]">{label}</div>}>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
        className={`flex shrink-0 items-center justify-center rounded-full border-2 border-transparent transition-[color,filter] duration-150 ${muted ? "text-grey-2 grayscale" : "text-gold-soft"} enabled:hover:text-gold-1 enabled:hover:brightness-125 enabled:active:brightness-75 disabled:cursor-default`}
        style={{ width: size, height: size, background: "linear-gradient(#1e2328,#1e2328) padding-box, linear-gradient(180deg,rgb(var(--gold-2)),rgb(var(--gold-4))) border-box" }}
      >
        {children}
      </button>
      </HoverTip>
    );
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`group/round relative flex shrink-0 items-center justify-center transition-[color,filter] duration-150 ${muted ? "text-grey-2 grayscale" : "text-gold-soft"} enabled:hover:text-gold-1 disabled:cursor-default`}
      style={{ width: size, height: size }}
    >
      <span aria-hidden className="absolute inset-[3px] rounded-full bg-grey-4" />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_default.png)` }} />
      <span aria-hidden className="absolute inset-0 bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 group-enabled/round:group-hover/round:opacity-100" style={{ backgroundImage: `url(${PG}/buttonframe_smallcircle_hover.png)` }} />
      <span className="relative flex group-disabled/round:opacity-70">{children}</span>
    </button>
  );
}

export function ReplayRound({ game, config, active = true, plain = false }: { game: ReplayGame; config: ReplayConfiguration; active?: boolean; plain?: boolean }) {
  const { state, progress, busy, blockedReason, onDownload, onWatch } = useReplay(game, config, active);
  const gone = state === "lost" || state === "incompatible" || state === "unsupported";
  if (state === "watch") {
    return (
      <RoundButton plain={plain} label={blockedReason ?? t("Watch replay (until the next patch)")} size={32} disabled={busy || !!blockedReason} onClick={(e) => void onWatch(e)}>
        <Play size={13} />
      </RoundButton>
    );
  }
  const loading = busy || state === "checking" || state === "downloading";
  return (
    <RoundButton
      plain={plain}
      label={
        gone
          ? t("No replay for this match")
          : (blockedReason ??
            (state === "downloading" ? `%${Math.round(progress)}` : plain ? t("Click to download this game's replay. Replays can also be downloaded from the Matches tab until the next patch.") : t("Download replay")))
      }
      size={32}
      disabled={loading || gone || !!blockedReason}
      muted={gone}
      onClick={(e) => void onDownload(e)}
    >
      {loading ? <Spinner size={13} /> : gone ? <Play size={13} /> : plain ? <DownloadMark /> : <Download size={14} />}
    </RoundButton>
  );
}
