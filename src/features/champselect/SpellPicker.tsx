// The client's summoner spell box: what the spell under the pointer does on top, all of the mode's
// spells below, an arrow to the slot being filled. Sizes are the client's at 1280 x 720.
import { useEffect, useState } from "react";
import { Pop } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { stripTags } from "@/lib/ddragon";
import { playSound } from "@/lib/sounds";
import { t } from "@/i18n";
import type { SpellInfo } from "./SpellTip";

export function SpellPicker({ slot, spells, current, onPick, className = "bottom-[67px] left-[-94px]", pointer }: { slot: 1 | 2 | null; spells: SpellInfo[]; /** The spell in the slot being filled. */ current: number; onPick: (id: number) => void; /** Another place than over champion select's slots; `pointer` is then how far down its arrow on the left side is. */ className?: string; pointer?: number }) {
  const [hovered, setHovered] = useState<number | null>(null);
  // Closing keeps the arrow and the text where they were.
  const [last, setLast] = useState<1 | 2>(slot ?? 1);
  useEffect(() => {
    if (slot) setLast(slot);
    else setHovered(null);
  }, [slot]);
  const shown = spells.find((s) => s.id === hovered) ?? spells.find((s) => s.id === current);
  return (
    <Pop show={slot !== null} className={`absolute z-[150] ${className}`}>
      <div className="relative w-[273px] border-2 border-gold-4 bg-hex-black px-[17px] pb-[20px] shadow-[0_0_24px_rgba(0,0,0,.6)]">
        <div className="flex h-[232px] flex-col items-center pt-[36px] text-center">
          <div className="font-display text-[20px] font-bold leading-[26px] text-gold-1">{shown?.name}</div>
          <div className="mt-[6px] min-h-0 flex-1 overflow-hidden text-[12px] leading-[16px] text-grey-1">
            {shown?.description && <p>{stripTags(shown.description)}</p>}
            {!!shown?.cooldown && <p className="mt-[6px]">{t("Base cooldown: {n} seconds.", { n: shown.cooldown })}</p>}
          </div>
          <span aria-hidden className="mb-[21px] mt-[8px] block h-px w-[55px] shrink-0 bg-gold-4" />
        </div>
        <div className="grid grid-cols-4 gap-[11px]">
          {spells.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-label={s.name}
              aria-pressed={s.id === current}
              onMouseEnter={() => (playSound("gridHover"), setHovered(s.id))}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(s.id)}
              onBlur={() => setHovered(null)}
              onClick={() => onPick(s.id)}
              className={`h-[50px] w-[50px] overflow-hidden border outline-none transition-[border-color,filter] duration-150 hover:border-gold-1 hover:brightness-125 focus-visible:border-gold-1 ${s.id === current ? "border-gold-2" : "border-grey-3"}`}
            >
              {s.iconPath && <GameImage src={lcuAssetUrl(s.iconPath)} alt="" className="h-full w-full" />}
            </button>
          ))}
        </div>
        {/* 94 to the slots, and to the middle of each: 18 and 65. */}
        {pointer !== undefined ? <span aria-hidden className="absolute left-[-8px] h-[13px] w-[13px] rotate-45 border-b-2 border-l-2 border-gold-4 bg-hex-black" style={{ top: pointer }} /> : <span aria-hidden className="absolute bottom-[-8px] h-[13px] w-[13px] rotate-45 border-b-2 border-r-2 border-gold-4 bg-hex-black transition-[left] duration-200" style={{ left: 94 + (last === 1 ? 18 : 65) - 8 }} />}
      </div>
    </Pop>
  );
}
