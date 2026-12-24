// The frame of the client's hover popups on Profile › Overview (its tooltip flyout): a flat
// dark panel, a border that brightens towards the bottom and a pointer down to what it is about.
import { motion } from "framer-motion";
import { DURATION, useTransition } from "@/components/motion";

export function HoverPopup({
  left,
  pointer,
  gap = 25,
  children,
}: {
  left: string | number;
  /** Middle of the pointer, from the popup's left edge. */
  pointer: number;
  /** Space between the popup and the thing it belongs to (the pointer sits in it). */
  gap?: number;
  children: React.ReactNode;
}) {
  const pop = useTransition(DURATION.fade);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={pop}
      style={{ left, bottom: `calc(100% + ${gap}px)` }}
      className="pointer-events-none absolute z-[150] flex border border-gold-5 [border-image:linear-gradient(180deg,rgb(var(--gold-5)),rgb(var(--gold-4)))_1] bg-[#1a1c21]"
    >
      {children}
      <svg aria-hidden width="24" height="16" viewBox="0 0 24 16" className="absolute top-full" style={{ left: pointer - 13 }}>
        <path d="M1.2 0 12 13.4 22.8 0Z" fill="#1a1c21" />
        <path d="M0 .5H1.4L12 13.6 22.6.5H24" fill="none" stroke="rgb(var(--gold-4))" strokeWidth="1.2" />
      </svg>
    </motion.div>
  );
}
