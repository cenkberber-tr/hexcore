// The pieces the client's own Settings pages are made of, at the client's sizes: section titles,
// checkboxes, sliders with their value in the label, dropdowns.
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ExternalLink } from "lucide-react";
import { Checkbox, Select } from "@/components/ui";
import { t } from "@/i18n";

export const SETTINGS_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-settings/global/default";

/** What Restore Defaults does on the page that shows. */
export const ResetContext = createContext<MutableRefObject<(() => unknown) | null>>({ current: null });

/** Gives the page's own Restore Defaults to the dialog's button. */
export function useReset(reset: () => unknown) {
  const slot = useContext(ResetContext);
  useEffect(() => {
    slot.current = reset;
    return () => {
      // The next page may have put its own there already.
      if (slot.current === reset) slot.current = null;
    };
  }, [slot, reset]);
}

/** A titled part of a page. `id`s of its rows are in settingsIndex.ts. */
export function Section({ title, children, first = false }: { title?: string; children: ReactNode; first?: boolean }) {
  return (
    <section className={first ? "" : "mt-[20px]"}>
      {title && <h3 className="mb-[10px] font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] text-gold-1">{title}</h3>}
      {children}
    </section>
  );
}

/** One setting of the client: a search result scrolls here and lights it up. */
export function Line({ id, children, className = "mb-[15px]" }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <div data-setting={id} className={className}>
      {children}
    </div>
  );
}

export function Check({
  id,
  label,
  checked,
  onChange,
  tip,
  note,
  disabled,
  className,
}: {
  id?: string;
  label: ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  /** Shown over the row, as the client's. */
  tip?: string;
  /** The small gold line under it. */
  note?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Line id={id} className={className}>
      <span className="block w-fit max-w-full" title={tip}>
        <Checkbox checked={checked} onChange={onChange} disabled={disabled} label={label} />
      </span>
      {note && <p className="text-[10px] font-bold leading-[14px] text-gold-3">{note}</p>}
    </Line>
  );
}

/** The slider's own label, over it. */
export const Caption = ({ children }: { children: ReactNode }) => <div className="mb-[4px] text-[12px] leading-[16px] text-grey-1">{children}</div>;

/**
 * A 0 to 100 slider, saved when it is let go, as the client does. `label` names it with the value
 * it stands at.
 */
export function Slide({
  id,
  value,
  label,
  onSave,
  disabled,
  step = 1,
  width = 396,
  after,
  className,
}: {
  id?: string;
  value: number;
  label: (n: number) => string;
  onSave: (n: number) => void;
  disabled?: boolean;
  step?: number;
  width?: number;
  /** Right of the slider. */
  after?: ReactNode;
  className?: string;
}) {
  const [held, setHeld] = useState<number | null>(null);
  const now = useRef<number | null>(null);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const commit = () => {
    const v = now.current;
    now.current = null;
    setHeld(null);
    if (v !== null) saveRef.current(v);
  };
  // Closed while it is held: the last value still counts.
  useEffect(() => () => void (now.current !== null && saveRef.current(now.current)), []);
  const shown = held ?? value;
  return (
    <Line id={id} className={className}>
      <Caption>{label(shown)}</Caption>
      <div className="flex items-center gap-[8px]">
        <input
          type="range"
          min={0}
          max={100}
          step={step}
          value={shown}
          disabled={disabled}
          onChange={(e) => {
            now.current = Number(e.target.value);
            setHeld(now.current);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          aria-label={label(shown)}
          className="lol-range block max-w-full transition-opacity duration-150 disabled:pointer-events-none disabled:opacity-40"
          style={{ "--fill": `${shown}%`, width } as CSSProperties}
        />
        {after}
      </div>
    </Line>
  );
}

export function Drop({
  id,
  label,
  note,
  value,
  options,
  onChange,
  disabled,
  className,
}: {
  id?: string;
  label: string;
  note?: string;
  value: string;
  options: { value: string; label: string; disabled?: boolean }[];
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Line id={id} className={className}>
      <div className="mb-[8px] text-[12px] leading-[16px] text-grey-1">{label}</div>
      <Select size="sm" className="w-[234px]" value={value} onChange={onChange} options={options} disabled={disabled} aria-label={label} />
      {note && <div className="mt-[6px] text-[11px] leading-[14px] text-grey-muted">{note}</div>}
    </Line>
  );
}

/** A web address, opened in the browser. */
export function WebLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <button type="button" title={url} onClick={() => void openUrl(url).catch(() => undefined)} className="flex h-[20px] items-center gap-[5px] text-[12px] text-teal-3 transition-colors duration-150 hover:text-teal-1">
      {children}
      <ExternalLink size={11} />
    </button>
  );
}

export const withValue = (label: string) => (n: number) => t("{name}: {value}", { name: t(label), value: n });
