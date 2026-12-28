// What the stage shows while nothing is chosen (the client leaves it empty): the chests you have,
// one click from their own stage, and what disenchanting the spare shards would give.
import { formatNumber } from "@/lib/format";
import { essenceIconOf } from "@/lib/assets";
import { pickEssence, pickTotal, type MassCategory } from "@/lib/lootRules";
import type { LootItem } from "@/lib/types";
import { t } from "@/i18n";
import { LOOT_ASSETS, LootTileArt } from "./art";
import { knownName, nameOf } from "./names";

const TITLE = "font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em] text-gold-1";
const Line = () => <span aria-hidden className="my-[12px] h-[20px] w-[270px] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${LOOT_ASSETS}/mass_disenchant/hextech_header_line.png)` }} />;

export function StageRest({ chests, proposal, onOpen, onMass }: { chests: LootItem[]; proposal: MassCategory[]; onOpen: (item: LootItem, rect: DOMRect) => void; onMass: () => void }) {
  const picks = proposal.flatMap((c) => c.picks);
  const spare = pickTotal(picks);
  if (chests.length === 0 && spare === 0)
    return <p className="max-w-[320px] text-center text-[13px] leading-[19px] text-grey-1">{t("Choose something on the left to see what it can become.")}</p>;
  return (
    <div className="flex max-w-[560px] flex-col items-center text-center">
      {chests.length > 0 && (
        <>
          <h2 className={TITLE}>{t("Ready to open")}</h2>
          <Line />
          <div className="flex max-h-[260px] flex-wrap justify-center gap-x-[22px] gap-y-[18px] overflow-y-auto overflow-x-hidden px-[10px] py-[4px]">
            {chests.map((i) => (
              <button key={i.lootId} type="button" onClick={(e) => onOpen(i, e.currentTarget.getBoundingClientRect())} className="group/tile flex w-[104px] flex-col items-center gap-[10px]">
                <span className="relative isolate block h-[69px] w-[69px] bg-hex-black">
                  <LootTileArt item={i} name={nameOf(i)} lit={false} />
                  <span className="absolute bottom-[3px] right-[5px] font-display text-[13px] font-medium leading-[16px] tracking-[0.075em] text-gold-soft [text-shadow:0_0_3px_#000,0_0_3px_#000]">{formatNumber(i.count)}</span>
                </span>
                <span className="line-clamp-2 text-[12px] leading-[16px] text-grey-1 transition-colors duration-150 group-hover/tile:text-gold-1">{nameOf(i)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {spare > 0 && (
        <div className={`flex flex-col items-center ${chests.length ? "mt-[44px]" : ""}`}>
          <h2 className={TITLE}>{t("Shards you don't need")}</h2>
          <Line />
          <p className="max-w-[340px] text-[13px] leading-[19px] text-grey-1">{t("{n} shards are duplicates or of things you own. Disenchanting them gives:", { n: spare })}</p>
          <div className="mt-[12px] flex items-center gap-[26px] font-display text-[16px] font-bold tracking-[0.075em] text-gold-1">
            {pickEssence(picks).map(([id, n]) => (
              <span key={id} className="flex items-center gap-[6px]" title={knownName(id)}>
                <img src={essenceIconOf(id) ?? ""} alt="" className="h-[24px] w-[24px] object-contain" />+{formatNumber(n)}
              </span>
            ))}
          </div>
          <button type="button" className="lol-btn mt-[20px] h-[34px] min-w-[170px] justify-center" onClick={onMass}>
            {t("Multi-Disenchant")}
          </button>
        </div>
      )}
    </div>
  );
}
