// The client's introduction to The Sanctum: what Ancient Sparks are for, and the Mythic Shop.
import { Modal } from "@/components/Modal";
import { clientText } from "../names";
import { SANCTUM_ART } from "./parts";

export function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const card = (art: string, id: string) => (
    <div className="flex h-[320px] w-[275px] flex-col justify-end border border-[#1e2328] bg-[#1e2328] bg-cover shadow-[0_3px_3px_#000]" style={{ backgroundImage: `url(${SANCTUM_ART}/${art})` }}>
      <div className="flex min-h-[150px] flex-col justify-end bg-[linear-gradient(0deg,rgb(var(--hex-black))_50%,rgb(var(--hex-black)/.85)_69%,transparent)] p-[20px] text-center">
        <h3 className="font-display text-[18px] font-bold uppercase leading-[22px] tracking-[0.05em] text-gold-1">{clientText(`banner_about_${id}_title`)}</h3>
        <p className="mt-[6px] text-[13px] leading-[18px] text-[#a09b8c]">{clientText(`banner_about_${id}_desc`)}</p>
      </div>
    </div>
  );
  return (
    <Modal open={open} onClose={onClose} label={clientText("banner_about_sanctum")} className="w-[900px]">
      <div className="flex flex-col items-center bg-cover pb-[22px] pt-[26px]" style={{ backgroundImage: `url(${SANCTUM_ART}/sanctum_bg.png)` }}>
        <p className="font-display text-[16px] font-bold uppercase leading-[28px] text-[#a09b8c]">{clientText("banner_about_title")}</p>
        <h2 className="font-display text-[30px] font-bold uppercase leading-[34px] tracking-[0.05em] text-gold-1">{clientText("banner_about_sanctum")}</h2>
        <div className="my-[24px] flex gap-[14px]">
          {card("spark_about.png", "ancient_spark")}
          {card("me_update.png", "mythic_shop")}
        </div>
        <button type="button" className="lol-btn" onClick={onClose}>
          {clientText("banner_about_ok_button")}
        </button>
      </div>
    </Modal>
  );
}
