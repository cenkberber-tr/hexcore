// The client's "Report a player" window (rcp-fe-lol-shared-components, report-modal), in its sizes,
// a little wider so that the Turkish texts fit without scrolling: the player's champion and name,
// up to three reasons under three headings, and a comment. The reasons you already gave during the
// game are picked when it opens.
//
// Motion: the shared Modal; a tick fades in, and the reasons that can't be taken any more dim.
import { useState } from "react";
import { create } from "zustand";
import { Check } from "lucide-react";
import { english } from "@/components/EnglishWords";
import { GameImage, Spinner } from "@/components/ui";
import { Modal } from "@/components/Modal";
import { XButton } from "@/components/XButton";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { championIconUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import {
  MAX_COMMENT,
  MAX_REASONS,
  reasonGroups,
  reasonsInGame,
  reasonText,
  reasonTitle,
  reportBody,
  reportedPath,
  reportPath,
  REPORTS,
  toggleReason,
  type Reason,
  type ReportGame,
} from "@/lib/playerReport";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const TEAM_VOICE = "/lol-client-config/v3/client-config/lol.client_settings.team_voice.enabled";
const IN_GAME = `${REPORTS}/in-game-reports`;

export interface ReportTarget {
  player: { puuid: string; name: string; tag: string };
  game: ReportGame;
}

/** Players reported since the app opened, by game: the entry closes at once, before the client's list says so. */
const useSent = create<{ byGame: Record<number, string[]> }>(() => ({ byGame: {} }));

/** The players of a game you have already reported. */
export function useReportedPlayers(game: ReportGame | undefined): string[] {
  const path = game && !game.sample ? reportedPath(game.gameId) : null;
  const { data } = useLcuQuery<string[]>(path, { retry: false, refetchOn: path ? [path] : undefined });
  const sent = useSent((s) => (game ? s.byGame[game.gameId] : undefined));
  return [...(Array.isArray(data) ? data : []), ...(sent ?? [])];
}

export function ReportDialog({ target, onClose }: { target: ReportTarget | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={target !== null} onClose={onClose} dismissible={!busy} label={t("Report a player")} className="flex w-[584px] flex-col">
      {target && <ReportForm key={`${target.game.gameId}${target.player.puuid}`} target={target} busy={busy} setBusy={setBusy} onClose={onClose} />}
    </Modal>
  );
}

function ReportForm({ target, busy, setBusy, onClose }: { target: ReportTarget; busy: boolean; setBusy: (b: boolean) => void; onClose: () => void }) {
  const { player, game } = target;
  const { data: voice } = useLcuQuery<boolean>(TEAM_VOICE, { retry: false, keep: true });
  const { data: inGame } = useLcuQuery<{ offenderPuuid?: string; categories?: string[] }[]>(IN_GAME, { retry: false });
  const teamVoice = voice === true;
  // Until you touch them, the reasons are the ones you gave in the game.
  const [own, setOwn] = useState<Reason[] | null>(null);
  const [comment, setComment] = useState("");
  const picked = own ?? reasonsInGame(inGame, player.puuid, teamVoice);
  const full = picked.length >= MAX_REASONS;

  async function send() {
    if (busy || picked.length === 0) return;
    setBusy(true);
    try {
      if (!game.sample) await lcu.post(reportPath(game), reportBody(game, player.puuid, picked, comment));
      useSent.setState((s) => ({ byGame: { ...s.byGame, [game.gameId]: [...(s.byGame[game.gameId] ?? []), player.puuid] } }));
      notify.success(t("Report Sent"), t("A report has been sent for review. Thank you."));
      onClose();
    } catch (e) {
      notify.error(t("Failed to submit report."), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* Above the scroll area: its fade mask makes it a layer of its own, which would take the clicks. */}
      <div className="absolute right-[10px] top-[10px] z-10">
        <XButton label={t("Close")} size={28} disabled={busy} onClick={onClose} />
      </div>
      <div className="client-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-[14px] pl-[18px] pr-[8px] pt-[18px]">
        <div className="flex">
          <span className="mr-[18px] block h-[65px] w-[65px] shrink-0 overflow-hidden border-2 border-gold-4 bg-hex-black">
            <GameImage src={game.championId > 0 ? championIconUrl(game.championId) : null} alt="" className="h-full w-full scale-110" />
          </span>
          <div className="flex min-w-0 flex-col justify-center pr-[36px]">
            <h3 className="font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">{english(t("Report a player"))}</h3>
            <span className="mt-[5px] truncate text-[12px] leading-[16px] tracking-[0.1em] text-[#a09b8c]">
              {player.name}
              {player.tag && ` #${player.tag}`}
            </span>
          </div>
        </div>
        <p className="mb-[6px] mt-[12px] whitespace-pre-line text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
          {t("Please tell us what happened with this player as accurately as you can.\nSelect up to 3 that apply.")}
        </p>
        {reasonGroups(teamVoice).map((g) => (
          <section key={g.title}>
            <span aria-hidden className="mb-[8px] block h-px w-[50px] bg-gold-4" />
            <h4 className="mb-[6px] text-[12px] font-bold uppercase leading-[16px] tracking-[0.1em] text-gold-1">{g.title}</h4>
            {g.reasons.map((r) => (
              <ReasonBox key={r} reason={r} checked={picked.includes(r)} disabled={busy || (full && !picked.includes(r))} onToggle={() => setOwn(toggleReason(picked, r))} />
            ))}
          </section>
        ))}
        <textarea
          value={comment}
          maxLength={MAX_COMMENT}
          disabled={busy}
          onChange={(e) => setComment(e.target.value)}
          aria-label={t("Comment")}
          placeholder={t("Give additional context on what happened in this game. Include events in champion select or post-game if applicable.")}
          className="lol-input block h-[70px] resize-none py-[8px] text-[12px] leading-[16px]"
        />
      </div>
      <div className="flex shrink-0 justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-[12px]">
        <button type="button" className="lol-btn min-w-[200px]" disabled={busy || picked.length === 0} onClick={() => void send()}>
          {busy ? <Spinner size={14} /> : t("Report Player")}
        </button>
      </div>
    </>
  );
}

function ReasonBox({ reason, checked, disabled, onToggle }: { reason: Reason; checked: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <label className={`group mb-[8px] flex w-fit select-none gap-[8px] transition-opacity duration-150 ${disabled ? "cursor-default opacity-45" : "cursor-pointer"}`}>
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={onToggle} />
      <span
        aria-hidden
        className={`mt-px flex h-[14px] w-[14px] shrink-0 items-center justify-center border bg-hex-black text-gold-2 transition-colors duration-150 peer-focus-visible:border-gold-1 ${
          checked ? "border-gold-2" : disabled ? "border-[#5b5a56]" : "border-gold-4 group-hover:border-gold-2"
        }`}
      >
        <Check size={11} strokeWidth={3} className={`transition-opacity duration-150 ${checked ? "opacity-100" : "opacity-0"}`} />
      </span>
      <span className="min-w-0 text-[12px] leading-[16px]">
        <span className="block uppercase tracking-[0.1em] text-gold-1">{reasonTitle(reason)}</span>
        <span className="block tracking-[0.05em] text-[#a09b8c]">{reasonText(reason)}</span>
      </span>
    </label>
  );
}
