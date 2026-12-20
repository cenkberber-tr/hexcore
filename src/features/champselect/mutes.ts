// Muting a teammate in champion select, as the client does it: one call toggles it, the client
// keeps the list. A muted player's messages leave the chat until they are unmuted, and a line only
// you see says what happened (the client writes it into the room's chat, Hexcore only draws it).
import { useEffect, useRef, useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { ChampSelectPlayer } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const MUTED = "/lol-champ-select/v1/muted-players";
const CONFIG = "/lol-platform-config/v1/namespaces/LcuChampionSelect";

/** A player as the client names them; in ranked only the hidden (obfuscated) ids are filled in. */
export interface PlayerIds {
  puuid?: string;
  summonerId?: number;
  obfuscatedPuuid?: string;
  obfuscatedSummonerId?: number;
}
/** Whether two sets of ids are the same player: any id both have, empty ones never counting. */
export const samePlayer = (a: PlayerIds, b: PlayerIds) =>
  (!!a.puuid && a.puuid === b.puuid) ||
  (!!a.summonerId && a.summonerId === b.summonerId) ||
  (!!a.obfuscatedPuuid && a.obfuscatedPuuid === b.obfuscatedPuuid) ||
  (!!a.obfuscatedSummonerId && a.obfuscatedSummonerId === b.obfuscatedSummonerId);

/** Who wrote a chat message. */
export interface MessageSender {
  fromPuuid?: string;
  fromSummonerId?: number;
  fromObfuscatedPuuid?: string;
  fromObfuscatedSummonerId?: number;
}
export const senderIds = (m: MessageSender): PlayerIds => ({
  puuid: m.fromPuuid,
  summonerId: m.fromSummonerId,
  obfuscatedPuuid: m.fromObfuscatedPuuid,
  obfuscatedSummonerId: m.fromObfuscatedSummonerId,
});

/** A line of the app's own between the messages, placed by its time. */
export interface ChatNotice {
  key: string;
  body: string;
  at: number;
}
/** The room's lines with the app's notices where they happened; messages keep their order. */
export function withNotices<T extends { timestamp?: string }>(messages: T[], notices: ChatNotice[]): (T | ChatNotice)[] {
  const out: (T | ChatNotice)[] = [];
  let i = 0;
  for (const m of messages) {
    const at = m.timestamp ? Date.parse(m.timestamp) : NaN;
    while (i < notices.length && at > notices[i]!.at) out.push(notices[i++]!);
    out.push(m);
  }
  return [...out, ...notices.slice(i)];
}

export interface Mutes {
  /** Whether the mute button belongs on this teammate's row. */
  can(p: ChampSelectPlayer): boolean;
  isMuted(p: ChampSelectPlayer): boolean;
  toggle(p: ChampSelectPlayer, name: string): Promise<void>;
  hides(m: MessageSender): boolean;
  notices: ChatNotice[];
}

export function useMutes(local: number, sample: boolean): Mutes {
  useEffect(() => {
    if (isTauri() && !sample) void subscribe([MUTED]).catch(() => undefined);
  }, [sample]);
  const { data: list, refetch } = useLcuQuery<PlayerIds[]>(sample ? null : MUTED, { retry: false, refetchOn: [MUTED] });
  const { data: config } = useLcuQuery<{ ChampSelectMutingEnabled?: boolean }>(sample ? null : CONFIG, { retry: false });
  const [sampleCells, setSampleCells] = useState<number[]>([]);
  const [notices, setNotices] = useState<ChatNotice[]>([]);
  const busy = useRef(false);

  const muted = Array.isArray(list) ? list : [];
  const isMuted = (p: ChampSelectPlayer) => (sample ? sampleCells.includes(p.cellId) : muted.some((m) => samePlayer(m, p)));
  return {
    can: (p) => p.cellId !== local && (sample || (config?.ChampSelectMutingEnabled !== false && !!(p.puuid || p.summonerId || p.obfuscatedPuuid || p.obfuscatedSummonerId))),
    isMuted,
    async toggle(p, name) {
      // The call only flips the state: a second press before the first is answered would undo it.
      if (busy.current) return;
      busy.current = true;
      const was = isMuted(p);
      try {
        if (sample) setSampleCells((c) => (was ? c.filter((x) => x !== p.cellId) : [...c, p.cellId]));
        else {
          await lcu.post("/lol-champ-select/v1/toggle-player-muted", {
            summonerId: p.summonerId ?? 0,
            puuid: p.puuid ?? "",
            obfuscatedSummonerId: p.obfuscatedSummonerId ?? 0,
            obfuscatedPuuid: p.obfuscatedPuuid ?? "",
          });
          await refetch();
        }
        const at = Date.now();
        setNotices((n) => [...n, { key: `mute-${at}-${p.cellId}`, body: was ? t("{name} is unmuted.", { name }) : t("{name} is muted.", { name }), at }]);
      } catch (e) {
        notify.error(was ? t("Failed to unmute player.") : t("Failed to mute player."), errorMessage(e));
      } finally {
        busy.current = false;
      }
    },
    hides: (m) => muted.some((x) => samePlayer(x, senderIds(m))),
    notices,
  };
}
