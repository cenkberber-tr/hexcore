// The client's swap controls in champion select: a round swap button on a teammate's row (one
// click sends the request; with several kinds on offer it opens a small menu first), and the
// request panel under the header: what you'd get and Accept / Decline when a teammate asks,
// "Waiting for …" and Cancel when you asked, then the outcome for a moment.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftRight } from "lucide-react";
import { Spinner } from "@/components/ui";
import { EASE } from "@/components/motion";
import { errorMessage } from "@/lib/format";
import type { ChampSelectAction, ChampSelectPlayer, ChampionSummary } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";
import { OPEN_STATES, type SwapState, type SwapType } from "./swaps";
import { laneName, ROW_H, ROW_TOP } from "./TeamColumn";

const MENU_LABEL: Record<SwapType, string> = {
  CHAMPION: tk("Swap champions with {name}"),
  PICK_ORDER: tk("Swap pick order with {name}"),
  POSITION: tk("Swap positions with {name}"),
};
const TITLE: Record<SwapType, string> = {
  CHAMPION: tk("Champion Swap Request"),
  PICK_ORDER: tk("Pick Order Swap Request"),
  POSITION: tk("Role Swap?"),
};

/** The round swap button at the end of a teammate's row. */
export function SwapButton({ options, name, busy, onRequest }: { options: { type: SwapType; id: number }[]; name: string; busy: boolean; onRequest: (type: SwapType, id: number) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  const send = async (type: SwapType, id: number) => {
    setOpen(false);
    setSending(true);
    try {
      await onRequest(type, id);
    } finally {
      setSending(false);
    }
  };
  const single = options.length === 1 ? options[0]! : null;
  const unavailable = options.length === 0;
  const label = unavailable ? t("Champion not owned") : single ? t(MENU_LABEL[single.type], { name }) : t("Opens the swap menu");
  return (
    <div ref={root} className="relative" onClick={(e) => e.stopPropagation()}>
      <motion.button
        type="button"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: EASE }}
        aria-disabled={unavailable || undefined}
        disabled={busy || sending}
        onClick={() => (unavailable ? undefined : single ? void send(single.type, single.id) : setOpen((o) => !o))}
        title={label}
        aria-label={label}
        className={`flex h-[28px] w-[28px] items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
          unavailable ? "cursor-default border-[#3c3c41] bg-[#1e2328]/70 text-[#5b5a56]" : "border-[#785a28] bg-[#1e2328] text-[#cdbe91] hover:border-[#c8aa6e] hover:text-[#f0e6d2]"
        }`}
      >
        {sending ? <Spinner size={11} /> : <ArrowLeftRight size={13} />}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15, ease: EASE }}
            className="absolute left-0 top-[34px] z-[150] w-max min-w-[200px] border border-[#785a28] bg-[#010a13] py-[4px] shadow-[0_6px_20px_rgba(0,0,0,0.6)]"
          >
            {options.map((o) => (
              <button
                key={o.type}
                type="button"
                onClick={() => void send(o.type, o.id)}
                className="block w-full px-[12px] py-[6px] text-left text-[12px] text-[#a09b8c] transition-colors hover:bg-[#1e2328] hover:text-[#f0e6d2]"
              >
                {t(MENU_LABEL[o.type], { name })}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The request in flight, under the header. */
export function SwapPrompt({
  swaps,
  team,
  actions,
  champs,
  nameOf,
}: {
  swaps: SwapState;
  team: ChampSelectPlayer[];
  actions: ChampSelectAction[];
  champs: Map<number, ChampionSummary> | null;
  nameOf: (p: ChampSelectPlayer) => string;
}) {
  const [busy, setBusy] = useState(false);
  const o = swaps.ongoing;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify.error(t("The swap could not be completed"), errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  let body: React.ReactNode = null;
  if (o) {
    const s = o.swap;
    const other = team.find((p) => p.cellId === s.otherSummonerIndex) ?? team[s.otherSummonerIndex ?? -1];
    const name = (other && (nameOf(other) || (other.championId ? champs?.get(other.championId)?.name : ""))) || t("A teammate");
    const open = OPEN_STATES.has(s.state);
    const received = open && !s.initiatedByLocalPlayer;
    // What you'd get from the swap.
    const pickNo = (() => {
      const myCells = new Set(team.map((p) => p.cellId));
      const picks = actions.filter((a) => a.type === "pick" && myCells.has(a.actorCellId));
      const i = picks.findIndex((a) => a.actorCellId === other?.cellId);
      return i >= 0 ? i + 1 : null;
    })();
    const theirChamp = s.initiatedByLocalPlayer ? s.responderChampionName : s.requesterChampionName;
    const gain =
      o.type === "CHAMPION"
        ? t("You would get {champion}", { champion: theirChamp || (other?.championId ? champs?.get(other.championId)?.name ?? "" : "") })
        : o.type === "PICK_ORDER"
          ? pickNo
            ? t("You would be pick {n}", { n: pickNo })
            : ""
          : t("You would play {lane}", { lane: laneName(other?.assignedPosition) || laneName(s.initiatedByLocalPlayer ? s.responderPosition : s.requesterPosition) });
    const outcome: Record<string, string> = {
      ACCEPTED: tk("Swap accepted"),
      DECLINED: tk("The swap has been declined"),
      CANCELLED: tk("The swap request has been cancelled"),
      BUSY: tk("This player is swapping with someone else"),
    };
    body = (
      <>
        <div className="font-display text-[14px] font-bold uppercase tracking-[0.05em] text-[#f0e6d2]">{t(TITLE[o.type])}</div>
        <div className="mt-[4px] text-[12px] leading-[16px] text-[#a09b8c]">
          {received ? (
            <>
              <span className="font-bold text-[#f0e6d2]">{name}</span> · {gain}
            </>
          ) : open ? (
            t("Waiting for {name} to respond to your swap request...", { name })
          ) : (
            t(outcome[s.state] ?? tk("The swap could not be completed"))
          )}
        </div>
        {open && (
          <div className="mt-[10px] flex justify-center gap-[8px]">
            {received ? (
              <>
                <button type="button" disabled={busy} onClick={() => void run(() => swaps.calls.accept(o.type, s.id))} className="lol-btn h-[28px] px-[16px] text-[12px]">
                  {t("Accept")}
                </button>
                <button type="button" disabled={busy} onClick={() => void run(() => swaps.calls.decline(o.type, s.id))} className="lol-btn-ghost h-[28px] px-[16px] text-[12px]">
                  {t("Decline")}
                </button>
              </>
            ) : (
              <button type="button" disabled={busy} onClick={() => void run(() => swaps.calls.cancel(o.type, s.id))} className="lol-btn-ghost h-[28px] px-[16px] text-[12px]">
                {t("Cancel")}
              </button>
            )}
          </div>
        )}
      </>
    );
  }
  // Beside the other player's row, as in the client.
  const row = o ? Math.max(0, team.findIndex((p) => p.cellId === o.swap.otherSummonerIndex)) : 0;
  return (
    <AnimatePresence>
      {o && (
        <motion.div
          key={`${o.type}-${o.swap.id}`}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -8 }}
          transition={{ duration: 0.2, ease: EASE }}
          style={{ top: ROW_TOP + row * ROW_H + 6 }}
          className="absolute left-[312px] z-40 w-[300px] border border-[#785a28] bg-[#010a13]/95 px-[16px] py-[12px] text-center shadow-[0_8px_30px_rgba(0,0,0,0.7)]"
        >
          {body}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Sends a request, with the client's error when it fails. */
export async function requestSwap(swaps: SwapState, type: SwapType, id: number) {
  try {
    await swaps.calls.request(type, id);
  } catch (e) {
    notify.error(t("Could not request the swap"), errorMessage(e));
  }
}

/** Swap buttons need the row's local player out of them. */
export function swapOptionsFor(swaps: SwapState, cellId: number, local: number) {
  return cellId === local ? [] : (swaps.available.get(cellId) ?? []);
}
