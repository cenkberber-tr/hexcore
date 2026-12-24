// Buying Ancient Sparks with RP: how many, what that comes to, and what is left of today's limit.
// Opened from the counter beside the sub-tabs, or by a roll that needs more than you have; those
// go on to the roll by themselves, as in the client.
import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Spinner } from "@/components/ui";
import { ESSENCE_ICON } from "@/lib/assets";
import { formatNumber } from "@/lib/format";
import { openPayments } from "@/lib/payments";
import { sparkOffer } from "@/lib/sanctum";
import { localeTag, t } from "@/i18n";
import { clientText } from "../names";
import { buySparks, StillPending, useSparkDialog, useSparkEntry, useSparkLimits, useSparks } from "./data";
import { RoundButton, SANCTUM_ART, SPARK_ICON } from "./parts";

export function SparkDialog({ bannerId, onBought }: { bannerId: string; onBought: (roll: number | null) => void }) {
  const { open, quantity: start, roll } = useSparkDialog();
  const { data: entry, loading } = useSparkEntry(bannerId);
  const { data: limits } = useSparkLimits();
  const { sparks, rp } = useSparks();
  const [quantity, setQuantity] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setQuantity(start);
    setError(null);
  }, [open, start]);

  const offer = sparkOffer(entry, limits);
  const close = () => useSparkDialog.setState({ open: false });
  // A roll's missing sparks are the least that helps.
  const least = roll === null ? 1 : start;
  const most = Math.max(least, offer?.left ?? least);
  const step = (n: number) => setQuantity((q) => Math.min(most, Math.max(least, q + n)));
  const total = offer ? offer.price * quantity : 0;
  const short = offer !== null && rp !== undefined && total > rp;
  const over = offer !== null && quantity > offer.left;

  const buy = async () => {
    if (busy || !offer || short || over) return;
    setBusy(true);
    setError(null);
    try {
      await buySparks(bannerId, quantity, offer.price);
      close();
      onBought(roll);
    } catch (e) {
      setError(e instanceof StillPending ? t("The client hasn't answered yet. Look at your sparks in a moment before trying again.") : t("The sparks couldn't be bought. Check your balance and try again."));
    } finally {
      setBusy(false);
    }
  };
  const row = "flex items-center justify-between py-[7px] text-[13px]";
  return (
    <Modal open={open} onClose={close} dismissible={!busy} label={clientText("banner_about_ancient_spark_title")} className="w-[440px]">
      <div className="px-[28px] pb-[22px] pt-[24px] text-center">
        <h2 className="font-display text-[20px] font-bold uppercase leading-[24px] tracking-[0.05em] text-gold-1">{clientText("banner_about_ancient_spark_title")}</h2>
        <span aria-hidden className="mx-auto mt-[16px] block h-[120px] w-[180px] bg-cover bg-[center_25%]" style={{ backgroundImage: `url(${SANCTUM_ART}/spark_about.png)`, maskImage: "radial-gradient(closest-side, #000 55%, transparent)", WebkitMaskImage: "radial-gradient(closest-side, #000 55%, transparent)" }} />
        <p className="mt-[10px] text-[13px] leading-[19px] text-[#a09b8c]">{roll === null ? clientText("banner_about_ancient_spark_desc") : clientText("banner_top_up_info", { tokenCount: start, rollType: roll })}</p>
        <div className="mt-[16px] flex items-center justify-center gap-[14px]">
          <RoundButton aria-label={t("One fewer")} disabled={busy || quantity <= least} onClick={() => step(-1)}>
            <Minus size={13} strokeWidth={2.5} />
          </RoundButton>
          <span className="flex w-[96px] items-center justify-center gap-[8px] font-display text-[24px] font-bold tabular-nums text-gold-1">
            <img src={SPARK_ICON} alt="" className="h-[22px] w-[22px]" />
            {quantity}
          </span>
          <RoundButton aria-label={t("One more")} disabled={busy || quantity >= most} onClick={() => step(1)}>
            <Plus size={13} strokeWidth={2.5} />
          </RoundButton>
          <button type="button" className="lol-btn-ghost !h-[28px] !px-[12px]" disabled={busy || quantity + 10 > most} onClick={() => step(10)}>
            +10
          </button>
        </div>
        <div className="mt-[16px] divide-y divide-[#1e2328] border-y border-[#1e2328] text-[#a09b8c]">
          <div className={row}>
            <span>{t("You have")}</span>
            <span className="flex items-center gap-[12px] tabular-nums text-gold-1">
              <span className="flex items-center gap-[5px]">
                <img src={SPARK_ICON} alt="" className="h-[13px] w-[13px]" />
                {sparks === undefined ? "–" : formatNumber(sparks)}
              </span>
              <span className="flex items-center gap-[5px]">
                <img src={ESSENCE_ICON.rp} alt="" className="h-[13px] w-[13px]" />
                {rp === undefined ? "–" : formatNumber(rp)}
              </span>
            </span>
          </div>
          <div className={row}>
            <span>{t("Left today")}</span>
            <span className="tabular-nums text-gold-1" title={offer?.refill ? new Date(offer.refill).toLocaleString(localeTag()) : undefined}>
              {offer ? formatNumber(offer.left) : "–"}
            </span>
          </div>
          <div className={row}>
            <span>{t("Total")}</span>
            <span className={`flex items-center gap-[5px] font-bold tabular-nums ${short ? "text-[#ff2345]" : "text-gold-1"}`}>
              <img src={ESSENCE_ICON.rp} alt="" className="h-[14px] w-[14px]" />
              {offer ? formatNumber(total) : "–"}
            </span>
          </div>
        </div>
        {/* Its place is kept, so the buttons don't move when it is filled. */}
        <p className="mt-[10px] min-h-[34px] text-[12px] leading-[17px] text-[#ff2345]">
          {error ?? (!offer && !loading ? t("Ancient Sparks aren't on sale right now.") : over ? t("That is more than you can still buy today.") : short ? t("You don't have enough RP.") : "")}
        </p>
        <div className="mt-[6px] flex justify-center gap-[12px]">
          <button type="button" className="lol-btn-ghost" disabled={busy} onClick={close}>
            {t("Cancel")}
          </button>
          {short ? (
            <button type="button" className="lol-btn" onClick={() => void openPayments("rp")}>
              {t("Buy RP")}
            </button>
          ) : (
            <button type="button" className="lol-btn min-w-[150px] justify-center" disabled={busy || !offer || over} onClick={() => void buy()}>
              {busy ? <Spinner size={14} /> : t("Buy for {n} RP", { n: formatNumber(total) })}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
