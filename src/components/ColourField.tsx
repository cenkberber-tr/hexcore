// Any colour: ready ones, a field and a hue strip to drag on, or its code. What is dragged over is
// only tried; it is chosen when the pointer lets go.
//
// Our own field, not the browser's colour input: its window doesn't open inside the client.
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import type { Hsv } from "@/lib/iconColors";
import { hexToHsv, hsvToHex, readHex } from "@/lib/rowColor";
import { t } from "@/i18n";

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

/** A surface to drag on; x and y come as 0 to 1. Arrow keys move by a step. */
function Track({
  label,
  value,
  now,
  max,
  className,
  style,
  onMove,
  onDone,
  onStep,
  children,
}: {
  label: string;
  value: string;
  now: number;
  max: number;
  className: string;
  style: React.CSSProperties;
  onMove: (x: number, y: number) => void;
  onDone: () => void;
  onStep: (dx: number, dy: number) => void;
  children: ReactNode;
}) {
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width, 1), clamp((e.clientY - r.top) / r.height, 1));
  };
  const key = (e: KeyboardEvent) => {
    const dx = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const dy = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    onStep(dx, dy);
  };
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuetext={value}
      aria-valuenow={Math.round(now)}
      aria-valuemin={0}
      aria-valuemax={max}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      onLostPointerCapture={onDone}
      onKeyDown={key}
      className={`relative cursor-pointer touch-none border border-[#3c3c41] outline-none focus-visible:border-gold-2 ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}

export function ColourField({
  saved,
  start,
  ready = [],
  onTry,
  onChoose,
  clear,
}: {
  saved: string | undefined;
  /** Where the field stands without one. */
  start: string;
  /** Colours to choose with one click. */
  ready?: readonly string[];
  onTry: (colour: string) => void;
  onChoose: (colour: string | null) => void;
  /** The button that takes the colour away. */
  clear?: string;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(saved ?? start));
  const [code, setCode] = useState(saved ?? "");
  const latest = useRef<string | null>(null);
  const hex = hsvToHex(hsv);

  const show = (next: Hsv) => {
    const color = hsvToHex(next);
    setHsv(next);
    setCode(color);
    latest.current = color;
    onTry(color);
  };
  const save = () => {
    if (latest.current) onChoose(latest.current);
    latest.current = null;
  };
  const choose = (color: string | null) => {
    latest.current = null;
    if (color) setHsv(hexToHsv(color));
    setCode(color ?? "");
    onChoose(color);
  };
  // Closed in the middle of a drag: what shows is what stays.
  useEffect(() => save, []); // eslint-disable-line react-hooks/exhaustive-deps

  const [h, s, v] = hsv;
  return (
    <>
      {ready.length > 0 && <div className="mb-[10px] grid grid-cols-6 gap-[6px]">
        {ready.map((c) => (
          <button
            key={c}
            type="button"
            data-sound="social"
            aria-label={c}
            aria-pressed={saved === c}
            onClick={() => choose(c)}
            className={`flex h-[24px] w-[24px] items-center justify-center border transition-colors duration-150 ${saved === c ? "border-gold-1" : "border-hex-black hover:border-gold-2"}`}
            style={{ backgroundColor: c }}
          >
            <Check size={14} strokeWidth={3} className={`text-gold-1 drop-shadow-[0_1px_1px_#000] transition-opacity duration-150 ${saved === c ? "" : "opacity-0"}`} />
          </button>
        ))}
      </div>}
      <Track
        label={t("Shade")}
        value={hex}
        now={s}
        max={100}
        className="h-[96px]"
        style={{ background: `linear-gradient(0deg, #000, transparent), linear-gradient(90deg, #fff, ${hsvToHex([h, 100, 100])})` }}
        onMove={(x, y) => show([h, x * 100, (1 - y) * 100])}
        onDone={save}
        onStep={(dx, dy) => (show([h, clamp(s + dx * 4, 100), clamp(v - dy * 4, 100)]), save())}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute -ml-[6px] -mt-[6px] h-[12px] w-[12px] rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(var(--hex-black))]"
          style={{ left: `${s}%`, top: `${100 - v}%`, backgroundColor: hex }}
        />
      </Track>
      <Track
        label={t("Hue")}
        value={`${Math.round(h)}°`}
        now={h}
        max={360}
        className="mt-[10px] h-[12px]"
        style={{ background: "linear-gradient(90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)" }}
        // Just short of the end: 360° is red again and would send the mark back to the start.
        onMove={(x) => show([x * 359.9, s, v])}
        onDone={save}
        onStep={(dx) => (show([clamp(h + dx * 4, 359.9), s, v]), save())}
      >
        <span aria-hidden className="pointer-events-none absolute -bottom-[3px] -top-[3px] -ml-[3px] w-[6px] border border-hex-black bg-white" style={{ left: `${h / 3.6}%` }} />
      </Track>
      <div className="mt-[12px] flex items-center gap-[8px]">
        <input
          value={code}
          maxLength={7}
          spellCheck={false}
          aria-label={t("Color code")}
          placeholder="#rrggbb"
          onChange={(e) => {
            setCode(e.target.value);
            const typed = e.target.value.trim().replace(/^#/, "").length === 6 ? readHex(e.target.value) : null;
            if (!typed) return;
            setHsv(hexToHsv(typed));
            onChoose(typed);
          }}
          onBlur={() => setCode(saved ?? "")}
          className="h-[26px] w-0 flex-1 border border-[#3c3c41] bg-[#0a1428] px-[7px] text-[12px] text-gold-1 outline-none transition-colors duration-150 placeholder:text-[#5b5a56] focus:border-gold-2"
        />
        {clear && <button
          type="button"
          data-sound="social"
          disabled={!saved}
          onClick={() => choose(null)}
          className="h-[26px] border border-[#3c3c41] px-[9px] text-[12px] text-gold-soft transition-[color,border-color,opacity] duration-150 enabled:hover:border-gold-2 enabled:hover:text-gold-1 disabled:cursor-default disabled:opacity-45"
        >
          {clear}
        </button>}
      </div>
    </>
  );
}
