// What the panel's pages are made of: groups headed by a name and a fine line instead of boxes in
// boxes, and rows with an icon that lights up while what they stand for is on.
import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { english } from "@/components/EnglishWords";
import { Switch } from "@/components/ui";

/** A part of a page: its name with a fine line to the end, then what belongs to it. */
export function Group({ title, note, actions, children, className = "" }: { title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 ${className}`}>
      <div className="mb-[10px] flex h-[22px] shrink-0 items-center gap-[12px]">
        <h3 className="shrink-0 font-display text-[12px] font-bold uppercase tracking-[0.1em] text-gold-2">{english(title)}</h3>
        <span aria-hidden className="h-px min-w-0 flex-1 bg-gradient-to-r from-gold-5 to-transparent" />
        {actions}
      </div>
      {children}
      {note && <p className="mt-[10px] text-[12px] leading-[17px] text-grey-muted">{note}</p>}
    </section>
  );
}

/** Rows that belong together, with a line between them. */
export function Box({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`divide-y divide-hex-line border border-hex-line bg-hex-panel/80 ${className}`}>{children}</div>;
}

/** A group whose content is one box: what a Panel is elsewhere. Beside another one the box fills the row's height. */
export function Card({ title, actions, children, bodyClassName = "p-4" }: { title: string; actions?: ReactNode; children: ReactNode; bodyClassName?: string }) {
  return (
    <Group title={title} actions={actions} className="flex flex-col">
      <div className={`grow border border-hex-line bg-hex-panel/80 ${bodyClassName}`}>{children}</div>
    </Group>
  );
}

/** A row's or a tile's icon in its square; lit while it is on. */
export function Mark({ icon: Icon, on = false, size = 36 }: { icon: LucideIcon; on?: boolean; size?: number }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center border transition-colors duration-200 ${on ? "border-gold-3 bg-gold-6/70 text-gold-1" : "border-hex-line2 bg-hex-black/50 text-grey-1"}`} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.47)} strokeWidth={1.8} />
    </span>
  );
}

const Words = ({ label, detail }: { label: string; detail?: ReactNode }) => (
  <span className="min-w-0 flex-1">
    <span className="block text-[14px] leading-[18px] text-gold-1">{label}</span>
    {detail && <span className="mt-[2px] block text-[12px] leading-[17px] text-grey-muted">{detail}</span>}
  </span>
);

/** Something to turn on or off; the whole row answers a click. */
export function Option({ icon, label, detail, checked, onChange, children }: { icon: LucideIcon; label: string; detail?: ReactNode; checked: boolean; onChange: (on: boolean) => void; /** A small choice before the switch. */ children?: ReactNode }) {
  return (
    <label className="flex cursor-pointer select-none items-center gap-[14px] px-[16px] py-[12px] transition-colors duration-150 hover:bg-gold-1/[0.03]">
      <Mark icon={icon} on={checked} />
      <Words label={label} detail={detail} />
      {children}
      <Switch checked={checked} onChange={onChange} />
    </label>
  );
}

/** A row with something else at its end: a button, a choice. */
export function Line({ icon, on, label, detail, children }: { icon: LucideIcon; on?: boolean; label: string; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-[14px] px-[16px] py-[12px]">
      <Mark icon={icon} on={on} />
      <Words label={label} detail={detail} />
      {children && <div className="flex shrink-0 gap-[8px]">{children}</div>}
    </div>
  );
}

/** A row that leads to where something else is set up. */
export function Way({ icon, label, detail, onClick }: { icon: LucideIcon; label: string; detail?: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group flex w-full items-center gap-[14px] px-[16px] py-[12px] text-left transition-colors duration-150 hover:bg-gold-1/[0.03]">
      <Mark icon={icon} />
      <Words label={label} detail={detail} />
      <ChevronRight size={16} className="shrink-0 text-grey-2 transition-colors duration-150 group-hover:text-gold-2" />
    </button>
  );
}

/** One of a few, side by side. */
export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (id: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`relative -ml-px h-[34px] min-w-0 flex-1 truncate border px-[10px] text-[13px] transition-colors duration-150 first:ml-0 ${value === o.id ? "z-[1] border-gold-3 bg-gold-6/70 text-gold-1" : "border-hex-line2 bg-hex-black/40 text-grey-1 hover:text-gold-1"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
