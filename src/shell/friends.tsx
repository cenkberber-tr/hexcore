// Friend helpers shared by the social column, its menus and the lobby: a friend's status line,
// the "tell me when they're free" bell, and removing every friend at once.

import { useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { lcu } from "@/lib/lcu";
import type { Friend } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { t } from "@/i18n";

export const isPlaying = (f: Friend) => {
  const s = f.lol?.gameStatus ?? "";
  return s === "inGame" || s === "championSelect" || s === "inQueue";
};

const isRiotClient = (productName: string) => {
  const norm = productName.trim().toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/[\s_-]+/g, "");
  return norm === "riotclient" || norm === "riotistemcisi";
};

export function statusText(f: Friend): string {
  if (f.availability === "offline") return t("Offline");
  if (f.availability === "mobile") return t("Riot Mobile");
  if (f.productName && f.productName !== "League of Legends") {
    if (isRiotClient(f.productName)) return t("In Riot Client");
    return t("Playing {game}", { game: f.productName });
  }
  const s = f.lol?.gameStatus ?? "";
  if (s === "inGame") return t("In game");
  if (s === "championSelect") return t("In champion select");
  if (s === "inQueue") return t("In queue");
  if (s.startsWith("hosting_")) return t("In lobby");
  if (f.availability === "away") return t("Away");
  if (f.availability === "dnd") return t("Busy");
  return t("Online");
}

/** Turns the "tell me when this friend is free" alert on or off (see useFriendAlertWatcher). */
export function toggleFriendAlert(f: Friend): void {
  const on = useFriendAlerts.getState().watched.includes(f.puuid);
  useFriendAlerts.getState().toggle(f.puuid);
  if (!on) notify.info(t("You'll be told when {name} is free", { name: f.gameName }));
}

/** Bell: tell me when this friend comes online or leaves a game. Always shown when on. */
export function AlertBell({ f }: { f: Friend }) {
  const on = useFriendAlerts((s) => s.watched.includes(f.puuid));
  const label = on ? t("Stop alerts for this friend") : t("Notify me when available");
  return (
    <button
      className={`p-1 transition-opacity ${on ? "text-gold-2 hover:text-gold-1" : "text-grey-2 opacity-0 hover:text-gold-1 group-hover:opacity-100"}`}
      onClick={() => toggleFriendAlert(f)}
      aria-label={label}
      title={label}
    >
      {on ? <BellRing size={15} /> : <Bell size={15} />}
    </button>
  );
}

/** Friend ids look like "uuid@eu1.pvp.net"; the "@" must be encoded in the path. */
const removeFriend = (f: Friend) => lcu.del(`/lol-chat/v1/friends/${encodeURIComponent(f.id)}`);

/** Removes every friend one by one, with a typed confirmation and progress. */
export function RemoveAllFriendsDialog({ friends, open, onClose }: { friends: Friend[]; open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState<{ done: number; failed: number } | null>(null);
  const total = friends.length;
  const running = progress !== null && progress.done + progress.failed < total;

  async function run() {
    let done = 0;
    let failed = 0;
    setProgress({ done, failed });
    for (const f of friends) {
      try {
        await removeFriend(f);
        done++;
      } catch {
        failed++;
      }
      setProgress({ done, failed });
      // Small pause so the chat service isn't flooded.
      await new Promise((r) => setTimeout(r, 120));
    }
    if (failed) notify.error(t("Removed {done} friends, {failed} failed", { done, failed }));
    else notify.success(t("Removed {done} friends", { done }));
    setTyped("");
    setProgress(null);
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Remove all friends?")}
      confirmLabel={t("Remove all")}
      danger
      busy={running}
      confirmDisabled={total === 0 || typed.trim() !== String(total)}
      onCancel={() => {
        if (running) return;
        setTyped("");
        onClose();
      }}
      onConfirm={() => void run()}
    >
      <p>{t("This removes all {n} friends from your friend list. To add someone back you'll need to send a new friend request.", { n: total })}</p>
      <p className="mt-3 text-gold-1">{t("Type {n} to confirm.", { n: total })}</p>
      <input className="lol-input mt-2 text-center" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={running} autoFocus />
      {progress && (
        <div className="mt-3">
          <div className="h-1 bg-hex-line">
            <div className="h-full bg-loss transition-all" style={{ width: `${((progress.done + progress.failed) / Math.max(1, total)) * 100}%` }} />
          </div>
          <div className="mt-1 text-[12px]">{t("{done} of {total} removed", { done: progress.done, total })}</div>
        </div>
      )}
    </ConfirmDialog>
  );
}
