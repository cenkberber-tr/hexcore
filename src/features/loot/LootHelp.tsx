// The client's "Hextech Crafting" help: what everything on the page is, in the client's own words.
import { Modal } from "@/components/Modal";
import { t } from "@/i18n";
import { LOOT_ASSETS } from "./art";
import { clientText } from "./names";

const TRAY = `${LOOT_ASSETS}/tray_icons`;
const HELP = `${LOOT_ASSETS}/help_images`;

function Section({ id, text = id, pictures }: { id: string; text?: string; pictures?: { src: string; key: string }[] }) {
  const title = clientText(`loot_help_modal_text_title_${id}`);
  const body = clientText(`loot_help_modal_text_description_${text}`);
  if (!title && !body) return null;
  return (
    <section className="mt-[22px]">
      <h3 className="font-display text-[14px] font-bold uppercase tracking-[0.075em] text-gold-1">{title}</h3>
      {pictures && (
        <div className="my-[12px] flex justify-center gap-[34px]">
          {pictures.map((p) => (
            <figure key={p.key} className="flex w-[84px] flex-col items-center gap-[6px]">
              <span className="flex h-[36px] items-center">
                <img src={p.src} alt="" className="h-[36px] w-[64px] object-contain" />
              </span>
              <figcaption className="text-[12px] leading-[15px] text-gold-soft">{clientText(`loot_help_modal_text_${p.key}`)}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <p className="mt-[6px] text-[12px] leading-[18px] text-[#a09b8c]">{body}</p>
    </section>
  );
}

export function LootHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label={t("Hextech Crafting")} className="w-[560px]">
      <div className="px-[28px] pb-[18px] pt-[24px] text-center">
        <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{t("Hextech Crafting")}</h2>
        <p className="mt-[6px] text-[12px] text-[#a09b8c]">{t("Quick start guide to Hextech Crafting")}</p>
        <div className="mt-[8px] h-[430px] overflow-y-auto pr-[14px] [scrollbar-gutter:stable]">
          <Section
            id="essence_me"
            pictures={[
              { src: `${TRAY}/currency_cosmetic.png`, key: "orange_essence" },
              { src: `${TRAY}/currency_champion.png`, key: "blue_essence" },
              { src: `${TRAY}/currency_mythic.png`, key: "mythic_essence" },
            ]}
          />
          <Section id="chest" />
          <Section id="rarity" pictures={["epic", "legendary", "mythic", "ultimate"].map((r) => ({ src: `${HELP}/rarity_${r}.png`, key: `rarity_${r}` }))} />
          <Section id="reroll" />
          <Section id="upgrade" />
          <Section id="forge" text="forge_me" />
          <Section id="disenchant" text="disenchant_me" />
        </div>
        <button type="button" className="lol-btn mt-[16px]" onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    </Modal>
  );
}
