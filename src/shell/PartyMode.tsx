// Rose's party mode in the social column, where Rose's own plugin puts it in the client: a button
// before "Add friend", there only while Hexcore is connected to Rose, and its window (lib/roseParty).
//
// Motion: the button grows in and out with Rose; the window grows as party mode is turned on, and
// friends slide in and out of the list.
import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { Modal } from "@/components/Modal";
import { AutoHeight, DURATION, EASE, useReduceMotion, useTransition } from "@/components/motion";
import { Spinner } from "@/components/ui";
import { useRoseStatus } from "@/lib/rose";
import { addPartyFriend, cleanCode, removePartyFriend, switchParty, useRoseParty, useRosePartyWatch, type PartyPeer } from "@/lib/roseParty";
import { notify } from "@/stores/notifications";
import { t } from "@/i18n";

/** A player in a filled circle. */
const Mark = () => (
  <svg viewBox="0 0 18 18" className="h-[18px] w-[18px]" fill="currentColor" fillRule="evenodd" aria-hidden>
    <path d="M9 1a8 8 0 1 0 0 16A8 8 0 0 0 9 1Zm0 2.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2Zm0 6.7c2.2 0 4.5 1.05 4.9 2.7A6.2 6.2 0 0 1 9 15.3 6.2 6.2 0 0 1 4.1 13c.4-1.65 2.7-2.7 4.9-2.7Z" />
  </svg>
);

/** `className`: the header's own buttons'. */
export function PartyModeButton({ className }: { className: string }) {
  useRosePartyWatch();
  const { connected } = useRoseStatus();
  const enabled = useRoseParty((s) => s.enabled);
  const linked = useRoseParty((s) => s.peers.some((p) => p.state === "connected"));
  const [open, setOpen] = useState(false);
  const grow = useTransition(DURATION.size);
  useEffect(() => {
    if (!connected) setOpen(false);
  }, [connected]);
  return (
    <>
      <AnimatePresence initial={false}>
        {connected && (
          <motion.span key="party" initial={{ width: 0, opacity: 0 }} animate={{ width: 30, opacity: 1 }} exit={{ width: 0, opacity: 0 }} transition={grow} className="flex overflow-hidden">
            <button type="button" className={`${className} shrink-0 ${linked ? "!text-[#4ade80]" : enabled ? "!text-[#0acbe6]" : ""}`} onClick={() => setOpen(true)} title={t("Party mode")} aria-label={t("Party mode")}>
              <Mark />
            </button>
          </motion.span>
        )}
      </AnimatePresence>
      <PartyModeDialog open={open && connected} onClose={() => setOpen(false)} />
    </>
  );
}

const HEAD = "font-display text-[12px] font-bold uppercase leading-[16px] tracking-[0.075em] text-gold-1";

function Said({ note }: { note: { text: string; bad: boolean } | null }) {
  return note && <p className={`mt-[7px] text-[12px] leading-[16px] ${note.bad ? "text-[#e84057]" : "text-[#0acbe6]"}`}>{note.text}</p>;
}

function PartyModeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { enabled, reconnecting, token, peers, pending, switchNote, addNote } = useRoseParty();
  const [code, setCode] = useState("");
  const connected = peers.filter((p) => p.state === "connected").length;

  const copy = () =>
    void navigator.clipboard
      .writeText(token)
      .then(() => notify.success(t("Copied to the clipboard"), t("Send the code to the friends you play with.")))
      .catch(() => notify.error(t("Couldn't access the clipboard")));
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (cleanCode(code) && !pending) addPartyFriend(code);
  };
  // It stays in the box when it didn't work, to be tried again.
  useEffect(() => {
    if (addNote && !addNote.bad) setCode("");
  }, [addNote]);

  const switching = pending === "enable" || pending === "disable";
  return (
    <Modal open={open} onClose={onClose} label={t("Party mode")} className="w-[420px]">
      <button type="button" onClick={onClose} aria-label={t("Close")} className="absolute right-[12px] top-[12px] z-10 text-grey-1 transition-colors duration-150 hover:text-gold-1">
        <X size={18} />
      </button>
      <div className="px-[20px] pb-[18px] pt-[16px]">
        <header className="text-center">
          <h2 className="font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">{t("Party mode")}</h2>
          <p className={`text-[12px] leading-[16px] transition-colors duration-150 ${!enabled ? "text-[#5b5a56]" : reconnecting ? "text-gold-2" : "text-[#0acbe6]"}`}>{!enabled ? t("Offline") : reconnecting ? t("Reconnecting…") : t("Online")}</p>
        </header>
        <p className="mt-[8px] text-[12px] leading-[16px] text-[#a09b8c]">{t("Share your skins with friends in the same game. Send them your code or paste theirs: everyone linked to the party sees each other's.")}</p>
        <button type="button" className={`${enabled ? "lol-btn-ghost" : "lol-btn"} mt-[14px] w-full`} disabled={pending !== null} onClick={() => switchParty(!enabled)}>
          {switching && <Spinner size={13} />}
          {pending === "enable" ? t("Turning on…") : pending === "disable" ? t("Turning off…") : enabled ? t("Turn party mode off") : t("Turn party mode on")}
        </button>
        <Said note={switchNote} />
        <AutoHeight>
          {enabled && (
            <div className="pt-[16px]">
              <h3 className={HEAD}>{t("Your party code")}</h3>
              <div className="mt-[8px] flex gap-[8px]">
                <input readOnly value={token} placeholder={t("Getting your code…")} onFocus={(e) => e.target.select()} aria-label={t("Your party code")} className="lol-input h-[34px] min-w-0 flex-1 truncate font-mono text-[11px]" />
                <button type="button" className="lol-btn-ghost !h-[34px] w-[92px] shrink-0 !px-0" disabled={!token} onClick={copy}>
                  {t("Copy")}
                </button>
              </div>
              <h3 className={`${HEAD} mt-[16px]`}>{t("Add friend")}</h3>
              <form className="mt-[8px] flex gap-[8px]" onSubmit={add}>
                <input value={code} onChange={(e) => setCode(e.target.value)} disabled={pending !== null} placeholder={t("Paste your friend's code here")} aria-label={t("Your friend's code")} className="lol-input h-[34px] min-w-0 flex-1 text-[12px]" />
                <button type="submit" className="lol-btn-ghost !h-[34px] w-[92px] shrink-0 !px-0" disabled={pending !== null || !cleanCode(code)}>
                  {pending === "add-peer" ? <Spinner size={13} /> : t("Add")}
                </button>
              </form>
              <Said note={pending === "add-peer" ? { text: t("Connecting to your friend…"), bad: false } : addNote} />
              <h3 className={`${HEAD} mt-[16px]`}>
                {t("Connected friends")} ({connected})
              </h3>
              <div className="mt-[6px] max-h-[184px] min-h-[46px] overflow-y-auto overflow-x-hidden">
                {peers.length === 0 ? <p className="pt-[14px] text-center text-[12px] leading-[16px] text-[#5b5a56]">{t("No friends connected yet")}</p> : <Peers peers={peers} />}
              </div>
            </div>
          )}
        </AutoHeight>
        <div className="mt-[16px] flex justify-center">
          <button type="button" className="lol-btn min-w-[120px]" onClick={onClose}>
            {t("OK")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Peers({ peers }: { peers: PartyPeer[] }) {
  const reduce = useReduceMotion();
  const said = (p: PartyPeer) => (p.state === "waiting" ? t("Waiting for your friend") : p.state === "reconnecting" ? t("Reconnecting…") : p.state === "disconnected" ? t("Disconnected") : p.inLobby ? t("In lobby") : t("Connected"));
  return (
    <AnimatePresence initial={false}>
      {peers.map((p) => (
        <motion.div
          key={p.id}
          layout={reduce ? false : "position"}
          initial={{ opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
          className="flex h-[46px] items-center gap-[10px] border-b border-hex-line px-[4px] last:border-0"
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] leading-[17px] text-gold-1">{(p.state !== "waiting" && p.name) || t("Friend")}</div>
            <div className={`truncate text-[11px] leading-[14px] ${p.state === "connected" ? "text-[#0acbe6]" : "text-[#a09b8c]"}`}>{said(p)}</div>
          </div>
          <button
            type="button"
            onClick={() => removePartyFriend(p.id)}
            title={t("Remove from your party")}
            aria-label={t("Remove from your party")}
            className="flex h-[26px] w-[26px] shrink-0 items-center justify-center border border-[#3c3c41] text-[#a09b8c] transition-colors duration-150 hover:border-[#e84057]/70 hover:bg-[#e84057]/15 hover:text-[#e84057]"
          >
            <X size={13} />
          </button>
        </motion.div>
      ))}
    </AnimatePresence>
  );
}
