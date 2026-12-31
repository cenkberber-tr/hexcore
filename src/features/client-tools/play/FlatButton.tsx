// The client's flat button in a lobby (lol-uikit-flat-button): a thin bronze frame on a dark face
// that lights up under the pointer. Its words stand as written, not in capitals. `primary` is the
// page's main one: a thicker frame and the display letters.
import type { ButtonHTMLAttributes } from "react";

export function FlatButton({ className = "", children, primary = false, ...rest }: { primary?: boolean } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type">) {
  return (
    <button
      type="button"
      {...rest}
      className={`group/flat relative flex h-[32px] w-[155px] shrink-0 items-center justify-center leading-[18px] text-gold-soft transition-colors duration-200 hover:text-gold-1 disabled:pointer-events-none disabled:text-grey-2 ${primary ? "font-display text-[14px] font-bold tracking-[0.075em]" : "text-[12px] font-bold tracking-[0.025em]"} ${className}`}
    >
      <span aria-hidden className={`absolute inset-0 ${primary ? "border-2" : "border"} border-solid bg-grey-4 [border-image:linear-gradient(to_top,rgb(var(--gold-4)),rgb(var(--gold-3))_55%,rgb(var(--gold-2)))_1] group-disabled/flat:border-grey-2 group-disabled/flat:[border-image:none]`} />
      <span aria-hidden className={`absolute inset-0 ${primary ? "border-2" : "border"} border-solid bg-gradient-to-b from-grey-4 from-40% to-gold-dim/60 opacity-0 transition-opacity duration-200 [border-image:linear-gradient(to_top,rgb(var(--gold-3)),rgb(var(--gold-1)))_1] group-hover/flat:opacity-100 group-active/flat:opacity-0`} />
      <span className="relative truncate px-[10px]">{children}</span>
    </button>
  );
}
