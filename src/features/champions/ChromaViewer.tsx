// A skin's chromas: every colour with its picture, its name and whether you own it, the way the
// client's chroma picker shows them. Opened from a skin's "N chromas" badge in Champion Info.
import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { t } from "@/i18n";

export interface ChromaInfo {
  id: number;
  name: string;
  chromaPath?: string;
  /** One or two colours for the swatch. */
  colors?: string[];
}

/** "Ay Canavarı Annie (Yakut)" → "Yakut": the chroma's own name, without the skin's. */
export function chromaLabel(name: string, skinName: string): string {
  const inParens = /\(([^)]+)\)\s*$/.exec(name)?.[1];
  if (inParens) return inParens;
  return name.startsWith(skinName) ? name.slice(skinName.length).trim() || name : name;
}

/** A round swatch: one colour, or two halves. */
export function Swatch({ colors, size = 14 }: { colors?: string[]; size?: number }) {
  const [a = "#555", b = a] = colors ?? [];
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full border border-hex-black/80 shadow-[0_0_0_1px_rgb(var(--gold-2)/0.5)]"
      style={{ width: size, height: size, background: a === b ? a : `linear-gradient(135deg, ${a} 50%, ${b} 50%)` }}
    />
  );
}

export function ChromaViewer({
  skinName,
  chromas,
  owned,
  onClose,
}: {
  skinName: string;
  chromas: ChromaInfo[];
  owned?: Set<number> | null;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState(chromas[0]?.id ?? null);
  useEffect(() => setPicked(chromas[0]?.id ?? null), [chromas]);
  const current = chromas.find((c) => c.id === picked) ?? chromas[0];
  const ownedCount = chromas.filter((c) => owned?.has(c.id)).length;

  return (
    <div className="mb-4 border border-gold-4/70 bg-hex-black/80">
      <div className="flex items-center justify-between gap-3 border-b border-hex-line px-3 py-2">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold text-gold-1">{skinName}</div>
          <div className="text-[11px] text-grey-faint">
            {t("{n} chromas", { n: chromas.length })}
            {ownedCount > 0 && ` · ${t("You own {n} of them", { n: ownedCount })}`}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label={t("Close")} className="shrink-0 p-1 text-grey-2 hover:text-gold-1">
          <X size={14} />
        </button>
      </div>
      <div className="flex gap-3 p-3">
        {/* The picked chroma, large. */}
        {current && (
          <div className="flex w-[180px] shrink-0 flex-col items-center gap-2">
            <GameImage src={lcuAssetUrl(current.chromaPath)} alt={current.name} className="h-[180px] w-[180px] object-contain" />
            <div className="flex items-center gap-1.5 text-center text-[12px] text-gold-1">
              <Swatch colors={current.colors} />
              {chromaLabel(current.name, skinName)}
            </div>
            {owned?.has(current.id) && (
              <span className="flex items-center gap-0.5 text-[10px] uppercase tracking-wider text-teal-soft">
                <Check size={10} strokeWidth={3} /> {t("Owned")}
              </span>
            )}
          </div>
        )}
        {/* Every chroma as a swatch button. */}
        <div className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fill,minmax(64px,1fr))] content-start gap-2">
          {chromas.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setPicked(c.id)}
              title={chromaLabel(c.name, skinName)}
              className={`relative flex flex-col items-center gap-1 border p-1 transition-colors ${
                c.id === current?.id ? "border-gold-2 bg-gold-6/40" : "border-hex-line hover:border-gold-4"
              }`}
            >
              <GameImage src={lcuAssetUrl(c.chromaPath)} alt="" className="h-12 w-12 object-contain" />
              <span className="flex w-full items-center justify-center gap-1">
                <Swatch colors={c.colors} size={10} />
                <span className="truncate text-[9.5px] text-grey-1">{chromaLabel(c.name, skinName)}</span>
              </span>
              {owned?.has(c.id) && <Check size={10} strokeWidth={3} className="absolute right-1 top-1 text-teal-soft" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
