// "Add Friend" from the social column's header, laid out like the client's window: name and tag in one box,
// then the players of your last games in three columns, added with one press; resting on one shows their card.
// On top of the client's: names complete as you type (friends left out), requests you sent can be cancelled
// here (received ones have their own window, FriendRequests, except over the draft, where they are answered
// here), right-click gives the player menu, and a second tab lists the players you blocked (BlockedPlayers).
//
// Motion: the dialog is the shared Modal; the tabs crossfade in one height, and players fade out of
// their list as they are added.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AnimatePresence } from "framer-motion";
import { Check, Hash, UserPlus, X } from "lucide-react";
import { RoundChampionIcon, SummonerIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { FadeSwitch } from "@/components/motion";
import { Spinner, Tabs } from "@/components/ui";
import { SuggestionMenu, useRiotIdSuggestions } from "@/features/lookup/RiotIdInput";
import { PlayerActions, type ActionsAt } from "@/features/postgame/PlayerActions";
import { useSummonersByPuuid } from "@/hooks/useGameData";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { useRecentPlayers } from "@/hooks/useRecentPlayers";
import { errorMessage, timeAgo } from "@/lib/format";
import { saySent, sendFriendRequest } from "@/lib/friendRequest";
import type { RecentPlayer } from "@/lib/recentPlayers";
import type { Friend, FriendRequest } from "@/lib/types";
import { BLOCKED, BlockedPlayers, type BlockedPlayer } from "@/shell/BlockedPlayers";
import { DialogEnd, useRequestAnswers } from "./FriendRequests";
import { CellButton, PlayerCell } from "./PlayerCell";
import { Hint } from "./ProfileSearch";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

const NO_RECENT: string[] = [];
const field = "h-full w-full bg-transparent pl-[7px] pr-[4px] text-[13px] text-gold-1 outline-none placeholder:text-[#a09b8c]";

export function AddFriendDialog({ open, onClose, draft = false }: { open: boolean; onClose: () => void; draft?: boolean }) {
  const answers = useRequestAnswers(open);
  const { requestsQ, requests, accept, drop } = answers;
  const incoming = requests.filter((r) => r.direction === "in");
  const outgoing = requests.filter((r) => r.direction === "out");
  const [name, setName] = useState("");
  const [tag, setTag] = useState("");
  const [onTag, setOnTag] = useState(false);
  const tagRef = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Chosen from the list: found by their id, whatever they are called now.
  const [picked, setPicked] = useState<{ id: string; puuid?: string } | null>(null);
  const [sending, setSending] = useState(false);
  // The request or player being worked on.
  const [adding, setAdding] = useState<string | null>(null);
  const working = adding ?? answers.working;
  const { data: friends } = useLcuQuery<Friend[]>("/lol-chat/v1/friends", { refetchOn: ["/lol-chat/v1/friends"] });
  // Friends and players with a request either way are already somewhere else.
  const known = useMemo(() => new Set([...(friends ?? []), ...(requestsQ.data ?? [])].map((x) => x.puuid)), [friends, requestsQ.data]);
  const recent = useRecentPlayers("friend_finder", open, known);
  // The list has no profile icons; the hover cards show them.
  const icons = useSummonersByPuuid(open ? [...recent.honored, ...recent.played].map((p) => p.puuid) : []);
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

  // Both fields read as one Riot ID; the grey rest of a name shows in the field it belongs to.
  const list = useRiotIdSuggestions({
    value: tag || (onTag && name.trim()) ? `${name}#${tag}` : name,
    recent: NO_RECENT,
    skipFriends: true,
    onlyMine: true,
    onPick: (id, puuid) => {
      const [n = "", g = ""] = id.split("#");
      setName(n);
      setTag(g);
      setPicked({ id, puuid });
    },
  });
  const { setOpen: setSuggesting } = list;
  const hash = list.hint.indexOf("#");
  const nameHint = tag || onTag ? "" : hash < 0 ? list.hint : list.hint.slice(0, hash);
  const tagHint = tag || onTag ? list.hint : hash < 0 ? "" : list.hint.slice(hash + 1);

  /** A whole Riot ID typed or pasted into the name fills both fields. */
  function onName(v: string) {
    setSuggesting(true);
    const i = v.indexOf("#");
    if (i < 0) return setName(v);
    setName(v.slice(0, i));
    setTag(v.slice(i + 1).replace(/#/g, "").trim());
    tagRef.current?.focus();
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    const gameName = name.trim();
    const tagLine = tag.trim();
    if (!gameName || sending) return;
    if (!tagLine) return tagRef.current?.focus();
    setSuggesting(false);
    setSending(true);
    try {
      const r = await sendFriendRequest({ puuid: picked?.id === `${gameName}#${tagLine}` ? picked.puuid : undefined, gameName, tagLine });
      setName("");
      setTag("");
      saySent(r);
      void requestsQ.refetch();
    } catch (err) {
      notify.error(t("Could not send friend request"), errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function add(p: RecentPlayer) {
    setAdding(p.puuid);
    try {
      saySent(await sendFriendRequest(p));
      await requestsQ.refetch();
    } catch (e) {
      notify.error(t("Could not send friend request"), errorMessage(e));
    } finally {
      setAdding(null);
    }
  }

  const requestCell = (r: FriendRequest) => (
    <PlayerCell key={r.puuid} puuid={r.puuid} name={r.gameName || r.name || t("Unknown player")} tag={r.tagLine ?? ""} icon={answers.iconOf(r)} picture={<SummonerIcon id={answers.iconOf(r)} size={30} />} keepActions onMenu={(e) => setMenu(answers.menuOf(r, e))}>
      {r.direction === "in" && (
        <CellButton label={t("Accept")} disabled={working !== null} onClick={() => void accept(r)}>
          {working === r.puuid ? <Spinner size={12} /> : <Check size={15} strokeWidth={2.5} />}
        </CellButton>
      )}
      <CellButton label={r.direction === "in" ? t("Decline") : t("Cancel request")} danger disabled={working !== null} onClick={() => void drop(r)}>
        {working === r.puuid && r.direction !== "in" ? <Spinner size={12} /> : <X size={15} strokeWidth={2.5} />}
      </CellButton>
    </PlayerCell>
  );

  const recentCell = (p: RecentPlayer) => (
    <PlayerCell
      key={p.puuid}
      puuid={p.puuid}
      name={p.gameName}
      tag={p.tagLine}
      icon={icons.get(p.puuid)?.profileIconId}
      picture={<RoundChampionIcon id={p.championId} size={30} ring={1} />}
      detail={timeAgo(Date.parse(p.gameCreationDate))}
      keepActions={working === p.puuid}
      onMenu={(e) =>
        setMenu({ player: { puuid: p.puuid, summonerId: p.summonerId, name: p.gameName, tag: p.tagLine, local: false }, x: e.clientX, y: e.clientY, report: { gameId: p.gameId, from: "history", championId: p.championId, played: true, startedAt: Date.parse(p.gameCreationDate) || undefined } })
      }
    >
      <CellButton label={t("Add {name} as a friend", { name: p.gameName })} disabled={working !== null} onClick={() => void add(p)}>
        {working === p.puuid ? <Spinner size={12} /> : <UserPlus size={16} strokeWidth={2.2} />}
      </CellButton>
    </PlayerCell>
  );

  const group = <T,>(title: string, list: T[], draw: (x: T) => ReactNode) =>
    list.length > 0 && (
      <section className="mb-[10px]">
        <h3 className="mb-[2px] flex h-[24px] items-center font-display text-[12px] font-bold tracking-[0.05em] text-[#a09b8c]">
          {title} ({list.length})
        </h3>
        <div className="grid grid-cols-3">
          <AnimatePresence initial={false}>{list.map(draw)}</AnimatePresence>
        </div>
      </section>
    );

  return (
    <Modal open={open} onClose={onClose} label={t("Add Friend")} className="flex h-[522px] w-[600px] flex-col">
      <div className="flex shrink-0 justify-center pt-[13px]">
        <Tabs
          // The client's title, with ours beside it.
          className="!border-b-0 [&_.lol-tab]:text-[15px] [&_.lol-tab]:font-bold [&_.lol-tab]:normal-case [&_.lol-tab]:tracking-[0.05em]"
          tabs={[
            { id: "add", label: t("Add Friend") },
            { id: "blocked", label: blocked.length > 0 ? `${t("Blocked")} (${blocked.length})` : t("Blocked") },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {/* One height for both tabs, however long the lists are: nothing jumps. */}
      <FadeSwitch id={tab} className="min-h-0 flex-1">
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
            <p className="ml-[20px] mt-[6px] h-[24px] shrink-0 truncate text-[12px] leading-[16px] text-gold-1/85">{t("Know your friend's Riot ID? Send them a request right away!")}</p>
            <form onSubmit={(e) => void send(e)} onKeyDown={list.onKeyDown} className="ml-[20px] flex shrink-0 gap-[10px]">
              <div ref={box} className="flex h-[32px] w-[440px] items-center border border-gold-4 bg-hex-black transition-colors duration-150 focus-within:border-gold-2">
                <div className="relative h-full min-w-0 flex-1">
                  <input autoFocus value={name} onChange={(e) => onName(e.target.value)} onFocus={() => setSuggesting(true)} onClick={() => setSuggesting(true)} placeholder={t("Player Name")} aria-label={t("Player Name")} spellCheck={false} autoComplete="off" className={field} />
                  <Hint typed={name} rest={nameHint} className="left-[7px]" />
                </div>
                <Hash size={12} strokeWidth={2.5} className="shrink-0 text-gold-1" />
                <div className="relative h-full w-[158px] shrink-0">
                  <input
                    ref={tagRef}
                    value={tag}
                    onChange={(e) => {
                      setTag(e.target.value.replace(/#/g, ""));
                      setSuggesting(true);
                    }}
                    onFocus={() => {
                      setOnTag(true);
                      setSuggesting(true);
                    }}
                    onBlur={() => setOnTag(false)}
                    onClick={() => setSuggesting(true)}
                    placeholder={tagHint ? "" : t("Tag")}
                    aria-label={t("Tag")}
                    maxLength={5}
                    spellCheck={false}
                    autoComplete="off"
                    className={field}
                  />
                  <Hint typed={tag} rest={tagHint} className="left-[7px]" />
                </div>
              </div>
              <button type="submit" className="lol-btn !h-[32px] w-[101px] !px-0 !normal-case !tracking-[0.03em]" disabled={!name.trim() || !tag.trim() || sending}>
                {sending ? <Spinner size={12} /> : t("Add Friend")}
              </button>
            </form>
            <SuggestionMenu list={list} anchor={box} />
            <div className="mb-[14px] mt-[14px] min-h-0 flex-1 overflow-y-auto overflow-x-hidden pl-[20px] [scrollbar-gutter:stable]">
              {draft && group(t("Received"), incoming, requestCell)}
              {group(t("Sent"), outgoing, requestCell)}
              {group(t("Recently honored"), recent.honored, recentCell)}
              {group(t("Recently played with"), recent.played, recentCell)}
              {recent.honored.length + recent.played.length === 0 && (
                <div className="flex h-[56px] items-center justify-center gap-2 text-[12px] text-[#5b5a56]">{recent.loading ? <Spinner size={14} /> : t("There is nobody new from your recent games.")}</div>
              )}
            </div>
          </div>
        )}
      </FadeSwitch>
      <PlayerActions at={menu} onClose={closeMenu} onLeave={onClose} onBlocked={() => void Promise.all([blockedQ.refetch(), refetchBlocked()])} />
      <DialogEnd onClose={onClose} />
    </Modal>
  );
}
