// Friend requests waiting for your answer, as the client shows them: a gold line with their number under
// the social column's header while there are any, and the window it opens, where each is accepted, declined or
// its player blocked. Ours besides: the player's icon where the client sends none, and the player menu on right-click.
//
// Motion: the line folds in and out; rows slide away as they are answered, and the window goes with the last one.
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Ban, Check, X } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { XButton } from "@/components/XButton";
import { Collapse, EASE, useReduceMotion } from "@/components/motion";
import { ConfirmDialog, Spinner } from "@/components/ui";
import { PlayerActions, type ActionsAt } from "@/features/postgame/PlayerActions";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { FRIEND_REQUESTS as REQUESTS } from "@/lib/friendRequest";
import { lcu } from "@/lib/lcu";
import type { FriendRequest } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** The friend requests waiting on either side, kept current by the client's events. */
export function useFriendRequests() {
  return useLcuQuery<FriendRequest[]>(REQUESTS, { refetchOn: [REQUESTS], retry: false });
}

interface PlayerRecord {
  summonerId: number;
  profileIconId: number;
}

/** What a request leaves out, from the players' own records, by puuid: the id for inviting, and the icon (the client may say -1). */
function useRequestPlayers(requests: FriendRequest[], on: boolean): Map<string, PlayerRecord | null> {
  const [players, setPlayers] = useState<Map<string, PlayerRecord | null>>(() => new Map());
  const key = on ? requests.filter((r) => !players.has(r.puuid)).map((r) => r.puuid).join() : "";
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const ids = key.split(",");
    void lcu
      .post<(PlayerRecord & { puuid: string })[]>("/lol-summoner/v2/summoners/puuid", ids)
      .then((found) => {
        if (!alive || !Array.isArray(found)) return;
        // One without a record is remembered too, or it would be asked for again and again.
        const by = new Map(found.map((s) => [s.puuid, s]));
        setPlayers((m) => new Map([...m, ...ids.map((id) => [id, by.get(id) ?? null] as const)]));
      })
      .catch(() => undefined);
    return () => void (alive = false);
  }, [key]);
  return players;
}

const riotId = (r: FriendRequest) => `${r.gameName || r.name}${r.tagLine ? `#${r.tagLine}` : ""}`;

/** The requests with what answers them, for both windows that show them. `on`: one is open. */
export function useRequestAnswers(on: boolean) {
  const requestsQ = useFriendRequests();
  const requests = requestsQ.data ?? [];
  const players = useRequestPlayers(requests, on);
  const [working, setWorking] = useState<string | null>(null);

  async function answer(r: FriendRequest, call: () => Promise<unknown>, done: string, fail: string): Promise<boolean> {
    setWorking(r.puuid);
    try {
      await call();
      notify.success(done, r.gameName || r.name);
      void requestsQ.refetch();
      return true;
    } catch (e) {
      notify.error(fail, errorMessage(e));
      return false;
    } finally {
      setWorking(null);
    }
  }
  const path = (r: FriendRequest) => `${REQUESTS}/${encodeURIComponent(r.puuid)}`;
  // Accepting is what the client does: the request is put back with direction "both".
  const accept = (r: FriendRequest) => answer(r, () => lcu.put(path(r), { ...r, direction: "both" }), t("Friend request accepted"), t("Could not accept the request"));
  const drop = (r: FriendRequest) => answer(r, () => lcu.del(path(r)), r.direction === "in" ? t("Request declined") : t("Request cancelled"), t("Could not update the request"));
  const block = (r: FriendRequest) =>
    answer(
      r,
      async () => {
        await lcu.post("/lol-chat/v1/blocked-players", { puuid: r.puuid, summonerId: players.get(r.puuid)?.summonerId ?? 0, gameName: r.gameName, gameTag: r.tagLine });
        // The client may have taken it off the list by itself.
        await lcu.del(path(r)).catch(() => undefined);
      },
      t("Player blocked"),
      t("Could not block the player"),
    );
  return {
    requestsQ,
    requests,
    working,
    accept,
    drop,
    block,
    iconOf: (r: FriendRequest) => (r.icon > 0 ? r.icon : players.get(r.puuid)?.profileIconId) || undefined,
    /** The player menu for a request, with its own answers in place of "Add Friend". */
    menuOf: (r: FriendRequest, e: { clientX: number; clientY: number }): ActionsAt => ({
      player: { puuid: r.puuid, summonerId: players.get(r.puuid)?.summonerId ?? 0, name: r.gameName || r.name, tag: r.tagLine ?? "", local: false },
      x: e.clientX,
      y: e.clientY,
      request: { incoming: r.direction === "in", accept: () => void accept(r), drop: () => void drop(r) },
    }),
  };
}

/** How the client ends these windows: OK on the lower edge and the round X over the upper right corner. */
export function DialogEnd({ onClose, focus }: { onClose: () => void; /** OK has the focus, so a stray Enter answers nobody. */ focus?: boolean }) {
  return (
    <>
      <div className="flex shrink-0 justify-center">
        <button type="button" autoFocus={focus} className="lol-btn !h-[32px] min-w-[92px] !normal-case !tracking-[0.05em]" onClick={onClose}>
          {t("OK")}
        </button>
      </div>
      <XButton label={t("Close")} size={32} className="!absolute right-[-17px] top-[-17px]" onClick={onClose} />
    </>
  );
}

/** The line under the header. */
export function FriendRequestsRow({ count, onOpen }: { count: number; onOpen: () => void }) {
  // Its number stays while it folds away.
  const [shown, setShown] = useState(count);
  if (count > 0 && shown !== count) setShown(count);
  return (
    <Collapse open={count > 0}>
      <button type="button" data-sound="social" onClick={onOpen} className="group flex h-[44px] w-full items-center justify-between pl-[9px] pr-[10px] text-left transition-colors duration-150 hover:bg-gold-1/10">
        <span className="min-w-0 truncate text-[14px] leading-[20px] tracking-[0.025em] text-gold-3 transition-colors duration-150 group-hover:text-[#fabe0a] group-active:text-gold-4">{t("Friend Requests")}</span>
        <span className="flex h-[16px] min-w-[18px] shrink-0 items-center justify-center rounded-[3px] bg-gold-3 px-[5px] transition-colors duration-150 group-hover:bg-[#fabe0a] group-active:bg-gold-4 text-[12px] font-bold leading-none tabular-nums text-hex-black">{shown}</span>
      </button>
    </Collapse>
  );
}

export function FriendRequestsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { requests, working, accept, drop, block, iconOf, menuOf } = useRequestAnswers(open);
  const incoming = requests.filter((r) => r.direction === "in");
  const [menu, setMenu] = useState<ActionsAt | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [blockFor, setBlockFor] = useState<FriendRequest | null>(null);
  const reduce = useReduceMotion();
  const none = incoming.length === 0;
  // The last one is answered: nothing is left to do here.
  useEffect(() => {
    if (open && none) onClose();
  }, [open, none, onClose]);
  const act = (label: string, icon: ReactNode, onClick: () => void, tone = "hover:text-gold-1") => (
    <button type="button" title={label} aria-label={label} disabled={working !== null} onClick={onClick} className={`flex h-[29px] w-[29px] items-center justify-center text-gold-2 transition-colors duration-150 disabled:opacity-50 ${tone}`}>
      {icon}
    </button>
  );
  return (
    <>
      <Modal open={open} onClose={onClose} label={t("Friend Requests")} className="flex h-[475px] w-[405px] flex-col">
        <h2 className="flex h-[41px] shrink-0 items-center justify-center border-b border-hex-line font-display text-[14px] font-bold tracking-[0.05em] text-gold-1">
          {t("Friend Requests")} ({incoming.length})
        </h2>
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]">
          <AnimatePresence initial={false}>
            {incoming.map((r) => (
              <motion.div
                key={r.puuid}
                layout={reduce ? false : "position"}
                exit={{ opacity: 0, x: -8 }}
                transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
                onContextMenu={(e: MouseEvent) => {
                  e.preventDefault();
                  setMenu(menuOf(r, e));
                }}
                className="flex h-[72px] items-center gap-[10px] pl-[14px] pr-[10px] transition-colors duration-150 hover:bg-grey-4/50"
              >
                <SummonerIcon id={iconOf(r)} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] leading-[16px] text-gold-1">
                    {r.gameName || r.name || t("Unknown player")}
                    {r.tagLine && <span className="text-grey-1"> #{r.tagLine}</span>}
                  </div>
                  <div className="truncate text-[12px] leading-[16px] text-gold-2">{t("Friend Request")}</div>
                </div>
                <div className="flex shrink-0">
                  {act(t("Accept"), working === r.puuid ? <Spinner size={12} /> : <Check size={15} strokeWidth={2.5} />, () => void accept(r))}
                  {act(t("Decline"), <X size={15} strokeWidth={2.5} />, () => void drop(r))}
                  {act(t("Block"), <Ban size={14} strokeWidth={2.5} />, () => setBlockFor(r), "hover:text-loss")}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <DialogEnd onClose={onClose} focus />
      </Modal>
      <PlayerActions at={menu} onClose={closeMenu} onLeave={onClose} />
      <ConfirmDialog
        open={blockFor !== null}
        title={blockFor ? t("Block {name}?", { name: riotId(blockFor) }) : ""}
        name={blockFor ? riotId(blockFor) : undefined}
        confirmLabel={t("Block")}
        danger
        busy={working !== null}
        onCancel={() => setBlockFor(null)}
        onConfirm={() => blockFor && void block(blockFor).then((ok) => ok && setBlockFor(null))}
      >
        <p className="text-[13px] text-grey-1">{t("They can't message you or invite you.")}</p>
      </ConfirmDialog>
    </>
  );
}
