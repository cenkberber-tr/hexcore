import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/Modal";
import { createPortal } from "react-dom";
import { ChevronDown, RotateCcw, Search, X } from "lucide-react";
import { motion } from "framer-motion";
import { ChampionIcon, queueName, RoundChampionIcon } from "@/components/league";
import { ConfirmDialog, InlineError, Spinner, useEscape } from "@/components/ui";
import { Collapse, FadeSwitch, useTransition } from "@/components/motion";
import { CustomLobbyTeams } from "./CustomGame";
import { PartyLobby, PlayScreen, type LobbyHeading } from "./PlayScreen";
import { lcuAssetUrl } from "@/lib/assets";
import { suggestedOrder, suggestedReason, type SuggestedPlayer } from "@/lib/lobbyRules";
import { DodgeDialog } from "./DodgeDialog";
import { AlertBell, isPlaying, statusText } from "@/shell/friends";
import { useQueueNames } from "@/lib/gameData";
import { useGameflow } from "@/hooks/useGameflow";
import { useChampions, useSummoners } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useRecentPlayers } from "@/hooks/useRecentPlayers";
import { errorMessage, timeAgo } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { FRIEND_DRAG_TYPE, readDraggedFriend } from "@/lib/friendDrag";
import type { RecentPlayer } from "@/lib/recentPlayers";
import type { Friend, GameQueue, Lobby, LobbyMember, SearchState } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { loadChampSelectScreen } from "../champselect/ChampSelectOverlay";
import { loadPositionIntro } from "../champselect/PositionIntro";
import { useLobbySetup } from "@/stores/lobbySetup";
import { useNav } from "@/stores/navigation";
import { t, tk } from "@/i18n";

/** The lobby returns 404 LOBBY_NOT_FOUND when you're not in one; treat that as "no lobby". */
function useLobby() {
  const q = useLcuQuery<Lobby>("/lol-lobby/v2/lobby", {
    retry: false, keep: true, refetchOn: ["/lol-lobby/v2/lobby"] });
  const notInLobby = !!q.error && q.error.includes("LOBBY_NOT_FOUND");
  return { ...q, data: notInLobby ? undefined : q.data, error: notInLobby ? null : q.error, notInLobby };
}

/** Invite list order: free to join first, then away/busy, in a lobby, and playing last. */
function inviteRank(f: Friend): number {
  const s = f.lol?.gameStatus ?? "";
  if (s === "inGame") return 5;
  if (s === "championSelect") return 4;
  if (s === "inQueue") return 3;
  if (s.startsWith("hosting_")) return 2;
  if (f.availability === "away" || f.availability === "dnd") return 1;
  return 0;
}

/** Who an invitation goes to: a friend, or someone from your last games. */
type Invitee = Pick<Friend, "summonerId" | "gameName" | "gameTag">;

function useLobbyInvites(lobby: Lobby) {
  const champions = useChampions();
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  const [pending, setPending] = useState<number | null>(null);
  const inLobby = new Set(lobby.members.map((m) => m.summonerId));
  const invited = new Set(lobby.invitations.map((i) => i.toSummonerId));

  const candidates = (friends ?? [])
    .filter((f) => f.productName === "League of Legends" && f.availability !== "offline" && f.availability !== "mobile")
    .filter((f) => f.summonerId > 0 && !inLobby.has(f.summonerId))
    .sort((a, b) => inviteRank(a) - inviteRank(b) || a.gameName.localeCompare(b.gameName));

  const notInvited = candidates.filter((f) => !invited.has(f.summonerId));

  async function invite(f: Invitee) {
    setPending(f.summonerId);
    try {
      await lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId }]);
      notify.success(t("Invite sent"), `${f.gameName}#${f.gameTag}`);
    } catch (e) {
      notify.error(t("Invite failed"), errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  // KBotExt-style mass invite: one request with every online friend not yet in the lobby.
  async function inviteAll() {
    setPending(-1);
    try {
      await lcu.post(
        "/lol-lobby/v2/lobby/invitations",
        notInvited.map((f) => ({ toSummonerId: f.summonerId })),
      );
      notify.success(t("Invited {n} friends", { n: notInvited.length }));
    } catch (e) {
      notify.error(t("Invite failed"), errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return { friends, champions, candidates, invited, notInvited, pending, invite, inviteAll };
}

function InviteFriendRow({
  f,
  lobby,
  champions,
  isInvited,
  pending,
  onInvite,
}: {
  f: Friend;
  lobby: Lobby;
  champions: ReturnType<typeof useChampions>;
  isInvited: boolean;
  pending: number | null;
  onInvite: (f: Friend) => void;
}) {
  return (
    <div className="group flex items-center gap-3 border-b border-hex-line px-4 py-2 last:border-0">
      <span className={`h-2 w-2 shrink-0 rounded-full ${f.availability === "chat" ? "bg-[#0acb6c]" : f.availability === "dnd" ? "bg-loss" : "bg-gold-3"}`} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-gold-1">
          {f.gameName}
          <span className="text-grey-faint">#{f.gameTag}</span>
        </div>
        <div className={`truncate text-[11px] ${isPlaying(f) ? "text-teal-soft" : "text-grey-faint"}`}>{statusText(f)}</div>
      </div>
      {isPlaying(f) && Number(f.lol?.championId || 0) > 0 && (
        <div title={champions?.get(Number(f.lol!.championId))?.name}>
          <ChampionIcon id={Number(f.lol!.championId)} size={26} />
        </div>
      )}
      <AlertBell f={f} />
      {isInvited ? (
        <span className="text-[11px] uppercase tracking-wider text-teal-soft">{t("Invited")}</span>
      ) : (
        <button
          type="button"
          className="lol-btn-ghost lol-btn-sm"
          disabled={!lobby.localMember.allowedInviteOthers || pending !== null}
          onClick={() => onInvite(f)}
        >
          {pending === f.summonerId ? <Spinner size={12} /> : t("Invite")}
        </button>
      )}
    </div>
  );
}

/** A player of your last games: the champion they had, and when. Whether they are online isn't known. */
function InviteRecentRow({ p, champion, isInvited, busy, disabled, onInvite }: { p: RecentPlayer; champion?: string; isInvited: boolean; busy: boolean; disabled: boolean; onInvite: () => void }) {
  const ago = timeAgo(Date.parse(p.gameCreationDate));
  return (
    <div className="flex items-center gap-3 border-b border-hex-line px-4 py-2 last:border-0">
      <RoundChampionIcon id={p.championId} size={28} ring={1} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] text-gold-1">
          {p.gameName}
          <span className="text-grey-faint">#{p.tagLine}</span>
        </div>
        <div className="truncate text-[11px] text-grey-faint">{champion ? `${champion} · ${ago}` : ago}</div>
      </div>
      {isInvited ? (
        <span className="text-[11px] uppercase tracking-wider text-teal-soft">{t("Invited")}</span>
      ) : (
        <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={disabled} onClick={onInvite}>
          {busy ? <Spinner size={12} /> : t("Invite")}
        </button>
      )}
    </div>
  );
}

/**
 * The party lobby's panel bottom right, as in the client: two tabs (online friends to invite,
 * and the invitations sent) over a short list, folded away with the arrow.
 */
function LobbyInvitePanel({
  lobby,
  clearing,
  onClearInvites,
}: {
  lobby: Lobby;
  clearing: boolean;
  onClearInvites: () => void;
}) {
  // Its own name for each mount: a new mount never slides in from where an old one was.
  const rail = useId();
  const { friends, champions, candidates, invited, pending, invite } = useLobbyInvites(lobby);
  // The client's own suggestions; friends among them are in the list of online friends already.
  const { data: suggested } = useLcuQuery<SuggestedPlayer[]>("/lol-suggested-players/v1/suggested-players", { retry: false, keep: true, refetchOn: ["/lol-suggested-players/v1/suggested-players"] });
  const inLobby = new Set(lobby.members.map((m) => m.summonerId));
  const friendIds = new Set((friends ?? []).map((f) => f.summonerId));
  const others = suggestedOrder(Array.isArray(suggested) ? suggested : []).filter((p) => p.summonerId > 0 && p.reason !== "OnlineFriend" && !inLobby.has(p.summonerId) && !friendIds.has(p.summonerId));
  const honored = others.filter((p) => p.reason === "HonorInteractions").slice(0, 2);
  const played = others.filter((p) => !honored.includes(p));
  const suggestedNames = useSummoners(others.map((p) => p.summonerId));
  const suggestedRow = (p: SuggestedPlayer) => {
    const who = suggestedNames.get(p.summonerId);
    if (!who) return null;
    return (
      <div key={p.summonerId} className="flex items-center gap-3 border-b border-hex-line px-4 py-2 last:border-0">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] text-gold-1">
            {who.gameName}
            <span className="text-grey-faint">#{who.tagLine}</span>
          </div>
          <div className="truncate text-[11px] text-grey-faint">{suggestedReason(p)}</div>
        </div>
        {invited.has(p.summonerId) ? (
          <span className="text-[11px] uppercase tracking-wider text-teal-soft">{t("Invited")}</span>
        ) : (
          <button
            type="button"
            className="lol-btn-ghost lol-btn-sm"
            disabled={!lobby.localMember.allowedInviteOthers || pending !== null}
            onClick={() => void invite({ summonerId: p.summonerId, gameName: who.gameName, gameTag: who.tagLine })}
          >
            {pending === p.summonerId ? <Spinner size={12} /> : t("Invite")}
          </button>
        )}
      </div>
    );
  };
  const pendingInvites = lobby.invitations.filter((i) => i.state === "Pending");
  // The client often sends invitations without the name: it is looked up by summoner id.
  const inviteeNames = useSummoners(pendingInvites.map((i) => i.toSummonerId ?? 0));
  const [tab, setTab] = useState<"friends" | "invited">("invited");
  const [open, setOpen] = useState(true);
  const slide = useTransition(0.28);
  const tabs = [
    { id: "friends" as const, label: t("Suggested ({n})", { n: candidates.length + others.length }) },
    { id: "invited" as const, label: t("Invited ({n})", { n: pendingInvites.length }) },
  ];
  return (
    <div className="border border-hex-line/70 bg-hex-black/90">
      <div className="flex h-[40px] items-stretch gap-[18px] border-b border-gold-5/50 pl-[18px] pr-[8px]">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => {
              setTab(x.id);
              setOpen(true);
            }}
            className={`relative text-[13px] font-bold transition-colors duration-150 ${tab === x.id ? "text-gold-1" : "text-gold-soft hover:text-gold-1"}`}
          >
            {x.label}
            {tab === x.id && <motion.span layoutId={`lobby-invite-tab-${rail}`} transition={slide} className="absolute inset-x-[-6px] bottom-[-1px] h-[3px] bg-gold-3" />}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? t("Collapse") : t("Expand")}
          title={open ? t("Collapse") : t("Expand")}
          className="ml-auto flex w-[28px] items-center justify-center text-gold-2 transition-colors hover:text-gold-1"
        >
          <motion.span className="flex" initial={false} animate={{ rotate: open ? 0 : 180 }} transition={slide}>
            <ChevronDown size={16} />
          </motion.span>
        </button>
      </div>
      <Collapse open={open}>
        <div className="h-[98px] overflow-y-auto [scrollbar-gutter:stable]">
          {tab === "friends" ? (
            candidates.length + others.length === 0 ? (
              <p className="px-[20px] py-[14px] text-[14px] text-grey-1">{t("No friends are online right now.")}</p>
            ) : (
              // The client's order: whom you honored, your friends, then those you played with.
              <>
                {honored.map(suggestedRow)}
                {candidates.map((f) => (
                  <InviteFriendRow key={f.id} f={f} lobby={lobby} champions={champions} isInvited={invited.has(f.summonerId)} pending={pending} onInvite={(x) => void invite(x)} />
                ))}
                {played.map(suggestedRow)}
              </>
            )
          ) : pendingInvites.length === 0 ? (
            <p className="px-[20px] py-[14px] text-[14px] text-grey-1">{t("No pending invitations.")}</p>
          ) : (
            <>
              {lobby.localMember.isLeader && (
                <button
                  type="button"
                  disabled={clearing}
                  onClick={onClearInvites}
                  title={t("Close and recreate this lobby to invalidate all pending invitations")}
                  className="flex w-full items-center gap-[6px] border-b border-hex-line px-4 py-[6px] text-left text-[12px] text-grey-1 transition-colors hover:text-loss disabled:opacity-50"
                >
                  {clearing ? <Spinner size={11} /> : <RotateCcw size={11} />} {t("Clear invites")}
                </button>
              )}
              {pendingInvites.map((i) => (
                <div key={i.invitationId ?? i.toSummonerId} className="flex items-center border-b border-hex-line px-4 py-[6px] text-[13px] text-gold-1 last:border-0">
                  <span className="min-w-0 flex-1 truncate">{i.toSummonerName || inviteeNames.get(i.toSummonerId ?? 0)?.gameName || t("Summoner {id}", { id: i.toSummonerId ?? "?" })}</span>
                  <span className="ml-2 text-[11px] uppercase tracking-wider text-grey-faint">{t("Pending")}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </Collapse>
    </div>
  );
}

function InviteFriendsModal({ open, lobby, onClose }: { open: boolean; lobby: Lobby; onClose: () => void }) {
  const { friends, champions, candidates, invited, notInvited, pending, invite, inviteAll } = useLobbyInvites(lobby);
  // The client's "Recently Played" group. Friends are in the list above it (or not online).
  const hidden = useMemo(() => new Set([...(friends ?? []), ...lobby.members].map((x) => x.puuid)), [friends, lobby.members]);
  const recent = useRecentPlayers("invite_dialog", open, hidden);
  const recentList = [...recent.honored, ...recent.played];
  const [query, setQuery] = useState("");
  const [confirmInviteAll, setConfirmInviteAll] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEscape(onClose, open && !confirmInviteAll && pending !== -1);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  const q = query.trim().toLocaleLowerCase("tr");
  const matches = (name: string, tag: string) => `${name}#${tag}`.toLocaleLowerCase("tr").includes(q);
  const filtered = candidates.filter((f) => matches(f.gameName, f.gameTag));
  const recentShown = recentList.filter((p) => matches(p.gameName, p.tagLine));
  // Anyone else by their full Riot ID ("Name#TAG").
  const [, byName, byTag] = /^\s*(.{3,16}?)\s*#\s*([^\s#]{3,5})\s*$/u.exec(query) ?? [];
  const byId = !!byName && !!byTag && filtered.length + recentShown.length === 0;
  const [looking, setLooking] = useState(false);
  async function inviteByName() {
    if (!byName || !byTag || looking) return;
    setLooking(true);
    try {
      const { puuid } = await lcu.get<{ puuid: string }>(`/lol-summoner/v1/alias/lookup?gameName=${encodeURIComponent(byName)}&tagLine=${encodeURIComponent(byTag)}`);
      const s = await lcu.get<{ summonerId: number; gameName: string; tagLine: string }>(`/lol-summoner/v2/summoners/puuid/${encodeURIComponent(puuid)}`);
      if (lobby.members.some((m) => m.summonerId === s.summonerId)) notify.info(t("Already in the lobby"), `${s.gameName}#${s.tagLine}`);
      else await invite({ summonerId: s.summonerId, gameName: s.gameName || byName, gameTag: s.tagLine || byTag });
    } catch {
      notify.error(t("Player not found"), t("Check the name and the tag: {id}", { id: `${byName}#${byTag}` }));
    } finally {
      setLooking(false);
    }
  }
  const pendingCount = lobby.invitations.filter((i) => i.state === "Pending").length;

  return createPortal(
    <>
      <Modal open={!!(open)} onClose={onClose} label={t("Invite friends ({n} online)", { n: candidates.length })} dismissible={pending !== -1} className="flex max-h-[80vh] w-[500px] max-w-[calc(100vw-32px)] flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-hex-line px-4 py-3">
                <span className="lol-eyebrow text-gold-1">{t("Invite friends ({n} online)", { n: candidates.length })}</span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={t("Close")}
                  className="inline-flex h-6 w-6 items-center justify-center border border-hex-line bg-hex-black/70 text-grey-2 transition-colors hover:border-gold-4 hover:text-gold-1"
                >
                  <X size={13} />
                </button>
              </div>

              <div className="flex items-center gap-2 border-b border-hex-line bg-hex-black/60 px-4 py-2.5">
                <Search size={14} className="shrink-0 text-gold-3" />
                <input
                  ref={inputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && byId && void inviteByName()}
                  placeholder={t("Search, or type a Riot ID (Name#TAG)")}
                  className="w-full bg-transparent text-[12.5px] text-gold-1 placeholder:text-grey-faint focus:outline-none"
                />
                {query && (
                  <button type="button" onClick={() => setQuery("")} aria-label={t("Clear")} className="text-grey-2 hover:text-gold-1">
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="min-h-[140px] flex-1 overflow-y-auto">
                {candidates.length === 0 && !q ? (
                  <div className="p-6 text-center text-[12px] text-grey-faint">{t("No friends are online right now.")}</div>
                ) : byId ? (
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-gold-1">
                        {byName}
                        <span className="text-grey-faint">#{byTag}</span>
                      </div>
                      <div className="text-[11px] text-grey-faint">{t("Invite by Riot ID")}</div>
                    </div>
                    <button type="button" className="lol-btn-ghost lol-btn-sm" disabled={!lobby.localMember.allowedInviteOthers || looking || pending !== null} onClick={() => void inviteByName()}>
                      {looking ? <Spinner size={12} /> : t("Invite")}
                    </button>
                  </div>
                ) : filtered.length + recentShown.length === 0 ? (
                  <div className="p-6 text-center text-[12px] text-grey-faint">{t("No players match. Anyone can be invited by their full Riot ID (Name#TAG).")}</div>
                ) : (
                  filtered.map((f) => (
                    <InviteFriendRow
                      key={f.id}
                      f={f}
                      lobby={lobby}
                      champions={champions}
                      isInvited={invited.has(f.summonerId)}
                      pending={pending}
                      onInvite={(x) => void invite(x)}
                    />
                  ))
                )}
                {recentShown.length > 0 && (
                  <>
                    <div className="flex h-[30px] items-center border-y border-hex-line bg-[#1e2328]/60 px-4 font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">
                      {t("Recently played")} ({recentShown.length})
                    </div>
                    {recentShown.map((p) => (
                      <InviteRecentRow
                        key={p.puuid}
                        p={p}
                        champion={champions?.get(p.championId)?.name}
                        isInvited={invited.has(p.summonerId)}
                        busy={pending === p.summonerId}
                        disabled={!lobby.localMember.allowedInviteOthers || pending !== null}
                        onInvite={() => void invite({ summonerId: p.summonerId, gameName: p.gameName, gameTag: p.tagLine })}
                      />
                    ))}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-hex-line bg-hex-bg px-4 py-3">
                {pendingCount > 0 ? (
                  <span className="text-[11px] text-grey-faint">{t("{n} pending", { n: pendingCount })}</span>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  {candidates.length > 0 && (
                    <button
                      type="button"
                      className="lol-btn-ghost lol-btn-sm"
                      disabled={!lobby.localMember.allowedInviteOthers || pending !== null || notInvited.length === 0}
                      onClick={() => setConfirmInviteAll(true)}
                    >
                      {pending === -1
                        ? <Spinner size={12} />
                        : notInvited.length > 0
                          ? t("Invite all ({n})", { n: notInvited.length })
                          : t("All invited")}
                    </button>
                  )}
                  <button type="button" className="lol-btn-ghost lol-btn-sm" onClick={onClose}>
                    {t("Close")}
                  </button>
                </div>
              </div>
        </Modal>

      <ConfirmDialog
        open={confirmInviteAll}
        title={t("Invite all online friends?")}
        confirmLabel={t("Invite all ({n})", { n: notInvited.length })}
        busy={pending === -1}
        onCancel={() => setConfirmInviteAll(false)}
        onConfirm={() => void inviteAll().then(() => setConfirmInviteAll(false))}
      >
        {t("This will send a lobby invitation to all {n} online friends. Sent invitations can't be cancelled in the client.", {
          n: notInvited.length,
        })}
      </ConfirmDialog>
    </>,
    document.body,
  );
}

/**
 * The custom lobby's name, or the full mode name when the name is only the client's cut-off copy
 * of it (lobbies made with a long default name, e.g. "Sihirdar Vadisi Özel Sıralı Se").
 */
function customTitle(name: string | undefined, modeTitle: string): string {
  const n = name?.trim();
  if (!n) return modeTitle;
  return modeTitle.length > n.length && modeTitle.startsWith(n) ? modeTitle : n;
}

interface LobbyMap {
  id: number;
  gameMode: string;
  name?: string;
  mapStringId?: string;
  gameModeDescription?: string;
  assets?: Record<string, string>;
}

/** The client's short map names (its map_name_short_* strings). */
const MAP_SHORT: Record<string, string> = { SR: tk("SR"), JD: tk("SR"), HA: tk("RNG"), TGR: tk("TGR") };
/** The client's pick type words (game_select_pick_type_name_*). */
const PICK_SHORT: Record<string, string> = {
  SimulPickStrategy: tk("blind"),
  BlindPickStrategy: tk("blind"),
  TeamBuilderDraftPickStrategy: tk("draft"),
  DraftModeSinglePickStrategy: tk("draft"),
  TournamentPickStrategy: tk("draft"),
  AllRandomPickStrategy: tk("random"),
};

/** The client's full pick type names, under a custom lobby's title. */
const PICK_NAME: Record<string, string> = {
  SimulPickStrategy: tk("Blind Pick"),
  BlindPickStrategy: tk("Blind Pick"),
  TeamBuilderDraftPickStrategy: tk("Draft Pick"),
  DraftModeSinglePickStrategy: tk("Draft Pick"),
  TournamentPickStrategy: tk("Tournament Draft"),
  AllRandomPickStrategy: tk("All Random"),
};

/** "Summoner's Rift · 5v5 · Draft Pick" under a custom lobby's name, its parts split by diamonds. */
function customSubtitle(map: LobbyMap | undefined, lobby: Lobby, queue: { pickMode?: string } | undefined) {
  const size = lobby.gameConfig.maxTeamSize ?? 5;
  const pickKey = lobby.gameConfig.customMutatorName || queue?.pickMode;
  const parts = [map?.name, `${size}v${size}`, pickKey && PICK_NAME[pickKey] ? t(PICK_NAME[pickKey]!) : undefined].filter(Boolean) as string[];
  return parts.map((p, i) => (
    <span key={i} className="flex items-center gap-[8px]">
      {i > 0 && <span aria-hidden className="h-[5px] w-[5px] rotate-45 bg-gold-4" />}
      {p}
    </span>
  ));
}

/** "SV · <queue> · DRAFT" and the mode's description, as the lobby's header shows them. */
function lobbyHeading(map: LobbyMap | undefined, queue: { pickMode?: string; detailedDescription?: string; queueRewards?: LobbyHeading["rewards"] } | undefined): LobbyHeading {
  const short = map?.mapStringId && MAP_SHORT[map.mapStringId];
  const pick = queue?.pickMode && PICK_SHORT[queue.pickMode];
  return {
    map: short ? t(short) : undefined,
    pick: pick ? t(pick) : undefined,
    info: queue?.detailedDescription || map?.gameModeDescription || undefined,
    rewards: queue?.queueRewards,
  };
}

export function LobbyTab() {
  const { data: lobby, error, notInLobby, refetch: refetchLobby } = useLobby();
  const { data: search } = useLcuQuery<SearchState>("/lol-lobby/v2/lobby/matchmaking/search-state", {
    refetchOn: ["/lol-lobby/v2/lobby"],
    enabled: !!lobby,
    keep: true,
  });
  // Summoner's Rift drafts open with the map and everyone's lane: ready before champion select.
  const rift = lobby?.gameConfig.mapId === 11;
  useEffect(() => {
    void loadChampSelectScreen();
    if (rift) loadPositionIntro();
  }, [rift]);
  const names = useSummoners(lobby?.members.map((m) => m.summonerId) ?? []);
  const queueNames = useQueueNames();
  const { data: maps } = useLcuQuery<LobbyMap[]>("/lol-maps/v2/maps", { keep: true });
  const { data: queueInfo } = useLcuQuery<{ pickMode?: string; detailedDescription?: string; queueRewards?: LobbyHeading["rewards"] }>(lobby ? `/lol-game-queues/v1/queues/${lobby.gameConfig.queueId}` : null, { keep: true });
  const { data: queues } = useLcuQuery<GameQueue[]>("/lol-game-queues/v1/queues", {
    enabled: !!lobby?.gameConfig.isCustom,
  });
  // Leaving a party asks first; alone it needs no question, and in champion select it is a dodge, which asks itself.
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmResetInvites, setConfirmResetInvites] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [resettingLobby, setResettingLobby] = useState(false);
  // Back in a lobby: the game select, to move the party to another mode.
  const [choosing, setChoosing] = useState(false);
  const lobbyKey = lobby ? `${lobby.gameConfig.queueId}:${lobby.gameConfig.isCustom}` : "";
  useEffect(() => setChoosing(false), [lobbyKey]);
  const [busy, setBusy] = useState(false);
  // In champion select, leaving the lobby doesn't stop the game; it has to be a dodge.
  const { phase } = useGameflow();
  const inChampSelect = phase === "ChampSelect";
  // Champion select starting while this page is open (Start game in a custom
  // lobby, or a match found): show the Champion Select page. Only on the change,
  // so coming back here during champion select stays here.
  const lastPhase = useRef(phase);
  useEffect(() => {
    const before = lastPhase.current;
    lastPhase.current = phase;
    if (phase === "ChampSelect" && before && before !== "ChampSelect") useNav.getState().go("champselect");
  }, [phase]);

  if (error)
    return (
      <div className="px-6 py-5">
        <InlineError message={error} />
      </div>
    );
  if (notInLobby)
    return (
      <FadeSwitch id="play" className="h-full">
        <PlayScreen />
      </FadeSwitch>
    );
  // The client hasn't said yet whether there is a lobby.
  if (!lobby) return null;
  if (choosing)
    return (
      <FadeSwitch id="choose" className="h-full">
        <PlayScreen onClose={() => setChoosing(false)} />
      </FadeSwitch>
    );

  const nameOf = (m: LobbyMember) => {
    const s = names.get(m.summonerId);
    return s ? `${s.gameName}` : undefined;
  };

  async function run(fn: () => Promise<unknown>, failTitle: string) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify.error(failTitle, errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const leaveNow = () => run(() => lcu.del("/lol-lobby/v2/lobby"), t("Could not leave lobby"));
  const leave = () => (inChampSelect || otherHumans > 0 ? setConfirmLeave(true) : void leaveNow());

  const title = queueNames?.get(lobby.gameConfig.queueId)?.description || queueName(lobby.gameConfig.queueId, lobby.gameConfig.gameMode);
  const mapEntry = (maps ?? []).find((m) => m.id === lobby.gameConfig.mapId && m.gameMode === lobby.gameConfig.gameMode) ?? (maps ?? []).find((m) => m.id === lobby.gameConfig.mapId);
  const rawArt = mapEntry?.assets?.["game-select-icon-active"];
  const mapArt = lcuAssetUrl(rawArt && !rawArt.startsWith("/") ? `/${rawArt}` : rawArt);
  const heading = lobbyHeading(mapEntry, queueInfo);
  const otherHumans = lobby.members.filter((m) => !m.isBot && m.summonerId !== lobby.localMember.summonerId).length;

  async function resetLobbyToClearInvites() {
    if (!lobby || resettingLobby) return;
    setResettingLobby(true);
    try {
      const myFirstPos = lobby.localMember.firstPositionPreference;
      const mySecondPos = lobby.localMember.secondPositionPreference;
      const isCustom = lobby.gameConfig.isCustom;
      const partyType = lobby.partyType;
      const showPositions = lobby.gameConfig.showPositionSelector;
      const setup = useLobbySetup.getState();

      const botSnapshot = isCustom
        ? [
            ...(lobby.gameConfig.customTeam100 ?? [])
              .filter((m) => m.isBot && m.botChampionId)
              .map((m) => ({
                championId: m.botChampionId!,
                botDifficulty: m.botDifficulty ?? "MEDIUM",
                teamId: "100",
                position: m.botPosition ?? "MIDDLE",
              })),
            ...(lobby.gameConfig.customTeam200 ?? [])
              .filter((m) => m.isBot && m.botChampionId)
              .map((m) => ({
                championId: m.botChampionId!,
                botDifficulty: m.botDifficulty ?? "MEDIUM",
                teamId: "200",
                position: m.botPosition ?? "MIDDLE",
              })),
          ]
        : [];

      let body: Record<string, unknown>;
      if (isCustom) {
        const q = (queues ?? []).find((x) => x.id === lobby.gameConfig.queueId);
        const lastBody = setup.lastLobby?.body as
          | { customGameLobby?: { configuration?: { mutators?: { id?: number } } } }
          | undefined;
        const mutatorId = q?.gameTypeConfig?.id ?? lastBody?.customGameLobby?.configuration?.mutators?.id ?? 1;
        body = {
          queueId: lobby.gameConfig.queueId,
          isCustom: true,
          customGameLobby: {
            lobbyName: lobby.gameConfig.customLobbyName ?? setup.custom.name ?? t("Custom Game"),
            lobbyPassword: lobby.gameConfig.customLobbyPassword ?? setup.custom.password ?? "",
            configuration: {
              gameMode: lobby.gameConfig.gameMode,
              mapId: lobby.gameConfig.mapId,
              mutators: { id: mutatorId },
              spectatorPolicy: lobby.gameConfig.customSpectatorPolicy ?? setup.custom.spectators ?? "AllAllowed",
              teamSize: lobby.gameConfig.maxTeamSize ?? setup.custom.teamSize ?? 5,
              spectatorDelayEnabled: lobby.gameConfig.spectatorDelayEnabled ?? setup.custom.spectatorDelay,
              hidePublicly: lobby.gameConfig.hidePublicly ?? setup.custom.hidden,
              ...(lobby.gameConfig.mapId === 12 && setup.custom.aramMap !== "NONE"
                ? { aramMapMutator: setup.custom.aramMap }
                : {}),
            },
          },
        };
      } else {
        body = { queueId: lobby.gameConfig.queueId };
      }

      await lcu.del("/lol-lobby/v2/lobby").catch(() => undefined);
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const stillThere = await lcu.get("/lol-lobby/v2/lobby").catch(() => null);
        if (!stillThere) break;
      }

      await lcu.post("/lol-lobby/v2/lobby", body);
      await new Promise((r) => setTimeout(r, 250));

      if (myFirstPos && myFirstPos !== "UNSELECTED" && (isCustom || showPositions)) {
        await lcu
          .put("/lol-lobby/v2/lobby/members/localMember/position-preferences", {
            firstPreference: myFirstPos,
            secondPreference: mySecondPos && mySecondPos !== "UNSELECTED" ? mySecondPos : "FILL",
          })
          .catch(() => undefined);
      }

      if (!isCustom && partyType) {
        await lcu.put("/lol-lobby/v2/lobby/partyType", partyType).catch(() => undefined);
      }

      // Bots back in, then checked: the client sometimes drops one of a quick series of calls
      // (seen with "fill with bots"), so whatever isn't there is added again, at most twice more.
      let toAdd = botSnapshot;
      for (let pass = 0; pass < 3 && toAdd.length > 0; pass++) {
        for (let i = 0; i < toAdd.length; i++) {
          if (i > 0) await new Promise((r) => setTimeout(r, pass === 0 ? 50 : 150));
          await lcu
            .post("/lol-lobby/v1/lobby/custom/bots", {
              ...toAdd[i]!,
              botUuid: crypto.randomUUID(),
            })
            .catch(() => undefined);
        }
        await new Promise((r) => setTimeout(r, 300));
        const now = await lcu.get<Lobby>("/lol-lobby/v2/lobby").catch(() => null);
        if (!now) break;
        // How many of each (team, champion) are in the lobby now.
        const present = new Map<string, number>();
        for (const [teamId, members] of [["100", now.gameConfig.customTeam100 ?? []], ["200", now.gameConfig.customTeam200 ?? []]] as const)
          for (const m of members)
            if (m.isBot && m.botChampionId) present.set(`${teamId}:${m.botChampionId}`, (present.get(`${teamId}:${m.botChampionId}`) ?? 0) + 1);
        toAdd = botSnapshot.filter((b) => {
          const key = `${b.teamId}:${b.championId}`;
          const n = present.get(key) ?? 0;
          if (n > 0) {
            present.set(key, n - 1);
            return false;
          }
          return true;
        });
      }

      await refetchLobby();
      notify.success(t("Lobby recreated"), t("Pending invitations were cleared."));
    } catch (e) {
      notify.error(t("Could not recreate lobby"), errorMessage(e));
    } finally {
      setResettingLobby(false);
      setConfirmResetInvites(false);
    }
  }

  return (
    <FriendDropZone lobby={lobby}>
    {/* Entering a lobby, leaving it or switching between a party and a custom lobby fades the view in. */}
    <FadeSwitch id={lobby.gameConfig.isCustom ? "custom" : "party"} className="h-full">
      {!lobby.gameConfig.isCustom && (
        <PartyLobby
          lobby={lobby}
          title={title}
          heading={heading}
          mapArt={mapArt}
          nameOf={nameOf}
          search={search}
          busy={busy}
          onLeave={leave}
          onFind={() => void run(() => lcu.post("/lol-lobby/v2/lobby/matchmaking/search"), t("Could not start queue"))}
          onStop={() => void run(() => lcu.del("/lol-lobby/v2/lobby/matchmaking/search"), t("Could not leave queue"))}
          onInvite={() => setInviteModalOpen(true)}
          onChooseMode={() => setChoosing(true)}
          invitePanel={<LobbyInvitePanel lobby={lobby} clearing={resettingLobby} onClearInvites={() => setConfirmResetInvites(true)} />}
        />
      )}
      {lobby.gameConfig.isCustom && (
        <CustomLobbyTeams
          lobby={lobby}
          names={nameOf}
          title={customTitle(lobby.gameConfig.customLobbyName, title)}
          subtitle={customSubtitle(mapEntry, lobby, queueInfo)}
          mapArt={mapArt}
          onLeave={leave}
          onRefresh={refetchLobby}
          onInvite={() => setInviteModalOpen(true)}
          onChooseMode={() => setChoosing(true)}
        />
      )}

      <ConfirmDialog
        open={confirmResetInvites}
        title={t("Clear pending invitations?")}
        confirmLabel={t("Recreate lobby")}
        danger={otherHumans > 0}
        busy={resettingLobby}
        wide={otherHumans > 0}
        onCancel={() => setConfirmResetInvites(false)}
        onConfirm={() => void resetLobbyToClearInvites()}
      >
        <p>
          {t(
            "The client doesn't let you cancel individual invites. Closing and recreating this lobby clears all pending invitations while keeping your setup.",
          )}
        </p>
        {otherHumans > 0 && (
          <p className="mt-2 font-medium text-[#ffb4b4]">
            {t("Other players currently in the lobby ({n}) will also be removed and will need to be invited again.", {
              n: otherHumans,
            })}
          </p>
        )}
      </ConfirmDialog>


      <ConfirmDialog
        open={confirmLeave && !inChampSelect}
        title={t("Leave the party?")}
        confirmLabel={t("Leave")}
        busy={busy}
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => void leaveNow().then(() => setConfirmLeave(false))}
      >
        <p>{lobby.localMember.isLeader ? t("The others stay in the party, and one of them becomes its owner.") : t("You can only come back with a new invitation.")}</p>
      </ConfirmDialog>
      {/* In champion select, leaving the lobby doesn't stop the game; it has to be a dodge. */}
      <InviteFriendsModal open={inviteModalOpen} lobby={lobby} onClose={() => setInviteModalOpen(false)} />
      <DodgeDialog open={confirmLeave && inChampSelect} onClose={() => setConfirmLeave(false)} />
    </FadeSwitch>
    </FriendDropZone>
  );
}

/**
 * The whole lobby takes a friend dragged from the social panel and invites them, as in the client.
 * While one is held over it a gold frame and a line say so.
 */
function FriendDropZone({ lobby, children }: { lobby: Lobby; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const canInvite = lobby.localMember.allowedInviteOthers;
  const carries = (e: React.DragEvent) => canInvite && e.dataTransfer.types.includes(FRIEND_DRAG_TYPE);
  async function drop(e: React.DragEvent) {
    depth.current = 0;
    setOver(false);
    if (!carries(e)) return;
    e.preventDefault();
    const f = readDraggedFriend(e.dataTransfer);
    if (!f) return;
    if (lobby.members.some((m) => m.summonerId === f.summonerId)) {
      notify.info(t("Already in your lobby"), f.name);
      return;
    }
    try {
      await lcu.post("/lol-lobby/v2/lobby/invitations", [{ toSummonerId: f.summonerId }]);
      notify.success(t("Invite sent"), f.name);
    } catch (err) {
      notify.error(t("Invite failed"), errorMessage(err));
    }
  }
  return (
    <div
      className="relative h-full"
      onDragEnter={(e) => {
        if (!carries(e)) return;
        e.preventDefault();
        depth.current += 1;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (!carries(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        if (!carries(e)) return;
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setOver(false);
      }}
      onDrop={(e) => void drop(e)}
    >
      {children}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-[6px] z-[40] flex items-start justify-center border-2 border-gold-3/80 bg-gold-3/[0.04] shadow-[inset_0_0_40px_rgb(var(--gold-2)/0.18)] transition-opacity duration-200 ${over ? "opacity-100" : "opacity-0"}`}
      >
        <span className="mt-[14px] bg-hex-black/90 px-[14px] py-[6px] text-[13px] font-bold tracking-[0.05em] text-gold-1">{t("Drop to invite")}</span>
      </div>
    </div>
  );
}
