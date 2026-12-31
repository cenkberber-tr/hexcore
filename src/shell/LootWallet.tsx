// The currencies only Loot uses, where the client has them: Mythic Essence at the right end of the
// sub-tabs (with the Mythic Shop's "?" after it), and on The Sanctum under them, next to Ancient
// Sparks with a button that buys more.
import { useState } from "react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { ESSENCE_ICON } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { openSparks, useSparks } from "@/features/loot/sanctum/data";
import { useRollingCount } from "@/features/loot/Tray";
import { MythicHelp } from "@/features/loot/MythicHelp";
import { t } from "@/i18n";

const WALLET = '/lol-inventory/v1/wallet?currencyTypes=["lol_mythic_essence"]';
const SPARK_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/currency/icons/ancient_spark.svg";
const COUNT = "flex h-[28px] items-center gap-[3px] rounded-full border border-grey-1/50 bg-hex-black pl-[4px] pr-[6px] font-display text-[14px] font-bold tracking-[0.075em] text-gold-1";

function Amount({ value }: { value: number }) {
  return <>{formatNumber(useRollingCount(value))}</>;
}

function Sparks() {
  const { sparks } = useSparks();
  return (
    <span className={COUNT} title={t("Ancient Sparks")}>
      <img src={SPARK_ICON} alt="" className="h-[16px] w-[16px]" draggable={false} />
      {sparks === undefined ? "–" : <Amount value={sparks} />}
      <button
        type="button"
        onClick={() => openSparks()}
        aria-label={t("Buy Ancient Sparks")}
        title={t("Buy Ancient Sparks")}
        className="ml-[6px] flex h-[18px] w-[18px] items-center justify-center rounded-full border border-gold-4 bg-grey-4 text-gold-soft transition-colors duration-150 hover:border-gold-2 hover:text-gold-1"
      >
        <svg width="9" height="9" viewBox="0 0 9 9" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M4.5 0v9M0 4.5h9" />
        </svg>
      </button>
    </span>
  );
}

export function LootWallet() {
  const page = useNav((s) => s.page);
  const { data } = useLcuQuery<Record<string, number>>(WALLET, { refetchOn: ["/lol-inventory/v1/wallet", "/lol-loot/v1/player-loot"], keep: true });
  const mythic = data?.lol_mythic_essence;
  const [help, setHelp] = useState(false);
  const shop = page === "mythic-shop";
  return (
    <div className={`absolute flex items-center ${page === "sanctum" ? "right-[30px] top-[30px] gap-[10px]" : `top-[5px] gap-[20px] ${shop ? "right-[19px]" : "right-[30px]"}`}`}>
      <button type="button" onClick={() => useNav.getState().go("mythic-shop")} title={t("Mythic Essence")} className={`${COUNT} transition-colors hover:text-gold-2`}>
        <img src={ESSENCE_ICON.mythic} alt="" className="h-[16px] w-[16px]" draggable={false} />
        {mythic === undefined ? "–" : <Amount value={mythic} />}
      </button>
      {page === "sanctum" && <Sparks />}
      {shop && (
        <button type="button" onClick={() => setHelp(true)} title={t("Rotational Shop")} aria-label={t("Rotational Shop")} className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-gold-3 font-display text-[13px] font-bold leading-none text-hex-black transition-colors hover:bg-gold-1">
          ?
        </button>
      )}
      <MythicHelp open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
