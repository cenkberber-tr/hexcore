// Tells you when a friend you marked with the bell becomes free to play: they
// come online in League, or leave a game, champion select or a queue.
// An in-app notice always; a Windows notification too while the app isn't in front.
import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri } from "@/lib/lcu";
import type { Friend } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

type State = "away" | "busy" | "free";

export function friendState(f: Friend): State {
  if (f.availability === "offline" || f.availability === "mobile" || f.productName !== "League of Legends") return "away";
  const s = f.lol?.gameStatus ?? "";
  if (s === "inGame" || s === "championSelect" || s === "inQueue") return "busy";
  return "free";
}

/** Windows toast through the notification plugin; quietly does nothing outside the app. */
export function desktopNotify(title: string, body?: string) {
  if (!isTauri()) return;
  void invoke("plugin:notification|notify", { options: { title, body } }).catch(() => {});
}

export function useFriendAlertWatcher() {
  const watched = useFriendAlerts((s) => s.watched);
  const epoch = useConnection((s) => s.epoch);
  const { data: friends } = useLcuQuery<Friend[]>(watched.length ? "/lol-chat/v1/friends" : null, { refetchOn: ["/lol-chat/v1/friends"] });
  const last = useRef(new Map<string, State>());

  // A new client connection (or another account) starts over without alerts.
  useEffect(() => {
    last.current = new Map();
  }, [epoch]);

  useEffect(() => {
    if (!friends) return;
    const seen = last.current;
    for (const f of friends) {
      if (!watched.includes(f.puuid)) continue;
      const now = friendState(f);
      const before = seen.get(f.puuid);
      seen.set(f.puuid, now);
      if (!before || before === now || now !== "free") continue;
      const who = `${f.gameName}#${f.gameTag}`;
      const title = before === "busy" ? t("{name} is free now", { name: f.gameName }) : t("{name} is online", { name: f.gameName });
      notify.info(title, who);
      if (!document.hasFocus()) desktopNotify(title, before === "busy" ? t("Left the game or queue.") : t("Came online in the client."));
    }
  }, [friends, watched]);
}
