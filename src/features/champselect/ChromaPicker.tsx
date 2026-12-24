// The chroma button on the skin in the middle of the carousel, and its list, as in the client: a
// preview on the map's own ground, the name and a swatch for each. Hovering one shows it; the ones you own can be chosen.
// Skins that come in forms instead of colours use the same list. Sizes and lines are the client's own
// (champ-select-chroma-modal, uikit-framed-icon and the flyout frame of rcp-fe-lol-uikit, 16.24).
import { useEffect, useRef, useState } from "react";
import { Pop } from "@/components/motion";
import { GameImage } from "@/components/ui";
import { lcuAssetUrl } from "@/lib/assets";
import { playSound } from "@/lib/sounds";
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

const RING = "absolute inset-0 rounded-full bg-gradient-to-b shadow-[0_0_2px_rgb(var(--hex-black))]";

/** The flyout frame's lower edge: the second line under the border, and the arrow it runs into. */
function FrameFoot() {
  return (
    <svg aria-hidden width={310} height={15} viewBox="0 0 310 15" fill="none" className="pointer-events-none absolute left-0 top-full" strokeWidth={1.4}>
      <path d="M8 0 L12 4 H298 L302 0 Z" className="fill-hex-black" />
      <path d="M143 -2 L155 12 L167 -2" className="fill-hex-black stroke-gold-4" strokeWidth={1.8} />
      <path d="M8 0 L12 4 H152 L155 7 L158 4 H298 L302 0" className="stroke-gold-4" />
    </svg>
  );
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
      <button type="button" title={t("Chromas")} aria-label={t("Chromas")} aria-expanded={open} onClick={() => (open || playSound("chromasOpen"), setOpen(!open))} className="group relative block h-[26px] w-[26px]">
        {/* The client's framed round button: a gold ring, a dark one inside it, then the colours. */}
        <span aria-hidden className={`${RING} from-gold-3 to-gold-4`} />
        <span aria-hidden className={`${RING} from-gold-1 to-gold-3 transition-opacity duration-150 group-hover:opacity-100 ${open ? "" : "opacity-0"}`} />
        <span aria-hidden className="absolute inset-[2px] rounded-full bg-hex-black" />
        <img src={CS_ART.chroma} alt="" className={`absolute inset-[4px] h-[18px] w-[18px] transition-opacity duration-150 group-hover:opacity-0 ${open ? "opacity-0" : ""}`} />
        <img src={CS_ART.chromaHover} alt="" className={`absolute inset-[4px] h-[18px] w-[18px] transition-opacity duration-150 group-hover:opacity-100 ${open ? "" : "opacity-0"}`} />
        <span aria-hidden className={`absolute inset-[3px] rounded-full shadow-[inset_0_0_3px_2px_rgba(1,10,19,.75)] transition-opacity duration-150 group-hover:opacity-0 ${open ? "opacity-0" : ""}`} />
      </button>
      <Pop show={open} className="absolute bottom-[39px] left-1/2 z-[150] -ml-[155px]">
        <div className="w-[310px] border-2 bg-black shadow-[0_0_0_1px_rgba(1,10,19,.48),0_0_10px_3px_rgba(0,0,0,.5)] [border-image:linear-gradient(to_top,rgb(var(--gold-4)),rgb(var(--gold-5))_50%)_1]">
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
            <div className="absolute inset-x-[12px] bottom-[10px] text-center font-display text-[24px] font-bold leading-[28px] text-[#f7f0de] [text-shadow:0_0_6px_rgb(var(--hex-black)),0_1px_2px_rgb(var(--hex-black))]">
              {shown.name}
              {!shown.unlocked && <div className="font-sans text-[12px] font-normal italic leading-[16px] text-[#a09b8c]">{t("Not owned")}</div>}
            </div>
          </div>
          <div className="flex max-h-[106px] min-h-[54px] flex-wrap items-center justify-center overflow-y-auto py-[7px]">
            {list.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-label={c.unlocked ? c.name : `${c.name} · ${t("Not owned")}`}
                aria-pressed={c.id === chosen.id}
                aria-disabled={!c.unlocked}
                onMouseEnter={() => (playSound("gridHover"), setHovered(c.id))}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(c.id)}
                onBlur={() => setHovered(null)}
                onClick={() => c.unlocked && c.id !== chosen.id && (playSound("chromaPick"), onPick(c.id))}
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
                  <img src={CS_ART.chromaLocked} alt="" className="absolute inset-0 h-full w-full object-contain transition-[filter] duration-150 group-hover/swatch:brightness-150" />
                )}
              </button>
            ))}
          </div>
        </div>
        <FrameFoot />
      </Pop>
    </div>
  );
}
