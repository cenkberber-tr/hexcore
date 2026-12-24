// The currencies only Loot uses, at the right end of its sub-tabs as in the client: Mythic Essence
// on every page, and on The Sanctum also Ancient Sparks with a button that buys more.
import { Plus } from "lucide-react";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { ESSENCE_ICON } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { useNav } from "@/stores/navigation";
import { openSparks, useSparks } from "@/features/loot/sanctum/data";
import { useRollingCount } from "@/features/loot/Tray";
import { t } from "@/i18n";

const WALLET = '/lol-inventory/v1/wallet?currencyTypes=["lol_mythic_essence"]';
const SPARK_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/currency/icons/ancient_spark.svg";
const COUNT = "flex items-center gap-[6px] font-display text-[14px] font-bold tabular-nums text-gold-1";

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
        className="flex h-[18px] w-[18px] items-center justify-center rounded-full border border-grey-2 text-grey-1 transition-colors duration-150 hover:border-gold-2 hover:text-gold-1"
      >
        <Plus size={11} strokeWidth={2.5} />
      </button>
    </span>
  );
}

export function LootWallet() {
  const page = useNav((s) => s.page);
  const { data } = useLcuQuery<Record<string, number>>(WALLET, { refetchOn: ["/lol-inventory/v1/wallet", "/lol-loot/v1/player-loot"], keep: true });
  const mythic = data?.lol_mythic_essence;
  return (
    <div className="ml-auto flex items-center gap-[18px]">
      {page === "sanctum" && <Sparks />}
      <button type="button" onClick={() => useNav.getState().go("mythic-shop")} title={t("Mythic Essence")} className={`${COUNT} transition-colors hover:text-gold-2`}>
        <img src={ESSENCE_ICON.mythic} alt="" className="h-[16px] w-[16px]" draggable={false} />
        {mythic === undefined ? "–" : <Amount value={mythic} />}
      </button>
    </div>
  );
}
