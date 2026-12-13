import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { Bell, BellRing, Check, ChevronDown, FolderPlus, Pencil, Search, StickyNote, Trash2, UserMinus, UserPlus, UserSearch, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ChampionIcon, SummonerIcon } from "@/components/league";
import { Collapse, EASE, useReduceMotion } from "@/components/motion";
import { ConfirmDialog, InlineError, Notice, Panel, Select, Spinner, Stat, useEscape } from "@/components/ui";
import { RiotIdInput } from "@/features/lookup/RiotIdInput";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage, formatRank, isRanked } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import type { Friend, FriendCounts, FriendGroup, FriendRequest, Lobby } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { useAutomation } from "@/stores/automation";
import { useFriendAlerts } from "@/stores/friendAlerts";
import { useNav } from "@/stores/navigation";
import { t } from "@/i18n";

type Filter = "all" | "online" | "ingame" | "offline";

const AVAIL_DOT: Record<string, string> = {
  chat: "bg-[#0acb6c]",
  away: "bg-loss",
  dnd: "bg-teal-2",
  mobile: "bg-grey-2",
  offline: "bg-grey-3",
};

const isOnline = (f: Friend) => f.availability !== "offline" && f.availability !== "mobile";
export const isPlaying = (f: Friend) => {
  const s = f.lol?.gameStatus ?? "";
  return s === "inGame" || s === "championSelect" || s === "inQueue";
};
const riotId = (f: Friend) => `${f.gameName}#${f.gameTag}`;

const isRiotClient = (productName: string) => {
  const norm = productName.trim().toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/[\s_-]+/g, "");
  return norm === "riotclient" || norm === "riotistemcisi";
};

export function statusText(f: Friend): string {
  if (f.availability === "offline") return t("Offline");
  if (f.availability === "mobile") return t("Mobile");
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

const isDefaultGroup = (g: FriendGroup) => g.name === "**Default" || g.id === 0;
const isMobileGroup = (g: FriendGroup) => g.name === "**Mobile" || g.name.toLowerCase() === "mobile";
const isOfflineGroup = (g: FriendGroup) => g.name === "**Offline" || g.name.toLowerCase() === "offline";
const isSpecialGroup = (g: FriendGroup) => isDefaultGroup(g) || isMobileGroup(g) || isOfflineGroup(g) || g.name.startsWith("**") || g.id <= 0;

const groupLabel = (name: string) => {
  if (name === "**Default") return t("General");
  if (name === "**Mobile" || name.toLowerCase() === "mobile") return t("Mobile");
  if (name === "**Offline" || name.toLowerCase() === "offline") return t("Offline");
  return name;
};

/** Friend ids look like "uuid@eu1.pvp.net"; the "@" must be encoded in the path. */
const removeFriend = (f: Friend) => lcu.del(`/lol-chat/v1/friends/${encodeURIComponent(f.id)}`);
/** Folder changes (tested on patch 16.23): the client's friend list updates right away. */
const setFriendNote = (f: Friend, note: string) => lcu.put(`/lol-chat/v1/friends/${encodeURIComponent(f.id)}`, { note });
const moveFriend = (f: Friend, groupId: number) => lcu.put(`/lol-chat/v1/friends/${encodeURIComponent(f.id)}`, { groupId });

/** Text prompt for a folder name (new or rename). */
function FolderNameDialog({ open, title, initial, busy, onCancel, onSave }: { open: boolean; title: string; initial: string; busy: boolean; onCancel: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (open && shownFor !== initial) {
    setShownFor(initial);
    setName(initial);
  }
  if (!open && shownFor !== null) setShownFor(null);
  const clean = name.trim();
  return (
    <ConfirmDialog open={open} title={title} confirmLabel={t("Save")} busy={busy} confirmDisabled={!clean || clean === initial} onCancel={onCancel} onConfirm={() => onSave(clean)}>
      <input className="lol-input" maxLength={32} value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Folder name")} autoFocus onKeyDown={(e) => e.key === "Enter" && clean && clean !== initial && onSave(clean)} />
    </ConfirmDialog>
  );
}

/** Bell: tell me when this friend comes online or leaves a game. Always shown when on. */
export function AlertBell({ f }: { f: Friend }) {
  const on = useFriendAlerts((s) => s.watched.includes(f.puuid));
  const toggle = useFriendAlerts((s) => s.toggle);
  const label = on ? t("Stop alerts for this friend") : t("Alert me when this friend is free");
  return (
    <button
      className={`p-1 transition-opacity ${on ? "text-gold-2 hover:text-gold-1" : "text-grey-2 opacity-0 hover:text-gold-1 group-hover:opacity-100"}`}
      onClick={() => {
        toggle(f.puuid);
        if (!on) notify.info(t("You'll be told when {name} is free", { name: f.gameName }));
      }}
      aria-label={label}
      title={label}
    >
      {on ? <BellRing size={15} /> : <Bell size={15} />}
    </button>
  );
}

function FriendContextMenu({
  friend,
  x,
  y,
  canInvite,
  groups,
  onOpenProfile,
  onInvite,
  onNote,
  onMove,
  onRemove,
  onClose,
}: {
  friend: Friend;
  x: number;
  y: number;
  canInvite: boolean;
  groups: FriendGroup[];
  onOpenProfile: (f: Friend) => void;
  onInvite: (f: Friend) => void;
  onNote: (f: Friend) => void;
  onMove: (f: Friend, groupId: number) => void;
  onRemove: (f: Friend) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const alertOn = useFriendAlerts((s) => s.watched.includes(friend.puuid));
  const toggleAlert = useFriendAlerts((s) => s.toggle);
  const reduceMotion = useReduceMotion();
  const itemClass = "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 transition-colors hover:bg-gold-6/40 hover:text-gold-1";
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });
  useEscape(onClose);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const EDGE = 8;
    const left = Math.max(EDGE, Math.min(x, window.innerWidth - el.offsetWidth - EDGE));
    const top = Math.max(EDGE, Math.min(y, window.innerHeight - el.offsetHeight - EDGE));
    setPos({ left, top });
  }, [x, y]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  const showInvite = canInvite && isOnline(friend) && friend.productName === "League of Legends" && !isPlaying(friend);

  return createPortal(
    <motion.div
      ref={ref}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.97, y: -3 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.14, ease: EASE }}
      className="fixed z-[120] min-w-[200px] origin-top-left border border-gold-4 bg-[#010a13] py-1 shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="truncate border-b border-hex-line px-3 py-1.5 text-[11px] font-semibold text-gold-2">{riotId(friend)}</div>
      <button
        type="button"
        role="menuitem"
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 transition-colors hover:bg-gold-6/40 hover:text-gold-1"
        onClick={() => {
          onClose();
          onOpenProfile(friend);
        }}
      >
        <UserSearch size={14} className="shrink-0 text-gold-3" />
        <span>{t("Open profile")}</span>
      </button>
      {showInvite && (
        <button
          type="button"
          role="menuitem"
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 transition-colors hover:bg-gold-6/40 hover:text-gold-1"
          onClick={() => {
            onClose();
            onInvite(friend);
          }}
        >
          <UserPlus size={14} className="shrink-0 text-teal-soft" />
          <span>{t("Invite")}</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-grey-1 transition-colors hover:bg-gold-6/40 hover:text-gold-1"
        onClick={() => {
          onClose();
          onNote(friend);
        }}
      >
        <StickyNote size={14} className="shrink-0 text-grey-2" />
        <span>{friend.note ? t("Edit note") : t("Add note")}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className={itemClass}
        onClick={() => {
          onClose();
          toggleAlert(friend.puuid);
          if (!alertOn) notify.info(t("You'll be told when {name} is free", { name: friend.gameName }));
        }}
      >
        {alertOn ? <BellRing size={14} className="shrink-0 text-gold-2" /> : <Bell size={14} className="shrink-0 text-grey-2" />}
        <span>{alertOn ? t("Stop alerts for this friend") : t("Alert me when this friend is free")}</span>
      </button>
      {groups.length > 1 && (
        <>
          <div className="my-1 border-t border-hex-line" />
          <div className="px-3 pb-0.5 pt-1 text-[10px] uppercase tracking-client text-grey-faint">{t("Move to folder")}</div>
          {groups.map((g) => {
            const current = g.id === friend.groupId;
            return (
              <button
                key={g.id}
                type="button"
                role="menuitemradio"
                aria-checked={current}
                disabled={current}
                className={`${itemClass} py-1.5 disabled:cursor-default disabled:text-gold-2 disabled:hover:bg-transparent`}
                onClick={() => {
                  onClose();
                  onMove(friend, g.id);
                }}
              >
                <span className="flex w-3.5 shrink-0 justify-center">{current ? <Check size={13} /> : null}</span>
                <span className="truncate">{groupLabel(g.name)}</span>
              </button>
            );
          })}
        </>
      )}
      <div className="my-1 border-t border-hex-line" />
      <button
        type="button"
        role="menuitem"
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12px] text-loss transition-colors hover:bg-loss/15"
        onClick={() => {
          onClose();
          onRemove(friend);
        }}
      >
        <UserMinus size={14} className="shrink-0" />
        <span>{t("Remove friend")}</span>
      </button>
    </motion.div>,
    document.body,
  );
}

function FriendRow({
  f,
  canInvite,
  groups,
  onOpenProfile,
  onInvite,
  onRemove,
  onMove,
  onNote,
  onContextMenu,
}: {
  f: Friend;
  canInvite: boolean;
  groups: FriendGroup[];
  onOpenProfile: (f: Friend) => void;
  onInvite: (f: Friend) => void;
  onRemove: (f: Friend) => void;
  onMove: (f: Friend, groupId: number) => void;
  onNote: (f: Friend) => void;
  onContextMenu: (e: ReactMouseEvent, f: Friend) => void;
}) {
  const champs = useChampions();
  const champId = Number(f.lol?.championId || 0);
  const tier = f.lol?.rankedLeagueTier ?? "";
  return (
    <div
      className="group flex items-center gap-3 border-b border-hex-line px-4 py-2 transition-colors hover:bg-hex-raised/50"
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu(e, f);
      }}
    >
      <div className="relative">
        <SummonerIcon id={f.icon > 0 ? f.icon : undefined} size={34} />
        <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-hex-panel ${AVAIL_DOT[f.availability] ?? "bg-grey-2"}`} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-gold-1">
          {f.gameName}
          <span className="text-grey-faint">#{f.gameTag}</span>
        </div>
        <div className={`truncate text-[11px] ${isPlaying(f) ? "text-teal-soft" : "text-grey-faint"}`}>
          {statusText(f)}
          {f.statusMessage && <span className="italic text-grey-faint"> · {f.statusMessage}</span>}
        </div>
        {f.note && (
          <div className="flex items-center gap-1 truncate text-[11px] text-gold-3" title={f.note}>
            <StickyNote size={10} className="shrink-0" /> {f.note}
          </div>
        )}
      </div>
      {champId > 0 && isPlaying(f) && (
        <div title={champs?.get(champId)?.name}>
          <ChampionIcon id={champId} size={26} />
        </div>
      )}
      {isRanked(tier) && (
        <span className="lol-chip hidden border-gold-5 text-gold-3 xl:inline-flex">{formatRank(tier, f.lol?.rankedLeagueDivision ?? "NA")}</span>
      )}
      <AlertBell f={f} />
      {canInvite && isOnline(f) && f.productName === "League of Legends" && !isPlaying(f) && (
        <button className="lol-btn-ghost lol-btn-sm opacity-0 group-hover:opacity-100" onClick={() => onInvite(f)}>
          {t("Invite")}
        </button>
      )}
      <button
        className="p-1 text-grey-2 opacity-0 transition-opacity hover:text-gold-1 group-hover:opacity-100"
        onClick={() => onOpenProfile(f)}
        aria-label={t("Open profile")}
        title={t("Open profile")}
      >
        <UserSearch size={15} />
      </button>
      <button
        className="p-1 text-grey-2 opacity-0 transition-opacity hover:text-gold-1 group-hover:opacity-100"
        onClick={() => onNote(f)}
        aria-label={f.note ? t("Edit note") : t("Add note")}
        title={f.note ? t("Edit note") : t("Add note")}
      >
        <StickyNote size={15} />
      </button>
      {groups.length > 1 && (
        <div title={t("Move to folder")} className="shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 has-[[aria-expanded=true]]:opacity-100">
          <Select
            size="xs"
            className="w-32"
            aria-label={t("Move to folder")}
            value={String(f.groupId)}
            onChange={(v) => onMove(f, Number(v))}
            options={groups.map((g) => ({ value: String(g.id), label: groupLabel(g.name) }))}
          />
        </div>
      )}
      <button
        className="p-1 text-grey-2 opacity-0 transition-opacity hover:text-loss group-hover:opacity-100"
        onClick={() => onRemove(f)}
        aria-label={t("Remove friend")}
        title={t("Remove friend")}
      >
        <UserMinus size={15} />
      </button>
    </div>
  );
}

/** Removes every friend one by one, with a typed confirmation and progress. */
function RemoveAllDialog({ friends, open, onClose }: { friends: Friend[]; open: boolean; onClose: () => void }) {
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
      confirmDisabled={typed.trim() !== String(total)}
      onCancel={() => {
        if (running) return;
        setTyped("");
        onClose();
      }}
      onConfirm={() => void run()}
    >
      <p>{t("This removes all {n} friends from your friend list. To add someone back you'll need to send a new friend request.", { n: total })}</p>
      <p className="mt-3 text-gold-1">{t("Type {n} to confirm.", { n: total })}</p>
      <input
        className="lol-input mt-2 text-center"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        disabled={running}
        autoFocus
      />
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

/** Game invites from others: leave them to you, or accept/decline them automatically (see useAutomationEngine). */
function InvitesPanel() {
  const action = useAutomation((s) => s.inviteAction);
  const set = useAutomation((s) => s.set);
  const options: { id: typeof action; label: string }[] = [
    { id: "off", label: t("Ask me") },
    { id: "accept", label: t("Accept") },
    { id: "decline", label: t("Decline") },
  ];
  return (
    <Panel title={t("Incoming game invites")} bodyClassName="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-3 gap-2">
        {options.map((o) => (
          <button key={o.id} className="lol-card px-2 py-2 text-center text-[12px]" data-selected={action === o.id} onClick={() => set({ inviteAction: o.id })}>
            {o.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-grey-faint">
        {action === "accept"
          ? t("Invites are accepted as soon as they arrive, except while you're in queue, champion select or a game.")
          : action === "decline"
            ? t("Invites are declined as soon as they arrive.")
            : t("Invites show up in the client as usual.")}
      </p>
    </Panel>
  );
}

const COLLAPSED_FOLDERS_KEY = "st:friends:collapsedFolders";

function readCollapsedFolders(): Set<string> {
  try {
    const raw = window.localStorage.getItem(COLLAPSED_FOLDERS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x): x is string => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function writeCollapsedFolders(keys: Set<string>): void {
  try {
    window.localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify([...keys]));
  } catch {
    /* ignore storage quota errors */
  }
}

export function FriendsTab() {
  const friendsQ = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const { data: friends, error, loading } = friendsQ;
  const groupsQ = useLcuQuery<FriendGroup[]>("/lol-chat/v1/friend-groups", { refetchOn: ["/lol-chat/v1/friends", "/lol-chat/v1/friend-groups"] });
  const groups = groupsQ.data;
  const { data: counts } = useLcuQuery<FriendCounts>("/lol-chat/v1/friend-counts", { refetchOn: ["/lol-chat/v1/friend-counts"] });
  const requestsQ = useLcuQuery<FriendRequest[]>("/lol-chat/v2/friend-requests", { refetchOn: ["/lol-chat/v2/friend-requests"] });
  const requests = requestsQ.data;
  const lobbyQ = useLcuQuery<Lobby>("/lol-lobby/v2/lobby", { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const lobby = lobbyQ.error ? undefined : lobbyQ.data;

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => readCollapsedFolders());
  const [ctxMenu, setCtxMenu] = useState<{ friend: Friend; x: number; y: number } | null>(null);
  const [removing, setRemoving] = useState<Friend | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeAllOpen, setRemoveAllOpen] = useState(false);
  // Folder management: null = closed, "new" = create, a group = rename.
  const [folderDialog, setFolderDialog] = useState<"new" | FriendGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<FriendGroup | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const [noteFor, setNoteFor] = useState<Friend | null>(null);
  const [noteText, setNoteText] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [addRiotId, setAddRiotId] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);

  const reduceMotion = useReduceMotion();
  const openNote = (f: Friend) => {
    setNoteFor(f);
    setNoteText(f.note ?? "");
  };
  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);
  const openProfile = (f: Friend) =>
    useNav.getState().go("player-lookup", {
      lookupRiotId: riotId(f),
      lookupPuuid: f.puuid,
    });

  const grouped = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr");
    const list = (friends ?? []).filter((f) => {
      if (q && !`${riotId(f)} ${f.note}`.toLocaleLowerCase("tr").includes(q)) return false;
      if (filter === "online") return isOnline(f) || f.availability === "mobile";
      if (filter === "ingame") return isPlaying(f);
      if (filter === "offline") return f.availability === "offline";
      return true;
    });
    const rank = (f: Friend) => (isPlaying(f) ? 1 : isOnline(f) ? 0 : f.availability === "mobile" ? 2 : 3);
    list.sort((a, b) => rank(a) - rank(b) || a.gameName.localeCompare(b.gameName, "tr"));

    // LCU keeps a friend's groupId (e.g. 0 / **Default) even when mobile or offline.
    // Route mobile and offline friends into dedicated Mobile / Offline sections.
    const onlineFriends = list.filter((f) => isOnline(f));
    const mobileFriends = list.filter((f) => f.availability === "mobile");
    const offlineFriends = list.filter((f) => f.availability === "offline");

    const allGroups = groups ?? [];
    const mobileGroup = allGroups.find(isMobileGroup);
    const offlineGroup = allGroups.find(isOfflineGroup);
    const regularGroups = allGroups
      .filter((g) => !isMobileGroup(g) && !isOfflineGroup(g))
      .sort((a, b) => b.priority - a.priority);

    // `total` counts every member of a folder, including the ones listed under Mobile / Offline.
    type Section = { group: FriendGroup; friends: Friend[]; total: number; kind: "regular" | "mobile" | "offline" };
    const known = new Set(regularGroups.map((g) => g.id));
    const inGroup = (f: Friend, g: FriendGroup) => f.groupId === g.id || (isDefaultGroup(g) && !known.has(f.groupId));
    const sections: Section[] = regularGroups.map((g) => ({
      group: g,
      friends: onlineFriends.filter((f) => inGroup(f, g)),
      total: (friends ?? []).filter((f) => inGroup(f, g)).length,
      kind: "regular",
    }));
    if (!sections.some((s) => isDefaultGroup(s.group))) {
      const rest = onlineFriends.filter((f) => !known.has(f.groupId));
      if (rest.length) {
        const g = { id: -1, name: "**Default", priority: -1, collapsed: false };
        sections.push({ group: g, friends: rest, total: (friends ?? []).filter((f) => !known.has(f.groupId)).length, kind: "regular" });
      }
    }
    // Empty custom folders stay visible (so they can be renamed or deleted) unless searching or filtering to offline only.
    const visible = sections.filter((s) => s.friends.length > 0 || (!q && filter !== "offline" && !isSpecialGroup(s.group)));
    if (mobileFriends.length > 0) {
      visible.push({
        group: mobileGroup ?? { id: -2, name: "**Mobile", priority: -100, collapsed: false },
        friends: mobileFriends,
        total: mobileFriends.length,
        kind: "mobile",
      });
    }
    if (offlineFriends.length > 0) {
      visible.push({
        group: offlineGroup ?? { id: -3, name: "**Offline", priority: -200, collapsed: false },
        friends: offlineFriends,
        total: offlineFriends.length,
        kind: "offline",
      });
    }
    return visible;
  }, [friends, groups, query, filter]);
  const sortedGroups = useMemo(
    () => [...(groups ?? [])].filter((g) => !isMobileGroup(g) && !isOfflineGroup(g)).sort((a, b) => b.priority - a.priority),
    [groups],
  );

  async function folderAction(fn: () => Promise<unknown>, ok: string, fail: string) {
    setFolderBusy(true);
    try {
      await fn();
      notify.success(ok);
      await Promise.all([groupsQ.refetch(), friendsQ.refetch()]);
      return true;
    } catch (e) {
      notify.error(fail, errorMessage(e));
      return false;
    } finally {
      setFolderBusy(false);
    }
  }

  async function saveFolder(name: string) {
    const d = folderDialog;
    if (!d) return;
    const ok =
      d === "new"
        ? await folderAction(() => lcu.post("/lol-chat/v1/friend-groups", { name, collapsed: false }), t("Folder created"), t("Could not create the folder"))
        : await folderAction(() => lcu.put(`/lol-chat/v1/friend-groups/${d.id}`, { ...d, name }), t("Folder renamed"), t("Could not rename the folder"));
    if (ok) setFolderDialog(null);
  }

  async function move(f: Friend, groupId: number) {
    try {
      await moveFriend(f, groupId);
      const g = groups?.find((x) => x.id === groupId);
      notify.success(t("Moved to {folder}", { folder: g ? groupLabel(g.name) : "" }), riotId(f));
      await friendsQ.refetch();
    } catch (e) {
      notify.error(t("Could not move the friend"), errorMessage(e));
    }
  }

  async function invite(f: Friend) {
    try {
      await lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId }]);
      notify.success(t("Invite sent"), riotId(f));
    } catch (e) {
      notify.error(t("Invite failed"), errorMessage(e));
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await removeFriend(removing);
      notify.success(t("Friend removed"), riotId(removing));
      await friendsQ.refetch();
    } catch (e) {
      notify.error(t("Could not remove friend"), errorMessage(e));
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
    }
  }

  // Accepting is what the client does: PUT the request back with direction
  // "both" (PutLolChatV2FriendRequestsByPuuid, LolChatFriendRequestResource;
  // checked against the client's /help on 2026-12-03).
  const [accepting, setAccepting] = useState<string | null>(null);
  const incoming = (requests ?? []).filter((r) => r.direction === "in");

  async function acceptRequest(r: FriendRequest) {
    setAccepting(r.puuid);
    try {
      await lcu.put(`/lol-chat/v2/friend-requests/${encodeURIComponent(r.puuid)}`, { ...r, direction: "both" });
      notify.success(t("Friend request accepted"), r.gameName || r.name);
      await Promise.all([requestsQ.refetch(), friendsQ.refetch()]);
    } catch (e) {
      notify.error(t("Could not accept the request"), errorMessage(e));
    } finally {
      setAccepting(null);
    }
  }

  async function acceptAll() {
    setAccepting("*");
    let done = 0;
    for (const r of incoming) {
      try {
        await lcu.put(`/lol-chat/v2/friend-requests/${encodeURIComponent(r.puuid)}`, { ...r, direction: "both" });
        done++;
      } catch (e) {
        notify.error(t("Could not accept the request"), `${r.gameName || r.name}: ${errorMessage(e)}`);
      }
    }
    if (done) notify.success(t("Accepted {n} friend requests", { n: done }));
    await Promise.all([requestsQ.refetch(), friendsQ.refetch()]);
    setAccepting(null);
  }

  async function cancelRequest(r: FriendRequest) {
    try {
      await lcu.del(`/lol-chat/v2/friend-requests/${encodeURIComponent(r.puuid)}`);
      notify.success(r.direction === "in" ? t("Request declined") : t("Request cancelled"), r.gameName || r.name);
      await requestsQ.refetch();
    } catch (e) {
      notify.error(t("Could not update the request"), errorMessage(e));
    }
  }

  async function sendFriendRequest(e?: FormEvent) {
    e?.preventDefault();
    const raw = addRiotId.trim();
    const hashIdx = raw.lastIndexOf("#");
    const gameName = hashIdx > 0 ? raw.slice(0, hashIdx).trim() : "";
    const tagLine = hashIdx > 0 ? raw.slice(hashIdx + 1).trim() : "";
    if (!gameName || !tagLine) {
      notify.error(t("Invalid Riot ID"), t("Enter a Riot ID as Name#TAG."));
      return;
    }
    setSendingRequest(true);
    try {
      try {
        await lcu.post("/lol-chat/v2/friend-requests", { gameName, tagLine });
      } catch (err) {
        if (err instanceof LcuError && (err.status === 404 || err.status === 405)) {
          await lcu.post("/lol-chat/v1/friend-requests", { name: `${gameName}#${tagLine}`, gameName, tagLine });
        } else {
          throw err;
        }
      }
      setAddRiotId("");
      notify.success(t("Friend request sent"), `${gameName}#${tagLine}`);
      await Promise.all([requestsQ.refetch(), friendsQ.refetch()]);
    } catch (err) {
      notify.error(t("Could not send friend request"), errorMessage(err));
    } finally {
      setSendingRequest(false);
    }
  }

  if (error) return <InlineError message={error} />;

  const toggle = (key: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      writeCollapsedFolders(n);
      return n;
    });

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
      <Panel bodyClassName="p-0">
        <div className="flex items-center gap-3 border-b border-hex-line p-3">
          <div className="relative flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input className="lol-input pl-9" placeholder={t("Search Riot ID or note")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div className="flex">
            {(["all", "online", "ingame", "offline"] as Filter[]).map((id) => (
              <button
                key={id}
                onClick={() => setFilter(id)}
                className={`relative -ml-px h-9 border border-grey-3 bg-hex-black px-3 font-display text-[11px] font-semibold uppercase tracking-client transition-colors first:ml-0 ${
                  filter === id ? "text-gold-1" : "text-grey-1 hover:text-gold-1"
                }`}
              >
                {filter === id && (
                  <motion.span
                    layoutId="friends-filter-active"
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.28, ease: EASE }}
                    className="absolute -inset-px z-0 border border-gold-3 bg-gold-6"
                  />
                )}
                <span className="relative z-10">{id === "ingame" ? t("In game") : id === "online" ? t("Online") : id === "all" ? t("All") : t("Offline")}</span>
              </button>
            ))}
          </div>
        </div>
        {loading && !friends && (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        )}
        <AnimatePresence initial={false}>
        {grouped.map(({ group, friends: list, total, kind }) => {
          const folderKey = `${kind}:${group.id}`;
          const isCollapsed = collapsed.has(folderKey);
          const canManage = kind === "regular" && !isSpecialGroup(group);
          return (
            <motion.div
              key={folderKey}
              layout={reduceMotion ? false : "position"}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.25, ease: EASE }}
              className="overflow-hidden"
            >
              <button onClick={() => toggle(folderKey)} className="flex w-full items-center gap-2 border-b border-hex-line bg-hex-bg/60 px-4 py-2 text-left transition-colors hover:bg-hex-raised/40">
                <ChevronDown size={13} className={`text-gold-3 transition-transform duration-300 ${isCollapsed ? "-rotate-90" : ""}`} />
                <span className="lol-eyebrow">{groupLabel(group.name)}</span>
                <span className="text-[11px] text-grey-faint" title={kind === "regular" ? t("Online / all members") : undefined}>
                  {kind === "regular" ? `(${list.length}/${total})` : `(${list.length})`}
                </span>
                {canManage && (
                  <span className="ml-auto flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <span role="button" tabIndex={0} className="p-1 text-grey-2 hover:text-gold-1" title={t("Rename folder")} onClick={() => setFolderDialog(group)}>
                      <Pencil size={12} />
                    </span>
                    <span role="button" tabIndex={0} className="p-1 text-grey-2 hover:text-loss" title={t("Delete folder")} onClick={() => setDeletingGroup(group)}>
                      <Trash2 size={12} />
                    </span>
                  </span>
                )}
              </button>
              <Collapse open={!isCollapsed}>
                <AnimatePresence initial={false}>
                  {list.map((f) => (
                    <motion.div
                      key={f.id}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE }}
                      className="overflow-hidden"
                    >
                      <FriendRow
                        f={f}
                        canInvite={!!lobby?.localMember.allowedInviteOthers}
                        groups={sortedGroups}
                        onOpenProfile={openProfile}
                        onInvite={(x) => void invite(x)}
                        onRemove={setRemoving}
                        onMove={(x, g) => void move(x, g)}
                        onNote={openNote}
                        onContextMenu={(e, x) => setCtxMenu({ friend: x, x: e.clientX, y: e.clientY })}
                      />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </Collapse>
            </motion.div>
          );
        })}
        </AnimatePresence>
        {friends && grouped.every((s) => s.friends.length === 0) && <div className="p-6 text-center text-[12px] text-grey-faint">{t("No friends match.")}</div>}
      </Panel>

      <div className="flex flex-col gap-5">
        <Panel title={t("Overview")} bodyClassName="grid grid-cols-2 gap-1 p-2">
          {(
            [
              [t("Friends"), counts?.numFriends, "all", false],
              [t("Online"), counts?.numFriendsOnline, "online", true],
              [t("In game"), counts?.numFriendsInGame, "ingame", false],
              [t("Champ select"), counts?.numFriendsInChampSelect, "ingame", false],
              [t("In queue"), counts?.numFriendsInQueue, "ingame", false],
              [t("Away"), counts?.numFriendsAway, "online", false],
            ] as [string, number | undefined, Filter, boolean][]
          ).map(([label, value, f, accent]) => (
            <button
              key={label}
              type="button"
              onClick={() => setFilter(f)}
              title={t("Show these friends in the list")}
              className={`border px-2 py-1.5 text-left transition-colors hover:border-gold-5 hover:bg-hex-raised/40 ${
                filter === f && f !== "all" ? "border-gold-5/70 bg-gold-6/20" : "border-transparent"
              }`}
            >
              <Stat label={label} value={value ?? "—"} accent={accent} />
            </button>
          ))}
        </Panel>
        <Panel
          title={t("Friend requests ({n})", { n: requests?.length ?? 0 })}
          bodyClassName="p-0"
          actions={
            incoming.length > 1 && (
              <button className="lol-btn-ghost lol-btn-sm" disabled={accepting !== null} onClick={() => void acceptAll()}>
                {accepting === "*" ? <Spinner size={12} /> : t("Accept all ({n})", { n: incoming.length })}
              </button>
            )
          }
        >
          <form onSubmit={(e) => void sendFriendRequest(e)} className="flex items-center gap-2 border-b border-hex-line bg-hex-black/35 p-3">
            <RiotIdInput
              value={addRiotId}
              onChange={setAddRiotId}
              onPick={(id) => setAddRiotId(id)}
              recent={[]}
              placeholder={t("Name#TAG")}
            />
            <button type="submit" className="lol-btn lol-btn-sm shrink-0" disabled={!addRiotId.trim() || sendingRequest} title={t("Add friend (Name#TAG)")}>
              {sendingRequest ? <Spinner size={12} /> : <><UserPlus size={12} /> {t("Add")}</>}
            </button>
          </form>
          <AnimatePresence initial={false} mode="popLayout">
            {!requests || requests.length === 0 ? (
              <motion.div
                key="none"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2 p-4 text-[12px] text-grey-faint"
              >
                <UserPlus size={14} /> {t("No pending requests.")}
              </motion.div>
            ) : (
              requests.map((r, i) => (
                <motion.div
                  key={r.puuid || i}
                  layout={reduceMotion ? false : "position"}
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE }}
                  className="flex items-center gap-2.5 border-b border-hex-line px-3 py-2 text-[13px] last:border-0"
                >
                  <SummonerIcon id={r.icon > 0 ? r.icon : undefined} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-gold-1">
                      {r.gameName || r.name || t("Unknown player")}
                      {r.tagLine && <span className="text-grey-faint">#{r.tagLine}</span>}
                    </div>
                    <div className={`text-[10.5px] uppercase tracking-wider ${r.direction === "in" ? "text-teal-soft" : "text-grey-faint"}`}>
                      {r.direction === "in" ? t("Received") : r.direction === "out" ? t("Sent") : r.direction}
                    </div>
                  </div>
                  {r.direction === "in" && (
                    <button
                      className="flex h-7 w-7 shrink-0 items-center justify-center border border-teal-3/60 text-teal-soft transition-colors hover:bg-teal-3/20 disabled:opacity-50"
                      disabled={accepting !== null}
                      onClick={() => void acceptRequest(r)}
                      title={t("Accept")}
                      aria-label={t("Accept")}
                    >
                      {accepting === r.puuid ? <Spinner size={12} /> : <Check size={14} />}
                    </button>
                  )}
                  <button
                    className="flex h-7 w-7 shrink-0 items-center justify-center border border-grey-3 text-grey-2 transition-colors hover:border-loss/70 hover:bg-loss/15 hover:text-loss disabled:opacity-50"
                    disabled={accepting !== null}
                    onClick={() => void cancelRequest(r)}
                    title={r.direction === "in" ? t("Decline") : t("Cancel request")}
                    aria-label={r.direction === "in" ? t("Decline") : t("Cancel request")}
                  >
                    <X size={14} />
                  </button>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </Panel>
        <InvitesPanel />
        <Panel title={t("Manage")} bodyClassName="flex flex-col gap-2 p-4">
          <button className="lol-btn-ghost w-full" onClick={() => setFolderDialog("new")}>
            <FolderPlus size={13} /> {t("New folder")}
          </button>
          <button className="lol-btn-danger w-full" disabled={!friends?.length} onClick={() => setRemoveAllOpen(true)}>
            <Trash2 size={13} /> {t("Remove all friends")}
          </button>
        </Panel>
        <Notice>
          {lobby ? t("Hover an online friend to invite them to your lobby.") : t("Join a lobby to invite friends from here.")}{" "}
          {t("Right-click a friend for every action: profile, note, folder, alerts and removal.")}
        </Notice>
      </div>

      <ConfirmDialog
        open={removing !== null}
        title={t("Remove friend?")}
        confirmLabel={t("Remove")}
        danger
        busy={removeBusy}
        onCancel={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
      >
        <span className="text-gold-1">{removing ? riotId(removing) : ""}</span>{" "}
        {t("will be removed from your friend list. To add them back you'll need to send a new friend request.")}
      </ConfirmDialog>
      <RemoveAllDialog friends={friends ?? []} open={removeAllOpen} onClose={() => setRemoveAllOpen(false)} />
      <ConfirmDialog
        open={noteFor !== null}
        title={noteFor ? t("Note for {name}", { name: riotId(noteFor) }) : ""}
        confirmLabel={t("Save")}
        busy={noteBusy}
        onCancel={() => setNoteFor(null)}
        onConfirm={() => {
          if (!noteFor) return;
          setNoteBusy(true);
          void setFriendNote(noteFor, noteText.trim())
            .then(async () => {
              notify.success(noteText.trim() ? t("Note saved") : t("Note removed"), riotId(noteFor));
              await friendsQ.refetch();
              setNoteFor(null);
            })
            .catch((e) => notify.error(t("Could not save the note"), errorMessage(e)))
            .finally(() => setNoteBusy(false));
        }}
      >
        <textarea
          className="lol-input h-24 resize-none py-2"
          maxLength={200}
          value={noteText}
          onChange={(e) => setNoteText(e.target.value)}
          placeholder={t("e.g. met in ranked, good support")}
          autoFocus
        />
        <div className="mt-1 text-right text-[11px] text-grey-2">{t("Notes are stored with your friend list, like in the client.")}</div>
      </ConfirmDialog>
      <FolderNameDialog
        open={folderDialog !== null}
        title={folderDialog === "new" ? t("New folder") : t("Rename folder")}
        initial={folderDialog && folderDialog !== "new" ? folderDialog.name : ""}
        busy={folderBusy}
        onCancel={() => setFolderDialog(null)}
        onSave={(name) => void saveFolder(name)}
      />
      <ConfirmDialog
        open={deletingGroup !== null}
        title={t("Delete folder?")}
        confirmLabel={t("Delete")}
        danger
        busy={folderBusy}
        onCancel={() => setDeletingGroup(null)}
        onConfirm={() =>
          deletingGroup &&
          void folderAction(() => lcu.del(`/lol-chat/v1/friend-groups/${deletingGroup.id}`), t("Folder deleted"), t("Could not delete the folder")).then(() => setDeletingGroup(null))
        }
      >
        <span className="text-gold-1">{deletingGroup?.name}</span> {t("will be deleted. Friends in it move back to General; nobody is removed.")}
      </ConfirmDialog>
      {ctxMenu && (
        <FriendContextMenu
          friend={ctxMenu.friend}
          x={ctxMenu.x}
          y={ctxMenu.y}
          canInvite={!!lobby?.localMember.allowedInviteOthers}
          groups={sortedGroups}
          onOpenProfile={openProfile}
          onInvite={(x) => void invite(x)}
          onNote={openNote}
          onMove={(x, g) => void move(x, g)}
          onRemove={setRemoving}
          onClose={closeCtxMenu}
        />
      )}
    </div>
  );
}
