// What happens to your party while you look elsewhere, said as the client says it: you were
// removed, you are the owner now, who declined the match or left champion select, warnings about
// declining too often. Mounted once in the shell; draws nothing itself.
// Sources: /lol-lobby/v2/notifications (each is deleted once said), /lol-matchmaking/v1/ready-check
// and the lobby's members.
import { useEffect } from "react";
import { isTauri, lcu, subscribe } from "@/lib/lcu";
import type { Lobby } from "@/lib/types";
import { useConnection, useIsConnected } from "@/stores/connection";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

interface PartyNotification {
  notificationId: string;
  notificationReason: string;
  summonerIds?: number[];
}
interface ReadyCheck {
  state?: string;
  playerResponse?: string;
  declinerIds?: number[];
  dodgeWarning?: string;
}

const nameOf = (id: number | undefined) =>
  id ? lcu.get<{ gameName?: string }>(`/lol-summoner/v1/summoners/${id}`).then((s) => s.gameName || "…", () => "…") : Promise.resolve("…");

async function sayParty(n: PartyNotification) {
  switch (n.notificationReason) {
    case "KICKED":
      return notify.info(t("You were removed from the party"));
    case "PartyDodged":
      return notify.info(t("Back to the lobby"), t("{player} left champion select.", { player: await nameOf(n.summonerIds?.[0]) }));
    case "StrangerDodged":
      return notify.info(t("Back in the queue"), t("Someone left champion select."));
    case "GameStartError":
    case "Timeout":
      return notify.error(t("The game couldn't start"), t("Something went wrong on the way into the game. Try again."));
    case "ServiceShutdown":
    case "SERVICE_UNAVAILABLE":
      return notify.error(t("Lobbies aren't available right now"), t("Try again in a few minutes."));
  }
}

async function sayReadyCheck(r: ReadyCheck) {
  if (r.dodgeWarning === "Penalty") notify.error(t("You can't queue for now"), t("You declined too many games in a row."));
  else if (r.dodgeWarning === "Warning") notify.info(t("Too many declined games"), t("Queue only when you are ready to play, or you may get a penalty."));
  else if (r.dodgeWarning === "ConnectionWarning") notify.info(t("Your connection looks unstable"), t("Check it before you queue again, to avoid a penalty."));
  if (r.playerResponse === "Declined") return;
  if (r.state === "PartyNotReady") notify.info(t("Back to the lobby"), t("{player} didn't accept the match.", { player: await nameOf(r.declinerIds?.[0]) }));
  else if (r.state === "StrangerNotReady") notify.info(t("Back in the queue"), t("Someone didn't accept the match."));
}

const NOTIFICATIONS = "/lol-lobby/v2/notifications";

export function LobbyNotices() {
  const connected = useIsConnected();
  useEffect(() => {
    if (!connected) return;
    if (isTauri()) void subscribe([NOTIFICATIONS]).catch(() => undefined);
    let alive = true;
    const said = new Set<string>();
    let readyState = "";
    let party: { id: string; leader: boolean } | null = null;

    const seeParty = (list: PartyNotification[] | null) => {
      for (const n of Array.isArray(list) ? list : []) {
        if (!alive || !n.notificationId || said.has(n.notificationId)) continue;
        said.add(n.notificationId);
        void sayParty(n);
        void lcu.del(`${NOTIFICATIONS}/${encodeURIComponent(n.notificationId)}`).catch(() => undefined);
      }
    };
    const seeLobby = (l: Lobby | null | undefined) => {
      if (!l?.partyId || l.gameConfig?.isCustom) return void (party = null);
      const leader = !!l.localMember?.isLeader;
      // Only a change while in the same party: creating or joining one says nothing.
      if (party?.id === l.partyId && !party.leader && leader && l.members.filter((m) => !m.isBot).length > 1) notify.info(t("You are now the party owner."));
      party = { id: l.partyId, leader };
    };
    const off = useConnection.getState().addListener((e) => {
      if (e.uri === NOTIFICATIONS) seeParty(e.eventType === "Delete" ? null : (e.data as PartyNotification[]));
      else if (e.uri === "/lol-lobby/v2/lobby") seeLobby(e.eventType === "Delete" ? null : (e.data as Lobby));
      else if (e.uri === "/lol-matchmaking/v1/ready-check") {
        const r = (e.eventType === "Delete" ? {} : (e.data ?? {})) as ReadyCheck;
        const state = r.state ?? "";
        // Said once, as the check ends.
        if (state !== readyState && (state === "PartyNotReady" || state === "StrangerNotReady")) void sayReadyCheck(r);
        readyState = state;
      }
    });
    void lcu.get<Lobby>("/lol-lobby/v2/lobby").then((l) => alive && !party && seeLobby(l), () => undefined);
    return () => {
      alive = false;
      off();
    };
  }, [connected]);
  return null;
}
