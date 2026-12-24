// The client's text popups over the bottom row of Profile › Overview (Honor, Trophy, Banner): a
// heading and what it means. The trophy and banner texts follow lib/clashArt.
import { HoverPopup } from "./HoverPopup";

/** Centred over its 144px slot, or moved by `shift` to stay on the page. */
export function SlotTip({ title, lines, shift = 0 }: { title: string; lines: string[]; shift?: number }) {
  const width = 260;
  return (
    <HoverPopup left={(144 - width) / 2 + shift} pointer={width / 2 - shift}>
      <span className="flex flex-col items-center px-[16px] pb-[14px] pt-[12px] text-center" style={{ width: width - 2 }}>
        <span className="client-caps font-display text-[14px] font-bold leading-[18px] tracking-[0.075em] text-gold-1">{title}</span>
        {lines.map((l) => (
          <span key={l} className="mt-[7px] font-body text-[12px] leading-[16px] tracking-[0.025em] text-[#a09b8c]">
            {l}
          </span>
        ))}
      </span>
    </HoverPopup>
  );
}
