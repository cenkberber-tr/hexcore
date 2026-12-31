// The small controls of party voice: its volume slider and the client's picture buttons.
import { useEffect, useRef, useState, type CSSProperties } from "react";

export const VOICE_ART = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-premade-voice/global/default";

/** How often a dragged slider tells the client, as the client's own does. */
const SEND_EVERY = 250;

/** A volume slider. While it is dragged it shows its own value; the client's comes back after. */
export function Level({ value, label, disabled, onSet }: { value: number; label: (n: number) => string; disabled?: boolean; onSet: (v: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const timers = useRef<{ send?: number; release?: number }>({});
  const latest = useRef({ v: value, onSet });
  latest.current.onSet = onSet;
  useEffect(
    () => () => {
      window.clearTimeout(timers.current.release);
      if (!timers.current.send) return;
      // Closed mid-drag: the last value still counts.
      window.clearTimeout(timers.current.send);
      timers.current.send = undefined;
      latest.current.onSet(latest.current.v);
    },
    [],
  );

  function change(v: number) {
    setHeld(v);
    latest.current.v = v;
    timers.current.send ??= window.setTimeout(() => {
      timers.current.send = undefined;
      latest.current.onSet(latest.current.v);
    }, SEND_EVERY);
    window.clearTimeout(timers.current.release);
    timers.current.release = window.setTimeout(() => setHeld(null), 1500);
  }

  const shown = held ?? value;
  return (
    <input
      type="range"
      min={0}
      max={100}
      value={shown}
      disabled={disabled}
      onChange={(e) => change(Number(e.target.value))}
      aria-label={label(shown)}
      title={label(shown)}
      className="lol-range min-w-0 flex-1 transition-opacity duration-150 disabled:pointer-events-none disabled:opacity-40"
      style={{ "--fill": `${shown}%` } as CSSProperties}
    />
  );
}

/** One of the client's 18 px picture buttons: its normal, hover and pressed art. */
export function ArtButton({
  name,
  label,
  disabled,
  disabledArt,
  pressed,
  sound,
  onClick,
}: {
  name: string;
  /** Its press sound, when not the social column's (lib/interfaceSounds). */
  sound?: string;
  label: string;
  disabled?: boolean;
  /** Its own picture when off; without one it is dimmed. */
  disabledArt?: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  const url = (file: string) => `url(${VOICE_ART}/${file}.png)`;
  return (
    // The tooltip sits on the box: a disabled button gives none.
    <span title={label} className="block h-[18px] w-[18px] shrink-0">
      <button
        type="button"
        data-sound={sound}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={pressed}
        style={{ "--art": url(disabled && disabledArt ? disabledArt : `${name}-default`), "--art-hover": url(`${name}-hover`), "--art-down": url(`${name}-click`) } as CSSProperties}
        className={`block h-full w-full bg-cover transition-opacity duration-150 [background-image:var(--art)] enabled:hover:[background-image:var(--art-hover)] enabled:active:[background-image:var(--art-down)] ${
          disabled && !disabledArt ? "opacity-30" : ""
        }`}
      />
    </span>
  );
}
