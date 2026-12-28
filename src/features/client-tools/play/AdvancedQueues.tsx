// Every queue in one list, with what the client says about each.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Play, Search, X } from "lucide-react";
import { Checkbox, Spinner, useEscape } from "@/components/ui";
import { errorMessage } from "@/lib/format";
import { lcu } from "@/lib/lcu";
import { notify } from "@/stores/notifications";
import { useLobbySetup } from "@/stores/lobbySetup";
import { t } from "@/i18n";
import { fold } from "@/lib/searchText";
import { type QueueInfo, isTft, modeLabel, queuePlace } from "@/features/client-tools/play/queueInfo";

/** Availability badge colors for live LCU queues in the Advanced Queue ID panel. */
function availabilityTone(status: string | undefined): string {
  if (status === "Available") return "border-teal-4/60 bg-teal-5/30 text-teal-1";
  if (status === "DoesntMeetRequirements") return "border-gold-4/60 bg-gold-6/30 text-gold-2";
  return "border-hex-line bg-hex-black/60 text-grey-faint";
}
function availabilityLabel(status: string | undefined): string {
  if (status === "Available") return t("Available");
  if (status === "PlatformDisabled") return t("Disabled");
  if (status === "DoesntMeetRequirements") return t("Restricted");
  return status || t("Unknown");
}
/** Advanced tab: open any lobby by numeric Queue ID with portaled searchable autocomplete & quick-select list. */
export function AdvancedQueuePanel({
  queues,
  names,
}: {
  queues: QueueInfo[] | undefined;
  names: Map<number, { name: string; description: string }> | null | undefined;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);

  const inputWrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const queueLabel = (q: QueueInfo) =>
    names?.get(q.id)?.description || names?.get(q.id)?.name || q.description || q.name || `${modeLabel(q.gameMode) || q.gameMode} #${q.id}`;

  const sortedQueues = useMemo(() => {
    // Hexcore is for League itself: no Teamfight Tactics, no Classic (JADE) queues.
    const list = (queues ?? []).filter((q) => q.id > 0 && !isTft(q) && q.gameMode !== "JADE" && q.gameSelectModeGroup !== "kJade");
    return [...list].sort((a, b) => {
      const aAvail = a.queueAvailability === "Available" ? 0 : 1;
      const bAvail = b.queueAvailability === "Available" ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return a.id - b.id;
    });
  }, [queues]);

  const trimmed = query.trim();
  const numericId = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
  const exactMatch = numericId !== null ? sortedQueues.find((q) => q.id === numericId) : undefined;

  // One search for the box, the counts and the quick-select list: ID, name, description, mode code or readable mode.
  const matching = useMemo(() => {
    const term = fold(trimmed);
    if (!term) return sortedQueues;
    return sortedQueues.filter((q) =>
      [String(q.id), queueLabel(q), q.name, q.description, q.gameMode, queuePlace(q)].some((x) => fold(x ?? "").includes(term)),
    );
  }, [sortedQueues, trimmed, names]);

  const suggestions = useMemo(() => matching.slice(0, trimmed ? 16 : 12), [matching, trimmed]);
  const quickAll = useMemo(() => (onlyAvailable ? matching.filter((q) => q.queueAvailability === "Available") : matching), [matching, onlyAvailable]);
  // The list grows on the page (no scroll box inside it), a page at a time.
  const PAGE = 24;
  const [shown, setShown] = useState(PAGE);
  const [shownFor, setShownFor] = useState("");
  const listKey = `${trimmed}|${onlyAvailable}`;
  if (shownFor !== listKey) {
    setShownFor(listKey);
    setShown(PAGE);
  }
  const quickList = quickAll.slice(0, shown);

  useEscape(() => {
    setOpen(false);
    inputRef.current?.focus();
  }, open);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const anchor = inputWrapRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    setPos({
      left: rect.left,
      top: rect.bottom + 4,
      width: rect.width,
    });
  }, [open, query, suggestions.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (inputWrapRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popRef.current && (target === popRef.current || popRef.current.contains(target))) return;
      setOpen(false);
    };
    const closeResize = () => setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", closeResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", closeResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  async function openByQueueId(id: number, labelText?: string) {
    if (!Number.isInteger(id) || id <= 0 || busyId !== null) return;
    setBusyId(id);
    setOpen(false);
    try {
      const body = { queueId: id };
      await lcu.post("/lol-lobby/v2/lobby", body);
      const q = sortedQueues.find((x) => x.id === id);
      const finalLabel = labelText || (q ? queueLabel(q) : t("Queue #{id}", { id }));
      useLobbySetup.getState().setLastLobby({ label: finalLabel, body });
      notify.success(t("Lobby created"), `${finalLabel} (#${id})`);
    } catch (e) {
      notify.error(t("Could not create lobby"), errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  function handleSubmit() {
    if (numericId !== null && numericId > 0) {
      void openByQueueId(numericId, exactMatch ? queueLabel(exactMatch) : undefined);
      return;
    }
    const picked = suggestions[activeIndex] ?? suggestions[0];
    if (picked) {
      setQuery(String(picked.id));
      void openByQueueId(picked.id, queueLabel(picked));
    }
  }

  return (
    <div className="flex flex-col">
      <h2 className="font-display text-[18px] font-bold uppercase leading-[24px] tracking-[0.05em] text-gold-1">{t("Open lobby by Queue ID")}</h2>
      <p className="mt-[4px] text-[13px] leading-[18px] text-grey-1">
        {t("Enter any numeric Queue ID (including hidden or rotating queues) or search live client queues by name, mode, or ID.")}
      </p>
      <div className="mt-[14px] flex flex-col gap-[10px] border-b border-gold-4/60 pb-[16px]">
        <div className="flex flex-wrap items-center gap-[12px]">
          <div ref={inputWrapRef} className="relative min-w-[260px] flex-1">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-grey-2" />
            <input
              ref={inputRef}
              type="text"
              className="lol-input w-full pl-9 pr-8"
              placeholder={t("Queue ID, name, description, or gameMode (e.g. 420, ARAM, CHERRY)...")}
              value={query}
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setOpen(true);
                  setActiveIndex((i) => (suggestions.length ? (i + 1) % suggestions.length : 0));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setOpen(true);
                  setActiveIndex((i) => (suggestions.length ? (i - 1 + suggestions.length) % suggestions.length : 0));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (open && suggestions[activeIndex] && numericId === null) {
                    const picked = suggestions[activeIndex]!;
                    setQuery(String(picked.id));
                    setOpen(false);
                  } else {
                    handleSubmit();
                  }
                }
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(0);
                  inputRef.current?.focus();
                }}
                aria-label={t("Clear")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-grey-2 hover:text-gold-1"
              >
                <X size={13} />
              </button>
            )}

            {open &&
              pos &&
              suggestions.length > 0 &&
              createPortal(
                <div
                  ref={popRef}
                  style={{ left: pos.left, top: pos.top, width: pos.width }}
                  className="fixed z-[120] max-h-[300px] overflow-y-auto border border-gold-4/70 bg-hex-black/95 shadow-2xl shadow-black/90"
                >
                  {suggestions.map((q, idx) => {
                    const highlighted = idx === activeIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setQuery(String(q.id));
                          setOpen(false);
                        }}
                        className={`flex w-full items-center gap-2.5 border-b border-hex-line px-3 py-2 text-left text-[12px] last:border-0 ${
                          highlighted ? "bg-gold-6/35 text-gold-1" : "text-grey-1 hover:bg-hex-raised/60"
                        }`}
                      >
                        <span className="shrink-0 border border-gold-5/60 bg-gold-6/25 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-gold-1">
                          #{q.id}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{queueLabel(q)}</span>
                        <span className="shrink-0 border border-hex-line bg-hex-panel/80 px-1.5 py-0.5 text-[10px] text-grey-muted" title={q.gameMode}>
                          {queuePlace(q) || q.gameMode}
                        </span>
                        <span className={`shrink-0 border px-1.5 py-0.5 text-[10px] ${availabilityTone(q.queueAvailability)}`}>
                          {availabilityLabel(q.queueAvailability)}
                        </span>
                      </button>
                    );
                  })}
                </div>,
                document.body,
              )}
          </div>

          <button
            type="button"
            disabled={busyId !== null || (numericId === null && suggestions.length === 0)}
            onClick={handleSubmit}
            className="lol-btn-play h-9 min-w-[160px] text-[12px]"
          >
            {busyId !== null ? (
              <Spinner size={13} />
            ) : (
              <>
                <Play size={12} /> {t("Open lobby")}
              </>
            )}
          </button>
        </div>

        {numericId !== null && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-grey-muted">
            <span className="border border-gold-5/60 bg-gold-6/20 px-1.5 py-0.5 font-mono text-gold-1">#{numericId}</span>
            {exactMatch ? (
              <>
                <span className="text-gold-1">{queueLabel(exactMatch)}</span>
                <span className="border border-hex-line px-1.5 py-0.5 text-[10px]" title={exactMatch.gameMode}>{queuePlace(exactMatch) || exactMatch.gameMode}</span>
                <span className={`border px-1.5 py-0.5 text-[10px] ${availabilityTone(exactMatch.queueAvailability)}`}>
                  {availabilityLabel(exactMatch.queueAvailability)}
                </span>
              </>
            ) : (
              <span>{t("Custom or unlisted Queue ID — will send directly to LCU.")}</span>
            )}
          </div>
        )}
      </div>

      <div className="mt-[12px] flex flex-col">
        <div className="mb-[4px] flex h-[32px] items-center justify-between gap-2">
          <span className="text-[12px] font-bold uppercase tracking-[0.075em] text-gold-soft">{t("Queues ({n})", { n: quickAll.length })}</span>
          <Checkbox checked={!onlyAvailable} onChange={(v) => setOnlyAvailable(!v)} label={t("Show closed queues too")} />
        </div>

        {!queues ? (
          <div className="flex h-36 items-center justify-center">
            <Spinner size={20} />
          </div>
        ) : quickList.length === 0 ? (
          <div className="border border-hex-line bg-hex-black/30 p-6 text-center text-[12px] text-grey-faint">
            {t("No matching queues found.")}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-[28px]">
            {quickList.map((q) => {
              const lbl = queueLabel(q);
              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void openByQueueId(q.id, lbl)}
                  title={`${t("Open lobby")}: ${lbl} (#${q.id} · ${q.gameMode})`}
                  className="group flex h-[46px] items-center gap-[12px] border-b border-gold-5/40 px-[8px] text-left transition-colors duration-150 hover:bg-grey-4/60 disabled:cursor-default"
                >
                  <span className="w-[44px] shrink-0 text-[13px] tabular-nums text-gold-soft">{q.id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] leading-[18px] text-gold-1">{lbl}</span>
                    <span className="block truncate text-[12px] leading-[15px] text-grey-1">
                      {queuePlace(q) || q.gameMode}
                      {/* Only what keeps a queue from opening is worth a word. */}
                      {q.queueAvailability !== "Available" && <span className="text-gold-3"> · {availabilityLabel(q.queueAvailability)}</span>}
                    </span>
                  </span>
                  <span className="flex w-[18px] shrink-0 justify-center text-gold-2 opacity-50 transition-opacity duration-150 group-hover:opacity-100">{busyId === q.id ? <Spinner size={12} /> : <Play size={13} />}</span>
                </button>
              );
            })}
          </div>
        )}
        {quickAll.length > quickList.length && (
          <button type="button" className="lol-btn-ghost lol-btn-sm mt-[14px] self-center" onClick={() => setShown((n) => n + PAGE)}>
            {t("Show {n} more", { n: Math.min(PAGE, quickAll.length - quickList.length) })}
          </button>
        )}
      </div>
    </div>
  );
}
