// The client's swap controls in champion select: a round swap button on a teammate's row (one
// click sends the request; with several kinds on offer it opens a small menu first), and the
// box of the request in flight over the other player's row, then its outcome for a moment.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftRight, Hourglass } from "lucide-react";
import { Spinner } from "@/components/ui";
import { EASE, useReduceMotion } from "@/components/motion";
import { Rich } from "@/features/profile/challenges/parts";
import { errorMessage } from "@/lib/format";
import type { ChampSelectPlayer, ChampionSummary } from "@/lib/types";
import { notify } from "@/stores/notifications";
import { t, tk } from "@/i18n";
import { OPEN_STATES, swapPartner, type SwapState, type SwapType } from "./swaps";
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

const OUTCOME: Record<string, string> = {
  DECLINED: tk("The swap has been declined"),
  CANCELLED: tk("The swap request has been cancelled"),
  BUSY: tk("This player is swapping with someone else"),
};

/** The round swap button at the end of a teammate's row. */
export function SwapButton({ options, name, busy, closed, later, onRequest }: { /** Trading opens later: a click waits for it (tradeQueue.ts). `early` is the setting for that. */ later?: { queued: boolean; early: boolean; onToggle: () => void }; /** Nobody can swap just now, whatever they own. */ closed?: boolean; options: { type: SwapType; id: number }[]; name: string; busy: boolean; onRequest: (type: SwapType, id: number) => Promise<void> }) {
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
  const queued = !!later?.queued;
  const label = later
    ? queued
      ? t("Queued: the swap request is sent as soon as the client allows it. Click to cancel.")
      : later.early
        ? t("Opens once everyone has picked. Click to queue the swap request.")
        : `${t("Opens once everyone has picked.")}\n${t("Queue cards and swaps is off in Settings › Champion select.")}`
    : unavailable ? (closed ? t("You can't swap right now.") : t("Champion not owned")) : single ? t(MENU_LABEL[single.type], { name }) : t("Opens the swap menu");
  return (
    <div ref={root} className="relative" onClick={(e) => e.stopPropagation()}>
      <motion.button
        type="button"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: EASE }}
        aria-disabled={(later ? !later.early : unavailable) || undefined}
        aria-pressed={later ? queued : undefined}
        data-sound={!later && single ? "swapAsk" : undefined}
        disabled={busy || sending}
        onClick={() => (later ? later.early && later.onToggle() : unavailable ? undefined : single ? void send(single.type, single.id) : setOpen((o) => !o))}
        title={label}
        aria-label={label}
        className={`flex h-[28px] w-[28px] items-center justify-center rounded-full border transition-colors disabled:opacity-50 ${
          queued
            ? "border-teal-2 bg-grey-4 text-teal-1 shadow-[0_0_10px_rgb(var(--teal-2)/0.65)]"
            : later?.early
              ? "border-grey-3 bg-grey-4/70 text-grey-2 hover:border-grey-2 hover:text-grey-1"
              : unavailable ? "cursor-default border-grey-3 bg-grey-4/70 text-grey-2" : "border-gold-4 bg-grey-4 text-gold-soft hover:border-gold-2 hover:text-gold-1"
        }`}
      >
        {sending ? <Spinner size={11} /> : queued ? <Hourglass size={13} className="animate-pulse" /> : <ArrowLeftRight size={13} />}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: EASE }}
            className="absolute left-0 top-[34px] z-[150] w-max min-w-[200px] border border-gold-4 bg-hex-black py-[4px] shadow-[0_6px_20px_rgba(0,0,0,0.6)]"
          >
            {options.map((o) => (
              <button
                key={o.type}
                type="button"
                data-sound="swapAsk"
                onClick={() => void send(o.type, o.id)}
                className="block w-full px-[12px] py-[6px] text-left text-[12px] text-grey-1 transition-colors hover:bg-grey-4 hover:text-gold-1"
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

const CLIENT = "https://raw.communitydragon.org/latest/plugins";
const mask = (url: string, size = "contain") => ({ mask: `url(${url}) center / ${size} no-repeat`, WebkitMask: `url(${url}) center / ${size} no-repeat` });
const CHECK = `${CLIENT}/rcp-fe-lol-static-assets/global/default/images/check_mask.png`;
const CROSS = `${CLIENT}/rcp-fe-lol-uikit/global/default/images/x-icon.png`;
const LANE_ICON = (lane: string) => `${CLIENT}/rcp-fe-lol-champ-select/global/default/svg/position-${lane}.svg`;
const LANES = ["top", "jungle", "middle", "bottom", "utility"];

function PromptButton({ icon, label, disabled, onClick }: { icon: string; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} className="lol-btn h-[40px] w-[120px] !gap-[10px] !px-0">
      <span aria-hidden className="block h-[18px] w-[15px] bg-current" style={mask(icon, "15px")} />
      {label}
    </button>
  );
}

/**
 * The request in flight: the client's box (swap-dialog-component), over the other player's row beside
 * their portrait. Asked by you: what for and Cancel, to the left. Asked by a teammate: a title, what
 * you'd get (a role with its icon over it) and Accept / Decline, in the middle. A line below runs out with the request.
 */
export function SwapPrompt({
  swaps,
  team,
  champs,
}: {
  swaps: SwapState;
  team: ChampSelectPlayer[];
  champs: Map<number, ChampionSummary> | null;
}) {
  const [busy, setBusy] = useState(false);
  const reduce = useReduceMotion();
  // An accepted one closes at once, as in the client: the swap itself shows.
  const o = swaps.ongoing?.swap.state === "ACCEPTED" ? null : swaps.ongoing;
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
  // Beside the other player's row.
  const place = o ? swapPartner(team, o.swap) : -1;
  if (o) {
    const s = o.swap;
    const other = team[place];
    const open = OPEN_STATES.has(s.state);
    const ours = !!s.initiatedByLocalPlayer;
    const champion = (ours ? s.responderChampionName : s.requesterChampionName) || (other?.championId ? champs?.get(other.championId)?.name : "") || "";
    const lane = ((ours ? s.responderPosition : s.requesterPosition) || other?.assignedPosition || "").toLowerCase();
    // The client counts the pick by the place in the team.
    const pick = place + 1;
    const text = open
      ? o.type === "PICK_ORDER"
        ? ours
          ? t("Waiting for a response to your swap request for pick <b>{n}</b>", { n: pick })
          : t("You would be pick <b>{n}</b>", { n: pick })
        : ours
          ? t("Waiting for a response to your swap request for <b>{what}</b>", { what: o.type === "CHAMPION" ? champion : laneName(lane) })
          : o.type === "CHAMPION"
            ? t("You would get <b>{champion}</b>", { champion })
            : `<b>${laneName(lane)}</b>`
      : t(OUTCOME[s.state] ?? tk("The swap could not be completed"));
    body = (
      <>
        <div className={`flex flex-col p-[15px] text-[14px] leading-[16px] tracking-[0.025em] text-grey-1 ${ours && open ? "items-start" : "items-center text-center"}`}>
          {!ours && s.state !== "CANCELLED" && <div className="mb-[14px] font-bold text-gold-3">{t(TITLE[o.type])}</div>}
          {open && !ours && o.type === "POSITION" && LANES.includes(lane) && <span aria-hidden className="mb-[10px] block h-[40px] w-[40px] bg-gold-3" style={mask(LANE_ICON(lane))} />}
          <div>
            <Rich text={text} className="font-bold text-gold-3" />
          </div>
          {open && (
            <div className="mt-[14px] flex gap-[10px]">
              {ours ? (
                <PromptButton icon={CROSS} label={t("Cancel##swap")} disabled={busy} onClick={() => void run(() => swaps.calls.cancel(o.type, s.id))} />
              ) : (
                <>
                  <PromptButton icon={CHECK} label={t("Accept")} disabled={busy} onClick={() => void run(() => swaps.calls.accept(o.type, s.id))} />
                  <PromptButton icon={CROSS} label={t("Decline")} disabled={busy} onClick={() => void run(() => swaps.calls.decline(o.type, s.id))} />
                </>
              )}
            </div>
          )}
        </div>
        {open && !reduce && (
          <div aria-hidden className="h-[5px] w-full bg-teal-5">
            <div className="swap-timer h-full w-full origin-left" />
          </div>
        )}
      </>
    );
  }
  return (
    <AnimatePresence>
      {o && (
        <motion.div
          key={`${o.type}-${o.swap.id}`}
          role="dialog"
          aria-label={t(TITLE[o.type])}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE }}
          style={{ top: ROW_TOP + Math.max(0, place) * ROW_H - 21 }}
          className="absolute left-[138px] z-40 w-[300px] border-2 border-gold-5 bg-hex-black shadow-[0_0_10px_1px_rgba(0,0,0,0.5)]"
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
