// The client's service status button, between Play and the tabs: there only while Riot has something
// to say (blue news, yellow degraded, red outage or the client closing). It opens the messages under
// it, by itself when it turns red.
//
// Motion: the button pops in while the tabs make room; the messages drop in from under it.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { AnimatePresence, motion } from "framer-motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Pop, useTransition } from "@/components/motion";
import { useEscape } from "@/components/ui";
import { useGameflow } from "@/hooks/useGameflow";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { isTauri, subscribe } from "@/lib/lcu";
import { serviceIncidents, statusColor, statusPage, type ShutdownNotice, type StatusColor, type TickerMessage } from "@/lib/serviceStatus";
import { playSound } from "@/lib/sounds";
import { useConnection } from "@/stores/connection";
import { t, useLang } from "@/i18n";

const MESSAGES = "/lol-service-status/v1/ticker-messages";
const STATUS = "/lol-service-status/v1/lcu-status";
const SHUTDOWN = "/lol-shutdown/v1/notification";
const NAV = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-navigation/global/default";
/** The client waits this long before the messages open by themselves. */
const OPEN_AFTER = 2000;
/** The button's 32 px and the gaps around it, as the client's. */
const ROOM = 37;
const BUSY = ["ChampSelect", "GameStart", "InProgress", "Reconnect"];

interface Source {
  messages?: TickerMessage[];
  shutdown?: ShutdownNotice;
  url?: string;
}

/** Dev app only: one message of each kind and a closing client. Pressed again, it ends. */
export const useStatusSample = create<{ source: Source | null; toggle(): void }>((set) => ({
  source: null,
  toggle: () =>
    set((s) => ({
      source: s.source
        ? null
        : {
            messages: [
              { severity: "info", heading: "Sample news", message: "A planned update starts tonight." },
              { severity: "error", heading: "Sample outage", message: "Ranked queues are closed while we look into a problem." },
              { severity: "warn", heading: "Sample slowdown", message: "Match history may load slowly." },
            ],
            shutdown: { reason: "PlatformMaintenance", countdown: 75 },
            url: "https://status.riotgames.com",
          },
    })),
}));

function useLive(): Source {
  useEffect(() => {
    if (isTauri()) void subscribe(["/lol-service-status", SHUTDOWN]).catch(() => undefined);
  }, []);
  const connected = useConnection((s) => s.status.state === "connected");
  const { data: messages } = useLcuQuery<TickerMessage[]>(MESSAGES, { retry: false, refetchOn: [MESSAGES] });
  const { data: status } = useLcuQuery<{ humanReadableUrl?: string }>(STATUS, { retry: false, refetchOn: [STATUS] });
  const { data: shutdown } = useLcuQuery<ShutdownNotice>(SHUTDOWN, { retry: false, refetchOn: [SHUTDOWN] });
  return connected ? { messages, shutdown, url: status?.humanReadableUrl } : {};
}

/** Seconds until the client closes, counted here between its notices; null when it isn't closing. */
function useClosingIn(notice: ShutdownNotice | undefined): number | null {
  const [left, setLeft] = useState<number | null>(null);
  const seconds = notice?.countdown;
  useEffect(() => {
    if (seconds === undefined) {
      setLeft(null);
      return;
    }
    const end = Date.now() + seconds * 1000;
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [seconds, notice]);
  return left;
}

export function ServiceStatus() {
  useLang();
  const live = useLive();
  const sample = useStatusSample((s) => (import.meta.env.DEV ? s.source : null));
  const source = sample ?? live;
  const { phase } = useGameflow();
  const incidents = serviceIncidents(source.messages, useClosingIn(source.shutdown));
  const shown = incidents.length > 0;
  const color = statusColor(incidents);
  const url = statusPage(source.url);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const slide = useTransition(0.28);

  const change = (next: boolean) => {
    setOpen(next);
    playSound(next ? "statusOpen" : "statusClose");
  };
  const close = useRef(change);
  close.current = change;

  // Red is worth interrupting for, except in champion select or a game: there it opens afterwards.
  const alarm = shown && color === "red";
  const wait = BUSY.includes(phase ?? "");
  const told = useRef(false);
  useEffect(() => {
    if (!alarm) told.current = false;
    if (!alarm || wait || told.current) return;
    const id = window.setTimeout(() => {
      told.current = true;
      setOpen(true);
    }, OPEN_AFTER);
    return () => window.clearTimeout(id);
  }, [alarm, wait]);
  useEffect(() => {
    if (!shown) setOpen(false);
  }, [shown]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close.current(false);
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);
  useEscape(() => change(false), open);

  // The messages keep their text while they fade out.
  const last = useRef(incidents);
  if (shown) last.current = incidents;

  return (
    <AnimatePresence initial={false}>
      {shown && (
        <motion.div
          ref={ref}
          initial={{ width: 0, opacity: 0, scale: 0.8 }}
          animate={{ width: ROOM, opacity: 1, scale: 1 }}
          exit={{ width: 0, opacity: 0, scale: 0.8 }}
          transition={slide}
          className="relative flex shrink-0 items-center"
        >
          <button
            type="button"
            data-sound="none"
            onClick={() => change(!open)}
            aria-expanded={open}
            aria-label={t("Service status")}
            title={open ? undefined : t("Service status")}
            className="group relative ml-[-10px] h-[32px] w-[32px] shrink-0"
          >
            <TickerArt color={color} pressed={open} />
          </button>
          <div className="absolute left-[6px] top-[calc(50%+30px)] z-50 w-[300px] -translate-x-1/2">
            <Pop show={open}>
              <div className="relative border border-[#463714] bg-[#010a13] shadow-[0_8px_30px_rgba(0,0,0,0.85)]">
                <span aria-hidden className="absolute left-1/2 top-[-6px] h-[10px] w-[10px] -translate-x-1/2 rotate-45 border-l border-t border-[#463714] bg-[#010a13]" />
                <div className="max-h-[420px] overflow-y-auto p-[18px] text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
                  {last.current.map((x, i) => (
                    <section key={`${x.severity}${i}`} className="border-t border-[#3c3c41] py-[15px] first:border-t-0 first:pt-0 last:pb-0">
                      {x.heading && <h5 className="mb-[10px] font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] text-[#f0e6d2] [overflow-wrap:anywhere]">{x.heading}</h5>}
                      {x.message && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{x.message}</p>}
                    </section>
                  ))}
                  {url && (
                    <div className="mt-[12px] text-right">
                      <button type="button" onClick={() => void openUrl(url).catch(() => undefined)} className="inline-flex items-center gap-[5px] uppercase tracking-[0.05em] text-[#0596aa] transition-colors duration-150 hover:text-[#cdfafa]">
                        {t("Service status")}
                        <span aria-hidden className="h-[9px] w-[9px] bg-current" style={{ mask: LINK_MASK, WebkitMask: LINK_MASK }} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </Pop>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const LINK_MASK = `url(${NAV}/external-link-mask.png) center / contain no-repeat`;

/** The client's three pictures of the button, laid over each other so they fade, not switch. */
function TickerArt({ color, pressed }: { color: StatusColor; pressed: boolean }) {
  const src = (state: string) => `${NAV}/button-ticker-${color}${state}.png`;
  const layer = "absolute inset-0 h-full w-full transition-opacity duration-150";
  return (
    <>
      <img src={src("")} alt="" draggable={false} className={layer} />
      <img src={src("-hover")} alt="" draggable={false} className={`${layer} ${pressed ? "opacity-0" : "opacity-0 group-hover:opacity-100"}`} />
      <img src={src("-active")} alt="" draggable={false} className={`${layer} ${pressed ? "opacity-100" : "opacity-0 group-active:opacity-100"}`} />
    </>
  );
}
