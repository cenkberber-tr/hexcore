// The colour behind a friend's row, opened from their right-click menu: ready colours, any colour
// from the field and the hue strip, or its code. The row shows it at once, beside the picker.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ColourField } from "@/components/ColourField";
import { DURATION, useTransition } from "@/components/motion";
import { ROW_COLORS } from "@/lib/rowColor";
import { wholePixel } from "@/lib/wholePixel";
import { useFriendColors } from "@/stores/friendColors";
import { SOCIAL_W } from "./metrics";
import type { MenuAt } from "./FriendMenu";
import { t } from "@/i18n";

function Picker({ puuid }: { puuid: string }) {
  const saved = useFriendColors((s) => s.colors[puuid]);
  const { set, attempt } = useFriendColors.getState();
  return <ColourField saved={saved} start={ROW_COLORS[6]} ready={ROW_COLORS} onTry={(color) => attempt({ puuid, color })} onChoose={(color) => set(puuid, color)} clear={t("No color")} />;
}

export function FriendColorPicker({ at, onClose }: { at: MenuAt | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const pop = useTransition(DURATION.micro);

  // Left of the social column, so the row it colours stays in view.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    const EDGE = 6;
    const right = Math.min(at.x - 4, window.innerWidth - SOCIAL_W - EDGE);
    setPos({
      left: wholePixel(Math.max(EDGE, right - el.offsetWidth)),
      top: wholePixel(Math.max(EDGE, Math.min(at.y - 30, window.innerHeight - el.offsetHeight - EDGE))),
    });
  }, [at]);

  useEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onClose);
    };
  }, [at, onClose]);

  return createPortal(
    <AnimatePresence>
      {at && (
        <motion.div
          ref={ref}
          key={at.friend.id}
          role="dialog"
          aria-label={t("Row color")}
          data-friend-color
          style={{ left: pos.left, top: pos.top }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: DURATION.micro * 0.7 } }}
          transition={pop}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-[150] w-[200px] border border-gold-4 bg-hex-black p-[12px] shadow-[0_8px_30px_rgba(0,0,0,0.85)]"
        >
          <div className="mb-[10px] truncate text-[12px] font-bold text-gold-1">{at.friend.gameName}</div>
          <Picker puuid={at.friend.puuid} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
