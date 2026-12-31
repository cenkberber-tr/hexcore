// The client's timer (shared-reset-timer): a gold clock and the words, on a dark pill, on nothing,
// or small and gold on a card.
const CLOCK = "url(https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/hextech-ui-icons/clock.svg) center / 100% 100% no-repeat";

export function ResetTimer({ text, look = "pill", title }: { text: string; look?: "pill" | "plain" | "gold"; title?: string }) {
  const box = look === "gold" ? "rounded-full bg-gold-3 px-[6px] py-[2px] text-[11px] text-black" : `text-[14px] text-grey-1 ${look === "pill" ? "rounded-full bg-hex-black/55 px-[15px] py-[6px]" : "py-[6px]"}`;
  return (
    <span title={title} className={`inline-flex items-center whitespace-nowrap leading-[14px] ${box}`}>
      <span aria-hidden className={`mb-[2px] mt-[2px] h-[13px] w-[13px] shrink-0 ${look === "gold" ? "-ml-[2px] mr-[3px] bg-black" : "-ml-[2px] mr-[8px] bg-gold-soft"}`} style={{ WebkitMask: CLOCK, mask: CLOCK }} />
      {text}
    </span>
  );
}
