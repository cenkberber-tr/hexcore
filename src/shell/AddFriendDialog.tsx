// "Add Friend" from the social column's header, like the client's: a Riot ID box and Send, then
// the requests waiting on either side (received ones to accept or decline, sent ones to cancel).
// On top of the client's, the box completes names as you type: players you have met, the
// client's own name lookup and OP.GG's (RiotIdInput), friends left out.
//
// Motion: the dialog is the shared Modal; requests slide in and out of their list.

import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, UserPlus, X } from "lucide-react";
import { SummonerIcon } from "@/components/league";
import { Modal } from "@/components/Modal";
import { EASE, useReduceMotion } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { RiotIdInput } from "@/features/lookup/RiotIdInput";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { errorMessage } from "@/lib/format";
import { lcu, LcuError } from "@/lib/lcu";
import type { FriendRequest } from "@/lib/types";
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
      <div className="min-w-0 flex-1 truncate text-[13px] text-[#f0e6d2]">
        {r.gameName || r.name || t("Unknown player")}
        {r.tagLine && <span className="text-[#a09b8c]">#{r.tagLine}</span>}
      </div>
      {r.direction === "in" && (
        <button
          type="button"
          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center border border-[#0ac8b9]/60 text-[#0ac8b9] transition-colors duration-150 hover:bg-[#0ac8b9]/15 disabled:opacity-50"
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

  const group = (title: string, list: FriendRequest[]) => (
    <div>
      <div className="flex h-[30px] items-center border-b border-hex-line bg-[#1e2328]/60 px-[14px] font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[#a09b8c]">
        {title} ({list.length})
      </div>
      <AnimatePresence initial={false}>{list.map(row)}</AnimatePresence>
    </div>
  );

  return (
    <Modal open={open} onClose={onClose} label={t("Add friend")} className="w-[460px] max-w-[calc(100vw-32px)]">
      <div className="px-6 pb-5 pt-6">
        <h3 className="lol-title text-center text-[18px]">{t("Add friend")}</h3>
        <div className="lol-divider mx-auto my-4 w-40" />
        <p className="mb-3 text-center text-[12px] text-[#a09b8c]">{t("Type a Riot ID with its tag. Names complete as you type.")}</p>
        <form onSubmit={(e) => void send(e)} className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <RiotIdInput value={riotId} onChange={setRiotId} onPick={(id) => setRiotId(id)} recent={[]} placeholder={t("Name#TAG")} skipFriends />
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
      <div className="max-h-[260px] overflow-y-auto border-t border-gold-5 [scrollbar-gutter:stable]">
        {requests.length === 0 ? (
          <div className="flex h-[56px] items-center justify-center gap-2 text-[12px] text-[#5b5a56]">
            <UserPlus size={14} /> {t("No pending requests.")}
          </div>
        ) : (
          <>
            {incoming.length > 0 && group(t("Received"), incoming)}
            {outgoing.length > 0 && group(t("Sent"), outgoing)}
          </>
        )}
      </div>
      <div className="flex justify-center border-t border-gold-5 bg-hex-bg px-6 py-4">
        <button type="button" className="lol-btn-ghost" onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    </Modal>
  );
}
