import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Download, Play } from "lucide-react";
import { Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import {
  downloadReplay,
  prepareReplay,
  readReplay,
  watchReplay,
  type ReplayConfiguration,
  type ReplayMetadata,
} from "@/lib/replays";
import type { MatchGame } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const POLL_MS = 1000;

/**
 * Download / watch a match's replay with the League client's own replay viewer. Shown only on
 * matches of the client's patch and server (see `replayEligible`). The client is asked about a
 * row only once it scrolls into view, so a long list does not send hundreds of requests.
 */
export function ReplayButton({ game, config }: { game: MatchGame; config: ReplayConfiguration }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [meta, setMeta] = useState<ReplayMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(false);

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

  // What the client already knows (a replay downloaded earlier shows "Watch" at once).
  useEffect(() => {
    if (!seen) return;
    let alive = true;
    void readReplay(game.gameId)
      .then((m) => alive && m && setMeta(m))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [seen, game.gameId]);

  // Follow the client while it checks or downloads.
  const state = meta?.state;
  useEffect(() => {
    if (state !== "checking" && state !== "downloading") return;
    const id = setInterval(() => {
      void readReplay(game.gameId)
        .then((m) => m && setMeta(m))
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [state, game.gameId]);

  const blockedReason = config.isPlayingGame
    ? t("Not available while a game is running")
    : config.isPlayingReplay
      ? t("A replay is already playing")
      : config.isPatching
        ? t("The client is updating")
        : config.isInTournament
          ? t("Not available during a tournament")
          : null;

  const onDownload = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy || blockedReason) return;
    setBusy(true);
    try {
      const prepared = await prepareReplay(game);
      setMeta(prepared);
      if (prepared.state === "download") {
        await downloadReplay(game.gameId);
        setMeta({ ...prepared, state: "checking" });
      }
    } catch (err) {
      notify.error(t("Could not download the replay"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onWatch = async (e: MouseEvent) => {
    e.stopPropagation();
    if (busy || blockedReason) return;
    setBusy(true);
    try {
      await watchReplay(game.gameId);
      notify.info(t("Starting the replay"), t("The client opens the replay in its own viewer."));
    } catch (err) {
      notify.error(t("Could not start the replay"), errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const chip = "inline-flex h-6 shrink-0 items-center gap-1 border px-2 text-[10.5px] font-medium leading-none";
  let body: JSX.Element;
  if (state === "checking" || state === "downloading" || busy) {
    body = (
      <span className={`${chip} border-hex-line text-grey-1`}>
        <Spinner size={10} />
        {state === "downloading" && meta ? `%${Math.round(meta.downloadProgress)}` : t("Replay")}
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
