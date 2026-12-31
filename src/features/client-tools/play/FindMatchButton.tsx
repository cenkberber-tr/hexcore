// The Find Match button with the client's films.
import { useEffect, useRef, useState } from "react";
import { Spinner, Toggle } from "@/components/ui";
import { playSound } from "@/lib/sounds";
import { useAutomation } from "@/stores/automation";
import { VideoLayers } from "@/components/VideoLayers";
import { t, useLang } from "@/i18n";
import { useReduceMotion } from "@/components/motion";
import { PARTIES } from "@/features/client-tools/play/queueInfo";

/** The client's own button videos (rcp-fe-lol-static-assets): hextech light round Find Match. */
export const STATIC_VIDEOS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/videos";
type FindMatchVideo = "intro" | "idle" | "hover" | "active";
const FIND_MATCH_VIDEOS: FindMatchVideo[] = ["intro", "idle", "hover", "active"];
const BUTTONS = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/buttons";
const FIND_MATCH_PICTURES = {
  default: `${BUTTONS}/find_match_default.png`,
  hover: `${BUTTONS}/find_match_hover.png`,
  active: `${BUTTONS}/find_match_active.png`,
  disabled: `${PARTIES}/button-find-match-disabled.png`,
};
/**
 * Find Match as the client draws it (find-match-button-wrapper, 188x48): the button picture
 * for its state, and over it the client's videos with transparency (230x100, 21px out to the
 * sides and 27px above): an intro when it becomes usable, an idle loop, a hover loop and a
 * flash on click. The footer wings run out from its top edge. With Reduce motion only the
 * pictures show (the hover picture on hover).
 */
export function FindMatchButton({ enabled, label, busy, title, onClick }: { enabled: boolean; label: string; busy: boolean; title?: string; onClick: () => void }) {
  const reduceMotion = useReduceMotion();
  const lang = useLang();
  const [hover, setHover] = useState(false);
  const [down, setDown] = useState(false);
  const [clicked, setClicked] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // The intro plays again whenever the button becomes usable. A button disabled under the pointer
  // sends no mouse-leave, so the hover is read afresh.
  useEffect(() => {
    setHover(!!root.current?.matches(":hover"));
    if (!enabled) {
      setIntroDone(false);
      setClicked(false);
    }
  }, [enabled]);
  const playing: FindMatchVideo | null = reduceMotion ? null : clicked ? "active" : !enabled ? null : !introDone ? "intro" : hover ? "hover" : "idle";
  const picture = !enabled ? "disabled" : down ? "active" : hover && reduceMotion ? "hover" : "default";
  return (
    <div ref={root} className="relative h-[48px] w-[188px] shrink-0">
      <span aria-hidden className="pointer-events-none absolute left-[-110px] top-0 h-[28px] w-[122px] bg-cover" style={{ backgroundImage: `url(${PARTIES}/footer-wing.png)` }} />
      <span aria-hidden className="pointer-events-none absolute right-[-110px] top-0 h-[28px] w-[122px] -scale-x-100 bg-cover" style={{ backgroundImage: `url(${PARTIES}/footer-wing.png)` }} />
      <button
        type="button"
        data-sound="none"
        disabled={!enabled}
        title={title}
        onClick={() => {
          setClicked(true);
          playSound("findMatch");
          onClick();
        }}
        onMouseEnter={() => {
          setHover(true);
          if (enabled) playSound("findMatchHover");
        }}
        onMouseLeave={() => (setHover(false), setDown(false))}
        onMouseDown={() => setDown(true)}
        onMouseUp={() => setDown(false)}
        className="absolute inset-0 disabled:cursor-default"
      >
        {/* The state pictures stacked, crossfading. */}
        {Object.entries(FIND_MATCH_PICTURES).map(([name, url]) => (
          <span
            key={name}
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[length:188px_47px] bg-top bg-no-repeat transition-opacity duration-150"
            style={{ backgroundImage: `url(${url})`, opacity: name === picture ? 1 : 0 }}
          />
        ))}
        {!reduceMotion && (
          <VideoLayers
            names={FIND_MATCH_VIDEOS}
            src={(name) => `${STATIC_VIDEOS}/find-match-button-${name}.webm`}
            current={playing}
            loop={(name) => name === "idle" || name === "hover"}
            onEnded={(name) => (name === "intro" ? setIntroDone(true) : name === "active" && setClicked(false))}
            className="pointer-events-none absolute left-[-21px] top-[-27px] h-[100px] w-[230px] max-w-none"
          />
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] transition-colors duration-150 ${lang === "en" ? "uppercase" : ""} ${
            !enabled ? "text-[#808080]" : down ? "text-teal-4" : "text-white"
          }`}
        >
          {busy ? <Spinner size={14} /> : label}
        </span>
      </button>
    </div>
  );
}
/** The same setting as in Champion Select, for queues with a match-found prompt. */
export function AutoAcceptToggle() {
  const autoAccept = useAutomation((s) => s.autoAccept);
  const set = useAutomation((s) => s.set);
  // Short, so the row fits beside every tab and the saved lobbies' count; the whole of it on hover.
  return (
    <span title={t("Auto-accept matches")}>
      <Toggle compact checked={autoAccept} onChange={(v) => set({ autoAccept: v })} label={t("Auto-accept")} />
    </span>
  );
}
