// Settings › App and data, "Hexcore in the client": the shortcuts for going out of the client and back in,
// and for putting Hexcore aside for a moment. A row's button waits for the new keys; Escape, or a press elsewhere, leaves the old ones.
import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { isTaken, shortcutOf } from "@/lib/shortcut";
import { useAttachment } from "@/stores/attachment";
import { ATTACH_KEYS, PEEK_KEYS, useSettings } from "@/stores/settings";
import { t, tk } from "@/i18n";
import { Row } from "./parts";

const SHORTCUTS = {
  attachKeys: { usual: ATTACH_KEYS, other: "peekKeys", title: tk("Shortcut"), detail: tk("Takes Hexcore out of the client and back in.") },
  peekKeys: { usual: PEEK_KEYS, other: "attachKeys", title: tk("Show the client at once"), detail: tk("Puts Hexcore aside in a moment and brings it back, even when Hexcore is stuck.") },
} as const;

export function ShortcutRow({ id }: { id: keyof typeof SHORTCUTS }) {
  const { usual, other, title, detail } = SHORTCUTS[id];
  const keys = useSettings((s) => s[id]);
  const set = useSettings((s) => s.set);
  const [waiting, setWaiting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!waiting) return;
    // The app's own keys rest meanwhile (App.tsx): the present shortcut can be pressed, too.
    useAttachment.setState({ choosing: true });
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat || ["Control", "Shift", "Alt", "AltGraph", "Meta"].includes(e.key)) return;
      if (e.key === "Escape") return setWaiting(false);
      const next = shortcutOf(e);
      if (!next) return setRefused(t("Use a function key, or Ctrl with a letter or number."));
      if (isTaken(next) || next === useSettings.getState()[other]) return setRefused(t("{keys} is already in use.", { keys: next }));
      set(id, next);
      setWaiting(false);
    };
    const onDown = (e: PointerEvent) => !button.current?.contains(e.target as Node) && setWaiting(false);
    const stop = () => setWaiting(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("blur", stop);
      setRefused(null);
      useAttachment.setState({ choosing: false });
    };
  }, [waiting, set, id, other]);

  return (
      <Row title={t(title)} detail={refused ? <span className="text-loss">{refused}</span> : waiting ? t("Press the new keys. Escape cancels.") : t(detail)}>
        {keys !== usual && !waiting && (
          <button type="button" className="lol-btn-ghost lol-btn-sm !px-[9px]" onClick={() => set(id, usual)} title={t("Back to {keys}", { keys: usual })} aria-label={t("Back to {keys}", { keys: usual })}>
            <RotateCcw size={12} />
          </button>
        )}
        <button ref={button} type="button" aria-pressed={waiting} onClick={() => setWaiting((w) => !w)} className={`lol-btn-ghost lol-btn-sm min-w-[120px] justify-center !normal-case ${waiting ? "!border-gold-2 !text-gold-1" : ""}`}>
          {waiting ? t("Waiting…") : keys}
        </button>
      </Row>
  );
}
