// A button of the bottom bar: the social column's, voice chat's and champion select's.
import type { CSSProperties, ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";
import { t } from "@/i18n";

/** The client's social art (rcp-fe-lol-social). */
export const SOCIAL_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-social/global/default";

export function BarButton({
  label,
  active,
  disabled,
  disabledTitle,
  onClick,
  count,
  sprite,
  sound,
  tall,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  /** Why it is off, when that isn't the closed client. */
  disabledTitle?: string;
  onClick: () => void;
  count: number;
  /** The client's own button art: 38 x 32 frames (normal, hover, pressed, then the same toggled).
   *  A name among the social column's pictures, or a whole URL. */
  sprite?: string;
  /** Its press sound, when not the social column's (lib/interfaceSounds). */
  sound?: string;
  /** 44 x 37, as high as champion select's bottom bar. */
  tall?: boolean;
  children?: ReactNode;
}) {
  // Ours without a picture of its own stands in the frames of the client's chat button, its mark over the bubble.
  const art = sprite ?? (children ? "chat_button" : undefined);
  const frame = tall ? 37 : 32;
  const base = active ? frame * 3 : 0;
  return (
    <button
      type="button"
      data-sound={sound}
      onClick={onClick}
      disabled={disabled}
      title={disabled ? (disabledTitle ?? t("{page} · Needs the client", { page: label })) : label}
      aria-label={label}
      className={`group/bar relative flex ${tall ? "h-[37px] w-[44px]" : "h-[32px] w-[38px]"} items-center justify-center transition-[color,border-color,opacity] duration-150 disabled:opacity-50 ${
        sprite ? "" : `enabled:hover:text-gold-1 ${active ? "text-gold-1" : "text-gold-soft enabled:active:!text-gold-4"}`
      }`}
    >
      {/* The picture alone, under the count: the theme colours it (lib/themeArt.ts). */}
      {art && (
        <span
          aria-hidden
          style={
            {
              backgroundImage: `url(${art.startsWith("https:") ? art : `${SOCIAL_ART}/${art}.png`})`,
              "--y": `${-base}px`,
              "--y-hover": `${-base - frame}px`,
              "--y-down": `${-base - frame * 2}px`,
            } as CSSProperties
          }
          className={`absolute inset-0 ${tall ? "bg-[length:44px_222px]" : "bg-[length:38px_auto]"} bg-no-repeat [background-position:0_var(--y)] group-enabled/bar:group-hover/bar:[background-position:0_var(--y-hover)] group-enabled/bar:group-active/bar:[background-position:0_var(--y-down)]`}
        />
      )}
      {!sprite && children && (
        <span aria-hidden className="absolute inset-[3px] bg-grey-4">
          {/* The light of the client's frame under the pointer, rising from the bottom. */}
          <span className="absolute inset-0 bg-gradient-to-t from-gold-2/[0.17] to-transparent opacity-0 group-enabled/bar:group-hover/bar:opacity-100 group-enabled/bar:group-active/bar:opacity-0" />
        </span>
      )}
      {children && <span className="relative flex">{children}</span>}
      <Count n={count} className="absolute -top-[8px] left-[25px] z-10" />
    </button>
  );
}

/** The client's small count badge: dark text on gold. */
export function Count({ n, className = "" }: { n: number; className?: string }) {
  const pop = useTransition(DURATION.micro);
  return (
    <AnimatePresence>
      {n > 0 && (
        <motion.span
          key="count"
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
          transition={pop}
          className={`flex h-[16px] min-w-[20px] items-center justify-center rounded-[3px] bg-gold-3 px-[5px] text-[12px] font-bold leading-none tracking-[0.05em] text-hex-black shadow-[0_0_2px_rgba(1,10,19,.5)] ${className}`}
        >
          {n > 99 ? "99+" : n}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
