// Pieces every Collection tab shares: what you own of an inventory type, the framed total with
// its counts, and the loading state.
import { useMemo, type ReactNode } from "react";
import { GameImage, InlineError, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { formatNumber } from "@/lib/format";
import type { InventoryItem } from "@/lib/types";

/** "20260728T140000.000Z" → ms (0 when unknown). */
function riotDate(s: string | undefined): number {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : 0;
}

/**
 * Items of one inventory type you can use, with their purchase dates. Like the
 * client this counts what the inventory marks "owned: false" but gives you
 * anyway (the starter icons 0–29, free emotes); only rentals are left out.
 */
export function useOwned(type: string) {
  const q = useLcuQuery<InventoryItem[]>(`/lol-inventory/v2/inventory/${type}`);
  const map = useMemo(() => new Map((q.data ?? []).filter((i) => i.owned || !i.rental).map((i) => [i.itemId, riotDate(i.purchaseDate)])), [q.data]);
  return { ...q, map };
}

export const LEGACY_ICON = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/skins-viewer/icon-legacy.png";

/** A count under the total that filters the grid when clicked (a rarity gem, Legacy, Chromas). */
export function CountButton({ icon, value, title, active, onClick }: { icon: string; value: number; title: string; active?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`flex flex-col items-center gap-[9px] px-[3px] py-[3px] transition-colors duration-150 ${
        active ? "bg-gold-6/40 outline outline-1 outline-gold-3" : onClick ? "hover:bg-hex-raised/50" : "cursor-default"
      }`}
    >
      <GameImage src={icon} alt="" className="h-[19px] w-[19px] object-contain" />
      <span className={`text-[12px] leading-none ${active ? "text-gold-1" : "text-grey-1"}`}>{value}</span>
    </button>
  );
}

/**
 * The client's framed total: a gold frame with a notch at the top, the count in
 * a ring ("59 total owned skins"), and under it optional counts (gems, legacy).
 */
export function TotalPanel({ value, label, children }: { value: number | string; label: string; children?: ReactNode }) {
  return (
    // Measured on the client: a 138 ring whose middle sits on the frame's top edge, counts under it.
    <div className={`relative -mt-[3px] ${children ? "pb-[8px]" : "pb-[20px]"}`}>
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 top-[69px] border border-[#785a28] bg-[#010a13]/60 shadow-[inset_0_0_24px_rgba(0,0,0,0.5)]">
        <span className="absolute inset-[4px] border border-[#785a28]/50" />
      </span>
      <div className="relative mx-auto flex h-[138px] w-[138px] flex-col items-center justify-center rounded-full border-2 border-[#785a28] bg-[#010a13] shadow-[inset_0_0_24px_rgba(200,155,60,0.12)]">
        <div className="font-display text-[36px] font-bold leading-none text-[#c8aa6e]">{typeof value === "number" ? formatNumber(value) : value}</div>
        <div className="mt-[6px] max-w-[100px] text-center text-[13px] leading-[16px] text-[#a09b8c]">{label}</div>
      </div>
      <div className="relative px-[14px]">{children}</div>
    </div>
  );
}

export function Loading({ error }: { error?: string | null }) {
  if (error) return <InlineError message={error} />;
  return (
    <div className="flex h-60 items-center justify-center">
      <Spinner size={26} />
    </div>
  );
}
