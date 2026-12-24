// Pieces every Collection tab shares: what you own of an inventory type, the framed total with
// its counts, and the loading state.
import { useMemo, type ReactNode } from "react";
import { GameImage, InlineError, Spinner } from "@/components/ui";
import { useLcuQuery } from "@/hooks/useLcuQuery";
import { formatNumber } from "@/lib/format";
import type { InventoryItem } from "@/lib/types";

/** "20260728T140000.000Z" → ms (0 when unknown). */
export function riotDate(s: string | undefined): number {
  const m = s?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : 0;
}

/**
 * Items of one inventory type you can use, with their purchase dates. Like the
 * client this counts what the inventory marks "owned: false" but gives you
 * anyway (the starter icons 0–29, free emotes); only rentals are left out.
 */
export function useOwned(type: string) {
  const q = useLcuQuery<InventoryItem[]>(`/lol-inventory/v2/inventory/${type}`, { refetchOn: [`/lol-inventory/v2/inventory/${type}`] });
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

const FRAMES = "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-collections/global/default/images/control-panel";

/** The client's frame art behind a side panel: fixed top and bottom, the middle stretched to fit. */
export function PanelFrame({ art, top, bottom }: { art: "control-panel-frame" | "square-hextech-frame"; top: number; bottom: number }) {
  const piece = (name: string) => ({ backgroundImage: `url(${FRAMES}/${art}-${name}.png)`, backgroundSize: "100% 100%" });
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 flex flex-col">
      <span className="shrink-0" style={{ height: top, ...piece("top") }} />
      <span className="min-h-0 flex-1" style={piece("mid")} />
      <span className="shrink-0" style={{ height: bottom, ...piece("bot") }} />
    </span>
  );
}

/**
 * The client's framed total: a gold frame with a notch at the top, the count in
 * a ring ("59 total owned skins"), and under it optional counts (gems, legacy).
 */
export function TotalPanel({ value, label, children }: { value: number | string; label: string; children?: ReactNode }) {
  return (
    <div className={`relative ${children ? "pb-[18px]" : "pb-[20px]"}`}>
      <PanelFrame art="control-panel-frame" top={144} bottom={13} />
      <div className="relative flex h-[144px] flex-col items-center pt-[34px]">
        <div className="bg-gradient-to-b from-gold-soft via-gold-2 via-35% to-gold-4 bg-clip-text font-display text-[40px] font-bold leading-[44px] text-transparent">
          {typeof value === "number" ? formatNumber(value) : value}
        </div>
        <div className="mt-[2px] max-w-[100px] text-center font-display text-[12px] leading-[16px] tracking-[0.05em] text-[#a09b8c]">{label}</div>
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
