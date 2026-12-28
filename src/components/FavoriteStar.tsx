// The star in the corner of a Collection card: there while the thing is a favorite, else once the
// pointer is on the card (its box has the class `group`).
import { Star } from "lucide-react";
import { t } from "@/i18n";

export function FavoriteStar({ on, onToggle, className = "" }: { on: boolean; onToggle: () => void; className?: string }) {
  const label = on ? t("Remove from favorites") : t("Add to favorites");
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`absolute z-10 flex h-[26px] w-[26px] items-center justify-center bg-hex-black/80 transition-[opacity,color] duration-150 ${on ? "text-gold-2" : "text-grey-1 opacity-0 hover:text-gold-2 focus-visible:opacity-100 group-hover:opacity-100"} ${className}`}
    >
      <Star size={14} fill={on ? "currentColor" : "none"} />
    </button>
  );
}
