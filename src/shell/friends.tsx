// Friend helpers shared by the social column, its menus and the lobby: a friend's status line,
// the "tell me when they're free" bell, and removing every friend at once.

import { useEffect, useRef, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { ConfirmDialog } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import { removeFriends } from "@/lib/removeFriends";
import type { Friend, FriendGroup } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { t } from "@/i18n";

/** A folder's name; the client's own folders are named by us. */
export function folderName(g: FriendGroup): string {
  if (g.name === "**Default" || g.id === 0) return t("General");
  if (g.name === "**Mobile") return t("Mobile");
  // The client's own folders for the friends list settings (see SortMenu).
  if (g.isMetaGroup && g.name === "OFFLINE") return t("Offline");
  if (g.isMetaGroup && g.name === "MOBILE") return t("Riot Mobile");
  if (g.isMetaGroup && g.name === "LOL") return "League of Legends";
  return g.name;
}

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

export const friendPath = (f: Friend) => `/lol-chat/v1/friends/${encodeURIComponent(f.id)}`;

/** Puts a friend into another folder, with the client's own request. */
export async function moveFriend(f: Friend, g: FriendGroup): Promise<void> {
  try {
    await lcu.put(friendPath(f), { ...f, groupId: g.id });
    notify.success(t("Moved to {folder}", { folder: folderName(g) }), `${f.gameName}#${f.gameTag}`);
  } catch (e) {
    notify.error(t("Could not move the friend"), errorMessage(e));
  }
}

/** Online in the client and free: an invite reaches them. */
export const canBeInvited = (f: Friend) => f.availability !== "offline" && f.availability !== "mobile" && f.productName === "League of Legends" && !isPlaying(f);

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

/** Friend ids look like "uuid@eu1.pvp.net"; the "@" must be encoded in the path. Gone already is fine. */
const removeFriend = (id: string) =>
  lcu.del(`/lol-chat/v1/friends/${encodeURIComponent(id)}`).catch((e) => {
    if (!(e instanceof LcuError && e.status === 404)) throw e;
  });

/**
 * Removes every friend (lib/removeFriends) with a typed confirmation and progress. The list as it was
 * at the start is what is worked through: the live one shrinks meanwhile. Stop leaves the rest.
 */
export function RemoveAllFriendsDialog({ friends, open, onClose }: { friends: Friend[]; open: boolean; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [work, setWork] = useState<{ total: number; done: number } | null>(null);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  const total = work?.total ?? friends.length;

  // Signing out closes the dialog: another account's list must not be touched.
  useEffect(() => {
    if (!open) stop.current = true;
  }, [open]);
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  async function run() {
    const ids = friends.map((f) => f.id);
    stop.current = false;
    setStopping(false);
    setWork({ total: ids.length, done: 0 });
    const done = await removeFriends(ids, {
      remove: removeFriend,
      list: async () => (await lcu.get<Friend[]>("/lol-chat/v1/friends")).map((f) => f.id),
      onProgress: (n) => setWork({ total: ids.length, done: n }),
      stopped: () => stop.current,
    });
    const failed = ids.length - done;
    if (failed && !stop.current) notify.error(t("Removed {done} friends, {failed} failed", { done, failed }));
    else notify.success(t("Removed {done} friends", { done }));
    setTyped("");
    setWork(null);
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      title={t("Remove all friends?")}
      confirmLabel={t("Remove all")}
      cancelLabel={work ? t("Stop") : undefined}
      danger
      confirmDisabled={!!work || total === 0 || typed.trim() !== String(total)}
      onCancel={() => {
        if (work) {
          stop.current = true;
          setStopping(true);
          return;
        }
        setTyped("");
        onClose();
      }}
      onConfirm={() => void run()}
    >
      <p>{t("This removes all {n} friends from your friend list. To add someone back you'll need to send a new friend request.", { n: total })}</p>
      {/* The question gives way to the progress in the same space: the dialog keeps its size. */}
      <div className="mt-3 flex h-[66px] flex-col justify-center">
        {work ? (
          <>
            <div className="h-1 bg-hex-line">
              <div className="h-full origin-left bg-loss transition-transform duration-200" style={{ transform: `scaleX(${work.done / Math.max(1, total)})` }} />
            </div>
            <div className="mt-2 tabular-nums text-gold-1">{stopping ? t("Stopping...") : t("{done} of {total} removed", { done: work.done, total })}</div>
          </>
        ) : (
          <>
            <p className="text-gold-1">{t("Type {n} to confirm.", { n: total })}</p>
            <input className="lol-input mt-2 text-center" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
          </>
        )}
      </div>
    </ConfirmDialog>
  );
}
