// The chroma button on the skin in the middle of the carousel, and its list, as in the client: a
// preview on the map's own ground, the name and a swatch for each. Hovering one shows it; the ones you own can be chosen.
// Skins that come in forms instead of colours use the same list.
import { useEffect, useRef, useState } from "react";
import { Pop } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { t } from "@/i18n";
import { CS_ART } from "./art";

export interface ChildSkin {
  id: number;
  name: string;
  unlocked: boolean;
  disabled?: boolean;
  colors?: string[];
  chromaPreviewPath?: string | null;
  tilePath?: string;
  splashPath?: string;
}
export interface CarouselSkin {
  id: number;
  name: string;
  unlocked: boolean;
  disabled?: boolean;
  isBase?: boolean;
  tilePath?: string;
  championId?: number;
  chromaPreviewPath?: string | null;
  childSkins?: ChildSkin[];
}

/** The skin itself first, then its colours: the ones you own, then the rest, in the client's order. */
export function chromasOf(skin: CarouselSkin): ChildSkin[] {
  const children = (skin.childSkins ?? []).filter((c) => !c.disabled && c.id !== skin.id);
  if (!children.length) return [];
  return [skin, ...children.sort((a, b) => Number(b.unlocked) - Number(a.unlocked) || a.id - b.id)];
}

/** Two halves for two colours, one for one; the plain skin has none and gets the client's cream with a red line. */
function swatch(colors?: string[]) {
  const [a, b] = colors ?? [];
  if (!a) return "linear-gradient(135deg, rgb(var(--gold-1)) 0 48%, #be1e37 48% 52%, rgb(var(--gold-1)) 52%)";
  return !b || b === a ? a : `linear-gradient(135deg, ${a} 0 50%, ${b} 50%)`;
}

export function ChromaPicker({ skin, ground, selected, onPick }: { skin: CarouselSkin; /** The picture behind the preview. */ ground: string; /** The skin or chroma chosen now. */ selected: number; onPick: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  const list = chromasOf(skin);
  if (!list.length) return null;
  const chosen = list.find((c) => c.id === selected) ?? list[0]!;
  const shown = list.find((c) => c.id === hovered) ?? chosen;
  return (
    <div ref={box} className="relative">
      <button type="button" title={t("Chromas")} aria-label={t("Chromas")} aria-expanded={open} onClick={() => setOpen(!open)} className="group relative block h-[26px] w-[26px]">
        <img src={CS_ART.chroma} alt="" className={`absolute inset-0 h-full w-full transition-opacity duration-150 group-hover:opacity-0 ${open ? "opacity-0" : ""}`} />
        <img src={CS_ART.chromaHover} alt="" className={`absolute inset-0 h-full w-full transition-opacity duration-150 group-hover:opacity-100 ${open ? "" : "opacity-0"}`} />
      </button>
      <Pop show={open} className="absolute bottom-[36px] left-1/2 z-[150] -ml-[154px]">
        <div className="w-[308px] border-[1.5px] border-gold-4 bg-black shadow-[0_0_24px_rgba(0,0,0,.6)]">
          <div className="relative h-[315px] overflow-hidden border-b border-gold-5 bg-hex-black bg-cover bg-center" style={{ backgroundImage: `url("${ground}")` }}>
            {/* All of them at once, one visible: moving along the swatches never shows an empty box. */}
            {list.map((c) => {
              const picture = c.chromaPreviewPath ?? c.tilePath;
              return (
                picture && (
                  <span key={c.id} className={`absolute inset-0 transition-opacity duration-150 ${c.id === shown.id ? "" : "opacity-0"}`}>
                    <GameImage src={lcuAssetUrl(picture)} alt="" className="h-full w-full object-contain" />
                  </span>
                )
              );
            })}
            <div className="absolute inset-x-[12px] bottom-[10px] text-center font-display text-[22px] font-bold leading-[26px] text-[#f7f0de] [text-shadow:0_0_6px_rgb(var(--hex-black)),0_1px_2px_rgb(var(--hex-black))]">
              {shown.name}
              {!shown.unlocked && <div className="font-sans text-[12px] font-normal italic leading-[16px] text-[#a09b8c]">{t("Not owned")}</div>}
            </div>
          </div>
          <div className="flex max-h-[92px] min-h-[40px] flex-wrap items-center justify-center overflow-y-auto py-[7px]">
            {list.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.unlocked ? c.name : `${c.name} · ${t("Not owned")}`}
                aria-pressed={c.id === chosen.id}
                aria-disabled={!c.unlocked}
                onMouseEnter={() => setHovered(c.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(c.id)}
                onBlur={() => setHovered(null)}
                onClick={() => c.unlocked && c.id !== chosen.id && onPick(c.id)}
                className={`group/swatch relative flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full ${c.unlocked ? "" : "cursor-default"}`}
              >
                {c.unlocked ? (
                  <>
                    <span
                      aria-hidden
                      className={`absolute inset-0 rounded-full bg-[linear-gradient(180deg,rgb(var(--gold-3))_0%,#916c30_33%,rgb(var(--gold-3))_75%,rgb(var(--gold-soft))_100%)] transition-opacity duration-150 group-hover/swatch:opacity-100 ${c.id === chosen.id ? "" : "opacity-0"}`}
                    />
                    <span aria-hidden className="relative block h-[22px] w-[22px] rounded-full border-2 border-hex-black" style={{ background: swatch(c.colors) }} />
                  </>
                ) : (
                  <>
                    <img src={CS_ART.skinLocked} alt="" className="absolute inset-0 h-full w-full object-contain transition-opacity duration-150 group-hover/swatch:opacity-0" />
                    <img src={CS_ART.skinLockedHover} alt="" className="absolute inset-0 h-full w-full object-contain opacity-0 transition-opacity duration-150 group-hover/swatch:opacity-100" />
                  </>
                )}
              </button>
            ))}
          </div>
        </div>
        {/* The arrow to the button. */}
        <span aria-hidden className="absolute bottom-[-6px] left-1/2 -ml-[6px] h-[12px] w-[12px] rotate-45 border-b-[1.5px] border-r-[1.5px] border-gold-4 bg-black" />
      </Pop>
    </div>
  );
}
