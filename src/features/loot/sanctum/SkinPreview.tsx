// The banner skin's abilities, each with a short clip, as in the client's preview.
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useReduceMotion } from "@/components/motion";
import { lcuAssetUrl, skinFullSplashUrl } from "@/lib/assets";
import { t } from "@/i18n";
import { clientText } from "../names";
import { PageLayer } from "./parts";

export interface SkinFeature {
  description: string;
  longDescription?: string;
  iconPath: string;
  videoPath: string;
}

const EDGE = "linear-gradient(90deg,transparent,#000 26%)";
const asset = (path: string) => lcuAssetUrl(`/lol-game-data/assets/${path}`) ?? "";

export function SkinPreview({ skinId, name, features, onClose }: { skinId: number; name: string; features: SkinFeature[]; onClose: () => void }) {
  const reduce = useReduceMotion();
  const [n, setN] = useState(0);
  const [playing, setPlaying] = useState(!reduce);
  const video = useRef<HTMLVideoElement>(null);
  const now = features[n]!;
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (playing) void v.play().catch(() => undefined);
    else v.pause();
  }, [playing, n]);
  return (
    <PageLayer label={clientText("banner_skin_preview")} onClose={onClose}>
      {/* Stands to the right of the panel, as the client places it; its left edge fades into the page. */}
      <img src={skinFullSplashUrl(skinId)} alt="" className="absolute left-[200px] top-0 h-[720px] w-[1280px] max-w-none object-cover" style={{ maskImage: EDGE, WebkitMaskImage: EDGE }} draggable={false} />
      <span aria-hidden className="absolute inset-y-0 left-0 w-3/4 bg-[linear-gradient(95deg,rgba(0,0,0,.54)_51%,transparent_97%)]" />
      <div className="absolute left-[60px] top-[20px] flex h-[560px] w-[593px] flex-col border-2 border-gold-5 bg-hex-black">
        <div className="flex h-[78px] shrink-0 flex-col items-center justify-center px-[12px] text-center">
          <h2 className="font-display text-[24px] font-bold uppercase leading-[28px] tracking-[0.05em] text-gold-1">{name}</h2>
          <p className="mt-[3px] font-display text-[12px] font-bold uppercase tracking-[0.075em] text-grey-1">{clientText("banner_skin_preview")}</p>
        </div>
        <div className="relative h-[330px] shrink-0 overflow-hidden bg-black outline outline-1 outline-gold-4">
          <video key={now.videoPath} ref={video} src={asset(now.videoPath)} loop muted playsInline autoPlay={playing} className="h-full w-full object-cover" />
          <button
            type="button"
            aria-label={playing ? t("Pause") : t("Play")}
            onClick={() => setPlaying((p) => !p)}
            className="absolute bottom-[10px] right-[10px] flex h-[30px] w-[30px] items-center justify-center border border-gold-2 bg-hex-black/70 text-gold-soft transition-colors hover:border-gold-1 hover:text-gold-1"
         >
            {playing ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-[24px] text-center text-[#ccc4b3]">
          <p className="font-display text-[14px] font-bold uppercase leading-[18px] tracking-[0.075em]">{now.description}</p>
          {now.longDescription && <p className="mt-[4px] line-clamp-2 text-[13px] leading-[18px] opacity-80">{now.longDescription}</p>}
        </div>
        <div className="flex shrink-0 justify-center gap-[22px] pb-[14px]">
          {features.map((f, k) => (
            <button
              key={f.videoPath || k}
              type="button"
              title={f.description}
              aria-label={f.description}
              aria-pressed={k === n}
              onClick={() => {
                setN(k);
                setPlaying(true);
              }}
              className={`h-[46px] w-[46px] border-2 transition-colors duration-150 ${k === n ? "border-gold-2" : "border-gold-5 hover:border-gold-4"}`}
           >
              <img src={asset(f.iconPath)} alt="" className="h-full w-full" draggable={false} />
            </button>
          ))}
        </div>
      </div>
    </PageLayer>
  );
}
