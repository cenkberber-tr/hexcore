// One player in the Add Friend window's three columns, as the client lays them out: a round picture, the
// name over a grey line, and what can be done at the right end. Resting on a player shows their card beside them.
//
// Motion: a cell fades in and out, the others move into the gap; its button fades in under the mouse.
import { useMemo, useRef, type MouseEvent, type ReactNode } from "react";
import { motion } from "framer-motion";
import { EASE, useReduceMotion } from "@/components/motion";
import { usePlayerHover } from "./PlayerHover";
import { CARD_W, type CardPlayer } from "./PlayerHoverCard";

export function PlayerCell({
  puuid,
  name,
  tag,
  icon,
  picture,
  detail,
  keepActions,
  onMenu,
  children,
}: {
  puuid: string;
  name: string;
  tag: string;
  /** Their profile icon, for the card. */
  icon?: number;
  picture: ReactNode;
  /** After the tag on the second line. */
  detail?: string;
  /** The buttons always show, not only under the mouse. */
  keepActions?: boolean;
  onMenu: (e: MouseEvent) => void;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const box = useRef<HTMLDivElement>(null);
  // Nobody here is a friend, so the client knows no presence of theirs and says offline.
  const card = useMemo<CardPlayer>(() => ({ puuid, gameName: name, gameTag: tag, icon: icon ?? 29, availability: "offline" }), [puuid, name, tag, icon]);
  const hover = usePlayerHover(`cell-${puuid}`, card, (h) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return { right: 0, top: 0, notch: 0 };
    const mid = r.top + r.height / 2;
    const top = Math.round(Math.max(8, Math.min(mid - h / 2, window.innerHeight - h - 8)));
    // On the right as in the client, where the window has room for it.
    const flip = r.right + CARD_W + 8 <= window.innerWidth;
    return { right: Math.round(flip ? window.innerWidth - r.right - CARD_W : window.innerWidth - r.left + 4), top, notch: mid - top, flip };
  });
  return (
    <motion.div
      ref={box}
      layout={reduce ? false : "position"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE }}
      onMouseEnter={hover.onMouseEnter}
      onMouseLeave={hover.onMouseLeave}
      onMouseDown={hover.close}
      onContextMenu={(e) => {
        e.preventDefault();
        hover.close();
        onMenu(e);
      }}
      className="group flex h-[48px] min-w-0 items-center pr-[8px]"
    >
      {picture}
      <div className="ml-[12px] min-w-0 flex-1">
        <div className="truncate text-[12px] leading-[16px] text-gold-1/85 transition-colors duration-150 group-hover:text-gold-1">{name}</div>
        <div className="truncate text-[12px] leading-[16px] text-[#5b5a56] transition-colors duration-150 group-hover:text-[#a09b8c]">
          {tag && `#${tag}`}
          {detail && ` · ${detail}`}
        </div>
      </div>
      <div className={`flex shrink-0 transition-opacity duration-150 ${keepActions ? "" : "opacity-0 focus-within:opacity-100 group-hover:opacity-100"}`}>{children}</div>
    </motion.div>
  );
}

/** A cell's plain gold button. */
export function CellButton({ label, danger, disabled, onClick, children }: { label: string; danger?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[28px] w-[24px] items-center justify-center text-gold-2 transition-colors duration-150 disabled:opacity-50 ${danger ? "hover:text-[#e84057]" : "hover:text-gold-1"}`}
    >
      {children}
    </button>
  );
}
