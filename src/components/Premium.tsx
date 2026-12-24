// How a premium feature shows where it isn't open: in its place, dimmed, with a mark that leads to the
// panel's Premium page.
import { useEffect, useRef, type ReactNode } from "react";
import { Gem } from "lucide-react";
import { english } from "@/components/EnglishWords";
import type { FeatureId } from "@/lib/features";
import { openPanel } from "@/stores/panel";
import { useFeature } from "@/stores/premium";
import { t } from "@/i18n";

export function PremiumMark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex h-[18px] shrink-0 items-center gap-[4px] border border-gold-4 bg-hex-black px-[6px] font-display text-[10px] font-bold uppercase leading-none tracking-[0.05em] text-gold-2 ${className}`}>
      <Gem size={10} strokeWidth={2.2} /> {english(t("Premium"))}
    </span>
  );
}

export function PremiumOnly({ id, children, className = "" }: { id: FeatureId; children: ReactNode; className?: string }) {
  const open = useFeature(id);
  const inner = useRef<HTMLDivElement>(null);
  // Not reached with Tab either (React 18 has no prop for it).
  useEffect(() => {
    if (inner.current) inner.current.inert = !open;
  }, [open]);
  return (
    <div className={`relative ${className}`}>
      <div ref={inner} className={`h-full transition-opacity duration-200 ${open ? "" : "opacity-40"}`}>
        {children}
      </div>
      {!open && (
        <button type="button" onClick={() => openPanel("premium", id)} aria-label={t("Premium feature: see what it is")} title={t("Premium feature: see what it is")} className="group absolute inset-0 z-[1] flex items-start justify-end p-[10px]">
          <PremiumMark className="transition-colors duration-150 group-hover:border-gold-2 group-hover:text-gold-1" />
        </button>
      )}
    </div>
  );
}
