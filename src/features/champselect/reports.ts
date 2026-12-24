// Reporting a teammate in champion select, with the client's own call and categories. As in the
// client, one report per player, a line in the chat only you see, and a report for what they
// wrote also mutes them.
import { useRef, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import type { ChampSelectPlayer, ChampSelectSession } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";
import type { ChatNotice, Mutes } from "./mutes";

const CONFIG = "/lol-platform-config/v1/namespaces/LcuChampionSelect";
const TEAM_VOICE = "/lol-client-config/v3/client-config/lol.client_settings.team_voice.enabled";
/** Ranked Solo/Duo hides names, so there is no name to report there. */
const NAMES_HIDDEN = 420;

const LABEL = {
  COMMS_ABUSE_VOICE: tk("Team Voice Comms Abuse"),
  COMMS_ABUSE_TEXT: tk("Comms Abuse"),
  DISRESPECTFUL_BEHAVIOR: tk("Griefing / Hostage taking"),
  INAPPROPRIATE_NAME: tk("Inappropriate Name"),
} as const;
export type ReportCategory = keyof typeof LABEL;
export const reportLabel = (c: ReportCategory) => t(LABEL[c]);

/** The categories the client offers, in its order. */
export const reportCategories = (queueId: number | undefined, teamVoice: boolean): ReportCategory[] => [
  ...(teamVoice ? (["COMMS_ABUSE_VOICE"] as const) : []),
  "COMMS_ABUSE_TEXT",
  "DISRESPECTFUL_BEHAVIOR",
  ...(queueId === NAMES_HIDDEN ? [] : (["INAPPROPRIATE_NAME"] as const)),
];

export interface Reports {
  can(p: ChampSelectPlayer): boolean;
  sent(p: ChampSelectPlayer): boolean;
  categories: ReportCategory[];
  send(p: ChampSelectPlayer, category: ReportCategory, name: string): Promise<void>;
  notices: ChatNotice[];
}

export function useReports(session: ChampSelectSession, queueId: number | undefined, mutes: Mutes, sample: boolean): Reports {
  const { data: config } = useLcuQuery<{ ReportingEnabled?: boolean }>(sample ? null : CONFIG, { retry: false });
  const { data: voice } = useLcuQuery<boolean>(sample ? null : TEAM_VOICE, { retry: false });
  const [sent, setSent] = useState<number[]>([]);
  const [notices, setNotices] = useState<ChatNotice[]>([]);
  const busy = useRef(false);
  return {
    can: (p) => p.cellId !== session.localPlayerCellId && (sample || (config?.ReportingEnabled === true && !session.isCustomGame && !!(p.puuid || p.obfuscatedPuuid))),
    sent: (p) => sent.includes(p.cellId),
    categories: reportCategories(queueId, voice === true),
    async send(p, category, name) {
      if (busy.current || sent.includes(p.cellId)) return;
      busy.current = true;
      try {
        if (!sample) {
          await lcu.post("/lol-player-report-sender/v1/champ-select-reports", {
            offenderPuuid: p.puuid ?? "",
            obfuscatedOffenderPuuid: p.obfuscatedPuuid ?? "",
            gameId: session.gameId ?? 0,
            categories: [category],
          });
        }
        setSent((s) => [...s, p.cellId]);
        const at = Date.now();
        setNotices((n) => [...n, { key: `report-${at}-${p.cellId}`, body: t("Thank you, your report for {name} has been submitted. The game will continue.", { name }), at }]);
        if (category === "COMMS_ABUSE_TEXT" && mutes.can(p) && !mutes.isMuted(p)) await mutes.toggle(p, name);
      } catch (e) {
        notify.error(t("Failed to submit report."), errorMessage(e));
      } finally {
        busy.current = false;
      }
    },
    notices,
  };
}
