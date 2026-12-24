// Reporting a chat with someone, as the client's friend menu and chat header do: only where Riot
// has it on, once per player, and only after they have written to you. Riot gets the conversation.
import { useState } from "react";
import { create } from "zustand";
import { Checkbox, ConfirmDialog } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { chatReportState, DM_REPORTS, type ChatReportState } from "@/lib/playerReport";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const ENABLED = "/lol-client-config/v3/client-config/lol.client_settings.dm_reporting.enabled";
const CONVERSATIONS = "/lol-chat/v1/conversations";
const BLOCKED = "/lol-chat/v1/blocked-players";

export interface ChatPlayer {
  puuid: string;
  gameName: string;
  gameTag: string;
  summonerId?: number;
}

const riotId = (p: ChatPlayer) => (p.gameTag ? `${p.gameName}#${p.gameTag}` : p.gameName);

/** Reported since the app opened: the entry closes at once. */
const useSent = create<{ puuids: string[] }>(() => ({ puuids: [] }));

export async function sendChatReport(puuid: string) {
  await lcu.post(DM_REPORTS, { offenderPuuid: puuid });
  useSent.setState((s) => ({ puuids: [...s.puuids, puuid] }));
}

/** `offered`: Riot has chat reports on. `state`: whether this chat (its id, or null for none) can be reported now. */
export function useChatReport(conversationId: string | null): { offered: boolean; state: ChatReportState } {
  const { data: on } = useLcuQuery<boolean>(ENABLED, { retry: false, keep: true });
  const offered = on === true;
  const { data: reported } = useLcuQuery<string[]>(offered ? DM_REPORTS : null, { retry: false, refetchOn: [DM_REPORTS] });
  const { data: messages } = useLcuQuery<{ fromId: string; type: string }[]>(offered && conversationId ? `${CONVERSATIONS}/${encodeURIComponent(conversationId)}/messages` : null, {
    retry: false,
    refetchOn: [CONVERSATIONS],
  });
  const sent = useSent((s) => s.puuids);
  const puuid = conversationId?.split("@")[0] ?? "";
  return { offered, state: chatReportState(puuid, [...(Array.isArray(reported) ? reported : []), ...sent], messages) };
}

/** Why the report entry is what it is. */
export const chatReportHint = (s: ChatReportState) =>
  s === "reported" ? t("Player reported") : s === "no-messages" ? t("Reporting is available after this player sends you a message.") : t("Report Player");

export function ChatReportDialog({ player, onClose }: { player: ChatPlayer | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  // As in the client, blocking comes ticked.
  const [block, setBlock] = useState(true);
  const { data: list } = useLcuQuery<{ puuid: string }[]>(player ? BLOCKED : null, { retry: false });
  const blocked = !!player && Array.isArray(list) && list.some((b) => b.puuid === player.puuid);

  const close = () => {
    onClose();
    setBlock(true);
  };
  async function send() {
    const p = player;
    if (!p || busy) return;
    setBusy(true);
    try {
      await sendChatReport(p.puuid);
      notify.success(t("Report Sent"), t("Thank you for your report of {name}. Riot will review the conversation shortly.", { name: riotId(p) }));
      close();
      if (block && !blocked) {
        await lcu
          .post(BLOCKED, { puuid: p.puuid, summonerId: p.summonerId ?? 0, gameName: p.gameName, gameTag: p.gameTag })
          .catch((e) => notify.error(t("Could not block the player"), errorMessage(e)));
      }
    } catch (e) {
      notify.error(t("Failed to submit report."), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ConfirmDialog open={player !== null} title={t("Report Player")} confirmLabel={t("Report")} danger busy={busy} onConfirm={() => void send()} onCancel={close}>
      <p className="mb-3 text-[13px] text-grey-1">
        {player &&
          t("Reporting {name} will send this conversation to Riot's moderation team for review. Your report is confidential, and Riot takes action if its policies were violated.", {
            name: riotId(player),
          })}
      </p>
      <div className="mx-auto w-fit text-left">
        <Checkbox checked={block || blocked} onChange={(v) => !blocked && setBlock(v)} label={blocked ? t("Already blocked") : t("Also block player")} />
      </div>
    </ConfirmDialog>
  );
}
