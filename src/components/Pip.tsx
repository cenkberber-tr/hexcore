import type { CSSProperties } from "react";

/** The client's light on what is new: a 10px gold dot (class `notify-dot`, index.css). `className`: where its middle stands. */
export const Pip = ({ className = "", style }: { className?: string; style?: CSSProperties }) => <span aria-hidden className={`notify-dot pointer-events-none !absolute h-[10px] w-[10px] ${className}`} style={style} />;
