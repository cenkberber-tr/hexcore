// The client's arrow footer (rcp-fe-lol-shared-components arrow-footer, as on
// the game select): a round close button joined to a Confirm bar ending in an
// arrow, both on a framed backing, drawn from the client's own pictures. Over
// Confirm runs the client's "animated arrow overlay": a dashed, blurred hextech
// light that travels round the button's outline: once when the footer appears
// and on click (fast), and while hovered (slower).

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Spinner } from "@/components/ui";
import { useReduceMotion } from "@/components/motion";
import { playSound } from "@/lib/sounds";
import { useLang } from "@/i18n";

const SHARED = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-shared-components/global/default";
const NOISE = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/images/noise-tile-alpha-tint-large.png";

type ButtonState = "default" | "hover" | "click" | "disabled";
const STATES: ButtonState[] = ["default", "hover", "click", "disabled"];

/** One piece of a button: its four state pictures stacked, crossfading. */
function Piece({ name, state, className, style }: { name: (s: ButtonState) => string; state: ButtonState; className: string; style?: CSSProperties }) {
  return (
    <span aria-hidden className={`pointer-events-none relative ${className}`} style={style}>
      {STATES.map((s) => (
        <span
          key={s}
          className="absolute inset-0 bg-[length:100%_100%] bg-no-repeat transition-opacity duration-150"
          style={{ backgroundImage: `url(${SHARED}/${name(s)}.png)`, opacity: s === state ? 1 : 0 }}
        />
      ))}
    </span>
  );
}

type Magic = "click" | "hover" | null;

/** The client's animated arrow overlay, 8px out round the button. */
function ArrowMagic({ state, width }: { state: Magic; width: number }) {
  const id = useId().replace(/:/g, "");
  // The button's own outline, measured on its pictures (34px tall): the top and bottom edges
  // at 1 and 33, the arrow's point at the right edge, the left edge curving in 9px.
  const right = Math.max(20, width - 1);
  const path = `M3,1 H${right - 16} L${right},17 L${right - 16},33 H3 Q15,17 3,1 Z`;
  const speed = state === "hover" ? "1500ms" : "750ms";
  const layer = (filter: string, opacity: number) => (
    <svg className="absolute left-0 top-0 h-full w-full" style={{ filter, opacity }}>
      <rect x="0" y="0" width="100%" height="100%" mask={`url(#${id}-m1)`} fill={`url(#${id}-n1)`} />
      <rect x="0" y="0" width="100%" height="100%" mask={`url(#${id}-m2)`} fill={`url(#${id}-n2)`} />
    </svg>
  );
  return (
    <span aria-hidden className="pointer-events-none absolute left-[-8px] top-[-8px] h-[calc(100%+16px)] w-[calc(100%+16px)]">
      <svg className="absolute left-0 top-0 h-full w-full">
        <defs>
          <pattern id={`${id}-n1`} x="0" y="0" width="400" height="40" patternUnits="userSpaceOnUse">
            <image href={NOISE} x="0" y="0" width="400" height="40" />
            <animate dur="20s" repeatCount="indefinite" attributeName="y" values="0;20;0" />
            <animate dur="40s" repeatCount="indefinite" attributeName="x" values="0;50;0;-50;0" />
          </pattern>
          <pattern id={`${id}-n2`} x="25%" y="0" width="400" height="40" patternUnits="userSpaceOnUse">
            <image href={NOISE} x="0" y="0" width="400" height="40" />
            <animate dur="20s" repeatCount="indefinite" attributeName="y" values="0;20;0" />
            <animate dur="40s" repeatCount="indefinite" attributeName="x" values="25;75;25;-25;25" />
          </pattern>
          <mask id={`${id}-m1`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <path d={path} transform="translate(8 8)" fill="none" stroke="#fff" strokeWidth="4" className="arrow-magic-dash" style={{ animationDuration: speed }} />
          </mask>
          <mask id={`${id}-m2`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <path d={path} transform="translate(8 8)" fill="none" stroke="#fff" strokeWidth="4" className="arrow-magic-dash offset" style={{ animationDuration: speed }} />
          </mask>
        </defs>
      </svg>
      <span className="absolute inset-0 transition-opacity duration-300 ease-linear" style={{ opacity: state ? 1 : 0 }}>
        {layer("blur(2px) contrast(1.15)", 0.75)}
        {layer("blur(4px) contrast(1.35) brightness(1.5)", 0.85)}
      </span>
    </span>
  );
}

export function ArrowFooter({
  label,
  disabled = false,
  busy = false,
  onConfirm,
  onClose,
  closeLabel,
  closeDisabled = false,
  extra,
}: {
  label: string;
  disabled?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  closeLabel: string;
  closeDisabled?: boolean;
  /** Something of Hexcore's to the right of the footer, outside it, so Confirm stays centred. */
  extra?: ReactNode;
}) {
  const lang = useLang();
  const reduceMotion = useReduceMotion();
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  const [closeHover, setCloseHover] = useState(false);
  const [closeDown, setCloseDown] = useState(false);
  // The light runs once (fast) when the footer appears and on each click.
  const [burst, setBurst] = useState(true);
  useEffect(() => {
    if (!burst) return;
    const id = window.setTimeout(() => setBurst(false), 1500);
    return () => window.clearTimeout(id);
  }, [burst]);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(170);
  useLayoutEffect(() => {
    const el = confirmRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    setWidth(el.offsetWidth);
    return () => ro.disconnect();
  }, []);

  const off = disabled || busy;
  const state: ButtonState = off ? "disabled" : down ? "click" : hover ? "hover" : "default";
  const closeState: ButtonState = closeDisabled ? "disabled" : closeDown ? "click" : closeHover ? "hover" : "default";
  const magic: Magic = reduceMotion || off ? null : burst ? "click" : hover ? "hover" : null;
  const textColor = off ? "text-[#5c5b57]" : down ? "text-teal-4" : hover ? "text-gold-1" : "text-[rgb(var(--cool-text))]";

  return (
    <div className="relative flex h-[34px] min-w-[199px]">
      {/* The framed backing. */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-[-5px] flex h-[44px]">
        <span className="absolute left-[-6px] top-0 h-[44px] w-[29px] bg-[length:100%_100%]" style={{ backgroundImage: `url(${SHARED}/bgleft.png)` }} />
        <span className="mx-[12px] h-[44px] flex-1 bg-[length:100%_100%]" style={{ backgroundImage: `url(${SHARED}/bgmid.png)` }} />
        <span className="absolute right-[-6px] top-0 h-[44px] w-[26px] bg-[length:100%_100%]" style={{ backgroundImage: `url(${SHARED}/bgright.png)` }} />
      </span>

      <button
        type="button"
        data-sound="none"
        disabled={closeDisabled}
        onClick={() => {
          playSound("quit");
          onClose();
        }}
        title={closeLabel}
        aria-label={closeLabel}
        onMouseEnter={() => {
          setCloseHover(true);
          playSound("quitHover");
        }}
        onMouseLeave={() => (setCloseHover(false), setCloseDown(false))}
        onMouseDown={() => setCloseDown(true)}
        onMouseUp={() => setCloseDown(false)}
        className="absolute left-0 top-0 z-[1] h-[34px] w-[34px] disabled:cursor-default"
      >
        <Piece
          name={(s) => ({ default: "normal", hover: "hover", click: "clicked", disabled: "disabled" })[s]}
          state={closeState}
          className="!absolute inset-0"
        />
        <Piece
          name={(s) => ({ default: "exit_default", hover: "exit_hover", click: "exit_click", disabled: "exit_disabled" })[s]}
          state={closeState}
          className="!absolute left-[8px] top-[8px] h-[18px] w-[18px]"
        />
      </button>

      <button
        ref={confirmRef}
        type="button"
        data-sound="none"
        disabled={off}
        onClick={() => {
          setBurst(true);
          playSound("confirm");
          onConfirm();
        }}
        onMouseEnter={() => {
          setHover(true);
          playSound("confirmHover");
        }}
        onMouseLeave={() => (setHover(false), setDown(false))}
        onMouseDown={() => setDown(true)}
        onMouseUp={() => setDown(false)}
        className={`relative ml-[29px] flex h-[34px] min-w-[170px] flex-1 pr-px font-display text-[14px] font-bold tracking-[0.0325em] transition-colors duration-150 disabled:cursor-default ${lang === "en" ? "uppercase" : ""} ${textColor}`}
      >
        <Piece name={(s) => `left${s}`} state={state} className="h-[34px] w-[12px] shrink-0" />
        <span className="relative flex h-[34px] flex-1 items-center justify-center px-[10px]">
          <Piece name={(s) => `mid${s}`} state={state} className="!absolute inset-0" />
          <span className="relative">{busy ? <Spinner size={14} /> : label}</span>
        </span>
        <Piece name={(s) => `right${s}`} state={state} className="h-[34px] w-[17px] shrink-0" />
        {!reduceMotion && <ArrowMagic state={magic} width={width} />}
      </button>

      {extra && <div className="absolute left-full top-1/2 ml-[15px] -translate-y-1/2">{extra}</div>}
    </div>
  );
}
