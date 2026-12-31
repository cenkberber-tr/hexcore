// The Mythic Shop's own guide, behind the "?" next to its Mythic Essence, in the client's words.
import { Modal } from "@/components/Modal";
import { FlatButton } from "@/features/client-tools/play/FlatButton";
import { t } from "@/i18n";
import { ESSENCE_ART, RoundButton, STATIC_ART } from "./sanctum/parts";

const CLOCK = `url(${STATIC_ART}/images/hextech-ui-icons/clock.svg) center / 100% 100% no-repeat`;

// The client's own pictures for these rows aren't on CommunityDragon; these are its nearest ones.
const rows = () => [
  { art: ESSENCE_ART, title: t("The Mythic Shop"), text: t("The new Mythic shop now features a variety of exclusive content. Use Mythic Essence to redeem them.") },
  { clock: true, title: t("Rotating Rewards"), text: t("Content in the Mythic shop is available for a limited time. Offers rotate Daily and Weekly. Check back in for new items!") },
  { art: `${STATIC_ART}/images/currency/tokens/mythic_essence_plethora.png`, title: t("Second Chances"), text: t("Prestige Skins and other exclusive items may be featured here at a later time. Check back often for updates.") },
];

export function MythicHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("Rotational Shop")} className="relative w-[520px]">
      <RoundButton aria-label={t("Close")} title={t("Close")} onClick={onClose} className="absolute right-[8px] top-[8px] z-10">
        <svg width="10" height="10" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M1 1l10 10M11 1L1 11" />
        </svg>
      </RoundButton>
      <h2 className="uppercase pb-[12px] pt-[18px] text-center font-display text-[18px] font-bold leading-[22px] tracking-[0.05em] text-grey-1">{t("Rotational Shop")}</h2>
      {rows().map((r) => (
        <div key={r.title} className="flex min-h-[125px] items-center bg-gradient-to-r from-grey-4/60 to-transparent">
          <span className="flex h-[100px] w-[110px] shrink-0 items-center justify-center pl-[10px]">
            {r.clock ? <span aria-hidden className="h-[48px] w-[48px] bg-gold-2" style={{ WebkitMask: CLOCK, mask: CLOCK }} /> : <img src={r.art} alt="" draggable={false} className="h-[80px] w-[80px] object-contain" />}
          </span>
          <div className="pl-[12px] pr-[10px]">
            <h3 className="font-display text-[14px] font-bold uppercase leading-[24px] tracking-[0.07em] text-gold-1">{r.title}</h3>
            <p className="text-[12px] leading-[20px] tracking-[0.03em] text-grey-1">{r.text}</p>
          </div>
        </div>
      ))}
      <div className="flex justify-center pb-[14px] pt-[16px]">
        <FlatButton primary onClick={onClose} className="!w-[181px] uppercase">
          {t("Start shopping")}
        </FlatButton>
      </div>
    </Modal>
  );
}
