// The client's social column (224px at 1280×720): "Social" with its buttons,
// friend folders with "(online/total)", and in each folder the friends who
// are online (open lobbies first), play, are on mobile or away, then offline ones dimmed. A click opens the chat with
// the friend, a right-click the client's friend menu (FriendMenu).
//
// A friend with unread messages gets the client's highlight and gold count.
// The bottom bar has the chat and missions buttons with their counts, the voice
// button and the game patch, written as the client writes it (16.24 → "26.24").
//
// Motion: folders open and close with Collapse, rows slide to their new place
// when a friend's status moves them, and status colours ease.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import { MessageSquare, Search, TriangleAlert, Users, X } from "lucide-react";
import { ConfirmDialog, GameImage } from "@/components/ui";
import { Collapse, DURATION, useTransition } from "@/components/motion";
import { folderName, RemoveAllFriendsDialog, statusText } from "./friends";
import { AddFriendDialog } from "./AddFriendDialog";
import { FriendRequestsDialog, FriendRequestsRow, useFriendRequests } from "./FriendRequests";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { challengeArtUrl, profileIconUrl } from "@/lib/assets";
import { errorMessage } from "@/lib/format";
import { isTauri, lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { newMissions, type Mission } from "@/lib/missions";
import type { Friend, FriendGroup, Lobby } from "@/lib/types";
import { useConnection } from "@/stores/connection";
import { useNav } from "@/stores/navigation";
import { useObjectives } from "@/stores/objectives";
import { openPanel, usePanel } from "@/stores/panel";
import { playSound } from "@/lib/sounds";
import { openChatWith, useChat } from "@/stores/chat";
import { useConversations, useUnreadCount } from "./ChatWindow";
import { wholePixel } from "@/lib/wholePixel";
import { rowTint } from "@/lib/rowColor";
import { useFriendColor } from "@/stores/friendColors";
import { FriendMenu, type MenuAt } from "./FriendMenu";
import { partyOf, useActivity } from "./PlayerHoverCard";
import { usePlayerHover } from "./PlayerHover";
import { t } from "@/i18n";
import { getVersion } from "@tauri-apps/api/app";
import { presenceOf, PRESENCE_ORDER } from "./presence";
import { DRAFT_FRIENDS_W, SOCIAL_W } from "./metrics";
import { PartyModeButton } from "./PartyMode";
import { PartyStatusCard } from "./PartyStatusCard";
import { QueueTimerCard } from "./QueueTimerCard";
import { ReceivedInvites } from "./ReceivedInvites";
import { PartyLockContext, partyLock, usePartyLock } from "./partyLock";
import { useGameflow } from "@/hooks/useGameflow";
import { FRIEND_DRAG_TYPE, type DraggedFriend } from "@/lib/friendDrag";
import { openSettings } from "@/stores/settingsDialog";
import { useUpdate } from "@/stores/update";
import { useVersionNotes } from "@/stores/versionNotes";
import { openPatchNotes } from "@/lib/links";
import { fold } from "@/lib/searchText";
import { VoiceButton } from "@/features/voice/VoicePanel";

/** The client's friends list settings (the Social column's list menu); the client groups the friends itself. */
export interface ChatSettings {
  sortBy?: "availability" | "alphabetical" | string;
  chatGBG?: boolean;
  chatGroupMobile?: boolean;
  chatGroupOffline?: boolean;
}
const useChatSettings = () => useLcuQuery<ChatSettings>("/lol-chat/v1/settings", { refetchOn: ["/lol-chat/v1/settings"] });

interface Folder {
  id: number;
  name: string;
  /** The client's folder; missing for friends whose folder isn't listed yet. */
  group?: FriendGroup;
  friends: Friend[];
  online: number;
  /** In place of "online/total". */
  count?: number;
}

/** The folder of offline friends in the list over champion select. */
const OFFLINE_FOLDER = -3;

function useFolders(filter: string, draft = false): { folders: Folder[] | undefined; refetch: () => void } {
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const groupsQ = useLcuQuery<FriendGroup[]>("/lol-chat/v1/friend-groups", { refetchOn: ["/lol-chat/v1/friend-groups", "/lol-chat/v1/friends"] });
  const groups = groupsQ.data;
  const alphabetical = useChatSettings().data?.sortBy === "alphabetical";
  const folders = useMemo(() => {
    if (!friends) return undefined;
    const q = fold(filter.trim());
    const shown = q ? friends.filter((f) => fold(`${f.gameName}#${f.gameTag}`).includes(q)) : friends;
    const openFirst = (f: Friend) => (partyOf(f.lol)?.open ? 0 : 1);
    const byName = (a: Friend, b: Friend) => a.gameName.localeCompare(b.gameName);
    const sorted = [...shown].sort(alphabetical ? byName : (a, b) => PRESENCE_ORDER[presenceOf(a)] - PRESENCE_ORDER[presenceOf(b)] || openFirst(a) - openFirst(b) || byName(a, b));
    const folderOf = (f: Friend) => f.displayGroupId ?? f.groupId;
    const folders: Folder[] = [...(groups ?? [])]
      .sort((a, b) => b.priority - a.priority)
      .map((g) => {
        const members = sorted.filter((f) => folderOf(f) === g.id);
        return { id: g.id, name: folderName(g), group: g, friends: members, online: members.filter((f) => presenceOf(f) !== "offline").length };
      });
    // Friends whose folder isn't listed yet still show up.
    const known = new Set(folders.map((f) => f.id));
    const loose = sorted.filter((f) => !known.has(folderOf(f)));
    if (loose.length) folders.push({ id: -2, name: t("General"), friends: loose, online: loose.filter((f) => presenceOf(f) !== "offline").length });
    if (draft) {
      // Over the draft only who you can write to matters: offline friends wait in a folder of their own.
      const off = (f: Friend) => presenceOf(f) === "offline";
      const live = folders.map((f) => ({ ...f, count: f.online, friends: f.friends.filter((x) => !off(x)) })).filter((f) => f.friends.length > 0);
      const offline = sorted.filter(off);
      return offline.length ? [...live, { id: OFFLINE_FOLDER, name: t("Offline"), friends: offline, online: 0, count: offline.length }] : live;
    }
    return folders.filter((f) => f.friends.length > 0 || !q);
  }, [friends, groups, filter, alphabetical, draft]);
  return { folders, refetch: groupsQ.refetch };
}

/** Unread messages per friend (a one-to-one conversation has the friend's id). */
function useUnreadByFriend(): Map<string, number> {
  const convs = useConversations();
  const open = useChat((s) => s.open);
  const active = useChat((s) => s.active);
  return useMemo(() => {
    const m = new Map<string, number>();
    for (const c of convs) if (c.unreadMessageCount && !(open && c.id === active)) m.set(c.id, c.unreadMessageCount);
    return m;
  }, [convs, open, active]);
}

/** The client's social art (rcp-fe-lol-social). */
const SOCIAL_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";

/** The marks in place of the dot: in a lobby, and on Riot Mobile. */
const PARTY_MARK = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-postgame/global/default/party-status-icon.svg) center / contain no-repeat";
const MOBILE_MARK = challengeArtUrl("mobile.svg");

/** One of the client's 18px mask icons, drawn in the text colour. */
function SocialMask({ name }: { name: "add_person_mask" | "add_folder_mask" | "sort_mask" | "search_mask" }) {
  const mask = `url(${SOCIAL_ART}/${name}.png) center / 18px no-repeat`;
  return <span aria-hidden className="block h-full w-full bg-current" style={{ mask, WebkitMask: mask }} />;
}

/** The client's small count badge: dark text on gold. */
function Count({ n, className = "" }: { n: number; className?: string }) {
  const pop = useTransition(DURATION.micro);
  return (
    <AnimatePresence>
      {n > 0 && (
        <motion.span
          key="count"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={pop}
          className={`flex h-[16px] min-w-[20px] items-center justify-center rounded-[2px] bg-[rgb(var(--badge))] px-[4px] text-[11px] font-bold leading-none text-[#1e2328] ${className}`}
        >
          {n > 99 ? "99+" : n}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

/** Where a friend's card opens: left of the social column, its pointer at the row's middle. */
function FriendRow({ f, unread, onMenu }: { f: Friend; unread: number; onMenu: (at: MenuAt) => void }) {
  const presence = presenceOf(f);
  const offline = presence === "offline";
  const move = useTransition(0.3);
  const color = useFriendColor(f.puuid);
  const party = partyOf(f.lol);
  const activity = useActivity(f);
  // The client's join button on an open lobby (online or away friends only), shown on hover.
  const lock = usePartyLock();
  const joinable = !!party?.open && !!party.partyId && !lock.join && party.partyId !== lock.partyId && (presence === "online" || presence === "away");
  const [joining, setJoining] = useState(false);
  async function join(e: React.MouseEvent) {
    e.stopPropagation();
    if (!party?.partyId || joining) return;
    leave();
    setJoining(true);
    try {
      await lcu.post(`/lol-lobby/v2/party/${encodeURIComponent(party.partyId.replace(/[^a-z0-9-]/gi, ""))}/join`);
      useNav.getState().go("lobby");
    } catch (err) {
      notify.error(t("Could not join the lobby"), errorMessage(err));
    } finally {
      setJoining(false);
    }
  }
  // The friend's card (PlayerHover): left of the column, its pointer on this row's middle,
  // centred on the row and kept inside the window, as in the client.
  const row = useRef<HTMLButtonElement>(null);
  const hover = usePlayerHover(f.id, f, (h) => {
    const r = row.current?.getBoundingClientRect();
    const aside = row.current?.closest("aside")?.getBoundingClientRect();
    const mid = r ? r.top + r.height / 2 : 0;
    const top = Math.round(Math.max(8, Math.min(mid - h / 2, window.innerHeight - h - 8)));
    return { right: Math.round(window.innerWidth - (aside?.left ?? r?.left ?? 0) + 5), top, notch: mid - top };
  });
  const leave = hover.close;
  // The row can be dragged onto the lobby to invite the friend (framer owns onDragStart, so it's
  // bound natively).
  useEffect(() => {
    const el = row.current;
    if (!el || offline || !f.summonerId) return;
    el.draggable = true;
    const start = (e: DragEvent) => {
      leave();
      if (!e.dataTransfer) return;
      e.dataTransfer.effectAllowed = "copy";
      e.dataTransfer.setData(FRIEND_DRAG_TYPE, JSON.stringify({ summonerId: f.summonerId, name: f.gameName } satisfies DraggedFriend));
    };
    el.addEventListener("dragstart", start);
    return () => {
      el.draggable = false;
      el.removeEventListener("dragstart", start);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline, f.summonerId, f.gameName]);
  return (
    <motion.button
      ref={row}
      layout="position"
      transition={move}
      type="button"
      onClick={() => (leave(), void openChatWith(f.id))}
      onContextMenu={(e) => {
        e.preventDefault();
        leave();
        playSound("social");
        onMenu({ friend: f, x: e.clientX, y: e.clientY });
      }}
      data-friend-row
      onMouseEnter={hover.onMouseEnter}
      onMouseLeave={hover.onMouseLeave}
      className={`group relative isolate flex h-[48px] w-full items-center gap-[7px] pl-[7px] pr-[8px] text-left transition-colors duration-300 ${
        unread ? "bg-[#2c3a44] hover:bg-[#33434e]" : hover.active ? "bg-[#1e2328]" : "hover:bg-[#1e2328]/70"
      }`}
    >
      {/* The colour chosen for this friend (FriendColorPicker), over the row's own background and under the rest. */}
      <span aria-hidden className="absolute inset-0 -z-10 transition-colors duration-300" style={{ backgroundColor: color ? rowTint(color, offline) : "transparent" }} />
      {/* An open lobby the friend can be joined in: the client's green edge. */}
      <span className={`absolute inset-y-[5%] left-0 w-[4px] bg-[#1e825a] transition-opacity duration-300 ${party?.open ? "opacity-100" : "opacity-0"}`} />
      <div className="relative shrink-0">
        {/* Offline friends keep their icon's colours, dimmed, as in the client. */}
        {/* Offline: the client dims icon and ring alike and keeps their colours. */}
        <span className={`relative block h-[32px] w-[32px] transition-opacity duration-300 ${offline ? "opacity-60" : ""}`}>
          <GameImage src={profileIconUrl(f.icon)} alt="" className="absolute inset-[2px] h-[28px] w-[28px] rounded-full bg-hex-black" />
          {/* The client's ring (playerobject_s_sprite: 32px frames, the second one on hover). */}
          <span
            aria-hidden
            className="absolute inset-0 bg-[length:32px_auto] bg-no-repeat [background-position:0_0] group-hover:[background-position:0_-32px]"
            style={{ backgroundImage: `url(${SOCIAL_ART}/playerobject_s_sprite.png)` }}
          />
        </span>
        {/* The client's dot sits on the ring's lower right (availability hitbox: bottom 3px, right -3px, padding 2px). */}
        <span className={`presence-${presence} absolute bottom-[5px] -right-[1px] transition-colors duration-300`}>
          {party ? (
            // In a lobby: the client's party mark in place of the dot.
            <span className="flex h-[15px] w-[15px] items-center justify-center rounded-full bg-hex-black text-current shadow-[0_0_0_1px_rgb(var(--hex-black))]">
              {party.open ? <img src={`${SOCIAL_ART}/status_open_party.png`} alt="" className="h-[15px] w-[15px]" /> : <span className="block h-[10px] w-[12px] bg-current" style={{ mask: PARTY_MARK, WebkitMask: PARTY_MARK }} />}
            </span>
          ) : presence === "mobile" ? (
            <img src={MOBILE_MARK} alt="" className="block h-[12px] w-[12px]" />
          ) : (
            <span className="block rounded-full shadow-[0_0_0_2px_rgb(var(--hex-black))]">
              <span className="presence-dot !block" />
            </span>
          )}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        {/* The client's colours: online names light, the status in the presence colour (away lines grey), offline ones in #5b5a56. */}
        <div className={`truncate text-[14px] leading-[18px] tracking-[0.025em] transition-colors duration-300 ${
            offline ? (color ? "text-[#8a877e]" : "text-[#5b5a56]") : color ? "text-gold-1" : "text-[#a09b8c] group-hover:text-gold-1"
          }`}
        >
          {f.gameName}
        </div>
        <div
          className={`truncate text-[12px] leading-[15px] tracking-[0.025em] transition-colors duration-300 ${
            party?.open && presence !== "away" ? "text-[#00a741]" : `presence-${presence} ${presence === "mobile" || offline ? "group-hover:text-[#a09b8c]" : ""}`
          }`}
        >
          {party ? activity.text : statusText(f)}
        </div>
      </div>
      <Count n={unread} className="shrink-0" />
      {/* No lobby can be joined from the draft: there the row says what a click does. */}
      {lock.join && !unread && !offline && <MessageSquare size={15} aria-hidden className="mr-[4px] shrink-0 text-gold-2 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />}
      {joinable && (
        <span
          role="button"
          tabIndex={0}
          title={t("Join lobby")}
          aria-label={t("Join lobby")}
          onClick={(e) => void join(e)}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), void join(e as unknown as React.MouseEvent))}
          className={`h-[30px] w-[30px] shrink-0 bg-contain bg-center bg-no-repeat transition-opacity duration-150 ${
            joining
              ? "animate-spin bg-[url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/spinner.png)] opacity-100"
              : "bg-[url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/icon_open_party_join.png)] opacity-0 hover:bg-[url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/icon_open_party_join_hover.png)] active:bg-[url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default/icon_open_party_join_click.png)] group-hover:opacity-100 focus-visible:opacity-100"
          }`}
        />
      )}
    </motion.button>
  );
}

function FolderView({
  folder,
  open,
  onToggle,
  onMenu,
  onFolderMenu,
  unread,
}: {
  folder: Folder;
  open: boolean;
  onToggle: () => void;
  onMenu: (at: MenuAt) => void;
  onFolderMenu: (g: FriendGroup, x: number, y: number) => void;
  unread: Map<string, number>;
}) {
  const custom = !!folder.group && folder.group.id > 0 && !folder.group.isMetaGroup && !folder.group.name.startsWith("**");
  return (
    <div>
      {/* The client's folder strip: a filled triangle that turns when the folder closes. */}
      <button
        type="button"
        onClick={onToggle}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!custom) return;
          playSound("social");
          onFolderMenu(folder.group!, e.clientX, e.clientY);
        }}
        className="mb-[5px] flex h-[26px] w-full items-center gap-[7px] pl-[10px] font-display text-[12px] font-bold uppercase tracking-[0.06em] text-[#a09b8c] transition-colors duration-150 hover:text-gold-1"
      >
        <svg viewBox="0 0 10 10" className={`h-[9px] w-[9px] shrink-0 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} aria-hidden>
          <path d="M1 2.5h8L5 8z" fill="currentColor" />
        </svg>
        <span className="truncate">
          {folder.name} ({folder.count ?? `${folder.online}/${folder.friends.length}`})
        </span>
      </button>
      <Collapse open={open}>
        {folder.friends.map((f) => (
          <FriendRow key={f.id} f={f} unread={unread.get(f.id) ?? 0} onMenu={onMenu} />
        ))}
      </Collapse>
    </div>
  );
}

/** The game patch as the client writes it: "16.24.8469498+branch…" → "26.24". */
function patchLabel(v: string | undefined): string | null {
  const m = v?.match(/^(\d+)\.(\d+)/);
  return m ? `${Number(m[1]) + 10}.${m[2]}` : null;
}

export function BarButton({
  label,
  active,
  disabled,
  disabledTitle,
  onClick,
  count,
  sprite,
  sound,
  tall,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  /** Why it is off, when that isn't the closed client. */
  disabledTitle?: string;
  onClick: () => void;
  count: number;
  /** The client's own button art: 38 x 32 frames (normal, hover, pressed, then the same toggled).
   *  A name among the social column's pictures, or a whole URL. */
  sprite?: string;
  /** Its press sound, when not the social column's (lib/interfaceSounds). */
  sound?: string;
  /** 44 x 37, as high as champion select's bottom bar. */
  tall?: boolean;
  children?: ReactNode;
}) {
  const frame = tall ? 37 : 32;
  const base = active ? frame * 3 : 0;
  return (
    <button
      type="button"
      data-sound={sound}
      onClick={onClick}
      disabled={disabled}
      title={disabled ? (disabledTitle ?? t("{page} · Needs the client", { page: label })) : label}
      aria-label={label}
      className={`group/bar relative flex ${tall ? "h-[37px] w-[44px]" : "h-[32px] w-[38px]"} items-center justify-center transition-[color,border-color,opacity] duration-150 disabled:opacity-50 ${
        sprite
          ? ""
          : `border bg-[#1e2328] enabled:hover:border-gold-2 enabled:hover:text-gold-1 ${active ? "border-gold-2 text-gold-1" : "border-gold-4 text-gold-soft"}`
      }`}
    >
      {/* The picture alone, under the count: the theme colours it (lib/themeArt.ts). */}
      {sprite && (
        <span
          aria-hidden
          style={
            {
              backgroundImage: `url(${sprite.startsWith("https:") ? sprite : `${SOCIAL_ART}/${sprite}.png`})`,
              "--y": `${-base}px`,
              "--y-hover": `${-base - frame}px`,
              "--y-down": `${-base - frame * 2}px`,
            } as CSSProperties
          }
          className={`absolute inset-0 ${tall ? "bg-[length:44px_222px]" : "bg-[length:38px_auto]"} bg-no-repeat [background-position:0_var(--y)] group-enabled/bar:group-hover/bar:[background-position:0_var(--y-hover)] group-enabled/bar:group-active/bar:[background-position:0_var(--y-down)]`}
        />
      )}
      {children}
      <Count n={count} className="absolute -top-[13px] left-1/2 -translate-x-1/2" />
    </button>
  );
}

/** Discord's mark, drawn in the button's colour. */
function DiscordMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-[15px] w-[15px]" aria-hidden fill="currentColor">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.5 19.5 0 0 0-4.9 1.5C.6 9.1-.3 13.7.1 18.2a19.8 19.8 0 0 0 6 3l1.3-2.1a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 12.2 0l.5.4c-.6.4-1.3.7-2 1l1.3 2.1a19.7 19.7 0 0 0 6-3c.5-5.2-.8-9.8-3.6-13.8ZM8 15.4c-1.2 0-2.2-1.1-2.2-2.4S6.8 10.6 8 10.6s2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Zm8 0c-1.2 0-2.2-1.1-2.2-2.4s1-2.4 2.2-2.4 2.2 1.1 2.2 2.4-1 2.4-2.2 2.4Z" />
    </svg>
  );
}

/** The bar at the bottom of the social column: chat and missions with their counts, voice, then the patch. */
function BottomBar() {
  const [version, setVersion] = useState("dev");
  useEffect(() => {
    if (isTauri()) void getVersion().then(setVersion);
  }, []);
  const update = useUpdate((s) => (s.status === "available" ? (s.update?.version ?? null) : null));
  const page = useNav((s) => s.page);
  const panelSection = usePanel((s) => s.section);
  const connected = useConnection((s) => s.status.state === "connected");
  const unread = useUnreadCount();
  const chatOpen = useChat((s) => s.open);
  const { data: patch } = useLcuQuery<string>("/lol-patch/v1/game-version", { retry: false });
  // The new ones the Objectives window shows; it marks them as seen when it closes.
  const objectivesOpen = useObjectives((s) => s.open);
  const { data: missions } = useLcuQuery<Mission[]>("/lol-missions/v1/missions", { refetchOn: ["/lol-missions/v1/missions"], retry: false });
  const fresh = newMissions(missions, Date.now()).length;
  // The chat window opens even with no conversation yet: it lists the client's chats.
  const toggleChat = () => useChat.getState().toggle();
  const shownPatch = patchLabel(patch);
  return (
    <div className="flex h-[42px] shrink-0 items-center gap-[4px] px-[2px] pb-[3px] pt-[7px]">
      <BarButton label={t("Chat")} sound="none" active={chatOpen} disabled={!connected} onClick={toggleChat} count={unread} sprite="chat_button" />
      <BarButton label={t("Objectives##window")} active={objectivesOpen} disabled={!connected} onClick={() => useObjectives.getState().show()} count={fresh} sprite="mission_tracker_button" />
      <VoiceButton />
      <BarButton label={t("Discord Presence")} active={page === "panel" && panelSection === "social"} onClick={() => openPanel("social")} count={0}>
        <DiscordMark />
      </BarButton>
      {/* In what is left, the game patch over Hexcore's version (each opens its notes). */}
      <div className="flex h-[32px] min-w-0 flex-1 flex-col items-center justify-center gap-[2px] leading-[13px]">
        {shownPatch && (
          <button
            type="button"
            onClick={() => openPatchNotes(shownPatch)}
            title={t("Patch {patch} notes", { patch: shownPatch })}
            aria-label={t("Patch {patch} notes", { patch: shownPatch })}
            className="px-[4px] font-display text-[11px] font-bold text-grey-2 transition-colors duration-150 hover:text-gold-1"
          >
            {shownPatch}
          </button>
        )}
        <button
          type="button"
          // A version put off with "Later" is installed from Settings.
          onClick={() => (update ? openSettings("data") : useVersionNotes.getState().show())}
          title={update ? t("Version {version} is available.", { version: update }) : t("Hexcore notes")}
          aria-label={update ? t("Version {version} is available.", { version: update }) : t("Hexcore version")}
          className="relative px-[4px] font-display text-[11px] font-bold text-grey-2 transition-colors duration-150 hover:text-gold-1"
        >
          {version}
          {update && <span className="notify-dot absolute right-[-6px] top-[1px] h-[5px] w-[5px]" />}
        </button>
      </div>
    </div>
  );
}

/** A new folder ("Add folder" in the header) or a new name for one (its right-click menu). */
function FolderDialog({ open, group, onClose, onDone }: { open: boolean; group?: FriendGroup; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setName(group?.name ?? "");
  }, [open, group]);
  async function save() {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    try {
      if (group) await lcu.put(`/lol-chat/v1/friend-groups/${group.id}`, { ...group, name: n });
      else await lcu.post("/lol-chat/v1/friend-groups", { name: n, collapsed: false });
      notify.success(t(group ? "Folder renamed" : "Folder created"), n);
      onDone();
      onClose();
    } catch (e) {
      notify.error(t(group ? "Could not rename the folder" : "Could not create the folder"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ConfirmDialog
      open={open}
      title={group ? t("Rename folder") : t("New folder")}
      confirmLabel={group ? t("Save") : t("Create")}
      busy={busy}
      confirmDisabled={!name.trim() || name.trim() === group?.name}
      onConfirm={() => void save()}
      onCancel={onClose}
    >
      <input
        autoFocus
        value={name}
        maxLength={30}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && void save()}
        placeholder={t("Folder name")}
        className="lol-input h-[32px] w-full px-2 text-[13px]"
      />
    </ConfirmDialog>
  );
}

/** A folder's right-click menu: Rename, Delete. General and the client's own folders have none. */
function FolderMenu({ at, onRename, onDelete, onClose }: { at: { x: number; y: number } | null; onRename: () => void; onDelete: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const pop = useTransition(DURATION.micro);
  useEffect(() => {
    if (!at) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [at, onClose]);
  const last = useRef(at);
  if (at) last.current = at;
  const item = "block w-full px-[14px] py-[7px] text-left text-[13px] text-gold-soft transition-colors hover:bg-[#1e2328] hover:text-gold-1";
  return createPortal(
    <AnimatePresence>
      {at && (
        <motion.div
          ref={box}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={pop}
          style={{ left: wholePixel(Math.min(last.current!.x, window.innerWidth - 190)), top: wholePixel(Math.min(last.current!.y, window.innerHeight - 90)) }}
          className="fixed z-[150] w-[180px] origin-top-left border border-gold-5 bg-hex-black py-[4px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
        >
          <button type="button" className={item} onClick={() => (onClose(), onRename())}>
            {t("Rename")}
          </button>
          <button type="button" className={item} onClick={() => (onClose(), onDelete())}>
            {t("Delete")}
          </button>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// Defined once, not inside the menu: a component made during render is a new type each
// render, so every mark was remounted (and its state lost) on each change.
function MenuDiamond({ on, pop }: { on: boolean; pop: Transition }) {
  return (
    <span className="mt-[3px] flex h-[11px] w-[11px] shrink-0 rotate-45 items-center justify-center border border-gold-2">
      <motion.span className="h-[5px] w-[5px] bg-gold-1" initial={false} animate={{ scale: on ? 1 : 0 }} transition={pop} />
    </span>
  );
}
function MenuBox({ on, pop }: { on: boolean; pop: Transition }) {
  return (
    <span className="mt-[3px] flex h-[12px] w-[12px] shrink-0 items-center justify-center border border-gold-2 bg-hex-black">
      <motion.span className="h-[6px] w-[6px] bg-gold-2" initial={false} animate={{ scale: on ? 1 : 0 }} transition={pop} />
    </span>
  );
}

/**
 * The client's friends list menu (the list button by the folder button): sort
 * alphabetically or by status, and group games and servers (which turns the
 * folders off), Riot Mobile, offline friends. The choices are the client's own
 * chat settings, so the client and Hexcore show the same list.
 */
function SortMenu({ open, anchor, onClose, onRemoveAll }: { open: boolean; anchor: React.RefObject<HTMLButtonElement>; onClose: () => void; onRemoveAll: () => void }) {
  const q = useChatSettings();
  // A choice shows at once and stays while the client applies it: its settings events in
  // between carry passing values (every box flashed on for a moment). The client's values
  // count again once they agree with the choice, or after a short while.
  const [pending, setPending] = useState<{ patch: ChatSettings; at: number } | null>(null);
  const server = q.data ?? {};
  const settled = pending && (Object.keys(pending.patch) as (keyof ChatSettings)[]).every((k) => server[k] === pending.patch[k]);
  useEffect(() => {
    if (!pending) return;
    if (settled) {
      setPending(null);
      return;
    }
    const left = 2500 - (performance.now() - pending.at);
    const timer = window.setTimeout(() => setPending(null), Math.max(0, left));
    return () => window.clearTimeout(timer);
  }, [pending, settled]);
  const s: ChatSettings = pending ? { ...server, ...pending.patch } : server;
  const pop = useTransition(DURATION.micro);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open, anchor, onClose]);
  const save = async (patch: ChatSettings) => {
    setPending((p) => ({ patch: { ...(p?.patch ?? {}), ...patch }, at: performance.now() }));
    try {
      await lcu.put("/lol-chat/v1/settings", patch);
      q.refetch();
    } catch (e) {
      setPending(null);
      notify.error(t("Could not change the setting"), errorMessage(e));
    }
  };
  const r = anchor.current?.getBoundingClientRect();
  const sortBy = s.sortBy === "alphabetical" ? "alphabetical" : "availability";
  const row = "flex w-full items-start gap-[10px] px-[14px] py-[7px] text-left text-[13px] transition-colors duration-150 hover:text-gold-1";
  return createPortal(
    <AnimatePresence>
      {open && r && (
        <motion.div
          ref={box}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={pop}
          style={{ right: Math.max(4, window.innerWidth - r.right - 34), top: r.bottom + 4 }}
          className="fixed z-[150] w-[206px] border border-gold-4 bg-hex-black py-[6px] shadow-[0_8px_24px_rgba(0,0,0,0.7)]"
        >
          {(["alphabetical", "availability"] as const).map((v) => (
            <button key={v} type="button" className={`${row} ${sortBy === v ? "font-bold text-gold-1" : "text-gold-soft"}`} onClick={() => void save({ sortBy: v })}>
              <MenuDiamond pop={pop} on={sortBy === v} />
              {v === "alphabetical" ? t("Sort alphabetically") : t("Sort by status")}
            </button>
          ))}
          <span className="mx-[14px] my-[5px] block h-px bg-[#3c3c41]" />
          <button type="button" className={`${row} text-gold-soft`} onClick={() => void save({ chatGBG: !s.chatGBG })}>
            <MenuBox pop={pop} on={!!s.chatGBG} />
            <span>
              {t("Group games and servers")}
              <span className="block text-[12px] text-[#a09b8c]">{t("Turns folders off")}</span>
            </span>
          </button>
          <button type="button" className={`${row} text-gold-soft`} onClick={() => void save({ chatGroupMobile: !s.chatGroupMobile })}>
            <MenuBox pop={pop} on={!!s.chatGroupMobile} />
            {t("Group Riot Mobile")}
          </button>
          <button type="button" className={`${row} text-gold-soft`} onClick={() => void save({ chatGroupOffline: !s.chatGroupOffline })}>
            <MenuBox pop={pop} on={!!s.chatGroupOffline} />
            {t("Group offline friends")}
          </button>
          {/* Not in the client's menu: every friend at once, behind a typed confirmation. */}
          <span className="mx-[14px] my-[5px] block h-px bg-[#3c3c41]" />
          <div className="px-[10px] pb-[4px] pt-[2px]">
            <button
              type="button"
              onClick={() => (onClose(), onRemoveAll())}
              className="flex h-[30px] w-full items-center justify-center gap-[8px] border border-[#e84057]/60 bg-[#e84057]/10 text-[12px] font-bold uppercase tracking-[0.06em] text-[#e84057] transition-colors duration-150 hover:border-[#e84057] hover:bg-[#e84057]/20"
            >
              <TriangleAlert size={13} />
              {t("Remove all friends")}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** `draft`: the list opened over champion select; nothing in it leads out of the draft. */
export function SocialPanel({ draft = false }: { draft?: boolean }) {
  const { phase } = useGameflow();
  const { data: lobby } = useLcuQuery<Lobby>(phase === "Lobby" || phase === "Matchmaking" ? "/lol-lobby/v2/lobby" : null, { retry: false, refetchOn: ["/lol-lobby/v2/lobby"] });
  const lock = useMemo(() => partyLock(phase, draft, lobby?.partyId ?? null), [phase, draft, lobby?.partyId]);
  const connected = useConnection((s) => s.status.state === "connected");
  const [adding, setAdding] = useState(false);
  const [answering, setAnswering] = useState(false);
  const closeAnswering = useCallback(() => setAnswering(false), []);
  const [removingAll, setRemovingAll] = useState(false);
  const { data: allFriends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const incomingRequests = (useFriendRequests().data ?? []).filter((r) => r.direction === "in").length;
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState("");
  const { folders, refetch } = useFolders(filter, draft);
  const unread = useUnreadByFriend();
  const [newFolder, setNewFolder] = useState(false);
  // A folder's right-click menu, and the folder being renamed or deleted.
  const [folderMenu, setFolderMenu] = useState<{ group: FriendGroup; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<FriendGroup | null>(null);
  const [deleting, setDeleting] = useState<FriendGroup | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const closeFolderMenu = useCallback(() => setFolderMenu(null), []);
  async function deleteFolder(g: FriendGroup) {
    setDeletingBusy(true);
    try {
      await lcu.del(`/lol-chat/v1/friend-groups/${g.id}`);
      notify.success(t("Folder deleted"), g.name);
      refetch();
      setDeleting(null);
    } catch (e) {
      notify.error(t("Could not delete the folder"), errorMessage(e));
    } finally {
      setDeletingBusy(false);
    }
  }
  const [closed, setClosed] = useState<Set<number>>(() => new Set(draft ? [OFFLINE_FOLDER] : []));
  const toggle = (id: number) =>
    setClosed((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  // Without the client the header buttons have nothing to work on: dimmed and off.
  const btn = "flex h-[26px] w-[30px] items-center justify-center text-gold-2 transition-[color,opacity] duration-150 enabled:hover:text-gold-1 enabled:active:text-gold-5 disabled:opacity-50";
  const swap = useTransition(DURATION.fade);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [sortOpen, setSortOpen] = useState(false);
  const sortBtn = useRef<HTMLButtonElement>(null);
  const closeSort = useCallback(() => setSortOpen(false), []);

  return (
    <PartyLockContext.Provider value={lock}>
    <aside data-sound="social" className={`social-panel flex shrink-0 flex-col ${draft ? "" : "border-l border-[#141c22]"}`} style={{ width: draft ? DRAFT_FRIENDS_W : SOCIAL_W }}>
      {!draft && <PartyStatusCard />}
      {!draft && <QueueTimerCard />}
      <ReceivedInvites />
      <div className="relative flex h-[32px] shrink-0 items-center justify-between pl-[12px] pr-[4px]">
        <AnimatePresence mode="wait" initial={false}>
          {searching && !draft ? (
            <motion.div key="search" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={swap} className="flex flex-1 items-center gap-1">
              <input
                autoFocus
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && (setFilter(""), setSearching(false))}
                placeholder={t("Search friends")}
                className="lol-input h-[24px] flex-1 px-2 text-[12px]"
              />
              <button type="button" className={btn} onClick={() => (setFilter(""), setSearching(false))} aria-label={t("Close")}>
                <X size={14} />
              </button>
            </motion.div>
          ) : (
            <motion.div key="title" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swap} className="flex flex-1 items-center justify-between">
              <span className="font-display text-[12px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">{draft ? t("Friends") : t("Social")}</span>
              <div className="flex">
                <PartyModeButton className={btn} />
                <button type="button" className={`${btn} relative`} onClick={() => setAdding(true)} title={t("Add friend")} aria-label={t("Add friend")} disabled={!connected}>
                  <SocialMask name="add_person_mask" />
                  {/* Requests waiting for an answer, over the draft only: elsewhere they have a line of their own. */}
                  <Count n={connected && draft ? incomingRequests : 0} className="pointer-events-none absolute -right-[4px] -top-[1px] !h-[13px] !min-w-[14px] !text-[10px]" />
                </button>
                {!draft && (
                  <button type="button" className={btn} onClick={() => setNewFolder(true)} title={t("Add folder")} aria-label={t("Add folder")} disabled={!connected}>
                    <SocialMask name="add_folder_mask" />
                  </button>
                )}
                <button
                  ref={sortBtn}
                  type="button"
                  className={btn}
                  onClick={() => setSortOpen((o) => !o)}
                  title={t("Options")}
                  aria-label={t("Options")}
                  aria-expanded={sortOpen}
                  disabled={!connected}
                >
                  <SocialMask name="sort_mask" />
                </button>
                {!draft && (
                  <button type="button" className={btn} onClick={() => setSearching(true)} title={t("Search friends")} aria-label={t("Search friends")} disabled={!connected}>
                    <SocialMask name="search_mask" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {!draft && <FriendRequestsRow count={connected ? incomingRequests : 0} onOpen={() => setAnswering(true)} />}
      {/* Over the draft the search is always open: a name is found without another click. */}
      {draft && (
        <label className="mx-[10px] mb-[8px] mt-[2px] flex h-[28px] shrink-0 items-center gap-[7px] border border-[#3c3c41] bg-hex-black px-[8px] text-[#a09b8c] transition-colors duration-150 focus-within:border-gold-3">
          <Search size={13} className="shrink-0" />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("Search friends")} aria-label={t("Search friends")} className="min-w-0 flex-1 bg-transparent text-[12px] text-gold-1 outline-none placeholder:text-[#7c776b]" />
        </label>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-1">
        <AnimatePresence mode="wait" initial={false}>
          {!connected ? (
            // The empty column, laid out like a page's empty state rather than one loose line.
            <motion.div
              key="closed"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={swap}
              className="flex h-full flex-col items-center justify-center gap-[10px] px-[24px] pb-[40px] text-center"
            >
              <span className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-hex-line text-grey-3">
                <Users size={22} />
              </span>
              <span className="font-display text-[12px] font-bold uppercase tracking-[0.08em] text-grey-1">{t("The client is closed")}</span>
              <span className="text-[12px] leading-[17px] text-grey-faint">{t("Your friends show here once the client is open.")}</span>
            </motion.div>
          ) : (
            <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={swap}>
              {draft && folders && !folders.some((f) => f.id !== OFFLINE_FOLDER) && (
                <p className="px-[12px] pb-[12px] pt-[4px] text-[12px] leading-[16px] text-[#a09b8c]">{filter.trim() ? (folders.length ? t("Only offline friends match") : t("Nothing found")) : t("No friends are online right now.")}</p>
              )}
              {folders?.map((f) => (
                <FolderView key={f.id} folder={f} open={!closed.has(f.id) || (draft && !!filter.trim())} onToggle={() => toggle(f.id)} onMenu={setMenu} onFolderMenu={(group, x, y) => setFolderMenu({ group, x, y })} unread={unread} />
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {!draft && <BottomBar />}
      <FriendMenu at={menu} onClose={closeMenu} />
      <SortMenu open={sortOpen && connected} anchor={sortBtn} onClose={closeSort} onRemoveAll={() => setRemovingAll(true)} />
      <AddFriendDialog draft={draft} open={adding && connected} onClose={() => setAdding(false)} />
      <FriendRequestsDialog open={answering && connected} onClose={closeAnswering} />
      <RemoveAllFriendsDialog friends={allFriends ?? []} open={removingAll && connected} onClose={() => setRemovingAll(false)} />
      <FolderDialog open={newFolder} onClose={() => setNewFolder(false)} onDone={refetch} />
      <FolderDialog open={!!renaming} group={renaming ?? undefined} onClose={() => setRenaming(null)} onDone={refetch} />
      <FolderMenu
        at={folderMenu}
        onClose={closeFolderMenu}
        onRename={() => folderMenu && setRenaming(folderMenu.group)}
        onDelete={() => folderMenu && setDeleting(folderMenu.group)}
      />
      <ConfirmDialog
        open={!!deleting}
        title={t("Delete folder")}
        confirmLabel={t("Delete")}
        danger
        busy={deletingBusy}
        onConfirm={() => deleting && void deleteFolder(deleting)}
        onCancel={() => setDeleting(null)}
      >
        <b className="text-gold-1">{deleting?.name}</b> {t("will be deleted. Friends in it move back to General; nobody is removed.")}
      </ConfirmDialog>
    </aside>
    </PartyLockContext.Provider>
  );
}
