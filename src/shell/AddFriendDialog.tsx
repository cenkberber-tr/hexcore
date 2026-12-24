// "Add Friend" from the social column's header, like the client's: a Riot ID box and Send, then
// the requests waiting on either side (received ones to accept or decline, sent ones to cancel), then
// the players of your last games to add with one press (right-click: profile, block).
// On top of the client's, the box completes names as you type: players you have met, the
// client's own name lookup and OP.GG's (RiotIdInput), friends left out. A second tab lists the
// players you blocked (BlockedPlayers).
//
// Motion: the dialog is the shared Modal; the tabs crossfade in one height, and requests slide in and
// out of their list.

import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, UserPlus, X } from "lucide-react";
import { RoundChampionIcon, SummonerIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { EASE, FadeSwitch, useReduceMotion } from "@/components/motion";
import { Spinner, Tabs } from "@/components/ui";
import { RiotIdInput } from "@/features/lookup/RiotIdInput";
import { PlayerActions, type ActionsAt } from "@/features/postgame/PlayerActions";
import { useChampions } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useRecentPlayers } from "@/hooks/useRecentPlayers";
import { errorMessage, timeAgo } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import type { RecentPlayer } from "@/lib/recentPlayers";
import type { Friend, FriendRequest } from "@/lib/types";
import { BLOCKED, BlockedPlayers, type BlockedPlayer } from "@/shell/BlockedPlayers";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const REQUESTS = "/lol-chat/v2/friend-requests";

/** The friend requests waiting on either side, kept current by the client's events. */
export function useFriendRequests() {
  return useLcuQuery<FriendRequest[]>(REQUESTS, { refetchOn: [REQUESTS], retry: false });
}

export function AddFriendDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const requestsQ = useFriendRequests();
  const requests = requestsQ.data ?? [];
  const incoming = requests.filter((r) => r.direction === "in");
  const outgoing = requests.filter((r) => r.direction === "out");
  const [riotId, setRiotId] = useState("");
  const [sending, setSending] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const reduce = useReduceMotion();
  const champions = useChampions();
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  // Friends and players with a request either way are already somewhere else.
  const known = useMemo(() => new Set([...(friends ?? []), ...(requestsQ.data ?? [])].map((x) => x.puuid)), [friends, requestsQ.data]);
  const recent = useRecentPlayers("friend_finder", open, known);
  const [menu, setMenu] = useState<ActionsAt | null>(null);
  const { refetchBlocked } = recent;
  const [tab, setTab] = useState<"add" | "blocked">("add");
  // Opened again, the window starts at adding a friend.
  useEffect(() => {
    if (open) setTab("add");
  }, [open]);
  const blockedQ = useLcuQuery<BlockedPlayer[]>(open ? BLOCKED : null, { retry: false, keep: true, refetchOn: [BLOCKED] });
  const blocked = Array.isArray(blockedQ.data) ? blockedQ.data : [];
  const closeMenu = useCallback(() => setMenu(null), []);

  async function send(e?: FormEvent, id = riotId) {
    e?.preventDefault();
    const raw = id.trim();
    const hash = raw.lastIndexOf("#");
    const gameName = hash > 0 ? raw.slice(0, hash).trim() : "";
    const tagLine = hash > 0 ? raw.slice(hash + 1).trim() : "";
    if (!gameName || !tagLine) {
      notify.error(t("Invalid Riot ID"), t("Enter a Riot ID as Name#TAG."));
      return;
    }
    setSending(true);
    try {
      try {
        await lcu.post(REQUESTS, { gameName, tagLine });
      } catch (err) {
        // Older clients only know the first version of the call.
        if (err instanceof LcuError && (err.status === 404 || err.status === 405)) {
          await lcu.post("/lol-chat/v1/friend-requests", { name: `${gameName}#${tagLine}`, gameName, tagLine });
        } else throw err;
      }
      setRiotId("");
      notify.success(t("Friend request sent"), `${gameName}#${tagLine}`);
      requestsQ.refetch();
    } catch (err) {
      notify.error(t("Could not send friend request"), errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function add(p: RecentPlayer) {
    setWorking(p.puuid);
    try {
      await lcu.post(REQUESTS, { puuid: p.puuid });
      notify.success(t("Friend request sent"), `${p.gameName}#${p.tagLine}`);
      await requestsQ.refetch();
    } catch (e) {
      notify.error(t("Could not send friend request"), errorMessage(e));
    } finally {
      setWorking(null);
    }
  }

  // Accepting is what the client does: the request is put back with direction "both".
  async function accept(r: FriendRequest) {
    setWorking(r.puuid);
    try {
      await lcu.put(`${REQUESTS}/${encodeURIComponent(r.puuid)}`, { ...r, direction: "both" });
      notify.success(t("Friend request accepted"), r.gameName || r.name);
      requestsQ.refetch();
    } catch (e) {
      notify.error(t("Could not accept the request"), errorMessage(e));
    } finally {
      setWorking(null);
    }
  }

  async function drop(r: FriendRequest) {
    setWorking(r.puuid);
    try {
      await lcu.del(`${REQUESTS}/${encodeURIComponent(r.puuid)}`);
      notify.success(r.direction === "in" ? t("Request declined") : t("Request cancelled"), r.gameName || r.name);
      requestsQ.refetch();
    } catch (e) {
      notify.error(t("Could not update the request"), errorMessage(e));
    } finally {
      setWorking(null);
    }
  }

  const row = (r: FriendRequest) => (
    <motion.div
      key={r.puuid}
      layout={reduce ? false : "position"}
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -8 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
      className="flex h-[48px] items-center gap-[10px] border-b border-hex-line px-[14px] last:border-0"
    >
      <SummonerIcon id={r.icon > 0 ? r.icon : undefined} size={30} />
      <div className="min-w-0 flex-1 truncate text-[13px] text-gold-1">
        {r.gameName || r.name || t("Unknown player")}
        {r.tagLine && <span className="text-[#a09b8c]">#{r.tagLine}</span>}
      </div>
      {r.direction === "in" && (
        <button
          type="button"
          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center border border-teal-2/60 text-teal-2 transition-colors duration-150 hover:bg-teal-2/15 disabled:opacity-50"
          disabled={working !== null}
          onClick={() => void accept(r)}
          title={t("Accept")}
          aria-label={t("Accept")}
        >
          {working === r.puuid ? <Spinner size={12} /> : <Check size={14} />}
        </button>
      )}
      <button
        type="button"
        className="flex h-[28px] w-[28px] shrink-0 items-center justify-center border border-[#3c3c41] text-[#a09b8c] transition-colors duration-150 hover:border-[#e84057]/70 hover:bg-[#e84057]/15 hover:text-[#e84057] disabled:opacity-50"
        disabled={working !== null}
        onClick={() => void drop(r)}
        title={r.direction === "in" ? t("Decline") : t("Cancel request")}
        aria-label={r.direction === "in" ? t("Decline") : t("Cancel request")}
      >
        {working === r.puuid && r.direction !== "in" ? <Spinner size={12} /> : <X size={14} />}
      </button>
    </motion.div>
  );

  const recentRow = (p: RecentPlayer) => {
    const champion = champions?.get(p.championId)?.name;
    const ago = timeAgo(Date.parse(p.gameCreationDate));
    return (
      <motion.div
        key={p.puuid}
        layout={reduce ? false : "position"}
        initial={{ opacity: 0, x: 8 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: -8 }}
        transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu({ player: { puuid: p.puuid, summonerId: p.summonerId, name: p.gameName, tag: p.tagLine, local: false }, x: e.clientX, y: e.clientY, report: { gameId: p.gameId, from: "history", championId: p.championId, played: true, startedAt: Date.parse(p.gameCreationDate) || undefined } });
        }}
        className="flex h-[48px] items-center gap-[10px] border-b border-hex-line px-[14px] transition-colors duration-150 last:border-0 hover:bg-[#1e2328]/60"
      >
        <RoundChampionIcon id={p.championId} size={30} ring={1} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] leading-[17px] text-gold-1">
            {p.gameName}
            <span className="text-[#a09b8c]">#{p.tagLine}</span>
          </div>
          <div className="truncate text-[11px] leading-[14px] text-[#5b5a56]">{champion ? `${champion} · ${ago}` : ago}</div>
        </div>
        <button
          type="button"
          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center border border-gold-4 text-gold-2 transition-colors duration-150 hover:border-gold-2 hover:text-gold-1 disabled:opacity-50"
          disabled={working !== null}
          onClick={() => void add(p)}
          title={t("Add friend")}
          aria-label={t("Add {name} as a friend", { name: p.gameName })}
        >
          {working === p.puuid ? <Spinner size={12} /> : <UserPlus size={14} />}
        </button>
      </motion.div>
    );
  };

  const group = <T,>(title: string, list: T[], draw: (x: T) => ReactNode) => (
    <div>
      <div className="flex h-[30px] items-center border-b border-hex-line bg-[#1e2328]/60 px-[14px] font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">
        {title} ({list.length})
      </div>
      <AnimatePresence initial={false}>{list.map(draw)}</AnimatePresence>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} label={t("Add friend")} className="w-[460px] max-w-[calc(100vw-32px)]">
      <div className="flex justify-center px-6 pb-4 pt-4">
        <Tabs
          tabs={[
            { id: "add", label: t("Add friend") },
            { id: "blocked", label: blocked.length > 0 ? `${t("Blocked")} (${blocked.length})` : t("Blocked") },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {/* One height for both tabs, however long the lists are: nothing jumps. */}
      <FadeSwitch id={tab} className="h-[404px]">
      {tab === "blocked" ? (
        <BlockedPlayers
          players={blocked}
          loading={blockedQ.loading && !blockedQ.data}
          onMenu={(p, e) => setMenu({ player: { puuid: p.puuid, summonerId: p.summonerId, name: p.gameName, tag: p.gameTag, local: false }, x: e.clientX, y: e.clientY })}
          onChanged={async () => {
            await Promise.all([blockedQ.refetch(), refetchBlocked()]);
          }}
        />
      ) : (
      <div className="flex h-full flex-col">
      <div className="px-6 pb-5">
        <p className="mb-3 text-center text-[12px] text-[#a09b8c]">{t("Type a Riot ID with its tag. Names complete as you type.")}</p>
        <form onSubmit={(e) => void send(e)} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <RiotIdInput value={riotId} onChange={setRiotId} onPick={(id) => setRiotId(id)} recent={[]} placeholder={t("Name#TAG")} skipFriends onlyMine />
          </div>
          <button type="submit" className="lol-btn h-[34px] shrink-0" disabled={!riotId.includes("#") || sending}>
            {sending ? <Spinner size={12} /> : (
              <>
                <UserPlus size={13} /> {t("Send")}
              </>
            )}
          </button>
        </form>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden border-t border-gold-5 [scrollbar-gutter:stable]">
        {incoming.length > 0 && group(t("Received"), incoming, row)}
        {outgoing.length > 0 && group(t("Sent"), outgoing, row)}
        {recent.honored.length > 0 && group(t("Recently honored"), recent.honored, recentRow)}
        {recent.played.length > 0 && group(t("Recently played with"), recent.played, recentRow)}
        {recent.honored.length + recent.played.length === 0 && (
          <div className="flex h-[56px] items-center justify-center gap-2 text-[12px] text-[#5b5a56]">
            {recent.loading ? <Spinner size={14} /> : t("There is nobody new from your recent games.")}
          </div>
        )}
      </div>
      </div>
      )}
      </FadeSwitch>
      <PlayerActions at={menu} onClose={closeMenu} onLeave={onClose} onBlocked={() => void Promise.all([blockedQ.refetch(), refetchBlocked()])} />
      <div className="flex justify-center border-t border-gold-5 bg-hex-bg px-6 py-4">
        <button type="button" className="lol-btn-ghost" onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    </Modal>
  );
}
