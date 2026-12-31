// The client's form pieces on its Create Custom and Join Custom screens (rcp-fe-lol-parties, lol-uikit).
import type { CSSProperties, ReactNode } from "react";
import { PARTIES } from "./queueInfo";

const RADIO = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-uikit/global/default/btn_icon.png";

/** A field under its name; the name is a label where the field is one input. */
export function Field({ label, children, asLabel = true }: { label: string; children: ReactNode; asLabel?: boolean }) {
  const Tag = asLabel ? "label" : "div";
  return (
    <Tag className="block">
      <FieldName>{label}</FieldName>
      {children}
    </Tag>
  );
}

export const FieldName = ({ children }: { children: ReactNode }) => (
  <span className="client-caps block font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1 [text-shadow:0_1px_2px_rgb(var(--hex-black)/.5)]">{children}</span>
);

export const INPUT = "block h-[30px] w-full border border-gold-4 bg-black/70 px-[7px] font-body text-[12px] tracking-[0.025em] text-gold-1 outline-none transition-colors placeholder:text-grey-1 focus:border-gold-3 focus:bg-hex-black";

/** One of several, with the client's diamond. */
export function Radio({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} data-sound="radio" onClick={onClick} className={`group/r flex h-[36px] min-w-[162px] items-center gap-[5px] pr-[12px] text-[12px] tracking-[0.1em] transition-colors duration-150 hover:text-gold-1 ${on ? "text-gold-1" : "text-grey-1"}`}>
      <span
        aria-hidden
        className={`h-[20px] w-[20px] shrink-0 bg-[length:100%] bg-no-repeat ${on ? "[background-position:0_-80px] group-hover/r:[background-position:0_-100px]" : "group-hover/r:[background-position:0_-20px] group-active/r:[background-position:0_-40px]"}`}
        style={{ backgroundImage: `url(${RADIO})` }}
      />
      {label}
    </button>
  );
}

/** One of the client's one-coloured pictures, in the text's colour. */
export function MaskIcon({ name, size = 18, label }: { name: string; size?: number; label?: string }) {
  const mask = `url(${PARTIES}/${name}.png) center / ${size}px ${size}px no-repeat`;
  return <span role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="block shrink-0 bg-current" style={{ width: size, height: size, mask, WebkitMask: mask } as CSSProperties} />;
}
