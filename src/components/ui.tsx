import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ImgHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePageActive } from "./PageActive";
import { english, withEnglishName } from "@/components/EnglishWords";
import { Modal } from "@/components/Modal";
import { motion, PresenceContext } from "framer-motion";
import { AlertTriangle, Check, ChevronDown, Info, Lock } from "lucide-react";
import { clientCopyUrl } from "@/lib/assets";
import { isTauri } from "@/lib/lcu";
import { useConnection } from "@/stores/connection";
import { t } from "@/i18n";

/* ---------------------------------------------------------------- */
/* Layout primitives                                                 */
/* ---------------------------------------------------------------- */

/** `badge`: a short tag next to the title (e.g. "Beta"). */
/**
 * A page's intro line and its actions. There is no big title: like the client,
 * the page is named by its top tab and sub-tab. `title` and `badge` are kept
 * for the screen reader and for pages that still pass them.
 */
export function PageHeader({ title, subtitle, actions, badge }: { title: string; subtitle?: string; actions?: ReactNode; badge?: string }) {
  if (!subtitle && !actions) return <h1 className="sr-only">{english(title)}</h1>;
  return (
    // Actions wrap under the intro when the window is too narrow, instead of running off the edge.
    <header className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 className="sr-only">{english(title)}</h1>
      <div className="flex min-w-0 items-center gap-2">
        {badge && <span className="lol-chip border-gold-4 text-gold-2">{badge}</span>}
        {subtitle && <p className="text-[12px] text-grey-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({
  title,
  actions,
  children,
  className = "",
  bodyClassName = "p-4",
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`lol-panel flex flex-col ${className}`}>
      {title !== undefined && (
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-hex-line px-4">
          <h2 className="lol-eyebrow">{english(title)}</h2>
          {actions}
        </div>
      )}
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** A part of a page without a box: its heading over a line, then what belongs to it. */
export function Section({ title, actions, children, className = "", bodyClassName = "" }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={`flex flex-col ${className}`}>
      <div className="mb-[12px] flex h-[34px] shrink-0 items-center justify-between gap-3 border-b border-gold-5/60">
        <h2 className="font-display text-[14px] font-bold uppercase tracking-[0.05em] text-gold-1">{english(title)}</h2>
        {actions}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, accent }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.08em] text-grey-faint">{label}</div>
      <div className={`mt-1 text-[15px] font-semibold leading-snug ${accent ? "text-gold-2" : "text-gold-1"}`}>{value}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Feedback                                                          */
/* ---------------------------------------------------------------- */

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin-slow rounded-full border-2 border-gold-5 border-t-gold-2"
      style={{ width: size, height: size }}
      aria-label={t("Loading")}
    />
  );
}

export function EmptyState({ icon, title, detail, action }: { icon?: ReactNode; title: string; detail?: string; action?: ReactNode }) {
  return (
    <div className="flex h-full min-h-[140px] flex-col items-center justify-center gap-2 px-6 text-center">
      {icon && <div className="text-gold-4">{icon}</div>}
      <div className="font-display text-[13px] font-bold uppercase tracking-client text-grey-1">{title}</div>
      {detail && <p className="max-w-md text-[12px] text-grey-faint">{detail}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 border border-loss/40 bg-loss/10 px-3 py-2 text-[12px] text-[#f2c4c4]">
      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
      <span className="break-all">{message}</span>
    </div>
  );
}

/** Marks features that only exist locally / are not applied to the real client. */
export function Notice({ kind = "info", children }: { kind?: "info" | "preview"; children: ReactNode }) {
  const Icon = kind === "preview" ? Lock : Info;
  return (
    <div className="flex items-start gap-2 border border-teal-4/60 bg-teal-5/30 px-3 py-2 text-[12px] text-teal-1/80">
      <Icon size={14} className="mt-0.5 shrink-0 text-teal-2" />
      <div>{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Images                                                            */
/* ---------------------------------------------------------------- */

const RETRY_MS = [4000, 15_000, 45_000];

/** Pictures already shown once: they come back without fading in again. */
export const shownImages = new Set<string>();

/** Copies the client turned out not to have: not asked for again. */
const notInClient = new Set<string>();

/**
 * A picture from the client's own files while it is open, which spares the wait for the internet;
 * `failed` says it isn't there (true), and `url` goes back to the picture's own address.
 */
function useClientCopy(src: string | null): { url: string | null; failed: () => boolean } {
  const [misses, setMisses] = useState(0);
  // Settled once per picture: one on screen doesn't change its address when the client opens or closes.
  const copy = useMemo(() => {
    const own = src && isTauri() && useConnection.getState().status.state === "connected" ? clientCopyUrl(src) : null;
    return own && !notInClient.has(own) ? own : null;
    // `misses`: look again after one failed.
  }, [src, misses]);
  return {
    url: copy ?? src,
    failed: () => {
      if (!copy) return false;
      notInClient.add(copy);
      setMisses((n) => n + 1);
      return true;
    },
  };
}

/** Lazy image that fades in (in a `pic-wait` box, which glows softly until then) and degrades to `fallback` (or a dark tile) on error. */
export function GameImage({ src, alt, className = "", fallback, eager }: { src: string | null; alt: string; className?: string; fallback?: string; /** Asked for at once: the browser's own "lazy" waits until a picture inside a scroll box is on screen. */ eager?: boolean }) {
  const { url, failed } = useClientCopy(src);
  const [state, setState] = useState<"loading" | "ok" | "error">(src && shownImages.has(src) ? "ok" : "loading");
  // A failed image is tried again, later each time: CommunityDragon sometimes
  // answers 520/522 or not at all for a while, and without a retry the image
  // stayed blank until the page was reopened.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setState(src && shownImages.has(src) ? "ok" : "loading");
    setAttempt(0);
  }, [src]);
  useEffect(() => {
    if (state !== "error" || attempt >= (fallback ? 1 : RETRY_MS.length)) return;
    const id = setTimeout(() => {
      setAttempt(attempt + 1);
      setState("loading");
    }, RETRY_MS[attempt]);
    return () => clearTimeout(id);
  }, [state, attempt, fallback]);
  // After the retry also failed, a fallback picture (e.g. a generic loot icon) instead of an empty tile.
  if (fallback && (!src || (state === "error" && attempt > 0))) return <img src={fallback} alt={alt} draggable={false} className={`${className} object-contain p-2 opacity-80`} />;
  if (!src || state === "error") return <div className={`bg-hex-bg2 ${className}`} aria-label={alt} />;
  const seen = shownImages.has(src);
  return (
    <img
      // An image already in the cache can finish loading before React listens
      // for "load"; without this check it stayed invisible (opacity 0).
      ref={(el) => {
        if (el?.complete && el.naturalWidth > 0 && state === "loading") setState("ok");
      }}
      src={attempt ? `${src}${src.includes("?") ? "&" : "?"}retry=${attempt}` : (url ?? src)}
      alt={alt}
      loading={seen || eager ? "eager" : "lazy"}
      decoding={seen ? "sync" : "async"}
      draggable={false}
      onLoad={() => {
        if (!attempt) shownImages.add(src);
        setState("ok");
      }}
      onError={() => failed() || setState("error")}
      className={`${className} transition-opacity duration-300 ${state === "ok" ? "opacity-100" : "opacity-0"}`}
    />
  );
}

/** A plain <img> of a game picture or icon, from the client's own files where it has it. */
export function ClientImg({ src, ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & { src: string }) {
  const { url, failed } = useClientCopy(src);
  return <img {...rest} src={url ?? src} onError={failed} />;
}

/* ---------------------------------------------------------------- */
/* Controls                                                          */
/* ---------------------------------------------------------------- */

/** On/off switch. `compact`: a single line (label, then the switch) for toolbars and footers. */
/** The switch alone, for a row of its own (its words in a <label> around it). */
export function Switch({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-10 shrink-0 border transition-colors ${checked ? "border-gold-3 bg-gold-5" : "border-grey-3 bg-hex-black"}`}
    >
      {/* The square sits 3px in from every edge it touches, each measured from its own edge, so
          it stays even at every window zoom (fixed offsets drifted a pixel when rounded). */}
      <span
        className={`absolute bottom-[3px] top-[3px] aspect-square transition-[left,transform,background-color] duration-200 ${checked ? "bg-gold-2" : "bg-grey-2"}`}
        style={{ left: checked ? "calc(100% - 3px)" : "3px", transform: checked ? "translateX(-100%)" : "none" }}
      />
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  detail,
  compact = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  detail?: string;
  compact?: boolean;
}) {
  return (
    <label className={`flex cursor-pointer select-none items-center ${compact ? "gap-2.5" : "justify-between gap-6 py-3"}`}>
      <span>
        <span className={`block ${compact ? "text-[12px] text-grey-1" : "text-[13px] text-gold-1"}`}>{label}</span>
        {detail && <span className="block text-[12px] text-grey-faint">{detail}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} />
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  detail,
  alignTop = false,
  disabled = false,
  small = false,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  /** The client's own size: a 14px box with its wide-set words close to it. */
  small?: boolean;
  detail?: string;
  alignTop?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className={`flex select-none ${small ? "gap-[5px]" : "gap-2.5"} text-left text-[12px] text-grey-muted transition-opacity duration-150 ${disabled ? "cursor-default opacity-40" : "cursor-pointer"} ${alignTop ? "items-start" : "items-center"}`}>
      <span className={`relative flex ${small ? "h-[14px] w-[14px]" : "h-4 w-4"} shrink-0 items-center justify-center border transition-colors ${alignTop ? "mt-0.5" : ""} ${checked ? "border-gold-2 bg-gold-5/80 text-gold-1" : `${small ? "border-gold-4" : "border-grey-3"} bg-hex-black hover:border-gold-4`}`}>
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        {checked && <Check size={11} strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-grey-1 ${small ? "leading-[16px] tracking-[0.1em]" : ""}`}>{label}</span>
        {detail && <span className="block text-[11px] text-grey-faint">{detail}</span>}
      </span>
    </label>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className = "",
}: {
  tabs: { id: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  // One underline per tab row, which slides from tab to tab (layoutId).
  const underline = useId();
  return (
    // Kept out of any exit animation around it: framer-motion never forgets an
    // unmounted layout element, so a closing dialog would wait for it forever.
    <PresenceContext.Provider value={null}>
    <div className={`lol-tabs ${className}`} data-slide>
      {tabs.map((tab) => (
        <button key={tab.id} className="lol-tab" data-active={tab.id === value} onClick={() => onChange(tab.id)}>
          {english(tab.label)}
          {tab.id === value && <motion.span layoutDependency={0} layoutId={underline} className="absolute inset-x-0 bottom-0 h-[2px] bg-gold-2" transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} />}
        </button>
      ))}
    </div>
    </PresenceContext.Provider>
  );
}

/* ---------------------------------------------------------------- */
/* Dialog                                                           */
/* ---------------------------------------------------------------- */

/** Calls `onEscape` when Esc is pressed while `active`. */
export function useEscape(onEscape: () => void, active = true) {
  // A page kept hidden by caching mode doesn't answer Escape.
  const pageActive = usePageActive();
  useEffect(() => {
    if (!active || !pageActive) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onEscape, active, pageActive]);
}

export function ConfirmDialog({
  open,
  title,
  name,
  children,
  confirmLabel = t("Confirm"),
  cancelLabel,
  danger,
  busy,
  confirmDisabled,
  wide,
  extra,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  /** A player's or champion's name in the title: written with an English I in capitals. */
  name?: string;
  children: ReactNode;
  confirmLabel?: string;
  /** Instead of "Cancel", e.g. "Not now" for a question that can be answered later. */
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  /** Keeps the confirm button disabled, e.g. until a typed confirmation matches. */
  confirmDisabled?: boolean;
  /** A wider dialog, for long texts or a long confirm label. */
  wide?: boolean;
  /** A third way out, between Cancel and the confirm button; `busy`: it is the one being done. */
  extra?: { label: string; onClick: () => void; disabled?: boolean; busy?: boolean };
  onConfirm: () => void;
  onCancel: () => void;
}) {
  // While it fades out it is drawn as it was last: a second press of a double click must not say yes twice
  // (one bought or signed in twice).
  const isOpen = useRef(open);
  isOpen.current = open;
  return (
    <Modal open={open} onClose={onCancel} dismissible={!busy} label={title} className={`${wide ? "w-[580px]" : "w-[440px]"} max-w-[calc(100vw-32px)]`}>
      <div className="px-6 pb-5 pt-6 text-center">
        <h3 className="lol-title text-[18px]">{name ? withEnglishName(title, name) : english(title)}</h3>
        <div className="lol-divider mx-auto my-4 w-40" />
        {/* However long, the buttons stay on screen. */}
        <div className="max-h-[calc(100vh-240px)] overflow-y-auto text-[13px] leading-relaxed text-grey-muted">{children}</div>
      </div>
      <div className="flex justify-center gap-3 border-t border-gold-5 bg-hex-bg px-6 py-4">
        <button className="lol-btn-ghost" onClick={onCancel} disabled={busy}>
          {cancelLabel ?? t("Cancel")}
        </button>
        {extra && (
          <button className="lol-btn-ghost" onClick={extra.onClick} disabled={busy || extra.disabled}>
            {extra.busy ? <Spinner size={14} /> : extra.label}
          </button>
        )}
        <button className={danger ? "lol-btn-danger" : "lol-btn"} onClick={() => isOpen.current && onConfirm()} disabled={busy || confirmDisabled}>
          {busy && !extra?.busy ? <Spinner size={14} /> : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- */
/* Dropdown Select                                                  */
/* ---------------------------------------------------------------- */

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
  /** A small picture before the label. */
  icon?: ReactNode;
}

export type SelectSize = "xs" | "sm" | "md" | "lg";
export type SelectVariant = "default" | "ghost" | "display";

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  className?: string;
  buttonClassName?: string;
  size?: SelectSize;
  variant?: SelectVariant;
  placeholder?: string;
  disabled?: boolean;
  /** The closed box shows the choice's picture alone, with the label as its hint. */
  iconOnly?: boolean;
  "aria-label"?: string;
}

const SELECT_SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "h-7 px-2.5 text-[11px]",
  sm: "h-8 px-2.5 text-[12px]",
  md: "h-9 px-3 text-[13px]",
  lg: "h-10 px-3 text-[13px]",
};

/** The client's framed dropdown: the up/down arrow at its right end. */
const SELECT_ARROWS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/images/up-down-arrow.png";

/** Custom Hextech dropdown: portaled listbox with viewport collision handling and full keyboard navigation. */
function foldTurkishSearch(s: string): string {
  return s
    .toLocaleLowerCase("tr")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/[ıi]/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u");
}

export function Select({
  value,
  onChange,
  options,
  className = "",
  buttonClassName = "",
  size = "md",
  variant = "default",
  placeholder,
  disabled,
  iconOnly = false,
  "aria-label": ariaLabel,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [menuPos, setMenuPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
  } | null>(null);

  const listboxId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const typeaheadRef = useRef<{ buffer: string; timer: ReturnType<typeof setTimeout> | null }>({ buffer: "", timer: null });

  const findFirstEnabled = useCallback(() => options.findIndex((o) => !o.disabled), [options]);
  const findLastEnabled = useCallback(() => {
    for (let i = options.length - 1; i >= 0; i--) {
      if (!options[i]?.disabled) return i;
    }
    return -1;
  }, [options]);

  const openDropdown = useCallback(
    (fallbackIndex?: number) => {
      if (disabled || options.length === 0) return;
      const selectedIdx = options.findIndex((o) => o.value === value && !o.disabled);
      const initial = selectedIdx >= 0 ? selectedIdx : (fallbackIndex ?? findFirstEnabled());
      setHighlightedIndex(initial);
      setMenuPos(null);
      setOpen(true);
    },
    [disabled, options, value, findFirstEnabled],
  );

  const selectOption = useCallback(
    (opt: SelectOption) => {
      if (opt.disabled) return;
      onChange(opt.value);
      setOpen(false);
      triggerRef.current?.focus();
    },
    [onChange],
  );

  const latestRef = useRef({ options, highlightedIndex, selectOption });
  latestRef.current = { options, highlightedIndex, selectOption };

  useLayoutEffect(() => {
    if (!open) {
      setMenuPos(null);
      return;
    }
    const trigger = triggerRef.current;
    const menu = listboxRef.current;
    if (!trigger || !menu) return;

    const EDGE = 8;
    const GAP = 4;
    const MAX_HEIGHT = 256;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const spaceBelow = Math.max(0, vh - rect.bottom - EDGE - GAP);
    const spaceAbove = Math.max(0, rect.top - EDGE - GAP);
    const naturalHeight = Math.min(MAX_HEIGHT, menu.scrollHeight || MAX_HEIGHT);

    const flipUp = spaceBelow < naturalHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(72, Math.min(MAX_HEIGHT, flipUp ? spaceAbove : spaceBelow));

    const maxWidth = Math.max(0, vw - EDGE * 2);
    const minWidth = Math.max(0, Math.min(rect.width, maxWidth));
    const measuredWidth = Math.min(Math.max(minWidth, menu.offsetWidth), maxWidth);

    let left = rect.left;
    if (left + measuredWidth > vw - EDGE) {
      left = vw - EDGE - measuredWidth;
    }
    if (left < EDGE) {
      left = EDGE;
    }

    setMenuPos({
      left,
      ...(flipUp ? { bottom: vh - rect.top + GAP } : { top: rect.bottom + GAP }),
      minWidth,
      maxWidth,
      maxHeight,
    });
  }, [open, options]);

  useLayoutEffect(() => {
    if (!open || !menuPos || highlightedIndex < 0) return;
    const box = listboxRef.current;
    const optEl = optionRefs.current[highlightedIndex];
    if (!box || !optEl) return;
    const elTop = optEl.offsetTop;
    const elBottom = elTop + optEl.offsetHeight;
    if (elTop < box.scrollTop) {
      box.scrollTop = elTop;
    } else if (elBottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = elBottom - box.clientHeight;
    }
  }, [open, menuPos, highlightedIndex]);

  useEffect(() => {
    if (!open) {
      if (typeaheadRef.current.timer) clearTimeout(typeaheadRef.current.timer);
      typeaheadRef.current = { buffer: "", timer: null };
      return;
    }

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || listboxRef.current?.contains(target)) return;
      setOpen(false);
    };

    const findMatch = (query: string, startFrom: number): number => {
      const { options: opts } = latestRef.current;
      if (!opts.length) return -1;
      const qTr = query.toLocaleLowerCase("tr");
      const qFold = foldTurkishSearch(query);
      const len = opts.length;
      for (let offset = 0; offset < len; offset++) {
        const idx = (startFrom + offset) % len;
        const o = opts[idx];
        if (!o || o.disabled) continue;
        if (o.label.toLocaleLowerCase("tr").startsWith(qTr)) return idx;
      }
      for (let offset = 0; offset < len; offset++) {
        const idx = (startFrom + offset) % len;
        const o = opts[idx];
        if (!o || o.disabled) continue;
        if (foldTurkishSearch(o.label).startsWith(qFold)) return idx;
      }
      return -1;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const { options: opts, highlightedIndex: curIdx, selectOption: choose } = latestRef.current;
      const onTrigger = e.target === triggerRef.current;

      if (!onTrigger && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const opt = opts[curIdx];
        if (opt && !opt.disabled) choose(opt);
        else setOpen(false);
        return;
      }
      if (!onTrigger && e.key === "ArrowDown") {
        e.preventDefault();
        for (let i = Math.max(0, curIdx + 1); i < opts.length; i++) {
          if (!opts[i]?.disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        return;
      }
      if (!onTrigger && e.key === "ArrowUp") {
        e.preventDefault();
        for (let i = (curIdx < 0 ? opts.length - 1 : curIdx - 1); i >= 0; i--) {
          if (!opts[i]?.disabled) {
            setHighlightedIndex(i);
            break;
          }
        }
        return;
      }

      if (e.key.length === 1 && e.key.trim().length > 0) {
        e.preventDefault();
        e.stopPropagation();
        if (typeaheadRef.current.timer) clearTimeout(typeaheadRef.current.timer);
        const char = e.key;
        const prev = typeaheadRef.current.buffer;
        const repeatedSingle =
          prev.length === 1 && prev.toLocaleLowerCase("tr") === char.toLocaleLowerCase("tr");

        let matched = -1;
        if (repeatedSingle) {
          typeaheadRef.current.buffer = char;
          matched = findMatch(char, curIdx >= 0 ? curIdx + 1 : 0);
        } else {
          const combined = prev + char;
          matched = findMatch(combined, 0);
          if (matched >= 0) {
            typeaheadRef.current.buffer = combined;
          } else {
            typeaheadRef.current.buffer = char;
            matched = findMatch(char, curIdx >= 0 ? curIdx + 1 : 0);
          }
        }
        if (matched >= 0) setHighlightedIndex(matched);
        typeaheadRef.current.timer = setTimeout(() => {
          typeaheadRef.current.buffer = "";
          typeaheadRef.current.timer = null;
        }, 650);
      }
    };

    const onResize = () => setOpen(false);

    const onScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && listboxRef.current && (target === listboxRef.current || listboxRef.current.contains(target))) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      if (typeaheadRef.current.timer) {
        clearTimeout(typeaheadRef.current.timer);
        typeaheadRef.current.timer = null;
      }
    };
  }, [open]);

  const moveHighlight = (delta: 1 | -1) => {
    if (!options.length) return;
    if (highlightedIndex < 0) {
      const next = delta === 1 ? findFirstEnabled() : findLastEnabled();
      if (next >= 0) setHighlightedIndex(next);
      return;
    }
    for (let i = highlightedIndex + delta; i >= 0 && i < options.length; i += delta) {
      if (!options[i]?.disabled) {
        setHighlightedIndex(i);
        return;
      }
    }
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) openDropdown(findFirstEnabled());
      else moveHighlight(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) openDropdown(findLastEnabled());
      else moveHighlight(-1);
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      const first = findFirstEnabled();
      if (first >= 0) setHighlightedIndex(first);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      const last = findLastEnabled();
      if (last >= 0) setHighlightedIndex(last);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      const opt = options[highlightedIndex];
      if (opt && !opt.disabled) selectOption(opt);
      else setOpen(false);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  };

  const matched = options.find((o) => o.value === value);
  const current = matched ?? (placeholder !== undefined ? undefined : options[0]);
  const isPlaceholder = !current && placeholder !== undefined;
  const triggerText = current ? current.label : (placeholder ?? value);

  const variantClasses =
    variant === "display"
      ? "min-h-7 border-0 bg-transparent px-0 py-0.5 font-display text-[18px] font-bold leading-tight text-gold-1 hover:text-gold-2 focus:outline-none focus-visible:text-gold-2"
      : variant === "ghost"
        ? `${SELECT_SIZE_CLASSES[size]} border border-transparent bg-transparent font-body text-gold-1 hover:border-grey-3 hover:bg-hex-black/50 focus:border-gold-2 focus:outline-none`
        : `${SELECT_SIZE_CLASSES[size]} lol-select border font-body focus:outline-none`;

  const framed = variant === "default";
  const chevronSize = variant === "display" ? 16 : size === "xs" ? 12 : 13;

  let prevGroup: string | undefined;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open && highlightedIndex >= 0 ? `${listboxId}-opt-${highlightedIndex}` : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openDropdown())}
        onKeyDown={handleKeyDown}
        className={`flex w-full items-center justify-between gap-2 whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses} ${buttonClassName}`}
      >
        {iconOnly && current?.icon ? (
          <span title={triggerText} className="flex shrink-0 items-center">
            {current.icon}
          </span>
        ) : (
          <span className={`min-w-0 truncate text-left ${isPlaceholder ? "text-grey-faint" : ""}`}>{triggerText}</span>
        )}
        {framed ? (
          <img src={SELECT_ARROWS} alt="" draggable={false} className={size === "xs" ? "h-[14px] w-[10px] shrink-0" : "h-[18px] w-[13px] shrink-0"} />
        ) : (
          <ChevronDown size={chevronSize} className={`shrink-0 text-gold-2 transition-transform ${open ? "rotate-180" : ""}`} />
        )}
      </button>
      {open &&
        options.length > 0 &&
        createPortal(
          <div
            id={listboxId}
            ref={listboxRef}
            role="listbox"
            aria-label={ariaLabel}
            onKeyDown={handleKeyDown}
            style={
              menuPos
                ? {
                    left: menuPos.left,
                    top: menuPos.top,
                    bottom: menuPos.bottom,
                    minWidth: menuPos.minWidth,
                    maxWidth: menuPos.maxWidth,
                    maxHeight: menuPos.maxHeight,
                  }
                : {
                    left: -9999,
                    top: -9999,
                    minWidth: triggerRef.current?.getBoundingClientRect().width,
                    maxWidth: typeof window !== "undefined" ? Math.max(0, window.innerWidth - 16) : undefined,
                    visibility: "hidden",
                  }
            }
            className="fixed z-[150] max-h-64 overflow-y-auto border border-gold-5 bg-hex-black shadow-xl shadow-black/80"
          >
            {options.map((opt, idx) => {
              const showGroup = opt.group !== undefined && opt.group !== prevGroup;
              prevGroup = opt.group;
              const active = opt.value === value;
              const highlighted = idx === highlightedIndex && !opt.disabled;
              return (
                <div key={`${idx}-${opt.value}`}>
                  {showGroup && (
                    <div
                      role="presentation"
                      className={`sticky top-0 z-10 border-b border-hex-line/70 bg-hex-black px-3 py-1 font-display text-[10px] font-bold uppercase tracking-[0.1em] text-gold-2/85 ${
                        idx > 0 ? "mt-1 border-t border-t-hex-line/70" : ""
                      }`}
                    >
                      {opt.group}
                    </div>
                  )}
                  <button
                    id={`${listboxId}-opt-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={active}
                    aria-disabled={opt.disabled || undefined}
                    disabled={opt.disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => {
                      if (!opt.disabled) setHighlightedIndex(idx);
                    }}
                    onClick={() => selectOption(opt)}
                    className={`flex w-full items-center justify-between gap-2 min-h-[30px] whitespace-nowrap border-t border-[#1f2123] px-[10px] py-[5px] text-left text-[12px] transition-colors ${
                      opt.disabled
                        ? "cursor-not-allowed text-grey-2/70 opacity-50"
                        : highlighted
                          ? "bg-grey-4 text-gold-1"
                          : "text-gold-soft"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-[8px]">
                      {opt.icon}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {active && <Check size={12} className="shrink-0 text-gold-2" />}
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
